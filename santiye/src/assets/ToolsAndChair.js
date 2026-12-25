/**
 * ToolsAndChair.js
 * ---------------------------------------------------------------------------
 * El aletleri ve müteahhit sandalyesi. Hepsi hem dünyada hem FPS elde kullanılır.
 *
 *   createTrowel()            Hotbar 2   setTrowelLoad(trowel, 0..1)
 *   createSledgehammer()      Hotbar 3   anchors.hit_point
 *   createCuttingSaw()        Hotbar 8   updateCuttingSaw(saw, dt, running)
 *   createShovel()            Hotbar 9   setShovelLoad(shovel, 0..1)
 *   createContractorChair()   Hotbar 0   anchors.seat_anchor, anchors.look_direction
 *
 * YÖN KURALI
 *  - İleri yön -Z'dir (Three.js kamerasıyla aynı), +Y yukarı, sağ taraf +X.
 *  - Aletlerin orijini sağ elin kavradığı noktadır (grip_pivot). Aleti savurmak için
 *    yalnızca group'u (ya da viewmodel'in `swing` düğümünü) döndürmek yeterlidir.
 *  - `grip_left`: iki elle tutulan aletlerde sol elin yeri.
 *  - Sandalyenin orijini zemindedir; oturan kişi -Z yönüne bakar.
 *
 * EK VERİLER
 *  - userData.viewmodel : FPS kamera uzayındaki duruş (mountViewmodel kullanır)
 *  - userData.carry     : başka oyuncuların gördüğü işçinin elindeki duruş; karakterin
 *                         ayak orijinine göredir (WorkerCharacter 'hold' pozu kullanır)
 */

import * as THREE from 'three';
import {
  MeshBuilder,
  cachedGeometry,
  createAnchor,
  cuboidCollider,
  cylinderCollider,
  finalizeAsset,
} from './BuildingMaterials.js';
import {
  createRandom,
  getMaterial,
  getPaintMaterial,
  getTileMeters,
  getWetnessMaterial,
} from './ProceduralTextures.js';

const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (value) => Math.min(1, Math.max(0, value));
const HALF_PI = Math.PI / 2;

/** loft() ekseni +Y'dir; bu matris onu -Z'ye (ileri) yatırır. */
const FORWARD = new THREE.Matrix4().makeRotationX(-HALF_PI);
const forwardAt = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(FORWARD);
/** Y eksenli silindiri X eksenine yatırır. */
const sidewaysAt = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationZ(-HALF_PI));

function addMesh(parent, name, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  parent.add(mesh);
  return mesh;
}

/** Damarı sap boyunca akan ahşap: X ekseninde kaplanır, sonra yerine döndürülür. */
function woodHandle(sections, placement, options) {
  const alongX = new THREE.Matrix4().makeRotationZ(-HALF_PI);
  const geometry = new MeshBuilder().loft(sections, { radial: 12, ...options, matrix: alongX }).build(getTileMeters('wood_grain'));
  return geometry.applyMatrix4(placement.clone().multiply(alongX.clone().invert()));
}

function toolPhysics(mass, hardness, extra) {
  return { bodyType: 'dynamic', mass, hardness, breakThreshold: Infinity, friction: 0.6, restitution: 0.12, ccdEnabled: true, ...extra };
}

const STEEL_DENSITY = 7850;
const WOOD_DENSITY = 700;

/* ========================================================================== */
/* 1. MALA (Hotbar 2)                                                          */
/* ========================================================================== */

const TROWEL = Object.freeze({ bladeY: -0.055, heel: -0.135, tip: -0.4, halfWidth: 0.064 });

/** Mala ağzının plan yarı genişliği; u = 0 topuk, u = 1 uç. */
function trowelHalfWidth(u) {
  const shoulder = 0.55 + 0.45 * Math.sin(Math.min(1, u / 0.16) * HALF_PI);
  const taper = u < 0.16 ? 1 : 1 - Math.pow((u - 0.16) / 0.84, 1.35) * 0.93;
  return TROWEL.halfWidth * shoulder * taper;
}

function buildTrowelSteel() {
  const builder = new MeshBuilder();
  const rows = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const row = [];
    for (let j = 0; j <= 6; j++) {
      const v = (j / 6) * 2 - 1;
      row.push(vec(v * trowelHalfWidth(u), TROWEL.bladeY + 0.003 * v * v - 0.004 * Math.sin(u * Math.PI), TROWEL.heel + (TROWEL.tip - TROWEL.heel) * u));
    }
    rows.push(row);
  }
  builder.shell(rows, vec(0, -0.0018, 0));
  // Kuğu boynu: saptan inip ağza kaynaklanır.
  builder.tube([vec(0, 0, -0.062), vec(0, 0, -0.098), vec(0, -0.016, -0.12), vec(0, -0.046, -0.136), vec(0, -0.0535, -0.165), vec(0, -0.0545, -0.2)], 0.0058, { segments: 22 });
  builder.loft(
    [
      { y: 0, rx: 0.02, rz: 0.012 },
      { y: 0.004, rx: 0.017, rz: 0.01 },
      { y: 0.007, rx: 0.009, rz: 0.006 },
    ],
    { radial: 12, matrix: new THREE.Matrix4().makeTranslation(0, TROWEL.bladeY - 0.0022, -0.176) }
  );
  // Sap bileziği.
  builder.loft(
    [
      { y: 0.052, rx: 0.0148 },
      { y: 0.054, rx: 0.0158, crease: true },
      { y: 0.07, rx: 0.0142, crease: true },
      { y: 0.073, rx: 0.0105 },
    ],
    { radial: 14, matrix: FORWARD }
  );
  return builder.build(getTileMeters('steel_brushed'));
}

function buildTrowelHandle() {
  return woodHandle(
    [
      { y: -0.07, rx: 0.009 },
      { y: -0.067, rx: 0.0145 },
      { y: -0.058, rx: 0.0178 },
      { y: -0.035, rx: 0.0182 },
      { y: 0, rx: 0.0168 },
      { y: 0.03, rx: 0.0152 },
      { y: 0.054, rx: 0.0142 },
    ],
    FORWARD
  );
}

