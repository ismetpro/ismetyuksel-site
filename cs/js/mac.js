// © İsmet Yüksel. Tüm hakları saklıdır.
// Maçın kendisi: yalnız lobi sahibinin cihazında döner. Turlar, para, silah, hasar, bomba, el bombaları.

import { S, SIRA, NO as SNO, BOMBALAR, ESYA, KARAKTER, BOTAD, slotu, hasarHesapla, sapma, desen } from './silahlar.js';
import { yeniGovde, adim, gozY, boy, BIRIM, altBul } from './hareket.js';
import { poz, isabet, adimFaz } from './poz.js';
import { Beyin, Taktik } from './bot.js';

export const DONMA = 8, TUR = 105, C4SURE = 40, KURMA = 3.2, SONRASI = 6, SATINAL = 20;
const G_EL = 800 * BIRIM * .42, rast = (a, b) => a + Math.random() * (b - a), y2 = v => Math.round(v * 100) / 100;

/** el bombası uçuşunun tek adımı; istemciler aynı işlevi çizim için kullanır. true: durdu */
export function bombaAdim(b, dt, K) {
  if (b.dur) return false;
  if (b.tur !== 'rk') b.vy -= G_EL * dt;
  const v = Math.hypot(b.vx, b.vy, b.vz), l = v * dt; if (l < 1e-6) return false;
  const h = K.isin(b.x, b.y, b.z, b.vx / v, b.vy / v, b.vz / v, l + .06);
  if (!h) { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; return false; }
  const m = Math.max(0, h.t - .06); b.x += b.vx / v * m; b.y += b.vy / v * m; b.z += b.vz / v * m; b.carp = h;
  const d = (b.vx * h.nx + b.vy * h.ny + b.vz * h.nz) * 2; b.vx = (b.vx - d * h.nx) * .45; b.vy = (b.vy - d * h.ny) * .45; b.vz = (b.vz - d * h.nz) * .45; b.x += h.nx * .01; b.y += h.ny * .01; b.z += h.nz * .01;
  if (h.ny > .7 && Math.hypot(b.vx, b.vy, b.vz) < .7) { b.dur = true; b.vx = b.vy = b.vz = 0; }
  return true;
}
export const atisHizi = (yaw, pitch, guc, o) => { const p = pitch + 10 * Math.PI / 180 * (1 - Math.abs(pitch) / (Math.PI / 2)), v = 675 * BIRIM * (.3 + .7 * guc) * 1.25, c = Math.cos(p); return [-Math.sin(yaw) * c * v + o.vx * .8, Math.sin(p) * v + Math.max(0, o.vy) * .5, -Math.cos(yaw) * c * v + o.vz * .8]; };

/** isabet hesabı için duruş: ekrandaki koşu ve eğilme pozuyla aynı gövde */
export function durus(o, g) { const h = Math.hypot(g.vx, g.vz), s = Math.sin(g.yaw), c = Math.cos(g.yaw); return { pitch: g.pitch * 57.3, egik: g.egik, hiz: h, yon: h > .3 ? Math.atan2(c * g.vx - s * g.vz, -s * g.vx - c * g.vz) : 0, faz: o.pf || 0, hava: g.yer ? 0 : 1, silah: {} }; }

export class Mac {
  /** dunya: {kati, ag, pts} · ayar: {harita, seviye, hedef} · yay(kime|null, mesaj, hizli) */
  constructor(dunya, ayar, yay) {
    this.d = dunya; this.kati = dunya.kati; this.ag = dunya.ag; this.ayar = ayar; this.yay = yay; this.t = 0; this.o = []; this.yer = []; this.gr = []; this.sis = []; this.yangin = []; this.sesler = []; this.sayac = 1;
    this.skor = [0, 0]; this.tur = 0; this.yari = 0; this.faz = 'bekle'; this.bitis = 0; this.kayip = [0, 0]; this.c4 = { d: 'yok' }; this.gecmisT = 0; this.kirli = true; this.anlik = 0;
    this.sit = ['SITE_A', 'SITE_B'].map(k => { const [x, y] = dunya.pts[k], n = this.ag.yakin(x, 0, -y); return { ad: k[5], x: this.ag.x[n], y: this.ag.y[n], z: this.ag.z[n], n }; });
    this.dog = ['A', 'B'].map(t => [1, 2, 3, 4, 5].map(i => { const [x, y] = dunya.pts[`SPAWN_${t}_${i}`]; return [x, this.ag.y[this.ag.yakin(x, 0, -y)], -y]; }));
    // doğunca yolun başladığı yöne bakılır
    this.dogYon = [0, 1].map(t => { const n = k => this.ag.yakin(...this.dog[k][2]), y = this.ag.yol(n(t), n(1 - t)); if (!y) return t ? Math.PI : 0; const [x, , z] = this.dog[t][2], k = y.find(q => Math.hypot(this.ag.x[q] - x, this.ag.z[q] - z) > 6) ?? y.at(-1); return Math.atan2(x - this.ag.x[k], z - this.ag.z[k]); });
    const ad = [...BOTAD].sort(() => Math.random() - .5), kar = [0, 1].map(t => [...KARAKTER[t]].sort(() => Math.random() - .5));
    for (let i = 0; i < 6; i++) this.o.push({ id: i, ekip: i % 2, takim: i % 2, sahip: null, ad: ad[i], botAd: ad[i], kars: [0, 1].map(t => kar[t][(i >> 1) % kar[t].length]), g: yeniGovde(), sag: false, hp: 0, zirh: 0, kask: false, kit: false, para: 800, s: {}, bomba: { he: 0, fl: 0, sm: 0, mo: 0 }, slot: 2, k: 0, ol: 0, as: 0, mvp: 0, gec: [], girdi: {}, atis: 0, sonAtis: -9, hazir: 0, dol: 0, kor: 0, veren: {}, devir: 0, son: 0, faz: 0 });
    this.taktik = [new Taktik(this, 0), new Taktik(this, 1)]; for (const o of this.o) o.beyin = new Beyin(this, o);
  }

