// © İsmet Yüksel. Tüm hakları saklıdır.
// Silah, ekipman ve karakter tabloları.

export const TURLER = { tabanca: 'Tabancalar', hafif: 'Hafif makineliler', tufek: 'Piyade tüfekleri', nisanci: 'Keskin nişancı', pompa: 'Pompalılar', agir: 'Ağır silahlar' };
export const S = {};
// id, ad, tür, fiyat, hasar, zırh delme, atış/dk, şarjör, yedek, doldurma sn, hız (birim/sn), otomatik, sapma (mrad), hareket sapması (mrad), tepme (derece), menzil çarpanı (500 birimde), ek
const s = (id, ad, tur, fiyat, hasar, delme, rpm, sarj, yedek, doldur, hiz, oto, sap, har, tep, menzil, ek = {}) => { S[id] = { id, ad, tur, fiyat, hasar, delme, rpm, sarj, yedek, doldur, hiz, oto, sap, har, tep, menzil, sacma: 1, odul: 300, yakin: 0, ses: tur, ...ek }; };
s('PST_Glock17', 'Glock 17', 'tabanca', 200, 30, .47, 400, 17, 102, 2.2, 240, 0, 5, 14, .55, .85);
s('PST_USP45', 'USP .45', 'tabanca', 200, 35, .505, 352, 12, 24, 2.2, 240, 0, 3.6, 15, .7, .91, { susturucu: .55 });
s('PST_M1911A1', 'Colt M1911', 'tabanca', 250, 38, .50, 330, 7, 42, 2.1, 240, 0, 4, 16, .95, .88);
s('PST_MakarovPM', 'Makarov PM', 'tabanca', 150, 27, .42, 420, 8, 64, 1.9, 245, 0, 4.6, 12, .5, .82);
s('PST_Beretta92FS', 'Beretta 92FS', 'tabanca', 300, 34, .575, 420, 15, 90, 2.2, 240, 0, 4.4, 14, .6, .84);
s('PST_P226', 'SIG P226', 'tabanca', 300, 36, .61, 400, 13, 26, 2.2, 240, 0, 3.8, 14, .65, .9);
s('PST_CZ75', 'CZ 75', 'tabanca', 500, 31, .777, 600, 12, 24, 2.7, 240, 1, 5, 17, .85, .85, { odul: 100 });
s('PST_FiveSeven', 'Five-SeveN', 'tabanca', 500, 32, .911, 400, 20, 100, 2.2, 240, 0, 4.2, 13, .6, .81);
s('PST_DesertEagle', 'Desert Eagle', 'tabanca', 700, 53, .932, 267, 7, 35, 2.2, 230, 0, 3.4, 40, 2.4, .85);
s('PST_ColtPython', 'Colt Python .357', 'tabanca', 600, 86, .932, 120, 6, 12, 2.6, 220, 0, 2.6, 38, 2.8, .94);
s('SMG_MAC10', 'MAC-10', 'hafif', 1050, 29, .575, 800, 30, 100, 2.6, 240, 1, 8, 9, .72, .8, { odul: 600 });
s('SMG_UZI', 'UZI', 'hafif', 1150, 27, .6, 650, 32, 128, 2.6, 238, 1, 7, 9, .55, .83, { odul: 600 });
s('SMG_MP40', 'MP 40', 'hafif', 1100, 30, .55, 520, 32, 128, 2.7, 235, 1, 6, 9, .5, .85, { odul: 600 });
s('SMG_UMP45', 'UMP-45', 'hafif', 1200, 35, .65, 666, 25, 100, 3.5, 230, 1, 6.5, 11, .7, .75, { odul: 600 });
s('SMG_PP19_Bizon', 'PP-19 Bizon', 'hafif', 1400, 27, .575, 750, 64, 120, 2.4, 240, 1, 7.5, 9, .55, .8, { odul: 600 });
s('SMG_MP7A1', 'MP7', 'hafif', 1500, 29, .625, 750, 30, 120, 3.1, 220, 1, 5.6, 9, .55, .85, { odul: 600 });
s('SMG_MP5A3', 'MP5', 'hafif', 1500, 27, .625, 750, 30, 120, 3, 235, 1, 5.2, 8, .5, .85, { odul: 600 });
s('SMG_ThompsonM1A1', 'Thompson', 'hafif', 1450, 33, .55, 700, 30, 120, 3, 222, 1, 6.6, 12, .75, .8, { odul: 600 });
s('SMG_KrissVector', 'KRISS Vector', 'hafif', 1800, 28, .6, 1000, 25, 125, 2.5, 235, 1, 6, 9, .5, .78, { odul: 600 });
s('SMG_P90', 'P90', 'hafif', 2350, 26, .69, 857, 50, 100, 3.3, 230, 1, 6.6, 9, .5, .86, { odul: 300, bullpup: 1 });
s('AR_FAMAS_F1', 'FAMAS', 'tufek', 1950, 30, .70, 666, 25, 90, 3.3, 220, 1, 3.4, 21, .66, .96, { bullpup: 1 });
s('AR_Galil_ARM', 'Galil', 'tufek', 1800, 30, .775, 666, 35, 90, 3, 215, 1, 4.2, 23, .7, .98);
s('AR_AKS74U', 'AKS-74U', 'tufek', 1700, 31, .7, 700, 30, 90, 2.6, 225, 1, 5.2, 19, .75, .92);
s('AR_G36C', 'G36C', 'tufek', 2400, 31, .7, 750, 30, 90, 2.8, 222, 1, 3.8, 20, .68, .95);
s('AR_AK74M', 'AK-74M', 'tufek', 2500, 33, .74, 650, 30, 90, 2.5, 217, 1, 3.4, 22, .72, .97);
s('AR_AK47', 'AK-47', 'tufek', 2700, 36, .775, 600, 30, 90, 2.5, 215, 1, 3.2, 27, .95, .98);
s('AR_M16A2', 'M16A2', 'tufek', 2700, 34, .7, 700, 30, 90, 3.1, 220, 1, 2.4, 25, .72, .98);
s('AR_TAR21', 'Tavor TAR-21', 'tufek', 2800, 32, .7, 780, 30, 90, 2.9, 222, 1, 3.3, 20, .7, .96, { bullpup: 1 });
s('AR_M4A1', 'M4A1', 'tufek', 2900, 33, .7, 666, 30, 90, 3.1, 225, 1, 2.8, 24, .76, .97);
s('AR_HK416', 'HK416', 'tufek', 3000, 34, .72, 700, 30, 90, 3, 220, 1, 2.6, 24, .76, .97);
s('AR_AUG_A3', 'AUG A3', 'tufek', 3300, 28, .9, 600, 30, 90, 3.8, 220, 1, 2.6, 22, .7, .98, { zoom: [45], bullpup: 1 });
s('AR_FAL', 'FN FAL', 'tufek', 3100, 48, .85, 380, 20, 80, 2.9, 210, 0, 2, 27, 1.25, .98);
s('AR_G3A3', 'G3A3', 'tufek', 3100, 44, .82, 500, 20, 80, 3, 210, 1, 2.6, 28, 1.2, .98);
s('AR_SCAR_H', 'SCAR-H', 'tufek', 3200, 42, .825, 560, 20, 80, 3.1, 215, 1, 2.4, 26, 1.05, .98);
s('SNP_Kar98k', 'Kar98k', 'nisanci', 1500, 82, .85, 52, 5, 45, 3.2, 230, 0, 1.6, 60, 3, .98, { surgu: 1 });
s('SNP_M1Garand', 'M1 Garand', 'nisanci', 1900, 56, .82, 270, 8, 56, 2.4, 215, 0, 2, 40, 1.8, .98);
s('SNP_VSS', 'VSS Vintorez', 'nisanci', 2600, 44, .8, 520, 20, 60, 2.8, 215, 1, 2.2, 34, 1, .9, { zoom: [30], susturucu: .4 });
s('SNP_M24', 'M24', 'nisanci', 1700, 88, .85, 48, 10, 90, 3.7, 230, 0, .3, 70, 3, .98, { zoom: [40, 15], surgu: 1 });
s('SNP_AWM', 'AWM', 'nisanci', 4750, 115, .975, 41, 5, 30, 3.7, 200, 0, .2, 85, 4, .99, { zoom: [40, 10], surgu: 1, odul: 100 });
s('SNP_SVD', 'SVD Dragunov', 'nisanci', 4600, 78, .825, 240, 10, 40, 3.2, 210, 0, .4, 55, 1.9, .98, { zoom: [35, 14] });
s('SNP_BarrettM82A1', 'Barrett M82', 'nisanci', 5800, 160, 1, 75, 10, 20, 4.4, 180, 0, .5, 110, 5.5, .99, { zoom: [40, 10], odul: 100 });
s('SHG_DoubleBarrel', 'Çifte (kısa)', 'pompa', 1000, 30, .7, 220, 2, 32, 2.4, 230, 0, 34, 10, 3.4, .45, { sacma: 8, odul: 900 });
s('SHG_Remington870', 'Remington 870', 'pompa', 1050, 26, .5, 68, 8, 32, 3.8, 220, 0, 20, 10, 3, .7, { sacma: 9, odul: 900, surgu: 1 });
s('SHG_SPAS12', 'SPAS-12', 'pompa', 1500, 24, .6, 130, 8, 32, 4, 215, 0, 24, 10, 2.6, .7, { sacma: 8, odul: 900 });
s('SHG_BenelliM4', 'Benelli M4', 'pompa', 2000, 20, .8, 171, 7, 32, 3.8, 215, 0, 22, 9, 2.2, .7, { sacma: 6, odul: 900 });
s('LMG_M249', 'M249', 'agir', 5200, 32, .8, 750, 100, 200, 5.7, 195, 1, 5, 24, .6, .97);
s('LMG_PKM', 'PKM', 'agir', 4300, 38, .8, 650, 100, 200, 5.6, 185, 1, 5, 28, .8, .97);
s('LMG_M60', 'M60', 'agir', 3900, 39, .78, 550, 100, 200, 5.8, 180, 1, 5.4, 28, .85, .97);
s('LMG_MG42', 'MG 42', 'agir', 4800, 34, .78, 1100, 75, 225, 5.6, 170, 1, 7, 30, .62, .96);
s('LCH_RPG7', 'RPG-7', 'agir', 6000, 40, 1, 20, 1, 1, 3.6, 180, 0, 6, 40, 4, 1, { roket: 1, odul: 100 });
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
  if (w.zoom && !zoom && w.tur === 'nisanci') a += 38; if (!o.yer) a += w.sacma > 1 ? 12 : 75 + w.har; if (w.sacma === 1) a += Math.min(5, atis * .32) * (w.oto ? 1 : 1.6);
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
export const KARAKTER = {
  0: ['BOT04_DesertScout', 'BOT13_Raider', 'BOT03_Spetsnaz', 'BOT08_GhillieSniper', 'BOT11_Engineer', 'BOT06_Hazmat', 'BOT20_Scrapper', 'BOT24_Ember', 'BOT17_Reaper', 'BOT19_Viper', 'BOT25_Phantom', 'BOT07_Juggernaut'],
  1: ['BOT02_SWAT', 'BOT14_RiotGuard', 'BOT05_Arctic', 'BOT01_Ranger', 'BOT12_Marine', 'BOT15_Commando', 'BOT10_Medic', 'BOT09_NightStalker', 'BOT16_Sentinel', 'BOT22_Frostbyte', 'BOT23_Enforcer', 'BOT21_Praetorian', 'BOT18_Titan'],
};
export const HARITALAR = { 1: 'Çöl Pazarı', 2: 'Konteyner Limanı', 3: 'Dökümhane', 4: 'Kutup Üssü', 5: 'Neon Mahalle' };
export const TAKIM = ['Saldıran', 'Savunan'];
export const BOTAD = ['Kartal', 'Boran', 'Tolga', 'Yaman', 'Ceren', 'Doruk', 'Efe', 'Selin', 'Baran', 'Mert', 'Aslı', 'Poyraz', 'Kaan', 'Derya', 'Alp', 'Ekin', 'Toprak', 'Deniz'];
export const BOTSEVIYE = ['', 'Acemi', 'Çaylak', 'Kolay', 'Orta altı', 'Orta', 'İyi', 'Zor', 'Usta', 'Uzman', 'Efsane'];
