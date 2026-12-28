// © İsmet Yüksel. Tüm hakları saklıdır.
// Bot zekâsı. Seviye 1-10: tepki, nişan, geri tepme denetimi, görüş, duyma, el bombası, takım oyunu ve ekonomi birlikte ölçeklenir.

import { S, desen, sapma, BOMBALAR } from './silahlar.js';
import { gozY } from './hareket.js';
import { poz, kafa } from './poz.js';
import { bombaAdim, atisHizi, durus } from './mac.js';

const rast = (a, b) => a + Math.random() * (b - a), sec = a => a[Math.floor(Math.random() * a.length)], uz = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), aci = a => { a %= 6.283185; return a > Math.PI ? a - 6.283185 : a < -Math.PI ? a + 6.283185 : a; };
const gaus = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.4;

export function beceri(sv) {
  const f = (sv - 1) / 9, l = (a, b, u = 1) => a + (b - a) * f ** u;
  return { f, sv, tepki: l(.95, .13, .75), hata: l(.13, .009, .5), otur: l(1.5, .2, .8), donus: l(2.6, 15), yay: l(5, 17), tepme: l(0, .96, .7), kafa: l(.04, .85), gorus: l(.72, 1.1), duy: l(.35, 1), dur: sv >= 3, kay: sv >= 5, bomba: sv >= 4 ? l(.1, .95) : 0, taktik: sv >= 4, sessiz: sv >= 6, on: sv >= 5, hafiza: l(1.5, 7), geri: sv >= 6 };
}

// ================================================================ takım aklı
export class Taktik {
  constructor(mac, takim) { this.m = mac; this.takim = takim; this.nok = [[], []]; }
  get uye() { return this.m.o.filter(o => o.takim === this.takim); }
  yeni() {
    const m = this.m; this.goruldu = new Map(); this.hazir = 0; this.plan = null; this.rota = null; this.don = 0; this.degis = 0;
    if (!m.tutma) m.tutma = m.sit.map(s => tutmaNoktalari(m, s));
    const u = this.uye.sort(() => Math.random() - .5);
    if (this.takim === 0) {
      this.site = this.agirlik ? (Math.random() < this.agirlik ? 0 : 1) : Math.random() < .5 ? 0 : 1; this.tarz = sec(['hizli', 'yavas', 'bolun', 'yavas', 'bolun']);
      const s = m.sit[this.site], yan = Math.sign(eksen(m).yan(s.x, s.z)) || 1; u.forEach((o, i) => { o.beyin.gorev = 'saldir'; o.beyin.serit = this.tarz === 'bolun' ? (i === 0 ? 0 : i === 1 ? yan * 14 : yan * 28) : this.tarz === 'hizli' ? yan * 26 : (i === 2 ? rast(-6, 6) : yan * rast(14, 30)); });
      this.basla = this.tarz === 'hizli' ? 0 : rast(7, 20);
    } else { const d = sec([[0, 1, 1], [0, 0, 1], [0, 1, 2]]); u.forEach((o, i) => { o.beyin.gorev = 'savun'; o.beyin.post = d[i] === 2 ? Math.random() < .5 ? 0 : 1 : d[i]; }); }
  }
  olum(q, o) { if (o && o.takim !== this.takim && q.takim === this.takim) this.bildir(o, 1); }
  bildir(o, kesin) { this.goruldu.set(o.id, { x: o.g.x, y: o.g.y, z: o.g.z, t: this.m.t, kesin }); }
  adim() {
    const m = this.m; if (m.faz !== 'canli' && m.faz !== 'bomba') return; if (m.t < this.don) return; this.don = m.t + .5;
    const sag = this.uye.filter(o => o.sag), bot = sag.filter(o => o.sahip === null); if (!bot.length) return;
    if (this.takim === 1) {
      if (m.faz === 'bomba') { for (const o of bot) o.beyin.gorev = 'geriAl'; return; }
      // dönüş: rakipler bir bölgeye yığıldıysa yardıma git
      const say = [0, 0]; for (const g of this.goruldu.values()) if (m.t - g.t < 6) { const i = uz(g, m.sit[0]) < uz(g, m.sit[1]) ? 0 : 1; if (uz(g, m.sit[i]) < 24) say[i]++; } if (m.c4.d === 'yerde') { const i = uz(m.c4, m.sit[0]) < uz(m.c4, m.sit[1]) ? 0 : 1; say[i]++; }
      if (m.t > this.degis && bot[0].beyin.b.taktik) for (const i of [0, 1]) if (say[i] >= 2 && say[i] > say[1 - i]) { const k = bot.filter(o => o.beyin.post !== i); if (k.length) { k.sort((a, b) => uz(a.g, m.sit[i]) - uz(b.g, m.sit[i]))[0].beyin.post = i; this.degis = m.t + 4; } }
    } else {
      const kal = m.bitis - m.t; if (m.faz === 'bomba') { for (const o of bot) o.beyin.gorev = 'koru'; return; }
      if (m.t > m.turT + this.basla || kal < 45 || sag.length < 3) this.hazir = 1;
      // bölge çok kalabalıksa öbürüne dön
      if (bot[0].beyin.b.sv >= 6 && m.t > this.degis && kal > 45) { let n = 0; for (const g of this.goruldu.values()) if (m.t - g.t < 5 && uz(g, m.sit[this.site]) < 16 && m.o.some(o => o.takim === 1 && o.sag)) n++; if (n >= 2 && sag.length <= 2) { this.site = 1 - this.site; this.degis = m.t + 25; for (const o of bot) { o.beyin.serit = Math.sign(eksen(m).yan(m.sit[this.site].x, m.sit[this.site].z)) * 20; o.beyin.yol = null; } } }
      const c = sag.find(o => o.c4); if (!c && m.c4.d === 'yerde') { bot.sort((a, b) => uz(a.g, m.c4) - uz(b.g, m.c4)); bot.forEach((o, i) => { o.beyin.gorev = i ? 'saldir' : 'c4al'; }); } else for (const o of bot) o.beyin.gorev = 'saldir';
    }
  }
}

