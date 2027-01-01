// Telefon uygulamasini derler: node telefon/derle.js -> telefon/borsa-takip.apk
// Gerekenler: JDK 17+, Android SDK (ANDROID_HOME ya da ev klasorunde android-sdk): build-tools 36.0.0 ve platforms/android-36.
// Imza anahtari SDK'nin yanindaki imza klasorunde durur. Kaybolursa yeni surum eskisinin ustune kurulamaz.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { telefonSayfasi } from './sayfa.js';

const SURUM = 3; // her yeni surumde artir
const BURASI = import.meta.dirname;
const UZAK = path.join(BURASI, '..', 'piyasa-yapici', 'uzak');

/** Uygulamanin icine girecek sayfa dosyalari. */
export function sayfaYaz(klasor) {
  mkdirSync(klasor, { recursive: true });
  writeFileSync(path.join(klasor, 'index.html'), telefonSayfasi(readFileSync(path.join(BURASI, '..', 'piyasa-yapici', 'panel.html'), 'utf8').replaceAll('\r\n', '\n')));
  cpSync(path.join(BURASI, 'uzak.js'), path.join(klasor, 'uzak.js'));
  for (const d of ['mqtt.js', 'sifre.js']) cpSync(path.join(UZAK, d), path.join(klasor, d));
}

function derle() {
  const sdk = process.env.ANDROID_HOME ?? path.join(os.homedir(), 'android-sdk');
  const arac = path.join(sdk, 'build-tools', '36.0.0');
  const android = path.join(sdk, 'platforms', 'android-36', 'android.jar');
  if (!existsSync(android) || !existsSync(arac)) throw new Error(`Android SDK bulunamadi: ${sdk}`);
  const g = mkdtempSync(path.join(os.tmpdir(), 'borsa-apk-'));
  const y = (...p) => path.join(g, ...p);
  const calistir = (k, ...a) => execFileSync(k, a, { cwd: y('dex'), stdio: ['ignore', 'ignore', 'inherit'] });
  const exe = (ad) => path.join(arac, process.platform === 'win32' ? `${ad}.exe` : ad);
  try {
    mkdirSync(y('dex'));
    sayfaYaz(y('assets'));
    calistir(exe('aapt2'), 'compile', '--dir', path.join(BURASI, 'res'), '-o', y('res.zip'));
    calistir(exe('aapt2'), 'link', '-o', y('ham.apk'), '-I', android, '--manifest', path.join(BURASI, 'AndroidManifest.xml'), '-A', y('assets'), '--java', y('java'),
      '--min-sdk-version', '29', '--target-sdk-version', '36', '--version-code', String(SURUM), '--version-name', `1.${SURUM}`, y('res.zip'));
    calistir('javac', '--release', '11', '-encoding', 'UTF-8', '-Xlint:-options', '-cp', android, '-d', y('sinif'), y('java', 'app', 'borsatakip', 'R.java'), path.join(BURASI, 'java', 'app', 'borsatakip', 'Ana.java'));
    const siniflar = readdirSync(y('sinif', 'app', 'borsatakip')).map((d) => y('sinif', 'app', 'borsatakip', d));
    calistir('java', '-cp', path.join(arac, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '29', '--lib', android, '--output', y('dex'), ...siniflar);
    calistir(exe('aapt'), 'add', y('ham.apk'), 'classes.dex');
    calistir(exe('zipalign'), '-f', '-p', '4', y('ham.apk'), y('hizali.apk'));
    const imza = path.join(sdk, 'imza');
    const [anahtar, parola] = [path.join(imza, 'borsa.p12'), path.join(imza, 'parola.txt')];
    if (!existsSync(anahtar)) {
      mkdirSync(imza, { recursive: true });
      writeFileSync(parola, randomBytes(24).toString('base64url'));
      calistir('java', '-m', 'java.base/sun.security.tools.keytool.Main', '-genkeypair', '-keystore', anahtar, '-storetype', 'PKCS12', '-alias', 'borsa', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Borsa takip', '-storepass:file', parola);
    }
    const cikti = path.join(BURASI, 'borsa-takip.apk');
    calistir('java', '--enable-native-access=ALL-UNNAMED', '-jar', path.join(arac, 'lib', 'apksigner.jar'), 'sign', '--ks', anahtar, '--ks-pass', `file:${parola}`, '--out', cikti, y('hizali.apk'));
    rmSync(`${cikti}.idsig`, { force: true });
    console.log(`Hazir: ${cikti}`);
  } finally { rmSync(g, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) derle();
