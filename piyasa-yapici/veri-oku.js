// Kayitli gunleri okur (yalnizca okur).
import { gunuOku } from '../src/gecmis.js';
import { yeniIslemler } from '../src/kayit.js';
import { saniye } from '../src/takvim.js';

/** Okumalara, bir oncekinden beri gecen islemleri ekler (eskiden yeniye). */
export function akis(l) {
  let once = null;
  return l.map((o) => {
    const { yeni, bosluk } = yeniIslemler(once, o.islemler);
    const ilk = once === null;
    once = o.islemler;
    return { ...o, bosluk, yeni: ilk ? [] : yeni.toReversed().map((x) => ({ t: saniye(x.saat), fiyat: x.fiyat, lot: x.lot, yon: x.yon })) };
  });
}
export const gunAkisi = (db, gun) => Object.fromEntries(Object.entries(gunuOku(db, gun)).map(([h, l]) => [h, akis(l)]));
