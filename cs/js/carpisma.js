// © İsmet Yüksel. Tüm hakları saklıdır.
// Çarpışma: üçgen ağacı (BVH), ışın ve kapsül sorguları. Eksenler three.js: y yukarı.

export class Kati {
  /** tri: köşeler (9 sayı/üçgen), sinif: üçgen malzeme sınıfı */
  constructor(tri, sinif) {
    const n = tri.length / 9;
    const sira = new Uint32Array(n), mer = new Float32Array(n * 3), kutu = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      sira[i] = i;
      for (let k = 0; k < 3; k++) {
        const a = tri[i * 9 + k], b = tri[i * 9 + 3 + k], c = tri[i * 9 + 6 + k];
        const lo = Math.min(a, b, c), hi = Math.max(a, b, c);
        kutu[i * 6 + k] = lo; kutu[i * 6 + 3 + k] = hi; mer[i * 3 + k] = (lo + hi) / 2;
      }
    }
    const D = [], ilk = [], adet = [];              // düğüm: kutu; yaprak: ilk/adet, dal: ilk=sol çocuk, adet=0
    const ekle = () => { for (let k = 0; k < 6; k++) D.push(0); ilk.push(0); adet.push(0); return ilk.length - 1; };
    const isle = [[ekle(), 0, n]];
    while (isle.length) {
      const [d, a, b] = isle.pop();
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], cl = [1e9, 1e9, 1e9], ch = [-1e9, -1e9, -1e9];
      for (let i = a; i < b; i++) { const t = sira[i]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], kutu[t * 6 + k]); hi[k] = Math.max(hi[k], kutu[t * 6 + 3 + k]); cl[k] = Math.min(cl[k], mer[t * 3 + k]); ch[k] = Math.max(ch[k], mer[t * 3 + k]); } }
      for (let k = 0; k < 3; k++) { D[d * 6 + k] = lo[k]; D[d * 6 + 3 + k] = hi[k]; }
      let e = 0; for (let k = 1; k < 3; k++) if (ch[k] - cl[k] > ch[e] - cl[e]) e = k;
      if (b - a <= 4 || ch[e] - cl[e] < 1e-5) { ilk[d] = a; adet[d] = b - a; continue; }
      // kaba SAH: 12 kova
      const K = 12, bs = Array.from({ length: K }, () => [0, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9]), s = K / (ch[e] - cl[e]), kov = t => Math.min(K - 1, ((mer[t * 3 + e] - cl[e]) * s) | 0);
      for (let i = a; i < b; i++) { const t = sira[i], q = bs[kov(t)]; q[0]++; for (let k = 0; k < 3; k++) { q[1 + k] = Math.min(q[1 + k], kutu[t * 6 + k]); q[4 + k] = Math.max(q[4 + k], kutu[t * 6 + 3 + k]); } }
      const alan = q => { const x = q[4] - q[1], y = q[5] - q[2], z = q[6] - q[3]; return q[0] ? (x * y + y * z + z * x) * q[0] : 0; };
      const kat = (p, q) => [p[0] + q[0], Math.min(p[1], q[1]), Math.min(p[2], q[2]), Math.min(p[3], q[3]), Math.max(p[4], q[4]), Math.max(p[5], q[5]), Math.max(p[6], q[6])];
      const sag = Array(K); let r = [0, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = K - 1; i > 0; i--) { r = kat(r, bs[i]); sag[i] = alan(r); }
      let en = 1e30, y = K / 2; r = [0, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < K - 1; i++) { r = kat(r, bs[i]); const c = alan(r) + sag[i + 1]; if (r[0] && r[0] < b - a && c < en) { en = c; y = i + 1; } }
      let i = a, j = b - 1; while (i <= j) { if (kov(sira[i]) < y) i++; else { const t = sira[i]; sira[i] = sira[j]; sira[j--] = t; } }
      if (i === a || i === b) i = (a + b) >> 1;
      const l = ekle(); ekle(); ilk[d] = l; isle.push([l, a, i], [l + 1, i, b]);
    }
    this.D = new Float32Array(D); this.ilk = new Uint32Array(ilk); this.adet = new Uint16Array(adet);
    const T = this.T = new Float32Array(n * 9), N = this.N = new Float32Array(n * 3), S = this.S = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const t = sira[i]; for (let k = 0; k < 9; k++) T[i * 9 + k] = tri[t * 9 + k]; S[i] = sinif[t];
      const o = i * 9, ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l;
    }
    this.yig = new Uint32Array(128);
  }

  /** en yakın çarpma: {t,nx,ny,nz,s} ya da null (yon birim vektör) */
  isin(ox, oy, oz, dx, dy, dz, en = 200) {
    const { D, ilk, adet, T, yig } = this, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    let s = 0, bul = -1; yig[s++] = 0;
    while (s) {
      const d = yig[--s], o = d * 6;
      let a = (D[o] - ox) * ix, b = (D[o + 3] - ox) * ix, lo = Math.min(a, b), hi = Math.max(a, b);
      a = (D[o + 1] - oy) * iy; b = (D[o + 4] - oy) * iy; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
      a = (D[o + 2] - oz) * iz; b = (D[o + 5] - oz) * iz; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
      if (hi < Math.max(lo, 0) || lo > en) continue;
      const n = adet[d];
      if (!n) {                                     // yakın çocuk üstte kalsın
        const l = ilk[d], p = l * 6, q = p + 6, u = (D[p] + D[p + 3] - D[q] - D[q + 3]) * dx + (D[p + 1] + D[p + 4] - D[q + 1] - D[q + 4]) * dy + (D[p + 2] + D[p + 5] - D[q + 2] - D[q + 5]) * dz;
        if (u < 0) { yig[s++] = l + 1; yig[s++] = l; } else { yig[s++] = l; yig[s++] = l + 1; }
        continue;
      }
      for (let i = ilk[d], e = i + n; i < e; i++) {
        const k = i * 9, x0 = T[k], y0 = T[k + 1], z0 = T[k + 2], ax = T[k + 3] - x0, ay = T[k + 4] - y0, az = T[k + 5] - z0, bx = T[k + 6] - x0, by = T[k + 7] - y0, bz = T[k + 8] - z0;
        const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz;
        if (det > -1e-10 && det < 1e-10) continue;
        const f = 1 / det, tx = ox - x0, ty = oy - y0, tz = oz - z0, u = (tx * px + ty * py + tz * pz) * f; if (u < -1e-6 || u > 1.000001) continue;
        const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, v = (dx * qx + dy * qy + dz * qz) * f; if (v < -1e-6 || u + v > 1.000001) continue;
        const t = (bx * qx + by * qy + bz * qz) * f; if (t > 1e-5 && t < en) { en = t; bul = i; }
      }
    }
    if (bul < 0) return null;
    const N = this.N, f = N[bul * 3] * dx + N[bul * 3 + 1] * dy + N[bul * 3 + 2] * dz > 0 ? -1 : 1;
    return { t: en, nx: N[bul * 3] * f, ny: N[bul * 3 + 1] * f, nz: N[bul * 3 + 2] * f, s: this.S[bul] };
  }

  /** iki nokta arası açık mı */
  acik(ax, ay, az, bx, by, bz) { const x = bx - ax, y = by - ay, z = bz - az, l = Math.hypot(x, y, z); return l < 1e-4 || !this.isin(ax, ay, az, x / l, y / l, z / l, l - .02); }

  /** dikey kapsülün değdiği yüzeyler: geri(nx,ny,nz,derinlik). (x,y,z) ayak, h boy, r yarıçap */
  kapsul(x, y, z, h, r, geri) {
    const { D, ilk, adet, T, N, yig } = this, a = y + r, b = y + h - r; let s = 0, var_ = false; yig[s++] = 0;
    while (s) {
      const d = yig[--s], o = d * 6;
      if (D[o] > x + r || D[o + 3] < x - r || D[o + 1] > y + h || D[o + 4] < y || D[o + 2] > z + r || D[o + 5] < z - r) continue;
      const n = adet[d]; if (!n) { yig[s++] = ilk[d]; yig[s++] = ilk[d] + 1; continue; }
      for (let i = ilk[d], e = i + n; i < e; i++) if (this._yakin(i * 9, i * 3, x, a, b, z, r)) { const q = this.q; var_ = true; if (geri) geri(q[0], q[1], q[2], q[3]); }
    }
    return var_;
  }

  // dikey parça (x,a..b,z) ile üçgen arası en yakın uzaklık < r ise q = [normal, derinlik]
  _yakin(k, m, x, a, b, z, r) {
    const { T, N } = this, q = this.q || (this.q = [0, 0, 0, 0]), nx = N[m], ny = N[m + 1], nz = N[m + 2];
    const x0 = T[k], y0 = T[k + 1], z0 = T[k + 2], x1 = T[k + 3], y1 = T[k + 4], z1 = T[k + 5], x2 = T[k + 6], y2 = T[k + 7], z2 = T[k + 8];
    const da = (x - x0) * nx + (a - y0) * ny + (z - z0) * nz, db = (x - x0) * nx + (b - y0) * ny + (z - z0) * nz;
    if ((da > r && db > r) || (da < -r && db < -r)) return false;
    let en = r * r, bx = 0, by = 0, bz = 0, ok = false;
    const ic = (px, py, pz) => {
      const t = (ax, ay, az, cx, cy, cz) => ((cy - ay) * (pz - az) - (cz - az) * (py - ay)) * nx + ((cz - az) * (px - ax) - (cx - ax) * (pz - az)) * ny + ((cx - ax) * (py - ay) - (cy - ay) * (px - ax)) * nz;
      return t(x0, y0, z0, x1, y1, z1) >= 0 && t(x1, y1, z1, x2, y2, z2) >= 0 && t(x2, y2, z2, x0, y0, z0) >= 0;
    };
    // düzlemi kesen parça
    if (da * db < 0) {
      const t = da / (da - db), py = a + (b - a) * t;
      if (ic(x, py, z)) {                           // gövde yüzeyi deliyor: ortanın olduğu yana it
        const g = Math.abs(da) > Math.abs(db) ? Math.sign(da) : Math.sign(db), w = Math.min(Math.abs(da), Math.abs(db)) + r;
        q[0] = nx * g; q[1] = ny * g; q[2] = nz * g; q[3] = Math.min(w, r + .1); return true;
      }
    }
    for (const [py, d] of [[a, da], [b, db]]) if (Math.abs(d) < r && d * d < en && ic(x - nx * d, py - ny * d, z - nz * d)) { en = d * d; bx = nx * d; by = ny * d; bz = nz * d; ok = true; }
    // kenarlar
    const kenar = (ax, ay, az, cx, cy, cz) => {
      const ex = cx - ax, ey = cy - ay, ez = cz - az, L = b - a, ee = ex * ex + ey * ey + ez * ez || 1e-9, wx = x - ax, wy = a - ay, wz = z - az;
      // p = (x, a+s, z), c = A + t e
      const ew = ex * wx + ey * wy + ez * wz, den = ee - ey * ey;
      let S = den > 1e-9 ? (ey * ew - ee * wy) / den : 0; S = S < 0 ? 0 : S > L ? L : S;
      let t = (ew + ey * S) / ee; t = t < 0 ? 0 : t > 1 ? 1 : t;
      S = ay + ey * t - a; S = S < 0 ? 0 : S > L ? L : S;
      const px = x - ax - ex * t, py = a + S - ay - ey * t, pz = z - az - ez * t, d = px * px + py * py + pz * pz;
      if (d < en) { en = d; bx = px; by = py; bz = pz; ok = true; }
    };
    kenar(x0, y0, z0, x1, y1, z1); kenar(x1, y1, z1, x2, y2, z2); kenar(x2, y2, z2, x0, y0, z0);
    if (!ok) return false;
    const d = Math.sqrt(en); if (d < 1e-5) { q[0] = nx; q[1] = ny; q[2] = nz; q[3] = r; return true; }
    q[0] = bx / d; q[1] = by / d; q[2] = bz / d; q[3] = r - d; return true;
  }
}