function buildTrowelMortar() {
  const random = createRandom(881);
  const phases = [random() * 6, random() * 6, random() * 6];
  const rings = 9;
  const segments = 18;
  const rows = [];
  for (let i = 0; i <= rings; i++) {
    const r = i / rings;
    const row = [];
    for (let k = 0; k < segments; k++) {
      const angle = (k / segments) * Math.PI * 2;
      const u = 0.4 + Math.cos(angle) * r * 0.31;
      const x = Math.sin(angle) * r * trowelHalfWidth(u) * 0.84;
      const z = TROWEL.heel + (TROWEL.tip - TROWEL.heel) * u;
      const lump = 1 + 0.16 * Math.sin(angle * 2 + r * 5 + phases[0]) + 0.1 * Math.sin(angle * 5 + phases[1]) + 0.08 * Math.sin(r * 11 + phases[2]);
      row.push(vec(x, 0.036 * Math.pow(1 - r * r, 0.7) * (r === 0 ? 1 + 0.08 * Math.sin(phases[2]) : lump), z));
    }
    rows.push(row);
  }
  return new MeshBuilder().grid(rows, { closed: true }).build(getTileMeters('mortar'));
}

/**
 * Tuğlacı malası.
 * @param {{loaded?: boolean}} [options] loaded: üzerinde harç topağıyla başlar.
 */
export function createTrowel({ loaded = false } = {}) {
  const group = new THREE.Group();
  const steel = addMesh(group, 'trowel_steel', cachedGeometry('trowel_steel', buildTrowelSteel), getMaterial('steel_brushed'));
  const handle = addMesh(group, 'trowel_handle', cachedGeometry('trowel_handle', buildTrowelHandle), getMaterial('wood_grain'));
  const pile = addMesh(group, 'mortar_pile', cachedGeometry('trowel_mortar', buildTrowelMortar), getWetnessMaterial('mortar', 1));
  pile.position.y = TROWEL.bladeY - 0.002;
  finalizeAsset(group, {
    assetId: 'trowel',
    category: 'tool',
    physics: toolPhysics(0.45, 7),
    colliders: [
      { ...cylinderCollider(0.017, 0.066, [0, 0, -0.001], [HALF_PI, 0, 0]), density: 1400 },
      { ...cuboidCollider([0.05, 0.003, 0.125], [0, TROWEL.bladeY - 0.001, -0.262]), density: 1900 },
    ],
    anchors: {
      grip_pivot: createAnchor(group, 'grip_pivot'),
      mortar_apply_point: createAnchor(group, 'mortar_apply_point', [0, TROWEL.bladeY - 0.004, -0.26]),
      blade_tip: createAnchor(group, 'blade_tip', [0, TROWEL.bladeY, TROWEL.tip]),
    },
    parts: { blade: steel, handle, mortar_pile: pile },
    load: 0,
    viewmodel: { position: [0.2, -0.17, -0.34], rotationEuler: [0.34, 0.3, 0.12], scale: 1 },
    carry: { position: [0.24, 1.02, -0.34], rotationEuler: [0.1, 0.15, 0] },
  });
  setTrowelLoad(group, loaded ? 1 : 0);
  return group;
}

/** Maladaki harç miktarı, 0 (boş, topak gizli) ile 1 arasında. */
export function setTrowelLoad(trowel, amount) {
  const load = clamp01(amount);
  const pile = trowel.userData.parts.mortar_pile;
  trowel.userData.load = load;
  pile.visible = load > 0.02;
  pile.scale.y = 0.35 + load * 0.65;
}

/* ========================================================================== */
/* 2. BALYOZ (Hotbar 3)                                                        */
/* ========================================================================== */

const SLEDGE = Object.freeze({ headY: 0.62, headHalf: 0.085, butt: -0.13 });

function buildSledgeHead() {
  const builder = new MeshBuilder();
  const h = SLEDGE.headHalf;
  builder.loft(
    [
      { y: -h, rx: 0.026 },
      { y: -h + 0.005, rx: 0.0325 },
      { y: -h + 0.026, rx: 0.0325 },
      { y: -h + 0.034, rx: 0.029 },
      { y: -0.028, rx: 0.0315 },
      { y: 0.028, rx: 0.0315 },
      { y: h - 0.034, rx: 0.029 },
      { y: h - 0.026, rx: 0.0325 },
      { y: h - 0.005, rx: 0.0325 },
      { y: h, rx: 0.026 },
    ],
    { radial: 8, faceted: true, matrix: forwardAt(0, SLEDGE.headY, 0) }
  );
  // Sap yuvası yanakları ve üstteki kama.
  builder.chamferedBox(0.046, 0.074, 0.05, 0.006, { matrix: new THREE.Matrix4().makeTranslation(0, SLEDGE.headY, 0) });
  builder.chamferedBox(0.006, 0.01, 0.026, 0.001, { matrix: new THREE.Matrix4().makeTranslation(0, SLEDGE.headY + 0.043, 0) });
  return builder.build(getTileMeters('steel_raw'));
}

function buildSledgeHandle() {
  return woodHandle(
    [
      { y: SLEDGE.butt, rx: 0.014, rz: 0.017 },
      { y: SLEDGE.butt + 0.006, rx: 0.0185, rz: 0.0225 },
      { y: SLEDGE.butt + 0.03, rx: 0.0185, rz: 0.0225 },
      { y: -0.06, rx: 0.0155, rz: 0.0195 },
      { y: 0.1, rx: 0.0152, rz: 0.019 },
      { y: 0.36, rx: 0.0165, rz: 0.0205 },
      { y: 0.52, rx: 0.0158, rz: 0.0195 },
      { y: SLEDGE.headY + 0.04, rx: 0.0145, rz: 0.018 },
    ],
    new THREE.Matrix4()
  );
}

