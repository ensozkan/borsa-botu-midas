// Iki tarafli piyasa yapici: en iyi alista ve en iyi satista surekli emir tutar, makasi (1 kademe) surumden kazanir.
// Kendisi emir gondermez. Sanalda dolumu Emir sinifindaki sira tahmininden bulur; `dis` ise emirleri gercek.js gonderir.
// - Kucuk parcalar: butce `parca`ya bolunur. Elde mal oldukca satis da durur; aciga satis yok, stok 0 ile tavan arasinda gezer.
// - Satis maliyete bakmaz: kar tek tek islemlerden degil surumden beklenir.
// - Donus kurali (kote.donusTick bos degilse): en iyi fiyata alis ancak fiyat son hareketSn'de dustuyse, satis ancak ciktiysa
//   konur; mal biriktikce alis zorlasir, satis kolaylasir.
// - Dusus kurali (kote.dusus): fiyat son `dk` dakikada `yuzde`den cok dustuyse alis yapilmaz, eldeki satilir; dusus yariya inince surer.
// - Geride de emir tutulur: fiyat oraya gelene kadar sirada one gecer.
import { fiyatAdimi } from '../src/dogrula.js';
import { dol } from '../src/dolum.js';
import { saatSn } from './saat.js';
import { Emir } from './sira.js';

const EN_AZ_GECMIS = 300; // sn: bundan kisa gecmisle yon soylenmez
const yuvarla = (f) => Number(f.toFixed(3));
const yaz = (f) => f.toFixed(2).replace('.', ',');
const toplam = (l) => l.reduce((t, e) => t + e.kalan, 0);

export class IkiMotor {
  hisseler = new Map();
  kapanan = []; // { hisse, lot, giris, cikis, girisT, t, kar, neden }

  constructor(ayar, olay = () => {}, { dis = false } = {}) {
    Object.assign(this, { ayar, dis, olay });
    this.saat = saatSn(ayar.saat);
  }

  hal(h) {
    if (!this.hisseler.has(h)) this.hisseler.set(h, { alislar: [], satislar: [], lot: 0, maliyet: 0, girisT: null, cikis: null, sonT: null, yasak: 0, son: null, orta: [], gecmis: [], dusuyor: false, hareket: 0, durum: '', kararlar: [], emirSayisi: 0, iptalSayisi: 0 });
    return this.hisseler.get(h);
  }

  /** Gerceklesen kar (TL). */
  get kar() { return this.kapanan.reduce((t, x) => t + x.kar, 0); }
  /** Elde kalan malin en iyi alis fiyatiyla kar/zarari. */
  get acikKar() { return [...this.hisseler.values()].reduce((t, s) => t + (s.lot && s.son ? (s.son.alis - s.maliyet) * s.lot : 0), 0); }

  /** Yeniden baslarken bekleyen sanal emirler silinir (siradaki yeri bilinmez); eldeki mal ve sonuclar surer. */
  disariAl() { return { kapanan: this.kapanan, stok: [...this.hisseler].map(([h, s]) => [h, { lot: s.lot, maliyet: s.maliyet, girisT: s.girisT, yasak: s.yasak }]) }; }
  geriYukle(d) { this.kapanan = d.kapanan; for (const [h, s] of d.stok) Object.assign(this.hal(h), s); }

  #karar(s, t, metin) { s.kararlar = [...s.kararlar, { t, metin }].slice(-8); }

