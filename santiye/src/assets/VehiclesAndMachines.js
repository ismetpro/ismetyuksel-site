/**
 * VehiclesAndMachines.js
 * ---------------------------------------------------------------------------
 * Çalışabilir dört iş makinası:
 *
 *   createWheelbarrow()     setTrayFill, driveVehicle
 *   createConcreteMixer()   driveVehicle, setVehicleJoints, spinMixerDrum
 *   createConcretePump()    driveVehicle, setVehicleJoints, followNozzle, aimPumpBoom, updatePumpHose,
 *                           setOutriggers, setHopperFill, spinAgitator, dockNozzle, stowPumpBoom
 *   createExcavator()       driveTracks, setVehicleJoints, setBucketLoad, setJoysticks
 *
 * YÖN VE ORİJİN
 *  - Orijin zeminde, aracın ortasındadır. İleri yön -Z, sağ +X. Sürücü koltuğu soldadır (-X).
 *  - Kollar (bom, ön kol, kepçe) açı 0 iken -Z'ye uzanır; pozitif rotation.x yukarı kaldırır.
 *
 * EKLEMLER (userData.joints)
 *  - { part, axis, min, max, value }. `setVehicleJoints(vehicle, { boom: 0.5 })` sınırlar,
 *    uygular, hidrolik pistonları ve kepçe bağlantılarını yeniden hizalar.
 *  - Bir parçanın rotation'ı doğrudan değiştirilirse ardından `userData.refresh()` çağırın.
 *
 * FİZİK
 *  - userData.colliders  : ana gövdeye (şasi) ait collider'lar, group'un yerel uzayında.
 *  - userData.partBodies : hareketli parçaların collider'ları, KENDİ parçasının yerel uzayında:
 *      { boom: { mass, colliders: [...] }, ... }. Her parçaya kinematik bir gövde verip
 *      parçanın dünya dönüşümünü izletin.
 *  - physics.mass toplam ağırlıktır (hasar formülü), physics.chassisMass yalnızca şasidir.
 *  - userData.wheels     : tekerleklerin collider'ı yoktur; Rapier
 *      DynamicRayCastVehicleController.addWheel() için hazır değerler taşır.
 *      indexUpAxis = 1, setIndexForwardAxis = 2 kullanın. Bu kurulumda NEGATİF
 *      setWheelEngineForce aracı ileri (-Z) iter; pozitif setWheelSteering sola döndürür.
 *  - Aynı makinenin kendi parçaları birbirine değer: partBodies ile şasiyi aynı çarpışma
 *    grubuna koyup grup içi teması kapatın.
 *  - El arabası tekerleği gerçek bir gövdedir: partBodies.wheel ve revolute eklem.
 */

import * as THREE from 'three';
import {
  MeshBuilder,
  cachedGeometry,
  colliderVolume,
  createAnchor,
  cuboidCollider,
  cylinderCollider,
  finalizeAsset,
} from './BuildingMaterials.js';
import { getMaterial, getPaintMaterial, getTileMeters, getWetnessMaterial } from './ProceduralTextures.js';

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

/* ========================================================================== */
/* 1. MATERYAL PALETİ VE KISA GEOMETRİ YARDIMCILARI                            */
/* ========================================================================== */

/** Bütün makine geometrileri aynı grup numaralarını kullanır. */
const SLOT = Object.freeze({
  paint: 0,
  accent: 1,
  black: 2,
  steel: 3,
  raw: 4,
  chrome: 5,
  diamond: 6,
  hazard: 7,
  rubber: 8,
  interior: 9,
  lamp: 10,
  tail: 11,
  amber: 12,
});
const PLAIN = [1, 1];
const slotTiles = () => [
  PLAIN,
  PLAIN,
  PLAIN,
  getTileMeters('steel_brushed'),
  getTileMeters('steel_raw'),
  PLAIN,
  getTileMeters('diamond_plate_steel'),
  getTileMeters('hazard_stripes'),
  PLAIN,
  PLAIN,
  PLAIN,
  PLAIN,
  PLAIN,
];

const lampMaterials = {};
function lampMaterial(name, color, emissive, intensity) {
  if (!lampMaterials[name]) {
    lampMaterials[name] = new THREE.MeshStandardMaterial({ name, color, emissive, emissiveIntensity: intensity, roughness: 0.25 });
  }
  return lampMaterials[name];
}

const palettes = new Map();
function palette(paint, accent) {
  const key = `${paint}:${accent}`;
  if (!palettes.has(key)) {
    palettes.set(key, [
      getPaintMaterial(paint),
      getPaintMaterial(accent),
      getMaterial('black_plastic'),
      getMaterial('steel_brushed'),
      getMaterial('steel_raw'),
      getMaterial('chrome'),
      getMaterial('diamond_plate_steel'),
      getMaterial('hazard_stripes'),
      getMaterial('rubber'),
      getPaintMaterial(0x5b5f66, { roughness: 0.8, metalness: 0 }),
      lampMaterial('lamp_white', 0xf4f6f2, 0xfff3d0, 0.35),
      lampMaterial('lamp_red', 0xb3150f, 0x7a0500, 0.4),
      lampMaterial('lamp_amber', 0xff9a1f, 0xb35500, 0.45),
    ]);
  }
  return palettes.get(key);
}

/** Geometriyi anahtarla önbellekten alır ve paletli mesh olarak ekler. */
function solid(parent, name, key, materials, build) {
  const geometry = cachedGeometry(`vehicle:${key}`, () => {
    const builder = new MeshBuilder();
    build(builder);
    const result = builder.build(slotTiles());
    if (result.groups.length === 0) result.addGroup(0, result.getAttribute('position').count, 0);
    return result;
  });
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function node(parent, name, x = 0, y = 0, z = 0) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

/** Merkezi ve ölçüsü verilen pahlı kutu. */
function box(b, slot, [w, h, d], [x, y, z], { c = 0.015, rx = 0, ry = 0, rz = 0 } = {}) {
  const matrix = at(x, y, z);
  if (rx || ry || rz) matrix.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  b.chamferedBox(w, h, d, c, { material: slot, matrix });
}

const AXIS = {
  x: new THREE.Matrix4().makeRotationZ(-HALF_PI),
  y: new THREE.Matrix4(),
  z: new THREE.Matrix4().makeRotationX(HALF_PI),
};

/** Uçları kırık silindir; `axis` yönünde, merkezi verilen noktada. */
function cylinder(b, slot, axis, radius, length, [x, y, z], { radial = 16, c = Math.min(radius, length) * 0.12, faceted = false } = {}) {
  const h = length / 2;
  b.loft(
    [
      { y: -h, rx: radius - c },
      { y: -h + c, rx: radius, crease: true },
      { y: h - c, rx: radius, crease: true },
      { y: h, rx: radius - c },
    ],
    { radial, faceted, material: slot, matrix: at(x, y, z).multiply(AXIS[axis]) }
  );
}

function pipe(b, slot, radius, points, options = {}) {
  b.tube(points.map(([x, y, z]) => vec(x, y, z)), radius, { material: slot, ...options });
}

/** Cam levha; gölge düşürmez, içerideki sürücü görünür kalır. */
function glazing(parent, name, key, panes) {
  const geometry = cachedGeometry(`vehicle:${key}`, () => {
    const b = new MeshBuilder();
    for (const [size, position, options] of panes) box(b, 0, size, position, { c: 0, ...options });
    return b.build(PLAIN);
  });
  const mesh = new THREE.Mesh(geometry, getMaterial('glass'));
  mesh.name = name;
  mesh.renderOrder = 2;
  parent.add(mesh);
  return mesh;
}

/* ========================================================================== */
/* 2. COLLIDER YARDIMCILARI                                                    */
/* ========================================================================== */

/**
 * Dört köşeli eğik levha -> döndürülmüş cuboid. a-b alt kenar, c-d üst kenar
 * (a'nın üstü d). İç yüz tam olarak levhada kalır, kalınlık dışarıya taşar.
 */
function panelCollider(name, a, b, c, d, inside, thickness = 0.02) {
  const centre = a.clone().add(b).add(c).add(d).multiplyScalar(0.25);
  const lower = a.clone().add(b).multiplyScalar(0.5);
  const upper = c.clone().add(d).multiplyScalar(0.5);
  const along = b.clone().sub(a).normalize();
  const rise = upper.sub(lower);
  const height = rise.length();
  rise.normalize();
  along.addScaledVector(rise, -along.dot(rise)).normalize();
  const normal = along.clone().cross(rise);
  if (normal.dot(inside.clone().sub(centre)) < 0) {
    normal.negate();
    along.negate();
  }
  centre.addScaledVector(normal, -thickness / 2);
  const euler = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, rise, normal));
  return {
    ...cuboidCollider(
      [Math.max(a.distanceTo(b), c.distanceTo(d)) / 2, height / 2, thickness / 2],
      centre.toArray(),
      [euler.x, euler.y, euler.z]
    ),
    name,
  };
}

/** Taban + 4 eğimli duvar: içi boş tekne/hazne için 5 parçalı compound. */
function basinColliders(prefix, floor, rim, thickness) {
  // floor / rim: { y, hx, hz, cz }
  const corner = ({ y, hx, hz, cz }, sx, sz) => vec(sx * hx, y, cz + sz * hz);
  const inside = vec(0, (floor.y + rim.y) / 2, (floor.cz + rim.cz) / 2);
  const wall = (name, [ax, az], [bx, bz]) =>
    panelCollider(`${prefix}_${name}`, corner(floor, ax, az), corner(floor, bx, bz), corner(rim, bx, bz), corner(rim, ax, az), inside, thickness);
  return [
    { ...cuboidCollider([floor.hx + thickness / 2, thickness / 2, floor.hz + thickness / 2], [0, floor.y - thickness / 2, floor.cz]), name: `${prefix}_floor` },
    wall('front', [-1, -1], [1, -1]),
    wall('back', [-1, 1], [1, 1]),
    wall('left', [-1, -1], [-1, 1]),
    wall('right', [1, -1], [1, 1]),
  ];
}

/** Yan görünümde iki [z, y] noktası arasındaki kiriş collider'ı. */
function beamCollider(x, [z0, y0], [z1, y1], width, height) {
  return cuboidCollider(
    [width / 2, height / 2, Math.hypot(z1 - z0, y1 - y0) / 2],
    [x, (y0 + y1) / 2, (z0 + z1) / 2],
    [Math.atan2(y1 - y0, -(z1 - z0)), 0, 0]
  );
}

/** Kepçe gibi iç bükey profilin her kenarını bir panele çevirir. */
function profileColliders(prefix, profile, halfWidth, inside, thickness) {
  return profile.slice(1).map(([z1, y1], i) => {
    const [z0, y0] = profile[i];
    return panelCollider(`${prefix}_${i}`, vec(-halfWidth, y0, z0), vec(halfWidth, y0, z0), vec(halfWidth, y1, z1), vec(-halfWidth, y1, z1), inside, thickness);
  });
}

/** finalizeAsset + hareketli parça gövdeleri. */
function finalizeVehicle(group, { chassisMass, partBodies = {}, physics = {}, ...data }) {
  const bodies = {};
  let total = chassisMass;
  for (const [name, { mass, colliders }] of Object.entries(partBodies)) {
    const volume = colliders.reduce((sum, collider) => sum + colliderVolume(collider), 0);
    bodies[name] = { mass, colliders: colliders.map((collider) => ({ ...collider, mass: (mass * colliderVolume(collider)) / volume })) };
    total += mass;
  }
  finalizeAsset(group, {
    category: 'vehicle',
    physics: { bodyType: 'dynamic', hardness: 8.5, breakThreshold: Infinity, friction: 0.7, restitution: 0.05, ...physics, mass: chassisMass },
    ...data,
    partBodies: bodies,
  });
  group.userData.physics.mass = total;
  group.userData.physics.chassisMass = chassisMass;
  group.traverse((object) => {
    if (object.isMesh && object.material === getMaterial('glass')) object.castShadow = false;
  });
  return group;
}

/* ========================================================================== */
/* 3. EKLEM, HİDROLİK VE SÜRÜŞ                                                 */
/* ========================================================================== */

/** Eklem açılarını (radyan) sınırlayıp uygular; verilmeyen eklemler değişmez. */
export function setVehicleJoints(vehicle, values) {
  const { joints, parts, refresh } = vehicle.userData;
  for (const [name, value] of Object.entries(values)) {
    const joint = joints[name];
    if (!joint) throw new Error(`"${vehicle.userData.assetId}" içinde "${name}" eklemi yok. Eklemler: ${Object.keys(joints).join(', ')}`);
    joint.value = clamp(value, joint.min, joint.max);
    parts[joint.part].rotation[joint.axis] = joint.value;
  }
  if (refresh) refresh();
}

/** `child` uzayındaki noktayı `parent` uzayına taşır. */
function pointIn(parent, child, point) {
  parent.updateWorldMatrix(true, false);
  child.updateWorldMatrix(true, false);
  return point.clone().applyMatrix4(child.matrixWorld).applyMatrix4(parent.matrixWorld.clone().invert());
}

const UP = vec(0, 1, 0);

/**
 * Silindir + piston mili. İki uç birbirine bakar; mil, silindirin içinde kayar.
 * @param {() => THREE.Vector3} tip milin ucu, parent uzayında
 */
function createHydraulic({ parent, name, base, tip, radius, sample }) {
  // Çalışma aralığını ölçüp boyları ona göre seç.
  let min = Infinity;
  let max = 0;
  sample(() => {
    const length = tip().distanceTo(base);
    min = Math.min(min, length);
    max = Math.max(max, length);
  });
  const body = min - radius * 1.2;
  const key = `${Math.round(body * 1000)}:${Math.round(radius * 1000)}`;
  const materials = palette(0x2b2d31, 0x2b2d31);
  const barrel = node(parent, `${name}_barrel`, base.x, base.y, base.z);
  solid(barrel, `${name}_barrel_mesh`, `barrel:${key}`, materials, (b) => {
    cylinder(b, SLOT.black, 'x', radius * 1.25, radius * 1.9, [0, 0, 0]);
    b.loft(
      [
        { y: radius * 0.6, rx: radius * 0.9 },
        { y: radius * 1.2, rx: radius, crease: true },
        { y: body - radius * 1.3, rx: radius, crease: true },
        { y: body - radius * 1.25, rx: radius * 1.16, crease: true },
        { y: body - radius * 0.2, rx: radius * 1.16, crease: true },
        { y: body, rx: radius * 0.9 },
      ],
      { radial: 16, material: SLOT.black }
    );
    // Yağ borusu.
    pipe(b, SLOT.steel, radius * 0.14, [[0, radius * 1.6, radius * 1.02], [0, radius * 2.2, radius * 1.3], [0, body - radius * 2.2, radius * 1.3], [0, body - radius * 1.4, radius * 1.05]], { radial: 6, bend: 0.2 });
  });
  const rod = node(parent, `${name}_rod`);
  solid(rod, `${name}_rod_mesh`, `rod:${key}`, materials, (b) => {
    cylinder(b, SLOT.black, 'x', radius * 1.05, radius * 1.7, [0, 0, 0]);
    b.loft([{ y: radius * 0.5, rx: radius * 0.58 }, { y: body, rx: radius * 0.58 }], { radial: 14, material: SLOT.chrome });
  });
  const direction = vec(0, 0, 0);
  return {
    name,
    range: [min, max],
    stroke: body,
    update() {
      const end = tip();
      direction.subVectors(end, base).normalize();
      barrel.quaternion.setFromUnitVectors(UP, direction);
      rod.position.copy(end);
      rod.quaternion.setFromUnitVectors(UP, direction.negate());
    },
  };
}

/** Bir eklemi tüm aralığında gezdirip geri koyan örnekleyici. */
function sweepJoint(parts, joint, linkage = null, steps = 16) {
  return (measure) => {
    const part = parts[joint.part];
    const saved = part.rotation[joint.axis];
    for (let i = 0; i <= steps; i++) {
      part.rotation[joint.axis] = mix(joint.min, joint.max, i / steps);
      if (linkage) linkage.update();
      measure();
    }
    part.rotation[joint.axis] = saved;
    if (linkage) linkage.update();
  };
}

/**
 * Dört çubuk mekanizması: külbütör (rocker) + bağlantı kolu (link). Pistonun
 * itmesini 180 dereceye yakın dönüşe çevirir; kepçe ve katlanır bom ucunda kullanılır.
 * Noktalar [z, y]; rockerPivot parent'ın, childPin child'ın yerel uzayındadır.
 */
