/**
 * BuildingMaterials.js
 * ---------------------------------------------------------------------------
 * Hotbar yapı malzemeleri, kırılma parçaları ve çift modlu beton varlıkları.
 *
 *   createBrick()            createBrickDebrisSet()     Hotbar 1
 *   createMortarPatch()                                 Hotbar 2 (dünya katmanı)
 *   createSteelBar(variant)                             Hotbar 4  'ibeam' | 'rebar'
 *   createAACBlock()         createAACDebrisSet()       Hotbar 5  slicable
 *   createBordexPanel()                                 Hotbar 6  slicable
 *   createWoodBeam()                                    Hotbar 7
 *   createConcreteAssets()                              Mikser ve pompa
 *
 * EKSEN VE ORİJİN
 *  - 1 birim = 1 metre, +Y yukarı.
 *  - Taşınan malzemelerin orijini kütle merkezidir; uzun eksen X'tir.
 *    Bordex dik durur: X genişlik, Y yükseklik, Z kalınlık.
 *  - Harç yaması ve beton hacminin orijini alt yüzeyin ortasıdır (yüzeye serilir).
 *
 * COLLIDER ŞEMASI (userData.colliders)
 *  - cuboid   : halfExtents = [hx, hy, hz]
 *  - cylinder : halfExtents = [yarıçap, yarımYükseklik, yarıçap], eksen Y.
 *               Rapier karşılığı: ColliderDesc.cylinder(halfExtents[1], halfExtents[0])
 *  - ball     : halfExtents = [r, r, r]
 *  - rotationEuler radyan, 'XYZ' sıralıdır. `mass`, toplam kütlenin hacme göre
 *    o collider'a düşen payıdır (ColliderDesc.setMass).
 *
 * MOTOR TARAFI İÇİN ÜÇ KURAL
 *  1. Kopya için `group.clone()` KULLANMAYIN: Three.js userData'yı JSON'dan geçirir,
 *     anchors/parts referansları ve Infinity kaybolur. Fabrikayı tekrar çağırın;
 *     geometri ve materyaller önbellekten geldiği için ucuzdur.
 *  2. Geometri ve materyaller paylaşılır, dispose etmeyin. İstisnalar: moloz için
 *     `disposeDebrisSet()`, beton için `userData.controls.dispose()`.
 *  3. `breakThreshold: Infinity` ağ üzerinden JSON ile gönderilirse null olur;
 *     ağda assetId gönderip değeri yerelde okuyun.
 */

import * as THREE from 'three';
import {
  applyBoxUV,
  createDebrisMaterial,
  createRandom,
  createWetDryMaterial,
  getMaterial,
  getTileMeters,
  getWetnessMaterial,
} from './ProceduralTextures.js';

/* ========================================================================== */
/* 1. MALZEME FİZİK TABLOSU                                                    */
/* ========================================================================== */

/**
 * density: kg/m³ (dış hacme göre; delikli tuğlada boşluklar dahildir)
 * hardness: 0.1 - 10.0, breakThreshold: kırılma eşiği (Joule)
 */
export const MATERIAL_SPECS = Object.freeze({
  brick: Object.freeze({ density: 1225, hardness: 4.5, breakThreshold: 180, friction: 0.75, restitution: 0.1 }),
  mortar: Object.freeze({ density: 1900, hardness: 3.0, breakThreshold: 90, friction: 0.95, restitution: 0.0 }),
  steel: Object.freeze({ density: 7850, hardness: 9.8, breakThreshold: Infinity, friction: 0.5, restitution: 0.18 }),
  rebar: Object.freeze({ density: 7850, hardness: 9.4, breakThreshold: Infinity, friction: 0.6, restitution: 0.22 }),
  aac: Object.freeze({ density: 350, hardness: 2.0, breakThreshold: 65, friction: 0.82, restitution: 0.04 }),
  bordex: Object.freeze({ density: 864, hardness: 1.8, breakThreshold: 620, friction: 0.65, restitution: 0.06 }),
  wood: Object.freeze({ density: 480, hardness: 3.6, breakThreshold: 650, friction: 0.62, restitution: 0.16 }),
  concreteWet: Object.freeze({ density: 2350, hardness: 0.2, breakThreshold: 5, friction: 1.0, restitution: 0.0 }),
  concreteCured: Object.freeze({ density: 2350, hardness: 7.2, breakThreshold: 2600, friction: 0.85, restitution: 0.05 }),
});

/** Varsayılan ölçüler (metre). */
export const MATERIAL_SIZES = Object.freeze({
  brick: Object.freeze([0.24, 0.071, 0.115]),
  mortar: Object.freeze([0.24, 0.012, 0.115]),
  ibeam: Object.freeze([3.0, 0.16, 0.082]),
  rebar: Object.freeze([3.0, 0.02, 0.02]),
  aac: Object.freeze([0.4, 0.2, 0.08]),
  bordex: Object.freeze([1.2, 2.4, 0.0125]),
  wood: Object.freeze([3.0, 0.15, 0.1]),
});

/* ========================================================================== */
/* 2. GEOMETRİ ARAÇLARI (sonraki aşama dosyaları da kullanır)                   */
/* ========================================================================== */

const geometryCache = new Map();

/** Aynı anahtar için geometriyi bir kez üretir ve paylaşır. */
export function cachedGeometry(key, build) {
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = build();
    geometry.name = key;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometryCache.set(key, geometry);
  }
  return geometry;
}

/** Paylaşılan bütün geometrileri GPU'dan siler (oyundan tamamen çıkarken). */
export function disposeGeometryCache() {
  geometryCache.forEach((geometry) => geometry.dispose());
  geometryCache.clear();
}

const millimetres = (...values) => values.map((v) => Math.round(v * 1000)).join('x');

/** Çok parçalı detayları tek BufferGeometry'de (materyal başına bir grup) birleştirir. */
export class MeshBuilder {
  constructor({ shading = false } = {}) {
    this.shading = shading; // true: köşe rengi (color) niteliği yazılır
    this.buckets = new Map();
  }

  bucket(material) {
    let bucket = this.buckets.get(material);
    if (!bucket) {
      bucket = { positions: [], normals: [], colors: [] };
      this.buckets.set(material, bucket);
    }
    return bucket;
  }

  vertex(bucket, point, normal, shade) {
    bucket.positions.push(point.x, point.y, point.z);
    bucket.normals.push(normal.x, normal.y, normal.z);
    this.shadeVertex(bucket, shade);
  }

  /** shade: 0..1 gri tonu ya da THREE.Color (köşe rengi). */
  shadeVertex(bucket, shade) {
    if (!this.shading) return;
    if (shade.isColor) bucket.colors.push(shade.r, shade.g, shade.b);
    else bucket.colors.push(shade, shade, shade);
  }

  /** Köşe normalleri verilmiş üçgen (yuvarlak yüzeyler için). */
  triangle(a, b, c, na, nb, nc, { material = 0, shade = 1 } = {}) {
    const bucket = this.bucket(material);
    this.vertex(bucket, a, na, shade);
    this.vertex(bucket, b, nb, shade);
    this.vertex(bucket, c, nc, shade);
    return this;
  }

  /**
   * Düz, dışbükey çokgen. `facing` verilirse yüz o yöne, `awayFrom` verilirse
   * o noktadan dışarıya bakacak şekilde çevrilir.
   */
  polygon(points, { material = 0, facing = null, awayFrom = null, matrix = null, shade = 1 } = {}) {
    let ring = points;
    const normal = polygonNormal(ring);
    if (normal.lengthSq() === 0) return this;
    let flip = false;
    if (facing) {
      flip = normal.dot(facing) < 0;
    } else if (awayFrom) {
      const centre = new THREE.Vector3();
      ring.forEach((point) => centre.add(point));
      centre.divideScalar(ring.length).sub(awayFrom);
      flip = normal.dot(centre) < 0;
    }
    if (flip) {
      ring = ring.slice().reverse();
      normal.negate();
    }
    if (matrix) {
      ring = ring.map((point) => point.clone().applyMatrix4(matrix));
      normal.transformDirection(matrix);
    }
    const bucket = this.bucket(material);
    for (let i = 1; i < ring.length - 1; i++) {
      this.vertex(bucket, ring[0], normal, shade);
      this.vertex(bucket, ring[i], normal, shade);
      this.vertex(bucket, ring[i + 1], normal, shade);
    }
    return this;
  }

