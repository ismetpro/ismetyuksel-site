/**
 * WorkerCharacter.js
 * ---------------------------------------------------------------------------
 * Co-op'ta diğer oyuncuları gösteren, eklem pivotlu işçi karakteri.
 *
 *   const worker = createWorkerCharacter({ role: 'demirci', name: 'Ali', seed: 3 });
 *   setRoleAppearance(worker, { hardhatColor: '#ffffff', vestColor: '#ff6a00' });
 *   equipTool(worker, createSledgehammer());
 *   applyWorkerPose(worker, 'sledgehammer', { phase });
 *   seatWorker(worker, chair.userData.anchors.seat_anchor);
 *
 * EKLEM HİYERARŞİSİ (parts)
 *   hip ─┬─ torso ─┬─ head ── hardhat_mesh
 *        │         ├─ vest_mesh
 *        │         ├─ arm_l ── forearm_l ── hand_l ── hand_l_tool_socket
 *        │         └─ arm_r ── forearm_r ── hand_r ── hand_r_tool_socket
 *        ├─ leg_l ── shin_l ── foot_l
 *        └─ leg_r ── shin_r ── foot_r
 *
 * YÖN VE ÖLÇÜ
 *  - Orijin iki ayağın arasında, zemindedir. Karakter -Z'ye bakar; `_r` tarafı +X'tir.
 *  - Bütün uzuvlar dinlenme halinde -Y'ye uzanır. Pozitif rotation.x uzvu öne kaldırır;
 *    dirsek pozitif, diz negatif bükülür.
 *  - Tool socket'in eksenleri grip_pivot ile aynıdır: -Z ileri, +Y sapın yukarısı.
 */

import * as THREE from 'three';
import { MeshBuilder, ballCollider, cachedGeometry, createAnchor, cylinderCollider, finalizeAsset } from './BuildingMaterials.js';

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (value) => Math.min(1, Math.max(0, value));
const smooth = (value) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

/** İskelet ölçüleri (metre). */
const RIG = Object.freeze({
  hipY: 0.9,
  legX: 0.095,
  legDrop: 0.02,
  thigh: 0.4,
  shin: 0.38,
  ankle: 0.1,
  toe: 0.195,
  heel: 0.068,
  waist: 0.06,
  shoulderX: 0.196,
  shoulderY: 0.405,
  neck: 0.5,
  upperArm: 0.28,
  forearm: 0.25,
  palm: 0.055,
  seatedHipY: 0.52,
  seatContactY: 0.416,
});

/** Balyoz animasyonunda çekicin hedefe değdiği faz: hasarı bu anda uygulayın. */
export const SLEDGE_HIT_PHASE = 0.6;
/** Bir yürüme döngüsünde alınan yol; phase += hız * dt / STRIDE_LENGTH ile ayak kaymaz. */
export const STRIDE_LENGTH = 1.5;

/** Roller yalnızca kozmetiktir. */
export const ROLE_PRESETS = Object.freeze({
  muteahhit: Object.freeze({ title: 'Müteahhit', hardhatColor: '#f7f7f2', vestColor: '#1f4e9c' }),
  duvar_ustasi: Object.freeze({ title: 'Duvar Ustası', hardhatColor: '#f4b41a', vestColor: '#ff6a13' }),
  kepce_operatoru: Object.freeze({ title: 'Kepçe Operatörü', hardhatColor: '#ff7a00', vestColor: '#d8f02a' }),
  demirci: Object.freeze({ title: 'Demirci', hardhatColor: '#2f6fd0', vestColor: '#ff6a13' }),
  sivaci: Object.freeze({ title: 'Sıvacı', hardhatColor: '#3f9b4f', vestColor: '#d8f02a' }),
  amele: Object.freeze({ title: 'Amele', hardhatColor: '#d63a2f', vestColor: '#d8f02a' }),
});

const SKIN_TONES = ['#e3b089', '#c98f66', '#f0c6a2', '#a86f49', '#7d4f33'];
const SHIRTS = ['#4f6c86', '#8a3f3a', '#5d6b4c', '#6d6f76', '#b9a88a'];
const HAIR = ['#2a1d15', '#4a3222', '#17130f', '#6b6259'];

/* ========================================================================== */
/* 1. GEOMETRİ                                                                 */
/* ========================================================================== */

const tint = (hex) => new THREE.Color(hex);
const JEANS = tint('#33465f');
const BOOT = tint('#7a5230');
const SOLE = tint('#26211d');
const LEATHER = tint('#6b4426');
const GLOVE = tint('#d9a441');
const GLOVE_CUFF = tint('#4a4d52');
const DARK = tint('#17181a');
const METAL = tint('#b9bdc2');

const FORWARD = new THREE.Matrix4().makeRotationX(-HALF_PI);
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

/** Gövde parçaları tek materyal paylaşır; renk köşelerden gelir. */
let sharedBodyMaterial = null;
let sharedReflectiveMaterial = null;
function bodyMaterial() {
  if (!sharedBodyMaterial) sharedBodyMaterial = new THREE.MeshStandardMaterial({ name: 'worker_body', vertexColors: true, roughness: 0.84 });
  return sharedBodyMaterial;
}
function reflectiveMaterial() {
  if (!sharedReflectiveMaterial) {
    sharedReflectiveMaterial = new THREE.MeshStandardMaterial({
      name: 'worker_reflective',
      color: 0xdfe3e6,
      emissive: 0x9aa0a5,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      side: THREE.DoubleSide,
      shadowSide: THREE.BackSide, // tek katlı kumaş kendi üzerine gölge paraziti düşürmesin
    });
  }
  return sharedReflectiveMaterial;
}

