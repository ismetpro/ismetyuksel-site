// © İsmet Yüksel. Tüm hakları saklıdır.
// İskelet pozu: yürüme, eğilme, nişan, şarjör, düşme. Hem çizim hem isabet hesabı bunu kullanır.
// Çalışma uzayı: x ileri, y sol, z yukarı, mm. 3x3 dönüşler satır sıralı 9 sayı.

const RAD = Math.PI / 180, I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const car = (a, b) => [a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8], a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8], a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8]];
const carT = (a, b) => car(a, [b[0], b[3], b[6], b[1], b[4], b[7], b[2], b[5], b[8]]);           // a * b^T
export const uyg = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const top = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], fark = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], kat = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const nok = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cap = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], birim = a => kat(a, 1 / (Math.hypot(...a) || 1e-9));
export function don(e, d) { const [x, y, z] = e, c = Math.cos(d * RAD), s = Math.sin(d * RAD), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; }
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], dx = d => don(X, d), dy = d => don(Y, d), dz = d => don(Z, d);
const sutun = (a, b, c) => [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
const cerceve = (a, b) => { a = birim(a); b = birim(fark(b, kat(a, nok(a, b)))); return sutun(a, b, cap(a, b)); };
const iki = (d0, h0, d1, h1) => carT(cerceve(d1, h1), cerceve(d0, h0));

const SA = Math.sin(40 * RAD), CA = Math.cos(40 * RAD), UA = 290, FA = 260;
export let KEMIK = [], NO = {}, DIN = [], EBE = [];
export function iskeletKur(j) { KEMIK = j.bones.map(b => b[0]); NO = Object.fromEntries(KEMIK.map((k, i) => [k, i])); DIN = j.bones.map(b => b[1].map(v => v * 1000)); EBE = j.bones.map(b => b[2]); }

// ---- hareket klipleri: kalça ve bacaklar yakalanmış hareketten gelir, gövde ve kollar nişana göre hesaplanır
let KL = null; const kis = (v, a, b) => v < a ? a : v > b ? b : v;
export function hareketKur(h) { const K = { kare: h.kare, kem: h.kemik.map(k => NO[k]), don: {}, sab: {} }, nb = h.kemik.length; let o = 0; for (const c of h.klip) { const n = c.y ? h.kare : 1, k = { q: h.q.subarray(o, o += nb * n * 4), adim: c.adim }; if (c.y) (K.don[c.t] ??= []).push(k); else K.sab[c.t] = k; } KL = K; }
/** hıza, yöne ve eğilmeye göre klip ağırlıkları: [klip, ağırlık, döngü mü] */
function agirlik(v, yon, e, hava) {
  const r = [], y = v < .08 ? 0 : Math.min(1, v / 1.2), kos = kis((v - 2.4) / 1.8, 0, 1), g = 1 - hava, a = (((-yon / RAD / 45) % 8) + 8) % 8, i = Math.floor(a), f = a - i, yer = (t, w) => { if (w > .004) { const l = KL.don[t]; if (f < .996) r.push([l[i % 8], w * (1 - f), 1]); if (f > .004) r.push([l[(i + 1) % 8], w * f, 1]); } };
  if (g > .004) { if (y < 1) { if (e < .996) r.push([KL.sab.Stand_Idle, g * (1 - y) * (1 - e), 0]); if (e > .004) r.push([KL.sab.Crouch_Idle, g * (1 - y) * e, 0]); } yer('Walk', g * y * (1 - e) * (1 - kos)); yer('Run', g * y * (1 - e) * kos); yer('Crouch', g * y * e); } if (hava > .004) r.push([KL.sab.Jump_Loop_Fall, hava, 0]); return r;
}
/** metre başına faz (radyan): ayak kaymasın */
export function adimFaz(v, yon, e) { if (!KL) return yumus(2, 1.53, Math.min(1, v / 5)); let t = 0, w = 0; for (const [k, a, d] of agirlik(Math.max(v, 1.3), yon, e, 0)) if (d) { t += k.adim * a; w += a; } return 2 * Math.PI / (t / w || 2); }
function klipBacak(Q, o, e) {
  const n = KL.kare, t = (((o.faz || 0) / (2 * Math.PI) % 1) + 1) % 1 * n, i = Math.floor(t) % n, j = (i + 1) % n, u = t - Math.floor(t), A = agirlik(o.hiz || 0, o.yon || 0, e, o.hava || 0);
  KL.kem.forEach((b, k) => {
    let x = 0, y = 0, z = 0, w = 0; for (const [c, g, d] of A) { const q = c.q; for (const [f, h] of d ? [[i, 1 - u], [j, u]] : [[0, 1]]) { const p = (k * (d ? n : 1) + f) * 4, a = g * h * (q[p] * x + q[p + 1] * y + q[p + 2] * z + q[p + 3] * w < 0 ? -1 : 1); x += q[p] * a; y += q[p + 1] * a; z += q[p + 2] * a; w += q[p + 3] * a; } }
    Q[b] = qm(x, y, z, w);
  });
}
/** dördeyden 3x3 (boyu önemsiz) */
export function qm(x, y, z, w) { const s = 2 / (x * x + y * y + z * z + w * w || 1); return [1 - s * (y * y + z * z), s * (x * y - z * w), s * (x * z + y * w), s * (x * y + z * w), 1 - s * (x * x + z * z), s * (y * z - x * w), s * (x * z - y * w), s * (y * z + x * w), 1 - s * (x * x + y * y)]; }

function fk(Q, ofs) { const P = []; for (let b = 0; b < KEMIK.length; b++) P[b] = EBE[b] < 0 ? top(DIN[b], ofs || [0, 0, 0]) : top(P[EBE[b]], uyg(Q[EBE[b]], fark(DIN[b], DIN[EBE[b]]))); return P; }

/** kol ters kinematiği; omuz noktası sh */
function kol(Q, sh, sol, bilek, kutup) {
  const s = sol ? 1 : -1, ad = sol ? 'Left' : 'Right', v = fark(bilek, sh), l0 = Math.hypot(...v), d = kat(v, 1 / l0), L = Math.min(l0, (UA + FA) * .995), c = (UA * UA + L * L - FA * FA) / (2 * UA * L);
  let pl = birim(fark(kutup, kat(d, nok(d, kutup)))); const e = top(top(sh, kat(d, UA * c)), kat(pl, UA * Math.sqrt(Math.max(1 - c * c, 0)))), w = top(sh, kat(d, L)), r = [0, SA * s, -CA], u = birim(cap(fark(e, sh), fark(w, e))), h0 = [0, CA * s, SA];
  Q[NO[ad + 'UpperArm']] = iki(r, h0, fark(e, sh), kat(u, -s)); Q[NO[ad + 'LowerArm']] = iki(r, h0, fark(w, e), kat(u, -s)); return { e, w };
}
/** silah çerçevesi G (3x3) ve tetik noktası tr'ye göre iki eli yerleştirir; om: [sol omuz, sağ omuz] */
export function kavra(Q, om, G, tr, tut, solEl, solBos, solDon) {
  const l = [G[1], G[4], G[7]], u = [G[2], G[5], G[8]];
  if (om[1]) { const t = uyg(don(l, -18), u), d = cap(l, t), r = [0, -SA, -CA], a = sutun(t, d, cap(t, d)), b = sutun(X, r, cap(X, r)); const gp = top(tr, uyg(G, tut)); kol(Q, om[1], false, fark(fark(gp, kat(d, 118)), kat(l, 36)), [-.25, -.75, -1]); Q[NO.RightHand] = carT(a, b); }
  if (om[0]) {
    let d2 = uyg(don(u, 40), kat(l, -1)), t2 = cap(u, d2), u2 = u; if (solDon) { d2 = uyg(solDon, d2); t2 = uyg(solDon, t2); u2 = uyg(solDon, u); } const r = [0, SA, -CA], lp = solBos || top(tr, uyg(G, solEl)), wl = fark(fark(lp, kat(d2, 96)), kat(u2, 42)), k = kol(Q, om[0], true, wl, [-.1, .55, -1]);
    Q[NO.LeftHand] = carT(sutun(t2, d2, cap(t2, d2)), sutun(X, r, cap(X, r))); return k;
  }
}

function bacak(Q, sol, uyluk, diz, ayak, ac) { const a = sol ? 'Left' : 'Right', H = Q[0], T = car(car(H, dx(ac * (sol ? 1 : -1))), dy(-uyluk)); Q[NO[a + 'UpperLeg']] = T; Q[NO[a + 'LowerLeg']] = car(T, dy(diz)); const f = car(H, dy(ayak)); Q[NO[a + 'Foot']] = f; Q[NO[a + 'Toes']] = ayak < 12 ? f : car(H, dy(ayak * .3)); }

const yumus = (a, b, t) => a + (b - a) * t;
/**
 * o: {pitch (derece, yukarı +), egik 0..1, hiz (m/sn), yon (hareket yönü, gövdeye göre radyan), faz, hava 0..1, tep 0..1, doldur 0..1|0, olum 0..1, silah:{tut, sol, kisa}, cek 0..1}
 * dönüş: {M: Float32Array(16*kemik) sütun sıralı metre, G, tr}  tr metre
 */
export function poz(o) {
  const n = KEMIK.length, Q = Array(n).fill(I), e = o.egik || 0, h = Math.min(1, (o.hiz || 0) / 5.6), p = Math.max(-80, Math.min(80, o.pitch || 0));
  let yn = o.yon || 0, ters = 1; if (Math.abs(yn) > 1.75) { yn -= Math.sign(yn) * Math.PI; ters = -1; } const kal = KL ? 0 : -(yn / RAD) * .75 * Math.min(1, h * 3);        // kalça hareket yönüne döner
  const s = Math.sin(o.faz || 0), lean = 8 + 6 * h * ters * (1 - Math.abs(yn) / 1.6) + 12 * e - p * .28;
  Q[0] = dz(-8 + kal); Q[1] = car(dz(-12 + kal * .4), dy(lean * .5)); Q[2] = car(dz(-16 + 4 * s * h), dy(lean)); Q[3] = car(Q[2], dy(-lean * .5)); Q[4] = car(car(dz(-3), dx(10)), dy(10 - p * .85));
  if (KL) klipBacak(Q, o, e); else for (const [ad, of] of [['Left', 0], ['Right', Math.PI]]) {
    const f = (o.faz || 0) + of, si = Math.sin(f) * ters, co = Math.cos(f) * ters, sol = ad === 'Left', du = sol ? [20, 18, 0] : [-14, 14, 0], cu = sol ? [86, 100, 0] : [22, 104, 38], A = 14 + 30 * h, K = 30 + 62 * h, w = Math.min(1, h * 4);
    let t = yumus(du[0], A * si + 3, w), k = yumus(du[1], 10 + K * Math.max(0, co) ** 1.3 + (si > 0 ? 8 : 4), w), a = yumus(0, -10 * Math.max(si, 0) + 34 * Math.max(-si, 0) * h, w);
    if (e) { t = yumus(t, cu[0] + 16 * si * w, e); k = yumus(k, cu[1] + 14 * Math.max(0, co) * w, e); a = yumus(a, cu[2] * (1 - w * .5), e); }
    if (o.hava) { t = yumus(t, sol ? 48 : 12, o.hava); k = yumus(k, sol ? 74 : 50, o.hava); a = yumus(a, 24, o.hava); }
    bacak(Q, sol, t, k, a, sol ? 4 : 7);
  }
  const S = Q[2]; for (const a of ['LeftShoulder', 'RightShoulder']) Q[NO[a]] = S;
  // zemine oturt
  let P = fk(Q), mz = 1e9; for (const a of ['LeftFoot', 'RightFoot']) for (const x of [-70, 190]) mz = Math.min(mz, top(P[NO[a]], uyg(Q[NO[a]], [x, 0, -80]))[2]);
  let of = [0, 0, -mz]; P = fk(Q, of);
  const sil = o.silah || {}, d = o.doldur || 0, dk = d ? Math.sin(Math.min(1, d) * Math.PI) ** .6 : 0, ck = 1 - (o.cek ?? 1), tp = o.tep || 0;
  const pp = p + tp * 2.4 - ck * 45 - dk * 10, G = car(dz(dk * 10), car(dy(-pp), dx(dk * -14))), bas = P[NO.Chest], kok = top(bas, uyg(dy(-lean * .35), [18, -78, 268])); let tr = top(kok, uyg(dy(-p * .9 + ck * 30), [(sil.kisa ? 400 : 232) - tp * 26, -6, 48 - dk * 60]));
  let sb = null; if (d) { const m = top(tr, uyg(G, sil.sarj || [70, 0, -120])), k = top(P[NO.Hips], [90, 170, 60]), t = d < .3 ? d / .3 : d < .5 ? 1 : d < .75 ? 1 - (d - .5) / .25 : 0; sb = top(kat(m, 1 - t), kat(k, t)); }
  const om = [P[NO.LeftUpperArm], P[NO.RightUpperArm]]; kavra(Q, om, G, tr, sil.tut || [-46, 0, -88], sil.sol || [235, 0, -28], sb);
  if (o.olum) {                                  // sırtüstü düşüş
    const t = Math.min(1, o.olum), g = t * t * (3 - 2 * t), B = car(dz((o.olumYon || 0) * g), dy(-88 * g)); for (let b = 0; b < n; b++) Q[b] = car(B, Q[b]);
    if (t > .35) { const k = Math.min(1, (t - .35) / .4); for (const a of ['Left', 'Right']) { Q[NO[a + 'UpperArm']] = car(Q[2], dx((a === 'Left' ? -25 : 25) * k)); Q[NO[a + 'LowerArm']] = car(Q[2], dx((a === 'Left' ? -12 : 12) * k)); Q[NO[a + 'Hand']] = Q[2]; } }
    of = [-420 * g, 0, of[2] * (1 - g) + (-930 + 150) * g];
  }
  P = fk(Q, of); const M = new Float32Array(16 * n); for (let b = 0; b < n; b++) yaz(M, b * 16, Q[b], fark(P[b], uyg(Q[b], DIN[b])));
  return { M, G, tr: kat(tr, .001), P, Q };
}
export function yaz(M, i, q, t) { M[i] = q[0]; M[i + 1] = q[3]; M[i + 2] = q[6]; M[i + 3] = 0; M[i + 4] = q[1]; M[i + 5] = q[4]; M[i + 6] = q[7]; M[i + 7] = 0; M[i + 8] = q[2]; M[i + 9] = q[5]; M[i + 10] = q[8]; M[i + 11] = 0; M[i + 12] = t[0] * .001; M[i + 13] = t[1] * .001; M[i + 14] = t[2] * .001; M[i + 15] = 1; }

/** birinci şahıs kollar: göz orijinde. tr mm, G 3x3 */
export function kollar(G, tr, sil, sb, solYok, solDon) {
  const n = KEMIK.length, Q = Array(n).fill(I), om = [[-60, 175, -245], [-90, -190, -235]], M = new Float32Array(16 * n), P = []; const kr = kavra(Q, solYok ? [null, om[1]] : om, G, tr, sil.tut || [-46, 0, -88], sil.sol || [235, 0, -28], sb, solDon);
  for (const [a, o] of [['Left', om[0]], ['Right', om[1]]]) {
    const u = NO[a + 'UpperArm'], l = NO[a + 'LowerArm'], h = NO[a + 'Hand'], gizle = solYok && a === 'Left'; P[u] = gizle ? [-500, 0, -900] : o; P[l] = top(P[u], uyg(Q[u], fark(DIN[l], DIN[u]))); P[h] = top(P[l], uyg(Q[l], fark(DIN[h], DIN[l])));
    for (const b of [u, l, h]) yaz(M, b * 16, Q[b], fark(P[b], uyg(Q[b], DIN[b])));
  }
  return M;
}

// ---- isabet kapsülleri: [bölge, kemik, a, b, yarıçap] dinlenme pozunda mm
const KUT = [['kafa', 'Head', [8, 0, 1590], [8, 0, 1690], 108], ['gogus', 'Chest', [0, -70, 1370], [0, 70, 1370], 150], ['gogus', 'Chest', [0, 0, 1240], [0, 0, 1330], 165], ['karin', 'Spine', [0, 0, 1050], [0, 0, 1170], 155], ['karin', 'Hips', [0, -55, 960], [0, 55, 960], 140]];
for (const [a, s] of [['Left', 1], ['Right', -1]]) KUT.push(['kol', a + 'UpperArm', [0, 185 * s, 1420], [0, 371 * s, 1198], 58], ['kol', a + 'LowerArm', [0, 371 * s, 1198], [0, 570 * s, 960], 48], ['bacak', a + 'UpperLeg', [0, 95 * s, 900], [0, 95 * s, 520], 88], ['bacak', a + 'LowerLeg', [0, 95 * s, 480], [0, 95 * s, 60], 66]);
/** ışın (dünya) ile oyuncu; o: {x,y,z,yaw}, pz: poz çıktısı. {t, bolge} ya da null */
export function isabet(o, pz, ox, oy, oz, dx_, dy_, dz_, en) {
  // dünya -> çalışma (m): ileri = -z, sol = -x (yaw 0)
  const s = Math.sin(o.yaw), c = Math.cos(o.yaw), wx = ox - o.x, wy = oy - o.y, wz = oz - o.z, A = [-(s * wx + c * wz), -(c * wx - s * wz), wy], D = [-(s * dx_ + c * dz_), -(c * dx_ - s * dz_), dy_], M = pz.M; let iyi = null;
  for (const [bl, k, a, b, r] of KUT) {
    const i = NO[k] * 16, n = p => [M[i] * p[0] / 1000 + M[i + 4] * p[1] / 1000 + M[i + 8] * p[2] / 1000 + M[i + 12], M[i + 1] * p[0] / 1000 + M[i + 5] * p[1] / 1000 + M[i + 9] * p[2] / 1000 + M[i + 13], M[i + 2] * p[0] / 1000 + M[i + 6] * p[1] / 1000 + M[i + 10] * p[2] / 1000 + M[i + 14]], t = kapsulIsin(A, D, n(a), n(b), r / 1000);
    if (t !== null && t < en && (!iyi || t < iyi.t - (bl === 'kafa' ? -.12 : 0))) iyi = { t, bolge: bl };
  }
  return iyi;
}
function kapsulIsin(o, d, a, b, r) {
  const ba = fark(b, a), oa = fark(o, a), baba = nok(ba, ba), bard = nok(ba, d), baoa = nok(ba, oa), rdoa = nok(d, oa), oaoa = nok(oa, oa), A = baba - bard * bard; let B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba, h = B * B - A * C;
  if (h >= 0 && A > 1e-9) { const t = (-B - Math.sqrt(h)) / A, y = baoa + t * bard; if (y > 0 && y < baba) return t > 0 ? t : null; const oc = y <= 0 ? oa : fark(o, b); B = nok(d, oc); C = nok(oc, oc) - r * r; h = B * B - C; if (h > 0) { const q = -B - Math.sqrt(h); return q > 0 ? q : null; } }
  return null;
}
/** kafa merkezinin dünya konumu */
export function kafa(o, pz) { const i = NO.Head * 16, M = pz.M, p = [.008, 0, 1.64], x = M[i] * p[0] + M[i + 8] * p[2] + M[i + 12], y = M[i + 1] * p[0] + M[i + 9] * p[2] + M[i + 13], z = M[i + 2] * p[0] + M[i + 10] * p[2] + M[i + 14], s = Math.sin(o.yaw), c = Math.cos(o.yaw); return [o.x - s * x - c * y, o.y + z, o.z - c * x + s * y]; }
