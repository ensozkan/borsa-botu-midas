import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Emir } from '../sira.js';
import { Motor } from '../motor.js';

const ayar = JSON.parse(readFileSync(new URL('../ayar.json', import.meta.url), 'utf8'));
ayar.risk.hisseBasiTL = 5000;
const f = (x) => Number(x.toFixed(2));
/** En iyi alis `a`, satis bir adim ustte; adim 0,05 (FROTO). */
const defter = (a, lot = 1000, ozel = {}) => ({ alis: Array.from({ length: 12 }, (_, i) => f(a - i * 0.05)).map((x) => ({ fiyat: x, lot: ozel[x] ?? lot })), satis: Array.from({ length: 12 }, (_, i) => f(a + 0.05 + i * 0.05)).map((x) => ({ fiyat: x, lot: ozel[x] ?? lot })) });
const islem = (t, fiyat, lot, yon) => ({ t, fiyat, lot, yon });
const T = 11 * 3600;
const emir = (ek) => new Emir({ yon: 'A', fiyat: 62, lot: 40, t: 0, gecikmeSn: 0, ...ek });

test('sira: en arkadan girer, ancak onundekiler bitince dolar', () => {
  const e = emir();
  assert.equal(e.isle(defter(62), [], 1), 0);
  assert.equal(e.ondeki, 1000);
  assert.equal(e.isle(defter(62, 400), [islem(2, 62, 600, 'S')], 2), 0);
  assert.equal(e.ondeki, 400);
  assert.equal(e.isle(defter(62, 100), [islem(3, 62, 410, 'S')], 3), 10);
  assert.equal(e.isle(defter(62, 100), [islem(4, 62, 50, 'S')], 4), 30);
  assert.ok(e.bitti);
});
test('sira: arkaya gelen emir yerimizi bozmaz, alici islemi sirayi eritmez, iptal yarim sayilir', () => {
  const e = emir();
  e.isle(defter(62), [], 1);
  e.isle(defter(62, 5000), [islem(2, 62, 500, 'A')], 2);
  assert.equal(e.ondeki, 1000);
  assert.equal(e.oran, 0.2);
  e.isle(defter(62, 4000), [], 3); // 1000 lot iptal, onumuzdeki pay %20, yarisi
  assert.equal(e.ondeki, 900);
});
test('sira: fiyat delip gecerse dolar; iptalden sonraki islem doldurmaz; yoldaki emir sirada degildir', () => {
  const e = emir();
  e.isle(defter(62), [], 1);
  assert.equal(e.isle(defter(61.9), [islem(2, 61.95, 10, 'S')], 2), 40);
  const i = emir();
  i.isle(defter(62), [], 1);
  i.iptalEt(1, 3);
  assert.equal(i.isle(defter(61.9), [islem(9, 61.95, 10, 'S')], 9), 0);
  assert.ok(i.bitti);
  const y = emir({ gecikmeSn: 4 });
  y.isle(defter(62), [], 2);
  assert.equal(y.ondeki, null);
});

function kur(ek = {}) {
  const olay = [];
  const m = new Motor({ ...ayar, ...ek }, (e) => olay.push(e));
  return { m, olay, ver: (t, a, yeni = [], ozel) => m.isle({ hisse: 'FROTO', t, derinlik: defter(a, 1000, ozel), yeni, tavan: 68, taban: 56 }) };
}
test('sira: ekranda gorunmeyen emir de iptal edilebilir', () => {
  const e = emir({ fiyat: 60 });
  e.isle(defter(62), [], 1);
  e.iptalEt(1, 3);
  e.isle(defter(62), [], 5);
  assert.ok(e.bitti);
});
test('motor: emirleri uzaga koyar, butceyi asmaz', () => {
  const { m, ver } = kur();
  ver(T, 62); ver(T + 5, 62);
  const s = m.hal('FROTO');
  assert.deepEqual(s.alislar.map((e) => e.fiyat), [61.8, 61.7]);
  assert.ok(s.alislar.reduce((t, e) => t + e.lot * e.fiyat, 0) <= ayar.risk.hisseBasiTL);
});
test('motor: fiyat gelince arkadaki emri ceker, ondekini tutar', () => {
  for (const [lot, cekilir] of [[1000, true], [9000, false]]) {
    const { m, ver } = kur();
    ver(T, 62); ver(T + 5, 62);
    const e = m.hal('FROTO').alislar[0];
    ver(T + 6, 62, [], { 61.8: lot });
    ver(T + 7, 61.85, [], { 61.8: lot });
    assert.equal(e.iptalT !== null, cekilir);
  }
});
test('motor: dolunca hedefe satis koyar, hedefte satar; stopta zararina cikar ve bekler', () => {
  const al = () => {
    const k = kur();
    k.ver(T, 62); k.ver(T + 5, 62); k.ver(T + 6, 61.8, [], { 61.8: 9000 });
    k.ver(T + 7, 61.8, [islem(T + 7, 61.8, 1040, 'S')], { 61.8: 8000 });
    return k;
  };
  const { m, ver } = al();
  const s = m.hal('FROTO');
  assert.equal(s.lot, 40);
  assert.equal(s.satis.fiyat, 61.95);
  ver(T + 12, 61.85); ver(T + 14, 62, [islem(T + 13, 62, 10, 'A')]);
  assert.equal(m.kapanan[0].neden, 'hedef');
  assert.ok(Math.abs(m.kar - 40 * 0.15) < 1e-6);
  const z = al();
  for (let i = 8; i < 20; i++) z.ver(T + i, 61.2);
  assert.equal(z.m.kapanan.at(-1).neden, 'stop');
  assert.ok(z.m.kar < 0);
  assert.equal(z.m.hal('FROTO').lot, 0);
  assert.equal(z.m.hal('FROTO').durum, 'stop sonrası bekleme');
});
test('motor: veri kesilince ceker, gun sonunda elde mal birakmaz, zarar sinirinda durur', () => {
  const { m, ver } = kur();
  ver(T, 62); ver(T + 5, 62);
  m.kor('FROTO', T + 12);
  assert.ok(m.hal('FROTO').alislar.every((e) => e.iptalT === null));
  m.kor('FROTO', T + 20);
  assert.ok(m.hal('FROTO').alislar.every((e) => e.iptalT !== null));
  const g = kur();
  Object.assign(g.m.hal('FROTO'), { lot: 40, maliyet: 62, girisT: 17 * 3600 + 2300 });
  for (let i = 0; i < 12; i++) g.ver(17 * 3600 + 2400 + i, 62);
  assert.equal(g.m.hal('FROTO').lot, 0);
  assert.equal(g.m.hal('FROTO').alislar.length, 0);
  const z = kur();
  z.m.kapanan.push({ kar: -ayar.risk.gunlukZararTL });
  z.ver(T, 62);
  assert.equal(z.m.hal('FROTO').durum, 'günlük zarar sınırı');
});
test('motor: yeniden baslatinca mal ve sonuc korunur', () => {
  const { m } = kur();
  Object.assign(m.hal('FROTO'), { lot: 40, maliyet: 62, girisT: T });
  const y = kur().m;
  y.geriYukle(JSON.parse(JSON.stringify(m.disariAl())));
  assert.equal(y.hal('FROTO').lot, 40);
});
