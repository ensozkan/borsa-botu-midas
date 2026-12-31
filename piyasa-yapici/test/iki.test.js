import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IkiMotor } from '../iki.js';

const dosya = JSON.parse(readFileSync(new URL('../ayar.json', import.meta.url), 'utf8'));
const f = (x) => Number(x.toFixed(2));
const T = 11 * 3600;
function kur(kote = {}, risk = {}) {
  const m = new IkiMotor({ ...dosya, kote: { ...dosya.kote, parca: 2, kademe: 2, donusTick: null, cekTick: null, ...kote }, risk: { ...dosya.risk, hisseBasiTL: 5000, ...risk } });
  const s = m.hal('FROTO');
  let t = T;
  const seviye = (a, y) => Array.from({ length: 12 }, (_, i) => ({ fiyat: f(a + y * i * 0.05), lot: 1000 }));
  /** n saniye boyunca en iyi alis a; son saniyede yeni islemler. */
  const git = (a, n = 1, islem = [], ek = {}) => {
    for (let i = 0; i < n; i++) {
      t++;
      m.isle({ hisse: 'FROTO', t, derinlik: { alis: seviye(a, -1), satis: seviye(a + 0.05, 1) }, yeni: i === n - 1 ? islem.map(([fiyat, lot, yon]) => ({ t, fiyat, lot, yon })) : [], tavan: 68, taban: 56, ...ek });
      const satilan = s.satislar.filter((e) => !e.bitti).reduce((x, e) => x + e.kalan, 0);
      const yuk = s.lot + s.alislar.filter((e) => !e.bitti).reduce((x, e) => x + e.kalan, 0);
      assert.ok(satilan <= s.lot, 'elde olandan fazla satis');
      assert.ok(yuk * a <= m.ayar.risk.hisseBasiTL * 1.01, 'butce asildi');
      for (const l of [s.alislar, s.satislar]) assert.equal(new Set(l.map((e) => e.fiyat)).size, l.length, 'ayni fiyata iki emir');
    }
  };
  return { m, s, git, saat: (x) => { t = x; } };
}
const canli = (l) => l.filter((e) => e.iptalT === null).map((e) => e.fiyat);

