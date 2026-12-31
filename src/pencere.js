// Bir hesabin Chrome penceresini ve icindeki Veri Terminali'ni ayakta tutar. Eksik olani kendisi acar.
import { acikPort, baglan, chromeAc, profilYolu, sekmeler } from './cdp.js';
import { baslatOnayi, menudenAc } from './onay.js';

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

function oturumOku(q) {
  const s = document.querySelector(q.sayac)?.textContent.match(/(\d+):(\d\d)/);
  const b = document.querySelector(q.bitti);
  return {
    kalanSn: s ? s[1] * 60 + Number(s[2]) : null,
    sureDoldu: b?.dataset.state === 'session', koptu: b?.dataset.state === 'disconnect',
    bitti: b && getComputedStyle(b).opacity === '1' ? b.innerText.replace(/\s+/g, ' ').trim().slice(0, 60) : null,
  };
}

export class Pencere {
  sekme = null;
  #gorunur = null; // sayfayi gorunur tutan baglanti
  #sonMenu = 0;
  #sonBaslatma = 0;
  #baslatmaAraMs = 0;

  constructor({ hesap, ayar, yaz }) {
    this.profil = profilYolu(hesap);
    this.ayar = ayar;
    this.yaz = yaz;
  }

  oturum = () => this.sekme.calistir(oturumOku, this.ayar.oturum);

  kapat() {
    this.sekme?.kapat();
    this.#gorunur?.kapat();
    this.sekme = null;
    this.#gorunur = null;
  }

  /** Pencere kucultulurse site derinligi cizmeyi birakir: sayfaya gorunur oldugunu bildirir. Baglanti koptuysa hata verir. */
  async gorunurTut() {
    await this.#gorunur?.gonder('Emulation.setFocusEmulationEnabled', { enabled: true });
  }

