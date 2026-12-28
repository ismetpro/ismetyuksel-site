/**
 * Her gökdelenin kendi cephesi: camı, taşı ya da metali, düşey kirişleri, kat bantları, teras
 * korkulukları ve tacı. Parçalar cam cephe ve kule tacı işleriyle birlikte yerine oturur.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { lerp } = THREE.MathUtils;
const Y = V(0, 1, 0);
const TAU = Math.PI * 2;

/**
 * wall: cam ya da taş yüzey. cell: pencere aralığı; band: kat hizasındaki dolu kuşağın payı ve rengi;
 *   taşta (base) side/low/high: pencerenin kenar payı, alt ve üst oranı, between: pencereler arası dikey dolgu.
 * fins: düşey kiriş, bands: kat kuşağı, posts: köşe, louvers: mekanik katlar, edge: teras korkuluğu
 */
export const SKINS = [
  { // The Shard: demir oranı düşük beyaz cam, birbirine değmeyen yüzeyler
    wall: { cell: 1.5, band: [0.16, 0xdfe8ec], frame: 0xe9eef0, metal: 0.62, vary: 0.2 },
    fins: [{ step: 6, w: 0.16, d: 0.22, look: 'alu', color: 0xe6ecef }], bands: [{ every: 3, h: 0.16, d: 0.16, look: 'alu', color: 0xd9e2e6 }], posts: { w: 0.5, look: 'alu', color: 0xf2f5f6 },
  },
  { // Chrysler: açık gri tuğla, koyu pencere sıraları, paslanmaz çelik taç
    wall: { base: 'brick_wall', tint: 0xd8d4cb, cell: 2.3, side: 0.24, low: 0.24, high: 0.82, between: 0x4d4f52, frame: 0x2f3236 },
    fins: [{ step: 4.6, w: 0.85, d: 0.34, look: 'paleBrick', color: 0xe2ded5 }], posts: { w: 1.7, look: 'paleBrick', color: 0xeae6dd }, edge: { h: 1.5, look: 'stone', color: 0xe4dfd4 },
  },
  { // Empire State: Indiana kireçtaşı, alüminyum pencere altları, nikel şeritler
    wall: { base: 'stucco', tint: 0xd9cfbb, cell: 2.1, side: 0.17, low: 0.27, high: 0.86, between: 0x6d6f70, frame: 0x7c2f28, joints: true },
    fins: [{ step: 4.2, w: 0.62, d: 0.4, look: 'stone', color: 0xe3d9c6 }, { step: 4.2, shift: 0.5, w: 0.14, d: 0.2, look: 'bright', color: 0xe8ebee }], posts: { w: 2.2, look: 'stone', color: 0xe8dfcd }, edge: { h: 1.7, look: 'stone', color: 0xe3d9c6 },
  },
  { // Petronas: her katta paslanmaz çelik güneş kırıcı
    wall: { cell: 1.35, band: [0.42, 0xb9c0c4], frame: 0xaeb6bb, metal: 0.45, vary: 0.12 },
    bands: [{ h: 0.36, d: 0.62, look: 'bright', color: 0xe2e6e8 }, { y: -1.35, h: 0.12, d: 0.3, look: 'bright', color: 0xd4dadd }], posts: { w: 0.62, look: 'bright', color: 0xe8ebed }, edge: { h: 1.1, look: 'bright', color: 0xdde2e5 },
  },
  { // Taipei 101: yeşil çift cam, dışa açılan sekiz katlık boğumlar
    wall: { cell: 1.45, band: [0.26, 0x6fa597], frame: 0xa8cfc2, metal: 0.55, vary: 0.16 },
    fins: [{ step: 2.9, w: 0.13, d: 0.3, look: 'alu', color: 0x9cc4b8 }], bands: [{ h: 0.2, d: 0.2, look: 'alu', color: 0x86b0a4 }], posts: { w: 0.9, look: 'alu', color: 0xb9d3c8 }, edge: { h: 1.2, look: 'alu', color: 0xc6dbd2 },
  },
  { // Willis: siyah anotlu alüminyum çerçeve, bronz cam, panjurlu mekanik katlar
    wall: { cell: 1.5, band: [0.34, 0x33363b], frame: 0x2a2d31, metal: 0.5, vary: 0.22 },
    fins: [{ step: 4.58, w: 0.62, d: 0.32, look: 'dark', color: 0x62666d }, { step: 1.527, w: 0.1, d: 0.16, look: 'dark', color: 0x7a7f86 }], bands: [{ h: 0.38, d: 0.24, look: 'dark', color: 0x585c63 }], posts: { w: 0.9, look: 'dark', color: 0x3f4349 },
    louvers: [[29, 32], [64, 65], [88, 89], [104, 107]], edge: { h: 1.2, look: 'dark', color: 0x3f4349 },
  },
  { // Lotte: porselen beyazı ince çizgiler, tepeye kadar inen yarık
    wall: { cell: 1.6, band: [0.2, 0xeef1f1], frame: 0xf2f4f4, metal: 0.55, vary: 0.12 },
    fins: [{ step: 4.7, w: 0.2, d: 0.42, look: 'white', color: 0xf7f6f1 }], bands: [{ every: 5, h: 0.3, d: 0.26, look: 'white', color: 0xf3f1ea }], seams: 2,
  },
  { // Shanghai: buzlu dış kabuk, her katta halka
    wall: { cell: 1.5, band: [0.14, 0xe4eef2], frame: 0xdbe6ea, metal: 0.6, vary: 0.1 },
    bands: [{ h: 0.3, d: 0.5, look: 'alu', color: 0xe3eaed }], fins: [{ step: 6.2, w: 0.12, d: 0.2, look: 'alu', color: 0xd7e1e5 }],
  },
  { // Merdeka 118: üçgen yüzeyli elmas kesim cam
    wall: { cell: 1.5, band: [0.12, 0x9fb6c4], frame: 0xb4c4cd, metal: 0.72, vary: 0.26, facets: true },
    diagonals: { w: 0.5, d: 0.34, look: 'bright', color: 0xe6ecef }, posts: { w: 0.7, look: 'bright', color: 0xeef2f3 }, bands: [{ every: 5, h: 0.26, d: 0.26, look: 'bright', color: 0xd5dde1 }],
  },
  { // Burj Khalifa: aynalı cam, paslanmaz çelik kirişler, teraslar
    wall: { cell: 1.3, band: [0.3, 0xb4babd], frame: 0xc2c8cb, metal: 0.68, vary: 0.14 },
    fins: [{ step: 2.6, w: 0.14, d: 0.36, look: 'bright', color: 0xf0f2f2 }], bands: [{ h: 0.24, d: 0.2, look: 'bright', color: 0xc9cfd2 }], louvers: [[17, 18], [40, 41], [73, 74], [109, 110], [136, 137], [155, 156]], edge: { h: 1.2, look: 'bright', color: 0xe3e7e8 },
  },
];