function createLinkage({ parent, child, name, rockerPivot, rockerLength, linkLength, childPin, rockerX, linkX, size }) {
  const materials = palette(0x2b2d31, 0x2b2d31);
  const plate = (b, length, x) => {
    const w = size / 2;
    for (const side of [-1, 1]) {
      b.prism([[w * 0.6, w], [-length - w * 0.6, w * 0.9], [-length - w, 0], [-length - w * 0.6, -w * 0.9], [w * 0.6, -w], [w, 0]], side * x, 0.026, { bevel: 0.004, material: SLOT.black });
    }
  };
  const rocker = node(parent, `${name}_rocker`, 0, rockerPivot[1], rockerPivot[0]);
  solid(rocker, `${name}_rocker_mesh`, `rocker:${name}`, materials, (b) => {
    plate(b, rockerLength, rockerX);
    cylinder(b, SLOT.steel, 'x', size * 0.3, rockerX * 2 + 0.05, [0, 0, 0]);
    cylinder(b, SLOT.steel, 'x', size * 0.3, linkX * 2 + 0.05, [0, 0, -rockerLength]);
  });
  const link = node(parent, `${name}_link`);
  solid(link, `${name}_link_mesh`, `link:${name}`, materials, (b) => {
    plate(b, linkLength, linkX);
    cylinder(b, SLOT.steel, 'x', size * 0.3, linkX * 2 + 0.05, [0, 0, -linkLength]);
  });
  const pinLocal = vec(0, childPin[1], childPin[0]);
  const pin = vec(0, 0, 0);
  return {
    rocker,
    link,
    /** Külbütör pimi, parent uzayında: piston buraya bağlanır. */
    tip: () => pin.clone(),
    update() {
      const target = pinLocal.clone().applyQuaternion(child.quaternion).add(child.position);
      const dz = rocker.position.z - target.z;
      const dy = target.y - rocker.position.y;
      const distance = clamp(Math.hypot(dz, dy), Math.abs(rockerLength - linkLength) + 1e-4, rockerLength + linkLength - 1e-4);
      const opening = Math.acos((rockerLength ** 2 + distance ** 2 - linkLength ** 2) / (2 * rockerLength * distance));
      const angle = Math.atan2(dy, dz) + opening;
      rocker.rotation.x = angle;
      pin.set(0, rocker.position.y + Math.sin(angle) * rockerLength, rocker.position.z - Math.cos(angle) * rockerLength);
      link.position.copy(pin);
      link.rotation.x = Math.atan2(target.y - pin.y, pin.z - target.z);
    },
  };
}

/** Merkez hattı [ileri, y, yarı yükseklik] ile verilen kirişin [z, y] profili. */
function beamProfile(stations) {
  return [...stations.map(([u, y, h]) => [-u, y + h]), ...stations.slice().reverse().map(([u, y, h]) => [-u, y - h])];
}

/**
 * Tekerlekleri döndürür ve direksiyonu uygular. Hareketin kendisini fizik motoru yapar.
 * @param {THREE.Group} vehicle
 * @param {{distance?: number, steer?: number}} input distance: bu karede ileri gidilen metre
 *   (geri için negatif); steer: ön teker açısı, radyan, pozitif = sola
 */
export function driveVehicle(vehicle, { distance = 0, steer } = {}) {
  const { wheels, parts, steering } = vehicle.userData;
  for (const wheel of wheels) {
    const part = parts[wheel.part];
    part.rotation.x = (part.rotation.x - distance / wheel.radius) % TAU;
  }
  if (steer === undefined || !steering) return;
  const angle = clamp(steer, -steering.maxAngle, steering.maxAngle);
  steering.angle = angle;
  // Ackermann: içteki teker daha fazla döner.
  for (const wheel of wheels) {
    if (!wheel.steerPart) continue;
    const turn = Math.abs(angle) < 1e-4 ? 0 : steering.wheelBase / Math.tan(angle);
    parts[wheel.steerPart].rotation.y = turn === 0 ? 0 : Math.atan(steering.wheelBase / (turn + wheel.position[0]));
  }
  parts.steering_wheel.rotation.y = angle * steering.ratio;
}

/* ========================================================================== */
/* 4. TEKERLEK                                                                 */
/* ========================================================================== */

/** X eksenli tekerlek; jantın dış yüzü +X'e bakar. */
function buildWheel(b, { radius, width, rim, lugs, nuts, dual = false }) {
  const tires = dual ? [-width * 0.27, width * 0.27] : [0];
  const tireWidth = dual ? width * 0.46 : width;
  for (const offset of tires) {
    const h = tireWidth / 2;
    b.hollow(
      [
        { y: -h * 0.8, rx: rim + 0.004 },
        { y: -h, rx: mix(rim, radius, 0.35) },
        { y: -h * 0.94, rx: radius * 0.93 },
        { y: -h * 0.74, rx: radius * 0.985, crease: true },
        { y: h * 0.74, rx: radius * 0.985, crease: true },
        { y: h * 0.94, rx: radius * 0.93 },
        { y: h, rx: mix(rim, radius, 0.35) },
        { y: h * 0.8, rx: rim + 0.004 },
      ],
      0.003,
      { radial: 32, material: SLOT.rubber, matrix: at(offset, 0, 0).multiply(AXIS.x) }
    );
    for (let k = 0; k < lugs; k++) {
      const angle = (k / lugs) * TAU;
      for (const side of [-1, 1]) {
        const turn = angle + (side > 0 ? Math.PI / lugs : 0);
        b.chamferedBox(tireWidth * 0.42, radius * 0.035, ((TAU * radius) / lugs) * 0.62, 0, {
          material: SLOT.rubber,
          matrix: new THREE.Matrix4().makeRotationX(turn).multiply(at(offset + side * tireWidth * 0.235, radius * 0.9825, 0)),
        });
      }
    }
  }
  const outer = width / 2;
  // Çanak jant: dış yüz içeri çukur, ortada poyra.
  b.hollow([{ y: -outer * 0.86, rx: rim }, { y: outer * 0.86, rx: rim }], 0.012 + rim * 0.03, { radial: 24, material: SLOT.accent, matrix: AXIS.x });
  const face = outer * (dual ? 0.2 : 0.35);
  b.loft([{ y: face - 0.02, rx: rim * 0.95 }, { y: face, rx: rim * 0.95, crease: true }, { y: face + 0.02, rx: rim * 0.6 }, { y: face + 0.021, rx: rim * 0.45 }], {
    radial: 24,
    material: SLOT.accent,
    matrix: AXIS.x,
  });
  cylinder(b, SLOT.steel, 'x', rim * 0.32, outer * 0.5, [face + outer * 0.2, 0, 0], { radial: 12 });
  for (let k = 0; k < nuts; k++) {
    const angle = (k / nuts) * TAU;
    cylinder(b, SLOT.steel, 'x', rim * 0.055, rim * 0.12, [face + 0.03, Math.cos(angle) * rim * 0.5, Math.sin(angle) * rim * 0.5], { radial: 6, faceted: true });
  }
}

/* ========================================================================== */
/* 5. DOLGU YÜZEYİ (tekne ve hazne içindeki dökme malzeme)                      */
/* ========================================================================== */

