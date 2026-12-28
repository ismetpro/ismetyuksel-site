/** İş makinaları: binme, sürüş, kazı, el arabası ve beton akışı. */
import * as THREE from 'three';
import { AssetRegistry } from '../assets/AssetRegistry.js';
import { createConcreteAssets } from '../assets/BuildingMaterials.js';
import {
  dockNozzle,
  driveTracks,
  driveVehicle,
  followNozzle,
  setBucketLoad,
  setHopperFill,
  setJoysticks,
  setOutriggers,
  setTrayFill,
  setVehicleJoints,
  spinAgitator,
  spinMixerDrum,
} from '../assets/VehiclesAndMachines.js';
import { PLAYER_BIT, without } from './groups.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const clamp = THREE.MathUtils.clamp;
const r3 = (v) => Math.round(v * 1000) / 1000;
const axis = (v) => (Number.isFinite(v) ? clamp(v, -1, 1) : 0);

const PARKING = [
  ['wheelbarrow', 'el_arabasi', -6.6, 2.4, 0.6],
  ['concrete_mixer', 'mikser', 8.2, -1.5, 0],
  ['concrete_pump', 'pompa', 3.6, -1.5, 0],
  ['excavator', 'ekskavator', -3.2, 3.2, 0.3],
];
/** Klasik modda bina yeri boşalsın diye. */
const CLASSIC_PARKING = { wheelbarrow: [-0.4, 2.2, 0], excavator: [0.6, 5.6, -Math.PI / 2] };
const FLOW = Object.freeze({ mixer: 0.07, filling: 0.2, nozzle: 0.09 });
/** Hazne, görünen hacminin bu kadar katı beton basar; mikser sık sık yanaşmasın. */
const HOPPER_LOADS = 6;
const JOINT_SPEED = Object.freeze({ swing: 0.9, boom: 0.5, arm: 0.8, bucket: 1.4 });
const IDLE = Object.freeze({ f: 0, s: 0, brake: 0, use: 0, a: 0, b: 0, c: 0, d: 0 });

