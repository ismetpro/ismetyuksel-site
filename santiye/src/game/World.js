/**
 * Oyun dünyası. Her oyuncuda aynı sınıf çalışır:
 *  - Oda kurucusu (authority) fiziği hesaplar, act() ile gelen istekleri uygular.
 *  - Konuk, kurucudan gelen olay (apply) ve konum (readSnapshot) mesajlarını gösterir.
 * Dünyayı değiştiren her şey apply() içinden geçer; kurucu aynı olayı ağa da yollar.
 */
import * as THREE from 'three';
import * as Materials from '../assets/BuildingMaterials.js';
import { AssetPhysics, AssetRegistry } from '../assets/AssetRegistry.js';
import { hitTree, updatePowerLine, updateTree } from '../assets/EnvironmentAndNeighborhood.js';
import { getMaterial, getTileMeters } from '../assets/ProceduralTextures.js';
import { Batches } from './Batches.js';
import { Blueprint } from './Blueprint.js';
import { Concrete } from './Concrete.js';
import { Structures } from './Structures.js';
import { Machines } from './Machines.js';
import { Terrain } from './Terrain.js';
import { Puffs } from './Visuals.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = (x = 0, y = 0, z = 0, w = 1) => new THREE.Quaternion(x, y, z, w);
const r3 = (v) => Math.round(v * 1000) / 1000;
const r4 = (v) => Math.round(v * 10000) / 10000;
const finite = (list, n) => Array.isArray(list) && list.length === n && list.every(Number.isFinite);
export const poseArray = (p, q) => [r3(p.x), r3(p.y), r3(p.z), r4(q.x), r4(q.y), r4(q.z), r4(q.w)];

/** Oyuncunun dünyaya koyabildikleri. */
export const PLACEABLE = Object.freeze(['brick', 'steel_ibeam', 'rebar', 'aac_block', 'bordex_panel', 'wood_beam', 'cut_piece', 'contractor_chair', 'ladder']);
const MAX_PLACED = 6000;
/** Mahallede çok sayıda bulunan, tek çizimde toplanan modeller. */
const BATCHED = Object.freeze(['site_fence', 'sidewalk_straight', 'wooden_pallet', 'traffic_cone', 'road_straight']);
const MORTAR = Object.freeze({ gap: 0.01, cureSeconds: 45, wet: 20, cured: 160 });
const SLEDGE = Object.freeze({ mass: 4.2, speed: 10 });
const CUT_CORES = Object.freeze({ aac_block: ['aac_pores', 'aac_cut'], bordex_panel: ['bordex_fiberglass', 'bordex_cut'] });

/* ========================================================================== */
/* Kesilmiş parçalar                                                           */
/* ========================================================================== */

const packFaces = (faces) => faces.map(({ points, material }) => [material, points.flatMap((p) => [r4(p.x), r4(p.y), r4(p.z)])]);
const unpackFaces = (list) => list.map(([material, flat]) => ({ material, points: Array.from({ length: flat.length / 3 }, (_, i) => V(flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2])) }));

function validFaces(list) {
  return Array.isArray(list) && list.length >= 4 && list.length <= 60 && list.every((face) => Array.isArray(face) && (face[0] === 0 || face[0] === 1) && Array.isArray(face[1]) && face[1].length >= 9 && face[1].length <= 180 && face[1].length % 3 === 0 && face[1].every((v) => Number.isFinite(v) && Math.abs(v) < 3));
}

/** Gaz beton ya da bordex'ten kesilmiş dışbükey parça. */
function createCutPiece({ source, faces: packed }) {
  const faces = unpackFaces(packed);
  const spec = source === 'aac_block' ? Materials.MATERIAL_SPECS.aac : Materials.MATERIAL_SPECS.bordex;
  const { volume } = Materials.polyhedronMass(faces);
  const builder = new Materials.MeshBuilder();
  faces.forEach((face) => builder.polygon(face.points, { material: face.material, awayFrom: V() }));
  const geometry = builder.build(CUT_CORES[source].map(getTileMeters));
  const mesh = new THREE.Mesh(geometry, geometry.groups.length ? CUT_CORES[source].map(getMaterial) : getMaterial(CUT_CORES[source][0]));
  const group = new THREE.Group();
  group.add(mesh);
  const points = faces.flatMap((face) => face.points);
  const bounds = new THREE.Box3().setFromPoints(points);
  const [half, centre] = [bounds.getSize(V()).multiplyScalar(0.5), bounds.getCenter(V())];
  return Materials.finalizeAsset(group, {
    assetId: 'cut_piece',
    category: 'material',
    physics: { bodyType: 'dynamic', mass: Math.max(0.02, volume * spec.density), hardness: spec.hardness, breakThreshold: spec.breakThreshold, friction: spec.friction, restitution: spec.restitution, ccdEnabled: true },
    colliders: [Materials.cuboidCollider(half.toArray(), centre.toArray())],
    hullPoints: new Float32Array(points.flatMap((p) => p.toArray())),
    slicable: true,
    anchors: { grip_pivot: Materials.createAnchor(group, 'grip_pivot') },
    parts: { mesh },
    source,
    faces: packed,
    viewmodel: { position: [0.27, -0.31, -0.7], rotationEuler: [0.12, 0.5, 0.03], scale: 0.8 },
    carry: { position: [0.24, 1.02, -0.34], rotationEuler: [0, 0, 0] },
  });
}

export function createModel(type, options = {}) {
  return type === 'cut_piece' ? createCutPiece(options) : AssetRegistry.create(type, options);
}

/** Modelin collider'larından yerel sınır kutusu: yerleştirme ve temas için. */
export function localBounds(asset) {
  if (!asset.userData.bounds) {
    const box = new THREE.Box3();
    for (const { shape, halfExtents: h, offset, rotationEuler } of asset.userData.colliders) {
      const matrix = new THREE.Matrix4().compose(V(...offset), Q().setFromEuler(new THREE.Euler(...rotationEuler)), V(1, 1, 1));
      const [x, y, z] = shape === 'ball' ? [h[0], h[0], h[0]] : [h[0], h[1], h[2]];
      box.union(new THREE.Box3(V(-x, -y, -z), V(x, y, z)).applyMatrix4(matrix));
    }
    asset.userData.bounds = { centre: box.getCenter(V()), half: box.getSize(V()).multiplyScalar(0.5) };
  }
  return asset.userData.bounds;
}

/** Boyu değişebilen malzemeler ve sınırları (m). */
const SIZED = Object.freeze({ wood_beam: { length: [0.2, 7] }, steel_ibeam: { length: [0.3, 4] }, rebar: { length: [0.3, 7] }, aac_block: { length: [0.05, 0.6], height: [0.1, 0.4], thickness: [0.08, 0.15] }, bordex_panel: { width: [0.05, 1.2], height: [0.05, 2.4] } });

