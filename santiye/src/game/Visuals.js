/** Görüntü katmanı: gökyüzü ve bulutlar, çevre yansıması, zemin dokusu, çim, toz bulutu, köşe gölgesi. */
import * as THREE from 'three';
import { createRandom, getMaterial } from '../assets/ProceduralTextures.js';
import { PLAYER_BIT, without } from './groups.js';

/** Rüzgâr ve bulutlar aynı saati kullanır. */
const clock = { value: 0 };
export const advance = (dt) => { clock.value += dt; };

const NOISE = /* glsl */ `
  float vHash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float vNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(vHash(i), vHash(i + vec2(1.0, 0.0)), f.x), mix(vHash(i + vec2(0.0, 1.0)), vHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }`;

/* ========================================================================== */
/* Gökyüzü                                                                     */
/* ========================================================================== */

export function createSky(haze, sunDirection, clouds) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(180, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      defines: clouds ? { CLOUDS: 1 } : {},
      uniforms: { low: { value: haze }, high: { value: new THREE.Color(0x2f6fba) }, sun: { value: sunDirection }, time: clock },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 low; uniform vec3 high; uniform vec3 sun; uniform float time; varying vec3 d;
        ${NOISE}
        float fbm(vec2 p) {
          float sum = 0.0; float k = 0.5;
          for (int i = 0; i < 5; i++) { sum += vNoise(p) * k; p = mat2(1.6, 1.2, -1.2, 1.6) * p; k *= 0.5; }
          return sum;
        }
        void main(){
          vec3 n = normalize(d);
          vec3 c = mix(low, high, pow(clamp(n.y, 0.0, 1.0), 0.5));
          float s = max(dot(n, sun), 0.0);
          c += vec3(1.0, 0.86, 0.6) * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.16);
          #ifdef CLOUDS
            if (n.y > 0.015) {
              vec2 p = n.xz / (n.y + 0.14) * 1.15 + time * 0.006;
              float body = fbm(p);
              float cover = smoothstep(0.47, 0.72, body);
              // Güneşe doğru ikinci örnek: bulutun gölgeli karnı.
              float shade = clamp((fbm(p + sun.xz * 0.16) - body) * 2.6 + 0.35, 0.0, 1.0);
              vec3 cloud = mix(vec3(1.12, 1.09, 1.04), vec3(0.62, 0.69, 0.78), shade) + vec3(1.0, 0.85, 0.6) * pow(s, 8.0) * 0.35;
              c = mix(c, cloud, cover * smoothstep(0.015, 0.2, n.y) * 0.92);
            }
          #endif
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  sky.frustumCulled = false;
  return sky;
}

/** Gökyüzü bir kez küp dokuya çizilir: bulutlar her karede yeniden hesaplanmaz (telefon). */
export function bakeSky(renderer, haze, sunDirection) {
  const scene = new THREE.Scene();
  const sky = createSky(haze, sunDirection, true);
  scene.add(sky);
  const target = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
  new THREE.CubeCamera(0.1, 400, target).update(renderer, scene);
  sky.geometry.dispose();
  sky.material.dispose();
  return target.texture;
}

/** Gökyüzü ve zeminden çevre haritası: metal, cam ve boya gerçek gökyüzünü yansıtır. */
export function createEnvironment(renderer, haze, sunDirection) {
  const scene = new THREE.Scene();
  const sky = createSky(haze, sunDirection, true);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(170, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6d6148 }));
  ground.position.y = -6;
  scene.add(sky, ground);
  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(scene, 0.02, 0.1, 400);
  generator.dispose();
  for (const mesh of [sky, ground]) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  return texture;
}

/* ========================================================================== */
/* Zemin                                                                       */
/* ========================================================================== */

/** Kabartma, iki farklı ölçekten okunur ve uzakta söner: tekrar eden çizgiler kaybolur. */
const GROUND_BUMP = THREE.ShaderChunk.bumpmap_pars_fragment.replace(
  /vec2 dHdxy_fwd\(\) \{[\s\S]*?return vec2\( dBx, dBy \);\s*\}/,
  `float groundHeight(vec2 uv) {
    float blend = smoothstep(0.35, 0.65, vNoise(vGround.xz * 0.9));
    return bumpScale * mix(texture2D(bumpMap, uv).x, texture2D(bumpMap, TURN * uv * 0.61).x, blend);
  }
  vec2 dHdxy_fwd() {
    vec2 dx = dFdx(vBumpMapUv);
    vec2 dy = dFdy(vBumpMapUv);
    float here = groundHeight(vBumpMapUv);
    float fade = 1.0 - smoothstep(3.0, 14.0, length(vViewPosition));
    return vec2(groundHeight(vBumpMapUv + dx) - here, groundHeight(vBumpMapUv + dy) - here) * fade;
  }`
);