const piece = (look, size, matrix, shape = 'box', extra = {}) => ({ look, size: V(...size), matrix, shape, ghost: true, deco: true, ...extra });
const inCell = ({ x, z, w, d, r, turn }, p, margin) => {
  const [dx, dz] = [p.x - x, p.z - z];
  if (r) return Math.hypot(dx, dz) < r - margin;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return Math.abs(c * dx - s * dz) < w / 2 - margin && Math.abs(s * dx + c * dz) < d / 2 - margin;
};

/** İki nokta arasında çubuk; genişliği yüzey boyunca, derinliği dışarı doğru. */
export function beam(look, from, to, out, w, d, extra) {
  const up = to.clone().sub(from);
  const length = up.length();
  up.divideScalar(length);
  const across = up.clone().cross(out).normalize();
  const face = across.clone().cross(up);
  return piece(look, [w, length, d], new THREE.Matrix4().makeBasis(across, up, face).setPosition(from.clone().add(to).multiplyScalar(0.5)), 'box', extra);
}

const SIDES = [['s', 0], ['n', Math.PI], ['e', Math.PI / 2], ['w', -Math.PI / 2]];

/** Bir gövdenin alt ve üst kesiti arasındaki yüzeyler. point(u, v, pay): u yüzey boyunca, v aşağıdan yukarı. */
function facesOf(low, top, y0, y1) {
  if (low.r) {
    const point = (a, v, off = 0) => V(lerp(low.x, top.x, v) + Math.cos(a) * (lerp(low.r, top.r, v) + off), lerp(y0, y1, v), lerp(low.z, top.z, v) + Math.sin(a) * (lerp(low.r, top.r, v) + off));
    return [{ round: true, span: TAU * low.r, point, outAt: (a) => V(Math.cos(a), 0, Math.sin(a)) }];
  }
  return SIDES.filter(([side]) => !low.open[side]).map(([side, angle]) => {
    const long = side === 's' || side === 'n';
    const [w0, w1, d0, d1] = long ? [low.w, top.w, low.d, top.d] : [low.d, top.d, low.w, top.w];
    const turn = low.turn + angle;
    const across = V(1, 0, 0).applyAxisAngle(Y, turn);
    const out = V(0, 0, 1).applyAxisAngle(Y, turn);
    const point = (u, v, off = 0) => V(lerp(low.x, top.x, v), lerp(y0, y1, v), lerp(low.z, top.z, v)).addScaledVector(across, u * lerp(w0, w1, v)).addScaledVector(out, lerp(d0, d1, v) / 2 + off);
    return { side, across, out, w0, w1, point, turn, outAt: () => out };
  });
}

