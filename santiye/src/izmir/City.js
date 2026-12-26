/**
 * Bayraklı, İzmir: gerçek yerinde ve ölçüsünde binalar, yollar, parklar, körfez.
 * Kaynak: © OpenStreetMap katkıcıları (ODbL), Overture Maps. Folkart Towers parseli boştur: şantiye orada.
 */
import * as THREE from 'three';
import { getMaterial, getTileMeters } from '../assets/ProceduralTextures.js';
import { enrichGround } from '../game/Visuals.js';
import { NONE, nearbyHouses, nearbyTrees } from './Nearby.js';
import { Blocks } from './Blocks.js';
import { Bricks, calm, sized } from './Bricks.js';
import { ALPHABET, AREAS, BUILDINGS, NAMES, PARCEL, ROADS, TREES } from './MapData.js';

export { PARCEL };
export const HALF_MAP = 1000;
const value = Object.fromEntries([...ALPHABET].map((letter, i) => [letter, i]));
const two = (text, at) => value[text[at]] * 90 + value[text[at + 1]];
const place = (text, at) => two(text, at) / 4 - 1010;
const points = (text, at, n) => Array.from({ length: n }, (_, i) => [place(text, at + i * 4), place(text, at + i * 4 + 2)]);

/** Harita metresinden oyun dünyasına. south: orijinin parsel ortasından uzaklığı (parsel ekseninde). */
export function mapMatrix(south) {
  const site = new THREE.Matrix4().makeTranslation(PARCEL.x, 0, PARCEL.z).multiply(new THREE.Matrix4().makeRotationY(((90 - PARCEL.angle) * Math.PI) / 180)).multiply(new THREE.Matrix4().makeTranslation(0, 0, south));
  return site.invert();
}

let parsed = null;
/** { x, z, w, d, turn, h, style }; şantiyeye yakından uzağa sıralı */
export function cityBuildings() {
  if (parsed) return parsed;
  parsed = [];
  for (let at = 0; at < BUILDINGS.length; at += 13) {
    parsed.push({ x: place(BUILDINGS, at), z: place(BUILDINGS, at + 2), w: two(BUILDINGS, at + 4) / 10, d: two(BUILDINGS, at + 6) / 10, turn: (-two(BUILDINGS, at + 8) / 90 / 180) * Math.PI, h: two(BUILDINGS, at + 10) / 10, style: value[BUILDINGS[at + 12]] });
  }
  return parsed;
}

/** Orijindeki kare alana (yarı kenar near) giren bina çizilmez. */
const inside = (at, { w, d }, near) => near > 0 && Math.max(Math.abs(at.x), Math.abs(at.z)) < near + Math.min(w, d) / 2;

const PAINT = [
  [0xe8dcc6, 0xe0cdb0, 0xeee8dc, 0xd6bca0, 0xcdd6d0, 0xe6c9a4],
  [0xece4d2, 0xe2d6c0, 0xf0ece2, 0xdcc4ac],
  [0xf4f3ee, 0xe6e8e8, 0xece2d6, 0xd2dade],
  [0xb0b4b6, 0xc4c2bc, 0x96a0a8, 0xb8a898],
  [0x5c7c94, 0x6e8696, 0x4a6882],
  [0xd4aa8a, 0xc6baaa, 0xbac6cc, 0xc89a7c],
];

