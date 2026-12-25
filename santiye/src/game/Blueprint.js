/**
 * Klasik mod: arsadaki küçük evin şeması. Her yuva bir malzemenin türünü, boyunu ve
 * duruşunu taşır; eldeki malzeme bakılan yuvaya oturur ve orada sabit kalır.
 * Dolu yuvalar oyundaki nesnelerin `slot` alanından bilinir, ayrıca kaydedilmez.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const SITE = Object.freeze({ position: V(-6.6, 0, -5.5), quaternion: Q(0, Math.PI / 2, 0) });
const QUARTER = Math.PI / 2;
/** Dış ölçülerin yarısı (duvar yüzü) ve çatı eğimi. */
const X = 1.7;
const Z = 1.28;
const SLOPE = THREE.MathUtils.degToRad(25);
/** Işın yuvaya bu kadar yakın geçerse malzeme oturur. */
const SNAP = 0.3;
const RANGE = 5;
const COLORS = Object.freeze({ ready: 0x4db8ff, wire: 0xd8f0ff, later: 0x86b4d6 });

function buildStages() {
  const stages = [];
  let slots;
  const stage = (title, name) => stages.push({ title, name, slots: (slots = []) });
  const add = (type, options, size, position, quaternion = Q()) => slots.push({ type, options, size: V(...size), position: V(...position), quaternion });
  const steel = (length, position, turn = 0) => add('steel_ibeam', { length }, [length, 0.16, 0.082], position, Q(0, turn, 0));
  const wood = (length, position, quaternion) => add('wood_beam', { length }, [length, 0.15, 0.1], position, quaternion);
  const block = (length, position, turn = 0) => add('aac_block', length === 0.4 ? {} : { length }, [length, 0.2, 0.08], position, Q(0, turn, 0));
  const panel = (height, position, quaternion) => add('bordex_panel', height === 2.4 ? {} : { height }, [1.2, height, 0.0125], position, quaternion);

  stage('Temel', 'çelik bar');
  for (const s of [1, -1]) {
    steel(2 * X, [0, 0.08, s * (Z - 0.041)]);
    steel(2 * (Z - 0.082), [s * (X - 0.041), 0.08, 0], QUARTER);
  }

  stage('Direkler', 'ahşap kiriş');
  const upright = Q(0, QUARTER, 0).multiply(Q(0, 0, QUARTER));
  for (const s of [1, -1]) {
    for (const side of [-1, 1]) {
      wood(2.4, [side * 1.57, 1.2, s * 1.125], upright);
      wood(2.24, [side * 0.45, 1.28, s * 1.205], upright);
    }
  }

  stage('Duvar', 'gaz beton');
  for (let course = 0; course < 3; course++) {
    const y = 0.26 + course * 0.2;
    const shifted = course % 2 === 1;
    // Şaşırtmalı örgü: tek sıralar yarım blokla başlar ve biter.
    const run = (from, to, place) => {
      let at = from;
      while (at < to - 0.01) {
        const length = shifted && (at === from || to - at < 0.3) ? 0.2 : 0.4;
        place(length, at + length / 2, y);
        at += length;
      }
    };
    for (const s of [1, -1]) {
      run(0.5, X, (length, x) => block(length, [x, y, s * 1.24]));
      run(-X, -0.5, (length, x) => block(length, [x, y, s * 1.24]));
      run(-1.2, 1.2, (length, z) => block(length, [s * 1.66, y, z], QUARTER));
    }
    run(-0.4, 0.4, (length, x) => block(length, [x, y, -1.24])); // pencere altı
  }

  stage('Üst kirişler', 'ahşap kiriş');
  for (const s of [1, -1]) {
    wood(2 * X, [0, 2.475, s * 1.2], Q());
    wood(2.3, [s * 1.57, 2.475, 0], Q(0, QUARTER, 0));
  }
  const centre = 2.55 + 1.2 * Math.tan(SLOPE) + 0.075 / Math.cos(SLOPE);
  const ridge = centre - 0.02;
  for (const s of [1, -1]) wood(ridge - 0.075 - 2.55, [s * 1.57, (ridge - 0.075 + 2.55) / 2, 0], upright);
  wood(2 * X, [0, ridge, 0], Q());

  stage('Dış cephe', 'bordex');
  const skin = 0.0073;
  for (const s of [1, -1]) {
    for (const side of [-1, 1]) {
      panel(2.4, [side * 1.1, 1.2, s * (Z + skin)], Q());
      panel(2.4, [s * (X + skin), 1.2, side * 0.6], Q(0, QUARTER, 0));
    }
  }

  stage('Çatı iskeleti', 'ahşap kiriş');
  const [cos, sin] = [Math.cos(SLOPE), Math.sin(SLOPE)];
  for (const s of [1, -1]) {
    for (const x of [-1.57, -0.55, 0.55, 1.57]) wood(1.6, [x, centre - 0.775 * Math.tan(SLOPE), s * 0.775], Q(s * SLOPE, 0, 0).multiply(Q(0, -s * QUARTER, 0)));
  }

  stage('Çatı kaplama', 'bordex');
  const lift = 0.0825;
  const along = 0.85 - lift * Math.tan(SLOPE);
  for (const s of [1, -1]) {
    for (const x of [-1.2, 0, 1.2]) panel(1.7, [x, centre - along * sin + lift * cos, s * (along * cos + lift * sin)], Q(s * (QUARTER + SLOPE), 0, 0));
  }

  stage('Kapı önü', 'tuğla');
  for (let row = 0; row < 2; row++) for (let i = 0; i < 4; i++) add('brick', {}, [0.24, 0.071, 0.115], [-0.363 + i * 0.242, 0.037, 1.38 + row * 0.117]);
  return stages;
}

