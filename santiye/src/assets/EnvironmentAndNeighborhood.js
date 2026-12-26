/**
 * EnvironmentAndNeighborhood.js
 * ---------------------------------------------------------------------------
 * Şantiyenin çevresi: ağaçlar, komşu evler, malzeme yığınları, sokak parçaları.
 *
 *   createTree('pine' | 'oak' | 'poplar')        hitTree, updateTree
 *   createTwoStoryHouse()  createSingleStoryHouse()
 *   createWoodenPallet()   createMaterialStack({ kind })   setStackCount
 *   createSiteFence()      createTrafficCone()
 *   createUtilityPole()    setStreetLamp, createPowerLine, updatePowerLine
 *   createRoadModule({ kind })   createSidewalkModule({ kind })
 *   createNeighborhood()   hepsini 24 x 21 m arsanın çevresine dizer
 *
 * YÖN VE ORİJİN
 *  - Orijin zeminde. Evin ön cephesi -Z'ye bakar. Yol, kaldırım ve çit X boyunca uzanır;
 *    kaldırımın bordürü -Z kenarındadır.
 *  - Ağaç ve direğin orijini gövdenin tabanıdır: devrilirken bu noktadan döner.
 *
 * YIKILMA
 *  - Ağaç, direk ve evler bodyType 'fixed' başlar. Çarpma enerjisi breakThreshold'u aşınca
 *    ağaç ve direğin gövdesini 'dynamic' yapın (AssetPhysics.release); kütleleri hazırdır.
 *    Eşiğin altındaki darbede hitTree ağacı sallar.
 */

import * as THREE from 'three';
import {
  MATERIAL_SIZES,
  MATERIAL_SPECS,
  MeshBuilder,
  ballCollider,
  cachedGeometry,
  createAnchor,
  cuboidCollider,
  cylinderCollider,
  finalizeAsset,
} from './BuildingMaterials.js';
import { createRandom, getMaterial, getPaintMaterial, getTileMeters, getTintedMaterial } from './ProceduralTextures.js';

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const UP = vec(0, 1, 0);

/* ========================================================================== */
/* 1. MATERYAL PALETİ VE GEOMETRİ YARDIMCILARI                                 */
/* ========================================================================== */

const SLOT = Object.freeze({
  wall: 0,
  trim: 1,
  brick: 2,
  roof: 3,
  wood: 4,
  concrete: 5,
  steel: 6,
  black: 7,
  paint: 8,
  accent: 9,
  glass: 10,
  room: 11,
  curtain: 12,
  grass: 13,
  asphalt: 14,
  marking: 15,
  bark: 16,
  foliage: 17,
  soil: 18,
  hazard: 19,
  lamp: 20,
  terracotta: 21,
});

const PLAIN = [1, 1];
const SLOT_TEXTURES = {
  [SLOT.wall]: 'stucco',
  [SLOT.trim]: 'stucco',
  [SLOT.brick]: 'brick_wall',
  [SLOT.roof]: 'roof_tiles',
  [SLOT.wood]: 'wood_grain',
  [SLOT.concrete]: 'concrete_dry',
  [SLOT.steel]: 'steel_brushed',
  [SLOT.grass]: 'grass',
  [SLOT.asphalt]: 'asphalt',
  [SLOT.bark]: 'bark',
  [SLOT.soil]: 'soil',
  [SLOT.hazard]: 'hazard_stripes',
};
const slotTiles = () => Array.from({ length: 22 }, (_, slot) => (SLOT_TEXTURES[slot] ? getTileMeters(SLOT_TEXTURES[slot]) : PLAIN));

const ownMaterials = new Map();
function ownMaterial(name, parameters) {
  if (!ownMaterials.has(name)) ownMaterials.set(name, new THREE.MeshStandardMaterial({ name, ...parameters }));
  return ownMaterials.get(name);
}
const foliageMaterial = () => ownMaterial('foliage', { vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
const lampMaterial = (on) =>
  on
    ? ownMaterial('street_lamp_on', { color: 0xfff4d6, emissive: 0xffd48a, emissiveIntensity: 2.4, roughness: 0.4 })
    : ownMaterial('street_lamp_off', { color: 0xdfe3e2, roughness: 0.35 });

const palettes = new Map();
/** Renkler materyali değiştirir, geometri paylaşılmaya devam eder. */
function palette({ wall = 0xf1e6cf, trim = 0xf7f4ec, paint = 0xd8d9d6, accent = 0x6b3d22, roof = 0xffffff, wood = 0xffffff, soil = 0xffffff, curtain = 0xe9e2d2 } = {}) {
  const key = [wall, trim, paint, accent, roof, wood, soil, curtain].join(':');
  if (!palettes.has(key)) {
    palettes.set(key, [
      getTintedMaterial('stucco', wall),
      getTintedMaterial('stucco', trim),
      getMaterial('brick_wall'),
      getTintedMaterial('roof_tiles', roof),
      getTintedMaterial('wood_grain', wood),
      getMaterial('concrete_dry'),
      getMaterial('steel_brushed'),
      getMaterial('black_plastic'),
      getPaintMaterial(paint, { roughness: 0.55, metalness: 0 }),
      getPaintMaterial(accent, { roughness: 0.5, metalness: 0 }),
      getMaterial('glass'),
      ownMaterial('room_interior', { color: 0x2a2c30, roughness: 1 }),
      getPaintMaterial(curtain, { roughness: 1, metalness: 0 }),
      getMaterial('grass'),
      getMaterial('asphalt'),
      ownMaterial('road_marking', { color: 0xe9e8e0, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      getMaterial('bark'),
      foliageMaterial(),
      getTintedMaterial('soil', soil),
      getMaterial('hazard_stripes'),
      lampMaterial(false),
      getPaintMaterial(0xa9472c, { roughness: 0.85, metalness: 0 }),
    ]);
  }
  return palettes.get(key);
}

/**
 * Kiremit sıraları her eğimde saçaktan mahyaya doğru dizilsin diye çatı
 * grubunun UV'sini eğim doğrultusunda yeniden yazar.
 */
function alignRoofUV(geometry) {
  const group = geometry.groups.find((entry) => entry.materialIndex === SLOT.roof);
  if (!group) return geometry;
  const [tu, tv] = getTileMeters('roof_tiles');
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const [a, b, c] = [vec(0, 0, 0), vec(0, 0, 0), vec(0, 0, 0)];
  for (let i = group.start; i < group.start + group.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const across = UP.clone().cross(normal);
    if (across.lengthSq() < 1e-6) continue;
    across.normalize();
    const slope = normal.clone().cross(across);
    [a, b, c].forEach((point, k) => uv.setXY(i + k, point.dot(across) / tu, point.dot(slope) / tv));
  }
  return geometry;
}

/** Geometriyi anahtarla önbellekten alır ve paletli mesh olarak ekler. */
function solid(parent, name, key, materials, build, shading = false) {
  const geometry = cachedGeometry(`environment:${key}`, () => {
    const builder = new MeshBuilder({ shading });
    build(builder);
    const result = builder.build(slotTiles());
    if (result.groups.length === 0) result.addGroup(0, result.getAttribute('position').count, 0);
    return alignRoofUV(result);
  });
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.name = name;
  parent.add(mesh);
  return mesh;
}

/** Yere serili yüzeyler gölge alır ama düşürmez; gölge geçişinde boşuna çizilmezler. */
function layFlat(group, ...meshes) {
  meshes.forEach((mesh) => {
    mesh.castShadow = false;
  });
  return group;
}

function node(parent, name, x = 0, y = 0, z = 0) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

function box(b, slot, [w, h, d], [x, y, z], { c = 0.01, rx = 0, ry = 0, rz = 0, matrix = null, omit = [] } = {}) {
  const place = at(x, y, z);
  if (rx || ry || rz) place.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  b.chamferedBox(w, h, d, c, { material: slot, matrix: matrix ? matrix.clone().multiply(place) : place, omit });
}

const AXIS = { x: new THREE.Matrix4().makeRotationZ(-HALF_PI), y: new THREE.Matrix4(), z: new THREE.Matrix4().makeRotationX(HALF_PI) };

function cylinder(b, slot, axis, radius, length, [x, y, z], { radial = 14, c = Math.min(radius, length) * 0.1, matrix = null, faceted = false } = {}) {
  const h = length / 2;
  const place = at(x, y, z).multiply(AXIS[axis]);
  b.loft(
    [{ y: -h, rx: radius - c }, { y: -h + c, rx: radius, crease: true }, { y: h - c, rx: radius, crease: true }, { y: h, rx: radius - c }],
    { radial, faceted, material: slot, matrix: matrix ? matrix.clone().multiply(place) : place }
  );
}

function pipe(b, slot, radius, points, options = {}) {
  b.tube(points.map(([x, y, z]) => vec(x, y, z)), radius, { material: slot, radial: 7, ...options });
}

/** İki nokta arasında incelen dal ya da direk. */
function limb(b, slot, from, to, r0, r1, radial = 8) {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const rotation = new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize());
  const matrix = new THREE.Matrix4().compose(from, rotation, vec(1, 1, 1));
  b.loft([{ y: 0, rx: r0 }, { y: length * 0.5, rx: mix(r0, r1, 0.6) }, { y: length, rx: r1 }], { radial, material: slot, matrix });
}

const environmentPhysics = (mass, hardness, breakThreshold, extra = {}) => ({
  bodyType: 'fixed',
  mass,
  hardness,
  breakThreshold,
  friction: 0.8,
  restitution: 0.05,
  ...extra,
});

/* ========================================================================== */
/* 2. AĞAÇLAR                                                                  */
/* ========================================================================== */

const TREE_VARIANTS = 3;

/** Yön başına yumuşak gürültü: ortak köşeler aynı değeri alır, yüzey yırtılmaz. */
function directionNoise(random) {
  const waves = Array.from({ length: 6 }, () => [vec(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(2 + random() * 5), random() * TAU]);
  return (direction) => waves.reduce((sum, [wave, phase]) => sum + Math.sin(direction.dot(wave) + phase), 0) / waves.length;
}

/** Yaprak rengi: üst yüzler açık ve sıcak, alt yüzler koyu. */
function leafColor(random, [dark, light], lift) {
  const color = new THREE.Color(dark).lerp(new THREE.Color(light), clamp(0.45 + lift * 0.45 + (random() - 0.5) * 0.28, 0, 1));
  return color;
}

/**
 * Yaprak kümesi: iki ölçekli girintili gövde ve üstüne yatan yaprak demetleri.
 * stretch, dikey uzun taçlarda girintilerin boyuna uzamasını önler. floor, kümenin inebileceği en alt kottur.
 */
function foliageBlob(b, random, centre, [rx, ry, rz], colors, { detail = 4, rough = 0.2, tufts = 90, leaf = 0.17, stretch = 1, floor = -Infinity } = {}) {
  const broad = directionNoise(random);
  const fine = directionNoise(random);
  const source = new THREE.IcosahedronGeometry(1, detail);
  const position = source.getAttribute('position');
  const surface = (direction) => {
    const sample = vec(direction.x, direction.y * stretch, direction.z);
    const swell = 1 + broad(sample) * rough + fine(sample.multiplyScalar(2.6)) * rough * 0.75;
    const point = vec(direction.x * rx * swell, direction.y * ry * swell, direction.z * rz * swell).add(centre);
    point.y = Math.max(point.y, floor);
    return point;
  };
  for (let i = 0; i < position.count; i += 3) {
    const points = [0, 1, 2].map((k) => surface(vec(0, 0, 0).fromBufferAttribute(position, i + k).normalize()));
    const lift = points[0].clone().add(points[1]).add(points[2]).divideScalar(3).sub(centre).y / ry;
    b.polygon(points, { material: SLOT.foliage, awayFrom: centre, shade: leafColor(random, colors, lift) });
  }
  source.dispose();
  for (let k = 0; k < tufts; k++) {
    const direction = vec(random() - 0.5, random() - 0.45, random() - 0.5).normalize();
    const root = surface(direction);
    if (root.y < floor + leaf) continue;
    const outward = vec(direction.x / rx, direction.y / ry, direction.z / rz).normalize();
    // Uç, yüzey boyunca aşağı-dışa bakar; yaprak yüzeye yatık durur.
    const along = vec(random() - 0.5, -0.35 - random() * 0.4, random() - 0.5).projectOnPlane(outward).normalize();
    const side = outward.clone().cross(along);
    const size = leaf * (0.65 + random() * 0.7);
    const base = root.clone().addScaledVector(outward, size * 0.12);
    const tip = base.clone().addScaledVector(along, size * 1.5).addScaledVector(outward, size * 0.45);
    const middle = base.clone().addScaledVector(along, size * 0.6).addScaledVector(outward, size * 0.42);
    const shade = leafColor(random, colors, direction.y * 0.8 + 0.25);
    for (const edge of [-1, 1]) {
      const wing = base.clone().addScaledVector(along, size * 0.55).addScaledVector(side, edge * size * 0.62).addScaledVector(outward, size * 0.08);
      b.polygon([base, wing, tip, middle], { material: SLOT.foliage, facing: outward, shade });
    }
  }
}

/** Kök boğazı geniş, hafif eğri gövde. */
function buildTrunk(b, random, { height, base, top, lean = 0.12, radial = 12 }) {
  const phase = random() * TAU;
  const steps = 7;
  const sections = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const flare = 1 + 0.7 * Math.exp(-t * 18);
    const bend = lean * t * t;
    sections.push({ y: t * height, rx: mix(base, top, t ** 0.8) * flare, cx: Math.cos(phase) * bend, cz: Math.sin(phase) * bend });
  }
  sections.splice(1, 0, { y: height * 0.035, rx: base * 1.28 });
  b.loft(sections, { radial, material: SLOT.bark });
  const point = (t) => vec(Math.cos(phase) * lean * t * t, t * height, Math.sin(phase) * lean * t * t);
  for (let k = 0; k < 5; k++) {
    const angle = phase + (k / 5) * TAU + random() * 0.5;
    limb(b, SLOT.bark, vec(Math.cos(angle) * base * 0.7, base * 0.7, Math.sin(angle) * base * 0.7), vec(Math.cos(angle) * base * 2.3, -0.03, Math.sin(angle) * base * 2.3), base * 0.42, base * 0.1, 7);
  }
  return point;
}

const PINE = [0x173d2a, 0x4f8a4a];
const OAK = [0x274f1d, 0x86ad3f];
const POPLAR = [0x3a6426, 0xa9c353];

function buildPineCrown(b, random) {
  const tiers = 9;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y = mix(1.35, 7.35, t);
    const radius = mix(1.95, 0.42, t ** 0.9);
    const rise = mix(1.35, 1.15, t);
    const points = 13;
    const turn = random() * TAU;
    const centre = vec(0, y + rise * 0.4, 0);
    const rim = [];
    const middle = [];
    for (let k = 0; k < points * 2; k++) {
      const angle = turn + (k / (points * 2)) * TAU;
      const long = k % 2 === 0;
      const r = radius * (long ? 0.94 + random() * 0.18 : 0.66 + random() * 0.08);
      rim.push(vec(Math.cos(angle) * r, y - (long ? 0.16 + random() * 0.14 : 0.0), Math.sin(angle) * r));
      const m = radius * (long ? 0.5 : 0.44);
      middle.push(vec(Math.cos(angle) * m, y + rise * 0.42, Math.sin(angle) * m));
    }
    const apex = vec(0, y + rise, 0);
    const core = vec(0, y + rise * 0.24, 0);
    for (let k = 0; k < rim.length; k++) {
      const n = (k + 1) % rim.length;
      const tone = leafColor(random, PINE, mix(-0.3, 0.7, t));
      const options = { material: SLOT.foliage, awayFrom: centre };
      b.polygon([rim[k], rim[n], middle[n]], { ...options, shade: tone });
      b.polygon([rim[k], middle[n], middle[k]], { ...options, shade: tone });
      b.polygon([middle[k], middle[n], apex], { ...options, shade: leafColor(random, PINE, mix(-0.1, 0.9, t)) });
      b.polygon([rim[k], rim[n], core], { material: SLOT.foliage, facing: vec(0, -1, 0), shade: leafColor(random, PINE, -1.1) });
    }
  }
}

const TREES = {
  pine: {
    height: 8.5,
    mass: 640,
    breakThreshold: 26000,
    trunk: { height: 7.6, base: 0.2, top: 0.05, lean: 0.03 },
    crownY: 1.2,
    build: buildPineCrown,
    colliders: [
      { ...cylinderCollider(0.2, 0.8, [0, 0.8, 0]), name: 'trunk', density: 700 },
      { ...cylinderCollider(1.45, 0.9, [0, 2.3, 0]), name: 'crown', density: 22 },
      { ...cylinderCollider(1.0, 1.1, [0, 4.3, 0]), name: 'crown', density: 32 },
      { ...cylinderCollider(0.5, 1.4, [0, 6.8, 0]), name: 'crown', density: 40 },
    ],
  },
  oak: {
    height: 7.4,
    mass: 1500,
    breakThreshold: 62000,
    trunk: { height: 3.3, base: 0.34, top: 0.22, lean: 0.14 },
    crownY: 2.4,
    build(b, random) {
      foliageBlob(b, random, vec(0, 5.2, 0), [2.0, 1.75, 2.0], OAK, { detail: 6, tufts: 200, leaf: 0.2 });
      for (let k = 0; k < 6; k++) {
        const angle = (k / 6) * TAU + random() * 0.5;
        const r = 1.55 + random() * 0.4;
        const size = 1.0 + random() * 0.35;
        foliageBlob(b, random, vec(Math.cos(angle) * r, 3.9 + random() * 0.8, Math.sin(angle) * r), [size * 1.15, size * 0.85, size * 1.15], OAK, { tufts: 85, leaf: 0.19 });
      }
      for (let k = 0; k < 3; k++) {
        const angle = (k / 3) * TAU + random();
        foliageBlob(b, random, vec(Math.cos(angle) * 0.9, 6.1 + random() * 0.35, Math.sin(angle) * 0.9), [1.05, 0.85, 1.05], OAK, { tufts: 60, leaf: 0.19 });
      }
    },
    branches(b, random, point) {
      for (let k = 0; k < 6; k++) {
        const angle = (k / 6) * TAU + random() * 0.6;
        const from = point(0.72 + random() * 0.25);
        const to = vec(Math.cos(angle) * 1.6, 4.1 + random() * 0.6, Math.sin(angle) * 1.6);
        limb(b, SLOT.bark, from, to, 0.13, 0.05);
      }
      limb(b, SLOT.bark, point(0.98), vec(0.1, 5.4, 0), 0.21, 0.07);
    },
    colliders: [
      { ...cylinderCollider(0.32, 1.45, [0, 1.45, 0]), name: 'trunk', density: 760 },
      { ...ballCollider(1.9, [0, 5.4, 0]), name: 'crown', density: 20 },
    ],
  },
  poplar: {
    height: 12,
    mass: 820,
    breakThreshold: 21000,
    trunk: { height: 9.5, base: 0.21, top: 0.05, lean: 0.08 },
    crownY: 1.7,
    build(b, random) {
      foliageBlob(b, random, vec(0, 6.8, 0), [0.98, 4.9, 0.98], POPLAR, { detail: 9, tufts: 330, rough: 0.26, leaf: 0.17, stretch: 5 });
      for (let k = 0; k < 7; k++) {
        const angle = k * 2.4 + random();
        const t = k / 6;
        const width = mix(0.62, 0.34, t);
        foliageBlob(b, random, vec(Math.cos(angle) * 0.36 * (1 - t * 0.5), mix(3.2, 9.6, t), Math.sin(angle) * 0.36 * (1 - t * 0.5)), [width, 1.3, width], POPLAR, { detail: 3, tufts: 30, leaf: 0.16 });
      }
    },
    branches(b, random, point) {
      for (let k = 0; k < 7; k++) {
        const angle = k * 2.4;
        const t = 0.2 + k * 0.08;
        limb(b, SLOT.bark, point(t), point(t + 0.13).add(vec(Math.cos(angle) * 0.5, 0, Math.sin(angle) * 0.5)), 0.05, 0.02, 6);
      }
    },
    colliders: [
      { ...cylinderCollider(0.2, 1.0, [0, 1.0, 0]), name: 'trunk', density: 700 },
      { ...cylinderCollider(0.85, 2.6, [0, 4.6, 0]), name: 'crown', density: 28 },
      { ...cylinderCollider(0.62, 2.2, [0, 9.4, 0]), name: 'crown', density: 28 },
    ],
  },
};

export const TREE_KINDS = Object.freeze(Object.keys(TREES));

/** Taban pivotlu ağaç. Aynı türden üç biçim vardır; seed seçer. */
export function createTree(kind = 'pine', { seed = 0 } = {}) {
  const spec = TREES[kind];
  if (!spec) throw new Error(`createTree: bilinmeyen tür "${kind}". Geçerli: ${TREE_KINDS.join(', ')}`);
  const variant = Math.abs(Math.floor(seed)) % TREE_VARIANTS;
  const group = new THREE.Group();
  const materials = palette();
  const pivot = node(group, 'sway_pivot');
  const trunk = solid(pivot, 'trunk', `tree_${kind}_trunk:${variant}`, materials, (b) => {
    const random = createRandom(910 + variant * 31);
    const point = buildTrunk(b, random, spec.trunk);
    if (spec.branches) spec.branches(b, random, point);
  });
  const crownPivot = node(pivot, 'crown_pivot', 0, spec.crownY, 0);
  const crown = solid(crownPivot, 'crown', `tree_${kind}_crown:${variant}`, materials, (b) => spec.build(b, createRandom(470 + variant * 53)), true);
  crown.position.y = -spec.crownY;
  group.rotation.y = ((Math.abs(Math.floor(seed)) * 2.399) % TAU) - Math.PI;
  return finalizeAsset(group, {
    assetId: `tree_${kind}`,
    category: 'environment',
    physics: environmentPhysics(spec.mass, 3.2, spec.breakThreshold),
    colliders: spec.colliders,
    anchors: { base_pivot: createAnchor(group, 'base_pivot'), crown_center: createAnchor(crownPivot, 'crown_center', [0, spec.height * 0.55 - spec.crownY, 0]) },
    parts: { trunk, crown, sway_pivot: pivot, crown_pivot: crownPivot },
    height: spec.height,
    toppleable: true,
    sway: { x: 0, z: 0, vx: 0, vz: 0, time: variant * 1.7 },
  });
}

/**
 * Ağacı darbeyle sallar.
 * @param {THREE.Vector3} direction darbenin dünya yönü
 * @param {number} strength 0..1; örn. darbe enerjisi / breakThreshold
 */
export function hitTree(tree, direction, strength) {
  const local = direction.clone().transformDirection(tree.matrixWorld.clone().invert());
  const push = clamp(strength, 0, 1) * 1.1;
  tree.userData.sway.vx += local.z * push;
  tree.userData.sway.vz -= local.x * push;
}

/** Rüzgâr ve darbe sallanmasını ilerletir. wind: 0..1. Devrilmiş ağaçta çağırmayın. */
export function updateTree(tree, deltaSeconds, wind = 0.25) {
  const { sway, parts } = tree.userData;
  const steps = Math.max(1, Math.ceil(deltaSeconds / 0.02));
  const dt = deltaSeconds / steps;
  for (let i = 0; i < steps; i++) {
    sway.vx += (-34 * sway.x - 1.9 * sway.vx) * dt;
    sway.vz += (-34 * sway.z - 1.9 * sway.vz) * dt;
    sway.x += sway.vx * dt;
    sway.z += sway.vz * dt;
  }
  sway.time += deltaSeconds;
  const breeze = Math.sin(sway.time * 1.1) * 0.6 + Math.sin(sway.time * 2.3 + 1) * 0.4;
  parts.sway_pivot.rotation.set(sway.x + breeze * wind * 0.012, 0, sway.z + breeze * wind * 0.018);
  parts.crown_pivot.rotation.set(sway.x * 0.9, 0, sway.z * 0.9 + Math.sin(sway.time * 1.7) * wind * 0.022);
}

/* ========================================================================== */
/* 3. EV PARÇALARI                                                             */
/* ========================================================================== */

const OUT = vec(0, 0, 1);

/**
 * Duvar düzlemi: yerel X duvar boyunca (dışarıdan bakınca sağa), Y yukarı, Z dışarı.
 * side: 'front' (-Z), 'back' (+Z), 'left' (-X), 'right' (+X).
 */
function wallMatrix(side, width, depth, y) {
  const setup = {
    front: [Math.PI, width / 2, -depth / 2],
    back: [0, -width / 2, depth / 2],
    right: [HALF_PI, width / 2, depth / 2],
    left: [-HALF_PI, -width / 2, -depth / 2],
  }[side];
  return at(setup[1], y, setup[2]).multiply(new THREE.Matrix4().makeRotationY(setup[0]));
}

const REVEAL = 0.14;

/** Pencere ve kapı boşlukları gerçekten açılmış cephe. */
function facade(b, matrix, width, height, openings, slot) {
  const xs = [...new Set([0, width, ...openings.flatMap(({ x, w }) => [x, x + w])])].sort((p, q) => p - q);
  const ys = [...new Set([0, height, ...openings.flatMap(({ y, h }) => [y, y + h])])].sort((p, q) => p - q);
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cy = (ys[j] + ys[j + 1]) / 2;
      if (openings.some(({ x, y, w, h }) => cx > x && cx < x + w && cy > y && cy < y + h)) continue;
      b.polygon([vec(xs[i], ys[j], 0), vec(xs[i + 1], ys[j], 0), vec(xs[i + 1], ys[j + 1], 0), vec(xs[i], ys[j + 1], 0)], { material: slot, facing: OUT, matrix });
    }
  }
  for (const opening of openings) {
    const { x, y, w, h } = opening;
    tunnel(b, matrix, SLOT.trim, x, y, w, h, 0, -REVEAL);
    if (opening.kind === 'door') buildDoor(b, matrix, opening);
    else buildWindow(b, matrix, opening);
  }
}

