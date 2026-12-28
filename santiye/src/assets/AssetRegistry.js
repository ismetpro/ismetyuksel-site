/**
 * AssetRegistry.js
 * ---------------------------------------------------------------------------
 * Bütün modellerin ana giriş dosyası ve Rapier3D kurulum yardımcıları.
 *
 *   import RAPIER from '@dimforge/rapier3d-compat';
 *   import { AssetRegistry, AssetPhysics } from './assets/AssetRegistry.js';
 *
 *   await RAPIER.init();
 *   await AssetRegistry.preload();
 *   const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
 *   const events = new RAPIER.EventQueue(true);
 *   const physics = new AssetPhysics(RAPIER, world);
 *
 *   const truck = AssetRegistry.create('concrete_mixer', { color: 0xffffff });
 *   truck.position.set(0, 0, 0);
 *   scene.add(truck);
 *   physics.add(truck);                          // gövde, collider'lar, tekerlekler
 *   physics.setControls(truck, { throttle: 1, steer: 0.2 });
 *
 *   // Her sabit fizik adımında, bu sırayla:
 *   physics.beforeStep();                        // sürüş ve hareketli parçalar
 *   world.step(events);
 *   physics.afterStep();                         // gövde -> mesh
 *   for (const impact of physics.collectImpacts(events)) {
 *     if (impact.broken) breakAsset(impact.asset, impact);   // sizin kırılma kodunuz
 *   }
 *
 * Bu dosya Rapier'i import etmez; motorun kendi RAPIER nesnesi dışarıdan verilir.
 * Çok oyunculuda çarpma hesabını yalnızca oda sahibi yapsın, sonucu yayınlasın.
 */

import * as THREE from 'three';
import * as Materials from './BuildingMaterials.js';
import * as Environment from './EnvironmentAndNeighborhood.js';
import { TEXTURE_NAMES, preloadTextures } from './ProceduralTextures.js';
import * as Tools from './ToolsAndChair.js';
import * as Vehicles from './VehiclesAndMachines.js';
import * as Worker from './WorkerCharacter.js';

/* ========================================================================== */
/* 1. ASSET TABLOSU                                                            */
/* ========================================================================== */

const definitions = new Map();
const define = (id, category, create) => definitions.set(id, { category, create });

define('brick', 'material', Materials.createBrick);
define('brick_debris', 'material', Materials.createBrickDebrisSet);
define('mortar_patch', 'material', Materials.createMortarPatch);
define('steel_ibeam', 'material', (options) => Materials.createSteelBar('ibeam', options));
define('rebar', 'material', (options) => Materials.createSteelBar('rebar', options));
define('aac_block', 'material', Materials.createAACBlock);
define('aac_debris', 'material', Materials.createAACDebrisSet);
define('bordex_panel', 'material', Materials.createBordexPanel);
define('wood_beam', 'material', Materials.createWoodBeam);
define('concrete', 'material', Materials.createConcreteAssets);

define('trowel', 'tool', Tools.createTrowel);
define('sledgehammer', 'tool', Tools.createSledgehammer);
define('cutting_saw', 'tool', Tools.createCuttingSaw);
define('shovel', 'tool', Tools.createShovel);
define('contractor_chair', 'tool', Tools.createContractorChair); // eski kayıtlar için
define('ladder', 'tool', Tools.createLadder);
define('hammer', 'tool', Tools.createHammer);

define('worker_character', 'character', Worker.createWorkerCharacter);

define('wheelbarrow', 'vehicle', Vehicles.createWheelbarrow);
define('concrete_mixer', 'vehicle', Vehicles.createConcreteMixer);
define('concrete_pump', 'vehicle', Vehicles.createConcretePump);
define('excavator', 'vehicle', Vehicles.createExcavator);

for (const kind of Environment.TREE_KINDS) define(`tree_${kind}`, 'environment', (options) => Environment.createTree(kind, options));
define('neighbor_house_two_story', 'environment', Environment.createTwoStoryHouse);
define('neighbor_house_single_story', 'environment', Environment.createSingleStoryHouse);
define('wooden_pallet', 'environment', Environment.createWoodenPallet);
for (const id of Environment.STACK_IDS) {
  const kind = id.slice(id.indexOf('_') + 1);
  define(id, 'environment', (options) => Environment.createMaterialStack({ ...options, kind }));
}
define('site_fence', 'environment', Environment.createSiteFence);
define('traffic_cone', 'environment', Environment.createTrafficCone);
define('utility_pole', 'environment', Environment.createUtilityPole);
define('power_line', 'environment', ({ from, to, ...options }) => {
  if (!from || !to) throw new Error('AssetRegistry: power_line için { from, to } olarak iki utility_pole verin.');
  return Environment.createPowerLine(from, to, options);
});
for (const kind of Environment.ROAD_KINDS) define(`road_${kind}`, 'environment', (options) => Environment.createRoadModule({ ...options, kind }));
for (const kind of Environment.SIDEWALK_KINDS) define(`sidewalk_${kind}`, 'environment', (options) => Environment.createSidewalkModule({ ...options, kind }));
define('neighborhood', 'environment', Environment.createNeighborhood);

