/**
 * Klasik mod: seçilen binanın şeması. Her yuva sıradaki bir iştir: malzeme koymak, kazmak,
 * beton dökmek, çivi çakmak, harç sürmek ya da kalıp sökmek. Bakılan yuvaya iş kendiliğinden
 * oturur. Konan malzemeler oyundaki nesnelerin `slot` alanından, öteki işler buradan bilinir.
 */
import * as THREE from 'three';
import { applyBoxUV, getMaterial, getTileMeters } from '../assets/ProceduralTextures.js';
import { TOOL_NAMES, buildStages, buildingOf } from './Buildings.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SITE = Object.freeze({ position: V(-5.9, 0, -2.2), quaternion: new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2) });
/** Işın yuvaya bu kadar yakın geçerse iş oturur. */
const SNAP = 0.3;
export const PLAN_REACH = 9;
/** Dökülen beton kalıp sökülecek kadar bu sürede sertleşir (oyun hızında). */
const CURE_SECONDS = 8;
const DIG_STROKES = 3;
const COLORS = Object.freeze({ put: 0x4db8ff, dig: 0xffa03a, pour: 0xb9c4cc, nail: 0xffe14a, mortar: 0xf2f2f2, strip: 0xff6a4d });

export class Blueprint {
  constructor(game, id) {
    this.game = game;
    this.building = buildingOf(id);
    this.stages = buildStages(this.building);
    this.slots = this.stages.flatMap((stage, level) => stage.slots.map((slot) => Object.assign(slot, { level })));
    this.slots.forEach((slot, index) => {
      Object.assign(slot, { index, object: null, done: false, amount: 0 });
      slot.position.applyQuaternion(SITE.quaternion).add(SITE.position);
      slot.quaternion.premultiply(SITE.quaternion);
      slot.parts?.forEach((part) => part.position.applyQuaternion(SITE.quaternion).add(SITE.position));
      slot.matrix = new THREE.Matrix4().compose(slot.position, slot.quaternion, slot.size);
      slot.inverse = new THREE.Matrix4().compose(slot.position, slot.quaternion, V(1, 1, 1)).invert();
      slot.box = new THREE.Box3(V(-0.5, -0.5, -0.5), V(0.5, 0.5, 0.5)).applyMatrix4(slot.matrix);
      slot.radius = slot.size.length() / 2;
    });
    this.stages.forEach(({ slots }) => this.stack(slots));
    this.level = 0;
    this.cured = -Infinity;
    this.solids = new Set();
    this.readyList = null;
    this.dirty = true;
    this.shownLevel = -1;
    this.wait = 0;
    this.build();
  }

  /** Havada parça olmasın: aynı aşamada altındaki iş önce biter. */
  stack(slots) {
    const tops = new Map();
    const key = (y) => Math.round(y * 100);
    const solid = slots.filter(({ kind }) => kind === 'put' || kind === 'mortar');
    for (const slot of solid) {
      const k = key(slot.box.max.y);
      if (!tops.has(k)) tops.set(k, []);
      tops.get(k).push(slot);
    }
    for (const slot of solid) {
      const k = key(slot.box.min.y);
      for (const other of [k - 1, k, k + 1].flatMap((n) => tops.get(n) ?? [])) {
        const [a, b] = [slot.box, other.box];
        if (other !== slot && !slot.needs.includes(other) && Math.abs(b.max.y - a.min.y) < 0.004 && b.min.x < a.max.x - 0.01 && b.max.x > a.min.x + 0.01 && b.min.z < a.max.z - 0.01 && b.max.z > a.min.z + 0.01) slot.needs.push(other);
      }
    }
  }