/** Renkli parça üretimi: her eklem tek çizim çağrısıdır. */
function part(key, build) {
  return cachedGeometry(`worker:${key}`, () => {
    const builder = new MeshBuilder({ shading: true });
    build(builder);
    return builder.build([1, 1]);
  });
}

function ellipsoid(builder, [x, y, z], [rx, ry, rz], shade, detail = 10) {
  const sphere = new THREE.SphereGeometry(1, detail, Math.max(6, Math.round(detail * 0.7)));
  builder.geometry(sphere, { matrix: at(x, y, z).scale(vec(rx, ry, rz)), shade });
  sphere.dispose();
}

const pelvisGeometry = () =>
  part('pelvis', (b) => {
    b.loft(
      [
        { y: -0.075, rx: 0.085, rz: 0.07 },
        { y: -0.045, rx: 0.145, rz: 0.1 },
        { y: 0.01, rx: 0.16, rz: 0.108 },
        { y: 0.08, rx: 0.15, rz: 0.1 },
      ],
      { radial: 18, power: 2.4, shade: JEANS }
    );
    b.loft(
      [
        { y: 0.05, rx: 0.156, rz: 0.106 },
        { y: 0.053, rx: 0.16, rz: 0.11, crease: true },
        { y: 0.083, rx: 0.158, rz: 0.108, crease: true },
        { y: 0.086, rx: 0.152, rz: 0.102 },
      ],
      { radial: 18, power: 2.4, shade: LEATHER }
    );
    b.chamferedBox(0.046, 0.036, 0.01, 0.004, { matrix: at(0, 0.068, -0.112), shade: METAL });
    // Alet çantası ve şerit metre.
    b.chamferedBox(0.036, 0.12, 0.1, 0.01, { matrix: at(-0.172, 0.005, 0.02), shade: LEATHER });
    b.chamferedBox(0.012, 0.055, 0.084, 0.004, { matrix: at(-0.192, -0.022, 0.02), shade: tint('#80552f') });
    b.tube([vec(-0.172, 0.05, 0.0), vec(-0.172, 0.105, 0.0)], 0.009, { shade: tint('#c0392b') });
    b.chamferedBox(0.03, 0.05, 0.05, 0.008, { matrix: at(0.168, 0.05, -0.012), shade: tint('#f4c20d') });
  });

const TORSO_SECTIONS = [
  { y: -0.02, rx: 0.146, rz: 0.099 },
  { y: 0.06, rx: 0.147, rz: 0.102 },
  { y: 0.17, rx: 0.157, rz: 0.108 },
  { y: 0.3, rx: 0.176, rz: 0.114 },
  { y: 0.39, rx: 0.184, rz: 0.106 },
  { y: 0.435, rx: 0.17, rz: 0.092 },
  { y: 0.472, rx: 0.115, rz: 0.077 },
  { y: 0.5, rx: 0.064, rz: 0.062 },
];
const TORSO_POWER = 2.5;

const torsoGeometry = (shirt) =>
  part(`torso:${shirt}`, (b) => {
    b.loft(TORSO_SECTIONS, { radial: 20, power: TORSO_POWER, shade: tint(shirt) });
    b.loft(
      [
        { y: 0.478, rx: 0.074, rz: 0.07, cz: -0.002 },
        { y: 0.512, rx: 0.068, rz: 0.066 },
      ],
      { radial: 14, shade: tint(shirt).multiplyScalar(0.78) }
    );
  });

/** Gövde yüzeyinin `gap` kadar dışındaki nokta; angle = 0 ön (-Z), artı yön sağ. */
function torsoPoint(y, angle, gap) {
  let k = 0;
  while (k < TORSO_SECTIONS.length - 2 && TORSO_SECTIONS[k + 1].y < y) k++;
  const a = TORSO_SECTIONS[k];
  const b = TORSO_SECTIONS[k + 1];
  const t = clamp01((y - a.y) / (b.y - a.y));
  const rx = a.rx + (b.rx - a.rx) * t + gap;
  const rz = a.rz + (b.rz - a.rz) * t + gap;
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const e = 2 / TORSO_POWER;
  return vec(Math.sign(s) * Math.abs(s) ** e * rx, y, -Math.sign(c) * Math.abs(c) ** e * rz);
}

/** Yakası V açık, fermuar payı bırakan yelek; grup 1 reflektif şeritlerdir. */
function buildVest() {
  const b = new MeshBuilder();
  const opening = (y) => 0.06 + 0.5 * smooth((y - 0.22) / 0.24);
  const sheet = (y0, y1, a0, a1, gap, rows, columns, material) => {
    const grid = [];
    for (let i = 0; i <= rows; i++) {
      const y = y0 + ((y1 - y0) * i) / rows;
      const from = a0(y);
      const to = a1(y);
      grid.push(Array.from({ length: columns + 1 }, (_, j) => torsoPoint(y, from + ((to - from) * j) / columns, gap)));
    }
    b.grid(grid, { material, flip: true });
  };
  sheet(-0.035, 0.468, opening, (y) => TAU - opening(y), 0.015, 12, 30, 0);
  for (const [y0, y1] of [[0.045, 0.085], [0.165, 0.205]]) sheet(y0, y1, opening, (y) => TAU - opening(y), 0.0185, 1, 30, 1);
  for (const centre of [0.86, TAU - 0.86, Math.PI - 0.62, Math.PI + 0.62]) {
    sheet(0.205, 0.45, () => centre - 0.13, () => centre + 0.13, 0.0185, 7, 3, 1);
  }
  return b.build([1, 1]);
}