/** Şartnamedeki kısa adlar. */
const ALIASES = Object.freeze({
  steel_bar: 'steel_ibeam',
  mortar: 'mortar_patch',
  worker: 'worker_character',
  road: 'road_straight',
  sidewalk: 'sidewalk_straight',
});

/**
 * 10 slotlu hotbar. `held` elde görünen model, `placed` dünyaya bırakılan modeldir
 * (null: yalnızca alet). Slot 4 iki çelik arasında `variants` ile değişir.
 */
export const HOTBAR = Object.freeze(
  [
    { slot: 1, label: 'Tuğla', held: 'brick', placed: 'brick' },
    { slot: 2, label: 'Harç', held: 'trowel', placed: 'mortar_patch' },
    { slot: 3, label: 'Balyoz', held: 'sledgehammer', placed: null, variants: ['sledgehammer', 'hammer'] },
    { slot: 4, label: 'Çelik bar', held: 'steel_ibeam', placed: 'steel_ibeam', variants: ['steel_ibeam', 'rebar'] },
    { slot: 5, label: 'Gaz beton', held: 'aac_block', placed: 'aac_block' },
    { slot: 6, label: 'Bordex', held: 'bordex_panel', placed: 'bordex_panel' },
    { slot: 7, label: 'Ahşap kiriş', held: 'wood_beam', placed: 'wood_beam' },
    { slot: 8, label: 'Kesme aleti', held: 'cutting_saw', placed: null },
    { slot: 9, label: 'Kürek', held: 'shovel', placed: null },
    { slot: 0, label: 'Merdiven', held: 'ladder', placed: 'ladder' },
  ].map((entry) => Object.freeze(entry))
);

function resolve(id) {
  const key = ALIASES[id] ?? id;
  const definition = definitions.get(key);
  if (!definition) throw new Error(`AssetRegistry: bilinmeyen asset "${id}". Geçerli: ${[...definitions.keys()].join(', ')}`);
  return definition;
}

/* ========================================================================== */
/* 2. REGISTRY                                                                 */
/* ========================================================================== */

export const AssetRegistry = Object.freeze({
  hotbar: HOTBAR,

  /** Modeli üretir. options doğrudan ilgili fabrikaya gider. */
  create(id, options = {}) {
    return resolve(id).create(options);
  },

  has: (id) => definitions.has(ALIASES[id] ?? id),

  /** Kayıtlı adlar; category verilirse yalnızca o kategori. */
  ids: (category) => [...definitions].filter(([, entry]) => !category || entry.category === category).map(([id]) => id),

  categoryOf: (id) => resolve(id).category,

  /** Tuşa (0-9) karşılık gelen hotbar kaydı. */
  slot: (slot) => HOTBAR.find((entry) => entry.slot === slot) ?? null,

  /** FPS elinde tutulacak model: camera.add(AssetRegistry.createViewmodel('brick')). */
  createViewmodel(id, options = {}) {
    return Materials.mountViewmodel(this.create(id, options));
  },

  /**
   * Oyuna girmeden dokuları ve paylaşılan geometrileri hazırlar; ilk yerleştirmede takılma olmaz.
   * @param {(progress:number) => void} [onProgress] 0..1
   */
  async preload(ids = ['brick', 'brick_debris', 'mortar_patch', 'steel_ibeam', 'rebar', 'aac_block', 'aac_debris', 'bordex_panel', 'wood_beam', 'trowel', 'sledgehammer', 'cutting_saw', 'shovel', 'ladder', 'hammer'], onProgress) {
    await preloadTextures(TEXTURE_NAMES, () => {});
    for (const [index, id] of ids.entries()) {
      this.dispose(this.create(id));
      onProgress?.((index + 1) / ids.length);
      await new Promise((done) => setTimeout(done));
    }
  },

  /**
   * Modeli sahneden çıkarır ve yalnızca ona ait GPU kaynaklarını siler. Paylaşılan
   * geometrilerin adı (önbellek anahtarı) vardır ve korunur. Önce physics.remove çağırın.
   */
  dispose(asset) {
    const { assetId, assets, powerLines, controls } = asset.userData;
    assets?.slice().forEach((child) => this.dispose(child));
    powerLines?.forEach((line) => this.dispose(line));
    asset.removeFromParent();
    if (assetId === 'concrete') return controls.dispose();
    if (assetId === 'worker_character') return Worker.disposeWorker(asset);
    if (asset.userData.fade) return Materials.disposeDebrisSet(asset);
    asset.traverse((object) => {
      if (!object.isMesh) return;
      if (object.isInstancedMesh) object.dispose();
      if (!object.geometry.name) object.geometry.dispose();
    });
    return undefined;
  },
});

