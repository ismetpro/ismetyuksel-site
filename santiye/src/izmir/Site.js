/**
 * Dünya harikaları modu: gerçek Bayraklı haritasında, Folkart Towers'ın yerindeki gökdelen şantiyesi.
 * World.js ile aynı arayüz: act (istek) -> emit (olay) -> apply (herkeste).
 */
import * as THREE from 'three';
import { AssetRegistry } from '../assets/AssetRegistry.js';
import { PLAYER_BIT, without } from '../game/groups.js';
import { spinMixerDrum } from '../assets/VehiclesAndMachines.js';
import { Bricks, sized, textured } from './Bricks.js';
import { createCity, createLabels, mapMatrix, solidCity } from './City.js';
import { RIGS, RIG_NAMES, Rig, drop } from './Rigs.js';
import { PIT, buildWonder, floorSpot, liftsOf, wonderOf } from './Wonders.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp } = THREE.MathUtils;
export const SITE_SOUTH = -44; // çukur ortasının parsel ortasına uzaklığı
const DRY = 7; // betonun rengi bu kadar saniyede açılır
const REACH_BY_HAND = 9;
/** İşin süresi, saniye; dökümde pace geçerlidir. */
const SECONDS = { rig: 1.8, excavator: 2.3, crane: 1.7, wrench: 0.6, paint: 1, lamp: 1 };
const JOBS = {
  pile: 'Kazık çak', bucket: 'Kepçeyle kaz', cage: 'Demir kafesi indir', column: 'Kolonları yerleştir', climbform: 'Tırmanır kalıbı kaldır', concrete: 'Beton dök', steel: 'Çeliği yerleştir',
  glass: 'Cam cepheyi tak', spire: 'Kule parçasını kaldır', hook: 'Kalıbı indir', wrench: 'Cıvata sık', paint: 'Park çizgisi çek', lamp: 'Lamba tak',
};
/** Üstünde yürünmeyen, ince parçalar. */
const THIN = new Set(['line', 'rebar', 'lamp', 'sign', 'form', 'bolt']);
const LOOKS = {
  concrete: ['concrete_dry', 0xffffff], rebar: ['steel_raw', 0xb87850], hazard: ['hazard_stripes', 0xffffff], line: ['concrete_dry', 0xffffff], car: ['steel_brushed', 0xffffff, { metalness: 0.4, roughness: 0.32, roughnessMap: null, metalnessMap: null }],
  glassDark: ['black_plastic', 0x8090a0, { roughness: 0.12 }], rubber: ['rubber', 0xffffff], form: ['wood_grain', 0xf09a58], steel: ['steel_raw', 0xd8dde2], trim: ['stucco', 0xffffff], bolt: ['steel_raw', 0x777b82], soil: ['soil', 0xffffff, { bumpScale: 0.6 }], rock: ['soil', 0xa89c90, { bumpScale: 0.6 }], sign: ['steel_brushed', 0x2a68b0],
};
const lookOf = (slot) => slot.kind === 'pour';
const secondsOf = (slot) => (slot.kind === 'pour' ? 1 / slot.pace : SECONDS[slot.vehicle] ?? SECONDS[slot.type] ?? 1);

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
    this.slots.forEach((slot, i) => { slot.index = i; });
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
    return { building: this.building.id, level: this.level, done: this.stage?.slots.flatMap(({ done }, i) => (done ? [i] : [])) ?? [] };
  }

  load({ level, done }) {
    this.level = clamp(Math.floor(Number(level) || 0), 0, this.stages.length);
    for (const slot of this.slots) slot.done = slot.level < this.level;
    for (const i of Array.isArray(done) ? done : []) if (this.stage?.slots[i]) this.stage.slots[i].done = true;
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
}

/* ========================================================================== */
/* Makine koltukları                                                           */
/* ========================================================================== */

class Seats {
  constructor(scene) {
    this.rigs = RIGS.map((_, i) => new Rig(i, scene));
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
}

/* ========================================================================== */
/* Dünya                                                                       */
/* ========================================================================== */

export class WonderWorld {
  mode = 'wonders';