/** Yüzeyin başka gövdeye gömülmeyen aralıkları: [u0, u1] listesi. */
function openSpans({ point }, others) {
  if (!others.length) return [[-0.5, 0.5]];
  const free = (u) => !others.some((cell) => inCell(cell, point(u, 0.5, -0.02), 0.02));
  const N = 48;
  const edge = (a, b) => { // a açık, b gömülü
    for (let i = 0; i < 9; i++) {
      const m = (a + b) / 2;
      if (free(m)) a = m;
      else b = m;
    }
    return a;
  };
  const out = [];
  let from = null;
  for (let i = 0; i <= N; i++) {
    const u = (i / N - 0.5) * 0.9999;
    if (free(u)) from ??= i ? edge(u, ((i - 1) / N - 0.5) * 0.9999) : -0.5;
    else if (from !== null) {
      out.push([from, edge(((i - 1) / N - 0.5) * 0.9999, u)]);
      from = null;
    }
  }
  if (from !== null) out.push([from, 0.5]);
  return out.filter(([a, b]) => b - a > 0.01);
}

/** Cam ya da taş yüzey; eğimli ve daralan gövdede dikişsiz birleşir. */
export function skinPane(low, top, y0, y1, index, rest) {
  const others = rest.filter((cell) => cell !== low);
  return facesOf(low, top, y0, y1).flatMap((face) => {
    if (face.round) {
      const up = V(top.x - low.x, y1 - y0, top.z - low.z);
      const length = up.length();
      return { side: null, piece: { look: 'glass', size: V(length, low.r * 2, low.r * 2), matrix: new THREE.Matrix4().makeBasis(up.divideScalar(length), V(-1, 0, 0), V(0, 0, 1)).setPosition((low.x + top.x) / 2, (y0 + y1) / 2, (low.z + top.z) / 2), shape: 'tube', taper: top.r / low.r, ghost: true } };
    }
    return openSpans(face, others).map(([u0, u1]) => {
      const middle = (u0 + u1) / 2;
      const [a, b] = [face.point(middle, 0, 0.16), face.point(middle, 1, 0.16)];
      const up = b.clone().sub(a);
      const length = up.length();
      up.divideScalar(length);
      const matrix = new THREE.Matrix4().makeBasis(face.across, up, face.across.clone().cross(up)).setPosition(a.add(b).multiplyScalar(0.5));
      return { side: face.side, piece: { look: 'glass', size: V(face.w0 * (u1 - u0), length, 0.2), matrix, shape: 'pane', taper: face.w1 / face.w0, ghost: index === 0 && face.side === 's' } };
    });
  });
}