/** Yalnızca bilinen seçenekler; ağdan gelen istek modele rastgele veri taşıyamaz. */
function cleanOptions(type, options) {
  if (type === 'cut_piece') return options && CUT_CORES[options.source] && validFaces(options.faces) ? { source: options.source, faces: options.faces } : null;
  const sizes = SIZED[type] ?? {};
  const kept = Object.entries(sizes).filter(([name]) => Number.isFinite(options?.[name]));
  if (kept.length) return Object.fromEntries(kept.map(([name, [least, most]]) => [name, THREE.MathUtils.clamp(options[name], least, most)]));
  return {};
}

/* ========================================================================== */
/* Dünya                                                                       */
/* ========================================================================== */

export class GameWorld {
  /**
   * @param {{ RAPIER, scene, authority: boolean, broadcast: Function, sound: object, notify: Function }} setup
   */
  constructor({ RAPIER, scene, authority, broadcast = () => {}, sound, notify = () => {}, rich = true }) {
    Object.assign(this, { RAPIER, scene, authority, broadcast, sound, notify, rich });
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.queue = new RAPIER.EventQueue(true);
    this.physics = new AssetPhysics(RAPIER, this.world);
    this.objects = new Map();
    this.byAsset = new Map();
    this.ladders = new Set();
    /** 'sandbox' ya da 'classic'; klasikte plan doludur. */
    this.mode = 'sandbox';
    this.plan = null;
    this.players = new Map();
    this.patches = new Map();
    this.eye = V();
    this.bonds = new Map();
    this.mortarHandles = new Set();
    this.debris = [];
    this.trees = [];
    this.collapsing = [];
    this.nextId = 1;
    this.time = 0;
    this.placed = 0;
    /** Malzeme konabilen alanın yarı kenarı, metre. */
    this.bound = 70;
    this.anchorBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.dust = new Dust(scene);
    this.batches = new Batches(scene);
    this.structures = new Structures(this);
    this.buildSite();
  }

  /** Mahalle, kazılabilir arsa ve makineler; gökdelen şantiyesi kendi alanını kurar. */
  buildSite() {
    const { RAPIER, world, scene } = this;
    this.terrain = new Terrain(RAPIER, world, scene);
    this.concrete = new Concrete(RAPIER, world, scene);
    if (this.authority) this.concrete.onCure = (centre, base, top) => this.embed(centre, base, top);
    this.buildNeighborhood();
    this.machines = new Machines(this);
  }

  buildNeighborhood() {
    const hood = AssetRegistry.create('neighborhood');
    this.scene.add(hood);
    hood.updateMatrixWorld(true);
    this.physics.add(hood, this.authority ? {} : { bodyType: 'fixed' });
    this.physics.removeColliders(hood, 'lot');
    hood.userData.parts.lot.visible = false;
    this.hood = hood;
    this.powerLines = hood.userData.powerLines;
    hood.userData.assets.forEach((asset, i) => {
      this.register({ id: `n${i}`, type: asset.userData.assetId, asset, native: true });
      if (asset.userData.sway) this.trees.push(asset);
      if (BATCHED.includes(asset.userData.assetId)) this.batches.add(asset);
    });
  }

  setMode(mode, building) {
    if (mode !== 'classic' || this.plan) return;
    this.mode = mode;
    this.plan = new Blueprint(this, building);
    this.machines.clearSite();
  }

  register(object) {
    this.objects.set(object.id, object);
    this.byAsset.set(object.asset, object);
    return object;
  }

  boundsOf = (asset) => localBounds(asset);

  objectAt(colliderHandle) {
    const asset = this.physics.assetOf(colliderHandle);
    return asset ? this.byAsset.get(asset) ?? null : null;
  }

  /* ------------------------------------------------------------------------ */
  /* Olaylar: bütün oyuncularda aynı sırayla uygulanır                         */
  /* ------------------------------------------------------------------------ */

  emit(event) {
    this.apply(event);
    this.broadcast(event);
  }

  apply(event) {
    const handler = this[`on_${event.e}`];
    if (handler) handler.call(this, event);
  }

  on_spawn({ id, type, options, pose, owner, velocity, embedded = false, frozen = false, slot }) {
    if (this.objects.has(id)) return;
    const asset = createModel(type, options);
    asset.position.set(pose[0], pose[1], pose[2]);
    asset.quaternion.set(pose[3], pose[4], pose[5], pose[6]).normalize();
    this.scene.add(asset);
    const entry = this.physics.add(asset, this.authority ? {} : { bodyType: 'fixed' });
    if (this.authority && velocity) entry.body.setLinvel(V(...velocity), true);
    if (this.authority && (embedded || frozen)) entry.body.setBodyType(this.RAPIER.RigidBodyType.Fixed, false);
    const object = this.register({ id, type, options, asset, owner, embedded, frozen, slot });
    if (type === 'ladder') this.ladders.add(object);
    if (slot !== undefined) this.plan?.occupy(slot, object);
    this.batches.add(asset);
    this.placed++;
    this.sound?.play('place', asset.position, asset.userData.physics.mass);
  }

  on_despawn({ id }) {
    const object = this.objects.get(id);
    if (!object) return;
    this.dropMortar(object);
    this.batches.remove(object.asset);
    this.physics.remove(object.asset);
    AssetRegistry.dispose(object.asset);
    this.structures.dirty = true;
    this.ladders.delete(object);
    this.plan?.free(object);
    this.objects.delete(id);
    this.byAsset.delete(object.asset);
    if (!object.native) this.placed--;
  }

  /** Nesnenin üstündeki yamaları ve bütün bağlarını siler. */
  dropMortar(object) {
    for (const [key, patch] of this.patches) {
      if (patch.object !== object) continue;
      this.batches.remove(patch.mesh);
      patch.mesh.removeFromParent();
      this.mortarHandles.delete(patch.collider.handle);
      this.patches.delete(key);
    }
    for (const [key, bond] of this.bonds) {
      if (bond.a !== object && bond.b !== object) continue;
      if (bond.joint) this.world.removeImpulseJoint(bond.joint, true);
      this.bonds.delete(key);
    }
    this.structures.dirty = true;
  }

