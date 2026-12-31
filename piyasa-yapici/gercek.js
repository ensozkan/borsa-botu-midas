// Gercek para: motorun istedigi emirleri kullanicinin acik Midas sayfasinda gonderir ve iptal eder (../midas-eklenti).
// Dolum tahmin edilmez: her turda Midas'in "Emir gecmisi" listesi okunur. Her emrin orada kendi kimligi ve durumu var; bot
// gonderdigi emri yon, fiyat, lot ve saatiyle bulup kimligine baglanir. Grafikteki cizgilere guvenilmez: Midas ayni emri iki kez
// cizebiliyor. Eldeki adet listeden gec guncellenir, yalnizca saglama icindir.
// Sonucu belirsiz bir tustan sonra emir listede gorunene kadar yeni emir verilmez. Aciklanamayan her fark otomatigi keser, alarm calar.
// mod: 'kapali' | 'kart' (formu bot doldurur, "Emir ver"e kullanici basar) | 'oto'. Yalnizca kullanici panelden acar.
import { IkiMotor } from './iki.js';
import { Emir } from './sira.js';

const ayni = (a, b) => Math.abs(a - b) < 1e-9;
const satisMi = (l) => /sat/i.test(l.ad);
const stopMu = (l) => /stop|zarar/i.test(l.ad);
const yonu = (l) => (satisMi(l) ? 'S' : 'A');
const fy = (f) => f.toFixed(2).replace('.', ',');
const doldu = (r) => /gerçekleşti/i.test(r.durum) && !/kısm/i.test(r.durum);
const iptalMi = (r) => /[İi]ptal/i.test(r.durum); // i bayragi noktali buyuk I harfini tanimaz
const redMi = (r) => /red|başarısız|süresi/i.test(r.durum);
const canliMi = (r) => !doldu(r) && !iptalMi(r) && !redMi(r);
const adi = (h, e) => `${h} ${e.yon === 'A' ? 'alış' : 'satış'} ${fy(e.fiyat)}`;
const ESKI = "Chrome eklentisi eski: chrome://extensions sayfasında yenile okuna bas, sonra Midas sayfasını yenile. O zamana kadar bot emir vermez, stop da çalışmaz.";
const BEKLE = 15; // sn: Midas ekraninin emre yetismesi icin taninan sure
const GEC = 60; // sn: adet listesinin emir listesine yetismesi icin taninan sure
const KISMI = 40;
const SAKLA = ['yon', 'fiyat', 'lot', 't', 'dolan', 'gonderildi', 'gondT', 'acil', 'neden', 'gonderim', 'iptalGitti', 'id'];

export class GercekMasa {
  mod = 'kapali';
  cekiliyor = false; // kapatildi, botun bekleyen alislari iptal ediliyor
  acildi = 0; // gercek gonderimin acildigi an
  toparlar = 0; // durduktan sonra botun kendi bekleyen alislarini iptal etmek icin son an (sn); 0: is yok
  midas = 'eklenti';
  dikkat = null; // kullanicinin bakmasi gereken sorun; panelden susturulana kadar aralikli alarm calar
  mesajlar = [];
  gonderilen = 0;
  #is = Promise.resolve();
  #no = 0;
  #form = null; // formu acik bekleyen emir (kart modu)
  #hata = 0; // ust uste basarisiz form
  #sonOku = new Map();
  #uyusmaz = new Map();
  #sonDolum = new Map();
  #iptaller = new Map(); // hisse -> son iptal edilen emirler: iptalden once bir kismi dolmus olabilir
  #idler = new Set(); // bot emirlerine baglanmis Midas emirleri
  #sonAlarm = -Infinity;
  #sonDurum = -Infinity;
  #kartIzi = '';

  constructor({ ayar, hisseler, ekran, korunan = [], simdi, yaz = () => {}, alarm = () => {}, kaydet = () => {}, olay = () => {} }) {
    Object.assign(this, { ayar, hisseler, ekran, korunan, simdi, yaz, alarm, kaydet });
    this.motor = new IkiMotor({ ...ayar, risk: { ...ayar.risk, hisseBasiTL: ayar.gercek.hisseBasiTL, gunlukZararTL: ayar.gercek.gunlukZararTL } }, olay, { dis: true });
  }