/** Yüzeylerin önündeki gerçek parçalar. rest: etabın bütün gövdeleri; above: üst etabın gövdeleri */
export function dressing(skin, low, top, lift, rest, above) {
  const { y0, y1, floors, high, from } = lift;
  const others = rest.filter((cell) => cell !== low);
  const buried = (p) => others.some((cell) => inCell(cell, p, 0.5));
  const out = {};
  const put = (side, item) => (out[side ?? 'round'] ??= []).push(item);
  for (const face of facesOf(low, top, y0, y1)) {
    const { point, outAt, side } = face;
    const stick = (look, u, w, d, color, off = d / 2 + 0.14, [v0, v1] = [0, 1], u1 = u) => {
      if (buried(point((u + u1) / 2, 0.5))) return;
      put(side, beam(look, point(u, v0, off), point(u1, v1, off), outAt(u), w, d, { color }));
    };
    const wide = face.round ? face.span : face.w0;
    const spans = face.round ? null : openSpans(face, others);
    for (const { step, w, d, look, color, shift = 0 } of skin.fins ?? []) {
      const n = Math.max(face.round ? 6 : 1, Math.round(wide / step));
      for (let k = face.round || shift ? 0 : 1; k < n; k++) stick(look, face.round ? ((k + shift) / n) * TAU : (k + shift) / n - 0.5, w, d, color);
    }
    if (skin.diagonals && !face.round) {
      const { w, d, look, color } = skin.diagonals;
      const flip = lift.index % 2 ? 1 : -1;
      stick(look, -0.5 * flip, w, d, color, 0.3, [0, 1], 0);
      stick(look, 0.5 * flip, w, d, color, 0.3, [0, 1], 0);
    }
    if (skin.seams && face.round) for (let k = 0; k < skin.seams; k++) for (const s of [-0.045, 0.045]) stick('white', (k / skin.seams) * TAU + Math.PI / 2 + s, 0.5, 0.9, 0xfffdf6);
    for (const { every = 1, y = 0, h, d, look, color } of skin.bands ?? []) {
      for (let f = 1; f <= floors; f++) {
        if ((from + f - 1) % every) continue;
        const v = (f * high - 0.2 + y) / (y1 - y0);
        if (face.round) {
          const r = lerp(low.r, top.r, v) + d;
          if (y) continue; // kat arası kuşak yuvarlak gövdede odadan geçerdi
          put(side, piece(look, [Math.min(h, 0.38), r * 2, r * 2], new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(lerp(low.x, top.x, v), y0 + f * high - 0.2, lerp(low.z, top.z, v)), 'disc', { color }));
        } else {
          for (const [u0, u1] of spans) put(side, piece(look, [lerp(face.w0, face.w1, v) * (u1 - u0) + d * 1.6, h, d], new THREE.Matrix4().makeRotationY(face.turn).setPosition(point((u0 + u1) / 2, v, d / 2 + 0.05)), 'box', { color }));
        }
      }
    }
    for (const [a, b] of skin.louvers ?? []) {
      for (let f = Math.max(a, from); f <= Math.min(b, lift.to); f++) {
        const v = ((f - from + 0.5) * high) / (y1 - y0);
        if (face.round) {
          const n = Math.max(10, Math.round(wide / 3.2));
          for (let k = 0; k < n; k++) {
            const [p, q] = [point((k / n) * TAU, v, 0.2), point(((k + 1) / n) * TAU, v, 0.2)];
            if (!buried(p)) put(side, beam('louver', p, q, outAt(((k + 0.5) / n) * TAU), high - 0.45, 0.22, { color: 0xaab1b6 }));
          }
        } else for (const [u0, u1] of spans) put(side, piece('louver', [lerp(face.w0, face.w1, v) * (u1 - u0) + 0.1, high - 0.45, 0.2], new THREE.Matrix4().makeRotationY(face.turn).setPosition(point((u0 + u1) / 2, v, 0.2)), 'box', { color: 0xaab1b6 }));
      }
    }
    if (skin.posts && !face.round) {
      const { w, look, color } = skin.posts;
      const p = [point(0.5, 0), point(0.5, 1)];
      if (!buried(p[0])) put(side, beam(look, p[0], p[1], face.out.clone().add(face.across).normalize().applyAxisAngle(Y, Math.PI / 4), w, w, { color }));
    }
    // Üstü açık kalan kenara teras korkuluğu.
    if (skin.edge) {
      const { h, look, color } = skin.edge;
      const flush = above?.some((cell) => cell.r === low.r && Math.abs(cell.x - low.x) < 0.3 && Math.abs(cell.z - low.z) < 0.3 && Math.abs((cell.w ?? 0) - (top.w ?? 0)) < 0.3 && Math.abs((cell.d ?? 0) - (top.d ?? 0)) < 0.3);
      if (!flush) {
        const n = face.round ? 14 : 3;
        for (let k = 0; k < n; k++) {
          const [a, b] = face.round ? [(k / n) * TAU, ((k + 1) / n) * TAU] : [k / n - 0.5, (k + 1) / n - 0.5];
          const [p, q] = [point(a, 1, -0.1), point(b, 1, -0.1)];
          const middle = p.clone().add(q).multiplyScalar(0.5);
          if (above?.some((cell) => inCell(cell, middle, -0.3)) || buried(middle)) continue;
          p.y = q.y = y1 + h / 2 - 0.1;
          put(side, beam(look, p, q, outAt((a + b) / 2), h, 0.36, { color }));
        }
      }
    }
  }
  return out;
}

