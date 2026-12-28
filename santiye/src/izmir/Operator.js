/** Dünya harikaları modundaki oyuncu: yaya iken Sandbox'taki gibi inşa eder, makinede kumandayı kendisi kullanır. */
import * as THREE from 'three';
import { Player } from '../game/Player.js';
import { isTouch } from '../game/Touch.js';
import { PAD_HOOK } from './Rigs.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp } = THREE.MathUtils;
const NEAR_RIG = 8;
const TOOL_NAMES = { hammer: 'çekici (3)', trowel: 'malayı (2)' };
/** Üçüncü şahıs kameranın uzaklığı: başlangıç, en yakın, en uzak. */
const ZOOM = { rig: [19, 9, 50], excavator: [21, 10, 50], pump: [34, 14, 110], crane: [44, 16, 170] };
const floorName = (floor) => (floor > 0 ? `${floor}. kat` : floor === 0 ? 'Zemin' : `${floor}. kat (otopark)`);
const percent = (v) => `%${Math.round(clamp(v, 0, 1) * 100)}`;
const HINTS = {
  rig: 'W/S: yürü · A/D: dön · işaretin üstünde sol tık basılı: del, sonra yeniden bas: betonla çek',
  excavator: 'W/S/A/D: palet · fare: kepçeyi çevir · sol tık basılı: toprağı kaz, kamyona boşalt',
  pump: 'W/A/S/D: hortumu gezdir · sol tık basılı: beton dök, bütün kalıbı doldur',
  crane: 'W/A/S/D: kancayı götür · R/F: kaldır/indir · sol tık: yükü bağla / bırak',
};

export class Operator extends Player {
  giant = true;
  floor = 0;
  sprint = 2.1;

