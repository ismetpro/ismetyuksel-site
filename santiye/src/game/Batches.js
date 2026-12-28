/**
 * Aynı geometri ve materyali paylaşan modelleri tek çizim çağrısında toplar: yüzlerce
 * tuğla ekran kartına tek seferde gider. Modelin kendi mesh'i gizlenir, konumu izlenir.
 * Delikli tuğla uzakta ve gölgede düz kutu olarak çizilir.
 */
import * as THREE from 'three';
import { applyBoxUV, getTileMeters } from '../assets/ProceduralTextures.js';

const FIRST_CAPACITY = 32;
const NEAR = 7;
const SIMPLE_ABOVE = 200; // üçgen
/** Kutuya çok yakın olduğu için sadeleştirilebilen geometriler. */
const BOXY = /^brick/;

export class Batches {
  constructor(scene) {
    this.scene = scene;
    this.groups = new Map();
    /** Kaynak mesh -> { group, index } */
    this.members = new Map();
    this.shadeOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  }

  /** Modelin paylaşılan geometrili bütün mesh'lerini toplar. */
  add(asset) {
    asset.updateWorldMatrix(true, true);
    asset.traverse((mesh) => {
      // Adsız geometri yalnızca o modele aittir; toplanacak eşi yoktur.
      if (!mesh.isMesh || mesh.isInstancedMesh || !mesh.geometry.name || !mesh.visible || this.members.has(mesh)) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const key = [mesh.geometry.uuid, ...materials.map((material) => material.uuid)].join();
      let group = this.groups.get(key);
      if (!group) this.groups.set(key, (group = { sources: [], instanced: null, simple: this.simplify(mesh) }));
      if (!group.instanced || group.sources.length === group.instanced.instanceMatrix.count) this.grow(group, mesh);
      const index = group.sources.push(mesh) - 1;
      this.members.set(mesh, { group, index });
      this.write(group, index);
      group.instanced.count = group.sources.length;
      mesh.visible = false;
    });
  }

  remove(asset) {
    asset.traverse((mesh) => {
      const member = this.members.get(mesh);
      if (!member) return;
      const { group, index } = member;
      const last = group.sources.pop();
      if (last !== mesh) {
        group.sources[index] = last;
        this.members.get(last).index = index;
        this.write(group, index);
      }
      group.instanced.count = group.sources.length;
      this.members.delete(mesh);
      mesh.visible = true;
    });
  }

  /** Aynı sınır kutusunda, aynı dokulu düz kutu; gerekmiyorsa null. */
  simplify({ geometry, material }) {
    const triangles = (geometry.index ?? geometry.getAttribute('position')).count / 3;
    if (!BOXY.test(geometry.name) || triangles < SIMPLE_ABOVE || Array.isArray(material)) return null;
    const size = geometry.boundingBox.getSize(new THREE.Vector3());
    const box = new THREE.BoxGeometry(size.x, size.y, size.z);
    box.translate(...geometry.boundingBox.getCenter(new THREE.Vector3()).toArray());
    return applyBoxUV(box, getTileMeters('brick'));
  }

  grow(group, mesh) {
    const old = group.instanced;
    const instanced = new THREE.InstancedMesh(mesh.geometry, mesh.material, old ? old.instanceMatrix.count * 2 : FIRST_CAPACITY);
    instanced.castShadow = mesh.castShadow;
    instanced.receiveShadow = mesh.receiveShadow;
    instanced.frustumCulled = false;
    instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (old) {
      instanced.instanceMatrix.array.set(old.instanceMatrix.array);
      old.removeFromParent();
      old.dispose();
    }
    this.scene.add(instanced);
    group.instanced = instanced;
    if (!group.simple) return;
    instanced.castShadow = false;
    for (const name of ['far', 'shade']) {
      if (group[name]) {
        group[name].removeFromParent();
        group[name].dispose();
      }
      const copy = new THREE.InstancedMesh(group.simple, name === 'far' ? mesh.material : this.shadeOnly, instanced.instanceMatrix.count);
      copy.castShadow = name === 'shade';
      copy.receiveShadow = name === 'far';
      copy.frustumCulled = false;
      copy.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(copy);
      group[name] = copy;
    }
  }

  write({ sources, instanced }, index) {
    instanced.setMatrixAt(index, sources[index].matrixWorld);
    instanced.instanceMatrix.needsUpdate = true;
  }

  /** Yakındakiler ayrıntılı, uzaktakiler düz kutu; gölge için hepsi düz kutu. */
  split({ sources, instanced, far, shade }, eye) {
    let [near, away] = [0, 0];
    sources.forEach(({ matrixWorld }, index) => {
      const { elements: m } = matrixWorld;
      const close = (m[12] - eye.x) ** 2 + (m[13] - eye.y) ** 2 + (m[14] - eye.z) ** 2 < NEAR * NEAR;
      if (close) instanced.setMatrixAt(near++, matrixWorld);
      else far.setMatrixAt(away++, matrixWorld);
      shade.setMatrixAt(index, matrixWorld);
    });
    instanced.count = near;
    far.count = away;
    shade.count = sources.length;
    for (const mesh of [instanced, far, shade]) mesh.instanceMatrix.needsUpdate = true;
  }

  /** Kıpırdayanların konumunu yazar; her karede bir kez. */
  sync(eye) {
    for (const group of this.groups.values()) {
      if (group.simple) {
        this.split(group, eye);
        continue;
      }
      const { array } = group.instanced.instanceMatrix;
      group.sources.forEach((mesh, index) => {
        const { elements } = mesh.matrixWorld;
        for (let k = 0; k < 15; k++) {
          if (Math.abs(array[index * 16 + k] - elements[k]) < 1e-5) continue;
          this.write(group, index);
          break;
        }
      });
    }
  }
}
