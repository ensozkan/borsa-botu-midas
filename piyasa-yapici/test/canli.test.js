// Gecici kopyada, sahte Telegram ve sahte Terminal ile bastan sona calistirir. Asil pencerelere, kayitlara ve Midas eklentisine dokunmaz.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { dunyaKur } from '../../deneme/sahte-dunya.js';

describe('canli', { concurrency: true }, () => {
  test('uc hisseyi uc pencereden okur, emir koyar, grafik biriktirir, oturum bitince toparlanir', async (t) => {
    const d = await dunyaKur(t, 4196, { 1: 'BIRR', 2: 'IKII', 3: 'DORT' });
    await d.olana('emir koyar', async () => (await d.veri()).hal.BIRR.emirler.some((e) => e.ondeki !== null), 20);
    await d.olana('grafik noktalari birikir', async () => (await d.veri()).cizgi.IKII.length >= 2, 25);
    await d.sayfada(1, 'terminal', () => { document.querySelector('#bitti').style.opacity = 1; });
    await d.olana('oturum bitisi fark edilir', () => /Oturum yenileniyor/.test(d.kayit), 25);
    await d.artar('BIRR', 'oturumdan sonra surer');
    assert.equal(d.bot.exitCode, null);
    assert.doesNotMatch(d.kayit, /HATA/);
  });

  test('gercek gonderim kapali baslar, Midas yokken acilmaz; hisse calisirken degisir', async (t) => {
    const d = await dunyaKur(t, 4198, { 1: 'BIRR' });
    const komut = (g, b = { 'x-panel': '1' }) => fetch('http://127.0.0.1:4198/komut', { method: 'POST', headers: b, body: JSON.stringify(g) });
    assert.equal((await d.veri()).gercek.mod, 'kapali');
    const c = await komut({ cevap: 'oto' });
    assert.deepEqual([c.status, await c.text()], [400, 'Midas hazır değil. Üstteki Midas satırına bak.']);
    assert.equal((await komut({ cevap: 'oto' }, {})).status, 403);
    assert.equal((await komut({ cevap: 'sil' })).status, 400);
    assert.equal((await d.veri()).gercek.mod, 'kapali');
    // Saatler panelden degisir: hemen gecerli olur ve kaydedilir; hatali saat hicbir seyi degistirmez.
    assert.equal((await komut({ cevap: 'saat', ilkAlis: '10:15', sonAlis: '17:00', kapat: '16:00', gunlukEmir: 900 })).status, 400);
    assert.equal((await d.veri()).saatler.sonAlis, '23:59');
    assert.equal((await komut({ cevap: 'saat', ilkAlis: '10:20', sonAlis: '17:30', kapat: '17:45', gunlukEmir: 900 })).status, 200);
    assert.deepEqual((await d.veri()).saatler, { ilkAlis: '10:20', sonAlis: '17:30', kapat: '17:45', gunlukEmir: 900, yarimGun: false });
    assert.deepEqual(JSON.parse(readFileSync(path.join(d.kok, 'piyasa-yapici/veri/saatler.json'), 'utf8')), { ilkAlis: '10:20', sonAlis: '17:30', kapat: '17:45', gunlukEmir: 900 });
    // Para sinirlari ve korunan hisseler panelden degisir, dosyaya yazilir; hatali olan hicbir seyi degistirmez.
    const red = async (g, neden) => { const y = await komut(g); assert.equal(y.status, 400); assert.match(await y.text(), neden); };
    await red({ cevap: 'para', butce: 50, zarar: 20, stopTick: 8, dusus: true }, /bütçe/);
    await red({ cevap: 'para', butce: 500, zarar: 600, stopTick: 8, dusus: true }, /toplam bütçeden/); // tek hisse var
    assert.equal((await komut({ cevap: 'para', butce: 2000, zarar: 75, stopTick: 10, dusus: false })).status, 200);
    const v = await d.veri();
    assert.deepEqual([v.ayarlar.butce, v.ayarlar.zarar, v.ayarlar.stopTick, v.ayarlar.dusus, v.gercek.butce, v.gercek.zarar], [2000, 75, 10, false, 2000, 75]);
    await red({ cevap: 'korunan', liste: ['BIRR'] }, /botun hissesi/);
    assert.equal((await komut({ cevap: 'korunan', liste: ['KORU'] })).status, 200);
    assert.deepEqual(JSON.parse(readFileSync(path.join(d.kok, 'kisisel.json'), 'utf8')), { korunan: ['KORU'] });
    await red({ cevap: 'hisse', hisseler: { 1: 'KORU' } }, /korunan/);
    assert.deepEqual([v.kurulum.telegram[1], v.kurulum.telegram[3]], ['hazir', 'yok']);
    assert.deepEqual(JSON.parse(readFileSync(path.join(d.kok, 'piyasa-yapici/veri/girisler.json'), 'utf8')), ['1']);
    // Hisse panelden degisir, eskisi birakilir ve secim kalici olur.
    assert.equal((await komut({ cevap: 'hisse', hisseler: { 1: 'UCUU', 2: '' } })).status, 200);
    await d.olana('yeni hisse okunur', async () => await d.okuma('UCUU') > 5 && !(await d.veri()).hisseler.includes('BIRR'), 60);
    assert.deepEqual(JSON.parse(readFileSync(path.join(d.kok, 'piyasa-yapici/veri/ayarlar.json'), 'utf8')), { hisseler: { 1: 'UCUU' }, para: { butce: 2000, zarar: 75, stopTick: 10, dusus: false } });
    // Hacim listesi istenince alinir, sonra okuma kaldigi yerden surer.
    assert.equal((await komut({ cevap: 'tara' })).status, 200);
    await d.olana('liste gelir', async () => { const x = (await d.veri()).tarama; assert.equal(x.hata, null); return x.l.length > 0; }, 45);
    await d.artar('UCUU', 'listeden sonra okuma surer');
    assert.doesNotMatch(d.kayit, /HATA/);
  });
});
