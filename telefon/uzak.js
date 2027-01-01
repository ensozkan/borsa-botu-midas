// Telefondaki uygulamanin ek sayfa kodu. Panelin kendisi piyasa-yapici/panel.html'dir; burada yalnizca veri ve komut yolu ile eslesme ekrani degisir.
import { ADRESLER, Mqtt } from './mqtt.js';
import { ac, anahtarlar, b64, kokUret, muhurle } from './sifre.js';

const KAYIT = 'eslesme';
const $ = (s) => document.querySelector(s);
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
let hat = null; // { kapat(), ilk: Promise }

/** Iki aktarma sunucusuna da sorar; hangisi calisiyorsa veri oradan gelir. */
async function baglan(kok) {
  const a = await anahtarlar(kok);
  const n = b64(crypto.getRandomValues(new Uint8Array(12)));
  let sira = 0;
  let geldi;
  const ilk = new Promise((r) => { geldi = r; });
  const cevaplar = new Map(); // komut no -> sonucu bekleyen
  let komutNo = Date.now();
  const sor = async (h) => { if (h.bagli && !document.hidden) h.yayinla(`${a.kanal}/t`, await muhurle(a.tel, { n })); };
  const hatlar = ADRESLER.map((adres) => {
    const h = new Mqtt(adres, { konu: `${a.kanal}/p`, durum: () => sor(h), mesaj: async (d) => {
      let x;
      try { x = await ac(a.pc, d); } catch { return; }
      if (!x.n.includes(n)) return;
      if (x.k) return cevaplar.get(x.k)?.(x.hata);
      if (x.s <= sira) return; // eski kayit ya da ayni verinin otekinden gelen kopyasi
      sira = x.s;
      window.uzakVeri = { t: Date.now(), v: x.v };
      geldi();
    } });
    return h;
  });
  const hepsi = () => hatlar.forEach(sor);
  /** Donus: null oldu, metin hata. Cevap gelmezse ayni numarayla yeniden yollar; bilgisayar bir numarayi bir kez uygular. Yeni komut, bekleyen eskisini birakir. */
  async function komut(g) {
    if (!window.uzakVeri || Date.now() - window.uzakVeri.t > 15000) return 'Bilgisayara ulaşılamıyor, komut gönderilmedi.';
    for (const b of cevaplar.values()) b('Yeni komut verildi, bunun sonucu beklenmedi.');
    const i = komutNo = Math.max(Date.now(), komutNo + 1);
    const d = await muhurle(a.tel, { n, k: { i, s: sira, g } });
    return new Promise((bitti) => {
      const yolla = () => hatlar.forEach((h) => h.yayinla(`${a.kanal}/t`, d));
      const tekrar = setInterval(yolla, 3000);
      const son = setTimeout(() => cevaplar.get(i)?.('Bilgisayardan cevap gelmedi. Komut uygulanmış da olabilir, ekrandaki duruma bak.'), 20000);
      cevaplar.set(i, (h) => { clearInterval(tekrar); clearTimeout(son); cevaplar.delete(i); bitti(h); });
      yolla();
    });
  }
  window.uzakKomut = komut;
  const nabiz = setInterval(hepsi, 10000);
  const gorunur = () => { if (!document.hidden) { hatlar.forEach((h) => h.uyan()); hepsi(); } };
  document.addEventListener('visibilitychange', gorunur);
  return { ilk, kapat() { clearInterval(nabiz); if (window.uzakKomut === komut) window.uzakKomut = null; document.removeEventListener('visibilitychange', gorunur); hatlar.forEach((h) => h.kapat()); } };
}

function ekran(acik) {
  $('#esles').hidden = !acik;
  document.body.classList.toggle('eslesmedi', acik);
}

$('#eslesForm').onsubmit = async (e) => {
  e.preventDefault();
  const d = $('#eslesDugme');
  const not = $('#eslesNot');
  d.disabled = true;
  not.className = 's';
  not.textContent = 'Bilgisayar aranıyor.';
  let y;
  try {
    const kok = await kokUret($('#eslesSifre').value);
    y = await baglan(kok);
    if (!await Promise.race([y.ilk.then(() => true), bekle(20000)])) throw new Error('Bilgisayar bulunamadı. Şifre panele yazdığınla aynı mı, bot açık mı, ikisinde de internet var mı?');
    localStorage.setItem(KAYIT, kok);
    hat = y;
    $('#eslesSifre').value = '';
    not.textContent = '';
    ekran(false);
  } catch (h) {
    y?.kapat();
    not.className = 'ek';
    not.textContent = h.message;
  } finally { d.disabled = false; }
};

$('#eslesSil').onclick = () => {
  if (!confirm('Bu telefondaki eşleşme kaldırılsın mı? Yeniden izlemek için şifreyi tekrar yazman gerekir.')) return;
  localStorage.removeItem(KAYIT);
  hat?.kapat();
  hat = null;
  window.uzakVeri = null;
  ekran(true);
};

const kok = localStorage.getItem(KAYIT);
ekran(!kok);
if (kok) try { hat = await baglan(kok); } catch { localStorage.removeItem(KAYIT); ekran(true); }
