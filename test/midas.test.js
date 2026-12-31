// Form hazirlayici ve gonderici: gercek eklenti, gizli Chrome'da, sahte Midas sayfasinda. Gercek Midas'a dokunmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { KOK } from '../src/cdp.js';
import { EklentiEkrani } from '../src/midas.js';

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

/** Eklenti yuklemek yalnizca boru uzerinden baglanan Chrome'da serbest. */
function boruluChrome(profil) {
  const yol = process.env.CHROME_YOLU ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find((y) => existsSync(y));
  const p = spawn(yol, [`--user-data-dir=${profil}`, '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const bekleyen = new Map();
  let no = 0;
  let artik = '';
  p.stdio[4].setEncoding('utf8').on('data', (d) => {
    const l = (artik + d).split('\0');
    artik = l.pop();
    for (const x of l) { const j = JSON.parse(x); bekleyen.get(j.id)?.(j); bekleyen.delete(j.id); }
  });
  const gonder = (method, params = {}, sessionId) => new Promise((tamam, hata) => {
    const id = ++no;
    const s = setTimeout(() => hata(new Error(`${method} yanit vermedi`)), 10000);
    bekleyen.set(id, (j) => { clearTimeout(s); if (j.error) hata(new Error(j.error.message)); else tamam(j.result); });
    p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  });
  return { gonder, p };
}

test('Midas formu hazirlanir, gonderilmez', async (t) => {
  let sayfa = '<title>Giris</title><input type=password>';
  const sunucu = createServer((_, y) => y.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(sayfa)).listen(0, '127.0.0.1');
  await new Promise((r) => sunucu.once('listening', r));
  const adres = `http://127.0.0.1:${sunucu.address().port}/`;
  const m = new EklentiEkrani({ port: 0, korunan: ['ORNEK'], beklemeMs: 2000 });
  assert.equal(await m.dinle(), null);
  assert.equal(await m.durum(), 'eklenti');

  const gecici = mkdtempSync(path.join(os.tmpdir(), 'borsa-midas-'));
  const eklenti = path.join(gecici, 'eklenti');
  cpSync(path.join(KOK, 'midas-eklenti'), eklenti, { recursive: true });
  for (const d of ['manifest.json', 'arka.js']) {
    const y = path.join(eklenti, d);
    writeFileSync(y, readFileSync(y, 'utf8').replaceAll('https://atlas.getmidas.com/', adres).replaceAll('127.0.0.1:4174', `127.0.0.1:${m.port}`));
  }
  const c = boruluChrome(path.join(gecici, 'profil'));
  t.after(async () => {
    await c.gonder('Browser.close').catch(() => c.p.kill());
    m.kapat();
    sunucu.close();
    sunucu.closeAllConnections();
    await bekle(1000);
    try { rmSync(gecici, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* Windows kilidi */ }
  });
  await c.gonder('Extensions.loadUnpacked', { path: eklenti });
  for (let i = 0; i < 80 && !m.bagli(); i++) await bekle(100);
  const hal = async (x) => { let s; for (let i = 0; i < 40; i++) { s = await m.durum(); if (s === x) break; await bekle(100); } return s; };
  assert.equal(await hal('sekme'), 'sekme');

  const { targetId } = await c.gonder('Target.createTarget', { url: adres });
  let { sessionId } = await c.gonder('Target.attachToTarget', { targetId, flatten: true });
  const js = async (kod) => {
    const r = await c.gonder('Runtime.evaluate', { expression: `(() => { ${kod} })()`, returnByValue: true }, sessionId);
    assert.equal(r.exceptionDetails, undefined);
    return r.result.value;
  };
  const alis = { hisse: 'TRALT', yon: 'al', tip: 'limit', lot: 40, fiyat: 34.6 };
  const form = () => m.iste('form');

  await t.test('giris yapilmadiysa form acilmaz', async () => {
    assert.equal(await hal('giris'), 'giris');
    await assert.rejects(m.hazirla(alis), /giriş/);
    sayfa = readFileSync(path.join(import.meta.dirname, 'midas-sahte.html'), 'utf8');
    await c.gonder('Page.reload', {}, sessionId);
    assert.equal(await hal('hazir'), 'hazir');
  });

  await t.test('alis: dogru hisse, limit, lot, fiyat', async () => {
    const f = await m.hazirla(alis);
    assert.deepEqual([f.hisse, f.yon, f.tip, f.kutu.Adet, f.kutu['Limit fiyatı'], f.gonderilebilir], ['TRALT', 'al', 'Limit emri', 40, 34.6, true]);
  });

  await t.test('stop: zarar durdur fiyati, kar al kapali', async () => {
    const f = await m.hazirla({ hisse: 'TRALT', yon: 'sat', tip: 'stop', lot: 40, fiyat: 34.02 });
    assert.deepEqual([f.yon, f.tip, f.kutu.Adet, f.kutu['Zarar durdurma fiyatı'], f.karAl], ['sat', 'Kâr al zarar durdur', 40, 34.02, false]);
  });

  await t.test('elde olandan cok satilmaz, form kapanir', async () => {
    await assert.rejects(m.hazirla({ hisse: 'TRALT', yon: 'sat', tip: 'limit', lot: 60, fiyat: 34 }), /satılabilir 50/);
    assert.equal(await form(), null);
  });

  await t.test('kutu degeri almazsa form kapanir', async () => {
    await js("window.bozuk = 'Limit fiyatı'");
    await assert.rejects(m.hazirla(alis), /değerleri almadı/);
    assert.equal(await form(), null);
    await js('window.bozuk = null');
  });

  await t.test('korunan ve bilinmeyen hisse', async () => {
    await assert.rejects(m.hazirla({ ...alis, hisse: 'ORNEK' }), /korunan/);
    await assert.rejects(m.hazirla({ ...alis, hisse: 'YOKKK' }), /aramada çıkmadı/);
  });

  await t.test('kullanicinin actigi forma dokunulmaz', async () => {
    await js("document.querySelector('#kat').innerHTML = ''; window.formAc('buy', 'FORTE')");
    await assert.rejects(m.hazirla(alis), /senin açtığın/);
    await m.birak();
    assert.equal((await form()).hisse, 'FORTE');
    await js("document.querySelector('[data-gtm-handle=order-popover-close]').click()");
  });

  await t.test('baska site bota istek atamaz', async () => {
    const u = `http://127.0.0.1:${m.port}/is`;
    assert.equal((await fetch(u)).status, 403);
    assert.notEqual((await fetch(u, { method: 'OPTIONS', headers: { origin: 'https://baska.example' } })).status, 200);
  });

  await t.test('form doldurmak hic emir gondermez', async () => {
    assert.match(readFileSync(path.join(KOK, 'midas-eklenti/form.js'), 'utf8'), /Gönderme tuşuna basılmaz/);
    assert.equal(await js('return window.gonderildi'), 0);
  });

  await t.test('gonder: hazirlanmamis ya da degismis form gonderilmez', async () => {
    await assert.rejects(m.gonder(alis), /Form değişmiş/);
    await m.hazirla(alis);
    await assert.rejects(m.gonder({ ...alis, lot: 41 }), /Form değişmiş/);
    await assert.rejects(m.gonder({ ...alis, fiyat: 34.62 }), /Form değişmiş/);
    assert.equal(await js('return window.gonderildi'), 0);
  });

  await t.test('oku: adet, maliyet ve emir cizgileri; kapali grupta "0 adet" demez, hata verir', async () => {
    const bak = async (h) => { const { liste, ...x } = await m.oku(h); assert.ok(Array.isArray(liste)); return x; };
    assert.deepEqual(await bak('TRALT'), { adet: 50, maliyet: 34.56, emirler: [] });
    assert.deepEqual(await bak('FORTE'), { adet: 0, maliyet: null, emirler: [] });
    await js('window.kapaliGrup = true; window.elde("TRALT", 50)');
    await assert.rejects(m.oku('TRALT'), /okunamadı/);
    await js('window.kapaliGrup = false; window.elde("TRALT", 50)');
  });

  await t.test('gonder ve iptal: alis bir kez gider; yalnizca istenen emir iptal edilir', async () => {
    await m.hazirla(alis);
    assert.equal(await m.gonder(alis), 'gitti');
    await assert.rejects(m.gonder(alis), /Form değişmiş/);
    assert.equal((await m.oku('TRALT')).adet, 90);
    const stop = { hisse: 'TRALT', yon: 'sat', tip: 'stop', lot: 40, fiyat: 34.02 };
    await m.hazirla(stop);
    assert.equal(await m.gonder(stop), 'gitti');
    const { emirler: [e, ...fazla] } = await m.oku('TRALT');
    assert.deepEqual([e, fazla.length], [{ lot: 40, ad: 'Stop satış', fiyat: 34.02 }, 0]);
    await assert.rejects(m.iptal('TRALT', { ...e, fiyat: 34 }), /bulunamadı/);
    assert.equal(await js('return window.iptalSayisi'), 0);
    assert.equal(await m.iptal('TRALT', e), 'gitti');
    assert.deepEqual((await m.oku('TRALT')).emirler, []);
    assert.deepEqual(await js('return [window.gonderildi, window.iptalSayisi, window.kapatildi]'), [2, 1, 0]);
  });

  await t.test('Midas sekmesi arkadayken okur; emir icin one gelir; hazir olan sekmeyi secer', async () => {
    const gizli = () => js('return document.hidden');
    const { targetId: baska } = await c.gonder('Target.createTarget', { url: 'about:blank' });
    await c.gonder('Target.activateTarget', { targetId: baska });
    for (let i = 0; i < 30 && !await gizli(); i++) await bekle(100);
    assert.equal(await gizli(), true);
    const bas = Date.now();
    assert.equal((await m.oku('FORTE')).adet, 0);
    assert.equal((await m.oku('TRALT')).adet, 90); // hisse degistirerek
    t.diagnostic(`arkada iki okuma: ${Date.now() - bas} ms`);
    assert.equal(await gizli(), true, 'okumak icin kullanicinin sekmesi degistirilmez');
    await m.hazirla(alis);
    assert.equal(await gizli(), false);
    await m.birak();
    // Ikinci Midas sekmesi: grafik ve Pozisyonlar yok. Daha yeni bakilmis olsa da kullanilmaz.
    const asil = sayfa;
    sayfa = '<button data-gtm-handle=global-search-open>Ara</button>';
    const { targetId: bos } = await c.gonder('Target.createTarget', { url: adres });
    await bekle(800);
    assert.equal((await m.oku('TRALT')).adet, 90);
    await c.gonder('Target.closeTarget', { targetId });
    assert.equal(await hal('gorunum'), 'gorunum');
    sayfa = asil;
    const { targetId: yeni } = await c.gonder('Target.createTarget', { url: adres });
    ({ sessionId } = await c.gonder('Target.attachToTarget', { targetId: yeni, flatten: true }));
    for (const x of [bos, baska]) await c.gonder('Target.closeTarget', { targetId: x });
    assert.equal(await hal('hazir'), 'hazir');
  });

  await t.test('gonder: onay penceresi cikarsa ya da form acik kalirsa belirsiz, ikinci kez basilmaz', async () => {
    for (const mod of ['onayIster', 'takili']) {
      const once = await js('return window.gonderildi');
      await js(`window.${mod} = true`);
      await m.hazirla(alis);
      assert.equal(await m.gonder(alis), 'belirsiz');
      await assert.rejects(m.gonder(alis), /Form değişmiş/);
      assert.equal(await js('return window.gonderildi'), once + 1);
      await js(`window.${mod} = false; document.querySelector('#kat').innerHTML = ''`);
    }
  });

  await t.test('gonder: Midas formu acik biraksa da emir cizgisinden ya da adetten anlar, formu kapatir, sonraki emre gecer', async () => {
    await js("window.formKalir = true; window.dolum = false; EMIR.length = 0; const x = document.createElement('div'); x.setAttribute('role', 'dialog'); x.id = 'hepAcik'; document.body.append(x); ciz()");
    const once = await js('return window.gonderildi');
    const iki = { ...alis, lot: 5, fiyat: 34.58 };
    for (const x of [alis, iki]) {
      await m.hazirla(x);
      const bas = Date.now();
      assert.equal(await m.gonder(x), 'gitti');
      assert.ok(Date.now() - bas < 4000);
      assert.equal(await form(), null);
    }
    assert.deepEqual((await m.oku('TRALT')).emirler.map((e) => [e.lot, e.fiyat]), [[40, 34.6], [5, 34.58]]);
    await js('window.dolum = true; EMIR.length = 0; ciz()');
    const { adet } = await m.oku('TRALT');
    await m.hazirla(iki);
    assert.equal(await m.gonder(iki), 'gitti'); // aninda doldu: cizgi hic gorunmez
    assert.equal((await m.oku('TRALT')).adet, adet + 5);
    const sat = { hisse: 'TRALT', yon: 'sat', tip: 'limit', lot: 5, fiyat: 34.5 };
    await m.hazirla(sat);
    assert.equal(await m.gonder(sat), 'gitti');
    assert.equal((await m.oku('TRALT')).adet, adet);
    assert.equal(await js('return window.gonderildi'), once + 4);
    await js("window.formKalir = false; document.querySelector('#hepAcik').remove()");
  });

  await t.test('gonder: Midas reddederse sebebi doner, form kapanir, tekrar basilmaz', async () => {
    const once = await js("window.redMetni = 'Yetersiz bakiye'; return window.gonderildi");
    await m.hazirla(alis);
    assert.equal(await m.gonder(alis), 'belirsiz: Yetersiz bakiye');
    assert.equal(await form(), null);
    assert.equal(await js('return window.gonderildi'), once + 1);
    await js('window.redMetni = null');
  });

  await t.test('birak: form ilk seferde kapanmazsa sonraki okuma yeniden dener', async () => {
    await m.hazirla(alis);
    await js('window.kapanmaz = true');
    await assert.rejects(m.birak().then(() => m.oku('TRALT')), /form kapanmadı/);
    await js('window.kapanmaz = false');
    await m.oku('TRALT');
    assert.equal(await form(), null);
  });

  await t.test('Emir gecmisi: her emrin kimligi ve durumu okunur; modul yoksa null, filtreliyse hata; pozisyonlar yuklenirken okunmaz', async () => {
    await js("EMIR.length = 0; GECMIS.length = 0; EMIR.push({ h: 'TRALT', lot: 5, ad: 'Limit alış', f: 34.5 }, { h: 'FORTE', lot: 1, ad: 'Limit alış', f: 88 }); window.cift = true; ciz()");
    const o = await m.oku('TRALT');
    assert.equal(o.emirler.length, 2); // grafik iki kez cizdi
    assert.deepEqual(o.liste.map(({ t, ...x }) => x), [{ id: 'id-0', durum: 'Bekliyor', tip: 'Limit', yon: 'A', lot: 5, fiyat: 34.5 }]);
    const n = new Date();
    assert.ok(Math.abs(o.liste[0].t - (n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds())) < 10);
    await js("window.dolum = true; gerceklestir('TRALT', 'Limit alış')");
    assert.equal((await m.oku('TRALT')).liste[0].durum, 'Gerçekleşti');
    await js('window.gecmisYok = true; ciz()');
    assert.equal((await m.oku('TRALT')).liste, null);
    await js('window.gecmisYok = false; window.gecmisFiltre = true; ciz()');
    await assert.rejects(m.oku('TRALT'));
    await js('window.gecmisFiltre = false; ciz()');
    await m.oku('FORTE');
    await js("document.querySelector('#poz').innerHTML = 'Pozisyonlar yükleniyor...'");
    await assert.rejects(m.oku('FORTE'), /pozisyon listesi okunamadı/);
    await js("EMIR.length = 0; EMIR.push({ h: 'TRALT', lot: 5, ad: 'Limit alış', f: 34.5 }); ciz()");
    await m.oku('TRALT');
  });

  await t.test('iptal: iki kez cizilen emir yalnizca istenirse iptal edilir, kopya kalsa da asil emir gider', async () => {
    const e = { lot: 5, ad: 'Limit alış', fiyat: 34.5 };
    await js('window.cift = true; ciz()');
    await assert.rejects(m.iptal('TRALT', e), /bulunamadı/);
    assert.equal(await m.iptal('TRALT', e, true), 'gitti');
    assert.equal(await js('return EMIR.length'), 0);
    await js("window.hayalet = true; EMIR.push({ h: 'TRALT', lot: 5, ad: 'Limit alış', f: 34.5 }); ciz()");
    assert.equal(await m.iptal('TRALT', e, true), 'belirsiz');
    assert.equal(await js('return EMIR.length'), 0);
    await js('window.cift = window.hayalet = false; ciz()');
  });

  await t.test('eski eklenti fark edilir', async () => {
    const u = `http://127.0.0.1:${m.port}/sonuc`;
    await fetch(u, { method: 'POST', headers: { 'x-midas-eklenti': '1', 'x-midas-surum': '1.3' }, body: '{"id":-1}' });
    assert.equal(await m.durum(), 'eski');
  });
});
