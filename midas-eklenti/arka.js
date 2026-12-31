// Bottan is bekler, acik Midas sekmesine iletir. Yalnizca bu bilgisayardaki botla (127.0.0.1:4174) konusur.
const BOT = 'http://127.0.0.1:4174';
const MIDAS = chrome.runtime.getManifest().content_scripts[0].matches;
const BASLIK = { 'x-midas-eklenti': '1', 'x-midas-surum': chrome.runtime.getManifest().version }; // bot eski surumu fark edip uyarir
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
let calisiyor = false;

let formSekmesi = null; // formu hazirlanan sekme: gonder ayni sekmeye gider

const ilet = (t, ne, arg) => chrome.tabs.sendMessage(t.id, { ne, arg }).catch(() => null);

/** Kullanici o an sekme surukluyorsa Chrome izin vermez: biraz bekleyip dener, olmazsa is arkadaki sekmede yapilir. */
async function oneGetir(t) {
  for (let i = 0; i < 5; i++) {
    try {
      const p = await chrome.windows.get(t.windowId);
      await chrome.windows.update(t.windowId, { focused: true, ...(p.state === 'minimized' ? { state: 'normal' } : {}) });
      await chrome.tabs.update(t.id, { active: true });
      return;
    } catch { await bekle(300); }
  }
}

/** Birden cok Midas sekmesi varsa grafik ve Pozisyonlar listesi acik olan, esitlikte en son bakilan. */
async function sekmeSec(l) {
  l.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
  if (l.length > 1) for (const t of l) if ((await ilet(t, 'durum'))?.sonuc === 'hazir') return t;
  return l[0];
}

async function sekmeyeYap({ ne, arg }) {
  const l = await chrome.tabs.query({ url: MIDAS });
  if (!l.length) return ne === 'durum' ? { sonuc: 'sekme' } : { hata: "Chrome'da Midas Atlas sayfası açık değil" };
  if (ne === 'birak') { await Promise.all(l.map((t) => ilet(t, ne, arg))); return { sonuc: true }; }
  const sekme = (ne === 'gonder' && l.find((t) => t.id === formSekmesi)) || await sekmeSec(l);
  if (sekme.autoDiscardable) await chrome.tabs.update(sekme.id, { autoDiscardable: false }); // bellek icin uyutulmasin
  if (ne === 'hazirla') formSekmesi = sekme.id;
  // Emir veren ve iptal eden isler gorunur sayfada yapilir, kullanici da gormeli. Okumak icin one gelmez.
  if (['hazirla', 'gonder', 'iptal'].includes(ne)) await oneGetir(sekme);
  let y = await ilet(sekme, ne, arg);
  if (ne === 'oku' && y?.hata && !sekme.active) { await oneGetir(sekme); y = await ilet(sekme, ne, arg); } // arkada okunamadi
  return y ?? (ne === 'durum' ? { sonuc: 'yenile' } : { hata: 'Midas sayfasını bir kez yenile' });
}

// Arkadaki Midas sayfasi icin sure tutar (bkz. form.js bekle).
chrome.runtime.onMessage.addListener((x, _, yanit) => {
  if (!(x?.bekle >= 0)) return false;
  setTimeout(yanit, x.bekle);
  return true;
});

async function dongu() {
  if (calisiyor) return;
  calisiyor = true;
  for (;;) {
    try {
      const c = await fetch(`${BOT}/is`, { headers: BASLIK, signal: AbortSignal.timeout(25000) });
      if (c.status === 200) {
        const is = await c.json();
        const y = await sekmeyeYap(is).catch((e) => ({ hata: e.message }));
        await fetch(`${BOT}/sonuc`, { method: 'POST', headers: BASLIK, body: JSON.stringify({ id: is.id, ...y }) });
      } else if (c.status !== 204) await bekle(5000);
    } catch { await bekle(5000); } // bot kapali
    await chrome.runtime.getPlatformInfo(); // eklentinin uyutulmasini onler
  }
}

// Eklenti yenilenince acik Midas sayfasindaki eski kod calismaz: sayfayi da yenile.
chrome.runtime.onInstalled.addListener(async () => { for (const t of await chrome.tabs.query({ url: MIDAS })) chrome.tabs.reload(t.id); });
chrome.alarms.create('uyan', { periodInMinutes: 0.5 });
for (const o of [chrome.alarms.onAlarm, chrome.runtime.onStartup, chrome.runtime.onInstalled]) o.addListener(dongu);
dongu();