  constructor({ RAPIER, scene, authority, broadcast = () => {}, sound, notify = () => {}, rich }) {
    Object.assign(this, { RAPIER, scene, authority, broadcast, sound, notify, rich });
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.queue = new RAPIER.EventQueue(true);
    this.players = new Map();
    this.works = new Map(); // oyuncu -> yaptığı iş
    this.eye = V();
    this.time = 0;
    this.drying = [];
    this.ladders = new Set();
    // Player'ın ortak hareket kodunun aradığı, burada olmayan parçalar.
    this.concrete = { floorAt: () => -Infinity };
    this.physics = { get: () => null, owners: new Map() };
    const matrix = mapMatrix(SITE_SOUTH);
    this.city = createCity({ matrix, rich, hole: PIT + 0.8, yard: [-65.5, 65.5, -72, 158] });
    // Kat aralarında ve otoparkta lambaların dolgu ışığı.
    this.fill = new THREE.AmbientLight(0xfff0dc, 0);
    scene.add(this.city, createLabels(matrix), this.fill);
    solidCity(RAPIER, this.world, matrix, PIT + 0.8);
    this.machines = new Seats(scene);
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
      if (solid) this.solid(size, new THREE.Matrix4().makeRotationY(turn).setPosition(...at));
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
      }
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
    if (look === 'glass') materials = towerGlass(this.plan, shape);
    else if (look === 'lamp') materials = [new THREE.MeshBasicMaterial({ color: 0xfff2cc })];
    else {
      const [name, color, changes] = LOOKS[look];
      materials = [textured(name, shape, color, changes)];
    }
    set = materials.map((material) => new Bricks(this.root, shape, material, { cast: look !== 'glass' || !material.transparent }));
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
    const color = piece.color ?? (piece.look === 'trim' ? this.plan.building.trim : piece.look === 'glass' ? 0xffffff : lookOf(slot) && !slot.done ? 0x9a9a98 : 0xffffff);
    const out = { piece, sets, at: sets.map((set) => set.add(piece.matrix, piece.size, color)) };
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

