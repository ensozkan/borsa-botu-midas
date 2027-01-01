// Testler icin: gecici proje kopyasi + sahte Telegram + sahte Veri Terminali. Asil profile ve kayitlara dokunmaz.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { KOK, acikPort, baglan, chromeKapat, sekmeler } from '../src/cdp.js';

export const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

const terminal = () => `${readFileSync(path.join(KOK, 'deneme/sayfa.html'), 'utf8').replace('</html>', '')}
<div class="more-menu-item" data-action="openMoversView"></div><div id="moversContainer"></div>
<span class="tg-idx-item" data-idx-key="XU100"><span class="tg-idx-chg">+1.20%</span></span>
<script>document.querySelector('.more-menu-item').onclick=()=>{document.querySelector('#moversContainer').innerHTML='<select data-action-change="setMoversIndex"><option value="all">Endeks</option><option>XU100</option></select><div id="mvListHead">3 hisse</div><div id="mvCols"><button data-col="volume">Hacim</button></div><div id="mvList">'+[['UCUU','210,50','+2,10%','3,1 Mr₺'],['IKII','105,20','+1,50%','9 Mr₺'],['ZAYIF','99,00','+0,40%','900 Mn₺'],['TAVAN','55,00','+9,90%','5 Mr₺']].map(([h,...x])=>'<div class="mv-row" data-key="'+h+'"><div class="mv-grid"><span>'+h+'</span>'+x.map((y)=>'<b>'+y+'</b>').join('')+'</div></div>').join('')+'</div>';document.querySelector('[data-col=volume]').onclick=(e)=>{e.target.textContent='Hacim ▾'}}</script>
<span id="symbolDisplay">DENEM</span><span id="sayac">29:00</span>
<div id="bitti" data-state="session" style="opacity:0">Oturum Sona Erdi</div><button id="yenile"></button><button id="baglan"></button>
<span id="tavan">129,30</span><span id="taban">105,90</span><span id="saat">-</span>
<script>setInterval(()=>{if(!window.durdu)document.querySelector('#saat').textContent=new Date().toLocaleTimeString('en-GB',{timeZone:'Europe/Istanbul'})},200);
window.secilen=0;window.sec=(h)=>{window.secilen++;document.querySelector('#hisse').textContent=h;document.querySelector('#symbolDisplay').textContent=h;ciz()};
document.querySelector('#yenile').onclick=()=>parent.postMessage('yenile','*');
document.querySelector('#baglan').onclick=()=>{window.baglanan=(window.baglanan??0)+1;setTimeout(()=>{document.querySelector('#bitti').style.opacity=0},500)};</script></html>`;

const telegram = (adres) => `<!doctype html><meta charset="utf-8"><title>Sahte Telegram</title>
<button class="new-message-bot-commands is-view">\ue9d4 Veri Terminali</button><div id="yer"></div>
<script>window.menu=0;window.yenilenen=0;
const sor=()=>{const p=document.createElement('div');p.className='popup popup-confirmation active';
p.innerHTML='<div class="popup-title">Veri Terminali</div><p class="popup-description">To launch this web app, you will connect to its website.</p><button class="popup-button">Launch</button><button class="popup-button">Cancel</button>';
p.querySelector('button').onclick=()=>{p.remove();const f=document.createElement('iframe');f.width=900;f.height=900;f.src=${JSON.stringify(adres)};document.querySelector('#yer').append(f)};document.body.append(p)};
document.querySelector('.new-message-bot-commands').onclick=()=>{window.menu++;sor()};
onmessage=(e)=>{if(e.data==='yenile'){window.yenilenen++;document.querySelector('iframe').remove();sor()}};</script>`;

/** Gecici kopyada botu kurar: hisseler panelden secilmemis, saatler acik, Midas ve Wi-Fi yok. */
const kod = (port, hisseler) => `
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
cpSync(${JSON.stringify(path.join(KOK, 'piyasa-yapici'))}, 'piyasa-yapici', { recursive: true, filter: (y) => !/[\\\\/](veri|test)$/.test(y) });
const a = JSON.parse(readFileSync('piyasa-yapici/ayar.json', 'utf8'));
a.hisseler = ${JSON.stringify(hisseler)};
a.saat = { ...a.saat, ilkAlis: '00:00:00', sonAlis: '23:59:58', kapat: '23:59:59' };
writeFileSync('piyasa-yapici/ayar.json', JSON.stringify(a));
const { calistir } = await import(pathToFileURL(path.resolve('piyasa-yapici/canli.js')));
process.exit(await calistir({ site: 'sahte', herGun: true, port: ${port}, midasPort: 0, wifiVar: false }));`;