const headGeometry = (skin, hair, moustache) =>
  part(`head:${skin}:${hair}:${moustache}`, (b) => {
    const flesh = tint(skin);
    const hairColor = tint(hair);
    b.loft([{ y: -0.03, rx: 0.056 }, { y: 0.02, rx: 0.05 }, { y: 0.09, rx: 0.052 }], { radial: 14, shade: flesh });
    b.loft(
      [
        { y: 0.042, rx: 0.03, rz: 0.036, cz: -0.03 },
        { y: 0.05, rx: 0.046, rz: 0.054, cz: -0.024 },
        { y: 0.08, rx: 0.068, rz: 0.077, cz: -0.013 },
        { y: 0.13, rx: 0.08, rz: 0.092, cz: -0.004 },
        { y: 0.19, rx: 0.084, rz: 0.099, cz: 0 },
        { y: 0.24, rx: 0.074, rz: 0.089, cz: 0.003 },
        { y: 0.268, rx: 0.042, rz: 0.054, cz: 0.003 },
      ],
      { radial: 18, power: 2.25, shade: flesh }
    );
    ellipsoid(b, [0, 0.132, -0.102], [0.0135, 0.02, 0.019], flesh.clone().multiplyScalar(0.93));
    for (const side of [-1, 1]) {
      ellipsoid(b, [side * 0.084, 0.142, 0.006], [0.011, 0.025, 0.017], flesh.clone().multiplyScalar(0.9));
      ellipsoid(b, [side * 0.033, 0.16, -0.0915], [0.0135, 0.0105, 0.006], tint('#f4f1ea'));
      ellipsoid(b, [side * 0.032, 0.16, -0.0965], [0.0065, 0.0075, 0.0035], DARK, 8);
      b.chamferedBox(0.034, 0.008, 0.01, 0.003, { matrix: at(side * 0.034, 0.18, -0.0955).multiply(new THREE.Matrix4().makeRotationZ(side * 0.05)), shade: hairColor });
      if (moustache) ellipsoid(b, [side * 0.017, 0.104, -0.0915], [0.022, 0.0085, 0.01], hairColor);
      // Şakaklar.
      b.chamferedBox(0.012, 0.055, 0.036, 0.004, { matrix: at(side * 0.079, 0.188, -0.022), shade: hairColor });
    }
    b.chamferedBox(0.036, 0.006, 0.008, 0.002, { matrix: at(0, 0.0885, -0.0865), shade: tint('#8a4a3c') });
    // Baretin altından görünen ense saçı.
    b.loft(
      [
        { y: 0.105, rx: 0.056, rz: 0.05, cz: 0.044 },
        { y: 0.13, rx: 0.076, rz: 0.066, cz: 0.036 },
        { y: 0.215, rx: 0.084, rz: 0.077, cz: 0.026 },
      ],
      { radial: 16, power: 2.3, shade: hairColor }
    );
    b.loft([{ y: 0.194, rx: 0.0885, rz: 0.104 }, { y: 0.214, rx: 0.0885, rz: 0.104 }], { radial: 18, power: 2.25, shade: DARK });
  });

function buildHardhat() {
  const b = new MeshBuilder();
  b.loft(
    [
      { y: 0, rx: 0.121, rz: 0.146, cz: -0.02 },
      { y: 0.005, rx: 0.1235, rz: 0.1485, cz: -0.02 },
      { y: 0.01, rx: 0.12, rz: 0.144, cz: -0.019 },
      { y: 0.019, rx: 0.104, rz: 0.122, cz: -0.001, crease: true },
      { y: 0.05, rx: 0.102, rz: 0.12 },
      { y: 0.083, rx: 0.088, rz: 0.106 },
      { y: 0.108, rx: 0.06, rz: 0.076 },
      { y: 0.121, rx: 0.026, rz: 0.036 },
      { y: 0.1235, rx: 0.006, rz: 0.008 },
    ],
    { radial: 26, power: 2.15 }
  );
  // Tepe kaburgaları.
  for (const [x, lift, radius] of [[0, 0.004, 0.012], [-0.036, 0.0, 0.0065], [0.036, 0.0, 0.0065]]) {
    const drop = Math.abs(x) * 0.22;
    b.tube(
      [vec(x, 0.035, -0.114 + drop), vec(x, 0.076 - drop * 0.4, -0.098 + drop), vec(x, 0.11 + lift - drop, -0.058), vec(x, 0.1215 + lift - drop, 0), vec(x, 0.11 + lift - drop, 0.058), vec(x, 0.076 - drop * 0.4, 0.098 - drop), vec(x, 0.035, 0.114 - drop)],
      radius,
      { radial: 8, segments: 20 }
    );
  }
  return b.build([1, 1]);
}

const upperArmGeometry = (shirt) =>
  part(`upper_arm:${shirt}`, (b) => {
    b.loft(
      [
        { y: 0.05, rx: 0.018, rz: 0.022 },
        { y: 0.042, rx: 0.036, rz: 0.04 },
        { y: 0.024, rx: 0.052, rz: 0.056 },
        { y: -0.005, rx: 0.06, rz: 0.064 },
        { y: -0.06, rx: 0.059, rz: 0.062 },
        { y: -0.16, rx: 0.052 },
        { y: -0.28, rx: 0.046 },
        { y: -0.312, rx: 0.026 },
      ],
      { radial: 14, shade: tint(shirt) }
    );
  });

const forearmGeometry = (shirt, skin) =>
  part(`forearm:${shirt}:${skin}`, (b) => {
    b.loft([{ y: 0.034, rx: 0.026 }, { y: 0.012, rx: 0.046 }, { y: -0.05, rx: 0.047 }], { radial: 14, shade: tint(shirt) });
    // Kıvrılmış kol ağzı.
    b.loft([{ y: -0.04, rx: 0.049 }, { y: -0.046, rx: 0.052 }, { y: -0.068, rx: 0.051 }, { y: -0.074, rx: 0.046 }], { radial: 14, shade: tint(shirt).multiplyScalar(0.8) });
    b.loft([{ y: -0.06, rx: 0.041 }, { y: -0.12, rx: 0.039 }, { y: -0.255, rx: 0.029, rz: 0.033 }], { radial: 14, shade: tint(skin) });
  });