/** bölgeyi gören, sırtı duvara yakın bekleme noktaları ve bakılacak yön */
function tutmaNoktalari(m, s) {
  const A = m.ag, r = [], sal = m.dog[0][2], n0 = A.yakin(...sal), yollar = [0, -26, 26].map(x => A.yol(n0, s.n, serit(m, x))).filter(Boolean);
  for (let i = 0; i < A.n; i += 1) { if (A.bolge[i] !== A.ana || Math.random() < .5) continue; const d = Math.hypot(A.x[i] - s.x, A.z[i] - s.z); if (d < 4 || d > 17 || Math.abs(A.y[i] - s.y) > 4 || A.bosluk[i] > 6 || A.bosluk[i] < 2) continue; if (!m.kati.acik(A.x[i], A.y[i] + 1.5, A.z[i], s.x, s.y + 1, s.z)) continue; r.push(i); }
  r.sort(() => Math.random() - .5); const c = [];
  for (const i of r) { if (c.length >= 14) break; if (c.some(q => Math.hypot(A.x[q.n] - A.x[i], A.z[q.n] - A.z[i]) < 2.5)) continue; const bak = []; for (const y of yollar) for (let k = 0; k < y.length; k += 3) { const j = y[k]; if (m.kati.acik(A.x[i], A.y[i] + 1.55, A.z[i], A.x[j], A.y[j] + 1.4, A.z[j])) { if (Math.hypot(A.x[i] - A.x[j], A.z[i] - A.z[j]) > 5) bak.push([A.x[j], A.y[j] + 1.5, A.z[j]]); break; } } if (bak.length) c.push({ n: i, bak }); }
  if (!c.length) c.push({ n: s.n, bak: [[sal[0], s.y + 1.5, sal[2]]] }); return c;
}
/** saha ekseni: iki doğma noktası arası; yan(x, z) eksene uzaklık (40 m'lik sahaya oranlı), boy(x, z) ortadan uzaklık -1..1 */
function eksen(m) {
  if (m.eks) return m.eks; const a = m.dog[0][2], b = m.dog[1][2], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, ux = (b[0] - a[0]) / L, uz_ = (b[2] - a[2]) / L, cx = (a[0] + b[0]) / 2, cz = (a[2] + b[2]) / 2, A = m.ag; let en = 1; for (let i = 0; i < A.n; i++) if (A.bolge[i] === A.ana) en = Math.max(en, Math.abs((A.x[i] - cx) * -uz_ + (A.z[i] - cz) * ux));
  const k = 40 / en; return m.eks = { ux, uz: uz_, yan: (x, z) => ((x - cx) * -uz_ + (z - cz) * ux) * k, boy: (x, z) => ((x - cx) * ux + (z - cz) * uz_) / (L / 2) };
}
function serit(m, x) { const A = m.ag, E = eksen(m), e = new Float32Array(A.n), g = rast(.006, .016); for (let i = 0; i < A.n; i++) if (Math.abs(E.boy(A.x[i], A.z[i])) < .66) e[i] = Math.abs(E.yan(A.x[i], A.z[i]) - x) * g; return e; }

// ================================================================ tek bot
export class Beyin {
  constructor(mac, o) { this.m = mac; this.o = o; this.b = beceri(mac.ayar.seviye); this.post = 0; this.sifirla(); }
  sifirla() { this.d = null; this.gor = new Map(); this.yol = null; this.yi = 0; this.sonG = null; this.hx = this.hy = 0; this.bakT = 0; this.nokta = null; this.is = 0; this.takil = 0; this.kac = 0; this.atT = 0; this.sira = 0; this.don_ = 0; this.poz_ = null; this.sis_ = 0; this.vy = this.vp = 0; this.bek = 0; this.dusT = rast(0, .1); this.yanY = 0; this.kis = rast(.8, 1.2); this.denendi = {}; this.atis = null; this.koruN = this.uzN = this.durT = null; this.bosa = 0; this.yakT = this.acikT = this.pzT = 0; this.canH = null; this.asama = -1; this.sonP = undefined; this.vardi = false; this.bakSes = null; this.yanla = 0; if (this.o) this.o.girdi = {}; }