  // ---------------------------------------------------------------- oyuncu giriş çıkış
  katil(sahip, ad, ekip = -1) {
    let o = this.o.find(q => q.sahip === sahip); if (o) return o;
    const bos = [0, 1].map(e => this.o.filter(q => q.ekip === e && q.sahip === null)); let e = ekip >= 0 && bos[ekip].length ? ekip : bos[0].length >= bos[1].length ? 0 : 1; if (!bos[e].length) return null;
    o = bos[e].find(q => q.sag) || bos[e][0]; o.sahip = sahip; o.ad = ad; o.girdi = {}; o.devir++; o.son = this.t; this.kirli = true; this.benYolla(o); this.dogur(o, true); return o;
  }
  ayril(sahip) { const o = this.o.find(q => q.sahip === sahip); if (!o) return; o.sahip = null; o.ad = o.botAd; o.girdi = {}; o.kullan = false; o.beyin.sifirla(); this.kirli = true; }
  baslat() { this.turBasla(); }

  // ---------------------------------------------------------------- tur akışı
  turBasla() {
    const yarida = this.ayar.hedef - 1; this.tur++;
    if (this.tur === yarida + 1 && this.skor[0] + this.skor[1] === yarida && !this.yari) { this.yari = 1; for (const o of this.o) { o.takim = o.ekip ^ 1; o.para = 800; o.s = {}; o.zirh = 0; o.kask = o.kit = false; o.bomba = { he: 0, fl: 0, sm: 0, mo: 0 }; o.oldu = true; } this.kayip = [0, 0]; this.olay('yari'); }
    this.faz = 'donma'; this.bitis = this.t + DONMA; this.yer = []; this.gr = []; this.sis = []; this.yangin = []; this.sesler = []; this.satinT = this.t + DONMA + SATINAL; this.turT = this.t + DONMA;
    for (const t of [0, 1]) this.o.filter(o => o.takim === t).forEach((o, i) => {
      const [x, y, z] = this.dog[t][i + 1]; if (!o.sag || o.oldu) { o.s = { 2: o.oldu || !o.s[2] ? this.silah('PST_MakarovPM') : o.s[2] }; if (!o.sag) { o.zirh = 0; o.kask = o.kit = false; o.bomba = { he: 0, fl: 0, sm: 0, mo: 0 }; } }
      for (const k of [1, 2]) if (o.s[k]) Object.assign(o.s[k], this.silah(o.s[k].id)); o.s[3] = { id: 'bicak' };
      Object.assign(o, { sag: true, hp: 100, oldu: false, c4: false, kullan: false, is: null, slot: o.s[1] ? 1 : 2, atis: 0, dol: 0, hazir: this.t + .5, kor: 0, veren: {}, gec: [], turK: 0, turHasar: 0 }); o.g = yeniGovde(x, y, z, this.dogYon[t]); o.g.yer = true; o.beyin.sifirla(); this.dogur(o);
    });
    const sal = this.o.filter(o => o.takim === 0), c = sal.find(o => o.sahip !== null && Math.random() < .5) || sal[Math.floor(Math.random() * 3)]; c.c4 = true; this.c4 = { d: 'elde', sahip: c.id };
    for (const k of this.taktik) k.yeni(); for (const o of this.o) { if (o.sahip === null) o.beyin.satinal(); this.benYolla(o); } this.kirli = true; this.olay('tur', this.tur);
  }
  turBitir(takim, neden) {
    if (this.faz === 'son' || this.faz === 'bitti') return; const e = this.o.find(o => o.takim === takim).ekip; this.skor[e]++;
    for (const t of [0, 1]) { const kz = t === takim, ek = kz ? { sure: 3250, bomba: 3500, imha: 3500, yok: 3250 }[neden] : [1400, 1900, 2400, 2900, 3400][Math.min(4, this.kayip[t])] + (t === 0 && this.kuruldu ? 800 : 0); this.kayip[t] = kz ? Math.max(0, this.kayip[t] - 1) : this.kayip[t] + 1; for (const o of this.o) if (o.takim === t) this.para(o, !kz && t === 0 && o.sag && neden === 'sure' ? 0 : ek); }
    const en = this.o.filter(o => o.takim === takim).sort((a, b) => (b.id === this.kahraman) - (a.id === this.kahraman) || b.turK - a.turK || b.turHasar - a.turHasar)[0]; en.mvp++;
    this.faz = 'son'; this.bitis = this.t + SONRASI; this.kuruldu = false; this.kahraman = -1; this.sonuc = { ekip: e, takim, neden }; this.kirli = true; this.olay('sonuc', takim, neden, en.id);
    if (this.skor[e] >= this.ayar.hedef) { this.faz = 'bitti'; this.bitis = this.t + 14; this.kazanan = e; }
  }
  para(o, n) { o.para = Math.max(0, Math.min(16000, o.para + n)); this.benYolla(o); }
  silah(id) { return { id, sarj: S[id].sarj, yedek: S[id].yedek }; }