/** Zemin kat: yüksek cam lobi, saçak ve basamak. */
export function entrance({ x, w, r }, cells, skin) {
  const metal = skin.posts ?? { look: 'alu', color: 0xe6ecef };
  let front = 60;
  while (front > 0 && !cells.some((cell) => inCell(cell, V(x, 0, front), 0))) front -= 0.1;
  const wide = Math.min(16, (w ?? r * 1.4) * 0.4);
  const at = (px, y, pz) => new THREE.Matrix4().makeTranslation(x + px, y, front + pz);
  const out = [
    piece(metal.look, [wide + 2, 0.35, 5], at(0, 5, 2.4), 'box', { color: metal.color }),
    piece('bright', [wide + 2.2, 0.14, 5.2], at(0, 5.22, 2.4), 'box', { color: 0xf0f2f3 }),
    piece('glow', [wide, 0.06, 0.3], at(0, 4.8, 3.6), 'box', { color: 0xffffff }),
    piece('stone', [wide + 3, 0.16, 6], at(0, 0.17, 2.6), 'box', { color: 0xb9b6ae }),
  ];
  for (const s of [-1, 1]) out.push(piece('bright', [4.8, 0.36, 0.36], at(s * (wide / 2 + 0.4), 2.5, 4.4).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), 'cylinder', { color: 0xe6eaec }));
  const n = Math.max(3, Math.round(wide / 2.2));
  for (let k = 0; k <= n; k++) out.push(piece('bright', [0.1, 4.6, 0.16], at((k / n - 0.5) * wide, 2.4, 0.45), 'box', { color: 0xdfe4e7 }));
  out.push(piece('mirror', [wide, 4.6, 0.12], at(0, 2.4, 0.36), 'box', { color: 0x7d96a4 }));
  return out;
}

/* ------------------------------------ taçlar ------------------------------------ */

