// Kor Obası: halklar, birimler, binalar. Kaynaklar: y yiyecek, o odun, a altın, t taş
export const KAY = ['y', 'o', 'a', 't'], KAYAD = { y: 'Yiyecek', o: 'Odun', a: 'Altın', t: 'Taş' };
export const HALK = {
  kor: { ad: 'Kor Obası', kisa: 'Göçebe akıncılar. Keçe otağlar, geyikli süvariler, sönmeyen kor.', bonus: 'Atlılar %8 hızlı ve %10 ucuz' },
  tas: { ad: 'Taşhan', kisa: 'Dağ ustaları. Kesme taş, demir ve ağır zırh.', bonus: 'Binalar %25 dayanıklı, altın ve taş %15 hızlı' },
  saz: { ad: 'Sazyurt', kisa: 'Bataklık halkı. Saz tonozlar, tunç ve uzun menzil.', bonus: 'Okçu menzili +1, yiyecek %15 hızlı' } };
export const HALKLAR = Object.keys(HALK);
export const RENK = [[.52, .02, .015], [.015, .1, .5], [.55, .3, .01], [.03, .3, .07]], RENKCSS = ['#d8402f', '#3f7be0', '#e3b12f', '#3fae57'], RENKAD = ['Kızıl', 'Mavi', 'Sarı', 'Yeşil'];
export const BTIP = ['isci', 'gozcuokcu', 'uzunyay', 'ciritci', 'ozelokcu', 'mizrakci', 'kilicli', 'baltaci', 'ozelpiyade', 'gozcuatli', 'mizrakatli', 'atliokcu', 'ozelatli'];
export const YTIP = ['sehir', 'ev', 'kamp', 'maden', 'tarla', 'kisla', 'okculuk', 'ahir', 'kule'];
const b = (ad, sinif, bina, cag, m, can, has, men, hiz, per, zirh, ur, bonus, bk, not) => ({ ad, sinif, bina, cag, m, can, has, men, hiz, per, zirh, ur, bonus, bk, not, gor: sinif == 'atli' ? 15 : men > 2 ? 13 : 11 });
export const BIRIM = {
  isci: b('İşçi', 'isci', 'sehir', 1, { y: 50 }, 50, 3, .9, 3.0, 1.5, 0, 14, {}, .5, 'Toplar, kurar, onarır.'),
  gozcuokcu: b('Gözcü Okçu', 'okcu', 'okculuk', 1, { y: 30, o: 35 }, 55, 6, 7, 3.7, 1.6, 0, 15, { piyade: 1 }, .15, 'Ucuz ve çevik.'),
  uzunyay: b('Uzun Yaylı', 'okcu', 'okculuk', 2, { y: 40, o: 55 }, 70, 8, 9.5, 3.0, 1.8, 0, 20, { piyade: 5 }, .15, 'Uzun menzil. Mızrakçıyı ezer.'),
  ciritci: b('Ciritçi', 'okcu', 'okculuk', 2, { y: 55, o: 35 }, 85, 8, 5.5, 3.5, 1.7, 1, 20, { okcu: 8 }, .2, 'Okçulara karşı.'),
  mizrakci: b('Mızrakçı', 'piyade', 'kisla', 1, { y: 50, o: 20 }, 95, 8, 1.5, 3.1, 1.6, 0, 15, { atli: 16 }, .7, 'Atlıları durdurur.'),
  kilicli: b('Kılıçlı', 'piyade', 'kisla', 2, { y: 65, a: 30 }, 145, 12, .9, 3.0, 1.35, 3, 21, {}, .9, 'Zırhlı ön saf.'),
  baltaci: b('Baltacı', 'piyade', 'kisla', 2, { y: 65, o: 35 }, 115, 13, .9, 3.3, 1.45, 1, 20, { piyade: 4 }, 2.2, 'Piyade ve bina kırar.'),
  gozcuatli: b('Gözcü Atlı', 'atli', 'ahir', 1, { y: 70 }, 95, 8, 1, 5.4, 1.5, 0, 16, { okcu: 5, isci: 3 }, .5, 'Hızlı keşif ve baskın.'),
  mizrakatli: b('Mızraklı Süvari', 'atli', 'ahir', 2, { y: 100, a: 60 }, 190, 16, 1.5, 4.8, 1.6, 3, 28, { okcu: 8 }, .8, 'Okçuları biçer.'),
  atliokcu: b('Atlı Okçu', 'atli', 'ahir', 2, { y: 80, a: 45 }, 115, 8, 6.5, 4.9, 1.7, 1, 26, { piyade: 2 }, .15, 'Vur ve kaç.') };