  /** Terminal'e baglanir. Chrome, Telegram ya da Terminal kapaliysa once onlari acar. */
  async ac() {
    this.kapat();
    let port = await acikPort(this.profil);
    if (!port) {
      this.yaz('Chrome penceresi kapali, aciliyor.');
      port = await chromeAc({ profil: this.profil, gizli: this.ayar.gizliChrome, adresler: [this.ayar.mini.sohbet] });
    }
    await this.#telegramda(port, (s) => this.#onayGec(s));
    if (!(await this.#terminaller(port)).length) await this.#terminalAc(port);
    this.sekme = await this.#enSaglam(await this.#terminaller(port));
    const ust = await this.#telegram(port);
    this.#gorunur = ust ? await baglan(ust.webSocketDebuggerUrl) : null;
    await this.gorunurTut();
    // Sayfa sunucuya baglanmadan hisse secilirse istek bosa gider.
    for (let i = 0; i < 20; i++) {
      const o = await this.oturum();
      if (o.bitti || (o.kalanSn !== null && await this.sekme.calistir((fn) => typeof window[fn] === 'function', this.ayar.hisseSec))) return;
      await bekle(400);
    }
  }

  /** Hicbir sey ise yaramadiysa Telegram sayfasini yeniler; sonraki ac() Terminal'i bastan acar. Siteyi yormamak icin arasi giderek uzar. */
  async bastanBaslat() {
    if (Date.now() - this.#sonBaslatma < this.#baslatmaAraMs) return false;
    this.#sonBaslatma = Date.now();
    this.#baslatmaAraMs = Math.min(1800000, Math.max(180000, this.#baslatmaAraMs * 2));
    const port = await acikPort(this.profil);
    if (!port) return false;
    this.yaz('Terminal bastan aciliyor.');
    this.kapat();
    this.#sonMenu = 0;
    await this.#telegramda(port, (s) => s.gonder('Page.reload'));
    await bekle(2000);
    return true;
  }

  /**
   * Hisse sayfasini tam ekran acar. Hisse zaten acik ve veri geliyorsa yeniden secmez: bosuna istek harcanmasin.
   * Istek bir kez gonderilir, sayfanin yuklenmesi beklenir; 5 sn'de olmazsa bir kez daha denenir. Acilmazsa hata verir.
   */
  async hisseAc(hisse, zorla) {
    let istek = 0;
    for (const bas = Date.now(); Date.now() - bas < 11000;) {
      const ne = await this.sekme.calistir(({ g, sec, git, h, iste }) => {
        const kapali = document.querySelector(g.kapali);
        const ayni = document.querySelector('#symbolDisplay')?.innerText === h;
        const dugme = document.querySelector(g.ac);
        if (!iste && !kapali && ayni) return 'hazir';
        if (kapali && dugme?.getClientRects().length && ayni) dugme.click();
        else if (iste) window[kapali && window[git] ? git : sec](h); // baska sayfadaysak (liste, ana sayfa) hisseye git
        else return 'bekliyor';
        return 'istendi';
      }, { g: this.ayar.gorunum, sec: this.ayar.hisseSec, git: this.ayar.hisseGit, h: hisse, iste: zorla || (istek === 0 ? await this.#baskaHisse(hisse) : Date.now() - istek > 5000) });
      if (ne === 'hazir') {
        if (istek) await bekle(this.ayar.gecisBekleMs); // gecisten hemen sonra onbellekteki eski degerler gorunebilir
        return;
      }
      if (ne === 'istendi') istek = Date.now();
      zorla = false;
      await bekle(400);
    }
    throw new Error(`${hisse} sayfasi acilmadi, site yanit vermiyor`);
  }

  #baskaHisse = (hisse) => this.sekme.calistir(({ g, h }) => Boolean(document.querySelector(g.kapali)) || document.querySelector('#symbolDisplay')?.innerText !== h, { g: this.ayar.gorunum, h: hisse });

  saglikli() {
    this.#baslatmaAraMs = 0;
  }

  #terminaller = async (port) => (await sekmeler(port)).filter((s) => s.url.includes(this.ayar.adresKalibi));

  async #telegram(port) {
    const l = (await sekmeler(port)).filter((s) => s.type === 'page' && s.url.startsWith(this.ayar.onay.sayfa));
    return l.find((s) => s.url === this.ayar.mini.sohbet) ?? l[0];
  }

  async #telegramda(port, is) {
    const t = await this.#telegram(port);
    if (!t) return null;
    const s = await baglan(t.webSocketDebuggerUrl);
    try { return await is(s); } finally { s.kapat(); }
  }

  async #onayGec(s) {
    const sonuc = await s.calistir(baslatOnayi, this.ayar.onay);
    if (sonuc !== 'yok') this.yaz(`Baslatma onayi ${sonuc}`);
    if (sonuc.startsWith('taninmadi')) throw new Error('Telegram taninmayan bir pencere gosteriyor');
    return sonuc;
  }

  async #terminalAc(port) {
    let neden = '';
    for (let i = 0; i < 40; i++) {
      if ((await this.#terminaller(port)).length) return;
      if (!await this.#telegram(port)) {
        if (i % 15 === 0) await chromeAc({ profil: this.profil, adresler: [this.ayar.mini.sohbet] });
      } else {
        try {
          const onay = await this.#telegramda(port, (s) => this.#onayGec(s));
          // Oturum yenilenirken Terminal birkac saniye kaybolur: menuye hemen basma, ikincisi acilmasin.
          if (onay === 'yok' && i >= 4 && Date.now() - this.#sonMenu > 15000) {
            neden = await this.#telegramda(port, (s) => s.calistir(menudenAc, this.ayar.mini));
            if (neden === 'basildi') {
              this.#sonMenu = Date.now();
              this.yaz('Veri Terminali Telegram menusunden acildi.');
            }
          }
        } catch (e) { neden = e.message; } // sayfa yukleniyor olabilir
      }
      await bekle(1000);
    }
    throw new Error(`Veri Terminali acilamadi: ${neden}`);
  }

  /** Yenilemeden sonra eski Terminal sayfada kalabiliyor: oturumu acik ve en uzun suresi kalani secer. */
  async #enSaglam(adaylar) {
    const l = [];
    for (const a of adaylar) {
      let s = null;
      try {
        s = await baglan(a.webSocketDebuggerUrl);
        const o = await s.calistir(oturumOku, this.ayar.oturum);
        l.push({ s, puan: (o.bitti ? 0 : 1e6) + (o.kalanSn ?? 0) });
      } catch { s?.kapat(); }
    }
    if (!l.length) throw new Error('Veri Terminali yanit vermiyor');
    l.sort((a, b) => b.puan - a.puan);
    for (const x of l.slice(1)) x.s.kapat();
    return l[0].s;
  }
}
