/** Bu bilgisayardaki oyuncu: yürüme, bakış, eldeki alet, yerleştirme önizlemesi ve etkileşim. */
import * as THREE from 'three';
import { AssetRegistry, HOTBAR } from '../assets/AssetRegistry.js';
import { mountViewmodel } from '../assets/BuildingMaterials.js';
import { setShovelLoad, setTrowelLoad, updateCuttingSaw } from '../assets/ToolsAndChair.js';
import { SLEDGE_HIT_PHASE } from '../assets/WorkerCharacter.js';
import { CONCRETE_BIT, PLAYER_BIT, memberOf, without } from './groups.js';
import { PLAN_REACH } from './Blueprint.js';
import { PLACEABLE, createModel, localBounds, poseArray } from './World.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const UP = V(0, 1, 0);
const { clamp } = THREE.MathUtils;
const r3 = (v) => Math.round(v * 1000) / 1000;
const BODY = Object.freeze({ radius: 0.26, halfHeight: 0.62, height: 1.82, eye: 1.62, seatedEye: 0.8 });
const WALK = 3.3;
const RUN = 5.6;
/** Hızlanma (1/s): yerde çevik, havada sınırlı. */
const GRIP = 14;
const AIR = 3;
/** Kenardan düştükten ya da erken bastıktan sonra zıplama hakkı, saniye. */
const JUMP_GRACE = 0.12;
/** Levha duvara bu kadar yakın açıdaysa tam yapışacak biçimde hizalanır. */
const FLUSH = Math.PI / 6;
const JUMP = 4.4;
const REACH = 4.2;
const TOOL_REACH = 2.7;
/** Basılı tutunca şemadaki işlerin arası, saniye. */
const PACE = { put: 0.13, nail: 0.17, mortar: 0.09, strip: 0.15, dig: 0.3 };
const SWING_SECONDS = 0.75;
const HALF_TURN = Math.PI / 2;
/** Merdiven: yaslanma açıları (dik duvara göre), tırmanma hızı ve tutunma uzaklığı. */
const LEANS = [14, 9, 4].map(THREE.MathUtils.degToRad);
const CLIMB = 2.3;
const GRAB = 0.55;
/** T tuşu: yatık, kenarı üstünde, dik. */
const TILTS = [
  Q(),
  Q().setFromAxisAngle(V(1, 0, 0), HALF_TURN),
  Q().setFromAxisAngle(V(0, 0, 1), HALF_TURN),
];
const TOOL_HINTS = {
  trowel: 'Sol tık: yüzeye harç sür, basılı tut: boydan boya sür · üstüne konan malzeme yapışır',
  sledgehammer: 'Sol tık: vur',
  shovel: 'Sol tık: toprak al / boşalt',
  hammer: 'Sol tık: işaretli yere çivi çak ya da kalıbı sök, basılı tutup gezdir · 3: balyoz',
  cutting_saw: 'Gaz beton ya da bordex üzerinde iki noktaya sol tıkla: aralarından keser',
};
const LADDER_HINT = 'Sol tık: duvara ya da baktığın yere kur · Sağ tık: al · W: tırman · S: in · Boşluk: atla · Q: fırlat';
const PLACE_HINT = 'Sol tık: koy · Sağ tık: al · Tekerlek: çevir · R: 90° · T: yatır/dik · F+tekerlek: eğ · G: alttakine hizala · Q: fırlat';

const SEAT_PROMPTS = {
  concrete_mixer: ['driver', 'E: Mikseri sür'],
  concrete_pump: ['driver', 'E: Pompa kamyonunu sür'],
  excavator: ['driver', 'E: Ekskavatörü kullan'],
  wheelbarrow: ['push', 'E: El arabasını it'],
  contractor_chair: ['sit', 'E: Otur'],
};
const PLACE_HINTS = {
  concrete_mixer: 'W/S/A/D: sür · Boşluk: fren · Q: beton akıt/durdur · Oklar: oluk · C: kamera · U: doğrult · E: in',
  concrete_pump: 'W/S/A/D: sür · Q: destek ayakları · C: kamera · U: doğrult · E: in',
  excavator: 'W/S/A/D: palet · ←/→: dön · ↑/↓: bom · R/F: kol dışa/içe · T/G: kepçe topla/boşalt · C: kamera · E: in',
  wheelbarrow: 'W/S/A/D: it · Sol tık basılı: devirip boşalt · E: bırak',
  contractor_chair: 'E: kalk',
  nozzle: 'Sol tık basılı: beton dök · E: hortumu bırak',
};