export class Machines {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.parking = Object.fromEntries(PARKING.map(([type, , x, z, turn]) => [type, [x, z, turn]]));
    /** Oyuncu -> { object, seat } */
    this.occupants = new Map();
    this.onSeat = () => {};
    for (const [type, id, x, z, turn] of PARKING) {
      const asset = AssetRegistry.create(type);
      asset.position.set(x, 0.03, z);
      asset.rotation.y = turn;
      game.scene.add(asset);
      asset.updateMatrixWorld(true);
      this.addPhysics(asset);
      const object = game.register({ id, type, asset, native: true });
      this.list.push({ object, asset, type, steer: 0, pouring: false, legs: 0, legsGoal: 0, hopper: 0.8, tray: { kind: 'soil', amount: 0 }, load: 0, hands: null, grip: null, sent: '', stretched: 0 });
    }
    const pump = this.find('concrete_pump');
    setHopperFill(pump.asset, pump.hopper);
    // Oluk başlangıçta kalkık: haznenin ağzından yüksekte kalsın.
    setVehicleJoints(this.find('concrete_mixer').asset, { chute_pitch: 0.06 });
    // Her beton çıkışının kendi akış mesh'i var.
    this.streams = new Map();
    for (const machine of [this.find('concrete_mixer'), pump]) {
      const visual = createConcreteAssets();
      visual.userData.parts.concrete_volume_mesh.visible = false;
      game.scene.add(visual);
      this.streams.set(machine, { visual });
    }
  }

  addPhysics(asset) {
    const { physics, world, authority } = this.game;
    const entry = physics.add(asset, authority ? {} : { bodyType: 'kinematicPosition' });
    // Elde gezen başlık kalıpları devirmesin, taşıyanın önünü kesmesin.
    const nozzle = entry.parts.get('hose_nozzle');
    if (!nozzle) return;
    for (let i = 0; i < nozzle.numColliders(); i++) physics.owners.delete(nozzle.collider(i).handle);
    world.removeRigidBody(nozzle);
    entry.parts.delete('hose_nozzle');
  }

  find = (type) => this.list.find((machine) => machine.type === type);
  machineOf = (object) => this.list.find((machine) => machine.object === object);
  occupantOf = (object, seat) => [...this.occupants].find(([, place]) => place.object === object && place.seat === seat)?.[0] ?? null;

  inputOf(object, seat) {
    const id = this.occupantOf(object, seat);
    return id === null ? null : this.game.players.get(id)?.input ?? IDLE;
  }

  /** Ağdan gelen tuşları temizler. */
  static cleanInput(input) {
    const clean = {};
    for (const key of Object.keys(IDLE)) clean[key] = axis(input?.[key]);
    return clean;
  }

  /* ------------------------------ binme / inme ------------------------------ */

  use(playerId, { id, seat }) {
    const object = this.game.objects.get(id);
    const machine = object && this.machineOf(object);
    const allowed = {
      driver: machine && machine.type !== 'wheelbarrow',
      push: machine?.type === 'wheelbarrow',
      nozzle: machine?.type === 'concrete_pump',
      sit: object?.type === 'contractor_chair',
    }[seat];
    if (!allowed || this.occupants.has(playerId) || this.occupantOf(object, seat) !== null) return;
    if (seat === 'push') this.setUpright(machine, 0.04);
    this.game.emit({ e: 'seat', pid: playerId, id, seat });
  }

  leave(playerId) {
    if (this.occupants.has(playerId)) this.game.emit({ e: 'seat', pid: playerId, id: null, seat: null });
  }

  releaseObject(object) {
    for (const [playerId, place] of [...this.occupants]) if (place.object === object) this.leave(playerId);
  }

  seat({ pid, id, seat }) {
    const before = this.occupants.get(pid) ?? null;
    if (id === null) this.occupants.delete(pid);
    else {
      const object = this.game.objects.get(id);
      if (!object) return;
      this.occupants.set(pid, { object, seat });
    }
    if (before && this.game.authority) this.park(before);
    this.onSeat(pid, this.occupants.get(pid) ?? null, before);
    if (before?.seat === 'nozzle') dockNozzle(before.object.asset);
  }

  seats() {
    return [...this.occupants].map(([pid, { object, seat }]) => ({ e: 'seat', pid, id: object.id, seat }));
  }

  park({ object, seat }) {
    const entry = this.game.physics.get(object.asset);
    if (!entry) return;
    if (entry.controls) this.game.physics.setControls(object.asset, { throttle: 0, brake: 0, left: 0, right: 0 });
  }

  toggle(playerId, { what }) {
    const place = this.occupants.get(playerId);
    const machine = place && this.machineOf(place.object);
    if (!machine || place.seat !== 'driver') return;
    if (what === 'main' && machine.type === 'concrete_mixer') machine.pouring = !machine.pouring;
    if (what === 'main' && machine.type === 'concrete_pump') machine.legsGoal = machine.legsGoal ? 0 : 1;
    if (what === 'upright') {
      const up = V(0, 1, 0).applyQuaternion(machine.asset.quaternion).y;
      if (up < 0.6 || machine.asset.position.y < -1.2) this.setUpright(machine, 0.8);
    }
  }

  /** Devrilmiş makineyi bulunduğu yönde ayağa kaldırır; zaten dikse dokunmaz. */
  setUpright({ asset, type }, lift) {
    const { body, wheelBody } = this.game.physics.get(asset);
    if (type === 'wheelbarrow' && V(0, 1, 0).applyQuaternion(asset.quaternion).y > 0.93) return;
    const forward = V(0, 0, -1).applyQuaternion(asset.quaternion);
    const rotation = Q().setFromAxisAngle(V(0, 1, 0), Math.atan2(-forward.x, -forward.z));
    const p = body.translation();
    const position = V(p.x, Math.max(type === 'wheelbarrow' ? -5 : p.y, this.game.terrainHeightUnder(p)) + lift, p.z);
    body.setTranslation(position, true);
    body.setRotation(rotation, true);
    if (wheelBody) {
      wheelBody.setTranslation(V(...asset.userData.wheelJoint.anchor).applyQuaternion(rotation).add(position), true);
      wheelBody.setRotation(rotation, true);
    }
    for (const part of [body, wheelBody]) {
      part?.setLinvel(V(), true);
      part?.setAngvel(V(), true);
    }
  }

  /* -------------------------------- fizik ---------------------------------- */

  beforeStep(dt) {
    if (!this.game.authority) return;
    for (const machine of this.list) {
      this.bringBack(machine);
      if (machine.type === 'wheelbarrow') this.pushBarrow(machine, dt);
      else {
        const input = this.inputOf(machine.object, 'driver');
        if (input && machine.type === 'excavator') this.operate(machine, input, dt);
        else if (input) this.drive(machine, input, dt);
      }
    }
    this.pourConcrete(dt);
  }

  clearSite() {
    Object.assign(this.parking, CLASSIC_PARKING);
    for (const type of Object.keys(CLASSIC_PARKING)) this.sendHome(this.find(type), 0.03);
  }

  /** Haritadan düşen ya da sahadan uzağa savrulan makine yerine döner. */
  bringBack({ asset, type, object }) {
    const { x, y, z } = asset.position;
    const far = type === 'wheelbarrow' && Math.hypot(x, z) > 45 && this.occupantOf(object, 'push') === null;
    if (y > -6 && !far) return;
    this.sendHome(this.machineOf(object), 0.4);
  }

  sendHome({ asset, type }, lift) {
    const [px, pz, turn] = this.parking[type];
    const { body, wheelBody } = this.game.physics.get(asset);
    const rotation = Q().setFromAxisAngle(V(0, 1, 0), turn);
    const position = V(px, this.game.terrainHeightUnder({ x: px, z: pz }) + lift, pz);
    asset.position.copy(position);
    asset.quaternion.copy(rotation);
    asset.updateMatrixWorld(true);
    for (const part of [body, wheelBody]) {
      if (!part) continue;
      const offset = part === wheelBody ? V(...asset.userData.wheelJoint.anchor).applyQuaternion(rotation) : V();
      part.setTranslation(offset.add(position), true);
      part.setRotation(rotation, true);
      part.setLinvel(V(), true);
      part.setAngvel(V(), true);
    }
  }

  drive(machine, input, dt) {
    const { asset, type } = machine;
    const speed = Math.abs(this.game.physics.forwardSpeed(this.game.physics.get(asset).body).speed);
    const limit = 0.6 / (1 + speed * 0.16);
    machine.steer += clamp(input.s * limit - machine.steer, -1.6 * dt, 1.6 * dt);
    // Destek ayakları açıkken pompa yürümez.
    const locked = machine.legs > 0.05;
    this.game.physics.setControls(asset, { throttle: locked ? 0 : input.f, steer: machine.steer, brake: locked ? 1 : Math.max(0, input.brake) });
    if (type === 'concrete_mixer' && (input.a || input.b)) {
      const { joints } = asset.userData;
      setVehicleJoints(asset, { chute_yaw: joints.chute_yaw.value + input.a * dt, chute_pitch: joints.chute_pitch.value + input.b * 0.5 * dt });
    }
  }

  /** f/s: paletler, a: dönüş, b: bom, c: ön kol, d: kepçe. */
  operate(machine, input, dt) {
    const { asset } = machine;
    const { game } = this;
    game.physics.setControls(asset, { left: clamp(input.f - input.s, -1, 1), right: clamp(input.f + input.s, -1, 1) });
    const { joints, anchors, bucket } = asset.userData;
    const speeds = { swing: input.a, boom: input.b, arm: input.c, bucket: input.d };
    const teeth = V();
    /** Dişlerin yüzeyin ne kadar altında olduğu; havadaysa eksi. */
    const measure = () => {
      asset.updateMatrixWorld(true);
      anchors.bucket_teeth.getWorldPosition(teeth);
      return game.terrainHeightUnder(teeth) - teeth.y;
    };
    let depth = measure();
    for (const [name, value] of Object.entries(speeds)) {
      if (!value) continue;
      const before = joints[name].value;
      setVehicleJoints(asset, { [name]: before + value * JOINT_SPEED[name] * dt });
      const after = measure();
      // Kepçe toprağa en çok yarım metre dalar; yolda ve çimde ise yüzeyde durur.
      if (after > (game.terrain.contains(teeth.x, teeth.z, 0.4) ? 0.5 : 0.02) && after > depth) {
        setVehicleJoints(asset, { [name]: before });
        depth = measure();
      } else depth = after;
    }
    if (!game.terrain.contains(teeth.x, teeth.z, 0.4)) depth = -1;
    if (depth > 0.03) {
      if (machine.load < 1) {
        const dug = -game.terrain.shape(teeth.x, teeth.z, 0.62, -Math.min(depth * 1.3, 1.6 * dt));
        machine.load = Math.min(1, machine.load + (dug / bucket.capacity) * 1.6);
        if (dug > 0) {
          game.wakeSpot(teeth.x, teeth.z);
          machine.digTick = (machine.digTick ?? 0) + dt;
          if (machine.digTick > 0.25) {
            machine.digTick = 0;
            game.emit({ e: 'impact', pos: teeth.toArray().map(r3), power: 0.3, color: 0x7a4c2b });
          }
        }
      }
    } else if (machine.load > 0 && joints.boom.value + joints.arm.value + joints.bucket.value > -1.45) {
      const out = Math.min(machine.load, dt * 0.9);
      machine.load -= out;
      const from = anchors.bucket_center.getWorldPosition(V());
      game.dumpSoilQuietly(from, out * bucket.capacity);
    }
    if (Math.abs(machine.load - bucket.load) > 0.01 || (machine.load === 0 && bucket.load > 0)) setBucketLoad(asset, machine.load);
  }

  /** Oyuncunun iki eli: kollara mafsalla bağlı kinematik gövdeler. Yükü eklemler taşır. */
  takeHandles(machine) {
    const { RAPIER, world, physics } = this.game;
    const { body } = physics.get(machine.asset);
    const { anchors } = machine.asset.userData;
    machine.hands = ['handle_left_anchor', 'handle_right_anchor'].map((name) => {
      const local = V().copy(anchors[name].position);
      const at = local.clone().applyQuaternion(Q().copy(body.rotation())).add(body.translation());
      const hand = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z));
      const joint = world.createImpulseJoint(RAPIER.JointData.spherical(V(), local), hand, body, true);
      return { hand, joint, local };
    });
    machine.grip = null;
  }

  dropHandles(machine) {
    for (const { hand, joint } of machine.hands ?? []) {
      this.game.world.removeImpulseJoint(joint, true);
      this.game.world.removeRigidBody(hand);
    }
    machine.hands = null;
  }

  pushBarrow(machine, dt) {
    const { asset, tray } = machine;
    const { body } = this.game.physics.get(asset);
    const input = this.inputOf(machine.object, 'push');
    const rotation = Q().copy(body.rotation());
    const forward = V(0, 0, -1).applyQuaternion(rotation);
    if (Boolean(input) !== Boolean(machine.hands)) {
      if (input) this.takeHandles(machine);
      else this.dropHandles(machine);
    }
    if (input) {
      body.wakeUp();
      const [left, right] = machine.hands.map(({ local }) => local.clone().applyQuaternion(rotation).add(body.translation()));
      const middle = left.clone().add(right).multiplyScalar(0.5);
      const slack = machine.grip ? Math.max(left.distanceTo(machine.hands[0].hand.translation()), right.distanceTo(machine.hands[1].hand.translation())) : 1;
      // Araba takılıp geride kalırsa eller onu beklemeli; koparsa yeniden tutar.
      if (slack > 0.3) machine.grip = { x: middle.x, z: middle.z, height: middle.y - this.game.terrainHeightUnder(middle), yaw: Math.atan2(-forward.x, -forward.z), pace: 0, turn: 0 };
      const { grip } = machine;
      const free = clamp(1 - (slack - 0.05) / 0.1, 0, 1);
      grip.pace += clamp(input.f * (input.f > 0 ? 2.4 : 1.3) - grip.pace, -5 * dt, 5 * dt);
      grip.turn += clamp(input.s * 1.2 - grip.turn, -5 * dt, 5 * dt);
      grip.pace *= 0.6 + 0.4 * free;
      const step = grip.pace * free * dt;
      const swing = grip.turn * free * dt;
      grip.yaw += swing;
      // Teker çevresinde döner: kollar dönüşün tersine kayar.
      const ahead = V(-Math.sin(grip.yaw), 0, -Math.cos(grip.yaw));
      const aside = V(-ahead.z, 0, ahead.x);
      grip.x += ahead.x * step + aside.x * swing * 1.3;
      grip.z += ahead.z * step + aside.z * swing * 1.3;
      grip.height += clamp((input.use > 0 ? 1.95 : 0.79) - grip.height, -1.4 * dt, 1.4 * dt);
      const floor = this.game.terrainHeightUnder(grip);
      machine.hands.forEach(({ hand }, i) => {
        const side = (i ? 1 : -1) * 0.27;
        hand.setNextKinematicTranslation({ x: grip.x + aside.x * side, y: floor + grip.height, z: grip.z + aside.z * side });
      });
    }
    if (tray.amount > 0 && forward.y < -0.3) {
      const out = Math.min(tray.amount, dt * 2);
      tray.amount -= out;
      const point = asset.userData.anchors.dump_point.getWorldPosition(V()).addScaledVector(V(forward.x, 0, forward.z).normalize(), 0.15);
      const volume = out * asset.userData.capacity.volume;
      if (tray.kind === 'soil') this.game.dumpSoilQuietly(point, volume);
      else this.land(point, V(0, -1, 0), volume, machine);
      this.showTray(machine);
    }
  }

  showTray({ asset, tray }) {
    setTrayFill(asset, tray.kind, tray.amount > 0.01 ? clamp(tray.amount, 0, 1) : 0);
  }

  /** Nokta bir teknenin üstündeyse doldurur ve true döner. */
  fillBarrowAt(point, kind, volume) {
    const machine = this.find('wheelbarrow');
    const local = machine.asset.worldToLocal(point.clone());
    if (Math.abs(local.x) > 0.42 || local.z < -0.62 || local.z > 0.5 || local.y < 0.25 || local.y > 2) return false;
    if (machine.tray.amount < 0.05) machine.tray.kind = kind;
    machine.tray.amount = Math.min(1, machine.tray.amount + volume / machine.asset.userData.capacity.volume);
    this.showTray(machine);
    return true;
  }

  /* --------------------------------- beton --------------------------------- */

  /** Açık çıkışlar: { machine, origin, velocity, rate }. */
  *outlets() {
    const mixer = this.find('concrete_mixer');
    if (mixer.pouring) {
      const { concrete_spawn_point: spout } = mixer.asset.userData.anchors;
      const origin = spout.getWorldPosition(V());
      const target = this.hopperUnder(origin);
      const velocity = target ? target.sub(origin).multiplyScalar(2.2).setY(0) : V(0, 0, -1).applyQuaternion(spout.getWorldQuaternion(Q())).multiplyScalar(1.1);
      yield { machine: mixer, origin, velocity, rate: target ? FLOW.filling : FLOW.mixer, filling: target !== null };
    }
    const pump = this.find('concrete_pump');
    const holder = this.occupantOf(pump.object, 'nozzle');
    const player = holder === null ? null : this.game.players.get(holder);
    if (player && player.input.use > 0 && pump.hopper > 0.01) {
      // Klasikte hortum yalnızca sıradaki kalıba döker; ortalık betonla dolmaz.
      const slot = this.planPour(player);
      if (this.game.plan?.stage && !slot) return;
      const origin = pump.asset.userData.anchors.nozzle_emit_point.getWorldPosition(V());
      yield { machine: pump, origin, velocity: this.throwAt(player, origin), rate: FLOW.nozzle, slot };
    }
  }

  /** Hortumu tutanın baktığı boş kalıp. */
  planPour({ eye, yaw, pitch }) {
    const { plan, RAPIER, world } = this.game;
    if (!plan?.stage || !eye) return null;
    const aim = V(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    const hit = world.castRay(new RAPIER.Ray(eye, aim), 9, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(PLAYER_BIT));
    return plan.find('concrete', V().copy(eye), aim, hit ? hit.timeOfImpact + 0.4 : Infinity);
  }

  /** Akışın çıkış hızı: baktığı noktaya düşecek şekilde. */
  throwAt({ eye, yaw, pitch }, origin) {
    const { RAPIER, world } = this.game;
    const aim = V(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    const speed = 6;
    const hit = eye && world.castRay(new RAPIER.Ray(eye, aim), 7, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(PLAYER_BIT));
    if (!hit) return aim.multiplyScalar(speed);
    const path = V().copy(eye).addScaledVector(aim, hit.timeOfImpact).sub(origin);
    const time = Math.max(0.05, path.length() / speed);
    return path.divideScalar(time).setY(path.y + 0.5 * 9.81 * time);
  }

  /** Akışın düştüğü yer; yerçekimli yol boyunca kısa ışınlar. */
  trace({ machine, origin, velocity }) {
    const { RAPIER, world, physics } = this.game;
    const own = physics.get(machine.asset);
    const free = (collider) => {
      const owner = physics.owners.get(collider.handle);
      return !owner || owner.entry !== own;
    };
    const p = origin.clone();
    const v = velocity.clone();
    const dt = 0.05;
    for (let k = 0; k < 40; k++) {
      const step = v.clone().multiplyScalar(dt);
      const length = step.length();
      const hit = world.castRayAndGetNormal(new RAPIER.Ray(p, step.divideScalar(length)), length, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(PLAYER_BIT), undefined, undefined, free);
      if (hit) return { point: p.addScaledVector(step, hit.timeOfImpact), normal: V().copy(hit.normal), handle: hit.collider.handle };
      p.addScaledVector(v, dt);
      v.y -= 9.81 * dt;
    }
    return null;
  }

  pourConcrete(dt) {
    const { game } = this;
    const pump = this.find('concrete_pump');
    for (const outlet of this.outlets()) {
      const volume = outlet.rate * dt;
      const share = volume / (pump.asset.userData.hopper.capacity * HOPPER_LOADS);
      // Klasikte mikser pompayı arkadan besler.
      if (outlet.machine === pump && !game.plan) pump.hopper = Math.max(0, pump.hopper - share);
      if (outlet.slot) {
        game.fillPour(outlet.slot, dt);
        continue;
      }
      if (outlet.filling) {
        pump.hopper = Math.min(1, pump.hopper + share);
        continue;
      }
      const hit = this.trace(outlet);
      if (hit) this.land(hit.point, hit.normal, volume, outlet.machine, game.objectAt(hit.handle));
    }
    if (Math.abs(pump.asset.userData.hopper.level - pump.hopper) > 0.01) setHopperFill(pump.asset, pump.hopper);
  }

  /** Oluğun ucu pompa haznesine yakınsa dolum noktası, değilse null. */
  hopperUnder(origin) {
    const target = this.find('concrete_pump').asset.userData.anchors.hopper_fill_point.getWorldPosition(V());
    return Math.hypot(origin.x - target.x, origin.z - target.z) < 0.95 && origin.y > target.y - 0.35 ? target : null;
  }

  land(point, normal, volume, source, object = null) {
    const { game } = this;
    const form = game.plan?.under(point);
    if (form) return void game.fillPour(form, volume / FLOW.nozzle);
    if (source.type !== 'wheelbarrow' && object?.type === 'wheelbarrow') {
      if (this.fillBarrowAt(point.clone().setY(point.y + 0.05), 'concrete', volume)) return;
    }
    const spot = point.clone();
    if (normal.y < 0.5) {
      // Duvara çarpan beton dibine akar.
      const { RAPIER, world } = game;
      spot.addScaledVector(normal, 0.07);
      const hit = world.castRay(new RAPIER.Ray(spot, { x: 0, y: -1, z: 0 }), 6, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC);
      if (!hit) return;
      spot.y -= hit.timeOfImpact;
    }
    game.concrete.pour(spot.x, spot.y, spot.z, volume);
  }

  /* --------------------------------- görsel -------------------------------- */

  animate(dt) {
    const { authority } = this.game;
    const shown = new Set();
    for (const outlet of this.outlets()) {
      const { visual } = this.streams.get(outlet.machine);
      shown.add(outlet.machine);
      const hit = this.trace(outlet);
      visual.userData.controls.updateStream({ origin: outlet.origin, velocity: outlet.velocity, endY: hit ? hit.point.y : outlet.origin.y - 4, time: this.game.time, flow: 1 });
    }
    for (const [machine, { visual }] of this.streams) if (!shown.has(machine)) visual.userData.controls.stopStream();
    this.pouringNow = shown.size > 0;

    for (const machine of this.list) {
      const { asset, type, object } = machine;
      if (!authority) this.follow(machine, dt);
      if (type === 'concrete_mixer') spinMixerDrum(asset, dt, machine.pouring ? asset.userData.drum.dischargeRpm : asset.userData.drum.mixRpm);
      if (type === 'excavator') {
        const input = this.inputOf(object, 'driver') ?? IDLE;
        setJoysticks(asset, { leftX: -input.a, leftY: input.c, rightX: -input.d, rightY: -input.b });
      }
      if (type !== 'concrete_pump') continue;
      if (this.streams.get(machine) && shown.has(machine)) spinAgitator(asset, dt);
      if (machine.legs !== machine.legsGoal) {
        machine.legs += clamp(machine.legsGoal - machine.legs, -0.6 * dt, 0.6 * dt);
        setOutriggers(asset, machine.legs);
      }
      const holder = this.occupantOf(object, 'nozzle');
      if (holder === null) continue;
      const miss = followNozzle(asset, 1 - Math.exp(-4 * dt));
      machine.stretched = miss > 1.6 && !this.game.plan ? machine.stretched + dt : 0;
      if (authority && machine.stretched > 1.2) {
        machine.stretched = 0;
        this.game.notify('Hortum yetişmedi, başlık askıya döndü.');
        this.leave(holder);
      }
    }
  }

  /** Konukta eklemler, teker ve paletler. */
  follow(machine, dt) {
    const { asset, object, goal } = machine;
    if (goal) {
      const blend = 1 - Math.exp(-dt * 12);
      const next = {};
      for (const [name, value] of Object.entries(goal.joints)) {
        const joint = asset.userData.joints[name];
        if (joint && Math.abs(joint.value - value) > 1e-4) next[name] = joint.value + (value - joint.value) * blend;
      }
      if (Object.keys(next).length) setVehicleJoints(asset, next);
    }
    const moved = object.goal ? object.speed : null;
    if (!moved) return;
    const distance = -moved.dot(V(0, 0, -1).applyQuaternion(asset.quaternion));
    if (Math.abs(distance) < 1e-5) return;
    if (asset.userData.tracks) driveTracks(asset, { left: distance, right: distance });
    else driveVehicle(asset, { distance, steer: asset.userData.steering ? machine.steer : undefined });
  }

  /* ----------------------------------- ağ ---------------------------------- */

  /** Yalnızca değişen makineler; all: tamamı. */
  writeState(all = false) {
    const result = [];
    for (const machine of this.list) {
      const { asset, object } = machine;
      const joints = {};
      for (const [name, joint] of Object.entries(asset.userData.joints)) {
        // Bom, başlığı tutan oyuncuyu her bilgisayarda kendi izler.
        if (machine.type !== 'concrete_pump' || this.occupantOf(object, 'nozzle') === null) joints[name] = r3(joint.value);
      }
      const state = { id: object.id, joints, steer: r3(machine.steer), pour: machine.pouring ? 1 : 0, legs: machine.legsGoal, hopper: r3(machine.hopper), tray: [machine.tray.kind, r3(machine.tray.amount)], load: r3(machine.load) };
      const text = JSON.stringify(state);
      if (all) {
        const { position: p, quaternion: q } = asset;
        result.push({ ...state, pose: [p.x, p.y, p.z, q.x, q.y, q.z, q.w].map((v) => Math.round(v * 10000) / 10000) });
      } else if (text !== machine.sent) {
        machine.sent = text;
        result.push(state);
      }
    }
    return result;
  }

  readState(states, initial = false) {
    for (const state of states) {
      const object = this.game.objects.get(state.id);
      const machine = object && this.machineOf(object);
      if (!machine) continue;
      const { asset } = machine;
      if (initial) {
        setVehicleJoints(asset, state.joints);
        const [x, y, z, qx, qy, qz, qw] = state.pose;
        asset.position.set(x, y, z);
        asset.quaternion.set(qx, qy, qz, qw).normalize();
        asset.updateMatrixWorld(true);
        this.game.physics.remove(asset);
        this.addPhysics(asset);
      } else machine.goal = { joints: state.joints };
      machine.steer = state.steer;
      machine.pouring = Boolean(state.pour);
      machine.legsGoal = state.legs;
      machine.hopper = state.hopper;
      setHopperFillIfPump(machine);
      [machine.tray.kind, machine.tray.amount] = state.tray;
      if (machine.type === 'wheelbarrow') this.showTray(machine);
      machine.load = state.load;
      if (machine.type === 'excavator') setBucketLoad(asset, machine.load);
    }
  }
}

function setHopperFillIfPump({ type, asset, hopper }) {
  if (type === 'concrete_pump') setHopperFill(asset, hopper);
}
