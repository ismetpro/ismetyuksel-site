// © İsmet Yüksel. Tüm hakları saklıdır.
// Silah, ekipman ve karakter tabloları.

export const TURLER = { tabanca: 'Tabancalar', hafif: 'Hafif makineliler', tufek: 'Piyade tüfekleri', nisanci: 'Nişancı tüfeği', pompa: 'Pompalı', agir: 'Ağır silah' };
export const S = {};
// id, ad, tür, fiyat, hasar, zırh delme, atış/dk, şarjör, yedek, doldurma sn, hız (birim/sn), otomatik, sapma (mrad), hareket sapması (mrad), tepme (derece), menzil çarpanı (500 birimde), ek
const s = (id, ad, tur, fiyat, hasar, delme, rpm, sarj, yedek, doldur, hiz, oto, sap, har, tep, menzil, ek = {}) => { S[id] = { id, ad, tur, fiyat, hasar, delme, rpm, sarj, yedek, doldur, hiz, oto, sap, har, tep, menzil, sacma: 1, odul: 300, yakin: 0, ses: tur, ...ek }; };
s('PST_MakarovPM', 'Makarov PM', 'tabanca', 200, 32, .48, 400, 8, 64, 2, 242, 0, 4.2, 13, .55, .85);
s('PST_HeavyRevolver', 'Ağır toplu', 'tabanca', 700, 78, .932, 150, 6, 18, 2.8, 222, 0, 2.6, 38, 2.6, .93, { tambur: 1 });
s('SMG_Hurda', 'Hurda SMG', 'hafif', 1050, 28, .575, 780, 32, 128, 2.6, 240, 1, 8, 9, .7, .8, { odul: 600 });
s('SMG_10mm', '10 mm Auto', 'hafif', 1250, 34, .64, 640, 25, 100, 2.9, 230, 1, 6.5, 11, .7, .78, { odul: 600 });
s('SMG_MP5A3', 'MP5', 'hafif', 1500, 27, .625, 750, 30, 120, 3, 235, 1, 5.2, 8, .5, .85, { odul: 600 });
s('SMG_MP7A1', 'MP7', 'hafif', 1550, 29, .625, 780, 30, 120, 3.1, 226, 1, 5.6, 9, .55, .85, { odul: 600 });
s('SMG_KrissVector', 'KRISS Vector', 'hafif', 1800, 28, .6, 1000, 25, 125, 2.5, 235, 1, 6, 9, .5, .78, { odul: 600 });
s('AR_ASVal', 'AS VAL', 'tufek', 2500, 32, .72, 800, 20, 80, 2.7, 224, 1, 3.6, 20, .7, .92, { susturucu: .4 });
s('AR_AK47', 'AK-47', 'tufek', 2700, 36, .775, 600, 30, 90, 2.5, 215, 1, 3.2, 27, .95, .98);
s('AR_M16A2', 'M16A2', 'tufek', 2700, 34, .7, 700, 30, 90, 3.1, 220, 1, 2.4, 25, .72, .98);
s('AR_SCAR_H', 'SCAR-H', 'tufek', 3200, 42, .825, 560, 20, 80, 3.1, 215, 1, 2.4, 26, 1.05, .98);
s('SNP_M14', 'M14', 'nisanci', 3500, 62, .85, 300, 20, 60, 3, 210, 0, 1.2, 38, 1.7, .98, { zoom: [42], demir: 1 });
s('SHG_Remington870', 'Remington 870', 'pompa', 1050, 26, .5, 68, 8, 32, 3.8, 220, 0, 20, 10, 3, .7, { sacma: 9, odul: 900, surgu: 1 });
s('LMG_DP28', 'DP-28', 'agir', 3600, 38, .78, 550, 47, 141, 4.6, 190, 1, 4.6, 27, .78, .97);
s('bicak', 'Bıçak', 'bicak', 0, 40, .85, 120, 0, 0, 0, 250, 1, 0, 0, 0, 1, { odul: 1500, yakin: 1.7 });

