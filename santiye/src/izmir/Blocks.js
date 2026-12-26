/**
 * Apartman, fabrika ve ofis kulelerinin modelleri.
 * Yakındaki bina, komşu evlerdeki gibi gerçekten açılmış pencere, balkon, dükkân ve kapı gözlerinden
 * kurulur; uzaktakinin duvarı tek kutudur ama balkonu, korkuluğu ve çatısı durur.
 */
import * as THREE from 'three';
import { HOUSE_KIT } from '../assets/EnvironmentAndNeighborhood.js';
import { getMaterial } from '../assets/ProceduralTextures.js';
import { Bricks, textured } from './Bricks.js';
import { Nearby } from './Nearby.js';

const { SLOT, box, cylinder, wallMatrix, tunnel, railing, solid, palette, solarHeater, satelliteDish, airConditioner } = HOUSE_KIT;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const OUT = V(0, 0, 1);
const W = 3.1; // apartman gözü
const H = 3.05;
const FW = 4.5; // fabrika gözü
const FH = 9;
const DEEP = 0.16;
const SIDES = ['front', 'back', 'left', 'right'];
const FAR = 480; // uzak balkonlar şantiyeden bu kadar öteye kadar

/* ------------------------------------ gözler ------------------------------------ */

const quad = (b, slot, x0, y0, x1, y1, z) => b.polygon([V(x0, y0, z), V(x1, y0, z), V(x1, y1, z), V(x0, y1, z)], { material: slot, facing: OUT });
const bar = (b, slot, size, position, extra) => box(b, slot, size, position, { c: 0, ...extra });

/** Boşluklu duvar parçası. */
function wall(b, wide, tall, holes, slot = SLOT.wall) {
  let left = 0;
  for (const { x, y, w, h } of holes) { // boşluklar soldan sağa
    if (x > left) quad(b, slot, left, 0, x, tall, 0);
    if (y > 0) quad(b, slot, x, 0, x + w, y, 0);
    if (y + h < tall) quad(b, slot, x, y + h, x + w, tall, 0);
    left = x + w;
  }
  if (left < wide) quad(b, slot, left, 0, wide, tall, 0);
}

/** Doğrama, cam, perde, arkasında oda. */
function opening(b, { x, y, w, h }, { frame = SLOT.paint, curtain = true, sill = true, bars = 2, room = 0.7 } = {}) {
  const z = -DEEP + 0.03;
  tunnel(b, null, SLOT.trim, x, y, w, h, 0, -DEEP);
  tunnel(b, null, SLOT.room, x, y, w, h, -DEEP, -room);
  quad(b, SLOT.room, x, y, x + w, y + h, -room);
  quad(b, SLOT.glass, x, y, x + w, y + h, z);
  for (let k = 0; k <= bars; k++) bar(b, frame, [0.06, h, 0.06], [x + 0.03 + (k / bars) * (w - 0.06), y + h / 2, z]);
  for (const py of [y + 0.03, y + h - 0.03]) bar(b, frame, [w, 0.06, 0.065], [x + w / 2, py, z]);
  if (curtain) {
    for (const side of [0, 1]) {
      const span = w * 0.3;
      const start = side ? x + w - span : x;
      const row = (py) => Array.from({ length: 8 }, (_, k) => V(start + (k / 7) * span, py, -DEEP - 0.12 + Math.sin(k * 2.1) * 0.035));
      b.grid([row(y + 0.02), row(y + h - 0.02)], { material: SLOT.curtain });
    }
  }
  if (sill) {
    bar(b, SLOT.concrete, [w + 0.24, 0.06, 0.26], [x + w / 2, y - 0.03, 0.02]);
    bar(b, SLOT.trim, [w + 0.26, 0.13, 0.07], [x + w / 2, y + h + 0.065, 0.02]);
    for (const s of [-1, 1]) bar(b, SLOT.trim, [0.12, h, 0.06], [x + w / 2 + s * (w / 2 + 0.06), y + h / 2, 0.015]);
  }
}