  /** Levhadaki çatlak: kırılmadan önce görünür, her darbede büyür. */
  on_crack({ id, at, side, level }) {
    const object = this.objects.get(id);
    if (!object) return;
    const { half, centre } = localBounds(object.asset);
    const size = Math.min(0.42 + level * 0.5, half.x * 1.9, half.y * 1.9);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), crackMaterial());
    const keep = (v, c, h) => THREE.MathUtils.clamp(v, c - h + size / 2, c + h - size / 2);
    mesh.position.set(keep(at[0], centre.x, half.x), keep(at[1], centre.y, half.y), centre.z + side * (half.z + 0.0012));
    if (side < 0) mesh.rotation.y = Math.PI;
    mesh.renderOrder = 1;
    object.asset.add(mesh);
    (object.cracks ??= []).push([at, side, level]);
  }

  /** Harç yaması; obj yoksa zemine ya da betona sürülmüştür. */
  on_patch({ id, obj, pose, size, age = 0 }) {
    const object = obj ? this.objects.get(obj) : null;
    if (obj && !object) return;
    const mesh = AssetRegistry.create('mortar_patch', { width: size[0], depth: size[1], thickness: MORTAR.gap + 0.003, seed: size[2] });
    mesh.position.set(pose[0], pose[1], pose[2]);
    mesh.quaternion.set(pose[3], pose[4], pose[5], pose[6]).normalize();
    (object ? object.asset : this.scene).add(mesh);
    this.batches.add(mesh);
    // Üst malzeme harcın üstüne otursun: ince collider alttaki gövdeye eklenir.
    const body = object ? this.physics.get(object.asset).body : this.anchorBody;
    const centre = V(0, MORTAR.gap / 2, 0).applyQuaternion(mesh.quaternion).add(mesh.position);
    const { ColliderDesc } = this.RAPIER;
    const collider = this.world.createCollider(ColliderDesc.cuboid(size[0] * 0.45, MORTAR.gap / 2, size[1] * 0.45).setTranslation(centre.x, centre.y, centre.z).setRotation(mesh.quaternion.clone()).setMass(0.05).setFriction(0.95), body);
    if (object) this.physics.owners.set(collider.handle, { entry: this.physics.get(object.asset), body, part: null });
    this.mortarHandles.add(collider.handle);
    this.patches.set(id, { id, object, mesh, collider, size, born: this.time - age, wait: 0, wetness: 1 });
    this.sound?.play('mortar', mesh.getWorldPosition(V()));
  }

  on_debris({ kind, pose, size, seed, velocity }) {
    if (this.debris.length >= 14) this.dropDebris(this.debris[0]);
    const options = { seed, ...(kind === 'aac_debris' && size ? { length: size[0], height: size[1], thickness: size[2] } : {}) };
    const set = AssetRegistry.create(kind, options);
    set.position.set(pose[0], pose[1], pose[2]);
    set.quaternion.set(pose[3], pose[4], pose[5], pose[6]).normalize();
    this.scene.add(set);
    set.updateMatrixWorld(true);
    this.physics.add(set);
    set.userData.parts.chunks.forEach((chunk) => {
      const jitter = V(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(1.8);
      this.physics.get(chunk).body.setLinvel(jitter.add(V(...velocity)), true);
    });
    this.debris.push({ set, age: 0 });
    this.dust.burst(set.position, kind === 'aac_debris' ? 0xe6e4dc : 0xb3644a, 14);
    this.sound?.play('break', set.position);
  }

  on_sway({ id, dir, amount }) {
    const object = this.objects.get(id);
    if (!object || object.toppled) return;
    hitTree(object.asset, V(...dir), amount);
    this.sound?.play('rustle', object.asset.position);
  }

  on_topple({ id }) {
    const object = this.objects.get(id);
    if (!object) return;
    object.toppled = true;
    this.structures.dirty = true;
    object.asset.userData.parts.sway_pivot?.rotation.set(0, 0, 0);
    object.asset.userData.parts.crown_pivot?.rotation.set(0, 0, 0);
    this.sound?.play('crack', object.asset.position);
  }

  /** Eşiği aşılan ev çöker: kolliderleri kalkar, yerinde moloz tepeleri kalır. */
  on_collapse({ id }) {
    const object = this.objects.get(id);
    if (!object || object.collapsed) return;
    object.collapsed = true;
    this.dropMortar(object);
    this.physics.remove(object.asset);
    this.collapsing.push({ object, age: 0 });
    for (let k = 0; k < 7; k++) {
      const pile = AssetRegistry.create('pile_gravel', { seed: k });
      pile.position.set((k % 3 - 1) * 2.7, 0, (Math.floor(k / 3) - 1) * 2.3).applyQuaternion(object.asset.quaternion).add(object.asset.position);
      this.scene.add(pile);
      this.physics.add(pile);
      this.dust.burst(pile.position, 0xcfc4b2, 26, 3);
    }
    this.sound?.play('collapse', object.asset.position);
    this.notify('Komşunun evi yıkıldı!');
  }

  on_impact({ pos, power, color }) {
    this.dust.burst(V(...pos), color ?? 0xc9bda8, 4 + power * 10, 0.4 + power * 2);
    this.sound?.play('hit', V(...pos), power * 40);
  }

  on_terrain({ list }) {
    if (!this.authority) this.terrain.setHeights(list);
  }

  on_concrete({ cells }) {
    if (!this.authority && cells) this.concrete.setCells(cells);
  }

  on_work({ slot: index, amount }) {
    const slot = this.plan?.slots[index];
    if (!slot) return;
    this.plan.work(index, amount);
    const sound = { nail: 'hit', mortar: 'mortar', strip: 'place', dig: 'dig' }[slot.kind];
    if (sound) this.sound?.play(sound, slot.position, 3);
    if (slot.kind === 'dig') this.dust.burst(slot.position, 0x7a4c2b, 8, 0.6);
    if (slot.kind === 'pour' && slot.done) this.onSolid?.();
  }

  on_seat(event) {
    this.machines.seat(event);
  }

  /* ------------------------------------------------------------------------ */
  /* İstekler: yalnızca oda kurucusunda                                        */
  /* ------------------------------------------------------------------------ */

  act(playerId, action) {
    if (!this.authority || typeof action !== 'object' || action === null) return;
    const handler = this[`act_${action.a}`];
    if (handler) handler.call(this, playerId, action);
  }

  act_place(playerId, { type, options, pose, velocity, slot }) {
    if (slot !== undefined) return this.fillSlot(playerId, type, slot);
    if (!PLACEABLE.includes(type) || !finite(pose, 7) || Math.abs(pose[0]) > this.bound || Math.abs(pose[2]) > this.bound) return;
    const clean = cleanOptions(type, options);
    if (!clean) return;
    if (this.placed >= MAX_PLACED) return this.notify('Sahada yer kalmadı: önce birkaç malzemeyi kaldır.');
    if (type === 'contractor_chair') {
      for (const object of this.objects.values()) if (object.type === type && object.owner === playerId) this.remove(object);
    }
    // Merdiven kurulduğu yerde durur; fırlatılan düşer.
    const embedded = (type === 'ladder' && !velocity) || undefined;
    this.emit({ e: 'spawn', id: `p${this.nextId++}`, type, options: clean, pose, owner: playerId, embedded, velocity: finite(velocity, 3) ? velocity.map((v) => THREE.MathUtils.clamp(v, -8, 8)) : undefined });
    // Altındaki taze harç hemen tutsun; beklerse çıkmalı tuğla eğilir.
    for (const patch of this.patches.values()) {
      const { elements: m } = patch.mesh.matrixWorld;
      if (Math.abs(m[12] - pose[0]) < 2.5 && Math.abs(m[14] - pose[2]) < 2.5) patch.wait = 0;
    }
  }

  /** Klasik mod: malzeme şemadaki yuvasına oturur ve sabit kalır. */
  fillSlot(playerId, type, index) {
    const slot = this.plan?.claim(index, (wanted) => wanted.kind === 'put' && wanted.type === type);
    if (!slot || this.placed >= MAX_PLACED) return;
    const { stage } = this.plan;
    this.emit({ e: 'spawn', id: `p${this.nextId++}`, type, options: slot.options, pose: poseArray(slot.position, slot.quaternion), owner: playerId, embedded: true, slot: index });
    this.announce(stage);
  }

  /** Aşama bittiyse sıradakini duyurur. */
  announce(before) {
    const { stage, building } = this.plan;
    if (stage !== before) this.notify(stage ? `${before.title} tamam! Sırada: ${stage.title}` : `${building.name} bitti! Eline sağlık.`);
  }

  /** Klasik mod: kazmak, çivi çakmak, harç sürmek, kalıp sökmek. */
  act_work(playerId, { slot: index }) {
    const { plan } = this;
    const slot = plan?.claim(index, ({ kind }) => kind !== 'put' && kind !== 'pour');
    if (!slot) return;
    const { stage } = plan;
    if (slot.kind === 'strip') this.remove(slot.target.object);
    else if (slot.kind === 'dig') this.digPit(slot, Blueprint.dug(slot));
    else this.emit({ e: 'work', slot: index, amount: 1 });
    this.announce(stage);
  }

  digPit(slot, amount) {
    const { x, z } = slot.position;
    this.terrain.sink(x, z, 0.36, slot.size.y * Math.min(1, amount));
    this.wakeSpot(x, z);
    this.emit({ e: 'work', slot: slot.index, amount: amount >= 0.99 ? 1 : amount });
  }

  /** Kalıba beton: ara seviyeler seyrek, dolunca hemen yollanır. */
  fillPour(slot, dt) {
    const { plan } = this;
    const { stage } = plan;
    const amount = slot.amount + Blueprint.pace(slot) * dt;
    if (amount >= 1) {
      this.emit({ e: 'work', slot: slot.index, amount: 1 });
      return this.announce(stage);
    }
    plan.work(slot.index, amount);
    if (this.time - (slot.sentAt ?? -1) < 0.2) return;
    slot.sentAt = this.time;
    this.broadcast({ e: 'work', slot: slot.index, amount: r3(amount) });
  }

  /** Ekskavatörle açılan çukur da sayılır. */
  checkPits() {
    const { stage } = this.plan;
    if (stage?.slots[0].kind !== 'dig') return;
    for (const slot of [...this.plan.ready]) {
      if (this.terrain.height(slot.position.x, slot.position.z) > -slot.size.y * 0.8) continue;
      this.digPit(slot, 1);
    }
    this.announce(stage);
  }

  remove(object) {
    const strip = this.plan?.stripOf(object);
    if (strip) this.emit({ e: 'work', slot: strip.index, amount: 1 });
    this.machines.releaseObject(object);
    this.wakeAround(object.asset);
    this.emit({ e: 'despawn', id: object.id });
  }

  wakeAround(asset) {
    const { half } = localBounds(asset);
    const p = asset.position;
    const reach = half.length() + 0.3;
    this.wakeBall(p, reach);
  }

  wakeBall(centre, radius) {
    // Sorgu sürerken gövdeler değiştirilemez; önce topla, sonra uyandır.
    const bodies = new Set();
    this.world.intersectionsWithShape(centre, { x: 0, y: 0, z: 0, w: 1 }, new this.RAPIER.Ball(radius), (collider) => {
      const body = collider.parent();
      if (body) bodies.add(body);
      return true;
    });
    for (const body of bodies) {
      if (body.isDynamic()) body.wakeUp();
      else if (body.isFixed() && body.numColliders()) {
        const object = this.objectAt(body.collider(0).handle);
        if (object?.frozen) this.structures.recheck(object);
      }
    }
  }

  act_take(playerId, { id }) {
    const object = this.objects.get(id);
    if (!object || object.native || !PLACEABLE.includes(object.type)) return;
    const stage = this.plan?.stage;
    this.remove(object);
    if (stage && this.plan.level > this.plan.stages.indexOf(stage)) this.announce(stage);
  }

  act_mortar(playerId, { obj, pose, size }) {
    if (!finite(pose, 7) || !finite(size, 3) || this.patches.size > 3000) return;
    const object = obj ? this.objects.get(obj) : null;
    if (obj && (!object || (object.native && !this.physics.get(object.asset)))) return;
    const clean = [THREE.MathUtils.clamp(size[0], 0.01, 0.26), THREE.MathUtils.clamp(size[1], 0.01, 0.2), Math.abs(Math.floor(size[2])) % 4];
    this.emit({ e: 'patch', id: `h${this.nextId++}`, obj: object?.id ?? null, pose, size: clean });
  }

  act_hit(playerId, { id, point, dir }) {
    const object = this.objects.get(id);
    if (!object || !finite(point, 3) || !finite(dir, 3)) return;
    const { asset } = object;
    if (!this.physics.get(asset) || object.collapsed) return;
    const velocity = V(...dir).normalize().multiplyScalar(SLEDGE.speed);
    const impact = this.physics.strike(asset, { mass: SLEDGE.mass, velocity, point: V(...point) });
    this.emit({ e: 'impact', pos: point.map(r3), power: 0.25 });
    this.afterImpact(impact);
  }

  /** Yerel uzayda verilen düzlemle keser; iki parça da yerinde kalır. */
  act_cut(playerId, { id, point, normal }) {
    const object = this.objects.get(id);
    if (!object || !object.asset.userData.slicable || !finite(point, 3) || !finite(normal, 3)) return;
    this.split(object, V(...point), V(...normal).normalize());
  }

  split(object, point, normal, velocity) {
    const { userData, position, quaternion } = object.asset;
    const source = object.type === 'cut_piece' ? userData.source : object.type;
    let faces;
    if (object.type === 'cut_piece') faces = unpackFaces(userData.faces);
    else {
      faces = Materials.boxPolyhedron(...userData.size);
      // Bordex'in dört kenarında alçı çekirdek görünür.
      if (source === 'bordex_panel') faces.forEach((face, i) => { face.material = i < 4 ? 1 : 0; });
    }
    const constant = normal.dot(point);
    const halves = [Materials.clipPolyhedron(faces, normal, constant, 1), Materials.clipPolyhedron(faces, normal.clone().negate(), -constant, 1)];
    const measured = halves.map((half) => (half.length >= 4 ? Materials.polyhedronMass(half) : { volume: 0 }));
    if (measured.some(({ volume }) => volume < 2e-5)) return false;
    this.remove(object);
    halves.forEach((half, i) => {
      const { centroid } = measured[i];
      half.forEach((face) => { face.points = face.points.map((p) => p.clone().sub(centroid)); });
      const p = centroid.clone().applyQuaternion(quaternion).add(position);
      const push = velocity ? velocity.clone().addScaledVector(normal.clone().applyQuaternion(quaternion), i ? 0.8 : -0.8).toArray().map(r3) : undefined;
      this.emit({ e: 'spawn', id: `p${this.nextId++}`, type: 'cut_piece', options: { source, faces: packFaces(half) }, pose: poseArray(p, quaternion), owner: object.owner, velocity: push });
    });
    this.emit({ e: 'impact', pos: V().copy(point).applyQuaternion(quaternion).add(position).toArray().map(r3), power: 0.4, color: source === 'aac_block' ? 0xf0eee6 : 0xe9d98a });
    return true;
  }

  act_dig(playerId, { x, z }) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !this.terrain.contains(x, z, 0.4)) return;
    this.terrain.shape(x, z, 0.36, -0.16);
    this.wakeSpot(x, z);
    this.emit({ e: 'impact', pos: [r3(x), r3(this.terrain.height(x, z)), r3(z)], power: 0.12, color: 0x7a4c2b });
  }

  /** Kürek ya da kepçe toprağı bırakır: el arabasına denk gelirse ona dolar. */
  act_dump(playerId, { x, y, z }) {
    if (![x, y, z].every(Number.isFinite)) return;
    this.dumpSoil(V(x, y, z), 0.022, 0.36);
  }

  dumpSoil(point, volume, radius) {
    if (this.machines.fillBarrowAt(point, 'soil', volume)) return;
    if (!this.terrain.contains(point.x, point.z, 0.4)) return;
    this.terrain.shape(point.x, point.z, radius, volume / (Math.PI * Math.max(radius, 0.31) ** 2 * 0.333));
    this.emit({ e: 'impact', pos: point.toArray().map(r3), power: 0.12, color: 0x7a4c2b });
  }

  /** Makine ve el arabası sürekli döker; ses ve toz üretmez. */
  dumpSoilQuietly(point, volume) {
    if (this.machines.fillBarrowAt(point, 'soil', volume)) return;
    if (this.terrain.contains(point.x, point.z, 0.4)) this.terrain.shape(point.x, point.z, 0.6, volume / (Math.PI * 0.36 * 0.333));
  }

  terrainHeightUnder({ x, z }) {
    return this.terrain.contains(x, z) ? this.terrain.height(x, z) : 0;
  }

  wakeSpot(x, z) {
    this.wakeBall({ x, y: this.terrain.height(x, z), z }, 0.9);
  }

  act_use(playerId, action) {
    this.machines.use(playerId, action);
  }

  act_leave(playerId) {
    this.machines.leave(playerId);
  }

  act_toggle(playerId, action) {
    this.machines.toggle(playerId, action);
  }

  /* ------------------------------------------------------------------------ */
  /* Harç bağları                                                              */
  /* ------------------------------------------------------------------------ */

  /** Islak harca değen cisimleri sabit eklemle birbirine bağlar. */
  scanBonds(dt) {
    let added = false;
    for (const patch of this.patches.values()) {
      const age = this.time - patch.born;
      if (age > MORTAR.cureSeconds) continue;
      patch.wait -= dt;
      if (patch.wait > 0) continue;
      patch.wait = 0.15;
      patch.mesh.updateWorldMatrix(true, false);
      const [p, q] = [V(), Q()];
      patch.mesh.matrixWorld.decompose(p, q, V());
      p.add(V(0, MORTAR.gap / 2, 0).applyQuaternion(q));
      const own = patch.object ? this.physics.get(patch.object.asset).body : this.anchorBody;
      const shape = new this.RAPIER.Cuboid(patch.size[0] * 0.42, MORTAR.gap * 1.3, patch.size[1] * 0.42);
      const found = new Set();
      this.world.intersectionsWithShape(p, q, shape, (collider) => {
        const body = collider.parent();
        const object = this.objectAt(collider.handle);
        if (body && object && body.handle !== own.handle && !object.asset.userData.partBodies) found.add(object);
        return true;
      });
      for (const object of found) added = this.bond(patch, own, object) || added;
    }
    // Duran malzeme harca değer değmez tutunur; eklemlerin titremesine fırsat kalmaz.
    if (added) this.structures.freezeSettled();
  }

  /** @returns {boolean} yeni bağ kurulduysa ya da var olan güçlendiyse true */
  bond(patch, own, object) {
    const other = this.physics.get(object.asset)?.body;
    // Evle ağaç gibi iki yerleşik cismi bağlamanın anlamı yok.
    if (!own || !other || ((!patch.object || patch.object.native) && object.native)) return false;
    const key = [patch.object?.id ?? 'zemin', object.id].sort().join('|');
    const known = this.bonds.get(key);
    if (known) {
      if (known.patches.has(patch)) return false;
      known.patches.set(patch, object);
      return true;
    }
    this.bonds.set(key, { a: patch.object, b: object, joint: null, patches: new Map([[patch, object]]) });
    this.structures.dirty = true;
    return true;
  }

  /** İki gövdeyi şimdiki duruşlarında birbirine kilitler. Yalnızca düşen parçalar için (Structures.link). */
  weld(bond) {
    const bodyOf = (object) => (object ? this.physics.get(object.asset)?.body : this.anchorBody);
    const [own, other] = [bodyOf(bond.a), bodyOf(bond.b)];
    if (!own || !other) return;
    const [patch] = bond.patches.keys();
    patch.mesh.updateWorldMatrix(true, false);
    const point = V().setFromMatrixPosition(patch.mesh.matrixWorld);
    const frame = (body) => {
      const inverse = Q().copy(body.rotation()).invert();
      return [point.clone().sub(body.translation()).applyQuaternion(inverse), inverse];
    };
    const [a, qa] = frame(own);
    const [b, qb] = frame(other);
    bond.joint = this.world.createImpulseJoint(this.RAPIER.JointData.fixed(a, qa, b, qb), own, other, true);
    // Temas iterken eklem çekerse duvar burkulur; bağlı çift birbirine çarpmaz.
    bond.joint.setContactsEnabled(false);
  }

  /**
   * Bağın dayandığı itme (N·s): harç kurudukça ve yama sayısı arttıkça büyür. Ağır levha
   * kendi oturuşuyla bağını koparmasın diye bağlanan parçanın kütlesi de hesaba girer.
   */
  bondStrength = ({ patches, a, b }) => {
    let strength = 0;
    for (const patch of patches.keys()) strength += THREE.MathUtils.lerp(MORTAR.wet, MORTAR.cured, Math.min(1, (this.time - patch.born) / MORTAR.cureSeconds));
    const mass = (object) => (object && !object.native ? object.asset.userData.physics.mass : 0);
    return strength * THREE.MathUtils.clamp(Math.max(mass(a), mass(b)) / 4, 1, 8);
  };

  breakBonds(object, impulse) {
    for (const [key, bond] of this.bonds) {
      if ((bond.a !== object && bond.b !== object) || impulse < this.bondStrength(bond)) continue;
      if (bond.joint) this.world.removeImpulseJoint(bond.joint, true);
      this.bonds.delete(key);
      this.structures.dirty = true;
      // Kopan harç yeniden yapışmasın.
      for (const patch of bond.patches.keys()) patch.born = Math.min(patch.born, this.time - MORTAR.cureSeconds - 1);
    }
  }

  /** Kuruyan betonun içinde kalan demir, tuğla ya da kiriş yerine sabitlenir. */
  embed([x, z], base, top) {
    if (top - base < 0.03) return;
    const found = new Set();
    const shape = new this.RAPIER.Cuboid(0.03, (top - base) * 0.4, 0.03);
    this.world.intersectionsWithShape({ x, y: (base + top) / 2, z }, { x: 0, y: 0, z: 0, w: 1 }, shape, (collider) => {
      const object = this.objectAt(collider.handle);
      if (object && PLACEABLE.includes(object.type)) found.add(object);
      return true;
    });
    for (const object of found) {
      if (object.embedded) continue;
      object.frozen = false;
      object.embedded = true;
      this.physics.get(object.asset).body.setBodyType(this.RAPIER.RigidBodyType.Fixed, false);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Çarpma sonuçları                                                          */
  /* ------------------------------------------------------------------------ */

  afterImpact(impact) {
    const object = this.byAsset.get(impact.asset);
    if (!object || !this.objects.has(object.id)) return;
    const { userData } = object.asset;
    if (impact.impulse > MORTAR.wet) this.breakBonds(object, impact.impulse);
    const body = this.physics.get(object.asset)?.body;
    if (userData.sway && body?.isFixed() && impact.ratio !== undefined && impact.damage > 300) {
      // Konuklar da görsün; kurucuda sallanma AssetPhysics tarafından zaten uygulandı.
      this.broadcast({ e: 'sway', id: object.id, dir: impact.normal.toArray().map(r3), amount: Math.min(1, (impact.damage / userData.physics.breakThreshold) * 1.5) });
    }
    if (impact.energy > 900) this.emit({ e: 'impact', pos: impact.point.toArray().map(r3), power: Math.min(1, impact.energy / 60000) });
    if (!impact.broken) {
      const panel = object.type === 'bordex_panel' || (object.type === 'cut_piece' && userData.source === 'bordex_panel');
      if (panel && impact.damage > userData.physics.breakThreshold * 0.12 && (object.cracks?.length ?? 0) < 5) {
        const at = object.asset.worldToLocal(impact.point.clone());
        this.emit({ e: 'crack', id: object.id, at: [r3(at.x), r3(at.y)], side: at.z < 0 ? -1 : 1, level: r3(Math.min(1, impact.ratio)) });
      }
      return;
    }
    if (userData.toppleable) return this.emit({ e: 'topple', id: object.id });
    if (object.type.startsWith('neighbor_house')) return this.emit({ e: 'collapse', id: object.id });
    this.shatter(object, impact);
  }

  shatter(object, impact) {
    const { asset, type } = object;
    const body = this.physics.get(asset)?.body;
    const speed = body ? V().copy(body.linvel()).clampLength(0, 5) : V();
    const pose = poseArray(asset.position, asset.quaternion);
    const debris = (kind, size) => {
      this.remove(object);
      this.emit({ e: 'debris', kind, pose, size, seed: this.nextId % 5, velocity: speed.toArray().map(r3) });
    };
    if (type === 'brick') return debris('brick_debris');
    if (type === 'aac_block') return debris('aac_debris', asset.userData.size);
    if (type === 'contractor_chair' || type === 'ladder') return debris('aac_debris', [0.4, 0.5, 0.4]);
    if (type === 'bordex_panel' || type === 'cut_piece') {
      const local = asset.worldToLocal(impact.point.clone());
      const thin = asset.userData.source !== 'aac_block' || type === 'bordex_panel';
      const angle = Math.random() * Math.PI;
      const normal = thin ? V(Math.cos(angle), Math.sin(angle), 0) : V(1, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8).normalize();
      const { half, centre } = localBounds(asset);
      local.clamp(centre.clone().addScaledVector(half, -0.6), centre.clone().addScaledVector(half, 0.6));
      if (half.length() < 0.14 || !this.split(object, local, normal, speed)) debris('aac_debris', half.toArray().map((h) => Math.max(0.03, h * 1.6)));
      return undefined;
    }
    if (type === 'wood_beam') {
      const length = asset.userData.size[0];
      if (length < 0.7) return debris('aac_debris', [length, 0.1, 0.1]);
      const at = THREE.MathUtils.clamp(asset.worldToLocal(impact.point.clone()).x, -length * 0.3, length * 0.3);
      this.remove(object);
      for (const [from, to] of [[-length / 2, at], [at, length / 2]]) {
        const centre = V((from + to) / 2, 0, 0).applyQuaternion(asset.quaternion).add(asset.position);
        this.emit({ e: 'spawn', id: `p${this.nextId++}`, type, options: { length: r3(to - from - 0.02) }, pose: poseArray(centre, asset.quaternion), owner: object.owner, velocity: speed.toArray().map(r3) });
      }
      this.emit({ e: 'impact', pos: impact.point.toArray().map(r3), power: 0.5, color: 0xc79a5b });
      return undefined;
    }
    if (type === 'wooden_pallet') return debris('aac_debris', [1.1, 0.12, 0.7]);
    return undefined;
  }

  dropDebris(item) {
    this.physics.remove(item.set);
    AssetRegistry.dispose(item.set);
    this.debris.splice(this.debris.indexOf(item), 1);
  }

  /* ------------------------------------------------------------------------ */
  /* Adım                                                                      */
  /* ------------------------------------------------------------------------ */

  step() {
    const dt = this.world.timestep;
    this.time += dt;
    this.machines.beforeStep(dt);
    this.physics.beforeStep();
    this.world.step(this.queue);
    this.physics.afterStep();
    if (this.authority) {
      for (const impact of this.physics.collectImpacts(this.queue)) this.afterImpact(impact);
      this.calm();
      this.scanBonds(dt);
      this.structures.update(dt);
      this.pitWait = (this.pitWait ?? 0) - dt;
      if (this.plan && this.pitWait <= 0) {
        this.pitWait = 0.5;
        this.checkPits();
      }
    } else this.queue.clear();
    this.terrain.update(dt);
    this.concrete.update(dt, this.authority);
  }

  /** Kepçe ile yer arasında sıkışan parçalar mermi gibi fırlamasın. */
  calm() {
    for (const { asset, body } of this.physics.entries.values()) {
      if (!body.isDynamic() || body.isSleeping()) continue;
      const limit = asset.userData.assetId === 'wheelbarrow' ? 5 : 15;
      const v = V().copy(body.linvel());
      if (v.length() > limit) body.setLinvel(v.setLength(limit), true);
      const w = V().copy(body.angvel());
      if (w.length() > 25) body.setAngvel(w.setLength(25), true);
    }
  }

  /** Yalnızca görsel işler; her karede bir kez. */
  animate(dt) {
    for (const object of this.objects.values()) if (object.goal) this.approach(object, dt);
    this.machines.animate(dt);
    this.plan?.refresh(dt);
    for (const item of [...this.debris]) {
      item.age += dt;
      if (Materials.updateDebrisFade(item.set, item.age)) this.dropDebris(item);
    }
    for (const tree of this.trees) if (!this.byAsset.get(tree)?.toppled) updateTree(tree, dt);
    for (const line of this.powerLines) {
      const key = line.userData.line.poles.map((pole) => pole.matrixWorld.elements.slice(0, 15).map(r3).join()).join();
      if (line.userData.key !== key) {
        line.userData.key = key;
        updatePowerLine(line);
      }
    }
    for (const item of [...this.collapsing]) {
      item.age += dt;
      const t = Math.min(1, item.age / 2.2);
      item.object.asset.scale.y = Math.max(0.01, 1 - t * t);
      item.object.asset.rotation.z = Math.sin(item.age * 24) * 0.006;
      if (t < 1) continue;
      item.object.asset.visible = false;
      this.collapsing.splice(this.collapsing.indexOf(item), 1);
    }
    this.wetClock = (this.wetClock ?? 0) - dt;
    if (this.wetClock <= 0) {
      this.wetClock = 1;
      for (const patch of this.patches.values()) {
        const wetness = Math.max(0, 1 - (this.time - patch.born) / MORTAR.cureSeconds);
        if (Math.abs(wetness - patch.wetness) <= 0.04) continue;
        // Islaklık materyali değiştirir: yama yeni grubuna geçer.
        this.batches.remove(patch.mesh);
        Materials.setMortarWetness(patch.mesh, (patch.wetness = wetness));
        this.batches.add(patch.mesh);
      }
    }
    this.batches.sync(this.eye);
    this.dust.update(dt);
  }

  /** Konukta: hedef konuma yumuşak geçiş, gövde de izler. */
  approach(object, dt) {
    const { asset, goal } = object;
    const blend = 1 - Math.exp(-dt * 16);
    const before = asset.position.clone();
    const far = asset.position.distanceToSquared(goal.p) > 9;
    asset.position.lerp(goal.p, far ? 1 : blend);
    asset.quaternion.slerp(goal.q, far ? 1 : blend);
    asset.updateMatrixWorld(true);
    object.speed = before.sub(asset.position);
    const body = this.physics.get(asset)?.body;
    if (body?.isFixed()) {
      body.setTranslation(asset.position, false);
      body.setRotation(asset.quaternion, false);
    }
    if (asset.position.distanceToSquared(goal.p) < 1e-7 && 1 - Math.abs(asset.quaternion.dot(goal.q)) < 1e-7) object.goal = null;
  }

  /* ------------------------------------------------------------------------ */
  /* Ağ ve kayıt                                                               */
  /* ------------------------------------------------------------------------ */

  /** Son gönderimden beri kıpırdayan nesneler ve makinelerin durumu. */
  writeSnapshot() {
    const moved = [];
    for (const object of this.objects.values()) {
      const entry = this.physics.get(object.asset);
      if (!entry || !entry.body.isDynamic() || (entry.body.isSleeping() && object.sent)) continue;
      const pose = poseArray(entry.body.translation(), entry.body.rotation());
      const last = object.sent;
      if (last && pose.every((v, i) => Math.abs(v - last[i]) < (i < 3 ? 0.002 : 0.0008))) continue;
      object.sent = pose;
      moved.push([object.id, ...pose]);
    }
    return { moved, machines: this.machines.writeState() };
  }

  readSnapshot({ moved, machines }) {
    for (const [id, x, y, z, qx, qy, qz, qw] of moved) {
      const object = this.objects.get(id);
      if (object) object.goal = { p: V(x, y, z), q: Q(qx, qy, qz, qw).normalize() };
    }
    this.machines.readState(machines);
  }

  /** Kurucudan düzenli gönderilen arazi ve beton değişiklikleri. */
  flushFields() {
    const list = this.terrain.takeChanges();
    if (list.length) this.broadcast({ e: 'terrain', list });
    const cells = this.concrete.takeCells();
    if (cells.length) this.broadcast({ e: 'concrete', cells });
  }

  /** Yeni gelen oyuncuya ve kayda yazılan tam durum. */
  serialize() {
    const spawns = [];
    const native = [];
    for (const object of this.objects.values()) {
      const pose = poseArray(object.asset.position, object.asset.quaternion);
      if (!object.native) spawns.push({ e: 'spawn', id: object.id, type: object.type, options: object.options, pose, owner: object.owner, embedded: object.embedded || undefined, frozen: object.frozen || undefined, slot: object.slot });
      else if (object.toppled || object.collapsed || this.physics.get(object.asset)?.body.isDynamic()) native.push([object.id, object.toppled ? 1 : object.collapsed ? 2 : 0, ...pose]);
    }
    const patches = [...this.patches.values()].map((patch) => ({ e: 'patch', id: patch.id, obj: patch.object?.id ?? null, pose: poseArray(patch.mesh.position, patch.mesh.quaternion), size: patch.size, age: Math.round(Math.min(999, this.time - patch.born)) }));
    const bonds = [...this.bonds.values()].flatMap((bond) => [...bond.patches].map(([patch, object]) => [patch.id, object.id]));
    const cracks = [];
    for (const object of this.objects.values()) for (const [at, side, level] of object.cracks ?? []) cracks.push({ e: 'crack', id: object.id, at, side, level });
    return {
      version: 1,
      mode: this.mode,
      plan: this.plan?.serialize(),
      nextId: this.nextId,
      spawns,
      patches,
      bonds,
      cracks,
      native,
      terrain: this.terrain.allChanges(),
      cells: this.concrete.takeCells(true),
      blobs: [], // eski sürümle katılan oyuncu bu alanı bekler
      machines: this.machines.writeState(true),
      seats: this.machines.seats(),
    };
  }

  /** serialize() çıktısını boş dünyaya yükler. */
  restore(state) {
    const { sound } = this;
    this.sound = null;
    this.setMode(state.mode, state.plan?.building);
    if (this.plan) this.plan.loading = true;
    this.terrain.setHeights(state.terrain);
    this.terrain.rebuild();
    this.concrete.setCells(state.cells);
    state.spawns.forEach((event) => this.on_spawn(event));
    this.plan?.load(state.plan);
    state.patches.forEach((event) => this.on_patch(event));
    for (const event of state.cracks ?? []) {
      this.on_crack(event);
      const entry = this.physics.get(this.objects.get(event.id)?.asset);
      if (entry) entry.damage = Math.max(entry.damage, event.level * entry.asset.userData.physics.breakThreshold);
    }
    for (const [id, fate, ...pose] of state.native) {
      const object = this.objects.get(id);
      if (!object) continue;
      if (fate === 2) {
        this.on_collapse({ id });
        continue;
      }
      const entry = this.physics.get(object.asset);
      if (fate === 1) {
        this.on_topple({ id });
        if (this.authority) this.physics.release(object.asset, V(1, 0, 0));
      }
      object.asset.position.set(pose[0], pose[1], pose[2]);
      object.asset.quaternion.set(pose[3], pose[4], pose[5], pose[6]).normalize();
      object.asset.updateMatrixWorld(true);
      entry?.body.setTranslation(object.asset.position, false);
      entry?.body.setRotation(object.asset.quaternion, false);
      if (entry?.body.isDynamic()) {
        entry.body.setAngvel(V(), false);
        entry.body.setLinvel(V(), false);
      }
    }
    this.nextId = Math.max(this.nextId, state.nextId);
    this.machines.readState(state.machines, true);
    if (this.authority) {
      this.world.step(this.queue); // sorgular yeni collider'ları görsün
      this.queue.clear();
      for (const [patchId, objectId] of state.bonds) {
        const patch = this.patches.get(patchId);
        const object = this.objects.get(objectId);
        if (!patch || !object) continue;
        const own = patch.object ? this.physics.get(patch.object.asset).body : this.anchorBody;
        this.bond(patch, own, object);
      }
      for (const object of this.objects.values()) if (object.frozen) this.structures.recheck(object);
    } else state.seats.forEach((event) => this.on_seat(event));
    this.sound = sound;
  }
}

/* ========================================================================== */
/* Çatlak                                                                      */
/* ========================================================================== */

let crackShared = null;

/** Darbe noktasından dağılan ince çatlaklar; bütün levhalar aynı dokuyu paylaşır. */
function crackMaterial() {
  if (crackShared) return crackShared;
  const size = 512;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const ctx = canvas.getContext('2d');
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.lineCap = ctx.lineJoin = 'round';
  const branch = (x, y, angle, length, width) => {
    const path = new Path2D();
    path.moveTo(x, y);
    for (let left = length; left > 0; ) {
      const step = 8 + random() * 14;
      angle += (random() - 0.5) * 0.8;
      x += Math.cos(angle) * step;
      y += Math.sin(angle) * step;
      path.lineTo(x, y);
      left -= step;
      if (width > 1.4 && random() < 0.22) branch(x, y, angle + (random() < 0.5 ? -1 : 1) * (0.5 + random() * 0.6), left * 0.6, width * 0.55);
    }
    ctx.strokeStyle = 'rgba(246,240,222,.75)';
    ctx.lineWidth = width + 2.2;
    ctx.stroke(path);
    ctx.strokeStyle = 'rgba(38,29,14,.95)';
    ctx.lineWidth = width;
    ctx.stroke(path);
  };
  for (let k = 0; k < 8; k++) branch(size / 2, size / 2, (k / 8) * Math.PI * 2 + random() * 0.5, 120 + random() * 100, 3);
  const dent = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, 26);
  dent.addColorStop(0, 'rgba(236,230,214,1)');
  dent.addColorStop(0.7, 'rgba(206,196,170,.9)');
  dent.addColorStop(1, 'rgba(120,96,40,0)');
  ctx.fillStyle = dent;
  ctx.fillRect(0, 0, size, size);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  crackShared = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
  return crackShared;
}

