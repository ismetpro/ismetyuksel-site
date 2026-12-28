/**
 * Dünya harikaları modu: gerçek Bayraklı haritasında, Folkart Towers'ın yerindeki gökdelen şantiyesi.
 * GameWorld'ün malzeme, harç ve kırılma kuralları burada da geçerlidir; bu dosya kuleyi, iş
 * makinelerini ve elle yapılan işleri ekler.
 */
import * as THREE from 'three';
import { AssetRegistry } from '../assets/AssetRegistry.js';
import { PLAYER_BIT, without } from '../game/groups.js';
import { spinMixerDrum } from '../assets/VehiclesAndMachines.js';
import { GameWorld } from '../game/World.js';
import { getMaterial, getTileMeters } from '../assets/ProceduralTextures.js';
import { Bricks, sized, textured } from './Bricks.js';
import { createCity, createLabels, mapMatrix, solidCity } from './City.js';
import { LOAD_GAP, RIGS, RIG_NAMES, Rig } from './Rigs.js';
import { PIT, buildWonder, floorSpot, liftsOf, wonderOf } from './Wonders.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp } = THREE.MathUtils;
export const SITE_SOUTH = -44; // çukur ortasının parsel ortasına uzaklığı
const WET = 0x9a9a98;
const DRY = 7; // betonun rengi bu kadar saniyede açılır
const REACH_BY_HAND = 10;
const MARK_REACH = 7;
/** Elle yapılan işler: alet, bir noktaya kaç vuruş gerektiği ve parçaların hangileri olduğu. */
const HAND = {
  wrench: { tool: 'hammer', hits: 3, look: 'bolt' },
  lamp: { tool: 'hammer', hits: 1, look: 'lamp' },
  paint: { tool: 'trowel', hits: 1, look: 'line' },
};
/** Döküm karesi: kenarı ve en kısa dolma süresi. */
const CELL = { size: 12, seconds: 0.6, whole: 3.6 };
const JOBS = {
  pile: 'Kazık del', bucket: 'Kepçeyle kaz', cage: 'Demir kafesi indir', column: 'Kolonları yerleştir', climbform: 'Tırmanır kalıbı kaldır', concrete: 'Beton dök', steel: 'Çeliği yerleştir',
  glass: 'Cam cepheyi tak', spire: 'Kule parçasını kaldır', hook: 'Kalıbı indir', wrench: 'Cıvata sık', paint: 'Park çizgisi çek', lamp: 'Lamba tak',
};
/** Üstünde yürünmeyen, ince parçalar. */
const THIN = new Set(['line', 'rebar', 'lamp', 'sign', 'form', 'bolt']);
const LOOKS = {
  concrete: ['concrete_dry', 0xffffff], rebar: ['steel_raw', 0xb87850], hazard: ['hazard_stripes', 0xffffff], line: ['concrete_dry', 0xffffff], car: ['steel_brushed', 0xffffff, { metalness: 0.4, roughness: 0.32, roughnessMap: null, metalnessMap: null }],
  glassDark: ['black_plastic', 0x8090a0, { roughness: 0.12 }], rubber: ['rubber', 0xffffff], form: ['wood_grain', 0xf09a58], steel: ['steel_raw', 0xd8dde2], trim: ['stucco', 0xffffff], bolt: ['steel_raw', 0x777b82],
  // Cephe malzemeleri; rengi parça verir.
  bright: ['steel_brushed', 0xffffff, { metalness: 0.75, roughness: 0.42 }], alu: ['steel_brushed', 0xffffff, { metalness: 0.35, roughness: 0.6 }], dark: ['steel_raw', 0xffffff, { metalness: 0.5 }], white: ['stucco', 0xffffff, { roughness: 0.45, bumpScale: 0.3 }], stone: ['stucco', 0xffffff], paleBrick: ['brick_wall', 0xffffff, { pale: true }], mirror: ['black_plastic', 0xffffff, { color: new THREE.Color(0.42, 0.52, 0.58), metalness: 0.45, roughness: 0.16, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0.05 }], glow: ['black_plastic', 0xffffff, { emissive: new THREE.Color(0xffe2a0), emissiveIntensity: 0.55, roughness: 0.4 }],
  soil: ['soil', 0xffffff, { bumpScale: 0.6 }], rock: ['soil', 0xa89c90, { bumpScale: 0.6 }], sign: ['steel_brushed', 0x2a68b0],
};

/* ========================================================================== */
/* Plan                                                                        */
/* ========================================================================== */

export class WonderPlan {
  constructor(id) {
    this.building = wonderOf(id);
    this.stages = buildWonder(this.building);
    this.lifts = liftsOf(this.building);
    this.slots = this.stages.flatMap(({ slots }) => slots);
    this.stages.forEach(({ slots }, level) => slots.forEach((slot) => Object.assign(slot, { level, done: false, amount: 0 })));
    this.slots.forEach((slot, i) => {
      slot.index = i;
      slot.bounds = boundsOf(slot);
      const hand = HAND[slot.type];
      if (hand) Object.assign(slot, { hand, hits: [], marks: slot.visual.filter(({ look }) => look === hand.look) });
    });
    this.level = 0;
  }

  get stage() {
    return this.stages[this.level];
  }

  open(slot) {
    return Boolean(slot) && slot.level === this.level && !slot.done && slot.needs.every(({ done }) => done);
  }

  ready() {
    return this.stage?.slots.filter((slot) => this.open(slot)) ?? [];
  }

  /** İşi bitirir; aşama değiştiyse true. */
  finish(slot) {
    slot.done = true;
    slot.amount = 1;
    if (this.stage.slots.some(({ done }) => !done)) return false;
    this.level++;
    return true;
  }

  /** Oyuncunun önündeki, elle yapılacak nokta: { slot, k } ya da null. */
  findMark(origin, direction) {
    let [best, near] = [null, MARK_REACH];
    for (const slot of this.ready()) {
      if (!slot.marks) continue;
      slot.marks.forEach(({ matrix, size, look }, k) => {
        if ((slot.hits[k] ?? 0) >= slot.hand.hits) return;
        const inverse = matrix.clone().invert();
        const ray = new THREE.Ray(origin.clone().applyMatrix4(inverse), direction.clone().transformDirection(inverse));
        // Çizgi ve lamba incedir; nişan payı bırakılır.
        const half = size.clone().multiplyScalar(0.5).add(look === 'line' ? V(1.1, 0.1, 0) : V(0.25, 0.25, 0.25));
        const hit = ray.intersectBox(new THREE.Box3(half.clone().negate(), half), V());
        const away = hit ? hit.distanceTo(ray.origin) : Infinity;
        if (away < near) [best, near] = [{ slot, k }, away];
      });
    }
    return best;
  }

