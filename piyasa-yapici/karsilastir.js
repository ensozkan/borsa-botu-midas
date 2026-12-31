// Ayar denemelerini kayitli gunlerde yan yana oynatir. Seans kopunca ve gun bitince elde kalan mal en iyi alistan satilmis sayilir.
// Kullanim: node piyasa-yapici/karsilastir.js ['<{"ad": {ayar degisikligi}} JSON>'] [gun,gun]   ("motor": "tek" eski tek yonlu kurali calistirir)
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fiyatAdimi } from '../src/dogrula.js';
import { gunler } from '../src/gecmis.js';
import { gunAkisi } from './veri-oku.js';
import { motorKur } from './yaris.js';

const denemeler = process.argv[2] && JSON.parse(process.argv[2]);
const sec = process.argv[3]?.split(',');
const ayar = JSON.parse(readFileSync(path.join(import.meta.dirname, 'ayar.json'), 'utf8'));
const liste = denemeler || { Ana: {}, ...Object.fromEntries(ayar.yarisanlar.map((y) => [y.ad, y])) };
const son = {};
for (const yol of ['../veri/veri-terminali.db', 'veri/piyasa.db'].map((y) => path.join(import.meta.dirname, y)).filter(existsSync)) {
  const db = new DatabaseSync(yol, { readOnly: true });
  for (const gun of gunler(db)) {
    if (sec && !sec.includes(gun)) continue;
    for (const [h, l] of Object.entries(gunAkisi(db, gun))) {
      if (l.length < 800) continue;
      for (const [ad, d] of Object.entries(liste)) {
        const m = motorKur(ayar, d);
        let [once, emir, iptal, tasima] = [null, 0, 0, 0];
        let alis = 0;
        m.olay = (e) => { if (e.tur === 'alis') alis++; };
        const kes = () => {
          const s = m.hal(h);
          emir += s.emirSayisi ?? 0; iptal += s.iptalSayisi ?? 0;
          if (s.lot && s.son) { const n = (s.son.alis - s.maliyet) * s.lot; m.satildi(h, s.lot, s.son.alis, once.t, 'kayit bitti'); tasima += n; }
          m.hisseler.clear();
        };
        for (const o of l) { if (once && o.t - once.t > 1200) kes(); m.isle(o); once = o; }
        kes();
        const lot = m.kapanan.reduce((t, x) => t + x.lot, 0);
        const adim = fiyatAdimi(once.son);
        const tick = m.kapanan.reduce((t, x) => t + (x.cikis - x.giris) / adim * x.lot, 0);
        (son[ad] ??= []).push({ gun, h, dk: l.reduce((t, o, i) => t + (i ? Math.min(10, o.t - l[i - 1].t) : 0), 0) / 60, alis, satis: m.kapanan.length, emir, iptal, lot, tick, hacim: m.kapanan.reduce((t, x) => t + x.lot * x.cikis, 0), kar: m.kar, stop: m.kapanan.filter((x) => x.neden === 'stop').length });
      }
    }
  }
}
const f = (x, n = 1) => x.toFixed(n).padStart(7);
const OYNAK = ['KTLEV', 'ORZAX']; // dakikada 4-5 kez fiyat degistiren, FROTO/KCHOL'e benzemeyen kagitlar toplama girmez
for (const [ad, hepsi] of Object.entries(son)) {
  const l = hepsi.filter((x) => !OYNAK.includes(x.h));
  const t = (k) => l.reduce((s, x) => s + x[k], 0);
  console.log(`${ad.padEnd(28)} alis ${t('alis')} satis ${t('satis')} stop ${t('stop')} emir ${t('emir')} iptal ${t('iptal')} | KAR ${f(t('kar'))} TL  lot basi ${(t('tick') / (t('lot') || 1)).toFixed(3)} kademe | hacim ${(t('hacim') / 1000).toFixed(0)} bin | saat basi ${f(t('kar') / t('dk') * 60, 2)} TL | arti gun ${l.filter((x) => x.kar > 0).length}/${l.length} | oynaklar ${hepsi.filter((x) => OYNAK.includes(x.h)).reduce((s, x) => s + x.kar, 0).toFixed(0)}`);
  if (process.argv[4]) for (const x of hepsi) console.log(`   ${x.gun} ${x.h.padEnd(6)} dk ${x.dk.toFixed(0).padStart(4)} alis ${x.alis} satis ${x.satis} emir ${x.emir} kar ${f(x.kar)}`);
}