function buildSledgeGrip() {
  const builder = new MeshBuilder();
  const sections = [{ y: -0.082, rx: 0.0168, rz: 0.0208 }];
  for (let i = 0; i < 9; i++) {
    const y = -0.078 + i * 0.0175;
    sections.push({ y, rx: 0.0192, rz: 0.0232 }, { y: y + 0.011, rx: 0.0192, rz: 0.0232 }, { y: y + 0.0142, rx: 0.0176, rz: 0.0216 });
  }
  sections.push({ y: 0.084, rx: 0.0162, rz: 0.0202 });
  builder.loft(sections, { radial: 12 });
  // Iskalanan vuruşlarda sapı koruyan lastik.
  builder.loft(
    [
      { y: 0.5, rx: 0.0168, rz: 0.0206 },
      { y: 0.506, rx: 0.0215, rz: 0.0255 },
      { y: 0.57, rx: 0.0232, rz: 0.0275 },
      { y: 0.583, rx: 0.021, rz: 0.025 },
    ],
    { radial: 12 }
  );
  return builder.build([1, 1]);
}

/** 5 kg balyoz. Vuran yüz -Z'ye bakar; `hit_point` tam o yüzün ortasındadır. */
export function createSledgehammer() {
  const group = new THREE.Group();
  const head = addMesh(group, 'sledge_head', cachedGeometry('sledge_head', buildSledgeHead), getMaterial('steel_raw'));
  const handle = addMesh(group, 'sledge_handle', cachedGeometry('sledge_handle', buildSledgeHandle), getMaterial('wood_grain'));
  const grip = addMesh(group, 'sledge_grip', cachedGeometry('sledge_grip', buildSledgeGrip), getMaterial('rubber'));
  const handleHalf = (SLEDGE.headY - 0.04 - SLEDGE.butt) / 2;
  return finalizeAsset(group, {
    assetId: 'sledgehammer',
    category: 'tool',
    physics: toolPhysics(5, 9.6, { restitution: 0.08 }),
    colliders: [
      { ...cuboidCollider([0.031, 0.031, SLEDGE.headHalf], [0, SLEDGE.headY, 0]), density: STEEL_DENSITY },
      { ...cylinderCollider(0.019, handleHalf, [0, SLEDGE.butt + handleHalf, 0]), density: WOOD_DENSITY },
    ],
    anchors: {
      grip_pivot: createAnchor(group, 'grip_pivot'),
      grip_left: createAnchor(group, 'grip_left', [0, 0.3, 0]),
      hit_point: createAnchor(group, 'hit_point', [0, SLEDGE.headY, -SLEDGE.headHalf]),
      hit_point_back: createAnchor(group, 'hit_point_back', [0, SLEDGE.headY, SLEDGE.headHalf], [0, Math.PI, 0]),
    },
    parts: { head, handle, grip },
    // Darbe enerjisi: 0.5 * headMass * v². v, hit_point'in iki kare arasındaki dünya hızıdır.
    strike: { headMass: 4.2, headRadius: 0.0325, swingAxis: [1, 0, 0], minSpeed: 2.5 },
    viewmodel: { position: [0.27, -0.42, -0.58], rotationEuler: [-0.12, 0.12, 0.22], scale: 0.95 },
    carry: { position: [0.17, 1.0, -0.27], rotationEuler: [-0.1, 0, 0.3] },
  });
}

/* ========================================================================== */
/* 3. KESME ALETİ (Hotbar 8)                                                   */
/* ========================================================================== */

const SAW = Object.freeze({ bladeY: -0.075, bladeZ: -0.53, radius: 0.155, guardFrom: 0.5, guardTo: 3.75 });

/** Yan görünümde (-Z ileri = 0, yukarı = 90°) bir açıdaki nokta. */
const sawPoint = (x, radius, angle) => vec(x, SAW.bladeY + Math.sin(angle) * radius, SAW.bladeZ - Math.cos(angle) * radius);

function buildSawBody() {
  const builder = new MeshBuilder(); // 0 boya, 1 siyah plastik, 2 çelik
  const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  builder.chamferedBox(0.17, 0.15, 0.22, 0.02, { material: 0, matrix: at(0, -0.075, -0.205) });
  builder.chamferedBox(0.13, 0.05, 0.17, 0.016, { material: 1, matrix: at(0, 0.016, -0.215) });
  builder.chamferedBox(0.18, 0.03, 0.2, 0.01, { material: 1, matrix: at(0, -0.16, -0.205) });
  // Soğutma kanatçıkları.
  for (let i = 0; i < 6; i++) {
    builder.chamferedBox(0.012, 0.085, 0.009, 0.002, { material: 1, matrix: at(0.087, -0.07, -0.132 - i * 0.02) });
  }
  // İpli çalıştırma kapağı ve kolu.
  builder.loft(
    [
      { y: 0, rx: 0.062 },
      { y: 0.012, rx: 0.06, crease: true },
      { y: 0.02, rx: 0.046, crease: true },
      { y: 0.024, rx: 0.02 },
    ],
    { radial: 20, material: 1, matrix: new THREE.Matrix4().makeTranslation(-0.082, -0.078, -0.2).multiply(new THREE.Matrix4().makeRotationZ(HALF_PI)) }
  );
  for (let k = 0; k < 8; k++) {
    const angle = (k / 8) * Math.PI * 2;
    builder.chamferedBox(0.005, 0.006, 0.022, 0.001, {
      material: 0,
      matrix: at(-0.1, -0.078 + Math.sin(angle) * 0.034, -0.2 - Math.cos(angle) * 0.034).multiply(new THREE.Matrix4().makeRotationX(-angle)),
    });
  }
  builder.chamferedBox(0.014, 0.014, 0.046, 0.004, { material: 1, matrix: at(-0.086, 0.004, -0.15) });
  // Yakıt kapağı ve egzoz.
  builder.loft([{ y: 0, rx: 0.02 }, { y: 0.013, rx: 0.019, crease: true }, { y: 0.016, rx: 0.014 }], { radial: 10, material: 1, matrix: at(0.045, 0.04, -0.165) });
  builder.chamferedBox(0.05, 0.05, 0.03, 0.006, { material: 2, matrix: at(0.052, -0.11, -0.322) });
  builder.tube([vec(0.062, -0.11, -0.335), vec(0.084, -0.115, -0.345), vec(0.104, -0.12, -0.348)], 0.009, { material: 2 });
  // Arka tutamak halkası; üst çubuk orijinden (sağ el) geçer.
  builder.tube(
    [vec(0, 0.012, -0.135), vec(0, 0.003, -0.07), vec(0, 0, 0), vec(0, -0.008, 0.052), vec(0, -0.05, 0.078), vec(0, -0.105, 0.062), vec(0, -0.14, 0.01), vec(0, -0.152, -0.115)],
    0.0165,
    { radial: 10, segments: 36, material: 1 }
  );
  builder.chamferedBox(0.012, 0.022, 0.034, 0.003, { material: 0, matrix: at(0, -0.024, -0.038) });
  builder.chamferedBox(0.011, 0.01, 0.05, 0.003, { material: 0, matrix: at(0, 0.019, -0.01) });
  // Ön tutamak kemeri (sol el).
  builder.tube(
    [vec(-0.108, -0.155, -0.27), vec(-0.116, -0.06, -0.282), vec(-0.108, 0.055, -0.298), vec(-0.062, 0.1, -0.305), vec(0.062, 0.1, -0.305), vec(0.1, 0.06, -0.298), vec(0.1, -0.02, -0.29), vec(0.07, -0.05, -0.285)],
    0.0125,
    { radial: 10, segments: 44, material: 1 }
  );
  // Kayış kolu: motordan disk göbeğine.
  const reach = SAW.bladeZ + 0.29;
  builder.chamferedBox(0.03, 0.074, Math.abs(reach) + 0.07, 0.01, { material: 0, matrix: at(0.05, SAW.bladeY, -0.29 + reach / 2) });
  builder.chamferedBox(0.012, 0.05, Math.abs(reach) + 0.02, 0.005, { material: 1, matrix: at(0.067, SAW.bladeY, -0.29 + reach / 2) });
  builder.loft([{ y: 0.03, rx: 0.038 }, { y: 0.068, rx: 0.038, crease: true }, { y: 0.074, rx: 0.03 }], { radial: 16, material: 1, matrix: sidewaysAt(0, SAW.bladeY, SAW.bladeZ) });
  for (const z of [-0.33, -0.42]) {
    builder.loft([{ y: 0.06, rx: 0.007 }, { y: 0.077, rx: 0.007 }], { radial: 6, faceted: true, material: 2, matrix: sidewaysAt(0, SAW.bladeY, z) });
  }
  return builder.build([[1, 1], [1, 1], getTileMeters('steel_brushed')]);
}

