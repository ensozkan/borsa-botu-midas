// Botun hic dokunmayacagi hisseler. Kisisel liste kisisel.json'dadir ve depoya girmez: {"korunan": ["HISSE"]}
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Dosya yoksa bos liste. Dosya bozuksa hata verir: korumasiz calismaktansa acilmasin. */
export function korunanlar(kok) {
  const y = path.join(kok, 'kisisel.json');
  if (!existsSync(y)) return [];
  const { korunan } = JSON.parse(readFileSync(y, 'utf8'));
  if (!Array.isArray(korunan) || korunan.some((h) => !/^[A-Z][A-Z0-9]{2,5}$/.test(h))) throw new Error('kisisel.json: korunan hisse listesi hatalı');
  return [...new Set(korunan)];
}