/** Alet kavramış eldivenli yumruk; kavrama ekseni elin yerel Z'sidir. */
const handGeometry = (side) =>
  part(`hand:${side}`, (b) => {
    b.loft([{ y: 0.032, rx: 0.038, rz: 0.041 }, { y: 0.0, rx: 0.036, rz: 0.039 }, { y: -0.022, rx: 0.03, rz: 0.036 }], { radial: 14, shade: GLOVE_CUFF });
    const sections = [{ y: -0.046, rx: 0.018, rz: 0.022 }];
    for (let finger = 0; finger < 4; finger++) {
      const start = -0.042 + finger * 0.0215;
      sections.push({ y: start, rx: 0.027, rz: 0.031 }, { y: start + 0.01, rx: 0.0305, rz: 0.035 }, { y: start + 0.019, rx: 0.027, rz: 0.031 });
    }
    sections.push({ y: 0.048, rx: 0.018, rz: 0.022 });
    b.loft(sections, { radial: 14, power: 2.5, matrix: at(0, -RIG.palm, 0).multiply(FORWARD), shade: GLOVE });
    const inner = side === 'r' ? -1 : 1;
    b.tube([vec(inner * 0.022, -0.02, -0.022), vec(inner * 0.036, -0.04, -0.036), vec(inner * 0.026, -0.068, -0.045)], 0.0115, { radial: 8, shade: GLOVE });
  });

const thighGeometry = () =>
  part('thigh', (b) => {
    b.loft(
      [
        { y: 0.045, rx: 0.045, rz: 0.055 },
        { y: 0.02, rx: 0.076, rz: 0.086 },
        { y: -0.04, rx: 0.085, rz: 0.092 },
        { y: -0.2, rx: 0.073, rz: 0.08 },
        { y: -0.4, rx: 0.058, rz: 0.062 },
        { y: -0.44, rx: 0.032, rz: 0.036 },
      ],
      { radial: 16, shade: JEANS }
    );
  });

const shinGeometry = () =>
  part('shin', (b) => {
    b.loft(
      [
        { y: 0.036, rx: 0.034, rz: 0.038 },
        { y: 0.01, rx: 0.059, rz: 0.063 },
        { y: -0.1, rx: 0.058, rz: 0.066, cz: 0.006 },
        { y: -0.28, rx: 0.056, rz: 0.062 },
        { y: -0.325, rx: 0.061, rz: 0.066 },
        { y: -0.332, rx: 0.05, rz: 0.055 },
      ],
      { radial: 16, shade: JEANS }
    );
    // Dizlik.
    b.chamferedBox(0.076, 0.1, 0.02, 0.009, { matrix: at(0, -0.008, -0.062), shade: DARK });
  });

const footGeometry = () =>
  part('foot', (b) => {
    b.loft([{ y: 0.075, rx: 0.05, rz: 0.054 }, { y: 0.06, rx: 0.053, rz: 0.057 }, { y: 0, rx: 0.048, rz: 0.055 }, { y: -0.055, rx: 0.046, rz: 0.06 }], { radial: 16, shade: BOOT });
    b.loft(
      [
        { y: -0.062, rx: 0.03, rz: 0.024 },
        { y: -0.054, rx: 0.044, rz: 0.036 },
        { y: 0.04, rx: 0.048, rz: 0.044, cz: 0 },
        { y: 0.12, rx: 0.052, rz: 0.034, cz: 0.008 },
        { y: 0.17, rx: 0.047, rz: 0.028, cz: 0.012 },
        { y: 0.192, rx: 0.026, rz: 0.015, cz: 0.018 },
      ],
      { radial: 16, power: 2.5, matrix: at(0, -0.048, 0).multiply(FORWARD), shade: BOOT }
    );
    b.loft(
      [
        { y: -0.1, rx: 0.045, rz: 0.122, cz: -0.063 },
        { y: -0.096, rx: 0.049, rz: 0.127, cz: -0.063 },
        { y: -0.08, rx: 0.05, rz: 0.128, cz: -0.063 },
        { y: -0.074, rx: 0.046, rz: 0.123, cz: -0.063 },
      ],
      { radial: 20, power: 2.7, shade: SOLE }
    );
    for (let i = 0; i < 3; i++) {
      b.chamferedBox(0.05, 0.006, 0.008, 0.002, { matrix: at(0, 0.022 - i * 0.026, -0.0575 - i * 0.011).multiply(new THREE.Matrix4().makeRotationX(0.5)), shade: DARK });
    }
  });

/* ========================================================================== */
/* 2. İSİM ETİKETİ                                                             */
/* ========================================================================== */

function createNameTag() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ name: 'worker_name_tag', map: texture, transparent: true, depthWrite: false }));
  sprite.name = 'name_tag';
  sprite.scale.set(0.96, 0.27, 1);
  return { sprite, canvas, texture };
}

/** Yazıyı kutuya sığana kadar küçültür. */
function fitText(ctx, text, weight, size, maxWidth) {
  let pixels = size;
  do {
    ctx.font = `${weight} ${pixels}px "Segoe UI", Arial, Helvetica, sans-serif`;
    pixels -= 2;
  } while (ctx.measureText(text).width > maxWidth && pixels > 14);
}