const upright = (x, y, z) => new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, y, z);
const ring = (x, y, r, h, color = 0xe8ebed, look = 'bright') => piece(look, [h, r * 2, r * 2], upright(x, y, 0), 'disc', { color });
const ball = (x, y, r, color = 0xe8ebed) => piece('bright', [r * 2, r * 2, r * 2], new THREE.Matrix4().makeTranslation(x, y, 0), 'ball', { color });
const around4 = (make) => [0, 1, 2, 3].flatMap((k) => make(new THREE.Matrix4().makeRotationY((k * Math.PI) / 2), k));
const shift = (matrix, x, y, z) => matrix.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
const frame = (c, look, color, t = 0.5) => { // cam levhanın çerçevesi ve kayıtları
  const [y, h, thin] = [(c.y0 + c.y1) / 2, c.y1 - c.y0, c.w < c.d];
  const long = thin ? c.d : c.w;
  const at = (u, py) => new THREE.Matrix4().makeTranslation(c.x + (thin ? 0 : u), py, c.z + (thin ? u : 0));
  const size = (along, up) => (thin ? [Math.max(c.w, 0.6) + 0.12, up, along] : [along, up, Math.max(c.d, 0.6) + 0.12]);
  const out = [];
  const n = Math.max(2, Math.round(long / 3));
  for (let k = 0; k <= n; k++) out.push(piece(look, size(k % n ? 0.18 : t, h), at((k / n - 0.5) * long, y), 'box', { color }));
  const rows = Math.round(h / 4);
  for (let k = 0; k <= rows; k++) out.push(piece(look, size(long, k % rows ? 0.16 : t), at(0, c.y0 + (k / rows) * h), 'box', { color }));
  return out;
};