/* ========================================================================== */
/* 3. COLLIDER VE GÖVDE TANIMLARI                                              */
/* ========================================================================== */

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const plain = ({ x, y, z }) => ({ x, y, z });
const plainQuat = ({ x, y, z, w }) => ({ x, y, z, w });
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const UNIT = vec(1, 1, 1);

/** userData.colliders içindeki bir kaydı Rapier ColliderDesc'e çevirir. */
export function createColliderDesc(RAPIER, collider, physics = {}) {
  const [x, y, z] = collider.halfExtents;
  let desc;
  if (collider.shape === 'cuboid') desc = RAPIER.ColliderDesc.cuboid(x, y, z);
  else if (collider.shape === 'cylinder') desc = RAPIER.ColliderDesc.cylinder(y, x);
  else if (collider.shape === 'ball') desc = RAPIER.ColliderDesc.ball(x);
  else throw new Error(`createColliderDesc: bilinmeyen şekil "${collider.shape}"`);
  const [ox, oy, oz] = collider.offset;
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...collider.rotationEuler));
  desc.setTranslation(ox, oy, oz).setRotation(plainQuat(rotation));
  return applySurface(desc, physics, collider.mass);
}

function applySurface(desc, { friction = 0.7, restitution = 0 }, mass) {
  desc.setFriction(friction).setRestitution(restitution);
  if (Number.isFinite(mass)) desc.setMass(mass);
  return desc;
}

/**
 * Modelin bütün collider'ları: [{ name, desc }]. Hacmi sıfır olanlar (boş yığın, boş
 * beton kalıbı) atlanır. Moloz parçalarında dışbükey zarf kullanılır.
 */
export function createColliderDescs(RAPIER, { colliders, physics, hullPoints }) {
  if (hullPoints) {
    const hull = RAPIER.ColliderDesc.convexHull(hullPoints);
    if (hull) return [{ name: 'hull', desc: applySurface(hull, physics, physics.mass) }];
  }
  return colliders
    .filter((collider) => Materials.colliderVolume(collider) > 1e-9)
    .map((collider) => ({ name: collider.name ?? collider.shape, desc: createColliderDesc(RAPIER, collider, physics) }));
}

/** physics.bodyType, ccdEnabled ve sönümlerden RigidBodyDesc üretir. */
export function createBodyDesc(RAPIER, physics, bodyType = physics.bodyType) {
  const factory = { dynamic: 'dynamic', fixed: 'fixed', kinematicPosition: 'kinematicPositionBased' }[bodyType];
  if (!factory) throw new Error(`createBodyDesc: bilinmeyen bodyType "${bodyType}"`);
  const desc = RAPIER.RigidBodyDesc[factory]();
  if (physics.ccdEnabled) desc.setCcdEnabled(true);
  if (physics.linearDamping) desc.setLinearDamping(physics.linearDamping);
  if (physics.angularDamping) desc.setAngularDamping(physics.angularDamping);
  return desc;
}

/* ========================================================================== */
/* 4. ÇARPMA HASARI                                                            */
/* ========================================================================== */

/**
 * İki cismin çarpışması. Enerji, sertlikle ters orantılı paylaşılır: yumuşak olan
 * çoğunu yutar. Yerinden oynamayan cisim için mass: Infinity verin.
 *
 *   m = m1·m2 / (m1 + m2)     J = m·v (N·s)     E = ½·m·v² (J)
 *   hasar1 = E · sertlik2 / (sertlik1 + sertlik2)
 *
 * @returns {{ impulse:number, energy:number, damage:number, otherDamage:number }}
 *   damage ilk cismin, otherDamage ikincinin yuttuğu enerjidir; breakThreshold ile kıyaslanır.
 */
export function computeImpact({ speed, mass, hardness, otherMass = Infinity, otherHardness = 5 }) {
  const inverse = 1 / mass + 1 / otherMass;
  const reduced = inverse > 0 ? 1 / inverse : 0;
  const energy = 0.5 * reduced * speed * speed;
  const share = otherHardness / (hardness + otherHardness);
  return { impulse: reduced * speed, energy, damage: energy * share, otherDamage: energy * (1 - share) };
}

const MIN_IMPACT_SPEED = 0.6;
/** Eşiğin bu oranından zayıf darbeler iz bırakmaz; üstündekiler birikir. */
const DAMAGE_FLOOR = 0.12;
/** Kayıtsız collider'lar (motorun kendi arazisi) için sertlik: toprak. */
const TERRAIN_HARDNESS = 1.5;

/* ========================================================================== */
/* 5. FİZİK DÜNYASI KÖPRÜSÜ                                                    */
/* ========================================================================== */

const FIRST_MACHINE_BIT = 8;
const GRAVITY = 9.81;
const DRIVE = Object.freeze({ acceleration: 2.6, brake: 0.09, parkingBrake: 0.03, topSpeed: 13, reverseSpeed: 4, trackSpeed: 1.5 });

/** Çarpışma grubu: üst 16 bit üyelik, alt 16 bit filtre. */
const interactionGroups = (membership, filter) => ((membership << 16) | filter) >>> 0;

