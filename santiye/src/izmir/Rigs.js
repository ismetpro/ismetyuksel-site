/**
 * Gökdelen şantiyesinin iş makineleri: fore kazık, dev ekskavatör, pompa ve bina ile yükselen kule vinç.
 * Makineyi oyuncu kullanır: drive_* odayı kuranda girdiyi duruma çevirir, draw_* durumu herkeste çizer.
 */
import * as THREE from 'three';
import { AssetRegistry } from '../assets/AssetRegistry.js';
import { setBucketLoad, setVehicleJoints } from '../assets/VehiclesAndMachines.js';
import { Bricks, SHAPES, textured } from './Bricks.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Y = V(0, 1, 0);
const { clamp, lerp, damp } = THREE.MathUtils;
const SECTION = 6; // vinç gövdesinin bir parçası, metre

export const RIGS = Object.freeze([
  { kind: 'rig', home: [-57, 34] }, { kind: 'rig', home: [57, 34] },
  { kind: 'excavator', home: [-57, 96] }, { kind: 'excavator', home: [57, 96] },
  { kind: 'pump', home: [-17, 60] }, { kind: 'pump', home: [17, 60] },
  { kind: 'crane', home: [-57, 0], over: 26 }, { kind: 'crane', home: [57, 0], over: 40 },
]);
export const RIG_NAMES = { rig: 'Fore kazık makinesi', excavator: 'Ekskavatör', pump: 'Beton pompası', crane: 'Kule vinç' };

const paint = (color, shape = 'box') => textured('steel_brushed', shape, color, { metalness: 0.25, roughness: 0.6, metalnessMap: null, roughnessMap: null });
export const PAD_HOOK = 5; // yük sahasında kancanın yanaşacağı yükseklik
export const LOAD_GAP = 3; // kanca ile yükün üstü arası
export const SCOOPS = 2; // bir kazı alanından çıkan kepçe
const DIG_REACH = 11;
const DUMP_NEAR = 5;
const DRILL = { down: 3.4, up: 2.6, heat: 2.7, cool: 1.1 }; // saniye
const TRACK = { speed: 7, turn: 0.95 };
const HOIST = { near: 7, far: 107 };
/** Ağa ve ekrana giden durum. */
const FIELDS = ['x', 'y', 'z', 'yaw', 'turn', 'depth', 'up', 'heat', 'jam', 'load', 'fill', 'hx', 'hy', 'hz', 'busy', 'slot', 'tx', 'ty', 'tz', 'tyaw'];
const ANGLES = new Set(['yaw', 'turn', 'tyaw']);
const EXACT = new Set(['up', 'jam', 'load', 'busy', 'slot']);
const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Örnekli çubuk ve kutular: her boyda aynı doku ölçüsü. */
class Frame {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.sets = new Map();
  }

  add(color, size, at, { turn = [0, 0, 0], shape = 'box' } = {}) {
    const key = `${color}:${shape}`;
    if (!this.sets.has(key)) this.sets.set(key, new Bricks(this.group, shape, paint(color, shape), { capacity: 32 }));
    const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ')).setPosition(...at);
    const set = this.sets.get(key);
    return { set, index: set.add(matrix, V(...size)) };
  }

  /** İki nokta arasında çubuk. */
  bar(color, a, b, thick) {
    const [from, to] = [V(...a), V(...b)];
    const way = to.clone().sub(from);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, way.clone().normalize()), 'YXZ');
    return this.add(color, [thick, way.length(), thick], from.add(to).multiplyScalar(0.5).toArray(), { turn: [e.x, e.y, e.z] });
  }
}

/** Her karede iki nokta arasına gerilen boru ya da halat. */
class Link {
  constructor(parent, color, thick, shape = 'cylinder') {
    this.mesh = new THREE.InstancedMesh(SHAPES[shape], paint(color, shape), 1);
    Object.assign(this.mesh, { frustumCulled: false, castShadow: true });
    this.thick = thick;
    parent.add(this.mesh);
  }

