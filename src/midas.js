// Kullanicinin kendi Chrome'undaki acik Midas sayfasiyla konusur (midas-eklenti/): form doldurur, gonderir, iptal eder, okur.
// Bot Midas'a hic baglanmaz ve giris yapmaz: eklenti buradan is alir, sonucu geri yazar.
import { readFileSync } from 'node:fs';
import http from 'node:http';

const surum = () => JSON.parse(readFileSync(new URL('../midas-eklenti/manifest.json', import.meta.url), 'utf8')).version;

/** Eklentiyle konusan yerel sunucu. Ozel baslik sarti, web sitelerinin istek atmasini engeller. */
export class EklentiEkrani {
  #is = null; // verilmeyi bekleyen is
  #bekleyen = null; // eklentinin acik istegi
  #sonuclar = new Map();
  #sonIstek = 0;
  #no = 0;

  constructor({ korunan = [], port = 4174, sureMs = 20000, beklemeMs = 20000 } = {}) { Object.assign(this, { korunan, port, sureMs, beklemeMs }); }

  /** Hata metni ya da null dondurur; bot sunucu acilmasa da calisir. */
  dinle() {
    return new Promise((tamam) => {
      this.sunucu = http.createServer((i, c) => this.#yanitla(i, c));
      this.sunucu.once('error', (e) => tamam(e.message));
      this.sunucu.listen(this.port, '127.0.0.1', () => { this.port = this.sunucu.address().port; tamam(null); });
    });
  }

  kapat() { this.#ver(); this.sunucu?.close(); this.sunucu?.closeAllConnections(); }

  #ver() {
    const b = this.#bekleyen;
    if (!b) return;
    this.#bekleyen = null;
    clearTimeout(b.sayac);
    if (!this.#is) return b.c.writeHead(204).end();
    b.c.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(this.#is));
    this.#is = null;
  }

  #yanitla(i, c) {
    if (i.headers.host !== `127.0.0.1:${this.port}` || i.headers['x-midas-eklenti'] !== '1') return c.writeHead(403).end();
    this.#sonIstek = Date.now();
    this.eski = i.headers['x-midas-surum'] !== surum(); // dosyalar guncellendi, Chrome'daki eklenti yenilenmedi
    if (i.method === 'GET' && i.url === '/is') {
      this.#ver(); // eski istek kopmus olabilir
      const b = { c, sayac: setTimeout(() => { if (this.#bekleyen === b) this.#ver(); }, this.beklemeMs) };
      this.#bekleyen = b;
      c.on('close', () => { clearTimeout(b.sayac); if (this.#bekleyen === b) this.#bekleyen = null; });
      if (this.#is) this.#ver();
      return;
    }
    if (i.method !== 'POST' || i.url !== '/sonuc') return c.writeHead(404).end();
    let g = '';
    i.setEncoding('utf8').on('data', (p) => { g += p; if (g.length > 50000) i.destroy(); }).on('end', () => {
      try { const x = JSON.parse(g); this.#sonuclar.get(x.id)?.(x); c.writeHead(200).end(); } catch { c.writeHead(400).end(); }
    });
  }

  bagli = () => Boolean(this.#bekleyen) || Date.now() - this.#sonIstek < 40000;

  async iste(ne, arg = null) {
    if (!this.bagli()) throw new Error('Chrome eklentisi bağlı değil');
    const id = ++this.#no;
    const y = await new Promise((tamam) => {
      const sayac = setTimeout(() => { this.#is = null; tamam({ hata: 'Midas sayfası yanıt vermedi' }); }, this.sureMs);
      this.#sonuclar.set(id, (x) => { clearTimeout(sayac); tamam(x); });
      this.#is = { id, ne, arg: arg && { ...arg, bitis: Date.now() + this.sureMs } };
      this.#ver();
    });
    this.#sonuclar.delete(id);
    if (y.hata) throw new Error(y.hata);
    return y.sonuc;
  }

  /** hazir | giris | gorunum (grafik ya da Pozisyonlar yok) | sekme (Midas acik degil) | eski (eklenti yenilenmeli) | yenile (sayfa eklentiden once acilmis) | eklenti (bagli degil) */
  durum = async () => (!this.bagli() ? 'eklenti' : this.eski ? 'eski' : this.iste('durum'));
  formAcik = async (hisse) => (await this.iste('form'))?.hisse === hisse;
  oku = (hisse) => this.iste('oku', { hisse }); // { adet, maliyet, emirler: [{ lot, ad, fiyat }] (grafik cizgileri), liste: null | [{ id, durum, tip, yon, lot, fiyat, t }] (Emir gecmisi, bugun) }
  iptal = (hisse, emir, cift = false) => this.iste('iptal', { hisse, emir, cift }); // 'gitti' | 'belirsiz'
  gonder = (istek) => this.iste('gonder', istek); // 'gitti' | 'belirsiz'
  birak = () => this.iste('birak');
  async hazirla(istek) {
    if (this.korunan.includes(istek.hisse)) throw new Error(`${istek.hisse} korunan hisse`);
    return this.iste('hazirla', istek);
  }
}
