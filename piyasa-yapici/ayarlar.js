// Kullanicinin panelden yaptigi secimler: hisseler, para sinirlari, korunan hisseler. veri/ayarlar.json'da kalir; hic secilmediyse ayar.json gecerlidir.
import { fiyatAdimi } from '../src/dogrula.js';

/** Her hisse icin ayri bir Telegram hesabi gerekir: hesap no -> profil, profil2, profil3. */
export const HESAPLAR = ['1', '2', '3'];
const KOD = /^[A-Z][A-Z0-9]{2,5}$/;
const sayiMi = (x, enAz, enCok) => Number.isInteger(x) && x >= enAz && x <= enCok;

/** { 1: 'FROTO', 2: 'KCHOL' } -> temiz hali. 2. ve 3. hisse bos olabilir: tek Telegram hesabi tek hisseye yeter. */
export function hisseDogrula(x, korunan = []) {
  const y = {};
  for (const no of HESAPLAR) {
    const h = x?.[no] ?? '';
    if (h === '' && no !== '1') continue;
    if (typeof h !== 'string' || !KOD.test(h)) throw new Error(h ? `${String(h).slice(0, 12)}: hisse kodu hatalı. Örnek: FROTO` : '1. hisse boş olamaz.');
    if (korunan.includes(h)) throw new Error(`${h} korunan hisse. Önce korunanlar listesinden çıkar.`);
    if (Object.values(y).includes(h)) throw new Error(`${h} iki kez seçilmiş.`);
    if (no === '3' && !y[2]) throw new Error('3. hisse için önce 2. hisseyi seç.');
    y[no] = h;
  }
  return y;
}

/** butce: hisse basina TL. zarar: gunluk sinir, TL. stopTick: stop kac kademe asagida. dusus: dusen hissede alis yapma kurali acik mi. */
export function paraDogrula(x, hisseSayisi = HESAPLAR.length) {
  if (!sayiMi(x?.butce, 100, 100000)) throw new Error('Hisse başına bütçe 100 ile 100.000 TL arasında tam sayı olmalı.');
  if (!sayiMi(x.zarar, 5, 100000)) throw new Error('Günlük zarar sınırı en az 5 TL, tam sayı olmalı.');
  if (x.zarar > x.butce * hisseSayisi) throw new Error('Günlük zarar sınırı toplam bütçeden büyük olamaz.');
  if (!sayiMi(x.stopTick, 3, 30)) throw new Error('Stop 3 ile 30 kademe arasında olmalı.');
  if (typeof x.dusus !== 'boolean') throw new Error('Düşüş kuralı seçimi hatalı.');
  return { butce: x.butce, zarar: x.zarar, stopTick: x.stopTick, dusus: x.dusus };
}

export function korunanDogrula(l) {
  if (!Array.isArray(l) || l.length > 60) throw new Error('Korunan hisse listesi hatalı.');
  const kotu = l.find((h) => typeof h !== 'string' || !KOD.test(h));
  if (kotu !== undefined) throw new Error(`${String(kotu).slice(0, 12)}: hisse kodu hatalı. Kodları virgülle ayır.`);
  return [...new Set(l)];
}

/** Terminal listesindeki hisseler, hacim sirasiyla. Kazandirani soylemez; yalnizca botun calisabilecegi kosulu yazar. */
export function hisseListesi(satirlar, { butce, parca, korunan = [] }) {
  return satirlar.filter((x) => KOD.test(x.hisse) && x.fiyat > 0 && x.hacim > 0).sort((a, b) => b.hacim - a.hacim).map((x) => {
    const lot = Math.floor(butce / x.fiyat);
    const engel = korunan.includes(x.hisse) ? 'korunan hissen'
      : lot < parca ? `bütçe ${parca} lota yetmiyor`
        : Math.abs(x.degisim) >= 7 ? 'tavana ya da tabana yakın'
          : x.isaretli ? "Terminal'de işaretli, tedbirli olabilir" : null;
    return { hisse: x.hisse, fiyat: x.fiyat, degisim: x.degisim, hacim: x.hacim, lot, kademe: fiyatAdimi(x.fiyat) / x.fiyat * 100, engel, not: engel ?? (x.degisim < 0 ? 'bugün düşüyor' : '') };
  });
}

/** gercek-olay.jsonl satirlari -> gun gun sonuc, yeniden eskiye. */
export function gunSonuclari(metin, enCok = 30) {
  const g = new Map();
  for (const l of metin.split('\n')) {
    if (!l) continue;
    let o;
    try { o = JSON.parse(l); } catch { continue; } // yarim kalmis satir
    if (o.tur !== 'satis' || !o.gun) continue;
    const x = g.get(o.gun) ?? { gun: o.gun, satis: 0, kar: 0, hisseler: {} };
    x.satis++;
    x.kar += o.kar;
    x.hisseler[o.hisse] = (x.hisseler[o.hisse] ?? 0) + o.kar;
    g.set(o.gun, x);
  }
  return [...g.values()].sort((a, b) => b.gun.localeCompare(a.gun)).slice(0, enCok);
}
