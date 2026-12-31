// Botu acar; cokerse ya da donarsa yeniden baslatir. BASLAT-PIYASA-YAPICI.cmd bunu calistirir, pencere acik kalmali.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { kilitYasi } from '../src/kilit.js';

const KOK = path.resolve(import.meta.dirname, '..');
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

/** komut: denemek icin degistirilebilir. Bot 3 ile cikarsa (baska bot calisiyor) 3 dondurur. */
export async function gozcu({ komut = [path.join(import.meta.dirname, 'canli.js')], kilit = path.join(KOK, 'veri', 'bot.kilit'), klasor = path.join(import.meta.dirname, 'veri'), kontrolMs = 10000, donmaMs = 60000, araMs = 5000, surer = () => true } = {}) {
  mkdirSync(klasor, { recursive: true });
  const yaz = (m) => {
    process.stdout.write(m);
    try { appendFileSync(path.join(klasor, `log-${new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' })}.txt`), m); } catch { /* kayit yazilamasa da bot surer */ }
  };
  let bot = null;
  process.on('exit', () => bot?.kill());
  while (surer()) {
    bot = spawn(process.execPath, komut, { cwd: KOK, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    for (const k of [bot.stdout, bot.stderr]) k.setEncoding('utf8').on('data', yaz);
    let kod = null;
    const bitti = new Promise((r) => { bot.on('exit', (k) => { kod = k ?? -1; r(); }); bot.on('error', () => { kod = -1; r(); }); });
    // Bilgisayar uykudan uyaninca kilit eski gorunur: ancak ust uste 3 kez eskiyse donmus say.
    for (let eski = 0; kod === null;) {
      await Promise.race([bitti, bekle(kontrolMs)]);
      if (kod !== null) break;
      eski = (kilitYasi(kilit) ?? 0) > donmaMs ? eski + 1 : 0;
      if (eski >= 3) { yaz('[gozcu] Bot donmus, yeniden baslatiliyor.\n'); bot.kill(); await bitti; }
      if (!surer()) { bot.kill(); await bitti; }
    }
    if (kod === 3) return 3;
    if (kod !== 0 && surer()) yaz(`[gozcu] Bot durdu (kod ${kod}), yeniden baslatiliyor.\n`);
    await bekle(araMs);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) process.exit(await gozcu());
