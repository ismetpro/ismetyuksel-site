/**
 * Dünya harikaları: 10 gökdelen ve yapım sırası. Yükseklik ve kat sayısı gerçek, gövdeler
 * sadeleştirilmiş. Bütün ölçüler metre; orijin temel çukurunun ortası, y = 0 zemin.
 */
import * as THREE from 'three';
import { SKINS, beam, crownOf, dressing, entrance, ornaments, skinPane } from './Facades.js';

export const PIT = 48; // çukurun yarı kenarı
const RAFT = -7.8; // otopark -2
const B1 = -3.9; // otopark -1
const G = 0.1;
const BAYS = [-36, -12, 12, 36];
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const M = () => new THREE.Matrix4();
const at = (x, y, z) => M().makeTranslation(x, y, z);
const turnY = (a) => M().makeRotationY(a);
const UP = M().makeRotationZ(Math.PI / 2); // silindirin ekseni X'tir; dikey durur
const mul = (...list) => list.reduce((a, b) => a.multiply(b), M());
const move = (matrix, p) => V(p.x, p.y, p.z).applyMatrix4(matrix);

const box = (x, z, w, d, turn = 0, open = {}) => ({ x, z, w, d, turn, open });
const cyl = (x, z, r) => ({ x, z, r, turn: 0, open: {} });
function around(cell, angle) {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return { ...cell, x: c * cell.x + s * cell.z, z: -s * cell.x + c * cell.z, turn: cell.turn + angle };
}
/** Katları n eşit etaba böler. */
function even(floors, n) {
  let last = 0;
  return Array.from({ length: n }, (_, i) => {
    const to = Math.floor((floors * (i + 1)) / n + 0.5);
    const size = to - last;
    last = to;
    return size;
  });
}
const spire = (from, to, r0, r1, n, x = 0) => Array.from({ length: n }, (_, i) => ({ r: lerp(r0, r1, i / Math.max(1, n - 1)), x, y0: lerp(from, to, i / n), y1: lerp(from, to, (i + 1) / n) }));

