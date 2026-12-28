// Kor Obası simülasyonu: saniyede 10 adım, yalnız oyunu yöneten cihazda çalışır. Çizimden habersizdir.
import { KAY, HALKLAR, BTIP, YTIP, BINA, CAG, KTIP, KTIPLER, ENNUF, DT, TEK, TEKL, TEM, YASAM, ANITSURE, cagKat, yasla, birim, binaCan } from './veri.js';
export const rastgele = t => () => { t |= 0; t = t + 0x6D2B79F5 | 0; let r = Math.imul(t ^ t >>> 15, 1 | t); r = r + Math.imul(r ^ r >>> 7, 61 | r) ^ r; return ((r ^ r >>> 14) >>> 0) / 4294967296; };
const TAS = 10, HZ = { y: .62, o: .58, a: .58, t: .54 }, GT = { y: 'saban', o: 'balta', a: 'kazma', t: 'kazma' };
export class Sim {
  constructor(oy, tohum) { // oy: [{ad, halk, takim, renk}]
    this.t = 0; this.adim = 0; this.sonId = 1; this.tohum = tohum; this.r = rastgele(tohum); this.N = oy.length > 2 ? 240 : 192; const N = this.N;
    this.dolu = new Uint8Array(N * N); this.v = new Map(); this.b = []; this.y = []; this.k = []; this.mermi = []; this.olay = []; this.kdeg = new Map(); this.bitti = null;
    this.g = N >> 1; this.o = oy.map((q, i) => ({ i, ...q, kay: { y: 250, o: 250, a: 100, t: 100 }, cag: 1, nuf: 0, nmax: 0, yen: false, tek: new Set(), fi: { ...TEM }, gor: new Uint8Array(this.g * this.g), ist: { uretim: 0, oldur: 0, kayip: 0, topla: 0 } }));
    this.aG = new Float32Array(N * N); this.aP = new Int32Array(N * N); this.aS = new Uint32Array(N * N); this.aK = new Uint32Array(N * N); this.sn = 0; this.gt = 255; this.dug = 0; this.yolSira = []; this.hucre = new Map(); this.kur();
  }
  dost(a, b) { return a == b || this.o[a].takim == this.o[b].takim; }
  sev(O, k) { const q = O.tek; return q.has(k + 3) ? 3 : q.has(k + 2) ? 2 : q.has(k + 1) ? 1 : 0; }
  // ---- harita
  kur() {
    const N = this.N, r = this.r, n = this.o.length, R = N * (n > 2 ? .36 : .35), a0 = r() * 6.283, M = N / 2; this.bas = [];
    const bos = (x, z, b, p = 0) => { const q = b / 2 + p; for (let i = Math.floor(z - q); i < z + q; i++) for (let j = Math.floor(x - q); j < x + q; j++) if (i < 2 || j < 2 || i >= N - 2 || j >= N - 2 || this.dolu[i * N + j]) return false; return true; };
    const kaynak = (t, x, z, p = 0) => { x = Math.round(x); z = Math.round(z); if (KTIP[t].b % 2) { x += .5; z += .5; } if (bos(x, z, KTIP[t].b, p)) return this.kaynakEkle(t, x, z); };
    const pl = []; for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283, x = Math.round(M + Math.cos(a) * R) + .5, z = Math.round(M + Math.sin(a) * R) + .5; this.bas.push([x, z, a]); }
    // her başlangıçta aynı düzen, döndürülmüş
    const duzen = [['calimeyve', 11, 2.2], ['altin', 13, .9], ['altin', 24, -1.2], ['tas', 15, -.5], ['tas', 27, 1.5]], kor = [[17, 3.0, 26], [19, -2.2, 26], [30, 0.2, 30], [33, 2.4, 30]];
    this.bas.forEach(([x, z, a], i) => { this.binaEkle(i, 'sehir', x, z, true); });
    for (const [x, z, a] of this.bas) {
      for (const [t, u, w] of duzen) { const cx = x + Math.cos(a + w + 3.14) * u, cz = z + Math.sin(a + w + 3.14) * u; if (t == 'calimeyve') for (let j = 0; j < 7; j++) kaynak(t, cx + (j % 3 - 1) * 2.3, cz + ((j / 3 | 0) - 1) * 2.3); else { kaynak(t, cx, cz); kaynak(t, cx + 3.2 * Math.cos(a), cz + 3.2 * Math.sin(a)); } }
    }
    const orman = (cx, cz, m) => { const e = r() * 3.14; for (let j = 0; j < m; j++) { const q = Math.sqrt(r()) * Math.sqrt(m) * .95, w = r() * 6.283, u = Math.cos(w) * q * 1.5, v = Math.sin(w) * q * .8; kaynak('agac', cx + u * Math.cos(e) - v * Math.sin(e), cz + u * Math.sin(e) + v * Math.cos(e)); } };
    for (const [x, z, a] of this.bas) for (const [u, w, m] of kor) orman(x + Math.cos(a + w + 3.14) * u, z + Math.sin(a + w + 3.14) * u, m);
    for (let i = 0; i < n * 2; i++) { const a = a0 + (i + .5) / (n * 2) * 6.283, q = N * (.1 + .2 * (i % 2)); kaynak('altin', M + Math.cos(a) * q, M + Math.sin(a) * q); kaynak(i % 2 ? 'tas' : 'altin', M + Math.cos(a) * q + 4, M + Math.sin(a) * q); }
    for (let i = 0; i < N / 9; i++) { const x = r() * N, z = r() * N; if (this.bas.every(b => Math.hypot(b[0] - x, b[1] - z) > 24)) orman(x, z, 12 + r() * 34); }
    for (let i = 0; i < 70; i++) { const w = i / 70 * 6.283, q = N * .5 * (1.02 + r() * .12); orman(M + Math.cos(w) * q * 1.12, M + Math.sin(w) * q * 1.12, 14); }
    for (let i = 0; i < N / 8; i++) { const x = r() * N, z = r() * N; if (this.bas.every(b => Math.hypot(b[0] - x, b[1] - z) > 20)) kaynak('kaya', x, z, 1); }
    this.bas.forEach(([x, z, a], i) => { for (let j = 0; j < 6; j++) this.birimEkle(i, 'isci', x + Math.cos(j * .5 + a + 1.9) * 7, z + Math.sin(j * .5 + a + 1.9) * 7); this.birimEkle(i, 'gozcuatli', x - Math.cos(a) * 9, z - Math.sin(a) * 9); });
    this.nufus(); this.gorus();
  }
  isaretle(e, w) { const N = this.N, h = e.w / 2; for (let i = Math.round(e.z - h); i < e.z + h - .1; i++) for (let j = Math.round(e.x - h); j < e.x + h - .1; j++) if (i >= 0 && j >= 0 && i < N && j < N) this.dolu[i * N + j] = w; }
  kaynakEkle(t, x, z) { const e = { id: this.sonId++, g: 'k', t, x, z, w: KTIP[t].b, m: KTIP[t].mik, k: KTIP[t].k, isci: 0 }; this.v.set(e.id, e); this.k.push(e); this.isaretle(e, t == 'agac' ? 1 : 3); return e; }
  binaEkle(s, t, x, z, hazir) { const c = binaCan(this.o[s].halk, t) * (this.o[s].tek.has('duvar') ? 1.3 : 1), e = { id: this.sonId++, g: 'y', s, t, x, z, w: BINA[t].b, can: hazir ? c : c * .05, max: c, ins: hazir ? 1 : 0, kuy: [], ur: 0, top: null, sal: 0, isci: 0 }; this.v.set(e.id, e); this.y.push(e); if (!BINA[t].gec) this.isaretle(e, t == 'sur' ? 4 : t == 'kapi' ? 8 + this.o[s].takim : 2); return e; }
  birimEkle(s, t, x, z) { const O = this.o[s], d = birim(O.halk, t), k = (t != 'isci' ? cagKat(O.cag) : 1) * (d.sinif == 'piyade' && O.tek.has('talim') ? 1.15 : 1), e = { id: this.sonId++, g: 'b', s, t, d, x, z, a: 0, r: d.yb ? 1.1 : d.sinif == 'atli' ? .62 : .42, can: d.can * k, max: d.can * k, is: 'dur', h: 0, hx: x, hz: z, yol: null, yi: 0, sal: 0, vur: 0, tk: '', tm: 0, dr: 0, kuy: [], px: x, pz: z, tik: 0, bek: this.sonId % 5 }; this.v.set(e.id, e); this.b.push(e); return e; }
  // ---- yol bulma: 8 yönlü A*, sonra düz görüşle kısaltma
  acik(x, z) { const N = this.N; return x >= 1 && z >= 1 && x < N - 1 && z < N - 1 && this.gec(this.dolu[(z | 0) * N + (x | 0)]); }
  gec(d) { return !d || d == this.gt; } // kapıdan yalnız kendi takımı geçer
  duz(x0, z0, x1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / .45), nx = d ? -(z1 - z0) / d * .36 : 0, nz = d ? (x1 - x0) / d * .36 : 0; for (let i = 1; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (!this.acik(x + nx, z + nz) || !this.acik(x - nx, z - nz)) return false; } return true; }
  yolAra(x, z, hx, hz, w = 0) { // w>0: hedef dolu kare, kenarına git
    const N = this.N, D = this.dolu, h = w / 2 + .75, icte = (cx, cz) => w ? Math.max(Math.abs(cx + .5 - hx), Math.abs(cz + .5 - hz)) <= h : cx == (hx | 0) && cz == (hz | 0);
    let bx = x | 0, bz = z | 0; if (!this.gec(D[bz * N + bx])) { const q = this.bosYer(x, z, x, z, 6); if (!q) return null; bx = q[0] | 0; bz = q[1] | 0; }
    if (!w && !this.acik(hx, hz)) { const q = this.bosYer(hx, hz, x, z, 14); if (!q) return null; hx = q[0]; hz = q[1]; }
    const G = this.aG, P = this.aP, S = this.aS, K = this.aK, sn = ++this.sn, hp = [], hf = []; let en = -1, enh = 1e9, say = 0;
    const H = (cx, cz) => { let dx = Math.abs(cx + .5 - hx), dz = Math.abs(cz + .5 - hz); if (w) { dx = Math.max(0, dx - h); dz = Math.max(0, dz - h); } return dx > dz ? dx + dz * .414 : dz + dx * .414; };
    const it = (n, f) => { let i = hp.length; hp.push(n); hf.push(f); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hp[i] = hp[p]; hf[i] = hf[p]; i = p; } hp[i] = n; hf[i] = f; };
    const al = () => { const r = hp[0], n = hp.pop(), f = hf.pop(), L = hp.length; if (L) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= L) break; if (c + 1 < L && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; hp[i] = hp[c]; hf[i] = hf[c]; i = c; } hp[i] = n; hf[i] = f; } return r; };
    const b0 = bz * N + bx; G[b0] = 0; S[b0] = sn; P[b0] = -1; it(b0, H(bx, bz)); let son = -1;
    while (hp.length && say++ < 12000) {
      const c = al(); if (K[c] == sn) continue; K[c] = sn; const cx = c % N, cz = c / N | 0; if (icte(cx, cz)) { son = c; break; } const hh = H(cx, cz); if (hh < enh) { enh = hh; en = c; }
      for (let i = 0; i < 8; i++) { const dx = [1, -1, 0, 0, 1, 1, -1, -1][i], dz = [0, 0, 1, -1, 1, -1, 1, -1][i], nx = cx + dx, nz = cz + dz; if (nx < 1 || nz < 1 || nx >= N - 1 || nz >= N - 1) continue; const m = nz * N + nx; if (K[m] == sn || !this.gec(D[m]) || (i > 3 && !(this.gec(D[cz * N + nx]) && this.gec(D[nz * N + cx])))) continue; const g = G[c] + (i > 3 ? 1.414 : 1); if (S[m] != sn || g < G[m]) { S[m] = sn; G[m] = g; P[m] = c; it(m, g + H(nx, nz) * 1.001); } }
    }
    this.dug += say; const ulas = son >= 0; if (son < 0) son = en; const y = []; for (let c = son; c >= 0; c = P[c]) y.push([c % N + .5, (c / N | 0) + .5]); y.reverse(); if (ulas && !w) y[y.length - 1] = [hx, hz];
    const k = []; let px = x, pz = z, i = 0; while (i < y.length) { let j = Math.min(y.length - 1, i + 40); while (j > i && !this.duz(px, pz, y[j][0], y[j][1])) j = j - i > 8 ? j - 4 : j - 1; k.push(y[j]); [px, pz] = y[j]; i = j + 1; } k.ulas = ulas; return k;
  }
  bosYer(x, z, yx, yz, R = 12) { let en = null, e = 1e9; for (let q = 0; q <= R; q++) { for (let i = -q; i <= q; i++) for (let j = -q; j <= q; j++) { if (Math.max(Math.abs(i), Math.abs(j)) != q) continue; const cx = (x | 0) + j + .5, cz = (z | 0) + i + .5; if (this.acik(cx, cz)) { const d = Math.hypot(cx - yx, cz - yz) + q * 2; if (d < e) { e = d; en = [cx, cz]; } } } if (en) return en; } return null; }
  yuru(e, x, z, w = 0) { e.gx = x; e.gz = z; e.gw = w; if (w ? this.uz(e, { x, z, w }) < .8 : Math.hypot(e.x - x, e.z - z) < .3) { e.yol = null; return; } if (!w && this.duz(e.x, e.z, x, z)) { e.yol = [[x, z]]; e.yol.ulas = true; e.ul = true; e.yi = 0; e.sirada = 0; return; } if (!e.sirada) { e.sirada = 1; this.yolSira.push(e); } }
  uz(e, h) { if (h.g == 'b') return Math.max(0, Math.hypot(e.x - h.x, e.z - h.z) - h.r - (e.r || 0) * .5); const w = h.w / 2, dx = Math.max(0, Math.abs(e.x - h.x) - w), dz = Math.max(0, Math.abs(e.z - h.z) - w); return Math.hypot(dx, dz); }
  // ---- emirler
  temiz(e) { if (e.is == 'topla' || e.is == 'insa') { const h = this.v.get(e.h); if (h && h.isci > 0) h.isci--; } e.yol = null; e.sirada = 0; e.gx = undefined; e.h = 0; e.sal = 0; }
  ver(e, is, h = 0, x = e.x, z = e.z) { this.temiz(e); e.is = is; e.h = h; e.hx = x; e.hz = z; e.tik = 0; if (is == 'topla' || is == 'insa') { const q = this.v.get(h); if (q) q.isci = (q.isci || 0) + 1; } if (is == 'git' || is == 'saldirgit') this.yuru(e, x, z); }
  emir(s, c) {
    const O = this.o[s]; if (!O || O.yen || this.bitti || !c) return; const say = q => typeof q == 'number' && isFinite(q), N = this.N; this.gt = 8 + O.takim;
    const bir = Array.isArray(c.i) ? [...new Set(c.i)].slice(0, 200).map(i => this.v.get(i)).filter(e => e && e.g == 'b' && e.s == s) : [], bn = this.v.get(c.b), bina = bn && bn.g == 'y' && bn.s == s ? bn : null;
    if (c.c == 'git' && say(c.x) && say(c.z)) {
      const x = Math.max(1, Math.min(N - 1, c.x)), z = Math.max(1, Math.min(N - 1, c.z)), n = bir.length; if (!n) return; if (n == 1) return this.sirala(bir[0], c, c.s ? 'saldirgit' : 'git', 0, x, z);
      let ox = 0, oz = 0; for (const e of bir) { ox += e.x / n; oz += e.z / n; } const a = Math.atan2(z - oz, x - ox), kol = Math.ceil(Math.sqrt(n * 1.8)), ar = bir.some(e => e.d.sinif == 'atli') ? 1.75 : 1.25, on = { piyade: 0, atli: 1, isci: 2, okcu: 3, kusatma: 4, sifaci: 5 };
      const L = bir.map(e => ({ e, u: -(e.x - ox) * Math.sin(a) + (e.z - oz) * Math.cos(a) })).sort((p, q) => on[p.e.d.sinif] - on[q.e.d.sinif]); const sat = Math.ceil(n / kol);
      for (let i = 0; i < n; i += kol) { const g = L.slice(i, i + kol).sort((p, q) => p.u - q.u); g.forEach(({ e }, j) => { const f = (sat / 2 - i / kol - .5) * ar, y = (j - (g.length - 1) / 2) * ar; let hx = x + Math.cos(a) * f - Math.sin(a) * y, hz = z + Math.sin(a) * f + Math.cos(a) * y; if (!this.acik(hx, hz)) { hx = x; hz = z; } this.sirala(e, c, c.s ? 'saldirgit' : 'git', 0, hx, hz); }); }
    } else if (c.c == 'hedef') {
      const h = this.v.get(c.h); if (!h) return;
      for (const e of bir) {
        const is = e.t == 'isci';
        if (h.g == 'k' && h.m > 0) is ? this.sirala(e, c, 'topla', h.id, h.x, h.z) : this.sirala(e, c, 'git', 0, h.x + h.w, h.z + h.w);
        else if (h.g != 'k' && !this.dost(h.s, s)) e.d.baris || (e.d.yb && h.g == 'b') ? this.sirala(e, c, 'git', 0, h.x, h.z) : this.sirala(e, c, 'saldir', h.id, h.x, h.z);
        else if (h.g == 'y' && h.s == s && is) { if (h.ins < 1 || (h.can < h.max && !(e.tm && this.alir(h, e.tk)))) this.sirala(e, c, 'insa', h.id, h.x, h.z); else if (h.t == 'tarla') this.sirala(e, c, 'topla', h.id, h.x, h.z); else if (e.tm && this.alir(h, e.tk)) { this.ver(e, 'birak', h.id); } else this.sirala(e, c, 'git', 0, h.x, h.z + h.w / 2 + 1); }
        else if (h.g != 'k') this.sirala(e, c, 'git', 0, h.x, h.z + (h.w || 1) / 2 + 1);
      }
    } else if (c.c == 'insa' && BINA[c.t] && say(c.x) && say(c.z)) {
      const w = bir.filter(e => e.t == 'isci'), t = c.t, x = yasla(c.x, BINA[t].b), z = yasla(c.z, BINA[t].b); if (!w.length || BINA[t].cag > O.cag) return; if (!this.kurulur(t, x, z, s)) return this.ses(s, 'yer'); if (!this.ode(O, BINA[t].m)) return;
      if (t == 'kapi') this.surAc(x, z);
      const y = this.binaEkle(s, t, x, z, false); w.forEach(e => this.sirala(e, c, 'insa', y.id, x, z)); for (const e of this.b) if (Math.abs(e.x - x) < y.w / 2 && Math.abs(e.z - z) < y.w / 2 && !BINA[t].gec) { const q = this.bosYer(e.x, e.z, e.x, e.z, 8); if (q && e.is == 'dur') this.ver(e, 'git', 0, q[0], q[1]); }
      this.olay.push({ s, o: 'temel', x, z });
    } else if (c.c == 'sur' && Array.isArray(c.l)) { // sürüklenerek çizilen sur
      const w = bir.filter(e => e.t == 'isci'); if (!w.length || BINA.sur.cag > O.cag) return; const yn = []; for (const q of c.l.slice(0, 60)) { if (!Array.isArray(q) || !say(q[0]) || !say(q[1])) continue; const x = yasla(q[0], 2), z = yasla(q[1], 2); if (!this.kurulur('sur', x, z, s)) continue; if (!this.ode(O, BINA.sur.m, yn.length > 0)) break; yn.push(this.binaEkle(s, 'sur', x, z, false)); }
      if (!yn.length) return; for (const e of this.b) if (e.is == 'dur' && !this.acik(e.x, e.z)) { const q = this.bosYer(e.x, e.z, e.x, e.z, 8); if (q) this.ver(e, 'git', 0, q[0], q[1]); } w.forEach((e, i) => { const y = yn[Math.floor(i * yn.length / w.length)]; this.sirala(e, c, 'insa', y.id, y.x, y.z); }); this.olay.push({ s, o: 'temel', x: yn[0].x, z: yn[0].z });
    } else if (c.c == 'takas' && 'yot'.includes(c.k || '-') && ['al', 'sat'].includes(c.y) && this.y.some(y => y.s == s && y.t == 'pazar' && y.ins >= 1)) { const k = c.k, f = this.fiyat(O, k); if (c.y == 'al') { if (this.ode(O, { a: f[0] })) { O.kay[k] += 100; O.fi[k] = Math.min(400, O.fi[k] + 5); } } else if (this.ode(O, { [k]: 100 })) { O.kay.a += f[1]; O.fi[k] = Math.max(25, O.fi[k] - 5); } }
    else if (c.c == 'tek' && bina && bina.ins >= 1 && TEK[c.t] && typeof c.t == 'string') { const d = TEK[c.t]; if (d.b != bina.t || d.cag > O.cag || O.tek.has(c.t) || (d.ger && !O.tek.has(d.ger)) || bina.kuy.length >= 8 || this.y.some(q => q.s == s && q.kuy.includes(c.t))) return; if (this.ode(O, d.m)) bina.kuy.push(c.t); }
    else if (c.c == 'uret' && bina && bina.ins >= 1 && BTIP.includes(c.t)) { const d = birim(O.halk, c.t); if (d.bina != bina.t || d.cag > O.cag || bina.kuy.length >= 8) return; for (let i = 0; i < (c.n == 5 ? 5 : 1); i++) if (bina.kuy.length < 8 && this.ode(O, d.m, i > 0)) bina.kuy.push(c.t); else break; }
    else if (c.c == 'cag' && bina && bina.t == 'sehir' && bina.ins >= 1 && O.cag < 4 && !this.y.some(q => q.s == s && q.kuy.includes('cag'))) { if (!this.cagHazir(s)) return this.ses(s, 'ger'); if (this.ode(O, CAG[O.cag + 1].m)) bina.kuy.push('cag'); }
    else if (c.c == 'iptal' && bina && bina.kuy[c.n]) { const t = bina.kuy.splice(c.n, 1)[0], m = t == 'cag' ? CAG[O.cag + 1].m : TEK[t] ? TEK[t].m : birim(O.halk, t).m; for (const k in m) O.kay[k] += m[k]; if (c.n == 0) bina.ur = 0; }
    else if (c.c == 'topla' && bina && say(c.x) && say(c.z)) bina.top = { x: c.x, z: c.z, h: this.v.get(c.h)?.g == 'k' ? c.h : 0 };
    else if (c.c == 'dur') bir.forEach(e => { e.kuy = []; this.ver(e, 'dur'); });
    else if (c.c == 'yik') { bir.forEach(e => e.can = 0); if (bina) { if (bina.ins < 1) for (const k in BINA[bina.t].m) O.kay[k] += Math.floor(BINA[bina.t].m[k] * .75); bina.can = 0; } }
    else if (c.c == 'pes') this.yenil(O);
  }
  sirala(e, c, is, h, x, z) { if (c.e && e.is != 'dur') { if (e.kuy.length < 12) e.kuy.push([is, h, x, z]); } else { e.kuy = []; this.ver(e, is, h, x, z); } }
  siradaki(e) { const q = e.kuy.shift(); if (q) { this.ver(e, ...q); return true; } this.ver(e, 'dur'); return false; }
  cagHazir(s) { const g = CAG[this.o[s].cag + 1]?.ger; return !!g && g.every(L => this.y.some(y => y.s == s && y.ins >= 1 && L.includes(y.t))); }
  fiyat(O, k) { const g = O.tek.has('ticaret') ? .06 : .18; return [Math.round(O.fi[k] * (1 + g)), Math.round(O.fi[k] * (1 - g))]; }
  surAc(x, z) { for (const y of [...this.y]) if (y.t == 'sur' && Math.abs(y.x - x) < 3 && Math.abs(y.z - z) < 3) { this.isaretle(y, 0); this.v.delete(y.id); this.y.splice(this.y.indexOf(y), 1); } }
  surBul(e, R) { let en = null, d = R; for (const y of this.y) if (BINA[y.t].duv && !this.dost(y.s, e.s)) { const u = this.uz(e, y); if (u < d) { d = u; en = y; } } return en; }
  duvarla(e, geri) { const w = e.d.baris ? null : this.surBul(e, 7); if (!w) return false; const k = e.kuy; this.ver(e, 'saldir', w.id, w.x, w.z); e.kuy = [geri, ...k].slice(0, 13); e.oto = 2; e.duvar = 1; return true; }
  ode(O, m, sus) { for (const k in m) if (O.kay[k] < m[k]) { if (!sus) this.ses(O.i, 'yok', k); return false; } for (const k in m) O.kay[k] -= m[k]; return true; }
  ses(s, o, x) { this.olay.push({ s, o, k: x, ozel: 1 }); }
  kurulur(t, x, z, s) { const N = this.N, w = BINA[t].b / 2, O = this.o[s], dv = BINA[t].duv, kp = t == 'kapi'; for (let i = Math.round(z - w) - 1; i < z + w + .9; i++) for (let j = Math.round(x - w) - 1; j < x + w + .9; j++) { if (i < 2 || j < 2 || i >= N - 2 || j >= N - 2) return false; const ic = i >= z - w - .1 && j >= x - w - .1 && i < z + w - .1 && j < x + w - .1, d = this.dolu[i * N + j]; if (ic ? d && !(kp && d == 4) : d == 2 && !dv) return false; } for (const y of this.y) { const u = Math.max(Math.abs(y.x - x), Math.abs(y.z - z)) - y.w / 2 - w; if (u < -.1 && (BINA[y.t].gec || (kp && y.t == 'sur' && y.s != s))) return false; } return O.gor[(z >> 1) * this.g + (x >> 1)] > 0; }
  alir(y, k) { return y.ins >= 1 && (BINA[y.t].al || '').includes(k || '-'); }
  depo(e, k) { let en = null, d = 1e9; for (const y of this.y) if (y.s == e.s && this.alir(y, k)) { const u = this.uz(e, y); if (u < d) { d = u; en = y; } } return en; }
  yakinKaynak(e, k, x, z, R = 22) { let en = null, d = R; for (const q of this.k) if (q.k == k && q.m > 0 && q.isci < (k == 'o' ? 2 : k == 'y' ? 4 : 9)) { const u = Math.hypot(q.x - x, q.z - z) + (q.isci || 0) * .8 + Math.hypot(q.x - e.x, q.z - e.z) * .3; if (u < d) { d = u; en = q; } } if (!en && k == 'y') for (const y of this.y) if (y.s == e.s && y.t == 'tarla' && y.ins >= 1 && y.isci < 1) { const u = Math.hypot(y.x - x, y.z - z); if (u < R + 12 && u < d + 12) { d = u; en = y; } } return en; }
  // ---- adım
  adimAt() {
    if (this.bitti) return; this.t += DT; this.adim++; const n = this.adim;
    this.hucre.clear(); for (const e of this.b) { const k = (e.z >> 2) * 64 + (e.x >> 2); let l = this.hucre.get(k); if (!l) this.hucre.set(k, l = []); l.push(e); e.px = e.x; e.pz = e.z; }
    this.dug = 0; for (let i = 0, m = Math.min(16, this.yolSira.length); i < m && this.dug < 50000; i++) { const e = this.yolSira.shift(); if (!e.sirada) { i--; m = Math.min(m, this.yolSira.length + i + 1); continue; } e.sirada = 0; this.gt = 8 + this.o[e.s].takim; e.yol = this.yolAra(e.x, e.z, e.gx, e.gz, e.gw); e.ul = !!e.yol?.ulas; e.yi = 0; if (!e.yol || !e.yol.length) { e.yol = null; e.yolyok = 1; } }
    for (const e of this.b) this.birimAdim(e, n); this.it(); for (const y of this.y) this.binaAdim(y, n);
    for (let i = this.mermi.length; i--;) { const m = this.mermi[i]; if (m.t <= this.t) { const h = this.v.get(m.h); if (h && h.can > 0) this.vur(h, m.has, m.s, m.k); this.mermi.splice(i, 1); } }
    let oldu = false; for (const e of this.b) if (e.can <= 0) { oldu = true; this.temiz(e); this.v.delete(e.id); this.o[e.s].ist.kayip++; this.olay.push({ o: 'ol', i: e.id, x: e.x, z: e.z, s: e.s, t: e.t, a: e.a }); } if (oldu) this.b = this.b.filter(e => e.can > 0);
    oldu = false; for (const y of this.y) if (y.can <= 0) { oldu = true; this.v.delete(y.id); if (!BINA[y.t].gec) this.isaretle(y, 0); this.olay.push({ o: 'yikil', x: y.x, z: y.z, w: y.w, s: y.s, t: y.t }); } if (oldu) { this.y = this.y.filter(y => y.can > 0); }
    if (n % 5 == 0) { this.nufus(); this.gorus(); } if (n % 10 == 0) { this.saniye(); this.kazanan(); }
  }
  saniye() { // gelir, fiyat, şifa, anıt
    for (const O of this.o) { if (O.yen) continue; const p = Math.min(3, this.y.filter(y => y.s == O.i && y.t == 'pazar' && y.ins >= 1).length); if (p) O.kay.a += p * (O.tek.has('ticaret') ? 1 : .5); if (this.y.some(y => y.s == O.i && y.t == 'sehir' && y.ins >= 1)) { O.kay.y += .8; O.kay.o += .4; } for (const k in O.fi) O.fi[k] += Math.sign(TEM[k] - O.fi[k]) * Math.min(.2, Math.abs(TEM[k] - O.fi[k])); }
    const sif = (s, x, z, R, m, en) => { const L = []; for (const e of this.b) if (e.can < e.max && e.can > 0 && !e.d.yb && this.dost(e.s, s)) { const u = Math.hypot(e.x - x, e.z - z); if (u < R) L.push([u, e]); } L.sort((a, b) => a[0] - b[0]); for (const [, e] of L.slice(0, en)) { e.can = Math.min(e.max, e.can + m); if (this.r() < .35) this.olay.push({ o: 'sifa', x: e.x, z: e.z }); } return L.length; };
    for (const y of this.y) { if (y.ins < 1) continue; const B = BINA[y.t], k = this.o[y.s].tek.has('hekim') ? 2 : 1; if (B.sifa) sif(y.s, y.x, y.z, B.sifa, 2 * k, 20); if (y.t == 'anit') { y.say = (y.say ?? ANITSURE) - 1; if (y.say <= 0) for (const O of this.o) if (!this.dost(O.i, y.s)) this.yenil(O); } }
    for (const e of this.b) if (e.t == 'sifaci' && e.can > 0 && sif(e.s, e.x, e.z, 8, 4 * (this.o[e.s].tek.has('hekim') ? 2 : 1), 3) && !e.yol) { e.sal = .9; e.salV = 0; e.salH = 0; }
  }
  hedefBul(e, R) { let en = null, d = R; if (e.d?.baris) return null; const bx = e.x >> 2, bz = e.z >> 2, q = e.d?.yb ? -1 : Math.ceil(R / 4); for (let i = -q; i <= q; i++) for (let j = -q; j <= q; j++) { const l = this.hucre.get((bz + i) * 64 + bx + j); if (l) for (const h of l) if (h.can > 0 && !this.dost(h.s, e.s)) { const u = Math.hypot(h.x - e.x, h.z - e.z) + (h.t == 'isci' ? 2 : 0) + (h.d.yb && e.g == 'y' ? 4 : 0) - (e.d?.bonus[h.d.sinif] ? 1.5 : 0); if (u < d) { d = u; en = h; } } } if (!en && e.g == 'b' && e.t != 'isci') { d = e.d.yb ? R : R * .8; for (const y of this.y) if (!this.dost(y.s, e.s) && y.t != 'tarla' && !BINA[y.t].duv) { const B = BINA[y.t]; let u = this.uz(e, y); if (e.t == 'kocbasi' && B.koc) continue; u += e.d.yb ? (B.ok ? 0 : 3) : (B.sag ? 6 : 1); if (u < d) { d = u; en = y; } } } return en; }
  birimAdim(e, n) {
    const d = e.d; this.gt = 8 + this.o[e.s].takim; if (e.vur > 0) e.vur -= DT; e.dr = 0; if (e.sal > 0) { const o = e.sal; e.sal -= DT; e.dr = 2; if (e.salH && o > e.salV && e.sal <= e.salV) this.birak(e); if (e.sal > 0) { const h = this.v.get(e.salH); if (h) e.a = Math.atan2(h.x - e.x, h.z - e.z); return; } }
    const O = this.o[e.s], bak = (n + e.bek) % 4 == 0;
    switch (e.is) {
      case 'dur': if (bak && e.t != 'isci') { const h = this.hedefBul(e, d.gor * .8); if (h && this.goruyor(e.s, h)) { const x = e.x, z = e.z; this.ver(e, 'saldir', h.id, x, z); e.oto = 1; e.ex = x; e.ez = z; } } break;
      case 'git': if (e.yolyok || (!e.yol && !e.sirada)) { e.yolyok = 0; this.siradaki(e); } break;
      case 'saldirgit': if (bak) { const h = this.hedefBul(e, d.gor * .85); if (h && this.goruyor(e.s, h)) { e.kuy.unshift(['saldirgit', 0, e.hx, e.hz]); this.ver(e, 'saldir', h.id); e.oto = 2; break; } } if (e.yolyok || (!e.yol && !e.sirada)) { e.yolyok = 0; if (!e.ul && this.duvarla(e, ['saldirgit', 0, e.hx, e.hz])) break; this.siradaki(e); } break;
      case 'saldir': {
        const h = this.v.get(e.h); if (!h || h.can <= 0 || (e.oto == 1 && Math.hypot(e.x - e.ex, e.z - e.ez) > 16)) { const o = e.oto; e.oto = 0; e.duvar = 0; if (o == 1 && !e.kuy.length) { this.ver(e, 'git', 0, e.ex, e.ez); } else if (!o && !e.kuy.length) this.ver(e, 'dur'); else this.siradaki(e); break; }
        if (e.oto && bak && h.g == 'y') { const q = this.hedefBul(e, e.duvar ? 3 : d.gor * .7); if (q && q.g == 'b' && !d.yb) { e.h = q.id; e.duvar = 0; e.gx = undefined; break; } }
        const u = this.uz(e, h); if (u <= d.men + (d.men < 3 ? .15 : d.sinif == 'okcu' && O.tek.has('menzil') ? 1 : 0)) { e.yol = null; e.sirada = 0; e.gx = undefined; if (e.vur <= 0) { e.salH = h.id; e.sal = Math.min(.9, d.per * .8); e.salV = e.sal * .55; e.vur = d.per; e.a = Math.atan2(h.x - e.x, h.z - e.z); e.dr = 2; } else e.a = Math.atan2(h.x - e.x, h.z - e.z); }
        else if (e.yolyok) { e.yolyok = 0; const q = e.oto ? this.hedefBul(e, 6) : null; if (q && q.id != h.id) e.h = q.id; else e.gx = undefined; }
        else if (bak && e.gx !== undefined && !e.yol && !e.sirada && !e.ul && !e.duvar && this.duvarla(e, ['saldir', h.id, h.x, h.z])) break;
        else if (e.gx === undefined || (bak && (Math.hypot(e.gx - h.x, e.gz - h.z) > 1 + u * .2 || (!e.yol && !e.sirada)))) this.yuru(e, h.x, h.z, h.g == 'y' ? h.w : 0); break; }
      case 'insa': {
        const y = this.v.get(e.h); if (!y || (y.ins >= 1 && y.can >= y.max)) { const t = y?.t, x = e.hx, z = e.hz; if (!this.siradaki(e)) this.sonraki(e, t, y, x, z); break; }
        if (y.t == 'tarla' ? Math.max(Math.abs(e.x - y.x), Math.abs(e.z - y.z)) < 3.4 : this.uz(e, y) < .95) { e.yol = null; e.dr = 3; e.a = Math.atan2(y.x - e.x, y.z - e.z); const q = DT / BINA[y.t].sure * (y.isci > 1 ? Math.pow(y.isci, .7) / y.isci : 1); if (y.ins < 1) { y.ins = Math.min(1, y.ins + q); y.can = Math.min(y.max, y.can + y.max * .95 * q); if (y.ins >= 1) { this.olay.push({ o: 'bitti', s: e.s, t: y.t, x: y.x, z: y.z }); this.nufus(); } } else if (O.kay.o >= 1) { y.can = Math.min(y.max, y.can + y.max * q * .6); O.kay.o -= q * 20; } }
        else if (e.yolyok) { e.yolyok = 0; this.siradaki(e); } else if (!e.yol && !e.sirada) y.t == 'tarla' ? this.yuru(e, y.x + (e.id % 5 - 2), y.z + (e.id % 3 - 1)) : this.yuru(e, y.x, y.z, y.w); break; }
      case 'topla': {
        const k = this.v.get(e.h), tar = k?.g == 'y'; if (!k || (tar ? k.t != 'tarla' || k.ins < 1 : k.m <= 0)) { this.baskaBul(e, e.sonk || k?.k || 'o', e.hx, e.hz); break; } const kk = tar ? 'y' : k.k; e.sonk = kk; if (tar && k.isci > 1 && e.dr != 3 && !e.tarlam) { const q = this.yakinKaynak(e, 'y', k.x, k.z); if (q && q.id != k.id) { this.ver(e, 'topla', q.id, q.x, q.z); break; } }
        const tas_ = TAS + (O.tek.has('sepet') ? 5 : 0); if (e.tm >= tas_ && e.tk == kk) { const h = e.h, x = e.hx, z = e.hz; k.isci--; e.is = 'birak'; const y = this.depo(e, kk); e.h = y ? y.id : 0; e.geri = [h, x, z]; e.yol = null; e.gx = undefined; e.sirada = 0; break; }
        const var_ = tar ? Math.max(Math.abs(e.x - k.x), Math.abs(e.z - k.z)) < 3.2 : this.uz(e, k) < .95;
        if (var_) { e.yol = null; e.dr = 3; if (!tar) e.a = Math.atan2(k.x - e.x, k.z - e.z); else if (n % 40 == e.id % 40) { e.yol = [[k.x + Math.sin(e.id + n) * 2.6, k.z + Math.cos(e.id * 3 + n) * 2.6]]; e.yol.ulas = true; e.yi = 0; } if (e.tk != kk) { e.tk = kk; e.tm = 0; } let q = HZ[kk] * DT * (tar ? .9 : 1) * (1 + .15 * this.sev(O, GT[kk])); if (O.halk == 'tas' && (kk == 'a' || kk == 't')) q *= 1.2; if (O.halk == 'saz' && kk == 'y') q *= 1.08; if (!tar) { q = Math.min(q, k.m); k.m -= q; if (k.m <= 0) this.kaynakBitti(k); else if ((n + k.id) % 50 == 0 && k.t != 'agac') this.kdeg.set(k.id, k.m); } e.tm = Math.min(tas_, e.tm + q); }
        else if (e.yolyok) { e.yolyok = 0; k.isci--; e.is = 'dur'; e.h = 0; if ((e.deneme = (e.deneme || 0) + 1) < 4) this.baskaBul(e, kk, e.x, e.z); else e.deneme = 0; }
        else if (!e.yol && !e.sirada) { if (tar) this.yuru(e, k.x + (e.id % 5 - 2), k.z + (e.id % 3 - 1)); else if (e.gx !== undefined && this.uz(e, k) < 1.6 && ++e.tik > 20) { e.tik = 0; this.baskaBul(e, kk, e.x, e.z); } else this.yuru(e, k.x, k.z, k.w); } break; }
      case 'birak': {
        const y = this.v.get(e.h); if (!y || y.g != 'y' || !this.alir(y, e.tk)) { const q = this.depo(e, e.tk); if (q) { e.h = q.id; e.yol = null; } else { e.is = 'dur'; e.h = 0; } break; }
        if (this.uz(e, y) < 1.1) { O.kay[e.tk] += e.tm; O.ist.topla += e.tm; e.tm = 0; const g = e.geri; e.geri = null; e.deneme = 0; if (g && !e.kuy.length) { const k = this.v.get(g[0]); if (k && (k.g == 'y' || k.m > 0)) this.ver(e, 'topla', k.id, k.x, k.z); else this.baskaBul(e, e.tk, g[1], g[2]); } else if (!e.kuy.length && e.sonk) this.baskaBul(e, e.sonk, e.x, e.z); else this.siradaki(e); }
        else if (e.yolyok) { e.yolyok = 0; e.is = 'dur'; } else if (!e.yol && !e.sirada) this.yuru(e, y.x, y.z, y.w); }
    }
    if (e.yol && e.dr != 2) this.ilerle(e);
  }
  sonraki(e, t, y, x, z) { if (BINA[t]?.duv) { let en = null, d = 14; for (const q of this.y) if (q.s == e.s && q.ins < 1 && BINA[q.t].duv) { const u = this.uz(e, q) + q.isci * 1.5; if (u < d) { d = u; en = q; } } if (en) this.ver(e, 'insa', en.id, en.x, en.z); } else if (t == 'tarla' && y) { if (y.isci < 1) this.ver(e, 'topla', y.id, y.x, y.z); else this.baskaBul(e, 'y', x, z); } else if (t == 'kamp') { const q = this.yakinKaynak(e, 'o', x, z, 14), m = this.yakinKaynak(e, 'y', x, z, 9), h = m && m.g == 'k' ? m : q; if (h) this.ver(e, 'topla', h.id, h.x, h.z); } else if (t == 'maden') { const q = this.yakinKaynak(e, 'a', x, z, 14) || this.yakinKaynak(e, 't', x, z, 14); if (q) this.ver(e, 'topla', q.id, q.x, q.z); } else { let en = null, d = 25; for (const q of this.y) if (q.s == e.s && q.ins < 1) { const u = this.uz(e, q); if (u < d) { d = u; en = q; } } if (en) this.ver(e, 'insa', en.id, en.x, en.z); } }
  baskaBul(e, k, x, z) { const q = this.yakinKaynak(e, k, x, z); if (q) this.ver(e, 'topla', q.id, q.x, q.z); else if (e.tm > 0 && this.depo(e, e.tk)) { this.temiz(e); e.is = 'birak'; e.h = this.depo(e, e.tk).id; e.sonk = ''; e.geri = null; } else this.siradaki(e); }
  kaynakBitti(k) { this.isaretle(k, 0); this.v.delete(k.id); this.k.splice(this.k.indexOf(k), 1); this.kdeg.set(k.id, 0); }
  ilerle(e) {
    const p = e.yol[e.yi]; if (!p) { e.yol = null; return; } const dx = p[0] - e.x, dz = p[1] - e.z, u = Math.hypot(dx, dz), tk = this.o[e.s].tek, h = e.d.hiz * DT * (e.tm > 5 ? .92 : 1) * (e.d.sinif == 'atli' ? tk.has('nal') ? 1.08 : 1 : e.t == 'isci' && tk.has('sepet') ? 1.08 : 1); if (e.dr != 3) e.dr = 1;
    if (u <= h + .05) { e.x = p[0]; e.z = p[1]; if (++e.yi >= e.yol.length) e.yol = null; e.tik = 0; return; }
    const nx = e.x + dx / u * h, nz = e.z + dz / u * h; if (e.dr == 1) { const a = Math.atan2(dx, dz); let f = a - e.a; f -= Math.round(f / 6.2832) * 6.2832; e.a += f * .45; }
    if (this.acik(nx, nz) || !this.acik(e.x, e.z)) { e.x = nx; e.z = nz; } else if (this.acik(nx, e.z)) e.x = nx; else if (this.acik(e.x, nz)) e.z = nz; else { e.yol = null; e.gx = undefined; }
    // takılma denetimi
    if (++e.tik % 12 == 0) { const q = Math.hypot(e.x - (e.tx ?? -9), e.z - (e.tz ?? -9)); e.tx = e.x; e.tz = e.z; if (q < e.d.hiz * .3) { e.tak = (e.tak || 0) + 1; if (e.tak > 1 && !e.sirada) { const son = e.yol && Math.hypot(e.gx - e.x, e.gz - e.z) < 2.5 && (e.is == 'git' || e.is == 'saldirgit'); if (son || e.tak > 6) { e.yol = null; e.tak = 0; if (!son) e.yolyok = 1; } else { e.sirada = 1; this.yolSira.push(e); } } } else e.tak = 0; }
  }
  it() { // birbirini itme
    for (const [k, l] of this.hucre) for (const kk of [k, k + 1, k + 63, k + 64, k + 65]) { const m = this.hucre.get(kk); if (!m) continue; for (let i = 0; i < l.length; i++) for (let j = kk == k ? i + 1 : 0; j < m.length; j++) { const a = l[i], b = m[j]; let dx = b.x - a.x, dz = b.z - a.z; const R = (a.r + b.r) * (a.t == 'isci' && b.t == 'isci' ? .6 : .98), q = dx * dx + dz * dz; if (q >= R * R) continue; let u = Math.sqrt(q); if (u < .01) { dx = Math.cos(a.id); dz = Math.sin(a.id); u = 1; } const p = (R - Math.min(u, R)) * .32, ka = a.dr >= 2 ? .25 : 1, kb = b.dr >= 2 ? .25 : 1, t = ka + kb, px = dx / u * p, pz = dz / u * p, ax = a.x - px * 2 * ka / t, az = a.z - pz * 2 * ka / t, bx = b.x + px * 2 * kb / t, bz = b.z + pz * 2 * kb / t; this.gt = 8 + this.o[a.s].takim; if (this.acik(ax, az)) { a.x = ax; a.z = az; } this.gt = 8 + this.o[b.s].takim; if (this.acik(bx, bz)) { b.x = bx; b.z = bz; } } }
  }
  birak(e) { // vuruş anı
    const h = this.v.get(e.salH), d = e.d; if (!h || h.can <= 0) return; const O = this.o[e.s], sn = h.g == 'y' ? 'bina' : h.d.sinif; let has = (d.has * cagKat(O.cag) + (d.bonus[sn] || 0)) * (1 + .12 * this.sev(O, 'silah')) * (d.yb && O.tek.has('muhendis') ? 1.25 : 1); if (h.g == 'y') { const B = BINA[h.t]; has = Math.max(.1, (has - B.zirh) * d.bk * (d.yb ? e.t == 'kocbasi' ? B.koc || 1 : 1 : B.sag || .4)); }
    if (d.men > 3) { const u = Math.hypot(h.x - e.x, h.z - e.z), v = e.t == 'ciritci' ? 17 : d.yb ? 13 : 24, t = u / v; this.mermi.push({ t: this.t + t, h: h.id, has, s: e.s, k: e.id }); this.olay.push({ o: 'at', x: e.x, z: e.z, y: d.yb ? 4 : d.sinif == 'atli' ? 2.1 : 1.4, h: h.id, x2: h.x, z2: h.z, y2: h.g == 'y' ? 2 : 1, t, b: d.yb ? 1 : 0, m: d.yb ? 'tasgulle' : e.t == 'ciritci' ? 'cirit' : e.t == 'ozelokcu' && O.halk == 'tas' ? 'tasgulle' : 'ok', ates: e.t == 'ozelokcu' && O.halk == 'kor' ? 1 : 0 }); }
    else { this.vur(h, has, e.s, e.id); this.olay.push({ o: 'vur', x: h.x, z: h.z, b: h.g == 'y' ? 1 : 0 }); }
  }
  siginak(h) { for (const y of this.y) if (y.s == h.s && (y.t == 'sehir' || y.t == 'kale') && y.ins >= 1 && Math.abs(y.x - h.x) < 20 && Math.abs(y.z - h.z) < 20) return true; return false; }
  vur(h, has, s, kim) {
    if (h.g == 'y') h.can -= has; else h.can -= (this.siginak(h) ? .6 : 1) * Math.max(1, has - h.d.zirh - (h.t == 'isci' || h.d.yb ? 0 : this.sev(this.o[h.s], 'zirh'))); if (h.can <= 0) this.o[s].ist.oldur++; const O = this.o[h.s]; if (this.t - (O.son || -99) > 9) { O.son = this.t; this.olay.push({ s: h.s, o: 'saldiri', x: h.x, z: h.z, ozel: 1 }); }
    if (h.g == 'b' && h.is == 'dur') { const k = this.v.get(kim); if (k && k.can > 0) { if (h.t != 'isci' && !h.d.baris && !h.d.yb) { const x = h.x, zz = h.z; this.ver(h, 'saldir', k.id); h.oto = 1; h.ex = x; h.ez = zz; } } }
  }
  binaAdim(y, n) {
    if (y.ins < 1) return; const B = BINA[y.t], O = this.o[y.s];
    if (B.ok && (y.sal -= DT) <= 0 && (n + y.id) % 3 == 0) { const h = this.hedefBul(y, B.ok.men + y.w / 2); if (h) { y.sal = B.ok.per; const L = [h]; if (B.ok.n > 1) for (const e of this.b) { if (L.length >= B.ok.n) break; if (e != h && e.can > 0 && !this.dost(e.s, y.s) && this.uz(e, y) < B.ok.men) L.push(e); } for (let i = 0; i < B.ok.n; i++) { const h = L[i % L.length], u = Math.hypot(h.x - y.x, h.z - y.z), t = u / 24 + i * .07; this.mermi.push({ t: this.t + t, h: h.id, has: (B.ok.has * cagKat(O.cag) + (h.d.sinif == 'okcu' ? 2 : 0)) * (O.tek.has('nisan') ? 1.3 : 1), s: y.s, k: y.id }); this.olay.push({ o: 'at', x: y.x + (i - (B.ok.n - 1) / 2) * .9, z: y.z, y: y.t == 'kule' ? 5.5 : y.t == 'kale' ? 7 : 5, h: h.id, x2: h.x, z2: h.z, y2: 1, t, m: 'ok' }); } } }
    const t = y.kuy[0]; if (!t) { y.ur = 0; return; } const bir = t != 'cag' && !TEK[t], sure = t == 'cag' ? CAG[O.cag + 1].sure : TEK[t] ? TEK[t].sure : birim(O.halk, t).ur * (O.tek.has('nufus') ? .87 : 1); if (bir && O.nuf >= Math.min(O.nmax, ENNUF)) { if (n % 80 == 0) this.ses(y.s, 'nufus'); y.bekle = 1; return; } y.bekle = 0; y.ur += DT / sure; if (y.ur < 1) return; y.ur = 0; y.kuy.shift(); this.gt = 8 + O.takim;
    if (t == 'cag') { const o = cagKat(O.cag); O.cag++; this.olay.push({ o: 'cag', s: y.s, c: O.cag }); const k = cagKat(O.cag) / o; if (k != 1) for (const e of this.b) if (e.s == y.s && e.t != 'isci') { e.max *= k; e.can *= k; } return; }
    if (TEK[t]) { O.tek.add(t); this.olay.push({ o: 'tek', s: y.s, ozel: 1, t }); if (t == 'duvar') for (const q of this.y) if (q.s == y.s) { q.max *= 1.3; q.can *= 1.3; } if (t == 'talim') for (const e of this.b) if (e.s == y.s && e.d.sinif == 'piyade') { e.max *= 1.15; e.can *= 1.15; } return; }
    const hx = y.top?.x ?? y.x, hz = y.top?.z ?? y.z + 20, a = Math.atan2(hz - y.z, hx - y.x), w = y.w / 2 + .7, q = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), p = this.bosYer(y.x + Math.cos(a) / q * w, y.z + Math.sin(a) / q * w, hx, hz); if (!p) { y.kuy.unshift(t); y.ur = .95; return; }
    const e = this.birimEkle(y.s, t, p[0], p[1]); O.nuf++; O.ist.uretim++; this.olay.push({ o: 'dogdu', s: y.s, ozel: 1, t }); if (y.top) { const k = this.v.get(y.top.h); if (t == 'isci' && y.top.h) { if (k) this.ver(e, 'topla', k.id, k.x, k.z); else this.baskaBul(e, y.top.k || 'o', y.top.x, y.top.z); } else this.ver(e, 'git', 0, hx + Math.sin(e.id * 2.4) * 1.6, hz + Math.cos(e.id * 2.4) * 1.6); }
  }
  nufus() { for (const O of this.o) { O.nuf = 0; O.nmax = 0; } for (const e of this.b) this.o[e.s].nuf++; for (const y of this.y) if (y.ins >= 1) this.o[y.s].nmax += BINA[y.t].nuf || 0; for (const O of this.o) O.nmax = Math.min(O.nmax, ENNUF); }
  gorus() { const G = this.g; for (const O of this.o) for (let i = 0; i < G * G; i++) if (O.gor[i] == 2) O.gor[i] = 1; for (const O of this.o) { if (O.goz && O.goz != O) continue; } const ac = (s, x, z, r) => { for (const O of this.o) if (this.dost(O.i, s)) gorusAc(O.gor, G, x, z, r); }; for (const e of this.b) ac(e.s, e.x, e.z, e.d.gor); for (const y of this.y) { ac(y.s, y.x, y.z, y.ins < 1 ? 6 : BINA[y.t].gor); if (y.t == 'anit' && y.ins >= 1) for (const O of this.o) gorusAc(O.gor, G, y.x, y.z, 16); } }
  goruyor(s, h) { const G = this.g, w = h.g == 'y' ? h.w / 2 : 0, g = this.o[s].gor, b = (x, z) => g[Math.max(0, Math.min(G - 1, z >> 1)) * G + Math.max(0, Math.min(G - 1, x >> 1))] == 2; return b(h.x, h.z) || (w > 0 && (b(h.x - w, h.z) || b(h.x + w, h.z) || b(h.x, h.z - w) || b(h.x, h.z + w))); }
  yenil(O) { if (O.yen) return; O.yen = true; for (const e of this.b) if (e.s == O.i) e.can = 0; for (const y of this.y) if (y.s == O.i) y.can = 0; this.olay.push({ o: 'yenildi', s: O.i }); this.kazanan(); }
  kazanan() { for (const O of this.o) if (!O.yen && !this.y.some(y => y.s == O.i && y.can > 0 && YASAM.includes(y.t))) this.yenil(O); const k = [...new Set(this.o.filter(O => !O.yen).map(O => O.takim))]; if (k.length <= 1 && !this.bitti) { this.bitti = { takim: k[0] ?? -1 }; this.olay.push({ o: 'son', takim: this.bitti.takim }); } }
  // ---- oyuncuya giden görüntü (yalnız gördükleri), ikili biçim
  paket(s, olay, kdeg) {
    const O = this.o[s], tum = O.yen, B = this.b.filter(e => tum || this.dost(e.s, s) || this.goruyor(s, e)), Y = this.y.filter(e => tum || this.dost(e.s, s) || this.goruyor(s, e));
    const gx = (x, z) => tum || O.gor[(z >> 1) * this.g + (x >> 1)] == 2, bas = { t: +this.t.toFixed(1), k: KAY.map(k => Math.floor(O.kay[k])), n: [O.nuf, O.nmax], c: O.cag, q: [...O.tek].map(t => TEKL.indexOf(t)), f: 'yot'.split('').flatMap(k => this.fiyat(O, k)), an: this.y.filter(y => y.t == 'anit' && y.ins >= 1).map(y => [y.s, Math.ceil(y.say ?? ANITSURE), y.x, y.z]), c2: this.o.map(q => [q.cag, q.yen ? 1 : 0]), o: olay.filter(q => q.ozel ? q.s == s : ['cag', 'yenildi', 'son'].includes(q.o) || q.s == s || gx(q.x, q.z)), r: kdeg, y: Y.filter(y => y.s == s && (y.kuy.length || y.top)).map(y => [y.id, y.kuy.map(t => t == 'cag' ? 99 : TEK[t] ? 100 + TEKL.indexOf(t) : BTIP.indexOf(t)), +y.ur.toFixed(2), y.top ? [+y.top.x.toFixed(1), +y.top.z.toFixed(1)] : 0]) }; if (this.bitti) bas.ist = this.o.map(q => q.ist);
    const j = new TextEncoder().encode(JSON.stringify(bas)), b = new ArrayBuffer(8 + j.length + B.length * 13 + Y.length * 11), d = new DataView(b); d.setUint32(0, j.length); d.setUint16(4, B.length); d.setUint16(6, Y.length); new Uint8Array(b, 8, j.length).set(j); let p = 8 + j.length;
    for (const e of B) { d.setUint16(p, e.id); d.setUint8(p + 2, BTIP.indexOf(e.t)); d.setUint8(p + 3, e.s); d.setUint16(p + 4, Math.round(e.x * 256)); d.setUint16(p + 6, Math.round(e.z * 256)); d.setUint8(p + 8, Math.round((e.a / 6.28319 % 1 + 1) % 1 * 255)); d.setUint8(p + 9, Math.max(1, Math.round(e.can / e.max * 255))); d.setUint8(p + 10, e.dr | (e.is == 'dur' ? 8 : 0) | (e.tm > 1 ? 16 + KAY.indexOf(e.tk) * 32 : 0)); d.setUint8(p + 11, e.sal > 0 ? Math.round((1 - e.sal / Math.min(.9, e.d.per * .8)) * 254) + 1 : 0); d.setUint8(p + 12, Math.round(e.tm)); p += 13; }
    for (const e of Y) { d.setUint16(p, e.id); d.setUint8(p + 2, YTIP.indexOf(e.t)); d.setUint8(p + 3, e.s); d.setUint16(p + 4, Math.round(e.x * 256)); d.setUint16(p + 6, Math.round(e.z * 256)); d.setUint8(p + 8, Math.max(1, Math.round(e.can / e.max * 255))); d.setUint8(p + 9, Math.round(e.ins * 255)); d.setUint8(p + 10, e.isci); p += 11; }
    return b;
  }
  olayAl() { const o = this.olay, k = [...this.kdeg].map(([i, m]) => [i, Math.ceil(m)]); this.olay = []; this.kdeg.clear(); return [o, k]; }
  baslangic() { return { N: this.N, tohum: this.tohum, o: this.o.map(({ i, ad, halk, takim, renk, bot }) => ({ i, ad, halk, takim, renk, bot })), k: this.k.map(k => [k.id, KTIPLER.indexOf(k.t), k.x * 2, k.z * 2, k.m]) }; }
}
export function gorusAc(g, G, x, z, r) { const q = r / 2, cx = x / 2, cz = z / 2, z0 = Math.max(0, Math.floor(cz - q)), z1 = Math.min(G - 1, Math.ceil(cz + q)); for (let i = z0; i <= z1; i++) { const dz = i + .5 - cz, w = q * q - dz * dz; if (w <= 0) continue; const h = Math.sqrt(w), a = Math.max(0, Math.round(cx - h)), b = Math.min(G, Math.round(cx + h)); g.fill(2, i * G + a, i * G + b); } }
export function coz(b) { // paketi aç
  if (b instanceof Uint8Array) b = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); const d = new DataView(b), jl = d.getUint32(0), nb = d.getUint16(4), ny = d.getUint16(6), r = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, jl))); let p = 8 + jl; r.b = []; r.bi = [];
  for (let i = 0; i < nb; i++, p += 13) { const f = d.getUint8(p + 10); r.b.push({ id: d.getUint16(p), g: 'b', t: BTIP[d.getUint8(p + 2)], s: d.getUint8(p + 3), x: d.getUint16(p + 4) / 256, z: d.getUint16(p + 6) / 256, a: d.getUint8(p + 8) / 255 * 6.28319, can: d.getUint8(p + 9) / 255, dr: f & 7, bos: !!(f & 8), tk: f & 16 ? KAY[f >> 5] : '', sal: d.getUint8(p + 11) / 255, tm: d.getUint8(p + 12) }); }
  for (let i = 0; i < ny; i++, p += 11) { const t = YTIP[d.getUint8(p + 2)]; r.bi.push({ id: d.getUint16(p), g: 'y', t, s: d.getUint8(p + 3), x: d.getUint16(p + 4) / 256, z: d.getUint16(p + 6) / 256, w: BINA[t].b, can: d.getUint8(p + 8) / 255, ins: d.getUint8(p + 9) / 255, isci: d.getUint8(p + 10) }); } return r;
}
