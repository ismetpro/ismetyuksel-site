// © İsmet Yüksel. Tüm hakları saklıdır.
// Sayfanın akışı: lobi listesi, lobi, yükleme, maç. Lobi sahibinin cihazında maç da burada döner.

import { Oda, Liste, ACIK, yeniKod, temizAd, temizKod } from './oda.js';
import { HARITALAR, BOTSEVIYE } from './silahlar.js';
import { DOKUN, tamEkran, tamEkranBirak, uyanik } from './dokunma.js?v=6';

const $ = i => document.getElementById(i), el = (t, c, m) => { const e = document.createElement(t); if (c) e.className = c; if (m !== undefined) e.textContent = m; return e; };
const oku = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) ?? v; } catch { return v; } }, yaz = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* depolama kapalı */ } };
const bekle = ms => new Promise(r => setTimeout(r, ms)), HEDEF = { 4: '4 tur', 7: '7 tur', 10: '10 tur', 13: '13 tur' }, RENK = ['#c6ff2e', '#ffffff', '#38e8ff', '#ff4fd8', '#ffd21f'];
/** dokunmatik ayarlardan önce kaydedilmiş telefonlarda grafik yeniden düşükten başlar */
const eskiAyar = () => { const a = oku('cs-ayar', {}); if (DOKUN && a.dokHassas === undefined) delete a.kalite; return a; };
const ayar = Object.assign({ hassas: 1.6, ses: .7, kalite: DOKUN ? 'dusuk' : 'orta', dinamik: true, renk: RENK[0], dokHassas: 1, yardim: true }, eskiAyar(), { fov: DOKUN ? 64 : 74 });
const ILK = +Object.keys(HARITALAR)[0], secim = Object.assign({ harita: ILK, seviye: 5, hedef: 7 }, oku('cs-lobi', {})); if (!HARITALAR[secim.harita]) secim.harita = ILK;
const EKRAN = ['ana', 'lobi', 'yukle', 'oyun'];
let liste = null, oda = null, lobi = null, yedek = null, oyun = null, hud = null, gorsel = null, sunucu = null, gecis = 0, nesil = 0, G = null; const dunyalar = {};

const ekran = ad => { for (const e of EKRAN) $('e-' + e).hidden = e !== ad; ekran.su = ad; };
const uyar = m => { $('a-uyari').textContent = m || ''; $('a-uyari').hidden = !m; };
const adim = () => temizAd($('a-ad').value) || 'Oyuncu';
const istK = () => 'cs-ist-misafir';

$('a-ad').onchange = () => { const a = adim(); $('a-ad').value = a; yaz('cs-ad', a); };

// ================================================================ lobi listesi
function ana(not) {
  if (!$('a-ad').value) $('a-ad').value = temizAd(oku('cs-ad', '') || 'Oyuncu ' + (100 + Math.floor(Math.random() * 900)));
  const i = oku(istK(), null); $('a-ist').textContent = i ? `${i.mac} maç, ${i.gal} galibiyet, ${i.k} leş, ${i.ol} ölüm` : ''; uyar(not); ekran('ana'); listeCiz(null); listeKapat(); liste = new Liste(listeCiz);
  const k = temizKod(new URLSearchParams(location.hash.slice(1)).get('oda')); if (k) { history.replaceState(null, '', location.pathname); $('a-kod').value = k; katil(k); }
}
function listeKapat(haric) { liste?.kapat(haric); liste = null; }
function listeCiz(l) {
  const u = $('a-liste'); u.replaceChildren(); if (!l?.length) { u.append(el('li', 'bos', !l ? 'Lobiler aranıyor…' : liste?.hata ? 'Lobi listesine ulaşılamadı. Botlarla oynayabilirsin.' : 'Şu an açık lobi yok. İlkini sen kur.')); return; }
  for (const b of l.sort((a, c) => a.kod.localeCompare(c.kod))) { const h = HARITALAR[b.harita] ? b.harita : ILK, li = el('li'), d = el('button'), im = el('img'); d.type = 'button'; im.src = `veri/harita/${h}.webp`; im.alt = ''; const kisi = Math.max(1, Math.min(6, b.kisi | 0)); d.append(im, el('strong', '', `${temizAd(b.ad) || 'Oyuncu'} lobisi`), el('b', '', `${kisi}/6`), el('span', '', `${HARITALAR[h]}, bot seviyesi ${b.sv | 0}${b.faz === 'oyun' ? ', maç sürüyor' : ''}`)); d.disabled = kisi >= 6; d.onclick = () => katil(b.kod, b.hat); li.append(d); u.append(li); }
}
$('a-kodla').onsubmit = e => { e.preventDefault(); const k = temizKod($('a-kod').value); if (k.length < 4) { uyar('Lobi kodunu yaz.'); $('a-kod').focus(); return; } katil(k); };
$('a-kur').onclick = () => kur(false); $('a-tek').onclick = () => kur(true);
let istek = 0;   // bağlantı beklenirken botlarla oyna seçilebilir; eskiyen istek bırakılır
const mesgul = v => { $('a-kur').disabled = v; for (const b of $('a-liste').querySelectorAll('button')) b.disabled = v; $('a-kodla').querySelector('button').disabled = v; };