/** Geniş zeminlerde doku tekrarını kırar; toprakta kazılan yer koyu ve nemli görünür. */
export function enrichGround(material, soil) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGround;\nconst mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);\n${NOISE}`)
      .replace('#include <bumpmap_pars_fragment>', GROUND_BUMP)
      .replace(
        '#include <map_fragment>',
        `{
          vec2 spot = vGround.xz;
          float blend = smoothstep(0.35, 0.65, vNoise(spot * 0.9));
          vec3 tone = mix(texture2D(map, vMapUv).rgb, texture2D(map, TURN * vMapUv * 0.61).rgb, blend);
          vec3 wide = texture2D(map, TURN * vMapUv * 0.13).rgb;
          float far = smoothstep(4.0, 26.0, length(vViewPosition));
          tone = mix(tone, wide, 0.25 + far * 0.4);
          float patches = vNoise(spot * 0.23) * 0.6 + vNoise(spot * 0.71 + 7.0) * 0.4;
          ${soil
            ? `tone *= mix(vec3(0.74, 0.70, 0.67), vec3(1.2, 1.17, 1.12), patches);
          float dug = smoothstep(-0.015, -0.16, vGround.y);
          tone = mix(tone, tone * vec3(0.56, 0.50, 0.46), dug);`
            : `tone *= mix(vec3(0.72, 0.82, 0.62), vec3(1.22, 1.12, 0.94), patches);`}
          diffuseColor.rgb *= tone;
        }`
      );
  };
  material.customProgramCacheKey = () => `zemin:${soil}`;
  material.needsUpdate = true;
  return material;
}

/* ========================================================================== */
/* Çim                                                                         */
/* ========================================================================== */

/** Beş yapraklı tutam: kökü koyu, ucu açık renkli. */
function tuftGeometry() {
  const random = createRandom(41);
  const [positions, normals, colors] = [[], [], []];
  for (let k = 0; k < 5; k++) {
    const angle = (k / 5) * Math.PI * 2 + random();
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [x, z] = [(random() - 0.5) * 0.12, (random() - 0.5) * 0.12];
    const height = 0.09 + random() * 0.09;
    const lean = 0.03 + random() * 0.05;
    const width = 0.007;
    const at = (side, up) => [x + cos * lean * up * up - sin * side * width, height * up, z + sin * lean * up * up + cos * side * width];
    const quad = [at(-1, 0), at(1, 0), at(0.7, 0.55), at(-1, 0), at(0.7, 0.55), at(-0.7, 0.55), at(-0.7, 0.55), at(0.7, 0.55), at(0, 1)];
    for (const point of quad) {
      const up = point[1] / height;
      positions.push(...point);
      normals.push(cos * 0.25, 1, sin * 0.25); // yukarı bakan normal: zeminle aynı ışığı alır
      colors.push(0.1 + up * 0.17, 0.2 + up * 0.25, 0.045 + up * 0.06);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

const FIELD = 23;
const TILE = 16;

/** Arsanın çevresine rüzgârda sallanan çim eker; yol, ev ve eşyaların altına ekmez. */
export function plantGrass(game, amount) {
  if (!amount) return;
  const { RAPIER, world, scene, terrain } = game;
  const geometry = tuftGeometry();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = clock;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float up = position.y / 0.18;
      float gust = sin(time * 1.7 + root.x * 0.55 + root.z * 0.35) + 0.5 * sin(time * 3.9 + root.x * 1.9);
      transformed.xz += vec2(0.026, 0.014) * gust * up * up;
      transformed *= 1.0 - smoothstep(20.0, 30.0, distance(root, cameraPosition));`
    );
    // İki yüzü de yukarıdan aydınlansın.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  const random = createRandom(77);
  const tiles = new Map();
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < amount; k++) {
    const [x, z] = [(random() * 2 - 1) * FIELD, (random() * 2 - 1) * FIELD];
    const [spin, size] = [random() * Math.PI * 2, 0.75 + random() * 0.85];
    if (terrain.contains(x, z, -0.12)) continue;
    const hit = world.castRay(new RAPIER.Ray({ x, y: 0.7, z }, { x: 0, y: -1, z: 0 }), 1, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, without(PLAYER_BIT));
    if (!hit || Math.abs(hit.timeOfImpact - 0.7) > 0.004 || game.objectAt(hit.collider.handle)) continue;
    const key = `${Math.floor(x / TILE)}:${Math.floor(z / TILE)}`;
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(matrix.compose(new THREE.Vector3(x, 0, z), turn.setFromAxisAngle(up, spin), new THREE.Vector3(size, size, size)).clone());
  }
  const tint = new THREE.Color();
  for (const list of tiles.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    mesh.name = 'grass_tufts';
    mesh.receiveShadow = true;
    list.forEach((item, i) => {
      mesh.setMatrixAt(i, item);
      const dry = random();
      mesh.setColorAt(i, tint.setRGB(0.85 + dry * 0.5, 0.9 + dry * 0.2, 0.8 + dry * 0.15));
    });
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}