/** Tekne kesitini izleyen, seviyesi değişen malzeme yüzeyi. */
function createFill(name, floor, rim, power) {
  const rings = 7;
  const radial = 32;
  const count = rings * radial + 1;
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
  const indices = [];
  for (let k = 0; k < radial; k++) {
    const n = (k + 1) % radial;
    indices.push(0, 1 + n, 1 + k);
    for (let r = 0; r < rings - 1; r++) {
      const a = 1 + r * radial;
      indices.push(a + k, a + n, a + radial + k, a + n, a + radial + n, a + radial + k);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', uv);
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, getMaterial('soil'));
  mesh.name = name;
  mesh.visible = false;

  const exponent = 2 / power;
  function update(level, heap) {
    const t = clamp(level, 0, 1);
    mesh.visible = t > 0.01;
    if (!mesh.visible) return;
    const y = mix(floor.y, rim.y, t);
    const hx = mix(floor.hx, rim.hx, t) - 0.003;
    const hz = mix(floor.hz, rim.hz, t) - 0.003;
    const cz = mix(floor.cz, rim.cz, t);
    const put = (index, x, z, r, angle) => {
      const lump = 1 + 0.12 * Math.sin(angle * 3 + r * 7) + 0.08 * Math.sin(angle * 7 - r * 5);
      position.setXYZ(index, x, y + heap * (1 - r * r) * (r === 0 ? 1 : lump), z);
      uv.setXY(index, x / 0.4, -z / 0.4);
    };
    put(0, 0, cz, 0, 0);
    for (let r = 0; r < rings; r++) {
      const s = (r + 1) / rings;
      for (let k = 0; k < radial; k++) {
        const angle = ((k + 0.5) / radial) * TAU;
        const c = Math.cos(angle);
        const d = Math.sin(angle);
        put(1 + r * radial + k, Math.sign(c) * Math.abs(c) ** exponent * hx * s, cz + Math.sign(d) * Math.abs(d) ** exponent * hz * s, s, angle);
      }
    }
    position.needsUpdate = true;
    uv.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
  }
  update(0.5, 0.03);
  mesh.visible = false;
  return { mesh, update };
}

const FILL_MATERIALS = {
  soil: () => getMaterial('soil'),
  mortar: () => getWetnessMaterial('mortar', 1),
  concrete: () => getWetnessMaterial('concrete', 1),
};

function applyFill(fill, kind, amount, heap) {
  if (!FILL_MATERIALS[kind]) throw new Error(`Bilinmeyen dolgu "${kind}". Geçerli: ${Object.keys(FILL_MATERIALS).join(', ')}`);
  fill.mesh.material = FILL_MATERIALS[kind]();
  fill.update(amount, heap);
}

/* ========================================================================== */
/* 6. EL ARABASI                                                               */
/* ========================================================================== */

const TRAY_FLOOR = Object.freeze({ y: 0.385, hx: 0.19, hz: 0.23, cz: 0 });
const TRAY_RIM = Object.freeze({ y: 0.645, hx: 0.33, hz: 0.44, cz: -0.06 });
const TRAY_POWER = 7;
const BARROW_WHEEL = Object.freeze({ radius: 0.19, width: 0.085, z: -0.62 });

function buildTray(b) {
  const radial = 48;
  const exponent = 2 / TRAY_POWER;
  const ring = (t, scale, grow, y) =>
    Array.from({ length: radial }, (_, k) => {
      const angle = ((k + 0.5) / radial) * TAU;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const hx = (mix(TRAY_FLOOR.hx, TRAY_RIM.hx, t) + grow) * scale;
      const hz = (mix(TRAY_FLOOR.hz, TRAY_RIM.hz, t) + grow) * scale;
      return vec(Math.sign(c) * Math.abs(c) ** exponent * hx, y, mix(TRAY_FLOOR.cz, TRAY_RIM.cz, t) + Math.sign(s) * Math.abs(s) ** exponent * hz);
    });
  const height = (t) => mix(TRAY_FLOOR.y, TRAY_RIM.y, t);
  const levels = [0.04, 0.12, 0.35, 0.65, 1];
  const skin = 0.005;
  // İç ve dış yüzey aynı kalınlıkta iki kabuk; ağızda birleşir.
  b.grid([ring(0, 0, 0, TRAY_FLOOR.y), ring(0, 0.5, 0, TRAY_FLOOR.y), ring(0, 0.96, 0, TRAY_FLOOR.y), ...levels.map((t) => ring(t, 1, 0, height(t)))], { closed: true, flip: false, material: SLOT.paint });
  b.grid(
    [ring(0, 0, 0, TRAY_FLOOR.y - skin), ring(0, 0.5, 0, TRAY_FLOOR.y - skin), ring(0, 0.96, skin, TRAY_FLOOR.y - skin), ...levels.map((t) => ring(t, 1, skin, t === 1 ? TRAY_RIM.y : height(t) - skin * 0.4))],
    { closed: true, flip: true, material: SLOT.paint }
  );
  const inner = ring(1, 1, 0, TRAY_RIM.y);
  const outer = ring(1, 1, skin, TRAY_RIM.y);
  for (let k = 0; k < radial; k++) {
    const n = (k + 1) % radial;
    b.polygon([inner[k], inner[n], outer[n], outer[k]], { material: SLOT.paint, facing: UP });
  }
  // Kıvrılmış ağız borusu.
  const lip = [];
  for (let m = 0; m <= 8; m++) {
    const turn = (m / 8) * TAU;
    lip.push(ring(1, 1, 0.012 + Math.cos(turn) * 0.011, TRAY_RIM.y + Math.sin(turn) * 0.011));
  }
  b.grid(lip, { closed: true, flip: true, material: SLOT.paint });
}

function buildBarrowFrame(b) {
  for (const side of [-1, 1]) {
    pipe(
      b,
      SLOT.black,
      0.0165,
      [[side * 0.066, 0.19, -0.66], [side * 0.075, 0.2, -0.58], [side * 0.15, 0.335, -0.3], [side * 0.165, 0.36, -0.15], [side * 0.185, 0.362, 0.2], [side * 0.235, 0.47, 0.48], [side * 0.268, 0.585, 0.72], [side * 0.27, 0.6, 0.86]],
      { radial: 10, segments: 40 }
    );
    b.loft([{ y: 0.7, rx: 0.018 }, { y: 0.705, rx: 0.0225 }, { y: 0.865, rx: 0.0225 }, { y: 0.875, rx: 0.017 }], {
      radial: 12,
      material: SLOT.rubber,
      matrix: at(side * 0.269, 0.594, 0).multiply(new THREE.Matrix4().makeRotationX(HALF_PI - 0.09)).multiply(at(0, 0, 0.069)),
    });
    // Ayaklar.
    pipe(b, SLOT.black, 0.0145, [[side * 0.185, 0.355, 0.1], [side * 0.215, 0.05, 0.17], [side * 0.217, 0.016, 0.205], [side * 0.218, 0.016, 0.3], [side * 0.22, 0.05, 0.335], [side * 0.222, 0.43, 0.39]], { radial: 8, segments: 36, bend: 0.35 });
    // Tekne destek laması ve aks plakası.
    pipe(b, SLOT.black, 0.0105, [[side * 0.142, 0.325, -0.315], [side * 0.165, 0.53, -0.39]], { radial: 6 });
    box(b, SLOT.steel, [0.008, 0.06, 0.07], [side * 0.064, 0.19, BARROW_WHEEL.z], { c: 0.002 });
    cylinder(b, SLOT.steel, 'x', 0.013, 0.012, [side * 0.074, 0.19, BARROW_WHEEL.z], { radial: 6, faceted: true });
  }
  pipe(b, SLOT.black, 0.012, [[-0.2, 0.2, 0.135], [0.2, 0.2, 0.135]], { radial: 8 });
  pipe(b, SLOT.black, 0.012, [[-0.155, 0.345, -0.22], [0.155, 0.345, -0.22]], { radial: 8 });
  pipe(b, SLOT.black, 0.0135, [[-0.066, 0.19, -0.66], [-0.07, 0.24, -0.86], [0, 0.265, -0.885], [0.07, 0.24, -0.86], [0.066, 0.19, -0.66]], { radial: 8, segments: 28 });
}

/**
 * Tek tekerlekli şantiye el arabası.
 *
 * userData.colliders'ın ilk 5 öğesi teknedir (1 taban + 4 eğimli duvar): içine
 * atılan tuğlalar gerçekten teknenin içinde durur. Tekerlek ayrı gövdedir.
 * Taşırken arkadan kaldırılır: arabayı tekerlek ekseni etrafında `liftAngle` kadar eğin.
 */
export function createWheelbarrow({ color = 0x2f7d4a } = {}) {
  const group = new THREE.Group();
  const parts = {};
  const materials = palette(color, 0xf0b21a);
  parts.tray = solid(group, 'tray', 'barrow_tray', materials, buildTray);
  parts.frame = solid(group, 'frame', 'barrow_frame', materials, buildBarrowFrame);
  parts.wheel = node(group, 'wheel', 0, BARROW_WHEEL.radius, BARROW_WHEEL.z);
  solid(parts.wheel, 'wheel_mesh', 'barrow_wheel', materials, (b) =>
    buildWheel(b, { radius: BARROW_WHEEL.radius, width: BARROW_WHEEL.width, rim: 0.1, lugs: 22, nuts: 4 })
  );
  const fill = createFill('tray_fill', TRAY_FLOOR, TRAY_RIM, TRAY_POWER);
  group.add(fill.mesh);
  parts.tray_fill = fill.mesh;

  const legs = [-1, 1].map((side) => ({ ...cuboidCollider([0.016, 0.17, 0.085], [side * 0.217, 0.17, 0.255]), name: 'leg' }));
  const handles = [-1, 1].map((side) => ({ ...beamCollider(side * 0.252, [0.4, 0.44], [0.87, 0.6], 0.04, 0.04), name: 'handle' }));
  return finalizeVehicle(group, {
    assetId: 'wheelbarrow',
    chassisMass: 12,
    physics: { hardness: 6.5, breakThreshold: 1800, friction: 0.55, restitution: 0.08 },
    colliders: [...basinColliders('tray', TRAY_FLOOR, TRAY_RIM, 0.02), ...legs, ...handles],
    partBodies: { wheel: { mass: 2.2, colliders: [cylinderCollider(BARROW_WHEEL.radius, BARROW_WHEEL.width / 2, [0, 0, 0], [0, 0, HALF_PI])] } },
    anchors: {
      handle_left_anchor: createAnchor(group, 'handle_left_anchor', [-0.27, 0.597, 0.8]),
      handle_right_anchor: createAnchor(group, 'handle_right_anchor', [0.27, 0.597, 0.8]),
      // Araba `liftAngle` kadar kaldırılınca zemine iner ve dikleşir: iten işçinin yeri.
      push_anchor: createAnchor(group, 'push_anchor', [0, -0.24, 0.953], [0.15, 0, 0]),
      tray_center: createAnchor(group, 'tray_center', [0, TRAY_FLOOR.y, 0]),
      dump_point: createAnchor(group, 'dump_point', [0, TRAY_RIM.y, TRAY_RIM.cz - TRAY_RIM.hz]),
    },
    parts,
    joints: {},
    wheels: [{ part: 'wheel', position: [0, BARROW_WHEEL.radius, BARROW_WHEEL.z], radius: BARROW_WHEEL.radius, width: BARROW_WHEEL.width }],
    wheelJoint: { type: 'revolute', anchor: [0, BARROW_WHEEL.radius, BARROW_WHEEL.z], axis: [1, 0, 0] },
    trayColliderCount: 5,
    liftAngle: 0.15,
    capacity: { volume: 0.085, mass: 150 },
    fill,
  });
}

/** Teknedeki dökme malzeme: kind 'soil' | 'mortar' | 'concrete', amount 0..1. */
export function setTrayFill(barrow, kind, amount) {
  applyFill(barrow.userData.fill, kind, amount * 0.92, kind === 'soil' ? 0.05 * amount : 0.012);
}

/* ========================================================================== */
/* 7. KAMYON ŞASİSİ (mikser ve pompa ortak)                                    */
/* ========================================================================== */

const TRUCK_WHEEL = Object.freeze({ radius: 0.5, front: 0.3, rear: 0.58, rim: 0.285 });
const TRUCK_SEAT = Object.freeze([-0.6, 1.525, -2.92]);

function buildCab(b) {
  const { paint, accent, black, chrome, interior, lamp, amber, steel, diamond } = SLOT;
  // Kabuk: içi boş, pencereler gerçek açıklık.
  box(b, black, [2.28, 0.08, 1.62], [0, 1.065, -3.2]);
  box(b, paint, [2.4, 0.94, 0.09], [0, 1.47, -4.02], { c: 0.035 });
  box(b, paint, [2.4, 0.98, 0.07], [0, 1.51, -2.38], { c: 0.02 });
  for (const side of [-1, 1]) {
    box(b, paint, [0.07, 0.92, 1.58], [side * 1.165, 1.5, -3.2], { c: 0.02 });
    box(b, paint, [0.11, 0.94, 0.11], [side * 1.145, 2.36, -3.985], { c: 0.025 });
    box(b, paint, [0.08, 0.94, 0.1], [side * 1.16, 2.36, -2.84], { c: 0.02 });
    box(b, paint, [0.08, 0.94, 0.42], [side * 1.16, 2.36, -2.56], { c: 0.02 });
    box(b, paint, [0.46, 0.94, 0.07], [side * 0.97, 2.36, -2.38], { c: 0.02 });
    // Kapı derzleri, kol, basamak, çamurluk.
    box(b, black, [0.012, 0.9, 0.012], [side * 1.202, 1.5, -2.8], { c: 0 });
    box(b, black, [0.012, 0.9, 0.012], [side * 1.202, 1.5, -3.92], { c: 0 });
    box(b, black, [0.03, 0.045, 0.2], [side * 1.212, 1.78, -2.98], { c: 0.01 });
    box(b, accent, [0.014, 0.12, 1.5], [side * 1.2, 1.24, -3.2], { c: 0.003 });
    box(b, diamond, [0.34, 0.05, 0.42], [side * 1.04, 0.52, -2.48], { c: 0.01 });
    box(b, black, [0.1, 0.5, 0.4], [side * 0.9, 0.78, -2.48], { c: 0.02 });
    const arch = [];
    for (let k = 0; k <= 10; k++) {
      const angle = (k / 10) * Math.PI;
      arch.push([-0.64, -0.57].map((r) => [-3.2 + Math.cos(angle) * r, 0.5 + Math.sin(angle) * -r]));
    }
    for (let k = 0; k < 10; k++) {
      const [a0, a1] = arch[k];
      const [b0, b1] = arch[k + 1];
      b.prism([a0, b0, b1, a1], side * 1.04, 0.36, { bevel: 0, material: black });
    }
    // Aynalar.
    pipe(b, black, 0.014, [[side * 1.18, 2.62, -3.98], [side * 1.36, 2.6, -4.1], [side * 1.4, 2.42, -4.1]], { radial: 6 });
    box(b, black, [0.2, 0.42, 0.07], [side * 1.4, 2.26, -4.1], { c: 0.02 });
    box(b, chrome, [0.16, 0.37, 0.008], [side * 1.4, 2.26, -4.062], { c: 0 });
    // Farlar ve sinyaller.
    box(b, black, [0.42, 0.24, 0.05], [side * 0.93, 0.78, -4.13], { c: 0.015 });
    cylinder(b, lamp, 'z', 0.085, 0.05, [side * 0.86, 0.78, -4.145]);
    box(b, amber, [0.1, 0.14, 0.03], [side * 1.05, 0.78, -4.15], { c: 0.008 });
    box(b, amber, [0.16, 0.05, 0.06], [side * 0.85, 2.955, -3.92], { c: 0.015 });
    cylinder(b, amber, 'y', 0.07, 0.12, [side * 0.7, 2.99, -3.05]);
    cylinder(b, black, 'y', 0.085, 0.03, [side * 0.7, 2.935, -3.05]);
  }
  box(b, paint, [2.4, 0.13, 1.76], [0, 2.875, -3.2], { c: 0.05 });
  box(b, black, [2.24, 0.14, 0.2], [0, 2.76, -4.12], { c: 0.03, rx: 0.25 });
  box(b, paint, [2.44, 0.36, 0.2], [0, 0.78, -4.02], { c: 0.05 });
  box(b, black, [2.2, 0.16, 0.16], [0, 0.53, -4.0], { c: 0.04 });
  // Izgara.
  box(b, black, [1.5, 0.52, 0.03], [0, 1.5, -4.07], { c: 0.01 });
  for (let k = 0; k < 5; k++) box(b, chrome, [1.4, 0.03, 0.03], [0, 1.31 + k * 0.095, -4.09], { c: 0.008 });
  // Silecekler.
  for (const x of [-0.55, 0.45]) pipe(b, black, 0.009, [[x, 1.95, -4.07], [x + 0.42, 2.2, -4.035]], { radial: 5 });
  // İç mekân.
  box(b, interior, [2.2, 0.34, 0.36], [0, 1.72, -3.8], { c: 0.06 });
  box(b, black, [0.5, 0.17, 0.05], [TRUCK_SEAT[0], 1.86, -3.6], { c: 0.02, rx: -0.35 });
  for (const [k, slot] of [[-0.13, lamp], [0, lamp], [0.13, amber]]) cylinder(b, slot, 'z', 0.042, 0.02, [TRUCK_SEAT[0] + k, 1.865, -3.572], { radial: 14 });
  box(b, black, [0.4, 0.2, 0.05], [0.05, 1.76, -3.61], { c: 0.02 });
  for (const x of [TRUCK_SEAT[0], 0.6]) {
    box(b, black, [0.4, 0.28, 0.42], [x, 1.24, -2.9], { c: 0.03 });
    box(b, interior, [0.52, 0.13, 0.52], [x, 1.46, -2.9], { c: 0.045 });
    box(b, interior, [0.5, 0.66, 0.13], [x, 1.83, -2.62], { c: 0.045, rx: 0.1 });
    box(b, interior, [0.3, 0.17, 0.1], [x, 2.25, -2.57], { c: 0.035, rx: 0.1 });
    for (const post of [-0.07, 0.07]) pipe(b, steel, 0.008, [[x + post, 2.1, -2.595], [x + post, 2.24, -2.575]], { radial: 6 });
  }
  pipe(b, black, 0.03, [[TRUCK_SEAT[0], 1.6, -3.66], [TRUCK_SEAT[0], 1.795, -3.32]], { radial: 10 });
  for (const x of [-0.12, 0.12]) box(b, steel, [0.09, 0.13, 0.02], [TRUCK_SEAT[0] + x, 1.2, -3.72], { c: 0.005, rx: -0.6 });
  pipe(b, black, 0.012, [[-0.15, 1.1, -3.2], [-0.12, 1.5, -3.28]], { radial: 6 });
  cylinder(b, black, 'y', 0.03, 0.05, [-0.12, 1.52, -3.28]);
}

function buildChassis(b, { rear, axles, boxes }) {
  const { black, raw, steel, chrome, diamond, tail, amber, hazard } = SLOT;
  const front = -3.9;
  const length = rear - front;
  for (const side of [-1, 1]) {
    box(b, black, [0.09, 0.26, length], [side * 0.42, 0.85, (rear + front) / 2], { c: 0.012 });
    for (const z of axles) {
      // Yaprak makas.
      for (let k = 0; k < 3; k++) box(b, raw, [0.08, 0.018, 1.05 - k * 0.28], [side * 0.55, 0.66 - k * 0.02, z], { c: 0.003 });
    }
    // Yakıt deposu / akü dolabı.
    if (boxes) {
      if (side < 0) {
        cylinder(b, chrome, 'z', 0.29, 1.15, [-0.92, 0.72, -1.3], { radial: 22, c: 0.04 });
        for (const z of [-1.65, -0.95]) box(b, black, [0.62, 0.62, 0.04], [-0.92, 0.72, z], { c: 0.005 });
      } else {
        box(b, black, [0.46, 0.5, 0.9], [0.9, 0.74, -1.4], { c: 0.03 });
        box(b, diamond, [0.48, 0.02, 0.92], [0.9, 1.0, -1.4], { c: 0.004 });
      }
    }
    box(b, tail, [0.26, 0.11, 0.04], [side * 0.86, 0.78, rear + 0.03], { c: 0.01 });
    box(b, amber, [0.1, 0.11, 0.04], [side * 1.05, 0.78, rear + 0.03], { c: 0.01 });
  }
  for (let z = front + 0.4; z < rear; z += 1.1) box(b, black, [0.8, 0.18, 0.08], [0, 0.85, z], { c: 0.01 });
  box(b, hazard, [2.3, 0.14, 0.08], [0, 0.62, rear], { c: 0.01 });
  for (const z of axles) {
    cylinder(b, black, 'x', 0.075, 1.7, [0, TRUCK_WHEEL.radius, z]);
    if (z > 0) cylinder(b, black, 'z', 0.2, 0.34, [0, TRUCK_WHEEL.radius, z], { c: 0.08 });
  }
  pipe(b, steel, 0.045, [[0, 0.72, -2.2], [0, TRUCK_WHEEL.radius + 0.02, axles[1] - 0.1]], { radial: 10 });
  // Arka çamurluklar.
  const from = axles[1];
  const to = axles[2];
  for (const side of [-1, 1]) {
    const line = [[from - 0.62, 0.62], [from - 0.52, 0.94], [from - 0.28, 1.09], [to + 0.28, 1.09], [to + 0.52, 0.94], [to + 0.62, 0.62]];
    for (let k = 0; k < line.length - 1; k++) {
      const [z0, y0] = line[k];
      const [z1, y1] = line[k + 1];
      b.prism([[z0, y0], [z1, y1], [z1, y1 + 0.022], [z0, y0 + 0.022]], side * 0.95, 0.64, { bevel: 0, material: black });
    }
  }
}

/** Kabin, şasi, 6 teker, direksiyon. parts/anchors nesnelerini doldurur. */
function createTruck(group, parts, anchors, { materials, key, rear, axles, boxes = true }) {
  parts.chassis = solid(group, 'chassis', `chassis:${key}`, materials, (b) => buildChassis(b, { rear, axles, boxes }));
  parts.cab = solid(group, 'cab', 'truck_cab', materials, buildCab);
  parts.cab_glass = glazing(group, 'cab_glass', 'truck_glass', [
    [[2.2, 0.88, 0.014], [0, 2.37, -4.0]],
    [[0.014, 0.88, 1.06], [-1.16, 2.37, -3.41]],
    [[0.014, 0.88, 1.06], [1.16, 2.37, -3.41]],
    [[1.5, 0.84, 0.014], [0, 2.4, -2.38]],
  ]);

  const mount = node(group, 'steering_mount', TRUCK_SEAT[0], 1.81, -3.3);
  mount.rotation.x = 0.62;
  parts.steering_wheel = node(mount, 'steering_wheel');
  solid(parts.steering_wheel, 'steering_wheel_mesh', 'truck_steering', materials, (b) => {
    b.geometry(new THREE.TorusGeometry(0.2, 0.016, 10, 32), { material: SLOT.black, matrix: new THREE.Matrix4().makeRotationX(HALF_PI) });
    cylinder(b, SLOT.black, 'y', 0.055, 0.04, [0, 0, 0]);
    for (const angle of [0, Math.PI, HALF_PI]) pipe(b, SLOT.steel, 0.011, [[0, 0, 0], [Math.cos(angle) * 0.195, 0, Math.sin(angle) * 0.195]], { radial: 6 });
  });
  anchors.steering_grip_left = createAnchor(parts.steering_wheel, 'steering_grip_left', [-0.195, 0, 0.03]);
  anchors.steering_grip_right = createAnchor(parts.steering_wheel, 'steering_grip_right', [0.195, 0, 0.03]);
  anchors.driver_seat = createAnchor(group, 'driver_seat', TRUCK_SEAT);
  anchors.exit_anchor = createAnchor(group, 'exit_anchor', [-1.75, 0, -3.2]);

  const { radius } = TRUCK_WHEEL;
  const rest = 0.3;
  const stiffness = 26;
  const sag = 9.81 / (6 * stiffness);
  const wheels = [];
  axles.forEach((z, row) => {
    for (const [letter, side] of [['l', -1], ['r', 1]]) {
      const isFront = row === 0;
      const width = isFront ? TRUCK_WHEEL.front : TRUCK_WHEEL.rear;
      const x = side * (isFront ? 1.02 : 0.95);
      const name = isFront ? `wheel_f${letter}` : `wheel_r${letter}${row}`;
      let parent = group;
      let steerPart = null;
      if (isFront) {
        steerPart = `steer_f${letter}`;
        parts[steerPart] = node(group, steerPart, x, radius, z);
        parent = parts[steerPart];
      }
      parts[name] = isFront ? node(parent, name) : node(parent, name, x, radius, z);
      const mesh = solid(parts[name], `${name}_mesh`, `truck_wheel:${isFront ? 'front' : 'rear'}`, materials, (b) =>
        buildWheel(b, { radius, width, rim: TRUCK_WHEEL.rim, lugs: 26, nuts: 10, dual: !isFront })
      );
      if (side < 0) mesh.rotation.y = Math.PI;
      wheels.push({
        part: name,
        steerPart,
        position: [x, radius, z],
        radius,
        width,
        driven: !isFront,
        // addWheel(connection, {x:0,y:-1,z:0}, {x:-1,y:0,z:0}, suspensionRestLength, radius)
        connection: [x, radius + rest - sag, z],
        suspensionRestLength: rest,
        suspensionStiffness: stiffness,
        suspensionCompression: 3.2,
        suspensionRelaxation: 4.4,
        frictionSlip: 2.2,
      });
    }
  });
  const steering = { angle: 0, maxAngle: 0.62, ratio: 3.2, wheelBase: (axles[1] + axles[2]) / 2 - axles[0] };
  const colliders = [
    { ...cuboidCollider([1.2, 0.98, 0.86], [0, 1.96, -3.2]), name: 'cab', density: 260 },
    { ...cuboidCollider([1.2, 0.18, 0.12], [0, 0.78, -4.02]), name: 'bumper', density: 900 },
    { ...cuboidCollider([0.5, 0.16, (rear + 3.9) / 2], [0, 0.85, (rear - 3.9) / 2]), name: 'frame', density: 3200 },
  ];
  return { wheels, steering, colliders };
}

/* ========================================================================== */
/* 8. BETON MİKSERİ                                                            */
/* ========================================================================== */

const DRUM_TILT = 0.21;
const DRUM_CENTRE = Object.freeze([0, 2.4, 0.2]);
const DRUM_PROFILE = Object.freeze([[-2.1, 0.36], [-2.04, 0.5], [-1.2, 1.0], [-0.7, 1.15], [0.35, 1.15], [1.3, 0.86], [1.95, 0.56], [2.1, 0.54]]);

function drumRadius(y) {
  let k = 0;
  while (k < DRUM_PROFILE.length - 2 && DRUM_PROFILE[k + 1][0] < y) k++;
  const [y0, r0] = DRUM_PROFILE[k];
  const [y1, r1] = DRUM_PROFILE[k + 1];
  return mix(r0, r1, clamp((y - y0) / (y1 - y0), 0, 1));
}

/** Kazan yüzeyini izleyen sarmal kanat. outward: dış kaynak dikişi, değilse iç kanat. */
function helix(b, slot, { from, to, turns, phase, width, height, outward }) {
  const steps = Math.round(Math.abs(turns) * 30);
  const ring = (i) => {
    const t = i / steps;
    const y = mix(from, to, t);
    const angle = phase + turns * TAU * t;
    const surface = (offset, lift) => {
      const r = drumRadius(y + offset) + (outward ? lift : -0.03 - lift);
      return vec(Math.cos(angle) * r, y + offset, Math.sin(angle) * r);
    };
    const low = outward ? -0.02 : -0.01;
    return [surface(-width / 2, low), surface(-width / 2, height), surface(width / 2, height), surface(width / 2, low)];
  };
  const centre = vec(0, 0, 0);
  for (let i = 0; i < steps; i++) {
    const a = ring(i);
    const c = ring(i + 1);
    centre.set(0, 0, 0);
    [...a, ...c].forEach((point) => centre.addScaledVector(point, 1 / 8));
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      b.polygon([a[k], a[n], c[n]], { material: slot, awayFrom: centre });
      b.polygon([a[k], c[n], c[k]], { material: slot, awayFrom: centre });
    }
    if (i === 0) b.polygon(a, { material: slot, awayFrom: centre });
    if (i === steps - 1) b.polygon(c, { material: slot, awayFrom: centre });
  }
}