  // ---- alışveriş
  satinal() {
    const { m, o, b } = this, al = id => m.satinal(o, id), ort = m.o.filter(q => q.takim === o.takim).reduce((a, q) => a + q.para, 0) / 3, ilk = m.skor[0] + m.skor[1] === 0 || (m.yari && m.skor[0] + m.skor[1] === m.ayar.hedef - 1), son = Math.max(...m.skor) === m.ayar.hedef - 1 || m.skor[0] + m.skor[1] === m.ayar.hedef - 2;
    const taban = () => { if (b.bomba) for (const k of b.sv >= 7 ? ['sm', 'fl', 'he', 'mo'] : ['fl', 'he', 'sm']) if (o.para > 300 && Math.random() < b.bomba) al(k); if (o.takim === 1 && b.taktik && o.para >= 400) al('kit'); };
    if (o.s[1]) { al('kask'); al('yelek'); taban(); return; }
    if (ilk) { if (Math.random() < .55) al('yelek'); else { al('PST_HeavyRevolver'); if (o.para >= 200) al('fl'); } return; }
    if (b.taktik && ort < 2300 && o.para < 3400 && !son) { if (o.para > 1500 && Math.random() < .4) al('PST_HeavyRevolver'); return; }          // biriktir
    const p = o.para, kat = Object.values(S).filter(w => w.fiyat && w.tur !== 'tabanca' && !w.roket && w.fiyat <= p - (p > 2600 ? 650 : 0)), t = tur => kat.filter(w => w.tur === tur); let ad;
    const r = Math.random(); if (p >= 5600 && r < .24) ad = t('nisanci').filter(w => w.zoom && w.fiyat > 1600); else if (p >= 6500 && r < .32) ad = t('agir'); else if (p >= 2900 || (p >= 2500 && r < .7)) { ad = t('tufek').filter(w => w.fiyat >= (p > 3500 ? 2400 : 1700)); } else if (r < .8) ad = t('hafif'); else ad = [...t('pompa'), ...t('nisanci')];
    if (ad?.length) { const s = [...ad].sort((a, c) => c.fiyat - a.fiyat); al((b.sv >= 7 ? sec(s.slice(0, 5)) : sec(s)).id); } al('kask'); al('yelek'); taban();
  }

  vuruldu(k) { if (!k || k.takim === this.o.takim) return; this.sonG = { x: k.g.x + rast(-2, 2), y: k.g.y, z: k.g.z + rast(-2, 2), t: this.m.t }; if (!this.d) this.bakSes = { x: k.g.x, y: k.g.y + 1.5, z: k.g.z, t: this.m.t }; if (this.b.geri && this.o.hp < 35 && this.m.faz === 'canli' && Math.random() < .5) this.kac = this.m.t + 1.6; }

  // ---- görme ve duyma (sn'de 12 kez)
  algila() {
    const { m, o, b } = this, g = o.g, gy = g.y + gozY(g), t = m.t, kor = o.kor > t, tak = m.taktik[o.takim]; let en = null, eu = 1e9;
    for (const q of m.o) {
      if (q.takim === o.takim) continue; const k = this.gor.get(q.id) || { t0: 0, son: -9 }; this.gor.set(q.id, k); if (!q.sag) { k.son = -9; continue; }
      const dx = q.g.x - g.x, dz = q.g.z - g.z, d = Math.hypot(dx, dz), a = Math.abs(aci(Math.atan2(-dx, -dz) - g.yaw)), gorus = t - k.son < 1 ? 1.9 : b.gorus * (d < 4 ? 1.6 : 1); let v = false;
      if (!kor && a < gorus && d < 95) { const hy = q.g.y + gozY(q.g); for (const [ky, yn] of [[hy, 0], [q.g.y + .95, 0], [hy - .25, .24], [hy - .25, -.24]]) { const px = q.g.x + dz / (d || 1) * yn, pz = q.g.z - dx / (d || 1) * yn; if (m.kati.acik(g.x, gy, g.z, px, ky, pz) && !m.sisVar(g.x, gy, g.z, px, ky, pz)) { v = true; k.ky = yn ? 0 : ky === hy ? 1 : 2; break; } } }
      if (v) { if (t - k.son > .7) k.t0 = t + b.tepki * rast(.8, 1.3) * (1 + (a > .8 ? .4 : 0) + d / 130) * (this.sonG && uz(this.sonG, q.g) < 5 ? .7 : 1); k.son = t; k.goruyor = true; if (t >= k.t0) { tak.bildir(q, 1); this.sonG = { x: q.g.x, y: q.g.y, z: q.g.z, t }; const p = d * (q.is ? .5 : 1) * (this.d === q ? .7 : 1); if (p < eu) { eu = p; en = q; } } } else k.goruyor = false;
    }
    if (en !== this.d) { if (en) { this.hx = gaus() * b.hata * 2.2; this.hy = gaus() * b.hata * 1.6; this.hT = t; this.kafaya = Math.random() < b.kafa; this.sira = 0; this.yanY = Math.random() < .5 ? 1 : -1; } else if (this.d) this.birak = t; this.d = en; }
    if (!this.d) for (const s of m.sesler) { if (s.takim === o.takim || s.id === o.id || s.b?.has(o.id)) continue; (s.b ??= new Set()).add(o.id); const d = Math.hypot(s.x - g.x, s.z - g.z); if (d < s.r * b.duy) { const h = d * (1 - b.f) * .25 + .5; if (s.tur !== 'pat') { this.sonG = { x: s.x + rast(-h, h), y: s.y, z: s.z + rast(-h, h), t }; if (b.taktik) tak.goruldu.set(s.id, { ...this.sonG, kesin: 0 }); } if (d < 22 || s.tur === 'ates') this.bakSes = { x: s.x + rast(-h, h), y: g.y + 1.5, z: s.z + rast(-h, h), t }; } }
  }

