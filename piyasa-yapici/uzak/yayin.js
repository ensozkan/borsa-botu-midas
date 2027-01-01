// PC tarafi: panelin ozetini sifreleyip yollar, yalnizca telefon bakarken. Telefondan panel komutlarini da alir; ayni sifreyi bilmeyen komut veremez.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { guvenliYaz } from '../../src/dosya.js';
import { ADRESLER, Mqtt } from './mqtt.js';
import { ac, anahtarlar, kokUret, muhurle } from './sifre.js';

const BAKIYOR_MS = 25000;
const KOMUT_MS = 30000; // telefon en cok bu kadar eski bir ekrana bakarak komut verebilir

/** Telefona gidecek kisim. Kurulum (klasor yollari, pencereler) ve eslesme durumu gitmez. */
export function uzakOzet(v) {
  const seyrelt = (l) => l.filter((p, i) => i === l.length - 1 || !i || Math.floor(p[0] / 15) !== Math.floor(l[i - 1][0] / 15));
  return { saat: v.saat, gun: v.gun, calisiyor: v.calisiyor, hisseler: v.hisseler, uyari: v.uyari, olaylar: v.olaylar.slice(0, 150), yaris: v.yaris, gunler: v.gunler,
    saatler: v.saatler, engel: v.engel, ayarlar: v.ayarlar, korunan: v.korunan, tarama: { ...v.tarama, l: v.tarama.l.slice(0, 40) }, gercek: v.gercek, cizgi: Object.fromEntries(Object.entries(v.cizgi).map(([h, l]) => [h, seyrelt(l)])) };
}

export class UzakYayin {
  #hatlar = []; #a = null; #bakan = new Map(); #zaman = null; #mesgul = false; #sira = 0; #basladi = 0; #komutlar = new Map(); #sonNo = new Map();

  /** komut(metin): panelin komut kapisi; olmazsa hata verir. */
  constructor({ veri, komut, dosya, yaz, adresler = ADRESLER, araMs = 2000 }) { Object.assign(this, { veri, komut, dosya, yaz, adresler, araMs }); }

  /** Kayitli eslesme varsa acar. Hata botu durdurmaz. */
  async basla() {
    try { if (existsSync(this.dosya)) await this.#kur(JSON.parse(readFileSync(this.dosya, 'utf8')).kok); } catch (e) { this.yaz(`UYARI: uzaktan takip acilamadi: ${e.message}`); }
  }

  async ayarla(sifre) {
    const kok = await kokUret(sifre);
    await this.#kur(kok);
    guvenliYaz(this.dosya, JSON.stringify({ kok }));
    this.yaz('Uzaktan takip acildi.');
  }

  sil() {
    this.kapat();
    rmSync(this.dosya, { force: true });
    this.yaz('Uzaktan takip kapatildi.');
  }

  async #kur(kok) {
    const a = await anahtarlar(kok);
    this.kapat();
    this.#a = a;
    this.#basladi = Date.now();
    this.#hatlar = this.adresler.map((adres) => { const h = new Mqtt(adres, { konu: `${a.kanal}/t`, mesaj: (d) => this.#geldi(a, h, d) }); return h; });
    this.#zaman = setInterval(() => this.#yolla(), this.araMs);
    this.#zaman.unref();
  }

  async #geldi(a, hat, d) {
    if (d.length > 4000) return;
    let x;
    try { x = await ac(a.tel, d); } catch { return; } // baskasinin mesaji
    if (a !== this.#a || typeof x?.n !== 'string' || x.n.length > 40) return;
    const yeni = !this.#bakan.has(x.n);
    this.#bakan.delete(x.n);
    this.#bakan.set(x.n, { hat, t: Date.now() });
    if (this.#bakan.size > 5) this.#bakan.delete(this.#bakan.keys().next().value);
    if (x.k) return this.#komutGeldi(a, hat, x);
    if (yeni) this.#yolla();
  }

  /**
   * k: { i: komut no, s: telefonun gordugu son verinin sirasi, g: panel komutu }. Aktaran ya da yavas internet bir mesaji iki kez ya da gec getirebilir:
   * ayni komut bir kez uygulanir, eski ekrana bakan ya da yeni komuttan sonra gelen eski komut uygulanmaz.
   */
  async #komutGeldi(a, hat, { n, k }) {
    if (!Number.isSafeInteger(k.i)) return;
    const ad = `${n}|${k.i}`;
    let is = this.#komutlar.get(ad);
    if (!is) {
      is = (async () => {
        if (!(k.s >= this.#basladi && Date.now() - k.s < KOMUT_MS)) throw new Error('Telefondaki veri eski kalmış, komut uygulanmadı. Yeniden dene.');
        if (k.i <= (this.#sonNo.get(n) ?? 0)) throw new Error('Bu komuttan sonra yenisi geldi, uygulanmadı.');
        this.#sonNo.set(n, k.i);
        this.yaz(`TELEFONDAN KOMUT: ${String(k.g?.cevap).slice(0, 20)}`);
        await this.komut(JSON.stringify(k.g));
      })().then(() => null, (e) => e.message);
      this.#komutlar.set(ad, is);
      for (const m of [this.#komutlar, this.#sonNo]) if (m.size > 100) m.delete(m.keys().next().value);
    }
    const hata = await is;
    if (a !== this.#a) return;
    hat.yayinla(`${a.kanal}/p`, await muhurle(a.pc, { n: [n], k: k.i, hata }));
    this.#yolla();
  }

  async #yolla() {
    for (const [n, b] of this.#bakan) if (Date.now() - b.t > BAKIYOR_MS) this.#bakan.delete(n);
    if (!this.#bakan.size || this.#mesgul) return;
    this.#mesgul = true;
    try {
      const a = this.#a;
      // n: telefonun rastgele numarasi geri doner, boylece eski bir kayit yeniymis gibi gosterilemez. s: sira geri gidemez.
      this.#sira = Math.max(Date.now(), this.#sira + 1);
      const d = await muhurle(a.pc, { n: [...this.#bakan.keys()], s: this.#sira, v: uzakOzet(this.veri()) });
      if (a === this.#a) for (const h of new Set([...this.#bakan.values()].map((b) => b.hat))) h.yayinla(`${a.kanal}/p`, d);
    } catch (e) { if (this.hata !== e.message) this.yaz(`UYARI: uzaktan takip: ${this.hata = e.message}`); } finally { this.#mesgul = false; }
  }

  durum() { return { acik: Boolean(this.#a), bagli: this.#hatlar.some((h) => h.bagli), bakiyor: this.#bakan.size > 0 }; }

  kapat() {
    clearInterval(this.#zaman);
    for (const h of this.#hatlar) h.kapat();
    this.#hatlar = [];
    this.#a = null;
    this.#bakan.clear();
  }
}