/** Yürüme ağı: 0.5 m ızgara, katlı. dugum: Int16 [i, j, yükseklik cm] (Blender x,y) */
export class Ag {
  constructor(nav) {
    const n = this.n = nav.length / 3, X = this.x = new Float32Array(n), Y = this.y = new Float32Array(n), Z = this.z = new Float32Array(n), M = this.harita = new Map();
    this.kom = new Int32Array(n * 8).fill(-1); this.bosluk = new Uint8Array(n);
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (let i = 0; i < n; i++) { X[i] = nav[i * 3] / 2; Z[i] = -nav[i * 3 + 1] / 2; Y[i] = nav[i * 3 + 2] / 100; const k = nav[i * 3] * 1000 + nav[i * 3 + 1]; const l = M.get(k); if (l) l.push(i); else M.set(k, [i]); a = Math.min(a, X[i]); b = Math.max(b, X[i]); c = Math.min(c, Z[i]); d = Math.max(d, Z[i]); }
    this.sinir = [a - .3, b + .3, c - .3, d + .3];
    const Q = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < n; i++) for (let q = 0; q < 8; q++) { const l = M.get((nav[i * 3] + Q[q][0]) * 1000 + nav[i * 3 + 1] + Q[q][1]); if (l) for (const j of l) if (Math.abs(Y[j] - Y[i]) < .47) { this.kom[i * 8 + q] = j; break; } }
    // çapraz geçiş yalnız iki yan da açıksa
    for (let i = 0; i < n; i++) { for (let q = 4; q < 8; q++) if (this.kom[i * 8 + q - 4] < 0 || this.kom[i * 8 + (q - 3) % 4] < 0) this.kom[i * 8 + q] = -1; let s = 0; for (let q = 0; q < 8; q++) s += this.kom[i * 8 + q] >= 0; this.bosluk[i] = s; }
    this.g = new Float32Array(n); this.once = new Int32Array(n); this.damga = new Uint32Array(n); this.kapali = new Uint32Array(n); this.sayac = 0; this.ek = new Float32Array(n);
    // en büyük bağlı parça (merdiven altı gibi kopuk yerler hedef olmasın)
    const E = this.bolge = new Int32Array(n).fill(-1); let en = 0, id = 0; for (let i = 0; i < n; i++) if (E[i] < 0) { const s = [i]; E[i] = id; let k = 0; while (s.length) { const u = s.pop(); k++; for (let q = 0; q < 8; q++) { const v = this.kom[u * 8 + q]; if (v >= 0 && E[v] < 0) { E[v] = id; s.push(v); } } } if (k > en) { en = k; this.ana = id; } id++; }
  }
  yakin(x, y, z) {
    const i0 = Math.round(x * 2), j0 = Math.round(-z * 2); let en = 1e9, bul = -1;
    for (let r = 0; r < 12 && (bul < 0 || r < 2); r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const l = this.harita.get((i0 + i) * 1000 + j0 + j); if (l) for (const k of l) { if (this.bolge[k] !== this.ana) continue; const d = (this.x[k] - x) ** 2 + (this.z[k] - z) ** 2 + ((this.y[k] - y) * 2) ** 2; if (d < en) { en = d; bul = k; } } }
    return bul;
  }
  /** A*: düğüm listesi (hedef dahil) ya da null */
  yol(a, b, ek = null) {
    if (a < 0 || b < 0) return null; const { x, y, z, g, once, damga, kapali, kom, bosluk } = this, s = ++this.sayac, H = [], F = [];
    const koy = (n, f) => { let i = H.length; H.push(n); F.push(f); while (i) { const p = (i - 1) >> 1; if (F[p] <= f) break; H[i] = H[p]; F[i] = F[p]; i = p; } H[i] = n; F[i] = f; };
    const al = () => { const n = H[0], l = H.pop(), f = F.pop(); if (H.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && F[c + 1] < F[c]) c++; if (F[c] >= f) break; H[i] = H[c]; F[i] = F[c]; i = c; } H[i] = l; F[i] = f; } return n; };
    const h = n => Math.hypot(x[n] - x[b], z[n] - z[b]) + Math.abs(y[n] - y[b]) * .5;
    g[a] = 0; damga[a] = s; once[a] = -1; koy(a, h(a));
    while (H.length) {
      const n = al(); if (kapali[n] === s) continue; kapali[n] = s;
      if (n === b) { const r = []; for (let k = b; k >= 0; k = once[k]) r.push(k); return r.reverse(); }
      for (let q = 0; q < 8; q++) { const m = kom[n * 8 + q]; if (m < 0 || kapali[m] === s) continue; const c = g[n] + (q < 4 ? .5 : .707) * (1 + (8 - bosluk[m]) * .09) + (ek ? ek[m] : 0); if (damga[m] !== s || c < g[m]) { g[m] = c; damga[m] = s; once[m] = n; koy(m, c + h(m)); } }
    }
    return null;
  }
  /** iki düğüm arası düz yürünebilir mi */
  duz(a, b) {
    const { x, z, kom } = this, dx = x[b] - x[a], dz = z[b] - z[a], n = Math.ceil(Math.hypot(dx, dz) / .25); let k = a;
    for (let i = 1; i <= n; i++) { const px = x[a] + dx * i / n, pz = z[a] + dz * i / n; if (Math.abs(px - x[k]) > .26 || Math.abs(pz - z[k]) > .26) { const di = Math.round((px - x[k]) * 2), dj = Math.round(-(pz - z[k]) * 2); let v = -1; for (let q = 0; q < 8; q++) { const m = kom[k * 8 + q]; if (m >= 0 && Math.round((x[m] - x[k]) * 2) === di && Math.round(-(z[m] - z[k]) * 2) === dj) { v = m; break; } } if (v < 0) return false; if (this.bosluk[v] < 5) return false; k = v; } }
    return k === b;
  }
  /** ipi ger: gereksiz ara noktaları at */
  sade(yol) { if (!yol) return null; const r = [yol[0]]; let i = 0; while (i < yol.length - 1) { let j = Math.min(yol.length - 1, i + 24); while (j > i + 1 && !this.duz(yol[i], yol[j])) j--; r.push(yol[j]); i = j; } return r; }
}
