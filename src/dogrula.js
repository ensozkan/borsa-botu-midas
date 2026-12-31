// Okunan veriyi mantik suzgecinden gecirir. Hatali okuma karara girmez.

// Borsa Istanbul pay piyasasi fiyat adimlari (Piyasa Isleyisi sayfasi, 29.12.2026)
const ADIMLAR = [[20, 0.01], [50, 0.02], [100, 0.05], [250, 0.1], [500, 0.25], [1000, 0.5], [2500, 1], [Infinity, 2.5]];

export const fiyatAdimi = (fiyat) => ADIMLAR.find(([ust]) => fiyat < ust)[1];

export function adimaUygun(fiyat) {
  return Math.round(fiyat * 1000) % Math.round(fiyatAdimi(fiyat) * 1000) === 0
    && Math.abs(fiyat * 1000 - Math.round(fiyat * 1000)) < 1e-6;
}

const pozitif = (x) => Number.isFinite(x) && x > 0;

function tarafKontrol(ad, kademeler, artan, hatalar) {
  kademeler.forEach((k, i) => {
    if (!pozitif(k.fiyat) || !Number.isInteger(k.lot) || k.lot <= 0) {
      hatalar.push(`${ad} ${i + 1}. kademe okunamadi`);
      return;
    }
    if (!adimaUygun(k.fiyat)) hatalar.push(`${ad} ${i + 1}. kademe fiyat adimina uymuyor: ${k.fiyat}`);
    const once = kademeler[i - 1];
    if (once && (artan ? k.fiyat <= once.fiyat : k.fiyat >= once.fiyat)) {
      hatalar.push(`${ad} ${i + 1}. kademe sirasi bozuk`);
    }
  });
}

/** Hata listesi dondurur; bos liste = veri tutarli. */
export function dogrula(v) {
  const h = [];
  if (!/^[A-Z][A-Z0-9]{2,5}$/.test(v.hisse ?? '')) h.push(`Hisse kodu okunamadi: ${v.hisse}`);
  if (!pozitif(v.son)) h.push('Son fiyat okunamadi');

  if ('tavan' in v || 'taban' in v) {
    if (!pozitif(v.tavan) || !pozitif(v.taban)) h.push('Tavan/taban okunamadi');
    else if (v.son > v.tavan || v.son < v.taban) h.push('Son fiyat tavan-taban disinda');
  }

  if (v.derinlik) {
    const { alis, satis } = v.derinlik;
    if (!alis.length && !satis.length) h.push('Derinlik bos');
    tarafKontrol('Alis', alis, false, h);
    tarafKontrol('Satis', satis, true, h);
    if (alis[0] && satis[0] && alis[0].fiyat >= satis[0].fiyat) h.push('En iyi alis, en iyi satistan dusuk degil');
    // Hisse degisirken eski tablo ekranda kalabilir: fiyat derinlige yakin olmali.
    const yakin = alis[0]?.fiyat ?? satis[0]?.fiyat;
    if (pozitif(v.son) && pozitif(yakin) && Math.abs(v.son / yakin - 1) > 0.05) {
      h.push('Son fiyat derinlikle uyusmuyor');
    }
  }

  v.islemler?.forEach((k, i) => {
    if (!/^\d\d:\d\d:\d\d$/.test(k.saat ?? '') || !pozitif(k.fiyat) || !Number.isInteger(k.lot) || k.lot <= 0 || !k.alan || !k.satan) {
      h.push(`Son islemler ${i + 1}. satir okunamadi`);
    }
  });

  for (const [ad, liste] of [['AKD Alan', v.akd?.alan], ['AKD Satan', v.akd?.satan], ['Takas', v.takas]]) {
    if (!liste) continue;
    if (!liste.length) h.push(`${ad} listesi bos`);
    const adlar = new Set();
    let yuzde = 0;
    liste.forEach((k, i) => {
      if (!k.kurum) h.push(`${ad} ${i + 1}. kurum adi bos`);
      else if (adlar.has(k.kurum)) h.push(`${ad} listesinde ${k.kurum} iki kez var`);
      adlar.add(k.kurum);
      if (!Number.isFinite(k.lot) || k.lot === 0) h.push(`${ad} ${i + 1}. lot okunamadi`);
      for (const alan of ['yuzde', 'maliyet']) {
        if (alan in k && !pozitif(k[alan])) h.push(`${ad} ${i + 1}. ${alan} okunamadi`);
      }
      yuzde += k.yuzde || 0;
    });
    if (yuzde > 100.5) h.push(`${ad} yuzde toplami 100'u asiyor`);
  }
  return h;
}
