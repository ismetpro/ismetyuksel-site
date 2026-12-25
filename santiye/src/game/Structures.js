/**
 * Harcı tutan duvarlar. Durulmuş ve harçla yere bağlı malzemeler sabitlenir: yüzlerce
 * tuğla titremez, fiziği yormaz. Bağı kopan ya da yerle ilişkisi kesilen parça yeniden
 * serbest kalır; altı oyulan duvar gerçekten çöker.
 */
import * as THREE from 'three';
import { PLAYER_BIT, without } from './groups.js';

/** Harç bu kadar saniye sonra kendi yükünü taşır. Tam dayanım kuruyunca gelir. */
const SET_SECONDS = 1.5;

const DOWN = { x: 0, y: -1, z: 0 };
/** Sınır kutusunun köşeleri ve yüz ortaları (yarı boy cinsinden). */
const PROBES = [];
for (const x of [-0.95, 0, 0.95]) for (const y of [-1, 0, 1]) for (const z of [-0.95, 0, 0.95]) if (x * z !== 0 || (x === 0 && z === 0) || y === 0) PROBES.push(new THREE.Vector3(x, y, z));

export class Structures {
  constructor(game) {
    this.game = game;
    this.dirty = false;
    this.wait = 0;
  }

  update(dt) {
    this.wait -= dt;
    if (this.dirty) {
      this.dirty = false;
      this.releaseLoose();
    }
    if (this.wait > 0) return;
    this.wait = 0.5;
    this.freezeSettled();
  }

  /** Nesne -> harçla bağlı komşuları (yalnızca kabul edilenler). */
  neighbours(accept) {
    const links = new Map();
    const rooted = new Set();
    const link = (from, to) => {
      if (!links.has(from)) links.set(from, []);
      if (to) links.get(from).push(to);
    };
    for (const { a, b, patch } of this.game.bonds.values()) {
      if (this.game.time - patch.born < SET_SECONDS || !accept(b) || (a && !accept(a))) continue;
      link(b, a);
      if (a) link(a, b);
      else rooted.add(b); // harç doğrudan zemine sürülmüş
    }
    return { links, rooted };
  }

  /** Yere değen parçalardan başlayıp bağlar boyunca ulaşılanlar. */
  supported({ links, rooted }) {
    const reached = new Set([...links.keys()].filter((object) => rooted.has(object) || this.touchesGround(object)));
    const queue = [...reached];
    while (queue.length) {
      for (const next of links.get(queue.pop()) ?? []) {
        if (reached.has(next)) continue;
        reached.add(next);
        queue.push(next);
      }
    }
    return reached;
  }

  /** Zemin, kuru beton ya da betona gömülü parça. Sonuç recheck çağrılana dek saklanır. */
  touchesGround(object) {
    if (object.onGround !== undefined) return object.onGround;
    const { RAPIER, world, mortarHandles } = this.game;
    const { half, centre } = this.game.boundsOf(object.asset);
    const { position, quaternion } = object.asset;
    const flags = RAPIER.QueryFilterFlags;
    const firm = (collider) => {
      if (mortarHandles.has(collider.handle)) return false;
      const other = this.game.objectAt(collider.handle);
      return !other || Boolean(other.embedded || other.native); // Rapier undefined'ı evet sayar
    };
    // Hacim sorguları arazi yüzeyini görmez; köşelerden ve yüz ortalarından ışın iner.
    object.onGround = PROBES.some((probe) => {
      const from = probe.clone().multiply(half).add(centre).applyQuaternion(quaternion).add(position);
      from.y += 0.03;
      return world.castRay(new RAPIER.Ray(from, DOWN), 0.05, true, flags.EXCLUDE_SENSORS | flags.EXCLUDE_KINEMATIC | flags.EXCLUDE_DYNAMIC, without(PLAYER_BIT), undefined, undefined, firm) !== null;
    });
    return object.onGround;
  }

  recheck(object) {
    object.onGround = undefined;
    this.dirty = true;
  }

  /** Yerine oturmuş mu? Taze harç hafifçe titreyebilir; düşen ya da devrilen sayılmaz. */
  still(object) {
    const body = this.game.physics.get(object.asset)?.body;
    if (!body?.isDynamic() || object.native) return false;
    if (body.isSleeping()) return true;
    const v = body.linvel();
    const w = body.angvel();
    return Math.hypot(v.x, v.y, v.z) < 0.25 && Math.hypot(w.x, w.y, w.z) < 1.2;
  }

  freezeSettled() {
    const candidates = new Set();
    for (const { a, b } of this.game.bonds.values()) for (const object of [a, b]) if (object && !object.frozen && !object.embedded && !candidates.has(object) && this.still(object)) candidates.add(object);
    if (!candidates.size) return;
    candidates.forEach((object) => { object.onGround = undefined; });
    const reached = this.supported(this.neighbours((object) => object.frozen || object.embedded || candidates.has(object)));
    for (const object of candidates) {
      if (!reached.has(object)) continue;
      object.frozen = true;
      this.game.physics.get(object.asset).body.setBodyType(this.game.RAPIER.RigidBodyType.Fixed, false);
    }
  }

  releaseLoose() {
    const reached = this.supported(this.neighbours((object) => object.frozen || object.embedded));
    for (const object of this.game.objects.values()) {
      if (!object.frozen || reached.has(object)) continue;
      object.frozen = false;
      object.onGround = undefined;
      this.game.physics.get(object.asset).body.setBodyType(this.game.RAPIER.RigidBodyType.Dynamic, true);
    }
  }
}