function buildSawGuard() {
  const builder = new MeshBuilder();
  // Ters U profil: (x, yarıçap) kapalı halka, saat yönü sabit.
  const outer = SAW.radius + 0.018;
  const profile = [[-0.026, 0.075], [-0.026, outer - 0.008], [-0.018, outer], [0.018, outer], [0.026, outer - 0.008], [0.026, 0.075], [0.022, 0.075], [0.022, outer - 0.011], [-0.022, outer - 0.011], [-0.022, 0.075]];
  const steps = 26;
  const ring = (i) => {
    const angle = SAW.guardFrom + ((SAW.guardTo - SAW.guardFrom) * i) / steps;
    return profile.map(([x, radius]) => sawPoint(x, radius, angle));
  };
  for (let i = 0; i < steps; i++) {
    const a = ring(i);
    const b = ring(i + 1);
    for (let k = 0; k < profile.length; k++) {
      const n = (k + 1) % profile.length;
      builder.polygon([a[k], b[k], b[n], a[n]]);
    }
  }
  for (const [end, sign] of [[ring(0), 1], [ring(steps), -1]]) {
    const angle = sign > 0 ? SAW.guardFrom : SAW.guardTo;
    const facing = vec(0, -Math.cos(angle) * sign, -Math.sin(angle) * sign);
    for (const quad of [[0, 1, 8, 9], [1, 2, 3, 4, 7, 8], [4, 5, 6, 7]]) builder.polygon(quad.map((k) => end[k]), { facing });
  }
  return builder.build(getTileMeters('hazard_stripes'));
}

function buildSawBlade() {
  const builder = new MeshBuilder(); // 0 disk, 1 elmas soket
  const turn = new THREE.Matrix4().makeRotationY(HALF_PI);
  const core = 0.143;
  const disc = new THREE.Shape().absarc(0, 0, core, 0, Math.PI * 2, false);
  for (let k = 0; k < 8; k++) {
    const angle = (k / 8) * Math.PI * 2;
    disc.holes.push(new THREE.Path().absarc(Math.cos(angle) * 0.095, Math.sin(angle) * 0.095, k % 2 ? 0.007 : 0.011, 0, Math.PI * 2, true));
  }
  const plate = new THREE.ExtrudeGeometry(disc, { depth: 0.0024, bevelEnabled: false, curveSegments: 32 });
  plate.translate(0, 0, -0.0012);
  builder.geometry(plate, { material: 0, matrix: turn });
  plate.dispose();

  const count = 18;
  const pitch = (Math.PI * 2) / count;
  for (let k = 0; k < count; k++) {
    const from = k * pitch + 0.03;
    const to = (k + 1) * pitch - 0.03;
    const segment = new THREE.Shape();
    segment.absarc(0, 0, SAW.radius, from, to, false);
    segment.absarc(0, 0, core - 0.003, to, from, true);
    const block = new THREE.ExtrudeGeometry(segment, { depth: 0.0038, bevelEnabled: false, curveSegments: 3 });
    block.translate(0, 0, -0.0019);
    builder.geometry(block, { material: 1, matrix: turn });
    block.dispose();
  }
  // Göbek flanşı ve somun.
  builder.loft([{ y: -0.008, rx: 0.028 }, { y: -0.005, rx: 0.033 }, { y: 0.03, rx: 0.033 }], { radial: 18, material: 0, matrix: sidewaysAt(0, 0, 0) });
  builder.loft([{ y: -0.018, rx: 0.0125 }, { y: -0.008, rx: 0.0125 }], { radial: 6, faceted: true, material: 0, matrix: sidewaysAt(0, 0, 0) });
  return builder.build([getTileMeters('steel_brushed'), getTileMeters('steel_raw')]);
}

/**
 * Elmas diskli motorlu kesici. Disk tutamakla aynı X = 0 düzlemindedir: oyuncunun
 * baktığı dikey çizgi, kesim çizgisidir.
 *
 * Kesim düzlemi: nokta = cut_point dünya konumu, normal = cut_point'in yerel X ekseni.
 */