const floorLine = (b) => bar(b, SLOT.trim, [W, 0.18, 0.07], [W / 2, 0.02, 0.02]);
const WINDOW = { x: 0.78, y: 0.95, w: 1.54, h: 1.42 };
function windowCell(b, { shutters = false, cooler = false } = {}) {
  wall(b, W, H, [WINDOW]);
  opening(b, WINDOW);
  floorLine(b);
  if (shutters) {
    for (const s of [-1, 1]) {
      const cx = W / 2 + s * 1.16;
      for (const e of [-1, 1]) bar(b, SLOT.accent, [0.05, 1.46, 0.05], [cx + e * 0.29, 1.66, 0.05]);
      for (let k = 0; k < 9; k++) bar(b, SLOT.accent, [0.56, 0.12, 0.02], [cx, 1.02 + k * 0.16, 0.05], { rx: -0.5 });
    }
  }
  if (cooler) airConditioner(b, new THREE.Matrix4(), 2.0, 0.5);
}

/** Balkon kapısı, döşeme, korkuluk; parapet: dolu ya da demir. */
function balconyCell(b, parapet) {
  const door = { x: 0.5, y: 0.08, w: 2.1, h: 2.3 };
  wall(b, W, H, [door]);
  opening(b, door, { sill: false, bars: 3 });
  const deep = 1.25;
  bar(b, SLOT.trim, [W - 0.1, 0.2, deep], [W / 2, 0, deep / 2]);
  bar(b, SLOT.concrete, [W - 0.2, 0.03, deep - 0.1], [W / 2, 0.11, deep / 2]);
  if (parapet) {
    bar(b, SLOT.accent, [W - 0.1, 0.78, 0.09], [W / 2, 0.5, deep - 0.05]);
    for (const s of [0.1, W - 0.1]) bar(b, SLOT.accent, [0.09, 0.78, deep], [s, 0.5, deep / 2]);
    bar(b, SLOT.steel, [W - 0.1, 0.05, 0.07], [W / 2, 1.04, deep - 0.05]);
  } else railing(b, [[0.08, 0.1, 0], [0.08, 0.1, deep - 0.05], [W - 0.08, 0.1, deep - 0.05], [W - 0.08, 0.1, 0]], 0.95, { spacing: 0.24 });
  // Saksı ve sandalye yerine geçen küçük eşyalar.
  cylinder(b, SLOT.terracotta, 'y', 0.13, 0.24, [0.4, 0.24, 0.9], { radial: 8 });
  cylinder(b, SLOT.grass, 'y', 0.2, 0.3, [0.4, 0.5, 0.9], { radial: 7 });
}

/** Vitrin, tabela, tente. */
function shopCell(b) {
  const front = { x: 0.22, y: 0.32, w: W - 0.44, h: 2.12 };
  wall(b, W, H, [front]);
  opening(b, front, { frame: SLOT.black, curtain: false, sill: false, bars: 3, room: 1.3 });
  for (const y of [0.95, 1.5]) bar(b, SLOT.wood, [W - 0.7, 0.05, 0.35], [W / 2, y, -1.05]);
  for (let k = 0; k < 7; k++) bar(b, k % 2 ? SLOT.accent : SLOT.paint, [0.22, 0.28 + (k % 3) * 0.06, 0.2], [0.55 + k * 0.33, (k % 2 ? 0.98 : 1.53) + 0.16, -1.05]);
  bar(b, SLOT.accent, [W - 0.16, 0.44, 0.12], [W / 2, 2.72, 0.06]);
  bar(b, SLOT.paint, [W * 0.5, 0.14, 0.02], [W / 2, 2.72, 0.13]);
  for (let k = 0; k < 8; k++) bar(b, k % 2 ? SLOT.paint : SLOT.accent, [(W - 0.2) / 8, 0.03, 1.25], [0.1 + ((k + 0.5) * (W - 0.2)) / 8, 2.24, 0.6], { rx: 0.36 });
  bar(b, SLOT.concrete, [W, 0.3, 0.08], [W / 2, 0.15, 0.02]);
}

/** Apartman girişi: cam kapı, saçak, basamak, zil. */
function doorCell(b) {
  const door = { x: 0.75, y: 0.3, w: 1.6, h: 2.3 };
  wall(b, W, H, [door]);
  opening(b, door, { frame: SLOT.accent, curtain: false, sill: false, bars: 2, room: 1.2 });
  for (const s of [-1, 1]) bar(b, SLOT.steel, [0.03, 0.7, 0.03], [W / 2 + s * 0.12, 1.4, 0]);
  bar(b, SLOT.trim, [2.5, 0.16, 1.2], [W / 2, 2.8, 0.6]);
  bar(b, SLOT.concrete, [2.3, 0.3, 0.5], [W / 2, 0.15, 0.25]);
  bar(b, SLOT.concrete, [2.3, 0.15, 0.9], [W / 2, 0.075, 0.45]);
  bar(b, SLOT.steel, [0.16, 0.34, 0.04], [2.6, 1.5, 0.02]);
  bar(b, SLOT.lamp, [0.3, 0.06, 0.3], [W / 2, 2.7, 0.7]);
}