export const OZEL = {
  kor: { ozelokcu: b('Köz Okçusu', 'okcu', 'okculuk', 2, { y: 50, o: 40, a: 25 }, 80, 10, 8, 3.3, 1.8, 0, 23, { bina: 14, piyade: 2 }, 1, 'Közlü oklar binaları yakar.'), ozelpiyade: b('Ocak Bekçisi', 'piyade', 'kisla', 2, { y: 80, a: 40 }, 195, 13, 1.4, 2.9, 1.5, 4, 25, { atli: 9 }, .8, 'Kor kalkanlı ağır muhafız.'), ozelatli: b('Geyikli Akıncı', 'atli', 'ahir', 2, { y: 110, a: 45 }, 175, 14, 1, 5.7, 1.25, 1, 26, { isci: 6, okcu: 6 }, .8, 'En hızlı süvari.') },
  tas: { ozelokcu: b('Kaya Arbaletçisi', 'okcu', 'okculuk', 2, { y: 60, a: 45 }, 105, 19, 8, 2.7, 2.9, 3, 25, { atli: 9 }, .7, 'Yavaş, zırh delen taş atar.'), ozelpiyade: b('Balyozcu', 'piyade', 'kisla', 2, { y: 90, a: 45 }, 180, 22, 1.1, 2.7, 2.1, 4, 27, { bina: 12 }, 2.4, 'Kapı ve sur kırar.'), ozelatli: b('Zırhlı Boğa Süvarisi', 'atli', 'ahir', 2, { y: 130, a: 80 }, 290, 21, 1.4, 4.1, 1.9, 5, 32, { piyade: 4 }, 1.6, 'Durdurulması zor hücum.') },
  saz: { ozelokcu: b('Kamış Üfleyici', 'okcu', 'okculuk', 2, { y: 45, o: 35, a: 20 }, 72, 7, 8.5, 3.6, 1.15, 0, 21, { atli: 5 }, .1, 'Seri zehirli iğneler.'), ozelpiyade: b('Çift Oraklı', 'piyade', 'kisla', 2, { y: 70, a: 35 }, 135, 11, .9, 3.8, .8, 1, 22, { okcu: 4 }, .8, 'Hızlı ve ölümcül.'), ozelatli: b('Turna Mızraklısı', 'atli', 'ahir', 2, { y: 105, a: 55 }, 165, 18, 2.2, 5.1, 1.7, 1, 27, { atli: 9 }, .7, 'Atlı avcısı, uzun mızrak.') } };
const y = (ad, b, can, m, sure, cag, not, x = {}) => ({ ad, b, can, m, sure, cag, not, gor: 11, zirh: 2, ...x });
export const BINA = {
  sehir: y('Şehir Merkezi', 9, 2400, { o: 400, t: 300 }, 110, 2, 'İşçi doğurur, çağ atlatır, her kaynağı alır.', { al: 'yoat', nuf: 12, ok: { has: 12, men: 11, per: 1.4 }, gor: 16 }),
  ev: y('Ev', 4, 550, { o: 50 }, 16, 1, 'Nüfus sınırını 10 artırır.', { nuf: 10 }),
  kamp: y('Kaynak Kampı', 5, 500, { o: 60 }, 16, 1, 'Yiyecek ve odun bırakılır.', { al: 'yo' }),
  maden: y('Maden İstasyonu', 5, 500, { o: 60 }, 16, 1, 'Altın ve taş bırakılır.', { al: 'at' }),
  tarla: y('Tarla', 7, 200, { o: 60 }, 10, 1, 'Bir işçi sürekli yiyecek toplar.', { gec: 1 }),
  kisla: y('Kışla', 8, 1300, { o: 140 }, 28, 1, 'Piyade doğurur.'), okculuk: y('Okçuluk', 8, 1100, { o: 140 }, 28, 1, 'Okçu doğurur.'), ahir: y('Ahır', 8, 1100, { o: 150 }, 28, 1, 'Atlı doğurur.'),
  kule: y('Gözcü Kulesi', 3, 850, { o: 80, t: 100 }, 26, 1, 'Yaklaşan düşmana ok atar.', { ok: { has: 11, men: 11, per: 1.5 }, gor: 16 }) };
export const CAG = [null, { ad: 'I. Çağ' }, { ad: 'II. Çağ', m: { y: 400, a: 200 }, sure: 45 }, { ad: 'III. Çağ', m: { y: 900, a: 500 }, sure: 65 }];
export const KTIP = { agac: { k: 'o', mik: 110, b: 1 }, calimeyve: { k: 'y', mik: 200, b: 2 }, altin: { k: 'a', mik: 1800, b: 3 }, tas: { k: 't', mik: 1400, b: 3 }, kaya: { b: 2, mik: 0 } }, KTIPLER = Object.keys(KTIP);
export const ENNUF = 120, DT = .1;
const onb = {};
export function birim(h, t) { // halka göre sayılar
  const a = h + t; if (onb[a]) return onb[a]; const q = { ...(BIRIM[t] || OZEL[h][t]) };
  if (h == 'kor' && q.sinif == 'atli') { q.hiz *= 1.08; q.m = Object.fromEntries(Object.entries(q.m).map(([k, v]) => [k, Math.round(v * .9)])); }
  if (h == 'saz' && q.sinif == 'okcu') q.men += 1; return onb[a] = q;
}
export const binaCan = (h, t) => BINA[t].can * (h == 'tas' ? 1.25 : 1);