  adim(dt) {
    const { m, o, b } = this, t = m.t, g = o.g, i = o.girdi = { ileri: 0, yan: 0 }; o.kullan = false;
    if (m.faz === 'donma' || m.faz === 'bekle' || m.faz === 'kapandi') return; if ((this.dusT -= dt) <= 0) { this.dusT = .08; this.algila(); }
    const w = o.s[o.slot] && S[o.s[o.slot].id]; o.zoom = !!(w?.zoom && this.d && w.tur === 'nisanci');
    // silah seçimi / şarjör
    if (o.slot < 3 && !this.atis) { const y = o.s[o.slot]; if (!y.sarj && !o.dol) { if (y.yedek && (!this.d || o.slot === 2 || !o.s[2]?.sarj)) m.doldur(o); else if (o.s[2]?.sarj && o.slot === 1) m.sec(o, 2); else if (!y.yedek) m.sec(o, o.slot === 1 && o.s[2] ? 2 : 3); } else if (!this.d && !o.dol && y.sarj < S[y.id].sarj * .55 && y.yedek && t - (this.sonG?.t || 0) > 2.5) m.doldur(o); else if (!this.d && !o.dol && o.slot === 2 && o.s[1] && (o.s[1].sarj || o.s[1].yedek) && t - o.sonAtis > 1.5) m.sec(o, 1); } else if (o.slot >= 3 && !this.atis && !o.is && o.slot !== 5) m.sec(o, o.s[1] ? 1 : o.s[2] ? 2 : 3);
    if (this.atis) return this.bombaAt(dt);
    if (this.d && !this.d.sag) this.d = null;
    // ağır işler önce: kurma / imha
    if (this.isYap(dt)) { if (!this.d || o.takim === 1 && m.c4.d === 'kurulu' && m.c4.t - t < 7) return; }
    if (this.d && !o.s[o.slot]) m.sec(o, o.s[1] ? 1 : o.s[2] ? 2 : 3);
    if (this.d) this.savas(dt, i); else this.dolas(dt, i);
    if (o.kor > t) { i.ileri = -.6; i.yan = Math.sin(t * 3 + o.id) * .7; }
  }