/** Trapez sac duvar: beton süpürgelik, bant pencere, oluk. */
function sheet(b, holes, skip = null) {
  wall(b, FW, FH, holes, SLOT.wall);
  for (let k = 0; k < 15; k++) {
    const x = 0.15 + k * 0.3;
    for (const [y0, y1] of holes.length && x > holes[0].x - 0.06 && x < holes[0].x + holes[0].w + 0.06 ? [[skip ? holes[0].y + holes[0].h + 0.3 : 1, skip ? FH : holes[0].y - 0.1], [holes[0].y + holes[0].h + 0.1, FH]] : [[1, FH]]) {
      if (y1 - y0 > 0.3 && !(skip && y0 < holes[0].y + holes[0].h)) bar(b, SLOT.wall, [0.13, y1 - y0, 0.07], [x, (y0 + y1) / 2, 0.03]);
    }
  }
  bar(b, SLOT.paint, [FW, 0.3, 0.32], [FW / 2, FH - 0.12, 0.14]);
}
function plantCell(b) {
  const band = { x: 0.35, y: FH * 0.52, w: FW - 0.7, h: FH * 0.22 };
  sheet(b, [band]);
  opening(b, band, { frame: SLOT.steel, curtain: false, sill: false, bars: 4 });
  bar(b, SLOT.steel, [FW - 0.6, 0.06, 0.07], [FW / 2, band.y + band.h / 2, -0.12]);
  bar(b, SLOT.concrete, [FW, 1, 0.14], [FW / 2, 0.5, 0.05]);
  cylinder(b, SLOT.paint, 'y', 0.07, FH - 0.4, [0.1, FH / 2, 0.16], { radial: 8 });
}
function gateCell(b) {
  const gate = { x: 0.45, y: 0.02, w: FW - 0.9, h: 4.3 };
  sheet(b, [gate], true);
  tunnel(b, null, SLOT.concrete, gate.x, gate.y, gate.w, gate.h, 0, -0.3);
  quad(b, SLOT.steel, gate.x, gate.y, gate.x + gate.w, gate.y + gate.h, -0.22);
  for (let k = 0; k < 20; k++) bar(b, SLOT.steel, [gate.w, 0.05, 0.05], [FW / 2, 0.2 + k * 0.21, -0.2]);
  bar(b, SLOT.accent, [gate.w + 0.3, 0.5, 0.45], [FW / 2, gate.y + gate.h + 0.2, 0.2]);
  for (const s of [-1, 1]) {
    bar(b, SLOT.hazard, [0.22, 1.3, 0.22], [FW / 2 + s * (gate.w / 2 + 0.2), 0.65, 0.5]);
    bar(b, SLOT.concrete, [0.4, 1, 0.14], [FW / 2 + s * (FW / 2 - 0.2), 0.5, 0.05]);
  }
  bar(b, SLOT.steel, [gate.w + 0.8, 0.1, 1.6], [FW / 2, 5.2, 0.8], { rx: 0.1 });
}

const CELLS = {
  window: [(b) => windowCell(b)],
  shutters: [(b) => windowCell(b, { shutters: true })],
  cooler: [(b) => windowCell(b, { cooler: true })],
  rail: [(b) => balconyCell(b, false)],
  parapet: [(b) => balconyCell(b, true)],
  shop: [shopCell],
  door: [doorCell],
  plant: [plantCell, true],
  gate: [gateCell, true],
  solar: [(b) => solarHeater(b, new THREE.Matrix4())],
  dish: [(b) => satelliteDish(b, 0, 0.1, 0)],
};

