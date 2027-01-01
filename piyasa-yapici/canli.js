// Piyasa yapici. SANAL her zaman calisir. Gercek emirler (gercek.js) yalnizca kullanici panelden acarsa gider.
// BASLAT-PIYASA-YAPICI.cmd ile acilir (gozcu.js bunu calistirir).
// Her Telegram hesabinin penceresi bir hisseyi surekli okur. Hisseler, para sinirlari ve saatler panelden secilir (veri/ayarlar.json, veri/saatler.json). Panel: http://127.0.0.1:4175
// Kilit dosyasi sayesinde bot iki kez calismaz.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';
import { KOK } from '../src/cdp.js';
import { devreOlabilir } from '../src/devre.js';
import { fiyatAdimi } from '../src/dogrula.js';
import { guvenliYaz } from '../src/dosya.js';
import { mumOku } from '../src/grafik.js';
import { Kayit, yeniIslemler } from '../src/kayit.js';
import { kilitAl } from '../src/kilit.js';
import { korunanlar } from '../src/korunan.js';
import { EklentiEkrani } from '../src/midas.js';
import { Okuyucu, istanbulSaati } from '../src/okuyucu.js';
import { Pencere } from '../src/pencere.js';
import { listeOku } from '../src/secim.js';
import { YARIM_BITIS, calismaZamani, saniye, seansTuru, takvimVar } from '../src/takvim.js';
import { uyanikTut } from '../src/uyanik.js';
import { HESAPLAR, gunSonuclari, hisseDogrula, hisseListesi, paraDogrula } from './ayarlar.js';
import { GercekMasa } from './gercek.js';
import { telegramAc, telegramDurumu } from './kurulum.js';
import { saatDogrula, saatSn } from './saat.js';
import { komutAyikla, panelSunucusu } from './sunucu.js';
import { UzakYayin } from './uzak/yayin.js';
import { motorKur } from './yaris.js';

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const simdi = () => saniye(istanbulSaati(Date.now()));
const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const yazdir = (m) => console.log(`${istanbulSaati(Date.now())} ${m}`);

