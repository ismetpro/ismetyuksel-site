/** Oyuncunun çevresindeki evler ve ağaçlar oyunun kendi ayrıntılı modelleriyle çizilir; uzaktakiler sade kalır. */
import * as THREE from 'three';
import { createSingleStoryHouse, createTree, createTwoStoryHouse } from '../assets/EnvironmentAndNeighborhood.js';

const NONE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Modelin parçalarını örnekli kopyalar olarak çizer. */
class Model {
  constructor(parent, asset, names, count) {
    asset.updateMatrixWorld(true);
    this.box = new THREE.Box3();
    this.parts = [];
    asset.traverse((mesh) => {
      if (!mesh.isMesh || !names.includes(mesh.name)) return;
      mesh.geometry.computeBoundingBox();
      this.box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
      const copy = new THREE.InstancedMesh(mesh.geometry, mesh.material, count);
      Object.assign(copy, { castShadow: true, receiveShadow: true, frustumCulled: false, count: 0 });
      parent.add(copy);
      this.parts.push({ copy, base: mesh.matrixWorld.clone() });
    });
  }

  fill(matrices) {
    for (const { copy, base } of this.parts) {
      copy.count = matrices.length;
      matrices.forEach((matrix, i) => copy.setMatrixAt(i, matrix.clone().multiply(base)));
      copy.instanceMatrix.needsUpdate = true;
    }
  }
}

export class Nearby {
  /**
   * @param {{ items: object[], count: number, radius: number, models: Model[], matrixOf: Function, hide: Function }} setup
   *   items: { x, z } harita metresi; hide(i, gizli): sade hâlini kapatır ya da geri getirir
   */
  constructor(setup) {
    Object.assign(this, setup, { shown: new Set(), wait: 0 });
  }

  update(eye, dt) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.4;
    const near = [];
    if (eye.y < this.radius) {
      this.items.forEach((item, i) => {
        const far = (item.x - eye.x) ** 2 + (item.z - eye.z) ** 2 + eye.y ** 2;
        if (far < this.radius ** 2) near.push([far, i]);
      });
      near.sort((a, b) => a[0] - b[0]).splice(this.count);
    }
    const now = new Set(near.map(([, i]) => i));
    if (now.size === this.shown.size && [...now].every((i) => this.shown.has(i))) return;
    for (const i of this.shown) if (!now.has(i)) this.hide(i, false);
    for (const i of now) if (!this.shown.has(i)) this.hide(i, true);
    this.shown = now;
    if (this.fill) return void this.fill(now);
    const lists = this.models.map(() => []);
    for (const i of now) lists[i % lists.length].push(this.matrixOf(this.items[i], this.models[i % lists.length]));
    this.models.forEach((model, k) => model.fill(lists[k]));
  }
}

export function nearbyHouses(parent, houses, count, hide) {
  const models = [
    createTwoStoryHouse({ garden: false }), createSingleStoryHouse({ garden: false }), createTwoStoryHouse({ garden: false, wallColor: 0xcfe0dc, doorColor: 0x2c3e50 }),
    createSingleStoryHouse({ garden: false, doorColor: 0x7a2e22 }), createTwoStoryHouse({ garden: false, wallColor: 0xe9b99a, doorColor: 0x3b2a20 }),
  ].map((asset) => new Model(parent, asset, ['house'], count));
  const matrixOf = ({ x, z, w, d, turn, h }, { box }) => {
    const size = box.getSize(new THREE.Vector3());
    const wide = w >= d;
    const scale = new THREE.Vector3((wide ? w : d) / (size.x - 1), Math.min(1.25, Math.max(0.62, (h + 1.6) / size.y)), (wide ? d : w) / (size.z - 1));
    const centre = box.getCenter(new THREE.Vector3()).setY(0).multiply(scale);
    return new THREE.Matrix4().makeRotationY(turn + (wide ? 0 : Math.PI / 2)).setPosition(x, 0, z).multiply(new THREE.Matrix4().makeTranslation(-centre.x, 0, -centre.z)).scale(scale);
  };
  return new Nearby({ items: houses, count, radius: 120, models, matrixOf, hide });
}

export function nearbyTrees(parent, trees, count, hide) {
  const models = ['oak', 'poplar', 'pine'].map((kind, seed) => new Model(parent, createTree(kind, { seed }), ['trunk', 'crown'], count));
  const matrixOf = ({ x, z }) => new THREE.Matrix4().makeRotationY(x + z).setPosition(x, 0, z);
  return new Nearby({ items: trees, count, radius: 130, models, matrixOf, hide });
}

export { NONE };