  // ---------------------------------------------------------------- iletişim
  olay(...a) { this.olaylar ??= []; this.olaylar.push(a); }
  dogur(o, devral) { if (o.sahip !== null) { o.devir++; this.yay(o.sahip, { t: 'dog', id: o.id, dv: o.devir, p: [o.g.x, o.g.y, o.g.z, o.g.yaw, o.g.pitch], devral: !!devral }); } }
  benYolla(o) { if (o.sahip !== null) o.benKirli = true; }
  ben(o) { return { t: 'ben', id: o.id, hp: o.hp, z: o.zirh, kk: o.kask, kit: o.kit, para: o.para, s: [1, 2].map(k => o.s[k] ? [SNO[o.s[k].id], o.s[k].sarj, o.s[k].yedek] : 0), b: o.bomba, c4: o.c4, slot: o.slot, el: o.el, dol: o.dol > this.t ? y2(o.dol - this.t) : 0, sag: o.sag, is: o.is ? [o.is.tur, y2(o.is.sure), y2(this.t - o.is.t)] : 0 }; }
  mac() { return { t: 'mac', harita: this.ayar.harita, hedef: this.ayar.hedef, sv: this.ayar.seviye, skor: this.skor, tur: this.tur, yari: this.yari, faz: this.faz, kal: y2(this.bitis - this.t), sat: y2(Math.max(0, this.satinT - this.t)), kz: this.kazanan, c4: this.c4Bilgi(), o: this.o.map(o => [o.id, o.ad, o.ekip, o.takim, o.sahip === null ? 1 : 0, o.kars[o.takim], o.k, o.ol, o.as, o.para, o.mvp, o.sag ? 1 : 0, o.c4 ? 1 : 0]), yer: this.yer.map(y => [y.n, y.tur, y2(y.x), y2(y.y), y2(y.z), y.yaw]) }; }
  c4Bilgi() { const c = this.c4; return c.d === 'kurulu' ? [c.d, y2(c.x), y2(c.y), y2(c.z), y2(c.t - this.t), c.yer] : c.d === 'yerde' || c.d === 'imha' || c.d === 'patladi' ? [c.d, y2(c.x), y2(c.y), y2(c.z)] : [c.d]; }
  anlikYay() {
    const b = o => (o.g.egik > .5 ? 1 : 0) | (o.g.yer ? 2 : 0) | (o.dol > this.t ? 4 : 0) | (o.zoom ? 8 : 0) | (o.is ? 16 : 0) | (o.sag ? 32 : 0);
    this.yay(null, { t: 's', z: y2(this.t * 1), o: this.o.map(o => [y2(o.g.x), y2(o.g.y), y2(o.g.z), Math.round(o.g.yaw * 1000) / 1000, Math.round(o.g.pitch * 1000) / 1000, b(o), this.elde(o), y2(o.g.vx), y2(o.g.vz), o.hp]) }, true);
  }
  elde(o) { return o.slot === 4 ? 'g' + (o.el || 'he') : o.slot === 5 ? 'c4' : SNO[o.s[o.slot]?.id || 'bicak']; }

  /** oyuncudan gelen */
  al(sahip, m) {
    const o = this.o.find(q => q.sahip === sahip); if (!o || !m) return; const sayi = (...a) => a.every(Number.isFinite); o.son = this.t;
    if (m.t === 'k') {
      if (!o.sag || m.dv !== o.devir || !Array.isArray(m.p) || !sayi(...m.p) || m.p.length < 8) return; const g = o.g, dt = Math.max(.02, this.t - (o.kT || 0)), d = Math.hypot(m.p[0] - g.x, m.p[2] - g.z);
      if (d > 9 * Math.min(dt, 1) + 1.2 || (this.faz === 'donma' && d > .6)) { this.dogur(o); return; }
      o.kT = this.t;[g.x, g.y, g.z, g.yaw, g.pitch, g.vx, g.vy, g.vz] = m.p; g.egik = m.b & 1 ? 1 : 0; g.yer = !!(m.b & 2); o.zoom = !!(m.b & 8); o.yuru = !!(m.b & 4); this.adimSesi(o, d);
    } else if (m.t === 'ates') { if (Array.isArray(m.y) && m.y.length <= 9 && m.y.every(v => Array.isArray(v) && sayi(...v)) && sayi(m.z)) this.ates(o, m.y, m.z); }
    else if (m.t === 'sec') this.sec(o, m.n, m.el); else if (m.t === 'dol') this.doldur(o); else if (m.t === 'al') this.satinal(o, String(m.id)); else if (m.t === 'kul') o.kullan = !!m.v;
    else if (m.t === 'at' && sayi(m.y, m.p, m.g)) this.at(o, m.y, m.p, Math.min(1, Math.max(0, m.g))); else if (m.t === 'birak') this.birakEl(o); else if (m.t === 'topla') this.topla(o, m.n);
  }