/* ========================================================================== */
/* Toz bulutu                                                                  */
/* ========================================================================== */

/** Kırıntıların yanında yükselip dağılan yumuşak toz. */
export class Puffs {
  constructor(scene, count = 90) {
    this.items = Array.from({ length: count }, () => ({ life: 0, span: 1, size: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.cursor = 0;
    this.live = 0;
    const attribute = (n) => new THREE.BufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', attribute(3));
    this.geometry.setAttribute('color', attribute(3));
    this.geometry.setAttribute('puff', attribute(2)); // boy, saydamlık
    this.points = new THREE.Points(
      this.geometry,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { tall: { value: 720 } },
        vertexShader: `attribute vec3 color; attribute vec2 puff; uniform float tall; varying vec4 tone;
          void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); tone = vec4(color, puff.y); gl_Position = projectionMatrix * p;
            gl_PointSize = min(tall * 0.6, puff.x * projectionMatrix[1][1] * tall * 0.5 / max(0.2, -p.z)); }`,
        fragmentShader: `varying vec4 tone;
          void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; float a = tone.a * pow(max(0.0, 1.0 - r), 1.5);
            if (a < 0.004) discard; gl_FragColor = vec4(tone.rgb * (0.95 - q.y * 0.3), a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      })
    );
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.onBeforeRender = (renderer) => { this.points.material.uniforms.tall.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y; };
    scene.add(this.points);
  }

  burst(at, tint, amount, spread) {
    for (let k = 0; k < amount; k++) {
      const i = this.cursor;
      const item = this.items[i];
      item.life = item.span = 0.8 + Math.random() * 0.9 + spread * 0.3;
      item.size = (0.16 + Math.random() * 0.22) * (0.7 + spread * 0.7);
      item.p.set(at.x + (Math.random() - 0.5) * spread * 0.5, at.y + Math.random() * 0.12, at.z + (Math.random() - 0.5) * spread * 0.5);
      item.v.set((Math.random() - 0.5) * spread, 0.15 + Math.random() * 0.35, (Math.random() - 0.5) * spread);
      this.geometry.attributes.color.setXYZ(i, tint.r, tint.g, tint.b);
      this.cursor = (i + 1) % this.items.length;
    }
    this.geometry.attributes.color.needsUpdate = true;
    this.points.visible = true;
  }

  update(dt) {
    if (!this.points.visible) return;
    const { position, puff } = this.geometry.attributes;
    let live = false;
    this.items.forEach((item, i) => {
      item.life = Math.max(0, item.life - dt);
      const left = item.life / item.span;
      live ||= item.life > 0;
      item.v.multiplyScalar(1 - Math.min(1, dt * 1.6));
      item.p.addScaledVector(item.v, dt);
      position.setXYZ(i, item.p.x, item.p.y, item.p.z);
      puff.setXY(i, item.size * (1 + (1 - left) * 1.8), left * left * 0.42);
    });
    position.needsUpdate = puff.needsUpdate = true;
    this.points.visible = live;
  }
}

/* ========================================================================== */
/* Köşe gölgesi ("Çok yüksek" ayarı)                                           */
/* ========================================================================== */

const QUAD_VERTEX = 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Sahneyi derinliğiyle çizer, birleşim yerlerini koyultur, parlak yerleri hafifçe yayar. */
export class Finish {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.Camera();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.beauty = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.beauty.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.shade = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    const texel = { value: new THREE.Vector2() };
    this.texel = texel;
    this.occlusion = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { depth: { value: this.beauty.depthTexture }, texel, inverse: { value: new THREE.Matrix4() }, project: { value: new THREE.Matrix4() } },
      vertexShader: QUAD_VERTEX,
      fragmentShader: `uniform sampler2D depth; uniform vec2 texel; uniform mat4 inverse; uniform mat4 project; varying vec2 at;
        vec3 view(vec2 uv) { vec4 p = inverse * vec4(vec3(uv, texture2D(depth, uv).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
        vec3 nearer(vec3 a, vec3 b) { return abs(a.z) < abs(b.z) ? a : b; }
        void main(){
          vec3 p = view(at);
          // Eldeki alet ve ufuk hesaba girmez.
          if (-p.z < 0.95 || -p.z > 60.0) { gl_FragColor = vec4(1.0); return; }
          vec2 ex = vec2(texel.x, 0.0); vec2 ey = vec2(0.0, texel.y);
          vec3 n = normalize(cross(nearer(view(at + ex) - p, p - view(at - ex)), nearer(view(at + ey) - p, p - view(at - ey))));
          float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
          float radius = 0.5; float sum = 0.0;
          float reach = min(0.18, radius * project[1][1] * 0.5 / -p.z);
          for (int i = 0; i < 14; i++) {
            float k = (float(i) + 0.5) / 14.0;
            float a = turn + float(i) * 2.3999632;
            vec2 uv = at + vec2(cos(a) * texel.x / texel.y, sin(a)) * reach * sqrt(k);
            vec3 v = view(uv) - p;
            float gap = length(v);
            sum += max(0.0, dot(v / max(gap, 1e-4), n) - 0.08) * (1.0 - smoothstep(radius * 0.5, radius * 1.6, gap));
          }
          gl_FragColor = vec4(vec3(clamp(1.0 - sum / 14.0 * 2.1, 0.0, 1.0)), 1.0);
        }`,
    });
    this.output = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { image: { value: this.beauty.texture }, shade: { value: this.shade.texture }, texel },
      vertexShader: QUAD_VERTEX,
      fragmentShader: `uniform sampler2D image; uniform sampler2D shade; uniform vec2 texel; varying vec2 at;
        void main(){
          vec3 c = texture2D(image, at).rgb;
          float ao = 0.0;
          for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) ao += texture2D(shade, at + (vec2(float(x), float(y)) - 1.5) * texel * 2.0).r;
          c *= mix(vec3(0.05, 0.05, 0.07), vec3(1.0), ao / 16.0);
          vec3 glow = max(textureLod(image, at, 4.0).rgb - 1.0, 0.0) + max(textureLod(image, at, 5.5).rgb - 1.0, 0.0);
          c += min(glow, vec3(2.0)) * 0.12;
          vec2 q = at - 0.5;
          c *= 1.0 - dot(q, q) * 0.32;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  render(scene, camera) {
    const { renderer, beauty, shade } = this;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (beauty.width !== size.x || beauty.height !== size.y) {
      beauty.setSize(size.x, size.y);
      shade.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
      this.texel.value.set(1 / size.x, 1 / size.y);
    }
    renderer.setRenderTarget(beauty);
    renderer.render(scene, camera);
    this.occlusion.uniforms.inverse.value.copy(camera.projectionMatrixInverse);
    this.occlusion.uniforms.project.value.copy(camera.projectionMatrix);
    this.draw(this.occlusion, shade);
    this.draw(this.output, null);
  }

  draw(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    // Gölge haritası bu geçişlerde yeniden çizilmesin.
    this.renderer.render(this.scene, this.camera);
  }
}

/** "Düşük" ayarda kapalıdır: zemin tek dokuyla çizilir. */
export const detail = { rich: true };

export const groundMaterials = () => {
  const soil = getMaterial('soil').clone();
  soil.bumpScale = 1.3; // güçlü kabartma yatık bakışta çizgi çizgi görünüyordu
  if (!detail.rich) return soil;
  enrichGround(getMaterial('grass'), false);
  return enrichGround(soil, true);
};