/** Boşluğun dört yan yüzü, içe bakar. */
function tunnel(b, matrix, slot, x, y, w, h, near, far) {
  const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const centre = vec(x + w / 2, y + h / 2, 0);
  for (let k = 0; k < 4; k++) {
    const [ax, ay] = corners[k];
    const [bx, by] = corners[(k + 1) % 4];
    const facing = centre.clone().sub(vec((ax + bx) / 2, (ay + by) / 2, 0));
    b.polygon([vec(ax, ay, near), vec(bx, by, near), vec(bx, by, far), vec(ax, ay, far)], { material: slot, facing, matrix });
  }
}

/** Doğrama, cam, perde ve arkasında karanlık oda. french: balkon kapısı (denizliksiz). */
function buildWindow(b, matrix, { x, y, w, h, french = false, shutters = false }) {
  const bar = 0.055;
  const z = -REVEAL + 0.03;
  const local = (size, position, slot = SLOT.paint, options = {}) => box(b, slot, size, position, { c: 0.006, matrix, ...options });
  for (const px of [x + bar / 2, x + w / 2, x + w - bar / 2]) local([bar, h, 0.06], [px, y + h / 2, z]);
  for (const py of [y + bar / 2, y + h - bar / 2]) local([w, bar, 0.062], [x + w / 2, py, z]);
  if (h > 1.1) local([w, 0.035, 0.05], [x + w / 2, y + h * (french ? 0.36 : 0.7), z]);
  b.polygon([vec(x, y, z), vec(x + w, y, z), vec(x + w, y + h, z), vec(x, y + h, z)], { material: SLOT.glass, facing: OUT, matrix });
  const back = -REVEAL - 0.45;
  tunnel(b, matrix, SLOT.room, x, y, w, h, -REVEAL, back);
  b.polygon([vec(x, y, back), vec(x + w, y, back), vec(x + w, y + h, back), vec(x, y + h, back)], { material: SLOT.room, facing: OUT, matrix });
  for (const side of [0, 1]) {
    const columns = 12;
    const span = w * 0.3;
    const start = side ? x + w - span : x;
    const row = (py) => Array.from({ length: columns + 1 }, (_, k) => vec(start + (k / columns) * span, py, -REVEAL - 0.09 + Math.sin(k * 2.1) * 0.022));
    b.grid([row(y + 0.01), row(y + h - 0.01)], { material: SLOT.curtain, matrix });
  }
  if (!french) {
    local([w + 0.16, 0.05, 0.24], [x + w / 2, y - 0.025, 0.0], SLOT.concrete);
    local([w + 0.2, 0.12, 0.05], [x + w / 2, y + h + 0.07, 0.015], SLOT.trim);
  }
  for (const side of [-1, 1]) if (!french) local([0.1, h + 0.02, 0.045], [x + w / 2 + side * (w / 2 + 0.05), y + h / 2, 0.012], SLOT.trim);
  if (shutters) {
    const sw = w * 0.46;
    for (const side of [-1, 1]) {
      const cx = x + w / 2 + side * (w / 2 + 0.12 + sw / 2);
      for (const edge of [-1, 1]) {
        local([0.06, h + 0.06, 0.04], [cx + edge * (sw / 2 - 0.03), y + h / 2, 0.05], SLOT.accent);
        local([sw, 0.07, 0.04], [cx, y + h / 2 + edge * (h / 2 - 0.005), 0.05], SLOT.accent);
      }
      const slats = Math.round(h / 0.085);
      for (let k = 1; k < slats; k++) local([sw - 0.1, 0.07, 0.012], [cx, y + (k / slats) * h, 0.046], SLOT.accent, { c: 0, rx: -0.55 });
    }
  }
}

