/** Dünya harikaları modundaki oyuncu: iş seçer, makineye biner, asansörle katlara çıkar, dronla bakar. */
import * as THREE from 'three';
import { Player } from '../game/Player.js';
import { isTouch } from '../game/Touch.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp } = THREE.MathUtils;
const NEAR_RIG = 5;
const floorName = (floor) => (floor > 0 ? `${floor}. kat` : floor === 0 ? 'Zemin' : `${floor}. kat (otopark)`);

export class Operator extends Player {
  noBar = true;
  flow = false;
  floor = 0;
  sprint = 2.1;

  constructor(setup) {
    super(setup);
    this.home = V(((this.id - 1) % 4) * 1.6 - 2.4, 0.1, 66 + Math.floor((this.id - 1) / 4) * 1.6);
    this.teleport(this.home);
    this.yaw = 0;
    this.pitch = 0.05;
    this.marker = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x5dff8a, transparent: true, opacity: 0.3, depthWrite: false }));
    this.edges = new THREE.LineSegments(new THREE.EdgesGeometry(this.marker.geometry), new THREE.LineBasicMaterial({ color: 0xeafff0 }));
    this.marker.add(this.edges);
    Object.assign(this.marker, { matrixAutoUpdate: false, visible: false, renderOrder: 5 });
    this.game.scene.add(this.marker);
    this.job = null;
    this.asked = null;
    this.wait = 0;
    this.drone = false;
    this.game.notifyHere = (text) => this.toast(text);
  }

  get held() {
    return 'hammer';
  }

  get placing() {
    return false;
  }

  get rig() {
    return this.place?.object ?? null;
  }

  get hint() {
    if (this.drone) return 'Fare: çevresinde dön · Tekerlek: yaklaş · V: dronu kapat';
    if (this.place) return 'Sol tık basılı: çalış · bakarak iş seç · G: sıradaki iş · C: kamera · V: dron · E: in';
    return `Sol tık basılı: çalış · G: sıradaki iş · Tekerlek: kat seç, R: asansör (${floorName(this.floor)}) · E: makineye bin · Shift: koş · V: dron`;
  }

  /* --------------------------------- işler --------------------------------- */

  /** Bu oyuncunun şimdi yapabileceği işlerden baktığına en yakını. */
  pick() {
    const { game } = this;
    const mine = game.works.get(this.id);
    const taken = new Set([...game.works].filter(([id]) => id !== this.id).map(([, slot]) => slot));
    const ready = game.plan.ready().filter((slot) => game.fits(this.id, slot));
    if (mine && ready.includes(mine)) return mine;
    const free = ready.filter((slot) => !taken.has(slot));
    const list = free.length ? free : ready;
    if (!list.length) return null;
    const [origin, way] = [this.camera.position, this.camera.getWorldDirection(V())];
    let [best, most] = [null, this.place ? 0.975 : 0.7];
    for (const slot of list) {
      const dot = V().setFromMatrixPosition(slot.matrix).sub(origin).normalize().dot(way);
      if (dot > most) [best, most] = [slot, dot];
    }
    return best ?? list[0];
  }

  press() {
    this.mouseDown = true;
    this.wait = 0;
    if (this.pick()) return;
    const { plan } = this.game;
    if (plan.done) return void this.toast('Kule bitti. Menüden yeni bir harika seçebilirsin.');
    const [slot] = plan.ready();
    if (slot) this.toast(slot.vehicle ? `Bu iş için ${this.game.machineName(slot.vehicle).toLowerCase()} gerekli. ${isTouch() ? 'Sıradaki işe dokun.' : 'G: sıradaki iş'}` : `İşaretli yere yaklaş. ${isTouch() ? 'Sıradaki işe dokun.' : 'G: sıradaki iş'}`);
  }

  release() {
    this.mouseDown = false;
    if (this.asked) this.request({ a: 'stop' });
    this.asked = null;
  }

  pickUp() {}

  /** G: sıradaki işin makinesine biner ya da yanına gider. */
  equipNext() {
    this.flow = true;
    this.goToJob(true);
  }

  goToJob(loud) {
    const { game } = this;
    const taken = new Set([...game.works].filter(([id]) => id !== this.id).map(([, slot]) => slot));
    const ready = game.plan.ready();
    const slot = ready.find((item) => !taken.has(item)) ?? ready[0];
    if (!slot) return;
    if (!slot.vehicle) {
      if (this.place) return void this.request({ a: 'leave' }); // inince akış sürer
      const stand = slot.stand ?? V().setFromMatrixPosition(slot.matrix);
      this.teleport(stand.clone().setY(stand.y + 0.15));
      const to = V().setFromMatrixPosition(slot.matrix).sub(stand);
      this.yaw = Math.atan2(-to.x, -to.z);
      this.pitch = clamp(Math.atan2(to.y - 1.6, Math.hypot(to.x, to.z)), -0.9, 0.9);
      return;
    }
    if (this.rig?.kind === slot.vehicle) return;
    const at = V().setFromMatrixPosition(slot.matrix);
    const rigs = game.machines.rigs.filter(({ kind, index }) => kind === slot.vehicle && game.machines.occupant(index) === null);
    if (!rigs.length) {
      if (loud) this.toast('Makine dolu, biraz sonra dene.');
      return;
    }
    rigs.sort((a, b) => a.position.distanceToSquared(at) - b.position.distanceToSquared(at));
    this.request({ a: 'use', m: rigs[0].index });
  }

  work(dt) {
    this.wait -= dt;
    this.job = this.pick();
    if (this.job) {
      const mine = this.game.works.get(this.id);
      if (this.mouseDown && mine !== this.job && (this.asked !== this.job || this.wait <= 0)) {
        this.request({ a: 'work', i: this.job.index });
        this.asked = this.job;
        this.wait = 0.4;
      }
    } else if (this.flow && this.wait <= 0) {
      this.wait = 0.5;
      this.goToJob(false);
    }
  }

  /* --------------------------------- girdi --------------------------------- */

  look(dx, dy) {
    if (!this.drone) return super.look(dx, dy);
    const scale = 0.0021 * this.settings.sensitivity;
    this.orbit.yaw -= dx * scale;
    this.orbit.pitch = clamp(this.orbit.pitch - dy * scale, -1.4, 0.25);
    return undefined;
  }

  wheel(direction, fine) {
    if (this.drone) return void (this.orbit.far = clamp(this.orbit.far * (direction > 0 ? 1.12 : 0.89), 40, 1500));
    if (this.place) return;
    // Basılı tutunca ya da hızlı çevirince beşer beşer.
    const now = performance.now();
    this.quick = now - (this.turned ?? 0) < 170 ? (this.quick ?? 0) + 1 : 0;
    this.turned = now;
    this.floor = clamp(this.floor - direction * (fine ? 10 : this.quick > 8 ? 5 : 1) * (isTouch() ? -1 : 1), -2, this.game.plan.topFloor);
  }

  selectSlot(slot) {
    if (slot === 1) this.equipNext();
  }

  keyDown(code) {
    if (this.keys.has(code)) return;
    this.keys.add(code);
    if (code === 'KeyG' || code === 'KeyX') this.equipNext();
    else if (code === 'KeyE') this.interact();
    else if (code === 'KeyC') this.thirdPerson = !this.thirdPerson;
    else if (code === 'KeyR') this.ride();
    else if (code === 'KeyV') this.fly();
    else if (code === 'KeyF') this.press();
  }

  keyUp(code) {
    super.keyUp(code);
    if (code === 'KeyF') this.release();
  }

  releaseAll() {
    super.releaseAll();
    this.release();
  }

  ride() {
    if (this.place) return void this.toast('Önce makineden in.');
    const spot = this.game.floorSpot(this.floor);
    if (!spot) return void this.toast('O kat daha yapılmadı.');
    this.flow = false;
    this.teleport(spot.setY(spot.y + 0.1));
    this.sound.play('click');
  }

  /** Dron: kuleyi ve İzmir'i dışarıdan gösterir. */
  fly() {
    this.drone = !this.drone;
    const top = Math.max(60, this.game.plan.done ? this.game.plan.building.height : this.game.reach + 40);
    this.orbit = { yaw: this.yaw + 0.5, pitch: -0.28, far: top * 1.15 + 60, top };
  }

  findTarget() {
    if (this.place) return null;
    const { machines } = this.game;
    let [best, near] = [null, NEAR_RIG];
    for (const rig of machines.rigs) {
      const away = rig.position.distanceTo(this.position);
      if (rig.gone || away > near + (rig.over ? 0 : 3)) continue;
      [best, near] = [rig, away];
    }
    if (!best) return null;
    if (machines.occupant(best.index) !== null) return { text: 'Başkası kullanıyor' };
    return { id: best.index + 1, text: `E: Bin (${this.game.machineName(best.kind)})` };
  }

  interact() {
    this.flow = false;
    if (this.place) return void this.request({ a: 'leave' });
    const target = this.findTarget();
    if (target?.id) this.request({ a: 'use', m: target.id - 1 });
  }

  setPlace(place, before) {
    this.place = place;
    this.asked = null;
    this.lookYaw = 0;
    this.pitch = { crane: -0.45, pump: -0.5 }[place?.object.kind] ?? (place ? -0.22 : -0.08);
    this.chase = place?.object.kind === 'crane' ? 34 : 21;
    this.thirdPerson = Boolean(place) && place.object.kind !== 'crane';
    this.collider.setEnabled(!place);
    if (!place && before) {
      const spot = before.object.door;
      this.teleport(spot.setY(Math.max(0.1, spot.y + 0.15)));
    }
    this.showHeld();
  }

  /* --------------------------------- akış ---------------------------------- */

  step(dt) {
    super.step(dt);
    this.me.input = {};
  }

  frame(dt, alpha) {
    this.work(dt);
    if (this.drone) this.moveDrone();
    else {
      this.moveCamera(alpha);
      if (this.thirdPerson && this.rig?.kind === 'pump') this.watchPour();
    }
    this.animateHands(dt);
    if (this.shown && this.drone) this.shown.visible = false;
    if (this.game.works.get(this.id)?.kind === 'nail' && this.kick <= 0) {
      this.kick = 1.6;
      this.sound.play('hit', this.position, 2);
    }
    const { job, marker } = this;
    marker.visible = Boolean(job) && this.game.works.get(this.id) !== job;
    if (job) {
      marker.matrix.copy(job.matrix).scale(job.size.clone().addScalar(0.12));
      marker.material.opacity = 0.2 + Math.sin(this.game.time * 5) * 0.09;
    }
    this.promptWait -= dt;
    if (this.promptWait > 0) return;
    this.promptWait = 0.12;
    this.target = this.findTarget();
    const word = job && !this.mouseDown ? `${this.game.jobName(job)}${isTouch() ? '' : ' (sol tıkı basılı tut)'}` : '';
    this.prompt = this.drone ? '' : this.place || !this.target ? word : this.target.text;
  }

  /** Pompacı, betonun aktığı yeri görür. */
  watchPour() {
    const { camera } = this;
    camera.position.copy(this.rig.aim).addScaledVector(V(0, 0, 1).applyQuaternion(camera.quaternion), 38);
    camera.position.y = Math.max(this.rig.aim.y + 3, camera.position.y);
    camera.updateMatrixWorld(true);
  }

  moveDrone() {
    const { yaw, pitch, far, top } = this.orbit;
    const { camera } = this;
    const rotation = new THREE.Euler(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(rotation);
    camera.position.set(0, top * 0.5, 0).addScaledVector(V(0, 0, 1).applyEuler(rotation), far);
    camera.position.y = Math.max(4, camera.position.y);
    camera.updateMatrixWorld(true);
  }

  gauge() {
    const slot = this.game.works.get(this.id);
    if (slot) return `${this.game.jobName(slot)} %${Math.round(clamp(slot.amount, 0, 1) * 100)}`;
    if (this.drone) return 'Dron';
    if (this.place) return this.game.machineName(this.rig.kind) + (this.rig.over ? ` · ${Math.round(this.rig.high)} m` : '');
    return this.position.y > 6 || this.floor !== 0 ? `Yükseklik ${Math.round(this.position.y)} m · Asansör: ${floorName(this.floor)}` : `Asansör: ${floorName(this.floor)}`;
  }
}