function drawNameTag({ canvas, texture, sprite }, name, title, accent) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  sprite.visible = Boolean(name || title);
  if (!sprite.visible) return;
  const radius = 26;
  ctx.beginPath();
  ctx.moveTo(radius, 4);
  ctx.arcTo(width - 4, 4, width - 4, height - 4, radius);
  ctx.arcTo(width - 4, height - 4, 4, height - 4, radius);
  ctx.arcTo(4, height - 4, 4, 4, radius);
  ctx.arcTo(4, 4, width - 4, 4, radius);
  ctx.closePath();
  ctx.fillStyle = 'rgba(18,20,24,0.72)';
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillRect(radius, height - 15, width - radius * 2, 6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  if (name && title) {
    fitText(ctx, name, 700, 54, width - 48);
    ctx.fillText(name, width / 2, 44);
    ctx.fillStyle = '#d5dae0';
    fitText(ctx, title, 500, 38, width - 48);
    ctx.fillText(title, width / 2, 96);
  } else {
    fitText(ctx, name || title, 700, 60, width - 48);
    ctx.fillText(name || title, width / 2, 66);
  }
  texture.needsUpdate = true;
}

/* ========================================================================== */
/* 3. KARAKTER                                                                 */
/* ========================================================================== */

function joint(parent, name, position, geometry, material) {
  const node = new THREE.Group();
  node.name = name;
  node.position.fromArray(position);
  parent.add(node);
  if (geometry) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${name}_mesh`;
    node.add(mesh);
  }
  return node;
}

/**
 * @param {object} [options]
 * @param {keyof typeof ROLE_PRESETS} [options.role] başlangıç rolü
 * @param {string} [options.name] baş üstü etikette görünen oyuncu adı
 * @param {number} [options.seed] ten, gömlek, saç ve bıyık çeşitliliği (oyuncu sırası uygundur)
 */
export function createWorkerCharacter({ role = 'amele', name = '', seed = 0 } = {}) {
  const preset = ROLE_PRESETS[role];
  if (!preset) throw new Error(`createWorkerCharacter: bilinmeyen rol "${role}". Geçerli roller: ${Object.keys(ROLE_PRESETS).join(', ')}`);
  const index = Math.abs(Math.floor(seed));
  const skin = SKIN_TONES[index % SKIN_TONES.length];
  const shirt = SHIRTS[(index * 2) % SHIRTS.length];
  const hair = HAIR[(index * 3) % HAIR.length];
  const moustache = index % 2 === 0;

  const material = bodyMaterial();
  const vestMaterial = new THREE.MeshStandardMaterial({ name: 'worker_vest', roughness: 0.72, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  const hardhatMaterial = new THREE.MeshStandardMaterial({ name: 'worker_hardhat', roughness: 0.32 });

  const group = new THREE.Group();
  const parts = {};
  parts.hip = joint(group, 'hip', [0, RIG.hipY, 0], pelvisGeometry(), material);
  parts.torso = joint(parts.hip, 'torso', [0, RIG.waist, 0], torsoGeometry(shirt), material);
  parts.vest_mesh = new THREE.Mesh(cachedGeometry('worker:vest', buildVest), [vestMaterial, reflectiveMaterial()]);
  parts.vest_mesh.name = 'vest_mesh';
  parts.torso.add(parts.vest_mesh);
  parts.head = joint(parts.torso, 'head', [0, RIG.neck, 0], headGeometry(skin, hair, moustache), material);
  parts.hardhat_mesh = new THREE.Mesh(cachedGeometry('worker:hardhat', buildHardhat), hardhatMaterial);
  parts.hardhat_mesh.name = 'hardhat_mesh';
  parts.hardhat_mesh.position.set(0, 0.2, 0);
  parts.hardhat_mesh.rotation.x = 0.05;
  parts.head.add(parts.hardhat_mesh);

  const sockets = {};
  for (const [side, sign] of [['l', -1], ['r', 1]]) {
    const arm = joint(parts.torso, `arm_${side}`, [sign * RIG.shoulderX, RIG.shoulderY, 0], upperArmGeometry(shirt), material);
    const forearm = joint(arm, `forearm_${side}`, [0, -RIG.upperArm, 0], forearmGeometry(shirt, skin), material);
    const hand = joint(forearm, `hand_${side}`, [0, -RIG.forearm, 0], handGeometry(side), material);
    sockets[side] = createAnchor(hand, `hand_${side}_tool_socket`, [0, -RIG.palm, 0], [-HALF_PI, 0, 0]);
    const leg = joint(parts.hip, `leg_${side}`, [sign * RIG.legX, -RIG.legDrop, 0], thighGeometry(), material);
    const shin = joint(leg, `shin_${side}`, [0, -RIG.thigh, 0], shinGeometry(), material);
    const foot = joint(shin, `foot_${side}`, [0, -RIG.shin, 0], footGeometry(), material);
    Object.assign(parts, {
      [`arm_${side}`]: arm,
      [`forearm_${side}`]: forearm,
      [`hand_${side}`]: hand,
      [`leg_${side}`]: leg,
      [`shin_${side}`]: shin,
      [`foot_${side}`]: foot,
      [`hand_${side}_tool_socket`]: sockets[side],
    });
  }

  const nameTagAnchor = createAnchor(group, 'name_tag_anchor', [0, 2.06, 0]);
  const tag = createNameTag();
  parts.name_tag = tag.sprite;
  nameTagAnchor.add(tag.sprite);

  finalizeAsset(group, {
    assetId: 'worker_character',
    category: 'character',
    physics: { bodyType: 'kinematicPosition', mass: 80, hardness: 1.2, breakThreshold: Infinity, friction: 0.4, restitution: 0 },
    // Kapsül: silindir + iki küre (yarıçap 0.26, toplam boy 1.82).
    colliders: [
      cylinderCollider(0.26, 0.65, [0, 0.91, 0]),
      ballCollider(0.26, [0, 0.26, 0]),
      ballCollider(0.26, [0, 1.56, 0]),
    ],
    anchors: {
      hand_r_tool_socket: sockets.r,
      hand_l_tool_socket: sockets.l,
      eye_anchor: createAnchor(parts.head, 'eye_anchor', [0, 0.16, -0.1]),
      name_tag_anchor: nameTagAnchor,
    },
    parts,
    controller: { radius: 0.26, halfHeight: 0.65, height: 1.82, eyeHeight: 1.62 },
    seatContact: [0, RIG.seatContactY, 0],
    role,
    tool: null,
    appearance: { name, title: '', hardhatColor: '', vestColor: '' },
    materials: { hardhat: hardhatMaterial, vest: vestMaterial },
    nameTag: tag,
  });
  setWorkerRole(group, role);
  applyWorkerPose(group, 'idle');
  return group;
}

/**
 * Baret ve yelek rengini (istenirse unvan ve adı) anında değiştirir.
 * Verilmeyen alanlar olduğu gibi kalır.
 */
export function setRoleAppearance(character, { hardhatColor, vestColor, title, name } = {}) {
  const { appearance, materials, nameTag } = character.userData;
  if (hardhatColor !== undefined) {
    materials.hardhat.color.set(hardhatColor);
    appearance.hardhatColor = `#${materials.hardhat.color.getHexString()}`;
  }
  if (vestColor !== undefined) {
    materials.vest.color.set(vestColor);
    appearance.vestColor = `#${materials.vest.color.getHexString()}`;
  }
  if (title !== undefined) appearance.title = title;
  if (name !== undefined) appearance.name = name;
  drawNameTag(nameTag, appearance.name, appearance.title, appearance.hardhatColor);
}

