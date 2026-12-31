// Kayitli gunleri motora oynatir. Kullanim: node piyasa-yapici/tekrar.js [db] [gun] [ayar degisiklikleri JSON listesi]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunler } from '../src/gecmis.js';
import { fiyatAdimi } from '../src/dogrula.js';
import { Motor } from './motor.js';
import { gunAkisi } from './veri-oku.js';

const [, , yol = path.join(import.meta.dirname, 'veri/piyasa.db'), gunSec, degisim = '[{}]'] = process.argv;
const db = new DatabaseSync(yol, { readOnly: true });
const ayar = JSON.parse(readFileSync(path.join(import.meta.dirname, 'ayar.json'), 'utf8'));
const birlestir = (a, d) => Object.fromEntries(Object.entries({ ...a, ...d }).map(([k, v]) => [k, d[k] && typeof v === 'object' ? { ...a[k], ...d[k] } : v]));
for (const gun of gunSec && gunSec !== 'hepsi' ? [gunSec] : gunler(db)) {
  const veri = Object.entries(gunAkisi(db, gun)).filter(([h, l]) => l.length > 1500 && !['KTLEV', 'ORZAX', 'HEDEF'].includes(h));
  for (const d of JSON.parse(degisim)) for (const [h, l] of veri) {
    const alislar = [];
    const m = new Motor(birlestir(ayar, d), (e) => { if (e.tur === 'alis') alislar.push(e); });
    let son = null;
    for (const o of l) { if (son && o.t - son.t > 1200) m.hisseler.clear(); m.isle(o); son = o; }
    const s = m.hal(h);
    const adim = fiyatAdimi(son.son);
    const neden = Object.entries(Object.groupBy(m.kapanan, (x) => x.neden)).map(([n, x]) => `${n} ${x.length}`).join(', ');
    console.log(JSON.stringify({ ayar: d, gun, h, dk: Math.round((l.at(-1).t - l[0].t) / 60), alis: alislar.length, sat: m.kapanan.length, kar: Number(m.kar.toFixed(1)), acik: Number(m.acikKar.toFixed(1)), lotTick: Number((m.kapanan.reduce((t, x) => t + (x.cikis - x.giris) / adim * x.lot, 0) / (m.kapanan.reduce((t, x) => t + x.lot, 0) || 1)).toFixed(2)), neden, elde: s.lot }));
  }
}