function buildDoor(b, matrix, { x, y, w, h }) {
  const local = (size, position, slot, options = {}) => box(b, slot, size, position, { c: 0.008, matrix, ...options });
  const z = -REVEAL + 0.02;
  const leaf = h - 0.42;
  for (const side of [-1, 1]) local([0.08, h, 0.12], [x + w / 2 + side * (w / 2 - 0.04), y + h / 2, z], SLOT.paint);
  local([w, 0.07, 0.12], [x + w / 2, y + h - 0.035, z], SLOT.paint);
  local([w, 0.06, 0.1], [x + w / 2, y + leaf + 0.03, z], SLOT.paint);
  local([w - 0.15, leaf, 0.055], [x + w / 2, y + leaf / 2, z], SLOT.accent);
  for (const [py, ph] of [[0.28, 0.32], [0.62, 0.28]]) {
    for (const side of [-1, 1]) local([w * 0.3, leaf * ph, 0.025], [x + w / 2 + side * w * 0.19, y + leaf * py + 0.03, z + 0.034], SLOT.accent, { c: 0.012 });
  }
  local([w * 0.68, leaf * 0.12, 0.02], [x + w / 2, y + leaf * 0.89, z + 0.034], SLOT.accent, { c: 0.01 });
  local([0.05, 0.22, 0.02], [x + w * 0.83, y + 1.02, z + 0.04], SLOT.steel, { c: 0.004 });
  local([0.13, 0.022, 0.022], [x + w * 0.79, y + 1.06, z + 0.085], SLOT.steel, { c: 0.006 });
  cylinder(b, SLOT.steel, 'z', 0.012, 0.06, [x + w * 0.83, y + 1.06, z + 0.06], { radial: 8, matrix });
  b.polygon([vec(x, y + leaf, z), vec(x + w, y + leaf, z), vec(x + w, y + h, z), vec(x, y + h, z)], { material: SLOT.glass, facing: OUT, matrix });
  b.polygon([vec(x, y, z - 0.1), vec(x + w, y, z - 0.1), vec(x + w, y + h, z - 0.1), vec(x, y + h, z - 0.1)], { material: SLOT.room, facing: OUT, matrix });
  local([w + 0.3, 0.14, 0.05], [x + w / 2, y + h + 0.08, 0.015], SLOT.trim);
}

/** Dikmeli korkuluk; noktalar taban hattıdır. */
function railing(b, points, height, { slot = SLOT.black, spacing = 0.13, rail = 0.045 } = {}) {
  for (let i = 0; i < points.length - 1; i++) {
    const a = vec(...points[i]);
    const c = vec(...points[i + 1]);
    const along = c.clone().sub(a);
    const length = along.length();
    const ry = Math.atan2(-along.z, along.x);
    const middle = a.clone().add(c).multiplyScalar(0.5);
    box(b, slot, [length + rail, rail, rail], [middle.x, middle.y + height, middle.z], { ry, c: 0.008 });
    box(b, slot, [length, 0.025, 0.03], [middle.x, middle.y + 0.09, middle.z], { ry, c: 0 });
    const count = Math.max(1, Math.round(length / spacing));
    for (let k = 0; k <= count; k++) {
      const p = a.clone().lerp(c, k / count);
      const post = k === 0 || k === count;
      const w = post ? rail : 0.016;
      box(b, slot, [w, height, w], [p.x, p.y + height / 2, p.z], { ry, c: 0 });
    }
  }
}

const railCollider = ([ax, ay, az], [bx, , bz], height, thickness = 0.06) => ({
  ...cuboidCollider([Math.hypot(bx - ax, bz - az) / 2, height / 2, thickness / 2], [(ax + bx) / 2, ay + height / 2, (az + bz) / 2], [0, Math.atan2(-(bz - az), bx - ax), 0]),
  name: 'railing',
  density: 300,
});

/** Kırma çatı: dört eğim, saçak altı, alın tahtası, mahya kiremitleri, oluk. */
function hipRoof(b, width, depth, y, rise, overhang) {
  const hx = width / 2 + overhang;
  const hz = depth / 2 + overhang;
  const ridge = hx - hz;
  const eave = [vec(-hx, y, -hz), vec(hx, y, -hz), vec(hx, y, hz), vec(-hx, y, hz)];
  const left = vec(-ridge, y + rise, 0);
  const right = vec(ridge, y + rise, 0);
  const options = { material: SLOT.roof, facing: UP };
  b.polygon([eave[0], eave[1], right, left], options);
  b.polygon([eave[2], eave[3], left, right], options);
  b.polygon([eave[1], eave[2], right], options);
  b.polygon([eave[3], eave[0], left], options);
  b.polygon(eave.map((point) => point.clone().setY(y - 0.14)), { material: SLOT.trim, facing: vec(0, -1, 0) });
  for (const side of [-1, 1]) {
    box(b, SLOT.trim, [hx * 2 + 0.03, 0.15, 0.03], [0, y - 0.07, side * hz], { c: 0.004 });
    box(b, SLOT.trim, [0.03, 0.15, hz * 2 + 0.03], [side * hx, y - 0.07, 0], { c: 0.004 });
    gutter(b, [-hx, y - 0.03, side * (hz + 0.06)], [hx, y - 0.03, side * (hz + 0.06)]);
    gutter(b, [side * (hx + 0.06), y - 0.03, -hz], [side * (hx + 0.06), y - 0.03, hz]);
  }
  ridgeCaps(b, left, right);
  for (const [corner, peak] of [[eave[0], left], [eave[3], left], [eave[1], right], [eave[2], right]]) ridgeCaps(b, corner, peak);
}

/** Üst üste binen mahya kiremitleri. */
function ridgeCaps(b, from, to) {
  const length = from.distanceTo(to);
  const count = Math.round(length / 0.36);
  const direction = to.clone().sub(from).normalize();
  const rotation = new THREE.Quaternion().setFromUnitVectors(UP, direction);
  for (let k = 0; k < count; k++) {
    const start = from.clone().lerp(to, k / count);
    const matrix = new THREE.Matrix4().compose(start, rotation, vec(1, 1, 1));
    b.loft([{ y: -0.02, rx: 0.115 }, { y: length / count + 0.02, rx: 0.095 }], { radial: 10, material: SLOT.terracotta, matrix });
  }
}

function gutter(b, from, to) {
  pipe(b, SLOT.paint, 0.055, [from, to], { radial: 8 });
}

function downpipe(b, x, z, top, wallX, wallZ) {
  pipe(b, SLOT.paint, 0.04, [[x, top, z], [mix(x, wallX, 0.5), top - 0.22, mix(z, wallZ, 0.5)], [wallX, top - 0.5, wallZ], [wallX, 0.28, wallZ], [wallX, 0.12, wallZ + Math.sign(wallZ) * 0.1]], { radial: 8, segments: 28, bend: 0.2 });
}

function chimney(b, x, z, bottom, top) {
  box(b, SLOT.brick, [0.62, top - bottom, 0.5], [x, (top + bottom) / 2, z], { c: 0.006 });
  box(b, SLOT.concrete, [0.76, 0.09, 0.64], [x, top + 0.045, z], { c: 0.02 });
  for (const side of [-1, 1]) {
    b.hollow([{ y: top + 0.08, rx: 0.1 }, { y: top + 0.34, rx: 0.085 }], 0.02, { radial: 14, material: SLOT.terracotta, matrix: at(x + side * 0.15, 0, z) });
  }
}

/** Çatı üstü güneş enerjili su ısıtıcısı: iki panel ve yatay depo. */
function solarHeater(b, matrix) {
  for (const side of [-1, 1]) {
    box(b, SLOT.steel, [0.98, 0.07, 1.9], [side * 0.51, 0.62, -0.1], { rx: 0.62, c: 0.012, matrix });
    box(b, SLOT.room, [0.9, 0.012, 1.8], [side * 0.51, 0.655, -0.075], { rx: 0.62, c: 0, matrix });
    for (let k = -3; k <= 3; k++) box(b, SLOT.black, [0.012, 0.014, 1.8], [side * 0.51 + k * 0.12, 0.658, -0.073], { rx: 0.62, c: 0, matrix });
    for (const [z, h] of [[-0.8, 0.24], [0.72, 1.3]]) box(b, SLOT.steel, [0.04, h, 0.04], [side * 0.9, h / 2 - 0.1, z], { c: 0.004, matrix });
  }
  cylinder(b, SLOT.steel, 'x', 0.27, 1.7, [0, 1.42, 0.78], { radial: 22, c: 0.05, matrix });
  for (const side of [-1, 1]) box(b, SLOT.steel, [0.05, 0.2, 0.44], [side * 0.6, 1.16, 0.76], { c: 0.006, matrix });
}

/** Klima dış ünitesi; duvar düzleminde (x, y) merkezli. */
function airConditioner(b, matrix, x, y) {
  box(b, SLOT.paint, [0.82, 0.56, 0.28], [x, y, 0.24], { c: 0.025, matrix });
  cylinder(b, SLOT.black, 'z', 0.22, 0.02, [x - 0.12, y, 0.385], { radial: 24, matrix });
  for (let k = 0; k < 4; k++) box(b, SLOT.steel, [0.42, 0.012, 0.012], [x - 0.12, y, 0.4], { rz: (k / 4) * Math.PI, c: 0, matrix });
  for (const side of [-1, 1]) box(b, SLOT.steel, [0.04, 0.04, 0.36], [x + side * 0.28, y - 0.3, 0.18], { c: 0.004, matrix });
}

function satelliteDish(b, x, y, z) {
  const matrix = at(x, y + 0.5, z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-1.0, 0, 0.35)));
  b.loft([{ y: 0, rx: 0.06 }, { y: 0.03, rx: 0.22 }, { y: 0.1, rx: 0.4 }, { y: 0.105, rx: 0.41, crease: true }, { y: 0.09, rx: 0.36 }, { y: 0.045, rx: 0.2 }, { y: 0.03, rx: 0.02 }], { radial: 24, material: SLOT.paint, matrix });
  pipe(b, SLOT.steel, 0.02, [[x, y - 0.1, z], [x, y + 0.5, z]]);
  const focus = vec(0, 0.42, 0.05).applyMatrix4(matrix);
  const foot = vec(0, 0.08, 0.36).applyMatrix4(matrix);
  pipe(b, SLOT.steel, 0.01, [foot.toArray(), focus.toArray()]);
  box(b, SLOT.black, [0.06, 0.06, 0.09], focus.toArray(), { c: 0.01 });
}

/** Bahçe duvarı: babalar, harpuşta ve demir parmaklık. Collider'ı da döndürür. */
function gardenWall(b, [ax, az], [bx, bz], y = 0) {
  const length = Math.hypot(bx - ax, bz - az);
  const ry = Math.atan2(-(bz - az), bx - ax);
  const matrix = at(ax, y, az).multiply(new THREE.Matrix4().makeRotationY(ry));
  box(b, SLOT.wall, [length, 0.62, 0.18], [length / 2, 0.31, 0], { c: 0.004, matrix });
  box(b, SLOT.concrete, [length, 0.05, 0.26], [length / 2, 0.645, 0], { c: 0.012, matrix });
  const bays = Math.max(1, Math.round(length / 2.6));
  for (let k = 0; k <= bays; k++) {
    const x = (k / bays) * length;
    box(b, SLOT.trim, [0.3, 1.32, 0.3], [x, 0.66, 0], { c: 0.01, matrix });
    box(b, SLOT.concrete, [0.4, 0.07, 0.4], [x, 1.355, 0], { c: 0.02, matrix });
    if (k === bays) continue;
    const from = x + 0.15;
    const to = x + length / bays - 0.15;
    for (const h of [0.74, 1.14]) box(b, SLOT.black, [to - from, 0.03, 0.03], [(from + to) / 2, h, 0], { c: 0, matrix });
    const count = Math.round((to - from) / 0.14);
    for (let n = 1; n < count; n++) box(b, SLOT.black, [0.016, 0.58, 0.016], [mix(from, to, n / count), 0.96, 0], { c: 0, matrix });
  }
  const centre = vec(length / 2, 0.68, 0).applyMatrix4(matrix);
  return { ...cuboidCollider([length / 2 + 0.15, 0.68, 0.12], centre.toArray(), [0, ry, 0]), name: 'garden_wall', density: 900 };
}

/** Ahşap çit: sivri uçlu tahtalar. */
function picketFence(b, [ax, az], [bx, bz]) {
  const length = Math.hypot(bx - ax, bz - az);
  const ry = Math.atan2(-(bz - az), bx - ax);
  const matrix = at(ax, 0, az).multiply(new THREE.Matrix4().makeRotationY(ry));
  const posts = Math.max(1, Math.round(length / 2.2));
  for (let k = 0; k <= posts; k++) {
    const x = (k / posts) * length;
    box(b, SLOT.trim, [0.1, 1.12, 0.1], [x, 0.56, 0], { c: 0.008, matrix });
    b.loft([{ y: 1.12, rx: 0.075 }, { y: 1.2, rx: 0.01 }], { radial: 4, faceted: true, material: SLOT.trim, matrix: matrix.clone().multiply(at(x, 0, 0)) });
  }
  for (const h of [0.3, 0.78]) box(b, SLOT.trim, [length, 0.075, 0.035], [length / 2, h, 0.03], { c: 0.004, matrix });
  const pickets = Math.round(length / 0.155);
  for (let k = 0; k < pickets; k++) {
    const x = ((k + 0.5) / pickets) * length;
    const [w, d] = [0.042, 0.009];
    const outline = [[-w, 0.08], [w, 0.08], [w, 0.92], [0, 1.0], [-w, 0.92]];
    for (const face of [-1, 1]) b.polygon(outline.map(([px, py]) => vec(x + px, py, face * d)), { material: SLOT.trim, facing: vec(0, 0, face), matrix });
    for (let n = 0; n < outline.length; n++) {
      const [px, py] = outline[n];
      const [qx, qy] = outline[(n + 1) % outline.length];
      b.polygon([vec(x + px, py, -d), vec(x + qx, qy, -d), vec(x + qx, qy, d), vec(x + px, py, d)], { material: SLOT.trim, awayFrom: vec(x, 0.5, 0), matrix });
    }
  }
  const centre = vec(length / 2, 0.52, 0).applyMatrix4(matrix);
  return { ...cuboidCollider([length / 2, 0.52, 0.04], centre.toArray(), [0, ry, 0]), name: 'garden_fence', density: 300 };
}

function steppingPath(b, x, from, to, width) {
  const count = Math.round(Math.abs(to - from) / 0.55);
  for (let k = 0; k < count; k++) box(b, SLOT.concrete, [width, 0.05, 0.48], [x, 0.045, mix(from, to, (k + 0.5) / count)], { c: 0.015 });
}

/** Çimen ve çalılar; çalı yaprakları ayrı, köşe renkli mesh'tir. */
function gardenPlants(group, key, materials, bushes) {
  return solid(
    group,
    'garden_plants',
    key,
    materials,
    (b) => {
      const random = createRandom(77);
      for (const [x, z, r, h = r * 0.9] of bushes) foliageBlob(b, random, vec(x, h * 0.75, z), [r, h, r], OAK, { detail: 3, tufts: Math.round(20 + r * 70), rough: 0.18, leaf: Math.min(0.12, r * 0.3), floor: -0.05 });
    },
    true
  );
}