  // ---------------------------------------------------------------- silah kullanımı
  sec(o, n, el) {
    if (!o.sag) return; if (n === 4) { const v = el && o.bomba[el] ? el : Object.keys(BOMBALAR).find(k => o.bomba[k]); if (!v) return; o.el = v; } else if (n === 5 ? !o.c4 : !o.s[n]) return;
    if (o.slot === n && n !== 4) return; o.slot = n; o.dol = 0; o.atis = 0; o.zoom = false; o.hazir = this.t + (n === 1 ? .75 : .5); this.benYolla(o);
  }
  doldur(o) {
    const w = o.s[o.slot]; if (!o.sag || o.slot > 2 || !w || o.dol > this.t || w.sarj >= S[w.id].sarj || w.yedek <= 0) return false;
    o.dol = this.t + S[w.id].doldur; o.dolW = w; o.zoom = false; this.benYolla(o); this.olay('dol', o.id); return true;
  }
  ates(o, yonler, z, ek = 1) {
    if (!o.sag || this.faz === 'donma' || this.faz === 'bekle' || o.slot > 3 || o.is) return false; const y = o.s[o.slot], w = S[y.id], ara = 60 / w.rpm;
    if (this.t < o.hazir - .1 || this.t - o.sonAtis < ara * .82 || o.dol > this.t) return false;
    if (!w.yakin) { if (y.sarj <= 0) return false; y.sarj--; } this.benYolla(o);
    o.sonAtis = Math.max(o.sonAtis + ara * .82, this.t - .04); const g = o.g, ox = g.x, oy = g.y + gozY(g), oz = g.z, iz = []; this.sesler.push({ x: ox, y: oy, z: oz, r: w.yakin ? 6 : 60 * (w.susturucu || 1), t: this.t, id: o.id, takim: o.takim, tur: 'ates' });
    const gecik = o.sahip === null || o.sahip === 'ben' ? Math.max(0, Math.min(.12, this.t - z)) : Math.max(0, Math.min(.35, this.t - z));
    if (w.roket) { const [a, b, c] = yonler[0], l = Math.hypot(a, b, c) || 1; this.firlat(o, 'rk', ox + a / l * .6, oy + b / l * .6, oz + c / l * .6, a / l * 45, b / l * 45, c / l * 45); this.olay('ates', o.id, SNO[w.id], []); return true; }
    for (let i = 0; i < Math.min(yonler.length, w.sacma); i++) { const v = yonler[i], l = Math.hypot(...v) || 1; iz.push(...this.mermi(o, w, ox, oy, oz, v[0] / l, v[1] / l, v[2] / l, gecik, ek)); }
    this.olay('ates', o.id, SNO[w.id], iz); return true;
  }
  geride(o, gecik) { if (gecik < .01 || !o.gec.length) return o.g; const z = this.t - gecik, H = o.gec; for (let i = H.length - 1; i > 0; i--) if (H[i - 1].t <= z) { const a = H[i - 1], b = H[i], k = Math.min(1, (z - a.t) / (b.t - a.t || 1)); return { ...o.g, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: b.yaw, pitch: b.pitch, egik: b.egik }; } return o.g; }
  mermi(o, w, x, y, z, dx, dy, dz, gecik, ek) {
    let uz = 0; const iz = [], vuru = new Set(), en = w.yakin || 180, GUC = { tabanca: .5, hafif: .65, tufek: 1, nisanci: 1.5, pompa: .3, agir: 1.2, bicak: 0 }[w.tur];
    const kur = this.o.filter(q => q !== o && q.sag).map(q => ({ q, g: this.geride(q, gecik) })).filter(({ g }) => { const ax = g.x - x, ay = g.y + .9 - y, az = g.z - z, t = ax * dx + ay * dy + az * dz; return t > -1 && Math.hypot(ax - dx * t, ay - dy * t, az - dz * t) < 1.4; }).map(k => ({ ...k, pz: poz(durus(k.q, k.g)) }));
    for (let kat = 0; kat < 4; kat++) {
      const h = this.kati.isin(x, y, z, dx, dy, dz, en - uz), m = h ? h.t : en - uz, V = [];
      for (const k of kur) { if (vuru.has(k.q)) continue; const r = isabet(k.g, k.pz, x, y, z, dx, dy, dz, m + (w.yakin ? .3 : 0)); if (r) V.push([r, k.q]); }
      V.sort((a, b) => a[0].t - b[0].t);
      for (const [r, q] of V) { vuru.add(q); const arka = w.yakin && (Math.sin(q.g.yaw) * dx + Math.cos(q.g.yaw) * dz) < -.6; iz.push([y2(x + dx * r.t), y2(y + dy * r.t), y2(z + dz * r.t), 9]); if (q.takim !== o.takim) this.hasar(q, o, w, ...hasarHesapla(w, r.bolge, uz + r.t, q.zirh, q.kask, ek * (arka ? 4 : 1)), r.bolge, kat > 0); if (w.yakin) return iz; ek *= .6; }
      if (!h) { iz.push([y2(x + dx * m), y2(y + dy * m), y2(z + dz * m), 8]); break; }
      iz.push([y2(x + dx * m), y2(y + dy * m), y2(z + dz * m), h.s, Math.round(h.nx * 100) / 100, Math.round(h.ny * 100) / 100, Math.round(h.nz * 100) / 100]); if (w.yakin) break;
      const kal = [.16, .14, .7, 0, 1, 1][h.s] * GUC; if (kal < .02 || h.s > 5) break;                          // delme: arkadan bakan ışınla kalınlık ölç
      const px = x + dx * (m + kal), py = y + dy * (m + kal), pz = z + dz * (m + kal), g = this.kati.isin(px, py, pz, -dx, -dy, -dz, kal); if (!g) break; const ka = kal - g.t; if (ka < .008) break;
      ek *= Math.max(.12, .72 - ka * .7 / GUC); uz += m + ka; x += dx * (m + ka + .01); y += dy * (m + ka + .01); z += dz * (m + ka + .01);
    }
    return iz;
  }
  hasar(q, o, w, can, zirh, bolge, delik) {
    if (!q.sag || this.faz === 'bitti') return; can = Math.min(can, q.hp); q.hp -= can; q.zirh = Math.max(0, q.zirh - zirh); if (!q.zirh) q.kask = false; q.g.yavas = Math.max(q.g.yavas, w.tur === 'bicak' || !w.tur ? 0 : .35);
    if (o && o !== q) { q.veren[o.id] = (q.veren[o.id] || 0) + can; o.turHasar += can; if (o.sahip !== null) this.yay(o.sahip, { t: 'vur', id: q.id, b: bolge, h: can, ol: q.hp <= 0 }); }
    if (q.sahip !== null) this.yay(q.sahip, { t: 'yara', h: can, b: bolge, k: o ? [y2(o.g.x), y2(o.g.y + 1.5), y2(o.g.z)] : 0, yv: q.g.yavas }); else q.beyin.vuruldu(o); this.benYolla(q);
    if (q.hp <= 0) this.oldur(q, o, w, bolge === 'kafa', delik);
  }
  oldur(q, o, w, kafadan, delik) {
    q.sag = false; q.hp = 0; q.ol++; q.is = null; q.dol = 0; this.kirli = true;
    if (o && o !== q) { if (o.takim !== q.takim) { o.k++; o.turK++; this.para(o, w.odul ?? 300); } } let yar = -1; for (const [id, h] of Object.entries(q.veren)) if (+id !== o?.id && h > 40) { yar = +id; this.o[id].as++; }
    this.olay('olum', q.id, o ? o.id : -1, w.id, kafadan ? 1 : 0, delik ? 1 : 0, yar, o ? y2(Math.atan2(q.g.x - o.g.x, q.g.z - o.g.z)) : 0);
    const b = q.s[1] || (q.s[2] && S[q.s[2].id].fiyat > 250 ? q.s[2] : null); if (b) this.dusur(q, b); if (q.c4) this.c4Dusur(q); q.s = { 3: { id: 'bicak' } }; q.zirh = 0; q.kask = q.kit = false; q.bomba = { he: 0, fl: 0, sm: 0, mo: 0 }; q.slot = 3; this.benYolla(q);
    for (const t of this.taktik) t.olum(q, o); this.bittiMi();
  }
  bittiMi() {
    if (this.faz !== 'canli' && this.faz !== 'bomba') return; const [a, b] = [0, 1].map(t => this.o.some(o => o.takim === t && o.sag));
    if (!b) this.turBitir(0, 'yok'); else if (!a && this.faz !== 'bomba') this.turBitir(1, 'yok');
  }
  dusur(o, w) { const g = o.g, a = g.yaw, x = g.x - Math.sin(a) * .5, z = g.z - Math.cos(a) * .5, ok = this.kati.acik(g.x, g.y + 1, g.z, x, g.y + 1, z), px = ok ? x : g.x, pz = ok ? z : g.z; this.yer.push({ n: this.sayac++, tur: SNO[w.id], w, x: px, y: altBul(this.kati, px, g.y + 1, pz, 12) ?? g.y, z: pz, yaw: y2(rast(0, 6.28)), t: this.t }); if (this.yer.length > 14) this.yer.shift(); this.kirli = true; }
  c4Dusur(o) { o.c4 = false; const g = o.g; this.c4 = { d: 'yerde', x: g.x - Math.sin(g.yaw) * .4, y: altBul(this.kati, g.x, g.y + 1, g.z, 12) ?? g.y, z: g.z - Math.cos(g.yaw) * .4, atan: o.id, at: this.t }; this.kirli = true; this.olay('c4dus'); }
  birakEl(o) { if (!o.sag) return; if (o.slot === 5 && o.c4) { this.c4Dusur(o); o.slot = 3; this.sec(o, o.s[1] ? 1 : 2); } else if (o.slot < 3 && o.s[o.slot]) { const w = o.s[o.slot]; delete o.s[o.slot]; this.dusur(o, w); this.yer.at(-1).atan = o.id; const k = o.slot; o.slot = 9; this.sec(o, k === 1 && o.s[2] ? 2 : o.s[1] ? 1 : 3); } this.benYolla(o); }
  topla(o, n) { const i = this.yer.findIndex(y => y.n === n); if (i < 0 || !o.sag) return; const y = this.yer[i]; if (Math.hypot(y.x - o.g.x, y.z - o.g.z) > 2.4 || Math.abs(y.y - o.g.y) > 2) return; const k = slotu(y.w.id), e = o.s[k]; this.yer.splice(i, 1); o.s[k] = y.w; if (e) { this.dusur(o, e); this.yer.at(-1).atan = o.id; } o.slot = 9; this.sec(o, k); this.kirli = true; this.benYolla(o); this.olay('topla', o.id); }