  /** Sürmekte olan iş: toprak alçalır, beton yükselir, vinçteki parça iner. */
  progress(slot) {
    const { amount, kind } = slot;
    if (kind === 'earth') {
      const { set, index, size, matrix } = slot.soil ?? {};
      if (!set) return;
      const left = Math.max(0.03, 1 - amount);
      set.set(index, matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, (-size.y * (1 - left)) / 2, 0)), V(size.x, size.y * left, size.z));
      return;
    }
    if (kind === 'nail' || kind === 'strip') return;
    this.show(slot, { solid: false });
    const many = kind === 'pour' && slot.visual.length > 3;
    slot.shown.forEach(({ piece, sets, at }, i) => {
      let { matrix, size } = piece;
      if (many) size = i < Math.ceil(slot.visual.length * amount) ? size : V();
      else if (kind === 'pour') {
        const y = Math.max(0.03, size.y * amount);
        matrix = matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, (y - size.y) / 2, 0));
        size = V(size.x, y, size.z);
      } else if (slot.vehicle === 'crane') matrix = new THREE.Matrix4().makeTranslation(0, drop(amount), 0).multiply(matrix);
      else if (slot.vehicle === 'rig') matrix = new THREE.Matrix4().makeTranslation(0, drop(amount) * 1.4, 0).multiply(matrix);
      else size = i < Math.ceil(slot.visual.length * amount) ? size : V();
      sets.forEach((set, k) => set.set(at[k], matrix, size));
    });
  }

  /* ---------------------------------- plan --------------------------------- */

  setMode(mode, building) {
    this.plan = new WonderPlan(building);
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
      } else if (slot.kind === 'earth') this.putSoil(slot, slot.size, slot.matrix);
      else if (slot.fill) this.putSoil(slot, V(16, 9, 0.8), slot.fill);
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
      const id = this.machines.occupant(rig.index);
      if (rig.gone && id !== null && this.authority) this.emit({ e: 'seat', id, m: null });
    }
  }

  /* --------------------------------- istekler ------------------------------ */

  emit(event) {
    this.apply(event);
    this.broadcast(event);
  }

  apply(event) {
    this[`on_${event.e}`]?.(event);
  }

  act(id, action) {
    if (!this.authority || !action || !this.players.has(id)) return;
    const { machines, plan } = this;
    if (action.a === 'leave') {
      this.stop(id);
      if (machines.of(id)) this.emit({ e: 'seat', id, m: null });
    } else if (action.a === 'use') {
      const rig = machines.rigs[action.m];
      if (!rig || rig.gone || machines.occupant(action.m) !== null) return;
      this.stop(id);
      this.emit({ e: 'seat', id, m: action.m });
    } else if (action.a === 'stop') this.stop(id);
    else if (action.a === 'work') {
      const slot = plan.slots[action.i];
      if (!plan.open(slot) || !this.fits(id, slot)) return;
      this.works.set(id, slot);
    }
  }

  stop(id) {
    this.works.delete(id);
  }

  /** Oyuncu bu işi yapabilir mi: doğru makinede ya da işin yanında. */
  fits(id, slot) {
    const rig = this.machines.of(id);
    if (slot.vehicle) return rig?.kind === slot.vehicle;
    const { eye } = this.players.get(id);
    return !rig && Boolean(eye) && this.nearness(slot, eye) < REACH_BY_HAND;
  }

  /** Göze, işin kutusunun en yakın noktasının uzaklığı. */
  nearness(slot, eye) {
    const p = V(eye.x, eye.y, eye.z).applyMatrix4(slot.matrix.clone().invert());
    return p.distanceTo(p.clone().clamp(slot.size.clone().multiplyScalar(-0.5), slot.size.clone().multiplyScalar(0.5)));
  }

  on_seat({ id, m }) {
    this.machines.put(id, m);
  }

  on_done({ i }) {
    const { plan } = this;
    const slot = plan.slots[i];
    if (!slot || slot.done) return;
    for (const [id, at] of this.works) if (at === slot) this.works.delete(id);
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

  step() {
    const dt = this.world.timestep;
    this.time += dt;
    this.world.step(this.queue);
    this.queue.clear();
    if (!this.authority) return;
    for (const [id, slot] of [...this.works]) {
      if (!this.plan.open(slot) || !this.fits(id, slot)) {
        this.stop(id);
        continue;
      }
      slot.amount += dt / secondsOf(slot);
      if (slot.amount >= 1) this.emit({ e: 'done', i: slot.index });
    }
  }

  animate(dt) {
    const { machines } = this;
    this.city.userData.update(this.eye, dt);
    this.indoors(dt);
    const busy = new Set(this.works.values());
    // Yarım bırakılan iş geri alınır; kalan ilerleme saklanır.
    for (const slot of this.live ?? []) if (!busy.has(slot) && !slot.done && slot.kind === 'put') this.hide(slot);
    for (const slot of busy) this.progress(slot);
    this.live = busy;
    for (const rig of machines.rigs) {
      const id = machines.occupant(rig.index);
      const slot = id === null ? null : this.works.get(id);
      if (slot) Object.assign(rig, { park: slot.park ?? null, last: slot });
      if (id === null) Object.assign(rig, { park: null, last: null });
      const at = rig.last ? V().setFromMatrixPosition(rig.last.matrix) : null;
      if (at && rig.last.vehicle !== 'rig') at.y += rig.last.kind === 'earth' ? 0 : rig.last.size.y / 2;
      if (slot?.reveal) at.y = slot.matrix.elements[13] - (1 - slot.amount) * 14;
      rig.update(dt, { target: at, park: rig.park, reach: Math.max(0, this.reach), amount: slot?.amount ?? 0, working: Boolean(slot) });
      if (rig.mixer) spinMixerDrum(rig.mixer, dt, 6);
    }
    this.drying = this.drying.filter(({ slot, until }) => {
      const k = clamp(1 - (until - this.time) / DRY, 0, 1);
      const color = new THREE.Color(0x9a9a98).lerp(new THREE.Color(1, 1, 1), k);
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

  flushFields() {}

  writeSnapshot() {
    return { w: [...this.works].map(([id, slot]) => [id, slot.index, Math.round(slot.amount * 100) / 100]) };
  }

  readSnapshot({ w }) {
    this.works = new Map((Array.isArray(w) ? w : []).flatMap(([id, i, amount]) => {
      const slot = this.plan.slots[i];
      if (!slot || slot.done) return [];
      slot.amount = clamp(Number(amount) || 0, 0, 1);
      return [[id, slot]];
    }));
  }

  serialize() {
    return { version: 1, mode: 'wonders', plan: this.plan.serialize(), seats: [...this.machines.places] };
  }

  restore({ plan, seats = [] }) {
    if (this.plan) throw new Error('Dünya zaten kurulu.');
    this.plan = new WonderPlan(plan.building);
    this.plan.load(plan);
    this.build();
    if (!this.authority) seats.forEach(([id, m]) => this.machines.put(id, m));
  }

  /* ------------------------------ ses ve gösterge -------------------------- */

  hear(sound) {
    for (const rig of this.machines.rigs) {
      const id = this.machines.occupant(rig.index);
      if (id === null) continue;
      const at = rig.kind === 'crane' ? this.eye : rig.position;
      sound.loop(rig.id, 'engine', at, this.works.has(id) ? 1 : 0.1);
      if (rig.kind === 'pump' && this.works.has(id)) sound.loop('pour', 'pour', at, 1);
    }
  }

  jobName = (slot) => JOBS[slot.type];
  machineName = (kind) => RIG_NAMES[kind];
  floorSpot = (floor) => floorSpot(this.plan, floor);
}

/* ========================================================================== */
/* Cam cephe ve tabela                                                         */
/* ========================================================================== */

/** Dışarıdan aynalı cam, içeriden saydam: iki yüz ayrı çizilir. */
function towerGlass(plan, shape) {
  const { building, lifts } = plan;
  const tint = new THREE.Color(building.glass);
  const high = lifts[0].high.toFixed(3);
  const facade = (inside) => /* glsl */ `
    if (vFlat < 0.5 ${shape === 'pane' ? '|| true' : ''}) {
      vec2 px = max(fwidth(vWall), vec2(1e-4));
      float cell = vSpan.x / max(1.0, floor(vSpan.x / 1.5 + 0.03));
      vec2 q = vec2(mod(vWall.x, cell), mod(vWall.y, ${high}));
      vec2 id = floor(vWall / vec2(cell, ${high}));
      float bar = 1.0 - band(q.x, 0.05, cell - 0.05, px.x) * band(q.y, 0.06, ${high} - 0.06, px.y);
      bar = mix(bar, 0.1, smoothstep(0.25, 0.7, max(px.x / cell, px.y / ${high})));
      float slab = (1.0 - band(q.y, 0.55, ${high} + 1.0, px.y)) * (1.0 - smoothstep(0.3, 0.8, px.y / ${high}));
      float near = 1.0 - smoothstep(0.1, 0.5, px.x / cell);
      ${inside
    ? 'diffuseColor = mix(vec4(diffuseColor.rgb * 0.7, 0.1), vec4(0.2, 0.22, 0.24, 1.0), bar);'
    : `vec3 pane = diffuseColor.rgb * (0.5 + (speck(id) - 0.5) * 0.14 * near) * (1.0 - slab * 0.35);
      diffuseColor.rgb = mix(pane, vec3(0.62, 0.65, 0.68), bar * 0.75);
      gloss = 1.0 - bar;`}
    }`;
  const front = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.5, metalness: 0.4 });
  const back = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.3, side: THREE.BackSide, transparent: true, depthWrite: false });
  const list = [sizedGlass(front, shape, facade(false), `glass-${high}`)];
  if (shape === 'pane' || shape === 'tube') list.push(sizedGlass(back, shape, facade(true), `glass-in-${high}`));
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

const sizedGlass = (material, shape, facade, key) => sized(material, [1, 1], shape, { key, facade });