/** Bir gözün örnekleri: duvar binanın, vurgu dükkânın rengini alır; gerisi ortaktır. */
class Cell {
  constructor(parent, name, [build, metal], count) {
    const source = solid(new THREE.Group(), name, `izmir_${name}`, palette({ wall: 0xffffff, accent: 0xffffff }), build).geometry;
    const materials = palette({ wall: 0xffffff, accent: 0xffffff }).slice();
    if (metal) materials[SLOT.wall] = SHEET;
    this.sets = [];
    const layer = (pick, own, tint) => {
      const geometry = new THREE.BufferGeometry();
      for (const [key, attribute] of Object.entries(source.attributes)) geometry.setAttribute(key, attribute);
      if (source.index) geometry.setIndex(source.index);
      for (const group of source.groups) if (pick(group.materialIndex)) geometry.addGroup(group.start, group.count, group.materialIndex);
      if (!geometry.groups.length) return;
      const mesh = new THREE.InstancedMesh(geometry, own, count);
      Object.assign(mesh, { frustumCulled: false, castShadow: tint === 'plain' || tint === 'brick' || (tint === 'accent' && name !== 'shutters'), receiveShadow: true, count: 0 });
      parent.add(mesh);
      this.sets.push({ mesh, tint });
    };
    layer((slot) => slot === SLOT.wall, materials, 'plain');
    if (!metal) layer((slot) => slot === SLOT.wall, materials.map((m, slot) => (slot === SLOT.wall ? getMaterial('brick_wall') : m)), 'brick');
    layer((slot) => slot === SLOT.accent, materials, 'accent');
    layer((slot) => slot !== SLOT.wall && slot !== SLOT.accent, materials, null);
    this.list = [];
  }

  flush() {
    for (const { mesh, tint } of this.sets) {
      const own = tint === 'plain' ? this.list.filter(({ brick }) => !brick) : tint === 'brick' ? this.list.filter(({ brick }) => brick) : this.list;
      mesh.count = Math.min(own.length, mesh.instanceMatrix.count);
      for (let i = 0; i < mesh.count; i++) {
        mesh.setMatrixAt(i, own[i].matrix);
        if (tint) mesh.setColorAt(i, tint === 'accent' ? own[i].accent : tint === 'brick' ? WHITE : own[i].color);
      }
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.list = [];
  }
}
const WHITE = new THREE.Color(1, 1, 1);
const SHEET = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.25 });
const ACCENTS = [0x9c3b2c, 0x2e5c74, 0x3d6b4a, 0xb8842c, 0x5b4636, 0x7a8088, 0x274060].map((hex) => new THREE.Color(hex));

/* ------------------------------------ binalar ------------------------------------ */

const hash = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Duvarın göz düzeni; gölgelendiricideki pencerelerle aynı sayılar. */
function grid(b) {
  const plant = b.style === 3;
  const unit = plant ? FW : W;
  return SIDES.map((side) => {
    const span = side === 'front' || side === 'back' ? b.w : b.d;
    const n = Math.max(1, Math.floor(span / unit + 0.03));
    return { side, span, n, wide: span / n };
  });
}
const storeys = (b) => Math.max(1, Math.round((b.h - 0.3) / H));
/** Katlar binanın boyuna tam bölünür. */
const storeyOf = (b) => (b.h - 0.3) / storeys(b);
const base = (b) => new THREE.Matrix4().makeRotationY(b.turn).setPosition(b.x, 0, b.z);
/** Balkonlar geniş cephede, düşeyde aynı hizada. */
const hasBalcony = (b, seed, s, i, n) => b.style !== 3 && (s < 2 ? b.w >= b.d * 0.8 : b.d > b.w * 0.8) && (i + Math.floor(seed * 3)) % 3 === 1 % Math.max(1, Math.min(3, n));

