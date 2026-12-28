// Kor Obası: halklar, birimler, binalar. Kaynaklar: y yiyecek, o odun, a altın, t taş
export const KAY = ['y', 'o', 'a', 't'], KAYAD = { y: 'Yiyecek', o: 'Odun', a: 'Altın', t: 'Taş' };
export const HALK = {
  kor: { ad: 'Kor Obası', kisa: 'Göçebe akıncılar. Keçe otağlar, geyikli süvariler, sönmeyen kor.', bonus: 'Atlılar %8 hızlı ve %10 ucuz' },
  tas: { ad: 'Taşhan', kisa: 'Dağ ustaları. Kesme taş, demir ve ağır zırh.', bonus: 'Binalar %25 dayanıklı, altın ve taş %20 hızlı' },
  saz: { ad: 'Sazyurt', kisa: 'Bataklık halkı. Saz tonozlar, tunç ve uzun menzil.', bonus: 'Okçu menzili +1, yiyecek %8 hızlı' } };
export const HALKLAR = Object.keys(HALK);
export const RENK = [[.52, .02, .015], [.015, .1, .5], [.55, .3, .01], [.03, .3, .07]], RENKCSS = ['#d8402f', '#3f7be0', '#e3b12f', '#3fae57'], RENKAD = ['Kızıl', 'Mavi', 'Sarı', 'Yeşil'];
export const BTIP = ['isci', 'gozcuokcu', 'uzunyay', 'ciritci', 'ozelokcu', 'mizrakci', 'kilicli', 'baltaci', 'ozelpiyade', 'gozcuatli', 'mizrakatli', 'atliokcu', 'ozelatli', 'sifaci', 'kocbasi', 'mancinik'];
export const YTIP = ['sehir', 'ev', 'kamp', 'maden', 'tarla', 'kisla', 'okculuk', 'ahir', 'kule', 'degirmen', 'pazar', 'demirhane', 'tapinak', 'akademi', 'atolye', 'kale', 'sur', 'kapi', 'anit'];
const b = (ad, sinif, bina, cag, m, can, has, men, hiz, per, zirh, ur, bonus, bk, not, x) => ({ ad, sinif, bina, cag, m, can, has, men, hiz, per, zirh, ur, bonus, bk, not, gor: sinif == 'atli' ? 15 : men > 2 ? 13 : 11, ...x });
export const BIRIM = {
  isci: b('İşçi', 'isci', 'sehir', 1, { y: 50 }, 50, 3, .9, 3.0, 1.5, 0, 20, {}, .5, 'Toplar, kurar, onarır.'),
  gozcuokcu: b('Gözcü Okçu', 'okcu', 'okculuk', 1, { y: 30, o: 35 }, 55, 6, 7, 3.7, 1.6, 0, 20, { piyade: 1 }, .15, 'Ucuz ve çevik.'),
  uzunyay: b('Uzun Yaylı', 'okcu', 'okculuk', 2, { y: 40, o: 55 }, 70, 8, 9.5, 3.0, 1.8, 0, 26, { piyade: 5 }, .15, 'Uzun menzil. Mızrakçıyı ezer.'),
  ciritci: b('Ciritçi', 'okcu', 'okculuk', 2, { y: 55, o: 35 }, 85, 8, 5.5, 3.5, 1.7, 1, 26, { okcu: 8 }, .2, 'Okçulara karşı.'),
  mizrakci: b('Mızrakçı', 'piyade', 'kisla', 1, { y: 50, o: 20 }, 95, 8, 1.5, 3.1, 1.6, 0, 20, { atli: 16 }, .7, 'Atlıları durdurur.'),
  kilicli: b('Kılıçlı', 'piyade', 'kisla', 2, { y: 65, a: 30 }, 145, 12, .9, 3.0, 1.35, 3, 27, {}, .9, 'Zırhlı ön saf.'),
  baltaci: b('Baltacı', 'piyade', 'kisla', 2, { y: 65, o: 35 }, 115, 13, .9, 3.3, 1.45, 1, 26, { piyade: 4 }, 2.2, 'Piyade ve bina kırar.'),
  gozcuatli: b('Gözcü Atlı', 'atli', 'ahir', 1, { y: 70 }, 95, 8, 1, 5.4, 1.5, 0, 21, { okcu: 5, isci: 3 }, .5, 'Hızlı keşif ve baskın.'),
  mizrakatli: b('Mızraklı Süvari', 'atli', 'ahir', 3, { y: 100, a: 60 }, 190, 16, 1.5, 4.8, 1.6, 3, 36, { okcu: 8 }, .8, 'Okçuları biçer.'),
  atliokcu: b('Atlı Okçu', 'atli', 'ahir', 2, { y: 80, a: 45 }, 115, 8, 6.5, 4.9, 1.7, 1, 34, { piyade: 2 }, .15, 'Vur ve kaç.'),
  sifaci: b('Şifacı', 'sifaci', 'tapinak', 2, { y: 70, a: 60 }, 70, 0, 7, 3.0, 1.6, 0, 30, {}, 0, 'Yakınındaki yaralıları iyileştirir.', { baris: 1 }),
  kocbasi: b('Koçbaşı', 'kusatma', 'atolye', 3, { o: 260, a: 60 }, 620, 55, .8, 1.9, 3, 8, 55, {}, 1, 'Kapı, sur ve kuleleri kırar. Oklar pek işlemez.', { yb: 1, gor: 11 }),
  mancinik: b('Mancınık', 'kusatma', 'atolye', 4, { o: 450, a: 300 }, 260, 95, 15, 1.7, 5.5, 1, 90, {}, 1, 'Şehir Merkezi ve kaleyi yıkabilen tek silah. Yanında asker ister.', { yb: 1, gor: 17 }) };
