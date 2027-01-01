// Panel sunucusu. Bu bilgisayardan serbest; ayni Wi-Fi'daki telefondan yalnizca gizli anahtarli adresle (eski panelle ayni anahtar).
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { izinVar } from '../src/izin.js';
import { HESAPLAR, hisseDogrula, korunanDogrula, paraDogrula } from './ayarlar.js';
import { saatDogrula } from './saat.js';
import { sifreDogrula } from './uzak/sifre.js';

export function wifiAdresi() {
  const ozel = Object.entries(os.networkInterfaces()).flatMap(([ad, l]) => l.map((x) => ({ ad, ...x })))
    .filter((x) => x.family === 'IPv4' && !x.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address));
  return (ozel.find((x) => /wi-?fi|wlan/i.test(x.ad)) ?? ozel[0])?.address ?? null;
}

const KOMUTLAR = ['kapat', 'kart', 'oto', 'hazirla', 'sustur', 'saat', 'hisse', 'para', 'korunan', 'pencere', 'tara', 'uzak'];
export function komutAyikla(metin) {
  const x = JSON.parse(metin);
  if (!KOMUTLAR.includes(x?.cevap)) throw new Error('Komut tanınmadı.');
  if (x.cevap === 'hazirla' && !/^\d{1,6}$/.test(x.id)) throw new Error('Kart no hatalı.');
  if (x.cevap === 'hisse') return { cevap: 'hisse', hisseler: hisseDogrula(x.hisseler) };
  if (x.cevap === 'para') return { cevap: 'para', ...paraDogrula(x) };
  if (x.cevap === 'korunan') return { cevap: 'korunan', liste: korunanDogrula(x.liste) };
  if (x.cevap === 'pencere' && (!HESAPLAR.includes(String(x.no)) || typeof x.no !== 'number')) throw new Error('Hesap no hatalı.');
  if (x.cevap === 'pencere') return { cevap: 'pencere', no: x.no };
  if (x.cevap === 'uzak') return { cevap: 'uzak', sifre: x.sifre === null ? null : sifreDogrula(x.sifre) };
  if (x.cevap === 'saat') return { cevap: 'saat', ...saatDogrula(x) };
  return { cevap: x.cevap, ...(x.cevap === 'hazirla' ? { id: x.id } : {}) };
}

export function panelSunucusu({ port, sayfa, veri, komut, anahtarDosyasi, wifiVar = true, yaz }) {
  let wifi = null;
  let telefon = null;
  if (wifiVar && !existsSync(anahtarDosyasi)) writeFileSync(anahtarDosyasi, randomBytes(9).toString('base64url'));
  const anahtar = wifiVar ? readFileSync(anahtarDosyasi, 'utf8').trim() : null;

  function yanitla(i, c) {
    const yanit = (kod, tur, g) => c.writeHead(kod, { 'content-type': `${tur}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' }).end(g);
    try {
      const url = new URL(i.url, 'http://panel');
      if (!izinVar({ host: i.headers.host, k: url.searchParams.get('k'), port, wifi, anahtar })) return yanit(403, 'text/plain', 'Izin yok');
      if (i.method === 'POST' && url.pathname === '/komut') {
        if (i.headers['x-panel'] !== '1') return yanit(403, 'text/plain', 'Izin yok'); // baska bir site kullanici adina istek atamasin
        let g = '';
        i.setEncoding('utf8').on('data', (p) => { g += p; if (g.length > 1500) i.destroy(); }).on('end', async () => {
          try { await komut(komutAyikla(g)); yanit(200, 'text/plain', 'Tamam'); } catch (e) { yanit(400, 'text/plain', e.message); }
        });
        return;
      }
      if (i.method !== 'GET') return yanit(405, 'text/plain', 'Yok');
      if (url.pathname === '/veri') return yanit(200, 'application/json', JSON.stringify(veri()));
      if (url.pathname === '/') return yanit(200, 'text/html', readFileSync(sayfa));
      return yanit(404, 'text/plain', 'Yok');
    } catch (e) { yaz(`HATA: panel: ${e.message}`); return yanit(500, 'text/plain', 'Hata'); }
  }
  const yerel = http.createServer(yanitla).on('error', (e) => yaz(`UYARI: panel acilamadi: ${e.message}`)).listen(port, '127.0.0.1');
  function wifiBak() {
    const y = wifiAdresi();
    if (y === wifi) return;
    telefon?.close();
    telefon?.closeAllConnections();
    wifi = y;
    telefon = y && http.createServer(yanitla).on('error', (e) => yaz(`Telefon baglantisi acilamadi: ${e.message}`)).listen(port, y, () => yaz(`Telefon (ayni Wi-Fi): http://${y}:${port}/?k=${anahtar}`));
  }
  if (wifiVar) wifiBak();
  const nabiz = wifiVar ? setInterval(wifiBak, 15000) : null;
  return { kapat() { clearInterval(nabiz); for (const s of [yerel, telefon]) { s?.close(); s?.closeAllConnections(); } } };
}