// ================================================================ lobi
const bilgi = () => ({ ad: lobi.o.find(o => o.no === lobi.sahip)?.ad, harita: lobi.harita, sv: lobi.seviye, faz: lobi.faz, kisi: 1 + (oda?.hatlar?.size || 0) });
const benNo = () => oda.sahip ? lobi.sahip : oda.no;
class TekOda { constructor() { this.sahip = true; this.no = 'ben'; this.kod = ''; this.hatlar = new Map(); this.tek = true; } yolla() { } yay() { } duyur() { } at() { } kapat() { this.kapali = true; } }

async function kur(tek, acik = true) {
  const benim = ++istek; mesgul(true); uyar(''); const ad = adim(); $('a-ad').onchange(); let o = null;
  if (tek) o = new TekOda(); else try { for (const k of acik ? ACIK : [yeniKod(), yeniKod()]) if ((o = await Oda.kur(k, bilgi))) break; if (!o && acik) for (let i = 0; i < 2 && !o; i++) { acik = false; o = await Oda.kur(yeniKod(), bilgi); } } catch { /* aşağıda söylenir */ }
  if (benim !== istek) { o?.kapat(); return; } mesgul(false); if (!o) { uyar('Lobi açılamadı. Bulunduğun ağ çevrim içi lobileri engelliyor olabilir. Botlarla oynayabilirsin.'); return; }
  listeKapat(); oda = o; nesil = 0; yedek = null; lobi = { t: 'lobi', kod: o.kod, acik: !tek && acik, tek, sahip: 0, ...secim, faz: 'lobi', o: [{ no: 0, ad, ekip: 0 }] }; sahipBagla(); lobiGoster();
}
function sahipBagla() {
  oda.bilgi = bilgi; oda.mesaj = sahipMesaj;
  oda.geldi = (no, ad) => { let k = lobi.o.find(o => o.no === no); if (!k) { if (lobi.o.length >= 6) { const i = lobi.o.findIndex(o => o.no !== lobi.sahip && !oda.hatlar.has(o.no)); if (i >= 0) lobi.o.splice(i, 1); } const n = e => lobi.o.filter(o => o.ekip === e).length; k = { no, ad, ekip: n(0) <= n(1) ? 0 : 1 }; lobi.o.push(k); soyle(`${ad} katıldı`); } if (yedek) oda.yolla(no, { t: 'yedek', k: yedek }); duyur(); };
  oda.gitti = no => { const k = lobi.o.find(o => o.no === no); lobi.o = lobi.o.filter(o => o.no !== no); sunucu?.git(no); if (k) soyle(`${k.ad} ayrıldı`); duyur(); };
}
function konukBagla() { oda.koptu = devral; oda.dinle((_, m) => konukMesaj(m)); }
function duyur() { if (!oda?.sahip) return; oda.yay(lobi); oda.duyur(); lobiCiz(); }
const soyle = (m, ad) => { const n = { t: 'sohbet', m, ad }; oda.yay(n); sohbetYaz(n); };
function sohbetYaz({ m, ad }) { m = String(m).slice(0, 120); ad = ad && temizAd(ad); if (oyun) hud.akis(m, ad); const li = el('li'); if (ad) li.append(el('b', '', ad + ': ')); li.append(m); $('l-sohbet').append(li); while ($('l-sohbet').children.length > 40) $('l-sohbet').firstChild.remove(); $('l-sohbet').scrollTop = 1e6; }
function sahipMesaj(no, m) {
  const k = lobi.o.find(o => o.no === no); if (!k) return;
  if (m.t === 'sohbet') { const s = simdi(); if (s - (k.sT || 0) < .4 || typeof m.m !== 'string') return; Object.defineProperty(k, 'sT', { value: s, writable: true, configurable: true, enumerable: false }); soyle(m.m.slice(0, 120), k.ad); }
  else if (m.t === 'ekip') ekipDegis(k, m.e ? 1 : 0); else if (m.t === 'cikti') oda.hatlar?.get(no)?.kapat(); else sunucu?.al(no === lobi.sahip ? 'ben' : no, m);
}
const simdi = () => performance.now() / 1000;
function ekipDegis(k, e) { if (lobi.faz !== 'lobi' || k.ekip === e || lobi.o.filter(o => o.ekip === e).length >= 3) return; k.ekip = e; duyur(); }
function konukMesaj(m) {
  if (m.t === 'lobi') { if (!Array.isArray(m.o) || !HARITALAR[m.harita]) return; const once = lobi?.faz; lobi = m; for (const o of lobi.o) o.ad = temizAd(o.ad); if (lobi.faz === 'oyun' && !G) macaGir(); else if (lobi.faz === 'lobi' && (once === 'oyun' || ekran.su !== 'lobi')) { macKapat(); lobiGoster(); } else lobiCiz(); }
  else if (m.t === 'yedek') yedek = m.k; else if (m.t === 'sohbet') sohbetYaz(m); else if (m.t === 'atildin') ayril('Lobi sahibi seni lobiden çıkardı.'); else oyun?.gelen(m);
}
/** sunucuya (kendimiz ya da lobi sahibi) */
const gonder = (m, hizli) => { if (!oda) return; if (oda.sahip) sahipMesaj(lobi.sahip, m); else oda.yolla('ben', m, hizli); };