export class Player {
  /** @param {{ game, id, camera, sound, settings, request: Function, toast: Function }} setup */
  constructor({ game, id, camera, sound, settings, request, toast }) {
    Object.assign(this, { game, id, camera, sound, settings, request, toast });
    this.position = V(((id - 1) % 4) * 0.9 - 1.3, 0.1, -8 - Math.floor((id - 1) / 4) * 0.9);
    this.previous = this.position.clone();
    this.home = V(0, 0.5, -8);
    this.sprint = 1;
    this.fall = 0;
    this.drift = V();
    this.airTime = 0;
    this.jumpWait = 0;
    this.letGo = 0;
    this.grounded = false;
    this.yaw = Math.PI;
    this.pitch = -0.1;
    this.lookYaw = 0;
    this.keys = new Set();
    this.mouseDown = false;
    /** Dokunmatik çubuk: x sağa, y ileri (-1..1). */
    this.stick = { x: 0, y: 0, run: false };
    this.slot = 1;
    this.variant = 0;
    this.carry = null;
    this.turn = 0;
    this.tilt = 0;
    this.lean = 0;
    this.place = null;
    this.thirdPerson = false;
    this.askedWait = 0;
    this.repeat = 0;
    /** Klasikte bir iş bitince sıradaki alet kendiliğinden ele gelir. */
    this.flow = false;
    this.switchWait = 0;
    this.soil = 0;
    this.swings = 0;
    this.swing = null;
    this.cutStart = null;
    this.cutting = null;
    this.stride = 0;
    this.speed = 0;
    this.kick = 0;
    this.prompt = '';
    this.promptWait = 0;
    this.target = null;
    this.me = { input: {}, yaw: this.yaw, pitch: this.pitch };
    game.players.set(id, this.me);

    const { RAPIER, world } = game;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.position.x, this.position.y + BODY.height / 2, this.position.z));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(BODY.halfHeight, BODY.radius).setCollisionGroups(memberOf(PLAYER_BIT)), this.body);
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(0.42, 0.12, true);
    this.controller.enableSnapToGround(0.25);
    this.controller.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(56));
    this.controller.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(60));
    this.controller.setApplyImpulsesToDynamicBodies(game.authority);
    this.controller.setCharacterMass(25);

    this.viewmodels = new Map();
    this.shown = null;
    this.ghosts = new Map();
    this.ghost = null;
    this.ghostGood = new THREE.MeshBasicMaterial({ color: 0x5dff8a, transparent: true, opacity: 0.42, depthWrite: false });
    this.ghostBad = new THREE.MeshBasicMaterial({ color: 0xff4a3d, transparent: true, opacity: 0.42, depthWrite: false });
    this.cutLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineBasicMaterial({ color: 0xff3b1f, depthTest: false }));
    this.jobBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.ghostGood);
    this.jobBox.matrixAutoUpdate = false;
    this.jobBox.visible = false;
    game.scene.add(this.jobBox);
    game.onSolid = () => {
      const top = this.place && this.place.seat !== 'nozzle' ? null : game.plan.lift(this.position);
      if (top !== null) this.teleport(this.position.clone().setY(top + 0.02));
    };
    this.cutLine.frustumCulled = false;
    this.cutLine.visible = false;
    game.scene.add(this.cutLine);
    this.showHeld();
  }

  /* ------------------------------- eldekiler ------------------------------- */

  get entry() {
    return HOTBAR.find((item) => item.slot === this.slot);
  }

  /** Eldeki modelin adı. */
  get held() {
    if (this.carry) return this.carry.type;
    return this.entry.variants?.[this.variant] ?? this.entry.held;
  }

  /** Yerleştirilebilir malzeme mi, alet mi? */
  get placing() {
    return PLACEABLE.includes(this.held);
  }

  selectSlot(slot) {
    if (this.place?.seat === 'nozzle') return;
    this.flow = false;
    if (this.slot === slot && !this.carry && this.entry.variants) this.variant = (this.variant + 1) % this.entry.variants.length;
    this.slot = slot;
    this.carry = null;
    this.cutStart = null;
    this.tilt = 0;
    this.lean = 0;
    this.kick = 1;
    this.sound.play('click');
    this.showHeld();
  }

  /** Verilen malzemeyi ya da aleti ele alır; beton için pompanın hortumunu ister. */
  equip(type) {
    const { machines } = this.game;
    const pump = machines.find('concrete_pump').object;
    if (type === 'concrete') {
      if (this.place) return;
      if (machines.occupantOf(pump, 'nozzle') !== null) return void this.toast('Beton hortumu başkasında.');
      return void this.request({ a: 'use', id: pump.id, seat: 'nozzle' });
    }
    if (this.place?.seat === 'nozzle') return void this.request({ a: 'leave' });
    if (this.place) return;
    const entry = HOTBAR.find((item) => item.held === type || item.variants?.includes(type));
    this.slot = entry.slot;
    this.variant = Math.max(0, entry.variants?.indexOf(type) ?? 0);
    Object.assign(this, { carry: null, cutStart: null, tilt: 0, lean: 0, kick: 1, repeat: 0.3 });
    this.showHeld();
  }

  /** X tuşu: şemada sıradaki işin aleti. */
  equipNext() {
    this.flow = true;
    this.switchWait = 0;
    if (this.game.plan?.curing && !this.game.plan.need()) this.toast('Beton sertleşiyor, birazdan sökülür.');
  }

  /** Elindekiyle yapılacak iş kalmadıysa sıradakine geçer. */
  follow(dt) {
    this.switchWait -= dt;
    const { plan } = this.game;
    if (!plan || !this.flow || this.switchWait > 0 || (this.place && this.place.seat !== 'nozzle')) return;
    if (plan.has(this.place ? 'concrete' : this.held)) return;
    const need = plan.need();
    if (!need) return;
    this.switchWait = 0.5;
    this.equip(need);
  }

  showHeld() {
    if (this.shown) this.shown.visible = false;
    if (this.place) return;
    const key = this.carry ? 'carry' : this.held;
    if (key === 'carry') {
      const old = this.viewmodels.get('carry');
      if (old && old.userData.source !== this.carry) {
        old.removeFromParent();
        AssetRegistry.dispose(old.userData.asset);
        this.viewmodels.delete('carry');
      }
    }
    let holder = this.viewmodels.get(key);
    if (!holder) {
      holder = mountViewmodel(createModel(this.held, this.carry?.options));
      holder.userData.source = this.carry;
      this.viewmodels.set(key, holder);
      this.camera.add(holder);
    }
    holder.visible = true;
    this.shown = holder;
    if (this.held === 'shovel') setShovelLoad(holder.userData.asset, this.soil);
    if (this.held === 'trowel') setTrowelLoad(holder.userData.asset, 1);
  }

  /* --------------------------------- girdi --------------------------------- */

  look(dx, dy) {
    const scale = 0.0021 * this.settings.sensitivity;
    if (this.place && this.place.seat !== 'nozzle') this.lookYaw -= dx * scale;
    else this.yaw -= dx * scale;
    this.pitch = clamp(this.pitch - dy * scale, -1.5, 1.5);
  }

  wheel(direction, fine) {
    if (this.place) return;
    if (!this.placing) {
      const index = HOTBAR.findIndex((item) => item.slot === this.slot);
      this.selectSlot(HOTBAR[(index + direction + HOTBAR.length) % HOTBAR.length].slot);
      return;
    }
    const step = THREE.MathUtils.degToRad(fine ? 1 : 7.5) * direction;
    if (this.keys.has('KeyF')) this.lean += step;
    else this.turn += step;
  }

  keyDown(code) {
    if (this.keys.has(code)) return;
    this.keys.add(code);
    if (/^Digit\d$/.test(code)) return void this.selectSlot(Number(code[5]));
    if (code === 'KeyE') return void this.interact();
    if (code === 'KeyX' && this.game.plan) return void this.equipNext();
    if (this.place) {
      if (code === 'KeyQ') this.request({ a: 'toggle', what: 'main' });
      if (code === 'KeyU') this.request({ a: 'toggle', what: 'upright' });
      if (code === 'KeyC' && this.place.seat !== 'nozzle') this.thirdPerson = !this.thirdPerson;
      return;
    }
    if (code === 'KeyC') this.thirdPerson = !this.thirdPerson;
    if (!this.placing) return;
    if (code === 'KeyR') this.turn += HALF_TURN;
    if (code === 'KeyT') this.tilt = (this.tilt + 1) % TILTS.length;
    if (code === 'KeyG') this.copyTurn();
    if (code === 'KeyQ') this.throwHeld();
  }

  keyUp(code) {
    this.keys.delete(code);
  }

  releaseAll() {
    this.keys.clear();
    Object.assign(this.stick, { x: 0, y: 0, run: false });
    this.mouseDown = false;
  }

  down = (...codes) => (codes.some((code) => this.keys.has(code)) ? 1 : 0);
  pair = (plus, minus) => this.down(plus) - this.down(minus);

  /** Oyun dünyasına giden tuş durumu (Machines.cleanInput ile aynı alanlar). */
  readInput() {
    return {
      f: clamp(this.pair('KeyW', 'KeyS') + this.stick.y, -1, 1),
      s: clamp(this.pair('KeyA', 'KeyD') - this.stick.x, -1, 1),
      brake: this.down('Space'),
      use: this.mouseDown ? 1 : 0,
      a: this.pair('ArrowLeft', 'ArrowRight'),
      b: this.pair('ArrowUp', 'ArrowDown'),
      c: this.pair('KeyR', 'KeyF'),
      d: this.pair('KeyG', 'KeyT'),
    };
  }

  /* --------------------------------- bakış --------------------------------- */

  /** Gözden ileri ışın. */
  aim(range, { mortar = true } = {}) {
    const { RAPIER, world, mortarHandles } = this.game;
    const origin = this.eye();
    const direction = V(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const accept = mortar ? undefined : (collider) => !mortarHandles.has(collider.handle);
    const hit = world.castRayAndGetNormal(new RAPIER.Ray(origin, direction), range, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(PLAYER_BIT), undefined, undefined, accept);
    if (!hit) return { origin, direction, point: null, object: null };
    return { origin, direction, point: origin.clone().addScaledVector(direction, hit.timeOfImpact), normal: V().copy(hit.normal), handle: hit.collider.handle, object: this.game.objectAt(hit.collider.handle) };
  }

  eye = () => this.position.clone().setY(this.position.y + BODY.eye);

  /* ------------------------------ yerleştirme ------------------------------ */

  copyTurn() {
    const { object } = this.aim(REACH);
    if (!object) return;
    const along = V(1, 0, 0).applyQuaternion(object.asset.quaternion);
    if (Math.hypot(along.x, along.z) > 0.2) this.turn = Math.atan2(-along.z, along.x);
  }

  heldQuaternion() {
    const q = Q().setFromAxisAngle(UP, this.turn);
    if (this.held === 'contractor_chair') return q;
    return q.multiply(Q().setFromAxisAngle(V(0, 0, 1), this.lean)).multiply(TILTS[this.tilt]);
  }

  /** Eldekinin duracağı yer; ızgaraya ya da komşuya oturtma yoktur. */
  placement(asset) {
    const hit = this.aim(REACH);
    if (this.held === 'ladder') return this.leanLadder(asset, hit);
    const quaternion = this.flush(asset, hit, this.heldQuaternion());
    const { half, centre } = localBounds(asset);
    const { RAPIER, world, terrain, mortarHandles } = this.game;
    const points = asset.userData.hullPoints ? Array.from({ length: asset.userData.hullPoints.length / 3 }, (_, i) => V().fromArray(asset.userData.hullPoints, i * 3)) : [];
    if (!points.length) for (const x of [-1, -0.5, 0, 0.5, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) points.push(V(x * half.x, y * half.y, z * half.z).add(centre));
    points.forEach((point) => point.applyQuaternion(quaternion));
    const position = V();
    if (hit.point) {
      const support = Math.max(...points.map((point) => -point.dot(hit.normal)));
      position.copy(hit.point).addScaledVector(hit.normal, support + 0.0015);
    } else position.copy(hit.origin).addScaledVector(hit.direction, 1.9);

    // Engebeli toprağa gömülmesin.
    let lift = 0;
    for (const point of points) {
      const [x, z] = [position.x + point.x, position.z + point.z];
      if (terrain.contains(x, z)) lift = Math.max(lift, terrain.height(x, z) + 0.002 - (position.y + point.y));
    }
    position.y += Math.min(lift, 0.6);

    const shape = asset.userData.hullPoints
      ? new RAPIER.ConvexPolyhedron(asset.userData.hullPoints.map((v) => v * 0.97), null)
      : new RAPIER.Cuboid(...half.toArray().map((h) => Math.max(h * 0.4, h - 0.004)));
    const overlaps = (wanted) => {
      const middle = asset.userData.hullPoints ? position : centre.clone().applyQuaternion(quaternion).add(position);
      return world.intersectionWithShape(middle, quaternion, shape, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (collider) => collider.handle !== terrain.collider.handle && mortarHandles.has(collider.handle) === wanted) !== null;
    };
    if (hit.point && overlaps(true)) position.addScaledVector(hit.normal, 0.0105);
    let free = !overlaps(false);
    // Duvara nişan alınan uzun levhanın altı yere girmesin: oturduğu yüksekliğe kaldır.
    if (!free && hit.point && Math.abs(hit.normal.y) < 0.3 && half.length() > 0.5) {
      const start = position.y;
      for (let up = 0.04; up <= 1.32 && !free; up += 0.04) {
        position.y = start + up;
        free = !overlaps(false);
      }
      if (!free) position.y = start;
      else for (let k = 0, low = position.y - 0.04, high = position.y; k < 4; k++) {
        position.y = (low + high) / 2;
        if (overlaps(false)) low = position.y;
        else high = position.y;
        if (k === 3) position.y = high;
      }
    }
    return { hit, position, quaternion, free };
  }

  /** Merdiveni bakılan duvara yaslar; duvar yoksa ileri doğru eğik kurar. */
  leanLadder(asset, hit) {
    const { RAPIER, world, terrain, mortarHandles } = this.game;
    const [width, length, depth] = asset.userData.size;
    const wall = hit.point && Math.abs(hit.normal.y) < 0.5;
    // Duvardan (ya da baktığı yönden) oyuncuya doğru.
    const out = wall ? hit.normal.clone() : hit.direction.clone().negate();
    out.setY(0);
    if (out.lengthSq() < 1e-4) out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    out.normalize();
    const shape = new RAPIER.Cuboid(width / 2 - 0.01, length / 2 - 0.02, depth / 2 - 0.01);
    let plan = null;
    for (const lean of LEANS) {
      const quaternion = Q().setFromAxisAngle(UP, Math.atan2(out.x, out.z)).multiply(Q().setFromAxisAngle(V(1, 0, 0), -lean));
      const rise = V(0, 1, 0).applyQuaternion(quaternion);
      // Saçağa takılırsa ayağı biraz daha açılır.
      for (let gap = 0; gap <= (wall ? 0.6 : 0); gap += 0.1) {
        const foot = hit.point ? hit.point.clone() : hit.origin.clone().addScaledVector(hit.direction, 1.9);
        if (wall) foot.addScaledVector(out, Math.sin(lean) * length + depth / 2 + 0.01 + gap);
        const down = world.castRay(new RAPIER.Ray({ x: foot.x, y: foot.y + 0.1, z: foot.z }, { x: 0, y: -1, z: 0 }), 6, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(PLAYER_BIT));
        if (down) foot.y += 0.1 - down.timeOfImpact;
        foot.y += Math.sin(lean) * (depth / 2) + 0.004;
        const position = foot.addScaledVector(rise, length / 2);
        const free = Boolean(down) && world.intersectionWithShape(position, quaternion, shape, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (collider) => collider.handle !== terrain.collider.handle && !mortarHandles.has(collider.handle)) === null;
        if (free) return { hit, position, quaternion, free };
        plan ??= { hit, position, quaternion, free };
      }
    }
    return plan;
  }

  /** Klasik mod: eldeki aletle bakılan yerde yapılacak iş. */
  findJob() {
    const { plan } = this.game;
    const type = this.place?.seat === 'nozzle' ? 'concrete' : this.place ? null : this.held;
    if (!plan?.has(type)) return null;
    const { origin, direction, point } = this.aim(PLAN_REACH);
    return plan.find(type, origin, direction, point ? origin.distanceTo(point) + 0.4 : Infinity);
  }

  doJob(slot) {
    if (this.asked === slot && this.askedWait > 0) return;
    Object.assign(this, { asked: slot, askedWait: slot.kind === 'dig' ? 0.2 : 0.6, repeat: PACE[slot.kind], flow: true, kick: 1.6 });
    this.request({ a: 'work', slot: slot.index });
  }

  /** Klasik mod: bakılan boş yuva ve oraya oturacak malzemenin duruşu; yoksa null. */
  snapPlan() {
    const { plan, RAPIER, world, mortarHandles, terrain } = this.game;
    if (!plan) return null;
    const slot = this.findJob();
    if (!slot) return null;
    const shape = new RAPIER.Cuboid(...slot.size.toArray().map((v) => Math.max(v * 0.2, v / 2 - 0.03)));
    const free = world.intersectionWithShape(slot.position, slot.quaternion, shape, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (collider) => {
      if (collider.handle === terrain.collider.handle || mortarHandles.has(collider.handle)) return false;
      return !plan.solids.has(collider.handle) && this.game.objectAt(collider.handle)?.slot === undefined;
    }) === null;
    return { slot, position: slot.position, quaternion: slot.quaternion, free };
  }

  /** İnce levhanın geniş yüzünü, açısı yakınsa bakılan dik yüzeye tam oturtur. */
  flush(asset, { point, normal }, quaternion) {
    const { half } = localBounds(asset);
    if (!point || Math.abs(normal.y) > 0.3 || half.z > 0.03 || Math.min(half.x, half.y) < half.z * 3) return quaternion;
    const face = V(0, 0, 1).applyQuaternion(quaternion);
    if (face.dot(normal) < 0) face.negate();
    if (face.angleTo(normal) > FLUSH) return quaternion;
    return Q().setFromUnitVectors(face, normal).multiply(quaternion);
  }

  updateGhost() {
    const active = !this.place && this.placing && !this.thirdPerson;
    if (this.ghost) this.ghost.visible = false;
    this.plan = null;
    const tool = !this.placing || this.place?.seat === 'nozzle';
    this.job = tool ? this.findJob() : null;
    this.jobBox.visible = Boolean(this.job);
    if (this.job) this.jobBox.matrix.copy(this.job.matrix);
    if (!active) return;
    const snap = this.snapPlan();
    const key = snap ? `${this.held}:${JSON.stringify(snap.slot.options)}` : this.carry ?? this.held;
    let ghost = this.ghosts.get(key);
    if (!ghost) {
      ghost = createModel(this.held, snap ? snap.slot.options : this.carry?.options);
      ghost.traverse((object) => {
        if (!object.isMesh) return;
        object.castShadow = object.receiveShadow = false;
        object.material = this.ghostGood;
      });
      this.ghosts.set(key, ghost);
      this.game.scene.add(ghost);
    }
    this.ghost = ghost;
    this.plan = snap ?? this.placement(ghost);
    ghost.visible = true;
    ghost.position.copy(this.plan.position);
    ghost.quaternion.copy(this.plan.quaternion);
    const material = this.plan.free ? this.ghostGood : this.ghostBad;
    ghost.traverse((object) => {
      if (object.isMesh) object.material = material;
    });
  }

  spendHeld() {
    this.kick = 1;
    if (!this.carry) return;
    const ghost = this.ghosts.get(this.carry);
    if (ghost) AssetRegistry.dispose(ghost);
    this.ghosts.delete(this.carry);
    this.carry = null;
    this.ghost = null;
    this.showHeld();
  }

  putDown() {
    if (!this.plan) return;
    const { slot } = this.plan;
    if (!this.plan.free) return void this.toast(slot ? 'Şemadaki yerin önü dolu, önce boşalt.' : 'Buraya sığmıyor.');
    if (slot) {
      // Konukta onay gelene dek aynı yuva yeniden istenmesin.
      if (this.asked === slot && this.askedWait > 0) return;
      Object.assign(this, { asked: slot, askedWait: 0.6, repeat: PACE.put, flow: true });
      this.request({ a: 'place', type: this.held, slot: slot.index });
      return void this.spendHeld();
    }
    if (this.game.plan?.has(this.held) && this.held !== 'ladder') return void this.toast('Mavi işaretli yere bak.');
    this.request({ a: 'place', type: this.held, options: this.carry?.options ?? {}, pose: poseArray(this.plan.position, this.plan.quaternion) });
    this.spendHeld();
  }

  throwHeld() {
    const { origin, direction } = this.aim(1);
    const start = this.aim(1.1).point ? null : origin.addScaledVector(direction, 0.9);
    if (!start) return void this.toast('Önün kapalı.');
    this.request({ a: 'place', type: this.held, options: this.carry?.options ?? {}, pose: poseArray(start, this.heldQuaternion()), velocity: direction.multiplyScalar(8).toArray().map(r3) });
    this.sound.play('swing');
    this.spendHeld();
  }

  /** Sağ tık: malzemeyi ele alır. */
  pickUp() {
    if (this.place) return;
    if (this.cutStart) return void (this.cutStart = null);
    const { object } = this.aim(REACH);
    if (!object || object.native || !PLACEABLE.includes(object.type)) return;
    const stripping = this.game.plan?.stripOf(object);
    this.request({ a: 'take', id: object.id });
    this.sound.play('click');
    if (stripping) return void (this.flow = true);
    const entry = HOTBAR.find((item) => item.placed === object.type || item.variants?.includes(object.type));
    if (object.type === 'cut_piece' || (entry && Object.keys(object.options ?? {}).length)) this.carry = { type: object.type, options: object.options };
    else if (entry) {
      this.carry = null;
      this.slot = entry.slot;
      this.variant = Math.max(0, entry.variants?.indexOf(object.type) ?? 0);
    }
    this.kick = 1;
    this.showHeld();
  }

  /* --------------------------------- aletler -------------------------------- */

  press() {
    this.mouseDown = true;
    if (this.place || this.swing || this.cutting) return;
    if (this.placing) {
      this.repeat = 0.35;
      return void this.putDown();
    }
    if (this.job) return void this.doJob(this.job);
    if (this.game.plan?.has(this.held)) return void this.toast('İşaretli yere bak.');
    ({ trowel: this.spreadMortar, hammer: this.tapHammer, sledgehammer: this.startSwing, shovel: this.useShovel, cutting_saw: this.markCut })[this.held].call(this, false);
  }

  release() {
    this.mouseDown = false;
  }

  tapHammer() {
    this.kick = 1.6;
    const { point } = this.aim(TOOL_REACH);
    if (point) this.sound.play('hit', point, 2);
    if (!this.game.plan) this.toast('Çekiç klasik modda çivi çakar ve kalıp söker.');
  }

  /** @param {boolean} [dragging] basılı tutarken: yer doluysa sessizce geç */
  spreadMortar(dragging = false) {
    const { point, normal, object } = this.aim(TOOL_REACH, { mortar: false });
    if (!point) return;
    if (object && this.game.machines.machineOf(object)) return;
    const seed = Math.floor(Math.random() * 4);
    let [width, depth] = [0.22, 0.1];
    let request;
    if (object && !object.native) {
      const { asset } = object;
      const { half, centre } = localBounds(asset);
      const local = asset.worldToLocal(point.clone()).sub(centre);
      const inward = normal.clone().applyQuaternion(asset.quaternion.clone().invert());
      const axes = ['x', 'y', 'z'];
      const up = axes.reduce((a, b) => (Math.abs(inward[a]) >= Math.abs(inward[b]) ? a : b));
      // Yama yüzün uzun kenarına paralel, yüzden taşmayacak kadar.
      const [long, short] = axes.filter((name) => name !== up).sort((a, b) => half[b] - half[a]);
      width = Math.min(width, half[long] * 1.9);
      depth = Math.min(depth, half[short] * 1.9);
      const sign = Math.sign(inward[up]) || 1;
      const spot = V();
      if (asset.userData.hullPoints) spot.copy(local);
      else {
        spot[up] = sign * half[up];
        spot[long] = clamp(local[long], -(half[long] - width / 2), half[long] - width / 2);
        spot[short] = clamp(local[short], -(half[short] - depth / 2), half[short] - depth / 2);
      }
      const y = asset.userData.hullPoints ? inward.normalize() : V().setComponent(axes.indexOf(up), sign);
      const x = V().setComponent(axes.indexOf(long), 1);
      x.addScaledVector(y, -x.dot(y)).normalize();
      const rotation = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
      request = { obj: object.id, position: spot.add(centre), rotation };
    } else {
      const flat = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      flat.addScaledVector(normal, -flat.dot(normal)).normalize();
      const rotation = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(flat, normal, flat.clone().cross(normal)));
      request = { obj: null, position: point, rotation };
      if (object) {
        request.obj = object.id;
        request.position = object.asset.worldToLocal(point.clone());
        request.rotation = object.asset.getWorldQuaternion(Q()).invert().multiply(rotation);
      }
    }
    // Bloğun üstündeki harç yan yüzüne sürmeyi engellemesin: yalnızca aynı yüzdekiler sayılır.
    const facing = V(0, 1, 0).applyQuaternion(request.rotation);
    for (const patch of this.game.patches.values()) {
      if (V(0, 1, 0).applyQuaternion(patch.mesh.quaternion).dot(facing) < 0.7) continue;
      if ((patch.object?.id ?? null) === request.obj && patch.mesh.position.distanceTo(request.position) < (dragging ? 0.075 + width * 0.35 : 0.09)) return void (dragging || this.toast('Burada zaten harç var.'));
    }
    this.request({ a: 'mortar', obj: request.obj, pose: poseArray(request.position, request.rotation), size: [r3(width), r3(depth), seed] });
    this.kick = 1;
    setTrowelLoad(this.shown.userData.asset, 0);
    this.refill = 0.22;
  }

  startSwing() {
    this.swing = { time: 0, hit: false };
    this.swings++;
    this.sound.play('swing');
  }

  useShovel() {
    const { point, handle, object } = this.aim(TOOL_REACH);
    if (!point) return;
    this.kick = 1.6;
    if (this.soil) {
      this.request({ a: 'dump', x: r3(point.x), y: r3(point.y + (object ? 0.12 : 0)), z: r3(point.z) });
      this.soil = 0;
    } else if (handle === this.game.terrain.collider.handle) {
      this.request({ a: 'dig', x: r3(point.x), z: r3(point.z) });
      this.soil = 1;
    } else return void this.toast('Burası kazılmaz; arsadaki toprağı kaz.');
    this.sound.play('dig');
    setShovelLoad(this.shown.userData.asset, this.soil);
  }

  /** İki tık, aralarından geçen ve yüze dik düzlemde keser. */
  markCut() {
    const { point, normal, object } = this.aim(TOOL_REACH, { mortar: false });
    if (!object?.asset.userData.slicable || object.native) {
      this.cutStart = null;
      return void this.toast('Kesme aleti gaz beton ve bordex keser.');
    }
    const local = object.asset.worldToLocal(point.clone());
    if (this.cutStart?.object !== object) {
      this.cutStart = { object, local };
      return void this.sound.play('click');
    }
    const along = local.clone().sub(this.cutStart.local);
    if (along.length() < 0.02) return;
    const face = normal.clone().applyQuaternion(object.asset.quaternion.clone().invert());
    const plane = along.cross(face);
    if (plane.length() < 0.01) return void (this.cutStart = null);
    this.cutting = { time: 0, action: { a: 'cut', id: object.id, point: this.cutStart.local.toArray().map((v) => Math.round(v * 1e4) / 1e4), normal: plane.normalize().toArray() } };
    this.cutStart = null;
  }

  updateTools(dt) {
    this.askedWait -= dt;
    this.repeat -= dt;
    // Basılı tutup gezdirince şemadaki yuvalar sırayla dolar.
    if (this.mouseDown && this.repeat <= 0 && this.placing && this.plan?.slot && this.plan.free) this.putDown();
    if (this.mouseDown && this.repeat <= 0 && !this.place && this.job) this.doJob(this.job);
    if (this.mouseDown && this.place?.seat === 'nozzle') this.flow = true;
    this.follow(dt);
    if (this.refill > 0) {
      this.refill -= dt;
      if (this.refill <= 0 && this.held === 'trowel' && !this.place) setTrowelLoad(this.shown.userData.asset, 1);
    } else if (this.mouseDown && this.held === 'trowel' && !this.place && !this.job && !this.game.plan?.has('trowel')) this.spreadMortar(true);
    if (this.swing) {
      this.swing.time += dt / SWING_SECONDS;
      if (!this.swing.hit && this.swing.time >= SLEDGE_HIT_PHASE) {
        this.swing.hit = true;
        const { point, object, direction } = this.aim(TOOL_REACH, { mortar: false });
        if (point && object) this.request({ a: 'hit', id: object.id, point: point.toArray().map(r3), dir: direction.toArray().map(r3) });
        else if (point) {
          this.game.dust.burst(point, 0x8a6a4a, 6, 0.4);
          this.sound.play('hit', point, 3);
        }
      }
      if (this.swing.time >= 1) this.swing = null;
    }
    const saw = this.viewmodels.get('cutting_saw');
    if (saw) this.sawSpeed = updateCuttingSaw(saw.userData.asset, dt, Boolean(this.cutting) || (this.mouseDown && this.held === 'cutting_saw' && !this.place));
    if (this.cutting) {
      this.cutting.time += dt;
      if (this.cutting.time > 0.9) {
        this.request(this.cutting.action);
        this.cutting = null;
      }
    }
    const marking = this.cutStart && this.held === 'cutting_saw' && this.game.objects.has(this.cutStart.object.id);
    if (!marking) this.cutStart = null;
    this.cutLine.visible = Boolean(marking);
    if (marking) {
      const from = this.cutStart.object.asset.localToWorld(this.cutStart.local.clone());
      const to = this.aim(TOOL_REACH, { mortar: false }).point ?? from;
      this.cutLine.geometry.setFromPoints([from, to]);
    }
  }

  /* -------------------------------- etkileşim ------------------------------- */

  /** E ile yapılabilecek iş: { id, seat, text } ya da null. */
  findTarget() {
    if (this.place) return null;
    const { origin, direction, object } = this.aim(3.4);
    const pump = this.game.machines.find('concrete_pump');
    if (this.game.machines.occupantOf(pump.object, 'nozzle') === null) {
      const to = pump.asset.userData.anchors.grab_anchor.getWorldPosition(V()).sub(origin);
      if (to.length() < 3 && to.normalize().dot(direction) > 0.95) return { id: pump.object.id, seat: 'nozzle', text: 'E: Beton hortumunu al' };
    }
    const offer = object && SEAT_PROMPTS[object.type];
    if (!offer) return null;
    if (this.game.machines.occupantOf(object, offer[0]) !== null) return { text: 'Başkası kullanıyor' };
    return { id: object.id, seat: offer[0], text: offer[1] };
  }

  interact() {
    this.flow = false;
    if (this.place) return this.request({ a: 'leave' });
    const target = this.findTarget();
    if (target?.id) this.request({ a: 'use', id: target.id, seat: target.seat });
    return undefined;
  }

  /** Kurucu onaylayınca: makineye biner ya da iner. */
  setPlace(place, before) {
    this.place = place;
    this.thirdPerson = false;
    this.lookYaw = 0;
    this.keys.clear();
    this.mouseDown = false;
    if (this.nozzleHolder) {
      this.nozzleHolder.removeFromParent();
      this.nozzleHolder = null;
    }
    if (place?.seat === 'nozzle') {
      this.nozzleHolder = mountViewmodel(place.object.asset.userData.parts.hose_nozzle);
      this.camera.add(this.nozzleHolder);
    }
    this.collider.setEnabled(!place || place.seat === 'nozzle');
    if (!place && before && before.seat !== 'nozzle') this.stepOut(before);
    if (place && place.seat !== 'nozzle') this.pitch = -0.12;
    this.showHeld();
  }

  stepOut({ object }) {
    const { anchors } = object.asset.userData;
    object.asset.updateMatrixWorld(true);
    const spot = (anchors.exit_anchor ?? anchors.push_anchor ?? object.asset).getWorldPosition(V());
    this.yaw = this.heading(object.asset) + this.lookYaw;
    // Boş bir yer bul: önce çıkış noktası, sonra çevresi.
    const { RAPIER, world, terrain } = this.game;
    const capsule = new RAPIER.Capsule(BODY.halfHeight, BODY.radius);
    for (let ring = 0; ring < 4; ring++) {
      for (let k = 0; k < (ring ? 8 : 1); k++) {
        const angle = (k / 8) * Math.PI * 2;
        const p = V(spot.x + Math.sin(angle) * ring * 0.8, spot.y, spot.z + Math.cos(angle) * ring * 0.8);
        const from = Math.max(spot.y, terrain.contains(p.x, p.z) ? terrain.height(p.x, p.z) : 0) + 1.2;
        const hit = world.castRay(new RAPIER.Ray({ x: p.x, y: from, z: p.z }, { x: 0, y: -1, z: 0 }), 5, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(PLAYER_BIT));
        if (!hit) continue;
        p.y = from - hit.timeOfImpact + 0.04;
        if (world.intersectionWithShape({ x: p.x, y: p.y + BODY.height / 2 + 0.03, z: p.z }, Q(), capsule, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(PLAYER_BIT))) continue;
        this.teleport(p);
        return;
      }
    }
    this.teleport(spot.setY(spot.y + 2.5));
  }

  teleport(point) {
    this.position.copy(point);
    this.previous.copy(point);
    this.drift.set(0, 0, 0);
    this.fall = 0;
    this.body.setTranslation({ x: point.x, y: point.y + BODY.height / 2, z: point.z }, true);
  }

  heading = (object) => {
    const forward = V(0, 0, -1).applyQuaternion(object.getWorldQuaternion(Q()));
    return Math.atan2(-forward.x, -forward.z);
  };

  /* --------------------------------- adım ---------------------------------- */

  /** world.step'ten önce, sabit aralıkla. */
  step(dt) {
    this.me.input = this.place ? this.readInput() : {};
    this.me.pitch = this.pitch;
    this.me.eye = this.eye();
    this.previous.copy(this.position);
    if (this.place && this.place.seat !== 'nozzle') {
      const { anchors } = this.place.object.asset.userData;
      const anchor = anchors.driver_seat ?? anchors.seat_anchor ?? anchors.push_anchor;
      anchor.getWorldPosition(this.position);
      this.speed = 0;
      this.me.yaw = this.yaw = this.heading(anchor) + this.lookYaw;
      return;
    }
    this.me.yaw = this.yaw;
    this.walk(dt);
  }

  /** Tutunulan merdiven: { up, toward, over } ya da null. */
  findLadder() {
    for (const object of this.game.ladders) {
      const { asset } = object;
      const up = V(0, 1, 0).applyQuaternion(asset.quaternion);
      if (up.y < 0.6) continue; // yatık merdivene tırmanılmaz
      const [width, length] = asset.userData.size;
      const local = this.position.clone().setY(this.position.y + 0.1).sub(asset.position).applyQuaternion(asset.quaternion.clone().invert());
      if (Math.abs(local.x) > width / 2 + 0.2 || Math.abs(local.z) > GRAB || local.y < -length / 2 - 0.2 || local.y > length / 2 + 0.4) continue;
      const toward = V(0, 0, -(Math.sign(local.z) || 1)).applyQuaternion(asset.quaternion).setY(0).normalize();
      // Bina içinde tavan alçaktır: döşemeyi geçince merdivenin ucuna çıkmadan kata adım atılır.
      const inside = object.slot !== undefined;
      return { object, inside, up, toward, over: local.y > length / 2 + (inside ? -0.4 : 0.12) };
    }
    return null;
  }

  /** Merdivendeyken bu adımın hareketi; tutunmuyorsa null. İleri: çık, geri: in. */
  climb(wish, pace, dt) {
    this.letGo -= dt;
    const ladder = this.letGo > 0 || this.fall > 0.5 ? null : this.findLadder();
    this.climbing = ladder?.inside ? ladder.object : null;
    if (!ladder) return null;
    if (this.down('Space') && !this.grounded) {
      this.letGo = 0.5;
      return null;
    }
    // Tepeyi aşınca çatıya doğru yürür, boşluğa düşmez.
    if (ladder.over) return wish.lengthSq() > 0.01 ? wish.clone().multiplyScalar(pace * 0.6 * dt) : null;
    const push = wish.dot(ladder.toward);
    if (this.grounded && push < 0.25) return null;
    const move = ladder.up.clone().multiplyScalar(Math.abs(push) > 0.25 ? Math.sign(push) * CLIMB * dt : 0);
    // Merdiven boyunca yana kayma: sıyrılıp inebilmek için.
    return move.addScaledVector(wish.clone().addScaledVector(ladder.toward, -push), 1.2 * dt);
  }

  walk(dt) {
    const { concrete, RAPIER } = this.game;
    const wish = V(this.pair('KeyD', 'KeyA') + this.stick.x, 0, this.pair('KeyS', 'KeyW') - this.stick.y);
    if (wish.lengthSq() > 0) wish.clampLength(0, 1).applyAxisAngle(UP, this.yaw);
    const pace = (this.down('ShiftLeft', 'ShiftRight') || this.stick.run) && this.place === null ? RUN * this.sprint : WALK;
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    this.jumpWait = this.down('Space') && !this.jumpHeld ? JUMP_GRACE : this.jumpWait - dt;
    this.jumpHeld = Boolean(this.down('Space'));
    if (this.jumpWait > 0 && this.airTime < JUMP_GRACE && this.fall <= 0) {
      this.fall = JUMP;
      this.grounded = false;
      this.airTime = JUMP_GRACE;
      this.jumpWait = 0;
    }
    const climbing = this.climb(wish, pace, dt);
    this.fall = climbing ? 0 : Math.max(-25, this.fall - 9.81 * dt);
    this.drift.lerp(wish.multiplyScalar(pace), 1 - Math.exp(-dt * (this.grounded ? GRIP : AIR)));
    if (this.drift.lengthSq() < 1e-4) this.drift.set(0, 0, 0);
    if (climbing) this.drift.set(0, 0, 0);
    const move = climbing ?? this.drift.clone().multiplyScalar(dt).setY(this.fall * dt);
    this.controller.computeColliderMovement(this.collider, move, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(CONCRETE_BIT), (collider) => !this.climbing || this.game.objectAt(collider.handle) !== this.climbing);
    const done = this.controller.computedMovement();
    const next = V(this.position.x + done.x, this.position.y + done.y, this.position.z + done.z);
    this.grounded = this.controller.computedGrounded() && this.fall <= 0;
    // Kuru beton: basamaksa çık, duvarsa dur.
    let floor = concrete.floorAt(next.x, next.z, this.position.y);
    if (floor > this.position.y + 0.45) {
      next.x = this.position.x;
      next.z = this.position.z;
      floor = concrete.floorAt(next.x, next.z, this.position.y);
    }
    if (floor >= next.y - 0.02 && floor <= this.position.y + 0.45 && this.fall <= 0) {
      next.y = floor;
      this.grounded = true;
    }
    if (this.grounded) this.fall = Math.max(this.fall, -1);
    else if (this.fall > 0 && done.y < move.y * 0.2) this.fall = 0;
    if (next.y < -12) return void this.teleport(this.home);
    const [dx, dz] = [(next.x - this.position.x) / dt, (next.z - this.position.z) / dt];
    this.speed = Math.hypot(dx, dz);
    // Duvara dayanınca birikmiş hız kalmasın.
    if (this.speed < this.drift.length() * 0.9) this.drift.set(dx, 0, dz);
    this.position.copy(next);
    this.body.setNextKinematicTranslation({ x: next.x, y: next.y + BODY.height / 2, z: next.z });
    if (this.grounded && this.speed > 0.6) {
      this.stride += this.speed * dt;
      if (this.stride > 1.5) {
        this.stride = 0;
        this.sound.play('step');
      }
    }
    return undefined;
  }

  /** Her karede: kamera, eldeki model, önizleme. alpha: iki adım arası oran. */
  frame(dt, alpha) {
    this.moveCamera(alpha);
    this.updateGhost();
    this.updateTools(dt);
    this.animateHands(dt);
    this.promptWait -= dt;
    if (this.promptWait <= 0) {
      this.promptWait = 0.12;
      this.target = this.findTarget();
      this.prompt = this.target?.text ?? '';
    }
  }

  get hint() {
    if (this.place) return this.place.seat === 'nozzle' ? PLACE_HINTS.nozzle : PLACE_HINTS[this.place.object.type];
    if (this.held === 'ladder') return LADDER_HINT;
    return this.placing ? PLACE_HINT : TOOL_HINTS[this.held];
  }

  moveCamera(alpha) {
    const { camera, place } = this;
    // Koşarken görüş açısı hafifçe açılır.
    // Dik tutulan telefonda yanlar kesilir; açı büyür.
    const wide = (camera.aspect < 1 ? 84 : 72) + (place ? 0 : clamp((this.speed - WALK) / (RUN - WALK), 0, 1) * 6);
    if (Math.abs(camera.fov - wide) > 0.05) {
      camera.fov += (wide - camera.fov) * 0.12;
      camera.updateProjectionMatrix();
    }
    const rotation = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(rotation);
    if (!place || place.seat === 'nozzle') {
      camera.position.lerpVectors(this.previous, this.position, alpha);
      camera.position.y += BODY.eye + (this.grounded ? Math.sin((this.stride / 1.5) * Math.PI) * 0.025 * Math.min(1, this.speed / WALK) : 0);
    } else if (place.seat === 'push') {
      const { push_anchor: anchor } = place.object.asset.userData.anchors;
      anchor.getWorldPosition(camera.position);
      camera.position.y = this.game.terrainHeightUnder(camera.position) + BODY.eye;
    } else {
      const { anchors } = place.object.asset.userData;
      const seat = anchors.driver_seat ?? anchors.seat_anchor;
      seat.updateWorldMatrix(true, false);
      camera.position.set(0, BODY.seatedEye, -0.08).applyMatrix4(seat.matrixWorld);
      if (!this.thirdPerson) camera.quaternion.copy(seat.getWorldQuaternion(Q())).multiply(Q().setFromEuler(new THREE.Euler(this.pitch, this.lookYaw, 0, 'YXZ')));
    }
    if (this.thirdPerson) {
      const { RAPIER, world } = this.game;
      const back = V(0, 0, 1).applyEuler(rotation);
      const far = !place ? 3.4 : place.seat === 'driver' ? this.chase ?? 10 : 3.6;
      const start = camera.position.clone().setY(camera.position.y + (place?.seat === 'driver' ? (this.chase ?? 10) * 0.16 : 0.25));
      const own = place ? this.game.physics.get(place.object.asset) : null;
      const hit = world.castRay(new RAPIER.Ray(start, back), far, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(PLAYER_BIT), undefined, undefined, (collider) => !own || this.game.physics.owners.get(collider.handle)?.entry !== own);
      camera.position.copy(start).addScaledVector(back, hit ? Math.max(0.3, hit.timeOfImpact - 0.25) : far);
    }
    camera.updateMatrixWorld(true);
  }

  animateHands(dt) {
    this.kick = Math.max(0, this.kick - dt * 5);
    const holder = this.nozzleHolder ?? this.shown;
    if (!holder) return;
    holder.visible = !this.thirdPerson && (!this.place || Boolean(this.nozzleHolder));
    const { swing } = holder.userData;
    const step = (this.stride / 1.5) * Math.PI * 2;
    const sway = Math.min(1, this.speed / WALK);
    swing.position.set(Math.cos(step) * 0.008 * sway, Math.sin(step) * 0.008 * sway - this.kick * 0.05, -this.kick * 0.06);
    swing.rotation.set(-this.kick * 0.18, 0, 0);
    if (this.swing) {
      const t = this.swing.time;
      const up = THREE.MathUtils.smoothstep(t, 0, 0.38);
      const down = t < 0.38 ? 0 : Math.min(1, ((t - 0.38) / (SLEDGE_HIT_PHASE - 0.38)) ** 2);
      const back = THREE.MathUtils.smoothstep(t, 0.68, 1);
      swing.rotation.x = up * 0.75 - down * 2.05 + back * 1.3;
      swing.position.y += up * 0.16 - down * 0.2 + back * 0.04;
      swing.position.z -= down * 0.22 * (1 - back);
    }
    if (this.cutting) {
      swing.position.z -= 0.12;
      swing.position.x += Math.sin(this.cutting.time * 90) * 0.002;
    }
  }

  /** Ağa giden durum. */
  write() {
    return {
      p: [r3(this.position.x), r3(this.position.y), r3(this.position.z)],
      y: r3(this.yaw),
      t: r3(this.pitch),
      h: this.held,
      l: this.held === 'shovel' ? this.soil : 1,
      s: this.swings,
      v: r3(this.speed),
      w: this.cutting ? 1 : 0,
      i: this.me.input,
    };
  }
}