/** Pencereler: konutta tek tek, sanayide bant, kulede boydan boya cam. Piksel altına inince ortalaması kalır. */
const FACADE = /* glsl */ `
  float style = floor(vLook.x + 0.5);
  if (vFlat < 0.5) {
    vec2 px = max(fwidth(vWall), vec2(1e-4));
    float cellW = style == 4.0 ? 1.6 : style == 3.0 ? 4.5 : 3.1;
    float floorH = style == 4.0 ? 3.8 : style == 3.0 ? floor(vSpan.y * 20.0 + 0.5) / 20.0 : (vSpan.y - 0.3) / max(1.0, floor((vSpan.y - 0.3) / 3.05 + 0.5));
    float n = max(1.0, floor(vSpan.x / cellW + 0.03));
    float w = vSpan.x / n;
    float floors = max(1.0, floor((vSpan.y - 0.3) / floorH + 0.03));
    vec2 cell = vec2(floor(vWall.x / w), floor(vWall.y / floorH));
    vec2 q = vec2(vWall.x - cell.x * w, vWall.y - cell.y * floorH);
    float side = style == 4.0 ? 0.07 : style == 3.0 ? 0.3 : w * 0.25;
    float storey = floorH / 3.05;
    vec2 v = style == 4.0 ? vec2(0.55, 3.75) : style == 3.0 ? vec2(floorH * 0.52, floorH * 0.74) : vec2(0.95, 2.37) * storey;
    if (style != 3.0 && style != 4.0 && style != 0.0 && cell.y < 0.5) { side = 0.25; v = vec2(0.3, 2.6); } /* dükkân */
    float there = step(cell.y, floors - 0.5);
    float open_ = band(q.x, side, w - side, px.x) * band(q.y, v.x, v.y, px.y);
    float fade = smoothstep(0.35, 0.9, max(px.x / w, px.y / floorH) * 2.0);
    float glass = mix(open_, (1.0 - 2.0 * side / w) * (v.y - v.x) / floorH, fade) * there;
    float seed = speck(cell + floor(vLook.y * 90.0 + 0.5));
    vec2 in_ = vec2(q.x - side, q.y - v.x);
    vec2 size = vec2(w - 2.0 * side, v.y - v.x);
    float home = style == 3.0 || style == 4.0 ? 0.0 : 1.0;
    float bars = max(1.0 - band(in_.x, 0.06, size.x - 0.06, px.x) * band(in_.y, 0.06, size.y - 0.06, px.y), band(in_.x, size.x * 0.5 - 0.035, size.x * 0.5 + 0.035, px.x));
    float drawn = 0.16 + seed * 0.2;
    float folds = 0.9 + 0.1 * sin(in_.x * 42.0) * (1.0 - smoothstep(0.03, 0.08, px.x));
    float cloth = home * step(1.0, cell.y) * (1.0 - band(in_.x, size.x * drawn, size.x * (1.0 - drawn), px.x));
    vec3 pane = mix(vec3(0.03, 0.04, 0.055), vec3(0.5, 0.49, 0.46) * folds, cloth);
    if (style == 4.0) pane = mix(diffuseColor.rgb * 0.55, vec3(0.06, 0.08, 0.1), 0.35 + seed * 0.12);
    pane = mix(pane, style == 4.0 ? vec3(0.45, 0.48, 0.5) : vec3(0.8, 0.8, 0.77), bars * (1.0 - fade));
    /* söve ve denizlik */
    float around = band(q.x, side - 0.13, w - side + 0.13, px.x) * band(q.y, v.x - 0.09, v.y + 0.13, px.y) * home * there * (1.0 - fade);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.79), around);
    diffuseColor.rgb = mix(diffuseColor.rgb, pane, glass);
    if (home > 0.5) diffuseColor.rgb *= 1.0 - 0.45 * band(q.y, v.x - 0.2, v.x - 0.09, px.y) * band(q.x, side - 0.1, w - side + 0.1, px.x) * there * (1.0 - fade);
    /* balkon ve kat çizgisi */
    if (style == 1.0 || style == 2.0 || style == 5.0) diffuseColor.rgb *= 1.0 - 0.22 * band(q.y, -0.1, 0.22, px.y) * (1.0 - smoothstep(0.3, 0.8, px.y / floorH * 2.0));
    /* fabrikada oluklu sac */
    if (style == 3.0) diffuseColor.rgb *= mix(1.0, 0.8 + 0.3 * smoothstep(0.1, 0.4, abs(fract(vWall.x / 0.3) - 0.5)), (1.0 - smoothstep(0.05, 0.15, px.x)) * (1.0 - glass));
    diffuseColor.rgb *= 0.82 + 0.18 * smoothstep(0.0, 2.5, vWall.y);
    gloss = glass * (1.0 - bars * 0.8) * (1.0 - cloth * 0.5);
  } else {
    diffuseColor.rgb = style == 0.0 ? diffuseColor.rgb : mix(diffuseColor.rgb, vec3(0.42, 0.41, 0.39), 0.75);
  }`;

