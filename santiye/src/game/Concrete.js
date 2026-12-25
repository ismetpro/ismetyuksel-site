/**
 * Dökülen beton. Hacimsel mod 10 cm'lik sütunlarda akar: kalıba (tahta, bordex, duvar)
 * çarpınca durur, içinde yükselir, kuruyunca katılaşır. Üst üste dökümler ayrı katmandır.
 * Kürecik modu gerçek küre gövdeleri kullanır; durulan kürecik yerine yapışır.
 */
import * as THREE from 'three';
import { createConcreteAssets } from '../assets/BuildingMaterials.js';
import { createWetDryMaterial, getTileMeters } from '../assets/ProceduralTextures.js';
import { CONCRETE_BIT, PLAYER_BIT, memberOf, without } from './groups.js';

const CELL = 0.1;
const X0 = -14;
const Z0 = -13;
const NX = 280;
const NZ = 260;
const CHUNK = 20;
const CURE_SECONDS = 40;
const MAX_LAYERS = 8;
const MAX_BLOBS = 500;
const BLOB_RADIUS = 0.06;
export const BLOB_VOLUME = (4 / 3) * Math.PI * BLOB_RADIUS ** 3;
const OWN_GROUP = memberOf(CONCRETE_BIT);
const PROBE_GROUP = without(CONCRETE_BIT | PLAYER_BIT);
const NEIGHBOURS = [1, -1, NX, -NX];
const r3 = (v) => Math.round(v * 1000) / 1000;

class Layer {
  constructor() {
    this.base = new Float32Array(NX * NZ).fill(NaN); // ilk değdiği yüzey
    this.solid = new Float32Array(NX * NZ); // kurumuş üst kot
    this.wet = new Float32Array(NX * NZ); // ıslak kalınlık
    this.born = new Float32Array(NX * NZ);
    this.active = new Set();
    this.curing = new Set();
    this.chunks = new Map();
    this.changed = new Set();
    this.walls = new Map();
  }

  touched = (i) => !Number.isNaN(this.base[i]);
  top = (i) => this.solid[i] + this.wet[i];
}

export class Concrete {
  constructor(RAPIER, world, scene) {
    Object.assign(this, { RAPIER, world, scene, layers: [], time: 0, onCure: () => {}, meshWait: 0, solidWait: 0, blobs: [] });
    this.material = createWetDryMaterial('concrete', { instanced: true });
    this.blobAsset = createConcreteAssets({ mode: 'blobs', maxBlobs: MAX_BLOBS, blobRadius: BLOB_RADIUS });
    scene.add(this.blobAsset);
  }

  cell(x, z) {
    const ix = Math.floor((x - X0) / CELL);
    const iz = Math.floor((z - Z0) / CELL);
    return ix < 1 || iz < 1 || ix >= NX - 1 || iz >= NZ - 1 ? -1 : iz * NX + ix;
  }

  centre = (i) => [X0 + ((i % NX) + 0.5) * CELL, Z0 + (Math.floor(i / NX) + 0.5) * CELL];

  /* ------------------------------ hacimsel mod ------------------------------ */

  /** Yüzeyde (x, y, z) noktasına volume m³ beton ekler. */
  pour(x, y, z, volume) {
    const i = this.cell(x, z);
    if (i < 0) return;
    const near = (layer) => [i, ...NEIGHBOURS.map((n) => i + n)].some((j) => layer.touched(j) && Math.abs(layer.top(j) - y) < 0.4);
    let layer = this.layers.find((item) => (item.touched(i) ? Math.abs(item.top(i) - y) < 0.4 : near(item)));
    layer ??= this.layers.find((item) => !item.touched(i) && !near(item));
    if (!layer) {
      if (this.layers.length >= MAX_LAYERS) return;
      layer = new Layer();
      this.layers.push(layer);
    }
    if (!layer.touched(i)) this.wetCell(layer, i, y);
    layer.wet[i] += volume / (CELL * CELL);
    this.touch(layer, i);
  }

