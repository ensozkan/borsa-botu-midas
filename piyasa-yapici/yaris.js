// Ayni veriyle birden cok kurali yan yana calistirmak icin: ayar + fark -> motor. Canli bot ve karsilastir.js ortak kullanir.
import { IkiMotor } from './iki.js';
import { Motor } from './motor.js';

/** fark: ayarin uzerine yazilacaklar. motor: 'tek' ise eski "once al sonra sat" kurali. */
export function motorKur(ayar, { motor, ad, ...fark } = {}, olay = () => {}) {
  const a = { ...ayar, ...Object.fromEntries(Object.entries(fark).map(([k, v]) => [k, v && typeof v === 'object' ? { ...ayar[k], ...v } : v])) };
  return new (motor === 'tek' ? Motor : IkiMotor)(a, olay);
}