  // ---- çatışma
  savas(dt, i) {
    const { m, o, b, d } = this, g = o.g, t = m.t, id = o.s[o.slot].id, w = S[id], u = uz(g, d.g), gy = g.y + gozY(g);
    if (!this.pzT || t > this.pzT) { this.pzT = t + .05; const k = kafa(d.g, poz({ ...durus(d, d.g), pitch: 0 })); this.hk = [k[0] - d.g.x, k[1] - d.g.y, k[2] - d.g.z]; this.nisanSec(d, u, gy); }
    const ns = this.nis, kf = ns.kf, hx = d.g.x + ns.x, hz = d.g.z + ns.z, hy = d.g.y + ns.y;
    const on = b.f * .05, dx = hx + (d.g.vx - g.vx * .4) * on - g.x, dy = hy - gy, dz = hz + (d.g.vz - g.vz * .4) * on - g.z, L = Math.hypot(dx, dz);
    // hata zamanla küçülür, sonra küçük bir titreme kalır
    const k = Math.exp(-dt / b.otur); this.hx = this.hx * k + gaus() * b.hata * .55 * Math.sqrt(1 - k * k); this.hy = this.hy * k + gaus() * b.hata * .4 * Math.sqrt(1 - k * k); const hiz = Math.hypot(d.g.vx, d.g.vz) / Math.max(u, 4) * (1 - b.f) * .5;
    const [ty, tp] = desen(id)[Math.min(desen(id).length - 1, Math.floor(o.atis))], yaw = Math.atan2(-dx, -dz) + this.hx + hiz * Math.sin(t * 5) - ty * .01745 * -b.tepme, pit = Math.atan2(dy, L) + this.hy - tp * .01745 * b.tepme; this.cevir(yaw, pit, dt, 1);
    // hareket
    const yakin = w.yakin || w.tur === 'pompa', el = o.dol > t, v = Math.hypot(g.vx, g.vz), dur = b.dur && !yakin && u > 4; let ist = 0, yan = 0;
    if (o.slot === 3 || w.yakin) { ist = 1; } else if (this.kac > t || (el && b.geri)) { const n = this.siper(d); if (n) { this.git(n, i, dt, true); return; } yan = this.yanY; ist = -.6; }
    else { if (yakin && u > 6) ist = 1; const p = t * 1.35 * this.kis + o.id, sal = b.kay && (t - o.sonAtis < .06 || o.hazir > t || this.bek > t) ? Math.sign(Math.sin(p * 2.4)) : 0; if (sal) yan = sal * this.yanY; else if (!dur) yan = Math.sin(p * 2) > 0 ? .8 : -.8; }
    // atışlar boşa gidiyorsa ya da açık nokta yoksa yer değiştir
    if (this.canH !== d.id || d.hp < this.canD) { this.bosa = 0; this.canH = d.id; } this.canD = d.hp; if (this.bosa > 13 || (ns.yok && t - (this.acikT || 0) > .5)) { this.bosa = 0; this.acikT = t; this.yakT = t + rast(.9, 1.6); } if (!ns.yok) this.acikT = t; if (this.yakT > t && !el && o.slot !== 3) { this.git(m.ag.yakin(d.g.x, d.g.y, d.g.z), i, dt, true); if (ns.yok) return; ist = i.ileri; yan = i.yan; }
    const ates = !ns.yok && this.nisanli(yaw, pit, u, kf); if (dur && (ates || !b.kay) && ist === 0) { yan = 0; if (v > .9) { const c = Math.cos(g.yaw), s = Math.sin(g.yaw); i.ileri = Math.sign(Math.round((-s * -g.vx - c * -g.vz) * 2)); i.yan = Math.sign(Math.round((c * -g.vx - s * -g.vz) * 2)); } } if (!(dur && v > .9 && ist === 0 && yan === 0)) { i.ileri = ist; i.yan = yan; }
    if (yan && this.bosMu(yan) === false) { this.yanY *= -1; i.yan = 0; } if (b.sv >= 5 && u > 14 && o.atis > 3 && w.oto) i.egil = true;
    // tetik
    if (el || t < o.hazir || o.is || !ates) return; if (w.yakin) { if (u < 1.8) this.tetik(w); return; } if (dur && v > w.hiz * .0254 * .36 && u > 7) return; if (this.bek > t) return;
    if (t - o.sonAtis >= 60 / w.rpm * (w.oto ? 1 : 1 + (1 - b.f) * .9)) { this.tetik(w); this.sira++; const en = !w.oto ? 99 : u > 32 ? 3 : u > 18 ? 6 + b.f * 3 : u > 10 ? 12 : 40; if (this.sira >= en * (b.sv < 3 ? 2 : 1)) { this.sira = 0; this.bek = t + rast(.18, .36) + (u > 25 ? .12 : 0); } }
  }
  nisanli(yaw, pit, u, kf) { const g = this.o.g, a = Math.hypot(aci(yaw - g.yaw) * Math.cos(g.pitch), pit - g.pitch), w = S[this.o.s[this.o.slot].id]; return a < Math.atan((kf ? .16 : .3) * (1 + (1 - this.b.f) * 1.6) / Math.max(u, 1)) + (w.sacma > 1 ? .03 : 0) + (u < 5 ? .06 : 0); }
  tetik(w) {
    const { m, o } = this, g = o.g, a = sapma(w, { ...g, vx: g.vx, vz: g.vz }, o.atis, o.zoom), [ty, tp] = desen(w.id)[Math.min(desen(w.id).length - 1, Math.floor(o.atis))], y = [], yw = g.yaw - ty * .01745, pt = g.pitch + tp * .01745;
    const s = Math.random() * 6.283, r = a * Math.sqrt(Math.random()); for (let k = 0; k < w.sacma; k++) { const q = w.sacma > 1 ? Math.random() * 6.283 : s, e = w.sacma > 1 ? a * Math.sqrt(Math.random()) : r, A = yw + Math.cos(q) * e, P = pt + Math.sin(q) * e, c = Math.cos(P); y.push([-Math.sin(A) * c, Math.sin(P), -Math.cos(A) * c]); }
    if (m.ates(o, y, m.t)) { o.atis += 1; this.bosa = (this.bosa || 0) + 1; }
  }
  /** rakibin gerçekten vurulabilen noktasını seç: önce istenen yer, sonra açıkta kalan */
  nisanSec(d, u, gy) {
    const { m, o } = this, g = o.g, e = d.g.egik, w = S[o.s[o.slot].id], h = this.hk, kf = this.kafaya && w.tur !== 'nisanci' || u < 3, L = u || 1, sx = (d.g.z - g.z) / L * .15, sz = -(d.g.x - g.x) / L * .15; const K = { x: h[0], y: h[1], z: h[2], kf: true }, G = { x: h[0] * .5, y: 1.22 - .3 * e, z: h[2] * .5 }, B = { x: 0, y: .95 - .25 * e, z: 0 }, A = [...(kf ? [K, G] : [G, K]), B, { ...G, x: G.x + sx, z: G.z + sz }, { ...G, x: G.x - sx, z: G.z - sz }];
    for (const a of A) if (m.kati.acik(g.x, gy, g.z, d.g.x + a.x, d.g.y + a.y, d.g.z + a.z)) return this.nis = a; this.nis = { ...G, yok: true };
  }
  /** yaylı dönüş */
  cevir(yaw, pit, dt, hiz = .5) {
    const g = this.o.g, b = this.b, ey = aci(yaw - g.yaw), ep = pit - g.pitch, k = b.yay * hiz, mx = b.donus * (hiz < 1 ? .55 : 1); const c = (v, e) => { const h = Math.max(-mx, Math.min(mx, e * k)); return v + (h - v) * Math.min(1, dt * 22); };
    this.vy = c(this.vy, ey); this.vp = c(this.vp, ep); g.yaw = aci(g.yaw + this.vy * dt); g.pitch = Math.max(-1.4, Math.min(1.4, g.pitch + this.vp * dt));
  }
  bosMu(yan) { const g = this.o.g, x = g.x + Math.cos(g.yaw) * yan * .8, z = g.z - Math.sin(g.yaw) * yan * .8; return this.m.kati.acik(g.x, g.y + .6, g.z, x, g.y + .6, z); }
  siper(d) { if (this.sipT > this.m.t) return this.sipN; this.sipT = this.m.t + 1; const { m, o } = this, A = m.ag, n0 = A.yakin(o.g.x, o.g.y, o.g.z), q = [n0], v = new Set(q); let k = 0; while (k < q.length && k < 260) { const n = q[k++]; if (k > 6 && !m.kati.acik(A.x[n], A.y[n] + 1.4, A.z[n], d.g.x, d.g.y + 1.5, d.g.z)) return this.sipN = n; for (let e = 0; e < 8; e++) { const c = A.kom[n * 8 + e]; if (c >= 0 && !v.has(c)) { v.add(c); q.push(c); } } } return this.sipN = null; }