/** cells(i, n, t, kat): i. etabın (1..n) gövdesi; flow: gövde etap içinde de incelir; core: çekirdek kenarı; roof: son kat tavanı */
const SPECS = [
  {
    name: 'The Shard', city: 'Londra', height: 310, roof: 290, floors: 95, glass: 0xc4dae4, lifts: even(95, 20), core: 16, flow: true,
    cells: (i, n, t) => [box(0, 0, lerp(62, 12, t), lerp(62, 12, t) * 0.86)],
    crown: () => [{ w: 9, d: 0.6, x: 0, z: 3.4, y0: 290, y1: 310, glass: true }, { w: 0.6, d: 7, x: -4, z: 0, y0: 290, y1: 306, glass: true }, { w: 7, d: 0.6, x: 0, z: -3.4, y0: 290, y1: 302, glass: true }],
  },
  {
    name: 'Chrysler Binası', city: 'New York', height: 319, roof: 246, floors: 77, glass: 0x78848c, trim: 0xcec8ba, lifts: even(77, 17), core: 13,
    cells: (i, n, t) => {
      if (t < 0.2) return [box(0, 0, 61, 60)];
      if (t < 0.36) return [box(0, 0, 50, 34), box(0, 0, 34, 50)];
      if (t < 0.8) return [box(0, 0, 33, 33)];
      const w = lerp(31, 22, (t - 0.8) / 0.2);
      return [box(0, 0, w, w)];
    },
    crown: () => [...[21, 18, 14.5, 11, 7.5, 4].map((w, i) => ({ w, d: w, x: 0, z: 0, y0: 246 + i * 6, y1: 252 + i * 6, steel: true })), ...spire(282, 319, 1.3, 0.3, 3)],
  },
  {
    name: 'Empire State Binası', city: 'New York', height: 443, roof: 381, floors: 102, glass: 0x606870, trim: 0xd6cebe, lifts: even(102, 22), core: 16,
    cells: (i, n, t, floor) => {
      if (floor <= 6) return [box(0, 0, 92, 57)];
      if (floor <= 21) return [box(0, 0, 74, 48)];
      if (floor <= 30) return [box(0, 0, 66, 44)];
      if (floor <= 74) return [box(0, 0, 57, 33), box(0, 0, 44, 41)];
      if (floor <= 81) return [box(0, 0, 48, 34)];
      if (floor <= 87) return [box(0, 0, 36, 28)];
      return [cyl(0, 0, floor <= 97 ? 7 : 5.5)];
    },
    crown: () => spire(381, 443, 2.4, 0.4, 4),
  },
  {
    name: 'Petronas Kuleleri', city: 'Kuala Lumpur', height: 452, roof: 392, floors: 88, glass: 0x96aab6, trim: 0xd4d8da, lifts: even(88, 18), core: 11, cores: [[-26, 0], [26, 0]], flow: true,
    cells: (i, n, t) => {
      const w = lerp(28, 15, Math.max(0, (t - 0.55) / 0.45));
      return [-26, 26].flatMap((x) => [box(x, 0, w, w), box(x, 0, w, w, Math.PI / 4)]);
    },
    // İlk parça gök köprüsü.
    crown: () => [{ w: 24, d: 5, x: 0, z: 0, y0: 170, y1: 178, glass: true }, ...spire(392, 452, 5, 0.4, 5, -26), ...spire(392, 452, 5, 0.4, 5, 26)],
  },
  {
    name: 'Taipei 101', city: 'Taipei', height: 508, roof: 438, floors: 101, glass: 0x7fb8aa, trim: 0x96bab0, lifts: [5, 5, 5, 5, 5, ...Array(16).fill(4), 6, 6], core: 16,
    cells: (i, n, t, floor) => {
      if (i <= 5) return [box(0, 0, lerp(62, 48, i / 5), lerp(62, 48, i / 5))];
      if (floor > 89) return i === 22 ? [box(0, 0, 28, 28)] : [box(0, 0, 20, 20)];
      const w = i % 2 === 0 ? 45 : 49; // sekiz bambu boğumu
      return [box(0, 0, w, w - 9), box(0, 0, w - 9, w)];
    },
    // Taban yukarı doğru daralır, boğumlar dışa açılır.
    ends: (i, n, end) => {
      if (i <= 5) return [box(0, 0, lerp(65, 48, (i - 1 + end) / 5), lerp(65, 48, (i - 1 + end) / 5))];
      if (i > 21) return null;
      const w = (i % 2 === 0 ? 43 : 47) + end * 4;
      return [box(0, 0, w, w - 9), box(0, 0, w - 9, w)];
    },
    crown: () => spire(438, 508, 4, 0.5, 5),
  },
  {
    name: 'Willis Kulesi', city: 'Chicago', height: 527, roof: 442, floors: 108, glass: 0x4a4640, lifts: even(108, 24), core: 14,
    cells: (i, n, t, floor) => {
      const last = [[50, 90, 66], [108, 108, 90], [66, 90, 50]]; // demet borular
      const up = (a, b) => (last[a]?.[b] ?? -9) + 2 >= floor;
      const out = [];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (up(a, b)) out.push(box((a - 1) * 22.9, (b - 1) * 22.9, 22.9, 22.9, 0, { e: up(a + 1, b), w: up(a - 1, b), s: up(a, b + 1), n: up(a, b - 1) }));
      return out;
    },
    crown: () => [...spire(442, 527, 2, 0.6, 4, -17), ...spire(442, 520, 2, 0.6, 4, 6)],
  },
  {
    name: 'Lotte World Tower', city: 'Seul', height: 555, roof: 515, floors: 123, glass: 0xbaccd6, lifts: even(123, 25), core: 18, flow: true,
    cells: (i, n, t) => [cyl(0, 0, lerp(36, 17, t ** 1.4))],
    crown: () => [{ w: 24, d: 1.2, x: 0, z: 10, y0: 515, y1: 555, glass: true }, { w: 24, d: 1.2, x: 0, z: -10, y0: 515, y1: 555, glass: true }, { w: 1.2, d: 19, x: 12, z: 0, y0: 515, y1: 548, glass: true }],
  },
  {
    name: 'Shanghai Tower', city: 'Şanghay', height: 632, roof: 600, floors: 128, glass: 0xaac6d6, lifts: even(128, 26), core: 20, flow: true,
    cells: (i, n, t) => {
      const k = lerp(1, 0.55, t); // 120 derece burulan üç köşe
      return [cyl(0, 0, 24 * k), ...[0, 1, 2].map((c) => around(cyl(21 * k, 0, 16 * k), ((120 * c + 120 * t) * Math.PI) / 180))];
    },
    crown: () => [{ r: 13, y0: 600, y1: 616, x: 0, glass: true }, { r: 10, y0: 616, y1: 632, x: 0, glass: true }],
  },
  {
    name: 'Merdeka 118', city: 'Kuala Lumpur', height: 679, roof: 519, floors: 118, glass: 0x8ca8bc, lifts: even(118, 25), core: 19, flow: true,
    cells: (i, n, t) => {
      const w = lerp(60, 30, t);
      return [box(0, 0, w, w), box(0, 0, w * 0.86, w * 0.86, Math.PI / 4)];
    },
    crown: () => spire(519, 679, 5, 0.6, 8),
  },
  {
    name: 'Burj Khalifa', city: 'Dubai', height: 828, roof: 585, floors: 163, glass: 0x96acbc, trim: 0xc8d0d4, lifts: even(163, 32), core: 11,
    cells: (i, n) => {
      const out = [cyl(0, 0, i > n * 0.85 ? 9.5 : 12)];
      for (let k = 0; k < 3; k++) {
        const length = 33 - Math.floor((i + k - 1) / 3) * 3.1; // üç kanat sırayla kısalır
        if (length <= 4) continue;
        const w = 16 - i * 0.13;
        const turn = (Math.PI * 2 * k) / 3;
        out.push(around(box(8 + length / 2, 0, length, w, 0, { w: true, e: true }), turn), around(cyl(8 + length, 0, w / 2), turn));
      }
      return out;
    },
    crown: () => spire(585, 828, 7, 0.5, 11),
  },
];
export const WONDERS = Object.freeze(SPECS.map((spec, i) => Object.freeze({ ...spec, id: i + 1, skin: SKINS[i] })));
export const wonderOf = (id) => WONDERS[Math.min(WONDERS.length, Math.max(1, Math.round(Number(id)) || WONDERS.length)) - 1];