test('iki: malsizken alis koyar; alinca iki tarafta durur; makasi kazanip yeniden baslar', () => {
  const { m, s, git } = kur();
  git(62, 6);
  assert.deepEqual([canli(s.alislar), canli(s.satislar)], [[62, 61.95], []]);
  git(62, 1, [[62, 1040, 'S']]);
  assert.equal(s.lot, 40);
  assert.deepEqual(canli(s.satislar), [62.05]);
  git(62, 6);
  git(62, 1, [[62.05, 1040, 'A']]);
  assert.equal(s.lot, 0);
  assert.ok(Math.abs(m.kar - 2) < 1e-6);
  git(62, 1);
  assert.ok(canli(s.alislar).includes(62));
});
test('iki: mal yokken satis koymaz, stok dolunca alis koymaz', () => {
  const { s, git } = kur();
  git(62, 6);
  git(61.9, 1, [[61.9, 10, 'S']]); // ikisini de delip gecti
  assert.equal(s.lot, 80);
  assert.equal(s.alislar.length, 0);
  assert.deepEqual(canli(s.satislar), [61.95, 62]);
});
test('iki: fiyat uzaklasinca eski emri ceker, yenisini one koyar', () => {
  const { s, git } = kur();
  git(62, 6);
  git(62.5, 8);
  assert.deepEqual(canli(s.alislar), [62.5, 62.45]);
});
test('iki: donus kurali yalnizca dususten sonra en iyi fiyata alis koyar', () => {
  const { s, git } = kur({ donusTick: 1.5, cekTick: 0, stokEgimi: 0 });
  git(62.2, 5);
  assert.deepEqual(canli(s.alislar), [62.15]);
  const y = kur({ donusTick: 1.5, cekTick: 0, stokEgimi: 0 });
  y.git(62.2, 1);
  y.git(62, 2);
  assert.ok(canli(y.s.alislar).includes(62));
});
test('iki: stop, gunluk zarar siniri ve gun sonu elde mal birakmaz; veri kesilince alis cekilir', () => {
  const a = kur();
  a.git(62, 6); a.git(61.9, 1, [[61.9, 10, 'S']]); a.git(61.5, 12);
  assert.equal(a.s.lot, 0);
  assert.equal(a.m.kapanan.at(-1).neden, 'stop');
  a.git(61.5, 5);
  assert.equal(a.s.alislar.length, 0); // stop sonrasi bekleme
  const z = kur({}, { gunlukZararTL: 5 });
  z.git(62, 6); z.git(61.9, 1, [[61.9, 10, 'S']]); z.git(61.85, 12);
  assert.equal(z.s.lot, 0);
  assert.equal(z.m.kapanan.at(-1).neden, 'günlük zarar sınırı');
  z.git(61.85, 5);
  assert.equal(z.s.alislar.length, 0);
  const g = kur();
  g.git(62, 6); g.git(62, 1, [[62, 1040, 'S']]);
  g.saat(17 * 3600 + 16 * 60); g.git(62, 8);
  assert.equal(g.s.alislar.length, 0);
  assert.equal(g.s.lot, 40);
  g.saat(17 * 3600 + 40 * 60); g.git(62, 12);
  assert.equal(g.s.lot, 0);
  assert.equal(g.m.kapanan.at(-1).neden, 'gün sonu');
  const v = kur();
  v.git(62, 6); v.m.kor('FROTO', T + 6 + 11);
  assert.deepEqual(canli(v.s.alislar), []);
});
test('iki: yeniden baslatinca mal ve sonuc korunur', () => {
  const { m, git } = kur();
  git(62, 6); git(62, 1, [[62, 1040, 'S']]);
  const y = new IkiMotor(dosya);
  y.geriYukle(JSON.parse(JSON.stringify(m.disariAl())));
  assert.equal(y.hal('FROTO').lot, 40);
  assert.equal(y.hal('FROTO').maliyet, 62);
});
test('iki: dususte alis yapmaz, eldekini satmaya devam eder; dusus yariya inince yeniden alir', () => {
  const { m, s, git } = kur({ dusus: { dk: 60, yuzde: 0.25 } });
  git(62, 6);
  git(62, 1, [[62, 1040, 'S']]);
  assert.equal(s.lot, 40);
  git(61.95, 100); // %0,08: yatay sayilir
  assert.ok(canli(s.alislar).length > 0);
  git(61.8, 100); // %0,32 dustu ama gecmis 5 dakikadan kisa: yon soylenmez
  assert.equal(s.dusuyor, false);
  git(61.8, 100);
  assert.deepEqual([s.dusuyor, canli(s.alislar), s.durum], [true, [], 'son 60 dakikada düştü, alış yok']);
  assert.ok(s.lot > 0 && canli(s.satislar).length > 0);
  const lot = s.lot;
  git(61.75, 60);
  assert.equal(s.lot, lot);
  git(61.9, 30); // %0,16: yariya inmedi, sinirda acip kapamaz
  assert.deepEqual(canli(s.alislar), []);
  git(61.95, 30);
  assert.ok(canli(s.alislar).length > 0);
  m.ayar.kote.dusus = null;
  git(61.6, 30);
  assert.equal(s.lot, 80); // kural kapaliyken dususte alir
});
test('iki: dusus eski gecmisi unutur; yeniden baslayinca verilen gecmisle hemen calisir', () => {
  const { s, git } = kur({ dusus: { dk: 10, yuzde: 0.25 } });
  git(62, 310);
  git(61.8, 30);
  assert.equal(s.dusuyor, true);
  git(61.8, 640); // 10 dakikadir ayni fiyat: artik yatay
  assert.equal(s.dusuyor, false);
  const y = kur({ dusus: { dk: 60, yuzde: 0.25 } });
  y.m.gecmisVer('FROTO', [[T - 1800, 62.4], [T - 900, 62.2]]);
  y.git(62, 6);
  assert.deepEqual([y.s.dusuyor, y.s.alislar.length], [true, 0]);
});
