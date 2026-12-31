// Terminal'in "Yukselen Dusen" sayfasindan cok islem goren hisselerin listesini okur.
import { sayi } from './sayi.js';

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

/** Sayfayi acar, endeks suzgecini uygular, listeyi okur. Yalnizca ekrandaki listeye bakar; hisse secmez. */
export async function listeOku(sekme, a) {
  await sekme.calistir(() => document.querySelector('.more-menu-item[data-action="openMoversView"]').click());
  const suz = (endeks) => {
    const s = document.querySelector('#moversContainer select[data-action-change="setMoversIndex"]');
    if (!s || !document.querySelector('#mvList .mv-row')) return false;
    if (s.value === endeks) {
      // Sayfa yalnizca ilk 40 satiri cizer: hacme gore, buyukten kucuge sirali olmali.
      const d = document.querySelector('#mvCols button[data-col="volume"]');
      if (d.textContent.includes('▾')) return true;
      d.click();
      return false;
    }
    s.value = endeks;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return false;
  };
  let hazir = false;
  for (let i = 0; i < 20 && !hazir; i++) {
    await bekle(500);
    hazir = await sekme.calistir(suz, a.endeks);
    if (!hazir && await sekme.calistir(() => /alınamadı/.test(document.querySelector('#moversContainer').innerText))) throw new Error('Yukselen Dusen listesi gelmedi, site yanit vermiyor');
  }
  if (!hazir) throw new Error('Yukselen Dusen sayfasi acilamadi');
  await bekle(700);
  const ham = await sekme.calistir((endeks) => {
    const m = (e) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
    return {
      endeks: m(document.querySelector(`.tg-idx-item[data-idx-key="${endeks}"] .tg-idx-chg`)),
      baslik: m(document.querySelector('#mvListHead')),
      satirlar: [...document.querySelectorAll('#mvList .mv-row')].map((r) => {
        const g = r.querySelector('.mv-grid');
        return [r.dataset.key, m(g?.children[0]), m(g?.children[1]), m(g?.children[2]), m(g?.children[3])];
      }),
    };
  }, a.endeks);
  return {
    baslik: ham.baslik,
    endeksDegisim: sayi(ham.endeks.replace(/[%+]/g, ''), '.'),
    satirlar: ham.satirlar.map(([hisse, ad, fiyat, degisim, hacim]) => ({ hisse, isaretli: ad !== hisse, fiyat: sayi(fiyat, ','), degisim: sayi(degisim.replace(/[%+]/g, ''), ','), hacim: sayi(hacim, ',') })),
  };
}
