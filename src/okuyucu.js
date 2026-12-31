// Site ayarina gore sekmeyi okur, sayiya cevirir, dogrular.
import { sayi } from './sayi.js';
import { dogrula } from './dogrula.js';

// Sayfanin icinde calisir. Her sey tek seferde okunur, boylece hisse adi ile tablolar ayni ana aittir.
function sayfadanOku(ayar) {
  const metin = (el) => (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const sorunlar = [];
  const tek = (ad, secici) => {
    const e = document.querySelectorAll(secici);
    if (e.length === 1 && e[0].getClientRects().length) return e[0];
    sorunlar.push(`${ad}: ${!e.length ? 'sayfada bulunamadi' : e.length > 1 ? `${e.length} eslesme var, 1 olmali` : 'ekranda gorunmuyor'}`);
    return null;
  };
  for (const [secici, deger] of Object.entries(ayar.beklenen ?? {})) {
    const el = tek(secici, secici);
    if (el && metin(el) !== deger) sorunlar.push(`${secici} "${deger}" olmali, ekranda "${metin(el)}"`);
  }
  const alanlar = {};
  for (const [ad, secici] of Object.entries(ayar.alanlar)) {
    const el = tek(ad, secici);
    alanlar[ad] = el && metin(el);
  }
  // Olmasa da okuma gecerli sayilir (orn. endeks): gerekiyorsa karar mantigi eksikligi kendisi gorur.
  for (const [ad, secici] of Object.entries(ayar.istegeBagli ?? {})) {
    const el = document.querySelector(secici);
    alanlar[ad] = el && metin(el);
  }
  const tablolar = {};
  for (const [ad, t] of Object.entries(ayar.tablolar)) {
    const kap = tek(ad, t.kap);
    if (!kap) continue;
    tablolar[ad] = [...kap.querySelectorAll(t.satir)].map((s) => {
      const h = t.hucre ? s.querySelectorAll(t.hucre) : s.children;
      const al = (i) => (typeof i === 'string' ? s.getAttribute(i.slice(1)) : h[i] ? metin(h[i]) : null);
      return Object.fromEntries(Object.entries(t.sutunlar).map(([k, i]) => [k, al(i)]));
    });
  }
  // "yerel" sutunlar tarayicinin diline gore yazilir (9.118 / 9,118); ayraci sayfadan ogreniyoruz.
  return { alanlar, tablolar, sorunlar, yerelOndalik: (1.5).toLocaleString()[1] };
}

/** Ham yazilari sayisal veriye cevirir. */
export function cevir(ham, ayar) {
  // Ayni ekranda sutunlar farkli bicimde yazilabiliyor: ondalik ayraci sutun bazinda ayarlanir.
  const s = (x, tablo, sutun) => {
    const o = ayar.tablolar[tablo]?.ondalik?.[sutun] ?? ayar.ondalik ?? ',';
    return sayi(x, o === 'yerel' ? ham.yerelOndalik : o);
  };
  const v = { hisse: ham.alanlar.hisse?.match(/^[A-Z0-9]+$/)?.[0] ?? null };
  for (const ad of Object.keys(ham.alanlar)) {
    if (ad === 'saat') v.saat = ham.alanlar.saat;
    else if (ad !== 'hisse') v[ad] = s(ham.alanlar[ad]);
  }
  const { derinlik, islemler, akdAlan, akdSatan, takas } = ham.tablolar;
  if (derinlik) {
    const taraf = (on) => derinlik
      .map((r) => {
        const al = (ad) => s(r[on + ad], 'derinlik', on + ad);
        const k = { fiyat: al('Fiyat'), lot: al('Lot') };
        if (`${on}Emir` in r) k.emir = al('Emir');
        return k;
      })
      .filter((k) => k.fiyat !== null || k.lot !== null); // iki hucre de bossa kademe yok demektir
    v.derinlik = { alis: taraf('alis'), satis: taraf('satis') };
  }
  if (islemler) {
    v.islemler = islemler.map((r) => ({
      saat: r.saat, fiyat: s(r.fiyat, 'islemler', 'fiyat'), lot: s(r.lot, 'islemler', 'lot'), alan: r.alan, satan: r.satan,
      yon: /buy/.test(r.yon) ? 'A' : /sell/.test(r.yon) ? 'S' : null, // islemi baslatan taraf: Alici / Satici
    }));
  }
  const kurumlar = (liste, tablo) => liste.map((r) => {
    const k = { kurum: r.kurum, lot: s(r.lot, tablo, 'lot') };
    if (r.kod) k.kod = r.kod;
    for (const a of ['yuzde', 'maliyet']) if (a in r) k[a] = s(r[a], tablo, a);
    return k;
  });
  if (akdAlan || akdSatan) {
    v.akd = {};
    if (akdAlan) v.akd.alan = kurumlar(akdAlan, 'akdAlan');
    if (akdSatan) v.akd.satan = kurumlar(akdSatan, 'akdSatan');
  }
  if (takas) v.takas = kurumlar(takas, 'takas');
  return v;
}

const istanbul = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const saniye = (s) => s.split(':').reduce((t, x) => t * 60 + Number(x), 0);

export const istanbulSaati = (zaman) => istanbul.format(zaman);

/** Ekrandaki son islem saatinin Istanbul saatine gore gecikmesi (sn). */
export function gecikme(saat, zaman) {
  if (!/^\d\d:\d\d:\d\d$/.test(saat ?? '')) return NaN;
  return saniye(istanbulSaati(zaman)) - saniye(saat);
}

export class Okuyucu {
  #onceki = null; // son okunan hisse ve tablolari
  #degisim = {}; // tablo -> { iz, zaman }

  constructor(sekme, ayar, saat = Date.now) {
    this.sekme = sekme;
    this.ayar = ayar;
    this.saat = saat;
  }

  /** durum: 'gecerli' | 'donmus' | 'hatali'. Yalnizca 'gecerli' veri islem kararinda kullanilabilir. */
  async oku() {
    return this.isle(await this.sekme.calistir(sayfadanOku, this.ayar));
  }

  isle(ham) {
    const zaman = this.saat();
    const v = cevir(ham, this.ayar);
    const hatalar = [...ham.sorunlar, ...dogrula(v)];
    const izler = Object.fromEntries(Object.entries(ham.tablolar).map(([k, t]) => [k, JSON.stringify(t)]));

    // Hisse degisti ama tablo aynen duruyorsa, o tablo hala eski hisseye aittir.
    const eski = this.#onceki && v.hisse !== this.#onceki.hisse
      ? Object.keys(izler).filter((k) => izler[k] !== '[]' && izler[k] === this.#onceki.izler[k])
      : [];
    if (eski.length) hatalar.push(`Hisse degisti, eski veri duruyor: ${eski.join(', ')}`);
    else this.#onceki = { hisse: v.hisse, izler };

    const donan = [];
    for (const [k, iz] of Object.entries(izler)) {
      if (this.#degisim[k]?.iz !== iz) this.#degisim[k] = { iz, zaman };
      const sinir = this.ayar.donmaSn?.[k];
      if (sinir && zaman - this.#degisim[k].zaman > sinir * 1000) donan.push(k);
    }
    const o = { zaman, ...v };
    if (this.ayar.azamiGecikmeSn) {
      o.gecikmeSn = gecikme(v.saat, zaman);
      // Saat ileri gorunuyorsa da (bilgisayar saati yanlis) guvenme.
      if (!(o.gecikmeSn >= -10 && o.gecikmeSn <= this.ayar.azamiGecikmeSn)) donan.push('saat');
    }
    o.durum = hatalar.length ? 'hatali' : donan.length ? 'donmus' : 'gecerli';
    // AKD/takas eksik olsa da fiyat ve derinlik saglamsa stop takibi surebilir (yeni giris yapilamaz).
    o.fiyatGecerli = !hatalar.some((h) => !/^(akd|takas|#akd)/i.test(h)) && !donan.includes('saat') && !donan.includes('derinlik');
    return { ...o, hatalar, donan };
  }
}
