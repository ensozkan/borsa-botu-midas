import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sayi } from '../src/sayi.js';
import { adimaUygun, dogrula } from '../src/dogrula.js';
import { devreOlabilir } from '../src/devre.js';
import { dol } from '../src/dolum.js';
import { mumlariAyikla } from '../src/grafik.js';
import { izinVar } from '../src/izin.js';
import { Kayit, yeniIslemler } from '../src/kayit.js';
import { kilitAl } from '../src/kilit.js';
import { calismaZamani } from '../src/takvim.js';
import { gecikme } from '../src/okuyucu.js';

test('sayi: Turkce bicim', () => {
  assert.equal(sayi('1.234.567'), 1234567);
  assert.equal(sayi('123,45'), 123.45);
  assert.equal(sayi('%12,5'), 12.5);
  assert.equal(sayi('1,2 Mn'), 1200000);
  assert.equal(sayi('45,10 TL'), 45.1);
  assert.equal(sayi('−1.500'), -1500);
  assert.equal(sayi('-'), null);
  assert.equal(sayi(''), null);
});

test('sayi: Veri Terminali ekranindaki karisik bicimler', () => {
  assert.equal(sayi('9,051', '.'), 9051);
  assert.equal(sayi('%19.12', '.'), 19.12);
  assert.equal(sayi('512.125'), 512125);
  assert.equal(sayi('382,85₺'), 382.85);
});

test('sayi: supheli bicimi tahmin etmez', () => {
  for (const x of ['123.45', '1.23.456', '12,3,4', 'abc', '12x']) assert.ok(Number.isNaN(sayi(x)), x);
  assert.equal(sayi('1,234.50', '.'), 1234.5);
  assert.ok(Number.isNaN(sayi('123,45', '.')));
});

test('fiyat adimi', () => {
  for (const x of [19.99, 20.02, 50.05, 123.4, 250.25, 500.5, 1001, 2502.5]) assert.ok(adimaUygun(x), String(x));
  for (const x of [20.01, 50.02, 123.45, 1000.5, 2501]) assert.ok(!adimaUygun(x), String(x));
});

const iyi = () => ({
  hisse: 'DENEM', son: 123.4,
  derinlik: { alis: [{ fiyat: 123.4, lot: 10 }, { fiyat: 123.3, lot: 5 }], satis: [{ fiyat: 123.5, lot: 7 }] },
  akd: { alan: [{ kurum: 'A', lot: 100, yuzde: 60 }], satan: [{ kurum: 'B', lot: 100, yuzde: 60 }] },
});

test('dogrula: tutarli veri gecer, bozuklar yakalanir', () => {
  assert.deepEqual(dogrula(iyi()), []);
  const bozuk = [
    (v) => { v.hisse = null; },
    (v) => { v.son = NaN; },
    (v) => { v.son = 45; },
    (v) => { v.derinlik.alis[0].lot = NaN; },
    (v) => { v.derinlik.alis[1].fiyat = 128.3; },
    (v) => { v.derinlik.satis[0].fiyat = 123.4; },
    (v) => { v.derinlik.satis[0].fiyat = 123.55; },
    (v) => { v.derinlik = { alis: [], satis: [] }; },
    (v) => { v.akd.alan.push({ kurum: 'A', lot: 5, yuzde: 1 }); },
    (v) => { v.akd.satan.push({ kurum: 'C', lot: 5, yuzde: 70 }); },
    (v) => { v.akd.alan = []; },
    (v) => { v.tavan = 120; v.taban = 100; },
    (v) => { v.takas = [{ kurum: 'A', lot: NaN, yuzde: 5 }]; },
    (v) => { v.islemler = [{ saat: '10:00', fiyat: 123.4, lot: 1, alan: 'A', satan: 'B' }]; },
  ];
  bozuk.forEach((boz, i) => {
    const v = iyi();
    boz(v);
    assert.notEqual(dogrula(v).length, 0, `bozuk ${i}`);
  });
});

test('yeniIslemler: tekrar yazmaz, kacani isaretler', () => {
  assert.deepEqual(yeniIslemler(undefined, [2, 1]), { yeni: [2, 1], bosluk: false });
  assert.deepEqual(yeniIslemler([3, 2, 1], [3, 2, 1]), { yeni: [], bosluk: false });
  assert.deepEqual(yeniIslemler([3, 2, 1], [5, 4, 3]), { yeni: [5, 4], bosluk: false });
  assert.deepEqual(yeniIslemler([2, 1], [3, 2, 1]), { yeni: [3], bosluk: false });
  assert.deepEqual(yeniIslemler([7, 7, 1], [7, 7, 7]), { yeni: [7], bosluk: false });
  assert.deepEqual(yeniIslemler([3, 2, 1], [9, 8, 7]), { yeni: [9, 8, 7], bosluk: true });
});

test('gecikme: Istanbul saatine gore', () => {
  const an = Date.UTC(2026, 11, 29, 10, 40, 0); // Istanbul 13:40:00
  assert.equal(gecikme('13:39:30', an), 30);
  assert.ok(Number.isNaN(gecikme('--:--', an)));
});

