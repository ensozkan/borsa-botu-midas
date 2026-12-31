// Alim satim saatleri ve gunluk emir siniri: kullanici panelden ayarlar, veri/saatler.json'da kalir. Hic ayarlanmadiysa ayar.json gecerlidir.
import { saniye } from '../src/takvim.js';

export const EN_ERKEN = '10:00';
export const EN_GEC = '17:55'; // surekli islem 18:00'de biter: kalan mali satmaya sure kalsin
const EN_COK_EMIR = 3000;
const AD = { ilkAlis: 'Alışa başla', sonAlis: 'Alışı bitir', kapat: 'Kalanı sat' };

/** Panelden ya da dosyadan gelen { ilkAlis, sonAlis, kapat ("SS:DD"), gunlukEmir }. Hatali olani anlasilir mesajla reddeder. */
export function saatDogrula(x) {
  const y = {};
  for (const [k, ad] of Object.entries(AD)) {
    const m = /^([01]\d|2[0-3]):[0-5]\d$/.exec(x?.[k] ?? '');
    if (!m) throw new Error(`${ad}: saat hatalı.`);
    y[k] = m[0];
  }
  if (y.ilkAlis < EN_ERKEN) throw new Error(`Alışa en erken ${EN_ERKEN}'da başlanabilir.`);
  if (y.kapat > EN_GEC) throw new Error(`Kalan malın satışı en geç ${EN_GEC}'te başlamalı, sonrasında satmaya süre yetmeyebilir.`);
  if (y.ilkAlis >= y.sonAlis) throw new Error('"Alışı bitir" saati "Alışa başla"dan sonra olmalı.');
  if (y.sonAlis > y.kapat) throw new Error('"Kalanı sat" saati "Alışı bitir"den önce olamaz.');
  if (!Number.isInteger(x.gunlukEmir) || x.gunlukEmir < 1 || x.gunlukEmir > EN_COK_EMIR) throw new Error(`Günlük emir sınırı 1 ile ${EN_COK_EMIR} arasında olmalı.`);
  return { ...y, gunlukEmir: x.gunlukEmir };
}

/** ayar.saat -> gunun saniyesi. */
export const saatSn = (saat) => Object.fromEntries(Object.entries(saat).map(([k, v]) => [k, saniye(v.length === 5 ? `${v}:00` : v)]));