/** Donus: 0 gun bitti, 3 baska bot calisiyor. */
export async function calistir({ site = 'veri-terminali', herGun = false, port = 4175, midasPort = 4174, wifiVar = true } = {}) {
  const oku = (...y) => JSON.parse(readFileSync(path.join(...y), 'utf8'));
  const siteAyar = oku(KOK, 'siteler', `${site}.json`);
  const korunan = korunanlar(KOK); // panelden degisince ayni dizi guncellenir
  const ayar = oku(import.meta.dirname, 'ayar.json');
  const klasor = path.join(import.meta.dirname, 'veri');
  mkdirSync(klasor, { recursive: true });
  mkdirSync(path.join(KOK, 'veri'), { recursive: true });
  if (!await kilitAl(path.join(KOK, 'veri', 'bot.kilit'))) {
    yazdir('Bot zaten calisiyor. Once acik olan siyah pencereyi kapat.');
    return 3;
  }

  const durum = { uyari: {}, okuma: {}, olaylar: [] };
  /** Son 200 gercek ve son 200 sanal islem: sanalin coklugu gercegi listeden dusurmesin. */
  const olayEkle = (o) => { const l = [...durum.olaylar, o]; const ayni = l.filter((e) => Boolean(e.gercek) === Boolean(o.gercek)); durum.olaylar = ayni.length > 200 ? l.filter((e) => e !== ayni[0]) : l; };
  let motor = null;
  let golgeler = []; // ayni veriyle yarisan oteki kurallar { ad, motor, alis }; yalnizca sayilari tutulur
  let alisSayisi = 0;
  let gercek = null;
  const izlenen = { ...ayar.hisseler }; // hesap no -> hisse; panelden calisirken degisir
  function alarm() {
    if (siteAyar.sessiz) return;
    spawn('powershell', ['-NoProfile', '-Command', '1..3 | % { [console]::beep(880,300); Start-Sleep -m 150 }'], { stdio: 'ignore', windowsHide: true }).on('error', () => {});
  }
  const halYaz = (m) => Object.fromEntries([...m.hisseler].filter(([h]) => Object.values(izlenen).includes(h)).map(([h, s]) => [h, {
    durum: s.durum, son: s.son, lot: s.lot, maliyet: s.maliyet, stop: s.lot ? s.maliyet - ayar.risk.stopTick * fiyatAdimi(s.maliyet) : null, kararlar: s.kararlar,
    emirler: [...s.alislar, ...s.satislar].filter((e) => !e.bitti).map((e) => ({ yon: e.yon, fiyat: e.fiyat, lot: e.kalan, ondeki: e.ondeki === null ? null : Math.round(e.ondeki), oran: e.oran, iptal: e.iptalT !== null, bekliyor: e.dis && !e.gonderildi })),
  }]));
  const cizgi = {}; // hisse -> [[gunun saniyesi, son fiyat], ...]; panel grafigi icin 10 saniyede bir nokta, son 90 dakika
  function noktaEkle(h, t, fiyat) {
    const l = (cizgi[h] ??= []);
    if (l.length && Math.floor(l.at(-1)[0] / 10) === Math.floor(t / 10)) l[l.length - 1] = [t, fiyat];
    else l.push([t, fiyat]);
    while (l[0][0] < t - 5400) l.shift();
  }
  // Kullanicinin panelden ayarladigi saatler. Calisirken degisir; yarim gunde bot alis yapmaz, yeni saatler sonraki gun gecerli olur.
  const saatDosyasi = path.join(klasor, 'saatler.json');
  let saatler = { ilkAlis: ayar.saat.ilkAlis.slice(0, 5), sonAlis: ayar.saat.sonAlis.slice(0, 5), kapat: ayar.saat.kapat.slice(0, 5), gunlukEmir: ayar.gercek.gunlukEmir };
  let yarimGun = false;
  if (existsSync(saatDosyasi)) try { saatler = saatDogrula(oku(saatDosyasi)); const { gunlukEmir, ...s } = saatler; Object.assign(ayar.saat, s); ayar.gercek.gunlukEmir = gunlukEmir; } catch (e) { yazdir(`UYARI: ayarladigin saatler okunamadi, ${saatler.ilkAlis}-${saatler.sonAlis} kullaniliyor: ${e.message}`); }
  function saatKur({ cevap, ...y }) {
    guvenliYaz(saatDosyasi, JSON.stringify(y));
    saatler = y;
    yazdir(`SAATLER: alis ${y.ilkAlis}-${y.sonAlis}, kalan mal ${y.kapat}, gunluk emir siniri ${y.gunlukEmir}`);
    const { gunlukEmir, ...s } = y;
    ayar.gercek.gunlukEmir = gunlukEmir;
    if (gercek) gercek.ayar.gercek.gunlukEmir = gunlukEmir;
    if (yarimGun) return;
    Object.assign(ayar.saat, s);
    for (const m of [motor, gercek?.motor, ...golgeler.map((g) => g.motor)]) if (m) m.saat = saatSn(ayar.saat);
  }
  // Kullanicinin panelden sectigi hisseler ve para sinirlari.
  const ayarDosyasi = path.join(klasor, 'ayarlar.json');
  const gercekDosya = path.join(klasor, 'gercek.json');
  const dususKurali = ayar.kote.dusus;
  let para = { butce: ayar.gercek.hisseBasiTL, zarar: ayar.gercek.gunlukZararTL, stopTick: ayar.risk.stopTick, dusus: Boolean(dususKurali) };
  function paraUygula() {
    for (const r of [ayar.risk, ayar.gercek, gercek?.motor.ayar.risk]) if (r) Object.assign(r, { hisseBasiTL: para.butce, gunlukZararTL: para.zarar });
    for (const r of [ayar.risk, gercek?.motor.ayar.risk]) if (r) r.stopTick = para.stopTick;
    ayar.kote.dusus = para.dusus ? dususKurali : null; // iki motor da ayni kote nesnesine bakar
  }
  if (existsSync(ayarDosyasi)) {
    try {
      const d = oku(ayarDosyasi);
      const h = hisseDogrula(d.hisseler);
      const p = paraDogrula(d.para, Object.keys(h).length);
      for (const no of Object.keys(izlenen)) delete izlenen[no];
      Object.assign(izlenen, h);
      para = p;
    } catch (e) { durum.uyari.ayar = `Ayarların okunamadı, varsayılanlar kullanılıyor (${Object.values(izlenen).join(', ')}, ${para.butce} TL): ${e.message}`; yazdir(`UYARI: ${durum.uyari.ayar}`); }
  }
  paraUygula();
  const ayarYaz = (y) => { guvenliYaz(ayarDosyasi, JSON.stringify({ hisseler: izlenen, para, ...y })); delete durum.uyari.ayar; };
  const kapaliyken = (is) => (gercek ? gercek.kapaliyken(is) : is());

  /** Fiyat biliniyorsa (canli ya da son hacim listesinden) butce en az bir parcaya yetmeli. */
  function butceYeter(h, butce) {
    const fiyat = cizgi[h]?.at(-1)?.[1] ?? tarama.son?.satirlar.find((x) => x.hisse === h)?.fiyat;
    if (fiyat > 0 && Math.floor(butce / fiyat) < ayar.kote.parca) throw new Error(`${h} için bütçe yetmiyor: fiyatı ${fiyat.toLocaleString('tr-TR')} TL, hisse başına en az ${Math.ceil(fiyat * ayar.kote.parca).toLocaleString('tr-TR')} TL gerekir.`);
  }

  function paraKur({ cevap, ...y }) {
    paraDogrula(y, Object.keys(izlenen).length);
    for (const h of Object.values(izlenen)) butceYeter(h, y.butce);
    ayarYaz({ para: y });
    para = y;
    paraUygula();
    yazdir(`PARA: hisse basina ${y.butce} TL, gunluk zarar siniri ${y.zarar} TL, stop ${y.stopTick} kademe, dusus kurali ${y.dusus ? 'acik' : 'kapali'}`);
  }

  /** Elde sanal mal varsa o anki alistan satilir. Gercek mali ya da emri olan hisse birakilmaz. */
  function hisseKur({ hisseler }) {
    const yeni = hisseDogrula(hisseler, korunan);
    for (const no of Object.keys(yeni)) if (girisYok(no)) throw new Error(girisNeden(no));
    paraDogrula(para, Object.keys(yeni).length);
    for (const h of Object.values(yeni)) if (!Object.values(izlenen).includes(h)) butceYeter(h, para.butce);
    const birakilan = Object.values(izlenen).filter((h) => !Object.values(yeni).includes(h));
    const kalan = gercek ? null : existsSync(gercekDosya) ? new Map(oku(gercekDosya).motor.stok) : new Map();
    const dolu = birakilan.find((h) => (gercek ? gercek.mesgul(h) : kalan.get(h)?.lot));
    if (dolu) throw new Error(`${dolu}: botun aldığı gerçek mal ya da emir var. Önce onu bitir, sonra hisseyi değiştir.`);
    ayarYaz({ hisseler: yeni });
    yazdir(`HISSE DEGISTI: ${Object.values(izlenen).join(', ')} -> ${Object.values(yeni).join(', ')}`);
    for (const h of birakilan) {
      for (const m of [motor, ...golgeler.map((g) => g.motor), gercek?.motor]) {
        if (!m) continue;
        const s = m.hal(h);
        if (s.lot && s.son) m.satildi(h, s.lot, s.son.alis, simdi(), 'hisse değişti');
        m.hisseler.delete(h);
      }
      delete durum.uyari[h];
    }
    for (const no of HESAPLAR) { if (yeni[no]) izlenen[no] = yeni[no]; else delete izlenen[no]; }
    if (gercek) gercek.hisseler = Object.values(izlenen);
  }

  function korunanKur({ liste }) {
    const secili = liste.find((h) => Object.values(izlenen).includes(h));
    if (secili) throw new Error(`${secili} şu an botun hissesi. Önce botun hissesini değiştir.`);
    guvenliYaz(path.join(KOK, 'kisisel.json'), JSON.stringify({ korunan: liste }));
    korunan.splice(0, korunan.length, ...new Set(liste));
    yazdir(`KORUNAN: ${korunan.join(', ') || 'yok'}`);
  }

  // Terminal'in hacim listesi: kullanici isteyince alinir, son alinan saklanir (seans disinda da secim yapilabilsin).
  const listeDosyasi = path.join(klasor, 'hisse-listesi.json');
  const tarama = { istek: false, hata: null, son: null };
  try { if (existsSync(listeDosyasi)) tarama.son = oku(listeDosyasi); } catch { /* bir sonraki listede duzelir */ }
  function taraEngeli() {
    if (!motor) return 'Liste yalnızca seans açıkken alınır. Hisse kodunu elle yazabilirsin.';
    if (gercek?.acik) return 'Gerçek gönderim açıkken liste alınmaz: bot birkaç saniye fiyatı göremez.';
    return Object.values(izlenen).some(veriVar) ? null : 'Liste için önce en az bir hissenin fiyatı gelmeli.';
  }
  function taraIste() {
    const engel = taraEngeli();
    if (engel) throw new Error(engel);
    Object.assign(tarama, { istek: true, istekT: Date.now(), hata: null });
  }
  async function taramaYap(sekme) {
    tarama.istek = false;
    if (gercek?.acik) return;
    try {
      const l = await listeOku(sekme, { endeks: 'XU100' });
      tarama.son = { zaman: `${bugun()} ${istanbulSaati(Date.now())}`, satirlar: l.satirlar };
      guvenliYaz(listeDosyasi, JSON.stringify(tarama.son));
    } catch (e) { tarama.hata = `Liste alınamadı: ${e.message}`; yazdir(tarama.hata); }
  }

  // Kurulum durumu: pencerelere yalnizca veri akmiyorken bakilir.
  const kurulum = { telegram: {}, midas: null };
  const sonOkuma = {};
  // Girisi bir kez gorulen hesaplar: kapali pencerenin arkasinda giris yapilmis mi baska turlu bilinmez.
  const girisDosyasi = path.join(klasor, 'girisler.json');
  let girisli = [];
  try { if (existsSync(girisDosyasi)) girisli = oku(girisDosyasi); } catch { /* pencere acilinca yeniden ogrenilir */ }
  const veriVar = (h) => Date.now() - (sonOkuma[h] ?? 0) < 30000;
  const girisEkrani = {}; // hesap no -> giris ekrani ust uste kac kez goruldu; sayfa acilirken bir an gorunebilir
  /** 1. hesabin penceresini bot kendisi acar. Otekilerde kullanici once giris yapar; yoksa bos pencere acilip kapanir durur. */
  const girisYok = (no) => girisEkrani[no] >= 2 || (no !== '1' && !girisli.includes(no));
  const girisNeden = (no) => `${no}. Telegram hesabı hazır değil. Önce bilgisayardaki panelde "Kurulum ve bağlantılar" kısmından penceresini aç ve girişi tamamla.`;
  function telegramYaz(no, d) {
    girisEkrani[no] = d === 'giris' ? (girisEkrani[no] ?? 0) + 1 : 0;
    if (d === 'hazir' ? !girisli.includes(no) : girisEkrani[no] >= 2 && girisli.includes(no)) {
      girisli = d === 'hazir' ? [...girisli, no] : girisli.filter((x) => x !== no);
      guvenliYaz(girisDosyasi, JSON.stringify(girisli));
    }
    kurulum.telegram[no] = d === 'kapali' && !girisli.includes(no) ? 'bilinmiyor' : d;
  }
  const kurulumBak = async () => {
    for (const no of HESAPLAR) {
      if (Date.now() - (sonOkuma[izlenen[no]] ?? 0) < 30000) { telegramYaz(no, 'hazir'); continue; }
      try { telegramYaz(no, await telegramDurumu(Number(no), siteAyar)); } catch { /* pencere aciliyor ya da kapaniyor */ }
    }
  };
  let acikMi = true;
  (async () => { while (acikMi) { await kurulumBak(); await bekle(4000); } })();

  const olayDosyasi = path.join(klasor, 'gercek-olay.jsonl');
  let gunler = { iz: null, l: [] };
  function gunlerOku() {
    const iz = existsSync(olayDosyasi) ? statSync(olayDosyasi).size : 0;
    if (iz !== gunler.iz) gunler = { iz, l: iz ? gunSonuclari(readFileSync(olayDosyasi, 'utf8')) : [] };
    return gunler.l;
  }

  // Telefondan uzaktan takip ve kumanda: panelde sifre belirlenmisse acilir. Eslesme ve PC'de pencere acma telefondan yapilmaz.
  const uzak = new UzakYayin({ veri: () => ozet(), komut: (m) => { const c = komutAyikla(m); if (['uzak', 'pencere'].includes(c.cevap)) throw new Error('Bu yalnızca bilgisayardan yapılır.'); return komutYap(c); }, dosya: path.join(klasor, 'uzak.json'), yaz: yazdir });
  uzak.basla();

  const KOMUT = { saat: saatKur, uzak: ({ sifre }) => (sifre === null ? uzak.sil() : uzak.ayarla(sifre)), pencere: ({ no }) => telegramAc(no, siteAyar), tara: taraIste,
    para: (c) => kapaliyken(() => paraKur(c)), hisse: (c) => kapaliyken(() => hisseKur(c)), korunan: (c) => kapaliyken(() => korunanKur(c)) };

  /** Gercek gonderim neden acilamaz; null: acilabilir. Midas'in kendisine gercek.js acarken yeniden bakar. */
  function emirEngeli() {
    if (!gercek) return 'Seans kapalı.';
    for (const [no, h] of Object.entries(izlenen)) {
      if (girisYok(no)) return `${h}: ${girisNeden(no)} Ya da hisse sayısını azalt.`;
      if (!veriVar(h)) return `${h} için fiyat gelmiyor. Gelmeden gerçek gönderim açılmaz.`;
    }
    return null;
  }

  function komutYap(c) {
    if (KOMUT[c.cevap]) return KOMUT[c.cevap](c);
    if (!gercek) throw new Error('Seans kapalı.');
    const engel = ['oto', 'kart'].includes(c.cevap) && !gercek.acik && emirEngeli();
    if (engel) throw new Error(engel);
    return gercek.komut(c);
  }

  const ozet = () => ({
    ayarlar: { hisseler: izlenen, ...para, parca: ayar.kote.parca, dususYuzde: dususKurali?.yuzde, dususDk: dususKurali?.dk }, korunan, gunler: gunlerOku(),
    kurulum: { ...kurulum, eklenti: path.join(KOK, 'midas-eklenti') },
    tarama: { bekliyor: tarama.istek, hata: tarama.hata, zaman: tarama.son?.zaman ?? null, l: tarama.son ? hisseListesi(tarama.son.satirlar, { butce: para.butce, parca: ayar.kote.parca, korunan }) : [] },
    saatler: { ...saatler, yarimGun }, uzak: uzak.durum(),
    engel: { emir: !gercek || gercek.acik ? null : emirEngeli() ?? (gercek.midas === 'hazir' ? null : 'Midas hazır değil.'), tara: taraEngeli(), hisse: Object.fromEntries(HESAPLAR.slice(1).map((no) => [no, girisYok(no) ? girisNeden(no) : null])) },
    saat: istanbulSaati(Date.now()), gun: bugun(), calisiyor: Boolean(motor), hisseler: Object.values(izlenen), uyari: Object.values(durum.uyari), olaylar: durum.olaylar.toReversed(),
    kar: motor?.kar ?? 0, acikKar: motor?.acikKar ?? 0, hal: motor ? halYaz(motor) : {}, okuma: durum.okuma, cizgi: Object.fromEntries(Object.values(izlenen).map((h) => [h, cizgi[h] ?? []])),
    yaris: motor ? [{ ad: 'Bu bot: iki tarafta sürekli', motor, alis: alisSayisi }, ...golgeler].map((x) => ({ ad: x.ad, alis: x.alis, satis: x.motor.kapanan.length, kar: x.motor.kar + x.motor.acikKar })) : [],
    gercek: gercek && { mod: gercek.mod, cekiliyor: gercek.cekiliyor || gercek.toparlar > 0, midas: gercek.midas, dikkat: gercek.dikkat, mesaj: gercek.mesajlar.at(-1) ?? null, gonderilen: gercek.gonderilen, kartlar: gercek.kartlar(),
      kar: gercek.motor.kar, acikKar: gercek.motor.acikKar, satis: gercek.motor.kapanan.length, hal: halYaz(gercek.motor), butce: ayar.gercek.hisseBasiTL, zarar: ayar.gercek.gunlukZararTL },
  });
  const sunucu = panelSunucusu({ port, sayfa: path.join(import.meta.dirname, 'panel.html'), veri: ozet, wifiVar, yaz: yazdir, anahtarDosyasi: path.join(KOK, 'veri', 'panel-anahtar.txt'),
    komut: komutYap });

  const { bitis } = ayar.saat;
  if (!takvimVar(bugun())) yazdir('UYARI: bu yilin tatil takvimi yok, src/takvim.js guncellenmeli.');
  const seansta = () => herGun || calismaZamani(Date.now(), '09:50', bitis);
  if (!seansta()) yazdir("Seans disi. Is gunleri 09:50'de kendisi baslar; bu pencereyi acik birak.");
  const ekran = new EklentiEkrani({ korunan, port: midasPort });
  const ekranHata = await ekran.dinle();
  if (ekranHata) yazdir(`HATA: Midas eklentisi baglantisi acilamadi: ${ekranHata}`);
  while (!seansta()) {
    try { kurulum.midas = await ekran.durum(); } catch { kurulum.midas = 'sekme'; }
    await bekle(5000);
  }

  const gun = bugun();
  const yarim = !herGun && seansTuru(gun) === 'yarim';
  yarimGun = yarim;
  if (yarim) Object.assign(ayar.saat, { sonAlis: '00:00:00', kapat: '12:20:00', bitis: YARIM_BITIS });
  const son = saniye(`${ayar.saat.bitis}:00`);
  const surer = () => (herGun || simdi() < son) && bugun() === gun;
  const kayit = new Kayit(path.join(klasor, 'piyasa.db'));
  const dosya = path.join(klasor, `ozet-${gun}.json`);
  const gunBasi = Date.parse(`${gun}T00:00:00+03:00`);
  for (const h of Object.values(izlenen)) for (const x of kayit.db.prepare('SELECT zaman, son FROM okuma WHERE hisse = ? AND zaman >= ? ORDER BY id').all(h, Math.max(gunBasi, Date.now() - 5400000))) noktaEkle(h, Math.floor((x.zaman - gunBasi) / 1000), x.son);
  golgeler = ayar.yarisanlar.map((y) => { const g = { ad: y.ad, alis: 0 }; g.motor = motorKur(ayar, y, (e) => { if (e.tur === 'alis') g.alis++; }); return g; });
  motor = motorKur(ayar, {}, (e) => {
    if (e.tur === 'alis') alisSayisi++;
    const o = { saat: istanbulSaati(Date.now()), ...e };
    olayEkle(o);
    appendFileSync(path.join(klasor, `olay-${gun}.jsonl`), `${JSON.stringify(o)}\n`);
    yazdir(`SANAL ${e.tur.toUpperCase()} ${e.hisse} x${e.lot} ${e.fiyat ?? e.cikis}${e.kar === undefined ? '' : ` kar ${e.kar.toFixed(2)} TL, ${e.neden}`}`);
  });
  // Gercek para: her gun kapali baslar, ayni gun yeniden acilirsa kaldigi yerden surer.
  const masa = new GercekMasa({ ayar, hisseler: Object.values(izlenen), ekran, korunan, simdi, alarm, yaz: yazdir,
    kaydet: () => guvenliYaz(gercekDosya, JSON.stringify({ gun, ...masa.disariAl() })),
    olay: (e) => {
      const o = { saat: istanbulSaati(Date.now()), gercek: true, ...e };
      olayEkle(o);
      appendFileSync(olayDosyasi, `${JSON.stringify({ gun, ...o })}\n`);
      yazdir(`GERCEK ${e.tur.toUpperCase()} ${e.hisse} x${e.lot} ${e.fiyat ?? e.cikis}${e.kar === undefined ? '' : ` kar ${e.kar.toFixed(2)} TL, ${e.neden}`}`);
    } });
  if (existsSync(gercekDosya)) {
    try { const d = oku(gercekDosya); masa.geriYukle(d, d.gun === gun); } catch (e) {
      renameSync(gercekDosya, `${gercekDosya}.bozuk-${Date.now()}`);
      masa.dikkat = `Gerçek emir kaydı okunamadı, Midas'taki emirlerine ve pozisyonuna bak. ${e.message}`;
      yazdir(`HATA: ${masa.dikkat}`);
      alarm();
    }
  }
  gercek = masa;
  if (existsSync(dosya)) {
    try { const d = oku(dosya); motor.geriYukle(d); durum.olaylar = d.olaylar ?? []; alisSayisi = d.alis ?? 0; for (const g of golgeler) { const x = d.golgeler?.find((y) => y.ad === g.ad); if (x) { g.motor.geriYukle(x); g.alis = x.alis; } } yazdir('Bugunun sonuclariyla kaldigi yerden suruyor.'); } catch (e) { yazdir(`UYARI: bugunun ozeti okunamadi: ${e.message}`); }
  }
  // Dusus kurali yeniden baslayinca da son yarim saati bilsin.
  for (const h of Object.values(izlenen)) for (const m of [motor, gercek.motor, ...golgeler.map((g) => g.motor)]) m.gecmisVer?.(h, cizgi[h] ?? []);
  const kaydet = () => { try { guvenliYaz(dosya, JSON.stringify({ ...motor.disariAl(), alis: alisSayisi, olaylar: durum.olaylar, golgeler: golgeler.map((g) => ({ ad: g.ad, alis: g.alis, ...g.motor.disariAl() })) })); } catch (e) { yazdir(`Ozet yazilamadi: ${e.message}`); } };
  const nabiz = setInterval(kaydet, 5000);
  const korluk = setInterval(() => { if (tarama.istek && Date.now() - tarama.istekT > 60000) Object.assign(tarama, { istek: false, hata: 'Liste alınamadı: fiyat penceresi cevap vermedi.' }); for (const h of Object.values(izlenen)) for (const m of [motor, gercek, ...golgeler.map((g) => g.motor)]) m.kor(h, simdi()); }, 1000);
  const uyanik = uyanikTut();
  yazdir(`Basladi: ${Object.values(izlenen).join(', ')} | sanal; gercek emir ${gercek.acik ? `ACIK (${gercek.mod})` : 'kapali'} | panel http://127.0.0.1:${port}`);
  let gercekSurer = true;
  const gercekDongu = (async () => { while (gercekSurer) { await gercek.tur().catch(() => {}); await bekle(1000); } })();

  // Grafigin oncesi Terminal'in 5 dakikalik mumlarindan doldurulur. Mumlar 15 dk gecikmeli: bosluk kapanana kadar 5 dakikada bir denenir.
  const mumDurumu = {};
  async function gecmisDoldur(sekme, h) {
    const x = (mumDurumu[h] ??= { deneme: 0, t: 0 });
    const ilk = cizgi[h]?.find((p) => !p[2])?.[0];
    const sonMum = cizgi[h]?.findLast((p) => p[2])?.[0] ?? 0;
    if (!siteAyar.grafik || !ilk || x.deneme >= 6 || sonMum + 330 >= ilk || Date.now() - x.t < 300000) return;
    x.deneme++;
    x.t = Date.now();
    try {
      const m = (await mumOku(sekme, siteAyar.grafik.iste, h, gunBasi)).map((k) => [k.t + 299, k.c, 1]).filter((k) => k[0] < ilk && k[0] > simdi() - 5400);
      cizgi[h] = [...m, ...cizgi[h].filter((p) => !p[2])];
    } catch (e) { yazdir(`Grafik gecmisi alinamadi (${h}): ${e.message}`); }
  }

  const onceki = {}; // hisse -> son islem listesi
  let sonHata = '';
  function dagit(o) {
    const { yeni } = yeniIslemler(onceki[o.hisse], o.islemler ?? []);
    const ilk = !onceki[o.hisse];
    onceki[o.hisse] = o.islemler ?? [];
    sonOkuma[o.hisse] = Date.now();
    durum.okuma[o.hisse] = (durum.okuma[o.hisse] ?? 0) + 1;
    const akan = ilk ? [] : yeni.toReversed().map((x) => ({ t: saniye(x.saat), fiyat: x.fiyat, lot: x.lot, yon: x.yon }));
    noktaEkle(o.hisse, simdi(), o.son);
    for (const is of [() => motor.isle({ ...o, t: simdi(), yeni: akan }), () => gercek.isle({ ...o, t: simdi(), yeni: akan }), ...golgeler.map((g) => () => g.motor.isle({ ...o, t: simdi(), yeni: akan })), () => kayit.yaz(o)]) {
      try { is(); } catch (e) { if (e.message !== sonHata) yazdir(`HATA: ${e.stack}`); sonHata = e.message; }
    }
  }

  async function hisseYurut(no, hisse) {
    const pencere = new Pencere({ hesap: Number(no), ayar: siteAyar, yaz: (m) => yazdir(`[${hisse}] ${m}`) });
    const uyar = (m) => { if (durum.uyari[hisse] !== `${hisse}: ${m}`) yazdir(`[${hisse}] ${m}`); durum.uyari[hisse] = `${hisse}: ${m}`; };
    let okuyucu = null;
    let bos = 0;
    let basilan = 0;
    let sonBasma = 0;
    while (surer() && izlenen[no] === hisse && !girisYok(no)) {
      if (!herGun && simdi() < saniye(siteAyar.seans.acilis)) { await bekle(1000); continue; }
      let iyi = 0;
      let o = null;
      let sorun = '';
      try {
        if (!pencere.sekme) { await pencere.ac(); okuyucu = new Okuyucu(pencere.sekme, siteAyar); }
        await pencere.gorunurTut();
        const ot = await pencere.oturum();
        if (ot.bitti) {
          const dugme = ot.sureDoldu ? siteAyar.oturum.yenile : ot.koptu ? siteAyar.oturum.baglan : null;
          uyar(dugme ? 'Oturum yenileniyor.' : `KULLANICI GEREKLI: ${no}. hesabin Chrome penceresine bak. ${ot.bitti}`);
          if (dugme && Date.now() - sonBasma > 20000) {
            sonBasma = Date.now();
            if (++basilan > 3) await pencere.bastanBaslat();
            else await pencere.sekme.calistir((q) => document.querySelector(q)?.click(), dugme);
          }
          await bekle(1500);
          pencere.kapat();
          continue;
        }
        basilan = 0;
        if (tarama.istek) await taramaYap(pencere.sekme);
        await pencere.hisseAc(hisse, bos > 0);
        let kotu = 0;
        if (!bos) await gecmisDoldur(pencere.sekme, hisse);
        for (const bas = Date.now(); surer() && izlenen[no] === hisse && Date.now() - bas < 15000 && kotu < 8; await bekle(ayar.okumaMs)) {
          o = await okuyucu.oku();
          if (o.hisse === hisse && o.fiyatGecerli) { dagit(o); iyi++; kotu = 0; bos = 0; delete durum.uyari[hisse]; } else { kotu++; sorun = o.hatalar[0] ?? `guncel degil: ${o.donan.join(', ')}`; }
        }
        if (kotu >= 8) iyi = 0;
        if (iyi) pencere.saglikli();
      } catch (e) { sorun = e.message; pencere.kapat(); }
      if (iyi) continue;
      if (++bos < 2) { await bekle(1000); continue; }
      const durgun = /^guncel degil: saat/.test(sorun) || devreOlabilir(o); // borsa kapali ya da devre kesici: Terminal'i yeniden acmanin faydasi yok
      uyar(durgun ? 'İşlem gelmiyor: devre kesici olabilir ya da borsa kapalı.' : `Veri gelmiyor, toparlanıyor.${!durum.okuma[hisse] && bos >= 3 ? ' Hisse kodu doğru mu?' : ''} ${sorun}`);
      await bekle(durgun ? 5000 : Math.min(siteAyar.kesintiBekleSn, bos * 5) * 1000);
      if (!durgun && bos >= 4) await pencere.bastanBaslat().catch((e) => yazdir(`[${hisse}] ${e.message}`));
    }
    pencere.kapat();
  }

  await Promise.all(HESAPLAR.map(async (no) => {
    while (surer()) if (!izlenen[no]) await bekle(1000); else if (girisYok(no)) {
      const h = izlenen[no];
      const m = `${h} beklemede: ${girisNeden(no)}`;
      if (durum.uyari[h] !== m) yazdir(m);
      durum.uyari[h] = m;
      await bekle(1000);
      if (izlenen[no] !== h || !girisYok(no)) delete durum.uyari[h];
    } else try { await hisseYurut(no, izlenen[no]); } catch (e) { yazdir(`[${izlenen[no]}] BEKLENMEYEN HATA: ${e.message}`); await bekle(5000); }
  }));
  if (gercek.acik) {
    gercek.komut({ cevap: 'kapat' });
    for (let i = 0; i < 60 && gercek.cekiliyor; i++) await bekle(1000);
  }
  gercekSurer = false;
  acikMi = false;
  await gercekDongu;
  for (const h of gercek.hisseler) if (gercek.mesgul(h)) { yazdir(`UYARI: ${h}: GERCEK MAL YA DA EMIR ACIK KALDI (${gercek.motor.hal(h).lot} lot). Midas'a bak.`); alarm(); }
  ekran.kapat();
  clearInterval(nabiz);
  clearInterval(korluk);
  kaydet();
  try { kayit.yedekle(path.join(klasor, 'piyasa-yedek.db')); } catch (e) { yazdir(`HATA: yedek alinamadi: ${e.message}`); }
  kayit.kapat();
  uyanik?.stdin.end();
  sunucu.kapat();
  uzak.kapat();
  for (const x of ozet().yaris) yazdir(`Gun bitti. ${x.ad}: ${x.alis} alis, ${x.satis} satis, sanal kar ${x.kar.toFixed(2)} TL.`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) process.exit(await calistir());
