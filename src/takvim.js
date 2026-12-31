// Borsa Istanbul Pay Piyasasi tatil takvimi. Kaynak: Borsa Istanbul 22.12.2026 tarihli duyuru, EK-3 (borsaistanbul.com/resmi-tatil-gunleri).
// Her yil sonunda yeni yil eklenmeli; takvimi olmayan yilda bot yalnizca hafta sonunu bilir ve bunu kayda yazar.
import { istanbulSaati } from './okuyucu.js';

const TAKVIM = {
  2027: {
    kapali: ['01-01', '03-09', '03-10', '03-11', '04-23', '05-17', '05-18', '05-19', '07-15', '08-30', '10-29'],
    yarim: ['03-08', '10-28'], // surekli islem 12:30'da biter
  },
};
export const YARIM_BITIS = '12:28';

/** gun: 2027-03-08 -> 'kapali' | 'yarim' | 'tam' */
export function seansTuru(gun) {
  const y = TAKVIM[gun.slice(0, 4)];
  const g = gun.slice(5);
  if ([0, 6].includes(new Date(`${gun}T12:00:00Z`).getUTCDay()) || y?.kapali.includes(g)) return 'kapali';
  return y?.yarim.includes(g) ? 'yarim' : 'tam';
}

export const takvimVar = (gun) => gun < '2027' || gun.slice(0, 4) in TAKVIM;

export const saniye = (s) => s.split(':').reduce((t, x) => t * 60 + Number(x), 0);

/** Botun simdi calismasi gerekiyor mu? Hafta sonu, resmi tatil ve seans disi: hayir. */
export function calismaZamani(ms, basla, bitis) {
  const tur = seansTuru(new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }));
  if (tur === 'yarim' && bitis > YARIM_BITIS) bitis = YARIM_BITIS;
  const t = saniye(istanbulSaati(ms));
  return tur !== 'kapali' && t >= saniye(`${basla}:00`) && t < saniye(`${bitis}:00`);
}