test('dolum kademeleri yer, sinirda durur', () => {
  const k = [{ fiyat: 10, lot: 5 }, { fiyat: 11, lot: 5 }, { fiyat: 12, lot: 5 }];
  assert.deepEqual(dol(k, 8, 11, true), { lot: 8, fiyat: (50 + 33) / 8 });
  assert.equal(dol(k, 100, 11, true).lot, 10);
  assert.equal(dol(k, 5, 9, true).lot, 0);
});

test('panel: Wi-Fi adresi yalnizca dogru anahtarla acilir', () => {
  const w = { port: 4175, wifi: '192.168.1.5', anahtar: 'gizli123' };
  assert.equal(izinVar({ ...w, host: 'localhost:4175' }), true);
  assert.equal(izinVar({ ...w, host: '192.168.1.5:4175', k: 'gizli123' }), true);
  for (const k of [null, '', 'gizli12', 'gizli124']) assert.equal(izinVar({ ...w, host: '192.168.1.5:4175', k }), false);
  assert.equal(izinVar({ ...w, host: 'kotu.example:4175', k: 'gizli123' }), false);
  assert.equal(izinVar({ port: 4175, wifi: null, anahtar: null, host: '192.168.1.5:4175', k: '' }), false);
});

test('kilit: calisan bot varken ikincisi alamaz, coken bottan kalani devralir', async () => {
  const dosya = path.join(os.tmpdir(), `kilit-${process.pid}`);
  writeFileSync(dosya, 'x');
  const canli = setInterval(() => utimesSync(dosya, new Date(), new Date()), 50);
  assert.equal(await kilitAl(dosya, { tazeleMs: 200, bayatMs: 5000 }), false);
  clearInterval(canli);
  assert.equal(await kilitAl(dosya, { tazeleMs: 200, bayatMs: 5000 }), true);
});

test('takvim: yalnizca is gunu seans saatinde calistirir', () => {
  const z = (x) => calismaZamani(Date.parse(`${x}+03:00`), '09:50', '17:50');
  assert.deepEqual(['2026-12-30T09:49:59', '2026-12-30T09:50:00', '2026-12-30T17:49:59', '2026-12-30T17:50:00', '2027-01-02T12:00:00', '2027-01-03T12:00:00'].map(z), [false, true, true, false, false, false]);
  // Yilbasi ve bayram kapali; arifede 12:28'e kadar.
  assert.deepEqual(['2027-01-01T11:00:00', '2027-01-04T11:00:00', '2027-03-08T12:00:00', '2027-03-08T12:30:00', '2027-03-09T11:00:00', '2027-10-29T11:00:00'].map(z), [false, true, true, false, false, false]);
});

test('devreOlabilir: bos kademe + islem yok + %5 esigine yakin; baska sorun ya da siradan fiyat degil', () => {
  const o = { hatalar: ['Derinlik bos'], gecikmeSn: 20, son: 10.76, tavan: 11.33, taban: 9.27 };
  assert.equal(devreOlabilir(o), true);
  assert.equal(devreOlabilir({ ...o, son: 9.8 }), true);
  assert.equal(devreOlabilir({ ...o, son: 10.4 }), false);
  assert.equal(devreOlabilir({ ...o, gecikmeSn: 3 }), false);
  assert.equal(devreOlabilir({ ...o, hatalar: ['Derinlik bos', 'x'] }), false);
  assert.equal(devreOlabilir({ ...o, hatalar: ['x'] }), false);
  assert.equal(devreOlabilir({ ...o, tavan: null, taban: null }), false);
  assert.equal(devreOlabilir(null), false);
});

test('grafik: yanit bugunun mumlarina ayiklanir', () => {
  const T = 11 * 3600;
  const bas = Date.parse('2026-12-30T00:00:00+03:00');
  const sn = (t) => bas / 1000 + t;
  const yanit = JSON.stringify({ type: 'chart_data', data: { data: { t: [sn(-3600), sn(T - 600), sn(T - 300)], o: [9, 10, 11], h: [9, 12, 13], l: [9, 8, 10], c: [9, 11, null], v: [1, 1000, 1] } } });
  const m = mumlariAyikla(yanit, bas);
  assert.deepEqual(m, [{ t: T - 600, o: 10, h: 12, l: 8, c: 11, v: 1000 }]);
  assert.deepEqual(mumlariAyikla('{"type":"chart_data","data":{"error":"x"}}', bas), []);
});

test('kayit: yedek asil kayitla ayni ve yenilenebilir', () => {
  const kok = mkdtempSync(path.join(os.tmpdir(), 'borsa-yedek-'));
  const k = new Kayit(path.join(kok, 'a.db'));
  const yedek = path.join(kok, 'yedek.db');
  for (const son of [10, 11]) {
    k.yaz({ zaman: son, hisse: 'DENEM', son, durum: 'gecerli', islemler: [] });
    k.yedekle(yedek);
  }
  const y = new DatabaseSync(yedek, { readOnly: true });
  assert.deepEqual(y.prepare('SELECT son FROM okuma ORDER BY id').all().map((x) => x.son), [10, 11]);
  y.close();
  k.kapat();
  rmSync(kok, { recursive: true, force: true });
});
