// Ayni anda iki bot calismasin. Calisan bot dosyayi 5 saniyede bir tazeler; bayat dosya kapanmis bottan kalmadir.
import { rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

/** Kilit dosyasinin son tazelenmesinden bu yana gecen sure (ms); dosya yoksa null. */
export function kilitYasi(dosya) {
  try { return Date.now() - statSync(dosya).mtimeMs; } catch { return null; }
}

/** Kilidi alir. Baska bot calisiyorsa false doner; coken bottan kalan kilidi en cok `bayatMs` bekleyip devralir. */
export async function kilitAl(dosya, { tazeleMs = 5000, bayatMs = 15000 } = {}) {
  const ilk = kilitYasi(dosya);
  if (ilk !== null && ilk < bayatMs) {
    await bekle(tazeleMs + 1000);
    const y = kilitYasi(dosya);
    if (y !== null && y < tazeleMs + 1000) return false; // bu arada tazelendi: sahibi yasiyor
  }
  rmSync(dosya, { force: true });
  try { writeFileSync(dosya, String(process.pid), { flag: 'wx' }); } catch { return false; }
  setInterval(() => { try { const t = new Date(); utimesSync(dosya, t, t); } catch { /* sonraki turda */ } }, tazeleMs).unref();
  process.on('exit', () => rmSync(dosya, { force: true }));
  return true;
}