  #koy(s, yon, fiyat, lot, t, ek) {
    const e = Object.assign(new Emir({ yon, fiyat: yuvarla(fiyat), lot, t, gecikmeSn: this.ayar.gecikme.emirSn, iptalPayi: this.ayar.iptalPayi, dis: this.dis }), ek);
    (yon === 'A' ? s.alislar : s.satislar).push(e);
    s.emirSayisi++;
  }

  #cek(s, e, t, neden) {
    if (!e.iptalEt(t, this.ayar.gecikme.iptalSn)) return;
    s.iptalSayisi++;
    this.#karar(s, t, `${yaz(e.fiyat)} ${e.yon === 'A' ? 'alışı' : 'satışı'} çekildi: ${neden}`);
  }

  #alislariCek(s, t, durum) {
    s.durum = durum;
    for (const e of s.alislar) this.#cek(s, e, t, durum);
  }

  alindi(h, lot, fiyat, t, sira = null) {
    const s = this.hal(h);
    s.maliyet = (s.maliyet * s.lot + lot * fiyat) / (s.lot + lot);
    s.lot += lot;
    s.girisT ??= t;
    this.olay({ hisse: h, tur: 'alis', t, lot, fiyat, sira });
  }

  satildi(h, lot, fiyat, t, neden) {
    const s = this.hal(h);
    const kom = (s.maliyet + fiyat) * lot * this.ayar.komisyonOrani;
    const k = { hisse: h, lot, giris: s.maliyet, cikis: fiyat, girisT: s.girisT, t, kar: (fiyat - s.maliyet) * lot - kom, neden };
    this.kapanan.push(k);
    s.lot -= lot;
    if (!s.lot) Object.assign(s, { maliyet: 0, girisT: null });
    this.olay({ tur: 'satis', ...k });
  }

  /** o: gecerli okuma; o.t gunun saniyesi, o.yeni onceki okumadan beri gecen islemler. */
  isle(o) {
    const h = o.hisse;
    const s = this.hal(h);
    const { derinlik: d, t } = o;
    this.kor(h, t);
    s.sonT = t;
    for (const l of ['alislar', 'satislar']) s[l] = s[l].filter((e) => !e.bitti);
    for (const e of [...s.alislar, ...s.satislar]) {
      const oran = e.oran;
      const n = e.isle(d, o.yeni, t);
      if (!n) continue;
      if (e.yon === 'A') this.alindi(h, n, e.fiyat, t, oran);
      else if (s.lot) this.satildi(h, Math.min(n, s.lot), e.fiyat, t, 'makas');
    }
    for (const l of ['alislar', 'satislar']) s[l] = s[l].filter((e) => !e.bitti);
    const [a, k] = [d.alis[0]?.fiyat, d.satis[0]?.fiyat];
    if (!a || !k) return void this.#alislariCek(s, t, 'kademe boş');
    s.son = { alis: a, satis: k, t };
    s.orta.push({ t, f: (a + k) / 2 });
    while (s.orta[0].t < t - this.ayar.kote.hareketSn) s.orta.shift();
    s.hareket = ((a + k) / 2 - s.orta[0].f) / fiyatAdimi(a);
    this.#yonBak(s, t, (a + k) / 2);
    this.#cikisBak(s, t, a);
    if (s.cikis) return this.#cikis(h, s, o, a);
    this.#kote(s, o, a, k);
  }

  /** Yeniden baslarken fiyat gecmisini verir: noktalar [[gunun saniyesi, fiyat], ...], eskiden yeniye. */
  gecmisVer(h, noktalar) {
    const s = this.hal(h);
    const ilk = s.gecmis[0]?.t ?? Infinity;
    s.gecmis = [...noktalar.filter(([t]) => t < ilk).map(([t, f]) => ({ t, f })), ...s.gecmis];
  }

  #yonBak(s, t, f) {
    const { dusus } = this.ayar.kote;
    if (!dusus) { s.dusuyor = false; return; }
    if (!s.gecmis.length || t - s.gecmis.at(-1).t >= 10) s.gecmis.push({ t, f });
    while (s.gecmis[1]?.t <= t - dusus.dk * 60) s.gecmis.shift();
    const ilk = s.gecmis[0];
    if (t - ilk.t < EN_AZ_GECMIS) { s.dusuyor = false; return; }
    const degisim = (f / ilk.f - 1) * 100;
    s.dusuyor = degisim <= -dusus.yuzde * (s.dusuyor ? 0.5 : 1); // sinirda bir acip bir kapamasin: her iptal siradaki yeri kaybettirir
  }

  /** Veri gelmedikce cagirilir: fiyati gormeden alis birakma. Satislar mal azalttigi icin durur. */
  kor(h, t) {
    const s = this.hal(h);
    const sinir = this.ayar.risk.enCokVeriAraSn;
    if (s.sonT !== null && t - s.sonT > sinir) this.#alislariCek(s, s.sonT + sinir, 'veri kesildi');
  }

  #cikisBak(s, t, a) {
    const { risk, gecikme } = this.ayar;
    if (!s.lot) { s.cikis = null; return; }
    if (s.cikis) return;
    const neden = t >= this.saat.kapat ? 'gün sonu'
      : a <= s.maliyet - risk.stopTick * fiyatAdimi(a) + 1e-9 ? 'stop'
        : this.kar + this.acikKar <= -risk.gunlukZararTL ? 'günlük zarar sınırı' : null;
    if (!neden) return;
    this.#alislariCek(s, t, neden);
    for (const e of s.satislar) this.#cek(s, e, t, neden);
    // Satis emri bekleyen mal ikinci kez satilamaz: once iptal, sonra yeni emir.
    s.cikis = { neden, t: t + gecikme.emirSn + (s.satislar.length ? gecikme.iptalSn : 0) };
    if (neden === 'stop') s.yasak = t + risk.stopSonrasiDk * 60;
  }

  /** Mali hemen elden cikar. */
  #cikis(h, s, o, a) {
    const { t } = o;
    if (this.dis) {
      // Gercek satis: alicinin bir kademe altina limit. 10 saniyede satilmazsa cekilir, yeni fiyatla yeniden denenir.
      if (s.satislar.length) { for (const e of s.satislar) if (e.acil && t - e.aktifT > 10) this.#cek(s, e, t, 'satılmadı, fiyat yenileniyor'); return; }
      s.cikis.deneme = (s.cikis.deneme ?? 0) + 1;
      if (s.cikis.deneme > 5) return;
      this.#koy(s, 'S', Math.max(a - fiyatAdimi(a - 0.001), o.taban > 0 && o.taban <= a ? o.taban : 0), s.lot, t, { acil: true, neden: s.cikis.neden });
      return;
    }
    if (t < s.cikis.t || s.satislar.length) return;
    const x = dol(o.derinlik.alis, s.lot, null, false);
    if (x.lot) this.satildi(h, x.lot, x.fiyat, t, s.cikis.neden);
    if (!s.lot) s.cikis = null;
  }

  #kote(s, o, a, k) {
    const { risk, kote } = this.ayar;
    const { t } = o;
    const adim = fiyatAdimi(a);
    const enCok = Math.floor(risk.hisseBasiTL / k);
    const lot = Math.max(1, Math.floor(enCok / kote.parca));
    const stok = enCok ? s.lot / enCok : 1;
    const kay = kote.stokEgimi * (stok - 0.5);
    s.durum = 'iki tarafta kote veriyor';
    // Satis once: eldeki mal satista beklesin.
    if (t >= this.saat.ilkAlis) this.#taraf(s, t, { yon: 'S', bas: k, adim, lot: s.lot > enCok ? Math.max(lot, Math.ceil(s.lot / kote.parca)) : lot, bos: s.lot - toplam(s.satislar), lehte: -s.hareket - kay });
    const engel = t < this.saat.ilkAlis ? 'açılış bekleniyor' : t >= this.saat.sonAlis ? 'alış saati bitti, eldeki satılıyor'
      : s.dusuyor ? `son ${kote.dusus.dk} dakikada düştü, alış yok`
      : t < s.yasak ? 'stop sonrası bekleme' : this.kar + this.acikKar <= -risk.gunlukZararTL ? 'günlük zarar sınırı'
        : (k - a) / adim > risk.enCokMakasTick + 1e-6 ? 'makas geniş' : !enCok ? 'bütçe bir lota yetmiyor'
          : o.tavan && (o.tavan / a - 1 < risk.sinirUzakligi || a / o.taban - 1 < risk.sinirUzakligi) ? 'tavan/taban yakın' : null;
    if (engel) return this.#alislariCek(s, t, engel);
    this.#taraf(s, t, { yon: 'A', bas: a, adim, lot, bos: enCok - s.lot - toplam(s.alislar), lehte: s.hareket + kay });
    if (!s.lot) s.durum = 'alış bekliyor, elde satacak mal yok';
    else if (!s.alislar.some((e) => e.iptalT === null)) s.durum = 'düşüş bekliyor, elde mal satışta';
  }

  /** Bir tarafin emirlerini duzenler. bas: o tarafin en iyi fiyati; bos: bu tarafa daha konabilecek lot; lehte: fiyatin son hareketi, kademe; alista cikis arti, satista dusus arti (stokla kaydirilmis). */
  #taraf(s, t, { yon, bas, adim, lot, bos, lehte }) {
    const { kote } = this.ayar;
    const l = yon === 'A' ? s.alislar : s.satislar;
    const uzak = (e) => Math.round((yon === 'A' ? bas - e.fiyat : e.fiyat - bas) / adim);
    const canli = () => l.filter((e) => e.iptalT === null);
    for (const e of canli()) {
      if (uzak(e) > kote.birakUzak) this.#cek(s, e, t, `fiyat ${uzak(e)} kademe uzaklaştı`);
      else if (this.dis && uzak(e) < 0 && !e.gonderildi && !e.gonderim) this.#cek(s, e, t, 'gönderilmeden fiyat değişti');
      else if (kote.cekTick !== null && uzak(e) <= 0 && lehte >= kote.cekTick && (e.oran === null || e.oran > kote.onSira)) this.#cek(s, e, t, `fiyat ${yon === 'A' ? 'yükseldi' : 'düştü'}, sırada da önde değil`);
    }
    for (let u = kote.donusTick === null || lehte <= -kote.donusTick ? 0 : 1; u < kote.kademe; u++) {
      if (l.some((e) => uzak(e) === u)) continue; // cekilmekte olan da sayilir: ayni fiyata iki emir konmaz
      const n = Math.min(lot, bos);
      if (n < Math.min(lot, yon === 'S' ? s.lot : lot)) {
        const arka = canli().filter((e) => uzak(e) >= kote.kademe).sort((x, y) => uzak(y) - uzak(x))[0];
        if (arka && !l.some((e) => e.iptalT !== null)) this.#cek(s, arka, t, 'öne yer açılıyor');
        return;
      }
      if (n <= 0) return;
      this.#koy(s, yon, yon === 'A' ? bas - u * adim : bas + u * adim, n, t);
      this.#karar(s, t, `${yaz(yon === 'A' ? bas - u * adim : bas + u * adim)} ${yon === 'A' ? 'alışı' : 'satışı'} kondu (${n} lot)`);
      bos -= n;
    }
  }
}