export const OZEL = {
  kor: { ozelokcu: b('Köz Okçusu', 'okcu', 'okculuk', 3, { y: 50, o: 40, a: 25 }, 80, 10, 8, 3.3, 1.8, 0, 30, { bina: 14, piyade: 2 }, 1, 'Közlü oklar binaları yakar.'), ozelpiyade: b('Ocak Bekçisi', 'piyade', 'kisla', 3, { y: 80, a: 40 }, 195, 13, 1.4, 2.9, 1.5, 4, 32, { atli: 9 }, .8, 'Kor kalkanlı ağır muhafız.'), ozelatli: b('Geyikli Akıncı', 'atli', 'ahir', 3, { y: 110, a: 45 }, 175, 14, 1, 5.7, 1.25, 1, 34, { isci: 6, okcu: 6 }, .8, 'En hızlı süvari.') },
  tas: { ozelokcu: b('Kaya Arbaletçisi', 'okcu', 'okculuk', 3, { y: 60, a: 45 }, 105, 19, 8, 2.7, 2.9, 3, 32, { atli: 9 }, .7, 'Yavaş, zırh delen taş atar.'), ozelpiyade: b('Balyozcu', 'piyade', 'kisla', 3, { y: 90, a: 45 }, 180, 22, 1.1, 2.7, 2.1, 4, 35, { bina: 12 }, 2.4, 'Kapı ve sur kırar.'), ozelatli: b('Zırhlı Boğa Süvarisi', 'atli', 'ahir', 3, { y: 130, a: 80 }, 290, 21, 1.4, 4.1, 1.9, 5, 42, { piyade: 4 }, 1.6, 'Durdurulması zor hücum.') },
  saz: { ozelokcu: b('Kamış Üfleyici', 'okcu', 'okculuk', 3, { y: 45, o: 35, a: 20 }, 72, 7, 8.5, 3.6, 1.15, 0, 27, { atli: 5 }, .1, 'Seri zehirli iğneler.'), ozelpiyade: b('Çift Oraklı', 'piyade', 'kisla', 3, { y: 70, a: 35 }, 135, 11, .9, 3.8, .8, 1, 29, { okcu: 4 }, .8, 'Hızlı ve ölümcül.'), ozelatli: b('Turna Mızraklısı', 'atli', 'ahir', 3, { y: 105, a: 55 }, 165, 18, 2.2, 5.1, 1.7, 1, 35, { atli: 9 }, .7, 'Atlı avcısı, uzun mızrak.') } };