/** Etapların kotları ve katları. */
export function liftsOf(spec) {
  const high = (spec.roof - G) / spec.floors;
  let floor = 0;
  return spec.lifts.map((floors, i) => {
    const lift = { y0: G + floor * high, y1: G + (floor + floors) * high, from: floor + 1, to: floor + floors, floors, high };
    floor += floors;
    const n = spec.lifts.length;
    const cut = (t) => spec.cells(i + 1, n, t, lift.to);
    lift.index = i;
    lift.cells = cut((i + 0.5) / n);
    /** Etabın alt ve üst kesiti. */
    lift.foot = spec.ends?.(i + 1, n, 0) ?? (spec.flow ? cut(i / n) : lift.cells);
    lift.top = spec.ends?.(i + 1, n, 1) ?? (spec.flow ? cut((i + 1) / n) : lift.cells);
    return lift;
  });
}

const TITLES = {
  shoring: 'İksa kazıkları', dig1: 'Hafriyat, 1. kademe', dig2: 'Hafriyat, 2. kademe', piles: 'Temel kazıkları', raftBars: 'Radye demirleri', raft: 'Radye temel betonu',
  park2: '-2. kat otopark kolonları', slab1: '-1. kat döşemesi', park1: '-1. kat otopark kolonları', slab0: 'Zemin döşemesi', ramps: 'Otopark rampaları',
  lines2: '-2. kat park çizgileri', lights2: '-2. kat aydınlatma', lines1: '-1. kat park çizgileri', lights1: '-1. kat aydınlatma',
  core: 'çekirdek perdesi', steel: 'çelik taşıyıcılar', bolts: 'çeliği cıvatala', floors: 'döşemeleri', glass: 'cam cephe', crown: 'Kule tacı', stripForm: 'Tırmanır kalıbı indir',
};