/** Hazır rollerden birini uygular. */
export function setWorkerRole(character, role) {
  const preset = ROLE_PRESETS[role];
  if (!preset) throw new Error(`setWorkerRole: bilinmeyen rol "${role}".`);
  character.userData.role = role;
  setRoleAppearance(character, preset);
}

/** Karaktere özel materyal ve dokuları siler; paylaşılan geometriye dokunmaz. */
export function disposeWorker(character) {
  const { materials, nameTag } = character.userData;
  character.removeFromParent();
  materials.hardhat.dispose();
  materials.vest.dispose();
  nameTag.texture.dispose();
  nameTag.sprite.material.dispose();
}

/* ========================================================================== */
/* 4. ALET TUTMA VE KOL ÇÖZÜCÜ                                                 */
/* ========================================================================== */

/** Aleti sağ el soketine takar; grip_pivot avuca oturur. null eli boşaltır. */
export function equipTool(character, tool) {
  const socket = character.userData.anchors.hand_r_tool_socket;
  const previous = character.userData.tool;
  if (previous) previous.removeFromParent();
  character.userData.tool = tool;
  if (!tool) return;
  const grip = tool.userData.anchors.grip_pivot;
  if (!grip) throw new Error(`"${tool.userData.assetId}" elde tutulamaz: grip_pivot yok.`);
  tool.removeFromParent();
  tool.position.set(0, 0, 0);
  tool.quaternion.identity();
  tool.scale.setScalar(1);
  tool.updateMatrixWorld(true);
  const inverse = tool.matrixWorld.clone().invert().multiply(grip.matrixWorld).invert();
  inverse.decompose(tool.position, tool.quaternion, tool.scale);
  socket.add(tool);
}

/**
 * Omuz-dirsek-bilek zincirini, avuç içi dünya uzayındaki hedefe gelecek şekilde çözer.
 * El arabası kolu, direksiyon, hortum başlığı ve çift elli aletler için.
 *
 * @param {THREE.Group} character
 * @param {'l'|'r'} side
 * @param {THREE.Vector3} target dünya konumu
 * @param {THREE.Quaternion} [orientation] tool socket'in istenen dünya yönü
 * @returns {number} avucun hedefe kalan uzaklığı (m); kol yetişiyorsa ~0
 */
export function reachHand(character, side, target, orientation = null) {
  const { parts } = character.userData;
  const arm = parts[`arm_${side}`];
  const forearm = parts[`forearm_${side}`];
  const hand = parts[`hand_${side}`];
  const socket = parts[`hand_${side}_tool_socket`];
  const torso = arm.parent;
  torso.updateWorldMatrix(true, false);

  const goal = target.clone().applyMatrix4(torso.matrixWorld.clone().invert());
  let handRotation = null;
  let lower = RIG.forearm + RIG.palm;
  if (orientation) {
    const torsoRotation = torso.getWorldQuaternion(new THREE.Quaternion());
    handRotation = torsoRotation.invert().multiply(orientation).multiply(socket.quaternion.clone().invert());
    goal.sub(socket.position.clone().applyQuaternion(handRotation));
    lower = RIG.forearm;
  }

  const upper = RIG.upperArm;
  const direction = goal.sub(arm.position);
  const wanted = direction.length();
  const distance = Math.min(upper + lower - 0.002, Math.max(Math.abs(upper - lower) + 0.02, wanted));
  if (wanted > 1e-6) direction.divideScalar(wanted);
  else direction.set(0, -1, 0);

  const cosine = (upper * upper + lower * lower - distance * distance) / (2 * upper * lower);
  const bend = Math.PI - Math.acos(Math.min(1, Math.max(-1, cosine)));

  // Dirsek aşağı, hafif dışa ve geriye bakar.
  const pole = vec(side === 'l' ? -0.45 : 0.45, -1, 0.35);
  pole.addScaledVector(direction, -pole.dot(direction));
  if (pole.lengthSq() < 1e-6) pole.set(side === 'l' ? -1 : 1, 0, 0).addScaledVector(direction, -direction.x * (side === 'l' ? -1 : 1));
  pole.normalize();
  const hinge = pole.clone().cross(direction);
  const wristLocal = vec(0, -upper - lower * Math.cos(bend), -lower * Math.sin(bend)).normalize();
  const localPole = wristLocal.clone().cross(vec(1, 0, 0));
  const from = new THREE.Matrix4().makeBasis(wristLocal, vec(1, 0, 0), localPole);
  const to = new THREE.Matrix4().makeBasis(direction, hinge, pole);
  arm.quaternion.setFromRotationMatrix(to.multiply(from.transpose()));
  forearm.rotation.set(bend, 0, 0);
  if (handRotation) hand.quaternion.copy(arm.quaternion.clone().multiply(forearm.quaternion).invert().multiply(handRotation));
  else hand.quaternion.identity();
  return Math.abs(wanted - distance);
}

