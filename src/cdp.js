// Chrome'u acar ve DevTools baglantisi uzerinden sekmelere baglanir.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

export const KOK = path.resolve(import.meta.dirname, '..');
export const PROFIL = path.join(KOK, 'profil');
/** Her Telegram hesabinin kendi Chrome profili var: 1 -> profil, 2 -> profil2. */
export const profilYolu = (hesap) => (hesap === 1 ? PROFIL : path.join(KOK, `profil${hesap}`));

const CHROME_YOLLARI = [
  process.env.CHROME_YOLU,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

async function json(port, yol, method = 'GET') {
  const c = await fetch(`http://127.0.0.1:${port}${yol}`, { method, signal: AbortSignal.timeout(3000) });
  if (!c.ok) throw new Error(`Chrome yaniti: ${c.status}`);
  return c.json();
}

/** Botun Chrome'u aciksa portunu, degilse null dondurur. */
export async function acikPort(profil = PROFIL) {
  try {
    const port = Number(readFileSync(path.join(profil, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
    await json(port, '/json/version');
    return port;
  } catch {
    return null;
  }
}

/** Botun ayri profilli Chrome'unu acar; zaten aciksa ona baglanir. */
export async function chromeAc({ profil = PROFIL, adresler = [], gizli = false } = {}) {
  const acik = await acikPort(profil);
  if (acik) {
    for (const a of adresler) await json(acik, `/json/new?${encodeURIComponent(a)}`, 'PUT');
    return acik;
  }
  const chrome = CHROME_YOLLARI.find((y) => y && existsSync(y));
  if (!chrome) throw new Error('Chrome bulunamadi. CHROME_YOLU ortam degiskenine chrome.exe yolunu yaz.');
  mkdirSync(profil, { recursive: true });
  rmSync(path.join(profil, 'DevToolsActivePort'), { force: true });
  spawn(chrome, [
    `--user-data-dir=${profil}`,
    '--remote-debugging-port=0', // rastgele port, yalnizca 127.0.0.1
    '--no-first-run',
    '--no-default-browser-check',
    // Arkada kalan sekme yavaslamasin, veri donmasin:
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    ...(gizli ? ['--headless=new'] : []),
    ...adresler,
  ], { detached: true, stdio: 'ignore' }).unref();

  for (let i = 0; i < 100; i++) {
    const port = await acikPort(profil);
    if (port) return port;
    await bekle(150);
  }
  throw new Error('Chrome acildi ama baglanilamadi.');
}

export async function chromeKapat(port) {
  const { webSocketDebuggerUrl } = await json(port, '/json/version');
  const b = await baglan(webSocketDebuggerUrl);
  await b.gonder('Browser.close').catch(() => {});
}

/** Acik sekmeler ve farkli siteden gomulu cerceveler. */
export async function sekmeler(port) {
  return (await json(port, '/json/list')).filter((s) => s.type === 'page' || s.type === 'iframe');
}

export async function baglan(wsAdresi) {
  const ws = new WebSocket(wsAdresi);
  await new Promise((tamam, hata) => {
    const sayac = setTimeout(() => { ws.close(); hata(new Error('Sekme 5 sn icinde baglanmadi.')); }, 5000);
    ws.addEventListener('open', () => { clearTimeout(sayac); tamam(); }, { once: true });
    ws.addEventListener('error', () => { clearTimeout(sayac); hata(new Error('Sekmeye baglanilamadi.')); }, { once: true });
  });
  let sira = 0;
  const bekleyen = new Map();
  const dinleyen = new Set();
  ws.addEventListener('message', (o) => {
    const m = JSON.parse(o.data);
    if (!m.id) for (const f of dinleyen) f(m);
    const b = bekleyen.get(m.id);
    if (!b) return;
    bekleyen.delete(m.id);
    clearTimeout(b.sayac);
    if (m.error) b.hata(new Error(m.error.message));
    else b.tamam(m.result);
  });
  ws.addEventListener('close', () => {
    for (const b of bekleyen.values()) {
      clearTimeout(b.sayac);
      b.hata(new Error('Sekme baglantisi koptu.'));
    }
    bekleyen.clear();
  });

  const gonder = (method, params = {}, sureMs = 5000) => new Promise((tamam, hata) => {
    if (ws.readyState !== WebSocket.OPEN) return hata(new Error('Sekme baglantisi koptu.'));
    const id = ++sira;
    const sayac = setTimeout(() => {
      bekleyen.delete(id);
      hata(new Error(`Sekme ${sureMs} ms icinde yanit vermedi.`));
    }, sureMs);
    bekleyen.set(id, { tamam, hata, sayac });
    ws.send(JSON.stringify({ id, method, params }));
  });

  return {
    gonder,
    kapat: () => ws.close(),
    /** Tarayici olaylarini dinler; donen fonksiyon birakir. */
    dinle: (f) => { dinleyen.add(f); return () => dinleyen.delete(f); },
    /** Fonksiyonu sayfanin icinde calistirir, sonucunu dondurur. */
    async calistir(fn, arg = null) {
      const r = await gonder('Runtime.evaluate', {
        expression: `(${fn})(${JSON.stringify(arg)})`,
        returnByValue: true,
        awaitPromise: true,
      });
      if (r.exceptionDetails) {
        throw new Error(`Sayfa hatasi: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      }
      return r.result.value;
    },
  };
}