  /** Kenarları pahlı kutu. `omit`: üretilmeyecek yüzler, `endMaterial`: ±X yüzlerinin materyali. */
  chamferedBox(width, height, depth, chamfer, { material = 0, endMaterial = material, omit = [], matrix = null, shade = 1 } = {}) {
    const half = [width / 2, height / 2, depth / 2];
    const c = Math.min(chamfer, half[0], half[1], half[2]);
    const origin = new THREE.Vector3();
    const corner = (signs, fullAxis) =>
      new THREE.Vector3(
        signs[0] * (half[0] - (fullAxis === 0 ? 0 : c)),
        signs[1] * (half[1] - (fullAxis === 1 ? 0 : c)),
        signs[2] * (half[2] - (fullAxis === 2 ? 0 : c))
      );
    const make = (axes, values) => {
      const signs = [0, 0, 0];
      axes.forEach((axis, i) => {
        signs[axis] = values[i];
      });
      return signs;
    };
    const names = ['x', 'y', 'z'];

    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3;
      const t = (a + 2) % 3;
      for (const s of [-1, 1]) {
        if (!omit.includes(`${s > 0 ? '+' : '-'}${names[a]}`)) {
          this.polygon(
            [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => corner(make([a, b, t], [s, p, q]), a)),
            { material: a === 0 ? endMaterial : material, awayFrom: origin, matrix, shade }
          );
        }
        if (c > 0) {
          for (const r of [-1, 1]) {
            this.polygon(
              [
                corner(make([a, b, t], [s, r, -1]), a),
                corner(make([a, b, t], [s, r, 1]), a),
                corner(make([a, b, t], [s, r, 1]), b),
                corner(make([a, b, t], [s, r, -1]), b),
              ],
              { material, awayFrom: origin, matrix, shade }
            );
          }
        }
      }
    }
    if (c > 0) {
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const signs = [sx, sy, sz];
            this.polygon([corner(signs, 0), corner(signs, 1), corner(signs, 2)], {
              material,
              awayFrom: origin,
              matrix,
              shade,
            });
          }
        }
      }
    }
    return this;
  }

  /**
   * Nokta ızgarasından yumuşak normalli yüzey. rows[i][j]; `closed` sütunları
   * halka gibi birleştirir, `flip` yüzün yönünü çevirir.
   */
  grid(rows, { closed = false, flip = false, material = 0, matrix = null, shade = 1 } = {}) {
    const points = matrix ? rows.map((row) => row.map((point) => point.clone().applyMatrix4(matrix))) : rows;
    const width = points[0].length;
    const normals = points.map((row) => row.map(() => new THREE.Vector3()));
    const triangles = [];
    const edgeA = new THREE.Vector3();
    const edgeB = new THREE.Vector3();
    for (let i = 0; i < points.length - 1; i++) {
      for (let j = 0; j < (closed ? width : width - 1); j++) {
        const k = (j + 1) % width;
        const quad = [[i, j], [i, k], [i + 1, k], [i + 1, j]];
        if (flip) quad.reverse();
        for (const triangle of [[quad[0], quad[1], quad[2]], [quad[0], quad[2], quad[3]]]) {
          const [a, b, c] = triangle.map(([row, column]) => points[row][column]);
          const normal = edgeA.subVectors(b, a).cross(edgeB.subVectors(c, a));
          if (normal.length() < 1e-12) continue;
          triangle.forEach(([row, column]) => normals[row][column].add(normal));
          triangles.push(triangle);
        }
      }
    }
    normals.forEach((row) => row.forEach((normal) => normal.normalize()));
    for (const triangle of triangles) {
      const [a, b, c] = triangle.map(([row, column]) => points[row][column]);
      const [na, nb, nc] = triangle.map(([row, column]) => normals[row][column]);
      this.triangle(a, b, c, na, nb, nc, { material, shade });
    }
    return this;
  }

  /**
   * Y ekseni boyunca kesitlerden gövde (sap, uzuv, gövde, kubbe).
   * Kesit: { y, rx, rz = rx, cx = 0, cz = 0, crease }. `crease` o kesitte keskin
   * kenar bırakır. `power` 2: elips, büyüdükçe köşeli. `faceted`: düz yüzler.
   */
  loft(
    sections,
    { radial = 12, power = 2, faceted = false, capStart = true, capEnd = true, material = 0, matrix = null, shade = 1 } = {}
  ) {
    const ascending = sections[sections.length - 1].y > sections[0].y;
    const rings = sections.map((section) => loftRing(section, radial, power));
    const options = { material, matrix, shade };
    if (faceted) {
      for (let i = 0; i < rings.length - 1; i++) {
        for (let k = 0; k < radial; k++) {
          const n = (k + 1) % radial;
          const quad = [rings[i][k], rings[i + 1][k], rings[i + 1][n], rings[i][n]];
          this.polygon(ascending ? quad : quad.reverse(), options);
        }
      }
    } else {
      let start = 0;
      for (let i = 1; i < rings.length; i++) {
        if (i < rings.length - 1 && !sections[i].crease) continue;
        this.grid(rings.slice(start, i + 1), { ...options, closed: true, flip: ascending });
        start = i;
      }
    }
    const direction = ascending ? 1 : -1;
    if (capStart) this.polygon(rings[0], { ...options, facing: new THREE.Vector3(0, -direction, 0) });
    if (capEnd) this.polygon(rings[rings.length - 1], { ...options, facing: new THREE.Vector3(0, direction, 0) });
    return this;
  }

  /** İki ucu açık, et kalınlığı olan loft: huni, boru ağzı, kazan ağzı. */
  hollow(sections, thickness, { radial = 16, power = 2, material = 0, innerMaterial = material, matrix = null } = {}) {
    const ascending = sections[sections.length - 1].y > sections[0].y;
    const outer = sections.map((section) => loftRing(section, radial, power));
    const inner = sections.map((section) =>
      loftRing({ ...section, rx: section.rx - thickness, rz: (section.rz ?? section.rx) - thickness }, radial, power)
    );
    this.grid(outer, { closed: true, flip: ascending, material, matrix });
    this.grid(inner, { closed: true, flip: !ascending, material: innerMaterial, matrix });
    const last = sections.length - 1;
    for (const [row, direction] of [[0, ascending ? -1 : 1], [last, ascending ? 1 : -1]]) {
      const facing = new THREE.Vector3(0, direction, 0);
      for (let k = 0; k < radial; k++) {
        const n = (k + 1) % radial;
        this.polygon([outer[row][k], outer[row][n], inner[row][n], inner[row][k]], { material, matrix, facing });
      }
    }
    return this;
  }

  /**
   * Yan profili [z, y] noktalarıyla verilen, X boyunca kalınlaştırılmış levha
   * (bom, kepçe yanağı, bağlantı kulağı). `bevel` kenarları pahlar, dış ölçü değişmez.
   */
  prism(profile, x, width, { bevel = 0.008, material = 0, matrix = null, shade = 1 } = {}) {
    const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
    const source = new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: 1,
    });
    source.translate(0, 0, -(width - bevel * 2) / 2);
    const place = new THREE.Matrix4()
      .makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0))
      .setPosition(x, 0, 0);
    this.geometry(source, { material, shade, matrix: matrix ? matrix.clone().multiply(place) : place });
    source.dispose();
    return this;
  }

  /** Izgarayı `offset` yönünde kalınlaştırıp kapalı kabuk yapar (kürek ağzı, sandalye, tekne). */
  shell(rows, offset, { material = 0, matrix = null, shade = 1 } = {}) {
    const options = { material, matrix, shade };
    const back = rows.map((row) => row.map((point) => point.clone().add(offset)));
    const i = Math.floor((rows.length - 1) / 2);
    const j = Math.floor((rows[0].length - 1) / 2);
    const middle = polygonNormal([rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]]);
    const flip = middle.dot(offset) > 0;
    this.grid(rows, { ...options, flip });
    this.grid(back, { ...options, flip: !flip });
    const last = rows.length - 1;
    const end = rows[0].length - 1;
    const border = [];
    for (let k = 0; k < end; k++) border.push([0, k]);
    for (let k = 0; k < last; k++) border.push([k, end]);
    for (let k = end; k > 0; k--) border.push([last, k]);
    for (let k = last; k > 0; k--) border.push([k, 0]);
    for (let k = 0; k < border.length; k++) {
      const [ai, aj] = border[k];
      const [bi, bj] = border[(k + 1) % border.length];
      const quad = [rows[ai][aj], back[ai][aj], back[bi][bj], rows[bi][bj]];
      this.polygon(flip ? quad.reverse() : quad, options);
    }
    return this;
  }

  /** Noktalardan geçen, uçları kapalı boru. `bend` 0'a yaklaştıkça köşeler keskinleşir. */
  tube(points, radius, { radial = 8, segments = (points.length - 1) * 6, bend = 0.5, material = 0, matrix = null, shade = 1 } = {}) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', bend);
    const source = new THREE.TubeGeometry(curve, points.length === 2 ? 1 : segments, radius, radial, false);
    this.geometry(source, { material, matrix, shade });
    const position = source.getAttribute('position');
    const ring = (start) => Array.from({ length: radial }, (_, k) => new THREE.Vector3().fromBufferAttribute(position, start + k));
    this.polygon(ring(0), { material, matrix, shade, facing: curve.getTangent(0).negate() });
    this.polygon(ring(position.count - radial - 1), { material, matrix, shade, facing: curve.getTangent(1) });
    source.dispose();
    return this;
  }

  /** Hazır bir Three.js geometrisini ekler. */
  geometry(source, { material = 0, matrix = null, shade = 1 } = {}) {
    const flat = source.index ? source.toNonIndexed() : source.clone();
    if (matrix) flat.applyMatrix4(matrix);
    const position = flat.getAttribute('position');
    const normal = flat.getAttribute('normal');
    const bucket = this.bucket(material);
    for (let i = 0; i < position.count; i++) {
      bucket.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      bucket.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.shadeVertex(bucket, shade);
    }
    flat.dispose();
    return this;
  }

  /** @param {number[]|number[][]} tileMeters applyBoxUV ile aynı biçim. */
  build(tileMeters, uvOptions) {
    const materials = [...this.buckets.keys()].sort((a, b) => a - b);
    const positions = [];
    const normals = [];
    const colors = [];
    const geometry = new THREE.BufferGeometry();
    for (const material of materials) {
      const bucket = this.buckets.get(material);
      const start = positions.length / 3;
      for (let i = 0; i < bucket.positions.length; i++) {
        positions.push(bucket.positions[i]);
        normals.push(bucket.normals[i]);
        if (this.shading) colors.push(bucket.colors[i]);
      }
      geometry.addGroup(start, bucket.positions.length / 3, material);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    if (this.shading) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    applyBoxUV(geometry, tileMeters, uvOptions);
    if (materials.length === 1 && materials[0] === 0) geometry.clearGroups();
    return geometry;
  }
}

/** loft() kesitini XZ düzleminde nokta halkasına çevirir. */
function loftRing({ y, rx, rz = rx, cx = 0, cz = 0 }, radial, power) {
  const exponent = 2 / power;
  return Array.from({ length: radial }, (_, k) => {
    const angle = ((k + 0.5) / radial) * Math.PI * 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return new THREE.Vector3(
      cx + Math.sign(c) * Math.abs(c) ** exponent * rx,
      y,
      cz + Math.sign(s) * Math.abs(s) ** exponent * rz
    );
  });
}

/** Newell yöntemiyle birim çokgen normali; alanı olmayan çokgen için sıfır vektör. */
function polygonNormal(points) {
  const normal = new THREE.Vector3();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    normal.x += (p.y - q.y) * (p.z + q.z);
    normal.y += (p.z - q.z) * (p.x + q.x);
    normal.z += (p.x - q.x) * (p.y + q.y);
  }
  return normal.length() < 1e-10 ? normal.set(0, 0, 0) : normal.normalize();
}