/** hisseler: hesap no -> hisse. girisli: Telegram girisi daha once gorulmus hesaplar; yalnizca 1. hesap girissiz baslayabilir. Girisli hisseler okunmaya baslayinca doner. */
export async function dunyaKur(t, port, hisseler, { devre = false, girisli = Object.keys(hisseler) } = {}) {
  const kok = mkdtempSync(path.join(os.tmpdir(), 'borsa-test-'));
  const sun = async (govde) => {
    const s = http.createServer((_, c) => c.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(govde));
    await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
    return s;
  };
  const ter = await sun(terminal());
  const tel = await sun(telegram(`http://localhost:${ter.address().port}/terminal`)); // baska site: gercekteki gibi ayri cerceve
  const sayfa = `http://127.0.0.1:${tel.address().port}/`;

  cpSync(path.join(KOK, 'src'), path.join(kok, 'src'), { recursive: true });
  writeFileSync(path.join(kok, 'package.json'), '{"type":"module"}');
  cpSync(path.join(KOK, 'siteler'), path.join(kok, 'siteler'), { recursive: true });
  const oku = (y) => JSON.parse(readFileSync(path.join(KOK, y), 'utf8'));
  const asil = oku('siteler/veri-terminali.json');
  const deneme = oku('siteler/deneme.json');
  if (devre) Object.assign(deneme, { azamiGecikmeSn: 120, alanlar: { ...deneme.alanlar, tavan: '#tavan', taban: '#taban', saat: '#saat' } });
  writeFileSync(path.join(kok, 'siteler/sahte.json'), JSON.stringify({ ...deneme, adresKalibi: '/terminal', aralikMs: 200, hisseSec: 'sec', gecisBekleMs: 200, kesintiBekleSn: 2, sessiz: true, gizliChrome: true,
    gorunum: { kapali: '#yok', ac: '#yok' }, oturum: { sayac: '#sayac', bitti: '#bitti', yenile: '#yenile', baglan: '#baglan' },
    onay: { ...asil.onay, sayfa }, mini: { ...asil.mini, sohbet: `${sayfa}#@bot` } }));

  mkdirSync(path.join(kok, 'piyasa-yapici', 'veri'), { recursive: true });
  writeFileSync(path.join(kok, 'piyasa-yapici', 'veri', 'girisler.json'), JSON.stringify(girisli));
  const profil = (n) => path.join(kok, n === 1 ? 'profil' : `profil${n}`);
  const d = { kok, kayit: '' };
  d.bot = spawn(process.execPath, ['--input-type=module', '-e', kod(port, hisseler)], { cwd: kok });
  for (const k of [d.bot.stdout, d.bot.stderr]) k.on('data', (x) => { d.kayit += x; });
  d.chromeKapat = async (n) => chromeKapat(await acikPort(profil(n)));
  t.after(async () => {
    d.bot.kill();
    await bekle(300);
    await Promise.all(Object.keys(hisseler).map((n) => d.chromeKapat(Number(n)).catch(() => {})));
    for (const s of [ter, tel]) { s.closeAllConnections(); s.close(); }
    await bekle(1000);
    try { rmSync(kok, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* Windows kilidi */ }
  });
  d.veri = async () => { try { return await (await fetch(`http://127.0.0.1:${port}/veri`)).json(); } catch { return null; } };
  d.okuma = async (h) => (await d.veri())?.okuma[h] ?? 0;
  d.olana = async (ne, kosul, sn = 25) => {
    const bas = Date.now();
    while (Date.now() - bas < sn * 1000) { if (await kosul()) return Math.round((Date.now() - bas) / 100) / 10; await bekle(100); }
    assert.fail(`${ne} olmadi\n${d.kayit}`);
  };
  /** yer: 'terminal' ya da 'telegram'. */
  d.sayfada = async (n, yer, fn) => {
    const s = await baglan((await sekmeler(await acikPort(profil(n)))).find((x) => (yer === 'terminal' ? x.url.includes('/terminal') : x.url.startsWith(sayfa))).webSocketDebuggerUrl);
    try { return await s.calistir(fn); } finally { s.kapat(); }
  };
  d.artar = async (h, ne, sn = 40) => { const once = await d.okuma(h); return d.olana(ne, async () => await d.okuma(h) > once + 5, sn); };
  for (const [no, h] of Object.entries(hisseler)) if (no === '1' || girisli.includes(no)) await d.olana(`${h} okunur`, async () => await d.okuma(h) > 5, 40);
  return d;
}