/* ========================================================================== */
/* Toz ve kırıntı                                                              */
/* ========================================================================== */

class Dust {
  constructor(scene, count = 260) {
    this.items = Array.from({ length: count }, () => ({ life: 0, p: V(), v: V() }));
    this.puffs = new Puffs(scene);
    this.cursor = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 1 }), count);
    this.mesh.frustumCulled = false;
    this.matrix = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      this.mesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    scene.add(this.mesh);
  }

  burst(at, color, amount, spread = 0.7) {
    const tint = new THREE.Color(color);
    for (let k = 0; k < amount; k++) {
      const item = this.items[this.cursor];
      item.life = item.span = 0.5 + Math.random() * 0.6;
      item.p.set(at.x, at.y, at.z).add(V(Math.random() - 0.5, Math.random() * 0.5, Math.random() - 0.5).multiplyScalar(spread * 0.4));
      item.v.set(Math.random() - 0.5, Math.random() * 1.1 + 0.2, Math.random() - 0.5).multiplyScalar(1.5 + spread);
      item.size = 0.012 + Math.random() * 0.02 * (1 + spread);
      this.mesh.setColorAt(this.cursor, tint);
      this.cursor = (this.cursor + 1) % this.items.length;
    }
    this.mesh.instanceColor.needsUpdate = true;
    this.puffs.burst(at, tint, Math.ceil(amount * 0.45), spread);
  }

  update(dt) {
    this.puffs.update(dt);
    this.items.forEach((item, i) => {
      if (item.life <= 0) return;
      item.life -= dt;
      item.v.y -= 6 * dt;
      item.p.addScaledVector(item.v, dt);
      const size = item.life > 0 ? item.size * Math.min(1, (item.life / item.span) * 2) : 0;
      this.mesh.setMatrixAt(i, this.matrix.makeScale(size, size, size).setPosition(item.p));
      this.mesh.instanceMatrix.needsUpdate = true;
    });
  }
}