function buildDrum(b) {
  const section = ([y, rx], crease) => ({ y, rx, crease });
  b.loft([section(DRUM_PROFILE[0]), section(DRUM_PROFILE[1], true), section(DRUM_PROFILE[2]), section(DRUM_PROFILE[3], true), section(DRUM_PROFILE[4])], {
    radial: 36,
    material: SLOT.paint,
  });
  b.hollow(DRUM_PROFILE.slice(4).map((entry) => section(entry)), 0.025, { radial: 36, material: SLOT.paint, innerMaterial: SLOT.raw });
  cylinder(b, SLOT.black, 'y', 0.97, 0.02, [0, 0.8, 0], { radial: 36 });
  for (const phase of [0, Math.PI]) {
    helix(b, SLOT.accent, { from: -1.95, to: 1.98, turns: 1.75, phase, width: 0.085, height: 0.035, outward: true });
    helix(b, SLOT.raw, { from: 0.95, to: 2.06, turns: 0.9, phase: phase + 0.6, width: 0.03, height: 0.2, outward: false });
  }
  // Makara bandı ve ön flanş.
  b.hollow([{ y: 1.55, rx: drumRadius(1.55) + 0.045 }, { y: 1.67, rx: drumRadius(1.55) + 0.045 }], 0.1, { radial: 36, material: SLOT.steel });
  cylinder(b, SLOT.steel, 'y', 0.26, 0.12, [0, -2.13, 0], { radial: 20 });
}

function buildMixerBody(b) {
  const { paint, accent, black, raw, steel, diamond, chrome } = SLOT;
  // Ön yatak kulesi ve hidrolik motor.
  box(b, black, [1.0, 0.12, 0.5], [0, 1.04, -1.95], { c: 0.02 });
  for (const side of [-1, 1]) {
    b.prism([[-2.2, 1.05], [-1.72, 1.05], [-1.84, 1.98], [-2.08, 1.98]], side * 0.36, 0.09, { material: black });
  }
  box(b, black, [0.7, 0.4, 0.26], [0, 1.88, -1.99], { c: 0.05, rx: -DRUM_TILT });
  cylinder(b, steel, 'x', 0.11, 0.34, [0.42, 1.9, -2.02]);
  // Arka A çerçeve ve makaralar.
  for (const side of [-1, 1]) {
    pipe(b, black, 0.055, [[side * 0.45, 0.96, 1.4], [side * 0.62, 1.98, 1.72]], { radial: 10 });
    pipe(b, black, 0.055, [[side * 0.45, 0.96, 2.62], [side * 0.66, 3.2, 2.4]], { radial: 10 });
    pipe(b, black, 0.045, [[side * 0.62, 1.98, 1.72], [side * 0.64, 2.4, 2.46]], { radial: 8 });
    cylinder(b, steel, 'z', 0.13, 0.13, [side * 0.55, 2.05, 1.79], { radial: 18 });
    // Haznenin üstüne çıkan huni taşıyıcıları.
    pipe(b, black, 0.03, [[side * 0.66, 3.2, 2.4], [side * 0.5, 3.4, 2.3]], { radial: 8 });
  }
  box(b, black, [1.42, 0.09, 0.09], [0, 3.2, 2.4], { c: 0.015 });
  box(b, black, [1.36, 0.09, 0.09], [0, 1.98, 1.72], { c: 0.015 });
  // Dolum hunisi (kapalı kutu görünümlü, içi boş).
  b.hollow([{ y: 3.05, rx: 0.24, rz: 0.2, cz: 2.22 }, { y: 3.42, rx: 0.55, rz: 0.42, cz: 2.34 }, { y: 3.62, rx: 0.58, rz: 0.45, cz: 2.34 }], 0.018, {
    radial: 24,
    power: 4,
    material: accent,
    innerMaterial: raw,
  });
  // Toplama oluğu: kazan ağzından döküm oluğuna.
  b.hollow([{ y: 1.72, rx: 0.17, rz: 0.15, cz: 2.72 }, { y: 2.05, rx: 0.36, rz: 0.27, cz: 2.62 }, { y: 2.36, rx: 0.5, rz: 0.31, cz: 2.6 }], 0.016, {
    radial: 24,
    power: 3,
    material: paint,
    innerMaterial: raw,
  });
  for (const side of [-1, 1]) pipe(b, black, 0.028, [[side * 0.45, 0.98, 2.8], [side * 0.36, 1.95, 2.68]], { radial: 8 });
  box(b, black, [0.96, 0.07, 0.2], [0, 1.0, 2.82], { c: 0.012 });
  cylinder(b, black, 'y', 0.075, 0.5, [0, 1.24, 2.84]);
  cylinder(b, steel, 'y', 0.13, 0.05, [0, 1.5, 2.84]);
  // Merdiven ve platform.
  for (const x of [-1.06, -0.72]) pipe(b, steel, 0.018, [[x, 0.9, 2.72], [x, 2.6, 2.62], [x, 3.3, 2.58]], { radial: 7 });
  for (let k = 0; k < 7; k++) pipe(b, steel, 0.014, [[-1.06, 1.05 + k * 0.27, 2.71 - k * 0.012], [-0.72, 1.05 + k * 0.27, 2.71 - k * 0.012]], { radial: 6 });
  box(b, diamond, [0.5, 0.03, 0.5], [-0.92, 2.42, 2.34], { c: 0.005 });
  // Su tankı ve hortum makarası.
  cylinder(b, chrome, 'x', 0.2, 1.5, [0, 1.33, -2.12], { radial: 20, c: 0.05 });
  pipe(b, black, 0.02, [[0.9, 1.15, 0.9], [0.98, 1.4, 1.1], [0.95, 1.7, 1.75], [0.64, 1.9, 2.5]], { radial: 7 });
}

const CHUTE = Object.freeze({ length: 1.55, radius: 0.2 });

function buildChute(b) {
  const rows = [];
  for (let i = 0; i <= 6; i++) {
    const z = -0.08 + (i / 6) * (CHUTE.length + 0.08);
    rows.push(Array.from({ length: 13 }, (_, k) => {
      const angle = Math.PI + (k / 12) * Math.PI;
      return vec(Math.cos(angle) * CHUTE.radius, Math.sin(angle) * CHUTE.radius * 0.9 + CHUTE.radius * 0.9, z);
    }));
  }
  b.shell(rows, vec(0, -0.012, 0), { material: SLOT.accent });
  for (const z of [0.02, 0.75, 1.48]) {
    b.tube(
      Array.from({ length: 9 }, (_, k) => {
        const angle = Math.PI + (k / 8) * Math.PI;
        return vec(Math.cos(angle) * 0.216, Math.sin(angle) * 0.198 + 0.18, z);
      }),
      0.013,
      { radial: 6, segments: 20, material: SLOT.black }
    );
  }
  for (const side of [-1, 1]) pipe(b, SLOT.black, 0.013, [[side * 0.207, 0.182, -0.06], [side * 0.207, 0.182, CHUTE.length - 0.02]], { radial: 6 });
  // Yönlendirme kolu.
  pipe(b, SLOT.black, 0.013, [[0.21, 0.18, 1.2], [0.36, 0.24, 1.22], [0.4, 0.24, 1.42]], { radial: 6 });
  cylinder(b, SLOT.black, 'y', 0.07, 0.1, [0, -0.06, 0]);
}

/**
 * Üç dingilli transmikser.
 * Eklemler: chute_yaw (sağ/sol), chute_pitch (pozitif = aşağı).
 */
export function createConcreteMixer({ color = 0xf2f2ee, accent = 0xd9531e } = {}) {
  const group = new THREE.Group();
  const parts = {};
  const anchors = {};
  const materials = palette(color, accent);
  const truck = createTruck(group, parts, anchors, { materials, key: 'mixer', rear: 2.95, axles: [-3.2, 1.05, 2.32] });
  parts.mixer_body = solid(group, 'mixer_body', 'mixer_body', materials, buildMixerBody);

  const mount = node(group, 'drum_mount', ...DRUM_CENTRE);
  mount.rotation.x = HALF_PI - DRUM_TILT;
  parts.mixer_drum = node(mount, 'mixer_drum');
  solid(parts.mixer_drum, 'mixer_drum_mesh', 'mixer_drum', materials, buildDrum);

  parts.discharge_chute = node(group, 'discharge_chute', 0, 1.56, 2.84);
  parts.discharge_chute.rotation.order = 'YXZ';
  solid(parts.discharge_chute, 'discharge_chute_mesh', 'mixer_chute', materials, buildChute);
  // -Z ekseni akış yönüdür: beton bu yöne çıkar.
  anchors.concrete_spawn_point = createAnchor(parts.discharge_chute, 'concrete_spawn_point', [0, 0.03, CHUTE.length], [0, Math.PI, 0]);
  anchors.chute_handle_anchor = createAnchor(parts.discharge_chute, 'chute_handle_anchor', [0.4, 0.24, 1.36]);
  anchors.fill_point = createAnchor(group, 'fill_point', [0, 3.6, 2.34]);

  const r = CHUTE.radius;
  const inside = vec(0, 0.3, CHUTE.length / 2);
  const slab = (x0, y0, x1, y1) =>
    panelCollider('chute', vec(x0, y0, -0.05), vec(x0, y0, CHUTE.length), vec(x1, y1, CHUTE.length), vec(x1, y1, -0.05), inside, 0.02);
  finalizeVehicle(group, {
    assetId: 'concrete_mixer',
    chassisMass: 12400,
    colliders: [
      ...truck.colliders,
      { ...cylinderCollider(1.12, 1.35, [0, 2.35, -0.05], [HALF_PI - DRUM_TILT, 0, 0]), name: 'drum', density: 330 },
      { ...cylinderCollider(0.62, 0.42, [0, 2.72, 1.72], [HALF_PI - DRUM_TILT, 0, 0]), name: 'drum_mouth', density: 330 },
      { ...cuboidCollider([0.62, 0.28, 0.45], [0, 3.34, 2.34]), name: 'filling_hopper', density: 120 },
      { ...cuboidCollider([0.42, 0.45, 0.14], [0, 1.42, -2.02]), name: 'drum_front_support', density: 700 },
    ],
    partBodies: {
      discharge_chute: { mass: 65, colliders: [slab(-r * 0.55, 0.012, r * 0.55, 0.012), slab(-r * 0.55, 0.012, -r, 0.18), slab(r * 0.55, 0.012, r, 0.18)] },
    },
    anchors,
    parts,
    wheels: truck.wheels,
    steering: truck.steering,
    joints: {
      chute_yaw: { part: 'discharge_chute', axis: 'y', min: -1.25, max: 1.25, value: 0 },
      chute_pitch: { part: 'discharge_chute', axis: 'x', min: 0.02, max: 0.7, value: 0.3 },
    },
    drum: { capacity: 8, load: 0, rpm: 0, mixRpm: 5, dischargeRpm: -11 },
  });
  setVehicleJoints(group, { chute_yaw: 0, chute_pitch: 0.3 });
  return group;
}

/** Kazanı döndürür; pozitif rpm karıştırır, negatif rpm boşaltır. */
export function spinMixerDrum(mixer, deltaSeconds, rpm) {
  mixer.userData.drum.rpm = rpm;
  const { mixer_drum: drum } = mixer.userData.parts;
  drum.rotation.y = (drum.rotation.y + (rpm / 60) * TAU * deltaSeconds) % TAU;
}

/* ========================================================================== */
/* 9. BETON POMPASI                                                            */
/* ========================================================================== */

const HOPPER_FLOOR = Object.freeze({ y: 0.68, hx: 0.36, hz: 0.25, cz: 3.42 });
const HOPPER_RIM = Object.freeze({ y: 1.24, hx: 0.74, hz: 0.47, cz: 3.5 });
const HOPPER_POWER = 6;
const BOOM_ONE = Object.freeze({ length: 4.3, drop: 0.2 });
const BOOM_TWO = Object.freeze({ length: 3.05, rise: 0.2 });
const PIPE_RADIUS = 0.055;
const HOSE = Object.freeze({ length: 3.6, radius: 0.058, segments: 44, radial: 12 });
const OUTRIGGER = Object.freeze({ slide: 0.95, drop: 0.27 });

function buildPumpBody(b) {
  const { paint, accent, black, raw, steel, diamond, hazard, lamp, chrome } = SLOT;
  // Güverte ve yan bordalar.
  box(b, diamond, [2.3, 0.05, 3.9], [0, 1.16, 0.65], { c: 0.008 });
  for (const side of [-1, 1]) {
    box(b, accent, [0.05, 0.22, 3.8], [side * 1.13, 1.28, 0.65], { c: 0.012 });
    for (let k = 0; k < 4; k++) box(b, black, [0.03, 0.18, 0.05], [side * 1.165, 1.28, -0.95 + k * 1.05], { c: 0.005 });
    // Pompalama silindirleri: ikisi sırayla çalışır.
    cylinder(b, paint, 'z', 0.125, 1.5, [side * 0.19, 1.37, 1.85], { radial: 22, c: 0.012 });
    cylinder(b, steel, 'z', 0.085, 1.05, [side * 0.19, 1.37, 0.55], { radial: 18 });
    for (const z of [1.08, 1.12, 2.58]) cylinder(b, black, 'z', 0.15, 0.045, [side * 0.19, 1.37, z], { radial: 22, c: 0.006 });
    for (let k = 0; k < 6; k++) {
      const angle = (k / 6) * TAU;
      cylinder(b, steel, 'z', 0.012, 0.14, [side * 0.19 + Math.cos(angle) * 0.135, 1.37 + Math.sin(angle) * 0.135, 1.1], { radial: 6, faceted: true });
    }
    // Hazne taşıyıcıları.
    box(b, black, [0.08, 0.14, 1.0], [side * 0.42, 0.62, 3.25], { c: 0.01 });
    box(b, black, [0.06, 0.5, 0.08], [side * 0.62, 0.95, 3.06], { c: 0.01 });
  }
  box(b, black, [0.72, 0.36, 0.3], [0, 1.36, -0.12], { c: 0.03 });
  // Hidrolik yağ tankı ve kumanda panosu.
  box(b, paint, [0.62, 0.55, 0.95], [-0.72, 1.46, -0.6], { c: 0.05 });
  cylinder(b, black, 'y', 0.06, 0.06, [-0.72, 1.76, -0.75]);
  box(b, black, [0.42, 0.5, 0.2], [0.9, 1.46, 2.35], { c: 0.02 });
  for (const [x, y, slot] of [[0.8, 1.6, lamp], [0.9, 1.6, SLOT.amber], [1.0, 1.6, SLOT.tail], [0.8, 1.47, chrome], [0.9, 1.47, chrome], [1.0, 1.47, chrome]]) {
    cylinder(b, slot, 'z', 0.022, 0.03, [x, y, 2.46], { radial: 12 });
  }
  // Basma borusu: hazneden kuleye.
  pipe(b, steel, PIPE_RADIUS + 0.008, [[0.1, 0.85, 3.12], [0.42, 1.02, 2.86], [0.55, 1.34, 2.5], [0.55, 1.36, 1.6], [0.55, 1.36, 0.0], [0.5, 1.34, -0.9], [0.2, 1.3, -1.42], [0, 1.28, -1.6]], { radial: 14, segments: 60 });
  for (const z of [2.2, 1.2, 0.2]) cylinder(b, black, 'z', PIPE_RADIUS + 0.028, 0.06, [0.55, 1.36, z], { radial: 14 });
  // Kule kaidesi.
  cylinder(b, black, 'y', 0.46, 0.2, [0, 1.02, -1.75], { radial: 28 });
  for (let k = 0; k < 14; k++) {
    const angle = (k / 14) * TAU;
    cylinder(b, steel, 'y', 0.016, 0.05, [Math.cos(angle) * 0.42, 1.13, -1.75 + Math.sin(angle) * 0.42], { radial: 6, faceted: true });
  }
  // Bom yatağı.
  for (const side of [-1, 1]) {
    pipe(b, black, 0.04, [[side * 0.5, 1.18, 1.75], [side * 0.3, 2.42, 1.75]], { radial: 9 });
    box(b, black, [0.06, 0.24, 0.12], [side * 0.29, 2.5, 1.75], { c: 0.012 });
  }
  box(b, black, [0.62, 0.07, 0.12], [0, 2.43, 1.75], { c: 0.012 });
  box(b, SLOT.rubber, [0.46, 0.035, 0.12], [0, 2.482, 1.75], { c: 0.006 });
  // Hortum başlığı askısı.
  pipe(b, black, 0.028, [[-0.95, 1.18, 2.35], [-0.95, 1.62, 2.35]], { radial: 8 });
  pipe(b, black, 0.02, [[-1.04, 1.76, 2.35], [-1.03, 1.67, 2.35], [-0.95, 1.625, 2.35], [-0.87, 1.67, 2.35], [-0.86, 1.76, 2.35]], { radial: 8 });
  // Ayak kutuları.
  for (const z of [-2.12, 2.8]) box(b, black, [1.9, 0.24, 0.24], [0, 0.6, z], { c: 0.02 });
  for (const side of [-1, 1]) box(b, hazard, [0.02, 0.2, 0.2], [side * 0.96, 0.6, 2.8], { c: 0 });
  box(b, raw, [0.5, 0.03, 0.3], [0, 0.56, 3.42], { c: 0.005 });
}

function hopperRing(y, grow) {
  const t = (y - HOPPER_FLOOR.y) / (HOPPER_RIM.y - HOPPER_FLOOR.y);
  return {
    y,
    rx: mix(HOPPER_FLOOR.hx, HOPPER_RIM.hx, t) + grow,
    rz: mix(HOPPER_FLOOR.hz, HOPPER_RIM.hz, t) + grow,
    cz: mix(HOPPER_FLOOR.cz, HOPPER_RIM.cz, t),
  };
}

