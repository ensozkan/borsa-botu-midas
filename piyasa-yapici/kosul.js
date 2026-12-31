// Dolum aninin kosullarina gore sonrasini olcer. Bir gunu isler, satir satir JSON yazar. Kullanim: node kosul.js <db> <gun>
import { DatabaseSync } from 'node:sqlite';
import { fiyatAdimi } from '../src/dogrula.js';
import { Emir } from './sira.js';
import { gunAkisi } from './veri-oku.js';

const [, , yol, gun] = process.argv;
const db = new DatabaseSync(yol, { readOnly: true });
const GERI = 4; // iptal karari dolumdan en az bu kadar saniye once verilebilir
for (const [h, l0] of Object.entries(gunAkisi(db, gun))) {
  const l = l0.filter((o) => o.derinlik.alis[0] && o.derinlik.satis[0]);
  if (l.length < 1500 || ['KTLEV', 'ORZAX', 'HEDEF'].includes(h)) continue;
  const orta = (o) => (o.derinlik.alis[0].fiyat + o.derinlik.satis[0].fiyat) / 2;
  const top = (x, n) => x.slice(0, n).reduce((t, k) => t + k.lot, 0);
  const pay = (o, n) => { const [a, s] = [top(o.derinlik.alis, n), top(o.derinlik.satis, n)]; return a / (a + s); };
  const imza = l.map((o) => o.yeni.reduce((t, x) => t + (x.yon === 'A' ? x.lot : x.yon === 'S' ? -x.lot : 0), 0));
  const toplam = l.map((o) => o.yeni.reduce((t, x) => t + x.lot, 0));
  const bul = (t) => { let [a, b] = [0, l.length - 1]; while (a < b) { const m = (a + b) >> 1; if (l[m].t < t) a = m + 1; else b = m; } return a; };
  const adim = fiyatAdimi(orta(l[0]));
  for (const d of [0, 2, 4, 6, 9]) for (const yon of ['A', 'S']) for (let i = 0; i < l.length - 60; i += 40) {
    const o = l[i];
    const f = Number((yon === 'A' ? o.derinlik.alis[0].fiyat - d * adim : o.derinlik.satis[0].fiyat + d * adim).toFixed(3));
    const e = new Emir({ yon, fiyat: f, lot: 1, t: o.t, gecikmeSn: 4 });
    for (let j = i; j < l.length && l[j].t < o.t + 1800; j++) {
      const once = e.oran;
      if (!e.isle(l[j].derinlik, l[j].yeni, l[j].t)) continue;
      const g = bul(l[j].t - GERI); // karar anindaki bilgi
      if (l[j].t - l[g].t > 30) break;
      const y = yon === 'A' ? 1 : -1;
      const cevir = (p) => (yon === 'A' ? p : 1 - p);
      const w = bul(l[g].t - 60);
      const akim = imza.slice(w, g + 1).reduce((t, x) => t + x, 0) / (toplam.slice(w, g + 1).reduce((t, x) => t + x, 0) || 1);
      const k = (sn) => { const q = bul(l[j].t + sn); return l[q].t - l[j].t > sn + 30 || l[q].t < l[j].t + sn ? null : y * (orta(l[q]) - f) / adim; };
      const once300 = y * (orta(l[g]) - orta(l[bul(l[g].t - 300)])) / adim;
      console.log(JSON.stringify({ h, gun, d, sira: once ?? 1, p1: cevir(pay(l[g], 1)), p5: cevir(pay(l[g], 5)), akim: y * akim, once300, k10: k(10), k60: k(60), k300: k(300) }));
      break;
    }
  }
}