function facadeMaterial(texture) {
  const material = getMaterial(texture).clone();
  material.color.set(0xffffff);
  return sized(material, getTileMeters(texture), 'box', { key: `city-${texture}`, facade: FACADE });
}

/** Yere yapışık katmanlar aynı yükseklikte çizilir; sıra ve kaydırma titremeyi önler. */
function ground(material, layer) {
  Object.assign(material, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -layer * 6 });
  return material;
}
function flat(geometry, material, layer, parent) {
  const mesh = new THREE.Mesh(geometry, ground(material, layer));
  mesh.renderOrder = -8 + layer * 0.1;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
/** Yatay yüzeye normal ve dünya ölçüsünde doku yazar. */
function layGround(geometry, texture) {
  const { position } = geometry.attributes;
  const tile = getTileMeters(texture);
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from(position.array, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: position.count }, (_, i) => [position.getX(i) / tile[0], -position.getZ(i) / tile[1]]).flat(), 2));
}
/** Mahalle zemini 70 m için; şehir ölçeğinde uzaktaki desen ortalamasına söner. */
function vast(material) {
  const { onBeforeCompile, customProgramCacheKey } = material;
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    shader.fragmentShader = shader.fragmentShader.replace('float patches =', `tone = mix(tone, texture2D(map, vMapUv, 12.0).rgb, smoothstep(30.0, 200.0, length(vViewPosition)) * 0.95);
          tone *= 0.88 + 0.24 * vNoise(spot * 0.021);
          float patches =`);
  };
  material.customProgramCacheKey = () => `${customProgramCacheKey()}:vast`;
  return material;
}
/** Mahalledeki çimen zemin. */
const meadow = (rich) => (rich ? vast(enrichGround(getMaterial('grass').clone(), false)) : calm(getMaterial('grass').clone()));
function planar(list, tile) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([x, z]) => [x, 0, z]), 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(list.flatMap(() => [0, 1, 0]), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(list.flatMap(([x, z]) => [x / tile[0], -z / tile[1]]), 2));
  return geometry;
}

const ROAD_LINES = /* glsl */ `#include <color_fragment>
  { float w = vRoad.z; vec2 px = max(fwidth(vRoad.xy), vec2(1e-4));
    if (w > 6.5) {
      float edge = abs(abs(vRoad.x) - (w * 0.5 - 0.35));
      float middle = abs(vRoad.x);
      float dash = step(fract(vRoad.y / 9.0), 0.45);
      float paint = (1.0 - smoothstep(0.06, 0.06 + px.x, edge)) + (1.0 - smoothstep(0.07, 0.07 + px.x, middle)) * dash;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78), clamp(paint, 0.0, 1.0) * 0.85 * clamp(0.16 / px.x, 0.0, 1.0));
    } }`;

const PAVING = /* glsl */ `#include <color_fragment>
  { vec2 px = max(fwidth(vRoad.xy), vec2(1e-4));
    float inner = vRoad.z * 0.5 - abs(vRoad.x);
    vec2 q = abs(fract(vec2(inner, vRoad.y) / vec2(0.6, 0.6)) - 0.5) * 0.6;
    float line = max(smoothstep(0.29 - px.x, 0.293, q.x), smoothstep(0.29 - px.y, 0.293, q.y)) * clamp(0.012 / max(px.x, px.y), 0.0, 1.0);
    diffuseColor.rgb *= 1.0 - 0.45 * clamp(line, 0.0, 1.0);
    if (vRoad.z > 8.5) {
      float curb = smoothstep(1.8 - px.x, 1.8 + px.x, inner);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.73, 0.69), curb * 0.85);
      diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(1.93, 1.99, inner) * clamp(0.1 / px.x, 0.0, 1.0);
    } }`;