/** k. taç parçasının süsleri; solid: ana parçanın yerine geçecek görünüş */
const CROWNS = [
  (c) => ({ deco: frame(c, 'alu', 0xeef3f5) }),
  (c, k) => {
    const steel = 0xe9ecee;
    if (c.r) return { look: 'bright', color: steel, deco: k === 6 ? [ring(0, c.y0, 2, 0.5), ring(0, c.y0 + 2, 1.7, 0.3)] : [] };
    const { w, y0 } = c;
    const tall = 6 + w * 0.42;
    return {
      look: 'bright', color: 0xd9dde0, size: [w * 0.8, 6, w * 0.8],
      deco: around4((turn) => {
        // İç içe kemerler ve güneş ışını gibi dizilen üçgen pencereler.
        const out = [piece('bright', [w, tall, 0.9], shift(turn, 0, y0 + tall / 2 - 0.5, w / 2 - 0.3), 'arch', { color: steel }), piece('dark', [w * 0.84, tall * 0.86, 0.12], shift(turn, 0, y0 + tall * 0.43 - 0.5, w / 2 + 0.17), 'arch', { color: 0x8b9298 }), piece('bright', [w * 0.62, tall * 0.68, 0.16], shift(turn, 0, y0 + tall * 0.34 - 0.5, w / 2 + 0.22), 'arch', { color: steel })];
        const n = Math.max(3, Math.round(w / 2.6));
        for (let i = 0; i < n; i++) {
          const a = ((i + 0.5) / n) * Math.PI;
          out.push(piece('glow', [w * 0.085 + 0.25, tall * 0.13 + 0.2, 0.14], shift(turn, Math.cos(a) * w * 0.365, y0 - 0.5 + Math.sin(a) * tall * 0.75, w / 2 + 0.2).multiply(new THREE.Matrix4().makeRotationZ(a - Math.PI / 2)), 'wedge', { color: 0xfff0c2 }));
        }
        return out;
      }),
    };
  },
  (c, k) => ({ look: 'bright', color: 0xdfe2e4, deco: [ring(0, c.y0, c.r + 0.7, 0.6), ring(0, (c.y0 + c.y1) / 2, c.r + 0.35, 0.3), ...(k === 0 ? around4((turn) => [piece('bright', [0.5, 14, 2.6], shift(turn, 0, c.y0 - 1, 5.2), 'box', { color: 0xe8ebed }), piece('stone', [2.4, 11, 1.4], shift(turn, 0, c.y0 - 5, 6.6), 'box', { color: 0xe3d9c6 })]) : [])] }),
  (c, k) => {
    if (!c.r) {
      const legs = [-1, 1].map((s) => beam('bright', V(s * 13, 134, 0), V(s * 0.8, c.y0 - 0.3, 0), V(0, 0, 1), 1.3, 1.3, { color: 0xe4e8ea }));
      return { deco: [...legs, piece('bright', [24, 0.7, 5.6], new THREE.Matrix4().makeTranslation(0, c.y0, 0), 'box', { color: 0xe4e8ea }), piece('bright', [24, 0.5, 5.6], new THREE.Matrix4().makeTranslation(0, c.y1, 0), 'box', { color: 0xe4e8ea }), piece('bright', [24, 0.3, 5.4], new THREE.Matrix4().makeTranslation(0, (c.y0 + c.y1) / 2, 0), 'box', { color: 0xe4e8ea }), ball(0, c.y0 - 1, 1.2)] };
    }
    const step = (k - 1) % 5;
    const h = c.y1 - c.y0;
    return { look: 'bright', color: 0xe2e6e8, deco: [0, 0.25, 0.5, 0.75].map((v) => ring(c.x, c.y0 + v * h, c.r * (1.25 - v * 0.2) + 0.25, 0.5)).concat(step === 0 ? [0, 1, 2].map((i) => ring(c.x, c.y0 - 0.5 + i * 1.6, 9 - i * 1.7, 1.2)) : [], step === 3 ? [ball(c.x, c.y1, 2.1)] : []) };
  },
  (c, k) => ({ look: 'alu', color: 0xb4cfc4, deco: [ring(0, c.y0, c.r + 1.4 - k * 0.15, 0.9, 0xc6dbd2, 'alu'), ring(0, c.y0 + 4.5, c.r + 0.7, 0.5, 0xc6dbd2, 'alu'), ring(0, c.y0 + 9, c.r + 0.7, 0.5, 0xc6dbd2, 'alu'), ...(k === 0 ? around4((turn) => [piece('glass', [12, 9, 12], shift(turn, 0, c.y0 + 3, 0), 'box'), piece('alu', [12.6, 0.6, 12.6], shift(turn, 0, c.y0 + 7.6, 0), 'box', { color: 0xc6dbd2 })].slice(0, 2)).slice(0, 2) : [])] }),
  (c, k) => ({ look: 'white', color: k % 2 ? 0xd8443a : 0xf4f4f2, deco: [ring(c.x, c.y0, c.r + 0.7, 0.6, 0x5a5f66, 'dark'), ring(c.x, (c.y0 + c.y1) / 2, c.r + 0.3, 0.4, 0xf4f4f2, 'white'), ...(k % 4 === 0 ? [ring(c.x, c.y0 + 2, c.r + 2.2, 3, 0x3f4349, 'dark')] : [])] }),
  (c) => ({ deco: frame(c, 'white', 0xfbfaf5, 0.8) }),
  (c, k) => {
    const deco = [];
    for (let y = c.y0; y <= c.y1; y += 4) deco.push(ring(0, y, c.r + 0.4, 0.3, 0xe3eaed, 'alu'));
    for (let i = 0; i < 16; i++) {
      const [a, b] = [(i / 16) * TAU + k * 0.4, (i / 16) * TAU + 0.4 + k * 0.4];
      deco.push(beam('alu', V(Math.cos(a) * (c.r + 0.2), c.y0, Math.sin(a) * (c.r + 0.2)), V(Math.cos(b) * (c.r + 0.2), c.y1, Math.sin(b) * (c.r + 0.2)), V(Math.cos(a), 0, Math.sin(a)), 0.4, 0.4, { color: 0xeef3f4 }));
    }
    return { deco };
  },
  (c, k) => {
    const deco = [ring(0, c.y0, c.r + 0.5, 0.5), ring(0, (c.y0 + c.y1) / 2, c.r + 0.3, 0.3)];
    if (k < 2) {
      for (let i = 0; i < 8; i++) { // sivri uca toplanan kaburgalar
        const a = (i / 8) * TAU;
        const [r0, r1] = [16 - k * 6, 10 - k * 6];
        deco.push(beam('bright', V(Math.cos(a) * r0, c.y0, Math.sin(a) * r0), V(Math.cos(a) * r1, c.y1, Math.sin(a) * r1), V(Math.cos(a), 0, Math.sin(a)), 0.7, 0.7, { color: 0xeef2f3 }));
        const b = ((i + 1) / 8) * TAU;
        const [p, q] = [V(Math.cos(a) * r0, c.y0, Math.sin(a) * r0), V(Math.cos(b) * r1, c.y1, Math.sin(b) * r1)];
        deco.push(beam('bright', p, q, V(Math.cos(a), 0, Math.sin(a)), 0.4, 0.4, { color: 0xdfe6e9 }));
      }
    }
    return { look: 'bright', color: 0xe2e8ea, deco };
  },
  (c, k) => {
    const deco = [ring(0, c.y0, c.r + 0.8, 0.7), ring(0, (c.y0 + c.y1) / 2, c.r + 0.25, 0.3)];
    if (k < 7) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      deco.push(beam('bright', V(Math.cos(a) * c.r, c.y0, Math.sin(a) * c.r), V(Math.cos(a) * c.r, c.y1, Math.sin(a) * c.r), V(Math.cos(a), 0, Math.sin(a)), 0.2, 0.5, { color: 0xf2f4f4 }));
    }
    return { look: 'bright', color: k < 5 ? 0xbac6cd : 0xe6eaeb, deco };
  },
];
export const crownOf = (id, c, k) => CROWNS[id - 1](c, k);

