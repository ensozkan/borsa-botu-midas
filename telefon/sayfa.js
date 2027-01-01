// panel.html -> telefondaki sayfa. Veri ve komutlar sunucu yerine sifreli kanaldan gecer; yalnizca bilgisayarda yapilan kurulum ve eslesme cikar.
const BAS = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src wss://broker.emqx.io:8084 wss://broker.hivemq.com:8884">
<style>#kurulum,[data-s=uzak]{display:none!important}body.eslesmedi main>:not(header,#esles),body.eslesmedi #saat{display:none!important}
main{padding-bottom:28px}#esles{order:-2}#esles form{display:flex;flex-wrap:wrap;gap:12px;margin:14px 0 10px}#esles input{flex:1 1 220px;min-width:0;height:48px;font-size:17px;color:var(--y);background:var(--z);border:0;border-radius:10px;padding:0 14px}#eslesDugme{background:#8fcdf5;color:#06202f;box-shadow:0 4px 0 #4f92bd}#eslesSil{justify-self:center;background:none;box-shadow:none;color:var(--s)}</style>
<script>window.uzakVeri=null;window.fetch=async(y,o)=>{if(String(y).startsWith('/komut')){if(!window.uzakKomut)throw new Error('Bilgisayara bağlı değil.');const h=await window.uzakKomut(JSON.parse(o.body));return{ok:!h,text:async()=>h}}while(!window.uzakVeri&&performance.now()<10000)await new Promise((r)=>setTimeout(r,100));const u=window.uzakVeri;if(!String(y).startsWith('/veri')||!u||Date.now()-u.t>15000)throw new Error('Bilgisayara ulaşılamıyor.');return{ok:true,json:async()=>structuredClone(u.v)}}</script>
`;
const ESLES = `<section id="esles" hidden><h2>Bilgisayarla eşleş</h2><form id="eslesForm"><input id="eslesSifre" type="text" aria-label="Eşleşme şifresi" placeholder="Eşleşme şifresi" minlength="8" maxlength="100" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" required><button id="eslesDugme">Eşleş</button></form><div class="s" id="eslesNot" role="status"></div><div class="s">Bilgisayardaki panelde Ayarlar > Telefon kısmına yazdığın şifrenin aynısı.</div></section>`;

function tek(s, a, b) {
  if (s.split(a).length !== 2) throw new Error(`panel.html degismis, bulunamadi: ${a}`);
  return s.replace(a, () => b);
}

export function telefonSayfasi(panel) {
  let s = tek(panel, '</title>\n', `</title>\n${BAS}`);
  s = tek(s, '</header>\n', `</header>\n${ESLES}\n`);
  s = tek(s, '</section></main>', '</section><button id="eslesSil">Eşleşmeyi kaldır</button></main>');
  return tek(s, '</script></html>', '</script><script type="module" src="uzak.js"></script></html>');
}
