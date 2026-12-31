// Emir gondermeden dolum hesabi: ekrandaki karsi kademelerden.

/** Kademeleri yiyerek dolum. sinir: alista en yuksek, satista en dusuk kabul edilen fiyat. */
export function dol(kademeler, lot, sinir, alis) {
  let kalan = lot;
  let tutar = 0;
  for (const k of kademeler) {
    if (!kalan || (sinir !== null && (alis ? k.fiyat > sinir + 1e-9 : k.fiyat < sinir - 1e-9))) break;
    const n = Math.min(kalan, k.lot);
    tutar += n * k.fiyat;
    kalan -= n;
  }
  const dolan = lot - kalan;
  return { lot: dolan, fiyat: dolan ? tutar / dolan : 0 };
}
