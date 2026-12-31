// Midas emir formunu doldurur. "Emir ver"e yalnizca gonder() basar: form istenenle birebir ayniysa ve yalnizca bir kez.
// Baska her tiklama bas()'tan gecer, o da gonderme tusunu reddeder. Enter kullanilmaz.
// Hisse, yon, tur, fiyat ve adet birebir tutmazsa form kapatilir.
(() => {
  const FORM = '[data-slot=order-popover-portal-root]';
  const KUTU = '[data-slot=number-input], [data-slot=multi-mode-number-input]';
  const ARAMA = '[data-gtm-handle=global-search-input-focus]';
  const TIPLER = { limit: 'Limit emri', stop: 'Kâr al zarar durdur' };
  const FIYAT = { limit: 'Limit fiyatı', stop: 'Zarar durdurma fiyatı' };
  const uyu = (ms) => new Promise((r) => setTimeout(r, ms));
  /** Chrome arkadaki sekmenin zamanlayicisini saniyede bire (sonra dakikada bire) dusurur: o zaman sureyi eklentinin arka plani tutar. */
  async function bekle(ms) {
    if (!document.hidden) return uyu(ms);
    try { await chrome.runtime.sendMessage({ bekle: ms }); } catch { await uyu(ms); }
  }
  const q = (s, kok = document) => kok.querySelector(s);
  const qq = (s, kok = document) => [...kok.querySelectorAll(s)];
  const m = (e) => e?.textContent.replace(/\s+/g, ' ').trim() ?? null;
  const sayi = (s) => { const t = (s ?? '').replace(/[^\d.,-]/g, ''); return t ? Number(t.replace(/\./g, '').replace(',', '.')) : null; };
  let bizim = null; // botun doldurdugu form

  async function olana(ne, kosul, ms = 5000) {
    for (const bas = Date.now(); Date.now() - bas < ms; await bekle(80)) { const x = kosul(); if (x) return x; }
    throw new Error(ne);
  }

  function bas(e) {
    if (!e) throw new Error('Midas düğmesi bulunamadı');
    if (e.closest('[type=submit], [data-gtm-handle=order-submit]')) throw new Error('Gönderme tuşuna basılmaz');
    const r = e.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, composed: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    e.dispatchEvent(new PointerEvent('pointermove', { ...o, button: -1 }));
    e.dispatchEvent(new PointerEvent('pointerdown', { ...o, buttons: 1 }));
    e.dispatchEvent(new MouseEvent('mousedown', { ...o, buttons: 1 }));
    e.dispatchEvent(new PointerEvent('pointerup', o));
    e.dispatchEvent(new MouseEvent('mouseup', o));
    e.click();
  }

  function degerVer(i, v) {
    i.focus();
    i.select();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v);
    i.dispatchEvent(new InputEvent('input', { bubbles: true, data: v, inputType: 'insertText' }));
  }

  const panel = () => q(`${FORM} [role=tabpanel][data-state=active]`);
  const kutular = () => Object.fromEntries(qq('input', panel()).map((i) => {
    const s = i.closest(KUTU);
    return [q('label', s ?? i)?.title || m(q('[data-gtm-handle=multi-mode-input-cycle] span', s ?? i)), i];
  }));

  function form() {
    const k = q(FORM);
    const p = panel();
    if (!p || !q('[data-gtm-handle=order-submit]', k)) return null;
    return {
      hisse: m(q('[data-slot=floating-popover-title]', k)),
      yon: { buy: 'al', sell: 'sat' }[p.id.split('-').at(-1)] ?? null,
      tip: m(q('#order-type-select', k)),
      kutu: Object.fromEntries(Object.entries(kutular()).map(([a, i]) => [a, sayi(i.value)])),
      zararDurdur: q('[data-gtm-handle=order-stop-loss-toggle]', p)?.dataset.state === 'on',
      karAl: q('[data-gtm-handle=order-take-profit-toggle]', p)?.dataset.state === 'on',
      satilabilir: sayi(/([\d.]+) adet satılabilir/.exec(m(p))?.[1]),
      gonderilebilir: !q('[data-gtm-handle=order-submit]', k).disabled,
    };
  }

  async function yaz(ad, v) {
    const i = kutular()[ad];
    if (!i) throw new Error(`"${ad}" kutusu bulunamadı`);
    degerVer(i, String(v).replace('.', ','));
    await bekle(100);
    i.blur();
    await bekle(150);
  }

  /** Botun doldurdugu form hala aciksa gondermeden kapatir. Kullanicinin actigi forma dokunmaz. */
  async function birak() {
    const b = bizim;
    const f = form();
    if (b && f && f.hisse === b.hisse && f.yon === b.yon && !await formuKapat(b)) throw new Error('form kapanmadı'); // hala bizim: sonraki okuma yeniden dener
    bizim = null;
  }

  const grafikler = () => qq('[data-widget-id]').filter((w) => q('[data-chart-instrument-trigger]', w));
  const grafik = (h) => grafikler().find((w) => m(q('[data-chart-instrument-trigger]', w)).startsWith(`${h}₺`));

  async function hisseAc(h) {
    if (grafik(h)) return;
    if (!grafikler().length) throw new Error("Midas'ta grafik olan bir görünüm aç (Portföy takibi ya da Aktif yatırım)");
    if (!q(ARAMA)) bas(q('[data-gtm-handle=global-search-open]'));
    degerVer(await olana('arama açılmadı', () => q(ARAMA)), h);
    // Ayni kodla varant ve vadeli de listelenir: yalnizca BIST hissesi.
    const l = () => qq('[data-gtm-handle=global-search-result-select]').filter((x) => x.dataset.value?.startsWith('assets-stocks-and-etfs:') && m(q('h3', x)) === h && m(q('p', x))?.startsWith('BIST'));
    bas((await olana(`${h} aramada çıkmadı`, () => (l().length === 1 ? l() : null)))[0]);
    await olana(`grafik ${h} hissesine geçmedi`, () => grafik(h));
  }

  async function hazirla({ hisse, yon, tip, lot, fiyat, bitis }) {
    if (Date.now() > bitis) throw new Error('istek eskidi');
    if (durum() !== 'hazir') throw new Error("Midas'ta giriş yapman gerekiyor");
    await birak();
    if (form()) throw new Error("Midas'ta senin açtığın bir emir formu var, önce onu kapat");
    await hisseAc(hisse);
    if (form()) throw new Error("Midas'ta senin açtığın bir emir formu var, önce onu kapat");
    bas(q(`[data-gtm-handle=chart-${yon === 'al' ? 'buy' : 'sell'}][data-gtm-asset-vertical=tr-stock]`, grafik(hisse)));
    bizim = { hisse, yon };
    try {
      await olana(`${hisse} emir formu açılmadı`, () => { const f = form(); return f?.hisse === hisse && f.yon === yon; });
      if (form().tip !== TIPLER[tip]) {
        bas(q(`${FORM} #order-type-select`));
        bas(await olana(`"${TIPLER[tip]}" seçeneği yok`, () => qq('[role=option]').find((x) => m(x) === TIPLER[tip])));
        await olana('emir tipi değişmedi', () => form()?.tip === TIPLER[tip]);
      }
      if (tip === 'stop') {
        if (form().karAl) bas(q(`${FORM} [data-gtm-handle=order-take-profit-toggle]`));
        if (!form().zararDurdur) bas(q(`${FORM} [data-gtm-handle=order-stop-loss-toggle]`));
      }
      const ilk = await olana(`"${FIYAT[tip]}" kutusu açılmadı`, () => { const f = form(); return f && FIYAT[tip] in f.kutu && 'Adet' in f.kutu ? f : null; });
      if (yon === 'sat' && ilk.satilabilir !== null && ilk.satilabilir < lot) throw new Error(`Midas'ta satılabilir ${ilk.satilabilir} adet görünüyor. Bekleyen stop emrini iptal et, sonra "Midas formunu yenile"ye bas. Stop çalıştıysa tekrar satma`);
      await yaz('Adet', lot);
      await yaz(FIYAT[tip], fiyat);
      await bekle(300);
      const f = form();
      const tamam = f && f.hisse === hisse && f.yon === yon && f.tip === TIPLER[tip] && f.kutu.Adet === lot && Math.abs(f.kutu[FIYAT[tip]] - fiyat) < 1e-9 && (tip !== 'stop' || (f.zararDurdur && !f.karAl));
      if (!tamam) throw new Error(`Midas formu istenen değerleri almadı (adet ${f?.kutu.Adet}, fiyat ${f?.kutu[FIYAT[tip]]})`);
      if (!f.gonderilebilir) throw new Error('Midas bu emri kabul etmiyor ("Emir ver" sönük). Bakiyeni kontrol et');
      return f;
    } catch (e) {
      await birak().catch(() => {});
      throw e;
    }
  }

  const ayniMi = (f, { hisse, yon, tip, lot, fiyat }) => Boolean(f) && f.hisse === hisse && f.yon === yon && f.tip === TIPLER[tip] && f.kutu.Adet === lot
    && Math.abs(f.kutu[FIYAT[tip]] - fiyat) < 1e-9 && (tip !== 'stop' || (f.zararDurdur && !f.karAl)) && f.gonderilebilir;

  const hucre = (id, ad) => m(qq('[data-slot=split-table-row]').filter((r) => r.dataset.rowId === id).map((r) => q(`[data-column-id=${ad}]`, r)).find(Boolean));

  /** Grafikteki bekleyen emir cizgileri. */
  const emirler = (h) => qq('[data-gtm-handle=chart-order-cancel]', grafik(h)).map((d) => {
    const k = d.parentElement;
    const [lot, ad] = qq('span', k).map(m);
    const f = [...k.parentElement.children].find((x) => x !== k && /\d/.test(m(x)));
    return { lot: sayi(lot), ad, fiyat: sayi(m(f)), d };
  });

  /** "Emir gecmisi" modulundeki bugunku emirler: her emrin kimligi ve durumu. Modul yoksa null. t: gunun saniyesi. */
  function gecmis(h) {
    const w = q('[data-gtm-handle=recent-orders-asset-filter-open]')?.closest('[data-widget-id]');
    if (!w) return null;
    if (q('[data-gtm-handle=recent-orders-asset-filter-clear]', w)) throw new Error("Midas'ta Emir geçmişi listesindeki hisse filtresini kaldır");
    const l = new Map(); // satir iki parca cizilir: sabit sutun ve digerleri
    for (const r of qq('[data-slot=split-table-row]', w)) {
      const x = l.get(r.dataset.rowId) ?? {};
      for (const c of qq('[data-column-id]', r)) x[c.dataset.columnId] = m(c);
      l.set(r.dataset.rowId, x);
    }
    const gun = String(new Date().getDate());
    return [...l].filter(([, x]) => x.symbol === h).map(([id, x]) => {
      const z = /^(\d+)\D+(\d\d):(\d\d):(\d\d)$/.exec(x.createdAt ?? '');
      return { id, durum: x.status, tip: x.orderType, yon: /^sat/i.test(x.side) ? 'S' : 'A', lot: sayi(x.quantity), fiyat: sayi(x.price), t: z && z[1] === gun ? z[2] * 3600 + z[3] * 60 + Number(z[4]) : null };
    }).filter((x) => x.t !== null);
  }

  const satirId = (h) => qq('[data-slot=split-table-row][data-row-id^="position:"]').find((r) => m(q('[data-column-id=symbol]', r)) === h)?.dataset.rowId;
  const eldeki = (h) => { const id = satirId(h); return id ? sayi(hucre(id, 'quantity')) ?? 0 : 0; };

  /** Tusa basildiktan sonra emir formu disinda yeni bir pencere (onay, uyari) acildi mi? Onceden acik olanlar sayilmaz. */
  function pencereBekcisi() {
    const l = () => qq('[role=dialog], [role=alertdialog]').filter((x) => !x.closest(FORM) && !q(FORM, x));
    const once = new Set(l());
    return () => l().some((x) => !once.has(x));
  }

  /** Gonderilen emrin formunu kapatir. Emir tusuna basmaz. */
  async function formuKapat(b) {
    for (const yol of ['dugme', 'esc']) {
      if (!q(FORM)) return true;
      const f = form();
      if (f && (f.hisse !== b.hisse || f.yon !== b.yon)) return false; // kullanici baska form acmis
      const x = q(`${FORM} [data-gtm-handle=order-popover-close]`);
      if (yol === 'dugme' && x) bas(x);
      else (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      try { await olana('kapanmadı', () => !q(FORM), 2000); return true; } catch { /* oteki yolu dene */ }
    }
    return false;
  }

  /** Botun hazirladigi formu bir kez gonderir. Midas gonderdikten sonra formu acik birakabilir: emrin gittigi grafikteki yeni
   * emir cizgisinden ya da degisen adetten de anlasilir, sonra form kapatilir. Hicbiri gorulmezse 'belirsiz'. */
  async function gonder(istek) {
    if (Date.now() > istek.bitis) throw new Error('istek eskidi');
    if (!bizim || bizim.hisse !== istek.hisse || bizim.yon !== istek.yon || !ayniMi(form(), istek)) throw new Error('Form değişmiş, gönderilmedi');
    const b = bizim;
    bizim = null; // bundan sonra "Emir ver"e yeniden basilamaz
    const cizgi = () => (grafik(istek.hisse) ? emirler(istek.hisse).filter((e) => e.lot === istek.lot && Math.abs(e.fiyat - istek.fiyat) < 1e-9 && /sat/i.test(e.ad) === (istek.yon === 'sat')).length : 0);
    const [ilkCizgi, ilkAdet] = [cizgi(), eldeki(istek.hisse)];
    const kayitli = () => cizgi() > ilkCizgi || (istek.yon === 'al' ? eldeki(istek.hisse) > ilkAdet : eldeki(istek.hisse) < ilkAdet);
    const pencere = pencereBekcisi();
    q(`${FORM} [data-gtm-handle=order-submit]`).click();
    let gitti = true;
    try { await olana('kapanmadı', () => kayitli() || (!q(FORM) && !pencere()), 8000); } catch { gitti = false; }
    await bekle(300);
    if (pencere() && !kayitli()) return 'belirsiz'; // onay istiyor olabilir: kullanici gorsun, dokunma
    const uyari = gitti ? '' : [...new Set(qq('[role=alert], [data-sonner-toast]').map(m).filter(Boolean))].join(' ').slice(0, 200);
    if (!await formuKapat(b)) bizim = b; // sonraki okuma yeniden kapatmayi dener
    return gitti ? 'gitti' : uyari ? `belirsiz: ${uyari}` : 'belirsiz';
  }

  /** Eldeki adet, ortalama maliyet ve bekleyen emirler. Liste ile grafik uyusmazsa (kapali grup, yuklenen sayfa) hata. */
  async function oku({ hisse, bitis }) {
    if (Date.now() > bitis) throw new Error('istek eskidi');
    if (durum() !== 'hazir') throw new Error("Midas'ta giriş yapman gerekiyor");
    await birak();
    if (form()) throw new Error("Midas'ta açık bir emir formu var");
    await hisseAc(hisse);
    const bak = () => {
      const g = grafik(hisse);
      if (!g || !qq('[data-widget-id]').some((w) => m(w).startsWith('Pozisyonlar') && !/yükleniyor/.test(m(w)))) return null;
      const id = satirId(hisse);
      if (Boolean(id) !== Boolean(q('[data-gtm-handle=chart-position-close]', g))) return null;
      const s = { adet: id ? sayi(hucre(id, 'quantity')) : 0, maliyet: id ? sayi(hucre(id, 'averageCost')) : null, emirler: emirler(hisse).map(({ d, ...e }) => e), liste: gecmis(hisse) };
      return Number.isInteger(s.adet) && s.emirler.every((e) => Number.isInteger(e.lot) && e.ad && e.fiyat > 0) ? s : null;
    };
    let once = null;
    let ayniKez = 0;
    return olana("Midas'ta pozisyon listesi okunamadı (Pozisyonlar modülü açık ve BIST Hisseleri grubu genişletilmiş olmalı)", () => {
      const s = bak();
      const iz = s && JSON.stringify(s);
      ayniKez = s && iz === once ? ayniKez + 1 : 0;
      once = iz;
      return ayniKez >= 5 ? s : null; // yarim saniye boyunca ayni okunmali
    }, 5000);
  }

  /** Istenen emirle birebir ayni tek cizgiyi iptal eder. cift: Midas o emri birden cok kez cizmis, hangisinin gercek oldugu belli degil: her birine birer kez basar. "Pozisyonu kapat" dugmesine hic dokunmaz. */
  async function iptal({ hisse, emir, cift, bitis }) {
    if (Date.now() > bitis) throw new Error('istek eskidi');
    if (!grafik(hisse)) throw new Error('grafik değişmiş');
    const bul = () => (grafik(hisse) ? emirler(hisse).filter((e) => e.lot === emir.lot && e.ad === emir.ad && Math.abs(e.fiyat - emir.fiyat) < 1e-9) : null);
    const l = bul();
    if (!l.length || (l.length > 1 && !cift)) throw new Error('iptal edilecek emir bulunamadı');
    const pencere = pencereBekcisi();
    for (let i = 0; i < l.length; i++) {
      const x = bul();
      if (!x?.length) break;
      x[Math.min(i, x.length - 1)].d.click();
      await olana('kalkmadı', () => { const y = bul(); return y && y.length < x.length; }, l.length > 1 ? 2500 : 6000).catch(() => {});
    }
    await bekle(200);
    if (bul()?.length !== 0) return 'belirsiz';
    return pencere() ? 'belirsiz' : 'gitti';
  }

  const durum = () => (q('[data-gtm-handle=global-search-open]') ? 'hazir' : 'giris');
  /** Panelde gosterilir: giris var ama okunacak grafik ya da Pozisyonlar listesi acik degilse 'gorunum'. */
  const hal = () => (durum() !== 'hazir' || (grafikler().length && qq('[data-widget-id]').some((w) => m(w).startsWith('Pozisyonlar'))) ? durum() : 'gorunum');
  const ISLER = { durum: hal, form, birak, hazirla, gonder, oku, iptal };
  globalThis.midasIsle = async ({ ne, arg }) => {
    try { return { sonuc: await ISLER[ne](arg) ?? null }; } catch (e) { return { hata: e.message }; }
  };
  globalThis.chrome?.runtime?.onMessage?.addListener((x, _, yanit) => { globalThis.midasIsle(x).then(yanit); return true; });
})();