  get done() {
    return this.level >= this.stages.length;
  }

  /** Vinçlerin yetişeceği yükseklik. */
  get reach() {
    return this.done ? -1 : Math.max(20, ...this.stage.slots.map(({ matrix }) => matrix.elements[13]));
  }

  get topFloor() {
    let best = 0;
    this.stages.slice(0, this.level).forEach(({ key, storey }) => { if (key === 'floors') best = Number(storey.split('–')[1]); });
    return best;
  }

  serialize() {
    return { building: this.building.id, level: this.level, done: this.stage?.slots.flatMap(({ done }, i) => (done ? [i] : [])) ?? [], hits: this.stage?.slots.flatMap(({ hits, done }, i) => (hits?.length && !done ? [[i, Array.from(hits, (n) => n ?? 0)]] : [])) ?? [], dug: this.stage?.slots.flatMap(({ kind, amount, done }, i) => (kind === 'earth' && amount && !done ? [[i, amount]] : [])) ?? [] };
  }

  load({ level, done, hits, dug }) {
    this.level = clamp(Math.floor(Number(level) || 0), 0, this.stages.length);
    for (const slot of this.slots) slot.done = slot.level < this.level;
    for (const i of Array.isArray(done) ? done : []) if (this.stage?.slots[i]) this.stage.slots[i].done = true;
    // Eski kaydın aşaması daha çok parçalı olabilir.
    if (this.stage?.slots.every((slot) => slot.done)) this.level++;
    for (const [i, list] of hits ?? []) if (this.stage?.slots[i]?.hits) this.stage.slots[i].hits = list;
    for (const [i, amount] of dug ?? []) if (this.stage?.slots[i]?.kind === 'earth') this.stage.slots[i].amount = clamp(Number(amount) || 0, 0, 0.99);
  }

  text() {
    const { building, stage } = this;
    if (!stage) return `${building.name} bitti! ${building.height} m, ${building.floors} kat`;
    const left = stage.slots.filter(({ done }) => !done).length;
    return `${building.name} · ${this.level + 1}/${this.stages.length} ${stage.title}: ${left} iş kaldı`;
  }

  /* Player'ın klasik plandan beklediği uçlar */
  lift = () => null;
  need = () => null;
  has = () => false;
  stripOf = () => undefined;
  occupy() {}
  free() {}
  refresh() {}
}

/** Parçaların dünya eksenli sınır kutusu. */
function boundsOf({ visual, matrix, size }) {
  const box = new THREE.Box3();
  for (const piece of visual?.length ? visual : [{ matrix, size }]) box.union(new THREE.Box3(piece.size.clone().multiplyScalar(-0.5), piece.size.clone().multiplyScalar(0.5)).applyMatrix4(piece.matrix));
  return box;
}

/** Gökdelen şantiyesinde kazılabilir arsa ve serbest dökülen beton yok; malzeme kuralları bunları sorar. */
const NO_TERRAIN = { collider: { handle: -1 }, contains: () => false, height: () => 0, update() {}, rebuild() {}, setHeights() {}, takeChanges: () => [], allChanges: () => [] };
const NO_CONCRETE = { floorAt: () => -Infinity, update() {}, setCells() {}, takeCells: () => [] };

/* ========================================================================== */
/* Makine koltukları                                                           */
/* ========================================================================== */

class Seats {
  constructor(game) {
    this.game = game;
    this.rigs = RIGS.map((_, i) => new Rig(i, game.scene));
    const { RAPIER, world } = game;
    for (const rig of this.rigs) {
      if (rig.over || rig.kind === 'pump') continue;
      const { x, z } = rig.s;
      rig.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 1.7, z));
      world.createCollider(RAPIER.ColliderDesc.cuboid(2.1, 1.5, 2.6), rig.body);
    }
    this.places = new Map(); // oyuncu -> makine sırası
    this.onSeat = () => {};
  }

  of(id) {
    const index = this.places.get(id);
    return index === undefined ? null : this.rigs[index];
  }

  occupant(index) {
    for (const [id, at] of this.places) if (at === index) return id;
    return null;
  }

  put(id, index) {
    const before = this.of(id);
    if (index === null) this.places.delete(id);
    else this.places.set(id, index);
    const now = this.of(id);
    this.onSeat(id, now && { object: now, seat: 'driver' }, before && { object: before, seat: 'driver' });
  }

  /** Kurucuda makineler oyuncuların girdisiyle yürür. */
  beforeStep(dt) {
    if (!this.game.authority) return;
    for (const rig of this.rigs) rig.drive(dt, this.game.players.get(this.occupant(rig.index)) ?? null, this.game);
  }

  animate(dt) {
    for (const rig of this.rigs) {
      if (!this.game.authority) rig.approach(dt);
      rig.draw(dt, this.game.reach);
    }
  }

  writeState = () => this.rigs.map((rig) => rig.write());

  readState(list, initial = false) {
    if (Array.isArray(list)) list.forEach((state, i) => this.rigs[i]?.read(state, initial));
  }

  seats = () => [...this.places].map(([id, m]) => ({ e: 'seat', id, m }));

  /* Malzeme kurallarının Machines'ten beklediği uçlar */
  find = () => null;
  machineOf = () => null;
  fillBarrowAt = () => false;
  releaseObject() {}
}

/* ========================================================================== */
/* Dünya                                                                       */
/* ========================================================================== */

export class WonderWorld extends GameWorld {
  mode = 'wonders';

  buildSite() {
    const { RAPIER, scene, rich } = this;
    Object.assign(this, { bound: 1300, terrain: NO_TERRAIN, concrete: NO_CONCRETE, powerLines: [], drying: [], shafts: [], blocks: [] });
    const matrix = mapMatrix(SITE_SOUTH);
    this.city = createCity({ matrix, rich, hole: PIT + 0.8, yard: [-65.5, 65.5, -72, 158] });
    // Kat aralarında ve otoparkta lambaların dolgu ışığı.
    this.fill = new THREE.AmbientLight(0xfff0dc, 0);
    scene.add(this.city, createLabels(matrix), this.fill);
    solidCity(RAPIER, this.world, matrix, PIT + 0.8);
    this.machines = new Seats(this);
    this.root = new THREE.Group();
    scene.add(this.root);
    this.kits = new Map();
    this.fixed = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.dressYard();
  }

