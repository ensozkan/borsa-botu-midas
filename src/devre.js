// Devre kesici: hisse referans fiyata gore %5 oynayinca surekli islem yaklasik 10 dakika durur, sonra tek fiyattan acilir.
// Asagi yonde eskiden beri, yukari yonde 1.12.2026'dan beri var. Terminal bunu yazmaz; ekranda kademeler bosalir.
// 30.12.2026 KTLEV: son islem 10:44:57, acilis 10:55:07, arada islem listesinde kopukluk yok.

/** Su anki okuma devre kesiciye mi benziyor? Tek sorun bos kademe, yeni islem yok ve fiyat %5 esigine yakin olmali. */
export function devreOlabilir(o) {
  if (!o || o.hatalar.length !== 1 || o.hatalar[0] !== 'Derinlik bos') return false;
  if (!(o.gecikmeSn >= 10)) return false;
  // Borsanin referansi acilis fiyatidir; onu her zaman goremedigimiz icin onceki kapanistan genis pay birakilir.
  const kapanis = (o.tavan + o.taban) / 2;
  return kapanis > 0 && Math.abs(o.son / kapanis - 1) >= 0.03;
}