async function katil(kod, hat) {
  const benim = ++istek; mesgul(true); uyar(''); $('a-ad').onchange(); let r; try { r = await Oda.gir(kod, adim(), undefined, hat); } catch { r = 'engel'; } if (benim !== istek) { if (typeof r !== 'string') r.kapat(); return; } mesgul(false);
  if (typeof r === 'string') { uyar({ yok: 'Bu kodla açık bir lobi bulunamadı.', dolu: 'Lobi dolu.', engel: 'Bağlantı kurulamadı. Ağlardan biri doğrudan bağlantıyı engelliyor olabilir. Botlarla oynayabilirsin.' }[r]); return; }
  listeKapat(hat); oda = r; nesil = 0; yedek = null; lobi = null; konukBagla();
}
function ayril(not) { macKapat(); const o = oda; oda = null; lobi = null; yedek = null; nesil = -1; o?.kapat(); $('l-sohbet').replaceChildren(); ana(not); }
$('l-ayril').onclick = () => ayril();

/** lobi sahibinin bağlantısı koptu: sıradaki oyuncu lobiyi devralır, ötekiler ona bağlanır */
async function devral() {
  const L = lobi, no = oda.no, oyundaydi = L?.faz === 'oyun', y = yedek; macKapat(); if (!L) return ayril('Lobiye bağlantı koptu.'); const ad = L.o.find(o => o.no === no)?.ad || adim(), g = L.nesil = (L.nesil || 0) + 1, benim = nesil = Math.random();
  yukleGoster(L.harita, 'Lobi sahibi ayrıldı, lobi devrediliyor…'); const sira = L.o.filter(o => o.no !== L.sahip).sort((a, b) => a.no - b.no);
  for (const s of sira) {
    const id = `${L.kod}-${g}-${s.no}`;
    if (s.no === no) { let o = null; for (let i = 0; i < 3 && !o; i++) { try { o = await Oda.kur(id, bilgi); } catch { await bekle(1500); } if (nesil !== benim) { o?.kapat(); return; } } if (!o) return ayril('Lobiye bağlantı koptu.');
      oda = o; o.kod = L.kod; o.sayac = Math.max(...L.o.map(k => k.no)) + 1; const eski = L.sahip; lobi = { ...L, sahip: no, faz: 'lobi', o: L.o.filter(k => k.no !== eski) }; yedek = y; sahipBagla(); o.kapiAc(L.kod); setTimeout(() => { if (oda === o) { lobi.o = lobi.o.filter(k => k.no === no || o.hatlar.has(k.no)); duyur(); } }, 15000);
      if (oyundaydi) baslat(true); else lobiGoster(); return; }
    await bekle(1200); for (let i = 0; i < 3; i++) { if (nesil !== benim) return; let r; try { r = await Oda.gir(id, ad, no); } catch { r = 'yok'; } if (nesil !== benim) { if (typeof r !== 'string') r.kapat(); return; } if (typeof r !== 'string') { oda = r; lobi = null; konukBagla(); return; } await bekle(800); }
  }
  ayril('Lobiye bağlantı koptu.');
}

