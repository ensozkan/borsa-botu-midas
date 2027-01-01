// Uzaktan takibin sifrelemesi. PC ve telefon ayni sifreden ayni anahtarlari uretir; kullanici adi yoktur. Hem Node'da hem telefondaki sayfada calisir.
const TUZ = 'borsa-botu-midas/uzak/1';
const TUR = 1_000_000; // sifreli veri ortak sunucudan gectigi icin sifre denemek pahali olmali
const yazi = new TextEncoder();

export const b64 = (d) => btoa(String.fromCharCode(...d)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const b64Coz = (m) => Uint8Array.from(atob(m.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export function sifreDogrula(s) {
  const x = typeof s === 'string' ? s.normalize('NFKC').trim() : '';
  if (x.length < 8) throw new Error('Şifre en az 8 karakter olmalı.');
  if (x.length > 100) throw new Error('Şifre en çok 100 karakter olabilir.');
  if (new Set(x).size < 4) throw new Error('Şifre çok kolay: aynı karakterler tekrar ediyor.');
  return x;
}

/** Sifre -> kok anahtar (base64url). Diske sifre degil bu yazilir. */
export async function kokUret(sifre) {
  const k = await crypto.subtle.importKey('raw', yazi.encode(sifreDogrula(sifre)), 'PBKDF2', false, ['deriveBits']);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: yazi.encode(TUZ), iterations: TUR }, k, 256)));
}

/** kanal: aktarma sunucusundaki ad. pc: PC'nin yazdigi, tel: telefonun yazdigi mesajlarin anahtari. */
export async function anahtarlar(kok) {
  const h = b64Coz(kok);
  if (h.length !== 32) throw new Error('Eşleşme kaydı bozuk.');
  const k = await crypto.subtle.importKey('raw', h, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const ne = (ad) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: yazi.encode(ad) });
  const aes = (ad) => crypto.subtle.deriveKey(ne(ad), k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { kanal: b64(new Uint8Array(await crypto.subtle.deriveBits(ne('kanal'), k, 192))), pc: await aes('pc'), tel: await aes('tel') };
}

const gecir = async (d, akis) => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(akis)).arrayBuffer());

export async function muhurle(anahtar, nesne) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, anahtar, await gecir(yazi.encode(JSON.stringify(nesne)), new CompressionStream('gzip'))));
  const y = new Uint8Array(12 + c.length);
  y.set(iv);
  y.set(c, 12);
  return y;
}

/** Anahtar yanlissa ya da veri degistirilmisse hata verir. */
export async function ac(anahtar, d) {
  const a = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, anahtar, d.slice(12));
  return JSON.parse(new TextDecoder().decode(await gecir(a, new DecompressionStream('gzip'))));
}