export class Blocks {
  /**
   * @param {{ list: object[], rich: boolean, colorOf: Function, brickOf: Function, hide: Function, centre: THREE.Vector3 }} setup
   *   hide(i, gizli): binanın kutu hâli
   */
  constructor(parent, { list, rich, colorOf, brickOf, hide, centre }) {
    Object.assign(this, { colorOf, brickOf, rich });
    const kit = (name, color, changes, capacity) => new Bricks(parent, 'box', textured(name, 'box', color, changes), { capacity, cast: false });
    this.plaster = kit('stucco', 0xffffff, {}, 4096);
    this.metal = kit('steel_brushed', 0xffffff, { metalness: 0.4, roughness: 0.5 }, 4096);
    this.far = new Map(); // yakınken gizlenen uzak parçalar
    const near = [];
    list.forEach((b, i) => {
      if (b.style === 0) return;
      const own = [];
      this.far.set(i, own);
      if (b.style === 4) return void this.office(b, i);
      this.roof(b, i);
      if (b.style !== 3 && rich && Math.hypot(b.x - centre.x, b.z - centre.z) < FAR) this.farBalconies(b, i, own);
      near.push({ ...b, i });
    });
    const count = rich ? 14 : 4;
    this.cells = Object.fromEntries(Object.entries(CELLS).map(([name, cell]) => [name, new Cell(parent, name, cell, rich ? 1400 : 420)]));
    // Kutu yerine gözler: üstte kalan duvar şeridi ve çatı döşemesi.
    this.cap = kit('stucco', 0xffffff, {}, count + 1);
    this.capBrick = kit('brick_wall', 0xffffff, {}, count + 1);
    this.near = new Nearby({ items: near, count, radius: rich ? 130 : 75, models: [], matrixOf: null, hide: (k, hidden) => {
      const { i } = near[k];
      hide(i, hidden);
      for (const { set, index, matrix, size } of this.far.get(i)) hidden ? set.set(index, matrix, V()) : set.set(index, matrix, size);
    } });
    this.near.fill = (shown) => this.build([...shown].map((k) => near[k]));
  }

  put(set, matrix, size, color, own) {
    const index = set.add(matrix, size, color);
    own?.push({ set, index, matrix, size });
  }

  /** Bütün binalarda: parapet, merdiven kulesi, fabrikada ışıklık ve havalandırma. */
  roof(b, i) {
    const m = base(b);
    const seed = hash(i);
    const paint = this.brickOf(b, i) ? 0xd9d3c6 : this.colorOf(b, i);
    const plant = b.style === 3;
    const rim = plant ? 0.5 : 0.85;
    const set = plant ? this.metal : this.plaster;
    for (const s of [-1, 1]) {
      this.put(set, m.clone().multiply(at(0, b.h + rim / 2 - 0.1, s * (b.d / 2 - 0.08))), V(b.w + 0.12, rim, 0.24), paint);
      this.put(set, m.clone().multiply(at(s * (b.w / 2 - 0.08), b.h + rim / 2 - 0.1, 0)), V(0.24, rim, b.d + 0.12), paint);
    }
    if (plant) {
      const long = b.w >= b.d;
      const n = Math.min(this.rich ? 5 : 2, Math.max(1, Math.floor((long ? b.w : b.d) / 9)));
      for (let k = 0; k < n; k++) {
        const u = ((k + 0.5) / n - 0.5) * (long ? b.w : b.d);
        this.put(this.metal, m.clone().multiply(at(long ? u : 0, b.h + 0.3, long ? 0 : u)), long ? V(1.8, 0.7, b.d * 0.7) : V(b.w * 0.7, 0.7, 1.8), 0x9fc0cf);
        if (this.rich) this.put(this.metal, m.clone().multiply(at(long ? u + 3 : b.w * 0.25, b.h + 0.7, long ? b.d * 0.25 : u + 3)), V(1.6, 1.4, 1.6), 0xc8cccd);
      }
      return;
    }
    this.put(this.plaster, m.clone().multiply(at((seed - 0.5) * b.w * 0.3, b.h + 1.2, (hash(i + 9) - 0.5) * b.d * 0.3)), V(Math.min(3.4, b.w * 0.4), 2.5, Math.min(4.2, b.d * 0.4)), 0xe6e1d6);
    this.put(this.metal, m.clone().multiply(at(-b.w * 0.28, b.h + 0.8, b.d * 0.28)), V(1.3, 1.5, 1.3), seed > 0.5 ? 0x5f87a5 : 0xc9cdd0);
  }

  farBalconies(b, i, own) {
    const seed = hash(i);
    const accent = ACCENTS[Math.floor(seed * 97) % ACCENTS.length].getHex();
    const m = base(b);
    grid(b).forEach(({ side, n, wide }, s) => {
      const face = m.clone().multiply(wallMatrix(side, b.w, b.d, 0));
      for (let c = 0; c < n; c++) {
        if (!hasBalcony(b, seed, s, c, n)) continue;
        for (let f = 1; f < storeys(b); f++) {
          const parapet = seed > 0.45;
          this.put(this.plaster, face.clone().multiply(at((c + 0.5) * wide, f * storeyOf(b) + (parapet ? 0.4 : 0), 0.62)), V(wide - 0.1, parapet ? 0.98 : 0.2, 1.25), parapet ? accent : 0xf2eee4, own);
        }
      }
    });
  }