/** Kıvrılan şerit: köşeler açıortaydan birleşir. */
function ribbons(roads, tile) {
  const [position, uv, road, index] = [[], [], [], []];
  for (const { width, list } of roads) {
    const start = position.length / 3;
    let along = 0;
    list.forEach(([x, z], i) => {
      const [a, b] = [list[Math.max(0, i - 1)], list[Math.min(list.length - 1, i + 1)]];
      const unit = (p, q) => {
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      };
      const before = i ? unit(a, [x, z]) : unit([x, z], b);
      const after = i < list.length - 1 ? unit([x, z], b) : before;
      let [dx, dz] = [before[0] + after[0], before[1] + after[1]];
      const l = Math.hypot(dx, dz) || 1;
      [dx, dz] = [dx / l, dz / l];
      const miter = Math.min(1.8, 1 / Math.max(0.3, dx * after[0] + dz * after[1]));
      if (i) along += Math.hypot(x - a[0], z - a[1]);
      // Uçlar biraz uzar: kavşakta boşluk kalmaz.
      const push = i === 0 ? -width * 0.3 : i === list.length - 1 ? width * 0.3 : 0;
      for (const side of [-1, 1]) {
        const [px, pz] = [x + dx * push - dz * side * miter * width * 0.5, z + dz * push + dx * side * miter * width * 0.5];
        position.push(px, 0, pz);
        uv.push(px / tile[0], -pz / tile[1]);
        road.push((side * width) / 2, along, width);
      }
      if (i) index.push(start + i * 2 - 2, start + i * 2 - 1, start + i * 2, start + i * 2 - 1, start + i * 2 + 1, start + i * 2);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('road', new THREE.Float32BufferAttribute(road, 3));
  geometry.setIndex(index);
  return geometry;
}

/** Beşik çatı: boyu X, eni Z. */
function gable() {
  const v = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [0.5, 1, 0]];
  const faces = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [0, 3, 4], [2, 1, 5], [0, 1, 2], [0, 2, 3]].map((face) => {
    // Yüzler dışarı baksın.
    const [a, b, c] = face.map((i) => new THREE.Vector3(...v[i]));
    const out = a.clone().add(b).add(c).divideScalar(3).sub(new THREE.Vector3(0, 0.3, 0));
    return b.sub(a).cross(c.sub(a)).dot(out) < 0 ? [face[0], face[2], face[1]] : face;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat().flatMap((i) => v[i]), 3));
  geometry.computeVertexNormals();
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(faces.flat().flatMap((i, k) => [v[i][0] * 12, k > 17 ? v[i][2] * 6 : v[i][1] * 3]), 2));
  return geometry;
}

/**
 * Şehrin görüntüsü.
 * @param {{ matrix: THREE.Matrix4, rich: boolean, hole?: number, near?: number, yard?: number[] }} options
 *   hole: orijinde zeminin açık kaldığı karenin yarı kenarı; near: içine bina ve ağaç konmayan kare; yard: toprak zeminli arsa [x0, x1, z0, z1]
 */