/**
 * Modeller ile bir Rapier dünyası arasındaki köprü. add() ile döndürülen kayıt:
 *   { asset, body, colliders: [{ name, collider }], parts: Map(ad -> gövde), vehicle, wheelBody, damage, broken }
 *
 * - Dinamik gövde mesh'i, kinematik gövde ise mesh'in konumunu izler.
 * - Makinelerin partBodies parçaları kinematik gövdedir; setVehicleJoints ile
 *   oynattığınız bom, kepçe ve oluk kendiliğinden fiziğe geçer.
 * - Her makine 8-15 arası bir çarpışma biti alır. Kendi collider'larınızda
 *   filtreyi 0xffff bırakın; dokuzuncu makine bitleri paylaşmaya başlar.
 */
export class AssetPhysics {
  constructor(RAPIER, world) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.entries = new Map();
    this.owners = new Map();
    this.motion = new Map();
    this.machineBits = new Array(8).fill(0);
  }

  /** Modelin kaydı; fiziğe eklenmediyse undefined. */
  get(asset) {
    return this.entries.get(asset);
  }

  /** Collider handle'ından model: ışın testi ve kendi olaylarınız için. */
  assetOf(colliderHandle) {
    return this.owners.get(colliderHandle)?.entry.asset ?? null;
  }

  /**
   * Modeli bulunduğu dünya konumunda fiziğe ekler; önce konumlandırıp sahneye koyun.
   * createNeighborhood ve moloz setlerinde içindeki bütün modelleri ekler.
   * @param {{ bodyType?: string }} [options] sözleşmedeki bodyType'ı ezer; çok oyunculuda
   *   konuğun kopyaları için 'fixed' ya da 'kinematicPosition' verin
   */
  add(asset, { bodyType } = {}) {
    if (this.entries.has(asset)) throw new Error(`AssetPhysics: "${asset.userData.assetId}" zaten ekli.`);
    const { userData } = asset;
    const members = this.members(asset);
    members.forEach((member) => this.add(member, { bodyType }));
    if (userData.colliders.length === 0) return null;

    const entry = { asset, body: null, colliders: [], parts: new Map(), vehicle: null, wheelBody: null, joint: null, damage: 0, broken: false, groups: null, machine: -1, controls: null };
    const pose = this.poseOf(asset);
    const desc = createBodyDesc(this.RAPIER, userData.physics, bodyType);
    entry.body = this.spawn(desc, pose);
    if (userData.partBodies && !userData.wheelJoint) this.claimMachineBit(entry);
    this.entries.set(asset, entry);
    this.attachColliders(entry);

    // Ağdaki kopyalar (bodyType: 'fixed' | 'kinematicPosition') sürülmez, yalnızca konum izler.
    const driven = entry.body.isDynamic();
    if (userData.wheelJoint) {
      if (driven) this.addJointedWheel(entry, pose);
    } else if (userData.partBodies) {
      for (const [name, part] of Object.entries(userData.partBodies)) this.addPart(entry, name, part);
      if (driven) entry.controls = { throttle: 0, steer: 0, brake: 0, left: 0, right: 0 };
      if (driven && userData.wheels) this.addVehicleController(entry);
    }
    return entry;
  }

  /** Gövdeleri, eklemleri ve araç denetleyicisini siler; mesh'e dokunmaz. */
  remove(asset) {
    this.members(asset).forEach((member) => this.remove(member));
    const entry = this.entries.get(asset);
    if (!entry) return;
    if (entry.vehicle) this.world.removeVehicleController(entry.vehicle);
    for (const body of [entry.body, entry.wheelBody, ...entry.parts.values()]) {
      if (!body) continue;
      for (let i = 0; i < body.numColliders(); i++) this.owners.delete(body.collider(i).handle);
      this.motion.delete(body.handle);
      this.world.removeRigidBody(body);
    }
    if (entry.machine >= 0) this.machineBits[entry.machine]--;
    this.entries.delete(asset);
  }

  /** userData.colliders değişince (setStackCount, beton seviyesi) çağırın. */
  rebuildColliders(asset) {
    const entry = this.require(asset);
    this.removeColliders(asset);
    this.attachColliders(entry);
    if (entry.body.isDynamic()) entry.body.wakeUp();
  }

  /**
   * Ada göre collider siler; ad verilmezse hepsini. Kazılabilir araziye geçerken:
   * physics.removeColliders(neighborhood, 'lot').
   */
  removeColliders(asset, name) {
    const entry = this.require(asset);
    entry.colliders = entry.colliders.filter((item) => {
      if (name !== undefined && item.name !== name) return true;
      this.owners.delete(item.collider.handle);
      this.world.removeCollider(item.collider, true);
      return false;
    });
  }

  /**
   * Kamyon: throttle -1..1 (geri/ileri), steer radyan (pozitif sola), brake 0..1.
   * Ekskavatör: left ve right -1..1, palet başına. Verilmeyenler değişmez.
   */
  setControls(asset, controls) {
    const entry = this.require(asset);
    if (!entry.controls) throw new Error(`"${asset.userData.assetId}" sürülebilir bir makine değil.`);
    Object.assign(entry.controls, controls);
    entry.body.wakeUp();
  }

  /** world.step'ten hemen önce. */
  beforeStep() {
    const dt = this.world.timestep;
    for (const entry of this.entries.values()) {
      const { asset, body } = entry;
      if (body.isFixed()) continue;
      if (body.isKinematic()) this.follow(body, this.poseOf(asset), dt);
      else this.remember(body);
      if (entry.wheelBody) this.remember(entry.wheelBody);
      entry.parts.forEach((part, name) => this.follow(part, this.partPose(entry, name), dt));
      if (entry.vehicle) this.driveWheels(entry, dt);
      else if (asset.userData.tracks && entry.controls) this.driveTracks(entry, dt);
    }
  }

  /** world.step'ten hemen sonra: dinamik gövdeleri mesh'lere işler. */
  afterStep() {
    const dt = this.world.timestep;
    for (const entry of this.entries.values()) {
      const { asset, body } = entry;
      if (!body.isDynamic() || body.isSleeping()) continue;
      const matrix = new THREE.Matrix4().compose(vec().copy(body.translation()), new THREE.Quaternion().copy(body.rotation()), UNIT);
      if (asset.parent) {
        asset.parent.updateWorldMatrix(true, false);
        matrix.premultiply(asset.parent.matrixWorld.clone().invert());
      }
      matrix.decompose(asset.position, asset.quaternion, vec());
      asset.updateMatrixWorld(true);
      if (asset.userData.wheels || asset.userData.tracks) this.animateRunningGear(entry, dt);
    }
  }

  /**
   * world.step'in çarpışma olaylarını okur, hasarı hesaplar. Ağaç ve direk kendiliğinden
   * sallanır ya da devrilir; kırılan diğer modeller için dönüşteki `broken` kaydına bakın.
   * @returns {Array<{asset, other, part, point, normal, speed, impulse, force, energy, damage, ratio, broken}>}
   *   normal: darbenin asset'i ittiği yön. ratio: birikmiş hasar / breakThreshold. broken bir kez true olur.
   */
  collectImpacts(eventQueue) {
    // İki model birçok collider ile değebilir; adım başına en sert temas sayılır.
    const strongest = new Map();
    eventQueue.drainCollisionEvents((handleA, handleB, started) => {
      if (!started) return;
      const a = this.owners.get(handleA);
      const b = this.owners.get(handleB);
      if ((!a && !b) || a?.entry === b?.entry) return;
      const contact = this.measureContact(handleA, handleB, a, b);
      if (!contact || contact.speed < MIN_IMPACT_SPEED) return;
      const ids = [a?.entry.body.handle ?? -1, b?.entry.body.handle ?? -1].sort((p, q) => p - q);
      const key = ids.join(':');
      if (!strongest.has(key) || strongest.get(key).energy < contact.energy) strongest.set(key, contact);
    });
    const impacts = [];
    for (const { a, b, point, normal, ...result } of strongest.values()) {
      const { damage, otherDamage, ...shared } = result;
      if (a) impacts.push(this.applyDamage(a.entry.asset, damage, { ...shared, point, normal, part: a.part, other: b?.entry.asset ?? null }));
      if (b) impacts.push(this.applyDamage(b.entry.asset, otherDamage, { ...shared, point, normal: normal.clone().negate(), part: b.part, other: a?.entry.asset ?? null }));
    }
    return impacts;
  }

  /**
   * Alet darbesi (balyoz). mass vuran kafanın kütlesi (strike.headMass), velocity dünya hızıdır.
   * Hedef yere ya da duvara dayandığı için kafanın enerjisinin tamamı (½·m·v²) hasara gider.
   * Dönen kayıt collectImpacts ile aynıdır.
   */
  strike(asset, { mass, velocity, point }) {
    const { physics } = asset.userData;
    const { body } = this.require(asset);
    const speed = velocity.length();
    const normal = velocity.clone().normalize();
    const { impulse } = computeImpact({ speed, mass: body.isDynamic() ? physics.mass : Infinity, hardness: physics.hardness, otherMass: mass });
    const energy = 0.5 * mass * speed * speed;
    if (body.isDynamic()) body.applyImpulseAtPoint(plain(normal.clone().multiplyScalar(impulse)), plain(point), true);
    return this.applyDamage(asset, energy, { point, normal, speed, impulse, force: impulse / this.world.timestep, energy, part: null, other: null });
  }

  /** Hasarı biriktirir, eşik aşılınca broken döndürür; ağacı sallar, devrilebileni devirir. */
  applyDamage(asset, damage, details) {
    const entry = this.require(asset);
    const { physics, toppleable, sway } = asset.userData;
    const hit = damage / physics.breakThreshold;
    if (hit >= DAMAGE_FLOOR) entry.damage += damage;
    const ratio = entry.damage / physics.breakThreshold;
    const broken = !entry.broken && ratio >= 1;
    if (broken) {
      entry.broken = true;
      if (toppleable) this.release(asset, details.normal);
    } else if (sway && entry.body.isFixed()) {
      Environment.hitTree(asset, details.normal, clamp(hit * 1.5, 0, 1));
    }
    return { asset, damage, ratio, broken, ...details };
  }

  /** Sabit ağacı ya da direği kökünden koparır ve verilen dünya yönüne devirir. */
  release(asset, direction) {
    const entry = this.require(asset);
    if (!asset.userData.toppleable) throw new Error(`"${asset.userData.assetId}" devrilebilir değil.`);
    if (!entry.body.isFixed()) return;
    const { parts } = asset.userData;
    parts.sway_pivot?.rotation.set(0, 0, 0);
    parts.crown_pivot?.rotation.set(0, 0, 0);
    entry.body.setBodyType(this.RAPIER.RigidBodyType.Dynamic, true);
    entry.body.setAngularDamping(0.35);
    entry.colliders.forEach(({ collider }) => collider.setActiveEvents(this.RAPIER.ActiveEvents.COLLISION_EVENTS));
    const flat = vec(direction.x, 0, direction.z);
    if (flat.lengthSq() < 1e-6) flat.set(1, 0, 0);
    const spin = vec(0, 1, 0).cross(flat.normalize()).multiplyScalar(0.55);
    const arm = vec().copy(entry.body.worldCom()).sub(entry.body.translation());
    entry.body.setAngvel(plain(spin), true);
    entry.body.setLinvel(plain(spin.clone().cross(arm)), true);
  }

  /* ---------------------------------------------------------------------- */
  /* Kurulum ayrıntıları                                                     */
  /* ---------------------------------------------------------------------- */

  require(asset) {
    const entry = this.entries.get(asset);
    if (!entry) throw new Error(`AssetPhysics: "${asset.userData.assetId}" fiziğe eklenmemiş.`);
    return entry;
  }

  members(asset) {
    const { assets, fade, parts } = asset.userData;
    return assets ?? (fade ? parts.chunks : []);
  }

  poseOf(object) {
    object.updateWorldMatrix(true, false);
    const pose = { position: vec(), quaternion: new THREE.Quaternion() };
    object.matrixWorld.decompose(pose.position, pose.quaternion, vec());
    return pose;
  }

  spawn(desc, { position, quaternion }) {
    return this.world.createRigidBody(desc.setTranslation(position.x, position.y, position.z).setRotation(plainQuat(quaternion)));
  }

  attach(entry, body, descs, part) {
    const { ActiveEvents, ActiveCollisionTypes } = this.RAPIER;
    return descs.map(({ name, desc }) => {
      if (entry.groups !== null) desc.setCollisionGroups(entry.groups);
      if (!body.isFixed()) desc.setActiveEvents(ActiveEvents.COLLISION_EVENTS);
      // Kepçe eve ya da başka makinenin koluna değince de olay gelsin.
      if (part !== null) desc.setActiveCollisionTypes(ActiveCollisionTypes.DEFAULT | ActiveCollisionTypes.KINEMATIC_FIXED | ActiveCollisionTypes.KINEMATIC_KINEMATIC);
      const collider = this.world.createCollider(desc, body);
      this.owners.set(collider.handle, { entry, body, part });
      return { name, collider };
    });
  }

  attachColliders(entry) {
    entry.colliders = this.attach(entry, entry.body, createColliderDescs(this.RAPIER, entry.asset.userData), null);
  }

  /** Aynı makinenin şasisi ve parçaları birbirine değmesin diye ortak bit. */
  claimMachineBit(entry) {
    entry.machine = this.machineBits.indexOf(Math.min(...this.machineBits));
    this.machineBits[entry.machine]++;
    const bit = 1 << (FIRST_MACHINE_BIT + entry.machine);
    entry.groups = interactionGroups(bit, 0xffff & ~bit);
  }

  addPart(entry, name, { colliders }) {
    const { physics } = entry.asset.userData;
    const body = this.spawn(createBodyDesc(this.RAPIER, {}, 'kinematicPosition'), this.poseOf(entry.asset.userData.parts[name]));
    entry.parts.set(name, body);
    this.attach(entry, body, createColliderDescs(this.RAPIER, { colliders, physics }), name);
  }

  /** El arabası: gerçek tekerlek gövdesi ve dönel eklem. */
  addJointedWheel(entry, pose) {
    const { wheelJoint, partBodies, physics } = entry.asset.userData;
    const anchor = vec(...wheelJoint.anchor);
    const position = anchor.clone().applyQuaternion(pose.quaternion).add(pose.position);
    entry.wheelBody = this.spawn(createBodyDesc(this.RAPIER, physics, 'dynamic'), { position, quaternion: pose.quaternion });
    this.attach(entry, entry.wheelBody, createColliderDescs(this.RAPIER, { colliders: partBodies.wheel.colliders, physics: { friction: 0.95, restitution: 0.05 } }), null);
    const data = this.RAPIER.JointData.revolute(plain(anchor), plain(vec()), plain(vec(...wheelJoint.axis)));
    entry.joint = this.world.createImpulseJoint(data, entry.body, entry.wheelBody, true);
    entry.joint.setContactsEnabled(false);
  }

  addVehicleController(entry) {
    const { wheels, physics } = entry.asset.userData;
    const vehicle = this.world.createVehicleController(entry.body);
    vehicle.indexUpAxis = 1;
    vehicle.setIndexForwardAxis = 2;
    wheels.forEach((wheel, i) => {
      vehicle.addWheel(plain(vec(...wheel.connection)), { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, wheel.suspensionRestLength, wheel.radius);
      vehicle.setWheelSuspensionStiffness(i, wheel.suspensionStiffness);
      vehicle.setWheelSuspensionCompression(i, wheel.suspensionCompression);
      vehicle.setWheelSuspensionRelaxation(i, wheel.suspensionRelaxation);
      vehicle.setWheelFrictionSlip(i, wheel.frictionSlip);
      vehicle.setWheelMaxSuspensionForce(i, physics.mass * GRAVITY * 3);
    });
    entry.vehicle = vehicle;
  }

  /* ---------------------------------------------------------------------- */
  /* Adım ayrıntıları                                                        */
  /* ---------------------------------------------------------------------- */

  /** Çarpma öncesi hız: olaylar adım bittikten sonra, hız değişmişken okunur. */
  remember(body) {
    this.motion.set(body.handle, { linear: vec().copy(body.linvel()), angular: vec().copy(body.angvel()), centre: vec().copy(body.worldCom()) });
  }

  /** Kinematik gövdeyi hedefe götürür ve hızını kaydeder. */
  follow(body, { position, quaternion }, dt) {
    const from = vec().copy(body.translation());
    const turn = quaternion.clone().multiply(new THREE.Quaternion().copy(body.rotation()).invert());
    if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
    this.motion.set(body.handle, {
      linear: position.clone().sub(from).divideScalar(dt),
      angular: vec(turn.x, turn.y, turn.z).multiplyScalar(2 / dt),
      centre: from,
    });
    body.setNextKinematicTranslation(plain(position));
    body.setNextKinematicRotation(plainQuat(quaternion));
  }

  /** Parçanın pozu şasi gövdesine göre; elde tutulan hortum başlığı gibi sahnedeki yerine göre de olabilir. */
  partPose({ asset, body }, name) {
    const part = asset.userData.parts[name];
    let root = part.parent;
    while (root && root !== asset) root = root.parent;
    if (!root) return this.poseOf(part);
    part.updateWorldMatrix(true, false);
    const chassis = new THREE.Matrix4().compose(vec().copy(body.translation()), new THREE.Quaternion().copy(body.rotation()), UNIT);
    const matrix = chassis.multiply(asset.matrixWorld.clone().invert()).multiply(part.matrixWorld);
    const pose = { position: vec(), quaternion: new THREE.Quaternion() };
    matrix.decompose(pose.position, pose.quaternion, vec());
    return pose;
  }

  forwardSpeed(body) {
    const forward = vec(0, 0, -1).applyQuaternion(new THREE.Quaternion().copy(body.rotation()));
    return { forward, speed: forward.dot(body.linvel()) };
  }

  driveWheels(entry, dt) {
    const { asset, body, vehicle, controls, groups } = entry;
    const { wheels, parts, physics } = asset.userData;
    const { speed } = this.forwardSpeed(body);
    const throttle = clamp(controls.throttle, -1, 1);
    const limit = throttle >= 0 ? DRIVE.topSpeed : DRIVE.reverseSpeed;
    const fade = clamp(1 - (speed * Math.sign(throttle)) / limit, 0, 1);
    const driven = wheels.filter((wheel) => wheel.driven).length;
    const force = (throttle * fade * DRIVE.acceleration * physics.mass) / driven;
    const parked = throttle === 0 ? DRIVE.parkingBrake : 0;
    const brake = Math.max(parked, clamp(controls.brake, 0, 1) * DRIVE.brake) * (physics.mass / wheels.length);
    Vehicles.driveVehicle(asset, { steer: controls.steer });
    wheels.forEach((wheel, i) => {
      vehicle.setWheelEngineForce(i, wheel.driven ? -force : 0);
      vehicle.setWheelBrake(i, brake);
      if (wheel.steerPart) vehicle.setWheelSteering(i, parts[wheel.steerPart].rotation.y);
    });
    vehicle.updateVehicle(dt, this.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups);
  }

  /** Paletler hedef hıza, zeminin tutabildiği kadar itme ile ulaşır; dururken sürtünme tutar. */
  driveTracks(entry, dt) {
    const { asset, body, controls, colliders } = entry;
    const { tracks } = asset.userData;
    const { CoefficientCombineRule } = this.RAPIER;
    const left = clamp(controls.left, -1, 1) * DRIVE.trackSpeed;
    const right = clamp(controls.right, -1, 1) * DRIVE.trackSpeed;
    const moving = left !== 0 || right !== 0;
    if (tracks.moving !== moving) {
      tracks.moving = moving;
      for (const { collider } of colliders) {
        collider.setFriction(moving ? 0 : asset.userData.physics.friction);
        collider.setFrictionCombineRule(moving ? CoefficientCombineRule.Min : CoefficientCombineRule.Average);
      }
    }
    if (!moving) return;
    let grounded = false;
    for (const { collider } of colliders) this.world.contactPairsWith(collider, () => { grounded = true; });
    if (!grounded) return;
    const grip = 0.8 * GRAVITY * dt;
    const { forward, speed } = this.forwardSpeed(body);
    const side = forward.clone().cross(vec(0, 1, 0)).normalize();
    const push = forward.clone().multiplyScalar(clamp((left + right) / 2 - speed, -grip, grip));
    push.addScaledVector(side, clamp(-side.dot(body.linvel()), -grip, grip));
    body.applyImpulse(plain(push.multiplyScalar(body.mass())), true);
    const spin = body.angvel();
    const yaw = (right - left) / tracks.gauge;
    body.setAngvel({ x: spin.x, y: spin.y + clamp(yaw - spin.y, -4 * dt, 4 * dt), z: spin.z }, true);
  }

  /** Teker ve paletlerin görseli, gövdenin gerçek hareketinden. */
  animateRunningGear({ asset, body, vehicle, wheelBody }, dt) {
    const { wheels, parts, tracks } = asset.userData;
    const { speed } = this.forwardSpeed(body);
    if (tracks) {
      const turn = (body.angvel().y * tracks.gauge) / 2;
      if (Math.abs(speed) + Math.abs(turn) > 0.01) Vehicles.driveTracks(asset, { left: (speed - turn) * dt, right: (speed + turn) * dt });
      return;
    }
    if (wheelBody) {
      const spin = new THREE.Quaternion().copy(body.rotation()).invert().multiply(new THREE.Quaternion().copy(wheelBody.rotation()));
      parts.wheel.quaternion.copy(spin);
      return;
    }
    Vehicles.driveVehicle(asset, { distance: speed * dt });
    wheels.forEach((wheel, i) => {
      parts[wheel.steerPart ?? wheel.part].position.y = wheel.connection[1] - vehicle.wheelSuspensionLength(i);
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Temas ölçümü                                                            */
  /* ---------------------------------------------------------------------- */

  velocityAt(owner, point) {
    const motion = owner && !owner.body.isFixed() ? this.motion.get(owner.body.handle) : null;
    if (!motion) return vec();
    return motion.angular.clone().cross(point.clone().sub(motion.centre)).add(motion.linear);
  }

  /** Çarpan parçanın arkasındaki kütle: makine yürüyorsa tamamı, yalnızca kolu savruluyorsa o parça. */
  strikingMass(owner, point, normal) {
    if (!owner || owner.body.isFixed()) return Infinity;
    const { physics, partBodies } = owner.entry.asset.userData;
    if (owner.part === null) return physics.mass;
    const own = Math.abs(this.velocityAt(owner, point).dot(normal));
    const chassis = Math.abs(this.velocityAt({ body: owner.entry.body }, point).dot(normal));
    return THREE.MathUtils.lerp(partBodies[owner.part].mass, physics.mass, own > 1e-3 ? clamp(chassis / own, 0, 1) : 0);
  }

  measureContact(handleA, handleB, a, b) {
    const colliderA = this.world.getCollider(handleA);
    const colliderB = this.world.getCollider(handleB);
    if (!colliderA || !colliderB || colliderA.isSensor() || colliderB.isSensor()) return null;
    let normal = null;
    let point = null;
    this.world.contactPair(colliderA, colliderB, (manifold, flipped) => {
      if (normal || manifold.numContacts() === 0) return;
      // Manifold normali birinci cisimden ikinciye bakar; biz A'yı iten yönü istiyoruz.
      normal = vec().copy(manifold.normal()).multiplyScalar(flipped ? 1 : -1);
      if (manifold.numSolverContacts() > 0) point = vec().copy(manifold.solverContactPoint(0));
      else {
        const local = flipped ? manifold.localContactPoint2(0) : manifold.localContactPoint1(0);
        point = vec().copy(local).applyQuaternion(new THREE.Quaternion().copy(colliderA.rotation())).add(colliderA.translation());
      }
    });
    if (!normal) return null;
    const speed = Math.abs(this.velocityAt(a, point).sub(this.velocityAt(b, point)).dot(normal));
    const result = computeImpact({
      speed,
      mass: this.strikingMass(a, point, normal),
      hardness: a?.entry.asset.userData.physics.hardness ?? TERRAIN_HARDNESS,
      otherMass: this.strikingMass(b, point, normal),
      otherHardness: b?.entry.asset.userData.physics.hardness ?? TERRAIN_HARDNESS,
    });
    return { a, b, point, normal, speed, force: result.impulse / this.world.timestep, ...result };
  }
}