export function buildWonder(spec) {
  const stages = [];
  let slots;
  const stage = (key, storey) => stages.push({ key, storey, title: storey ? `${storey}. kat ${TITLES[key]}` : TITLES[key], slots: (slots = []) });
  const add = (slot) => {
    slots.push({ needs: [], ...slot });
    return slots.at(-1);
  };
  const piece = (look, size, matrix, shape = 'box', extra = {}) => ({ look, size: V(...size), matrix, shape, ...extra });
  const put = (type, vehicle, size, matrix, visual, extra) => add({ kind: 'put', type, vehicle, size: V(...size), matrix, visual, ...extra });
  const slab = (size, matrix) => piece('concrete', size, matrix);
  const pour = (parts, size, matrix, extra) => {
    const volume = parts.reduce((sum, { size: s }) => sum + s.x * s.y * s.z, 0);
    return add({ kind: 'pour', type: 'concrete', vehicle: 'pump', size: V(...size), matrix, visual: parts, pace: 1 / Math.min(6, Math.max(2, volume / 250)), ...extra });
  };
  const each = (callback) => BAYS.forEach((z) => BAYS.forEach((x) => callback(x, z)));

  /* iksa ve kazı */
  stage('shoring');
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < 6; i++) {
      const frame = mul(turnY((side * Math.PI) / 2), at(-40 + i * 16, 0, PIT + 0.4));
      const visual = [piece('concrete', [16, 13, 0.8], mul(frame, at(0, -6.45, 0)))];
      for (let k = -3; k <= 3; k++) visual.push(piece('concrete', [13, 1.1, 1.1], mul(frame, at(k * 2.2, -6.45, 0), UP), 'cylinder'));
      put('pile', 'rig', [16, 1.2, 1.2], mul(frame, at(0, 0.4, 0)), visual, { fill: mul(frame, at(0, -4.5, 0)) });
    }
  }
  for (const level of [1, 2]) {
    stage(`dig${level}`);
    const [top, bottom] = level === 1 ? [0, -4.5] : [-4.5, -9];
    each((x, z) => {
      add({ kind: 'earth', type: 'bucket', vehicle: 'excavator', size: V(24, 4.5, 24), matrix: at(x, (top + bottom) / 2, z) });
    });
  }
  stage('piles');
  each((x, z) => {
    put('pile', 'rig', [3, 0.8, 3], at(x, -8.6, z), [piece('concrete', [14, 2.6, 2.6], mul(at(x, -15.6, z), UP), 'cylinder')]);
  });
  stage('raftBars');
  each((x, z) => {
    const visual = [];
    for (let k = -5; k <= 5; k++) visual.push(piece('rebar', [23.6, 0.08, 0.08], at(x, -8.3, z + k * 2.2)), piece('rebar', [0.08, 0.08, 23.6], at(x + k * 2.2, -8.2, z)));
    put('cage', 'crane', [23.6, 0.4, 23.6], at(x, -8.2, z), visual);
  });

  /* otopark */
  const { core } = spec;
  const cores = spec.cores ?? [[0, 0]];
  // Rampa boşlukları: zeminden -1'e kuzeybatıda, -1'den -2'ye kuzeydoğuda.
  const holes = { ground: [-40, -14, -46, -39.5], b1: [14, 40, -46, -39.5] };
  const deck = (y, thick, hole) => {
    for (const qx of [-1, 1]) {
      for (const qz of [-1, 1]) {
        const [x0, x1, z0, z1] = [Math.min(0, qx * PIT), Math.max(0, qx * PIT), Math.min(0, qz * PIT), Math.max(0, qz * PIT)];
        const rects = hole && qz < 0 && hole[0] >= x0 && hole[1] <= x1 ? [[x0, hole[0], z0, z1], [hole[1], x1, z0, z1], [hole[0], hole[1], z0, hole[2]], [hole[0], hole[1], hole[3], z1]] : [[x0, x1, z0, z1]];
        pour(rects.map(([a, b, c, d]) => slab([b - a, thick, d - c], at((a + b) / 2, y - thick / 2, (c + d) / 2))), [PIT, thick, PIT], at((qx * PIT) / 2, y - thick / 2, (qz * PIT) / 2));
      }
    }
  };
  const inCore = (x, z) => cores.some(([a, b]) => Math.abs(x - a) < core / 2 + 1 && Math.abs(z - b) < core / 2 + 1);
  const columns = (key, from, to) => {
    stage(key);
    const [tall, middle] = [to - from, (from + to) / 2];
    each((x, z) => {
      const visual = [];
      for (const dx of [-6, 6]) for (const dz of [-6, 6]) if (!inCore(x + dx, z + dz)) visual.push(piece('concrete', [0.9, tall, 0.9], at(x + dx, middle, z + dz)), piece('hazard', [0.96, 1, 0.96], at(x + dx, from + 0.5, z + dz)));
      put('column', 'crane', [14, tall, 14], at(x, middle, z), visual);
    });
    for (const [x, z] of cores) pour([slab([core, tall, core], at(x, middle, z))], [core, tall, core], at(x, middle, z));
  };
  stage('raft');
  deck(RAFT, 1.2);
  columns('park2', RAFT, B1 - 0.4);
  stage('slab1');
  deck(B1, 0.4, holes.b1);
  columns('park1', B1, G - 0.5);
  stage('slab0');
  deck(G, 0.5, holes.ground);
  stage('ramps');
  for (const [h, high, low] of [[holes.ground, G, B1], [holes.b1, B1, RAFT]]) {
    const [run, drop, wide] = [h[1] - h[0], high - low, h[3] - h[2]];
    const angle = Math.atan(drop / run);
    const centre = at((h[0] + h[1]) / 2, (high + low) / 2 - 0.15, (h[2] + h[3]) / 2);
    pour([slab([run / Math.cos(angle), 0.3, wide], mul(centre, M().makeRotationZ(-angle)))], [run, drop, wide], centre);
  }
  const paints = [0xc83c32, 0xebebeb, 0x282c34, 0x3c6096, 0x969aa0, 0xdeb03c];
  for (const [n, y] of [[2, RAFT], [1, B1]]) {
    stage(`lines${n}`);
    [-28, -12, 12, 28].forEach((z, k) => {
      for (const half of [-1, 1]) {
        const visual = Array.from({ length: 11 }, (_, i) => piece('line', [0.12, 0.02, 5], at(half * (16 + i * 2.7), y + 0.02, z)));
        for (const i of [1, 4, 7]) {
          const spot = at(half * (16 + (i + ((k + 1 + (half > 0 ? 1 : 0)) % 3)) * 2.7 + 1.35), y, z);
          visual.push(piece('car', [1.8, 0.62, 4.3], mul(spot, at(0, 0.62, 0)), 'box', { color: paints[(k * 3 + i + (half > 0 ? 2 : 0)) % paints.length] }), piece('glassDark', [1.56, 0.5, 2.2], mul(spot, at(0, 1.16, 0.2))), piece('car', [1.5, 0.06, 1.7], mul(spot, at(0, 1.43, 0.2)), 'box', { color: paints[(k * 3 + i + (half > 0 ? 2 : 0)) % paints.length] }));
          for (const wx of [-0.8, 0.8]) for (const wz of [-1.35, 1.35]) visual.push(piece('rubber', [0.24, 0.64, 0.64], mul(spot, at(wx, 0.32, wz)), 'cylinder'));
        }
        const x = half * 29.5;
        put('paint', null, [27, 0.1, 5], at(x, y + 0.1, z), visual, { stand: V(x, y, z + 4.5) });
      }
    });
    stage(`lights${n}`);
    for (const z of [-20, 0, 20, 34]) {
      for (const half of [-1, 1]) {
        const ceiling = y + 3.35;
        const visual = [-11, 0, 11].map((dx) => piece('lamp', [4, 0.1, 0.3], at(half * 28 + dx, ceiling, z)));
        visual.push(piece('sign', [3, 0.7, 0.12], at(half * 14, ceiling - 0.55, z), 'box', { text: `P${n}  OTOPARK` }));
        put('lamp', null, [26, 0.4, 0.6], at(half * 28, ceiling, z), visual, { stand: V(half * 28, y, z + 2) });
      }
    }
  }

  /* gövde */
  const lifts = liftsOf(spec);
  const trim = spec.trim ? 'trim' : 'steel';
  let form = null;
  lifts.forEach((lift, index) => {
    const { y0, y1, cells, foot, top } = lift;
    const [tall, middle] = [y1 - y0, (y0 + y1) / 2];
    const tag = `${lift.from}–${lift.to}`;
    const [main] = cells;
    const reach = main.r ? main.r * 1.2 : Math.min(main.w, main.d);
    const wide = Math.min(core, reach * 0.55);
    const frameOf = (cell, y) => mul(at(cell.x, y, cell.z), turnY(cell.turn));

    stage('core', tag);
    const forms = cores.flatMap(([x, z]) => [0, 1, 2, 3].map((side) => piece('form', [wide + 0.8, tall + 1, 0.25], mul(at(x, middle + 0.5, z), turnY((side * Math.PI) / 2), at(0, 0, wide / 2 + 0.3)))));
    const size = [(spec.cores ? 52 : 0) + wide + 1, tall, wide + 1];
    // Tırmanır kalıp: yenisi kurulunca alttaki kalkar.
    form = put('climbform', 'crane', size, at(0, middle, 0), forms, { replaces: form });
    pour(cores.map(([x, z]) => slab([wide, tall, wide], at(x, middle, z))), size, at(0, middle, 0), { needs: [form] });

    stage('steel', tag);
    const frames = foot.map((cell, c) => {
      const base = frameOf(cells[c], middle);
      const visual = [];
      const [low, high] = [frameOf(cell, y0), frameOf(top[c], y1)];
      const shrink = top[c].r ? top[c].r / cell.r : top[c].w / cell.w;
      const upper = top[c].r ? top[c] : { w: top[c].w, d: top[c].d };
      let posts;
      if (cell.r) {
        const n = cell.r > 14 ? 8 : 5;
        posts = Array.from({ length: n }, (_, k) => [Math.cos(((k + 1) / n) * Math.PI * 2) * (cell.r - 0.7), Math.sin(((k + 1) / n) * Math.PI * 2) * (cell.r - 0.7)]);
      } else {
        posts = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [sx * (cell.w / 2 - 0.7), sz * (cell.d / 2 - 0.7)]));
        for (const s of [-1, 1]) visual.push(piece(trim, [upper.w - 1, 0.6, 0.4], mul(high, at(0, -0.7, s * (upper.d / 2 - 0.9)))), piece(trim, [0.4, 0.6, upper.d - 1], mul(high, at(s * (upper.w / 2 - 0.9), -0.7, 0))));
      }
      // Direkler gövdeyle birlikte eğilir.
      for (const [x, z] of posts) visual.push({ ...beam(trim, move(low, V(x, 0, z)), move(high, V(x * shrink, 0, z * shrink)), V(0, 0, 1), 0.8, 0.8), ghost: false, deco: false, color: undefined });
      return { visual, base, post: posts[0], cell };
    });
    // Vinç bir seferde birkaç gövdenin çeliğini kaldırır: etap başına en çok üç kaldırış.
    const lots = Math.min(3, frames.length);
    for (let g = 0; g < lots; g++) {
      const own = frames.filter((_, k) => k % lots === g);
      const { cell, base } = own[0];
      const [w, d] = cell.r ? [cell.r * 2, cell.r * 2] : [cell.w, cell.d];
      put('steel', 'crane', [w, tall, d], base, own.flatMap(({ visual }) => visual));
    }

    stage('bolts', tag);
    for (const of of frames.slice(0, 2)) {
      const base = frameOf(of.cell, y0);
      const post = V(of.post[0], 0, of.post[1]);
      const inward = post.clone().multiplyScalar(1 - 2.2 / Math.max(3, post.length()));
      add({ kind: 'nail', type: 'wrench', size: V(0.5, 0.5, 0.5), matrix: mul(base, at(post.x, 1.4, post.z)), stand: move(base, inward), visual: [piece('bolt', [0.95, 0.35, 0.95], mul(base, at(post.x, 1.4, post.z)))] });
    }

    stage('floors', tag);
    const parts = [];
    for (let f = 1; f <= lift.floors; f++) {
      foot.forEach((low, c) => {
        const cell = Object.fromEntries(Object.entries(low).map(([key, a]) => [key, typeof a === 'number' ? lerp(a, top[c][key], f / lift.floors) : a]));
        const base = frameOf(cell, y0 + f * lift.high - 0.2);
        parts.push(cell.r ? piece('concrete', [0.4, cell.r * 2 + 0.3, cell.r * 2 + 0.3], mul(base, UP), 'cylinder') : slab([cell.w + 0.3, 0.4, cell.d + 0.3], base));
      });
    }
    const w = main.r ? main.r * 2 : Math.max(main.w, main.d);
    pour(parts, [spec.cores ? 80 : w, 0.6, w], at(0, y1 - 0.3, 0), { pace: 0.34, reveal: true });

    stage('glass', tag);
    // Yuvarlak gövdeler ve ön-doğu, arka-batı yüzleri iki ayrı kaldırıştır; kiriş ve kuşaklar camla gelir.
    const groups = [[], []];
    const extras = [[], []];
    const groupOf = (side) => (side === 'n' || side === 'w' ? 1 : 0);
    foot.forEach((cell, c) => {
      for (const { side, piece: pane } of skinPane(cell, top[c], y0, y1, index, foot)) groups[groupOf(side)].push(pane);
      for (const [side, list] of Object.entries(dressing(spec.skin, cell, top[c], lift, foot, lifts[index + 1]?.foot))) extras[groupOf(side)].push(...list);
    });
    extras[0].push(...ornaments(spec.id, lift, lifts.length));
    if (index === 0) extras[0].push(...cores.flatMap(([x]) => entrance(foot.find((cell) => cell.x === x) ?? foot[0], foot, spec.skin)));
    groups.forEach((list, g) => list.length && list.push(...extras[g]));
    for (const visual of groups) if (visual.length) put('glass', 'crane', visual[0].size.toArray(), visual[0].matrix, visual, { shape: visual[0].shape === 'tube' ? 'cylinder' : 'box' });
  });

  /* taç */
  stage('crown');
  let before = null;
  for (const c of spec.crown()) {
    const [y, h] = [(c.y0 + c.y1) / 2, c.y1 - c.y0];
    const size = c.r ? [h, c.r * 2, c.r * 2] : [c.w, h, c.d];
    const matrix = c.r ? mul(at(c.x ?? 0, y, 0), UP) : at(c.x, y, c.z);
    const shape = c.r ? 'cylinder' : 'box';
    const { look, color, size: own, deco } = crownOf(spec.id, c, slots.length);
    const body = c.glass ? piece('glass', size, matrix, shape, { ghost: true }) : piece(look ?? trim, own ?? size, matrix, shape, { color });
    before = put('spire', 'crane', size, matrix, [body, ...deco], { needs: before ? [before] : [], shape });
  }
  stage('stripForm');
  add({ kind: 'strip', type: 'hook', vehicle: 'crane', size: form.size, matrix: form.matrix, target: form });
  return stages;
}