  wetCell(layer, i, y) {
    layer.base[i] = y;
    layer.solid[i] = y;
    layer.wet[i] = 0;
  }

  touch(layer, i) {
    layer.born[i] = this.time;
    layer.active.add(i);
    layer.curing.add(i);
    layer.changed.add(i);
    this.soil(layer, i);
  }

  /** Hücrenin ve köşelerini paylaştığı komşuların parçalarını yeniden çizdirir. */
  soil(layer, i) {
    const [ix, iz] = [i % NX, Math.floor(i / NX)];
    for (const dx of [-1, 1]) {
      for (const dz of [-1, 1]) {
        const key = Math.floor((iz + dz) / CHUNK) * 100 + Math.floor((ix + dx) / CHUNK);
        let chunk = layer.chunks.get(key);
        if (!chunk) layer.chunks.set(key, (chunk = { mesh: null, collider: null }));
        chunk.meshStale = chunk.solidStale = true;
      }
    }
  }

  ray(origin, direction, length) {
    const flags = this.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | this.RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC;
    return this.world.castRay(new this.RAPIER.Ray(origin, direction), length, true, flags, PROBE_GROUP);
  }

  /** i'den j'ye, verilen kotta duvar varsa uzaklığı, yoksa null. Sonuç kısa süre saklanır. */
  wallBetween(layer, i, j, height) {
    const key = i < j ? i * 4 + (j - i === 1 ? 0 : 1) : j * 4 + (i - j === 1 ? 0 : 1);
    const known = layer.walls.get(key);
    if (known && known.from === i && known.until > this.time && Math.abs(known.height - height) < 0.04) return known.wall;
    const [ax, az] = this.centre(i);
    const [bx, bz] = this.centre(j);
    const hit = this.ray({ x: ax, y: height - 0.008, z: az }, { x: (bx - ax) / CELL, y: 0, z: (bz - az) / CELL }, CELL);
    const wall = hit ? hit.timeOfImpact : null;
    layer.walls.set(key, { wall, height, from: i, until: this.time + 0.7 });
    return wall;
  }

  flow(layer) {
    for (const i of [...layer.active]) {
      let moved = false;
      const age = this.time - layer.born[i];
      const slump = 0.01 + age * 0.0012; // bekledikçe koyulaşır
      for (const step of NEIGHBOURS) {
        const j = i + step;
        const top = layer.top(i);
        if (layer.wet[i] < 0.004) break;
        if (layer.touched(j) && top - layer.top(j) < slump + 0.001) continue;
        const [ix, iz] = [j % NX, Math.floor(j / NX)];
        if (ix < 1 || iz < 1 || ix >= NX - 1 || iz >= NZ - 1 || this.wallBetween(layer, i, j, top) !== null) continue;
        if (!layer.touched(j)) {
          const [x, z] = this.centre(j);
          const hit = this.ray({ x, y: top, z }, { x: 0, y: -1, z: 0 }, 1.6);
          if (hit && hit.timeOfImpact < 0.004) continue;
          if (!hit) {
            layer.wet[i] *= 0.8; // boşluğa dökülen beton kaybolur
            moved = true;
            continue;
          }
          this.wetCell(layer, j, top - hit.timeOfImpact);
        }
        const amount = Math.min(layer.wet[i] * 0.24, (top - layer.top(j) - slump) * 0.24);
        if (amount < 0.0004) continue;
        layer.wet[i] -= amount;
        layer.wet[j] += amount;
        const born = layer.born[i];
        this.touch(layer, j);
        layer.born[j] = Math.max(born, layer.born[j] - 1);
        moved = true;
      }
      if (moved) {
        layer.changed.add(i);
        this.soil(layer, i);
      } else layer.active.delete(i);
    }
  }

  cure(layer) {
    for (const i of layer.curing) {
      const age = this.time - layer.born[i];
      this.soil(layer, i);
      if (age < CURE_SECONDS) continue;
      layer.solid[i] += layer.wet[i];
      layer.wet[i] = 0;
      this.onCure(this.centre(i), layer.base[i], layer.solid[i]);
      layer.curing.delete(i);
      layer.active.delete(i);
      layer.changed.add(i);
    }
  }

