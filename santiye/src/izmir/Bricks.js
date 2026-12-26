/** Tek çizimde toplanan kutu ve silindirler: doku gerilmez, boyuta göre döşenir. */
import * as THREE from 'three';
import { getMaterial, getTileMeters } from '../assets/ProceduralTextures.js';

const plate = (shape) => new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);

/** Birim silindirin ekseni X'tir. */
export const SHAPES = Object.freeze({
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 32).rotateZ(-Math.PI / 2),
  /** Yalnızca dışa bakan cephe yüzeyleri. */
  pane: new THREE.PlaneGeometry(1, 1),
  tube: new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 1, true).rotateZ(-Math.PI / 2),
  /** Tüple aynı köşe sayısında halka. */
  disc: new THREE.CylinderGeometry(0.5, 0.5, 1, 48).rotateZ(-Math.PI / 2),
  ball: new THREE.SphereGeometry(0.5, 20, 14),
  /** Kemer levha ve üçgen: birim kutuya sığar, kalınlığı Z. */
  arch: plate(new THREE.Shape(Array.from({ length: 25 }, (_, i) => new THREE.Vector2(Math.cos((i / 24) * Math.PI) / 2, Math.sin((i / 24) * Math.PI) - 0.5)))),
  wedge: plate(new THREE.Shape([[-0.5, -0.5], [0.5, -0.5], [0, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)))),
});
const round = (shape) => shape === 'cylinder' || shape === 'tube' || shape === 'disc';
for (const [name, geometry] of Object.entries(SHAPES)) geometry.name = `bricks:${name}`; // paylaşılır, silinmez

const GROW = 'vec3 grow = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));';

/** Doku uzakta ortalamasına söner, büyük lekelerle kırılır: tekrar eden desen görünmez. */
export function calmShader(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `float cHash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float cNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(cHash(i), cHash(i + vec2(1.0, 0.0)), f.x), mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {`)
    .replace('#include <map_fragment>', `#ifdef USE_MAP
      { float away = smoothstep(8.0, 90.0, length(vViewPosition));
        float patchy = cNoise(vMapUv * 0.31) * 0.6 + cNoise(vMapUv * 0.053 + 7.0) * 0.4;
        vec4 fine = mix(texture2D(map, vMapUv), texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.37), 0.35);
        diffuseColor *= mix(fine, texture2D(map, vMapUv, 12.0), away * 0.95);
        diffuseColor.rgb *= 0.87 + 0.26 * patchy; }
    #endif`);
}
export function calm(material) {
  material.onBeforeCompile = calmShader;
  material.customProgramCacheKey = () => 'calm';
  return material;
}