/** Tohumlu, yumuşak iki boyutlu dalgalanma; yaklaşık -1..1 döndürür. */
function createWobble(random, frequency) {
  const waves = [];
  for (let i = 0; i < 5; i++) {
    const angle = random() * Math.PI * 2;
    const scale = frequency * (0.6 + random() * 1.6);
    waves.push([Math.cos(angle) * scale, Math.sin(angle) * scale, random() * Math.PI * 2, 0.5 + random() * 0.5]);
  }
  const total = waves.reduce((sum, wave) => sum + wave[3], 0);
  return (x, z) => {
    let value = 0;
    for (const [kx, kz, phase, weight] of waves) value += Math.sin(x * kx + z * kz + phase) * weight;
    return value / total;
  };
}

/* ========================================================================== */
/* 3. ASSET SÖZLEŞMESİ ARAÇLARI (sonraki aşama dosyaları da kullanır)           */
/* ========================================================================== */

export function cuboidCollider(halfExtents, offset = [0, 0, 0], rotationEuler = [0, 0, 0]) {
  return { shape: 'cuboid', halfExtents: [...halfExtents], offset: [...offset], rotationEuler: [...rotationEuler] };
}

export function cylinderCollider(radius, halfHeight, offset = [0, 0, 0], rotationEuler = [0, 0, 0]) {
  return {
    shape: 'cylinder',
    halfExtents: [radius, halfHeight, radius],
    offset: [...offset],
    rotationEuler: [...rotationEuler],
  };
}

export function ballCollider(radius, offset = [0, 0, 0]) {
  return { shape: 'ball', halfExtents: [radius, radius, radius], offset: [...offset], rotationEuler: [0, 0, 0] };
}

export function colliderVolume({ shape, halfExtents: [x, y, z] }) {
  if (shape === 'cuboid') return 8 * x * y * z;
  if (shape === 'cylinder') return Math.PI * x * x * 2 * y;
  if (shape === 'ball') return (4 / 3) * Math.PI * x * x * x;
  throw new Error(`BuildingMaterials: bilinmeyen collider şekli "${shape}"`);
}

/** Adlandırılmış boş Object3D bağlantı noktası ekler. */
export function createAnchor(parent, name, position = [0, 0, 0], rotationEuler = [0, 0, 0]) {
  const anchor = new THREE.Object3D();
  anchor.name = name;
  anchor.position.fromArray(position);
  anchor.rotation.set(rotationEuler[0], rotationEuler[1], rotationEuler[2]);
  parent.add(anchor);
  return anchor;
}

/**
 * AssetContract'ı doldurur, gölgeleri açar ve toplam kütleyi collider'lara dağıtır.
 * Collider'da `density` varsa pay ona göre ağırlıklanır (çelik kafa / ahşap sap);
 * böylece Rapier ağırlık merkezini doğru yerde hesaplar.
 */
export function finalizeAsset(group, { assetId, category, physics, colliders, slicable = false, anchors = {}, parts = {}, ...extra }) {
  const weight = (collider) => colliderVolume(collider) * (collider.density ?? 1);
  const totalWeight = colliders.reduce((sum, collider) => sum + weight(collider), 0);
  group.name = assetId;
  group.userData = {
    assetId,
    category,
    physics: { bodyType: 'dynamic', ...physics },
    colliders: colliders.map((collider) => ({
      ...collider,
      mass: (physics.mass * weight(collider)) / totalWeight,
    })),
    slicable,
    anchors,
    parts,
    ...extra,
  };
  group.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  return group;
}

/**
 * Bir asset'i FPS kameraya takılacak hale getirir. Dönen Group'un orijini
 * `grip_pivot` noktasıdır; kameraya eklemek yeterlidir: camera.add(holder).
 * Savurma ve sallanma animasyonunu holder'ın içindeki `swing` düğümüne uygulayın.
 */
export function mountViewmodel(asset) {
  const { anchors, viewmodel, assetId } = asset.userData;
  if (!anchors.grip_pivot || !viewmodel) throw new Error(`"${assetId}" FPS görünümü tanımlamıyor.`);
  asset.position.set(0, 0, 0);
  asset.quaternion.identity();
  asset.scale.setScalar(1);
  asset.updateMatrixWorld(true);
  const gripToAsset = asset.matrixWorld.clone().invert().multiply(anchors.grip_pivot.matrixWorld);
  gripToAsset.invert().decompose(asset.position, asset.quaternion, asset.scale);

  const swing = new THREE.Group();
  swing.name = 'swing';
  swing.add(asset);
  const holder = new THREE.Group();
  holder.name = `${assetId}_viewmodel`;
  holder.position.fromArray(viewmodel.position);
  holder.rotation.set(viewmodel.rotationEuler[0], viewmodel.rotationEuler[1], viewmodel.rotationEuler[2]);
  holder.scale.setScalar(viewmodel.scale);
  holder.add(swing);
  asset.traverse((object) => {
    if (object.isMesh) object.castShadow = false;
  });
  holder.userData = { asset, swing };
  return holder;
}

function physicsFrom(spec, mass, extra) {
  return {
    bodyType: 'dynamic',
    mass,
    hardness: spec.hardness,
    breakThreshold: spec.breakThreshold,
    friction: spec.friction,
    restitution: spec.restitution,
    ...extra,
  };
}

/* ========================================================================== */
/* 4. DIŞBÜKEY PARÇALAMA (Voronoi)                                             */
/* ========================================================================== */

/** Kutuyu, dışa bakan çokgen yüzler listesi olarak verir. */
export function boxPolyhedron(width, height, depth, material = 0) {
  const x = width / 2;
  const y = height / 2;
  const z = depth / 2;
  const v = (a, b, c) => new THREE.Vector3(a * x, b * y, c * z);
  return [
    [v(1, -1, 1), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1)],
    [v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1)],
    [v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1)],
    [v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1)],
    [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)],
    [v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1)],
  ].map((points) => ({ points, material }));
}

/** Çokgeni düzlemin negatif tarafında (normal·p <= constant) kırpar. */
function clipPolygon(points, normal, constant, onCut) {
  const result = [];
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const dc = normal.dot(current) - constant;
    const dn = normal.dot(next) - constant;
    if (dc <= 0) result.push(current);
    if ((dc < 0 && dn > 0) || (dc > 0 && dn < 0)) {
      const cut = current.clone().lerp(next, dc / (dc - dn));
      result.push(cut);
      if (onCut) onCut.push(cut);
    } else if (dc === 0 && onCut) {
      onCut.push(current);
    }
  }
  return result;
}

/**
 * Dışbükey çokyüzlüyü düzlemle keser; `normal·p <= constant` tarafını döndürür
 * ve açılan kesiti `capMaterial` ile kapatır. Kesim yoksa cisim aynen döner,
 * tamamı dışarıdaysa boş dizi döner.
 */
export function clipPolyhedron(faces, normal, constant, capMaterial = 1) {
  const kept = [];
  const cuts = [];
  for (const face of faces) {
    const points = clipPolygon(face.points, normal, constant, cuts);
    if (points.length >= 3) kept.push({ points, material: face.material });
  }
  const unique = [];
  for (const point of cuts) {
    if (!unique.some((other) => other.distanceToSquared(point) < 1e-12)) unique.push(point);
  }
  if (kept.length === 0 || unique.length < 3) return kept;

  const centre = new THREE.Vector3();
  unique.forEach((point) => centre.add(point));
  centre.divideScalar(unique.length);
  const axisU = unique[0].clone().sub(centre).normalize();
  const axisV = normal.clone().cross(axisU);
  const relative = new THREE.Vector3();
  const angle = (point) => {
    relative.copy(point).sub(centre);
    return Math.atan2(relative.dot(axisV), relative.dot(axisU));
  };
  unique.sort((a, b) => angle(a) - angle(b));
  kept.push({ points: unique, material: capMaterial });
  return kept;
}

/** Çokyüzlünün hacmi ve kütle merkezi. */
export function polyhedronMass(faces) {
  const centroid = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let volume = 0;
  for (const { points } of faces) {
    for (let i = 1; i < points.length - 1; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]];
      const tetra = a.dot(cross.crossVectors(b, c)) / 6;
      volume += tetra;
      centroid.addScaledVector(a, tetra / 4).addScaledVector(b, tetra / 4).addScaledVector(c, tetra / 4);
    }
  }
  if (volume > 0) centroid.divideScalar(volume);
  return { volume, centroid };
}

/** Kutuyu, hacmini boşluksuz dolduran `count` dışbükey parçaya böler. */
function fractureBox([width, height, depth], count, random) {
  const seeds = [];
  const candidate = () =>
    new THREE.Vector3((random() - 0.5) * width, (random() - 0.5) * height, (random() - 0.5) * depth);
  while (seeds.length < count) {
    // Üç adaydan en uzağı: parçalar dağınık ama hâlâ düzensiz olur.
    let best = null;
    let bestDistance = -1;
    for (let k = 0; k < 3; k++) {
      const point = candidate();
      const distance = seeds.reduce((min, seed) => Math.min(min, seed.distanceToSquared(point)), Infinity);
      if (distance > bestDistance) {
        best = point;
        bestDistance = distance;
      }
    }
    seeds.push(best);
  }

  const cells = [];
  for (const seed of seeds) {
    let faces = boxPolyhedron(width, height, depth, 0);
    const planes = [];
    for (const other of seeds) {
      if (other === seed) continue;
      const normal = other.clone().sub(seed).normalize();
      const constant = normal.dot(seed.clone().add(other).multiplyScalar(0.5));
      planes.push({ normal, constant });
      faces = clipPolyhedron(faces, normal, constant, 1);
      if (faces.length === 0) break;
    }
    if (faces.length >= 4) cells.push({ faces, planes });
  }
  return cells;
}

/* ========================================================================== */
/* 5. MOLOZ SETLERİ                                                            */
/* ========================================================================== */

const DEBRIS_VARIANTS = 6;
const debrisTemplateCache = new Map();