  /** @param {boolean} simulate yalnızca odayı kuran oyuncuda true */
  update(dt, simulate) {
    this.time += dt;
    for (const layer of this.layers) if (simulate && layer.active.size) this.flow(layer);
    this.meshWait -= dt;
    this.solidWait -= dt;
    this.cureWait = (this.cureWait ?? 0) - dt;
    if (this.cureWait <= 0) {
      this.cureWait = 1.5;
      this.layers.forEach((layer) => this.cure(layer));
    }
    if (this.meshWait > 0) return;
    this.meshWait = 0.09;
    const solidNow = this.solidWait <= 0;
    if (solidNow) this.solidWait = 0.45;
    for (const layer of this.layers) {
      for (const [key, chunk] of layer.chunks) {
        if (chunk.meshStale) this.drawChunk(layer, key, chunk);
        if (solidNow && chunk.solidStale) this.solidChunk(layer, key, chunk);
      }
    }
  }

  /**
   * Parçanın yüzeyi. level(i): sütunun üst kotu. Kenarlar duvarın tam yüzüne uzanır,
   * açıkta kalan köşeler pahlanır; ızgara izi kalmaz.
   */
  surface(layer, key, level) {
    const [cx, cz] = [(key % 100) * CHUNK, Math.floor(key / 100) * CHUNK];
    const [tu, tv] = getTileMeters('concrete_dry');
    const [positions, normals, uvs, wetness, indices] = [[], [], [], [], []];
    const filled = (i) => i >= 0 && i < NX * NZ && layer.touched(i) && level(i) - layer.base[i] > 0.0005;
    const corners = new Map();
    const corner = (gx, gz) => {
      const id = gz * (NX + 1) + gx;
      const known = corners.get(id);
      if (known) return known;
      const at = (dx, dz) => (gz + dz) * NX + gx + dx;
      const cells = [at(0, 0), at(-1, 0), at(0, -1), at(-1, -1)].filter(filled);
      const mean = (f) => cells.reduce((sum, i) => sum + f(i), 0) / cells.length;
      /** Dolu-boş çiftlerin ortasındaki kenarın kayması; yoksa 0. */
      const shift = (pairs) => {
        const moves = [];
        for (const [low, high] of pairs) {
          if (filled(low) === filled(high)) continue;
          const [from, to, sign] = filled(low) ? [low, high, 1] : [high, low, -1];
          const wall = this.wallBetween(layer, from, to, Math.max(layer.base[from] + 0.01, level(from) - 0.012));
          if (wall !== null) moves.push(sign * (wall - 0.002 - CELL / 2));
          else if (cells.length === 1) moves.push(-sign * CELL * 0.45);
        }
        return moves.length ? moves.reduce((sum, v) => sum + v, 0) / moves.length : 0;
      };
      const item = {
        x: X0 + gx * CELL + shift([[at(-1, 0), at(0, 0)], [at(-1, -1), at(0, -1)]]),
        z: Z0 + gz * CELL + shift([[at(0, -1), at(0, 0)], [at(-1, -1), at(-1, 0)]]),
        y: cells.length ? mean(level) : NaN,
        wet: cells.length ? mean((i) => Math.max(0, 1 - (this.time - layer.born[i]) / CURE_SECONDS)) : 0,
      };
      corners.set(id, item);
      return item;
    };
    const push = (x, y, z, n, u, v, wet) => {
      positions.push(x, y, z);
      normals.push(n.x, n.y, n.z);
      uvs.push(u, v);
      wetness.push(wet);
      return positions.length / 3 - 1;
    };
    const tops = new Map();
    const topVertex = (gx, gz) => {
      const id = gz * (NX + 1) + gx;
      if (!tops.has(id)) {
        const c = corner(gx, gz);
        const y = (dx, dz) => {
          const near = corner(gx + dx, gz + dz).y;
          return Number.isNaN(near) ? c.y : near;
        };
        const n = new THREE.Vector3(y(-1, 0) - y(1, 0), 2 * CELL, y(0, -1) - y(0, 1)).normalize();
        tops.set(id, push(c.x, c.y, c.z, n, c.x / tu, c.z / tv, c.wet));
      }
      return tops.get(id);
    };
    const wall = (ax, az, bx, bz, bottom) => {
      const [a, b] = [corner(ax, az), corner(bx, bz)];
      const n = new THREE.Vector3(a.z - b.z, 0, b.x - a.x).normalize();
      const along = Math.abs(n.x) > Math.abs(n.z) ? 'z' : 'x';
      const spot = (c, y) => push(c.x, y, c.z, n, c[along] / tu, y / tv, c.wet);
      const k = [spot(a, bottom), spot(b, bottom), spot(b, b.y), spot(a, a.y)];
      indices.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    };
    for (let gz = cz; gz < cz + CHUNK; gz++) {
      for (let gx = cx; gx < cx + CHUNK; gx++) {
        const i = gz * NX + gx;
        if (!filled(i)) continue;
        const [a, b, c, d] = [topVertex(gx, gz), topVertex(gx + 1, gz), topVertex(gx + 1, gz + 1), topVertex(gx, gz + 1)];
        indices.push(a, c, b, a, d, c);
        const low = layer.base[i] - 0.01;
        if (!filled(i - 1)) wall(gx, gz, gx, gz + 1, low);
        if (!filled(i + 1)) wall(gx + 1, gz + 1, gx + 1, gz, low);
        if (!filled(i - NX)) wall(gx + 1, gz, gx, gz, low);
        if (!filled(i + NX)) wall(gx, gz + 1, gx + 1, gz + 1, low);
      }
    }
    return { positions, normals, uvs, wetness, indices };
  }

