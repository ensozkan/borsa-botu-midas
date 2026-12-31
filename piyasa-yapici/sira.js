// Tek bir emrin siradaki yerini hesaplar. Ekran, dosya, zamanlayici bilmez; canli bot ve tekrar ayni kodu kullanir.
// Borsa siradaki yerimizi soylemez: kademedeki lot, gecen islemler ve iptallerden tahmin edilir.
const ESIT = 1e-9;
export const lotu = (l, fiyat) => l.find((k) => Math.abs(k.fiyat - fiyat) < ESIT)?.lot ?? 0;

/** Bu fiyat ekrandaki kademelerin disinda mi? Oyleyse orada ne kadar emir oldugu bilinmez. */
export const gorunmez = (l, fiyat, alis) => !l.length || (alis ? fiyat < l.at(-1).fiyat - ESIT : fiyat > l.at(-1).fiyat + ESIT);

export class Emir {
  ondeki = null; // onumuzdeki lot; null: henuz bilinmiyor
  girisKademe = null; // siraya girdigimiz andaki kademe lotu
  dolan = 0;
  iptalT = null;
  bitti = false;
  #once = null; // kademenin onceki okumadaki lotu

  /** dis: gercek emir. Sirasi yine tahmin edilir ama dolumu ve bitisi Midas'tan ogrenilir (gercek.js).
   * yon: 'A' | 'S'. aktifT: emrin borsaya ulastigi an (gunun saniyesi). iptalPayi: iptallerin ne kadarinin onumuzden ciktigi varsayilir (1: orantili). */
  constructor({ yon, fiyat, lot, t, gecikmeSn, iptalPayi = 0.5, dis = false }) {
    Object.assign(this, { yon, fiyat, lot, t, dis, aktifT: dis ? Infinity : t + gecikmeSn, iptalPayi });
  }

  get kalan() { return this.lot - this.dolan; }
  /** 0: en on, 1: en arka. */
  get oran() { return this.ondeki === null || !this.girisKademe ? null : this.#once ? Math.min(1, this.ondeki / this.#once) : 0; }

  /** Ilk iptal istegi gecerlidir; yeni istekse true dondurur. */
  iptalEt(t, gecikmeSn) {
    if (this.iptalT !== null) return false;
    this.iptalT = this.dis ? t : t + gecikmeSn;
    return true;
  }

  /** Yeni okuma. islemler: onceki okumadan beri gecenler { t, fiyat, lot, yon }. Bu okumada dolan lotu dondurur. */
  isle(derinlik, islemler, simdi) {
    if (this.bitti || simdi < this.aktifT) return 0;
    const alis = this.yon === 'A';
    const [bizim, karsi] = alis ? [derinlik.alis, derinlik.satis] : [derinlik.satis, derinlik.alis];
    const gecti = (f) => (alis ? f < this.fiyat - ESIT : f > this.fiyat + ESIT); // fiyat bizi delip gecti
    const L = lotu(bizim, this.fiyat);
    const kapandi = karsi[0] && (alis ? karsi[0].fiyat <= this.fiyat + ESIT : karsi[0].fiyat >= this.fiyat - ESIT);

    if (this.ondeki === null) {
      if (!this.dis && this.iptalT !== null && simdi > this.iptalT) { this.bitti = true; return 0; } // sirasi hic gorunmeden cekildi
      if (kapandi) return this.#dol(this.kalan); // piyasa emir yoldayken geldi
      if (gorunmez(bizim, this.fiyat, alis)) return 0;
      this.ondeki = L; // en kotusu: gordugumuz herkes onumuzde
      this.girisKademe = L || 1;
      this.#once = L;
      return 0;
    }
    const son = this.dis ? Infinity : this.iptalT ?? Infinity;
    const l = islemler.filter((x) => x.t >= this.aktifT && x.t <= son);
    let dolan = 0;
    if (l.some((x) => gecti(x.fiyat)) || (kapandi && simdi <= son)) dolan = this.kalan;
    else {
      const q = l.filter((x) => Math.abs(x.fiyat - this.fiyat) < ESIT && x.yon !== this.yon).reduce((t, x) => t + x.lot, 0);
      const once = this.#once;
      const pay = once > 0 ? Math.min(1, this.ondeki / once) : 0;
      const yenen = Math.min(this.ondeki, q);
      dolan = Math.min(this.kalan, q - yenen);
      const iptal = Math.max(0, once - q - L);
      this.ondeki = Math.min(L, Math.max(0, this.ondeki - yenen - iptal * pay * this.iptalPayi));
    }
    if (!gorunmez(bizim, this.fiyat, alis)) this.#once = L;
    if (this.dis) return 0;
    if (dolan) this.#dol(dolan);
    if (simdi > son) this.bitti = true;
    return dolan;
  }

  #dol(n) {
    if (this.dis) return 0;
    this.dolan += n;
    if (!this.kalan) this.bitti = true;
    return n;
  }
}