/* ========================================================================== */
/* 4. KOMŞU EVLER                                                              */
/* ========================================================================== */

const TWO_STORY = Object.freeze({ width: 9.6, depth: 8, plinth: 0.45, wall: 5.95, floor: 3.0, plot: { x: 7.5, front: -8.5, back: 6.5 } });

function buildTwoStory(b) {
  const { width: W, depth: D, plinth, wall, floor } = TWO_STORY;
  const { trim, concrete, brick } = SLOT;
  // Su basmanı.
  for (const [side, w] of [['front', W], ['back', W], ['left', D], ['right', D]]) {
    const m = wallMatrix(side, W + 0.08, D + 0.08, 0);
    b.polygon([vec(0, 0, 0), vec(w + 0.08, 0, 0), vec(w + 0.08, plinth, 0), vec(0, plinth, 0)], { material: brick, facing: OUT, matrix: m });
    box(b, concrete, [w + 0.2, 0.05, 0.1], [(w + 0.08) / 2, plinth, 0.0], { c: 0.01, matrix: m });
  }
  const up = floor + 0.95;
  const cover = (side) => wallMatrix(side, W, D, plinth);
  facade(b, cover('front'), W, wall, [
    { x: 1.0, y: 0.9, w: 1.7, h: 1.4 },
    { x: 4.25, y: 0, w: 1.1, h: 2.45, kind: 'door' },
    { x: 6.9, y: 0.9, w: 1.7, h: 1.4 },
    { x: 1.0, y: up, w: 1.7, h: 1.35 },
    { x: 3.9, y: floor + 0.05, w: 1.8, h: 2.25, french: true },
    { x: 6.9, y: up, w: 1.7, h: 1.35 },
  ], SLOT.wall);
  facade(b, cover('back'), W, wall, [
    { x: 0.9, y: 0.9, w: 1.5, h: 1.4 },
    { x: 4.1, y: 1.3, w: 0.8, h: 0.8 },
    { x: 6.6, y: 0.9, w: 2.0, h: 1.4 },
    { x: 0.9, y: up, w: 1.5, h: 1.35 },
    { x: 4.1, y: up + 0.4, w: 0.8, h: 0.8 },
    { x: 6.6, y: up, w: 2.0, h: 1.35 },
  ], SLOT.wall);
  for (const side of ['left', 'right']) {
    facade(b, cover(side), D, wall, [
      { x: 1.3, y: 0.9, w: 1.4, h: 1.4 },
      { x: 5.2, y: 0.9, w: 1.4, h: 1.4 },
      { x: 1.3, y: up, w: 1.4, h: 1.35 },
      { x: 5.2, y: up, w: 1.4, h: 1.35 },
    ], SLOT.wall);
  }
  // Kat silmesi ve köşe söveleri.
  for (const [side, w] of [['front', W], ['back', W], ['left', D], ['right', D]]) {
    const m = cover(side);
    box(b, trim, [w + 0.1, 0.16, 0.06], [w / 2, floor - 0.08, 0.02], { c: 0.012, matrix: m });
    for (let k = 0; k < 11; k++) {
      for (const x of [0.17, w - 0.17]) box(b, trim, [k % 2 ? 0.32 : 0.42, 0.42, 0.05], [x, 0.27 + k * 0.54, 0.012], { c: 0.012, matrix: m });
    }
  }
  const top = plinth + wall;
  hipRoof(b, W, D, top + 0.14, 2.15, 0.65);
  chimney(b, 2.3, 1.1, top + 0.9, top + 2.75);
  satelliteDish(b, -2.6, top + 1.15, 1.9);
  downpipe(b, W / 2 + 0.55, -D / 2 - 0.71, top + 0.1, W / 2 - 0.2, -D / 2 - 0.06);
  downpipe(b, -W / 2 - 0.55, D / 2 + 0.71, top + 0.1, -W / 2 + 0.2, D / 2 + 0.06);
  airConditioner(b, cover('right'), 3.95, 4.1);
  airConditioner(b, cover('back'), 5.7, 4.6);

  // Balkon, kolonlar ve giriş basamakları.
  const front = -D / 2;
  const slab = plinth + floor;
  box(b, trim, [4.2, 0.2, 1.65], [0, slab - 0.1, front - 0.82], { c: 0.02 });
  box(b, SLOT.concrete, [4.1, 0.02, 1.55], [0, slab + 0.01, front - 0.82], { c: 0 });
  railing(b, [[-2.03, slab, front], [-2.03, slab, front - 1.58], [2.03, slab, front - 1.58], [2.03, slab, front]], 1.0);
  for (const side of [-1, 1]) {
    b.loft([{ y: plinth, rx: 0.17 }, { y: plinth + 0.1, rx: 0.17, crease: true }, { y: plinth + 0.14, rx: 0.12 }, { y: slab - 0.36, rx: 0.105 }, { y: slab - 0.3, rx: 0.16, crease: true }, { y: slab - 0.2, rx: 0.16 }], { radial: 18, material: trim, matrix: at(side * 1.85, 0, front - 1.4) });
  }
  box(b, concrete, [4.2, plinth, 1.7], [0, plinth / 2, front - 0.85], { c: 0.015 });
  for (let k = 0; k < 2; k++) box(b, concrete, [1.8, 0.15 * (2 - k), 0.32], [0, 0.075 * (2 - k), front - 1.86 - k * 0.32], { c: 0.012 });
  // Saksılar.
  for (const side of [-1, 1]) b.hollow([{ y: plinth, rx: 0.13 }, { y: plinth + 0.32, rx: 0.19 }], 0.02, { radial: 16, material: SLOT.terracotta, matrix: at(side * 1.0, 0, front - 1.2) });
}

const houseBody = (width, depth, top) => ({ ...cuboidCollider([width / 2, top / 2, depth / 2], [0, top / 2, 0]), name: 'house_body', density: 420 });

/** İki katlı, kırma çatılı, balkonlu komşu ev. garden: false ile yalnızca bina. */
export function createTwoStoryHouse({ wallColor = 0xefdcb4, trimColor = 0xf8f5ee, doorColor = 0x5a2f1c, garden = true } = {}) {
  const group = new THREE.Group();
  const { width: W, depth: D, plinth, wall, floor, plot } = TWO_STORY;
  const materials = palette({ wall: wallColor, trim: trimColor, accent: doorColor });
  const house = solid(group, 'house', 'house_two_story', materials, buildTwoStory);
  const top = plinth + wall;
  const front = -D / 2;
  const slab = plinth + floor;
  const colliders = [
    houseBody(W, D, top),
    { ...cuboidCollider([W / 2 + 0.65, 0.36, D / 2 + 0.65], [0, top + 0.36, 0]), name: 'roof', density: 160 },
    { ...cuboidCollider([3.6, 0.36, 2.8], [0, top + 1.05, 0]), name: 'roof', density: 160 },
    { ...cuboidCollider([2.0, 0.36, 1.2], [0, top + 1.75, 0]), name: 'roof', density: 160 },
    { ...cuboidCollider([2.1, 0.1, 0.825], [0, slab - 0.1, front - 0.82]), name: 'balcony', density: 2200 },
    { ...cuboidCollider([2.1, plinth / 2, 0.85], [0, plinth / 2, front - 0.85]), name: 'porch', density: 2200 },
    { ...cuboidCollider([0.9, 0.15, 0.16], [0, 0.15, front - 1.86]), name: 'step', density: 2200 },
    { ...cuboidCollider([0.9, 0.075, 0.16], [0, 0.075, front - 2.18]), name: 'step', density: 2200 },
    railCollider([-2.03, slab, front], [-2.03, slab, front - 1.58], 1.0),
    railCollider([-2.03, slab, front - 1.58], [2.03, slab, front - 1.58], 1.0),
    railCollider([2.03, slab, front - 1.58], [2.03, slab, front], 1.0),
    ...[-1, 1].map((side) => ({ ...cylinderCollider(0.13, floor / 2 - 0.1, [side * 1.85, plinth + floor / 2 - 0.1, front - 1.4]), name: 'column', density: 2200 })),
  ];
  const parts = { house };
  if (garden) {
    const { x, front: zf, back: zb } = plot;
    const runs = [
      [[-x, zf], [-0.85, zf]],
      [[0.85, zf], [x, zf]],
      [[x, zf], [x, zb]],
      [[x, zb], [-x, zb]],
      [[-x, zb], [-x, zf]],
    ];
    const walls = runs.map(([from, to]) => gardenWall(new MeshBuilder(), from, to));
    parts.garden = solid(group, 'garden', 'house_two_story_garden', materials, (b) => {
      runs.forEach(([from, to]) => gardenWall(b, from, to));
      box(b, SLOT.grass, [x * 2, 0.04, zb - zf], [0, 0.005, (zf + zb) / 2], { c: 0, omit: ['-y'] });
      steppingPath(b, 0, zf - 0.05, front - 2.4, 1.3);
      // Bahçe kapısı, aralık durur.
      for (const side of [-1, 1]) {
        const hinge = at(side * 0.7, 0, zf).multiply(new THREE.Matrix4().makeRotationY(side * -0.5));
        for (const h of [0.15, 1.1]) box(b, SLOT.black, [0.66, 0.035, 0.03], [side * -0.33, h, 0], { c: 0, matrix: hinge });
        for (let k = 0; k <= 6; k++) box(b, SLOT.black, [0.02, 1.05, 0.02], [side * -k * 0.11, 0.62, 0], { c: 0, matrix: hinge });
      }
    });
    parts.garden_plants = gardenPlants(group, 'house_two_story_plants', materials, [
      [-5.6, -5.4, 0.62], [-4.3, -5.0, 0.48], [-3.2, -5.2, 0.52], [3.2, -5.1, 0.5], [4.4, -5.0, 0.62], [5.8, -5.4, 0.5],
      [-6.5, 2.5, 0.7], [-6.4, 4.6, 0.6], [6.4, 4.4, 0.75], [1.0, 5.5, 0.55], [-2.2, 5.5, 0.6],
      [-1.0, -5.2, 0.17, 0.99], [1.0, -5.2, 0.17, 0.99],
    ]);
    colliders.push(...walls);
  }
  return finalizeAsset(group, {
    assetId: 'neighbor_house_two_story',
    category: 'environment',
    physics: environmentPhysics(185000, 6.5, 420000),
    colliders,
    anchors: {
      door_anchor: createAnchor(group, 'door_anchor', [0, plinth, front - 0.6]),
      balcony_anchor: createAnchor(group, 'balcony_anchor', [0, slab + 0.02, front - 0.8]),
      gate_anchor: createAnchor(group, 'gate_anchor', [0, 0, plot.front - 0.4]),
    },
    parts,
    footprint: { width: plot.x * 2, front: plot.front, back: plot.back },
    height: top + 2.3,
  });
}

const ONE_STORY = Object.freeze({ width: 11, depth: 7.4, plinth: 0.3, wall: 2.95, rise: 2.0, overhang: 0.55, plot: { x: 8, front: -8, back: 6 } });
const PORCH = Object.freeze({ x: 2.6, width: 4.6, depth: 2.2 });
/** Köşelerde iki, girişin iki yanında iki direk. */
const PORCH_POSTS = Object.freeze([-(PORCH.width / 2 - 0.12), -0.82, 0.82, PORCH.width / 2 - 0.12].map((x) => PORCH.x + x));

