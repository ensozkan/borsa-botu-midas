import test from 'node:test';
import assert from 'node:assert/strict';
import { gunSonuclari, hisseDogrula, hisseListesi, korunanDogrula, paraDogrula } from '../ayarlar.js';
import { komutAyikla } from '../sunucu.js';

test('hisse secimi: bir, iki ya da uc hisse; ayni, hatali ve korunan hisse reddedilir', () => {
  assert.deepEqual(hisseDogrula({ 1: 'FROTO', 2: 'KCHOL', 4: 'X' }), { 1: 'FROTO', 2: 'KCHOL' });
  assert.deepEqual(hisseDogrula({ 1: 'FROTO', 2: 'KCHOL', 3: 'AKBNK' }), { 1: 'FROTO', 2: 'KCHOL', 3: 'AKBNK' });
  assert.deepEqual(hisseDogrula({ 1: 'FROTO', 2: '' }), { 1: 'FROTO' });
  for (const [x, m] of [[{ 1: '', 2: 'KCHOL' }, /boş/], [{ 1: 'FROTO', 2: 'FROTO' }, /iki kez/], [{ 1: 'FROTO', 2: 'KCHOL', 3: 'FROTO' }, /iki kez/], [{ 1: 'FROTO', 3: 'KCHOL' }, /önce 2/], [{ 1: 'froto' }, /kodu hatalı/], [{ 1: ['FROTO'] }, /kodu hatalı/], [undefined, /boş/]]) assert.throws(() => hisseDogrula(x), m);
  assert.throws(() => hisseDogrula({ 1: 'FROTO' }, ['FROTO']), /korunan/);
});
test('para sinirlari: sayi olmayan, asiri ve tutarsiz deger reddedilir', () => {
  const iyi = { butce: 1000, zarar: 50, stopTick: 8, dusus: true };
  assert.deepEqual(paraDogrula({ ...iyi, x: 1 }), iyi);
  for (const y of [{ butce: 99 }, { butce: '1000' }, { butce: 100001 }, { butce: NaN }, { zarar: 0 }, { zarar: 3001 }, { stopTick: 2 }, { stopTick: 31 }, { dusus: 1 }]) assert.throws(() => paraDogrula({ ...iyi, ...y }), JSON.stringify(y));
  assert.throws(() => paraDogrula({ ...iyi, zarar: 1001 }, 1), /toplam bütçeden/);
});
test('korunan liste ve panel komutlari', () => {
  assert.deepEqual(korunanDogrula(['AAAA', 'BBBB', 'AAAA']), ['AAAA', 'BBBB']);
  assert.deepEqual(korunanDogrula([]), []);
  for (const l of ['AAAA', ['a'], [1], Array(61).fill('AAAA')]) assert.throws(() => korunanDogrula(l));
  assert.deepEqual(komutAyikla('{"cevap":"hisse","hisseler":{"1":"FROTO","2":""}}'), { cevap: 'hisse', hisseler: { 1: 'FROTO' } });
  assert.deepEqual(komutAyikla('{"cevap":"pencere","no":2,"x":1}'), { cevap: 'pencere', no: 2 });
  for (const x of ['{"cevap":"pencere","no":4}', '{"cevap":"pencere","no":"1"}', '{"cevap":"para"}', '{"cevap":"hisse"}', '{"cevap":"korunan"}']) assert.throws(() => komutAyikla(x));
});
test('hisse listesi: hacme gore dizilir, uygun olmayanin nedeni yazar', () => {
  const s = (hisse, fiyat, degisim, hacim, isaretli = false) => ({ hisse, fiyat, degisim, hacim, isaretli });
  const l = hisseListesi([s('AAAA', 60, 1, 10), s('BBBB', 400, 1, 50), s('CCCC', 60, 9.5, 40), s('DDDD', 60, -1, 30), s('EEEE', 60, 1, 20, true), s('FFFF', 60, 1, 5), s('bozuk', 60, 1, 99)], { butce: 1000, parca: 5, korunan: ['FFFF'] });
  assert.deepEqual(l.map((x) => x.hisse), ['BBBB', 'CCCC', 'DDDD', 'EEEE', 'AAAA', 'FFFF']);
  assert.deepEqual(l.map((x) => Boolean(x.engel)), [true, true, false, true, false, true]);
  assert.deepEqual([l[2].not, l[2].lot], ['bugün düşüyor', 16]);
});
test('gun sonuclari: yalnizca satislar toplanir, bozuk satir atlanir', () => {
  const o = (gun, tur, hisse, kar) => JSON.stringify({ gun, tur, hisse, kar });
  const g = gunSonuclari([o('2027-01-04', 'alis', 'FROTO'), o('2027-01-04', 'satis', 'FROTO', 1), o('2027-01-04', 'satis', 'KCHOL', -3), o('2027-01-05', 'satis', 'FROTO', 2), '{"gun":"2027'].join('\n'));
  assert.deepEqual(g, [{ gun: '2027-01-05', satis: 1, kar: 2, hisseler: { FROTO: 2 } }, { gun: '2027-01-04', satis: 2, kar: -2, hisseler: { FROTO: 1, KCHOL: -3 } }]);
});