/* ========================================================================== */
/* 5. POZLAR                                                                   */
/* ========================================================================== */

const JOINTS = ['hip', 'torso', 'head', 'arm_l', 'arm_r', 'forearm_l', 'forearm_r', 'hand_l', 'hand_r', 'leg_l', 'leg_r', 'shin_l', 'shin_r', 'foot_l', 'foot_r'];

/** Kalça yüksekliğini, alttaki ayak tam zemine basacak şekilde ayarlar. */
function plantFeet(parts) {
  const reach = (side) => {
    const thigh = parts[`leg_${side}`].rotation.x;
    const shin = thigh + parts[`shin_${side}`].rotation.x;
    const pitch = shin + parts[`foot_${side}`].rotation.x;
    // Parmak ucu ya da topuk bilekten ne kadar aşağıda.
    const sole = Math.max(RIG.toe * Math.sin(-pitch), RIG.heel * Math.sin(pitch), 0) + RIG.ankle * Math.cos(pitch);
    return RIG.thigh * Math.cos(thigh) + RIG.shin * Math.cos(shin) + sole;
  };
  parts.hip.position.y = Math.max(reach('l'), reach('r')) + RIG.legDrop;
}

function setLeg(parts, side, thigh, knee, toe = 0) {
  parts[`leg_${side}`].rotation.x = thigh;
  parts[`shin_${side}`].rotation.x = -knee;
  parts[`foot_${side}`].rotation.x = knee - thigh + toe;
}

function walkLegs(parts, phase) {
  for (const [side, offset] of [['l', 0], ['r', 0.5]]) {
    const angle = (phase + offset) * TAU;
    const lift = Math.max(0, Math.cos(angle));
    setLeg(parts, side, 0.5 * Math.sin(angle) + lift * 0.12, 0.08 + lift * 0.85, -lift * 0.3);
  }
}

/**
 * Aleti karakter uzayında verilen duruşa getirir; varsa sol el de yetişir.
 * slide: sol elin sap üzerindeki yeri (1 = grip_left, 0 = sağ elin yanı).
 */
function holdToolAt(character, position, euler, slide = 1) {
  const { tool } = character.userData;
  const rotation = new THREE.Quaternion().setFromEuler(euler);
  const world = character.getWorldQuaternion(new THREE.Quaternion());
  const missRight = reachHand(character, 'r', character.localToWorld(position.clone()), world.multiply(rotation));
  const left = tool && tool.userData.anchors.grip_left;
  if (!left) return { right: missRight, left: null };
  tool.updateWorldMatrix(true, false);
  const target = tool.localToWorld(left.position.clone().multiplyScalar(slide));
  return { right: missRight, left: reachHand(character, 'l', target) };
}

const SWING_KEYS = [
  // [faz, avuç x, y, z, sapın öne yatması, gövde eğimi (+ geri), gövde dönüşü, sapın yana yatması, sol el kayması]
  [0.0, 0.17, 1.0, -0.27, 0.12, -0.05, -0.12, 0.28, 1.0],
  [0.24, 0.22, 1.32, -0.26, -0.3, 0.06, -0.26, 0.05, 1.0],
  [0.42, 0.22, 1.5, -0.2, -0.9, 0.14, -0.34, -0.08, 0.95],
  [0.52, 0.14, 1.36, -0.36, 0.5, -0.1, -0.16, 0.08, 0.65],
  [SLEDGE_HIT_PHASE, 0.05, 1.0, -0.42, 1.55, -0.34, -0.04, 0.1, 0.36],
  [0.7, 0.05, 0.98, -0.41, 1.6, -0.35, -0.04, 0.1, 0.36],
  [1.0, 0.17, 1.0, -0.27, 0.12, -0.05, -0.12, 0.28, 1.0],
];

function sampleSwing(phase) {
  const t = phase - Math.floor(phase);
  let k = 0;
  while (k < SWING_KEYS.length - 2 && SWING_KEYS[k + 1][0] <= t) k++;
  const a = SWING_KEYS[k];
  const b = SWING_KEYS[k + 1];
  const local = (t - a[0]) / (b[0] - a[0]);
  // İniş (0.42-0.60) yavaşlamadan geçer; diğer aralıklar yumuşatılır.
  const mix = k === 2 ? local * local : k === 3 ? local : smooth(local);
  return a.map((value, i) => value + (b[i] - value) * mix);
}