function buildOneStory(b) {
  const { width: W, depth: D, plinth, wall, rise, overhang } = ONE_STORY;
  const { trim, concrete, brick, wood, roof } = SLOT;
  const top = plinth + wall;
  for (const [side, w] of [['front', W], ['back', W], ['left', D], ['right', D]]) {
    const m = wallMatrix(side, W + 0.1, D + 0.1, 0);
    b.polygon([vec(0, 0, 0), vec(w + 0.1, 0, 0), vec(w + 0.1, plinth, 0), vec(0, plinth, 0)], { material: concrete, facing: OUT, matrix: m });
    box(b, concrete, [w + 0.14, 0.04, 0.08], [(w + 0.1) / 2, plinth, 0], { c: 0.008, matrix: m });
  }
  const cover = (side) => wallMatrix(side, W, D, plinth);
  // Ön cephe dışarıdan soldan sağa: dünya +X -> -X.
  facade(b, cover('front'), W, wall, [
    { x: 1.0, y: 0.85, w: 1.5, h: 1.35, shutters: false },
    { x: 3.1, y: 0, w: 1.1, h: 2.45, kind: 'door' },
    { x: 7.3, y: 0.85, w: 1.7, h: 1.35, shutters: true },
  ], brick);
  facade(b, cover('back'), W, wall, [
    { x: 1.3, y: 0.85, w: 1.5, h: 1.35 },
    { x: 4.8, y: 1.35, w: 0.8, h: 0.75 },
    { x: 7.4, y: 0.05, w: 1.9, h: 2.2, french: true },
  ], brick);
  for (const side of ['left', 'right']) facade(b, cover(side), D, wall, [{ x: 2.9, y: 0.85, w: 1.5, h: 1.35, shutters: true }], brick);

  // Beşik çatı.
  const hz = D / 2 + overhang;
  const hx = W / 2 + 0.45;
  const slope = rise / (D / 2);
  const eave = top - overhang * slope + 0.12;
  const peak = top + rise + 0.12;
  for (const side of [-1, 1]) {
    b.polygon([vec(-hx, eave, side * hz), vec(hx, eave, side * hz), vec(hx, peak, 0), vec(-hx, peak, 0)], { material: roof, facing: UP });
    b.polygon([vec(-hx, eave - 0.11, side * hz), vec(hx, eave - 0.11, side * hz), vec(hx, peak - 0.11, 0), vec(-hx, peak - 0.11, 0)], { material: wood, facing: vec(0, -1, 0) });
    box(b, trim, [hx * 2, 0.17, 0.03], [0, eave - 0.05, side * hz], { c: 0.004 });
    gutter(b, [-hx, eave - 0.02, side * (hz + 0.06)], [hx, eave - 0.02, side * (hz + 0.06)]);
    // Kalkan duvarları, alın tahtaları ve tepe menfezi.
    const m = cover(side < 0 ? 'left' : 'right');
    b.polygon([vec(0, wall, 0), vec(D, wall, 0), vec(D / 2, wall + rise, 0)], { material: brick, facing: OUT, matrix: m });
    const length = Math.hypot(hz, peak - eave);
    for (const run of [-1, 1]) {
      box(b, trim, [0.04, 0.2, length], [side * hx, (eave + peak) / 2 - 0.03, (run * hz) / 2], { rx: run * Math.atan2(peak - eave, hz), c: 0.006 });
    }
    cylinder(b, trim, 'z', 0.3, 0.06, [D / 2, wall + 0.85, 0.02], { radial: 24, matrix: m });
    for (let k = -2; k <= 2; k++) box(b, SLOT.paint, [Math.sqrt(0.24 ** 2 - (k * 0.09) ** 2) * 2, 0.05, 0.02], [D / 2, wall + 0.85 + k * 0.09, 0.056], { rx: 0.5, c: 0, matrix: m });
  }
  ridgeCaps(b, vec(-hx, peak + 0.01, 0), vec(hx, peak + 0.01, 0));
  chimney(b, -3.4, 0.9, top + 1.1, top + 2.75);
  solarHeater(b, at(1.6, top + rise * 0.52 + 0.12, 1.75).multiply(new THREE.Matrix4().makeRotationY(Math.PI)));
  downpipe(b, W / 2 + 0.2, D / 2 + overhang + 0.06, eave, W / 2 - 0.15, D / 2 + 0.06);
  airConditioner(b, cover('back'), 3.8, 2.3);

  // Veranda.
  const front = -D / 2;
  const deck = front - PORCH.depth;
  const cx = PORCH.x;
  box(b, wood, [PORCH.width, 0.06, PORCH.depth], [cx, plinth - 0.03, front - PORCH.depth / 2], { c: 0.008 });
  box(b, concrete, [PORCH.width - 0.1, plinth - 0.06, PORCH.depth - 0.1], [cx, (plinth - 0.06) / 2, front - PORCH.depth / 2], { c: 0.01 });
  const beamY = 2.62;
  for (const x of PORCH_POSTS) {
    box(b, trim, [0.14, beamY - plinth, 0.14], [x, (beamY + plinth) / 2, deck + 0.12], { c: 0.015 });
    for (const side of [-1, 1]) {
      if (Math.abs(x + side * 0.2 - cx) > PORCH.width / 2) continue;
      box(b, trim, [0.5, 0.09, 0.08], [x + side * 0.2, beamY - 0.17, deck + 0.12], { rz: side * 0.78, c: 0.01 });
    }
  }
  box(b, trim, [PORCH.width + 0.1, 0.18, 0.16], [cx, beamY + 0.09, deck + 0.12], { c: 0.015 });
  const porchRoof = [[deck - 0.3, beamY + 0.14], [front + 0.05, 3.12]];
  const rx = cx - PORCH.width / 2 - 0.25;
  const lx = cx + PORCH.width / 2 + 0.25;
  b.polygon([vec(rx, porchRoof[0][1] + 0.08, porchRoof[0][0]), vec(lx, porchRoof[0][1] + 0.08, porchRoof[0][0]), vec(lx, porchRoof[1][1] + 0.08, porchRoof[1][0]), vec(rx, porchRoof[1][1] + 0.08, porchRoof[1][0])], { material: roof, facing: UP });
  b.polygon([vec(rx, porchRoof[0][1], porchRoof[0][0]), vec(lx, porchRoof[0][1], porchRoof[0][0]), vec(lx, porchRoof[1][1], porchRoof[1][0]), vec(rx, porchRoof[1][1], porchRoof[1][0])], { material: wood, facing: vec(0, -1, 0) });
  box(b, trim, [lx - rx, 0.12, 0.03], [cx, porchRoof[0][1] + 0.03, porchRoof[0][0]], { c: 0.004 });
  const run = porchRoof[1][0] - porchRoof[0][0];
  const lift = porchRoof[1][1] - porchRoof[0][1];
  for (const x of [rx, lx]) box(b, trim, [0.03, 0.13, Math.hypot(run, lift)], [x, (porchRoof[0][1] + porchRoof[1][1]) / 2 + 0.04, (porchRoof[0][0] + porchRoof[1][0]) / 2], { rx: -Math.atan2(lift, run), c: 0.004 });
  const edge = PORCH.width / 2 - 0.12;
  railing(b, [[cx - edge, plinth, front], [cx - edge, plinth, deck + 0.12], [cx - 0.75, plinth, deck + 0.12]], 0.9, { slot: trim, spacing: 0.16, rail: 0.06 });
  railing(b, [[cx + 0.75, plinth, deck + 0.12], [cx + edge, plinth, deck + 0.12], [cx + edge, plinth, front]], 0.9, { slot: trim, spacing: 0.16, rail: 0.06 });
  box(b, concrete, [1.6, 0.15, 0.36], [cx, 0.075, deck - 0.18], { c: 0.012 });
}

/** Tek katlı, beşik çatılı, verandalı ve ahşap çitli komşu ev. */
export function createSingleStoryHouse({ trimColor = 0xf6f3ea, doorColor = 0x2f5d50, garden = true } = {}) {
  const group = new THREE.Group();
  const { width: W, depth: D, plinth, wall, rise, overhang, plot } = ONE_STORY;
  const materials = palette({ trim: trimColor, accent: doorColor, roof: 0xe9d2c4 });
  const house = solid(group, 'house', 'house_single_story', materials, buildOneStory);
  const top = plinth + wall;
  const front = -D / 2;
  const deck = front - PORCH.depth;
  const pitch = Math.atan2(rise, D / 2);
  const run = D / 2 + overhang;
  const slab = Math.hypot(run, (run * rise) / (D / 2)) / 2;
  const edge = PORCH.width / 2 - 0.12;
  const colliders = [
    houseBody(W, D, top),
    ...[-1, 1].map((side) => ({
      ...cuboidCollider(
        [W / 2 + 0.45, 0.06, slab],
        [0, top + rise + 0.06 - (run * rise) / D, (side * run) / 2],
        [side * pitch, 0, 0]
      ),
      name: 'roof',
      density: 700,
    })),
    { ...cuboidCollider([PORCH.width / 2, plinth / 2, PORCH.depth / 2], [PORCH.x, plinth / 2, front - PORCH.depth / 2]), name: 'porch', density: 2000 },
    { ...cuboidCollider([0.8, 0.075, 0.18], [PORCH.x, 0.075, deck - 0.18]), name: 'step', density: 2200 },
    { ...cuboidCollider([PORCH.width / 2 + 0.25, 0.05, 1.3], [PORCH.x, 2.97, front - 1.22], [-Math.atan2(0.36, 2.55), 0, 0]), name: 'porch_roof', density: 500 },
    ...PORCH_POSTS.map((x) => ({ ...cuboidCollider([0.07, 1.16, 0.07], [x, plinth + 1.16, deck + 0.12]), name: 'column', density: 500 })),
    railCollider([PORCH.x - edge, plinth, front], [PORCH.x - edge, plinth, deck + 0.12], 0.9),
    railCollider([PORCH.x - edge, plinth, deck + 0.12], [PORCH.x - 0.75, plinth, deck + 0.12], 0.9),
    railCollider([PORCH.x + 0.75, plinth, deck + 0.12], [PORCH.x + edge, plinth, deck + 0.12], 0.9),
    railCollider([PORCH.x + edge, plinth, deck + 0.12], [PORCH.x + edge, plinth, front], 0.9),
  ];
  const parts = { house };
  if (garden) {
    const { x, front: zf, back: zb } = plot;
    const gate = PORCH.x;
    const runs = [
      [[-x, zf], [gate - 0.7, zf]],
      [[gate + 0.7, zf], [x, zf]],
      [[x, zf], [x, zb]],
      [[x, zb], [-x, zb]],
      [[-x, zb], [-x, zf]],
    ];
    colliders.push(...runs.map(([from, to]) => picketFence(new MeshBuilder(), from, to)));
    parts.garden = solid(group, 'garden', 'house_single_story_garden', materials, (b) => {
      runs.forEach(([from, to]) => picketFence(b, from, to));
      box(b, SLOT.grass, [x * 2, 0.04, zb - zf], [0, 0.005, (zf + zb) / 2], { c: 0, omit: ['-y'] });
      steppingPath(b, gate, zf - 0.05, deck - 0.4, 1.1);
      // Sebze tarhı.
      box(b, SLOT.soil, [2.6, 0.12, 1.5], [-5.8, 0.06, 4.4], { c: 0.03 });
      for (const side of [-1, 1]) {
        box(b, SLOT.wood, [2.76, 0.2, 0.05], [-5.8, 0.1, 4.4 + side * 0.78], { c: 0.008 });
        box(b, SLOT.wood, [0.05, 0.2, 1.6], [-5.8 + side * 1.36, 0.1, 4.4], { c: 0.008 });
      }
    });
    parts.garden_plants = gardenPlants(group, 'house_single_story_plants', materials, [
      [-1.2, -4.5, 0.5], [-2.3, -4.6, 0.62], [-3.6, -4.5, 0.5], [-4.8, -4.5, 0.58], [6.6, -4.6, 0.7], [7.0, 1.8, 0.65],
      [6.8, 4.9, 0.7], [-7.0, -2.4, 0.66], [-6.6, 4.1, 0.17, 0.26], [-6.0, 4.6, 0.17, 0.26], [-5.4, 4.2, 0.17, 0.26], [-4.9, 4.7, 0.17, 0.26],
    ]);
  }
  return finalizeAsset(group, {
    assetId: 'neighbor_house_single_story',
    category: 'environment',
    physics: environmentPhysics(98000, 6, 300000),
    colliders,
    anchors: {
      door_anchor: createAnchor(group, 'door_anchor', [1.85, plinth, front - 0.6]),
      balcony_anchor: createAnchor(group, 'balcony_anchor', [PORCH.x, plinth, front - 1.1]),
      gate_anchor: createAnchor(group, 'gate_anchor', [PORCH.x, 0, plot.front - 0.4]),
    },
    parts,
    footprint: { width: plot.x * 2, front: plot.front, back: plot.back },
    height: top + rise,
  });
}

/* ========================================================================== */
/* 5. PALET VE MALZEME YIĞINLARI                                               */
/* ========================================================================== */

const PALLET = Object.freeze({ length: 1.2, height: 0.144, width: 0.8 });

function buildPallet(b) {
  const { length: L, height: H, width: W } = PALLET;
  const random = createRandom(12);
  const board = 0.022;
  const blocks = H - board * 3;
  for (const [z, w] of [[-0.3275, 0.145], [-0.165, 0.1], [0, 0.145], [0.165, 0.1], [0.3275, 0.145]]) {
    box(b, SLOT.wood, [L, board, w], [0, H - board / 2, z], { c: 0.003, ry: (random() - 0.5) * 0.008 });
    for (const x of [-0.53, 0, 0.53]) {
      for (const side of [-1, 1]) cylinder(b, SLOT.steel, 'y', 0.005, 0.004, [x + side * 0.025, H + 0.0005, z + side * w * 0.25], { radial: 6, c: 0 });
    }
  }
  for (const x of [-0.5275, 0, 0.5275]) {
    box(b, SLOT.wood, [0.145, board, W], [x, H - board * 1.5, 0], { c: 0.003 });
    for (const z of [-0.35, 0, 0.35]) box(b, SLOT.wood, [0.145, blocks, 0.1], [x, board + blocks / 2, z], { c: 0.004 });
  }
  for (const z of [-0.35, 0, 0.35]) box(b, SLOT.wood, [L, board, 0.1], [0, board / 2, z], { c: 0.003 });
}

const palletColliders = () => {
  const { length: L, height: H, width: W } = PALLET;
  return [
    { ...cuboidCollider([L / 2, 0.022, W / 2], [0, H - 0.022, 0]), name: 'deck' },
    ...[-0.35, 0, 0.35].map((z) => ({ ...cuboidCollider([L / 2, (H - 0.044) / 2, 0.05], [0, (H - 0.044) / 2, z]), name: 'runner' })),
  ];
};

/** EUR ölçüsünde ahşap palet, 120 x 80 x 14,4 cm, 25 kg. */
export function createWoodenPallet() {
  const group = new THREE.Group();
  const mesh = solid(group, 'pallet_mesh', 'pallet', palette(), buildPallet);
  return finalizeAsset(group, {
    assetId: 'wooden_pallet',
    category: 'environment',
    physics: { bodyType: 'dynamic', mass: 25, hardness: 3.4, breakThreshold: 900, friction: 0.65, restitution: 0.1 },
    colliders: palletColliders(),
    anchors: { load_point: createAnchor(group, 'load_point', [0, PALLET.height, 0]) },
    parts: { mesh },
    size: [PALLET.length, PALLET.height, PALLET.width],
  });
}

const boxGeometry = (key, slot, [w, h, d], c, extra) =>
  cachedGeometry(`environment:${key}`, () => {
    const b = new MeshBuilder();
    b.chamferedBox(w, h, d, c, { material: slot });
    if (extra) extra(b);
    const geometry = b.build(slotTiles());
    if (geometry.groups.length === 0) geometry.addGroup(0, geometry.getAttribute('position').count, 0);
    return geometry;
  });

/** Yığın türleri: tek parçanın geometrisi ve alttan üste dizilişi. */
const STACKS = {
  brick: {
    contents: 'brick',
    pallet: true,
    spec: MATERIAL_SPECS.brick,
    size: MATERIAL_SIZES.brick,
    grid: [5, 9, 6],
    materials: () => [getMaterial('brick'), getMaterial('brick_hole')],
    geometry() {
      const [w, h, d] = MATERIAL_SIZES.brick;
      return cachedGeometry('environment:stack_brick', () => {
        const b = new MeshBuilder();
        b.chamferedBox(w - 0.002, h - 0.001, d - 0.002, 0.002, { material: 0 });
        for (let i = -2; i <= 2; i++) {
          for (const side of [-1, 1]) {
            const [x, z, r] = [i * 0.042, side * 0.026, 0.013];
            b.polygon([vec(x - r, h / 2 + 0.0004, z - r), vec(x + r, h / 2 + 0.0004, z - r), vec(x + r, h / 2 + 0.0004, z + r), vec(x - r, h / 2 + 0.0004, z + r)], { material: 1, facing: UP });
          }
        }
        return b.build([getTileMeters('brick'), PLAIN]);
      });
    },
  },
  aac: {
    contents: 'aac_block',
    pallet: true,
    spec: MATERIAL_SPECS.aac,
    size: MATERIAL_SIZES.aac,
    grid: [3, 5, 9],
    materials: () => [getMaterial('aac_pores')],
    geometry() {
      const [w, h, d] = MATERIAL_SIZES.aac;
      return cachedGeometry('environment:stack_aac', () => {
        const b = new MeshBuilder();
        b.chamferedBox(w - 0.002, h - 0.001, d - 0.002, 0.003, { material: 0 });
        const geometry = b.build(getTileMeters('aac_pores'));
        geometry.addGroup(0, geometry.getAttribute('position').count, 0);
        return geometry;
      });
    },
  },
  wood: {
    contents: 'wood_beam',
    bearers: 0.1,
    spec: MATERIAL_SPECS.wood,
    size: MATERIAL_SIZES.wood,
    grid: [1, 4, 6],
    gap: 0.012,
    materials: () => palette(),
    geometry: () => boxGeometry('stack_wood', SLOT.wood, MATERIAL_SIZES.wood, 0.011),
  },
  bordex: {
    contents: 'bordex_panel',
    bearers: 0.1,
    spec: MATERIAL_SPECS.bordex,
    size: [MATERIAL_SIZES.bordex[1], MATERIAL_SIZES.bordex[2], MATERIAL_SIZES.bordex[0]],
    grid: [1, 24, 1],
    materials: () => [getMaterial('bordex_fiberglass')],
    geometry() {
      const [w, h, t] = MATERIAL_SIZES.bordex;
      return cachedGeometry('environment:stack_bordex', () => {
        const b = new MeshBuilder();
        b.chamferedBox(h, t - 0.001, w, 0.001, { material: 0 });
        const geometry = b.build(getTileMeters('bordex_fiberglass'));
        geometry.addGroup(0, geometry.getAttribute('position').count, 0);
        return geometry;
      });
    },
  },
  rebar: {
    contents: 'rebar',
    bearers: 0.1,
    spec: MATERIAL_SPECS.rebar,
    size: MATERIAL_SIZES.rebar,
    fill: Math.PI / 4,
    grid: [1, 6, 14],
    materials: () => [getMaterial('steel_raw')],
    geometry() {
      const [length, diameter] = MATERIAL_SIZES.rebar;
      return cachedGeometry('environment:stack_rebar', () => {
        const b = new MeshBuilder();
        b.loft([{ y: -length / 2, rx: diameter / 2 }, { y: length / 2, rx: diameter / 2 }], { radial: 7, matrix: AXIS.x });
        const geometry = b.build(getTileMeters('steel_raw'));
        geometry.addGroup(0, geometry.getAttribute('position').count, 0);
        return geometry;
      });
    },
  },
  cement: {
    contents: null,
    pallet: true,
    spec: { density: 1250, hardness: 1.2, breakThreshold: 60, friction: 0.85, restitution: 0 },
    size: [0.58, 0.13, 0.38],
    grid: [2, 6, 2],
    materials: () => palette({ paint: 0xcdbfa2, accent: 0x2f6d4f }),
    geometry: () =>
      cachedGeometry('environment:stack_cement', () => {
        const b = new MeshBuilder();
        b.loft([{ y: -0.064, rx: 0.26, rz: 0.16 }, { y: -0.045, rx: 0.285, rz: 0.185 }, { y: 0.03, rx: 0.288, rz: 0.188 }, { y: 0.058, rx: 0.25, rz: 0.15 }, { y: 0.066, rx: 0.15, rz: 0.08 }], { radial: 28, power: 5, material: SLOT.paint });
        b.loft([{ y: -0.02, rx: 0.2895, rz: 0.1895 }, { y: 0.022, rx: 0.2905, rz: 0.1905 }], { radial: 28, power: 5, material: SLOT.accent });
        return b.build(slotTiles());
      }),
  },
};