export function createCity({ matrix, rich, hole = 0, near = 0, yard = null }) {
  const city = new THREE.Group();
  city.name = 'izmir';
  const map = new THREE.Group(); // harita ekseninde duranlar
  map.applyMatrix4(matrix);
  city.add(map);

  /* zemin: çukurun yeri açık */
  const edge = 2600;
  const shape = new THREE.Shape([[-edge, -edge], [edge, -edge], [edge, edge], [-edge, edge]].map(([x, y]) => new THREE.Vector2(x, y)));
  if (hole) shape.holes.push(new THREE.Path([[-hole, -hole], [-hole, hole], [hole, hole], [hole, -hole]].map(([x, y]) => new THREE.Vector2(x, y))));
  const base = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
  base.setIndex([...base.index.array].reverse());
  layGround(base, 'grass');
  flat(base, meadow(rich), 0, city);
  if (yard) {
    const [x0, x1, z0, z1] = yard;
    const lot = new THREE.Shape([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, y]) => new THREE.Vector2(x, y)));
    lot.holes.push(...shape.holes);
    const plane = new THREE.ShapeGeometry(lot).rotateX(Math.PI / 2);
    plane.setIndex([...plane.index.array].reverse());
    layGround(plane, 'soil');
    const earth = getMaterial('soil').clone();
    earth.bumpScale = 1.3;
    flat(plane, rich ? vast(enrichGround(earth, true)) : calm(earth), 7, city);
  }

  /* park, toprak, deniz */
  const areas = [[], [], []];
  for (let at = 0; at < AREAS.length; at += 13) areas[value[AREAS[at]] - 1].push(...points(AREAS, at + 1, 3));
  for (const list of areas) {
    for (let i = 0; i < list.length; i += 3) {
      const [a, b, c] = list.slice(i, i + 3);
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) [list[i + 1], list[i + 2]] = [c, b]; // yüzler yukarı baksın
    }
  }
  const soil = calm(getMaterial('soil').clone());
  soil.color.multiply(new THREE.Color(0xe8d2b0));
  soil.bumpScale = 1.3;
  flat(planar(areas[0], getTileMeters('grass')), meadow(rich), 2, map);
  flat(planar(areas[1], getTileMeters('soil')), soil, 1, map);
  flat(planar(areas[2], [1, 1]), new THREE.MeshStandardMaterial({ color: 0x1f6680, roughness: 0.16, metalness: 0.25 }), 3, map);

  /* yollar */
  const roads = [[], [], []];
  for (let at = 0; at < ROADS.length;) {
    const n = two(ROADS, at + 2);
    roads[value[ROADS[at]]].push({ width: value[ROADS[at + 1]] / 4, list: points(ROADS, at + 4, n) });
    at += 4 + n * 4;
  }
  const asphalt = getMaterial('asphalt').clone();
  asphalt.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute vec3 road; varying vec3 vRoad; void main() { vRoad = road;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vRoad; void main() {').replace('#include <color_fragment>', ROAD_LINES);
  };
  asphalt.customProgramCacheKey = () => 'izmir-road';
  // Kaldırım: karo derzleri ve açık renk bordür.
  const pavement = getMaterial('concrete_dry').clone();
  pavement.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute vec3 road; varying vec3 vRoad; void main() { vRoad = road;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vRoad; void main() {').replace('#include <color_fragment>', PAVING);
  };
  pavement.customProgramCacheKey = () => 'izmir-pavement';
  flat(ribbons(roads[1], getTileMeters('concrete_dry')), pavement, 4, map);
  const walks = roads[0].filter(({ width }) => width >= 5).map(({ width, list }) => ({ width: width + 4, list }));
  flat(ribbons(walks, getTileMeters('concrete_dry')), pavement, 4, map);
  flat(ribbons(roads[0], getTileMeters('asphalt')), asphalt, 5, map);
  const ballast = calm(getMaterial('soil').clone());
  ballast.color.multiply(new THREE.Color(0xb8a898));
  flat(ribbons(roads[2], getTileMeters('soil')), ballast, 6, map);

  /* binalar */
  const spot = new THREE.Vector3();
  const list = cityBuildings().filter((b) => !inside(spot.set(b.x, 0, b.z).applyMatrix4(matrix), b, near));
  // Yakından tuğla, uzaktan boya: her yedi apartmandan biri tuğla cepheli.
  const bare = (b, i) => rich && [1, 2, 5].includes(b.style) && i % 7 === 3;
  const kinds = [false, true].map((brick) => {
    const own = list.map((b, i) => [b, i]).filter(([b, i]) => bare(b, i) === brick);
    const walls = new Bricks(map, 'box', facadeMaterial(brick ? 'brick_wall' : 'stucco'), { capacity: Math.max(1, own.length), cast: rich });
    const look = new Float32Array(Math.max(1, own.length) * 2);
    own.forEach(([b, i], k) => look.set([b.style, (i * 0.618) % 1], k * 2));
    walls.mesh.geometry = walls.mesh.geometry.clone();
    walls.mesh.geometry.setAttribute('look', new THREE.InstancedBufferAttribute(look, 2));
    return walls;
  });
  const houses = list.filter(({ style }) => style === 0);
  const roofs = new THREE.InstancedMesh(gable(), getMaterial('roof_tiles').clone(), Math.max(1, houses.length));
  const [turn, size, up, color] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0), new THREE.Color()];
  const plain = [];
  const walls = [];
  list.forEach((b, i) => {
    const paint = PAINT[b.style];
    const brick = bare(b, i);
    turn.makeRotationAxis(up, b.turn).setPosition(b.x, b.h / 2, b.z);
    const index = kinds[Number(brick)].add(turn, size.set(b.w, b.h, b.d), brick ? 0xffffff : paint[(i * 7) % paint.length]);
    walls.push({ set: kinds[Number(brick)], index, matrix: turn.clone(), size: size.clone() });
    if (b.style !== 0) return;
    const wide = b.w >= b.d;
    const [span, long] = wide ? [b.d + 0.7, b.w + 0.7] : [b.w + 0.7, b.d + 0.7];
    const wall = turn.clone();
    const roof = new THREE.Matrix4().makeRotationAxis(up, b.turn + (wide ? 0 : Math.PI / 2)).setPosition(b.x, b.h, b.z).scale(new THREE.Vector3(long, Math.min(span * 0.24, 2.2), span));
    roofs.setMatrixAt(plain.length, roof);
    roofs.setColorAt(plain.length, color.set([0xffffff, 0xf4e4da, 0xe9d2c4, 0xffeee4][i % 4]));
    plain.push({ index, wall, roof, size: size.clone() });
  });
  roofs.frustumCulled = false;
  roofs.castShadow = rich;
  roofs.receiveShadow = true;
  map.add(roofs);
  const nearHouses = nearbyHouses(map, houses, rich ? 20 : 4, (k, hidden) => {
    const { index, wall, roof, size: s } = plain[k];
    kinds[0].set(index, wall, hidden ? new THREE.Vector3() : s);
    roofs.setMatrixAt(k, hidden ? NONE : roof);
    roofs.instanceMatrix.needsUpdate = true;
  });

  const blocks = new Blocks(map, {
    list, rich, centre: new THREE.Vector3(PARCEL.x, 0, PARCEL.z),
    colorOf: (b, i) => PAINT[b.style][(i * 7) % PAINT[b.style].length],
    brickOf: bare,
    hide: (i, hidden) => {
      const { set, index, matrix: own, size: s } = walls[i];
      set.set(index, own, hidden ? new THREE.Vector3() : s);
    },
  });

  /* ağaçlar */
  const woods = points(TREES, 0, TREES.length / 4).filter(([x, z]) => !inside(spot.set(x, 0, z).applyMatrix4(matrix), { w: 4, d: 4 }, near));
  const count = woods.length;
  const crown = new THREE.IcosahedronGeometry(1, rich ? 2 : 1);
  const at = crown.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    const bump = 1 + Math.sin(v.x * 5 + 1) * Math.sin(v.y * 6) * Math.sin(v.z * 5 + 2) * 0.28 + Math.sin(v.x * 13 + v.y * 11 + v.z * 9) * 0.05;
    at.setXYZ(i, v.x * bump, v.y * bump, v.z * bump);
  }
  crown.computeVertexNormals();
  const crowns = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), count);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.22, 1, 6).translate(0, 0.5, 0), getMaterial('bark'), count);
  const standing = woods.map(([x, z], i) => {
    const tall = [7.4, 12, 8.5][i % 3];
    const slim = [0.36, 0.13, 0.26][i % 3];
    return [new THREE.Matrix4().makeTranslation(x, 0, z).scale(new THREE.Vector3(1.4, tall * 0.55, 1.4)), new THREE.Matrix4().makeRotationY(i).setPosition(x, tall * 0.6, z).scale(new THREE.Vector3(tall * slim, tall * 0.4, tall * slim))];
  });
  standing.forEach(([trunk, crownAt], i) => {
    trunks.setMatrixAt(i, trunk);
    crowns.setMatrixAt(i, crownAt);
    crowns.setColorAt(i, color.setHSL(0.27 + ((i * 13) % 10) * 0.004, 0.36, 0.24 + ((i * 7) % 9) * 0.012));
  });
  for (const mesh of [crowns, trunks]) {
    mesh.frustumCulled = false;
    mesh.castShadow = rich;
    map.add(mesh);
  }
  const nearTrees = nearbyTrees(map, woods.map(([x, z]) => ({ x, z })), rich ? 26 : 8, (i, hidden) => {
    trunks.setMatrixAt(i, hidden ? NONE : standing[i][0]);
    crowns.setMatrixAt(i, hidden ? NONE : standing[i][1]);
    trunks.instanceMatrix.needsUpdate = crowns.instanceMatrix.needsUpdate = true;
  });
  city.updateMatrixWorld(true);
  const back = matrix.clone().invert();
  const eye = new THREE.Vector3();
  city.userData.update = (at, dt) => {
    eye.copy(at).applyMatrix4(back);
    nearHouses.update(eye, dt);
    blocks.update(eye, dt);
    nearTrees.update(eye, dt);
  };
  return city;
}