/** Parça geometrileri: önbellekli olduğu için oyun sırasında üretim maliyeti yoktur. */
function getDebrisTemplate({ kind, size, count, variant, tiles, holes }) {
  const key = `${kind}:${millimetres(...size)}:${count}:${variant}`;
  let template = debrisTemplateCache.get(key);
  if (template) return template;

  const cells = fractureBox(size, count, createRandom(7001 + variant * 131));
  const totalVolume = size[0] * size[1] * size[2];
  template = cells.map(({ faces, planes }, index) => {
    const { volume, centroid } = polyhedronMass(faces);
    const builder = new MeshBuilder();
    for (const face of faces) builder.polygon(face.points, { material: face.material, awayFrom: centroid });

    // Tuğla delikleri: hücreye düşen kısmı alt/üst yüzeyde koyu ağız olarak çizilir.
    for (const { x, z, radius } of holes) {
      for (const side of [-1, 1]) {
        let disc = [];
        for (let k = 0; k < 8; k++) {
          const angle = ((k + 0.5) / 8) * Math.PI * 2;
          disc.push(
            new THREE.Vector3(x + Math.cos(angle) * radius, (side * size[1]) / 2, z + Math.sin(angle) * radius)
          );
        }
        for (const plane of planes) {
          disc = clipPolygon(disc, plane.normal, plane.constant, null);
          if (disc.length < 3) break;
        }
        if (disc.length < 3) continue;
        disc = disc.map((point) => point.clone().setY(point.y + side * 0.0004));
        builder.polygon(disc, { material: 2, facing: new THREE.Vector3(0, side, 0) });
      }
    }

    const geometry = builder.build(tiles);
    geometry.translate(-centroid.x, -centroid.y, -centroid.z);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.name = `${key}:${index}`;

    const hull = [];
    const box = new THREE.Box3();
    const seen = [];
    for (const { points } of faces) {
      for (const point of points) {
        if (seen.some((other) => other.distanceToSquared(point) < 1e-12)) continue;
        seen.push(point);
        const local = point.clone().sub(centroid);
        hull.push(local.x, local.y, local.z);
        box.expandByPoint(local);
      }
    }
    geometryCache.set(geometry.name, geometry);
    return {
      geometry,
      centroid,
      fraction: volume / totalVolume,
      hullPoints: new Float32Array(hull),
      halfExtents: box.getSize(new THREE.Vector3()).multiplyScalar(0.5).toArray(),
      centre: box.getCenter(new THREE.Vector3()).toArray(),
    };
  });
  debrisTemplateCache.set(key, template);
  return template;
}

function createDebrisSet({ kind, spec, size, count, seed, tint, surfaces, holes = [], restSeconds, fadeSeconds }) {
  const variant = Math.abs(Math.floor(seed)) % DEBRIS_VARIANTS;
  const template = getDebrisTemplate({
    kind,
    size,
    count,
    variant,
    holes,
    tiles: surfaces.map((surface) => (surface.textured ? getTileMeters(surface.name) : [1, 1])),
  });
  const totalMass = size[0] * size[1] * size[2] * spec.density;
  const materials = surfaces.map((surface) => createDebrisMaterial(surface.name, surface.textured ? tint : 0xffffff));

  const group = new THREE.Group();
  const chunks = template.map((piece, index) => {
    const chunk = new THREE.Group();
    const mesh = new THREE.Mesh(piece.geometry, materials);
    mesh.name = `${kind}_chunk_mesh`;
    chunk.add(mesh);
    chunk.position.copy(piece.centroid);
    finalizeAsset(chunk, {
      assetId: `${kind}_debris_chunk`,
      category: 'material',
      physics: physicsFrom(spec, totalMass * piece.fraction, { breakThreshold: Infinity }),
      // Kaba yaklaşım; birebir ve iç içe geçmeyen şekil için hullPoints kullanın.
      colliders: [cuboidCollider(piece.halfExtents.map((v) => v * 0.7), piece.centre)],
      parts: { mesh },
      hullPoints: piece.hullPoints,
    });
    chunk.name = `${kind}_debris_${index}`;
    group.add(chunk);
    return chunk;
  });

  finalizeAsset(group, {
    assetId: `${kind}_debris`,
    category: 'material',
    physics: physicsFrom(spec, totalMass, { breakThreshold: Infinity }),
    colliders: [],
    parts: { chunks },
    materials,
    fade: { restSeconds, fadeSeconds },
  });
  return group;
}

/** Bütün setin opaklığını ayarlar (0..1). */
export function setDebrisOpacity(debrisSet, opacity) {
  const value = Math.min(1, Math.max(0, opacity));
  debrisSet.userData.materials.forEach((material) => {
    material.opacity = value;
  });
  debrisSet.userData.parts.chunks.forEach((chunk) => {
    chunk.userData.parts.mesh.castShadow = value > 0.5;
    chunk.visible = value > 0;
  });
}

/**
 * Molozun yaşına göre bekleme ve solmayı uygular.
 * @returns {boolean} true ise set tamamen kayboldu: gövdeleri silip disposeDebrisSet() çağırın.
 */
export function updateDebrisFade(debrisSet, ageSeconds) {
  const { restSeconds, fadeSeconds } = debrisSet.userData.fade;
  const progress = Math.min(1, Math.max(0, (ageSeconds - restSeconds) / fadeSeconds));
  setDebrisOpacity(debrisSet, 1 - progress * progress * (3 - 2 * progress));
  return progress >= 1;
}

/** Yalnızca sete özel materyalleri siler; paylaşılan geometri ve dokulara dokunmaz. */
export function disposeDebrisSet(debrisSet) {
  debrisSet.removeFromParent();
  debrisSet.userData.parts.chunks.forEach((chunk) => chunk.removeFromParent());
  debrisSet.userData.materials.forEach((material) => material.dispose());
}

/* ========================================================================== */
/* 6. TUĞLA (Hotbar 1)                                                         */
/* ========================================================================== */

const BRICK_CHAMFER = 0.003;
const BRICK_TINTS = [0xffffff, 0xf2e2d8, 0xffeee0, 0xe2d0c8, 0xfff6ea];
const BRICK_HOLES = [];
for (const z of [-0.025, 0.025]) {
  for (let column = -2; column <= 2; column++) BRICK_HOLES.push({ x: column * 0.042, z, radius: 0.0155 });
}

const brickMaterials = new Map();
function getBrickMaterial(tint) {
  let material = brickMaterials.get(tint);
  if (!material) {
    material = getMaterial('brick').clone();
    material.name = `brick_${tint.toString(16)}`;
    material.color.set(tint);
    material.vertexColors = true; // delik içlerinin koyuluğu köşe renginden gelir
    brickMaterials.set(tint, material);
  }
  return material;
}

function buildBrickGeometry() {
  const [width, height, depth] = MATERIAL_SIZES.brick;
  const segments = 8;
  const builder = new MeshBuilder({ shading: true });
  builder.chamferedBox(width, height, depth, BRICK_CHAMFER, { omit: ['+y', '-y'] });

  const x = width / 2 - BRICK_CHAMFER;
  const z = depth / 2 - BRICK_CHAMFER;
  const contour = [
    new THREE.Vector2(-x, -z),
    new THREE.Vector2(x, -z),
    new THREE.Vector2(x, z),
    new THREE.Vector2(-x, z),
  ];
  const rings = BRICK_HOLES.map((hole) => {
    const ring = [];
    for (let k = 0; k < segments; k++) {
      const angle = -((k + 0.5) / segments) * Math.PI * 2;
      ring.push(new THREE.Vector2(hole.x + Math.cos(angle) * hole.radius, hole.z + Math.sin(angle) * hole.radius));
    }
    return ring;
  });
  const flat = [contour, ...rings].flat();
  const triangles = THREE.ShapeUtils.triangulateShape(contour, rings);

  for (const side of [-1, 1]) {
    const facing = new THREE.Vector3(0, side, 0);
    for (const triangle of triangles) {
      builder.polygon(
        triangle.map((index) => new THREE.Vector3(flat[index].x, (side * height) / 2, flat[index].y)),
        { facing }
      );
    }
  }

  BRICK_HOLES.forEach((hole, h) => {
    const ring = rings[h];
    for (let k = 0; k < segments; k++) {
      const p = ring[k];
      const q = ring[(k + 1) % segments];
      const np = new THREE.Vector3(hole.x - p.x, 0, hole.z - p.y).normalize();
      const nq = new THREE.Vector3(hole.x - q.x, 0, hole.z - q.y).normalize();
      const pTop = new THREE.Vector3(p.x, height / 2, p.y);
      const qTop = new THREE.Vector3(q.x, height / 2, q.y);
      const pLow = new THREE.Vector3(p.x, -height / 2, p.y);
      const qLow = new THREE.Vector3(q.x, -height / 2, q.y);
      const options = { shade: 0.3 };
      // Sarım yönü delik eksenine (içeriye) bakar.
      builder.triangle(pTop, qLow, pLow, np, nq, np, options);
      builder.triangle(pTop, qTop, qLow, np, nq, nq, options);
    }
  });
  return builder.build(getTileMeters('brick'));
}

/**
 * Delikli dolgu tuğla, 24 x 11,5 x 7,1 cm, 2,4 kg.
 * Tek geometri + tek materyal: InstancedMesh'e doğrudan verilebilir.
 * @param {{seed?: number}} [options] seed, beş ton arasından seçim yapar.
 */
export function createBrick({ seed = 0 } = {}) {
  const [width, height, depth] = MATERIAL_SIZES.brick;
  const tint = BRICK_TINTS[Math.abs(Math.floor(seed)) % BRICK_TINTS.length];
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(cachedGeometry('brick', buildBrickGeometry), getBrickMaterial(tint));
  mesh.name = 'brick_mesh';
  group.add(mesh);
  return finalizeAsset(group, {
    assetId: 'brick',
    category: 'material',
    physics: physicsFrom(MATERIAL_SPECS.brick, width * height * depth * MATERIAL_SPECS.brick.density),
    colliders: [cuboidCollider([width / 2, height / 2, depth / 2])],
    anchors: {
      grip_pivot: createAnchor(group, 'grip_pivot', [0, -height / 2, 0]),
      top_center: createAnchor(group, 'top_center', [0, height / 2, 0]),
      bottom_center: createAnchor(group, 'bottom_center', [0, -height / 2, 0]),
    },
    parts: { mesh },
    size: [width, height, depth],
    tint,
    debrisId: 'brick_debris',
    viewmodel: { position: [0.24, -0.22, -0.5], rotationEuler: [0.3, 0.55, 0.05], scale: 1 },
  });
}

/**
 * Kırılan tuğlanın parçaları. Parçalar tuğlanın hacmini tam doldurur: seti kırılan
 * tuğlanın dünya dönüşümüne yerleştirin, her chunk'a kendi gövdesini verin.
 * Kırılan tuğlanın `userData.tint` değerini geçirirseniz renk de tutar.
 */
