/** Ekranda görünen işçi: diğer oyuncular ve üçüncü şahıs kamerada kendimiz. */
import * as THREE from 'three';
import { AssetRegistry } from '../assets/AssetRegistry.js';
import { setShovelLoad, updateCuttingSaw } from '../assets/ToolsAndChair.js';
import { STRIDE_LENGTH, applyWorkerPose, equipTool, seatWorker } from '../assets/WorkerCharacter.js';
import { Machines } from './Machines.js';
import { PLAYER_BIT, memberOf } from './groups.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HALF = 0.91;
const SWING_SECONDS = 0.75;
const HANDS = {
  concrete_mixer: ['steering_grip_left', 'steering_grip_right'],
  concrete_pump: ['steering_grip_left', 'steering_grip_right'],
  excavator: ['joystick_left_grip', 'joystick_right_grip'],
  wheelbarrow: ['handle_left_anchor', 'handle_right_anchor'],
};
const HOLDABLE = ['brick', 'trowel', 'sledgehammer', 'steel_ibeam', 'rebar', 'aac_block', 'bordex_panel', 'wood_beam', 'cutting_saw', 'shovel', 'contractor_chair', 'ladder', 'hammer'];

/** Ağdan gelen oyuncu durumunu temizler; bozuksa null. */
export function cleanState(state) {
  if (!state || !Array.isArray(state.p) || state.p.length !== 3 || !state.p.every(Number.isFinite)) return null;
  const number = (v) => (Number.isFinite(v) ? v : 0);
  return {
    p: state.p.map((v) => THREE.MathUtils.clamp(v, -2500, 2500)),
    y: number(state.y),
    t: THREE.MathUtils.clamp(number(state.t), -1.6, 1.6),
    // Kesik parçanın yerine elde gaz beton görünür.
    h: HOLDABLE.includes(state.h) ? state.h : 'aac_block',
    l: number(state.l),
    s: number(state.s),
    v: number(state.v),
    w: state.w ? 1 : 0,
    i: Machines.cleanInput(state.i),
  };
}

export class Avatar {
  /** @param {{ solid: boolean }} options solid: fizikte yer kaplar (diğer oyuncular) */
  constructor(game, id, { name, role, solid }) {
    Object.assign(this, { game, id, name, role });
    this.character = AssetRegistry.create('worker_character', { role, name, seed: id * 7 });
    this.character.visible = false;
    game.scene.add(this.character);
    this.goal = null;
    this.held = null;
    this.phase = 0;
    this.swings = 0;
    this.swing = 1;
    this.time = Math.random();
    if (!solid) return;
    const { RAPIER, world } = game;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.62, 0.26).setCollisionGroups(memberOf(PLAYER_BIT)), this.body);
  }

  setState(state) {
    if (!this.goal) {
      this.character.position.fromArray(state.p);
      this.swings = state.s;
    }
    this.goal = state;
    if (state.s !== this.swings) {
      this.swings = state.s;
      this.swing = 0;
    }
  }

  equip(type) {
    if (this.held === type) return;
    this.held = type;
    const old = this.character.userData.tool;
    equipTool(this.character, type ? AssetRegistry.create(type) : null);
    if (old) AssetRegistry.dispose(old);
  }

  /** Makineye binince ya da inince Machines.onSeat çağırır. */
  setPlace(place, before) {
    this.equip(null);
    if (before?.seat === 'nozzle') this.character.userData.tool = null; // başlığı dockNozzle askıya koyar
    if (before && this.character.parent !== this.game.scene) {
      this.game.scene.add(this.character);
      if (this.goal) this.character.position.fromArray(this.goal.p);
    }
    this.place = place;
    if (place?.seat === 'nozzle') equipTool(this.character, place.object.asset.userData.parts.hose_nozzle);
    this.collider?.setEnabled(!place || place.seat === 'nozzle');
  }

  update(dt, visible = true) {
    const { character, goal, place } = this;
    if (!goal) return;
    character.visible = visible;
    this.time += dt;
    const seated = place && (place.seat === 'driver' || place.seat === 'sit');
    if (seated) {
      const { anchors } = place.object.asset.userData;
      const seat = anchors.driver_seat ?? anchors.seat_anchor;
      const grips = HANDS[place.object.type]?.map((name) => anchors[name]);
      const handTargets = grips?.every(Boolean) ? { left: grips[0].getWorldPosition(V()), right: grips[1].getWorldPosition(V()) } : {};
      if (character.parent === seat) applyWorkerPose(character, 'sit', { phase: (this.time / 4) % 1, handTargets });
      else seatWorker(character, seat, { handTargets });
      return;
    }
    const before = character.position.clone();
    if (place?.seat === 'push') {
      const { anchors } = place.object.asset.userData;
      anchors.push_anchor.getWorldPosition(character.position);
      character.position.y = this.game.terrainHeightUnder(character.position);
      const forward = V(0, 0, -1).applyQuaternion(place.object.asset.quaternion);
      character.rotation.set(0, Math.atan2(-forward.x, -forward.z), 0);
    } else {
      const target = V(...goal.p);
      const far = character.position.distanceToSquared(target) > 16;
      character.position.lerp(target, far ? 1 : 1 - Math.exp(-dt * 14));
      const turn = Math.atan2(Math.sin(goal.y - character.rotation.y), Math.cos(goal.y - character.rotation.y));
      character.rotation.set(0, character.rotation.y + turn * (1 - Math.exp(-dt * 14)), 0);
    }
    const moved = Math.min(0.5, Math.hypot(character.position.x - before.x, character.position.z - before.z));
    const moving = moved / Math.max(dt, 1e-3) > 0.35;
    this.phase = (this.phase + moved / STRIDE_LENGTH) % 1;
    character.updateMatrixWorld(true);
    this.body?.setNextKinematicTranslation({ x: character.position.x, y: character.position.y + HALF, z: character.position.z });

    if (place?.seat === 'push') {
      const { anchors } = place.object.asset.userData;
      const [left, right] = HANDS.wheelbarrow.map((name) => anchors[name].getWorldPosition(V()));
      applyWorkerPose(character, 'push', { phase: this.phase, moving, handTargets: { left, right } });
    } else {
      if (!place) this.equip(goal.h);
      if (this.held === 'shovel') setShovelLoad(character.userData.tool, goal.l);
      if (this.held === 'cutting_saw') updateCuttingSaw(character.userData.tool, dt, Boolean(goal.w));
      if (this.swing < 1 && this.held === 'sledgehammer') {
        this.swing = Math.min(1, this.swing + dt / SWING_SECONDS);
        applyWorkerPose(character, 'sledgehammer', { phase: Math.min(0.999, this.swing) });
      } else applyWorkerPose(character, 'hold', { phase: this.phase, moving });
    }
    character.userData.parts.head.rotation.x += THREE.MathUtils.clamp(goal.t, -0.7, 0.6);
  }

  dispose() {
    this.equip(null);
    if (this.body) this.game.world.removeRigidBody(this.body);
    AssetRegistry.dispose(this.character);
  }
}