const PILES = {
  sand: { tint: 0xf3d9a0, density: 1600, radius: 1.35, height: 0.85, material: 'soil' },
  gravel: { tint: 0xb9bcc0, density: 1700, radius: 1.3, height: 0.75, material: 'concrete_dry' },
  soil: { tint: 0xffffff, density: 1500, radius: 1.5, height: 0.95, material: 'soil' },
};

export const STACK_KINDS = Object.freeze([...Object.keys(STACKS), ...Object.keys(PILES)]);
export const STACK_IDS = Object.freeze([...Object.keys(STACKS).map((kind) => `stack_${kind}`), ...Object.keys(PILES).map((kind) => `pile_${kind}`)]);

/**
 * Malzeme yığını. brick, aac, wood, bordex, rebar, cement: parça parça azalır
 * (setStackCount). sand, gravel, soil: dökme malzeme tepesi.
 */
export function createMaterialStack({ kind = 'brick', seed = 0, count } = {}) {
  if (PILES[kind]) return createPile(kind, seed);
  const spec = STACKS[kind];
  if (!spec) throw new Error(`createMaterialStack: bilinmeyen tür "${kind}". Geçerli: ${STACK_KINDS.join(', ')}`);
  const [w, h, d] = spec.size;
  const [nx, ny, nz] = spec.grid;
  const gap = spec.gap ?? 0.001;
  const base = spec.pallet ? PALLET.height : spec.bearers;
  const group = new THREE.Group();
  const total = nx * ny * nz;
  const random = createRandom(300 + Math.abs(Math.floor(seed)) * 17);
  const pieces = new THREE.InstancedMesh(spec.geometry(), spec.materials(), total);
  pieces.name = 'pieces';
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  let index = 0;
  for (let y = 0; y < ny; y++) {
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const loose = kind === 'rebar' ? 0.012 : 0.0025;
        matrix.makeRotationY((random() - 0.5) * (nx === 1 ? 0.004 : 0.016) + (random() < 0.5 && kind !== 'cement' ? Math.PI : 0));
        matrix.setPosition(
          (x - (nx - 1) / 2) * (w + gap) + (random() - 0.5) * loose * (nx === 1 ? 12 : 1),
          base + h * (y + 0.5),
          (z - (nz - 1) / 2) * (d + gap) + (random() - 0.5) * 0.002
        );
        pieces.setMatrixAt(index, matrix);
        const tone = 0.86 + random() * 0.14;
        pieces.setColorAt(index, tint.setRGB(tone, tone * (0.97 + random() * 0.03), tone * (0.95 + random() * 0.05)));
        index++;
      }
    }
  }
  group.add(pieces);
  const width = nx * (w + gap);
  const depth = nz * (d + gap);
  const support = spec.pallet
    ? solid(group, 'pallet_mesh', 'pallet', palette(), buildPallet)
    : solid(group, 'bearers', `bearers:${kind}`, palette(), (b) => {
        for (const side of [-1, 1]) box(b, SLOT.wood, [0.1, spec.bearers, depth + 0.12], [side * width * 0.32, spec.bearers / 2, 0], { c: 0.006 });
      });
  const pieceMass = w * h * d * (spec.fill ?? 1) * spec.spec.density;
  finalizeAsset(group, {
    assetId: `stack_${kind}`,
    category: 'environment',
    physics: { bodyType: 'dynamic', hardness: spec.spec.hardness, breakThreshold: Infinity, friction: 0.8, restitution: 0.02, mass: 25 + pieceMass * total },
    colliders: [
      { ...cuboidCollider([width / 2, (h * ny) / 2, depth / 2], [0, base + (h * ny) / 2, 0]), name: 'pieces' },
      ...(spec.pallet ? palletColliders() : [-1, 1].map((side) => ({ ...cuboidCollider([0.05, spec.bearers / 2, depth / 2 + 0.06], [side * width * 0.32, spec.bearers / 2, 0]), name: 'bearer' }))),
    ],
    anchors: { take_point: createAnchor(group, 'take_point') },
    parts: { pieces, support },
    stack: { contents: spec.contents, count: total, total, pieceMass, layer: nx * nz, pieceHeight: h, base, supportMass: 25 },
  });
  setStackCount(group, count ?? total);
  return group;
}

/**
 * Yığındaki parça sayısını ayarlar; üstten azalır. Collider ve kütle verisi de
 * güncellenir: gövde kuruluysa AssetPhysics.rebuildColliders çağırın.
 * @returns {number} kalan parça
 */
export function setStackCount(asset, count) {
  const { stack, parts, colliders, physics, anchors } = asset.userData;
  if (!stack) throw new Error(`"${asset.userData.assetId}" parça parça azalan bir yığın değil.`);
  stack.count = clamp(Math.floor(count), 0, stack.total);
  parts.pieces.count = stack.count;
  parts.pieces.visible = stack.count > 0;
  const height = Math.ceil(stack.count / stack.layer) * stack.pieceHeight;
  const pieces = colliders[0];
  pieces.halfExtents[1] = height / 2;
  pieces.offset[1] = stack.base + height / 2;
  pieces.mass = stack.count * stack.pieceMass;
  const supports = colliders.slice(1);
  supports.forEach((collider) => {
    collider.mass = stack.supportMass / supports.length;
  });
  physics.mass = pieces.mass + stack.supportMass;
  anchors.take_point.position.y = stack.base + height;
  return stack.count;
}

function createPile(kind, seed) {
  const { tint, density, radius, height, material } = PILES[kind];
  const variant = Math.abs(Math.floor(seed)) % 3;
  const group = new THREE.Group();
  const geometry = cachedGeometry(`environment:pile_${kind}:${variant}`, () => {
    const random = createRandom(61 + variant * 19);
    const noise = directionNoise(random);
    const b = new MeshBuilder();
    const rings = 12;
    const radial = 36;
    const rows = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      rows.push(
        Array.from({ length: radial }, (_, k) => {
          const angle = (k / radial) * TAU;
          const wobble = 1 + noise(vec(Math.cos(angle), 0, Math.sin(angle))) * 0.16 * t;
          const r = t * radius * wobble;
          const lump = noise(vec(Math.cos(angle) * t * 1.4, 0.4, Math.sin(angle) * t * 1.4)) * 0.06 * Math.sin(Math.PI * t);
          return vec(Math.cos(angle) * r, i === rings ? -0.02 : height * (1 - t) ** 1.12 + lump, Math.sin(angle) * r);
        })
      );
    }
    b.grid(rows, { closed: true });
    return b.build(getTileMeters(material));
  });
  const mesh = new THREE.Mesh(geometry, getTintedMaterial(material, tint));
  mesh.name = 'pile';
  group.add(mesh);
  const layers = 4;
  const colliders = Array.from({ length: layers }, (_, k) => {
    const h = (height * 0.92) / layers;
    return { ...cylinderCollider(radius * (1 - (k + 0.62) / layers) ** 0.92, h / 2, [0, h * (k + 0.5), 0]), name: 'pile' };
  });
  return finalizeAsset(group, {
    assetId: `pile_${kind}`,
    category: 'environment',
    physics: environmentPhysics((Math.PI / 3) * radius * radius * height * density, 0.4, Infinity, { friction: 1 }),
    colliders,
    anchors: { dig_point: createAnchor(group, 'dig_point', [0, height, 0]) },
    parts: { mesh },
    pile: { contents: kind, volume: (Math.PI / 3) * radius * radius * height, density },
  });
}

/* ========================================================================== */
/* 6. ŞANTİYE ÇİTİ VE DUBA                                                     */
/* ========================================================================== */

const FENCE = Object.freeze({ length: 3.0, height: 2.0, foot: 0.13, footHalf: 0.072 });

let signMaterial = null;
function getSignMaterial() {
  if (signMaterial) return signMaterial;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const g = canvas.getContext('2d');
  g.fillStyle = '#f6c21c';
  g.fillRect(0, 0, 512, 384);
  g.strokeStyle = '#17181a';
  g.lineWidth = 14;
  g.strokeRect(14, 14, 484, 356);
  g.fillStyle = '#17181a';
  g.beginPath();
  g.moveTo(256, 44);
  g.lineTo(346, 196);
  g.lineTo(166, 196);
  g.closePath();
  g.fill();
  g.fillStyle = '#f6c21c';
  g.font = '900 104px Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('!', 256, 146);
  g.fillStyle = '#17181a';
  g.font = '900 66px Arial, sans-serif';
  g.fillText('DİKKAT', 256, 246);
  g.font = '700 40px Arial, sans-serif';
  g.fillText('ŞANTİYE ALANI', 256, 306);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  signMaterial = new THREE.MeshStandardMaterial({ name: 'site_sign', map, roughness: 0.55 });
  return signMaterial;
}

function buildFence(b) {
  const { length: L, height: H, foot, footHalf } = FENCE;
  const { steel, concrete, accent, hazard } = SLOT;
  const x = L / 2 - footHalf - 0.003;
  const low = foot + 0.1;
  for (const side of [-1, 1]) {
    pipe(b, steel, 0.021, [[side * x, 0.02, 0], [side * x, H, 0]], { radial: 10 });
    cylinder(b, SLOT.black, 'y', 0.025, 0.03, [side * x, H + 0.012, 0], { radial: 10 });
    // Beton ayak panelin boyunu aşmaz: yan yana dizilen paneller birbirine girmez.
    b.loft([{ y: 0, rx: footHalf, rz: 0.33 }, { y: foot * 0.75, rx: footHalf * 0.95, rz: 0.32, crease: true }, { y: foot, rx: footHalf * 0.75, rz: 0.29 }], { radial: 24, power: 6, material: concrete, matrix: at(side * x, 0, 0) });
    box(b, accent, [0.09, 0.05, 0.1], [side * x, 1.55, 0], { c: 0.012 });
    box(b, accent, [0.09, 0.05, 0.1], [side * x, 0.65, 0], { c: 0.012 });
  }
  for (const y of [low, H - 0.05]) pipe(b, steel, 0.017, [[-x, y, 0], [x, y, 0]], { radial: 8 });
  // Tel örgü: gerçek geometri, saydam doku yok.
  const wire = 0.0032;
  const vertical = 29;
  for (let k = 1; k < vertical; k++) pipe(b, steel, wire, [[mix(-x, x, k / vertical), low, 0], [mix(-x, x, k / vertical), H - 0.05, 0]], { radial: 4 });
  for (let k = 1; k < 10; k++) {
    const y = mix(low, H - 0.05, k / 10);
    pipe(b, steel, wire, [[-x, y, 0.005], [x, y, 0.005]], { radial: 4 });
  }
  box(b, hazard, [L - 0.14, 0.12, 0.008], [0, 1.05, -0.012], { c: 0 });
}

/** Seyyar tel çit paneli, 3 x 2 m. Paneller uç uca `connect_*` noktalarından dizilir. */
export function createSiteFence({ sign = false } = {}) {
  const group = new THREE.Group();
  const { length: L, height: H, foot, footHalf } = FENCE;
  const parts = { mesh: solid(group, 'site_fence_mesh', 'site_fence', palette({ accent: 0xe2641b }), buildFence) };
  if (sign) {
    const plate = new THREE.Mesh(
      cachedGeometry('environment:site_sign', () => new THREE.BoxGeometry(0.8, 0.6, 0.012)),
      getSignMaterial()
    );
    plate.name = 'sign';
    plate.position.set(0, 1.45, -0.03);
    plate.rotation.y = Math.PI;
    group.add(plate);
    parts.sign = plate;
  }
  return finalizeAsset(group, {
    assetId: 'site_fence',
    category: 'environment',
    physics: { bodyType: 'dynamic', mass: 58, hardness: 4, breakThreshold: 2600, friction: 0.85, restitution: 0.08 },
    colliders: [
      { ...cuboidCollider([L / 2 - 0.05, (H - 0.15) / 2, 0.02], [0, 0.15 + (H - 0.15) / 2, 0]), name: 'panel', density: 160 },
      ...[-1, 1].map((side) => ({ ...cuboidCollider([footHalf, foot / 2, 0.32], [side * (L / 2 - footHalf - 0.003), foot / 2, 0]), name: 'foot', density: 2100 })),
    ],
    anchors: {
      connect_left: createAnchor(group, 'connect_left', [-L / 2, 0, 0]),
      connect_right: createAnchor(group, 'connect_right', [L / 2, 0, 0]),
      grip_pivot: createAnchor(group, 'grip_pivot', [0, 1.05, 0]),
    },
    parts,
    size: [L, H, 0.66],
  });
}

