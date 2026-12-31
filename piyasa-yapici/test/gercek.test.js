// Emir surucusu, bellekteki sahte Midas ile. Gercek Midas'a dokunmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GercekMasa } from '../gercek.js';

const dosya = JSON.parse(readFileSync(new URL('../ayar.json', import.meta.url), 'utf8'));
const ayar = { ...dosya, gercek: { ...dosya.gercek, hisseBasiTL: 5000 }, kote: { ...dosya.kote, parca: 2, kademe: 2, donusTick: null, cekTick: null } }; // 62 TL'de 2 x 40 lot
const f = (x) => Number(x.toFixed(2));
const seviye = (a, y) => Array.from({ length: 12 }, (_, i) => ({ fiyat: f(a + y * i * 0.05), lot: 1000 }));

/** emirler: bekleyen gercek emirler. Listede (Emir gecmisi) her emrin kimligi ve durumu durur; cizim yalnizca grafigi bozar. */
class SahteMidas {
  cizim = null; adetGec = 0; #adetler = []; #satir = new Map(); saat = () => 0;
  adet = 0; emirler = []; form = null; gonderilen = []; iptaller = []; bozuk = {}; gizli = new Set();
  async durum() { return this.bozuk.durum ?? 'hazir'; }
  liste() {
    for (const e of this.emirler) if (!this.#satir.has(e)) this.#satir.set(e, { id: `m${this.#satir.size}`, durum: 'Bekliyor', tip: 'Limit', yon: /Sat/.test(e.ad) ? 'S' : 'A', lot: e.lot, fiyat: e.fiyat, t: this.saat() });
    for (const [e, r] of this.#satir) if (r.durum === 'Bekliyor' && !this.emirler.includes(e)) r.durum = e.lot ? 'İptal edildi' : 'Gerçekleşti';
    return [...this.#satir].filter(([e]) => !this.gizli.has(e)).map(([, r]) => ({ ...r })).reverse();
  }
  satir(e) { this.liste(); return this.#satir.get(e); }
  async oku() {
    if (this.bozuk.oku) throw new Error('okunamadı');
    this.#adetler.push([this.saat(), this.adet]);
    const eski = this.#adetler.findLast(([t]) => t <= this.saat() - this.adetGec) ?? this.#adetler[0];
    return { adet: eski[1], maliyet: null, emirler: (this.cizim?.() ?? this.emirler).map((e) => ({ ...e })), liste: this.bozuk.liste ? null : this.liste() };
  }
  async formAcik(h) { return this.form?.hisse === h; }
  async birak() { this.form = null; }
  async hazirla(i) { if (this.bozuk.hazirla) throw new Error('form açılmadı'); this.form = i; this.bozuk.araya?.(); }
  async gonder(i) { assert.deepEqual(this.form, i); this.kullaniciBasti(); return this.bozuk.gonder ?? 'gitti'; }
  kullaniciBasti() { const i = this.form; this.form = null; this.gonderilen.push(i); if (!this.bozuk.kaybol) { this.emirler.push({ lot: i.lot, ad: i.yon === 'al' ? 'Limit Al' : 'Limit Sat', fiyat: i.fiyat }); this.liste(); } }
  async iptal(_, e) { this.iptaller.push(e); if (this.bozuk.iptal) return this.bozuk.iptal; this.emirler = this.emirler.filter((x) => x.fiyat !== e.fiyat || x.ad !== e.ad); return 'gitti'; }
  dol(fiyat, lot) { this.liste(); const e = this.emirler.find((x) => x.fiyat === fiyat); const n = lot ?? e.lot; e.lot -= n; if (!e.lot) this.emirler = this.emirler.filter((x) => x !== e); this.adet += /Sat/.test(e.ad) ? -n : n; }
}
function kur(ek = {}) {
  const k = { t: 11 * 3600, a: 62, midas: new SahteMidas(), alarm: 0, kayit: [] };
  k.g = new GercekMasa({ ayar, hisseler: ['FROTO'], ekran: k.midas, simdi: () => k.t, alarm: () => { k.alarm++; }, kaydet: () => k.kayit.push(k.g.mod), ...ek });
  k.midas.saat = () => k.t;
  k.s = k.g.motor.hal('FROTO');
  k.oku = () => k.g.isle({ hisse: 'FROTO', t: k.t, derinlik: { alis: seviye(k.a, -1), satis: seviye(k.a + 0.05, 1) }, yeni: [], tavan: 68, taban: 56 });
  k.ilerle = async (n) => { for (let i = 0; i < n; i++) { k.t++; k.oku(); await k.g.tur(); } };
  return k;
}
const oto = async () => { const k = kur(); k.oku(); await k.g.komut({ cevap: 'oto' }); await k.ilerle(4); return k; };

test('kapaliyken hicbir sey gonderilmez', async () => {
  const k = kur();
  await k.ilerle(20);
  assert.equal(k.g.mod, 'kapali');
  assert.equal(k.midas.gonderilen.length + k.midas.iptaller.length, 0);
});
test('acilmaz: korunan hisse, elde mal, bekleyen emir, hazir olmayan Midas', async () => {
  await assert.rejects(kur({ korunan: ['FROTO'] }).g.komut({ cevap: 'oto' }), /korunan/);
  const m = kur(); m.midas.adet = 5;
  await assert.rejects(m.g.komut({ cevap: 'oto' }), /zaten 5 adet/);
  const e = kur(); e.midas.emirler = [{ lot: 3, ad: 'Limit Al', fiyat: 60 }];
  await assert.rejects(e.g.komut({ cevap: 'kart' }), /bekleyen emir/);
  const g = kur(); g.midas.bozuk.durum = 'giris';
  await assert.rejects(g.g.komut({ cevap: 'oto' }), /hazır değil/);
  for (const x of [m, e, g]) { await x.ilerle(5); assert.equal(x.midas.gonderilen.length, 0); assert.equal(x.g.mod, 'kapali'); }
});
test('ayar yalnizca gonderim kapaliyken degisir; acilma suruyorsa bitmesini bekler', async () => {
  const k = kur(); k.oku();
  let n = 0;
  await k.g.kapaliyken(() => { n++; });
  const ac = k.g.komut({ cevap: 'oto' });
  await assert.rejects(k.g.kapaliyken(() => { n++; }), /açıkken değişmez/);
  await ac;
  assert.equal(n, 1);
  await k.ilerle(4);
  await k.g.komut({ cevap: 'kapat' });
  await assert.rejects(k.g.kapaliyken(() => { n++; }), /iptal ediliyor/);
  await k.ilerle(8);
  await k.g.kapaliyken(() => { n++; });
  assert.equal(n, 2);
});
test('oto: iki alis gonderir; dolunca hem satis hem alis durur, satilinca kar yazar ve yeniden alir', async () => {
  const k = await oto();
  assert.deepEqual(k.midas.gonderilen.map((x) => [x.yon, x.fiyat, x.lot]), [['al', 62, 40], ['al', 61.95, 40]]);
  k.midas.dol(62);
  await k.ilerle(4);
  assert.equal(k.s.lot, 40);
  assert.deepEqual([k.midas.gonderilen.at(-1).yon, k.midas.gonderilen.at(-1).fiyat], ['sat', 62.05]);
  assert.deepEqual(k.midas.emirler.map((e) => e.ad).sort(), ['Limit Al', 'Limit Sat']);
  k.midas.dol(62.05);
  await k.ilerle(4);
  assert.equal(k.s.lot, 0);
  assert.ok(Math.abs(k.g.motor.kar - 2) < 1e-6);
  assert.deepEqual([k.midas.gonderilen.at(-1).yon, k.midas.gonderilen.at(-1).fiyat], ['al', 62]);
  assert.equal(k.g.mod, 'oto');
});
test('oto: iki satis emri ayni anda durur, toplam satis eldeki mali asmaz', async () => {
  const k = await oto();
  k.midas.dol(62); k.midas.dol(61.95);
  await k.ilerle(6);
  assert.equal(k.s.lot, 80);
  const sat = k.midas.emirler.filter((e) => /Sat/.test(e.ad));
  assert.deepEqual(sat.map((e) => [e.fiyat, e.lot]), [[62.05, 40], [62.1, 40]]);
  k.midas.dol(62.1); // geridekinin once dolmasi da taninir
  await k.ilerle(3);
  assert.equal(k.s.lot, 40);
  assert.equal(k.g.mod, 'oto');
});
test('oto: fiyat emri delip gecse de Midas adet gostermeden mal yazilmaz', async () => {
  const k = await oto();
  k.a = 61.8;
  k.t++;
  k.g.isle({ hisse: 'FROTO', t: k.t, derinlik: { alis: seviye(61.8, -1), satis: seviye(61.85, 1) }, yeni: [{ t: k.t, fiyat: 61.8, lot: 500, yon: 'S' }], tavan: 68, taban: 56 });
  assert.equal(k.s.lot, 0);
  assert.equal(k.g.motor.kapanan.length, 0);
});
test('oto: gercek ayar dosyasiyla hisse basi butce hicbir an asilmaz', async () => {
  for (const a of [62, 186]) {
    const k = kur({ ayar: dosya });
    k.a = a; k.oku();
    await k.g.komut({ cevap: 'oto' });
    const adim = a > 100 ? 0.1 : 0.05;
    k.oku = () => k.g.isle({ hisse: 'FROTO', t: k.t, derinlik: { alis: Array.from({ length: 12 }, (_, i) => ({ fiyat: f(a - i * adim), lot: 1000 })), satis: Array.from({ length: 12 }, (_, i) => ({ fiyat: f(a + (i + 1) * adim), lot: 1000 })) }, yeni: [], tavan: a * 1.1, taban: a * 0.9 });
    const enCok = Math.floor(dosya.gercek.hisseBasiTL / a);
    for (let i = 0; i < 60; i++) {
      await k.ilerle(1);
      const alis = k.midas.emirler.filter((e) => /Al/.test(e.ad));
      assert.ok(k.midas.adet + alis.reduce((t, e) => t + e.lot, 0) <= enCok, `${a}: ${k.midas.adet} adet`);
      if (i % 5 === 4 && alis.length) k.midas.dol(alis[0].fiyat);
    }
    const parca = Math.max(1, Math.floor(enCok / dosya.kote.parca));
    assert.ok(k.midas.adet > enCok - parca, `${a}: ${k.midas.adet}/${enCok}`); // bir parcadan kucuk artan bos kalir
    assert.equal(k.g.mod, 'oto');
  }
});
test('oto: kismi dolum sayilir', async () => {
  const k = await oto();
  k.midas.dol(62, 15);
  await k.ilerle(3);
  assert.equal(k.s.lot, 0); // liste kismi dolumu yazmaz: adet ile cizgi 40 sn tutarsa sayilir
  await k.ilerle(45);
  assert.equal(k.s.lot, 15);
  assert.deepEqual([k.midas.gonderilen.at(-1).yon, k.midas.gonderilen.at(-1).lot], ['sat', 15]);
});
test('oto: stopta butun satislari iptal eder, alicinin altina satar, satilmazsa fiyati yeniler', async () => {
  const k = await oto();
  k.midas.dol(62); k.midas.dol(61.95);
  await k.ilerle(6);
  k.a = 61.2;
  await k.ilerle(10);
  assert.deepEqual([k.midas.gonderilen.at(-1).yon, k.midas.gonderilen.at(-1).fiyat, k.midas.gonderilen.at(-1).lot], ['sat', 61.15, 80]);
  k.a = 61;
  await k.ilerle(16);
  const son = k.midas.gonderilen.at(-1);
  assert.deepEqual([son.yon, son.fiyat], ['sat', 60.95]);
  assert.equal(k.midas.emirler.filter((e) => /Sat/.test(e.ad)).length, 1);
  k.midas.dol(60.95);
  await k.ilerle(3);
  assert.equal(k.s.lot, 0);
  assert.equal(k.g.motor.kapanan.at(-1).neden, 'stop');
});
test('kapat: bekleyen alislari ceker, baska emir vermez', async () => {
  const k = await oto();
  await k.g.komut({ cevap: 'kapat' });
  await k.ilerle(15);
  assert.equal(k.midas.emirler.length, 0);
  assert.equal(k.midas.gonderilen.length, 2);
  assert.equal(k.g.cekiliyor, false);
});
test('kapat, form hazirlanirken basilirsa emir gitmez', async () => {
  const k = kur(); k.oku();
  await k.g.komut({ cevap: 'oto' });
  k.midas.bozuk.araya = () => { k.g.komut({ cevap: 'kapat' }); };
  await k.ilerle(6);
  assert.equal(k.midas.gonderilen.length, 0);
});
test('fiyat form hazirlanirken kacarsa alis gonderilmez', async () => {
  const k = kur(); k.oku();
  await k.g.komut({ cevap: 'oto' });
  k.midas.bozuk.araya = () => { k.a = 61; k.t++; k.oku(); };
  await k.ilerle(1);
  assert.equal(k.midas.gonderilen.length, 0);
  assert.equal(k.g.mod, 'oto');
});
test('beklenmeyen durumda durur, alarm calar, yeni tusa basmaz', async () => {
  const bozan = {
    'yabancı emir': (k) => k.midas.emirler.push({ lot: 7, ad: 'Limit Al', fiyat: 60 }),
    'adet farkı': (k) => { k.midas.adet += 9; },
    'kaybolan emir': (k) => { k.midas.gizli.add(k.midas.emirler.at(-1)); },
    'reddedilen emir': (k) => { k.midas.satir(k.midas.emirler[0]).durum = 'Reddedildi'; },
    'belirsiz iptal': (k) => { k.midas.bozuk.iptal = 'belirsiz'; k.a = 62.6; },
  };
  for (const [ad, boz] of Object.entries(bozan)) {
    const k = await oto();
    boz(k);
    await k.ilerle(75);
    assert.equal(k.g.mod, 'kapali', ad);
    assert.ok(k.alarm > 0 && k.g.dikkat, ad);
    const n = k.midas.gonderilen.length;
    k.a = 61;
    await k.ilerle(10);
    assert.equal(k.midas.gonderilen.length, n, ad);
  }
  const r = kur(); r.oku(); r.midas.bozuk.kaybol = true;
  await r.g.komut({ cevap: 'oto' });
  await r.ilerle(25);
  assert.match(r.g.dikkat, /reddedilmiş/);
});
test('durunca botun kendi alislari iptal edilir; yabanci emre ve satisa dokunulmaz, yeni emir verilmez', async () => {
  const k = await oto();
  k.midas.dol(62);
  await k.ilerle(4);
  const n = k.midas.gonderilen.length;
  k.midas.emirler.push({ lot: 7, ad: 'Limit Al', fiyat: 60 });
  await k.ilerle(30);
  assert.equal(k.g.mod, 'kapali');
  assert.deepEqual(k.midas.emirler.map((e) => [e.ad, e.fiyat]).sort(), [['Limit Al', 60], ['Limit Sat', 62.05]]);
  assert.deepEqual([k.midas.gonderilen.length, k.g.toparlar], [n, 0]);
  const m = await oto(); // iptal hic calismazsa birakir, haber verir
  m.midas.adet += 9; m.midas.bozuk.iptal = 'belirsiz';
  await m.ilerle(180);
  assert.deepEqual([m.g.mod, m.g.toparlar, m.midas.gonderilen.length], ['kapali', 0, 2]);
  assert.match(m.g.mesajlar.at(-1).metin, /hepsi iptal edilemedi/);
});
test('grafik emirleri iki kez cizse, bitenleri hic silmese ya da adet gec gelse de bot dogru surer', async () => {
  for (const gec of [0, 20]) {
    const k = await oto();
    const kopya = new Map();
    k.midas.adetGec = gec;
    k.midas.cizim = () => { for (const e of k.midas.emirler) if (!kopya.has(e.ad + e.fiyat)) kopya.set(e.ad + e.fiyat, { ...e }); return [...k.midas.emirler, ...kopya.values()]; };
    await k.ilerle(3);
    k.midas.dol(62);
    await k.ilerle(5 + gec);
    assert.equal(k.s.lot, 40);
    assert.deepEqual([k.midas.gonderilen.at(-1).yon, k.midas.gonderilen.at(-1).fiyat], ['sat', 62.05]);
    k.midas.dol(62.05);
    await k.ilerle(5 + gec);
    assert.equal(k.s.lot, 0);
    assert.ok(Math.abs(k.g.motor.kar - 2) < 1e-6);
    k.a = 62.4;
    await k.ilerle(40);
    assert.ok(k.midas.iptaller.length > 0);
    assert.deepEqual([k.g.mod, k.alarm, k.midas.adet], ['oto', 0, k.s.lot]);
    k.midas.emirler.push({ lot: 9, ad: 'Limit Al', fiyat: 62.7 }); k.midas.dol(62.7); // kullanici elle aldi: kopya varken de botun sanilmaz
    await k.ilerle(75 + gec);
    assert.equal(k.g.mod, 'kapali');
    assert.match(k.g.dikkat, /botun yapmadığı bir alış/);
  }
});
test('iptal edilmeden once kismen dolan emir sayilir; Emir gecmisi listesi yoksa acilmaz', async () => {
  const k = await oto();
  k.midas.dol(61.95, 10);
  k.midas.emirler = k.midas.emirler.filter((e) => e.fiyat !== 61.95);
  await k.ilerle(48);
  assert.deepEqual([k.s.lot, k.g.mod], [10, 'oto']);
  const y = kur(); y.oku(); y.midas.bozuk.liste = true;
  await assert.rejects(y.g.komut({ cevap: 'oto' }), /Emir geçmişi/);
});
test('stop satisi daha iyi fiyattan dolarsa taninir ve gercek fiyattan yazilir', async () => {
  const k = await oto();
  k.midas.dol(62); k.midas.dol(61.95);
  await k.ilerle(6);
  k.a = 61.2;
  await k.ilerle(4);
  const e = k.midas.emirler.find((x) => x.fiyat === 61.15);
  k.midas.satir(e).fiyat = 61.2;
  k.midas.dol(61.15);
  await k.ilerle(3);
  assert.deepEqual([k.s.lot, k.g.mod, k.g.motor.kapanan.at(-1).cikis, k.g.motor.kapanan.at(-1).neden], [0, 'oto', 61.2, 'stop']);
});
test('sonucu belirsiz emir: Midas\'ta gorunuyorsa bot surer; gorunmuyorsa ikinci emir vermeden durur', async () => {
  const a = kur(); a.oku(); a.midas.bozuk.gonder = 'belirsiz';
  await a.g.komut({ cevap: 'oto' });
  await a.ilerle(6);
  assert.equal(a.g.mod, 'oto');
  assert.equal(a.alarm, 0);
  assert.deepEqual(a.midas.gonderilen.map((x) => x.fiyat), [62, 61.95]);
  a.midas.dol(62);
  await a.ilerle(5);
  assert.equal(a.s.lot, 40);
  assert.equal(a.midas.gonderilen.at(-1).yon, 'sat');
  const r = kur(); r.oku(); Object.assign(r.midas.bozuk, { gonder: 'belirsiz: Yetersiz bakiye', kaybol: true });
  await r.g.komut({ cevap: 'oto' });
  await r.ilerle(12);
  assert.equal(r.midas.gonderilen.length, 1);
  await r.ilerle(10);
  assert.deepEqual([r.midas.gonderilen.length, r.g.mod], [1, 'kapali']);
  assert.match(r.g.dikkat, /Yetersiz bakiye/);
  const f = kur(); f.oku(); f.midas.bozuk.gonder = 'belirsiz';
  await f.g.komut({ cevap: 'oto' });
  await f.ilerle(1);
  f.midas.bozuk.oku = true; // form acik kaldi, Midas okunamiyor
  await f.ilerle(35);
  assert.deepEqual([f.midas.gonderilen.length, f.g.mod], [1, 'kapali']);
  assert.match(f.g.dikkat, /doğrulanamadı/);
});
test('Midas okunamazsa emir verilmez, elde is varsa uyarir', async () => {
  const k = await oto();
  k.midas.bozuk.oku = true;
  await k.ilerle(35);
  assert.equal(k.midas.gonderilen.length, 2);
  assert.match(k.g.dikkat, /okunamıyor/);
  k.midas.bozuk.oku = false;
  await k.ilerle(2);
  assert.equal(k.g.dikkat, null);
});
test('eklenti eskiyse emir verilmez, uyarir; yenilenince kendisi surer', async () => {
  const k = await oto();
  k.midas.eski = true;
  k.midas.dol(62);
  await k.ilerle(10);
  assert.equal(k.midas.gonderilen.length, 2);
  assert.match(k.g.dikkat, /eklentisi eski/);
  k.midas.eski = false;
  await k.ilerle(5);
  assert.equal(k.g.dikkat, null);
  assert.equal(k.midas.gonderilen.at(-1).yon, 'sat');
});
test('gunluk emir siniri ve butce', async () => {
  const k = await oto();
  assert.ok(k.midas.gonderilen.reduce((t, x) => t + x.lot * x.fiyat, 0) <= ayar.gercek.hisseBasiTL);
  k.g.gonderilen = ayar.gercek.gunlukEmir;
  k.a = 62.6;
  await k.ilerle(20);
  assert.equal(k.midas.gonderilen.length, 2);
});
test('yeniden baslatma: ayni gun kaldigi yerden, kapaliyken dolan emri bulur; gonderirken coktuyse durur; yeni gunde kapali', async () => {
  const k = await oto();
  const d = JSON.parse(JSON.stringify(k.g.disariAl()));
  const y = kur(); y.midas = Object.assign(y.midas, { adet: k.midas.adet, emirler: k.midas.emirler });
  y.g.geriYukle(d, true);
  y.midas.dol(62);
  y.t = k.t + 10;
  await y.ilerle(4);
  assert.equal(y.g.mod, 'oto');
  assert.equal(y.s.lot, 40);
  assert.equal(y.midas.gonderilen[0].yon, 'sat');
  const c = JSON.parse(JSON.stringify(d)); c.emirler[0][1][0].gonderim = 'gonderiliyor';
  const z = kur(); z.g.geriYukle(c, true);
  assert.equal(z.g.mod, 'kapali');
  assert.match(z.g.dikkat, /sonucu bilinmiyor/);
  const n = kur(); n.g.geriYukle(JSON.parse(JSON.stringify(y.g.disariAl())), false);
  assert.equal(n.g.mod, 'kapali');
  assert.match(n.g.dikkat, /Önceki günden/);
});
test('kart: bot yalnizca formu doldurur, sonucu kendisi gorur, iptali kullaniciya yazar', async () => {
  const k = kur(); k.oku();
  await k.g.komut({ cevap: 'kart' });
  await k.ilerle(3);
  assert.equal(k.midas.gonderilen.length, 0);
  const [bir] = k.g.kartlar();
  assert.deepEqual([bir.tur, bir.fiyat, bir.lot], ['al', 62, 40]);
  await k.g.komut({ cevap: 'hazirla', id: bir.id });
  await k.ilerle(3);
  assert.equal(k.midas.form.fiyat, 62);
  k.midas.kullaniciBasti();
  await k.ilerle(2);
  assert.ok(!k.g.kartlar().some((x) => x.id === bir.id));
  k.a = 62.6;
  await k.ilerle(2);
  assert.ok(k.g.kartlar().some((x) => x.tur === 'iptal' && x.fiyat === 62));
  assert.equal(k.midas.iptaller.length, 0);
  k.midas.emirler = [];
  await k.ilerle(8);
  assert.equal(k.g.mod, 'kart');
  assert.ok(!k.g.kartlar().some((x) => x.tur === 'iptal'));
});