const y = (ad, b, can, m, sure, cag, not, x = {}) => ({ ad, b, can, m, sure, cag, not, gor: 11, zirh: 2, ...x });
// sag: kuşatma silahı olmayanların verdiği hasar payı. ger: önce kurulması gereken binalar
export const BINA = {
  sehir: y('Şehir Merkezi', 9, 5500, { o: 500, t: 400 }, 200, 3, 'İşçi doğurur, çağ atlatır, her kaynağı alır. Çevresindeki askerlerin ve işçilerin %40 az hasar alır.', { al: 'yoat', nuf: 15, ok: { has: 15, men: 12, per: 1.4, n: 4 }, gor: 16, sag: .012, koc: .04 }),
  ev: y('Ev', 4, 700, { o: 60 }, 26, 1, 'Nüfus sınırını 10 artırır.', { nuf: 10 }),
  degirmen: y('Değirmen', 5, 750, { o: 80 }, 30, 1, 'Yiyecek bırakılır. Tarla verimi geliştirilir.', { al: 'y' }),
  kamp: y('Kaynak Kampı', 5, 650, { o: 70 }, 26, 1, 'Yiyecek ve odun bırakılır. Balta geliştirilir.', { al: 'yo' }),
  maden: y('Maden İstasyonu', 5, 650, { o: 70 }, 26, 1, 'Altın ve taş bırakılır. Kazma geliştirilir.', { al: 'at' }),
  tarla: y('Tarla', 7, 260, { o: 70 }, 18, 1, 'Bir işçi sürekli yiyecek toplar.', { gec: 1 }),
  pazar: y('Pazar', 7, 1300, { o: 200 }, 55, 2, 'Kaynak alınır, satılır. Düzenli altın getirir (en çok 3 pazar).'),
  kisla: y('Kışla', 8, 1800, { o: 160 }, 50, 1, 'Piyade doğurur.'), okculuk: y('Okçuluk', 8, 1600, { o: 160 }, 50, 1, 'Okçu doğurur.'), ahir: y('Ahır', 8, 1600, { o: 170 }, 50, 1, 'Atlı doğurur.'),
  demirhane: y('Demirhane', 6, 1500, { o: 180, t: 40 }, 55, 2, 'Silah ve zırh geliştirilir.'),
  tapinak: y('Tapınak', 7, 1700, { o: 180, t: 120 }, 70, 2, 'Şifacı yetişir. Çevresindeki yaralılar iyileşir.', { sifa: 14 }),
  akademi: y('Akademi', 8, 2000, { o: 280, t: 220 }, 90, 3, 'Büyük geliştirmeler yapılır.'),
  atolye: y('Kuşatma Atölyesi', 8, 1900, { o: 300, t: 100 }, 80, 3, 'Koçbaşı ve mancınık yapılır.'),
  kule: y('Gözcü Kulesi', 3, 1300, { o: 90, t: 120 }, 45, 1, 'Yaklaşan düşmana ok atar.', { ok: { has: 11, men: 11, per: 1.5, n: 1 }, gor: 16, sag: .3 }),
  kale: y('Kale', 10, 4800, { o: 300, t: 700 }, 170, 3, 'Güçlü savunma. Beş ok birden atar, nüfusu 20 artırır.', { nuf: 20, ok: { has: 14, men: 13, per: 1.5, n: 5 }, gor: 19, sag: .05, koc: .3 }),
  sur: y('Sur', 2, 1500, { t: 8 }, 9, 2, 'Sürükleyerek çizilir. Yalnız kuşatma silahları hızlı yıkar.', { sag: .12, gor: 5, duv: 1 }),
  kapi: y('Sur Kapısı', 4, 2200, { o: 40, t: 60 }, 30, 2, 'Yalnız sen ve takımın geçer. Surun üstüne de kurulur.', { sag: .15, gor: 9, duv: 1 }),
  anit: y('Büyük Anıt', 12, 6500, { y: 3000, o: 3000, a: 3000, t: 2000 }, 420, 4, 'Bitince herkes görür. 10 dakika ayakta kalırsa oyunu kazandırır.', { gor: 16, sag: .06, koc: .5 }) };
