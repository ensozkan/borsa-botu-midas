/** Once yan dosyaya yazar, sonra adini degistirir: yarida kesilirse eski dosya bozulmaz. */
import { renameSync, writeFileSync } from 'node:fs';

export function guvenliYaz(dosya, metin) {
  const gecici = `${dosya}.${process.pid}.tmp`;
  writeFileSync(gecici, metin);
  for (let i = 0; ; i++) {
    try { return renameSync(gecici, dosya); } catch (e) { if (i === 20) throw e; } // panel o an okuyor olabilir
  }
}