  get acik() { return this.mod !== 'kapali'; }
  emirler(h) { const s = this.motor.hal(h); return [...s.alislar, ...s.satislar].filter((e) => !e.bitti); }
  gidenler(h) { return this.emirler(h).filter((e) => e.gonderildi); }
  mesgul(h) { return this.motor.hal(h).lot > 0 || this.gidenler(h).length > 0 || this.emirler(h).some((e) => e.gonderim || e.formda); }

  #mesaj(metin) { this.mesajlar = [...this.mesajlar, { t: this.simdi(), metin }].slice(-20); this.yaz(`GERCEK: ${metin}`); }

  /** Beklenmeyen durum: yeni emir verilmez. Yalnizca botun kendi bekleyen alislari iptal edilir (#toparla), Midas'ta kalip dolmasinlar. */
  #kes(neden) {
    this.toparlar = (this.mod === 'oto' || this.cekiliyor) && this.hisseler.some((h) => this.gidenler(h).some((e) => e.yon === 'A')) ? this.simdi() + 90 : 0;
    Object.assign(this, { mod: 'kapali', cekiliyor: false, dikkat: `${neden} Bot durdu: Midas'taki emirlerine ve pozisyonuna kendin bak.` });
    this.#mesaj(this.dikkat);
    this.#sonAlarm = this.simdi();
    this.alarm();
    this.#yaz();
  }

  /** Panelde gosterir, bot surer. */
  #uyar(metin) {
    if (this.dikkat !== metin) this.#mesaj(metin);
    this.dikkat = metin;
  }

  #yaz() { try { this.kaydet(); return true; } catch (e) { this.yaz(`HATA: gercek kayit yazilamadi: ${e.message}`); return false; } }

  disariAl() {
    const al = (e) => Object.fromEntries(SAKLA.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
    return { mod: this.mod, cekiliyor: this.cekiliyor, dikkat: this.dikkat, mesajlar: this.mesajlar, gonderilen: this.gonderilen, acildi: this.acildi, idler: [...this.#idler], motor: this.motor.disariAl(),
      emirler: this.hisseler.map((h) => [h, this.emirler(h).filter((e) => e.gonderildi || e.gonderim).map(al)]) };
  }

  /** ayniGun: kaldigi yerden surer. Yeni gunde mod kapali baslar ve dunun emirleri dusmustur; elde mal kaldiysa uyarir. */
  geriYukle(d, ayniGun) {
    this.motor.geriYukle({ ...d.motor, kapanan: ayniGun ? d.motor.kapanan : [] });
    if (ayniGun) {
      Object.assign(this, { mod: d.mod, cekiliyor: d.cekiliyor, dikkat: d.dikkat, mesajlar: d.mesajlar, gonderilen: d.gonderilen, acildi: d.acildi ?? this.simdi() });
      this.#idler = new Set(d.idler ?? []);
      for (const [h, l] of d.emirler) for (const x of l) {
        const e = Object.assign(new Emir({ ...x, iptalPayi: this.ayar.iptalPayi, dis: true }), x, { gonderildi: true, aktifT: this.simdi() });
        if (x.gonderim) e.supheli = true;
        const s = this.motor.hal(h);
        if (e.yon === 'A') s.alislar.push(e); else s.satislar.push(e);
      }
      const supheli = this.hisseler.flatMap((h) => this.emirler(h).filter((e) => e.supheli).map((e) => adi(h, e)));
      if (supheli.length && this.mod !== 'kapali') this.#kes(`Bot tam emir gönderirken kapandı, sonucu bilinmiyor: ${supheli.join(', ')}.`);
    }
    const mal = this.hisseler.filter((h) => this.motor.hal(h).lot);
    if (!ayniGun && mal.length) this.#uyar(`Önceki günden gerçek mal görünüyor: ${mal.map((h) => `${h} ${this.motor.hal(h).lot} lot`).join(', ')}. Midas'a bak.`);
  }

  /** Terminal'den gelen her gecerli okuma. */
  isle(o) {
    if (!this.hisseler.includes(o.hisse)) return;
    const s = this.motor.hal(o.hisse);
    if (this.acik) return this.motor.isle(o);
    if (o.derinlik.alis[0] && o.derinlik.satis[0]) s.son = { alis: o.derinlik.alis[0].fiyat, satis: o.derinlik.satis[0].fiyat, t: o.t };
    s.sonT = o.t;
  }

  kor(h, t) { if (this.acik) this.motor.kor(h, t); }

  /** Ayar degisikligi acilma islemiyle ayni siraya girer: acilirken hisse ya da butce altindan degismesin. */
  kapaliyken(is) {
    return this.#sirala(() => {
      if (this.acik) throw new Error('Gerçek gönderim açıkken değişmez. Önce "Kapat"a bas.');
      if (this.cekiliyor || this.toparlar) throw new Error('Bekleyen emirler iptal ediliyor, birazdan yeniden dene.');
      return is();
    });
  }

  #sirala(is) { const p = this.#is.then(is); this.#is = p.catch(() => {}); return p; }

  // --- Kullanici komutlari (panel) ---

  komut(c) {
    if (c.cevap === 'sustur') { this.dikkat = null; return Promise.resolve(); }
    // Kapatma siradaki isin bitmesini beklemez: gonderim oncesi son kontrol bunu gorur.
    if (c.cevap === 'kapat') { this.#kapat(); return Promise.resolve(); }
    if (c.cevap === 'kart' || c.cevap === 'oto') return this.#sirala(() => this.#ac(c.cevap));
    if (c.cevap === 'hazirla') return this.#sirala(() => this.#formAc(c.id));
    return Promise.reject(new Error('Bilinmeyen komut.'));
  }

  #kapat() {
    if (!this.acik) return;
    const oto = this.mod === 'oto';
    this.mod = 'kapali';
    for (const h of this.hisseler) for (const e of this.emirler(h)) {
      if (!e.gonderildi && !e.gonderim) e.bitti = true;
      else if (e.yon === 'A') e.iptalEt(this.simdi(), 0);
    }
    const alis = this.hisseler.flatMap((h) => this.gidenler(h).filter((e) => e.yon === 'A'));
    this.cekiliyor = oto && this.hisseler.some((h) => this.emirler(h).some((e) => e.yon === 'A' && !e.bitti));
    const mal = this.hisseler.filter((h) => this.motor.hal(h).lot).map((h) => `${h} ${this.motor.hal(h).lot} lot`);
    this.#mesaj(`Kapatıldı.${alis.length ? (oto ? ' Bekleyen alışlar iptal ediliyor.' : ` Midas'ta bekleyen ${alis.length} alış emrini sen iptal et.`) : ''}${mal.length ? ` ELDE MAL VAR: ${mal.join(', ')}. Artık stopu yok, sen yönet.` : ''}`);
    this.#yaz();
  }

  async #ac(mod) {
    if (this.mod === mod) return;
    if (this.cekiliyor) throw new Error('Önceki emirler iptal ediliyor, birazdan yeniden dene.');
    const yasak = this.hisseler.find((h) => this.korunan.includes(h));
    if (yasak) throw new Error(`${yasak} korunan hisse, bot ona dokunmaz.`);
    if (!this.acik) {
      this.midas = await this.ekran.durum();
      if (this.midas !== 'hazir') throw new Error("Midas hazır değil. Üstteki Midas satırına bak.");
      for (const h of this.hisseler) {
        this.#devral(h, await this.#oku(h));
      }
      this.#hata = 0;
      this.dikkat = null;
      this.#uyusmaz.clear();
    }
    if (!this.acik) this.acildi = this.simdi();
    this.mod = mod;
    this.toparlar = 0;
    this.#mesaj(mod === 'oto' ? 'OTOMATİK GÖNDERİM AÇIK: emirleri bot gönderir ve iptal eder.' : 'Emir kartları açık: formu bot doldurur, "Emir ver"e sen basarsın.');
    this.#yaz();
  }

  async #oku(h) {
    const o = await this.ekran.oku(h);
    if (!o.liste) throw new Error('Midas\'ta "Emir geçmişi" listesi açık değil (Portföy takibi görünümünde olmalı).');
    return o;
  }

  /** Acilirken: hisse ya bos olmali ya da botun kaydiyla ayni. Kullanicinin kendi malina ve emrine dokunulmaz. */
  #devral(h, o) {
    const s = this.motor.hal(h);
    const bekleyen = (r) => canliMi(r) && !this.#idler.has(r.id);
    if (!s.lot && !this.gidenler(h).length) {
      if (o.adet) throw new Error(`${h}: Midas'ta zaten ${o.adet} adet var. Bot yalnızca kendi aldığı malı yönetir.`);
      if (o.liste.some(canliMi)) throw new Error(`${h}: Midas'ta bekleyen emir var, önce iptal et.`);
      Object.assign(s, { alislar: [], satislar: [], cikis: null });
      return;
    }
    this.#bagla(h, o); // bot kapaliyken dolanlar da yazilir
    this.#isle(h, o);
    if (!o.adet && !o.liste.some(canliMi)) {
      if (s.lot) this.#mesaj(`${h}: Midas'ta mal ve emir yok, elle kapatıldığı kabul edildi. O satışın sonucu kâra yazılmadı.`);
      Object.assign(s, { alislar: [], satislar: [], cikis: null, lot: 0, maliyet: 0, girisT: null });
      return;
    }
    if (o.adet !== s.lot || o.liste.some(bekleyen)) throw new Error(`${h}: Midas'taki durum botun kaydıyla uyuşmuyor (Midas ${o.adet}, bot ${s.lot} adet). Önce Midas'ta malı ve emirleri kapat.`);
    for (const e of this.emirler(h)) { if (e.gonderildi && !e.id) e.bitti = true; delete e.gonderim; delete e.supheli; }
    s.cikis = null;
  }

  // --- Midas ile karsilastirma ---

  /** Gonderilen emirleri listedeki kimlikleriyle eslestirir. Stop satisi daha iyi fiyattan dolmus gorunebilir: once birebir fiyat aranir. */
  #bagla(h, o) {
    const l = this.emirler(h).filter((e) => !e.id && (e.gonderildi || this.mod === 'kart'));
    for (const tam of [true, false]) for (const e of l) {
      if (e.id) continue;
      const zaman = e.gonderildi ? e.gondT : null;
      const uyar = (r) => !this.#idler.has(r.id) && !/stop|zarar/i.test(r.tip) && r.yon === e.yon && r.lot === e.lot
        && (tam ? ayni(r.fiyat, e.fiyat) : doldu(r) && (e.yon === 'A' ? r.fiyat < e.fiyat : r.fiyat > e.fiyat))
        && (zaman === null ? r.t >= e.t - 5 : r.t >= zaman - 30 && r.t <= zaman + 15);
      const r = o.liste.filter(uyar).sort((a, b) => Math.abs(a.t - (zaman ?? a.t)) - Math.abs(b.t - (zaman ?? b.t)))[0];
      if (!r) continue;
      if (!e.gonderildi) Object.assign(e, { gonderildi: true, gondT: this.simdi(), aktifT: this.simdi() });
      e.id = r.id;
      this.#idler.add(r.id);
      if (e.gonderim === 'belirsiz') this.yaz(`GERCEK EMIR: ${adi(h, e)} Midas'ta göründü, bot sürüyor.`);
      delete e.gonderim;
    }
  }

  /** Listedeki durumlari isler: once alislar, sonra satislar. */
  #isle(h, o) {
    const t = this.simdi();
    const satir = new Map(o.liste.map((r) => [r.id, r]));
    for (const yon of ['A', 'S']) for (const e of this.gidenler(h)) {
      const r = e.yon === yon && e.id && satir.get(e.id);
      if (!r) continue;
      if (doldu(r)) { this.#dolum(h, e, e.kalan, r.fiyat, t); this.#sonDolum.set(h, t); }
      else if (iptalMi(r)) { e.bitti = true; this.#iptaller.set(h, [...(this.#iptaller.get(h) ?? []).slice(-5), { e, t }]); }
    }
  }

  #dolum(h, e, n, fiyat, t) {
    if (e.yon === 'A') this.motor.alindi(h, n, fiyat, t, e.oran);
    else this.motor.satildi(h, n, fiyat, t, e.acil ? e.neden : 'makas');
    e.dolan += n;
    if (!e.kalan) e.bitti = true;
  }

  /** Liste kismi dolumu yazmaz. Adet farki oturduysa once cizgisi kisalan emirlere, sonra yeni iptal edilenlere yazilir. */
  #kismi(h, o, t) {
    const s = this.motor.hal(h);
    const yaz = (e, n) => { const fark = o.adet - s.lot; if (n > 0 && (e.yon === 'A') === (fark > 0) && n <= Math.abs(fark) && n < e.kalan) this.#dolum(h, e, n, e.fiyat, t); };
    for (const e of this.gidenler(h)) yaz(e, e.kalan - Math.min(e.kalan, ...o.emirler.filter((c) => !stopMu(c) && yonu(c) === e.yon && ayni(c.fiyat, e.fiyat)).map((c) => c.lot)));
    for (const { e, t: iptalT } of (this.#iptaller.get(h) ?? []).toReversed()) if (t - iptalT < 300) yaz(e, Math.min(Math.abs(o.adet - s.lot), e.kalan - 1));
  }

  /** true: her emrin durumu biliniyor, yeni is yapilabilir. */
  #uzlas(h, o) {
    const t = this.simdi();
    const s = this.motor.hal(h);
    this.#bagla(h, o);
    for (const e of this.emirler(h)) if (!e.gonderildi && e.formda && !this.#form && t - e.formda > BEKLE) delete e.formda;
    const satir = new Map(o.liste.map((r) => [r.id, r]));
    const red = this.gidenler(h).find((e) => e.id && satir.has(e.id) && redMi(satir.get(e.id)));
    if (red) { red.bitti = true; this.#kes(`${adi(h, red)} emrini Midas kabul etmedi (${satir.get(red.id).durum}).`); return false; }
    this.#isle(h, o);
    let tamam = true;
    for (const e of this.gidenler(h)) {
      if (e.id && satir.has(e.id)) { delete e.kayipT; continue; }
      tamam = false;
      e.kayipT ??= e.id ? t : e.gondT;
      if (t - e.kayipT > BEKLE) { this.#kes(`${adi(h, e)} emri Midas'ta görünmüyor, reddedilmiş olabilir${e.cevap ? ` (${e.cevap})` : ''}.`); return false; }
    }
    const yabanci = o.liste.find((r) => canliMi(r) && !this.#idler.has(r.id));
    const fark = o.adet - s.lot;
    if (!yabanci && !fark) { this.#uyusmaz.delete(h); return tamam; }
    const elle = o.liste.find((r) => doldu(r) && !this.#idler.has(r.id) && r.t > this.acildi);
    const iz = `${fark} ${yabanci?.id} ${elle?.id}`; // fark degisiyorsa adet hala yetisiyordur: sure bastan sayilir
    const bas = this.#uyusmaz.get(h)?.iz === iz ? this.#uyusmaz.get(h).t : t;
    this.#uyusmaz.set(h, { iz, t: bas });
    if (elle && t - bas > BEKLE) { this.#kes(`${h}: Midas'ta botun yapmadığı bir ${elle.yon === 'A' ? 'alış' : 'satış'} var (${elle.lot} lot, ${fy(elle.fiyat)}).`); return false; }
    if (yabanci && t - bas > BEKLE) { this.#kes(`${h}: Midas'ta botun vermediği bir emir var (${yabanci.tip} ${yabanci.yon === 'A' ? 'alış' : 'satış'} ${yabanci.lot} lot, ${fy(yabanci.fiyat)}).`); return false; }
    // Dolumdan sonra adet listesi yetisene kadar fark olagandir: kismi dolum ancak ortalik durulunca aranir.
    if (!yabanci && t - bas > KISMI && t - (this.#sonDolum.get(h) ?? 0) > KISMI) { this.#kismi(h, o, t); if (o.adet === s.lot) { this.#uyusmaz.delete(h); return tamam; } }
    if (t - bas > GEC) { this.#kes(`${h}: Midas'ta ${o.adet} adet var, botun kaydında ${s.lot}.`); return false; }
    return tamam && !yabanci;
  }

  // --- Emirler ---

  /** Alis hala anlamli mi? Gonderme tusundan hemen once de sorulur. */
  #alisOlur(h, e) {
    const s = this.motor.hal(h);
    return this.acik && !e.iptalT && s.son && this.simdi() - s.sonT <= 5 && e.fiyat <= s.son.alis + 1e-9;
  }

  async #iptal(h, e, o) {
    const c = o.emirler.find((x) => !stopMu(x) && yonu(x) === e.yon && ayni(x.fiyat, e.fiyat) && x.lot <= e.lot);
    if (!e.id || !c) return; // cizgisi yok: liste birazdan gercegi gosterir
    let s;
    try { s = await this.ekran.iptal(h, c, true); } catch (x) {
      this.yaz(`Iptal denenemedi (${adi(h, e)}): ${x.message}`); // o an dolmus olabilir: sonraki okuma gosterir
      if (++this.#hata >= 3) this.#kes(`${adi(h, e)} iptal edilemiyor: ${x.message}.`);
      return;
    }
    this.#hata = 0;
    e.iptalGitti = this.simdi();
    e.iptalSayi = (e.iptalSayi ?? 0) + 1;
    this.yaz(`GERCEK IPTAL${s === 'gitti' ? '' : ' belirsiz'}: ${adi(h, e)}`);
  }

  async #gonder(h, e, o) {
    const s = this.motor.hal(h);
    if (e.yon === 'A') {
      if (!this.#alisOlur(h, e)) return;
      if (this.gonderilen >= this.ayar.gercek.gunlukEmir) return this.#uyar('Günlük emir sayısı sınırına ulaşıldı, yeni alış gönderilmiyor.');
      const yuk = (s.lot + this.emirler(h).filter((x) => x.yon === 'A' && x.gonderildi).reduce((t, x) => t + x.kalan, 0) + e.lot) * e.fiyat;
      if (yuk > this.ayar.gercek.hisseBasiTL * 1.02) { e.bitti = true; return; } // emirler konduktan sonra fiyat cikti: butce asilmaz
      if (o.adet > s.lot) return; // yazilmamis bir dolum olabilir: anlasilana kadar alinmaz
    } else if (this.gidenler(h).filter((x) => x.yon === 'S').reduce((t, x) => t + x.kalan, e.kalan) > o.adet) return; // Midas'ta bu kadar bos mal gorunmuyor; surerse #uzlas keser
    const istek = { hisse: h, lot: e.kalan, yon: e.yon === 'A' ? 'al' : 'sat', tip: 'limit', fiyat: e.fiyat };
    e.gonderim = 'gonderiliyor';
    if (!this.#yaz()) { delete e.gonderim; return; } // kayitsiz emir gonderilmez
    try { await this.ekran.hazirla(istek); } catch (x) {
      delete e.gonderim;
      this.yaz(`Form hazirlanamadi (${adi(h, e)}): ${x.message}`);
      if (e.yon === 'A') e.bitti = true;
      else if (/satılabilir/.test(x.message)) { // Midas'in adedi henuz yetismemis olabilir: 10 sn sonra, en cok 6 kez
        e.sonraT = this.simdi() + 10;
        e.ret = (e.ret ?? 0) + 1;
        if (e.ret < 6) return;
      }
      if (++this.#hata >= 3 || e.ret >= 6) this.#kes(`${adi(h, e)} verilemiyor: ${x.message}.`);
      return;
    }
    if (this.mod !== 'oto' || e.iptalT !== null || (e.yon === 'A' && !this.#alisOlur(h, e))) {
      delete e.gonderim;
      if (this.mod !== 'oto') e.bitti = true;
      return this.ekran.birak();
    }
    let r;
    try { r = await this.ekran.gonder(istek); } catch (x) { r = x.message; }
    const t = this.simdi();
    Object.assign(e, { gonderildi: true, gondT: t, aktifT: t });
    this.gonderilen++;
    if (r !== 'gitti') { // Midas'ta gorunuyor mu diye bakilir (#uzlas); gorunene kadar yeni emir yok
      Object.assign(e, { gonderim: 'belirsiz', cevap: r.replace(/^belirsiz(: )?/, '') });
      this.yaz(`GERCEK EMIR belirsiz: ${adi(h, e)} x${istek.lot} ${e.cevap}`);
      return;
    }
    delete e.gonderim;
    this.#hata = 0;
    this.yaz(`GERCEK EMIR: ${adi(h, e)} x${istek.lot}`);
  }

  async #formAc(id) {
    const [h, e] = this.hisseler.flatMap((x) => this.emirler(x).map((y) => [x, y])).find(([, y]) => y.no === id) ?? [];
    if (this.mod !== 'kart' || !e || e.gonderildi || e.iptalT !== null) throw new Error('Bu kart eskidi.');
    if (this.#form && await this.ekran.formAcik(this.#form.hisse)) await this.ekran.birak();
    await this.ekran.hazirla({ hisse: h, lot: e.kalan, yon: e.yon === 'A' ? 'al' : 'sat', tip: 'limit', fiyat: e.fiyat });
    e.formda = this.simdi();
    this.#form = { hisse: h, e, formda: e.formda };
  }

  // --- Dongu ---

  /** Saniyede bir cagrilir; onceki tur bitmeden yenisi baslamaz. */
  tur() { return this.#sirala(() => this.#tur()).catch((e) => this.yaz(`HATA: ${e.stack}`)); }

  async #toparla(t) {
    let kalan = 0;
    for (const h of this.hisseler) {
      try {
        const o = await this.#oku(h);
        const canli = new Set(o.liste.filter(canliMi).map((r) => r.id));
        const l = this.gidenler(h).filter((e) => e.yon === 'A' && canli.has(e.id));
        kalan += l.length;
        const c = l.length && o.emirler.find((x) => !stopMu(x) && !satisMi(x) && ayni(x.fiyat, l[0].fiyat) && x.lot <= l[0].lot);
        if (c) { await this.ekran.iptal(h, c, true); this.yaz(`GERCEK IPTAL: ${adi(h, l[0])}`); }
      } catch (e) { kalan++; this.yaz(`Alis iptal edilemedi (${h}): ${e.message}`); }
    }
    if (this.acik) return;
    if (!kalan) this.#mesaj("Botun bekleyen alışı kalmadı. Elindeki mal varsa Midas'tan sen yönet.");
    else if (t > this.toparlar) { this.#mesaj("Bekleyen alışların hepsi iptal edilemedi. Midas'tan sen iptal et."); this.alarm(); }
    else return;
    this.toparlar = 0;
    this.#yaz();
  }

  async #tur() {
    const t = this.simdi();
    const malVar = this.hisseler.some((h) => this.motor.hal(h).lot || this.gidenler(h).length);
    if (this.dikkat && malVar && t - this.#sonAlarm > 120) { this.#sonAlarm = t; this.alarm(); }
    if (this.toparlar) return this.#toparla(t);
    if (!this.acik && !this.cekiliyor) {
      if (t - this.#sonDurum < 10) return;
      this.#sonDurum = t;
      try { this.midas = await this.ekran.durum(); } catch (e) { this.midas = e.message; }
      return;
    }
    // Eski surum gonderdigi formu kapatamiyordu: yenilenene kadar tusa basilmaz, yenilenince kendisi surer.
    if (this.ekran.eski) {
      this.midas = 'eski';
      this.#uyar(ESKI);
      return;
    }
    if (this.dikkat === ESKI) this.dikkat = null;
    if (this.#form) {
      const f = this.#form;
      // Okumak acik formu kapatir: kullanici forma bakarken okunmaz; fiyat kactiysa form kapatilir.
      if (await this.ekran.formAcik(f.hisse).catch(() => false)) {
        if (f.e.iptalT === null && t - f.formda < 90) return;
        await this.ekran.birak();
      }
      this.#form = null;
      f.e.formda = this.simdi(); // gonderildiyse gorunmesi icin bir sure daha beklenir
    }
    for (const h of this.hisseler) {
      if (!this.acik && !this.cekiliyor) break;
      let o;
      try {
        o = await this.#oku(h);
        this.midas = 'hazir';
        this.#sonOku.set(h, this.simdi());
      } catch (e) {
        this.midas = e.message;
        if (!this.#sonOku.has(h)) this.#sonOku.set(h, t);
        if (this.simdi() - this.#sonOku.get(h) > 30 && this.mesgul(h)) this.#uyar(`Midas okunamıyor, emirler yönetilemiyor. ${e.message}`);
        continue;
      }
      if (this.dikkat?.includes('Midas okunamıyor')) this.dikkat = null;
      if (this.#uzlas(h, o)) await this.#eylem(h, o);
      const s = this.motor.hal(h);
      if (this.acik && s.lot && this.simdi() - s.sonT > 60) this.#uyar(`${h}: fiyat verisi kesik, elde ${s.lot} lot var ve stop izlenemiyor.`);
      else if (this.dikkat?.startsWith(`${h}: fiyat verisi kesik`)) this.dikkat = null;
    }
    const s = this.#supheli(); // form acik kaldigi icin Midas okunamiyorsa da sonsuza dek beklenmez
    if (s && this.acik && this.simdi() - s[1].gondT > BEKLE * 2) this.#kes(`${adi(...s)} gitmiş olabilir ama doğrulanamadı${s[1].cevap ? ` (${s[1].cevap})` : ''}.`);
    if (this.cekiliyor && !this.hisseler.some((h) => this.emirler(h).some((e) => e.yon === 'A'))) { this.cekiliyor = false; this.#mesaj('Bekleyen alışların hepsi iptal edildi.'); }
    if (this.mod === 'kart') {
      const iz = this.kartlar().map((k) => k.id).join();
      if (iz && iz !== this.#kartIzi) this.alarm();
      this.#kartIzi = iz;
    }
    this.#yaz();
  }

  /** Gittigi dogrulanmamis emir varken baska emir verilmez. */
  #supheli() { for (const h of this.hisseler) { const e = this.emirler(h).find((x) => x.gonderim === 'belirsiz'); if (e) return [h, e]; } return null; }

  async #eylem(h, o) {
    for (const e of this.emirler(h)) if (e.iptalT !== null && !e.gonderildi && !e.gonderim && !e.formda) e.bitti = true;
    const once = (l) => l.sort((a, b) => (a.yon === 'S' ? 0 : 1) - (b.yon === 'S' ? 0 : 1)); // satis her zaman once
    const cek = once(this.gidenler(h)).find((e) => e.iptalT !== null && (this.mod === 'oto' || e.yon === 'A') && (!e.iptalGitti || this.simdi() - e.iptalGitti > BEKLE));
    if (cek?.iptalSayi >= 4) return this.#kes(`${adi(h, cek)} iptal edildi ama Midas'ta hâlâ bekliyor.`);
    if (cek && (this.mod === 'oto' || this.cekiliyor)) return this.#iptal(h, cek, o);
    if (this.mod !== 'oto') return;
    const s = this.motor.hal(h);
    if (s.cikis?.deneme > 5) return this.#kes(`${h}: 5 kez denendi, satılamadı. Elde ${s.lot} lot var, STOP YOK.`);
    const e = once(this.emirler(h)).find((x) => !x.gonderildi && x.iptalT === null && !(x.sonraT > this.simdi()));
    if (e && !this.#supheli()) await this.#gonder(h, e, o);
  }

  /** Kart modunda kullanicinin yapacaklari. */
  kartlar() {
    if (this.mod !== 'kart') return [];
    return this.hisseler.flatMap((h) => this.emirler(h).flatMap((e) => {
      e.no ??= `${++this.#no}`;
      if (e.gonderildi) return e.iptalT !== null && !e.iptalGitti ? [{ id: `i${e.no}`, tur: 'iptal', hisse: h, yon: e.yon, lot: e.kalan, fiyat: e.fiyat }] : [];
      return e.iptalT !== null ? [] : [{ id: e.no, tur: e.yon === 'A' ? 'al' : 'sat', hisse: h, lot: e.kalan, fiyat: e.fiyat, neden: e.neden ?? null, form: Boolean(e.formda) }];
    }));
  }
}