/** Tanınan kulelerin adları. */
export function createLabels(matrix) {
  const group = new THREE.Group();
  for (const [name, x, z, h] of NAMES) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 72 });
    const pen = canvas.getContext('2d');
    pen.font = '600 40px system-ui, sans-serif';
    pen.textAlign = 'center';
    pen.lineWidth = 8;
    pen.strokeStyle = 'rgba(20,24,28,.75)';
    pen.strokeText(name, 256, 50);
    pen.fillStyle = '#fff';
    pen.fillText(name, 256, 50);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: true, fog: false }));
    label.position.set(x, h + 14, z).applyMatrix4(matrix);
    label.scale.set(0.24, 0.034, 1);
    group.add(label);
  }
  return group;
}

/** Zemin (orijindeki delik dışında) ve binalar için sabit çarpışma kutuları. */
export function solidCity(RAPIER, world, matrix, hole, { near = 0 } = {}) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const box = (x, y, z, w, h, d, turn) => world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setRotation(turn).setFriction(0.9), body);
  // Zemin küçük karolardır: kilometrelik tek kutuda çarpışma santimlerce şaşar.
  const still = new THREE.Quaternion();
  const cuts = [-hole, hole];
  for (let v = hole; v < 1400; v += 120) cuts.push(v + 120, -v - 120);
  cuts.sort((m, n) => m - n);
  for (let i = 1; i < cuts.length; i++) {
    for (let k = 1; k < cuts.length; k++) {
      const [x0, x1, z0, z1] = [cuts[i - 1], cuts[i], cuts[k - 1], cuts[k]];
      if (x0 !== -hole || z0 !== -hole) box((x0 + x1) / 2, -1, (z0 + z1) / 2, x1 - x0, 2, z1 - z0, still);
    }
  }
  const [base, own, at] = [new THREE.Quaternion().setFromRotationMatrix(matrix), new THREE.Quaternion(), new THREE.Vector3()];
  for (const b of cityBuildings()) {
    at.set(b.x, b.h / 2, b.z).applyMatrix4(matrix);
    if (inside(at, b, near)) continue;
    box(at.x, at.y, at.z, b.w, b.h, b.d, own.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.turn).premultiply(base));
  }
  return body;
}