export function createCuttingSaw() {
  const group = new THREE.Group();
  const body = addMesh(group, 'saw_body', cachedGeometry('saw_body', buildSawBody), [
    getPaintMaterial(0xe8651a),
    getMaterial('black_plastic'),
    getMaterial('steel_brushed'),
  ]);
  const guard = addMesh(group, 'saw_guard', cachedGeometry('saw_guard', buildSawGuard), getMaterial('hazard_stripes'));
  const blade = new THREE.Group();
  blade.name = 'blade_disc';
  blade.position.set(0, SAW.bladeY, SAW.bladeZ);
  group.add(blade);
  addMesh(blade, 'blade_disc_mesh', cachedGeometry('saw_blade', buildSawBlade), [getMaterial('steel_brushed'), getMaterial('steel_raw')]);
  const contact = sawPoint(0, SAW.radius, -Math.PI / 4);
  return finalizeAsset(group, {
    assetId: 'cutting_saw',
    category: 'tool',
    physics: toolPhysics(7.5, 7.5),
    colliders: [
      { ...cuboidCollider([0.09, 0.1, 0.115], [0, -0.078, -0.205]), density: 1500 },
      { ...cuboidCollider([0.017, 0.08, 0.095], [0, -0.076, 0.0]), density: 300 },
      { ...cuboidCollider([0.02, 0.037, 0.12], [0.055, SAW.bladeY, -0.41]), density: 1500 },
      { ...cylinderCollider(SAW.radius + 0.018, 0.026, [0, SAW.bladeY, SAW.bladeZ], [0, 0, HALF_PI]), density: 700 },
    ],
    anchors: {
      grip_pivot: createAnchor(group, 'grip_pivot'),
      grip_left: createAnchor(group, 'grip_left', [-0.03, 0.1, -0.305]),
      blade_center: createAnchor(group, 'blade_center', [0, SAW.bladeY, SAW.bladeZ]),
      cut_point: createAnchor(group, 'cut_point', contact.toArray(), [-Math.PI / 4, 0, 0]),
    },
    parts: { body, guard, blade_disc: blade },
    cutting: { targets: ['aac_block', 'bordex_panel'], bladeRadius: SAW.radius, kerf: 0.004, maxDepth: 0.105, planeNormal: [1, 0, 0] },
    motor: { speed: 0, maxSpeed: 46, spinUpSeconds: 0.5, spinDownSeconds: 1.6 },
    viewmodel: { position: [0.3, -0.2, -0.3], rotationEuler: [-0.08, 0.42, -0.06], scale: 0.85 },
    carry: { position: [0.15, 1.02, -0.03], rotationEuler: [-0.1, 0.22, 0] },
  });
}

/**
 * Motoru hızlandırır/yavaşlatır ve diski döndürür; her karede çağırın.
 * @returns {number} 0..1 hız oranı (ses perdesi ve "kesebilir mi" kontrolü için)
 */
export function updateCuttingSaw(saw, deltaSeconds, running) {
  const { motor, parts } = saw.userData;
  const rate = running ? motor.maxSpeed / motor.spinUpSeconds : -motor.maxSpeed / motor.spinDownSeconds;
  motor.speed = Math.min(motor.maxSpeed, Math.max(0, motor.speed + rate * deltaSeconds));
  // Ön kenar aşağı iner: talaş kullanıcıdan uzağa gider.
  parts.blade_disc.rotation.x = (parts.blade_disc.rotation.x - motor.speed * deltaSeconds) % (Math.PI * 2);
  return motor.speed / motor.maxSpeed;
}

/* ========================================================================== */
/* 4. KÜREK (Hotbar 9)                                                         */
/* ========================================================================== */

const SHOVEL = Object.freeze({ heel: -0.97, tip: -1.27, halfWidth: 0.115, bladeY: -0.022 });

function shovelHalfWidth(u) {
  if (u <= 0.5) return SHOVEL.halfWidth * (0.94 + 0.06 * Math.min(1, u / 0.15));
  const t = (u - 0.5) / 0.5;
  return SHOVEL.halfWidth * Math.max(0.1, Math.pow(1 - Math.pow(t, 2.3), 0.62));
}

/** Küreğin çukur yüzeyi: kenarlar ortadan yüksek, boyuna hafif kavisli. */
function shovelSurface(u, v) {
  return vec(
    v * shovelHalfWidth(u),
    SHOVEL.bladeY + 0.026 * v * v * (1 - 0.55 * u) - 0.02 * Math.sin(u * Math.PI * 0.85),
    SHOVEL.heel + (SHOVEL.tip - SHOVEL.heel) * u
  );
}

function buildShovelSteel() {
  const builder = new MeshBuilder();
  const rows = [];
  for (let i = 0; i <= 18; i++) rows.push(Array.from({ length: 11 }, (_, j) => shovelSurface(i / 18, (j / 10) * 2 - 1)));
  builder.shell(rows, vec(0, -0.0024, 0));
  // Ayak basma kıvrımları.
  for (const side of [-1, 1]) {
    builder.tube([vec(side * 0.032, SHOVEL.bladeY + 0.003, SHOVEL.heel), vec(side * 0.07, SHOVEL.bladeY + 0.013, SHOVEL.heel), vec(side * 0.107, SHOVEL.bladeY + 0.026, SHOVEL.heel - 0.004)], 0.0052, { radial: 6 });
  }
  // Sap kovanı: yuvarlaktan yassıya geçip ağza kaynaşır.
  builder.loft(
    [
      { y: 0.8, rx: 0.0195 },
      { y: 0.803, rx: 0.0205, crease: true },
      { y: 0.9, rx: 0.0195 },
      { y: 0.97, rx: 0.0225, rz: 0.0165, cz: 0.007 },
      { y: 1.03, rx: 0.018, rz: 0.009, cz: 0.028 },
      { y: 1.1, rx: 0.006, rz: 0.003, cz: 0.0405 },
    ],
    { radial: 12, matrix: FORWARD }
  );
  for (const z of [-0.835, -0.885]) {
    builder.loft([{ y: -0.022, rx: 0.0042 }, { y: 0.022, rx: 0.0042 }], { radial: 8, matrix: sidewaysAt(0, 0, z) });
  }
  return builder.build(getTileMeters('steel_brushed'));
}

