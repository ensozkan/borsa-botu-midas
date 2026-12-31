import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gozcu } from '../gozcu.js';
import { komutAyikla } from '../sunucu.js';

const kur = (kod) => { const d = mkdtempSync(path.join(os.tmpdir(), 'py-gozcu-')); const s = path.join(d, 'say.txt'); writeFileSync(s, ''); return { d, s, sayi: () => readFileSync(s, 'utf8').length, komut: ['-e', `require('fs').appendFileSync(${JSON.stringify(s)}, 'x');${kod}`] }; };
test('gozcu: cokeni yeniden acar, baska bot varsa birakir', async () => {
  const k = kur('process.exit(1)');
  await gozcu({ komut: k.komut, klasor: k.d, kilit: path.join(k.d, 'yok'), araMs: 10, surer: () => k.sayi() < 3 });
  assert.equal(k.sayi(), 3);
  const u = kur('process.exit(3)');
  assert.equal(await gozcu({ komut: u.komut, klasor: u.d, kilit: path.join(u.d, 'yok') }), 3);
  assert.equal(u.sayi(), 1);
});
test('gozcu: kilidi tazelemeyen donmus botu kapatip acar', async () => {
  const k = kur('setInterval(() => {}, 1000)');
  const kilit = path.join(k.d, 'kilit');
  writeFileSync(kilit, '');
  utimesSync(kilit, new Date(0), new Date(0));
  await gozcu({ komut: k.komut, klasor: k.d, kilit, kontrolMs: 400, donmaMs: 1000, araMs: 10, surer: () => k.sayi() < 2 });
  assert.equal(k.sayi(), 2);
});
test('panel komutu: taninmayan her sey reddedilir', () => {
  assert.deepEqual(komutAyikla('{"cevap":"oto","x":1}'), { cevap: 'oto' });
  assert.deepEqual(komutAyikla('{"cevap":"saat","ilkAlis":"10:15","sonAlis":"17:50","kapat":"17:52","gunlukEmir":1500,"x":1}'), { cevap: 'saat', ilkAlis: '10:15', sonAlis: '17:50', kapat: '17:52', gunlukEmir: 1500 });
  for (const [a, b, c, m] of [['09:50', '17:00', '17:10', /en erken 10:00/], ['10:15', '17:50', '17:56', /en geç 17:55/], ['12:00', '12:00', '13:00', /sonra olmalı/], ['10:15', '17:00', '16:00', /önce olamaz/], ['10:15', '25:00', '17:00', /saat hatalı/], ['10:15', '', '17:00', /saat hatalı/]]) assert.throws(() => komutAyikla(JSON.stringify({ cevap: 'saat', ilkAlis: a, sonAlis: b, kapat: c, gunlukEmir: 1500 })), m);
  for (const n of [0, 3001, 1.5, '150', undefined]) assert.throws(() => komutAyikla(JSON.stringify({ cevap: 'saat', ilkAlis: '10:15', sonAlis: '17:00', kapat: '17:10', gunlukEmir: n })), /emir sınırı/);
  for (const x of ['{}', '{"cevap":"al"}', '{"cevap":"hazirla","id":"a"}', 'x']) assert.throws(() => komutAyikla(x));
});