const POSES = {
  idle({ parts }, { phase = 0 }) {
    const breath = Math.sin(phase * TAU);
    setLeg(parts, 'l', 0.04, 0.06);
    setLeg(parts, 'r', -0.02, 0.05);
    parts.torso.rotation.x = 0.012 * breath;
    parts.head.rotation.x = -0.012 * breath;
    for (const [side, sign] of [['l', -1], ['r', 1]]) {
      parts[`arm_${side}`].rotation.set(0.05, 0, sign * (0.13 + 0.012 * breath));
      parts[`forearm_${side}`].rotation.x = 0.28;
    }
    plantFeet(parts);
  },

  walk({ parts }, { phase = 0 }) {
    const swing = Math.sin(phase * TAU);
    walkLegs(parts, phase);
    parts.hip.rotation.y = -0.09 * swing;
    parts.torso.rotation.set(-0.05, 0.17 * swing, 0);
    parts.head.rotation.set(0.05, -0.08 * swing, 0);
    parts.arm_l.rotation.set(-0.5 * swing, 0, -0.1);
    parts.arm_r.rotation.set(0.5 * swing, 0, 0.1);
    parts.forearm_l.rotation.x = 0.42 - 0.2 * swing;
    parts.forearm_r.rotation.x = 0.42 + 0.2 * swing;
    plantFeet(parts);
  },

  /** Aleti taşıma duruşu. `moving: true` ile bacaklar yürür. */
  hold(character, { phase = 0, moving = false }) {
    const { parts, tool } = character;
    if (moving) walkLegs(parts, phase);
    else {
      setLeg(parts, 'l', 0.1, 0.1);
      setLeg(parts, 'r', -0.08, 0.08);
    }
    plantFeet(parts);
    parts.arm_l.rotation.set(0.08, 0, -0.14);
    parts.forearm_l.rotation.x = 0.35;
    const carry = (tool && tool.userData.carry) || { position: [0.24, 1.02, -0.34], rotationEuler: [0, 0, 0] };
    if (tool && tool.userData.anchors.grip_left) parts.torso.rotation.y = -0.32;
    return holdToolAt(character.group, new THREE.Vector3().fromArray(carry.position), new THREE.Euler(...carry.rotationEuler));
  },

  /** phase 0..1 bir vuruş; temas anı SLEDGE_HIT_PHASE. */
  sledgehammer(character, { phase = 0 }) {
    const { parts } = character;
    const [, x, y, z, pitch, lean, twist, roll, slide] = sampleSwing(phase);
    const crouch = Math.max(0, -lean) * 0.55;
    setLeg(parts, 'l', 0.3 + crouch, 0.24 + crouch * 1.5);
    setLeg(parts, 'r', -0.22 + crouch * 0.4, 0.16 + crouch);
    plantFeet(parts);
    parts.torso.rotation.set(lean, twist, 0);
    parts.head.rotation.set(-lean * 0.35 - 0.1, -twist * 0.8, 0);
    return holdToolAt(character.group, vec(x, y, z), new THREE.Euler(-pitch, 0, roll), slide);
  },

  /**
   * El arabası itme. handTargets.left / right: arabanın handle_left_anchor ve
   * handle_right_anchor dünya konumları; verilmezse varsayılan kol yüksekliği kullanılır.
   */
  push(character, { phase = 0, moving = true, handTargets = {} }) {
    const { parts, group } = character;
    if (moving) walkLegs(parts, phase);
    else {
      setLeg(parts, 'l', 0.28, 0.2);
      setLeg(parts, 'r', -0.2, 0.12);
    }
    plantFeet(parts);
    parts.torso.rotation.set(-0.24, moving ? 0.04 * Math.sin(phase * TAU) : 0, 0);
    parts.head.rotation.x = 0.18;
    group.updateWorldMatrix(true, false);
    const left = handTargets.left || group.localToWorld(vec(-0.27, 0.8, -0.28));
    const right = handTargets.right || group.localToWorld(vec(0.27, 0.8, -0.28));
    return { left: reachHand(group, 'l', left), right: reachHand(group, 'r', right) };
  },

  /** Oturma. handTargets ile eller direksiyona ya da joystick'lere gider. */
  sit(character, { phase = 0, handTargets = {} }) {
    const { parts, group } = character;
    const breath = Math.sin(phase * TAU);
    parts.hip.position.y = RIG.seatedHipY;
    for (const [side, sign] of [['l', -1], ['r', 1]]) {
      setLeg(parts, side, HALF_PI - 0.06, HALF_PI - 0.06);
      parts[`leg_${side}`].rotation.y = sign * -0.12;
    }
    parts.torso.rotation.x = 0.1 + 0.01 * breath;
    parts.head.rotation.x = -0.08;
    group.updateWorldMatrix(true, false);
    const left = handTargets.left || group.localToWorld(vec(-0.135, 0.635, -0.25));
    const right = handTargets.right || group.localToWorld(vec(0.135, 0.635, -0.25));
    return { left: reachHand(group, 'l', left), right: reachHand(group, 'r', right) };
  },
};

export const WORKER_POSES = Object.freeze(Object.keys(POSES));

/**
 * Karakteri verilen poza getirir; durum tutmaz, her karede yeniden çağrılabilir.
 *
 * @param {THREE.Group} character
 * @param {'idle'|'walk'|'hold'|'sledgehammer'|'push'|'sit'} pose
 * @param {{phase?:number, moving?:boolean, handTargets?:{left?:THREE.Vector3, right?:THREE.Vector3}}} [options]
 * @returns {{left:number|null, right:number|null}|undefined} el hedefi olan pozlarda
 *   avuçların hedefe kalan uzaklığı (m)
 */
export function applyWorkerPose(character, pose, options = {}) {
  const apply = POSES[pose];
  if (!apply) throw new Error(`applyWorkerPose: bilinmeyen poz "${pose}". Geçerli pozlar: ${WORKER_POSES.join(', ')}`);
  const { parts, tool } = character.userData;
  for (const name of JOINTS) parts[name].rotation.set(0, 0, 0);
  parts.hip.position.set(0, RIG.hipY, 0);
  return apply({ group: character, parts, tool }, options);
}

/**
 * Karakteri bir oturma noktasına (sandalye seat_anchor, araç driver_seat) bağlar.
 * Kalkarken: character.removeFromParent(), sahneye ekleyin ve exit_anchor'a taşıyın.
 */
export function seatWorker(character, seatAnchor, options = {}) {
  seatAnchor.add(character);
  character.position.fromArray(character.userData.seatContact).negate();
  character.quaternion.identity();
  return applyWorkerPose(character, 'sit', options);
}