  drawChunk(layer, key, chunk) {
    chunk.meshStale = false;
    const { positions, normals, uvs, wetness, indices } = this.surface(layer, key, layer.top);
    chunk.mesh?.geometry.dispose();
    if (chunk.mesh) chunk.mesh.visible = indices.length > 0;
    if (!indices.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aWetness', new THREE.Float32BufferAttribute(wetness, 1));
    geometry.setIndex(indices);
    if (!chunk.mesh) {
      chunk.mesh = new THREE.Mesh(geometry, this.material);
      chunk.mesh.castShadow = chunk.mesh.receiveShadow = true;
      this.scene.add(chunk.mesh);
    }
    chunk.mesh.geometry = geometry;
  }

  /** Yalnızca kurumuş beton cisimleri taşır; ıslak beton kalıbı itmez. */
  solidChunk(layer, key, chunk) {
    chunk.solidStale = false;
    const { positions, indices } = this.surface(layer, key, (i) => layer.solid[i]);
    if (!indices.length && !chunk.collider) return;
    if (chunk.collider) this.world.removeCollider(chunk.collider, true);
    chunk.collider = indices.length ? this.world.createCollider(this.RAPIER.ColliderDesc.trimesh(new Float32Array(positions), new Uint32Array(indices)).setFriction(0.9).setCollisionGroups(OWN_GROUP)) : null;
  }

  /** Oyuncunun basacağı kuru beton kotu; tavanın üstündeki katmanlar sayılmaz. */
  floorAt(x, z, feet) {
    const i = this.cell(x, z);
    let floor = -Infinity;
    if (i < 0) return floor;
    for (const layer of this.layers) if (layer.touched(i) && layer.base[i] < feet + 1.7 && layer.solid[i] - layer.base[i] > 0.005) floor = Math.max(floor, layer.solid[i]);
    return floor;
  }

  /* ------------------------------ kürecik modu ------------------------------ */

  /** Yer kalmadıysa false döner. */
  addBlob(position, velocity) {
    if (this.blobs.length >= MAX_BLOBS) return false;
    const { RigidBodyDesc, ColliderDesc } = this.RAPIER;
    const desc = RigidBodyDesc.dynamic().setTranslation(position.x, position.y, position.z).setLinvel(velocity.x, velocity.y, velocity.z).setLinearDamping(0.6).setAngularDamping(4);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(ColliderDesc.ball(BLOB_RADIUS * 0.8).setDensity(2350).setFriction(1.4).setRestitution(0), body);
    this.blobs.push({ body, rest: 0, born: this.time, moved: true });
    return true;
  }

  updateBlobs(dt) {
    this.blobs.forEach((blob, i) => {
      if (blob.body?.isDynamic()) {
        const v = blob.body.linvel();
        blob.rest = Math.hypot(v.x, v.y, v.z) < 0.12 ? blob.rest + dt : 0;
        // Durulan kürecik altındakilere yapışır.
        if (blob.rest > 0.7 && this.time - blob.born > 1) blob.body.setBodyType(this.RAPIER.RigidBodyType.Fixed, false);
        blob.moved = true;
        this.drawBlob(i, blob.body.translation(), blob.body.rotation());
      } else if (this.time - blob.born < CURE_SECONDS + 1 && blob.position) this.drawBlob(i, blob.position, blob.rotation);
    });
  }

  drawBlob(i, position, rotation) {
    const blob = this.blobs[i];
    blob.position = new THREE.Vector3().copy(position);
    blob.rotation = new THREE.Quaternion().copy(rotation);
    this.blobAsset.userData.controls.setBlob(i, { position: blob.position, quaternion: blob.rotation, radius: BLOB_RADIUS * (0.95 + (i % 5) * 0.06), wet: Math.max(0, 1 - (this.time - blob.born) / CURE_SECONDS) });
  }

  /** Ağdan gelen kürecikler: [sıra, x, y, z, yaş, ...] */
  setBlobs(list) {
    for (let k = 0; k + 4 < list.length; k += 5) {
      const i = list[k];
      if (!(i >= 0 && i < MAX_BLOBS)) continue;
      while (this.blobs.length <= i) this.blobs.push({ born: this.time });
      this.blobs[i].born = this.time - list[k + 4];
      this.drawBlob(i, { x: list[k + 1], y: list[k + 2], z: list[k + 3] }, { x: 0, y: 0, z: 0, w: 1 });
    }
  }

  takeBlobs(all = false) {
    const list = [];
    this.blobs.forEach((blob, i) => {
      if (!blob.position || (!all && !blob.moved)) return;
      if (!all) blob.moved = false;
      list.push(i, r3(blob.position.x), r3(blob.position.y), r3(blob.position.z), Math.round(Math.min(99, this.time - blob.born)));
    });
    return list;
  }

  /* ---------------------------------- ağ ----------------------------------- */

  /** [[katman, [hücre, taban, kuru, ıslak, yaş, ...]], ...] */
  takeCells(all = false) {
    const result = [];
    this.layers.forEach((layer, n) => {
      const cells = [];
      const add = (i) => cells.push(i, r3(layer.base[i]), r3(layer.solid[i]), r3(layer.wet[i]), Math.round(Math.min(99, this.time - layer.born[i])));
      if (all) layer.base.forEach((base, i) => !Number.isNaN(base) && add(i));
      else layer.changed.forEach(add);
      if (!all) layer.changed.clear();
      if (cells.length) result.push([n, cells]);
    });
    return result;
  }

  setCells(groups) {
    for (const [n, cells] of groups) {
      if (!(n >= 0 && n < MAX_LAYERS)) continue;
      while (this.layers.length <= n) this.layers.push(new Layer());
      const layer = this.layers[n];
      for (let k = 0; k + 4 < cells.length; k += 5) {
        const i = cells[k];
        if (!(i >= 0 && i < NX * NZ)) continue;
        layer.base[i] = cells[k + 1];
        layer.solid[i] = cells[k + 2];
        layer.wet[i] = cells[k + 3];
        layer.born[i] = this.time - cells[k + 4];
        if (cells[k + 3] > 0) {
          layer.curing.add(i);
          layer.active.add(i);
        }
        this.soil(layer, i);
      }
    }
  }
}