function buildHopper(b) {
  const { accent, black, raw, rubber, steel } = SLOT;
  const wall = 0.016;
  b.hollow([HOPPER_FLOOR.y, 0.85, 1.05, HOPPER_RIM.y].map((y) => hopperRing(y, wall)), wall, { radial: 40, power: HOPPER_POWER, material: accent, innerMaterial: raw });
  // Taban plakası; üst yüzü haznenin zeminidir.
  b.loft([{ ...hopperRing(HOPPER_FLOOR.y - 0.02, wall) }, { ...hopperRing(HOPPER_FLOOR.y, wall * 0.5), y: HOPPER_FLOOR.y }], { radial: 40, power: HOPPER_POWER, material: raw });
  // Ağız profili ve lastik sıçrama perdesi.
  b.hollow([{ ...hopperRing(HOPPER_RIM.y, 0.04), y: HOPPER_RIM.y - 0.03 }, { ...hopperRing(HOPPER_RIM.y, 0.04), y: HOPPER_RIM.y + 0.012 }], 0.036, { radial: 40, power: HOPPER_POWER, material: black });
  box(b, rubber, [1.36, 0.2, 0.02], [0, 1.33, HOPPER_RIM.cz - HOPPER_RIM.hz - 0.01], { c: 0.004 });
  for (const side of [-1, 1]) box(b, rubber, [0.02, 0.2, 0.7], [side * (HOPPER_RIM.hx + 0.01), 1.33, HOPPER_RIM.cz - 0.08], { c: 0.004 });
  // Karıştırıcı mil yatakları.
  for (const side of [-1, 1]) cylinder(b, steel, 'x', 0.07, 0.06, [side * 0.6, 0.93, 3.455], { radial: 14 });
}

function buildHopperGrate(b) {
  const y = HOPPER_RIM.y - 0.015;
  for (let k = -4; k <= 4; k++) {
    pipe(b, SLOT.black, 0.009, [[k * 0.15, y, HOPPER_RIM.cz - HOPPER_RIM.hz + 0.01], [k * 0.15, y, HOPPER_RIM.cz + HOPPER_RIM.hz - 0.01]], { radial: 6 });
  }
  for (const z of [-0.22, 0, 0.22]) pipe(b, SLOT.black, 0.009, [[-HOPPER_RIM.hx + 0.01, y - 0.012, HOPPER_RIM.cz + z], [HOPPER_RIM.hx - 0.01, y - 0.012, HOPPER_RIM.cz + z]], { radial: 6 });
}

function buildAgitator(b) {
  cylinder(b, SLOT.steel, 'x', 0.028, 1.08, [0, 0, 0], { radial: 12 });
  for (let k = 0; k < 4; k++) {
    const x = -0.36 + k * 0.24;
    const turn = new THREE.Matrix4().makeRotationX(k * HALF_PI);
    b.chamferedBox(0.03, 0.17, 0.03, 0.004, { material: SLOT.raw, matrix: turn.clone().multiply(at(x, 0.1, 0)) });
    b.chamferedBox(0.13, 0.05, 0.016, 0.003, { material: SLOT.raw, matrix: turn.clone().multiply(at(x, 0.18, 0)).multiply(new THREE.Matrix4().makeRotationY(0.5)) });
  }
}

function buildTurret(b) {
  const { paint, black, steel } = SLOT;
  cylinder(b, black, 'y', 0.4, 0.1, [0, 0.13, 0], { radial: 28 });
  b.loft([{ y: 0.16, rx: 0.33, rz: 0.36 }, { y: 0.55, rx: 0.27, rz: 0.32 }, { y: 1.35, rx: 0.23, rz: 0.25 }, { y: 1.62, rx: 0.23, rz: 0.22 }], { radial: 28, power: 4, material: paint });
  // Bom mafsal kulakları.
  for (const side of [-1, 1]) {
    b.prism([[0.24, 1.45], [0.13, 2.08], [0, 2.14], [-0.13, 2.08], [-0.24, 1.45]], side * 0.2, 0.06, { material: paint });
    cylinder(b, steel, 'x', 0.09, 0.03, [side * 0.245, 2.0, 0], { radial: 18 });
    b.prism([[-0.2, 0.55], [-0.2, 0.98], [-0.4, 0.86], [-0.47, 0.75], [-0.4, 0.64]], side * 0.11, 0.035, { material: black });
  }
  cylinder(b, steel, 'x', 0.04, 0.3, [0, 0.75, -0.38]);
  pipe(b, steel, PIPE_RADIUS, [[0, 0.24, 0], [0.18, 0.3, 0.2], [0.34, 0.5, 0.18], [0.36, 1.2, 0.08], [0.36, 1.85, 0.0], [0.34, 2.0, 0]], { radial: 12, segments: 40 });
}

function buildBoomOne(b) {
  const { paint, black, steel } = SLOT;
  const { length: L, drop } = BOOM_ONE;
  b.prism(beamProfile([[-0.02, 0, 0.13], [0.5, 0, 0.18], [1.4, 0, 0.17], [3.0, 0, 0.135], [L - 0.06, 0, 0.105]]), 0, 0.2, { material: paint });
  // Mafsal burcu, piston kulağı, uç mafsalı, külbütör ve silindir kulakları.
  cylinder(b, black, 'x', 0.13, 0.32, [0, 0, 0], { radial: 20 });
  for (const side of [-1, 1]) {
    b.prism([[-0.62, -0.12], [-1.08, -0.12], [-0.93, -0.25], [-0.77, -0.25]], side * 0.09, 0.03, { material: black });
    b.prism([[-L + 0.5, 0.02], [-L + 0.02, 0.02], [-L - 0.08, -drop + 0.04], [-L - 0.05, -drop - 0.07], [-L + 0.06, -drop - 0.07]], side * 0.075, 0.045, { material: black });
    b.prism([[-L + 2.05, 0.1], [-L + 1.95, 0.27], [-L + 1.85, 0.27], [-L + 1.72, 0.1]], side * 0.08, 0.03, { material: black });
  }
  cylinder(b, steel, 'x', 0.05, 0.24, [0, -drop, -L], { radial: 16 });
  // Beton borusu ve kelepçeler.
  pipe(b, steel, PIPE_RADIUS, [[0.34, 0, 0], [0.31, 0.04, -0.35], [0.3, 0.03, -0.8], [0.3, 0.0, -2.4], [0.3, -0.03, -3.6], [0.32, -0.12, -4.05], [0.36, -drop, -L]], { radial: 12, segments: 60 });
  for (const u of [0.8, 1.9, 3.0, 3.7]) {
    cylinder(b, black, 'z', PIPE_RADIUS + 0.018, 0.05, [0.3, 0.012 - u * 0.008, -u], { radial: 12 });
    box(b, black, [0.18, 0.035, 0.04], [0.17, 0.01 - u * 0.008, -u], { c: 0.005 });
  }
  cylinder(b, black, 'x', PIPE_RADIUS + 0.02, 0.1, [0.37, -drop, -L], { radial: 14 });
}

function buildBoomTwo(b) {
  const { accent, paint, black, steel } = SLOT;
  const { length: L, rise } = BOOM_TWO;
  b.prism(beamProfile([[0.06, rise, 0.105], [0.6, rise, 0.13], [1.6, rise, 0.115], [L + 0.04, rise, 0.07]]), 0, 0.17, { material: paint });
  for (const side of [-1, 1]) {
    b.prism([[-0.5, rise - 0.04], [-0.12, rise + 0.03], [0.04, 0.17], [0.16, 0.16], [0.21, 0.1], [0.17, 0.03], [0.05, -0.08], [-0.05, -0.08]], side * 0.125, 0.03, { material: black });
  }
  box(b, accent, [0.174, 0.12, 0.35], [0, rise, -L + 0.35], { c: 0.004 });
  cylinder(b, steel, 'x', 0.045, 0.24, [0, rise, -L], { radial: 16 });
  pipe(b, steel, PIPE_RADIUS, [[0.42, 0, 0], [0.45, 0.07, -0.18], [0.45, rise, -0.5], [0.42, rise, -1.4], [0.32, rise, -2.5], [0.26, rise, -L + 0.05], [0.2, rise, -L]], { radial: 12, segments: 50 });
  for (const u of [0.8, 1.6, 2.4]) {
    const x = u < 1.4 ? 0.45 - (u - 0.5) * 0.035 : 0.42 - (u - 1.4) * 0.09;
    cylinder(b, black, 'z', PIPE_RADIUS + 0.018, 0.05, [x, rise, -u], { radial: 12 });
    box(b, black, [x - 0.07, 0.035, 0.04], [x / 2 + 0.03, rise, -u], { c: 0.005 });
  }
}

function buildBoomTip(b) {
  cylinder(b, SLOT.black, 'x', PIPE_RADIUS + 0.02, 0.09, [0.15, 0, 0], { radial: 14 });
  pipe(b, SLOT.steel, PIPE_RADIUS, [[0.2, 0, 0], [0.08, 0, 0], [0, -0.07, 0], [0, -0.22, 0]], { radial: 12, segments: 24 });
  cylinder(b, SLOT.black, 'y', PIPE_RADIUS + 0.024, 0.07, [0, -0.215, 0], { radial: 16 });
}

function buildOutrigger(b) {
  box(b, SLOT.paint, [1.0, 0.16, 0.16], [0.6, 0.6, 0], { c: 0.014 });
  box(b, SLOT.hazard, [0.03, 0.2, 0.2], [1.12, 0.6, 0], { c: 0.004 });
  cylinder(b, SLOT.black, 'y', 0.075, 0.3, [1.1, 0.56, 0], { radial: 16 });
}

function buildOutriggerFoot(b) {
  cylinder(b, SLOT.chrome, 'y', 0.045, 0.45, [0, 0.27, 0], { radial: 14 });
  b.loft([{ y: 0, rx: 0.17 }, { y: 0.03, rx: 0.17, crease: true }, { y: 0.075, rx: 0.06 }], { radial: 16, power: 5, material: SLOT.black });
}

/** Alt dirseğin öne yatıklığı: hortum işçinin bacaklarına değil öne sarkar. */
const NOZZLE_TILT = 0.56;

function buildNozzle(b) {
  const { black, steel, rubber, accent } = SLOT;
  const x = -0.2;
  // Gövde: öne doğru daralan başlık. Hortum alttan girer, oyuncunun görüşünü kapatmaz.
  b.hollow([{ y: 0.39, rx: 0.052 }, { y: 0.34, rx: 0.054, crease: true }, { y: 0.2, rx: 0.068 }, { y: 0.12, rx: 0.07 }], 0.01, { radial: 20, material: rubber, matrix: at(x, 0, 0).multiply(new THREE.Matrix4().makeRotationX(-HALF_PI)) });
  cylinder(b, black, 'z', 0.08, 0.05, [x, 0, -0.125], { radial: 18 });
  const elbow = Array.from({ length: 9 }, (_, k) => {
    const turn = (k / 8) * (HALF_PI + NOZZLE_TILT);
    return [x, -0.1 + Math.cos(turn) * 0.1, Math.sin(turn) * 0.1];
  });
  const inlet = Array.from({ length: 5 }, (_, k) => [x, 0, -0.14 + k * 0.028]);
  const outlet = Array.from({ length: 4 }, (_, k) => [x, -0.153 - (k + 1) * 0.0212, 0.0848 - (k + 1) * 0.0133]);
  pipe(b, steel, 0.064, [...inlet, ...elbow, ...outlet], { radial: 16, segments: 40 });
  const coupling = at(x, -0.235, 0.033).multiply(new THREE.Matrix4().makeRotationX(NOZZLE_TILT));
  b.loft([{ y: -0.035, rx: 0.076 }, { y: -0.028, rx: 0.082, crease: true }, { y: 0.028, rx: 0.082, crease: true }, { y: 0.035, rx: 0.076 }], { radial: 18, material: black, matrix: coupling });
  // Mandal kulakları.
  for (const side of [-1, 1]) b.chamferedBox(0.02, 0.11, 0.035, 0.004, { material: steel, matrix: coupling.clone().multiply(at(side * 0.09, 0.01, 0)) });
  // Sağ ve sol tutma kolları, gövdeye iki uçtan bağlı.
  for (const side of [-1, 1]) {
    const grip = x + side * 0.2;
    pipe(b, black, 0.0125, [[x + side * 0.05, 0, -0.105], [grip - side * 0.03, 0, -0.105], [grip, 0, -0.075], [grip, 0, 0.075], [grip - side * 0.03, 0, 0.1], [x + side * 0.05, 0.015, 0.06]], { radial: 9, segments: 40, bend: 0.3 });
    b.loft([{ y: -0.062, rx: 0.017 }, { y: -0.056, rx: 0.0205 }, { y: 0.056, rx: 0.0205 }, { y: 0.062, rx: 0.017 }], { radial: 14, material: rubber, matrix: at(grip, 0, 0).multiply(AXIS.z) });
  }
  // Vana gövdesi.
  cylinder(b, accent, 'y', 0.045, 0.05, [x, 0.075, -0.03], { radial: 14 });
}

/** Oyuncunun iki eliyle tuttuğu başlık; tek başına bir alet gibi davranır. */
function createHoseNozzle(materials) {
  const nozzle = new THREE.Group();
  const body = solid(nozzle, 'hose_nozzle_mesh', 'pump_nozzle', materials, buildNozzle);
  const valve = node(nozzle, 'valve_lever', -0.2, 0.1, -0.03);
  solid(valve, 'valve_lever_mesh', 'pump_valve', materials, (b) => {
    cylinder(b, SLOT.steel, 'y', 0.016, 0.03, [0, 0.012, 0]);
    box(b, SLOT.tail, [0.028, 0.012, 0.13], [0, 0.03, 0.045], { c: 0.004 });
  });
  finalizeAsset(nozzle, {
    assetId: 'hose_nozzle',
    category: 'tool',
    physics: { mass: 9, hardness: 7, breakThreshold: Infinity, friction: 0.7, restitution: 0.05 },
    colliders: [
      cylinderCollider(0.07, 0.26, [-0.2, 0, -0.13], [HALF_PI, 0, 0]),
      cylinderCollider(0.07, 0.1, [-0.2, -0.15, 0.05], [NOZZLE_TILT, 0, 0]),
      cuboidCollider([0.22, 0.02, 0.11], [-0.2, 0, 0]),
    ],
    anchors: {
      grip_pivot: createAnchor(nozzle, 'grip_pivot'),
      grip_right: createAnchor(nozzle, 'grip_right'),
      grip_left: createAnchor(nozzle, 'grip_left', [-0.4, 0, 0]),
      grab_anchor: createAnchor(nozzle, 'grab_anchor', [-0.2, 0, 0]),
      // -Z ekseni betonun çıkış yönüdür.
      nozzle_emit_point: createAnchor(nozzle, 'nozzle_emit_point', [-0.2, 0, -0.4]),
      // -Y ekseni hortumun başlıktan ayrıldığı yöndür.
      nozzle_hose_socket: createAnchor(nozzle, 'nozzle_hose_socket', [-0.2, -0.26, 0.018], [NOZZLE_TILT, 0, 0]),
    },
    parts: { body, valve },
    flowing: false,
    viewmodel: { position: [0.2, -0.3, -0.42], rotationEuler: [-0.12, 0, 0], scale: 0.85 },
    carry: { position: [0.2, 1.04, -0.36], rotationEuler: [-0.4, 0, 0] },
  });
  return nozzle;
}