  build() {
    this.root = new THREE.Group();
    this.root.name = 'plan';
    this.game.scene.add(this.root);
    const cube = new THREE.BoxGeometry(1, 1, 1);
    const most = Math.max(...this.stages.map(({ slots }) => slots.length)) * 5;
    const instanced = (geometry, material, count) => {
      const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.root.add(mesh);
      return mesh;
    };
    this.fill = instanced(cube, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.24, depthWrite: false }), most);
    // Çivi yeri küçüktür: önünde kalıp olsa da görünsün.
    this.marks = instanced(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: COLORS.nail, transparent: true, opacity: 0.85, depthTest: false }), most);
    this.edges = new THREE.EdgesGeometry(cube).attributes.position;
    const lines = (opacity) => {
      const mesh = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xd8f0ff, transparent: true, opacity, depthWrite: false }));
      mesh.frustumCulled = false;
      this.root.add(mesh);
      return mesh;
    };
    this.wire = lines(0.7);
    this.later = lines(0.13);
    const count = (kind) => this.slots.filter((slot) => slot.kind === kind).length;
    this.nails = instanced(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 7), getMaterial('steel_raw'), count('nail'));
    this.mortar = instanced(cube, getMaterial('mortar'), count('mortar'));
    this.mortar.receiveShadow = true;
    this.wet = getMaterial('concrete_dry').clone();
    this.wet.color.multiplyScalar(0.55);
    this.wet.roughness = 0.4;
  }

  /* ------------------------------- durum ------------------------------- */

  /** Şu anki aşama; bina bittiyse null. */
  get stage() {
    return this.stages[this.level] ?? null;
  }

  finished = (slot) => slot.done || slot.object !== null;

  touch() {
    this.readyList = null;
    this.dirty = true;
  }

  advance() {
    const level = this.stages.findIndex(({ slots }) => slots.some((slot) => !this.finished(slot)));
    this.level = level < 0 ? this.stages.length : level;
    this.touch();
  }

  occupy(index, object) {
    const slot = this.slots[index];
    if (!slot) return;
    slot.object = object;
    if (!this.loading) this.advance();
  }

  free(object) {
    const slot = this.slots[object.slot];
    if (slot?.object !== object) return;
    slot.object = null;
    this.advance();
  }

  get curing() {
    return this.game.time < this.cured;
  }

  open(slot) {
    return slot.level === this.level && !this.finished(slot) && (slot.kind !== 'strip' || !this.curing) && slot.needs.every(this.finished);
  }

  /** Şimdi yapılabilecek işler. */
  get ready() {
    if (this.wasCuring !== this.curing) {
      this.wasCuring = this.curing;
      this.touch();
    }
    return (this.readyList ??= (this.stage?.slots ?? []).filter((slot) => this.open(slot)));
  }

  /** İstek geçerliyse yuva, değilse null (kurucu denetler). */
  claim(index, kind) {
    const slot = this.slots[index];
    return slot && kind(slot) && this.open(slot) ? slot : null;
  }

  /** Sökülmesi beklenen kalıp parçasıysa söküm yuvası. */
  stripOf(object) {
    if (object.slot === undefined || this.stage?.slots[0].kind !== 'strip') return null;
    return this.stage.slots.find((slot) => slot.target.object === object && this.open(slot)) ?? null;
  }

  /** Sıradaki işin aleti ya da malzemesi; beklenecekse null. */
  need() {
    const count = new Map();
    for (const { type } of this.ready) count.set(type, (count.get(type) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  has = (type) => this.ready.some((slot) => slot.type === type);

  /** Bakılan ışına en yakın, eldekiyle yapılabilecek iş. */
  find(type, origin, direction, limit) {
    let best = null;
    let least = Infinity;
    const [from, step, point] = [V(), V(), V()];
    const reach = Math.min(PLAN_REACH, limit);
    for (const slot of this.ready) {
      if (slot.type !== type) continue;
      point.copy(slot.position).sub(origin);
      const along = THREE.MathUtils.clamp(point.dot(direction), 0, reach);
      if (point.addScaledVector(direction, -along).length() > slot.radius + SNAP) continue;
      from.copy(origin).applyMatrix4(slot.inverse);
      step.copy(direction).transformDirection(slot.inverse);
      const { x, y, z } = slot.size;
      for (let t = Math.max(0, along - slot.radius - SNAP); t <= Math.min(reach, along + slot.radius + SNAP); t += 0.05) {
        point.copy(from).addScaledVector(step, t);
        const away = Math.hypot(Math.max(0, Math.abs(point.x) - x / 2), Math.max(0, Math.abs(point.y) - y / 2), Math.max(0, Math.abs(point.z) - z / 2));
        const score = away + t * 0.03;
        if (away > SNAP || score >= least) continue;
        least = score;
        best = slot;
      }
    }
    return best;
  }

  /** Düşen betonun girdiği kalıp. */
  under(point) {
    return this.ready.find((slot) => slot.kind === 'pour' && slot.parts.some(({ position, size }) => Math.abs(point.x - position.x) < size.z / 2 && Math.abs(point.z - position.z) < size.x / 2 && point.y > position.y - size.y / 2 - 0.2 && point.y < position.y + size.y / 2 + 0.3)) ?? null;
  }

  /** Dolum hızı (oran/s): küçük kolon iki, büyük tabla on beş saniye. */
  static pace = ({ parts }) => 1 / THREE.MathUtils.clamp(parts.reduce((sum, { size }) => sum + size.x * size.y * size.z, 0) * 5, 1.8, 15);

  /* ------------------------------- işler ------------------------------- */

  /** Kurucudan gelen iş sonucu; bütün oyuncularda uygulanır. amount: 0..1 */
  work(index, amount) {
    const slot = this.slots[index];
    if (!slot || slot.done) return;
    slot.amount = amount;
    if (slot.kind === 'pour') this.showPour(slot);
    if (amount < 1) return;
    slot.done = true;
    if (slot.target) slot.target.done = true;
    if (slot.kind === 'pour') {
      this.harden(slot);
      if (!this.loading) this.cured = this.game.time + CURE_SECONDS;
    }
    if (!this.loading) this.advance();
  }

  /** Bir kürek darbesinden sonraki kazı oranı. */
  static dug = (slot) => Math.min(1, Math.round((slot.amount + 1 / DIG_STROKES) * 100) / 100 + 0.004);

  /** Kalıpta yükselen beton. */
  showPour(slot) {
    const level = Math.min(1, slot.amount);
    for (const part of slot.parts) {
      if (!part.mesh) {
        const { x, y, z } = part.size;
        const geometry = applyBoxUV(new THREE.BoxGeometry(x, y, z), getTileMeters('concrete_dry'));
        part.mesh = new THREE.Mesh(geometry, this.wet);
        part.mesh.quaternion.copy(SITE.quaternion);
        part.mesh.castShadow = part.mesh.receiveShadow = true;
        this.root.add(part.mesh);
      }
      part.mesh.scale.y = Math.max(0.01, level);
      part.mesh.position.copy(part.position).setY(part.position.y - (part.size.y * (1 - part.mesh.scale.y)) / 2);
    }
  }

  harden(slot) {
    const { RAPIER, world, anchorBody } = this.game;
    this.showPour(slot);
    slot.hardAt = this.loading ? -Infinity : this.game.time + CURE_SECONDS;
    for (const { position, size } of slot.parts) {
      const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(position.x, position.y, position.z).setRotation(SITE.quaternion).setFriction(0.9), anchorBody);
      this.solids.add(collider.handle);
    }
  }

  /** Ayaklar yeni dökülmüş betonun içindeyse çıkılacak kot, değilse null. */
  lift({ x, y, z }) {
    let top = null;
    for (const slot of this.slots) {
      if (slot.kind !== 'pour' || !slot.done) continue;
      for (const { position, size } of slot.parts) {
        const high = position.y + size.y / 2;
        if (Math.abs(x - position.x) < size.z / 2 + 0.2 && Math.abs(z - position.z) < size.x / 2 + 0.2 && y < high - 0.005 && y > high - size.y - 0.1 && size.y < 0.5) top = Math.max(top ?? -Infinity, high);
      }
    }
    return top;
  }

  /* ------------------------------- kayıt ------------------------------- */

  serialize() {
    return {
      building: this.building.id,
      done: this.slots.filter((slot) => slot.done && slot.kind !== 'put').map(({ index }) => index),
      part: this.slots.filter((slot) => !slot.done && slot.amount > 0).map(({ index, amount }) => [index, Math.round(amount * 100) / 100]),
    };
  }

  /** Nesneler yüklendikten sonra. */
  load(state) {
    for (const index of state?.done ?? []) this.work(index, 1);
    for (const [index, amount] of state?.part ?? []) this.work(index, Math.min(0.99, amount));
    this.loading = false;
    this.advance();
  }

  /* ------------------------------- görsel ------------------------------ */

  /** Göstergedeki yazı. */
  text() {
    const { stage } = this;
    if (!stage) return `${this.building.name} bitti! Eline sağlık.`;
    const done = stage.slots.filter(this.finished).length;
    const need = this.need();
    const next = need ? TOOL_NAMES[need] : this.curing ? 'beton sertleşiyor…' : '';
    const verb = need === 'hammer' && stage.slots[0].kind === 'strip' ? 'çekiçle sök' : next;
    return `${this.level + 1}/${this.stages.length} ${stage.title}: ${verb} ${done}/${stage.slots.length}`;
  }

  refresh(dt) {
    this.wait -= dt;
    const { ready } = this;
    for (const slot of this.slots) {
      if (slot.hardAt === undefined || slot.hardAt > this.game.time) continue;
      slot.hardAt = undefined;
      slot.parts.forEach(({ mesh }) => { mesh.material = getMaterial('concrete_dry'); });
    }
    if (!this.dirty || this.wait > 0) return;
    this.dirty = false;
    this.wait = 0.1;
    const color = new THREE.Color();
    const matrix = new THREE.Matrix4();
    let [n, m] = [0, 0];
    for (const slot of ready) {
      if (slot.kind === 'nail') this.marks.setMatrixAt(m++, slot.matrix);
      else if (slot.parts) {
        for (const { position, size } of slot.parts) {
          this.fill.setColorAt(n, color.set(COLORS.pour));
          this.fill.setMatrixAt(n++, matrix.compose(position, SITE.quaternion, size));
        }
      } else {
        this.fill.setColorAt(n, color.set(COLORS[slot.kind]));
        this.fill.setMatrixAt(n++, slot.matrix);
      }
    }
    this.commit(this.fill, n);
    this.commit(this.marks, m);
    this.draw(this.wire, ready.filter(({ kind }) => kind !== 'nail'));
    let [nails, mortar] = [0, 0];
    for (const slot of this.slots) {
      if (!slot.done) continue;
      if (slot.kind === 'nail' && slot.of.object) this.nails.setMatrixAt(nails++, matrix.compose(slot.position, slot.of.quaternion, V(1, 1, 1)));
      if (slot.kind === 'mortar') this.mortar.setMatrixAt(mortar++, slot.matrix);
    }
    this.commit(this.nails, nails);
    this.commit(this.mortar, mortar);
    if (this.shownLevel === this.level) return;
    this.shownLevel = this.level;
    this.draw(this.later, this.slots.filter((slot) => slot.level > this.level && !slot.temp && (slot.kind === 'put' || slot.kind === 'pour')));
  }

  commit(mesh, count) {
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  draw(lines, slots) {
    const { edges } = this;
    const data = new Float32Array(slots.length * edges.count * 3);
    const point = V();
    slots.forEach((slot, i) => {
      for (let k = 0; k < edges.count; k++) point.fromBufferAttribute(edges, k).applyMatrix4(slot.matrix).toArray(data, (i * edges.count + k) * 3);
    });
    lines.geometry.dispose();
    lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(data, 3));
    lines.visible = slots.length > 0;
  }
}