// ---------------------------------------------------------------- lobi ekranı
function lobiGoster() { ekran('lobi'); lobiCiz(); kodlar().catch(() => { }); }
function lobiCiz() {
  if (ekran.su !== 'lobi' || !lobi) return; const s = oda.sahip, b = benNo(); $('l-kodu').hidden = $('l-yaz').hidden = !!lobi.tek; $('l-kod').textContent = lobi.kod;
  for (const e of [0, 1]) { const k = lobi.o.filter(o => o.ekip === e), u = $('l-' + e); u.replaceChildren(); for (let i = 0; i < 3; i++) { const o = k[i], li = el('li', o ? o.no === b ? 'ben' : '' : 'bot', o ? o.ad : 'Bot'); if (o?.no === lobi.sahip && !lobi.tek) li.append(el('small', '', 'lobi sahibi')); if (!o && i === k.length && lobi.o.find(q => q.no === b)?.ekip !== e) { const d = el('button', '', 'Buraya geç'); d.type = 'button'; d.onclick = () => gonder({ t: 'ekip', e }); li.append(d); } if (o && s && o.no !== b) { const d = el('button', '', 'Çıkar'); d.type = 'button'; d.setAttribute('aria-label', o.ad + ' lobiden çıkar'); d.onclick = () => oda.at(o.no); li.append(d); } u.append(li); } }
  $('l-ayar').disabled = !s; for (const d of $('l-harita').children) d.setAttribute('aria-pressed', +d.dataset.v === lobi.harita); for (const d of $('l-hedef').children) d.setAttribute('aria-pressed', +d.dataset.v === lobi.hedef); $('l-sv').value = lobi.seviye; $('l-svy').textContent = `${lobi.seviye}/10, ${BOTSEVIYE[lobi.seviye]}`; $('l-gizlik').hidden = !s || lobi.tek; for (const d of $('l-acik').children) d.setAttribute('aria-pressed', !!+d.dataset.v === !!lobi.acik);
  const d = $('l-basla'); d.disabled = !s; d.firstElementChild.textContent = s ? 'Maçı başlat' : 'Lobi sahibinin başlatması bekleniyor';
}
const degis = v => { if (!oda?.sahip) return; Object.assign(lobi, v); Object.assign(secim, { harita: lobi.harita, seviye: lobi.seviye, hedef: lobi.hedef }); yaz('cs-lobi', secim); duyur(); };
for (const [k, ad] of Object.entries(HARITALAR)) { const d = el('button'), i = el('img'); d.type = 'button'; d.dataset.v = k; i.src = `veri/harita/${k}.webp`; i.alt = ''; i.loading = 'lazy'; d.append(i, el('span', '', ad)); d.onclick = () => degis({ harita: +k }); $('l-harita').append(d); }
for (const [k, ad] of Object.entries(HEDEF)) { const d = el('button', '', ad); d.type = 'button'; d.dataset.v = k; d.onclick = () => degis({ hedef: +k }); $('l-hedef').append(d); }
for (const [v, ad] of [[1, 'Herkes'], [0, 'Yalnız koda sahip olanlar']]) { const d = el('button', '', ad); d.type = 'button'; d.dataset.v = v; d.onclick = () => gizlilik(!!v); $('l-acik').append(d); }
$('l-sv').oninput = e => degis({ seviye: +e.target.value });
/** açık ve kapalı lobiler ayrı adreslerde durur; değişince yeni adres de açılır */
async function gizlilik(acik) { if (!!lobi.acik === acik || gizlilik.is) return; gizlilik.is = true; const o = oda; let kod = null; try { for (const k of acik ? ACIK : [yeniKod()]) if (await o.kapiAc(k, true)) { kod = k; break; } } catch { /* ağ yok */ } gizlilik.is = false; if (oda !== o) return; if (!kod) { sohbetYaz({ m: acik ? 'Açık lobi yerlerinin hepsi dolu.' : 'Lobi kapatılamadı, yeniden dene.' }); return; } o.kapiKapat(kod); o.kod = kod; degis({ acik, kod }); }
$('l-davet').onclick = async e => { const u = `${location.origin}${location.pathname}#oda=${lobi.kod}`, d = e.currentTarget; try { await navigator.clipboard.writeText(u); d.textContent = 'Kopyalandı'; } catch { d.textContent = u; } setTimeout(() => { d.textContent = 'Davet bağlantısını kopyala'; }, 2500); };
$('l-yaz').onsubmit = e => { e.preventDefault(); const v = $('l-yazi').value.trim(); $('l-yazi').value = ''; if (v) gonder({ t: 'sohbet', m: v }); };
$('l-basla').onclick = () => { if (oda?.sahip && lobi.faz === 'lobi') { tamEkran(); yedek = null; baslat(); } };