function createHoseMesh() {
  const { segments, radial } = HOSE;
  const count = (segments + 1) * (radial + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const uv = new Float32Array(count * 2);
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    for (let k = 0; k <= radial; k++) {
      const index = i * (radial + 1) + k;
      uv[index * 2] = k / radial;
      uv[index * 2 + 1] = (i / segments) * 8;
      if (i < segments && k < radial) indices.push(index, index + radial + 1, index + 1, index + 1, index + radial + 1, index + radial + 2);
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, getMaterial('rubber'));
  mesh.name = 'hose';
  return mesh;
}

const cubic = (p0, p1, p2, p3, t, out) => {
  const s = 1 - t;
  return out
    .set(0, 0, 0)
    .addScaledVector(p0, s * s * s)
    .addScaledVector(p1, 3 * s * s * t)
    .addScaledVector(p2, 3 * s * t * t)
    .addScaledVector(p3, t * t * t);
};

/**
 * Esnek hortumu boom_tip_socket ile nozzle_hose_socket arasında yeniden çizer.
 * Başlık nerede olursa olsun (yerde, işçinin elinde, FPS kamerasında) çalışır;
 * başlık hareket ettikçe her karede çağırın.
 * @returns {{distance: number, taut: boolean, stretch: number}} stretch > 0 ise hortum
 *   bu kadar metre kısa kalıyor: oyuncuyu durdurun ya da bomu yaklaştırın
 */
export function updatePumpHose(pump) {
  const { parts, anchors, hose } = pump.userData;
  pump.updateWorldMatrix(true, false);
  const inverse = pump.matrixWorld.clone().invert();
  const socket = (anchor) => {
    anchor.updateWorldMatrix(true, false);
    const local = inverse.clone().multiply(anchor.matrixWorld);
    return [vec(0, 0, 0).applyMatrix4(local), vec(0, -1, 0).transformDirection(local)];
  };
  const [start, startDirection] = socket(anchors.boom_tip_socket);
  const [end, endDirection] = socket(anchors.nozzle_hose_socket);
  const distance = start.distanceTo(end);
  const { segments, radial, radius } = HOSE;
  const points = Array.from({ length: segments + 1 }, () => vec(0, 0, 0));
  const a = vec(0, 0, 0);
  const c = vec(0, 0, 0);
  const layout = (handle) => {
    a.copy(start).addScaledVector(startDirection, handle);
    c.copy(end).addScaledVector(endDirection, handle);
    let length = 0;
    for (let i = 0; i <= segments; i++) {
      cubic(start, a, c, end, i / segments, points[i]);
      points[i].y = Math.max(points[i].y, Math.min(radius, start.y, end.y));
      if (i > 0) length += points[i].distanceTo(points[i - 1]);
    }
    return length;
  };
  let low = 0.12;
  if (layout(low) < hose.length) {
    let high = hose.length * 3;
    for (let i = 0; i < 18; i++) {
      const middle = (low + high) / 2;
      if (layout(middle) < hose.length) low = middle;
      else high = middle;
    }
    layout(low);
  }

  const geometry = parts.hose.geometry;
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const tangent = vec(0, 0, 0);
  const side = vec(1, 0, 0);
  const lift = vec(0, 0, 0);
  const radialDirection = vec(0, 0, 0);
  for (let i = 0; i <= segments; i++) {
    tangent.subVectors(points[Math.min(segments, i + 1)], points[Math.max(0, i - 1)]).normalize();
    // Paralel taşıma: hortum boyunca burulma olmaz.
    side.addScaledVector(tangent, -side.dot(tangent));
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1).addScaledVector(tangent, -tangent.z);
    side.normalize();
    lift.crossVectors(tangent, side);
    for (let k = 0; k <= radial; k++) {
      const angle = (k / radial) * TAU;
      radialDirection.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(lift, -Math.sin(angle));
      const index = i * (radial + 1) + k;
      position.setXYZ(index, points[i].x + radialDirection.x * radius, points[i].y + radialDirection.y * radius, points[i].z + radialDirection.z * radius);
      normal.setXYZ(index, radialDirection.x, radialDirection.y, radialDirection.z);
    }
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  const stretch = Math.max(0, distance - hose.length);
  hose.taut = stretch > 0;
  return { distance, taut: hose.taut, stretch };
}

/** Hortum başlığını kamyondaki askısına geri koyar. */
export function dockNozzle(pump) {
  const { parts, anchors } = pump.userData;
  const { hose_nozzle: nozzle } = parts;
  anchors.nozzle_dock.add(nozzle);
  nozzle.position.set(0, 0, 0);
  nozzle.quaternion.identity();
  nozzle.scale.setScalar(1);
  updatePumpHose(pump);
}

/**
 * Bomu, hortumun bağlandığı uç dünya uzayındaki hedefe gelecek şekilde çözer (IK).
 * Bom bir oyuncunun tuttuğu başlığı izleyecekse followNozzle kullanın.
 * @param {number} [blend] 0..1: bu karede hedefe ne kadar yaklaşılacağı
 * @returns {number} ucun hedefe kalan uzaklığı (m)
 */
export function aimPumpBoom(pump, worldTarget, blend = 1) {
  const { parts, joints, anchors } = pump.userData;
  const { boom_turret: turret, boom_1: first, boom_tip: tip } = parts;
  pump.updateWorldMatrix(true, false);
  const target = worldTarget.clone().applyMatrix4(pump.matrixWorld.clone().invert());
  target.sub(turret.position);
  const reach = Math.hypot(target.x, target.z);
  const height = target.y - anchors.boom_tip_socket.position.y - first.position.y;
  const l1 = Math.hypot(BOOM_ONE.length, BOOM_ONE.drop);
  const l2 = Math.hypot(BOOM_TWO.length, BOOM_TWO.rise);
  const a1 = Math.atan2(-BOOM_ONE.drop, BOOM_ONE.length);
  const a2 = Math.atan2(BOOM_TWO.rise, BOOM_TWO.length);
  const distance = clamp(Math.hypot(reach, height), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const elevation = Math.atan2(height, reach);
  const lift = Math.acos((l1 * l1 + distance * distance - l2 * l2) / (2 * l1 * distance));
  const fold = Math.PI - Math.acos((l1 * l1 + l2 * l2 - distance * distance) / (2 * l1 * l2));
  const yaw = reach > 0.05 ? Math.atan2(-target.x, -target.z) : joints.turret_yaw.value;
  // Kule en kısa yönden döner.
  const turn = Math.atan2(Math.sin(yaw - joints.turret_yaw.value), Math.cos(yaw - joints.turret_yaw.value));
  let nextYaw = joints.turret_yaw.value + turn * blend;
  if (nextYaw > Math.PI) nextYaw -= TAU;
  if (nextYaw < -Math.PI) nextYaw += TAU;
  setVehicleJoints(pump, {
    turret_yaw: nextYaw,
    boom_1: mix(joints.boom_1.value, elevation + lift - a1, blend),
    boom_2: mix(joints.boom_2.value, a1 - fold - a2, blend),
  });
  tip.updateWorldMatrix(true, true);
  return anchors.boom_tip_socket.getWorldPosition(vec(0, 0, 0)).distanceTo(worldTarget);
}

/**
 * Bom ucunu başlığı tutan oyuncunun sol üstünde tutar: hortum rahat sarkar, görüş açık kalır.
 * Her karede küçük bir blend ile çağırın (örn. 1 - Math.exp(-4 * dt)).
 * @returns {number} ucun istenen yere kalan uzaklığı (m); büyükse başlık bomun erişimi dışında
 */
export function followNozzle(pump, blend = 1) {
  const { grab_anchor: grab } = pump.userData.anchors;
  grab.updateWorldMatrix(true, false);
  const forward = vec(0, 0, -1).transformDirection(grab.matrixWorld);
  const yaw = Math.atan2(-forward.x, -forward.z);
  const target = vec(...pump.userData.hose.tipOffset).applyAxisAngle(UP, yaw).add(vec(0, 0, 0).setFromMatrixPosition(grab.matrixWorld));
  const miss = aimPumpBoom(pump, target, blend);
  updatePumpHose(pump);
  return miss;
}

/** Bomu yol konumuna katlar. */
export function stowPumpBoom(pump) {
  setVehicleJoints(pump, { turret_yaw: Math.PI, boom_1: 0, boom_2: -Math.PI });
}

/** Destek ayakları: 0 toplu, 1 açık ve yere basık. */
export function setOutriggers(pump, amount) {
  const t = clamp(amount, 0, 1);
  const slide = Math.min(1, t / 0.65);
  const drop = Math.max(0, (t - 0.65) / 0.35);
  pump.userData.outriggers = t;
  for (const corner of ['fl', 'fr', 'rl', 'rr']) {
    const arm = pump.userData.parts[`outrigger_${corner}`];
    arm.position.x = (corner[1] === 'l' ? -1 : 1) * slide * OUTRIGGER.slide;
    pump.userData.parts[`outrigger_foot_${corner}`].position.y = OUTRIGGER.drop * (1 - drop);
  }
}

/** Haznedeki beton: 0..1. Mikserden akan beton burada birikir. */
export function setHopperFill(pump, amount) {
  pump.userData.hopper.level = clamp(amount, 0, 1);
  applyFill(pump.userData.fill, 'concrete', pump.userData.hopper.level * 0.86, 0.015);
}

/** Hazne karıştırıcısını döndürür. */
export function spinAgitator(pump, deltaSeconds, rpm = 24) {
  const { agitator } = pump.userData.parts;
  agitator.rotation.x = (agitator.rotation.x + (rpm / 60) * TAU * deltaSeconds) % TAU;
}

/**
 * Katlanır bomlu mobil beton pompası.
 * Eklemler: turret_yaw, boom_1 (kaldırma), boom_2 (katlama: 0 düz, -PI katlı).
 */
export function createConcretePump({ color = 0xf0f0ec, accent = 0x1f5fa8 } = {}) {
  const group = new THREE.Group();
  const parts = {};
  const anchors = {};
  const materials = palette(color, accent);
  const truck = createTruck(group, parts, anchors, { materials, key: 'pump', rear: 3.0, axles: [-3.2, 0.75, 2.02] });
  parts.pump_body = solid(group, 'pump_body', 'pump_body', materials, buildPumpBody);
  parts.hopper_basin = solid(group, 'hopper_basin', 'pump_hopper', materials, buildHopper);
  parts.hopper_grate = solid(group, 'hopper_grate', 'pump_grate', materials, buildHopperGrate);
  parts.agitator = node(group, 'agitator', 0, 0.93, 3.455);
  solid(parts.agitator, 'agitator_mesh', 'pump_agitator', materials, buildAgitator);
  const fill = createFill('hopper_fill', HOPPER_FLOOR, HOPPER_RIM, HOPPER_POWER);
  group.add(fill.mesh);
  parts.hopper_fill = fill.mesh;

  const footBodies = {};
  for (const [corner, side, z] of [['fl', -1, -2.12], ['fr', 1, -2.12], ['rl', -1, 2.8], ['rr', 1, 2.8]]) {
    const arm = node(group, `outrigger_${corner}`, 0, 0, z);
    const flip = node(arm, `outrigger_${corner}_side`);
    flip.rotation.y = side < 0 ? Math.PI : 0;
    solid(flip, `outrigger_${corner}_mesh`, 'pump_outrigger', materials, buildOutrigger);
    const foot = node(arm, `outrigger_foot_${corner}`, side * 1.1, OUTRIGGER.drop, 0);
    solid(foot, `outrigger_foot_${corner}_mesh`, 'pump_foot', materials, buildOutriggerFoot);
    parts[`outrigger_${corner}`] = arm;
    parts[`outrigger_foot_${corner}`] = foot;
    footBodies[`outrigger_${corner}`] = { mass: 70, colliders: [cuboidCollider([0.5, 0.08, 0.08], [side * 0.6, 0.6, 0])] };
    footBodies[`outrigger_foot_${corner}`] = { mass: 25, colliders: [cuboidCollider([0.17, 0.02, 0.17], [0, 0.02, 0]), cylinderCollider(0.045, 0.22, [0, 0.26, 0])] };
  }

  const turret = node(group, 'boom_turret', 0, 1.05, -1.75);
  parts.boom_turret = turret;
  solid(turret, 'boom_turret_mesh', 'pump_turret', materials, buildTurret);
  const first = node(turret, 'boom_1', 0, 2.0, 0);
  parts.boom_1 = first;
  solid(first, 'boom_1_mesh', 'pump_boom_1', materials, buildBoomOne);
  const second = node(first, 'boom_2', 0, -BOOM_ONE.drop, -BOOM_ONE.length);
  parts.boom_2 = second;
  solid(second, 'boom_2_mesh', 'pump_boom_2', materials, buildBoomTwo);
  const tip = node(second, 'boom_tip', 0, BOOM_TWO.rise, -BOOM_TWO.length);
  parts.boom_tip = tip;
  solid(tip, 'boom_tip_mesh', 'pump_boom_tip', materials, buildBoomTip);
  // -Y ekseni hortumun bomdan ayrıldığı yöndür.
  anchors.boom_tip_socket = createAnchor(tip, 'boom_tip_socket', [0, -0.25, 0]);

  const joints = {
    turret_yaw: { part: 'boom_turret', axis: 'y', min: -Math.PI, max: Math.PI, value: Math.PI },
    boom_1: { part: 'boom_1', axis: 'x', min: 0, max: 1.3, value: 0 },
    boom_2: { part: 'boom_2', axis: 'x', min: -Math.PI, max: 0, value: -Math.PI },
  };
  const linkage = createLinkage({
    parent: first,
    child: second,
    name: 'boom_fold',
    rockerPivot: [-BOOM_ONE.length + 0.45, 0.04],
    rockerLength: 0.46,
    linkLength: 0.79,
    childPin: [0.15, 0.1],
    rockerX: 0.125,
    linkX: 0.16,
    size: 0.1,
  });
  parts.boom_fold_rocker = linkage.rocker;
  parts.boom_fold_link = linkage.link;
  const hydraulics = [
    createHydraulic({
      parent: turret,
      name: 'boom_1_cylinder',
      base: vec(0, 0.75, -0.38),
      tip: () => pointIn(turret, first, vec(0, -0.2, -0.85)),
      radius: 0.07,
      sample: sweepJoint(parts, joints.boom_1),
    }),
    createHydraulic({
      parent: first,
      name: 'boom_2_cylinder',
      base: vec(0, 0.24, -BOOM_ONE.length + 1.9),
      tip: linkage.tip,
      radius: 0.05,
      sample: sweepJoint(parts, joints.boom_2, linkage),
    }),
  ];

  const nozzle = createHoseNozzle(materials);
  parts.hose_nozzle = nozzle;
  anchors.nozzle_dock = createAnchor(group, 'nozzle_dock', [-0.75, 1.71, 2.35], [0, Math.PI, Math.PI]);
  for (const name of ['grab_anchor', 'grip_left', 'grip_right', 'nozzle_emit_point', 'nozzle_hose_socket']) anchors[name] = nozzle.userData.anchors[name];
  parts.hose = createHoseMesh();
  group.add(parts.hose);
  anchors.hopper_fill_point = createAnchor(group, 'hopper_fill_point', [0, HOPPER_RIM.y, HOPPER_RIM.cz]);
  anchors.control_panel = createAnchor(group, 'control_panel', [0.9, 1.5, 2.48]);

  finalizeVehicle(group, {
    assetId: 'concrete_pump',
    chassisMass: 14200,
    colliders: [
      ...truck.colliders,
      ...basinColliders('hopper', HOPPER_FLOOR, HOPPER_RIM, 0.04).map((collider) => ({ ...collider, density: 1500 })),
      { ...cuboidCollider([1.15, 0.11, 1.95], [0, 1.24, 0.65]), name: 'deck', density: 1900 },
      { ...cuboidCollider([0.34, 0.14, 1.35], [0, 1.4, 1.25]), name: 'pump_cylinders', density: 2600 },
      { ...cuboidCollider([0.31, 0.28, 0.48], [-0.72, 1.46, -0.6]), name: 'oil_tank', density: 900 },
    ],
    partBodies: {
      boom_turret: { mass: 780, colliders: [cuboidCollider([0.28, 0.85, 0.3], [0, 1.0, 0])] },
      boom_1: { mass: 620, colliders: [cuboidCollider([0.2, 0.17, 2.15], [0.08, 0, -2.12])] },
      boom_2: { mass: 330, colliders: [cuboidCollider([0.24, 0.13, 1.5], [0.12, BOOM_TWO.rise, -1.56])] },
      hose_nozzle: { mass: 9, colliders: nozzle.userData.colliders.map(({ shape, halfExtents, offset, rotationEuler }) => ({ shape, halfExtents, offset, rotationEuler })) },
      ...footBodies,
    },
    anchors,
    parts,
    wheels: truck.wheels,
    steering: truck.steering,
    joints,
    linkages: [linkage],
    hydraulics,
    fill,
    hopper: { capacity: 0.55, level: 0 },
    hopperColliderNames: ['hopper_floor', 'hopper_front', 'hopper_back', 'hopper_left', 'hopper_right'],
    hose: { length: HOSE.length, radius: HOSE.radius, tipOffset: [-1.0, 2.0, -0.5], taut: false },
    boomReach: { min: 1.3, max: BOOM_ONE.length + BOOM_TWO.length },
    outriggers: 0,
    refresh() {
      tip.rotation.x = -first.rotation.x - second.rotation.x;
      linkage.update();
      hydraulics.forEach((hydraulic) => hydraulic.update());
      updatePumpHose(group);
    },
  });
  anchors.nozzle_dock.add(nozzle);
  stowPumpBoom(group);
  return group;
}

/* ========================================================================== */
/* 10. EKSKAVATÖR                                                              */
/* ========================================================================== */

const TRACK = Object.freeze({ x: 0.93, width: 0.5, half: 1.3, radius: 0.38, y: 0.425, shoes: 44 });
const TRACK_LENGTH = TRACK.half * 4 + TAU * TRACK.radius;
const SWING_Y = 1.02;
const EXCAVATOR_SEAT = Object.freeze([-0.68, 0.68, -0.35]);
const BOOM = Object.freeze({ length: 4.0, x: 0.2, y: 0.5, z: -0.95 });
const ARM = Object.freeze({ length: 2.1 });
const BUCKET = Object.freeze({ width: 0.95, wall: 0.03 });
/** Kepçe iç profili [ileri, y]: üst dudaktan dişlere. */
const BUCKET_CURVE = Object.freeze([[0.12, -0.42], [0.1, -0.16], [0.13, 0.1], [0.23, 0.31], [0.41, 0.43], [0.61, 0.44], [0.82, 0.33], [1.02, 0.16], [1.2, 0.0]]);

function buildTrackFrame(b) {
  const { black, steel, raw } = SLOT;
  // Çizim sağ palet içindir; sol palet 180 derece döndürülür.
  box(b, black, [0.3, 0.26, 2.05], [0, TRACK.y, 0], { c: 0.05 });
  box(b, black, [0.36, 0.06, 1.9], [0, TRACK.y + 0.15, 0], { c: 0.02 });
  for (let k = 0; k < 6; k++) {
    const z = -0.95 + k * 0.38;
    cylinder(b, steel, 'x', 0.085, 0.3, [0, 0.15, z], { radial: 16 });
    cylinder(b, black, 'x', 0.05, 0.4, [0, 0.15, z], { radial: 12 });
    cylinder(b, raw, 'x', 0.024, 0.02, [0.158, TRACK.y - 0.02, z], { radial: 6, faceted: true });
  }
  for (const z of [-0.5, 0.5]) {
    cylinder(b, steel, 'x', 0.06, 0.28, [0, TRACK.y + 0.28, z], { radial: 14 });
    box(b, black, [0.06, 0.14, 0.08], [-0.13, TRACK.y + 0.21, z], { c: 0.01 });
  }
  for (const side of [-1, 1]) box(b, black, [0.34, 0.12, 0.42], [0, TRACK.y, side * 1.1], { c: 0.025 });
}

function buildSprocket(b) {
  const radius = TRACK.radius - 0.035;
  const teeth = 14;
  const profile = [];
  for (let k = 0; k < teeth * 4; k++) {
    const angle = (k / (teeth * 4)) * TAU;
    const r = k % 4 < 2 ? radius : radius - 0.045;
    profile.push([Math.cos(angle) * r, Math.sin(angle) * r]);
  }
  b.prism(profile, 0, 0.07, { bevel: 0.006, material: SLOT.steel });
  cylinder(b, SLOT.black, 'x', 0.2, 0.34, [0, 0, 0], { radial: 24, c: 0.03 });
  for (let k = 0; k < 10; k++) {
    const angle = (k / 10) * TAU;
    cylinder(b, SLOT.steel, 'x', 0.014, 0.37, [0, Math.cos(angle) * 0.15, Math.sin(angle) * 0.15], { radial: 6, faceted: true });
  }
}

function buildIdler(b) {
  const radius = TRACK.radius - 0.04;
  cylinder(b, SLOT.steel, 'x', radius, 0.1, [0, 0, 0], { radial: 32, c: 0.015 });
  cylinder(b, SLOT.steel, 'x', radius - 0.05, 0.2, [0, 0, 0], { radial: 32, c: 0.02 });
  cylinder(b, SLOT.black, 'x', 0.1, 0.32, [0, 0, 0], { radial: 18 });
}

function buildUndercarriage(b) {
  const { black, paint, steel } = SLOT;
  // X şasi: ortadan paletlere uzanan dört kol.
  cylinder(b, black, 'y', 0.52, 0.24, [0, 0.76, 0], { radial: 32, c: 0.02 });
  box(b, black, [0.9, 0.2, 0.9], [0, 0.62, 0], { c: 0.04 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(b, black, [0.72, 0.2, 0.26], [sx * 0.52, 0.58, sz * 0.46], { c: 0.03, ry: sx * sz * -0.42, rz: sx * -0.12 });
    }
  }
  // Dönüş rulmanı ve cıvataları.
  cylinder(b, steel, 'y', 0.56, 0.05, [0, 0.9, 0], { radial: 36, c: 0.01 });
  for (let k = 0; k < 20; k++) {
    const angle = (k / 20) * TAU;
    cylinder(b, black, 'y', 0.014, 0.03, [Math.cos(angle) * 0.53, 0.935, Math.sin(angle) * 0.53], { radial: 6, faceted: true });
  }
  cylinder(b, paint, 'y', 0.49, 0.09, [0, 0.965, 0], { radial: 32, c: 0.01 });
}

function buildCabin(b) {
  const { paint, black, diamond, raw, steel, chrome, hazard, lamp, amber, interior, accent } = SLOT;
  // Döner platform.
  box(b, black, [2.28, 0.16, 2.75], [0, 0.12, 0.03], { c: 0.03 });
  box(b, diamond, [0.62, 0.025, 1.1], [0.83, 0.21, -0.8], { c: 0.004 });
  // Karşı ağırlık: arkası yuvarlatılmış döküm blok.
  b.loft(
    [
      { y: 0.08, rx: 1.1, rz: 0.4, cz: 1.32 },
      { y: 0.14, rx: 1.14, rz: 0.44, cz: 1.32, crease: true },
      { y: 0.86, rx: 1.14, rz: 0.44, cz: 1.32, crease: true },
      { y: 0.95, rx: 1.08, rz: 0.38, cz: 1.32 },
    ],
    { radial: 40, power: 4, material: accent }
  );
  box(b, hazard, [1.5, 0.12, 0.012], [0, 0.32, 1.762], { c: 0 });
  // Motor kaputu, ızgaralar, egzoz.
  box(b, paint, [2.2, 0.82, 0.95], [0, 0.61, 0.62], { c: 0.06 });
  box(b, paint, [1.1, 0.12, 0.8], [0.35, 1.05, 0.68], { c: 0.05 });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++) box(b, black, [0.02, 0.03, 0.55], [side * 1.1, 0.42 + k * 0.075, 0.68], { c: 0.004, rz: side * 0.4 });
  }
  cylinder(b, black, 'y', 0.09, 0.3, [0.72, 1.24, 0.78], { radial: 18 });
  pipe(b, steel, 0.035, [[0.72, 1.36, 0.78], [0.72, 1.56, 0.78], [0.72, 1.64, 0.86]], { radial: 10 });
  // Sağ taraf: yakıt ve hidrolik tankları.
  box(b, paint, [0.6, 0.66, 0.85], [0.82, 0.53, -0.28], { c: 0.05 });
  cylinder(b, black, 'y', 0.05, 0.04, [0.95, 0.88, -0.45]);
  box(b, black, [0.03, 0.05, 0.16], [1.125, 0.6, -0.28], { c: 0.008 });
  // Korkuluklar.
  pipe(b, black, 0.016, [[1.08, 0.2, -1.24], [1.08, 1.12, -1.2], [1.08, 1.18, -1.1], [1.08, 1.18, -0.2], [1.08, 1.12, -0.05], [1.08, 0.86, -0.02]], { radial: 7, segments: 40, bend: 0.3 });
  pipe(b, black, 0.012, [[1.08, 0.86, -0.6], [1.08, 1.18, -0.6]], { radial: 6 });
  // Bom mafsal yanakları ve piston kulakları.
  for (const side of [-1, 1]) {
    b.prism([[-0.35, 0.18], [-0.6, 0.6], [-0.85, 0.65], [-1.05, 0.6], [-1.12, 0.45], [-1.2, 0.18]], BOOM.x + side * 0.205, 0.05, { material: paint });
    b.prism([[-1.05, 0.04], [-1.05, 0.2], [-1.32, 0.2], [-1.43, 0.12], [-1.38, 0.04]], BOOM.x + side * 0.15, 0.04, { material: black });
    cylinder(b, steel, 'x', 0.075, 0.03, [BOOM.x + side * 0.24, BOOM.y, BOOM.z], { radial: 16 });
  }
  cylinder(b, steel, 'x', 0.035, 0.62, [BOOM.x, 0.12, -1.35]);

  // Kabin: içi boş, direkli.
  const [x0, x1, z0, z1] = [-1.16, -0.2, -1.42, 0.12];
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  box(b, black, [0.96, 0.06, 1.54], [cx, 0.23, cz], { c: 0.012 });
  box(b, paint, [0.96, 0.09, 1.6], [cx, 1.95, cz], { c: 0.035 });
  for (const x of [x0 + 0.035, x1 - 0.035]) {
    box(b, paint, [0.07, 1.72, 0.07], [x, 1.08, z0 + 0.035], { c: 0.015 });
    box(b, paint, [0.07, 1.72, 0.09], [x, 1.08, z1 - 0.045], { c: 0.015 });
    box(b, paint, [0.06, 1.72, 0.06], [x, 1.08, -0.42], { c: 0.012 });
    box(b, paint, [0.05, 0.42, 1.44], [x, 0.44, cz], { c: 0.012 });
    box(b, black, [0.055, 0.03, 1.4], [x, 0.665, cz], { c: 0.005 });
  }
  box(b, paint, [0.84, 0.3, 0.05], [cx, 0.38, z0 + 0.03], { c: 0.012 });
  box(b, paint, [0.84, 0.62, 0.05], [cx, 0.54, z1 - 0.03], { c: 0.012 });
  box(b, black, [0.028, 0.05, 0.16], [x0 - 0.012, 0.8, -0.55], { c: 0.008 });
  pipe(b, black, 0.014, [[x0 - 0.01, 0.5, z0 + 0.1], [x0 - 0.06, 0.6, z0 + 0.1], [x0 - 0.06, 1.35, z0 + 0.1], [x0 - 0.01, 1.45, z0 + 0.1]], { radial: 7 });
  for (const x of [cx - 0.32, cx + 0.32]) {
    box(b, black, [0.17, 0.1, 0.08], [x, 2.05, z0 + 0.1], { c: 0.015 });
    box(b, lamp, [0.13, 0.065, 0.01], [x, 2.05, z0 + 0.056], { c: 0 });
  }
  cylinder(b, amber, 'y', 0.055, 0.1, [cx, 2.045, z1 - 0.2]);
  pipe(b, black, 0.012, [[x0, 1.72, z0 + 0.05], [x0 - 0.16, 1.7, z0 - 0.06]], { radial: 6 });
  box(b, black, [0.05, 0.28, 0.16], [x0 - 0.17, 1.62, z0 - 0.07], { c: 0.015 });
  box(b, chrome, [0.008, 0.24, 0.12], [x0 - 0.17, 1.62, z0 + 0.014], { c: 0, ry: HALF_PI });
  // Koltuk ve kol konsolları.
  const [sx, sy, sz] = EXCAVATOR_SEAT;
  box(b, black, [0.4, 0.3, 0.42], [sx, 0.42, sz + 0.02], { c: 0.03 });
  box(b, interior, [0.48, 0.12, 0.5], [sx, sy - 0.06, sz + 0.02], { c: 0.045 });
  box(b, interior, [0.46, 0.62, 0.12], [sx, sy + 0.33, sz + 0.29], { c: 0.045, rx: 0.08 });
  box(b, interior, [0.28, 0.16, 0.09], [sx, sy + 0.72, sz + 0.33], { c: 0.03, rx: 0.08 });
  for (const side of [-1, 1]) {
    box(b, black, [0.11, 0.1, 0.42], [sx + side * 0.325, sy + 0.12, sz - 0.12], { c: 0.02 });
    box(b, black, [0.06, 0.34, 0.12], [sx + side * 0.325, sy - 0.1, sz + 0.02], { c: 0.015 });
    // Yürüyüş pedalları ve kolları.
    box(b, raw, [0.1, 0.02, 0.2], [sx + side * 0.09, 0.32, z0 + 0.28], { c: 0.005, rx: 0.4 });
    pipe(b, black, 0.012, [[sx + side * 0.09, 0.33, z0 + 0.24], [sx + side * 0.08, 0.72, z0 + 0.3]], { radial: 6 });
    cylinder(b, black, 'y', 0.022, 0.09, [sx + side * 0.08, 0.75, z0 + 0.3], { radial: 10 });
  }
  // Gösterge ekranı.
  box(b, black, [0.17, 0.13, 0.03], [x1 - 0.13, 1.02, z0 + 0.12], { c: 0.01, ry: 0.5 });
  box(b, lamp, [0.14, 0.1, 0.006], [x1 - 0.138, 1.02, z0 + 0.138], { c: 0, ry: 0.5 });
}

