// Gercek Chrome'u gizli modda, gecici profille acip deneme sayfasini okur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { KOK, baglan, chromeAc, chromeKapat, sekmeler } from '../src/cdp.js';
import { Kayit } from '../src/kayit.js';
import { baslatOnayi } from '../src/onay.js';
import { Okuyucu } from '../src/okuyucu.js';

test('deneme sayfasi uctan uca', async (t) => {
  const profil = mkdtempSync(path.join(os.tmpdir(), 'borsa-test-'));
  const port = await chromeAc({ profil, gizli: true, adresler: [pathToFileURL(path.join(KOK, 'deneme/sayfa.html')).href] });
  t.after(async () => {
    await chromeKapat(port);
    await new Promise((r) => setTimeout(r, 1000));
    try { rmSync(profil, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* Windows kilidi */ }
  });
  const ayar = JSON.parse(readFileSync(path.join(KOK, 'siteler/deneme.json'), 'utf8'));
  let hedef;
  for (let i = 0; i < 40 && !hedef; i++) {
    hedef = (await sekmeler(port)).find((s) => s.url.includes(ayar.adresKalibi));
    await new Promise((r) => setTimeout(r, 100));
  }
  const sekme = await baglan(hedef.webSocketDebuggerUrl);
  t.after(() => sekme.kapat());
  await sekme.calistir(() => new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', () => r()))));
  await sekme.calistir(() => clearInterval(window.zamanlayici));
  let simdi = 1_000_000;
  const okuyucu = new Okuyucu(sekme, ayar, () => simdi);

  await t.test('ekrandaki degerler birebir okunur', async () => {
    const o = await okuyucu.oku();
    assert.equal(o.durum, 'gecerli', o.hatalar.join('; '));
    assert.equal(o.hisse, 'DENEM');
    assert.equal(o.derinlik.alis.length, 10);
    assert.equal(o.akd.alan.length, 5);
    const ekranda = await sekme.calistir(() => [...document.querySelector('#derinlik tbody tr').cells].map((c) => c.textContent));
    const [emir, lot] = ekranda.slice(0, 2).map((x) => Number(x.replaceAll(',', '')));
    const [alis, satis] = ekranda.slice(2, 4).map((x) => Number(x.replace(',', '.')));
    assert.deepEqual(o.derinlik.alis[0], { fiyat: alis, lot, emir });
    assert.equal(o.derinlik.satis[0].fiyat, satis);

    const kayit = new Kayit(':memory:');
    assert.equal(kayit.yaz(o), true);
    assert.equal(kayit.yaz(o), false, 'ayni veri tekrar yazilmaz');
    assert.equal(kayit.db.prepare('SELECT count(*) n FROM derinlik').get().n, 20);
    assert.equal(kayit.db.prepare('SELECT count(*) n FROM akd').get().n, 10);
    kayit.kapat();
  });

  await t.test('donmus veri', async () => {
    simdi += 31_000;
    const o = await okuyucu.oku();
    assert.equal(o.durum, 'donmus');
    assert.deepEqual(o.donan, ['derinlik']);
  });

  await t.test('hisse degisip tablo eski kalirsa reddedilir, tablo gelince duzelir', async () => {
    await sekme.calistir(() => { document.querySelector('#hisse').textContent = 'BASKA'; });
    for (let i = 0; i < 2; i++) assert.match((await okuyucu.oku()).hatalar.join(), /eski veri duruyor/);
    await sekme.calistir(() => ciz());
    assert.equal((await okuyucu.oku()).durum, 'gecerli');
  });

  await t.test('baslatma onayina yalnizca birebir taninan pencerede basar', async () => {
    const { onay } = JSON.parse(readFileSync(path.join(KOK, 'siteler/veri-terminali.json'), 'utf8'));
    const dene = async (baslik, aciklama, ek = '', dugme = 'Başlat') => {
      await sekme.calistir(({ baslik, aciklama, ek, dugme }) => {
        document.querySelector('#onayDeneme')?.remove();
        window.basilan = [];
        document.body.insertAdjacentHTML('beforeend', `<div id="onayDeneme" class="popup popup-confirmation active"><div class="popup-title">${baslik}</div><p class="popup-description">${aciklama}</p>${ek}<button class="popup-button">${dugme}</button><button class="popup-button">İptal et</button></div>`);
        for (const b of document.querySelectorAll('#onayDeneme button')) b.onclick = () => window.basilan.push(b.textContent);
      }, { baslik, aciklama, ek, dugme });
      const sonuc = await sekme.calistir(baslatOnayi, onay);
      return [sonuc.split(':')[0], await sekme.calistir(() => window.basilan)];
    };
    const [tr, en] = onay.metinler;
    assert.deepEqual(await dene(onay.baslik, tr.aciklama), ['basildi', ['Başlat']]);
    assert.deepEqual(await dene(onay.baslik, en.aciklama, '', 'Launch'), ['basildi', ['Launch']]);
    assert.deepEqual(await dene(onay.baslik, en.aciklama, '', 'Allow'), ['taninmadi', []]);
    assert.deepEqual(await dene('Baska Uygulama', tr.aciklama), ['taninmadi', []]);
    assert.deepEqual(await dene(onay.baslik, 'Telefon numaran paylasilacak.'), ['taninmadi', []]);
    assert.deepEqual(await dene(onay.baslik, tr.aciklama, '<label class="checkbox-field"><input type="checkbox"></label>'), ['taninmadi', []]);
    await sekme.calistir(() => document.querySelector('#onayDeneme').remove());
    assert.equal(await sekme.calistir(baslatOnayi, onay), 'yok');
  });

  await t.test('sayfa duzeni degisirse tahmin etmez', async () => {
    await sekme.calistir(() => { document.querySelector('#derinlik').id = 'yeni'; });
    const o = await okuyucu.oku();
    assert.equal(o.durum, 'hatali');
    assert.match(o.hatalar.join(), /derinlik: sayfada bulunamadi/);
  });
});