// ================================================================ maç
function baslat(devam) { lobi.faz = 'oyun'; oda.yay(lobi); oda.duyur(); macaGir(devam); }
function yukleGoster(h, ne) { $('y-ad').textContent = HARITALAR[h]; $('y-resim').src = `veri/harita/${h}.webp`; $('y-ne').textContent = ne; $('y-bar').value = 0; ekran('yukle'); }
/** oyun kodu lobideyken arkada iner */
async function kodlar() { for (let i = 0; ; i++) try { return await Promise.all([import('./gorsel.js?v=6'), import('./oyun.js?v=6'), import('./arayuz.js?v=6'), import('./veri.js'), import('./poz.js'), import('./ses.js'), import('./mac.js')]); } catch (e) { if (i > 2) throw e; await bekle(700); } }
async function macaGir(devam) {
  const n = G = ++gecis, L = lobi, o = oda; uyanik(true); yukleGoster(L.harita, 'Harita yükleniyor…'); const bar = (v, m) => { if (G === n) { $('y-bar').value = v; if (m) $('y-ne').textContent = m; } };
  try {
    const [{ Gorsel }, { Oyun }, { Hud }, { haritaVeri, json, paket }, { iskeletKur, hareketKur }, Ses] = await kodlar(); Ses.sesBaslat(); Ses.sesDuzey(ayar.ses);
    if (!macaGir.isk) { const [i, h] = await Promise.all([json('iskelet.json'), paket('hareket.bin')]); iskeletKur(i); hareketKur(h); macaGir.isk = 1; } const d = dunyalar[L.harita] ??= await haritaVeri(L.harita, v => bar(v * .5)); if (G !== n) return;
    bar(.55, 'Sahne kuruluyor…'); await bekle(30); if (!gorsel || gorsel.kalite !== ayar.kalite) { if (gorsel) { gorsel.r.dispose(); const c = $('tuval'), y = c.cloneNode(); c.replaceWith(y); } gorsel = new Gorsel($('tuval'), ayar.kalite, DOKUN); gorsel.kalite = ayar.kalite; } await gorsel.hazirla(); if (gorsel.haritaNo !== L.harita) { gorsel.haritaKur(d.h); gorsel.haritaNo = L.harita; } gorsel.boyut();
    const top = Math.max(1, gorsel.bekleyen || 0), son = simdi() + 15; while (gorsel.bekleyen > 0 && simdi() < son && G === n) { bar(.6 + .35 * (1 - gorsel.bekleyen / top), 'Dokular yükleniyor…'); await bekle(80); } if (G !== n) return;
    hud = new Hud(ayar); hud.tek = !!L.tek; hud.sohbet = m => gonder({ t: 'sohbet', m }); hud.radarKur(d, ['SITE_A', 'SITE_B'].map(k => { const [x, y] = d.pts[k], i = d.ag.yakin(x, 0, -y); return { ad: k[5], x: d.ag.x[i], y: d.ag.y[i], z: d.ag.z[i] }; }));
    oyun = new Oyun({ gorsel, dunya: d, hud, ayar, gonder, yerel: o.sahip }); const g = oyun.gelen.bind(oyun); let acildi = false, yazildi = false; oyun.gelen = m => { g(m); if (m.t === 'dog' && !acildi) { acildi = true; ekran('oyun'); gorsel.boyut(); } if (m.t === 'mac' && (m.faz === 'bitti') && !yazildi) { yazildi = true; bitti(m); } };
    bar(1, L.o.length > 1 ? 'Öteki oyuncular bekleniyor…' : 'Başlıyor…'); if (o.sahip) { const { Mac } = await import('./mac.js'); if (G !== n) return; sunucu = new Sunucu(Mac, d, devam); } gonder({ t: 'hazir' }); dongu(n);
  } catch (e) { console.error(e); if (G === n) ayril('Maç yüklenemedi. Sayfayı yenileyip yeniden dene.'); }
}
function dongu(n) {
  let once = simdi(), varT = 0; const f = () => { if (G !== n || !oyun) return; requestAnimationFrame(f); const t = simdi(), dt = Math.min(.1, t - once); once = t; if (t > varT) { varT = t + 1.5; gonder({ t: 'var' }); } sunucu?.bosalt(); if (!oyun) return; if (ekran.su !== 'oyun') return; oyun.kare(dt); $('h-tikla').hidden = oyun.kilit() || hud.acik() || !$('h-tablo').hidden; }; requestAnimationFrame(f);
}
function bitti(m) {
  const b = m.o.find(q => q[0] === oyun.id); if (!b) return; const k = m.kz === b[2], i = oku(istK(), { mac: 0, gal: 0, k: 0, ol: 0 }); yaz(istK(), { mac: i.mac + 1, gal: i.gal + (k ? 1 : 0), k: i.k + b[6], ol: i.ol + b[7] });
  setTimeout(() => { if (!oyun) return; hud.mesaj(k ? 'Maçı kazandınız' : 'Maçı kaybettiniz', 'Birazdan lobiye dönülecek', 12); $('h-mesaj').className = k ? 'iyi' : 'kotu'; hud.tablo(true); }, 2500);
}
function macKapat() { G = null; gecis++; sunucu?.kapat(); sunucu = null; if (oyun) { oyun.kapat(); tamEkranBirak(); } oyun = null; uyanik(false); for (const i of ['menu', 'h-satin', 'h-tablo', 'h-yaz']) $(i).hidden = true; }