function buildJoystick(b) {
  b.loft([{ y: 0, rx: 0.036 }, { y: 0.035, rx: 0.016 }], { radial: 14, material: SLOT.black });
  cylinder(b, SLOT.steel, 'y', 0.007, 0.08, [0, 0.06, 0], { radial: 8 });
  b.loft([{ y: 0.085, rx: 0.015 }, { y: 0.095, rx: 0.02 }, { y: 0.15, rx: 0.021 }, { y: 0.185, rx: 0.025 }, { y: 0.2, rx: 0.018 }], { radial: 14, material: SLOT.black });
  cylinder(b, SLOT.tail, 'y', 0.008, 0.012, [0, 0.202, 0.006], { radial: 10 });
}

function buildBoom(b) {
  const { paint, black, steel } = SLOT;
  const line = [[-0.02, 0.0, 0.13], [0.45, 0.2, 0.19], [1.05, 0.5, 0.24], [1.55, 0.7, 0.26], [2.0, 0.71, 0.24], [2.6, 0.52, 0.2], [3.35, 0.24, 0.16], [BOOM.length - 0.05, 0.02, 0.12]];
  b.prism(beamProfile(line), 0, 0.3, { bevel: 0.014, material: paint });
  cylinder(b, black, 'x', 0.13, 0.35, [0, 0, 0], { radial: 20 });
  // Çatal uç: ön kol araya girer.
  for (const side of [-1, 1]) {
    b.prism([[-3.35, 0.36], [-3.95, 0.12], [-4.1, 0.05], [-4.1, -0.07], [-3.95, -0.13], [-3.4, 0.1]], side * 0.165, 0.045, { material: black });
    cylinder(b, steel, 'x', 0.07, 0.03, [side * 0.2, 0, -BOOM.length], { radial: 16 });
    b.prism([[-1.45, 0.9], [-1.6, 1.12], [-1.78, 1.12], [-2.0, 0.9]], side * 0.09, 0.035, { material: black });
    // Kaldırma pistonu pimi.
    cylinder(b, black, 'x', 0.085, 0.05, [side * 0.165, 0.5, -1.75], { radial: 18 });
    // Yağ boruları.
    pipe(b, steel, 0.013, line.slice(1, 7).map(([u, y, h]) => [side * 0.1, y + h + 0.011, -u]), { radial: 6, bend: 0.05, segments: 50 });
  }
  cylinder(b, steel, 'x', 0.045, 0.6, [0, 0.5, -1.75], { radial: 14 });
  cylinder(b, steel, 'x', 0.036, 0.24, [0, 1.05, -1.7], { radial: 14 });
  box(b, SLOT.lamp, [0.13, 0.08, 0.03], [0.18, 0.66, -2.05], { c: 0.008 });
}

function buildArm(b) {
  const { paint, black, steel } = SLOT;
  b.prism(
    [[0.62, 0.26], [0.5, 0.37], [0.1, 0.3], [-0.5, 0.2], [-1.3, 0.13], [-1.95, 0.1], [-2.05, 0.05], [-2.05, -0.08], [-1.3, -0.12], [-0.4, -0.17], [0.05, -0.14], [0.35, 0.02]],
    0,
    0.24,
    { bevel: 0.012, material: paint }
  );
  cylinder(b, black, 'x', 0.11, 0.28, [0, 0, 0], { radial: 20 });
  cylinder(b, black, 'x', 0.09, 0.3, [0, 0, -ARM.length], { radial: 18 });
  for (const side of [-1, 1]) {
    b.prism([[0.42, 0.28], [0.5, 0.42], [0.6, 0.42], [0.66, 0.3], [0.62, 0.24]], side * 0.09, 0.03, { material: black });
    b.prism([[-0.08, 0.24], [-0.18, 0.46], [-0.3, 0.46], [-0.45, 0.2]], side * 0.075, 0.03, { material: black });
    pipe(b, steel, 0.011, [[side * 0.09, 0.212, -0.46], [side * 0.09, 0.138, -1.3], [side * 0.09, 0.12, -1.66]], { radial: 6, bend: 0.05 });
  }
  cylinder(b, steel, 'x', 0.034, 0.24, [0, 0.36, 0.55], { radial: 14 });
  cylinder(b, steel, 'x', 0.03, 0.2, [0, 0.42, -0.25], { radial: 14 });
}

/** İç profili düzgün bir eğriye çevirir. */
function smoothBucketCurve() {
  const curve = new THREE.CatmullRomCurve3(BUCKET_CURVE.map(([u, y]) => vec(0, y, -u)), false, 'centripetal');
  return curve.getSpacedPoints(24);
}

function buildBucket(b) {
  const { paint, black, steel, raw } = SLOT;
  const inner = smoothBucketCurve();
  const outer = inner.map((point, i) => {
    const tangent = inner[Math.min(inner.length - 1, i + 1)].clone().sub(inner[Math.max(0, i - 1)]).normalize();
    return point.clone().addScaledVector(vec(1, 0, 0).cross(tangent), BUCKET.wall);
  });
  const half = BUCKET.width / 2;
  const columns = [-half, half];
  const spread = (points) => points.map((point) => columns.map((x) => vec(x, point.y, point.z)));
  b.grid(spread(outer), { material: paint });
  b.grid(spread(inner), { flip: true, material: raw });
  const last = inner.length - 1;
  for (const [i, j] of [[0, 1], [last, last - 1]]) {
    b.polygon([vec(-half, inner[i].y, inner[i].z), vec(half, inner[i].y, inner[i].z), vec(half, outer[i].y, outer[i].z), vec(-half, outer[i].y, outer[i].z)], { material: raw, facing: inner[i].clone().sub(inner[j]) });
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < last; i++) {
      b.polygon([inner[i], inner[i + 1], outer[i + 1], outer[i]].map((point) => vec(side * half, point.y, point.z)), { material: paint, facing: vec(side, 0, 0) });
    }
  }
  // Yanaklar.
  const outline = outer.map((point) => [point.z, point.y]);
  for (const side of [-1, 1]) {
    b.prism(outline, side * (half + 0.012), 0.03, { bevel: 0.004, material: paint });
    b.prism([[-0.5, -0.3], [-1.17, -0.06], [-1.2, 0.0], [-1.1, 0.08], [-0.45, -0.18]], side * (half + 0.03), 0.02, { bevel: 0.003, material: raw });
  }
  // Aşınma şeritleri.
  for (const x of [-0.3, 0, 0.3]) {
    const strip = [...outer.slice(9, 22), ...outer.slice(9, 22).reverse().map((point) => point.clone().add(vec(0, 0.014, -0.004)))];
    b.prism(strip.map((point) => [point.z, point.y]), x, 0.06, { bevel: 0, material: raw });
  }
  // Kesici ağız ve dişler: eğrinin son doğrultusunda uzanır.
  const tipPoint = inner[last];
  const slope = Math.atan2(tipPoint.y - inner[last - 1].y, inner[last - 1].z - tipPoint.z);
  const lip = at(0, tipPoint.y + 0.012, tipPoint.z).multiply(new THREE.Matrix4().makeRotationX(slope));
  b.chamferedBox(BUCKET.width + 0.05, 0.038, 0.14, 0.008, { material: steel, matrix: lip.clone().multiply(at(0, 0, 0.01)) });
  for (let k = 0; k < 5; k++) {
    const x = -half + 0.08 + (k * (BUCKET.width - 0.16)) / 4;
    b.chamferedBox(0.09, 0.075, 0.12, 0.012, { material: black, matrix: lip.clone().multiply(at(x, 0, -0.06)) });
    b.prism([[-0.1, 0.03], [-0.25, 0.006], [-0.25, -0.006], [-0.1, -0.03]], x, 0.065, { bevel: 0.004, material: steel, matrix: lip });
  }
  // Mafsal kulakları.
  for (const side of [-1, 1]) {
    b.prism([[-0.16, -0.22], [0.0, -0.1], [0.08, -0.04], [0.17, 0.17], [0.17, 0.26], [0.1, 0.3], [0.0, 0.3], [-0.32, 0.42]], side * 0.185, 0.04, { material: black });
    cylinder(b, steel, 'x', 0.06, 0.03, [side * 0.21, 0, 0], { radial: 14 });
  }
  cylinder(b, steel, 'x', 0.04, 0.42, [0, 0, 0], { radial: 14 });
  cylinder(b, steel, 'x', 0.036, 0.42, [0, 0.22, 0.1], { radial: 14 });
}

