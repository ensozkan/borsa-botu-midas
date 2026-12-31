// Okunan veriyi SQLite'a yazar (ileride geriye donuk test icin). Tablolar yalnizca degistiginde yazilir.
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Yeni->eski sirali iki islem listesinden, oncekinde olmayanlari bulur. Ortusme yoksa arada kacan islem vardir. */
export function yeniIslemler(onceki, simdi) {
  if (!onceki) return { yeni: simdi, bosluk: false };
  const a = onceki.map((x) => JSON.stringify(x));
  const b = simdi.map((x) => JSON.stringify(x));
  for (let n = 0; n < b.length; n++) {
    if (n + a.length >= b.length && b.slice(n).every((x, i) => x === a[i])) return { yeni: simdi.slice(0, n), bosluk: false };
    if (n + a.length < b.length && a.every((x, i) => x === b[n + i])) return { yeni: simdi.slice(0, n), bosluk: false };
  }
  return { yeni: simdi, bosluk: a.length > 0 && b.length > 0 };
}

export class Kayit {
  #izler = new Map(); // "hisse/tablo" -> son yazilan hali
  #islemler = new Map(); // hisse -> son islem listesi
  #sonHata = new Map(); // hisse -> son yazilan hata

  constructor(dosya) {
    if (dosya !== ':memory:') mkdirSync(path.dirname(dosya), { recursive: true });
    this.db = new DatabaseSync(dosya, { timeout: 2000 });
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS okuma (id INTEGER PRIMARY KEY, zaman INTEGER NOT NULL, hisse TEXT NOT NULL, son REAL NOT NULL, durum TEXT NOT NULL, tavan REAL, taban REAL, ortalama REAL);
      CREATE INDEX IF NOT EXISTS okuma_hisse ON okuma (hisse, zaman);
      CREATE INDEX IF NOT EXISTS okuma_zaman ON okuma (zaman);
      CREATE TABLE IF NOT EXISTS derinlik (okuma_id INTEGER NOT NULL REFERENCES okuma, taraf TEXT NOT NULL, kademe INTEGER NOT NULL, fiyat REAL NOT NULL, lot INTEGER NOT NULL, emir INTEGER, PRIMARY KEY (okuma_id, taraf, kademe)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS akd (okuma_id INTEGER NOT NULL REFERENCES okuma, taraf TEXT NOT NULL, sira INTEGER NOT NULL, kod TEXT, kurum TEXT NOT NULL, lot REAL NOT NULL, yuzde REAL, maliyet REAL, PRIMARY KEY (okuma_id, taraf, sira)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS takas (okuma_id INTEGER NOT NULL REFERENCES okuma, sira INTEGER NOT NULL, kurum TEXT NOT NULL, lot REAL NOT NULL, yuzde REAL, PRIMARY KEY (okuma_id, sira)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS islem (id INTEGER PRIMARY KEY, okuma_id INTEGER NOT NULL REFERENCES okuma, hisse TEXT NOT NULL, saat TEXT NOT NULL, fiyat REAL NOT NULL, lot INTEGER NOT NULL, alan TEXT NOT NULL, satan TEXT NOT NULL, yon TEXT, bosluk INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS hata (zaman INTEGER NOT NULL, hisse TEXT, aciklama TEXT NOT NULL);
    `);
    if (!this.db.prepare("SELECT 1 FROM pragma_table_info('okuma') WHERE name = 'endeks'").get()) this.db.exec('ALTER TABLE okuma ADD COLUMN endeks REAL');
    this.ekle = {
      okuma: this.db.prepare('INSERT INTO okuma (zaman, hisse, son, durum, tavan, taban, ortalama, endeks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
      derinlik: this.db.prepare('INSERT INTO derinlik VALUES (?, ?, ?, ?, ?, ?)'),
      akd: this.db.prepare('INSERT INTO akd VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
      takas: this.db.prepare('INSERT INTO takas VALUES (?, ?, ?, ?, ?)'),
      islem: this.db.prepare('INSERT INTO islem (okuma_id, hisse, saat, fiyat, lot, alan, satan, yon, bosluk) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
      hata: this.db.prepare('INSERT INTO hata VALUES (?, ?, ?)'),
    };
  }

  /** Tek dosyalik yedek. Once yan dosyaya yazar: yarida kesilirse onceki yedek durur. */
  yedekle(dosya) {
    rmSync(`${dosya}.yeni`, { force: true });
    this.db.prepare('VACUUM INTO ?').run(`${dosya}.yeni`);
    renameSync(`${dosya}.yeni`, dosya);
  }

  /** Yeni bir sey yazdiysa true dondurur. */
  yaz(o) {
    if (o.durum === 'hatali') {
      const aciklama = o.hatalar.join('; ');
      if (aciklama === this.#sonHata.get(o.hisse)) return false;
      this.ekle.hata.run(o.zaman, o.hisse, aciklama);
      this.#sonHata.set(o.hisse, aciklama);
      return true;
    }
    this.#sonHata.delete(o.hisse);

    const izler = new Map();
    const degisti = (ad, veri) => {
      const anahtar = `${o.hisse}/${ad}`;
      const iz = JSON.stringify(veri);
      if (veri === undefined || this.#izler.get(anahtar) === iz) return false;
      izler.set(anahtar, iz);
      return true;
    };
    const fiyat = degisti('son', [o.son, o.durum]);
    const derinlik = degisti('derinlik', o.derinlik);
    const akd = degisti('akd', o.akd);
    const takas = degisti('takas', o.takas);
    const { yeni, bosluk } = yeniIslemler(this.#islemler.get(o.hisse), o.islemler ?? []);
    if (!fiyat && !derinlik && !akd && !takas && !yeni.length) return false;

    this.db.exec('BEGIN');
    try {
      const id = this.ekle.okuma.run(o.zaman, o.hisse, o.son, o.durum, o.tavan ?? null, o.taban ?? null, o.ortalama ?? null, o.endeks || null).lastInsertRowid;
      if (derinlik) {
        for (const taraf of ['alis', 'satis']) {
          o.derinlik[taraf].forEach((k, i) => this.ekle.derinlik.run(id, taraf, i + 1, k.fiyat, k.lot, k.emir ?? null));
        }
      }
      if (akd) {
        for (const taraf of ['alan', 'satan']) {
          o.akd[taraf]?.forEach((k, i) => this.ekle.akd.run(id, taraf, i + 1, k.kod ?? null, k.kurum, k.lot, k.yuzde ?? null, k.maliyet ?? null));
        }
      }
      if (takas) o.takas.forEach((k, i) => this.ekle.takas.run(id, i + 1, k.kurum, k.lot, k.yuzde ?? null));
      // Eskiden yeniye yazilir, boylece id sirasi islem sirasidir.
      yeni.toReversed().forEach((k) => this.ekle.islem.run(id, o.hisse, k.saat, k.fiyat, k.lot, k.alan, k.satan, k.yon ?? null, bosluk ? 1 : 0));
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    for (const [k, iz] of izler) this.#izler.set(k, iz);
    if (o.islemler) this.#islemler.set(o.hisse, o.islemler);
    return true;
  }

  kapat() {
    this.db.close();
  }
}