  // ---- bomba işleri; true: meşgul
  isYap(dt) {
    const { m, o, b } = this, g = o.g, i = o.girdi;
    if (o.takim === 0 && o.c4 && m.faz === 'canli') { const s = m.sitede(g); if (s && (!this.d || o.is) && (m.t - (this.sonG?.t || -9) > .8 || o.is)) { const hedef = m.sit.find(q => q.ad === s.ad), A = Math.hypot(hedef.x - g.x, hedef.z - g.z); if (A > 2.6 && !o.is) return false; o.kullan = true; if (o.slot !== 5) m.sec(o, 5); i.egil = true; this.cevir(g.yaw, -.5, dt); return true; } }
    if (o.takim === 1 && m.c4.d === 'kurulu' && Math.hypot(m.c4.x - g.x, m.c4.z - g.z) < 1.2 && Math.abs(m.c4.y - g.y) < 1.4) { const kal = m.c4.t - m.t, sure = o.kit ? 5 : 10, bas = m.o.some(q => q !== o && q.is?.tur === 'imha'); if (kal < sure - (o.is ? m.t - o.is.t : 0) && b.sv >= 5) { this.gorev = 'kacis'; return false; } if (!bas) { o.kullan = true; i.egil = true; this.cevir(Math.atan2(g.x - m.c4.x, g.z - m.c4.z), -.7, dt); return true; } }
    return false;
  }

  // ---- düşman görünmüyorken
  dolas(dt, i) {
    const { m, o, b } = this, g = o.g, t = m.t, tak = m.taktik[o.takim], A = m.ag; let hedef = null, bak = null, bekle = false, kos = true;
    const yeniSes = this.sonG && t - this.sonG.t < b.hafiza;
    // kaybolan rakibe el bombası ya da kısa süre köşeyi tutma
    if (this.sonG && t - this.sonG.t > .5 && t - this.sonG.t < 3 && b.bomba && t > this.atT && this.bombaDusun(this.sonG)) return;
    if (this.sonG && t - (this.birak || -9) < (b.on ? 1.3 : .5) && o.dol < t) { this.bakilacak([this.sonG.x, this.sonG.y + 1.45, this.sonG.z], dt, .9); if (b.sv < 8 || t - this.birak < .5) return; }
    switch (this.gorev) {
      case 'saldir': {
        const s = m.sit[tak.site], tasi = o.c4;
        if (!tak.hazir) { this.nokta ??= this.rastgele(s, 17, 27, 0); hedef = this.nokta; bekle = true; bak = [s.x, s.y + 1.4, s.z]; }
        else { if (this.nokta !== null && this.asama !== tak.site) { this.asama = tak.site; this.nokta = null; this.yol = null; } if (tasi) { hedef = s.n; const kis = uz(g, s); if (kis < 26 && b.bomba && this.bombaSite(s)) return; } else { this.nokta ??= sec(m.tutma[tak.site]).n; hedef = this.nokta; if (uz(g, s) < 26 && b.bomba && this.bombaSite(s)) return; if (this.vardi) { const p = m.tutma[tak.site].find(q => q.n === this.nokta); bak = p ? this.don(p.bak) : null; if (m.bitis - t < 25 || Math.random() < dt * .06) this.nokta = null; } } kos = !(b.sessiz && uz(g, s) < 24 && m.bitis - t > 35 && tak.tarz !== 'hizli'); }
        break;
      }
      case 'c4al': hedef = A.yakin(m.c4.x, m.c4.y ?? 0, m.c4.z); break;
      case 'koru': { const c = m.c4; if (c.d !== 'kurulu') { hedef = A.yakin(g.x, g.y, g.z); break; } const si = m.sit[0].ad === c.yer ? 0 : 1; if (!this.koruN) { const l = m.tutma[si].filter(q => m.kati.acik(A.x[q.n], A.y[q.n] + 1.5, A.z[q.n], c.x, c.y + .3, c.z)); this.koruN = sec(l.length ? l : m.tutma[si]); } hedef = this.koruN.n; if (m.o.some(q => q.is?.tur === 'imha')) { hedef = A.yakin(c.x, c.y, c.z); bak = [c.x, c.y + 1, c.z]; } else if (b.sv >= 5 && c.t - t < 6) { hedef = this.uzaklas(c); } else if (this.vardi) bak = Math.sin(t * .7 + o.id) > 0 ? this.don(this.koruN.bak) : [c.x, c.y + 1.2, c.z]; break; }
      case 'savun': { this.nokta ??= (this.tp = sec(m.tutma[this.post])).n; if (this.asama !== this.post) { this.asama = this.post; this.tp = sec(m.tutma[this.post]); this.nokta = this.tp.n; this.yol = null; } hedef = this.nokta; if (this.vardi) { bak = this.don(this.tp.bak); this.durT ??= t + rast(9, 24); if (t > this.durT && b.on) { this.durT = null; this.nokta = null; } } else if (uz(g, m.sit[this.post]) < 20 && b.sessiz && yeniSes) kos = false; if (yeniSes && this.vardi) bak = [this.sonG.x, this.sonG.y + 1.45, this.sonG.z]; if (this.vardi && b.bomba && t - m.turT < 14 && t > m.turT + 3 && this.bombaBas(this.tp)) return; break; }
      case 'geriAl': { const c = m.c4; if (c.d !== 'kurulu') { hedef = A.yakin(g.x, g.y, g.z); break; } const kal = c.t - t, d = uz(g, c), ark = m.o.filter(q => q.takim === 1 && q.sag); if (b.taktik && kal > 22 && ark.length > 1 && d < 24 && d > 14 && ark.some(q => uz(q.g, c) > 30)) { hedef = A.yakin(g.x, g.y, g.z); bak = [c.x, c.y + 1.4, c.z]; } else { if (d < 24 && b.bomba && this.bombaSite(c)) return; hedef = A.yakin(c.x, c.y, c.z); if (kal < (o.kit ? 5 : 10) + d / 5.5 && b.sv >= 6) hedef = this.uzaklas(c); kos = !b.sessiz || kal < 20 || d > 18; } break; }
      case 'kacis': hedef = this.uzaklas(m.c4); if (m.c4.d !== 'kurulu') this.gorev = 'savun'; break;
      default: hedef = A.yakin(g.x, g.y, g.z);
    }
    if (m.faz === 'son' || m.faz === 'bitti') { if (this.vardi || this.nokta == null) this.nokta = this.rastgele(g, 3, 12); hedef = this.nokta; bak = null; }
    this.vardi = this.git(hedef, i, dt, false, kos);
    // bakış: ses > taktik nokta > yol üstündeki köşe
    if (this.bakSes && t - this.bakSes.t < 1.6 && (this.vardi || t - this.bakSes.t < .9)) return this.bakilacak([this.bakSes.x, this.bakSes.y, this.bakSes.z], dt, .8, i);
    if (yeniSes && b.on && !this.vardi && uz(this.sonG, g) < 30 && m.kati.acik(g.x, g.y + 1.5, g.z, this.sonG.x, this.sonG.y + 1.4, this.sonG.z)) return this.bakilacak([this.sonG.x, this.sonG.y + 1.45, this.sonG.z], dt, .7, i);
    if (this.vardi && bak) return this.bakilacak(bak, dt, .45, i); if (this.vardi) return this.bakilacak([g.x - Math.sin(g.yaw + Math.sin(t * .8 + o.id) * .02) * 5, g.y + 1.5, g.z - Math.cos(g.yaw + Math.sin(t * .8 + o.id) * .02) * 5], dt, .3, i);
    const p = this.ileriNokta(b.on ? 7 : 3.5); if (p) this.bakilacak(p, dt, .5, i);
  }
  don(l) { if (!l?.length) return null; if (this.m.t > this.don_) { this.don_ = this.m.t + rast(2, 5); this.dn = sec(l); } return l.includes(this.dn) ? this.dn : l[0]; }
  /** hareket girdisi dünya yönünde hesaplandığı için bakış serbest */
  bakilacak(p, dt, hiz, i) { const g = this.o.g, dx = p[0] - g.x, dz = p[2] - g.z, eski = g.yaw; this.cevir(Math.atan2(-dx, -dz), Math.max(-.5, Math.min(.5, Math.atan2(p[1] - g.y - gozY(g), Math.hypot(dx, dz)))), dt, hiz); if (i && this.yon) this.yonVer(i); }
  yonVer(i) { const [x, z] = this.yon, g = this.o.g, s = Math.sin(g.yaw), c = Math.cos(g.yaw); i.ileri = -s * x - c * z; i.yan = c * x - s * z; }
  ileriNokta(mes) { const A = this.m.ag, g = this.o.g; if (!this.yol) return null; let k = this.yi, d = 0; while (k < this.yol.length) { const n = this.yol[k]; d = Math.hypot(A.x[n] - g.x, A.z[n] - g.z); if (d > mes || k === this.yol.length - 1) return d < .8 ? null : [A.x[n], A.y[n] + 1.52, A.z[n]]; k++; } return null; }