  /** Ofis kulesi: düşey kirişler, kat kuşakları, teknik kat. */
  office(b, i) {
    const m = base(b);
    const tone = [0xd9dee1, 0x8b949b, 0xc9c1b2][i % 3];
    grid({ ...b, style: 1 }).forEach(({ side, span }) => {
      const face = m.clone().multiply(wallMatrix(side, b.w, b.d, 0));
      const n = Math.max(2, Math.round(span / 3.2));
      for (let k = 0; k <= n; k++) this.put(this.metal, face.clone().multiply(at((k / n) * span, b.h / 2, 0.12)), V(k % n ? 0.22 : 0.7, b.h, k % n ? 0.4 : 0.6), tone);
      if (this.rich) for (let y = 3.8; y < b.h; y += 3.8) this.put(this.metal, face.clone().multiply(at(span / 2, y, 0.06)), V(span, 0.55, 0.22), tone);
      this.put(this.metal, face.clone().multiply(at(span / 2, b.h + 1.6, -0.1)), V(span + 0.5, 3.6, 0.5), tone);
      this.put(this.metal, face.clone().multiply(at(span / 2, 5, 0.9)), V(span + 1.8, 0.4, 2), tone);
    });
    this.put(this.metal, m.clone().multiply(at(0, b.h + 2.4, 0)), V(b.w * 0.5, 4.8, b.d * 0.5), 0x9aa1a6);
    this.put(this.metal, m.clone().multiply(at(b.w * 0.12, b.h + 9, 0)), V(0.3, 9, 0.3), 0xe8e8e6);
  }

  /** Yakındaki binaları gözlerden kurar. */
  build(items) {
    this.cap.clear();
    this.capBrick.clear();
    for (const b of items) {
      const { i } = b;
      const seed = hash(i);
      const m = base(b);
      const color = new THREE.Color(this.colorOf(b, i));
      const brick = this.brickOf(b, i);
      const accent = ACCENTS[Math.floor(seed * 97) % ACCENTS.length];
      const plant = b.style === 3;
      const floors = plant ? 1 : storeys(b);
      const high = storeyOf(b);
      const built = plant ? b.h : floors * high;
      const add = (name, matrix, own = accent) => this.cells[name].list.push({ matrix, color, brick, accent: own });
      grid(b).forEach(({ side, n, wide }, s) => {
        const face = m.clone().multiply(wallMatrix(side, b.w, b.d, 0));
        const scale = new THREE.Matrix4().makeScale(wide / (plant ? FW : W), plant ? b.h / FH : high / H, 1);
        for (let c = 0; c < n; c++) {
          const cell = (f) => face.clone().multiply(at(c * wide, f * high, 0)).multiply(scale);
          const roll = hash(i * 13 + s * 5 + c * 3);
          if (plant) {
            add(n > 2 && (c + s) % 4 === 1 && s < 3 ? 'gate' : 'plant', cell(0));
            continue;
          }
          add(s === 0 && c === n >> 1 ? 'door' : 'shop', cell(0), ACCENTS[Math.floor(roll * 53) % ACCENTS.length]);
          for (let f = 1; f < floors; f++) {
            const one = hash(i * 31 + s * 7 + c * 11 + f * 17);
            if (hasBalcony(b, seed, s, c, n)) add(seed > 0.45 ? 'parapet' : 'rail', cell(f));
            else add(one > 0.82 ? 'cooler' : hash(i + 5) > 0.6 ? 'shutters' : 'window', cell(f));
          }
        }
      });
      const rest = Math.max(0.1, b.h - built);
      (brick ? this.capBrick : this.cap).add(m.clone().multiply(at(0, b.h - rest / 2, 0)), V(b.w, rest, b.d), brick ? 0xffffff : color.getHex());
      if (!plant) {
        for (let k = 0; k < Math.min(4, Math.floor(b.w / 4)); k++) add('solar', m.clone().multiply(at((k - 1) * 2.7, b.h, -b.d * 0.26)));
        for (let k = 0; k < 2; k++) add('dish', m.clone().multiply(at(b.w * (0.2 + k * 0.12), b.h, b.d * 0.3)));
      }
    }
    for (const cell of Object.values(this.cells)) cell.flush();
  }

  update(eye, dt) {
    this.near.update(eye, dt);
  }
}
