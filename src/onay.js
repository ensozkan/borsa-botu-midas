/**
 * Telegram'in "bu web uygulamasini baslat" onayini gecer. Sayfada calisir.
 * Baslik ve aciklama birebir beklenen degilse ya da ek izin kutusu varsa basmaz.
 * Donus: 'yok' | 'basildi' | 'taninmadi: ...'
 */
export function baslatOnayi({ baslik, metinler }) {
  const p = document.querySelector('.popup-confirmation.active');
  if (!p) return 'yok';
  const m = (e) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const bilinen = metinler.find((x) => x.aciklama === m(p.querySelector('.popup-description'))); // Telegram'in dili hesaba gore degisir
  const d = [...p.querySelectorAll('button.popup-button')].filter((b) => m(b) === bilinen?.dugme);
  const tamam = m(p.querySelector('.popup-title')) === baslik && bilinen
    && !p.querySelector('input, .checkbox-field') && d.length === 1;
  if (!tamam) return `taninmadi: ${m(p).slice(0, 150)}`;
  d[0].click();
  return 'basildi';
}

/** Bot sohbetinin altindaki menu dugmesinden mini uygulamayi acar (mesaj gondermez). Sayfada calisir. Donus: 'basildi' ya da neden basilamadigi. */
export function menudenAc({ sohbet, dugme, yazi }) {
  const hedef = new URL(sohbet).hash;
  if (location.hash !== hedef) {
    location.hash = hedef;
    return 'bot sohbetine geciliyor';
  }
  const m = (e) => e.textContent.replace(/[\ue000-\uf8ff]/g, '').replace(/\s+/g, ' ').trim(); // simge harflerini at
  const d = [...document.querySelectorAll(dugme)].filter((e) => e.getClientRects().length && m(e) === yazi);
  if (d.length !== 1) return 'Telegram acik degil ya da giris yapilmamis';
  d[0].click();
  return 'basildi';
}