  satinal(o, id) {
    if (!o.sag || (this.faz !== 'donma' && !(this.t < this.satinT && Math.hypot(o.g.x - this.dog[o.takim][2][0], o.g.z - this.dog[o.takim][2][2]) < 13))) return false;
    const w = S[id];
    if (w && w.fiyat) { const k = slotu(id); if (o.para < w.fiyat || o.s[k]?.id === id) return false; o.para -= w.fiyat; if (o.s[k]) { const e = o.s[k]; if (S[e.id].fiyat > 250) this.dusur(o, e); } o.s[k] = this.silah(id); if (o.slot === k || k === 1) { o.slot = 9; this.sec(o, k); } }
    else if (BOMBALAR[id]) { const b = BOMBALAR[id]; if (o.para < b.fiyat || o.bomba[id] >= b.en || Object.values(o.bomba).reduce((a, c) => a + c) >= 4) return false; o.para -= b.fiyat; o.bomba[id]++; }
    else if (id === 'yelek') { if (o.para < 650 || o.zirh >= 100) return false; o.para -= 650; o.zirh = 100; }
    else if (id === 'kask') { const f = o.zirh >= 100 ? 350 : 1000; if (o.kask && o.zirh >= 100 || o.para < f) return false; o.para -= f; o.zirh = 100; o.kask = true; }
    else if (id === 'kit') { if (o.kit || o.takim !== 1 || o.para < 400) return false; o.para -= 400; o.kit = true; } else return false;
    this.benYolla(o); this.kirli = true; if (o.sahip !== null) this.yay(o.sahip, { t: 'aldi', id }); return true;
  }