/** Lobi sahibinde maçı döndürür. Sekme arkada kalsa da işçi saatiyle sürer. */
class Sunucu {
  constructor(Mac, d, devam) {
    this.kuyruk = []; this.hazir = new Set(); this.m = new Mac(d, { harita: lobi.harita, seviye: lobi.seviye, hedef: lobi.hedef }, (kime, m, hizli) => { if (kime === null) { oda.yay(m, hizli); this.kuyruk.push(m); } else if (kime === 'ben') this.kuyruk.push(m); else oda.yolla(kime, m, hizli); if (m.t === 'o' && m.e.some(e => e[0] === 'tur' || e[0] === 'sonuc')) { yedek = this.m.kaydet(); oda.yay({ t: 'yedek', k: yedek }); } });
    if (devam && yedek) this.m.geriYukle(yedek, s => s === lobi.sahip ? 'ben' : Number.isInteger(s) && lobi.o.some(o => o.no === s) ? s : null); this.son = simdi() + (devam ? 12 : 25); this.t = simdi(); this.bir = 0;
    this.w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),8)'], { type: 'text/javascript' }))); this.w.onmessage = () => this.tik();
  }
  oyuncu(no) { const k = lobi.o.find(o => o.no === (no === 'ben' ? lobi.sahip : no)); if (!k) return; const o = this.m.o.find(q => q.sahip === no); if (o) { this.m.dogur(o, true); this.m.benYolla(o); this.m.kirli = true; } else this.m.katil(no, k.ad, this.m.tur && this.eslesti ? -1 : k.ekip); }
  al(no, m) { if (m.t === 'hazir' || (m.t === 'var' && !this.hazir.has(no))) { this.hazir.add(no); if (this.basladi) this.oyuncu(no); return; } if (!this.basladi) return; if (!this.m.o.some(o => o.sahip === no)) { if ((m.t === 'var' || m.t === 'k') && this.hazir.has(no)) this.oyuncu(no); return; } this.m.al(no, m); }
  git(no) { this.hazir.delete(no); this.m.ayril(no); }
  tik() {
    const t = simdi(); if (!this.basladi) { if (this.hazir.has('ben') && (t > this.son || lobi.o.every(o => o.no === lobi.sahip || this.hazir.has(o.no)))) { this.basladi = true; this.t = t; for (const n of this.hazir) { const k = lobi.o.find(o => o.no === (n === 'ben' ? lobi.sahip : n)); if (k) this.m.katil(n, k.ad, k.ekip); } this.m.baslat(); } return; }
    this.bir = Math.min(.5, this.bir + t - this.t); this.t = t; while (this.bir >= 1 / 64) { this.bir -= 1 / 64; this.m.adim(1 / 64); } if (document.hidden) this.bosalt(); if (this.m.faz === 'kapandi' && !this.bitti) { this.bitti = true; setTimeout(() => { if (sunucu !== this) return; macKapat(); yedek = null; lobi.faz = 'lobi'; ekran('lobi'); duyur(); }); }
  }
  bosalt() { for (const m of this.kuyruk.splice(0)) oyun?.gelen(m); }
  kapat() { this.w.terminate(); }
}