function buildCone(b) {
  const { accent, trim, black } = SLOT;
  box(b, black, [0.4, 0.035, 0.4], [0, 0.0175, 0], { c: 0.01 });
  b.loft([{ y: 0.035, rx: 0.165 }, { y: 0.06, rx: 0.15 }], { radial: 28, material: accent });
  const radius = (y) => mix(0.14, 0.032, (y - 0.06) / 0.66);
  const band = (from, to, slot, grow) => b.loft([{ y: from, rx: radius(from) + grow }, { y: to, rx: radius(to) + grow }], { radial: 28, material: slot });
  b.hollow([{ y: 0.06, rx: radius(0.06) }, { y: 0.72, rx: radius(0.72) }], 0.008, { radial: 28, material: accent });
  band(0.27, 0.38, trim, 0.0025);
  band(0.47, 0.55, trim, 0.0025);
  b.hollow([{ y: 0.715, rx: 0.036 }, { y: 0.735, rx: 0.034 }], 0.008, { radial: 24, material: accent });
}

/** Trafik dubası, 74 cm. Kırılmaz, devrilir. */
export function createTrafficCone({ color = 0xf0540f } = {}) {
  const group = new THREE.Group();
  const mesh = solid(group, 'traffic_cone_mesh', 'traffic_cone', palette({ accent: color, trim: 0xffffff }), buildCone);
  return finalizeAsset(group, {
    assetId: 'traffic_cone',
    category: 'environment',
    physics: { bodyType: 'dynamic', mass: 3.2, hardness: 0.8, breakThreshold: Infinity, friction: 0.9, restitution: 0.25 },
    colliders: [
      { ...cuboidCollider([0.2, 0.0175, 0.2], [0, 0.0175, 0]), name: 'base', density: 1300 },
      { ...cylinderCollider(0.125, 0.12, [0, 0.155, 0]), name: 'cone', density: 160 },
      { ...cylinderCollider(0.085, 0.12, [0, 0.395, 0]), name: 'cone', density: 160 },
      { ...cylinderCollider(0.048, 0.11, [0, 0.625, 0]), name: 'cone', density: 160 },
    ],
    anchors: { grip_pivot: createAnchor(group, 'grip_pivot', [0, 0.72, 0]) },
    parts: { mesh },
    size: [0.4, 0.735, 0.4],
  });
}

/* ========================================================================== */
/* 7. ELEKTRİK DİREĞİ VE TELLER                                                */
/* ========================================================================== */

const POLE = Object.freeze({ height: 8.6, arm: 7.9, lampY: 6.4, lampZ: -1.75 });

function buildPole(b) {
  const { concrete, wood, steel, black, paint, terracotta } = SLOT;
  b.loft([{ y: 0, rx: 0.19 }, { y: 0.02, rx: 0.17 }, { y: POLE.height - 0.04, rx: 0.1 }, { y: POLE.height, rx: 0.08 }], { radial: 18, material: concrete });
  b.loft([{ y: 0, rx: 0.36 }, { y: 0.1, rx: 0.34, crease: true }, { y: 0.16, rx: 0.2 }], { radial: 18, material: concrete });
  for (const [y, half] of [[POLE.arm, 1.05], [POLE.arm - 0.75, 0.75]]) {
    box(b, wood, [half * 2, 0.13, 0.11], [0, y, -0.15], { c: 0.012 });
    for (const side of [-1, 1]) pipe(b, steel, 0.014, [[side * half * 0.62, y - 0.05, -0.15], [side * 0.08, y - 0.48, -0.1]], { radial: 6 });
    cylinder(b, steel, 'z', 0.02, 0.34, [0, y, -0.06], { radial: 6, faceted: true });
  }
  const insulator = (x, y) => {
    cylinder(b, steel, 'y', 0.012, 0.1, [x, y + 0.03, -0.15], { radial: 8 });
    b.loft([{ y: 0.05, rx: 0.045 }, { y: 0.075, rx: 0.05 }, { y: 0.09, rx: 0.03 }, { y: 0.115, rx: 0.045 }, { y: 0.135, rx: 0.028 }, { y: 0.17, rx: 0.03 }, { y: 0.18, rx: 0.018 }], { radial: 14, material: terracotta, matrix: at(x, y, -0.15) });
  };
  for (const x of [-0.95, 0.95, -0.35, 0.35]) insulator(x, POLE.arm + 0.02);
  // Trafo.
  b.loft([{ y: 0, rx: 0.22 }, { y: 0.04, rx: 0.25, crease: true }, { y: 0.7, rx: 0.25, crease: true }, { y: 0.76, rx: 0.2 }], { radial: 22, material: paint, matrix: at(0, 6.55, 0.4) });
  for (const side of [-1, 1]) {
    cylinder(b, terracotta, 'y', 0.035, 0.18, [side * 0.1, 7.38, 0.4], { radial: 10 });
    pipe(b, black, 0.011, [[side * 0.1, 7.46, 0.4], [side * 0.3, 7.75, 0.2], [side * 0.35, POLE.arm + 0.16, -0.13]], { radial: 5 });
  }
  for (const y of [6.7, 7.15]) box(b, steel, [0.16, 0.06, 0.2], [0, y, 0.15], { c: 0.006 });
  // Aydınlatma kolu ve başlığı.
  pipe(b, steel, 0.03, [[0, POLE.lampY - 0.35, -0.1], [0, POLE.lampY, -0.45], [0, POLE.lampY + 0.12, -1.0], [0, POLE.lampY + 0.12, -1.5]], { radial: 9, segments: 26 });
  b.loft([{ y: -0.36, rx: 0.05, rz: 0.04 }, { y: -0.25, rx: 0.12, rz: 0.065 }, { y: 0.2, rx: 0.13, rz: 0.06 }, { y: 0.32, rx: 0.07, rz: 0.03 }], { radial: 18, power: 3, material: black, matrix: at(0, POLE.lampY + 0.13, POLE.lampZ).multiply(AXIS.z).multiply(new THREE.Matrix4().makeRotationX(Math.PI)) });
  // Tırmanma çubukları ve sayaç kutusu.
  for (let k = 0; k < 9; k++) pipe(b, steel, 0.009, [[(k % 2 ? 1 : -1) * 0.12, 3 + k * 0.36, 0], [(k % 2 ? 1 : -1) * 0.3, 3 + k * 0.36, 0]], { radial: 5 });
  box(b, paint, [0.34, 0.48, 0.16], [0, 1.55, 0.23], { c: 0.02 });
  box(b, SLOT.hazard, [0.2, 0.12, 0.006], [0, 1.62, 0.313], { c: 0 });
}

/** Elektrik direği ve sokak lambası. Lambanın kolu -Z'ye, yola uzanır. */
export function createUtilityPole({ lampOn = false } = {}) {
  const group = new THREE.Group();
  const materials = palette({ paint: 0x8d969b });
  const mesh = solid(group, 'utility_pole_mesh', 'utility_pole', materials, buildPole);
  const lamp = new THREE.Mesh(
    cachedGeometry('environment:street_lamp', () => {
      const b = new MeshBuilder();
      b.loft([{ y: -0.03, rx: 0.07, rz: 0.17 }, { y: 0, rx: 0.1, rz: 0.22 }], { radial: 18, power: 3 });
      return b.build(PLAIN);
    }),
    lampMaterial(lampOn)
  );
  lamp.name = 'lamp';
  lamp.position.set(0, POLE.lampY + 0.075, POLE.lampZ);
  group.add(lamp);
  const anchors = { base_pivot: createAnchor(group, 'base_pivot'), lamp_point: createAnchor(group, 'lamp_point', [0, POLE.lampY, POLE.lampZ], [-HALF_PI, 0, 0]) };
  [-0.95, -0.35, 0.35, 0.95].forEach((x, k) => {
    anchors[`wire_${k + 1}`] = createAnchor(group, `wire_${k + 1}`, [x, POLE.arm + 0.19, -0.15]);
  });
  return finalizeAsset(group, {
    assetId: 'utility_pole',
    category: 'environment',
    physics: environmentPhysics(980, 7, 48000),
    colliders: [
      { ...cylinderCollider(0.15, POLE.height / 2, [0, POLE.height / 2, 0]), name: 'pole', density: 2300 },
      { ...cuboidCollider([1.05, 0.07, 0.06], [0, POLE.arm, -0.15]), name: 'crossarm', density: 700 },
      { ...cylinderCollider(0.25, 0.38, [0, 6.93, 0.4]), name: 'transformer', density: 1500 },
      { ...cuboidCollider([0.13, 0.07, 0.35], [0, POLE.lampY + 0.13, POLE.lampZ]), name: 'lamp', density: 400 },
    ],
    anchors,
    parts: { mesh, lamp },
    height: POLE.height,
    toppleable: true,
    lampOn,
  });
}

/** Sokak lambasını açıp kapatır; gerçek ışığı isterseniz lamp_point'e siz ekleyin. */
export function setStreetLamp(pole, on) {
  pole.userData.lampOn = on;
  pole.userData.parts.lamp.material = lampMaterial(on);
}

/** İki direk arasında sarkan dört tel. Direklerle aynı sahneye, dönüşümsüz ekleyin. */
export function createPowerLine(poleA, poleB, { sag = 0.55 } = {}) {
  const group = new THREE.Group();
  const wires = [1, 2, 3, 4].map((k) => {
    const wire = new THREE.Mesh(new THREE.BufferGeometry(), getMaterial('black_plastic'));
    wire.name = `wire_${k}`;
    group.add(wire);
    return wire;
  });
  finalizeAsset(group, {
    assetId: 'power_line',
    category: 'environment',
    physics: environmentPhysics(0, 2, Infinity),
    colliders: [],
    parts: Object.fromEntries(wires.map((wire) => [wire.name, wire])),
    line: { poles: [poleA, poleB], sag },
  });
  updatePowerLine(group);
  return group;
}

/** Direk sallanır ya da devrilirse telleri yeni yerlerine çeker. */
export function updatePowerLine(line) {
  const { poles, sag } = line.userData.line;
  const ends = poles.map((pole) => [1, 2, 3, 4].map((k) => {
    const anchor = pole.userData.anchors[`wire_${k}`];
    anchor.updateWorldMatrix(true, false);
    return vec(0, 0, 0).setFromMatrixPosition(anchor.matrixWorld);
  }));
  // Direkler ters bakıyorsa teller çaprazlanmasın.
  const crossed = ends[0][0].distanceTo(ends[1][0]) + ends[0][3].distanceTo(ends[1][3]) > ends[0][0].distanceTo(ends[1][3]) + ends[0][3].distanceTo(ends[1][0]) + 1e-6;
  for (let k = 0; k < 4; k++) {
    const from = ends[0][k];
    const to = ends[1][crossed ? 3 - k : k];
    const points = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16;
      const point = from.clone().lerp(to, t);
      point.y = Math.max(0.03, point.y - sag * 4 * t * (1 - t));
      return point;
    });
    const wire = line.userData.parts[`wire_${k + 1}`];
    wire.geometry.dispose();
    wire.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.011, 5, false);
  }
}

/* ========================================================================== */
/* 8. YOL VE KALDIRIM                                                          */
/* ========================================================================== */

export const ROAD_WIDTH = 7;
export const SIDEWALK_WIDTH = 1.8;
const ROAD_TOP = 0.02;
const SIDEWALK_TOP = 0.15;
const SLAB = 0.24;

function flat(b, slot, [w, d], [x, z], y = ROAD_TOP) {
  b.polygon([vec(x - w / 2, y, z - d / 2), vec(x + w / 2, y, z - d / 2), vec(x + w / 2, y, z + d / 2), vec(x - w / 2, y, z + d / 2)], { material: slot, facing: UP });
}

function manhole(b, x, z) {
  b.loft([{ y: ROAD_TOP - 0.01, rx: 0.36 }, { y: ROAD_TOP + 0.004, rx: 0.36 }], { radial: 26, material: SLOT.steel, matrix: at(x, 0, z) });
  for (let k = -3; k <= 3; k++) box(b, SLOT.black, [Math.sqrt(0.3 ** 2 - (k * 0.08) ** 2) * 2, 0.005, 0.025], [x, ROAD_TOP + 0.004, z + k * 0.08], { c: 0 });
}

function buildRoad(b, kind, length) {
  const half = ROAD_WIDTH / 2;
  const span = kind === 'intersection' ? ROAD_WIDTH : length;
  box(b, SLOT.asphalt, [span, SLAB, ROAD_WIDTH], [0, ROAD_TOP - SLAB / 2, 0], { c: 0 });
  const mark = (size, position) => flat(b, SLOT.marking, size, position, ROAD_TOP + 0.002);
  if (kind === 'intersection') {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        mark([0.9, 0.1], [sx * (half - 0.45), sz * (half - 0.2)]);
        mark([0.1, 0.9], [sx * (half - 0.2), sz * (half - 0.45)]);
      }
    }
    manhole(b, 0.9, -0.8);
    return;
  }
  for (const side of [-1, 1]) mark([span, 0.1], [0, side * (half - 0.2)]);
  if (kind === 'crosswalk') {
    const bars = Math.round((ROAD_WIDTH - 0.8) / 0.95);
    for (let k = 0; k < bars; k++) mark([2.6, 0.5], [0, (k - (bars - 1) / 2) * 0.95]);
    for (const side of [-1, 1]) mark([0.35, half - 0.45], [side * 2.2, (side * half) / 2]);
    return;
  }
  const dashes = Math.max(1, Math.round(span / 4));
  for (let k = 0; k < dashes; k++) mark([(span / dashes) * 0.5, 0.13], [((k + 0.5) / dashes - 0.5) * span, 0]);
  manhole(b, span * 0.28, 1.6);
  // Yama izi.
  flat(b, SLOT.room, [1.3, 0.035], [-span * 0.2, -1.45], ROAD_TOP + 0.0015);
  flat(b, SLOT.room, [0.035, 0.9], [-span * 0.2 + 0.65, -1.9], ROAD_TOP + 0.0015);
}

export const ROAD_KINDS = Object.freeze(['straight', 'crosswalk', 'intersection']);

/** Asfalt yol parçası; X boyunca uzanır, genişliği 7 m'dir. Kavşak 7 x 7 m karedir. */
export function createRoadModule({ kind = 'straight', length = 6 } = {}) {
  if (!ROAD_KINDS.includes(kind)) throw new Error(`createRoadModule: bilinmeyen tür "${kind}". Geçerli: ${ROAD_KINDS.join(', ')}`);
  if (kind === 'crosswalk' && length < 5) throw new Error('createRoadModule: yaya geçidi en az 5 m olmalı.');
  const group = new THREE.Group();
  const span = kind === 'intersection' ? ROAD_WIDTH : length;
  const mesh = solid(group, 'road_mesh', `road_${kind}:${Math.round(span * 1000)}`, palette(), (b) => buildRoad(b, kind, span));
  finalizeAsset(group, {
    assetId: `road_${kind}`,
    category: 'environment',
    physics: environmentPhysics(span * ROAD_WIDTH * SLAB * 2300, 7.5, Infinity, { friction: 0.95 }),
    colliders: [{ ...cuboidCollider([span / 2, SLAB / 2, ROAD_WIDTH / 2], [0, ROAD_TOP - SLAB / 2, 0]), name: 'road' }],
    anchors: { connect_left: createAnchor(group, 'connect_left', [-span / 2, 0, 0]), connect_right: createAnchor(group, 'connect_right', [span / 2, 0, 0]) },
    parts: { mesh },
    size: [span, SLAB, ROAD_WIDTH],
  });
  return layFlat(group, mesh);
}