/** Kepçe toprağının ölçek merkezi: içi doldururken dipten büyür. */
const SOIL_ORIGIN = Object.freeze([0.5, 0.42]);

function buildBucketSoil(b) {
  const inner = smoothBucketCurve();
  const [ou, oy] = SOIL_ORIGIN;
  const half = BUCKET.width / 2 - 0.008;
  const columns = 11;
  const lipA = inner[0];
  const lipB = inner[inner.length - 1];
  const heapSteps = 9;
  const rows = [];
  const place = (y, z) => [y - oy, z + ou];
  const inset = (point) => {
    // Çeliğin içine taşmasın diye merkeze doğru 1 cm çekilir.
    const toward = vec(0, oy - 0.25 - point.y, -ou - point.z).normalize();
    return point.clone().addScaledVector(toward, 0.01);
  };
  for (const point of inner) {
    const [y, z] = place(inset(point).y, inset(point).z);
    rows.push(Array.from({ length: columns }, (_, j) => vec(mix(-half, half, j / (columns - 1)), y, z)));
  }
  const from = inset(lipB);
  const to = inset(lipA);
  for (let i = 1; i <= heapSteps; i++) {
    const t = i / heapSteps;
    rows.push(
      Array.from({ length: columns }, (_, j) => {
        const across = (j / (columns - 1)) * 2 - 1;
        const bulge = Math.sin(t * Math.PI) * (0.2 * (1 - across * across * 0.75) + 0.028 * Math.sin(j * 2.3 + i * 1.7) + 0.02 * Math.sin(j * 4.1 - i * 2.9));
        const [y, z] = place(mix(from.y, to.y, t) - bulge, mix(from.z, to.z, t) - bulge * 0.35);
        return vec(across * half, y, z);
      })
    );
  }
  b.grid(rows, { material: 0 });
  // Yan yüzler: yelpaze, merkez içeride.
  for (const [column, side] of [[0, -1], [columns - 1, 1]]) {
    const centre = vec(side * half, -0.28, 0);
    for (let i = 0; i < rows.length - 1; i++) b.polygon([centre, rows[i][column], rows[i + 1][column]], { material: 0, facing: vec(side, 0, 0) });
  }
}

/** Palet pabuçlarını yola dizer; travel ileri gidilen metredir. */
function layTrackShoes(mesh, travel) {
  const { half, radius, y, shoes } = TRACK;
  const straight = half * 2;
  const arc = Math.PI * radius;
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < shoes; i++) {
    let s = (((i / shoes) * TRACK_LENGTH + travel) % TRACK_LENGTH + TRACK_LENGTH) % TRACK_LENGTH;
    let turn;
    let z;
    if (s < straight) {
      turn = Math.PI;
      z = -half + s;
    } else if ((s -= straight) < arc) {
      turn = Math.PI * (1 - s / arc);
      z = half;
    } else if ((s -= arc) < straight) {
      turn = 0;
      z = half - s;
    } else {
      turn = -Math.PI * ((s - straight) / arc);
      z = -half;
    }
    matrix.makeRotationX(turn);
    matrix.setPosition(0, y + Math.cos(turn) * radius, z + Math.sin(turn) * radius);
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * Paletleri yürütür. Hareketin kendisini fizik motoru yapar.
 * @param {{left?: number, right?: number}} distance bu karede her paletin ileri aldığı metre
 */
export function driveTracks(excavator, { left = 0, right = 0 } = {}) {
  const { parts, tracks } = excavator.userData;
  for (const [side, distance] of [['left', left], ['right', right]]) {
    tracks[side].travel = (tracks[side].travel + distance) % TRACK_LENGTH;
    layTrackShoes(parts[`track_${side}_shoes`], tracks[side].travel);
    for (const wheel of [`sprocket_${side}`, `idler_${side}`]) parts[wheel].rotation.x = (parts[wheel].rotation.x - distance / TRACK.radius) % TAU;
  }
}

/** Kepçedeki toprak: 0'da gizlenir, 1'de tepeleme dolar. */
export function setBucketLoad(excavator, amount) {
  const load = clamp(amount, 0, 1);
  const soil = excavator.userData.parts.bucket_soil_mesh;
  excavator.userData.bucket.load = load;
  soil.visible = load > 0.02;
  const size = Math.max(0.05, Math.sqrt(load));
  soil.scale.set(1, size, size);
}

/** Kumanda kollarını eğer; x sağa, y ileri, -1..1. */
export function setJoysticks(excavator, { leftX = 0, leftY = 0, rightX = 0, rightY = 0 } = {}) {
  const { joystick_left: left, joystick_right: right } = excavator.userData.parts;
  const tilt = 0.32;
  left.rotation.set(-clamp(leftY, -1, 1) * tilt, 0, -clamp(leftX, -1, 1) * tilt);
  right.rotation.set(-clamp(rightY, -1, 1) * tilt, 0, -clamp(rightX, -1, 1) * tilt);
}

/**
 * Paletli ekskavatör: undercarriage -> cabin_body -> boom -> arm -> bucket.
 * Eklemler: swing (sınırsız), boom, arm (küçüldükçe içeri çeker), bucket (küçüldükçe toplar).
 */
export function createExcavator({ color = 0xf2a81d, accent = 0x3a3d42 } = {}) {
  const group = new THREE.Group();
  const parts = {};
  const materials = palette(color, accent);
  const undercarriage = node(group, 'undercarriage');
  parts.undercarriage = undercarriage;
  solid(undercarriage, 'undercarriage_mesh', 'excavator_undercarriage', materials, buildUndercarriage);

  const shoeGeometry = cachedGeometry('vehicle:track_shoe', () => {
    const b = new MeshBuilder();
    b.chamferedBox(TRACK.width, 0.028, 0.162, 0.006, {});
    b.chamferedBox(TRACK.width - 0.02, 0.032, 0.02, 0.004, { matrix: at(0, 0.029, 0.052) });
    b.chamferedBox(TRACK.width - 0.02, 0.02, 0.018, 0.004, { matrix: at(0, 0.023, -0.03) });
    for (const side of [-1, 1]) b.chamferedBox(0.035, 0.04, 0.15, 0.006, { matrix: at(side * 0.075, -0.03, 0) });
    return b.build(getTileMeters('steel_raw'));
  });
  for (const [side, sign] of [['left', -1], ['right', 1]]) {
    const track = node(undercarriage, `track_${side}`, sign * TRACK.x, 0, 0);
    parts[`track_${side}`] = track;
    const frame = solid(track, `track_${side}_frame`, 'excavator_track_frame', materials, buildTrackFrame);
    if (sign < 0) frame.rotation.y = Math.PI;
    const shoes = new THREE.InstancedMesh(shoeGeometry, getMaterial('steel_raw'), TRACK.shoes);
    shoes.name = `track_${side}_shoes`;
    layTrackShoes(shoes, 0);
    track.add(shoes);
    parts[`track_${side}_shoes`] = shoes;
    const sprocket = node(track, `sprocket_${side}`, 0, TRACK.y, TRACK.half);
    solid(sprocket, `sprocket_${side}_mesh`, 'excavator_sprocket', materials, buildSprocket);
    const idler = node(track, `idler_${side}`, 0, TRACK.y, -TRACK.half);
    solid(idler, `idler_${side}_mesh`, 'excavator_idler', materials, buildIdler);
    parts[`sprocket_${side}`] = sprocket;
    parts[`idler_${side}`] = idler;
  }

  const cabin = node(undercarriage, 'cabin_body', 0, SWING_Y, 0);
  parts.cabin_body = cabin;
  solid(cabin, 'cabin_body_mesh', 'excavator_cabin', materials, buildCabin);
  parts.cabin_glass = glazing(cabin, 'cabin_glass', 'excavator_glass', [
    [[0.83, 1.34, 0.012], [-0.68, 1.21, -1.385]],
    [[0.012, 1.2, 0.88], [-1.125, 1.29, -0.9]],
    [[0.012, 1.2, 0.36], [-1.125, 1.29, -0.18]],
    [[0.012, 1.2, 0.88], [-0.235, 1.29, -0.9]],
    [[0.012, 1.2, 0.36], [-0.235, 1.29, -0.18]],
    [[0.83, 1.02, 0.012], [-0.68, 1.38, 0.08]],
  ]);
  const [sx, sy, sz] = EXCAVATOR_SEAT;
  const anchors = {
    driver_seat: createAnchor(cabin, 'driver_seat', EXCAVATOR_SEAT),
    exit_anchor: createAnchor(cabin, 'exit_anchor', [-1.75, -SWING_Y, -0.4]),
  };
  for (const [side, sign] of [['left', -1], ['right', 1]]) {
    const stick = node(cabin, `joystick_${side}`, sx + sign * 0.325, sy + 0.17, sz - 0.27);
    solid(stick, `joystick_${side}_mesh`, 'excavator_joystick', materials, buildJoystick);
    parts[`joystick_${side}`] = stick;
    anchors[`joystick_${side}_grip`] = createAnchor(stick, `joystick_${side}_grip`, [0, 0.14, 0], [HALF_PI, 0, 0]);
  }

  const boom = node(cabin, 'boom', BOOM.x, BOOM.y, BOOM.z);
  parts.boom = boom;
  solid(boom, 'boom_mesh', 'excavator_boom', materials, buildBoom);
  const arm = node(boom, 'arm', 0, 0, -BOOM.length);
  parts.arm = arm;
  solid(arm, 'arm_mesh', 'excavator_arm', materials, buildArm);
  const bucket = node(arm, 'bucket', 0, 0, -ARM.length);
  parts.bucket = bucket;
  solid(bucket, 'bucket_mesh', 'excavator_bucket', materials, buildBucket);
  const soilGeometry = cachedGeometry('vehicle:bucket_soil', () => {
    const b = new MeshBuilder();
    buildBucketSoil(b);
    return b.build(getTileMeters('soil'));
  });
  const soil = new THREE.Mesh(soilGeometry, getMaterial('soil'));
  soil.name = 'bucket_soil_mesh';
  soil.position.set(0, SOIL_ORIGIN[1], -SOIL_ORIGIN[0]);
  bucket.add(soil);
  parts.bucket_soil_mesh = soil;

  anchors.bucket_teeth = createAnchor(bucket, 'bucket_teeth', [0, -0.16, -1.4]);
  anchors.bucket_center = createAnchor(bucket, 'bucket_center', [0, 0.05, -0.6]);
  anchors.bucket_dump_point = createAnchor(bucket, 'bucket_dump_point', [0, -0.15, -1.2]);

  const joints = {
    swing: { part: 'cabin_body', axis: 'y', min: -Infinity, max: Infinity, value: 0 },
    boom: { part: 'boom', axis: 'x', min: -0.75, max: 1.05, value: 0.4 },
    arm: { part: 'arm', axis: 'x', min: -2.3, max: -0.55, value: -1.75 },
    bucket: { part: 'bucket', axis: 'x', min: -2.4, max: 0.45, value: -1.2 },
  };
  const linkage = createLinkage({
    parent: arm,
    child: bucket,
    name: 'bucket',
    rockerPivot: [-ARM.length + 0.35, 0.03],
    rockerLength: 0.5,
    linkLength: 0.6,
    childPin: [0.1, 0.22],
    rockerX: 0.142,
    linkX: 0.225,
    size: 0.09,
  });
  parts.bucket_rocker = linkage.rocker;
  parts.bucket_link = linkage.link;
  const hydraulics = [-1, 1].map((side) =>
    createHydraulic({
      parent: cabin,
      name: side < 0 ? 'boom_cylinder_left' : 'boom_cylinder_right',
      base: vec(BOOM.x + side * 0.25, 0.12, -1.35),
      tip: () => pointIn(cabin, boom, vec(side * 0.25, 0.5, -1.75)),
      radius: 0.055,
      sample: sweepJoint(parts, joints.boom),
    })
  );
  hydraulics.push(
    createHydraulic({
      parent: boom,
      name: 'arm_cylinder',
      base: vec(0, 1.05, -1.7),
      tip: () => pointIn(boom, arm, vec(0, 0.36, 0.55)),
      radius: 0.058,
      sample: sweepJoint(parts, joints.arm),
    }),
    createHydraulic({
      parent: arm,
      name: 'bucket_cylinder',
      base: vec(0, 0.42, -0.25),
      tip: linkage.tip,
      radius: 0.048,
      sample: sweepJoint(parts, joints.bucket, linkage),
    })
  );

  const trackColliders = [-1, 1].flatMap((side) => [
    { ...cuboidCollider([TRACK.width / 2, TRACK.y, TRACK.half], [side * TRACK.x, TRACK.y, 0]), name: 'track', density: 1500 },
    { ...cylinderCollider(TRACK.y, TRACK.width / 2, [side * TRACK.x, TRACK.y, TRACK.half], [0, 0, HALF_PI]), name: 'track_rear', density: 1500 },
    { ...cylinderCollider(TRACK.y, TRACK.width / 2, [side * TRACK.x, TRACK.y, -TRACK.half], [0, 0, HALF_PI]), name: 'track_front', density: 1500 },
  ]);
  const halfBucket = BUCKET.width / 2;
  const cheek = (side) =>
    [
      [[0.44, 0.0], [0.32, 0.42]],
      [[0.88, 0.06], [0.2, 0.2]],
    ].map(([[u, y], [hz, hy]]) => ({ ...cuboidCollider([0.015, hy, hz], [side * (halfBucket + 0.012), y, -u]), name: 'bucket_cheek' }));
  finalizeVehicle(group, {
    assetId: 'excavator',
    chassisMass: 6200,
    physics: { hardness: 9.5, friction: 0.95 },
    colliders: [...trackColliders, { ...cuboidCollider([0.68, 0.17, 0.6], [0, 0.7, 0]), name: 'car_body', density: 2600 }],
    partBodies: {
      cabin_body: {
        mass: 6900,
        colliders: [
          { ...cuboidCollider([1.14, 0.08, 1.37], [0, 0.12, 0.03]), name: 'deck' },
          { ...cuboidCollider([1.12, 0.44, 0.44], [0, 0.52, 1.32]), name: 'counterweight' },
          { ...cuboidCollider([1.1, 0.45, 0.46], [0, 0.65, 0.42]), name: 'engine' },
          { ...cuboidCollider([0.48, 0.9, 0.8], [-0.68, 1.1, -0.65]), name: 'cab' },
          { ...cuboidCollider([0.3, 0.33, 0.43], [0.82, 0.53, -0.28]), name: 'tank' },
        ],
      },
      boom: {
        mass: 980,
        colliders: [
          { ...beamCollider(0, [0, 0], [-1.6, 0.7], 0.3, 0.42), name: 'boom_lower' },
          { ...beamCollider(0, [-1.6, 0.72], [-2.1, 0.7], 0.3, 0.5), name: 'boom_bend' },
          { ...beamCollider(0, [-2.1, 0.68], [-4.05, 0.0], 0.3, 0.34), name: 'boom_upper' },
        ],
      },
      arm: { mass: 460, colliders: [{ ...beamCollider(0, [0.6, 0.18], [-0.4, 0.03], 0.24, 0.36), name: 'arm_upper' }, { ...beamCollider(0, [-0.4, 0.02], [-2.1, 0.0], 0.24, 0.26), name: 'arm_lower' }] },
      bucket: {
        mass: 390,
        colliders: [
          ...profileColliders('bucket_shell', [0, 1, 2, 3, 5, 6, 8].map((k) => [-BUCKET_CURVE[k][0], BUCKET_CURVE[k][1]]), halfBucket, vec(0, -0.05, -0.6), 0.05),
          ...cheek(-1),
          ...cheek(1),
          { ...cuboidCollider([halfBucket, 0.03, 0.12], [0, -0.09, -1.31], [-0.72, 0, 0]), name: 'bucket_teeth' },
        ],
      },
    },
    anchors,
    parts,
    joints,
    linkages: [linkage],
    hydraulics,
    tracks: { gauge: TRACK.x * 2, left: { travel: 0 }, right: { travel: 0 } },
    bucket: { capacity: 0.4, load: 0, soilDensity: 1500, width: BUCKET.width },
    refresh() {
      linkage.update();
      hydraulics.forEach((hydraulic) => hydraulic.update());
    },
  });
  setVehicleJoints(group, { boom: 0.4, arm: -1.75, bucket: -1.2 });
  setBucketLoad(group, 0);
  return group;
}
