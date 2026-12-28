/** Kazılabilir şantiye zemini: tek yükseklik haritası, mesh ve Rapier heightfield. */
import * as THREE from 'three';
import { applyBoxUV, getTileMeters } from '../assets/ProceduralTextures.js';
import { groundMaterials } from './Visuals.js';

const WIDTH = 24.4;
const DEPTH = 21.2;
const NX = 82;
const NZ = 71;
const DX = WIDTH / NX;
const DZ = DEPTH / NZ;
const LOWEST = -2.2;
const HIGHEST = 2.2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Terrain {
  constructor(RAPIER, world, scene) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.heights = new Float32Array((NX + 1) * (NZ + 1));
    this.changed = new Set();
    this.collider = null;
    this.stale = true;
    this.wait = 0;
    const geometry = new THREE.PlaneGeometry(WIDTH, DEPTH, NX, NZ).rotateX(-Math.PI / 2);
    applyBoxUV(geometry, getTileMeters('soil'));
    this.mesh = new THREE.Mesh(geometry, groundMaterials());
    this.mesh.name = 'terrain';
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.rebuild();
  }

  static index = (ix, iz) => iz * (NX + 1) + ix;

  contains(x, z, margin = 0) {
    return Math.abs(x) < WIDTH / 2 - margin && Math.abs(z) < DEPTH / 2 - margin;
  }

  height(x, z) {
    const u = clamp((x + WIDTH / 2) / DX, 0, NX - 1e-4);
    const v = clamp((z + DEPTH / 2) / DZ, 0, NZ - 1e-4);
    const [ix, iz] = [Math.floor(u), Math.floor(v)];
    const [fx, fz] = [u - ix, v - iz];
    const h = (a, b) => this.heights[Terrain.index(ix + a, iz + b)];
    return (h(0, 0) * (1 - fx) + h(1, 0) * fx) * (1 - fz) + (h(0, 1) * (1 - fx) + h(1, 1) * fx) * fz;
  }

  /**
   * Noktanın çevresini amount metre yükseltir (negatif: kazar). Arsa kenarı sabit kalır.
   * @returns {number} eklenen hacim, m³ (kazıda negatif)
   */
  shape(x, z, radius, amount) {
    const reach = Math.max(radius, DX * 1.05);
    let volume = 0;
    const [cx, cz] = [(x + WIDTH / 2) / DX, (z + DEPTH / 2) / DZ];
    for (let iz = Math.max(1, Math.ceil(cz - reach / DZ)); iz <= Math.min(NZ - 1, cz + reach / DZ); iz++) {
      for (let ix = Math.max(1, Math.ceil(cx - reach / DX)); ix <= Math.min(NX - 1, cx + reach / DX); ix++) {
        const distance = Math.hypot((ix - cx) * DX, (iz - cz) * DZ) / reach;
        if (distance >= 1) continue;
        const edge = Math.min(ix, NX - ix, iz, NZ - iz) / 4;
        const i = Terrain.index(ix, iz);
        const before = this.heights[i];
        this.heights[i] = clamp(before + amount * (1 - distance * distance) ** 2 * Math.min(1, edge), LOWEST, HIGHEST);
        if (this.heights[i] === before) continue;
        volume += (this.heights[i] - before) * DX * DZ;
        this.changed.add(i);
        this.stale = true;
      }
    }
    return volume;
  }

  /** Dik kenarlı çukur: noktanın çevresindeki kareyi verilen derinliğe indirir. */
  sink(x, z, half, depth) {
    for (let iz = Math.ceil((z - half + DEPTH / 2) / DZ); iz <= (z + half + DEPTH / 2) / DZ; iz++) {
      for (let ix = Math.ceil((x - half + WIDTH / 2) / DX); ix <= (x + half + WIDTH / 2) / DX; ix++) {
        const i = Terrain.index(ix, iz);
        if (!(this.heights[i] > -depth)) continue;
        this.heights[i] = -depth;
        this.changed.add(i);
        this.stale = true;
      }
    }
  }

  /** Ağa gönderilecek değişiklikler: [sıra, yükseklik, sıra, yükseklik, ...] */
  takeChanges() {
    const list = [];
    for (const i of this.changed) list.push(i, Math.round(this.heights[i] * 1000) / 1000);
    this.changed.clear();
    return list;
  }

  allChanges() {
    const list = [];
    this.heights.forEach((h, i) => h !== 0 && list.push(i, Math.round(h * 1000) / 1000));
    return list;
  }

  setHeights(list) {
    for (let k = 0; k < list.length; k += 2) if (list[k] in this.heights) this.heights[list[k]] = clamp(Number(list[k + 1]) || 0, LOWEST, HIGHEST);
    this.stale = true;
  }

  update(dt) {
    this.wait -= dt;
    if (!this.stale || this.wait > 0) return;
    this.wait = 0.12;
    this.rebuild();
  }

  rebuild() {
    this.stale = false;
    const position = this.mesh.geometry.getAttribute('position');
    for (let i = 0; i < this.heights.length; i++) position.setY(i, this.heights[i]);
    position.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.geometry.computeBoundingSphere();
    // Rapier: satırlar Z, sütunlar X; dizi sütun sütun okunur.
    const field = new Float32Array(this.heights.length);
    for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) field[ix * (NZ + 1) + iz] = this.heights[Terrain.index(ix, iz)];
    if (this.collider) this.world.removeCollider(this.collider, true);
    this.collider = this.world.createCollider(this.RAPIER.ColliderDesc.heightfield(NZ, NX, field, { x: WIDTH, y: 1, z: DEPTH }).setFriction(0.95));
  }
}