export class Blueprint {
  constructor(game) {
    this.game = game;
    this.stages = buildStages();
    this.slots = this.stages.flatMap((stage, level) => stage.slots.map((slot) => Object.assign(slot, { level })));
    const box = new THREE.Box3();
    this.slots.forEach((slot, index) => {
      slot.index = index;
      slot.position.applyQuaternion(SITE.quaternion).add(SITE.position);
      slot.quaternion.premultiply(SITE.quaternion);
      slot.matrix = new THREE.Matrix4().compose(slot.position, slot.quaternion, slot.size);
      slot.inverse = new THREE.Matrix4().compose(slot.position, slot.quaternion, V(1, 1, 1)).invert();
      slot.box = box.setFromCenterAndSize(V(), V(1, 1, 1)).applyMatrix4(slot.matrix).clone();
      slot.object = null;
    });
    // Havada parça olmasın: aynı aşamada altındaki yuva önce dolar.
    for (const slot of this.slots) {
      slot.needs = this.stages[slot.level].slots.filter((other) => other !== slot && Math.abs(other.box.max.y - slot.box.min.y) < 0.02 && other.box.min.x < slot.box.max.x - 0.01 && other.box.max.x > slot.box.min.x + 0.01 && other.box.min.z < slot.box.max.z - 0.01 && other.box.max.z > slot.box.min.z + 0.01);
    }
    this.level = 0;
    this.dirty = true;
    this.root = new THREE.Group();
    this.root.name = 'plan';
    game.scene.add(this.root);
    const fill = new THREE.MeshBasicMaterial({ color: COLORS.ready, transparent: true, opacity: 0.2, depthWrite: false });
    this.fill = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), fill, this.slots.length);
    this.fill.frustumCulled = false;
    this.edges = new THREE.EdgesGeometry(this.fill.geometry).attributes.position;
    const lines = (color, opacity) => {
      const mesh = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      mesh.frustumCulled = false;
      return mesh;
    };
    this.wire = lines(COLORS.wire, 0.75);
    this.later = lines(COLORS.later, 0.2);
    this.root.add(this.fill, this.wire, this.later);
  }

  /** Şu anki aşama; ev bittiyse null. */
  get stage() {
    return this.stages[this.level] ?? null;
  }

  occupy(index, object) {
    const slot = this.slots[index];
    if (!slot) return;
    slot.object = object;
    this.advance();
  }

  free(object) {
    const slot = this.slots[object.slot];
    if (slot?.object !== object) return;
    slot.object = null;
    this.advance();
  }

  advance() {
    const level = this.stages.findIndex(({ slots }) => slots.some((slot) => !slot.object));
    this.level = level < 0 ? this.stages.length : level;
    this.dirty = true;
  }

  open(slot) {
    return !slot.object && slot.level === this.level && slot.needs.every((other) => other.object);
  }

  /** İstek geçerliyse yuva, değilse null (kurucu denetler). */
  claim(index, type) {
    const slot = this.slots[index];
    return slot && slot.type === type && this.open(slot) ? slot : null;
  }

  /** Bakılan ışına en yakın, eldeki türden boş yuva. */
  find(type, origin, direction, limit) {
    let best = null;
    let least = Infinity;
    const [from, step, point] = [V(), V(), V()];
    for (const slot of this.stage?.slots ?? []) {
      if (slot.type !== type || !this.open(slot)) continue;
      from.copy(origin).applyMatrix4(slot.inverse);
      step.copy(direction).transformDirection(slot.inverse);
      const [x, y, z] = slot.size.toArray().map((v) => v / 2);
      for (let t = 0; t <= Math.min(RANGE, limit); t += 0.06) {
        point.copy(from).addScaledVector(step, t);
        const away = Math.hypot(Math.max(0, Math.abs(point.x) - x), Math.max(0, Math.abs(point.y) - y), Math.max(0, Math.abs(point.z) - z));
        const score = away + t * 0.03;
        if (away > SNAP || score >= least) continue;
        least = score;
        best = slot;
      }
    }
    return best;
  }

  /** Göstergedeki yazı. */
  text() {
    const { stage } = this;
    if (!stage) return 'Ev bitti! Eline sağlık.';
    const done = stage.slots.filter((slot) => slot.object).length;
    return `${this.level + 1}/${this.stages.length} ${stage.title}: ${stage.name} ${done}/${stage.slots.length}`;
  }

  refresh() {
    if (!this.dirty) return;
    this.dirty = false;
    const ready = this.slots.filter((slot) => this.open(slot));
    ready.forEach((slot, i) => this.fill.setMatrixAt(i, slot.matrix));
    this.fill.count = ready.length;
    this.fill.instanceMatrix.needsUpdate = true;
    this.draw(this.wire, ready);
    this.draw(this.later, this.slots.filter((slot) => !slot.object && !ready.includes(slot)));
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