function buildShovelHandle() {
  return woodHandle([{ y: 0.12, rx: 0.0165 }, { y: 0.2, rx: 0.0172 }, { y: 0.55, rx: 0.018 }, { y: 0.88, rx: 0.0172 }], FORWARD);
}

function buildShovelGrip() {
  const builder = new MeshBuilder();
  builder.loft([{ y: -0.056, rx: 0.013 }, { y: -0.05, rx: 0.0165 }, { y: 0, rx: 0.0175 }, { y: 0.05, rx: 0.0165 }, { y: 0.056, rx: 0.013 }], { radial: 12, matrix: sidewaysAt(0, 0, 0) });
  for (const side of [-1, 1]) {
    builder.tube([vec(side * 0.05, 0, 0), vec(side * 0.054, 0, -0.03), vec(side * 0.042, 0, -0.07), vec(side * 0.014, 0, -0.108), vec(side * 0.006, 0, -0.14)], 0.0105, { radial: 8, segments: 18 });
  }
  builder.loft([{ y: 0.104, rx: 0.016 }, { y: 0.11, rx: 0.0215 }, { y: 0.165, rx: 0.0205 }, { y: 0.17, rx: 0.017 }], { radial: 12, matrix: FORWARD });
  return builder.build([1, 1]);
}

function buildSoilPile() {
  const random = createRandom(912);
  const phase = Array.from({ length: 5 }, () => random() * Math.PI * 2);
  const rings = 10;
  const segments = 22;
  const rows = [];
  for (let i = 0; i <= rings; i++) {
    const r = i / rings;
    const row = [];
    for (let k = 0; k < segments; k++) {
      const angle = (k / segments) * Math.PI * 2;
      const u = 0.47 + Math.cos(angle) * r * 0.42;
      const base = shovelSurface(u, Math.sin(angle) * r * 0.9);
      const lump =
        1 +
        (0.2 * Math.sin(angle * 3 + r * 6 + phase[0]) + 0.15 * Math.sin(angle * 5 - r * 9 + phase[1]) + 0.12 * Math.sin(angle * 8 + phase[2])) * Math.min(1, r * 2.5);
      base.y += -SHOVEL.bladeY + 0.0015 + 0.082 * Math.pow(1 - r * r, 0.75) * lump;
      row.push(base);
    }
    rows.push(row);
  }
  const builder = new MeshBuilder().grid(rows, { closed: true });
  // Yüzeyde birkaç iri kesek.
  for (let n = 0; n < 7; n++) {
    const angle = random() * Math.PI * 2;
    const r = 0.2 + random() * 0.5;
    const point = shovelSurface(0.47 + Math.cos(angle) * r * 0.42, Math.sin(angle) * r * 0.9);
    const size = 0.011 + random() * 0.012;
    const clod = new THREE.IcosahedronGeometry(size, 0);
    const matrix = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(random() * 3, random() * 3, random() * 3))
      .setPosition(point.x, point.y - SHOVEL.bladeY + 0.082 * Math.pow(1 - r * r, 0.75), point.z);
    builder.geometry(clod, { matrix });
    clod.dispose();
  }
  return builder.build(getTileMeters('soil').map((v) => v * 0.6));
}

/** D saplı yuvarlak ağızlı kürek; sağ el D sapı, sol el gövdeyi kavrar. */
export function createShovel({ loaded = false } = {}) {
  const group = new THREE.Group();
  const steel = addMesh(group, 'shovel_blade', cachedGeometry('shovel_steel', buildShovelSteel), getMaterial('steel_brushed'));
  const handle = addMesh(group, 'shovel_handle', cachedGeometry('shovel_handle', buildShovelHandle), getMaterial('wood_grain'));
  const grip = addMesh(group, 'shovel_grip', cachedGeometry('shovel_grip', buildShovelGrip), getMaterial('black_plastic'));
  const pile = addMesh(group, 'soil_pile', cachedGeometry('shovel_soil', buildSoilPile), getMaterial('soil'));
  pile.position.y = SHOVEL.bladeY;
  finalizeAsset(group, {
    assetId: 'shovel',
    category: 'tool',
    physics: toolPhysics(1.9, 7.8),
    colliders: [
      { ...cylinderCollider(0.018, 0.44, [0, 0, -0.53], [HALF_PI, 0, 0]), density: 900 },
      { ...cuboidCollider([0.062, 0.017, 0.05], [0, 0, -0.035]), density: 600 },
      { ...cuboidCollider([0.105, 0.013, 0.145], [0, -0.028, -1.118]), density: 1100 },
    ],
    anchors: {
      grip_pivot: createAnchor(group, 'grip_pivot'),
      grip_left: createAnchor(group, 'grip_left', [0, 0, -0.46]),
      dig_point: createAnchor(group, 'dig_point', shovelSurface(1, 0).toArray()),
      dump_point: createAnchor(group, 'dump_point', [0, SHOVEL.bladeY + 0.03, -1.1]),
    },
    parts: { blade: steel, handle, grip, soil_pile: pile },
    load: 0,
    digging: { radius: 0.16, depth: 0.14, scoopVolume: 0.0045, scoopMass: 7 },
    viewmodel: { position: [0.3, -0.2, 0.08], rotationEuler: [-0.2, 0.24, 0.06], scale: 0.8 },
    carry: { position: [0.2, 1.02, 0.12], rotationEuler: [-0.26, 0.34, 0] },
  });
  setShovelLoad(group, loaded ? 1 : 0);
  return group;
}

/** Kürekteki toprak miktarı: 0'da soil_pile gizlenir, 1'de tepeleme dolar. */
export function setShovelLoad(shovel, amount) {
  const load = clamp01(amount);
  const pile = shovel.userData.parts.soil_pile;
  shovel.userData.load = load;
  pile.visible = load > 0.02;
  pile.scale.y = 0.4 + load * 0.6;
}

/* ========================================================================== */
/* 5. MÜTEAHHİT SANDALYESİ (Hotbar 0)                                          */
/* ========================================================================== */

