// Uzaktan takip: sifreleme, aktarma ve telefon sayfasi. Internete cikmaz; aktarma sunucusunun yerine bu bilgisayarda kucuk bir tane calisir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { telefonSayfasi } from '../../telefon/sayfa.js';
import { komutAyikla } from '../sunucu.js';
import { Mqtt, paketAyir } from '../uzak/mqtt.js';
import { ac, anahtarlar, kokUret, muhurle } from '../uzak/sifre.js';
import { UzakYayin } from '../uzak/yayin.js';

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
async function olana(ne, kosul, ms = 8000) { for (const bas = Date.now(); Date.now() - bas < ms;) { if (await kosul()) return; await bekle(20); } assert.fail(`${ne} olmadi`); }

/** Kucuk MQTT sunucusu: abone, yayin, ping. gecen: aktarilan her mesaj, yabancinin gorecegi haliyle. */
async function aktarma(t) {
  const aboneler = new Set();
  const gecen = [];
  const soketler = [];
  const s = http.createServer();
  s.on('upgrade', (i, soket) => {
    soketler.push(soket);
    soket.on('error', () => {});
    soket.write(`HTTP/1.1 101 X\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Protocol: mqtt\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${i.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
    const yolla = (b) => { const d = Buffer.from(b); soket.write(Buffer.concat([d.length < 126 ? Buffer.from([0x82, d.length]) : Buffer.from([0x82, 126, d.length >> 8, d.length & 255]), d])); };
    const ben = { konu: null, yolla };
    aboneler.add(ben);
    soket.on('close', () => aboneler.delete(ben));
    let b = Buffer.alloc(0);
    soket.on('data', (x) => {
      b = Buffer.concat([b, x]);
      while (b.length >= 6) {
        let boy = b[1] & 127;
        let k = 2;
        if (boy === 126) { boy = b.readUInt16BE(2); k = 4; }
        if (b.length < k + 4 + boy) return;
        const op = b[0] & 15;
        const g = Buffer.from(b.subarray(k + 4, k + 4 + boy).map((y, j) => y ^ b[k + (j % 4)]));
        b = b.subarray(k + 4 + boy);
        if (op === 8) return soket.end();
        for (const { tur, govde } of paketAyir(new Uint8Array(g)).l) {
          const konu = (i0) => Buffer.from(govde.slice(i0 + 2, i0 + 2 + (govde[i0] << 8 | govde[i0 + 1]))).toString();
          if (tur === 1) yolla([0x20, 2, 0, 0]);
          else if (tur === 8) { ben.konu = konu(2); yolla([0x90, 3, govde[0], govde[1], 0]); }
          else if (tur === 12) yolla([0xd0, 0]);
          else if (tur === 3) { gecen.push({ konu: konu(0), veri: govde.slice(2 + konu(0).length) }); for (const a of aboneler) if (a.konu === konu(0)) a.yolla(g); }
        }
      }
    });
  });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  t.after(() => { s.closeAllConnections(); s.close(); });
  return { soketler, adres: `ws://127.0.0.1:${s.address().port}/mqtt`, gecen };
}

const OZET = () => ({ saat: '11:00:00', gun: '2027-01-04', calisiyor: true, hisseler: ['DENEM'], uyari: [], olaylar: [], yaris: [], gunler: [], saatler: { gunlukEmir: 500, ilkAlis: '10:00' }, gercek: null,
  cizgi: { DENEM: [[0, 1], [10, 2], [20, 3], [31, 4]] }, korunan: ['KORUN'], ayarlar: { butce: 1234 }, kurulum: { eklenti: 'C:\\Users\\birisi' }, tarama: { l: [] } });

function kur(t, adres, komut = () => {}) {
  const k = mkdtempSync(path.join(os.tmpdir(), 'uzak-'));
  const u = new UzakYayin({ veri: OZET, komut, dosya: path.join(k, 'uzak.json'), yaz: () => {}, adresler: [adres], araMs: 60 });
  t.after(() => { u.kapat(); rmSync(k, { recursive: true, force: true }); });
  return u;
}

async function telefon(t, adres, sifre, n = 'telefon-no') {
  const a = await anahtarlar(await kokUret(sifre));
  const gelen = [];
  const h = new Mqtt(adres, { konu: `${a.kanal}/p`, mesaj: async (d) => gelen.push(await ac(a.pc, d)) });
  t.after(() => h.kapat());
  await olana('telefon baglanir', () => h.bagli);
  return { a, h, gelen, sor: async (k = a.tel) => h.yayinla(`${a.kanal}/t`, await muhurle(k, { n })),
    komut: async (i, g, s = gelen.findLast((x) => x.v)?.s, k = a.tel) => h.yayinla(`${a.kanal}/t`, await muhurle(k, { n, k: { i, s, g } })) };
}

test('ayni sifre ayni kanali verir, baska sifre acamaz, bozulan veri reddedilir', async () => {
  const [a, b, c] = await Promise.all(['benim sifrem 1', '  benim sifrem 1 ', 'benim sifrem 2'].map(async (s) => anahtarlar(await kokUret(s))));
  assert.equal(a.kanal, b.kanal);
  assert.notEqual(a.kanal, c.kanal);
  const d = await muhurle(a.pc, { x: 'ğüş' });
  assert.deepEqual(await ac(b.pc, d), { x: 'ğüş' });
  await assert.rejects(ac(c.pc, d));
  await assert.rejects(ac(a.tel, d)); // telefonun anahtari PC'nin yerine gecemez
  d[20] ^= 1;
  await assert.rejects(ac(a.pc, d));
});

test('sifre kurali ve panel komutu', () => {
  assert.deepEqual(komutAyikla('{"cevap":"uzak","sifre":" benim sifrem "}'), { cevap: 'uzak', sifre: 'benim sifrem' });
  assert.deepEqual(komutAyikla('{"cevap":"uzak","sifre":null}'), { cevap: 'uzak', sifre: null });
  for (const s of ['"kisa"', '"aaaaaaaaaaaa"', '12345678', '{}']) assert.throws(() => komutAyikla(`{"cevap":"uzak","sifre":${s}}`), /Şifre/);
  assert.throws(() => komutAyikla('{"cevap":"uzak"}'), /Şifre/);
});

test('parca parca gelen MQTT paketleri birlesir', () => {
  const d = new Uint8Array([0x30, 5, 0, 1, 97, 1, 2, 0xd0, 0, 0x30, 9, 1]);
  const { l, kalan } = paketAyir(d);
  assert.deepEqual([l.length, l[0].tur, l[1].tur, [...kalan]], [2, 3, 13, [0x30, 9, 1]]);
  assert.equal(paketAyir(new Uint8Array([0x30, 0x80])).kalan.length, 2);
});

test('PC yalnizca dogru telefon bakarken yayin yapar; klasor yollari gitmez, aktaran icini goremez', async (t) => {
  const s = await aktarma(t);
  const u = kur(t, s.adres);
  await u.ayarla('benim sifrem 1');
  assert.ok(!readFileSync(u.dosya, 'utf8').includes('sifrem')); // sifrenin kendisi diske yazilmaz
  await olana('PC baglanir', () => u.durum().bagli);
  const tel = await telefon(t, s.adres, 'benim sifrem 1');
  await bekle(200);
  assert.equal(s.gecen.length, 0);

  await tel.sor(tel.a.pc); // yanlis anahtarla gelen mesaj
  tel.h.yayinla(`${tel.a.kanal}/t`, new Uint8Array(40));
  await bekle(200);
  assert.equal(tel.gelen.length, 0);

  await tel.sor();
  await olana('veri gelir', () => tel.gelen.length >= 2);
  const [x, y] = tel.gelen;
  assert.ok(x.n.includes('telefon-no') && y.s > x.s);
  assert.equal(x.v.saat, '11:00:00');
  assert.deepEqual(x.v.cizgi.DENEM, [[0, 1], [20, 3], [31, 4]]);
  assert.doesNotMatch(JSON.stringify(x), /birisi/);
  for (const g of s.gecen) assert.doesNotMatch(Buffer.from(g.veri).toString('latin1'), /DENEM|telefon-no|KORUN/);
  assert.equal(u.durum().bakiyor, true);

  u.sil();
  assert.equal(existsSync(u.dosya), false);
  await bekle(100);
  const once = tel.gelen.length;
  await tel.sor();
  await bekle(250);
  assert.equal(tel.gelen.length, once);
});

test('kayitli eslesme yeniden acilista surer; bozuk kayit botu durdurmaz', async (t) => {
  const s = await aktarma(t);
  const u = kur(t, s.adres);
  await u.ayarla('benim sifrem 1');
  u.kapat();
  await u.basla();
  await olana('PC yeniden baglanir', () => u.durum().bagli);
  const tel = await telefon(t, s.adres, 'benim sifrem 1');
  await tel.sor();
  await olana('veri gelir', () => tel.gelen.length > 0);
  const { writeFileSync } = await import('node:fs');
  u.kapat();
  writeFileSync(u.dosya, '{bozuk');
  await u.basla();
  assert.equal(u.durum().acik, false);
});

test('telefondan komut: bir kez uygulanir; eski, tekrarlanan ve yabanci komut uygulanmaz', async (t) => {
  const s = await aktarma(t);
  const gelen = [];
  const u = kur(t, s.adres, async (m) => { const g = JSON.parse(m); gelen.push(g.cevap); if (g.cevap === 'oto') throw new Error('Midas hazır değil.'); });
  await u.ayarla('benim sifrem 1');
  await olana('PC baglanir', () => u.durum().bagli);
  const tel = await telefon(t, s.adres, 'benim sifrem 1');
  await tel.sor();
  await olana('veri gelir', () => tel.gelen.length > 0);
  const cevap = (i) => tel.gelen.filter((x) => x.k === i).map((x) => x.hata);

  await tel.komut(10, { cevap: 'kart' });
  await tel.komut(10, { cevap: 'kart' }); // cevap gecikince telefon yeniden yollar
  await olana('iki cevap', () => cevap(10).length === 2);
  assert.deepEqual([gelen, cevap(10)], [['kart'], [null, null]]);

  await tel.komut(11, { cevap: 'oto' });
  await olana('hata doner', () => cevap(11).length === 1);
  assert.deepEqual(cevap(11), ['Midas hazır değil.']);

  await tel.komut(13, { cevap: 'kapat' });
  await tel.komut(12, { cevap: 'oto' }); // yolda geciken eski komut kapatmayi geri alamaz
  await olana('gec kalan reddedilir', () => cevap(12).length === 1);
  assert.match(cevap(12)[0], /yenisi geldi/);

  await tel.komut(14, { cevap: 'oto' }, Date.now() - 40000);
  await tel.komut(15, { cevap: 'oto' }, undefined, tel.a.pc);
  await olana('eski ekran reddedilir', () => cevap(14).length === 1);
  assert.match(cevap(14)[0], /eski kalmış/);
  await bekle(150);
  assert.deepEqual([gelen, cevap(15)], [['kart', 'oto', 'kapat'], []]);

  // Kaydedilen mesajlar PC yeniden acilinca da ise yaramaz.
  const eski = s.gecen.filter((g) => g.konu.endsWith('/t'));
  u.kapat();
  await u.basla();
  await olana('PC yeniden baglanir', () => u.durum().bagli);
  for (const g of eski) tel.h.yayinla(g.konu, g.veri);
  await bekle(300);
  assert.deepEqual(gelen, ['kart', 'oto', 'kapat']);
});

test('baglanti kopunca yeniden baglanir, uyan beklemeyi kisaltir', async (t) => {
  const s = await aktarma(t);
  const h = new Mqtt(s.adres, { konu: 'x', mesaj: () => {} });
  t.after(() => h.kapat());
  await olana('baglanir', () => h.bagli);
  s.soketler.forEach((x) => x.destroy());
  await olana('koptugunu gorur', () => !h.bagli);
  h.uyan();
  await olana('hemen baglanir', () => h.bagli, 1200);
});

test('telefon sayfasi panelden uretilir', () => {
  const s = telefonSayfasi(readFileSync(path.join(import.meta.dirname, '..', 'panel.html'), 'utf8').replaceAll('\r\n', '\n'));
  assert.ok(s.indexOf('window.fetch=') < s.indexOf('async function dongu'));
  for (const x of ['id="esles"', 'id="eslesSil"', 'src="uzak.js"', '#kurulum,[data-s=uzak]{display:none']) assert.ok(s.includes(x), x);
});
