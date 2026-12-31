// Piyasa yapici karar motoru. Kendisi emir gondermez. Sanalda dolumu Emir sinifindaki sira tahmininden bulur;
// `dis` ise emirleri gercek.js gonderir ve dolumu alindi()/satildi() ile bildirir.
// Fikir: alis emirleri fiyattan uzaga erkenden konur, fiyat gelene kadar arkalari dolar. Fiyat geldiginde sirada
// one gecememis emir cekilir. Dolan mal, maliyetin birkac kademe ustune hemen satisa konur ki o da erken siraya girsin.
import { fiyatAdimi } from '../src/dogrula.js';
import { dol } from '../src/dolum.js';
import { saatSn } from './saat.js';
import { Emir } from './sira.js';

const yuvarla = (f) => Number(f.toFixed(3));
const yaz = (f) => f.toFixed(2).replace('.', ',');

export class Motor {
  hisseler = new Map();
  kapanan = []; // { hisse, lot, giris, cikis, girisT, t, kar, neden }

  constructor(ayar, olay = () => {}, { dis = false } = {}) {
    this.ayar = ayar;
    this.dis = dis;
    this.olay = olay;
    this.saat = saatSn(ayar.saat);
  }

  hal(h) {
    if (!this.hisseler.has(h)) this.hisseler.set(h, { alislar: [], satis: null, lot: 0, maliyet: 0, girisT: null, cikis: null, sonT: null, yasak: 0, son: null, durum: '', kararlar: [] });
    return this.hisseler.get(h);
  }

  /** Gerceklesen kar (TL). */
  get kar() { return this.kapanan.reduce((t, x) => t + x.kar, 0); }
  /** Elde kalan malin bugunku fiyatla kar/zarari. */
  get acikKar() { return [...this.hisseler.values()].reduce((t, s) => t + (s.lot && s.son ? (s.son.alis - s.maliyet) * s.lot : 0), 0); }

  #haber(h, tur, x) { this.olay({ hisse: h, tur, ...x }); }

  /** Yeniden baslarken bekleyen sanal emirler silinir (siradaki yeri bilinmez); eldeki mal ve sonuclar surer. */
  disariAl() { return { kapanan: this.kapanan, stok: [...this.hisseler].map(([h, s]) => [h, { lot: s.lot, maliyet: s.maliyet, girisT: s.girisT, yasak: s.yasak }]) }; }
  geriYukle(d) { this.kapanan = d.kapanan; for (const [h, s] of d.stok) Object.assign(this.hal(h), s); }

  #emir(x) { return new Emir({ ...x, gecikmeSn: this.ayar.gecikme.emirSn, iptalPayi: this.ayar.iptalPayi, dis: this.dis }); }

  #karar(s, t, metin) { s.kararlar = [...s.kararlar, { t, metin }].slice(-8); }

