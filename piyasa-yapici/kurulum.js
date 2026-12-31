// Ilk kurulum icin: Telegram penceresini acar ve giris yapilmis mi bakar. Giris bilgisine dokunmaz, girisi kullanici yapar.
import { existsSync } from 'node:fs';
import { acikPort, baglan, chromeAc, profilYolu, sekmeler } from '../src/cdp.js';

function sayfadaBak({ dugme, yazi }) {
  const gorunen = (q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length);
  if (gorunen(dugme).some((e) => e.textContent.replace(/[\ue000-\uf8ff]/g, '').replace(/\s+/g, ' ').trim() === yazi)) return 'hazir';
  return document.body.classList.contains('has-auth-pages') || gorunen('#auth-pages').length ? 'giris' : 'sohbet';
}

const telegramSekmesi = async (port, ayar) => {
  const l = (await sekmeler(port)).filter((s) => s.type === 'page' && s.url.startsWith(ayar.onay.sayfa));
  return l.find((s) => s.url === ayar.mini.sohbet) ?? l[0];
};

/** yok (hic acilmadi) | kapali | sekme (pencerede Telegram yok) | giris | sohbet (giris var, bot sohbeti hazir degil) | hazir */
export async function telegramDurumu(hesap, ayar) {
  const profil = profilYolu(hesap);
  const port = await acikPort(profil);
  if (!port) return existsSync(profil) ? 'kapali' : 'yok';
  if ((await sekmeler(port)).some((s) => s.url.includes(ayar.adresKalibi))) return 'hazir';
  const t = await telegramSekmesi(port, ayar);
  if (!t) return 'sekme';
  const s = await baglan(t.webSocketDebuggerUrl);
  try { return await s.calistir(sayfadaBak, ayar.mini); } finally { s.kapat(); }
}

/** Hesabin penceresini acar; aciksa one getirir. */
export async function telegramAc(hesap, ayar) {
  const profil = profilYolu(hesap);
  const port = await acikPort(profil);
  const t = port && await telegramSekmesi(port, ayar);
  if (!t) return void await chromeAc({ profil, gizli: ayar.gizliChrome, adresler: [ayar.mini.sohbet] });
  const s = await baglan(t.webSocketDebuggerUrl);
  try { await s.gonder('Page.bringToFront'); } finally { s.kapat(); }
}