  /* ------------------------------- şantiye --------------------------------- */

  /** Çevre çiti, korkuluk, konteyner ve malzeme. */
  dressYard() {
    const yard = new THREE.Group();
    this.scene.add(yard);
    const sets = new Map();
    const box = (look, color, size, at, turn = 0, solid = true) => {
      const key = `${look}:${color}`;
      if (!sets.has(key)) sets.set(key, new Bricks(yard, 'box', textured(look, 'box', color)));
      sets.get(key).add(new THREE.Matrix4().makeRotationY(turn).setPosition(...at), V(...size));
      if (!solid) return;
      this.solid(size, new THREE.Matrix4().makeRotationY(turn).setPosition(...at));
      if (Math.abs(at[0]) < 65) this.blocks.push([at[0], at[2], size[0], size[2]]); // makineler buralara girmez
    };
    const [x, north, south] = [65.5, -72, 158];
    for (let z = north + 2; z < south; z += 4) for (const s of [-1, 1]) if (Math.abs(z - 80) > 6) box('stucco', (z - north) % 24 < 12 ? 0x2f6a94 : 0xe9ebe8, [0.12, 2.6, 3.94], [s * x, 1.3, z]);
    for (let at = -x + 2; at < x; at += 4) for (const z of [north, south]) if (z === north || Math.abs(at) > 8) box('stucco', 0x2f6a94, [3.94, 2.6, 0.12], [at, 1.3, z]);
    // Çukur kenarı korkuluğu: merdiven başları açık.
    for (let side = 0; side < 4; side++) {
      const turn = (side * Math.PI) / 2;
      const at = (a, y, b) => V(a, y, b).applyAxisAngle(V(0, 1, 0), turn).toArray();
      for (const half of [-1, 1]) {
        for (const y of [0.55, 1.1]) box('steel_brushed', 0xf0b428, [46, 0.07, 0.07], at(half * 26, y, 50.2), turn, false);
        for (let k = 0; k <= 11; k++) box('steel_brushed', 0xf0b428, [0.08, 1.15, 0.08], at(half * (3 + k * 4.18), 0.57, 50.2), 0, false);
      }
    }
    [[-40, 78, 0xe6e8e4], [-32.5, 78, 0x3f74a0], [-40, 84, 0xc4502c]].forEach(([cx, cz, color], i) => {
      for (const y of i === 0 ? [1.4, 4.15] : [1.4]) {
        box('steel_brushed', color, [6.6, 2.65, 2.6], [cx, y, cz]);
        box('black_plastic', 0x56707e, [1.2, 0.9, 0.06], [cx - 1.6, y + 0.3, cz - 1.31], 0, false);
        box('black_plastic', 0x8a9094, [0.95, 2.05, 0.06], [cx + 1.2, y - 0.25, cz - 1.31], 0, false);
      }
    });
    for (const [kind, sx, sz, n] of [['rebar', 34, 78, 4], ['cement', 24, 78, 4], ['wood', 34, 84, 3], ['brick', 24, 84, 4]]) {
      for (let k = 0; k < n; k++) {
        const stack = AssetRegistry.create(`stack_${kind}`, { seed: k });
        stack.position.set(sx + k * 2.4, 0, sz);
        yard.add(stack);
        this.solid([1.6, 1.2, 1.4], new THREE.Matrix4().makeTranslation(sx + k * 2.4, 0.6, sz));
        this.blocks.push([sx + k * 2.4, sz, 1.6, 1.4]);
      }
    }
    // Vinçlerin yük sahası.
    for (const px of [-57, 57]) {
      for (const dx of [-3.4, 3.4]) box('steel_brushed', 0xf0b428, [0.25, 0.05, 7], [px + dx, 0.03, 62], 0, false);
      for (const dz of [-3.4, 3.4]) box('steel_brushed', 0xf0b428, [7, 0.05, 0.25], [px, 0.03, 62 + dz], 0, false);
      for (let k = 0; k < 6; k++) box('steel_raw', 0xd8dde2, [5.6, 0.34, 0.34], [px, 0.25 + Math.floor(k / 3) * 0.42, 60.6 + (k % 3) * 0.6], 0, false);
      for (let k = 0; k < 4; k++) box('wood_grain', 0xf09a58, [5, 0.16, 1.5], [px, 0.14 + k * 0.18, 63.6], 0, false);
    }
    for (const px of [-7, 7]) box('steel_raw', 0xd0d4d8, [0.3, 7, 0.3], [px, 3.5, 72]);
    this.board = new THREE.Mesh(new THREE.PlaneGeometry(15, 4), new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }));
    this.board.position.set(0, 5.6, 71.8);
    this.board.rotation.y = Math.PI;
    yard.add(this.board);
    // Çukurdan çıkış merdivenleri; temel dökülünce kalkar.
    this.shafts = [0, 1, 2, 3].map((side) => {
      const asset = new THREE.Group();
      const rails = new Bricks(asset, 'box', textured('steel_brushed', 'box', 0xd8dade), { capacity: 40 });
      const size = [0.7, 10.2];
      for (const s of [-1, 1]) rails.add(new THREE.Matrix4().makeTranslation(s * 0.35, 0, 0), V(0.07, size[1], 0.07));
      for (let k = 0; k < 33; k++) rails.add(new THREE.Matrix4().makeTranslation(0, -5 + k * 0.31, 0), V(0.7, 0.045, 0.045));
      asset.userData.size = size;
      asset.position.copy(V(0, -3.9, PIT - 0.35).applyAxisAngle(V(0, 1, 0), (side * Math.PI) / 2));
      asset.rotation.y = (side * Math.PI) / 2;
      this.scene.add(asset);
      return { asset };
    });
  }

  solid([w, h, d], matrix, shape) {
    const [at, turn, scale] = [V(), new THREE.Quaternion(), V()];
    matrix.decompose(at, turn, scale);
    let desc;
    if (shape === 'cylinder') {
      desc = this.RAPIER.ColliderDesc.cylinder(w / 2, h / 2);
      turn.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -Math.PI / 2));
    } else desc = this.RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2);
    return this.world.createCollider(desc.setTranslation(at.x, at.y, at.z).setRotation(turn).setFriction(0.9), this.fixed);
  }

  nameBoard() {
    const { building } = this.plan;
    const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 320 });
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#1d2a35';
    pen.fillRect(0, 0, 1200, 320);
    pen.fillStyle = '#f0ae22';
    pen.fillRect(0, 0, 1200, 18);
    pen.textAlign = 'center';
    pen.font = '700 110px system-ui, sans-serif';
    pen.fillStyle = '#fff';
    pen.fillText(building.name, 600, 150, 1120);
    pen.font = '500 54px system-ui, sans-serif';
    pen.fillText(`${building.height} m · ${building.floors} kat · 2 kat otopark · Bayraklı, İzmir`, 600, 250, 1120);
    this.board.material.map?.dispose();
    this.board.material.map = new THREE.CanvasTexture(canvas);
    this.board.material.map.colorSpace = THREE.SRGBColorSpace;
    this.board.material.needsUpdate = true;
  }

  /* -------------------------------- parçalar ------------------------------- */

  kit(look, shape) {
    const key = `${look}:${shape}`;
    let set = this.kits.get(key);
    if (set) return set;
    let materials;
    const taper = look === 'glass' && (shape === 'pane' || shape === 'tube');
    if (look === 'glass') materials = towerGlass(this.plan, shape, taper);
    else if (look === 'louver') materials = [sized(getMaterial('steel_raw').clone(), getTileMeters('steel_raw'), shape, { key: 'louver', facade: SLATS })];
    else if (look === 'lamp') materials = [new THREE.MeshBasicMaterial({ color: 0xfff2cc })];
    else {
      const [name, color, changes] = LOOKS[look];
      materials = [textured(name, shape, color, changes)];
    }
    set = materials.map((material) => new Bricks(this.root, shape, material, { cast: look !== 'glass' || !material.transparent, taper }));
    this.kits.set(key, set);
    return set;
  }

  /** Slotun parçalarını koyar; solid değilse geçicidir (vinçte, dökümde). */
  show(slot, { solid = true } = {}) {
    if (slot.shown) return;
    slot.shown = slot.visual.map((piece) => this.lay(piece, slot));
    slot.solids = [];
    if (solid) this.harden(slot);
  }

  lay(piece, slot) {
    const sets = this.kit(piece.look, piece.shape);
    const color = piece.color ?? (piece.look === 'trim' ? this.plan.building.trim : slot.kind === 'pour' && !slot.done && piece.look !== 'glass' ? WET : 0xffffff);
    const out = { piece, sets, at: sets.map((set) => set.add(piece.matrix, piece.size, color, piece.taper)) };
    if (piece.text) {
      out.sign = signBoard(piece.text);
      out.sign.position.setFromMatrixPosition(piece.matrix);
      this.root.add(out.sign);
    }
    return out;
  }

  /** Yerine oturan parçalar yürünebilir olur. */
  harden(slot) {
    for (const { piece } of slot.shown) {
      if (THIN.has(piece.look) || piece.ghost) continue;
      if (piece.look === 'glass' && piece.shape === 'tube') continue;
      slot.solids.push(this.solid(piece.size.toArray(), piece.matrix, piece.shape));
    }
  }

  hide(slot) {
    if (slot.temp) for (const index of slot.temp) this.kit('concrete', 'box')[0].remove(index);
    slot.temp = null;
    for (const { sets, at, sign } of slot.shown ?? []) {
      sets.forEach((set, i) => set.remove(at[i]));
      sign?.removeFromParent();
    }
    for (const collider of slot.solids ?? []) this.world.removeCollider(collider, false);
    slot.shown = slot.solids = null;
  }

  /** Biten işin dünyadaki sonucu. */
  settle(slot) {
    if (slot.kind === 'earth') return void this.clearSoil(slot);
    if (slot.kind === 'strip') return void this.hide(slot.target);
    if (slot.replaces) this.hide(slot.replaces);
    if (slot.fill) this.clearSoil(slot);
    this.hide(slot);
    this.show(slot);
    return undefined;
  }

  putSoil(slot, size, matrix) {
    const [set] = this.kit('soil', 'box');
    slot.soil = { set, index: set.add(matrix, size), solid: this.solid(size.toArray(), matrix), size, matrix };
  }

  clearSoil(slot) {
    if (!slot.soil) return;
    slot.soil.set.remove(slot.soil.index);
    this.world.removeCollider(slot.soil.solid, false);
    slot.soil = null;
  }

  /** Kısmen kazılmış toprak: hem görüntüsü hem çarpışması alçalır. */
  lower(slot) {
    if (!slot.soil) return;
    const { set, index, size, matrix } = slot.soil;
    const left = Math.max(0.03, 1 - slot.amount);
    const [at, cut] = [matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, (-size.y * (1 - left)) / 2, 0)), V(size.x, size.y * left, size.z)];
    set.set(index, at, cut);
    this.world.removeCollider(slot.soil.solid, false);
    slot.soil.solid = this.solid(cut.toArray(), at);
  }

  /** Dökülmekte olan beton: her kare kendi doluluğu kadar yükselir. */
  wet(slot) {
    const { cells, visual, bounds } = slot;
    const amount = cells.reduce((sum, { fill }) => sum + Math.min(1, fill), 0) / cells.length;
    slot.amount = amount;
    const flat = cells.length > 1 && visual.every(({ shape, matrix }) => shape === 'box' && Math.abs(matrix.elements[5]) > 0.999);
    if (flat && visual.length <= 4) {
      const [set] = this.kit('concrete', 'box');
      const tall = bounds.max.y - bounds.min.y;
      const place = ({ x, z, w, d, fill }) => {
        const y = Math.max(0.01, tall * Math.min(1, fill));
        return [new THREE.Matrix4().makeTranslation(x, bounds.min.y + y / 2, z), fill > 0 ? V(w, y, d) : V()];
      };
      slot.temp ??= cells.map((cell) => set.add(...place(cell), WET));
      slot.temp.forEach((index, i) => set.set(index, ...place(cells[i])));
      return;
    }
    this.show(slot, { solid: false });
    slot.shown.forEach(({ piece, sets, at }, i) => {
      let { matrix, size } = piece;
      if (visual.length > 3) size = i < Math.ceil(visual.length * amount) ? size : V();
      else {
        const y = Math.max(0.03, size.y * amount);
        matrix = matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, (y - size.y) / 2, 0));
        size = V(size.x, y, size.z);
      }
      sets.forEach((set, k) => set.set(at[k], matrix, size));
    });
  }

  /** Vincin ucundaki yük. */
  hang(slot, hook) {
    this.show(slot, { solid: false });
    const centre = slot.bounds.getCenter(V());
    const shift = new THREE.Matrix4().makeTranslation(hook.x - centre.x, hook.y - LOAD_GAP - slot.bounds.max.y, hook.z - centre.z);
    for (const { piece, sets, at } of slot.shown) sets.forEach((set, k) => set.set(at[k], shift.clone().multiply(piece.matrix), piece.size));
  }

  /* ---------------------------------- plan --------------------------------- */

  setMode(mode, building) {
    if (this.plan) return;
    this.plan = new WonderPlan(building);
    if (this.saved) this.plan.load(this.saved);
    this.build();
  }

  build() {
    const { plan } = this;
    const gone = new Set();
    for (const slot of plan.slots) if (slot.done) gone.add(slot.replaces ?? slot.target);
    if (this.rock === undefined) {
      const [set] = this.kit('rock', 'box');
      const [size, matrix] = [V(PIT * 2 + 2, 1, PIT * 2 + 2), new THREE.Matrix4().makeTranslation(0, -9.5, 0)];
      this.rock = set.add(matrix, size);
      this.solid(size.toArray(), matrix);
      for (let side = 0; side < 4; side++) {
        // İksa bitene kadar kenar toprağı görünür.
        const wall = new THREE.Matrix4().makeRotationY((side * Math.PI) / 2).multiply(new THREE.Matrix4().makeTranslation(0, -5, PIT + 1.3));
        this.kit('soil', 'box')[0].add(wall, V(PIT * 2 + 3.4, 9.9, 1));
      }
    }
    for (const slot of plan.slots) {
      if (slot.done) {
        if (slot.kind !== 'earth' && slot.kind !== 'strip' && !gone.has(slot)) this.show(slot);
      } else if (slot.kind === 'earth') {
        this.putSoil(slot, slot.size, slot.matrix);
        if (slot.amount) this.lower(slot);
      }
      else if (slot.fill) this.putSoil(slot, V(16, 9, 0.8), slot.fill);
      slot.hits?.forEach((n, k) => this.showMark(slot, k));
    }
    this.nameBoard();
    this.tidy();
  }

  /** Aşama değişince: merdivenler ve vinç boyu. */
  tidy() {
    const { plan } = this;
    this.reach = plan.reach;
    const pit = plan.stages.findIndex(({ key }) => key === 'raft') >= plan.level;
    this.ladders = new Set(pit ? this.shafts : []);
    for (const { asset } of this.shafts) asset.visible = pit;
    // Kazık makinesi ve ekskavatör işi bitince sahadan ayrılır.
    const last = (vehicle) => Math.max(...plan.slots.filter((slot) => slot.vehicle === vehicle).map(({ level }) => level));
    for (const rig of this.machines.rigs) {
      rig.gone = last(rig.kind) < plan.level;
      rig.visible = !rig.gone;
      if (rig.gone) rig.body?.setEnabled(false);
      const id = this.machines.occupant(rig.index);
      if (rig.gone && id !== null && this.authority) this.emit({ e: 'seat', id, m: null });
    }
  }

  /* --------------------------------- istekler ------------------------------ */

  act_leave(id) {
    if (this.machines.of(id)) this.emit({ e: 'seat', id, m: null });
  }

  act_use(id, { m }) {
    const rig = Number.isInteger(m) ? this.machines.rigs[m] : null;
    if (!rig || rig.gone || this.machines.occupant(m) !== null) return;
    this.emit({ e: 'seat', id, m });
  }

  /** Elle yapılan iş: cıvataya vuruş, çizgi ya da lamba. */
  act_mark(id, { i, k }) {
    const slot = this.plan.slots[i];
    const mark = slot?.marks?.[k];
    if (!mark || !this.plan.open(slot) || (slot.hits[k] ?? 0) >= slot.hand.hits || this.machines.of(id)) return;
    const eye = this.players.get(id)?.eye;
    const p = eye && V(eye.x, eye.y, eye.z).applyMatrix4(mark.matrix.clone().invert());
    const half = mark.size.clone().multiplyScalar(0.5);
    if (!p || p.distanceTo(p.clone().clamp(half.clone().negate(), half)) > REACH_BY_HAND) return;
    this.emit({ e: 'mark', i, k });
    if (slot.marks.every((_, n) => slot.hits[n] >= slot.hand.hits)) this.emit({ e: 'done', i });
  }

  /** Kürekle de kazılır; kepçeden çok yavaştır. */
  act_dig(id, { i, x, y, z }) {
    const slot = this.plan.slots[i];
    if (![x, y, z].every(Number.isFinite) || slot?.kind !== 'earth' || !this.plan.open(slot)) return;
    this.dig(slot, 0.02);
    this.emit({ e: 'impact', pos: [x, y, z], power: 0.12, color: 0x7a4c2b });
  }

  dumpSoil(point) {
    this.emit({ e: 'impact', pos: point.toArray(), power: 0.12, color: 0x7a4c2b });
  }

  checkPits() {}

  /* ------------------------------ makine işleri ---------------------------- */

  /** Makinenin bastığı zemin; dolu yerde ya da kenar dışında null. */
  groundAt(x, z) {
    const hit = this.world.castRay(new this.RAPIER.Ray({ x, y: 1.5, z }, { x: 0, y: -1, z: 0 }), 14, true, this.RAPIER.QueryFilterFlags.ONLY_FIXED, without(PLAYER_BIT), undefined, undefined, (collider) => !this.objectAt(collider.handle) && !this.mortarHandles.has(collider.handle));
    return hit && hit.timeOfImpact > 0.6 ? 1.5 - hit.timeOfImpact : null;
  }

  passable(x, z, margin = 1.5) {
    if (Math.abs(x) > 65 - margin || z < -71.5 + margin || z > 157 - margin) return false;
    return this.blocks.every(([bx, bz, w, d]) => Math.abs(x - bx) > w / 2 + margin || Math.abs(z - bz) > d / 2 + margin);
  }

  /** Burgunun üstünde durduğu, delinecek kazık yeri. */
  pileAt(rig) {
    const { tip } = rig;
    return this.plan.ready().find((slot) => slot.vehicle === 'rig' && Math.abs(slot.matrix.elements[13] - tip.y) < 1.5 && Math.hypot(slot.matrix.elements[12] - tip.x, slot.matrix.elements[14] - tip.z) < 1.6 && !this.machines.rigs.some((other) => other !== rig && other.s.depth > 0 && other.s.slot === slot.index)) ?? null;
  }

  soilAt = ({ x, z }) => this.plan.ready().find(({ kind, bounds: { min, max } }) => kind === 'earth' && x > min.x - 1 && x < max.x + 1 && z > min.z - 1 && z < max.z + 1) ?? null;

  dig(slot, share) {
    const amount = slot.amount + share;
    this.emit(amount > 0.99 ? { e: 'done', i: slot.index } : { e: 'dug', i: slot.index, amount: Math.round(amount * 1000) / 1000 });
    this.loosen(slot);
  }

  /** Altındaki toprak giden malzeme düşer; toprağa saplanmış merdiven kalkar. */
  loosen({ bounds }) {
    for (const object of [...this.objects.values()]) {
      const { x, y, z } = object.asset.position;
      if (x < bounds.min.x - 1 || x > bounds.max.x + 1 || z < bounds.min.z - 1 || z > bounds.max.z + 1 || y > bounds.max.y + 6) continue;
      if (object.embedded) this.remove(object);
      else if (object.frozen) this.structures.recheck(object);
      else this.physics.get(object.asset)?.body.wakeUp();
    }
  }

  pours = () => this.plan.ready().filter(({ kind }) => kind === 'pour');

  /** Hortumun altındaki kalıp ya da döşeme: iç içeyse küçüğü. */
  pourAt({ hx, hz }) {
    const area = ({ bounds: { min, max } }) => (max.x - min.x) * (max.z - min.z);
    return this.pours().filter(({ bounds: { min, max } }) => hx > min.x - 1.5 && hx < max.x + 1.5 && hz > min.z - 1.5 && hz < max.z + 1.5).sort((a, b) => area(a) - area(b))[0] ?? null;
  }

  nextPour = () => this.pours()[0] ?? null;

  /** Döşeme karelere bölünür; hortum gezdirilmeden dolmaz. */
  cellsOf(slot) {
    if (slot.cells) return slot.cells;
    const { min, max } = slot.bounds;
    const [nx, nz] = [max.x - min.x, max.z - min.z].map((v) => clamp(Math.round(v / CELL.size), 1, 4));
    const [w, d] = [(max.x - min.x) / nx, (max.z - min.z) / nz];
    slot.cells = [];
    const covers = ({ matrix, size, shape }, x, z) => {
      const p = V(x, V().setFromMatrixPosition(matrix).y, z).applyMatrix4(matrix.clone().invert());
      return shape === 'cylinder' ? Math.hypot(p.y, p.z) < size.y / 2 : Math.abs(p.x) < size.x / 2 && Math.abs(p.z) < size.z / 2;
    };
    for (let i = 0; i < nx; i++) {
      for (let k = 0; k < nz; k++) {
        const [x, z] = [min.x + (i + 0.5) * w, min.z + (k + 0.5) * d];
        if (slot.visual.some((piece) => covers(piece, x, z))) slot.cells.push({ x, z, w, d, fill: 0 });
      }
    }
    if (!slot.cells.length) slot.cells.push({ x: (min.x + max.x) / 2, z: (min.z + max.z) / 2, w: max.x - min.x, d: max.z - min.z, fill: 0 });
    return slot.cells;
  }

  pour(slot, { hx, hz }, dt) {
    if (!slot.cells) this.clearWay(slot);
    const cells = this.cellsOf(slot);
    const pace = dt / Math.max(CELL.seconds, CELL.whole / cells.length);
    for (const cell of cells) {
      const far = Math.hypot(Math.max(0, Math.abs(hx - cell.x) - cell.w / 2), Math.max(0, Math.abs(hz - cell.z) - cell.d / 2));
      if (far < 4) cell.fill = Math.min(1, cell.fill + pace * (1 - far / 5));
    }
    if (cells.every(({ fill }) => fill > 0.95)) this.emit({ e: 'done', i: slot.index });
  }

  /** Vincin sıradaki yükü; öteki vincin aldığı parça sayılmaz. */
  nextLift(rig) {
    const taken = new Set(this.machines.rigs.filter((other) => other !== rig && other.over).map(({ s }) => s.load));
    const list = this.plan.ready().filter((slot) => slot.vehicle === 'crane' && !taken.has(slot.index));
    return list[0] ?? null;
  }

  /** Parçanın yerini kaplayan malzemeyi kaldırır; gerisi olduğu gibi kalır. */
  clearWay(slot) {
    if (!this.authority || !this.objects.size || !slot.visual) return;
    const found = new Set();
    for (const { size, matrix, shape, look, deco } of slot.visual) {
      if (deco || (THIN.has(look) && look !== 'form') || shape === 'tube') continue;
      const [at, turn] = [V(), new THREE.Quaternion()];
      matrix.decompose(at, turn, V());
      const half = size.clone().multiplyScalar(0.5).subScalar(0.02).max(V(0.01, 0.01, 0.01));
      let volume;
      if (shape === 'cylinder') {
        volume = new this.RAPIER.Cylinder(half.x, half.y);
        turn.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -Math.PI / 2));
      } else volume = new this.RAPIER.Cuboid(half.x, half.y, half.z);
      this.world.intersectionsWithShape(at, turn, volume, (collider) => {
        const object = this.objectAt(collider.handle);
        if (object) found.add(object);
        return true;
      });
    }
    for (const object of found) this.remove(object);
    if (found.size) this.notify(`Göreve engel olan ${found.size} malzeme kaldırıldı.`);
  }

  /** Yere sürülmüş harç, zemini değişince silinir. */
  dropPatches({ min, max }) {
    for (const [key, patch] of this.patches) {
      const { x, y, z } = patch.mesh.position;
      if (patch.object || x < min.x || x > max.x || z < min.z || z > max.z || y < min.y - 0.1 || y > max.y + 0.1) continue;
      this.batches.remove(patch.mesh);
      patch.mesh.removeFromParent();
      this.world.removeCollider(patch.collider, false);
      this.mortarHandles.delete(patch.collider.handle);
      this.patches.delete(key);
      for (const [name, bond] of this.bonds) if (bond.patches.delete(patch) && !bond.patches.size) {
        if (bond.joint) this.world.removeImpulseJoint(bond.joint, true);
        this.bonds.delete(name);
      }
      this.structures.dirty = true;
    }
  }

  /* ---------------------------------- olay --------------------------------- */

  on_seat({ id, m }) {
    this.machines.put(id, m);
  }

  on_dug({ i, amount }) {
    const slot = this.plan.slots[i];
    if (!slot || slot.done) return;
    slot.amount = amount;
    this.dropPatches(slot.bounds);
    this.lower(slot);
    this.sound?.play('dig', V().setFromMatrixPosition(slot.matrix), 30);
  }

  on_mark({ i, k }) {
    const slot = this.plan.slots[i];
    if (!slot?.marks?.[k] || slot.done) return;
    slot.hits[k] = (slot.hits[k] ?? 0) + 1;
    this.showMark(slot, k);
    this.sound?.play(slot.type === 'paint' ? 'mortar' : 'hit', V().setFromMatrixPosition(slot.marks[k].matrix), 3);
  }

  /** Bitmiş nokta, işin geri kalanı beklemeden görünür. */
  showMark(slot, k) {
    if (slot.done || (slot.hits[k] ?? 0) < slot.hand.hits) return;
    (slot.shown ??= []).push(this.lay(slot.marks[k], slot));
  }

  on_done({ i }) {
    const { plan } = this;
    const slot = plan.slots[i];
    if (!slot || slot.done) return;
    this.clearWay(slot);
    this.dropPatches(slot.bounds);
    const moved = plan.finish(slot);
    this.settle(slot);
    if (slot.kind === 'pour') this.drying.push({ slot, until: this.time + DRY });
    const at = V().setFromMatrixPosition(slot.matrix);
    this.sound?.play({ earth: 'dig', pour: 'mortar', nail: 'hit', strip: 'place' }[slot.kind] ?? 'place', at.distanceTo(this.eye) > 25 ? null : at, slot.vehicle ? 30 : 3);
    if (!moved) return;
    this.tidy();
    this.notifyHere?.(plan.done ? `${plan.building.name} bitti! Eline sağlık.` : `${plan.stages[slot.level].title} tamam!`);
  }

  /* ---------------------------------- akış --------------------------------- */

  animate(dt) {
    super.animate(dt);
    this.city.userData.update(this.eye, dt);
    this.indoors(dt);
    const hung = new Set();
    for (const rig of this.machines.rigs) {
      const slot = rig.over && rig.s.load >= 0 ? this.plan.slots[rig.s.load] : null;
      if (slot && !slot.done) {
        this.hang(slot, rig.hookAt);
        hung.add(slot);
      }
      if (rig.mixer) spinMixerDrum(rig.mixer, dt, 6);
    }
    // Bırakılmadan vazgeçilen yük sahaya döner.
    for (const slot of this.hung ?? []) if (!hung.has(slot) && !slot.done) this.hide(slot);
    this.hung = hung;
    for (const slot of this.pours()) if (slot.cells) this.wet(slot);
    this.drying = this.drying.filter(({ slot, until }) => {
      const k = clamp(1 - (until - this.time) / DRY, 0, 1);
      const color = new THREE.Color(WET).lerp(new THREE.Color(1, 1, 1), k);
      for (const { sets, at } of slot.shown ?? []) {
        sets[0].mesh.setColorAt(at[0], color);
        sets[0].mesh.instanceColor.needsUpdate = true;
      }
      return k < 1;
    });
  }

  /** Göz bir döşemenin altındaysa ışık doldurur; kulenin içinden dış cam görünmez. */
  indoors(dt) {
    const { x, y, z } = this.eye;
    this.look = (this.look ?? 0) - dt;
    if (this.look <= 0) {
      this.look = 0.2;
      const hit = this.world.castRay(new this.RAPIER.Ray({ x, y, z }, { x: 0, y: 1, z: 0 }), 9, true, undefined, without(PLAYER_BIT));
      this.covered = Boolean(hit) && Math.abs(x) < PIT && Math.abs(z) < PIT;
    }
    this.fill.intensity = THREE.MathUtils.damp(this.fill.intensity, this.covered ? (y < 0 ? 1.7 : 0.9) : 0, 6, dt);
    for (const [key, sets] of this.kits) if (key.startsWith('glass:') && sets.length > 1) sets[0].mesh.visible = !(this.covered && y > 0);
  }

  /* ----------------------------------- ağ ---------------------------------- */

  writeSnapshot() {
    const wet = this.pours().filter(({ cells }) => cells).map(({ index, cells }) => [index, cells.map(({ fill }) => Math.round(fill * 100))]);
    return { ...super.writeSnapshot(), wet };
  }

  readSnapshot({ wet, ...rest }) {
    super.readSnapshot(rest);
    for (const [i, fills] of Array.isArray(wet) ? wet : []) {
      const slot = this.plan.slots[i];
      if (slot?.kind !== 'pour' || slot.done || !Array.isArray(fills)) continue;
      this.cellsOf(slot).forEach((cell, k) => { cell.fill = clamp((Number(fills[k]) || 0) / 100, 0, 1); });
    }
  }

  /** Malzemesi olmayan eski gökdelen kayıtları da açılır. */
  restore(state) {
    if (this.plan) throw new Error('Dünya zaten kurulu.');
    this.saved = state.plan;
    super.restore({ nextId: 1, spawns: [], patches: [], bonds: [], native: [], terrain: [], cells: [], machines: [], ...state, seats: (state.seats ?? []).map((seat) => (Array.isArray(seat) ? { id: seat[0], m: seat[1] } : seat)) });
    if (this.authority) this.machines.rigs.forEach((rig) => rig.sendHome());
  }

  /* ------------------------------ ses ve gösterge -------------------------- */

  hear(sound) {
    for (const rig of this.machines.rigs) {
      const id = this.machines.occupant(rig.index);
      if (id === null) continue;
      const at = rig.kind === 'crane' ? this.eye : rig.position;
      sound.loop(rig.id, 'engine', at, rig.busy > 0.2 || rig.s.jam ? 1 : 0.1);
      if (rig.kind === 'pump' && rig.s.busy) sound.loop('pour', 'pour', at, 1);
    }
  }

  jobName = (slot) => JOBS[slot.type];
  machineName = (kind) => RIG_NAMES[kind];
  floorSpot = (floor) => floorSpot(this.plan, floor);
}