  /** hedef düğüme yürü; vardıysa true */
  git(n, i, dt, acele, kos = true) {
    const { m, o } = this, A = m.ag, g = o.g, t = m.t; this.yon = null; if (n == null || n < 0) return true;
    if (Math.hypot(A.x[n] - g.x, A.z[n] - g.z) < .45 && Math.abs(A.y[n] - g.y) < 1.2) { this.yol = null; return true; }
    if (!this.yol || this.yolN !== n || t > this.yolT) { if (t < (this.araT || 0) && this.yolN === n) return false; this.araT = t + .4; const e = acele ? null : this.maliyet(); this.yol = A.sade(A.yol(A.yakin(g.x, g.y, g.z), n, e)); this.yi = 1; this.yolN = n; this.yolT = t + rast(7, 11); if (!this.yol) return true; }
    let k = this.yol[Math.min(this.yi, this.yol.length - 1)]; while (this.yi < this.yol.length - 1 && Math.hypot(A.x[k] - g.x, A.z[k] - g.z) < .4 && Math.abs(A.y[k] - g.y) < 1.1) k = this.yol[++this.yi];
    let dx = A.x[k] - g.x, dz = A.z[k] - g.z, d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    // takım arkadaşına çarpma
    for (const q of m.o) if (q !== o && q.sag && q.takim === o.takim) { const ax = g.x - q.g.x, az = g.z - q.g.z, l = Math.hypot(ax, az); if (l < .9 && l > .01 && ax * dx + az * dz < 0) { const s = (o.id < q.id ? 1 : -1) * .6; dx += -dz * s; dz += dx * s; const n_ = Math.hypot(dx, dz) || 1; dx /= n_; dz /= n_; } }
    // takılma
    this.sonP ??= { x: g.x, z: g.z, t }; if (t - this.sonP.t > .6) { if (Math.hypot(g.x - this.sonP.x, g.z - this.sonP.z) < .35 && !m.o.some(q => q === o && q.is)) { this.takil++; i.zipla = this.takil % 2 === 1; if (this.takil > 1) { this.yanla = t + .5; this.yanS = Math.random() < .5 ? 1 : -1; } if (this.takil > 3) { this.yol = null; this.takil = 0; if (this.gorev !== 'geriAl' && !o.c4) this.nokta = null; } } else this.takil = 0; this.sonP = { x: g.x, z: g.z, t }; }
    if (this.yanla > t) { const s = this.yanS; [dx, dz] = [dx * .3 - dz * s, dz * .3 + dx * s]; }
    this.yon = [dx, dz]; this.yonVer(i); i.yuru = !kos; return false;
  }
  maliyet() { const { m, o } = this, A = m.ag, e = serit(m, this.serit ?? eksen(m).yan(o.g.x, o.g.z)); const yn = m.yangin; for (const f of yn) for (let i = 0; i < A.n; i++) if (Math.hypot(A.x[i] - f.x, A.z[i] - f.z) < f.r + .4) e[i] += 6; if (this.b.taktik) for (const g of m.taktik[o.takim].goruldu.values()) if (m.t - g.t < 8 && this.gorev === 'saldir' && !m.taktik[0].hazir) for (let i = 0; i < A.n; i++) if (Math.hypot(A.x[i] - g.x, A.z[i] - g.z) < 9) e[i] += .4; return e; }
  rastgele(p, a, b, yan) { const A = this.m.ag; for (let k = 0; k < 60; k++) { const n = Math.floor(Math.random() * A.n), d = Math.hypot(A.x[n] - p.x, A.z[n] - p.z); if (A.bolge[n] === A.ana && d > a && d < b && (yan === undefined || (A.x[n] - p.x) * eksen(this.m).ux + (A.z[n] - p.z) * eksen(this.m).uz < -4)) return n; } return A.yakin(p.x, p.y || 0, p.z); }
  uzaklas(c) { if (this.uzN == null) { const A = this.m.ag; let e = 0; for (let k = 0; k < 40; k++) { const n = this.rastgele(c, 26, 60); const d = Math.hypot(A.x[n] - c.x, A.z[n] - c.z) - Math.hypot(A.x[n] - this.o.g.x, A.z[n] - this.o.g.z) * .8; if (this.uzN == null || d > e) { e = d; this.uzN = n; } } } return this.uzN; }

