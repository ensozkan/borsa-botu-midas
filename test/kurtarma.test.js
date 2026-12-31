// Pencereler ve veri bilerek bozulur; bot kimse dokunmadan toparlanmali.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { dunyaKur } from '../deneme/sahte-dunya.js';

describe('kurtarma', { concurrency: true }, () => {
  test('bos derinlik, kapanan Terminal, kapanan Telegram sekmesi, kapanan Chrome', async (t) => {
    const d = await dunyaKur(t, 4191, { 1: 'BIRR' });
    const sure = {};
    await d.sayfada(1, 'terminal', () => { clearInterval(window.zamanlayici); document.querySelector('#derinlik tbody').innerHTML = ''; window.ciz = () => {}; });
    await d.olana('kesinti panele yazilir', async () => /Veri gelmiyor/.test((await d.veri())?.uyari.join()), 20);
    await d.sayfada(1, 'terminal', () => { location.reload(); });
    sure.derinlik = await d.artar('BIRR', 'derinlik gelince surer');
    assert.deepEqual((await d.veri()).uyari, []);

    await d.sayfada(1, 'telegram', () => document.querySelector('iframe').remove());
    sure.terminal = await d.artar('BIRR', 'Terminal yeniden acilir');
    assert.equal(await d.sayfada(1, 'telegram', () => document.querySelectorAll('iframe').length), 1);

    await d.sayfada(1, 'telegram', () => { location.href = 'about:blank'; }).catch(() => {});
    sure.telegram = await d.artar('BIRR', 'Telegram sekmesi yeniden acilir');

    await d.chromeKapat(1);
    sure.chrome = await d.artar('BIRR', 'Chrome yeniden acilir');
    t.diagnostic(`toparlanma sureleri (sn): ${JSON.stringify(sure)}`);
    assert.equal(d.bot.exitCode, null);
    assert.doesNotMatch(d.kayit, /HATA/);
  });

  test('devre kesici: Terminal yeniden acilmaz, acilinca surer', async (t) => {
    const d = await dunyaKur(t, 4192, { 1: 'BIRR' }, { devre: true });
    await d.sayfada(1, 'terminal', () => {
      window.durdu = true;
      clearInterval(window.zamanlayici);
      window.asilCiz = ciz;
      window.ciz = () => {};
      document.querySelector('#derinlik tbody').innerHTML = '';
      document.querySelector('#saat').textContent = new Date(Date.now() - 30000).toLocaleTimeString('en-GB', { timeZone: 'Europe/Istanbul' });
    });
    await d.olana('devre kesici panele yazilir', async () => /devre kesici/.test((await d.veri())?.uyari.join()), 25);
    await new Promise((r) => { setTimeout(r, 9000); });
    assert.doesNotMatch(d.kayit, /bastan aciliyor|Veri gelmiyor/);
    await d.sayfada(1, 'terminal', () => { window.durdu = false; window.ciz = window.asilCiz; window.ciz(); window.zamanlayici = setInterval(window.ciz, 500); });
    await d.artar('BIRR', 'acilinca surer');
    assert.deepEqual((await d.veri()).uyari, []);
  });

  test('oturum: kopunca baglanir, baska cihazdan giriste kullaniciyi cagirir; diger hesap etkilenmez', async (t) => {
    const d = await dunyaKur(t, 4193, { 1: 'BIRR', 2: 'IKII' });
    const goster = (n, durum) => d.sayfada(n, 'terminal', `() => { const b = document.querySelector('#bitti'); b.dataset.state = '${durum}'; b.style.opacity = 1; }`);
    await goster(1, 'disconnect');
    await d.olana('baglan dugmesine basilir', () => d.sayfada(1, 'terminal', () => window.baglanan === 1));
    await d.artar('BIRR', 'baglaninca surer');
    await goster(1, 'device');
    await d.olana('kullanici cagrilir', async () => /KULLANICI GEREKLI: 1/.test((await d.veri())?.uyari.join()));
    await d.artar('IKII', '2 okumaya devam eder');
    assert.equal(await d.sayfada(1, 'terminal', () => window.baglanan), 1);
    assert.deepEqual(await d.sayfada(1, 'telegram', () => [window.yenilenen, window.menu]), [0, 1]);
    assert.equal(d.bot.exitCode, null);
  });
});