const BACK_LEAN = 0.27; // metre başına geriye yatma

/** Oturma yüzeyi: ortası çukur, ön kenarı aşağı kıvrık. u = 0 ön, 1 arka. */
function chairSeat(u, v) {
  const half = 0.232 - 0.026 * u;
  const front = Math.max(0, 1 - u / 0.2);
  return vec(v * half, 0.434 - 0.02 * (1 - v * v) * Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.5) - 0.026 * front * front, -0.235 + u * 0.44);
}

/** Sırtlık yüzeyi: h yerden yükseklik, v = -1..1; kenarlar öne sarar. */
function chairBack(h, v) {
  return vec(v * (0.206 + 0.012 * Math.sin((h - 0.43) * 5)), h, 0.205 + (h - 0.43) * BACK_LEAN - 0.034 * v * v);
}

function buildChair() {
  const builder = new MeshBuilder();
  const rows = [];
  for (let i = 0; i <= 14; i++) rows.push(Array.from({ length: 13 }, (_, j) => chairSeat(i / 14, (j / 12) * 2 - 1)));
  builder.shell(rows, vec(0, -0.006, 0));
  // Oturağın altındaki güçlendirme etekleri.
  builder.chamferedBox(0.42, 0.034, 0.007, 0.002, { matrix: new THREE.Matrix4().makeTranslation(0, 0.392, -0.215) });
  builder.chamferedBox(0.38, 0.04, 0.007, 0.002, { matrix: new THREE.Matrix4().makeTranslation(0, 0.405, 0.185) });
  for (const side of [-1, 1]) {
    builder.chamferedBox(0.007, 0.04, 0.39, 0.002, {
      matrix: new THREE.Matrix4().makeTranslation(side * 0.207, 0.404, -0.015).multiply(new THREE.Matrix4().makeRotationY(side * 0.06)),
    });
  }

  // Sırtlık: alt bant, beş çıta, kemerli üst bant.
  const panel = (h0, h1, v0, v1, nh, nv) => {
    const points = [];
    for (let i = 0; i <= nh; i++) {
      points.push(
        Array.from({ length: nv + 1 }, (_, j) => {
          const v = v0 + ((v1 - v0) * j) / nv;
          return chairBack(h0(v) + ((h1(v) - h0(v)) * i) / nh, v);
        })
      );
    }
    builder.shell(points, vec(0, 0, 0.007));
  };
  const constant = (h) => () => h;
  panel(constant(0.425), constant(0.505), -1, 1, 3, 12);
  panel((v) => 0.725 + 0.012 * (1 - v * v), (v) => 0.842 - 0.055 * v * v * v * v, -1, 1, 4, 14);
  for (const [v0, v1] of [[-1, -0.8], [-0.58, -0.4], [-0.18, 0.0], [0.0, 0.18], [0.4, 0.58], [0.8, 1]]) {
    panel(constant(0.503), (v) => 0.727 + 0.012 * (1 - v * v), v0, v1, 6, 2);
  }

  const leg = { power: 3.4, radial: 14 };
  for (const side of [-1, 1]) {
    // Ön bacak yukarı devam edip kolçağı taşır.
    builder.loft(
      [
        { y: 0, rx: 0.02, rz: 0.021, cx: side * 0.272, cz: -0.262 },
        { y: 0.006, rx: 0.0225, rz: 0.0235, cx: side * 0.2715, cz: -0.2615 },
        { y: 0.38, rx: 0.026, rz: 0.03, cx: side * 0.245, cz: -0.222 },
        { y: 0.46, rx: 0.024, rz: 0.029, cx: side * 0.247, cz: -0.212 },
        { y: 0.63, rx: 0.024, rz: 0.025, cx: side * 0.257, cz: -0.186 },
      ],
      leg
    );
    builder.loft(
      [
        { y: 0, rx: 0.02, rz: 0.021, cx: side * 0.25, cz: 0.296 },
        { y: 0.006, rx: 0.0225, rz: 0.0235, cx: side * 0.2495, cz: 0.2955 },
        { y: 0.4, rx: 0.026, rz: 0.028, cx: side * 0.212, cz: 0.196 },
        { y: 0.52, rx: 0.016, rz: 0.018, cx: side * 0.207, cz: 0.202 },
        { y: 0.7, rx: 0.01, rz: 0.011, cx: side * 0.206, cz: 0.247 },
        { y: 0.76, rx: 0.004, rz: 0.005, cx: side * 0.202, cz: 0.266 },
      ],
      leg
    );
    // Kolçak, sırtlıktan öne uzanır; ön ucu yuvarlak.
    builder.loft(
      [
        { y: -0.236, rx: 0.014, rz: 0.008, cx: side * 0.216, cz: 0 },
        { y: -0.16, rx: 0.024, rz: 0.0105, cx: side * 0.244, cz: 0 },
        { y: 0, rx: 0.029, rz: 0.0115, cx: side * 0.259, cz: 0 },
        { y: 0.15, rx: 0.03, rz: 0.0115, cx: side * 0.26, cz: 0 },
        { y: 0.2, rx: 0.028, rz: 0.0115, cx: side * 0.259, cz: 0 },
        { y: 0.224, rx: 0.017, rz: 0.009, cx: side * 0.258, cz: 0 },
      ],
      { power: 2.6, radial: 16, matrix: forwardAt(0, 0.64, 0) }
    );
  }
  return builder.build([1, 1]);
}

/**
 * Klasik beyaz plastik şantiye sandalyesi. Oyuncu başına bir tane: `placement`.
 *
 * Oturtma: karakteri seat_anchor'a bağlayın (WorkerCharacter.seatWorker bunu yapar).
 * look_direction göz hizasında, bir metre öndedir; oturunca kamera ona bakar.
 */
