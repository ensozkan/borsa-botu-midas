// Sira olcumu: emri en iyi fiyattan d kademe uzaga koysaydik, o fiyat en iyi oldugunda sirada nerede olurduk ve dolunca ne kazanirdik?
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fiyatAdimi } from '../src/dogrula.js';
import { gunler } from '../src/gecmis.js';
import { Emir } from './sira.js';
import { gunAkisi } from './veri-oku.js';

const db = new DatabaseSync(process.argv[2] ?? path.join(import.meta.dirname, 'veri/piyasa.db'), { readOnly: true });
const ort = (l) => (l.length ? l.reduce((t, x) => t + x, 0) / l.length : NaN);
const med = (l) => l.toSorted((a, b) => a - b)[l.length >> 1];
const sonuc = {};
for (const gun of gunler(db)) for (const [h, l] of Object.entries(gunAkisi(db, gun))) {
  if (l.length < 1500) continue;
  const orta = (o) => (o.derinlik.alis[0].fiyat + o.derinlik.satis[0].fiyat) / 2;
  const iyi = l.filter((o) => o.derinlik.alis[0] && o.derinlik.satis[0]);
  const sonra = (i, sn) => { let j = i; while (j < iyi.length - 1 && iyi[j].t < iyi[i].t + sn) j++; return iyi[j].t - iyi[i].t < sn + 30 && iyi[j].t >= iyi[i].t + sn ? orta(iyi[j]) : null; };
  for (const d of [0, 1, 2, 3, 5, 8]) for (const yon of ['A', 'S']) {
    for (let i = 0; i < iyi.length - 60; i += 60) {
      const o = iyi[i];
      const a = fiyatAdimi(o.derinlik.alis[0].fiyat);
      const f = Number((yon === 'A' ? o.derinlik.alis[0].fiyat - d * a : o.derinlik.satis[0].fiyat + d * a).toFixed(3));
      const e = new Emir({ yon, fiyat: f, lot: 1, t: o.t, gecikmeSn: 4 });
      let enIyide = null;
      for (let j = i; j < iyi.length && iyi[j].t < o.t + 1800; j++) {
        const b = yon === 'A' ? iyi[j].derinlik.alis[0].fiyat : iyi[j].derinlik.satis[0].fiyat;
        const n = e.isle(iyi[j].derinlik, iyi[j].yeni, iyi[j].t);
        if (enIyide === null && e.ondeki !== null && (yon === 'A' ? b <= f + 1e-9 : b >= f - 1e-9)) enIyide = e.oran;
        if (n) {
          const k = (sn) => { const m = sonra(j, sn); return m === null ? null : (yon === 'A' ? m - f : f - m) / a; };
          (sonuc[d] ??= []).push({ h, gun, enIyide, sure: iyi[j].t - o.t, k10: k(10), k60: k(60), k300: k(300) });
          break;
        }
      }
    }
  }
}
const g = (l, x) => { const y = l.map((z) => z[x]).filter((z) => z !== null); return ort(y).toFixed(2).padStart(6); };
console.log('uzaklik  dolan  en iyi olunca sira(0=on)  sure(sn)  dolduktan sonra tick: 10sn 60sn 300sn');
for (const [d, l] of Object.entries(sonuc)) {
  console.log(`${d.padStart(4)} ${String(l.length).padStart(8)}  ${med(l.map((x) => x.enIyide).filter((x) => x !== null)).toFixed(2).padStart(10)} ${String(med(l.map((x) => x.sure))).padStart(18)} ${g(l, 'k10')} ${g(l, 'k60')} ${g(l, 'k300')}`);
}
const hep = Object.values(sonuc).flat().filter((x) => x.enIyide !== null);
console.log('\nEn iyi fiyat oldugu andaki siraya gore (butun uzakliklar):');
for (const [a, b] of [[0, 0.2], [0.2, 0.4], [0.4, 0.6], [0.6, 0.8], [0.8, 1.01]]) { const l = hep.filter((x) => x.enIyide >= a && x.enIyide < b); console.log(`${a}-${Math.min(b, 1)}: ${l.length} dolum, ${g(l, 'k10')} ${g(l, 'k60')} ${g(l, 'k300')}`); }
console.log('\nHisse (60sn, uzaklik 0 / 2 / 5):');
for (const k of new Set(hep.map((x) => `${x.h} ${x.gun}`))) console.log(k, ...[0, 2, 5].map((d) => { const l = sonuc[d].filter((x) => `${x.h} ${x.gun}` === k); return `${g(l, 'k60')} (${l.length})`; }));