  // ---- el bombaları
  coz(tur, hx, hy, hz) {
    const { m, o } = this, g = o.g, yaw = Math.atan2(g.x - hx, g.z - hz), gy = g.y + gozY(g); let en = null, eu = 1e9;
    for (const gu of [1, .5]) for (let p = -10; p <= 55; p += 6) {
      const pt = p / 57.3, c = Math.cos(pt), v = atisHizi(yaw, pt, gu, { vx: 0, vy: 0, vz: 0 }), q = { tur, x: g.x - Math.sin(yaw) * c * .4, y: gy + Math.sin(pt) * .4, z: g.z - Math.cos(yaw) * c * .4, vx: v[0], vy: v[1], vz: v[2] }; if (!m.kati.acik(g.x, gy, g.z, q.x, q.y, q.z)) continue; const son = tur === 'sm' ? 3.4 : tur === 'mo' ? 2.6 : 1.6;
      for (let t = 0; t < son; t += .04) if (bombaAdim(q, .04, m.kati) && tur === 'mo' && q.carp.ny > .6) break; const d = Math.hypot(q.x - hx, (q.y - hy) * 1.5, q.z - hz); if (d < eu) { eu = d; en = { yaw, pt, gu }; }
    }
    return eu < (tur === 'sm' ? 3.2 : tur === 'fl' ? 4 : 2.6) ? en : null;
  }
  dene(tur, x, y, z) { const { m, o } = this; if (!o.bomba[tur] || o.is) return false; this.atT = m.t + rast(1, 2.5); const c = this.coz(tur, x, y, z); if (!c) return false; this.atis = { ...c, tur, t: m.t }; m.sec(o, 4, tur); return true; }
  bombaDusun(s) { const d = uz(this.o.g, s); this.atT = this.m.t + 1.2; if (d < 7 || d > 26 || Math.random() > this.b.bomba * .7) return false; for (const k of ['he', 'mo', 'fl']) if (this.dene(k, s.x, s.y + .3, s.z)) return true; return false; }
  bombaSite(s) { const { m, o } = this, d = uz(o.g, s); if (m.t < this.atT || d < 9 || d > 25 || o.dol > m.t) return false; this.atT = m.t + 1.3; for (const k of ['sm', 'fl', 'he', 'mo']) { if (!o.bomba[k] || this.denendi[k] > 2) continue; this.denendi[k] = (this.denendi[k] || 0) + 1; if (Math.random() > this.b.bomba) continue; const e = m.taktik[o.takim === 0 ? 0 : 1], a = k === 'sm' ? 5 : 3; const E = eksen(m), il = k === 'sm' && o.takim === 0 ? rast(4, 7) : rast(-a, a), yn = rast(-a, a); if (this.dene(k, s.x + E.ux * il - E.uz * yn, s.y + .3, s.z + E.uz * il + E.ux * yn)) return true; } return false; }
  bombaBas(p) { const { m } = this; if (m.t < this.atT || this.denendi.bas) return false; this.denendi.bas = 1; if (Math.random() > this.b.bomba * .5) return false; const h = sec(p.bak); for (const k of ['mo', 'he']) if (this.dene(k, h[0], h[1] - 1.4, h[2])) return true; return false; }
  bombaAt(dt) { const { m, o } = this, a = this.atis, g = o.g; o.girdi.ileri = o.girdi.yan = 0; this.cevir(a.yaw, a.pt, dt, 1); if (o.slot !== 4 || m.t - a.t > 2.6) { this.atis = null; if (o.slot === 4) m.sec(o, o.s[1] ? 1 : 2); return; } if (m.t > o.hazir + .15 && Math.abs(aci(a.yaw - g.yaw)) < .035 && Math.abs(a.pt - g.pitch) < .035 && Math.hypot(g.vx, g.vz) < .6) { m.at(o, a.yaw, a.pt, a.gu); this.atis = null; } }
}
