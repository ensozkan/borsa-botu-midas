// WebSocket uzerinden en sade MQTT 3.1.1: abone ol, yayinla, kopunca yeniden baglan. Hem Node'da hem telefondaki sayfada calisir.
// Ucretsiz ortak sunucular: yalnizca sifreli veri gecer. Ikisi birden durursa uzaktan takip durur, bot etkilenmez.
export const ADRESLER = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

const yazi = new TextEncoder();
const metin = (m) => { const b = yazi.encode(m); return [b.length >> 8, b.length & 255, ...b]; };
function paket(tur, ...parcalar) {
  let boy = parcalar.reduce((a, p) => a + p.length, 0);
  const bas = [tur];
  do { let x = boy & 127; boy >>= 7; if (boy) x |= 128; bas.push(x); } while (boy);
  const y = new Uint8Array(bas.length + parcalar.reduce((a, p) => a + p.length, 0));
  let i = 0;
  for (const p of [bas, ...parcalar]) { y.set(p, i); i += p.length; }
  return y;
}

/** Tampondaki tam paketleri ayirir; yarim kalan sonraki parcayi bekler. */
export function paketAyir(d) {
  const l = [];
  let i = 0;
  while (i + 2 <= d.length) {
    let boy = 0;
    let k = 0;
    let x;
    do {
      if (i + 1 + k >= d.length) return { l, kalan: d.slice(i) };
      if (k === 4) throw new Error('MQTT boyu hatali');
      x = d[i + 1 + k];
      boy += (x & 127) * 128 ** k++;
    } while (x & 128);
    const bas = i + 1 + k;
    if (bas + boy > d.length) break;
    l.push({ tur: d[i] >> 4, bayrak: d[i] & 15, govde: d.slice(bas, bas + boy) });
    i = bas + boy;
  }
  return { l, kalan: d.slice(i) };
}

export class Mqtt {
  #ws = null; #tampon = new Uint8Array(); #son = 0; #bekle = 2000; #tekrar = null; #nabiz; #bitti = false;
  bagli = false;

  /** mesaj(Uint8Array): abone olunan konuya gelen veri. durum(): baglanti degisince. */
  constructor(adres, { konu, mesaj, durum = () => {} }) {
    Object.assign(this, { adres, konu, mesaj, durum });
    this.#nabiz = setInterval(() => {
      if (!this.#ws) return;
      if (Date.now() - this.#son > 50000) return this.#koptu(this.#ws); // uykudan uyaninca baglanti olu kalabilir
      if (this.bagli) this.#yolla(paket(0xc0));
    }, 20000);
    this.#nabiz.unref?.();
    this.#baglan();
  }

  #baglan() {
    if (this.#bitti) return;
    let ws;
    try { ws = new WebSocket(this.adres, 'mqtt'); } catch { return this.#sonra(); }
    this.#ws = ws;
    this.#son = Date.now();
    this.#tampon = new Uint8Array();
    ws.binaryType = 'arraybuffer';
    const no = crypto.getRandomValues(new Uint32Array(3)).reduce((a, x) => a + x.toString(36), 'bt');
    ws.onopen = () => this.#yolla(paket(0x10, metin('MQTT'), [4, 2, 0, 60], metin(no.slice(0, 22))));
    ws.onmessage = (e) => { if (ws === this.#ws) try { this.#geldi(new Uint8Array(e.data)); } catch { this.#koptu(ws); } };
    ws.onclose = ws.onerror = () => this.#koptu(ws);
  }

  #geldi(d) {
    this.#son = Date.now();
    const t = new Uint8Array(this.#tampon.length + d.length);
    t.set(this.#tampon);
    t.set(d, this.#tampon.length);
    if (t.length > 4_000_000) throw new Error('MQTT verisi cok buyuk');
    const { l, kalan } = paketAyir(t);
    this.#tampon = kalan;
    for (const { tur, bayrak, govde } of l) {
      if (tur === 2) { if (govde[1] !== 0) throw new Error('MQTT reddedildi'); this.#yolla(paket(0x82, [0, 1], metin(this.konu), [0])); }
      else if (tur === 9) { if (govde[2] === 128) throw new Error('MQTT aboneligi reddedildi'); this.bagli = true; this.#bekle = 2000; this.durum(); }
      else if (tur === 3) this.mesaj(govde.slice(2 + (govde[0] << 8 | govde[1]) + (bayrak & 6 ? 2 : 0)));
    }
  }

  #yolla(p) { if (this.#ws?.readyState === 1) this.#ws.send(p); }

  #koptu(ws) {
    if (ws !== this.#ws) return;
    this.#ws = null;
    try { ws.close(); } catch { /* zaten kapali */ }
    const once = this.bagli;
    this.bagli = false;
    if (once) this.durum();
    this.#sonra();
  }

  #sonra() {
    if (this.#bitti) return;
    clearTimeout(this.#tekrar);
    this.#tekrar = setTimeout(() => this.#baglan(), this.#bekle);
    this.#tekrar.unref?.();
    this.#bekle = Math.min(this.#bekle * 2, 30000);
  }

  /** Telefon uyaninca: olmus baglantiyi beklemeden yenile. */
  uyan() {
    if (this.#bitti || (this.#ws && Date.now() - this.#son < 30000)) return;
    this.#bekle = 100;
    if (this.#ws) this.#koptu(this.#ws); else this.#sonra();
  }

  yayinla(konu, veri) { if (this.bagli) this.#yolla(paket(0x30, metin(konu), veri)); }

  kapat() {
    this.#bitti = true;
    clearInterval(this.#nabiz);
    clearTimeout(this.#tekrar);
    this.#yolla(paket(0xe0));
    const ws = this.#ws;
    this.#ws = null;
    this.bagli = false;
    try { ws?.close(); } catch { /* zaten kapali */ }
  }
}
