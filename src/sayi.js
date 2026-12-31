// Ekrandaki yaziyi sayiya cevirir. Supheli bicimde tahmin etmez, NaN dondurur.
const KATLAR = { k: 1e3, b: 1e3, bin: 1e3, m: 1e6, mn: 1e6, mio: 1e6, milyon: 1e6, mr: 1e9, mlr: 1e9, milyar: 1e9 };

/** Bos hucre -> null, okunamayan -> NaN. ondalik: sitenin ondalik ayraci (',' veya '.') */
export function sayi(metin, ondalik = ',') {
  let s = String(metin ?? '').replace(/[\s\u00a0₺%]|TL$/gi, '').replace(/\u2212/g, '-');
  if (s === '' || s === '-' || s === '--') return null;
  let kat = 1;
  const ek = s.match(/[a-z]+$/i);
  if (ek) {
    kat = KATLAR[ek[0].toLowerCase()];
    if (!kat) return NaN;
    s = s.slice(0, -ek[0].length);
  }
  const o = ondalik === ',' ? ',' : '\\.';
  const b = ondalik === ',' ? '\\.' : ',';
  // Binlik ayraci varsa gruplar tam uc haneli olmali: "123.45" virgullu sitede reddedilir.
  if (!new RegExp(`^[+-]?(\\d+|\\d{1,3}(${b}\\d{3})+)(${o}\\d+)?$`).test(s)) return NaN;
  const duz = s.replaceAll(ondalik === ',' ? '.' : ',', '').replace(ondalik, '.');
  return Number((Number(duz) * kat).toFixed(6));
}