export function createBrickDebrisSet({ count = 9, seed = 0, tint = 0xffffff, restSeconds = 4, fadeSeconds = 2 } = {}) {
  return createDebrisSet({
    kind: 'brick',
    spec: MATERIAL_SPECS.brick,
    size: [...MATERIAL_SIZES.brick],
    count,
    seed,
    tint,
    holes: BRICK_HOLES,
    surfaces: [
      { name: 'brick', textured: true },
      { name: 'brick_core', textured: true },
      { name: 'brick_hole', textured: false },
    ],
    restSeconds,
    fadeSeconds,
  });
}

/* ========================================================================== */
/* 7. HARÇ YAMASI (Hotbar 2)                                                   */
/* ========================================================================== */

const MORTAR_VARIANTS = 4;

function buildMortarGeometry(width, thickness, depth, variant) {
  const random = createRandom(4100 + variant * 77);
  const edge = createWobble(random, 5.5);
  const lumps = createWobble(random, 95);
  const sweep = createWobble(random, 22);
  const nx = Math.max(10, Math.min(36, Math.round(width / 0.013)));
  const nz = Math.max(8, Math.min(40, Math.round(depth / 0.0045)));
  const tile = getTileMeters('mortar');
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1;
      const v = (j / nz) * 2 - 1;
      // Kareyi yuvarlatılmış dikdörtgene taşı, kenarı dalgalandır.
      const angle = Math.atan2(v, u);
      const rim = Math.max(Math.abs(u), Math.abs(v));
      const round = 1 - 0.09 * Math.pow(Math.abs(u * v), 3);
      const ragged = 1 - rim * rim * (0.02 + 0.14 * (edge(Math.cos(angle), Math.sin(angle)) + 1) * 0.5);
      const x = (u * round * ragged * width) / 2;
      const z = (v * round * ragged * depth) / 2;
      const shoulder = 1 - Math.pow(rim, 9);
      // Malanın dişli izleri X boyunca uzanır, hafifçe kavislenir.
      const ridges = Math.sin((z + sweep(x, 0) * 0.0035) * ((Math.PI * 2) / 0.021));
      const relief = 0.72 + ridges * 0.2 + lumps(x, z) * 0.08;
      const y = rim >= 1 ? 0 : thickness * shoulder * relief;
      positions.push(x, y, z);
      uvs.push(x / tile[0], -z / tile[1]);
    }
  }
  const stride = nx + 1;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * stride + i;
      indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  }

  // Alt yüzey: çevre köşeleri kopyalanır ki normaller üstle karışmasın.
  const border = [];
  for (let i = 0; i < nx; i++) border.push(i);
  for (let j = 0; j < nz; j++) border.push(j * stride + nx);
  for (let i = nx; i > 0; i--) border.push(nz * stride + i);
  for (let j = nz; j > 0; j--) border.push(j * stride);
  const centre = positions.length / 3;
  positions.push(0, 0, 0);
  uvs.push(0, 0);
  for (const vertex of border) {
    positions.push(positions[vertex * 3], 0, positions[vertex * 3 + 2]);
    uvs.push(uvs[vertex * 2], uvs[vertex * 2 + 1]);
  }
  for (let k = 0; k < border.length; k++) {
    indices.push(centre, centre + 1 + k, centre + 1 + ((k + 1) % border.length));
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Yüzeye sürülmüş harç katmanı. Orijin alt yüzeydedir, +Y sürülen yüzeyin normalidir.
 *
 * Yapıştırma için `userData.bond`: contactSensor yamadan biraz taşan bir algılama
 * kutusudur; değen iki gövde joint_bottom / joint_top noktalarından sabitlenir.
 */
export function createMortarPatch({
  width = MATERIAL_SIZES.mortar[0],
  depth = MATERIAL_SIZES.mortar[2],
  thickness = MATERIAL_SIZES.mortar[1],
  wetness = 1,
  seed = 0,
} = {}) {
  const variant = Math.abs(Math.floor(seed)) % MORTAR_VARIANTS;
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    cachedGeometry(`mortar:${millimetres(width, thickness, depth)}:${variant}`, () =>
      buildMortarGeometry(width, thickness, depth, variant)
    ),
    getWetnessMaterial('mortar', wetness)
  );
  mesh.name = 'mortar_patch_mesh';
  group.add(mesh);
  const halfExtents = [width * 0.47, thickness / 2, depth * 0.47];
  return finalizeAsset(group, {
    assetId: 'mortar_patch',
    category: 'material',
    physics: physicsFrom(MATERIAL_SPECS.mortar, width * depth * thickness * 0.8 * MATERIAL_SPECS.mortar.density),
    colliders: [cuboidCollider(halfExtents, [0, thickness / 2, 0])],
    anchors: {
      joint_bottom: createAnchor(group, 'joint_bottom', [0, 0, 0]),
      joint_top: createAnchor(group, 'joint_top', [0, thickness, 0]),
    },
    parts: { mesh },
    size: [width, thickness, depth],
    wetness,
    bond: {
      jointType: 'fixed',
      cureSeconds: 45,
      wetBreakImpulse: 12,
      curedBreakImpulse: 140,
      contactSensor: cuboidCollider(
        [halfExtents[0], thickness / 2 + 0.008, halfExtents[2]],
        [0, thickness / 2, 0]
      ),
    },
  });
}

/** Harcın kuruma durumu: 1 taze, 0 kürlenmiş. */
export function setMortarWetness(patch, wetness) {
  patch.userData.wetness = Math.min(1, Math.max(0, wetness));
  patch.userData.parts.mesh.material = getWetnessMaterial('mortar', patch.userData.wetness);
}

/* ========================================================================== */
/* 8. ÇELİK (Hotbar 4)                                                         */
/* ========================================================================== */

const IBEAM = Object.freeze({ web: 0.005, flange: 0.0074, root: 0.009, plateThickness: 0.01, plateMargin: 0.012 });

function buildIBeamGeometry(length) {
  const [, height, width] = MATERIAL_SIZES.ibeam;
  const { web, flange, root, plateThickness, plateMargin } = IBEAM;
  const hw = width / 2;
  const hh = height / 2;
  const t = web / 2;
  const inner = hh - flange;

  // IPE 160 kesiti: gövde-başlık birleşimlerinde haddeleme yarıçapı var.
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, -inner);
  shape.lineTo(t + root, -inner);
  shape.quadraticCurveTo(t, -inner, t, -inner + root);
  shape.lineTo(t, inner - root);
  shape.quadraticCurveTo(t, inner, t + root, inner);
  shape.lineTo(hw, inner);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.lineTo(-hw, inner);
  shape.lineTo(-t - root, inner);
  shape.quadraticCurveTo(-t, inner, -t, inner - root);
  shape.lineTo(-t, -inner + root);
  shape.quadraticCurveTo(-t, -inner, -t - root, -inner);
  shape.lineTo(-hw, -inner);
  shape.closePath();

  const profileLength = length - plateThickness * 2;
  const profile = new THREE.ExtrudeGeometry(shape, { depth: profileLength, bevelEnabled: false, curveSegments: 3 });
  profile.translate(0, 0, -profileLength / 2);
  profile.rotateY(Math.PI / 2);
  const builder = new MeshBuilder();
  builder.geometry(profile);
  profile.dispose();

  const washer = new THREE.CylinderGeometry(0.0125, 0.0125, 0.003, 12);
  const head = new THREE.CylinderGeometry(0.0095, 0.0095, 0.009, 6);
  const shank = new THREE.CylinderGeometry(0.005, 0.0055, 0.007, 8);
  for (const side of [-1, 1]) {
    const plate = new THREE.Matrix4().makeTranslation(side * (length / 2 - plateThickness / 2), 0, 0);
    builder.chamferedBox(plateThickness, height + plateMargin, width + plateMargin, 0.0015, { matrix: plate });
    const face = length / 2 - plateThickness;
    for (const y of [-0.042, 0.042]) {
      for (const z of [-0.026, 0.026]) {
        // Cıvata başları iç yüzdedir; dış yüz düz kalır, kirişler uç uca oturur.
        const place = (distance) =>
          new THREE.Matrix4()
            .makeTranslation(side * (face - distance), y, z)
            .multiply(new THREE.Matrix4().makeRotationZ((side * Math.PI) / 2));
        builder.geometry(washer, { matrix: place(0.0015) });
        builder.geometry(head, { matrix: place(0.0075) });
        builder.geometry(shank, { matrix: place(0.0155) });
      }
    }
  }
  washer.dispose();
  head.dispose();
  shank.dispose();
  return builder.build(getTileMeters('steel_raw'));
}

function createIBeam(length) {
  const [, height, width] = MATERIAL_SIZES.ibeam;
  const { web, flange, root, plateThickness, plateMargin } = IBEAM;
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    cachedGeometry(`steel_ibeam:${millimetres(length)}`, () => buildIBeamGeometry(length)),
    getMaterial('steel_raw')
  );
  mesh.name = 'steel_ibeam_mesh';
  group.add(mesh);

  const halfProfile = length / 2 - plateThickness;
  const inner = height / 2 - flange;
  const plateHalf = [plateThickness / 2, (height + plateMargin) / 2, (width + plateMargin) / 2];
  const plateX = length / 2 - plateThickness / 2;
  const area = 2 * width * flange + 2 * inner * web + (4 - Math.PI) * root * root;
  const mass =
    MATERIAL_SPECS.steel.density * (area * halfProfile * 2 + 2 * 8 * plateHalf[0] * plateHalf[1] * plateHalf[2]);

  return finalizeAsset(group, {
    assetId: 'steel_ibeam',
    category: 'material',
    physics: physicsFrom(MATERIAL_SPECS.steel, mass),
    colliders: [
      cuboidCollider([halfProfile, flange / 2, width / 2], [0, height / 2 - flange / 2, 0]),
      cuboidCollider([halfProfile, flange / 2, width / 2], [0, -height / 2 + flange / 2, 0]),
      cuboidCollider([halfProfile, inner, web / 2]),
      cuboidCollider(plateHalf, [plateX, 0, 0]),
      cuboidCollider(plateHalf, [-plateX, 0, 0]),
    ],
    anchors: {
      grip_pivot: createAnchor(group, 'grip_pivot', [-length * 0.22, -height / 2, 0], [0, -Math.PI / 2, 0]),
      end_a: createAnchor(group, 'end_a', [-length / 2, 0, 0]),
      end_b: createAnchor(group, 'end_b', [length / 2, 0, 0]),
    },
    parts: { mesh },
    size: [length, height + plateMargin, width + plateMargin],
    viewmodel: { position: [0.34, -0.3, -0.55], rotationEuler: [0.06, 0.12, 0], scale: 0.8 },
  });
}

