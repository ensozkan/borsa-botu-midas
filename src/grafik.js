// Terminal'in kendi grafiginden bugunun 5 dakikalik mumlarini alir: panel grafigi ve dusus kurali son bir saati bilsin.
// Mumlar yaklasik 15 dakika gecikmelidir; `v` lot degil TL'dir. Ekrandaki sayfayi degistirmez, tek istek harcar.

/** Sunucu yanitini mumlara cevirir. bas: gun basi (ms). Yalnizca o gunun mumlari: { t (gunun saniyesi), o, h, l, c, v }. */
export function mumlariAyikla(yanit, bas) {
  let d = JSON.parse(yanit);
  while (d && !d.t && d.data) d = d.data;
  if (!Array.isArray(d?.t)) return [];
  return d.t.map((t, i) => ({ t: t - bas / 1000, o: d.o[i], h: d.h[i], l: d.l[i], c: d.c[i], v: d.v[i] }))
    .filter((x) => x.t >= 0 && x.t < 86400 && [x.o, x.h, x.l, x.c].every((f) => f > 0)).sort((a, b) => a.t - b.t);
}

export async function mumOku(sekme, iste, hisse, bas) {
  let birak;
  let sayac;
  const gelen = new Promise((tamam, hata) => {
    sayac = setTimeout(() => hata(new Error('grafik yaniti gelmedi')), 8000);
    birak = sekme.dinle((m) => {
      const p = m.method === 'Network.webSocketFrameReceived' ? m.params.response.payloadData : '';
      if (p.slice(0, 200).includes('"chart_data"')) tamam(p);
    });
  });
  gelen.catch(() => {});
  try {
    await sekme.gonder('Network.enable');
    await sekme.calistir(({ iste, h }) => { window[iste](h); }, { iste, h: hisse });
    return mumlariAyikla(await gelen, bas);
  } finally {
    clearTimeout(sayac);
    birak();
    await sekme.gonder('Network.disable').catch(() => {});
  }
}