export const SIRA = Object.keys(S), NO = Object.fromEntries(SIRA.map((k, i) => [k, i]));
export const BOMBALAR = {
  he: { ad: 'El bombası', fiyat: 300, en: 1 }, fl: { ad: 'Flaş bombası', fiyat: 200, en: 2 }, sm: { ad: 'Sis bombası', fiyat: 300, en: 1 }, mo: { ad: 'Molotof', fiyat: 400, en: 1 },
};
export const ESYA = { yelek: { ad: 'Kevlar yelek', fiyat: 650 }, kask: { ad: 'Yelek + kask', fiyat: 1000 }, kit: { ad: 'İmha kiti', fiyat: 400 } };
export const slotu = id => id === 'bicak' ? 3 : S[id]?.tur === 'tabanca' ? 2 : 1;

// ---- geri tepme deseni: her atış için birikmiş (yaw, pitch) derece; aynı silahta hep aynı
const desenler = {};
export function desen(id) {
  if (desenler[id]) return desenler[id];
  const w = S[id], n = Math.max(1, w.sarj), r = [[0, 0]]; let t = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); const rs = () => ((t = (t * 1664525 + 1013904223) >>> 0) / 4294967296);
  const yon = rs() < .5 ? 1 : -1, p1 = rs() * .8, f = .75 + rs() * .3; let x = 0, y = 0;
  for (let i = 1; i < n; i++) {
    const k = i < 9 ? 1 : Math.max(0, 1 - (i - 9) / 5) * .8; y += w.tep * k * (i < 2 ? .55 : 1.05) * (.9 + rs() * .2);
    if (i > 3) x += w.tep * yon * .62 * Math.sin((i - 4) * .30 * f + p1) * (i < 9 ? .55 : 1);
    if (i > 12) y += w.tep * .12 * Math.sin(i * .7);
    r.push([x, y]);
  }
  return desenler[id] = r;
}
/** hız (m/sn), havada mı, eğik mi, atış sayısı, dürbün -> yarı açı (radyan) */
export function sapma(w, o, atis, zoom) {
  const v = Math.hypot(o.vx, o.vz) / (w.hiz * .0254), m = Math.max(0, Math.min(1, (v - .34) / .61)); let a = w.sap * (1 - .25 * o.egik) + w.har * Math.pow(m, .5) * (m > 0 ? 1 : 0);
  if (w.zoom && !zoom && w.tur === 'nisanci') a += w.demir ? 4 : 38; if (!o.yer) a += w.sacma > 1 ? 12 : 75 + w.har; if (w.sacma === 1) a += Math.min(5, atis * .32) * (w.oto ? 1 : 1.6);
  return a / 1000;
}
export const BOLGE = ['kafa', 'gogus', 'karin', 'kol', 'bacak'], CARPAN = { kafa: 4, gogus: 1, karin: 1.25, kol: 1, bacak: .75 };
/** [can, zırh] kaybı */
export function hasarHesapla(w, bolge, mesafe, zirh, kask, ek = 1) {
  let h = w.hasar * ek * Math.pow(w.menzil, mesafe / (500 * .0254)) * CARPAN[bolge]; if (w.sacma > 1 && bolge === 'kafa') h *= .6;
  const kor = zirh > 0 && bolge !== 'bacak' && (bolge !== 'kafa' || kask); let z = 0;
  if (kor) { const c = h * w.delme; z = (h - c) / 2; if (z > zirh) z = zirh; h = c; }
  return [Math.max(1, Math.floor(h)), Math.ceil(z)];
}

// ---- karakterler: saldıran / savunan ekipleri kolay ayrılsın diye iki ayrı grup
export const KARAKTER = { 0: ['ASK_Heavy', 'ASK_Navy'], 1: ['ASK_Swat'] };
export const HARITALAR = { 1: 'Çöl Pazarı', 2: 'Konteyner Limanı', 3: 'Dökümhane', 4: 'Kutup Üssü', 5: 'Neon Mahalle' };
export const TAKIM = ['Saldıran', 'Savunan'];
export const BOTAD = ['Kartal', 'Boran', 'Tolga', 'Yaman', 'Ceren', 'Doruk', 'Efe', 'Selin', 'Baran', 'Mert', 'Aslı', 'Poyraz', 'Kaan', 'Derya', 'Alp', 'Ekin', 'Toprak', 'Deniz'];
export const BOTSEVIYE = ['', 'Acemi', 'Çaylak', 'Kolay', 'Orta altı', 'Orta', 'İyi', 'Zor', 'Usta', 'Uzman', 'Efsane'];