export function createContractorChair({ color = 0xf1efe8 } = {}) {
  const group = new THREE.Group();
  const mesh = addMesh(group, 'contractor_chair_mesh', cachedGeometry('contractor_chair', buildChair), getPaintMaterial(color, { roughness: 0.46, metalness: 0 }));
  const backAngle = Math.atan(BACK_LEAN);
  const tilt = (x0, z0, x1, z1, height) => [Math.atan2(z1 - z0, height), 0, -Math.atan2(x1 - x0, height)];
  const legs = [];
  for (const side of [-1, 1]) {
    legs.push(
      cuboidCollider([0.022, 0.2, 0.024], [side * 0.2585, 0.2, -0.242], tilt(side * 0.272, -0.262, side * 0.245, -0.222, 0.38)),
      cuboidCollider([0.022, 0.2, 0.024], [side * 0.231, 0.2, 0.246], tilt(side * 0.25, 0.296, side * 0.212, 0.196, 0.4)),
      cuboidCollider([0.026, 0.115, 0.024], [side * 0.252, 0.54, -0.2]),
      cuboidCollider([0.027, 0.011, 0.215], [side * 0.255, 0.64, 0.0])
    );
  }
  return finalizeAsset(group, {
    assetId: 'contractor_chair',
    category: 'tool',
    physics: { bodyType: 'dynamic', mass: 2.9, hardness: 2.4, breakThreshold: 340, friction: 0.7, restitution: 0.18 },
    colliders: [
      cuboidCollider([0.222, 0.012, 0.22], [0, 0.414, -0.015]),
      cuboidCollider([0.206, 0.212, 0.014], [0, 0.635, 0.248], [backAngle, 0, 0]),
      ...legs,
    ],
    anchors: {
      grip_pivot: createAnchor(group, 'grip_pivot', [0, 0.82, 0.305]),
      seat_anchor: createAnchor(group, 'seat_anchor', [0, 0.416, 0.05]),
      look_direction: createAnchor(group, 'look_direction', [0, 1.2, -1]),
      exit_anchor: createAnchor(group, 'exit_anchor', [0, 0, -0.6]),
    },
    parts: { mesh },
    placement: { maxPerPlayer: 1 },
    viewmodel: { position: [0.36, -0.06, -0.78], rotationEuler: [0.08, 0.75, 0], scale: 0.55 },
    carry: { position: [0.31, 0.92, -0.1], rotationEuler: [0, 0, 0] },
  });
}

/* ========================================================================== */
/* Merdiven                                                                    */
/* ========================================================================== */

/**
 * Alüminyum merdiven. Boyu +Y, basamakların baktığı yön ±Z'dir; orijin ortasındadır.
 * @param {{length?:number}} [options]
 */
export function createLadder({ length = 3.4 } = {}) {
  const width = 0.46;
  const group = new THREE.Group();
  const geometry = cachedGeometry(`ladder:${Math.round(length * 1000)}`, () => {
    const builder = new MeshBuilder();
    const at = (x, y) => ({ matrix: new THREE.Matrix4().makeTranslation(x, y, 0) });
    for (const side of [-1, 1]) {
      builder.chamferedBox(0.03, length - 0.06, 0.07, 0.004, at((side * (width - 0.03)) / 2, 0));
      for (const end of [-1, 1]) builder.chamferedBox(0.042, 0.07, 0.084, 0.006, { material: 1, ...at((side * (width - 0.03)) / 2, end * (length / 2 - 0.035)) });
    }
    const steps = Math.floor((length - 0.3) / 0.28);
    for (let i = 0; i <= steps; i++) builder.chamferedBox(width - 0.05, 0.028, 0.042, 0.005, at(0, (i - steps / 2) * 0.28));
    return builder.build([1, 1]);
  });
  const mesh = addMesh(group, 'ladder_mesh', geometry, [getPaintMaterial(0xc3c9ce, { roughness: 0.36, metalness: 0.55 }), getPaintMaterial(0xe08a1e, { roughness: 0.7, metalness: 0 })]);
  return finalizeAsset(group, {
    assetId: 'ladder',
    category: 'tool',
    physics: { bodyType: 'dynamic', mass: 7, hardness: 2.6, breakThreshold: 900, friction: 0.8, restitution: 0.1, ccdEnabled: true },
    colliders: [cuboidCollider([width / 2, length / 2, 0.035])],
    anchors: { grip_pivot: createAnchor(group, 'grip_pivot', [width / 2, 0, 0], [0, 0, 0]) },
    parts: { mesh },
    size: [width, length, 0.07],
    viewmodel: { position: [0.62, -0.46, -1.15], rotationEuler: [-0.9, 0.2, 0.16], scale: 0.4 },
  });
}

/* ========================================================================== */
/* Çekiç                                                                       */
/* ========================================================================== */

/** Marangoz çekici: önü çivi çakar, arkadaki çatal kalıp söker. */
export function createHammer() {
  const group = new THREE.Group();
  const geometry = cachedGeometry('hammer', () => {
    const builder = new MeshBuilder();
    const at = (x, y, z, tilt = 0) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationX(tilt));
    builder.chamferedBox(0.024, 0.2, 0.034, 0.008, { material: 1, matrix: at(0, 0.16, 0) });
    builder.chamferedBox(0.032, 0.15, 0.042, 0.01, { material: 2, matrix: at(0, 0, 0) });
    builder.chamferedBox(0.03, 0.034, 0.05, 0.005, { material: 0, matrix: at(0, 0.27, 0) });
    builder.chamferedBox(0.036, 0.036, 0.036, 0.006, { material: 0, matrix: at(0, 0.27, -0.048) });
    for (const side of [-1, 1]) builder.chamferedBox(0.01, 0.014, 0.075, 0.004, { material: 0, matrix: at(side * 0.01, 0.262, 0.055, 0.35) });
    return builder.build([getTileMeters('steel_raw'), getTileMeters('wood_grain'), 1]);
  });
  const mesh = addMesh(group, 'hammer_mesh', geometry, [getMaterial('steel_raw'), getMaterial('wood_grain'), getMaterial('rubber')]);
  return finalizeAsset(group, {
    assetId: 'hammer',
    category: 'tool',
    physics: toolPhysics(0.8, 9, { restitution: 0.1 }),
    colliders: [cuboidCollider([0.018, 0.18, 0.05], [0, 0.1, 0])],
    anchors: { grip_pivot: createAnchor(group, 'grip_pivot') },
    parts: { mesh },
    viewmodel: { position: [0.24, -0.27, -0.5], rotationEuler: [-0.25, 0.15, 0.12], scale: 1 },
  });
}