function buildRebarGeometry(length) {
  const radius = MATERIAL_SIZES.rebar[1] / 2;
  const core = radius * 0.9;
  const segments = 10;
  const builder = new MeshBuilder();

  const ring = [];
  for (let k = 0; k <= segments; k++) {
    const angle = (k / segments) * Math.PI * 2;
    ring.push(new THREE.Vector3(0, Math.cos(angle), Math.sin(angle)));
  }
  const at = (x, direction, r) => new THREE.Vector3(x, direction.y * r, direction.z * r);
  const half = length / 2;
  const bevel = 0.002;
  for (let k = 0; k < segments; k++) {
    const n0 = ring[k];
    const n1 = ring[k + 1];
    const a = at(-half + bevel, n0, core);
    const b = at(half - bevel, n0, core);
    const c = at(half - bevel, n1, core);
    const d = at(-half + bevel, n1, core);
    builder.triangle(a, d, c, n0, n1, n1);
    builder.triangle(a, c, b, n0, n1, n0);
    builder.polygon([b, c, at(half, n1, core * 0.8), at(half, n0, core * 0.8)], { awayFrom: new THREE.Vector3() });
    builder.polygon([a, d, at(-half, n1, core * 0.8), at(-half, n0, core * 0.8)], { awayFrom: new THREE.Vector3() });
  }
  for (const side of [-1, 1]) {
    builder.polygon(
      ring.slice(0, segments).map((direction) => at(side * half, direction, core * 0.8)),
      { facing: new THREE.Vector3(side, 0, 0) }
    );
    // Boyuna iki nervür.
    builder.chamferedBox(length - bevel * 4, 0.0026, 0.0024, 0.0006, {
      matrix: new THREE.Matrix4().makeTranslation(0, 0, side * (core + 0.0004)),
    });
  }

  // Hilal biçimli eğik nervürler: iki yarıda ters yönlü.
  const pitch = 0.032;
  const count = Math.floor((length - 0.04) / pitch);
  const arc = 3;
  const reach = 1.15;
  for (const side of [-1, 1]) {
    const centreAngle = side > 0 ? 0 : Math.PI;
    for (let n = 0; n < count; n++) {
      const x = -((count - 1) * pitch) / 2 + n * pitch + (side > 0 ? 0 : pitch / 2);
      if (Math.abs(x) > half - 0.015) continue;
      const slices = [];
      for (let j = 0; j <= arc; j++) {
        const s = (j / arc) * 2 - 1;
        const angle = centreAngle + s * reach;
        const direction = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle));
        const shift = x + s * 0.0085;
        const crest = core + (radius * 1.04 - core) * (1 - s * s) + 0.0003;
        slices.push([
          at(shift - 0.0026, direction, core * 0.97),
          at(shift, direction, crest),
          at(shift + 0.0026, direction, core * 0.97),
        ]);
      }
      for (let j = 0; j < arc; j++) {
        const [a0, a1, a2] = slices[j];
        const [b0, b1, b2] = slices[j + 1];
        const inside = new THREE.Vector3(a1.x, 0, 0).lerp(new THREE.Vector3(b1.x, 0, 0), 0.5);
        builder.polygon([a0, a1, b1, b0], { awayFrom: inside });
        builder.polygon([a1, a2, b2, b1], { awayFrom: inside });
      }
    }
  }
  return builder.build(getTileMeters('steel_raw'));
}

function createRebar(length) {
  const diameter = MATERIAL_SIZES.rebar[1];
  const radius = diameter / 2;
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    cachedGeometry(`rebar:${millimetres(length)}`, () => buildRebarGeometry(length)),
    getMaterial('steel_raw')
  );
  mesh.name = 'rebar_mesh';
  group.add(mesh);
  return finalizeAsset(group, {
    assetId: 'rebar',
    category: 'material',
    physics: physicsFrom(MATERIAL_SPECS.rebar, Math.PI * radius * radius * length * MATERIAL_SPECS.rebar.density, {
      ccdEnabled: true, // 2 cm çap: hızlı düşüşte ince yüzeylerden geçmesin
    }),
    colliders: [cylinderCollider(radius, length / 2, [0, 0, 0], [0, 0, Math.PI / 2])],
    anchors: {
      grip_pivot: createAnchor(group, 'grip_pivot', [-length * 0.22, 0, 0], [0, -Math.PI / 2, 0]),
      end_a: createAnchor(group, 'end_a', [-length / 2, 0, 0]),
      end_b: createAnchor(group, 'end_b', [length / 2, 0, 0]),
    },
    parts: { mesh },
    size: [length, diameter, diameter],
    viewmodel: { position: [0.22, -0.2, -0.45], rotationEuler: [0.08, 0.1, 0], scale: 1 },
  });
}

/**
 * Taşıyıcı çelik.
 * @param {'ibeam'|'rebar'} [variant] 'ibeam': IPE 160 kiriş, 'rebar': Ø20 nervürlü demir.
 * @param {{length?: number}} [options]
 */
export function createSteelBar(variant = 'ibeam', { length = 3 } = {}) {
  if (!(length >= 0.2)) throw new Error('createSteelBar: length en az 0.2 m olmalı.');
  if (variant === 'ibeam') return createIBeam(length);
  if (variant === 'rebar') return createRebar(length);
  throw new Error(`createSteelBar: bilinmeyen varyant "${variant}" ('ibeam' ya da 'rebar' olmalı).`);
}

/* ========================================================================== */
/* 9. KESİLEBİLİR MALZEMELER (Hotbar 5 ve 6)                                   */
/* ========================================================================== */

/**
 * Kesilebilir kutu: saf BoxGeometry (24 köşe, 12 üçgen, su sızdırmaz).
 *   grup 0 -> dış yüzey materyali
 *   grup 1 -> kesit materyali (cutCapMaterial)
 * Kesme kodu yeni yüzeyleri grup 1'e ekler ve applyBoxUV ile kaplar; materyal
 * dizisi hiç değişmez.
 */
function buildSlicableBox(width, height, depth, tiles, coreOnEdges) {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  geometry.clearGroups();
  if (coreOnEdges) {
    // BoxGeometry index sırası: +X -X +Y -Y +Z -Z, yüz başına 6 index.
    geometry.addGroup(24, 12, 0);
    geometry.addGroup(0, 24, 1);
  } else {
    geometry.addGroup(0, 36, 0);
  }
  return applyBoxUV(geometry, tiles);
}

function createSlicable({ assetId, size, spec, outer, core, coreOnEdges, physicsExtra, anchors, viewmodel, debrisId }) {
  const tiles = [getTileMeters(outer), getTileMeters(core)];
  const materials = [getMaterial(outer), getMaterial(core)];
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    cachedGeometry(`${assetId}:${millimetres(...size)}`, () => buildSlicableBox(...size, tiles, coreOnEdges)),
    materials
  );
  mesh.name = `${assetId}_mesh`;
  group.add(mesh);
  const anchorObjects = {};
  for (const [name, transform] of Object.entries(anchors)) {
    anchorObjects[name] = createAnchor(group, name, transform.position, transform.rotationEuler);
  }
  return finalizeAsset(group, {
    assetId,
    category: 'material',
    physics: physicsFrom(spec, size[0] * size[1] * size[2] * spec.density, physicsExtra),
    colliders: [cuboidCollider(size.map((v) => v / 2))],
    slicable: true,
    anchors: anchorObjects,
    parts: { mesh },
    cutCapMaterial: materials[1],
    slicing: {
      materials,
      outerGroup: 0,
      capGroup: 1,
      tileMeters: tiles, // applyBoxUV(kesilenGeometri, tileMeters)
      density: spec.density, // kesilen parçanın kütlesi = hacim * density
      minPieceSize: 0.02,
    },
    size: [...size],
    viewmodel,
    ...(debrisId ? { debrisId } : {}),
  });
}

/**
 * Gaz beton blok. Varsayılan 40 x 20 x 8 cm = 2,24 kg: tuğlanın üç katından büyük,
 * yine de tuğladan hafif. Başka ölçü verilirse kütle yoğunluktan hesaplanır
 * (örnek: 0.60 x 0.25 x 0.10 -> 5,25 kg).
 */
export function createAACBlock({
  length = MATERIAL_SIZES.aac[0],
  height = MATERIAL_SIZES.aac[1],
  thickness = MATERIAL_SIZES.aac[2],
} = {}) {
  return createSlicable({
    assetId: 'aac_block',
    size: [length, height, thickness],
    spec: MATERIAL_SPECS.aac,
    outer: 'aac_pores',
    core: 'aac_cut',
    coreOnEdges: false,
    anchors: {
      grip_pivot: { position: [0, -height / 2, 0] },
      top_center: { position: [0, height / 2, 0] },
      bottom_center: { position: [0, -height / 2, 0] },
    },
    viewmodel: { position: [0.27, -0.31, -0.64], rotationEuler: [0.12, 0.5, 0.03], scale: 1 },
    debrisId: 'aac_debris',
  });
}

/** Kırılan gaz betonun parçaları; kullanım createBrickDebrisSet ile aynıdır. */
export function createAACDebrisSet({
  length = MATERIAL_SIZES.aac[0],
  height = MATERIAL_SIZES.aac[1],
  thickness = MATERIAL_SIZES.aac[2],
  count = 12,
  seed = 0,
  restSeconds = 4,
  fadeSeconds = 2,
} = {}) {
  return createDebrisSet({
    kind: 'aac',
    spec: MATERIAL_SPECS.aac,
    size: [length, height, thickness],
    count,
    seed,
    tint: 0xffffff,
    surfaces: [
      { name: 'aac_pores', textured: true },
      { name: 'aac_cut', textured: true },
    ],
    restSeconds,
    fadeSeconds,
  });
}