/** Örnek başına boyutu bilen malzeme. facade: duvar koordinatlarını parça gölgelendiriciye geçirir. */
export function sized(material, tile, shape, { key = '', facade = '', quiet = false, taper = false, shine = [0.1, 0.35], ripple = 0, pale = false } = {}) {
  const uv = round(shape) ? 'abs(normal.x) > 0.5 ? p.zy : vec2(uv.x * 3.14159 * grow.y, p.x)' : 'abs(normal.y) > 0.5 ? p.xz : abs(normal.x) > 0.5 ? p.zy : p.xy';
  // Duvarda sola uzaklık, yerden yükseklik; vSpan duvarın eni ve boyu.
  const wall = round(shape)
    ? 'vWall = vec2(uv.x * 3.14159 * grow.y, (position.x + 0.5) * grow.x); vSpan = vec2(3.14159 * grow.y, grow.x); vFlat = abs(normal.x);'
    : 'vWall = abs(normal.x) > 0.5 ? vec2((position.z + 0.5) * grow.z, (position.y + 0.5) * grow.y) : vec2((position.x + 0.5) * grow.x, (position.y + 0.5) * grow.y); vSpan = vec2(abs(normal.x) > 0.5 ? grow.z : grow.x, grow.y); vFlat = abs(normal.y);';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${taper ? 'attribute float taper;' : ''} ${facade ? 'attribute vec2 look; varying vec2 vWall; varying vec2 vSpan; varying float vFlat; varying vec2 vLook;' : ''}
        vec2 tiled() { ${GROW} vec3 p = position * grow; return (${uv}) / vec2(${tile.map((v) => v.toFixed(3)).join()}); }
        void main() {`)
      .replace('#include <uv_vertex>', `${facade ? `{ ${GROW} ${wall} vLook = look; }` : ''} vec2 uv = tiled();\n#include <uv_vertex>`);
    // Yukarı doğru incelen yüzey: örnek başına üst / alt oranı.
    if (taper) shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${round(shape) ? 'transformed.yz *= mix(1.0, taper, position.x + 0.5);' : 'transformed.x *= mix(1.0, taper, position.y + 0.5);'}`);
    if (quiet) calmShader(shader);
    // Kırmızı tuğlanın derzi ve pürüzü kalır, rengi örnekten gelir.
    if (pale) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `vec3 dyed = diffuseColor.rgb;\n#include <map_fragment>\n{ float grain = dot(diffuseColor.rgb / max(dyed, vec3(0.001)), vec3(0.3, 0.5, 0.2)); diffuseColor.rgb = dyed * clamp(0.42 + grain * 1.9, 0.0, 1.15); }`);
    if (!facade) return;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec2 vWall; varying vec2 vSpan; varying float vFlat; varying vec2 vLook;
        float speck(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        /* [a,b] aralığının içi; uzakta ortalamaya söner */
        float band(float v, float a, float b, float w) { return smoothstep(a - w, a + w, v) - smoothstep(b - w, b + w, v); }
        void main() { float gloss = 0.0; vec2 paneId = vec2(0.0); float crisp = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${facade}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, step(0.05, gloss)));\n${ripple ? `normal = normalize(normal + (vec3(speck(paneId), speck(paneId + 7.3), speck(paneId + 3.1)) - 0.5) * ${ripple.toFixed(3)} * crisp * gloss);` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, ${shine[0].toFixed(2)}, gloss);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, ${shine[1].toFixed(2)}, gloss);`);
  };
  material.customProgramCacheKey = () => `sized:${shape}:${key}:${quiet}:${taper}:${pale}:${shine}:${ripple}:${tile.join()}`;
  return material;
}

/** Hazır dokulu malzemenin örnekli kopyası. */
export function textured(name, shape, color = 0xffffff, { pale = false, ...changes } = {}) {
  const material = getMaterial(name).clone();
  material.color.multiply(new THREE.Color(color));
  Object.assign(material, changes);
  let tile = [1, 1];
  try {
    tile = getTileMeters(name);
  } catch {
    // düz renkli malzemenin dokusu yok
  }
  return sized(material, tile, shape, { key: name, quiet: name === 'soil' || name === 'concrete_dry', pale });
}

const NONE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Büyüyebilen örnek kümesi. add() sırayı döndürür; remove() yeri boşaltır. */
export class Bricks {
  constructor(parent, shape, material, { capacity = 64, cast = true, receive = true, taper = false } = {}) {
    Object.assign(this, { parent, shape, material, cast, receive, taper, count: 0, holes: [] });
    this.grow(capacity);
  }

  grow(capacity) {
    const old = this.mesh;
    const geometry = this.taper ? SHAPES[this.shape].clone() : SHAPES[this.shape];
    if (this.taper) geometry.setAttribute('taper', new THREE.InstancedBufferAttribute(new Float32Array(capacity).fill(1), 1));
    this.mesh = new THREE.InstancedMesh(geometry, this.material, capacity);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.instanceColor.array.fill(1);
    if (old) {
      this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      this.mesh.instanceColor.array.set(old.instanceColor.array);
      if (this.taper) geometry.attributes.taper.array.set(old.geometry.attributes.taper.array);
      old.removeFromParent();
      old.dispose();
    }
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.cast;
    this.mesh.receiveShadow = this.receive;
    this.mesh.count = this.count;
    this.parent.add(this.mesh);
    this.capacity = capacity;
  }

  add(matrix, size, color, taper = 1) {
    let index = this.holes.pop();
    if (index === undefined) {
      if (this.count === this.capacity) this.grow(this.capacity * 2);
      index = this.count++;
      this.mesh.count = this.count;
    }
    this.set(index, matrix, size);
    if (color !== undefined) this.mesh.setColorAt(index, new THREE.Color(color));
    this.mesh.instanceColor.needsUpdate = true;
    if (this.taper) {
      this.mesh.geometry.attributes.taper.setX(index, taper);
      this.mesh.geometry.attributes.taper.needsUpdate = true;
    }
    return index;
  }

  set(index, matrix, size) {
    this.mesh.setMatrixAt(index, matrix.clone().scale(size));
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  remove(index) {
    this.mesh.setMatrixAt(index, NONE);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.holes.push(index);
  }

  clear() {
    this.count = this.mesh.count = 0;
    this.holes.length = 0;
  }
}