// ---------------------------------------------------------------- menü
const ayarYaz = () => { yaz('cs-ayar', ayar); $('m-hassasy').textContent = ayar.hassas.toFixed(2).replace('.', ','); $('m-doky').textContent = ayar.dokHassas.toFixed(2).replace('.', ','); $('m-sesy').textContent = '%' + Math.round(ayar.ses * 100); for (const b of $('m-renk').children) b.setAttribute('aria-pressed', b.dataset.v === ayar.renk); };
$('m-hassas').value = ayar.hassas; $('m-dok').value = ayar.dokHassas; $('m-yardim').value = ayar.yardim ? '1' : ''; $('m-ses').value = ayar.ses; $('m-kalite').value = ayar.kalite; $('m-dinamik').value = ayar.dinamik ? '1' : '';
$('m-hassas').oninput = e => { ayar.hassas = +e.target.value; ayarYaz(); }; $('m-dok').oninput = e => { ayar.dokHassas = +e.target.value; ayarYaz(); }; $('m-yardim').onchange = e => { ayar.yardim = !!e.target.value; ayarYaz(); }; $('m-ses').oninput = async e => { ayar.ses = +e.target.value; ayarYaz(); (await import('./ses.js')).sesDuzey(ayar.ses); }; $('m-kalite').onchange = e => { ayar.kalite = e.target.value; $('m-not').hidden = false; ayarYaz(); }; $('m-dinamik').onchange = e => { ayar.dinamik = !!e.target.value; ayarYaz(); };
['Limon', 'Beyaz', 'Camgöbeği', 'Pembe', 'Sarı'].forEach((ad, i) => { const b = el('button'); b.type = 'button'; b.dataset.v = RENK[i]; b.style.background = RENK[i]; b.setAttribute('aria-label', ad); b.onclick = () => { ayar.renk = RENK[i]; ayarYaz(); }; $('m-renk').append(b); }); ayarYaz();
$('m-devam').onclick = () => { tamEkran(); hud?.menu(false); }; $('m-cik').onclick = $('h-cevir-cik').onclick = () => ayril();
addEventListener('pagehide', () => oda?.kapat());
addEventListener('hashchange', () => { if (ekran.su === 'ana') ana(); });

ana();
if (['localhost', '127.0.0.1'].includes(location.hostname)) window.cs = { get oyun() { return oyun; }, get mac() { return sunucu?.m; }, get gorsel() { return gorsel; }, get lobi() { return lobi; }, get oda() { return oda; }, get hud() { return hud; }, ayar };