/** Bordex dış cephe levhası, 120 x 240 cm x 12,5 mm. Dört kenarda alçı çekirdek görünür. */
export function createBordexPanel({
  width = MATERIAL_SIZES.bordex[0],
  height = MATERIAL_SIZES.bordex[1],
  thickness = MATERIAL_SIZES.bordex[2],
} = {}) {
  return createSlicable({
    assetId: 'bordex_panel',
    size: [width, height, thickness],
    spec: MATERIAL_SPECS.bordex,
    outer: 'bordex_fiberglass',
    core: 'bordex_cut',
    coreOnEdges: true,
    physicsExtra: { ccdEnabled: true },
    anchors: {
      grip_pivot: { position: [width * 0.42, -height * 0.18, 0] },
      front_center: { position: [0, 0, thickness / 2] },
      back_center: { position: [0, 0, -thickness / 2], rotationEuler: [0, Math.PI, 0] },
    },
    viewmodel: { position: [0.42, -0.2, -0.85], rotationEuler: [-0.06, 0.62, 0.05], scale: 0.42 },
  });
}

/* ========================================================================== */
/* 10. AHŞAP KİRİŞ (Hotbar 7)                                                  */
/* ========================================================================== */

const WOOD_VARIANTS = 4;

/**
 * Pahlı çam kiriş, varsayılan 300 x 15 x 10 cm. Uçlarında yıllık halkalar görünür.
 * @param {{length?:number, height?:number, thickness?:number, seed?:number}} [options]
 */
export function createWoodBeam({
  length = MATERIAL_SIZES.wood[0],
  height = MATERIAL_SIZES.wood[1],
  thickness = MATERIAL_SIZES.wood[2],
  seed = 0,
} = {}) {
  const variant = Math.abs(Math.floor(seed)) % WOOD_VARIANTS;
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    cachedGeometry(`wood_beam:${millimetres(length, height, thickness)}:${variant}`, () => {
      const builder = new MeshBuilder();
      builder.chamferedBox(length, height, thickness, 0.006, { material: 0, endMaterial: 1 });
      return builder.build([getTileMeters('wood_grain'), getTileMeters('wood_end')], {
        offset: [
          [variant * 0.29, variant * 0.37],
          [0.5, 0.5],
        ],
      });
    }),
    [getMaterial('wood_grain'), getMaterial('wood_end')]
  );
  mesh.name = 'wood_beam_mesh';
  group.add(mesh);
  return finalizeAsset(group, {
    assetId: 'wood_beam',
    category: 'material',
    physics: physicsFrom(MATERIAL_SPECS.wood, length * height * thickness * MATERIAL_SPECS.wood.density),
    colliders: [cuboidCollider([length / 2, height / 2, thickness / 2])],
    anchors: {
      grip_pivot: createAnchor(group, 'grip_pivot', [-length * 0.22, -height / 2, 0], [0, -Math.PI / 2, 0]),
      end_a: createAnchor(group, 'end_a', [-length / 2, 0, 0]),
      end_b: createAnchor(group, 'end_b', [length / 2, 0, 0]),
    },
    parts: { mesh },
    size: [length, height, thickness],
    viewmodel: { position: [0.34, -0.3, -0.55], rotationEuler: [0.06, 0.12, 0], scale: 0.8 },
  });
}

/* ========================================================================== */
/* 11. BETON: HACİMSEL DOLUM + FİZİKSEL KÜRECİK                                */
/* ========================================================================== */

const GRAVITY = 9.81;

/** Balistik yörüngeyi izleyen, topaklı beton akışı. */
function createStream(material) {
  const rings = 30;
  const segments = 12;
  const stride = segments + 1;
  const count = (rings + 1) * stride;
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
  const indices = [];
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < segments; k++) {
      const a = i * stride + k;
      indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', uv);
  geometry.setIndex(indices);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'concrete_stream_mesh';
  mesh.frustumCulled = false;
  mesh.visible = false;

  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const impactPoint = new THREE.Vector3();

  /**
   * @param {object} state Tüm değerler mesh'in ebeveyn uzayındadır.
   * @param {THREE.Vector3} state.origin   nozzle_emit_point konumu
   * @param {THREE.Vector3} state.velocity çıkış hızı (m/s)
   * @param {number} state.endY  akışın çarptığı yükseklik (beton yüzeyi ya da zemin)
   * @param {number} state.time  saniye; topakların akmasını sağlar
   * @param {number} [state.flow] 0..1 debi, 0 akışı gizler
   * @returns {THREE.Vector3|null} çarpma noktası; akış yoksa null
   */
  function update({ origin, velocity, endY, time, flow = 1, nozzleRadius = 0.055 }) {
    const discriminant = velocity.y * velocity.y + 2 * GRAVITY * (origin.y - endY);
    const flightTime = discriminant >= 0 ? (velocity.y + Math.sqrt(discriminant)) / GRAVITY : 0;
    mesh.visible = flow > 0.001 && flightTime > 0.001;
    if (!mesh.visible) return null;

    const horizontal = Math.hypot(velocity.x, velocity.z);
    if (horizontal > 1e-4) side.set(-velocity.z / horizontal, 0, velocity.x / horizontal);
    else side.set(0, 0, 1);
    const startSpeed = Math.max(0.8, velocity.length());

    for (let i = 0; i <= rings; i++) {
      const s = i / rings;
      const t = flightTime * s;
      const px = origin.x + velocity.x * t;
      const py = origin.y + velocity.y * t - 0.5 * GRAVITY * t * t;
      const pz = origin.z + velocity.z * t;
      tangent.set(velocity.x, velocity.y - GRAVITY * t, velocity.z);
      const speed = Math.max(0.8, tangent.length());
      if (tangent.lengthSq() < 1e-8) tangent.set(0, -1, 0);
      tangent.normalize();
      binormal.crossVectors(tangent, side);

      // Süreklilik: hızlanan akış incelir. Uçta yüzeye çarpıp yayılır.
      const thinning = Math.sqrt(startSpeed / speed);
      const splash = 1 + 1.1 * Math.max(0, (s - 0.86) / 0.14) ** 2;
      const base = nozzleRadius * Math.sqrt(flow) * Math.max(0.5, thinning) * splash;
      const birth = t - time; // malzemenin hortumdan çıktığı an; topaklar akışla taşınır
      const roughen = Math.min(1, s * 5);
      for (let k = 0; k <= segments; k++) {
        const angle = ((k % segments) / segments) * Math.PI * 2;
        const lump =
          Math.sin(birth * 46 + angle * 2) * 0.09 +
          Math.sin(birth * 79 - angle * 3 + 1.7) * 0.07 +
          Math.sin(birth * 23 + angle + 4.1) * 0.1;
        const radius = base * (1 + lump * roughen);
        const c = Math.cos(angle) * radius;
        const d = Math.sin(angle) * radius;
        const v = i * stride + k;
        position.setXYZ(
          v,
          px + side.x * c + binormal.x * d,
          py + side.y * c + binormal.y * d,
          pz + side.z * c + binormal.z * d
        );
        uv.setXY(v, k / segments, birth * 4);
      }
      if (i === rings) impactPoint.set(px, py, pz);
    }
    position.needsUpdate = true;
    uv.needsUpdate = true;

    geometry.computeVertexNormals();
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i <= rings; i++) {
      const first = i * stride;
      const last = first + segments;
      tangent.set(
        normal.getX(first) + normal.getX(last),
        normal.getY(first) + normal.getY(last),
        normal.getZ(first) + normal.getZ(last)
      ).normalize();
      normal.setXYZ(first, tangent.x, tangent.y, tangent.z);
      normal.setXYZ(last, tangent.x, tangent.y, tangent.z);
    }
    normal.needsUpdate = true;
    return impactPoint;
  }

  return { mesh, update };
}

/** Kalıp içinde yükselen beton hacmi. Orijin, kalıp tabanının ortasıdır. */
function createVolume(material, { width, height, depth }) {
  const nx = Math.max(8, Math.min(40, Math.round(width / 0.06)));
  const nz = Math.max(4, Math.min(40, Math.round(depth / 0.06)));
  const tile = getTileMeters('concrete_dry');
  const random = createRandom(5203);
  const ripple = createWobble(random, 19);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const push = (x, y, z, n, u, v) => {
    positions.push(x, y, z);
    normals.push(n[0], n[1], n[2]);
    uvs.push(u, v);
    return positions.length / 3 - 1;
  };

  const gridX = (i) => (i / nx - 0.5) * width;
  const gridZ = (j) => (j / nz - 0.5) * depth;
  const top = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      top.push(push(gridX(i), 0, gridZ(j), [0, 1, 0], gridX(i) / tile[0], -gridZ(j) / tile[1]));
    }
  }
  const stride = nx + 1;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * stride + i;
      indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  }

  // Yan yüzler üst ızgaranın kenarını birebir izler; arada boşluk kalmaz.
  const rimLinks = [];
  const addWall = (cells, normal) => {
    let previous = null;
    for (const cell of cells) {
      const x = positions[cell * 3];
      const z = positions[cell * 3 + 2];
      const u = normal[0] !== 0 ? (normal[0] > 0 ? -z : z) : normal[2] > 0 ? x : -x;
      const low = push(x, 0, z, normal, u / tile[0], 0);
      const high = push(x, 0, z, normal, u / tile[0], 0);
      rimLinks.push([high, cell]);
      if (previous) indices.push(previous.low, low, high, previous.low, high, previous.high);
      previous = { low, high };
    }
  };
  const range = (n) => Array.from({ length: n + 1 }, (_, i) => i);
  addWall(range(nx).map((i) => nz * stride + i), [0, 0, 1]);
  addWall(range(nx).map((i) => nx - i), [0, 0, -1]);
  addWall(range(nz).map((j) => (nz - j) * stride + nx), [1, 0, 0]);
  addWall(range(nz).map((j) => j * stride), [-1, 0, 0]);

  const hx = width / 2;
  const hz = depth / 2;
  const down = [0, -1, 0];
  const b0 = push(-hx, 0, -hz, down, -hx / tile[0], -hz / tile[1]);
  const b1 = push(hx, 0, -hz, down, hx / tile[0], -hz / tile[1]);
  const b2 = push(hx, 0, hz, down, hx / tile[0], hz / tile[1]);
  const b3 = push(-hx, 0, hz, down, -hx / tile[0], hz / tile[1]);
  indices.push(b0, b1, b2, b0, b2, b3);

  const geometry = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const normal = new THREE.Float32BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.Float32BufferAttribute(uvs, 2).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('uv', uv);
  geometry.setIndex(indices);
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-hx, 0, -hz), new THREE.Vector3(hx, height * 1.3, hz));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'concrete_volume_mesh';
  mesh.visible = false;
  const state = { level: 0 };

  /**
   * @param {object} next
   * @param {number} next.fill 0..1 doluluk
   * @param {{x:number, z:number}} [next.pour] dökülen noktanın kalıp içindeki yeri
   * @param {number} [next.mound] dökülürken oluşan tümseğin yüksekliği (m); 0 = yayılmış
   */
  function update({ fill, pour = { x: 0, z: 0 }, mound = 0 }) {
    const level = Math.min(1, Math.max(0, fill)) * height;
    state.level = level;
    mesh.visible = level > 0.001;
    if (!mesh.visible) return level;

    const spread = 2 * (0.14 + mound * 1.4) ** 2;
    const surface = (x, z) => {
      const dx = x - pour.x;
      const dz = z - pour.z;
      const pile = mound * Math.exp(-(dx * dx + dz * dz) / spread);
      return Math.max(0.001, level + pile + ripple(x, z) * Math.min(0.006, level * 0.2));
    };
    const step = 0.01;
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const v = top[j * stride + i];
        const x = gridX(i);
        const z = gridZ(j);
        position.setY(v, surface(x, z));
        const slopeX = (surface(x + step, z) - surface(x - step, z)) / (2 * step);
        const slopeZ = (surface(x, z + step) - surface(x, z - step)) / (2 * step);
        const inv = 1 / Math.sqrt(slopeX * slopeX + slopeZ * slopeZ + 1);
        normal.setXYZ(v, -slopeX * inv, inv, -slopeZ * inv);
      }
    }
    for (const [rim, cell] of rimLinks) {
      const y = position.getY(cell);
      position.setY(rim, y);
      uv.setY(rim, y / tile[1]);
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
    uv.needsUpdate = true;
    return level;
  }

  return { mesh, update, state };
}