  #cek(s, e, t, neden) {
    if (e.iptalEt(t, this.ayar.gecikme.iptalSn)) this.#karar(s, t, `${yaz(e.fiyat)} ${e.yon === 'A' ? 'alışı' : 'satışı'} çekildi: ${neden}`);
  }

  alindi(h, lot, fiyat, t, sira = null) {
    const s = this.hal(h);
    s.maliyet = (s.maliyet * s.lot + lot * fiyat) / (s.lot + lot);
    s.lot += lot;
    s.girisT ??= t;
    this.#haber(h, 'alis', { t, lot, fiyat, sira });
  }

  satildi(h, lot, fiyat, t, neden) {
    const s = this.hal(h);
    const kom = (s.maliyet + fiyat) * lot * this.ayar.komisyonOrani;
    const k = { hisse: h, lot, giris: s.maliyet, cikis: fiyat, girisT: s.girisT, t, kar: (fiyat - s.maliyet) * lot - kom, neden };
    this.kapanan.push(k);
    s.lot -= lot;
    if (!s.lot) Object.assign(s, { maliyet: 0, girisT: null });
    this.#haber(h, 'satis', k);
  }

  /** o: gecerli okuma; o.t gunun saniyesi, o.yeni onceki okumadan beri gecen islemler. */
  isle(o) {
    const s = this.hal(o.hisse);
    const h = o.hisse;
    const { derinlik: d, t } = o;
    const ara = s.sonT === null ? Infinity : t - s.sonT;
    // Veri kesikken fiyat gorulmez: alislar kesintinin basinda cekilmis sayilir. Kisa atlamalarda sira korunur.
    if (ara > this.ayar.risk.enCokVeriAraSn && s.sonT !== null) this.#hepsiniCek(s, s.sonT + this.ayar.risk.enCokVeriAraSn, 'veri kesildi');
    s.sonT = t;
    s.alislar = s.alislar.filter((e) => !e.bitti);
    if (s.satis?.bitti) s.satis = null;
    for (const e of s.alislar) {
      const n = e.isle(d, o.yeni, t);
      if (n) this.alindi(h, n, e.fiyat, t, e.sonOran ?? null);
    }
    for (const e of s.alislar) e.sonOran = e.oran;
    s.alislar = s.alislar.filter((e) => !e.bitti);
    if (s.satis) {
      const n = Math.min(s.lot, s.satis.isle(d, o.yeni, t));
      if (n) this.satildi(h, n, s.satis.fiyat, t, 'hedef');
      if (s.satis.bitti || !s.lot) s.satis = null;
    }
    const [a, k] = [d.alis[0]?.fiyat, d.satis[0]?.fiyat];
    if (!a || !k) return void this.#hepsiniCek(s, t, 'kademe boş');
    s.son = { alis: a, satis: k, t };
    this.#cikis(h, s, o, a, k);
    this.#alis(s, o, a, k);
  }

  /** Canli bot, veri gelmedigi surece cagirir: ekranda eski emirler acik gorunmesin. */
  kor(h, t) {
    const s = this.hal(h);
    if (s.sonT !== null && t - s.sonT > this.ayar.risk.enCokVeriAraSn) this.#hepsiniCek(s, s.sonT + this.ayar.risk.enCokVeriAraSn, 'veri kesildi');
  }

  #hepsiniCek(s, t, durum) {
    s.durum = durum;
    for (const e of s.alislar) this.#cek(s, e, t, durum);
  }

  /** Hemen satis gerekiyorsa nedenini dondurur. */
  #acil(s, t, a) {
    const { satis } = this.ayar;
    if (t >= this.saat.kapat) return 'gün sonu';
    if (a <= s.maliyet - satis.stopTick * fiyatAdimi(a) + 1e-9) return 'stop';
    if (t - s.girisT > satis.enCokDk * 60) return 'süre doldu';
    return null;
  }

  #cikis(h, s, o, a, k) {
    const { t } = o;
    const { satis, gecikme, risk } = this.ayar;
    if (!s.lot) { s.cikis = null; return; }
    const adim = fiyatAdimi(a);
    if (!s.cikis) {
      const neden = this.#acil(s, t, a);
      if (neden) {
        if (s.satis) this.#cek(s, s.satis, t, neden);
        // Midas'ta satis emri bekleyen mal ikinci kez satilamaz: once iptal, sonra yeni emir.
        s.cikis = { neden, t: t + gecikme.emirSn + (s.satis ? gecikme.iptalSn : 0) };
        if (neden === 'stop') s.yasak = t + risk.stopSonrasiDk * 60;
      }
    }
    if (s.cikis && this.dis) {
      // Gercek satis: alicinin bir kademe altina limit. 10 saniyede satilmazsa cekilir, yeni fiyatla yeniden denenir.
      if (s.satis) { if (s.satis.acil && t - s.satis.aktifT > 10) this.#cek(s, s.satis, t, 'satılmadı, fiyat yenileniyor'); return; }
      s.cikis.deneme = (s.cikis.deneme ?? 0) + 1;
      if (s.cikis.deneme > 5) return;
      s.satis = Object.assign(this.#emir({ yon: 'S', fiyat: yuvarla(Math.max(a - fiyatAdimi(a - 0.001), o.taban > 0 && o.taban <= a ? o.taban : 0)), lot: s.lot, t }), { acil: true, neden: s.cikis.neden });
      return;
    }
    if (s.cikis) {
      if (t < s.cikis.t || s.satis) return;
      const x = dol(o.derinlik.alis, s.lot, null, false);
      const { neden } = s.cikis;
      if (x.lot) this.satildi(h, x.lot, x.fiyat, t, neden);
      if (!s.lot) s.cikis = null;
      return;
    }
    const gevsek = t - s.girisT > satis.gevsetDk * 60;
    const f = yuvarla(Math.max(k, Math.ceil((s.maliyet + (gevsek ? 0 : satis.hedefTick * adim)) / adim - 1e-6) * adim));
    if (s.satis) {
      // Yalnizca mal arttiysa ya da hedef degistiyse yenile: her yenileme sirayi yakar.
      const uzak = Math.abs(s.satis.fiyat - f) > adim / 2 && (gevsek ? s.satis.fiyat > f + adim / 2 : s.satis.fiyat < s.maliyet || s.satis.kalan < s.lot);
      if (s.satis.kalan < s.lot || uzak) this.#cek(s, s.satis, t, 'mal ya da hedef değişti');
      return;
    }
    s.satis = this.#emir({ yon: 'S', fiyat: f, lot: s.lot, t });
  }

  #alis(s, o, a, k) {
    const { alis, risk } = this.ayar;
    const { t } = o;
    const adim = fiyatAdimi(a);
    const engel = t < this.saat.ilkAlis ? 'açılış bekleniyor' : t >= this.saat.sonAlis ? 'alış saati bitti'
      : s.cikis ? 'çıkış yapılıyor' : t < s.yasak ? 'stop sonrası bekleme'
        : this.kar + this.acikKar <= -risk.gunlukZararTL ? 'günlük zarar sınırı' : (k - a) / adim > risk.enCokMakasTick + 1e-6 ? 'makas geniş'
          : o.tavan && (o.tavan / a - 1 < risk.sinirUzakligi || a / o.taban - 1 < risk.sinirUzakligi) ? 'tavan/taban yakın' : null;
    if (engel) return this.#hepsiniCek(s, t, engel);
    s.durum = 'kote veriyor';
    const uzaklik = (e) => Math.round((a - e.fiyat) / adim);
    for (const e of s.alislar) {
      const u = uzaklik(e);
      if (u > alis.birakUzak) this.#cek(s, e, t, `fiyat ${u} kademe uzaklaştı`);
      else if (u <= alis.kararUzak && (e.oran === null || e.oran > alis.enCokSira)) this.#cek(s, e, t, e.oran === null ? 'fiyat geldi, sıraya henüz girmemişti' : `fiyat geldi, sırada ilk %${Math.round(e.oran * 100)}, sınır %${Math.round(alis.enCokSira * 100)}`);
    }
    const enCok = Math.floor(risk.hisseBasiTL / a);
    const lot = Math.floor(enCok / alis.kademe);
    if (!lot) return void (s.durum = 'bütçe bir lota yetmiyor');
    let yuk = s.lot + s.alislar.reduce((x, e) => x + e.kalan, 0);
    for (let u = alis.enYakin; u <= alis.enUzak && s.alislar.length < alis.kademe && yuk + lot <= enCok; u++) {
      if (s.alislar.some((e) => Math.abs(uzaklik(e) - u) < alis.aralik)) continue;
      s.alislar.push(this.#emir({ yon: 'A', fiyat: yuvarla(a - u * adim), lot, t }));
      this.#karar(s, t, `${yaz(a - u * adim)} alışı kondu, ${u} kademe aşağıda`);
      yuk += lot;
    }
  }
}