function buildSidewalk(b, kind, length) {
  const { concrete, trim } = SLOT;
  const half = SIDEWALK_WIDTH / 2;
  const ramp = kind === 'ramp';
  const corner = kind === 'corner';
  const span = corner ? SIDEWALK_WIDTH : length;
  const curb = 0.16;
  // Rampada bordür yola iner, üst yüz evin tarafında kaldırım kotuna çıkar.
  const heightAt = (z) => (ramp ? mix(ROAD_TOP + 0.02, SIDEWALK_TOP, clamp((z + half) / (SIDEWALK_WIDTH * 0.8), 0, 1)) : SIDEWALK_TOP);
  const stones = Math.max(1, Math.round(span));
  for (let k = 0; k < stones; k++) {
    const w = span / stones;
    const h = heightAt(-half + curb / 2) + 0.012;
    box(b, trim, [w - 0.006, h + 0.12, curb], [-span / 2 + (k + 0.5) * w, (h - 0.12) / 2, -half + curb / 2], { c: 0.018 });
  }
  if (corner) {
    for (let k = 0; k < 2; k++) {
      const d = (SIDEWALK_WIDTH - curb) / 2;
      box(b, trim, [curb, SIDEWALK_TOP + 0.132, d - 0.006], [-half + curb / 2, (SIDEWALK_TOP + 0.012 - 0.12) / 2, -half + curb + (k + 0.5) * d], { c: 0.018 });
    }
  }
  const x0 = -span / 2 + (corner ? curb : 0);
  const columns = Math.max(1, Math.round((span / 2 - x0) / 0.41));
  const rows = 4;
  const w = (span / 2 - x0) / columns;
  const d = (SIDEWALK_WIDTH - curb) / rows;
  // Parkelerin altındaki koyu derz tabanı.
  const profile = [0, 1].map((side) => -half + curb + side * (SIDEWALK_WIDTH - curb));
  b.polygon([vec(x0, heightAt(profile[0]) - 0.012, profile[0]), vec(span / 2, heightAt(profile[0]) - 0.012, profile[0]), vec(span / 2, heightAt(profile[1]) - 0.012, profile[1]), vec(x0, heightAt(profile[1]) - 0.012, profile[1])], { material: SLOT.room, facing: UP });
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const z = profile[0] + (j + 0.5) * d;
      const tilt = Math.atan2(heightAt(z + d / 2) - heightAt(z - d / 2), d);
      box(b, concrete, [w - 0.01, 0.04, d - 0.01], [x0 + (i + 0.5) * w, (heightAt(z + d / 2) + heightAt(z - d / 2)) / 2 - 0.02, z], { rx: -tilt, c: 0.006, omit: ['-y'] });
    }
  }
  // Dış kenarlar.
  for (const side of [-1, 1]) {
    if (corner && side < 0) continue;
    const x = (side * span) / 2;
    b.polygon([vec(x, -0.12, profile[0]), vec(x, -0.12, half), vec(x, SIDEWALK_TOP - 0.01, half), vec(x, heightAt(profile[0]) - 0.012, profile[0])], { material: concrete, facing: vec(side, 0, 0) });
  }
  b.polygon([vec(-span / 2, -0.12, half), vec(span / 2, -0.12, half), vec(span / 2, SIDEWALK_TOP - 0.01, half), vec(-span / 2, SIDEWALK_TOP - 0.01, half)], { material: concrete, facing: OUT });
}

export const SIDEWALK_KINDS = Object.freeze(['straight', 'ramp', 'corner']);

/** Parke kaldırım. straight, ramp (araç girişi), corner (1,8 x 1,8 m, bordürü -Z ve -X'te). */
export function createSidewalkModule({ kind = 'straight', length = 6 } = {}) {
  if (!SIDEWALK_KINDS.includes(kind)) throw new Error(`createSidewalkModule: bilinmeyen tür "${kind}". Geçerli: ${SIDEWALK_KINDS.join(', ')}`);
  const group = new THREE.Group();
  const span = kind === 'corner' ? SIDEWALK_WIDTH : length;
  const mesh = solid(group, 'sidewalk_mesh', `sidewalk_${kind}:${Math.round(span * 1000)}`, palette({ trim: 0xd9d8d2 }), (b) => buildSidewalk(b, kind, span));
  const colliders = [];
  if (kind === 'ramp') {
    const run = SIDEWALK_WIDTH * 0.8;
    const rise = SIDEWALK_TOP - ROAD_TOP - 0.02;
    const tilt = Math.atan2(rise, run);
    const half = Math.hypot(run, rise) / 2;
    const middle = [(ROAD_TOP + 0.02 + SIDEWALK_TOP) / 2, -SIDEWALK_WIDTH / 2 + run / 2];
    colliders.push(
      { ...cuboidCollider([span / 2, 0.1, half], [0, middle[0] - 0.1 * Math.cos(tilt), middle[1] + 0.1 * Math.sin(tilt)], [-tilt, 0, 0]), name: 'ramp' },
      { ...cuboidCollider([span / 2, 0.135, SIDEWALK_WIDTH * 0.1], [0, SIDEWALK_TOP - 0.135, SIDEWALK_WIDTH * 0.4]), name: 'sidewalk' }
    );
  } else {
    colliders.push({ ...cuboidCollider([span / 2, 0.135, SIDEWALK_WIDTH / 2], [0, SIDEWALK_TOP - 0.135, 0]), name: 'sidewalk' });
  }
  finalizeAsset(group, {
    assetId: `sidewalk_${kind}`,
    category: 'environment',
    physics: environmentPhysics(span * SIDEWALK_WIDTH * 0.27 * 2300, 7.5, Infinity, { friction: 0.9 }),
    colliders,
    anchors: { connect_left: createAnchor(group, 'connect_left', [-span / 2, 0, 0]), connect_right: createAnchor(group, 'connect_right', [span / 2, 0, 0]) },
    parts: { mesh },
    size: [span, 0.27, SIDEWALK_WIDTH],
  });
  return layFlat(group, mesh);
}

/* ========================================================================== */
/* 9. MAHALLE DÜZENİ                                                           */
/* ========================================================================== */

export const LOT = Object.freeze({ width: 24, depth: 21 });

/**
 * Hazır mahalle: ortada boş arsa (24 x 21 m, merkezi orijinde), önünde (-Z) yol,
 * iki yanında ve karşıda evler, arkada ağaçlar, çevrede çit ve malzeme.
 *
 * userData.assets, tek tek gövde kurulacak bütün modellerin listesidir
 * (AssetPhysics.add hepsini kurar). parts.lot arsanın düz toprak
 * yüzeyidir; kazılabilir arazinizi koyunca gizleyin.
 */
export function createNeighborhood({ fence = true, supplies = true, ground = true, seed = 0 } = {}) {
  const group = new THREE.Group();
  const assets = [];
  const random = createRandom(2024 + Math.abs(Math.floor(seed)) * 101);
  const put = (asset, x, z, turn = 0, y = 0) => {
    asset.position.set(x, y, z);
    asset.rotation.y += turn;
    group.add(asset);
    assets.push(asset);
    return asset;
  };
  const front = -LOT.depth / 2;
  const nearWalk = front - 0.1 - SIDEWALK_WIDTH / 2;
  const roadZ = nearWalk - SIDEWALK_WIDTH / 2 - ROAD_WIDTH / 2;
  const farWalk = roadZ - ROAD_WIDTH / 2 - SIDEWALK_WIDTH / 2;
  const reach = 36;

  for (let k = 0; k < 6; k++) put(createRoadModule({ kind: k === 4 ? 'crosswalk' : 'straight', length: 12 }), -reach + 6 + k * 12, roadZ);
  put(createRoadModule({ kind: 'intersection' }), reach + ROAD_WIDTH / 2, roadZ);
  for (let k = 0; k < 12; k++) {
    const x = -reach + 3 + k * 6;
    put(createSidewalkModule({ kind: k === 5 || k === 6 ? 'ramp' : 'straight' }), x, nearWalk);
    put(createSidewalkModule(), x, farWalk, Math.PI);
  }

  const near = (house) => front - 0.1 - house.userData.footprint.front;
  const far = (house) => farWalk - SIDEWALK_WIDTH / 2 + house.userData.footprint.front;
  const homes = [
    [createTwoStoryHouse(), -(LOT.width / 2 + 8.6), near, 0],
    [createSingleStoryHouse(), LOT.width / 2 + 9.1, near, 0],
    [createSingleStoryHouse({ doorColor: 0x7a2e22 }), -20, far, Math.PI],
    [createTwoStoryHouse({ wallColor: 0xcfe0dc, doorColor: 0x2c3e50 }), 0, far, Math.PI],
    [createTwoStoryHouse({ wallColor: 0xe9b99a, doorColor: 0x3b2a20 }), 20, far, Math.PI],
  ];
  for (const [house, x, line, turn] of homes) put(house, x, line(house), turn);

  // Arka sıra ağaçlar ve sokak ağaçları.
  const kinds = ['pine', 'oak', 'poplar'];
  for (let k = 0; k < 13; k++) put(createTree(kinds[(k * 2 + seed) % 3], { seed: k }), -33 + k * 5.5 + (random() - 0.5) * 2, 15.5 + random() * 5);
  for (const [kind, x, z] of [['poplar', -30, 4], ['poplar', -30, -1.5], ['oak', 31, 5], ['pine', 32, -2], ['pine', -30.5, -38], ['oak', 10, -44], ['oak', -10, -45], ['pine', 30.5, -36], ['poplar', 31, -42]]) {
    put(createTree(kind, { seed: Math.floor(random() * 9) }), x, z);
  }

  const poles = [-27, -5, 17].map((x) => put(createUtilityPole(), x, farWalk - 0.45, Math.PI));
  group.updateMatrixWorld(true);
  const lines = [0, 1].map((k) => createPowerLine(poles[k], poles[k + 1]));
  group.add(...lines);

  if (fence) {
    const panels = LOT.width / FENCE.length;
    for (let k = 0; k < panels; k++) {
      const x = -LOT.width / 2 + (k + 0.5) * FENCE.length;
      put(createSiteFence(), x, LOT.depth / 2, Math.PI);
      // Önde iş makinaları için 6 m giriş açık kalır.
      if (Math.abs(x) > 3) put(createSiteFence({ sign: Math.abs(x) < 5 }), x, front + 0.35);
    }
    for (let k = 0; k < LOT.depth / FENCE.length; k++) {
      const z = LOT.depth / 2 - (k + 0.5) * FENCE.length;
      put(createSiteFence(), -LOT.width / 2 - 0.35, z, HALF_PI);
      put(createSiteFence(), LOT.width / 2 + 0.35, z, -HALF_PI);
    }
  }
  if (supplies) {
    [['brick', -9.8, 8.6, 0.05], ['brick', -8.2, 8.7, -0.04], ['aac', -6.4, 8.6, 0.03], ['cement', -4.7, 8.6, 0], ['wood', -9.0, 6.6, 0.02], ['bordex', -5.2, 6.5, 0], ['rebar', -9.0, 5.2, 0.03]].forEach(([kind, x, z, turn], k) =>
      put(createMaterialStack({ kind, seed: k }), x, z, turn)
    );
    put(createMaterialStack({ kind: 'sand' }), 9.4, 8.0);
    put(createMaterialStack({ kind: 'gravel', seed: 1 }), 6.2, 8.2);
    for (let k = 0; k < 4; k++) put(createWoodenPallet(), -2.6, 8.7, k * 0.04, k * (PALLET.height + 0.002));
    for (const x of [-3.6, 3.6]) {
      put(createTrafficCone(), x, front - 0.28, random(), SIDEWALK_TOP);
      put(createTrafficCone(), x * 1.05, front + 1.2, random());
    }
  }

  const parts = {};
  if (ground) {
    parts.lot = solid(group, 'lot', 'lot_surface', palette(), (b) => flat(b, SLOT.soil, [LOT.width + 0.4, LOT.depth + 0.2], [0, 0], 0));
    // Çimen zemin: arsa boş bırakılır, yol ve evlerin altından geçer.
    parts.ground = solid(group, 'ground', 'neighborhood_ground', palette(), (b) => {
      const [x0, x1, z0, z1] = [-LOT.width / 2 - 0.2, LOT.width / 2 + 0.2, -LOT.depth / 2 - 0.1, LOT.depth / 2 + 0.1];
      const size = 70;
      const quad = (ax, bx, az, bz) => flat(b, SLOT.grass, [bx - ax, bz - az], [(ax + bx) / 2, (az + bz) / 2], 0);
      quad(-size, size, z1, size);
      quad(-size, size, -size, z0);
      quad(-size, x0, z0, z1);
      quad(x1, size, z0, z1);
    });
  }
  const flats = assets.filter((asset) => /^(road|sidewalk)_/.test(asset.userData.assetId)).map((asset) => asset.userData.parts.mesh);
  finalizeAsset(group, {
    assetId: 'neighborhood',
    category: 'environment',
    physics: environmentPhysics(0, 1.5, Infinity),
    colliders: ground
      ? [
          // Arsanın zemini ayrıdır: kazılabilir araziye geçince yalnızca 'lot' çıkarılır.
          { ...cuboidCollider([LOT.width / 2 + 0.2, 0.5, LOT.depth / 2 + 0.1], [0, -0.5, 0]), name: 'lot' },
          ...[-1, 1].map((side) => ({ ...cuboidCollider([70, 0.5, (70 - LOT.depth / 2 - 0.1) / 2], [0, -0.5, (side * (70 + LOT.depth / 2 + 0.1)) / 2]), name: 'ground' })),
          ...[-1, 1].map((side) => ({ ...cuboidCollider([(70 - LOT.width / 2 - 0.2) / 2, 0.5, LOT.depth / 2 + 0.1], [(side * (70 + LOT.width / 2 + 0.2)) / 2, -0.5, 0]), name: 'ground' })),
        ]
      : [],
    anchors: {
      lot_center: createAnchor(group, 'lot_center'),
      gate_anchor: createAnchor(group, 'gate_anchor', [0, 0, front - 0.5]),
      machine_parking: createAnchor(group, 'machine_parking', [6.5, 0, -2], [0, 0, 0]),
      spawn_point: createAnchor(group, 'spawn_point', [0, 0, front + 2.5], [0, Math.PI, 0]),
    },
    parts,
    assets,
    powerLines: lines,
    lot: { ...LOT },
  });
  return layFlat(group, ...flats, ...Object.values(parts));
}

/** Şehir binalarının parçaları da aynı yapı taşlarından kurulur (izmir/Blocks.js). */
export const HOUSE_KIT = Object.freeze({ SLOT, box, cylinder, wallMatrix, tunnel, railing, solid, palette, solarHeater, satelliteDish, airConditioner });