export const ASKERI = ['kisla', 'okculuk', 'ahir'], YASAM = ['sehir', 'kale', 'kisla', 'okculuk', 'ahir'], ANITSURE = 600;
export const CAG = [null, { ad: 'I. Çağ' }, { ad: 'II. Çağ', m: { y: 600, a: 250 }, sure: 210, ger: [ASKERI], gerad: 'Kışla, Okçuluk ya da Ahır', not: 'Pazar, Demirhane, Tapınak, surlar ve yeni birimler açılır.' }, { ad: 'III. Çağ', m: { y: 1400, a: 800 }, sure: 390, ger: [['demirhane'], ['pazar']], gerad: 'Demirhane ve Pazar', not: 'Halka özel birimler, Kale, Akademi, Kuşatma Atölyesi ve yeni şehir merkezi açılır. Askerler %15 güçlenir.' }, { ad: 'IV. Çağ', m: { y: 2600, a: 1800, t: 400 }, sure: 540, ger: [['akademi']], gerad: 'Akademi', not: 'Mancınık, son geliştirmeler ve Büyük Anıt açılır. Askerler yeniden %15 güçlenir.' }];
export const cagKat = c => [1, 1, 1, 1.15, 1.3][c];
const t = (ad, b, cag, m, sure, not, ger) => ({ ad, b, cag, m, sure, not, ger });
export const TEK = {
  silah1: t('Silah I', 'demirhane', 2, { y: 150, a: 120 }, 70, 'Bütün askerlerin hasarı %12 artar.'), silah2: t('Silah II', 'demirhane', 3, { y: 350, a: 280 }, 100, 'Hasar %12 daha artar.', 'silah1'), silah3: t('Silah III', 'demirhane', 4, { y: 700, a: 550 }, 140, 'Hasar %12 daha artar.', 'silah2'),
  zirh1: t('Zırh I', 'demirhane', 2, { y: 160, a: 100 }, 70, 'Bütün askerlerin zırhı 1 artar.'), zirh2: t('Zırh II', 'demirhane', 3, { y: 380, a: 260 }, 100, 'Zırh 1 daha artar.', 'zirh1'), zirh3: t('Zırh III', 'demirhane', 4, { y: 750, a: 500 }, 140, 'Zırh 1 daha artar.', 'zirh2'),
  saban1: t('Saban I', 'degirmen', 1, { o: 120, a: 40 }, 50, 'Yiyecek toplama %15 hızlanır.'), saban2: t('Saban II', 'degirmen', 2, { o: 300, a: 120 }, 80, 'Yiyecek toplama %15 daha hızlanır.', 'saban1'), saban3: t('Saban III', 'degirmen', 3, { o: 600, a: 300 }, 110, 'Yiyecek toplama %15 daha hızlanır.', 'saban2'),
  balta1: t('Balta I', 'kamp', 1, { y: 120, a: 40 }, 50, 'Odun toplama %15 hızlanır.'), balta2: t('Balta II', 'kamp', 2, { y: 300, a: 120 }, 80, 'Odun toplama %15 daha hızlanır.', 'balta1'), balta3: t('Balta III', 'kamp', 3, { y: 600, a: 300 }, 110, 'Odun toplama %15 daha hızlanır.', 'balta2'),
  kazma1: t('Kazma I', 'maden', 1, { y: 120, o: 80 }, 50, 'Altın ve taş toplama %15 hızlanır.'), kazma2: t('Kazma II', 'maden', 2, { y: 300, o: 200 }, 80, 'Altın ve taş %15 daha hızlanır.', 'kazma1'), kazma3: t('Kazma III', 'maden', 3, { y: 600, o: 450 }, 110, 'Altın ve taş %15 daha hızlanır.', 'kazma2'),
  sepet: t('Büyük Sepet', 'sehir', 2, { y: 250, o: 200 }, 80, 'İşçiler 5 birim fazla taşır ve %8 hızlı yürür.'), ticaret: t('Büyük Ticaret', 'pazar', 3, { o: 400, a: 250 }, 90, 'Pazar geliri iki katına çıkar, alım satım ucuzlar.'),
  talim: t('Talim', 'kisla', 3, { y: 400, a: 250 }, 100, 'Piyadenin canı %15 artar.'), menzil: t('Uzun Menzil', 'okculuk', 3, { o: 400, a: 250 }, 100, 'Okçu menzili 1 artar.'), nal: t('Demir Nal', 'ahir', 3, { y: 400, a: 250 }, 100, 'Atlılar %8 hızlanır.'),
  hekim: t('Hekimlik', 'tapinak', 3, { y: 350, a: 300 }, 100, 'Şifa iki katına çıkar.'), nisan: t('Nişancı Kuleler', 'kule', 2, { o: 200, t: 150 }, 80, 'Kule, kale ve şehir okları %30 güçlenir.'),
  duvar: t('Duvar Ustalığı', 'akademi', 3, { o: 500, t: 400 }, 120, 'Bütün binaların canı %30 artar.'), nufus: t('Kalabalık Oba', 'akademi', 3, { y: 700, o: 500 }, 120, 'İşçiler ve askerler %15 hızlı yetişir.'), muhendis: t('Mühendislik', 'akademi', 4, { o: 900, a: 700 }, 150, 'Kuşatma silahlarının hasarı %25 artar.') };
export const TEKL = Object.keys(TEK), TEM = { y: 100, o: 100, t: 120 };
export const KTIP = { agac: { k: 'o', mik: 200, b: 1 }, calimeyve: { k: 'y', mik: 320, b: 2 }, altin: { k: 'a', mik: 5200, b: 3 }, tas: { k: 't', mik: 3800, b: 3 }, kaya: { b: 2, mik: 0 } }, KTIPLER = Object.keys(KTIP);
export const ENNUF = 150, DT = .1;
export const yasla = (q, b) => b == 2 ? 2 * Math.round(q / 2) : b == 4 ? 2 * Math.floor(q / 2) + 1 : b % 2 ? Math.floor(q) + .5 : Math.round(q);
const onb = {};
export function birim(h, t) { // halka göre sayılar
  const a = h + t; if (onb[a]) return onb[a]; const q = { ...(BIRIM[t] || OZEL[h][t]) };
  if (h == 'kor' && q.sinif == 'atli') { q.hiz *= 1.08; q.m = Object.fromEntries(Object.entries(q.m).map(([k, v]) => [k, Math.round(v * .9)])); }
  if (h == 'saz' && q.sinif == 'okcu') q.men += 1; return onb[a] = q;
}
export const binaCan = (h, t) => BINA[t].can * (h == 'tas' ? 1.25 : 1);
