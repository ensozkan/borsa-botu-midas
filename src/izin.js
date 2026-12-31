// Paneli kim acabilir.
import { timingSafeEqual } from 'node:crypto';

/** Bu bilgisayardan serbest; Wi-Fi adresinden yalnizca dogru anahtarla. Baska her ad reddedilir. */
export function izinVar({ host, k, port, wifi, anahtar }) {
  if (host === `127.0.0.1:${port}` || host === `localhost:${port}`) return true;
  if (!wifi || !anahtar || host !== `${wifi}:${port}`) return false;
  const [a, b] = [Buffer.from(k ?? ''), Buffer.from(anahtar)];
  return a.length === b.length && timingSafeEqual(a, b);
}
