/** Gökdelen şantiyesinin iş makineleri: fore kazık, dev ekskavatör, pompa ve bina ile yükselen kule vinç. */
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
  { kind: 'excavator', home: [-58, 56] }, { kind: 'excavator', home: [58, 56] },
  { kind: 'pump', home: [-17, 60] }, { kind: 'pump', home: [17, 60] },
  { kind: 'crane', home: [-57, 0], over: 14 }, { kind: 'crane', home: [57, 0], over: 26 },
]);
export const RIG_NAMES = { rig: 'Fore kazık makinesi', excavator: 'Ekskavatör', pump: 'Beton pompası', crane: 'Kule vinç' };

const paint = (color, shape = 'box') => textured('steel_brushed', shape, color, { metalness: 0.25, roughness: 0.6, metalnessMap: null, roughnessMap: null });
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
    this.goal = this.position.clone();
    this.asset = new THREE.Group();
    this.asset.position.copy(this.position);
    this.turning = new THREE.Group();
    this.loose = new THREE.Group(); // dünya koordinatında duranlar
    this.asset.add(this.turning);
    scene.add(this.asset, this.loose);
    this.aim = V(this.position.x, 3, this.position.z - 8);
    this.yaw = 0;
    this.spin = 0;
    this.reach = 20;
    this.busy = 0;
    this.seat = new THREE.Object3D();
    this.asset.userData.anchors = { driver_seat: this.seat };
    this[`make_${spec.kind}`]();
  }

  get home2() {
    return V(this.home[0], 0, this.home[1]);
  }

  /** Oyuncunun yanında durup bineceği yer. */
  get door() {
    return this.position.clone().add(V(Math.sign(-this.home[0] || 1) * (this.over ? 2.6 : 4.4), 0, 0));
  }

  make_excavator() {
    this.model = AssetRegistry.create('excavator');
    this.model.scale.setScalar(2.4);
    this.turning.add(this.model);
    // Kabin büyük, operatör gerçek boyda.
    this.model.userData.anchors.driver_seat.add(this.seat);
    this.seat.scale.setScalar(1 / 2.4);
    this.seat.position.y = 0.28;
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
    const jib = 100;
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

  /**
   * @param {{ target: THREE.Vector3|null, park: THREE.Vector3|null, reach: number, amount: number, working: boolean }} job
   */
  update(dt, { target, park, reach, amount, working }) {
    const goal = park ?? this.home2;
    this.position.set(damp(this.position.x, goal.x, 4, dt), damp(this.position.y, goal.y, 4, dt), damp(this.position.z, goal.z, 4, dt));
    this.asset.position.copy(this.position);
    const rest = this.kind === 'pump' ? V(this.position.x, 6, 44) : null;
    const wanted = target ?? rest;
    if (wanted) this.aim.lerp(wanted, 1 - Math.exp(-dt * 4));
    const [dx, dz] = [this.aim.x - this.position.x, this.aim.z - this.position.z];
    const flat = Math.hypot(dx, dz);
    if (flat > 0.5) this.yaw += angleTo(this.yaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-dt * 4));
    this.busy = damp(this.busy, working ? 1 : 0, 8, dt);
    this.spin += dt * this.busy;
    this[`move_${this.kind}`](dt, { flat, reach, amount: working ? amount : 0 });
  }

  move_excavator(dt, { flat, amount }) {
    this.turning.rotation.y = this.yaw;
    // Dal, çek, kaldır; her kazıda üç kepçe.
    const t = amount > 0 ? (amount * 3) % 1 : 0;
    const dip = Math.sin(t * Math.PI) * this.busy;
    setVehicleJoints(this.model, { boom: lerp(0.45, -0.35, dip), arm: lerp(-1.1, -1.9, t * this.busy), bucket: lerp(-0.2, -1.9, t * this.busy) });
    setBucketLoad(this.model, t > 0.5 ? 1 : 0.02);
  }

  move_rig(dt, { amount }) {
    this.turning.rotation.y = this.yaw;
    this.auger.position.y = 1.2 - Math.sin(Math.min(1, amount) * Math.PI) * 7 * this.busy;
    this.auger.rotation.y = this.spin * 7;
  }

  move_pump() {
    const { x } = this.position;
    const foot = V(x, 2.2, this.position.z - 6);
    const side = Math.sign(x) * 50.5;
    const { aim } = this;
    const mast = V(side, Math.max(8, aim.y + 9), 50.5);
    const end = V(aim.x, aim.y + 5, aim.z);
    const elbow = mast.clone().lerp(end, 0.45).setY(mast.y + 7);
    [[foot, V(side, 0.5, 50.5)], [V(side, 0.5, 50.5), mast], [mast, elbow], [elbow, end], [end, V(aim.x, aim.y + 1.6, aim.z)]].forEach(([a, b], i) => this.pipes[i].set(a, b));
    this.stream.visible = this.busy > 0.4;
    this.stream.setMatrixAt(0, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(aim.x, aim.y + 0.6, aim.z).scale(V(2.2, 0.3, 0.3)));
    this.stream.instanceMatrix.needsUpdate = true;
    if (this.mixer.userData.parts.drum) this.mixer.userData.parts.drum.rotation.z += 0.01 + this.busy * 0.03;
  }

  move_crane(dt, { flat, reach, amount }) {
    this.reach = damp(this.reach, Math.max(0, reach), 1.5, dt);
    this.raise(this.high);
    this.top.position.y = this.high;
    this.top.rotation.y = this.yaw;
    this.out = damp(this.out, clamp(flat, 6, 98), 4, dt);
    this.trolley.group.position.z = -this.out;
    const hang = this.position.clone().add(V(-Math.sin(this.yaw) * this.out, this.high + 1, -Math.cos(this.yaw) * this.out));
    const low = hang.clone().setY(Math.min(hang.y - 3, this.aim.y + 3 + drop(amount) * this.busy));
    this.rope.set(hang, low);
    this.hook.group.position.copy(low);
  }
}

/** Vinçle inen parçanın yerinden yüksekliği. */
export const drop = (amount) => (1 - clamp(amount, 0, 1)) ** 2 * 9;