/** Yumrulu beton topağı; yarıçapı 1 olan birim geometri. */
function buildBlobGeometry() {
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const position = geometry.getAttribute('position');
  const normal = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  const direction = new THREE.Vector3();
  const tangentA = new THREE.Vector3();
  const tangentB = new THREE.Vector3();
  const shape = (d) =>
    d
      .clone()
      .normalize()
      .multiplyScalar(
        1 +
          0.08 * Math.sin(d.x * 4.1 + 0.7) * Math.cos(d.y * 3.3) +
          0.07 * Math.sin(d.z * 5.2 + d.x * 2.4) +
          0.05 * Math.cos(d.y * 7.1 - d.z * 3.7)
      );
  for (let i = 0; i < position.count; i++) {
    direction.fromBufferAttribute(position, i).normalize();
    tangentA.set(Math.abs(direction.y) < 0.9 ? 0 : 1, Math.abs(direction.y) < 0.9 ? 1 : 0, 0).cross(direction).normalize();
    tangentB.crossVectors(direction, tangentA);
    const p = shape(direction);
    const a = shape(direction.clone().addScaledVector(tangentA, 0.02)).sub(p);
    const b = shape(direction.clone().addScaledVector(tangentB, 0.02)).sub(p);
    const n = a.cross(b).normalize();
    position.setXYZ(i, p.x, p.y, p.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  geometry.setAttribute('normal', normal);
  // Birim yarıçap kullanıldığından doku, tipik 4,5 cm yarıçapa göre ölçeklenir.
  return applyBoxUV(geometry, getTileMeters('concrete_dry').map((v) => v / 0.045 / 2));
}

/** InstancedMesh tabanlı fiziksel beton kürecikleri. */
function createBlobs(material, maxBlobs) {
  const geometry = buildBlobGeometry();
  const wetness = new THREE.InstancedBufferAttribute(new Float32Array(maxBlobs).fill(1), 1);
  wetness.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aWetness', wetness);
  const mesh = new THREE.InstancedMesh(geometry, material, maxBlobs);
  mesh.name = 'concrete_blob_mesh';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();

  function set(index, { position, quaternion, radius, wet = 1 }) {
    if (index < 0 || index >= maxBlobs) throw new RangeError(`Beton küreciği sınırı aşıldı: ${index} / ${maxBlobs}`);
    mesh.setMatrixAt(index, matrix.compose(position, quaternion, scale.setScalar(radius)));
    wetness.setX(index, Math.min(1, Math.max(0, wet)));
    if (index >= mesh.count) mesh.count = index + 1;
    mesh.instanceMatrix.needsUpdate = true;
    wetness.needsUpdate = true;
  }

  return { mesh, set };
}

/**
 * Mikser ve pompanın kullandığı beton varlıkları. Tek Group iki modu da taşır.
 *
 *   const concrete = createConcreteAssets({ formwork: { width: 2, height: 1, depth: 0.2 } });
 *   const { controls } = concrete.userData;
 *   controls.setMode('volumetric');          // ayarlardaki Mod 1 (varsayılan)
 *   controls.updateStream({ origin, velocity, endY, time, flow });
 *   controls.updateVolume({ fill, pour, mound });
 *   controls.setWetness(1 -> 0);             // katılaşma
 *
 *   controls.setMode('blobs');               // ayarlardaki Mod 2
 *   controls.setBlob(i, { position, quaternion, radius, wet });
 *   controls.setBlobCount(n);
 *
 * Group'u kalıp tabanının ortasına yerleştirin; bütün konumlar onun yerel uzayındadır.
 */
export function createConcreteAssets({
  mode = 'volumetric',
  formwork = { width: 1.2, height: 0.6, depth: 1.2 },
  maxBlobs = 512,
  blobRadius = 0.045,
} = {}) {
  const { width, height, depth } = formwork;
  const { concreteWet, concreteCured } = MATERIAL_SPECS;
  const streamMaterial = createWetDryMaterial('concrete', { wetness: 1 });
  streamMaterial.name = 'concrete_stream_material';
  const volumeMaterial = createWetDryMaterial('concrete', { wetness: 1 });
  volumeMaterial.name = 'concrete_volume_material';
  const blobMaterial = createWetDryMaterial('concrete', { wetness: 1, instanced: true });
  blobMaterial.name = 'concrete_blob_material';

  const group = new THREE.Group();
  const stream = createStream(streamMaterial);
  const volume = createVolume(volumeMaterial, formwork);
  const blobs = createBlobs(blobMaterial, maxBlobs);
  const volumetricRoot = new THREE.Group();
  volumetricRoot.name = 'volumetric_mode';
  volumetricRoot.add(stream.mesh, volume.mesh);
  const blobRoot = new THREE.Group();
  blobRoot.name = 'blob_mode';
  blobRoot.add(blobs.mesh);
  group.add(volumetricRoot, blobRoot);

  const blobMass = (4 / 3) * Math.PI * blobRadius ** 3 * concreteWet.density;
  finalizeAsset(group, {
    assetId: 'concrete',
    category: 'material',
    physics: { ...physicsFrom(concreteWet, 0), bodyType: 'fixed' },
    colliders: [cuboidCollider([width / 2, height / 2, depth / 2], [0, height / 2, 0])],
    anchors: { pour_origin: createAnchor(group, 'pour_origin', [0, height, 0]) },
    parts: {
      concrete_stream_mesh: stream.mesh,
      concrete_volume_mesh: volume.mesh,
      concrete_blob_mesh: blobs.mesh,
    },
    materials: {
      concrete_stream_material: streamMaterial,
      concrete_volume_material: volumeMaterial,
      concrete_blob_material: blobMaterial,
    },
    formwork: { width, height, depth },
    mode,
    cureSeconds: 60,
    // Mod 2'de her küreciğin gövdesi ve birbirine yapışma ayarları.
    blob: {
      radius: blobRadius,
      maxBlobs,
      physics: physicsFrom(concreteWet, blobMass, { linearDamping: 0.6, angularDamping: 4 }),
      colliders: [{ ...ballCollider(blobRadius), mass: blobMass }],
      stick: { distance: blobRadius * 2.1, breakImpulse: 1.5, maxJointsPerBlob: 4, sleepAfterSeconds: 1.5 },
    },
  });

  const data = group.userData;

  /** Doluluk ve kuruma değiştikçe gövde verisini aynı nesneler üzerinde günceller. */
  function refreshPhysics() {
    const level = volume.state.level;
    const spec = volumeMaterial.wetness <= 0.15 ? concreteCured : concreteWet;
    data.physics.mass = width * depth * level * spec.density;
    data.physics.hardness = spec.hardness;
    data.physics.breakThreshold = spec.breakThreshold;
    data.physics.friction = spec.friction;
    data.physics.restitution = spec.restitution;
    data.colliders[0].halfExtents[1] = level / 2;
    data.colliders[0].offset[1] = level / 2;
    data.colliders[0].mass = data.physics.mass;
  }

  data.controls = {
    setMode(next) {
      if (next !== 'volumetric' && next !== 'blobs') {
        throw new Error(`Beton modu "volumetric" ya da "blobs" olmalı, gelen: "${next}"`);
      }
      data.mode = next;
      volumetricRoot.visible = next === 'volumetric';
      blobRoot.visible = next === 'blobs';
    },
    updateStream: stream.update,
    stopStream() {
      stream.mesh.visible = false;
    },
    /** Beton seviyesini (m) döndürür. Collider'ı yalnızca seviye > 0 iken kurun. */
    updateVolume(next) {
      const level = volume.update(next);
      refreshPhysics();
      return level;
    },
    setWetness(value) {
      volumeMaterial.wetness = value;
      blobMaterial.wetness = value;
      refreshPhysics();
    },
    setBlob: blobs.set,
    setBlobCount(count) {
      blobs.mesh.count = Math.min(maxBlobs, Math.max(0, count));
    },
    dispose() {
      group.removeFromParent();
      stream.mesh.geometry.dispose();
      volume.mesh.geometry.dispose();
      blobs.mesh.geometry.dispose();
      blobs.mesh.dispose();
      streamMaterial.dispose();
      volumeMaterial.dispose();
      blobMaterial.dispose();
    },
  };
  data.controls.setMode(mode);
  refreshPhysics();
  return group;
}