  constructor(setup) {
    super(setup);
    this.home = V(((this.id - 1) % 4) * 1.6 - 2.4, 0.1, 66 + Math.floor((this.id - 1) / 4) * 1.6);
    this.teleport(this.home);
    this.yaw = 0;
    this.pitch = 0.05;
    const box = (color, opacity) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: 0xeafff0 })));
      Object.assign(mesh, { matrixAutoUpdate: false, visible: false, renderOrder: 5 });
      this.game.scene.add(mesh);
      return mesh;
    };
    /** Yapılacak yer (yeşil) ve elle yapılan işte bakılan nokta (sarı). */
    this.marker = box(0x2bff5e, 0.3);
    this.spot = box(0xffd23d, 0.4);
    this.mark = null;
    this.drone = false;
    this.zoom = {};
    this.game.notifyHere = (text) => this.toast(text);
  }

  get rig() {
    return this.place?.object ?? null;
  }

  get hint() {
    if (this.drone) return 'Fare: çevresinde dön · Tekerlek: yaklaş · V: dronu kapat';
    if (this.rig) return `${HINTS[this.rig.kind]} · Tekerlek: yaklaş · C: kabin · E: in`;
    return `${super.hint} · X: sıradaki iş · V: dron`;
  }

  /* --------------------------------- işler --------------------------------- */

  /** X: sıradaki işin makinesinin ya da işaretli yerin yanına götürür; işi oyuncu yapar. */
  equipNext() {
    const { game } = this;
    if (game.plan.done) return void this.toast('Kule bitti. Menüden yeni bir harika seçebilirsin.');
    const ready = game.plan.ready();
    const [slot] = ready;
    if (!slot) return;
    if (this.rig && this.rig.kind === slot.vehicle) return void this.toast('Doğru makinedesin, işaretli yere git.');
    if (this.place) {
      this.next = true; // inince yola çıkar
      return void this.request({ a: 'leave' });
    }
    if (!slot.vehicle) {
      const { stand } = slot;
      this.teleport(stand.clone().setY(stand.y + 0.15));
      this.face(V().setFromMatrixPosition(slot.matrix));
      return void this.toast(`${game.jobName(slot)}: ${TOOL_NAMES[slot.hand.tool]} eline al`);
    }
    const rigs = game.machines.rigs.filter(({ kind, index }) => kind === slot.vehicle && game.machines.occupant(index) === null);
    if (!rigs.length) return void this.toast('Makine dolu, biraz sonra dene.');
    const centre = slot.bounds.getCenter(V());
    rigs.sort((a, b) => a.tip.setY(0).distanceToSquared(centre) - b.tip.setY(0).distanceToSquared(centre));
    this.teleport(this.exitOf(rigs[0]));
    this.face(rigs[0].position.clone().setY(this.position.y + 1.6));
    this.toast(`${game.machineName(slot.vehicle)}: ${isTouch() ? 'binip kullan' : 'E ile bin'}`);
  }

  face(point) {
    const to = point.sub(this.eye());
    this.yaw = Math.atan2(-to.x, -to.z);
    this.pitch = clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)), -1.1, 1);
  }

  findMark() {
    if (this.place || this.drone || this.thirdPerson) return null;
    return this.game.plan.findMark(this.eye(), V(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')));
  }

  doMark({ slot, k }) {
    this.repeat = slot.type === 'paint' ? 0.16 : 0.32;
    this.kick = 1.6;
    this.request({ a: 'mark', i: slot.index, k });
  }

  /* --------------------------------- girdi --------------------------------- */

  press() {
    if (this.drone) return;
    if (this.place) return void (this.mouseDown = true);
    const mark = this.findMark();
    if (mark && !this.placing) {
      this.mouseDown = true;
      const { tool } = mark.slot.hand;
      if (this.held !== tool) return void this.toast(`Bu iş için ${TOOL_NAMES[tool]} eline al.`);
      return void this.doMark(mark);
    }
    super.press();
  }

  pickUp() {
    if (!this.drone) super.pickUp();
  }

  /** Kürek, kazı alanındaki toprağı da alır. */
  useShovel() {
    const { point } = this.aim(2.7);
    const slot = !this.soil && point && point.y < 0.2 ? this.game.soilAt(point) : null;
    if (!this.soil && slot) {
      this.kick = 1.6;
      const [x, y, z] = point.toArray().map((v) => Math.round(v * 1000) / 1000);
      this.request({ a: 'dig', i: slot.index, x, y, z });
      this.soil = 1;
      this.sound.play('dig');
      return void this.showHeld();
    }
    super.useShovel();
  }

  look(dx, dy) {
    const scale = 0.0021 * this.settings.sensitivity;
    if (this.drone) {
      this.orbit.yaw -= dx * scale;
      this.orbit.pitch = clamp(this.orbit.pitch - dy * scale, -1.4, 0.25);
      return;
    }
    this.yaw -= dx * scale;
    this.pitch = clamp(this.pitch - dy * scale, -1.5, this.place && this.thirdPerson ? 0.1 : 1.5);
  }

  wheel(direction, fine) {
    if (this.drone) this.orbit.far = clamp(this.orbit.far * (direction > 0 ? 1.12 : 0.89), 40, 1500);
    else if (this.rig) {
      const [, least, most] = ZOOM[this.rig.kind];
      this.zoom[this.rig.kind] = clamp(this.far * (direction > 0 ? 1.12 : 0.89), least, most);
    } else super.wheel(direction, fine);
  }

  get far() {
    return this.zoom[this.rig.kind] ?? ZOOM[this.rig.kind][0];
  }

  keyDown(code) {
    if (this.keys.has(code)) return;
    if (code === 'KeyV') return void this.fly();
    if (this.drone && code !== 'KeyE') return;
    if (this.place) {
      this.keys.add(code);
      if (code === 'KeyE') this.interact();
      else if (code === 'KeyC') this.thirdPerson = !this.thirdPerson;
      else if (code === 'KeyX') this.equipNext();
      return;
    }
    if (code === 'KeyB') return void this.ride();
    if (code === 'ArrowUp' || code === 'ArrowDown') {
      this.keys.add(code);
      this.stepFloor();
      this.floorWait = 0.35;
      return;
    }
    super.keyDown(code);
  }

  /** Oklar kat seçer; basılı tutunca hızlanır. */
  stepFloor(by = 1) {
    this.floor = clamp(this.floor + this.pair('ArrowUp', 'ArrowDown') * by, -2, this.game.plan.topFloor);
  }

  ride() {
    if (this.place) return void this.toast('Önce makineden in.');
    const spot = this.game.floorSpot(this.floor);
    if (!spot) return void this.toast('O kat daha yapılmadı.');
    this.teleport(spot.setY(spot.y + 0.1));
    this.sound.play('click');
  }

  /** Dron: kuleyi ve İzmir'i dışarıdan gösterir. */
  fly() {
    this.drone = !this.drone;
    this.releaseAll();
    const top = Math.max(60, this.game.plan.done ? this.game.plan.building.height : this.game.reach + 40);
    this.orbit = { yaw: this.yaw + 0.5, pitch: -0.28, far: top * 1.15 + 60, top };
  }

  findTarget() {
    if (this.place) return null;
    const { machines } = this.game;
    let [best, near] = [null, NEAR_RIG];
    const wanted = this.game.plan.ready()[0]?.vehicle;
    for (const rig of machines.rigs) {
      const real = rig.position.distanceTo(this.position);
      const away = rig.kind === wanted ? real * 0.4 : real; // yan yana iki makinede işi olan seçilir
      if (rig.gone || real > NEAR_RIG || away > near) continue;
      [best, near] = [rig, away];
    }
    if (!best) return null;
    if (machines.occupant(best.index) !== null) return { text: 'Başkası kullanıyor' };
    return { id: best.index + 1, text: `E: Bin (${this.game.machineName(best.kind)})` };
  }

  interact() {
    if (this.drone) return;
    if (this.place) return void this.request({ a: 'leave' });
    const target = this.findTarget();
    if (target?.id) this.request({ a: 'use', m: target.id - 1 });
  }

  setPlace(place, before) {
    this.place = place;
    this.lookYaw = 0;
    this.keys.clear();
    this.mouseDown = false;
    this.mark = null;
    this.thirdPerson = Boolean(place);
    this.pitch = { crane: -0.75, pump: -0.7, rig: -0.3, excavator: -0.5 }[place?.object.kind] ?? -0.08;
    this.collider.setEnabled(!place);
    this.turned = undefined;
    if (!place && before) {
      this.teleport(this.exitOf(before.object));
      if (this.next) {
        this.next = false;
        this.equipNext();
      }
    }
    this.showHeld();
  }

  /** Makinenin yanında boş bir ayak basacak yer. */
  exitOf(rig) {
    const { RAPIER, world } = this.game;
    const inward = Math.sign(-rig.home[0]);
    const base = rig.position;
    const spots = rig.over ? [V(inward * 3, 0, 0), V(0, 0, 3), V(0, 0, -3)] : [0, 1, 2, 3, 4, 5, 6, 7].map((k) => V(inward, 0, 0).applyAxisAngle(V(0, 1, 0), rig.s.yaw + (k * Math.PI) / 4).multiplyScalar(5.4));
    const capsule = new RAPIER.Capsule(0.6, 0.26);
    for (const spot of spots) {
      const p = spot.clone().add(base);
      const ground = this.game.groundAt(p.x, p.z);
      if (ground === null || Math.abs(ground - base.y) > 2) continue;
      p.y = ground + 0.12;
      if (!world.intersectionWithShape({ x: p.x, y: p.y + 0.95, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, capsule, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.collider)) return p;
    }
    return spots[0].clone().add(base).setY(base.y + 0.3);
  }

  /* --------------------------------- akış ---------------------------------- */

  step(dt) {
    const { rig } = this;
    if (!rig) {
      super.step(dt);
      // Dronla bakarken gövde yerinde durur; dünya oyuncudan girdi almaz.
      this.me.input = {};
      return;
    }
    // Kamera makineyle birlikte döner; bakış yönü kumandanın parçasıdır.
    if (this.turned !== undefined && !rig.over) this.yaw += rig.s.yaw - this.turned;
    this.turned = rig.s.yaw;
    this.me.input = this.drone ? {} : this.readInput();
    this.previous.copy(this.position);
    rig.seat.getWorldPosition(this.position);
    Object.assign(this.me, { yaw: this.yaw, pitch: this.pitch, eye: this.eye() });
    this.speed = 0;
  }

  frame(dt, alpha) {
    if (this.drone || this.place) {
      if (this.ghost) this.ghost.visible = false;
      if (this.drone) this.moveDrone();
      else this.moveRigCamera();
      if (this.shown) this.shown.visible = false;
      this.mark = this.target = null;
    } else {
      super.frame(dt, alpha);
      this.mark = this.findMark();
      if (this.mouseDown && this.mark && this.held === this.mark.slot.hand.tool && this.repeat <= 0) this.doMark(this.mark);
      if (this.pair('ArrowUp', 'ArrowDown')) {
        this.floorWait -= dt;
        if (this.floorWait <= 0) {
          this.floorWait = 0.1;
          this.stepFloor(2);
        }
      }
    }
    this.point();
    this.guideWait = (this.guideWait ?? 0) - dt;
    if (this.guideWait > 0) return;
    this.guideWait = 0.12;
    this.guide = this.advise();
    if (this.drone) this.prompt = '';
    else if (this.place) this.prompt = this.guide;
    else if (this.mark && !this.placing) this.prompt = this.held === this.mark.slot.hand.tool ? this.game.jobName(this.mark.slot) : `${this.game.jobName(this.mark.slot)}: ${TOOL_NAMES[this.mark.slot.hand.tool]} eline al`;
    else this.prompt = this.target?.text ?? '';
  }

  /** İşaret kutuları: makinede hedef, yayayken yapılacak nokta. */
  point() {
    const { marker, spot, game, rig } = this;
    const show = (mesh, box) => {
      mesh.visible = Boolean(box);
      if (box) mesh.matrix.makeTranslation(...box.getCenter(V()).toArray()).scale(box.getSize(V()).addScalar(0.15));
    };
    let goal = null;
    if (rig) goal = this.goalOf(rig);
    else if (!game.plan.done) goal = game.plan.ready().find(({ vehicle }) => !vehicle)?.bounds;
    show(marker, goal);
    marker.material.opacity = 0.28 + Math.sin(game.time * 5) * 0.1;
    const mark = this.mark?.slot.marks[this.mark.k];
    spot.visible = Boolean(mark);
    if (mark) spot.matrix.copy(mark.matrix).scale(mark.size.clone().addScalar(0.08));
  }

  /** Makinenin gideceği yerin kutusu. */
  goalOf(rig) {
    const { plan } = this.game;
    const around = (at, w, h) => new THREE.Box3(V(at.x - w, at.y, at.z - w), V(at.x + w, at.y + h, at.z + w));
    const { tip, s } = rig;
    const nearest = (list) => list.map((slot) => [slot, slot.bounds.getCenter(V()).setY(0).distanceToSquared(tip.clone().setY(0))]).sort((a, b) => a[1] - b[1])[0]?.[0] ?? null;
    if (rig.kind === 'rig') {
      const slot = plan.slots[s.slot] ?? nearest(plan.ready().filter(({ vehicle }) => vehicle === 'rig'));
      if (!slot) return null;
      const at = V().setFromMatrixPosition(slot.matrix);
      return around(at.setY(at.y - 0.3), 1.1, 2.4);
    }
    if (rig.kind === 'excavator') {
      if (s.load) return around(V(s.tx, s.ty + 1.6, s.tz), 2.4, 2.4);
      return this.game.soilAt(tip)?.bounds ?? nearest(plan.ready().filter(({ kind }) => kind === 'earth'))?.bounds ?? null;
    }
    if (rig.kind === 'pump') return (plan.slots[s.slot] && !plan.slots[s.slot].done ? plan.slots[s.slot] : nearest(this.game.pours()))?.bounds ?? null;
    const goal = rig.craneGoal(this.game);
    if (!goal) return null;
    return s.load >= 0 || goal.slot.kind === 'strip' ? goal.slot.bounds : around(rig.pad, 3.4, PAD_HOOK - 1);
  }

  /** Makinede şimdi ne yapılacağı. */
  advise() {
    const { rig, game } = this;
    if (!rig) return '';
    const { s } = rig;
    const wanted = game.plan.ready();
    if (!wanted.some(({ vehicle }) => vehicle === rig.kind)) return game.plan.done ? 'Kule bitti!' : `Bu makinenin işi yok · ${isTouch() ? 'Sıradaki iş' : 'X: sıradaki iş'}`;
    const click = isTouch() ? 'Kullan' : 'Sol tık';
    if (rig.kind === 'rig') {
      if (s.jam) return 'Burgu ısındı: bırak, soğusun';
      if (s.up) return `${click} basılı: betonla yukarı çek`;
      if (s.slot >= 0) return `${click} basılı: del`;
      return 'Burguyu yeşil işaretin üstüne getir';
    }
    if (rig.kind === 'excavator') {
      if (s.load) return rig.atTruck ? `${click} basılı: kamyona boşalt` : 'Kepçe dolu: kamyona bak';
      return s.slot >= 0 ? `${click} basılı: kaz` : 'Kepçeyi yeşil alana çevir';
    }
    if (rig.kind === 'pump') return s.slot >= 0 ? `${click} basılı: dök, hortumu boş yerlere gezdir` : 'Hortumu yeşil kalıbın üstüne getir';
    const goal = rig.craneGoal(game);
    if (!goal) return 'Öteki vinç son parçayı taşıyor';
    const [away, up] = [Math.hypot(goal.at.x - s.hx, goal.at.z - s.hz), goal.at.y - s.hy];
    if (rig.reached(goal.at)) return s.load >= 0 ? `${click}: yerine bırak` : goal.slot.kind === 'strip' ? `${click}: kalıbı sök` : `${click}: yükü bağla`;
    const way = Math.abs(up) < 2.6 ? '' : up > 0 ? ` · ${Math.round(up)} m kaldır` : ` · ${Math.round(-up)} m indir`;
    return `${s.load >= 0 ? game.jobName(goal.slot) : goal.slot.kind === 'strip' ? 'Kalıba yanaş' : 'Yük sahasından parça al'} · ${Math.round(away)} m uzakta${way}`;
  }

  moveRigCamera() {
    const { camera, rig } = this;
    camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    if (Math.abs(camera.fov - 72) > 0.05) {
      camera.fov += (72 - camera.fov) * 0.12;
      camera.updateProjectionMatrix();
    }
    if (!this.thirdPerson) {
      rig.seat.updateWorldMatrix(true, false);
      rig.seat.getWorldPosition(camera.position);
      camera.position.y += 0.85;
    } else {
      const { s } = rig;
      const focus = rig.over ? V(s.hx, s.hy - 3, s.hz) : rig.kind === 'pump' ? V(s.hx, s.hy + 1, s.hz) : V(s.x, s.y + 4, s.z);
      camera.position.copy(focus).addScaledVector(V(0, 0, 1).applyQuaternion(camera.quaternion), this.far);
      camera.position.y = Math.max(camera.position.y, focus.y - 2, s.y + 1.2);
    }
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
    const { rig, game } = this;
    if (this.drone) return 'Dron';
    if (rig) {
      const { s } = rig;
      const name = game.machineName(rig.kind);
      if (rig.kind === 'rig') return s.depth > 0 ? `Derinlik ${percent(s.depth)} · Isı ${percent(s.heat)}` : name;
      if (rig.kind === 'excavator') return s.load ? 'Kepçe dolu' : s.fill > 0 ? `Kepçe ${percent(s.fill)}` : name;
      if (rig.kind === 'pump') return s.slot >= 0 ? `Dolan beton ${percent(game.plan.slots[s.slot]?.amount ?? 0)}` : name;
      return `Kanca ${Math.round(s.hy)} m${s.load >= 0 ? ' · yüklü' : ''}`;
    }
    const slot = game.plan.ready()[0];
    const next = slot ? `Sıradaki: ${slot.vehicle ? game.machineName(slot.vehicle) : game.jobName(slot)} · ` : '';
    return `${next}Asansör${isTouch() ? '' : ' (↑/↓, B)'}: ${floorName(this.floor)}`;
  }
}
