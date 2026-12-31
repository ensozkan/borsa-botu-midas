// Kayit dosyasindaki eski gunleri okur (yalnizca okur).
import { istanbulSaati } from './okuyucu.js';
import { saniye } from './takvim.js';

/** Gunun okumalarini botun canli gordugu bicimde dondurur: hisse -> okuma listesi. */
export function gunuOku(db, gun) {
  const bas = Date.parse(`${gun}T00:00:00+03:00`);
  const son = bas + 86400000;
  const tablo = (ad, sira) => {
    const m = new Map();
    for (const x of db.prepare(`SELECT x.* FROM ${ad} x JOIN okuma o ON o.id = x.okuma_id WHERE o.zaman >= ? AND o.zaman < ? ORDER BY x.okuma_id, ${sira}`).iterate(bas, son)) {
      if (!m.has(x.okuma_id)) m.set(x.okuma_id, []);
      m.get(x.okuma_id).push({ ...x });
    }
    return m;
  };
  const [der, akd, isl] = [tablo('derinlik', 'x.kademe'), tablo('akd', 'x.sira'), tablo('islem', 'x.id')];
  const endeksVar = db.prepare("SELECT 1 FROM pragma_table_info('okuma') WHERE name = 'endeks'").get();
  const hisseler = {};
  for (const o of db.prepare('SELECT * FROM okuma WHERE zaman >= ? AND zaman < ? ORDER BY id').iterate(bas, son)) {
    const h = (hisseler[o.hisse] ??= { l: [], D: null, A: null, L: [] });
    const [d, a, i] = [der.get(o.id), akd.get(o.id), isl.get(o.id)];
    if (d) h.D = { alis: d.filter((x) => x.taraf === 'alis'), satis: d.filter((x) => x.taraf === 'satis') };
    if (a) h.A = { alan: a.filter((x) => x.taraf === 'alan'), satan: a.filter((x) => x.taraf === 'satan') };
    if (i) h.L = [...i.toReversed().map(({ saat, fiyat, lot, alan, satan, yon }) => ({ saat, fiyat, lot, alan, satan, yon })), ...h.L].slice(0, 100);
    if (h.D && h.A) h.l.push({ t: saniye(istanbulSaati(o.zaman)), hisse: o.hisse, durum: o.durum, fiyatGecerli: true, son: o.son, ortalama: o.ortalama, tavan: o.tavan, taban: o.taban, endeks: endeksVar ? o.endeks : null, derinlik: h.D, akd: h.A, islemler: h.L });
  }
  return Object.fromEntries(Object.entries(hisseler).map(([h, x]) => [h, x.l]));
}

/** Kayitli gunler, eskiden yeniye. */
export const gunler = (db) => db.prepare("SELECT DISTINCT date(zaman / 1000, 'unixepoch', '+3 hours') g FROM okuma ORDER BY g").all().map((x) => x.g);