/* ========================================================================== */
/* Cam cephe ve tabela                                                         */
/* ========================================================================== */

/** Mekanik katların panjuru: yatay kanatlar, uzakta düz ton. */
const SLATS = /* glsl */ `
  float slatV = vSpan.x > vSpan.y ? vWall.y : vWall.x;
  float slatW = fwidth(slatV);
  float slat = fract(slatV / 0.24);
  diffuseColor.rgb *= mix(0.45 + 0.8 * slat, 0.85, smoothstep(0.06, 0.2, slatW));`;

/** Dışarıdan aynalı cam, içeriden saydam: iki yüz ayrı çizilir. */
function towerGlass({ building, lifts }, shape, taper) {
  const { wall } = building.skin;
  const high = lifts[0].high.toFixed(3);
  const rgb = (hex) => `vec3(${new THREE.Color(hex).toArray().map((v) => v.toFixed(4)).join()})`;
  const stone = Boolean(wall.base);
  /** a: cam payı (pencere içi), solid: dolu yüzeyin rengi */
  const facade = (inside) => /* glsl */ `
    if (vFlat < 0.5 ${shape === 'pane' ? '|| true' : ''}) {
      vec2 px = max(fwidth(vWall), vec2(1e-4));
      float cell = vSpan.x / max(1.0, floor(vSpan.x / ${wall.cell.toFixed(2)} + 0.03));
      vec2 q = vec2(mod(vWall.x, cell), mod(vWall.y, ${high}));
      vec2 id = floor(vWall / vec2(cell, ${high}));
      paneId = id;
      crisp = 1.0 - smoothstep(0.1, 0.5, px.x / cell);
      float far = smoothstep(0.25, 0.7, max(px.x / cell, px.y / ${high}));
      float lit = step(0.9, speck(id + 2.7));
      ${stone ? `
      vec2 a = vec2(cell * ${wall.side.toFixed(3)}, ${high} * ${wall.low.toFixed(3)});
      vec2 b = vec2(cell * ${(1 - wall.side).toFixed(3)}, ${high} * ${wall.high.toFixed(3)});
      float column = band(q.x, a.x, b.x, px.x);
      float row = band(q.y, a.y, b.y, px.y);
      float open_ = mix(column * row, ${((1 - 2 * wall.side) * (wall.high - wall.low)).toFixed(3)}, far);
      float strip = mix(column * (1.0 - row), ${((1 - 2 * wall.side) * (1 - wall.high + wall.low)).toFixed(3)}, far);
      float bar = 1.0 - band(q.x, a.x + 0.07, b.x - 0.07, px.x) * band(q.y, a.y + 0.07, b.y - 0.07, px.y) * (1.0 - band(q.y, (a.y + b.y) * 0.5 - 0.04, (a.y + b.y) * 0.5 + 0.04, px.y));
      vec3 solid = diffuseColor.rgb;
      ${wall.joints ? 'vec2 jq = vec2(vWall.x + step(1.0, mod(vWall.y, 1.6) / 0.8) * 0.75, vWall.y); solid *= 1.0 - 0.22 * (1.0 - band(mod(jq.x, 1.5), 0.02, 1.48, px.x) * band(mod(jq.y, 0.8), 0.02, 0.78, px.y)) * crisp; solid *= 0.93 + 0.14 * speck(floor(jq / vec2(1.5, 0.8)));' : ''}
      solid *= 0.9 + 0.1 * smoothstep(0.0, 9.0, vWall.y);
      vec3 plate = ${rgb(wall.between)} * (0.8 + 0.35 * smoothstep(0.2, 0.0, abs(fract(q.y / 0.42) - 0.5)) * crisp);
      vec3 pane = mix(vec3(0.045, 0.055, 0.07), vec3(0.42, 0.38, 0.3), 0.18 * step(0.62, speck(id)) + 0.5 * lit) ;
      pane *= 0.55 + 0.45 * smoothstep(0.0, 0.35, b.y - q.y);
      pane = mix(pane, ${rgb(wall.frame)}, bar * (1.0 - far));
      ${inside
    ? 'diffuseColor = mix(vec4(0.62, 0.6, 0.56, 1.0), mix(vec4(0.3, 0.34, 0.38, 0.12), vec4(0.2, 0.2, 0.2, 1.0), bar), column * row);'
    : 'diffuseColor.rgb = mix(mix(solid, plate, strip), pane, open_); gloss = open_ * (1.0 - bar * (1.0 - far));'}` : `
      float bar = 1.0 - band(q.x, 0.045, cell - 0.045, px.x) * band(q.y, 0.05, ${high} - 0.05, px.y);
      bar = mix(bar, 0.08, far);
      float full = mix(1.0 - band(q.y, ${high} * ${wall.band[0].toFixed(3)}, ${high} + 1.0, px.y), ${wall.band[0].toFixed(3)}, far);
      ${wall.facets ? 'float tilt = abs(fract(vWall.x / vSpan.x * 2.0) - 0.5) * 2.0 - fract(vWall.y / vSpan.y); diffuseColor.rgb *= tilt > 0.0 ? 1.18 : 0.72; paneId += step(0.0, tilt) * 9.0;' : ''}
      ${inside
    ? 'diffuseColor = mix(vec4(diffuseColor.rgb * 0.7, 0.1), vec4(0.2, 0.22, 0.24, 1.0), bar);'
    : `vec3 pane = diffuseColor.rgb * (0.62 + (speck(id) - 0.5) * ${(wall.vary * 2).toFixed(2)} * crisp);
      pane = mix(pane, vec3(0.75, 0.62, 0.42), lit * 0.18 * crisp);
      pane *= 0.72 + 0.28 * smoothstep(0.0, 0.5, ${high} - q.y); /* üst döşemenin gölgesi */
      pane = mix(pane, ${rgb(wall.band[1])} * 0.8, full * 0.8);
      diffuseColor.rgb = mix(pane, ${rgb(wall.frame)} * 0.85, bar * 0.85);
      gloss = (1.0 - bar) * (1.0 - full * 0.65);`}`}
    }`;
  let front;
  let tile = [1, 1];
  if (stone) {
    front = getMaterial(wall.base).clone();
    front.color.multiply(new THREE.Color(wall.tint));
    tile = getTileMeters(wall.base);
  } else front = new THREE.MeshStandardMaterial({ color: building.glass, roughness: 0.5, metalness: 0.3 });
  const back = new THREE.MeshStandardMaterial({ color: building.glass, roughness: 0.3, side: THREE.BackSide, transparent: true, depthWrite: false });
  const key = `tower${building.id}`;
  const list = [sized(front, tile, shape, { key, facade: facade(false), taper, shine: stone ? [0.12, 0.3] : [0.08, wall.metal], ripple: stone ? 0.03 : 0.022, pale: wall.base === 'brick_wall' })];
  if (taper) list.push(sized(back, [1, 1], shape, { key: `${key}-in`, facade: facade(true), taper }));
  return list;
}

function signBoard(text) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 120 });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#1c5296';
  pen.fillRect(0, 0, 512, 120);
  pen.fillStyle = '#fff';
  pen.font = '700 66px system-ui, sans-serif';
  pen.textAlign = 'center';
  pen.fillText(text, 256, 84);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ map });
  for (const side of [0, Math.PI]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.7), material);
    face.position.z = side ? -0.08 : 0.08;
    face.rotation.y = side;
    group.add(face);
  }
  return group;
}