  // ---------------------------------------------------------------- el bombaları
  at(o, yaw, pitch, guc) {
    if (!o.sag || o.slot !== 4 || !o.bomba[o.el] || this.faz === 'donma' || this.t < o.hazir - .1) return false; const tur = o.el, g = o.g, c = Math.cos(pitch), dx = -Math.sin(yaw) * c, dy = Math.sin(pitch), dz = -Math.cos(yaw) * c, y = g.y + gozY(g); o.bomba[tur]--;
    const h = this.kati.isin(g.x, y, g.z, dx, dy, dz, .5), m = h ? Math.max(0, h.t - .1) : .4, v = atisHizi(yaw, pitch, guc, g); this.firlat(o, tur, g.x + dx * m, y + dy * m, g.z + dz * m, ...v); this.olay('at', o.id);
    o.slot = 9; const k = Object.keys(BOMBALAR).find(q => o.bomba[q]); this.sec(o, o.s[1] ? 1 : o.s[2] ? 2 : 3); this.benYolla(o); return true;
  }
  firlat(o, tur, x, y, z, vx, vy, vz) { const b = { n: this.sayac++, tur, x, y, z, vx, vy, vz, t: 0, sahip: o.id, sek: 0 }; this.gr.push(b); this.olay('gr', b.n, tur, [x, y, z, vx, vy, vz].map(v => Math.round(v * 1000) / 1000)); }
  patlat(b) {
    b.bitti = true; const { x, y, z, tur } = b, o = this.o[b.sahip]; this.olay('pat', b.n, tur, y2(x), y2(y), y2(z)); this.sesler.push({ x, y, z, r: 50, t: this.t, id: b.sahip, takim: o.takim, tur: 'pat' });
    if (tur === 'he' || tur === 'rk') this.alan(x, y, z, tur === 'he' ? 98 : 150, tur === 'he' ? 8.9 : 7, o, { id: tur, odul: 300, delme: .6 });
    else if (tur === 'fl') { for (const q of this.o) if (q.sag) { const e = q.g.y + gozY(q.g), d = Math.hypot(x - q.g.x, y - e, z - q.g.z); if (d > 40 || !this.kati.acik(q.g.x, e, q.g.z, x, y + .1, z) || this.sisVar(q.g.x, e, q.g.z, x, y, z)) continue; const c = Math.cos(q.g.pitch), k = (-Math.sin(q.g.yaw) * c * (x - q.g.x) + Math.sin(q.g.pitch) * (y - e) - Math.cos(q.g.yaw) * c * (z - q.g.z)) / (d || 1), s = (k > .6 ? 4.4 : k > .1 ? 2.6 : k > -.4 ? 1.2 : .5) * Math.max(.15, 1 - d / 42); q.kor = Math.max(q.kor, this.t + s * .8); if (q.sahip !== null) this.yay(q.sahip, { t: 'kor', s: y2(s) }); } }
    else if (tur === 'sm') { const s = { x, y: y + 1.2, z, r: 3.7, bas: this.t, son: this.t + 18 }; this.sis.push(s); this.yangin = this.yangin.filter(f => { const k = Math.hypot(f.x - x, f.z - z) < 5 && Math.abs(f.y - y) < 2.5; if (k) this.olay('son', f.n); return !k; }); }
    else if (tur === 'mo') { if (this.sis.some(s => Math.hypot(s.x - x, s.z - z) < 4)) return; const zem = altBul(this.kati, x, y + .3, z, 6); if (zem === null) return; this.yangin.push({ n: b.n, x, y: zem, z, r: 3.4, bas: this.t, son: this.t + 7, sahip: b.sahip, tik: 0 }); this.olay('yan', b.n, y2(x), y2(zem), y2(z)); }
  }
  alan(x, y, z, guc, r, o, w) { for (const q of this.o) { if (!q.sag || (o && q !== o && q.takim === o.takim)) continue; const g = q.g, d = Math.hypot(g.x - x, g.y + .9 - y, g.z - z); if (d > r || !(this.kati.acik(x, y + .15, z, g.x, g.y + .9, g.z) || this.kati.acik(x, y + .15, z, g.x, g.y + 1.6, g.z))) continue; let h = guc * Math.exp(-((d / r) ** 2) * 3.2); const zr = Math.min(q.zirh, h * .2); if (q.zirh > 0) h *= w.delme; if (h >= 1) this.hasar(q, o, w, Math.round(h), Math.ceil(zr), 'gogus'); } }
  sisVar(ax, ay, az, bx, by, bz) { const dx = bx - ax, dy = by - ay, dz = bz - az, L = dx * dx + dy * dy + dz * dz || 1; for (const s of this.sis) { if (this.t - s.bas < .5) continue; const t = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.y - ay) * dy + (s.z - az) * dz) / L)); if (Math.hypot(ax + dx * t - s.x, (ay + dy * t - s.y) * 1.3, az + dz * t - s.z) < s.r * .82) return true; } return false; }

  // ---------------------------------------------------------------- her adım
  adimSesi(o, d) { o.faz += d; if (o.g.yer && !o.yuru && o.g.egik < .5 && o.faz > 1.9) { o.faz = 0; if (Math.hypot(o.g.vx, o.g.vz) > 3) this.sesler.push({ x: o.g.x, y: o.g.y, z: o.g.z, r: 24, t: this.t, id: o.id, takim: o.takim, tur: 'adim' }); } }
  adim(dt) {
    this.t += dt; const t = this.t, donuk = this.faz === 'donma';
    // zaman
    if (this.faz === 'donma' && t >= this.bitis) { this.faz = 'canli'; this.bitis = t + TUR; this.kirli = true; this.olay('basla'); }
    else if (this.faz === 'canli' && t >= this.bitis) this.turBitir(1, 'sure');
    else if (this.faz === 'bomba' && this.c4.d === 'kurulu' && t >= this.c4.t) { const c = this.c4; c.d = 'patladi'; this.olay('c4pat', y2(c.x), y2(c.y), y2(c.z)); this.turBitir(0, 'bomba'); for (const q of this.o) if (q.sag) { const d = Math.hypot(q.g.x - c.x, q.g.z - c.z), h = 480 * Math.exp(-((d / 19) ** 2)); if (h > 1) this.hasar(q, null, { id: 'c4', tur: '' }, Math.round(q.zirh ? h * .6 : h), 20, 'gogus'); } }
    else if (this.faz === 'son' && t >= this.bitis) this.turBasla();
    else if (this.faz === 'bitti' && t >= this.bitis) { this.faz = 'kapandi'; this.kirli = true; }
    // botlar
    for (const k of this.taktik) k.adim(dt);
    for (const o of this.o) {
      if (o.sag && o.sahip === null) { o.beyin.adim(dt); const x = o.g.x, z = o.g.z, w = S[o.s[o.slot]?.id] || { hiz: 245 }; o.yuru = o.girdi.yuru; adim(o.g, { ...o.girdi, donuk: donuk || !!o.is }, dt, this.kati, w.hiz * (o.zoom ? .6 : 1), this.ag.sinir); this.adimSesi(o, Math.hypot(o.g.x - x, o.g.z - z)); if (o.g.dustu > 14.7) this.hasar(o, null, { id: 'dus', tur: '' }, Math.round((o.g.dustu - 14.7) * 11), 0, 'bacak'); }
      else if (o.sag) { o.g.yavas = Math.max(0, o.g.yavas - dt); if (t - o.son > 8) { this.ayril(o.sahip); continue; } }
      // şarjör ve geri tepme
      if (o.dol && t >= o.dol) { const w = o.dolW, s = S[w.id], n = Math.min(s.sarj - w.sarj, w.yedek); w.sarj += n; w.yedek -= n; o.dol = 0; this.benYolla(o); }
      if (t - o.sonAtis > .12 && o.atis > 0) o.atis = Math.max(0, o.atis - dt * 14);
      if (o.sag && !this.isle(o)) o.is = null;
      // yerden alma
      if (o.sag) { const g = o.g; if (this.c4.d === 'yerde' && o.takim === 0 && Math.hypot(this.c4.x - g.x, this.c4.z - g.z) < 1 && Math.abs(this.c4.y - g.y) < 1.5 && !(this.c4.atan === o.id && t - this.c4.at < 2)) { o.c4 = true; this.c4 = { d: 'elde', sahip: o.id }; this.kirli = true; this.benYolla(o); this.olay('c4al', o.id); } if (this.faz !== 'donma') for (const y of this.yer) if (!o.s[slotu(y.w.id)] && Math.hypot(y.x - g.x, y.z - g.z) < .8 && Math.abs(y.y - g.y) < 1.2 && !(y.atan === o.id && t - y.t < 2)) { this.topla(o, y.n); break; } }
    }
    if (t - this.gecmisT > .03) { const gt = t - this.gecmisT; this.gecmisT = t; for (const o of this.o) { if (o.sag) { const q = durus(o, o.g); o.pf = (o.pf || 0) + q.hiz * gt * adimFaz(q.hiz, q.yon, q.egik); } o.gec.push({ t, x: o.g.x, y: o.g.y, z: o.g.z, yaw: o.g.yaw, pitch: o.g.pitch, egik: o.g.egik }); if (o.gec.length > 20) o.gec.shift(); } }
    // el bombaları
    for (const b of this.gr) {
      b.t += dt; const c = bombaAdim(b, dt, this.kati); if (c) b.sek++;
      if (b.tur === 'rk') { let v = c || b.t > 4; if (!v) for (const q of this.o) if (q.sag && q.id !== b.sahip && Math.hypot(q.g.x - b.x, q.g.y + 1 - b.y, q.g.z - b.z) < .9) v = true; if (v) this.patlat(b); }
      else if (b.tur === 'mo' ? (c && b.carp.ny > .6) || b.t > 2.6 : b.tur === 'sm' ? (b.dur && b.t > 1) || b.t > 4 : b.t > 1.6) this.patlat(b);
    }
    this.gr = this.gr.filter(b => !b.bitti); this.sis = this.sis.filter(s => t < s.son); this.sesler = this.sesler.filter(s => t - s.t < .6);
    for (const f of this.yangin) if (t > f.bas + .3 && t > f.tik) { f.tik = t + .25; const s = this.o[f.sahip]; for (const q of this.o) if (q.sag && (q.takim !== s.takim || q === s) && Math.abs(q.g.y - f.y) < 1.4 && Math.hypot(q.g.x - f.x, q.g.z - f.z) < Math.min(f.r, 1 + (t - f.bas) * 3) && this.kati.acik(f.x, f.y + .5, f.z, q.g.x, q.g.y + .5, q.g.z)) this.hasar(q, s, { id: 'mo', tur: '', odul: 300 }, 9, 0, 'bacak'); }
    this.yangin = this.yangin.filter(f => t < f.son);
    // yayın
    if ((this.anlik += dt) > 1 / 30) { this.anlik = Math.min(this.anlik - 1 / 30, 1 / 30); this.anlikYay(); }
    if (this.kirli || t - (this.macT || 0) > 2) { this.kirli = false; this.macT = t; this.yay(null, this.mac()); }
    if (this.olaylar?.length) { this.yay(null, { t: 'o', z: y2(t), e: this.olaylar }); this.olaylar = []; }
    for (const o of this.o) if (o.benKirli) { o.benKirli = false; if (o.sahip !== null) this.yay(o.sahip, this.ben(o)); }
  }
  /** bomba kurma / imha; sürüyorsa true */
  isle(o) {
    const g = o.g, t = this.t; if (!o.kullan || (this.faz !== 'canli' && this.faz !== 'bomba') || !g.yer) { if (o.is) { this.benYolla(o); if (o.is.tur === 'imha') this.c4.imha = null; } return false; }
    if (o.is && Math.hypot(g.x - o.is.x, g.z - o.is.z) > .35) { this.benYolla(o); return false; }
    if (o.takim === 0 && o.c4 && this.faz === 'canli') { const s = this.sitede(g); if (!s) return false; if (!o.is) { o.is = { tur: 'kur', t, sure: KURMA, x: g.x, z: g.z }; if (o.slot !== 5) this.sec(o, 5); this.benYolla(o); this.olay('kuruyor', o.id); } if (t - o.is.t >= KURMA) { o.c4 = false; o.is = null; o.kullan = false; this.c4 = { d: 'kurulu', x: g.x - Math.sin(g.yaw) * .35, y: g.y, z: g.z - Math.cos(g.yaw) * .35, t: t + C4SURE, yer: s.ad }; this.faz = 'bomba'; this.bitis = t + C4SURE; this.kuruldu = true; this.para(o, 300); o.slot = 9; this.sec(o, o.s[1] ? 1 : 2); this.kirli = true; this.olay('kuruldu', o.id, s.ad); return false; } return true; }
    if (o.takim === 1 && this.c4.d === 'kurulu' && Math.hypot(this.c4.x - g.x, this.c4.z - g.z) < 1.5 && Math.abs(this.c4.y - g.y) < 1.5) { if (!o.is) { if (this.o.some(q => q !== o && q.is?.tur === 'imha')) return false; o.is = { tur: 'imha', t, sure: o.kit ? 5 : 10, x: g.x, z: g.z }; this.benYolla(o); this.olay('imha', o.id); this.sesler.push({ x: g.x, y: g.y, z: g.z, r: 18, t, id: o.id, takim: 1, tur: 'imha' }); } if (t - o.is.t >= o.is.sure) { this.c4.d = 'imha'; o.is = null; this.para(o, 300); this.kahraman = o.id; this.kirli = true; this.olay('imhaoldu', o.id); this.turBitir(1, 'imha'); return false; } return true; }
    return false;
  }
  sitede(g) { return this.sit.find(s => Math.hypot(s.x - g.x, s.z - g.z) < 3.6 && Math.abs(s.y - g.y) < 1.6); }

  // ---------------------------------------------------------------- lobi sahibi değişirse
  kaydet() { return { ayar: this.ayar, skor: this.skor, tur: this.tur, yari: this.yari, kayip: this.kayip, o: this.o.map(o => ({ ad: o.ad, botAd: o.botAd, ekip: o.ekip, sahip: o.sahip, kars: o.kars, para: o.para, k: o.k, ol: o.ol, as: o.as, mvp: o.mvp })) }; }
  geriYukle(k, eslestir) { this.skor = k.skor; this.tur = Math.max(0, k.tur - 1); this.yari = k.yari; this.kayip = k.kayip; k.o.forEach((e, i) => { const o = this.o[i]; Object.assign(o, { botAd: e.botAd, ad: e.botAd, ekip: e.ekip, takim: e.ekip ^ this.yari, kars: e.kars, para: Math.max(e.para, 2000), k: e.k, ol: e.ol, as: e.as, mvp: e.mvp }); const s = eslestir(e.sahip); if (s !== undefined && s !== null) { o.sahip = s; o.ad = e.ad; o.son = 0; } }); }
}