/** Asansörün bir kattaki durağı (metre); kat daha yapılmadıysa null. */
export function floorSpot(plan, floor) {
  const passed = (key, storey) => plan.stages.findIndex((item) => item.key === key && item.storey === storey) < plan.level;
  if (floor === -2) return passed('raft') ? V(0, RAFT, 20) : null;
  if (floor === -1) return passed('slab1') ? V(0, B1, 20) : null;
  if (floor === 0) return V(0, 0.1, 54);
  const lift = plan.lifts.find(({ from, to }) => floor >= from && floor <= to);
  if (!lift || !passed('floors', `${lift.from}–${lift.to}`)) return null;
  const [cell] = lift.cells;
  const half = cell.r ?? cell.d / 2;
  const wide = Math.min(plan.building.core, (cell.r ? cell.r * 1.2 : Math.min(cell.w, cell.d)) * 0.55);
  return V(cell.x, lift.y0 + (floor - lift.from + 1) * lift.high, cell.z + (half + wide / 2) / 2);
}

/** Menü çizimi için önden görünüş: { x, w, y0, y1, color } */
export function silhouette(spec) {
  const out = [];
  liftsOf(spec).forEach(({ cells, y0, y1 }, i) => {
    for (const cell of cells) {
      const w = cell.r ? cell.r * 2 : Math.abs(Math.cos(cell.turn)) * cell.w + Math.abs(Math.sin(cell.turn)) * cell.d;
      out.push({ x: cell.x, w, y0, y1, color: spec.glass, dark: i % 2 });
    }
  });
  for (const c of spec.crown()) out.push({ x: c.x ?? 0, w: c.r ? c.r * 2 : c.w, y0: c.y0, y1: c.y1, color: c.glass ? spec.glass : spec.trim ?? 0xaab0b6, dark: 0 });
  return out;
}