/** Bir kuleye özgü ekler; etabın cam işiyle gelir. */
export function ornaments(id, lift, count) {
  const { index, y0, y1, cells } = lift;
  const out = [];
  if (id === 2 && index === Math.round(count * 0.8)) { // kartal başlıkları
    const half = cells[0].w / 2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const dir = V(sx, 0, sz).normalize();
      const root = V(sx * half, y0 + 1.5, sz * half);
      out.push(beam('bright', root, root.clone().addScaledVector(dir, 3.6).setY(y0 + 2.6), Y, 1.5, 1.2, { color: 0xe9ecee }), beam('bright', root.clone().addScaledVector(dir, 3.3).setY(y0 + 2.7), root.clone().addScaledVector(dir, 4.8).setY(y0 + 2), Y, 0.8, 0.8, { color: 0xf4f6f7 }));
    }
  }
  if (id === 5) {
    const coin = index === 5;
    if (coin || (index > 5 && index < 21 && index % 2 === 0)) {
      const half = lift.top[0].w / 2; // boğum tepesinde ruyi, altıncı etapta sikke
      out.push(...around4((turn) => (coin
        ? [piece('bright', [0.8, 9, 9], shift(turn, 0, (y0 + y1) / 2, lift.top[0].d / 2 + 5).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)), 'disc', { color: 0xd9c48a }), piece('dark', [2.6, 2.6, 1], shift(turn, 0, (y0 + y1) / 2, lift.top[0].d / 2 + 5.05), 'box', { color: 0x2b3532 })]
        : [piece('alu', [6, 4.2, 1.1], shift(turn, 0, y1 - 1.6, half + 0.4), 'arch', { color: 0xd3e2da }), piece('dark', [4, 2.8, 0.2], shift(turn, 0, y1 - 1.9, half + 1), 'arch', { color: 0x4f8a7c }), piece('alu', [2.2, 1.6, 0.3], shift(turn, 0, y1 - 2.2, half + 1.1), 'arch', { color: 0xd3e2da })])));
    }
  }
  return out;
}