  set(a, b) {
    const way = b.clone().sub(a);
    const long = Math.max(0.05, way.length());
    const turn = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), way.divideScalar(long));
    this.mesh.setMatrixAt(0, new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), turn, V(long, this.thick, this.thick)));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Rig {
  constructor(index, scene) {
    const spec = RIGS[index];
    Object.assign(this, spec, { index, type: `giant_${spec.kind}`, id: `rig${index}` });
    this.position = V(spec.home[0], 0, spec.home[1]);
    this.asset = new THREE.Group();
    this.asset.position.copy(this.position);
    this.turning = new THREE.Group();
    this.loose = new THREE.Group(); // dünya koordinatında duranlar
    this.asset.add(this.turning);
    scene.add(this.asset, this.loose);
    this.spin = 0;
    this.reach = 20;
    this.busy = 0;
    this.seat = new THREE.Object3D();
    this.asset.userData.anchors = { driver_seat: this.seat };
    const [x, z] = spec.home;
    const side = Math.sign(x);
    /** load: vinçte iş sırası, ekskavatörde dolu kepçe; slot: üstünde çalışılan iş; t*: hafriyat kamyonu */
    this.s = { x, y: 0, z, yaw: 0, turn: 0, depth: 0, up: 0, heat: 0, jam: 0, load: -1, fill: 0, hx: x, hy: spec.over ? 30 : 6, hz: spec.over ? 40 : 44, busy: 0, slot: -1, tx: x - side * 11, ty: 0, tz: z + 4, tyaw: 0 };
    if (spec.kind === 'excavator') this.s.load = 0;
    this.goal = null;
    this.speed = V();
    this.armed = true;
    this.pressed = false;
    this.swing = { x: 0, z: 0, vx: 0, vz: 0 };
    this[`make_${spec.kind}`]();
  }

  /** Vincin yük aldığı yer. */
  get pad() {
    return V(this.home[0], 0, 62);
  }

  /** Aletin iş gören ucunun yerdeki izdüşümü. */
  get tip() {
    const { s, kind } = this;
    if (kind === 'rig') return V(s.x - Math.sin(s.yaw) * 5.2, s.y, s.z - Math.cos(s.yaw) * 5.2);
    if (kind === 'excavator') return V(s.x - Math.sin(s.turn) * DIG_REACH, s.y, s.z - Math.cos(s.turn) * DIG_REACH);
    return V(s.hx, s.hy, s.hz);
  }

  get atTruck() {
    const { tip, s } = this;
    return Math.hypot(tip.x - s.tx, tip.z - s.tz) < DUMP_NEAR;
  }

  make_excavator() {
    this.model = AssetRegistry.create('excavator');
    this.model.scale.setScalar(2.4);
    this.turning.add(this.model);
    // Kabin büyük, operatör gerçek boyda.
    this.model.userData.anchors.driver_seat.add(this.seat);
    this.seat.scale.setScalar(1 / 2.4);
    this.seat.position.y = 0.28;
    // Hafriyat kamyonu: mikserin şasisi, üstünde damper.
    this.truck = AssetRegistry.create('concrete_mixer', { color: 0xe8a320 });
    for (const name of ['mixer_drum', 'mixer_body', 'discharge_chute']) this.truck.userData.parts[name].visible = false;
    this.truck.scale.setScalar(1.35);
    this.loose.add(this.truck);
    const bed = new Frame(this.truck);
    for (const [size, at] of [[[2.4, 0.14, 4.6], [0, 1.25, 1.2]], [[0.12, 1.1, 4.6], [-1.2, 1.8, 1.2]], [[0.12, 1.1, 4.6], [1.2, 1.8, 1.2]], [[2.4, 1.4, 0.12], [0, 1.95, -1.1]], [[2.4, 0.95, 0.12], [0, 1.72, 3.5]]]) bed.add(0x8d9297, size, at);
    this.heap = new THREE.InstancedMesh(SHAPES.box, textured('soil', 'box'), 1);
    this.heap.frustumCulled = false;
    this.truck.add(this.heap);
  }

  make_rig() {
    this.model = AssetRegistry.create('excavator', { color: 0xc8402c });
    this.model.scale.setScalar(1.9);
    this.model.userData.parts.boom.visible = false;
    for (const name of ['boom_cylinder_left', 'boom_cylinder_right']) this.model.traverse((o) => { if (o.name.startsWith(name)) o.visible = false; });
    this.turning.add(this.model);
    this.model.userData.anchors.driver_seat.add(this.seat);
    this.seat.scale.setScalar(1 / 1.9);
    this.seat.position.y = 0.28;
    const mast = new Frame(this.turning);
    const z = -5.2;
    for (const x of [-0.42, 0.42]) for (const d of [-0.35, 0.35]) mast.bar(0xc8402c, [x, 0.3, z + 1.2 + d], [x, 19, z + 1.2 + d], 0.16);
    for (let i = 0; i < 12; i++) for (const x of [-0.42, 0.42]) mast.bar(0xc8402c, [x, 0.6 + i * 1.5, z + (i % 2 ? 0.85 : 1.55)], [x, 2.1 + i * 1.5, z + (i % 2 ? 1.55 : 0.85)], 0.09);
    mast.add(0x3a3d42, [1.5, 0.6, 2.6], [0, 19.2, z + 0.6]);
    mast.bar(0x3a3d42, [-0.5, 3, -1.4], [-0.4, 11, z + 1.6], 0.24);
    mast.bar(0x3a3d42, [0.5, 3, -1.4], [0.4, 11, z + 1.6], 0.24);
    // Burgu: mil ve sarmal kanat.
    this.auger = new THREE.Group();
    this.auger.position.z = z;
    this.turning.add(this.auger);
    const tool = new Frame(this.auger);
    tool.add(0x8a8f96, [15, 0.4, 0.4], [0, 7.5, 0], { turn: [0, 0, Math.PI / 2], shape: 'cylinder' });
    for (let i = 0; i < 46; i++) tool.add(0x6d5c4c, [0.62, 0.07, 0.62], [Math.cos(i * 0.7) * 0.4, 0.3 + i * 0.16, Math.sin(i * 0.7) * 0.4], { turn: [0, -i * 0.7, 0.25] });
    tool.add(0x3a3d42, [1.3, 1.2, 1.3], [0, 15.2, 0]);
  }

  make_pump() {
    this.model = AssetRegistry.create('concrete_pump', { color: 0xf0f0ec, accent: 0xc2402c });
    this.model.scale.setScalar(1.35);
    this.model.rotation.y = Math.PI; // haznesi çukura bakar
    this.turning.add(this.model);
    this.model.userData.anchors.driver_seat.add(this.seat);
    this.seat.scale.setScalar(1 / 1.35);
    this.mixer = AssetRegistry.create('concrete_mixer');
    this.mixer.scale.setScalar(1.2);
    this.mixer.position.set(Math.sign(this.home[0]) * 6, 0, 1);
    this.mixer.rotation.y = Math.PI;
    this.turning.add(this.mixer);
    // Yükselen hat, dağıtıcı kol ve hortum.
    this.pipes = [0.26, 0.26, 0.42, 0.34, 0.24].map((thick, i) => new Link(this.loose, i === 4 ? 0x26282b : 0xc2402c, thick));
    this.stream = new THREE.InstancedMesh(SHAPES.cylinder, textured('concrete_wet', 'cylinder'), 1);
    this.stream.frustumCulled = false;
    this.loose.add(this.stream);
  }

  make_crane() {
    const color = 0xf0ae22;
    this.mast = new Frame(this.asset);
    this.sections = 0;
    this.top = new THREE.Group();
    this.asset.add(this.top);
    const top = new Frame(this.top);
    const jib = 108;
    top.add(0x3a3d42, [2.9, 0.9, 2.9], [0, -0.6, 0]);
    for (const x of [-0.8, 0.8]) top.bar(color, [x, 1.5, 0], [x, 1.5, -jib], 0.2);
    top.bar(color, [0, 3.1, 0], [0, 3.1, -jib + 1], 0.24);
    for (let i = 0; i < jib / 2.5; i++) {
      const [z, next] = [-i * 2.5, -(i + 0.5) * 2.5];
      for (const x of [-0.8, 0.8]) {
        top.bar(color, [x, 1.5, z], [0, 3.1, next], 0.09);
        top.bar(color, [0, 3.1, next], [x, 1.5, z - 2.5], 0.09);
      }
      top.bar(color, [-0.8, 1.5, z], [0.8, 1.5, z], 0.09);
    }
    for (const x of [-0.8, 0.8]) {
      top.bar(color, [x, 1.5, 0], [x, 1.5, 24], 0.24);
      top.bar(color, [x, 0, -0.8], [0, 10, 0], 0.2);
      top.bar(color, [x, 0, 0.8], [0, 10, 0], 0.2);
    }
    top.add(0x8c8c86, [2.6, 3.4, 1.6], [0, 0.2, 20]);
    top.add(0x8c8c86, [2.6, 3.4, 1.6], [0, 0.2, 22]);
    top.add(0x3a3d42, [1.5, 1.3, 3], [0, 2.3, 15]);
    top.bar(0x3a3d42, [0, 10, 0], [0, 3.1, -62], 0.08);
    top.bar(0x3a3d42, [0, 10, 0], [0, 3.1, -30], 0.08);
    top.bar(0x3a3d42, [0, 10, 0], [0, 1.6, 22], 0.1);
    // Kabin: çatısı, tabanı ve direkleri; ön açık görüş.
    for (const [size, at] of [[[1.6, 0.1, 2], [2.1, 1.45, -0.6]], [[1.6, 0.12, 2], [2.1, -0.65, -0.6]], [[0.08, 2.1, 2], [1.32, 0.4, -0.6]], [[1.6, 2.1, 0.08], [2.1, 0.4, 0.38]], [[1.6, 0.6, 0.08], [2.1, -0.3, -1.58]]]) top.add(0xe8eae8, size, at);
    this.seat.position.set(2.1, 0.02, -0.3);
    this.top.add(this.seat);
    this.trolley = new Frame(this.top);
    this.trolley.add(0x3a3d42, [2, 0.5, 2], [0, 1.1, 0]);
    this.rope = new Link(this.loose, 0x26282b, 0.12);
    this.hook = new Frame(this.loose);
    this.hook.add(0xc2402c, [1, 1.3, 0.7], [0, 0, 0]);
    this.hook.add(0x3a3d42, [0.2, 0.9, 0.2], [0, -1, 0]);
    this.out = 30;
  }

  /** Vinç gövdesi: gereken parça kadar. */
  raise(high) {
    const n = Math.ceil(high / SECTION);
    while (this.sections < n) {
      const y = this.sections++ * SECTION;
      const w = 1.1;
      const corners = [[-w, -w], [w, -w], [w, w], [-w, w]];
      corners.forEach(([x, z], i) => {
        const [x2, z2] = corners[(i + 1) % 4];
        this.mast.bar(0xf0ae22, [x, y, z], [x, y + SECTION, z], 0.26);
        this.mast.bar(0xf0ae22, [x, y, z], [x2, y + SECTION / 2, z2], 0.11);
        this.mast.bar(0xf0ae22, [x2, y + SECTION / 2, z2], [x, y + SECTION, z], 0.11);
        this.mast.bar(0xf0ae22, [x, y + SECTION, z], [x2, y + SECTION, z2], 0.12);
      });
    }
    for (const set of this.mast.sets.values()) set.mesh.count = Math.min(set.count, n * 16);
  }

  get high() {
    return this.reach + (this.over ?? 0);
  }

  set visible(value) {
    this.asset.visible = this.loose.visible = value;
  }

  /* ---------------------------- kumanda (kurucu) --------------------------- */

  /** @param {{ input: object, yaw: number }|null} pilot koltuktaki oyuncu; game: WonderWorld */
  drive(dt, pilot, game) {
    const input = pilot?.input ?? {};
    const use = Boolean(input.use);
    this.pressed = use && !this.held; // yeni basış
    this.held = use;
    this.s.busy = 0;
    if (this.gone) return;
    this[`drive_${this.kind}`](dt, input, pilot, game, use);
    if (this.body) this.body.setNextKinematicTranslation({ x: this.s.x, y: this.s.y + 1.7, z: this.s.z });
    this.body?.setNextKinematicRotation(new THREE.Quaternion().setFromAxisAngle(Y, this.s.yaw));
  }

  /** Paletle yürüyüş: engele girmez, çukura iner. */
  crawl(dt, { f = 0, s: side = 0 }, game) {
    const { s } = this;
    s.yaw += side * TRACK.turn * dt;
    const ground = game.groundAt(s.x, s.z) ?? 0;
    const slope = Math.abs(ground - s.y) > 0.6 ? 0.4 : 1;
    const step = f * TRACK.speed * slope * dt;
    if (step) {
      const [x, z] = [s.x - Math.sin(s.yaw) * step, s.z - Math.cos(s.yaw) * step];
      const front = Math.sign(step) * 3;
      if (game.passable(x, z) && game.passable(x - Math.sin(s.yaw) * front, z - Math.cos(s.yaw) * front)) [s.x, s.z] = [x, z];
    }
    s.y += clamp(ground - s.y, -7 * dt, 7 * dt);
    this.rolling = f !== 0;
  }

  drive_rig(dt, input, pilot, game, use) {
    const { s } = this;
    if (s.depth <= 0) this.crawl(dt, input, game);
    if (!use) this.armed = true;
    const slot = s.depth > 0 ? game.plan.slots[s.slot] : game.pileAt(this);
    s.slot = slot && !slot.done ? slot.index : -1;
    if (s.slot < 0) { // iş yokken burgu toplanır
      s.depth = Math.max(0, s.depth - dt / DRILL.up);
      s.up = 0;
    }
    const turning = use && s.slot >= 0 && !s.jam && this.armed;
    s.heat = clamp(s.heat + (turning && !s.up ? dt / DRILL.heat : -dt * DRILL.cool), 0, 1);
    if (s.heat >= 1) s.jam = 1; // sıkıştı: bırakıp soğutmak gerekir
    else if (s.jam && !use && s.heat < 0.35) s.jam = 0;
    if (!turning) return;
    s.busy = 1;
    if (!s.up) {
      s.depth = Math.min(1, s.depth + dt / DRILL.down);
      if (s.depth < 1) return;
      s.up = 1;
      this.armed = false; // bırakıp yeniden basınca betonla çekilir
      return;
    }
    s.depth = Math.max(0, s.depth - dt / DRILL.up);
    if (s.depth > 0) return;
    s.up = 0;
    this.armed = false;
    game.emit({ e: 'done', i: s.slot });
  }

  drive_excavator(dt, input, pilot, game, use) {
    const { s } = this;
    this.crawl(dt, input, game);
    if (pilot) s.turn += clamp(angleTo(s.turn, pilot.yaw), -1.5 * dt, 1.5 * dt);
    this.follow(dt, game);
    const slot = s.load ? null : game.soilAt(this.tip);
    s.slot = slot?.index ?? -1;
    if (!use) this.armed = true;
    const able = this.armed && use && !this.rolling && (s.load ? this.atTruck : Boolean(slot));
    s.fill = able ? s.fill + dt / (s.load ? 0.8 : 1.5) : 0;
    if (!able) return;
    s.busy = 1;
    if (s.fill < 1) return;
    s.fill = 0;
    this.armed = false;
    s.load = s.load ? 0 : 1;
    if (slot) game.dig(slot, 1 / SCOOPS);
    else this.dumped = (this.dumped ?? 0) + 1;
  }

  /** Kamyon ekskavatörün yanına, kepçenin yetişeceği yere yanaşır. */
  follow(dt, game) {
    const { s } = this;
    const away = Math.hypot(s.tx - s.x, s.tz - s.z);
    if (!this.rolling && (away > DIG_REACH + 4 || away < DIG_REACH - 4) && !this.call) {
      const level = game.groundAt(s.x, s.z) ?? 0;
      const spots = [2.2, -2.2, Math.PI, 1.5, -1.5, 0.8, -0.8].map((turn) => V(s.x - Math.sin(s.turn + turn) * DIG_REACH, 0, s.z - Math.cos(s.turn + turn) * DIG_REACH)).filter(({ x, z }) => game.passable(x, z, 3));
      this.call = spots.find(({ x, z }) => Math.abs((game.groundAt(x, z) ?? 99) - level) < 1) ?? spots[0] ?? V(s.x + 8, 0, s.z + 8);
    }
    if (this.call) {
      const [dx, dz] = [this.call.x - s.tx, this.call.z - s.tz];
      const far = Math.hypot(dx, dz);
      const step = Math.min(far, 13 * dt);
      if (far < 0.05) this.call = null;
      else {
        s.tx += (dx / far) * step;
        s.tz += (dz / far) * step;
        if (far > 1) s.tyaw += angleTo(s.tyaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-dt * 5));
      }
    }
    s.ty += clamp((game.groundAt(s.tx, s.tz) ?? s.ty) - s.ty, -8 * dt, 8 * dt);
  }

  /** Kanca ve hortum ucu, oyuncunun baktığı yöne göre gider. */
  glide(dt, { f = 0, s: side = 0 }, pilot, pace, grip) {
    const wish = V(-side, 0, -f).applyAxisAngle(Y, pilot?.yaw ?? 0).multiplyScalar(pace);
    this.speed.lerp(wish, 1 - Math.exp(-dt * grip));
    this.s.hx += this.speed.x * dt;
    this.s.hz += this.speed.z * dt;
  }

  drive_pump(dt, input, pilot, game, use) {
    const { s } = this;
    if (!pilot) return;
    this.glide(dt, input, pilot, 17, 6);
    s.hx = clamp(s.hx, -52, 52);
    s.hz = clamp(s.hz, -52, 52);
    const slot = game.pourAt(s);
    s.slot = slot?.index ?? -1;
    s.hy += ((slot ?? game.nextPour())?.bounds.max.y - s.hy || 0) * (1 - Math.exp(-dt * 4));
    if (!use || !slot || Math.abs(slot.bounds.max.y - s.hy) > 4) return;
    s.busy = 1;
    game.pour(slot, s, dt);
  }

  drive_crane(dt, input, pilot, game) {
    const { s } = this;
    const { plan } = game;
    const load = s.load >= 0 ? plan.slots[s.load] : null;
    if (load?.done) s.load = -1;
    if (!pilot) { // boş vinç kancasını toplar
      if (load && !load.done) s.load = -1;
      s.hy += (this.high - 4 - s.hy) * (1 - Math.exp(-dt * 0.8));
      return;
    }
    this.glide(dt, input, pilot, 26, 2.6);
    const [dx, dz] = [s.hx - s.x, s.hz - s.z];
    const out = Math.max(0.01, Math.hypot(dx, dz));
    const kept = clamp(out, HOIST.near, HOIST.far);
    if (kept !== out) [s.hx, s.hz] = [s.x + (dx / out) * kept, s.z + (dz / out) * kept];
    const goal = this.craneGoal(game);
    s.slot = goal?.slot?.index ?? -1;
    // Hedef kota yaklaşınca kendiliğinden yavaşlar.
    let lift = clamp((input.b ?? 0) + (input.c ?? 0) + (input.brake ?? 0), -1, 1) * Math.max(14, this.high / 4);
    if (goal) {
      const gap = goal.at.y - s.hy;
      if (gap * lift > 0) lift = clamp(lift, -(3 + Math.abs(gap) * 1.6), 3 + Math.abs(gap) * 1.6);
    }
    s.hy = clamp(s.hy + lift * dt, -5, this.high - 2);
    s.busy = lift || this.speed.lengthSq() > 4 ? 1 : 0;
    if (!this.pressed || !goal || !this.reached(goal.at)) return;
    if (load) {
      s.load = -1;
      game.emit({ e: 'done', i: load.index });
    } else if (goal.slot?.kind === 'strip') game.emit({ e: 'done', i: goal.slot.index });
    else if (goal.slot) s.load = goal.slot.index;
  }

  /** Kancanın gideceği yer: yüksüzken yük sahası (ya da sökülecek kalıp), yüklüyken parçanın yeri. */
  craneGoal(game) {
    const { s } = this;
    if (s.load >= 0) {
      const slot = game.plan.slots[s.load];
      return { slot, at: slot.bounds.getCenter(V()).setY(slot.bounds.max.y + LOAD_GAP) };
    }
    const slot = game.nextLift(this);
    if (!slot) return null;
    if (slot.kind === 'strip') return { slot, at: slot.bounds.getCenter(V()).setY(slot.bounds.max.y + LOAD_GAP) };
    return { slot, at: this.pad.setY(PAD_HOOK) };
  }

  reached(at) {
    const { s } = this;
    return Math.hypot(at.x - s.hx, at.z - s.hz) < 3 && Math.abs(at.y - s.hy) < 2.6;
  }

  /** Kayıttan açılışta makineler park yerindedir. */
  sendHome() {
    const s = this.s;
    [s.x, s.z] = this.home;
    Object.assign(s, { y: 0, depth: 0, up: 0, heat: 0, jam: 0, slot: -1, busy: 0, load: this.over ? -1 : 0 });
    this.goal = null;
  }

  /* ---------------------------------- ağ ----------------------------------- */

  write() {
    return FIELDS.map((name) => Math.round(this.s[name] * 100) / 100);
  }

  read(list, initial) {
    if (!Array.isArray(list) || list.length !== FIELDS.length || !list.every(Number.isFinite)) return;
    this.goal = Object.fromEntries(FIELDS.map((name, i) => [name, list[i]]));
    if (initial) Object.assign(this.s, this.goal);
  }

  /** Konukta durum yumuşak izlenir. */
  approach(dt) {
    if (!this.goal) return;
    const blend = 1 - Math.exp(-dt * 14);
    for (const name of FIELDS) {
      const [now, to] = [this.s[name], this.goal[name]];
      this.s[name] = EXACT.has(name) ? to : now + (ANGLES.has(name) ? angleTo(now, to) : to - now) * blend;
    }
    this.body?.setTranslation({ x: this.s.x, y: this.s.y + 1.7, z: this.s.z }, false);
    this.body?.setRotation(new THREE.Quaternion().setFromAxisAngle(Y, this.s.yaw), false);
  }

  /* --------------------------------- çizim --------------------------------- */

  draw(dt, reach) {
    const { s } = this;
    this.position.set(s.x, s.y, s.z);
    this.asset.position.copy(this.position);
    this.busy = damp(this.busy, s.busy, 8, dt);
    this.spin += dt * this.busy;
    this[`draw_${this.kind}`](dt, reach);
  }

  draw_excavator(dt) {
    const { s } = this;
    this.turning.rotation.y = s.yaw;
    // Kazarken dalıp çeker, boşaltırken kolu açar.
    const dip = s.load ? 0 : Math.sin(Math.min(1, s.fill) * Math.PI);
    const curl = s.load ? 1 - Math.min(1, s.fill) : Math.min(1, s.fill);
    this.curl = damp(this.curl ?? 0, curl, 10, dt);
    this.dip = damp(this.dip ?? 0, dip, 10, dt);
    setVehicleJoints(this.model, { swing: s.turn - s.yaw, boom: lerp(s.load ? 0.5 : 0.2, -0.35, this.dip), arm: lerp(-1.1, -1.9, this.curl), bucket: lerp(-0.2, -1.9, this.curl) });
    setBucketLoad(this.model, s.load ? 1 : s.fill > 0.5 ? s.fill : 0.02);
    this.truck.position.set(s.tx, s.ty, s.tz);
    this.truck.rotation.y = s.tyaw;
    // Kasa dört kepçede dolar, sonra boşaltılmış sayılır.
    if (this.was === 1 && !s.load) this.heaps = ((this.heaps ?? 0) % 4) + 1;
    this.was = s.load;
    this.heapUp = damp(this.heapUp ?? 0, (this.heaps ?? 0) / 4, 4, dt);
    this.heap.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 1.32 + this.heapUp * 0.55, 1.2).scale(V(2.25, 0.02 + this.heapUp * 1.1, 4.4)));
    this.heap.instanceMatrix.needsUpdate = true;
  }

  draw_rig() {
    this.turning.rotation.y = this.s.yaw;
    this.auger.position.y = 1.2 - this.s.depth * 8;
    this.auger.rotation.y = this.spin * (this.s.up ? -4 : 7) + (this.s.jam ? Math.sin(this.spin * 60) * 0.05 : 0);
  }

  draw_pump() {
    const { s } = this;
    const { x } = this.position;
    const foot = V(x, 2.2, this.position.z - 6);
    const side = Math.sign(x) * 50.5;
    const aim = V(s.hx, s.hy, s.hz);
    const mast = V(side, Math.max(8, aim.y + 9), 50.5);
    const end = V(aim.x, aim.y + 5, aim.z);
    const elbow = mast.clone().lerp(end, 0.45).setY(mast.y + 7);
    [[foot, V(side, 0.5, 50.5)], [V(side, 0.5, 50.5), mast], [mast, elbow], [elbow, end], [end, V(aim.x, aim.y + 1.6, aim.z)]].forEach(([a, b], i) => this.pipes[i].set(a, b));
    this.stream.visible = this.busy > 0.4;
    this.stream.setMatrixAt(0, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(aim.x, aim.y + 0.6, aim.z).scale(V(2.2, 0.3, 0.3)));
    this.stream.instanceMatrix.needsUpdate = true;
  }

  draw_crane(dt, reach) {
    const { s, swing } = this;
    this.reach = damp(this.reach, Math.max(0, reach), 1.5, dt);
    this.raise(this.high);
    this.top.position.y = this.high;
    const [dx, dz] = [s.hx - s.x, s.hz - s.z];
    const yaw = Math.atan2(-dx, -dz);
    this.top.rotation.y = yaw;
    this.trolley.group.position.z = -Math.hypot(dx, dz);
    // Yük hızlanıp yavaşladıkça salınır.
    const last = this.lastHook ?? { x: s.hx, z: s.hz, vx: 0, vz: 0 };
    if (dt > 0.001) {
      const [vx, vz] = [(s.hx - last.x) / dt, (s.hz - last.z) / dt];
      const [ax, az] = [clamp((vx - last.vx) / dt, -40, 40), clamp((vz - last.vz) / dt, -40, 40)];
      swing.vx += (-ax * 0.35 - swing.x * 5 - swing.vx * 1.4) * Math.min(dt, 0.05);
      swing.vz += (-az * 0.35 - swing.z * 5 - swing.vz * 1.4) * Math.min(dt, 0.05);
      swing.x = clamp(swing.x + swing.vx * Math.min(dt, 0.05), -2.5, 2.5);
      swing.z = clamp(swing.z + swing.vz * Math.min(dt, 0.05), -2.5, 2.5);
      this.lastHook = { x: s.hx, z: s.hz, vx, vz };
    }
    const hang = V(s.hx, this.high + 1, s.hz);
    this.hookAt = V(s.hx + swing.x, Math.min(this.high - 2, s.hy), s.hz + swing.z);
    this.rope.set(hang, this.hookAt);
    this.hook.group.position.copy(this.hookAt);
  }
}
