// © İsmet Yüksel. Tüm hakları saklıdır.
// Çizim: harita, ışık hacmi, karakterler, silahlar, efektler.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { KOK, paket, json } from './veri.js';
import { KEMIK, poz, kollar, uyg } from './poz.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** çalışma uzayı (x ileri, y sol, z yukarı) -> three (yaw 0: -z ileri) */
export const CERCEVE = new THREE.Matrix4().set(0, -1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, 0, 0, 0, 1);
export const KALITE = { dusuk: { ad: 'Düşük', oran: .75, golge: 2048, canli: false, aniso: 2, son: false, doku: 1 }, orta: { ad: 'Orta', oran: 1, golge: 4096, canli: false, aniso: 4, son: false }, yuksek: { ad: 'Yüksek', oran: 1.5, golge: 4096, canli: true, aniso: 8, son: true } };

/** telefon: çözünürlük ekran yoğunluğuna göre, dokular küçültülür (doku: en büyük kenar, yari: hepsi yarıya) */
const MOBIL = { dusuk: { oran: 1.25, golge: 2048, canli: false, aniso: 1, son: false, doku: 512, yari: true }, orta: { oran: 1.6, golge: 2048, canli: false, aniso: 2, son: false, doku: 512 }, yuksek: { oran: 2, golge: 4096, canli: false, aniso: 4, son: true, doku: 1024 } };

export class Gorsel {
  constructor(tuval, kalite, mobil) {
    const tablo = mobil ? MOBIL : KALITE; this.tuval = tuval; this.mobil = !!mobil; this.olcek = 1; this.k = tablo[kalite] || tablo.orta; const r = this.r = new THREE.WebGLRenderer({ canvas: tuval, antialias: !this.k.son, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.autoClear = false; r.info.autoReset = false;
    this.sahne = new THREE.Scene(); this.kam = new THREE.PerspectiveCamera(74, 1, .05, 400); this.elKam = new THREE.PerspectiveCamera(56, 1, .01, 10); this.elKam.layers.set(1); this.sahne.add(this.kam, this.elKam); this.kam.rotation.order = 'YXZ';
    this.el = new THREE.Group(); this.sahne.add(this.el); this.elIc = new THREE.Group(); this.elIc.matrixAutoUpdate = false; this.elIc.matrix.copy(CERCEVE); this.el.add(this.elIc); this.harita = new THREE.Group(); this.sahne.add(this.harita); this.kisiler = new THREE.Group(); this.sahne.add(this.kisiler);
    this.gunes = new THREE.DirectionalLight(0xffffff, 3); this.gunes.castShadow = true; this.gunes.layers.enable(1); const s = this.gunes.shadow; s.mapSize.set(this.k.golge, this.k.golge); s.bias = -.0006; s.normalBias = .035; s.radius = 2; const c = s.camera; c.left = c.bottom = -47; c.right = c.top = 47; c.near = 1; c.far = 190; this.sahne.add(this.gunes, this.gunes.target);
    this.parlama = new THREE.PointLight(0xffb060, 0, 9, 1.6); this.parlama.layers.enable(1); this.sahne.add(this.parlama);
    this.hac = { tHacim: { value: null }, hO: { value: V(0, 0, 0) }, hS: { value: V(1, 1, 1) }, hN: { value: V(1, 1, 1) }, hEnv: { value: 1 } }; this.mats = {}; this.doku = {}; this.paketler = {}; this.yuk = new THREE.TextureLoader(); this.efekt = new Efekt(this);
    if (this.k.son) { const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.bes = new EffectComposer(r, t); this.bes.addPass(new RenderPass(this.sahne, this.kam)); const e = new RenderPass(this.sahne, this.elKam); e.clear = false; e.clearDepth = true; this.elGecis = e; this.bes.addPass(e); this.isima = new UnrealBloomPass(new THREE.Vector2(4, 4), .28, .5, 1.1); this.bes.addPass(this.isima); this.bes.addPass(new OutputPass()); }
    this.boyut();
  }
  boyut() { const w = innerWidth, h = innerHeight, o = Math.min(devicePixelRatio || 1, this.k.oran) * this.olcek; this.r.setPixelRatio(o); this.r.setSize(w, h, false); if (this.bes) { this.bes.setPixelRatio(o); this.bes.setSize(w, h); } for (const k of [this.kam, this.elKam]) { k.aspect = w / h; k.updateProjectionMatrix(); } }

  /** telefon yetişemiyorsa çözünürlüğü kısar; kısmak işe yaramıyorsa (örneğin güç tasarrufu 30 kareye sabitlediyse) geri alır */
  uyarla(dt) {
    const u = this.uy ??= { l: [], bekle: 150, once: 0, iyi: 0, tavan: 1, sabir: 30 }; if (u.bitti || !dt) return; if (u.bekle > 0) { u.bekle--; return; } if (u.l.push(dt) < 60) return; const o = u.l.sort((a, b) => a - b)[30], kur = k => { this.olcek = k; u.iyi = 0; u.bekle = 10; this.boyut(); }; u.l = [];   // ortanca: tek tük takılmalar sayılmaz
    if (u.once) { const e = u.once; u.once = 0; if (o > e * .94) { u.bitti = true; return kur(u.eski); } }
    if (o > 1 / 40 && this.olcek > .56) { u.once = o; u.eski = u.tavan = this.olcek; return kur(Math.max(.55, this.olcek * .84)); }
    if (o > 1 / 56 || this.olcek >= 1) { u.iyi = 0; return; } u.iyi++; if (u.iyi > 8 && this.olcek * 1.1 < u.tavan) kur(Math.min(1, this.olcek * 1.1)); else if (u.iyi > u.sabir) { u.sabir *= 2; u.tavan = 1.2; kur(Math.min(1, this.olcek * 1.1)); }
  }

  // ---------------------------------------------------------------- malzemeler
  /** küçültülmüş kopya: telefonda ekran belleği az */
  kucult(i) { const k = this.k, w = Math.min(k.doku || 1e9, k.yari ? Math.max(256, i.width / 2) : i.width); if (!this.mobil || w >= i.width) return i; const c = document.createElement('canvas'); c.width = w; c.height = Math.max(1, Math.round(i.height * w / i.width)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); return c; }
  /** tarama haritalarının büyük doku sayfaları (f): düşük ayarda ve telefonda yarım boy dosya iner */
  dokuAl(ad, renk, sayfa) { return this.doku[ad] ??= (() => { if (sayfa && (this.mobil || this.k === KALITE.dusuk)) ad += '_K'; const t = this.yuk.load(`${KOK}doku/${ad}.webp`, () => { if (!sayfa) t.image = this.kucult(t.image); this.bekleyen--; }, undefined, () => { this.bekleyen--; if (!t.yine) { t.yine = 1; setTimeout(() => this.yuk.load(`${KOK}doku/${ad}.webp?2`, y => { t.image = sayfa ? y.image : this.kucult(y.image); t.needsUpdate = true; }), 1500); } }); this.bekleyen = (this.bekleyen || 0) + 1; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.k.aniso; if (renk) t.colorSpace = THREE.SRGBColorSpace; return t; })(); }
  mat(ad) {
    if (this.mats[ad]) return this.mats[ad]; const p = this.tablo[ad] || { r: .7, c: [.4, .4, .4] }; let m;
    if (p.e !== undefined && p.c && !p.r) { m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color(...p.c), emissiveIntensity: Math.min(3.2, .7 + p.e * .28), roughness: 1 }); m.userData.isik = true; }
    else {
      m = new THREE.MeshStandardMaterial({ roughness: p.r, metalness: p.m || 0 });
      if (p.f) { m.map = this.dokuAl(ad + '_C', true, true); m.side = THREE.DoubleSide; }
      else if (p.t) { m.map = this.dokuAl(ad + '_C', true); m.normalMap = this.dokuAl(ad + '_N'); const o = this.dokuAl(ad + '_ORM'); m.roughnessMap = m.metalnessMap = o; m.roughness = m.metalness = 1; if (p.e) { m.emissiveMap = this.dokuAl(ad + '_E', true); m.emissive.set(0xffffff); m.emissiveIntensity = p.e; } } else m.color.setRGB(...p.c);
      if (p.a) { m.transparent = true; m.opacity = p.a; m.depthWrite = false; m.userData.isik = true; } if (ad.startsWith('m_leaf')) { m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; } if (ad.startsWith('m_canvas')) m.side = THREE.DoubleSide;
    }
    this.yama(m); m.name = ad; return this.mats[ad] = m;
  }
  duz(c, r = .6, m = 0, e) { const q = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }); if (e) { q.emissive.set(e); q.emissiveIntensity = 3; } return this.yama(q); }
  /** dolaylı ışık: önceden hesaplanmış 3B hacimden okunur */
  yama(m) {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.hac);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDunya;').replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 dp = vec4(transformed, 1.);
        #ifdef USE_BATCHING
          dp = batchingMatrix * dp;
        #endif
        #ifdef USE_INSTANCING
          dp = instanceMatrix * dp;
        #endif
        vDunya = (modelMatrix * dp).xyz; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vDunya; uniform highp sampler3D tHacim; uniform vec3 hO, hS, hN; uniform float hEnv;
        vec3 hacimAl(vec3 p) { vec3 b = vec3(p.x, -p.z, p.y); return texture(tHacim, clamp(((b - hO) / hS + .5) / hN, .002, .998)).rgb; }`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        { vec3 gn = inverseTransformDirection(geometryNormal, viewMatrix); vec3 hl = hacimAl(vDunya + gn * .38) * .6 + hacimAl(vDunya + gn * .95) * .4; irradiance = hl * PI; radiance *= clamp(dot(hl, vec3(.3333)) / hEnv, 0., 1.6); }`);
    };
    m.customProgramCacheKey = () => 'hacim2'; return m;
  }
  isikAl(x, y, z) { const h = this.hv; if (!h) return [.4, .4, .4]; const c = (v, n) => Math.max(0, Math.min(n - 1, Math.round(v))), i = c((x - h.o[0]) / h.s[0], h.n[0]), j = c((-z - h.o[1]) / h.s[1], h.n[1]), k = c((y - h.o[2]) / h.s[2], h.n[2]), q = ((k * h.n[1] + j) * h.n[0] + i) * 3; return [0, 1, 2].map(a => (h.v[q + a] / 255) ** 2.4 * h.mx); }

  async hazirla() { if (!this.tablo) [this.tablo, this.elh] = await Promise.all([json('malzeme.json'), json('elhareket.json')]); }

  // ---------------------------------------------------------------- harita
  haritaKur(h) {
    for (const c of [...this.harita.children]) { c.removeFromParent(); c.dispose?.(); } this.efekt.temizle();
    const [ox, oy, oz] = h.vol.o, n = h.vol.n, N = n[0] * n[1] * n[2], D = new Uint16Array(N * 4), tab = Array.from({ length: 256 }, (_, i) => THREE.DataUtils.toHalfFloat((i / 255) ** 2.4 * h.vol.mx)); let ort = 0;
    for (let i = 0; i < N; i++) { D[i * 4] = tab[h.volD[i * 3]]; D[i * 4 + 1] = tab[h.volD[i * 3 + 1]]; D[i * 4 + 2] = tab[h.volD[i * 3 + 2]]; D[i * 4 + 3] = 15360; if (i < n[0] * n[1] * 4) ort += (h.volD[i * 3 + 1] / 255) ** 2.4 * h.vol.mx; }
    this.hac.tHacim.value?.dispose(); const t = new THREE.Data3DTexture(D, ...n); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; this.hac.tHacim.value = t; this.hac.hO.value.set(ox, oy, oz); this.hac.hS.value.set(...h.vol.s); this.hac.hN.value.set(...n); this.hv = { v: h.volD, ...h.vol }; ort /= n[0] * n[1] * 4;
    // geometri: malzeme başına tek toplu mesh
    const G = {}, nI = h.im.length / 2, say = new Uint32Array(h.mesh.length); for (let i = 0; i < nI; i++) say[h.im[i * 2]]++;
    h.mesh.forEach((m, mi) => { for (const g of m[4]) { const a = h.m[g[0]], q = G[a] ??= { v: 0, i: 0, n: 0, l: [] }; q.v += g[4]; q.i += g[2]; q.n += say[mi]; q.l.push([mi, g]); } });
    const M = new THREE.Matrix4(), donus = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1), mats = []; for (let i = 0; i < nI; i++) { const x = h.mx.subarray(i * 12, i * 12 + 12); mats.push(new THREE.Matrix4().set(...x, 0, 0, 0, 1).premultiply(donus)); }
    const orn = {}; for (let i = 0; i < nI; i++) (orn[h.im[i * 2]] ??= []).push(i);
    for (const [ad, q] of Object.entries(G)) {
      const mt = this.mat(ad), B = new THREE.BatchedMesh(q.n, q.v, q.i, mt); B.sortObjects = false; B.receiveShadow = true; B.castShadow = !mt.userData.isik && !ad.includes('glass'); B.matrixAutoUpdate = false; if (mt.transparent) B.renderOrder = 2;
      for (const [mi, g] of q.l) {
        const [lo, sc, ul, us] = h.mesh[mi], [, is, ic, vs, vc] = g, P = new Float32Array(vc * 3), U = new Float32Array(vc * 2), I = new Uint32Array(ic); for (let k = 0; k < vc; k++) { for (let e = 0; e < 3; e++) P[k * 3 + e] = lo[e] + h.p[(vs + k) * 3 + e] / 65535 * sc[e]; for (let e = 0; e < 2; e++) U[k * 2 + e] = ul[e] + h.u[(vs + k) * 2 + e] / 65535 * us[e]; } I.set(h.i.subarray(is, is + ic));
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(h.n.slice(vs * 3, (vs + vc) * 3), 3, true)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2)); geo.setIndex(new THREE.BufferAttribute(I, 1)); const id = B.addGeometry(geo);
        for (const i of orn[mi] || []) B.setMatrixAt(B.addInstance(id), mats[i]);
      }
      this.harita.add(B);
    }
    // gökyüzü, güneş
    const gece = h.sky[0][2] < .2, d = V(h.sun.d[0], h.sun.d[2], -h.sun.d[1]); this.gunes.position.copy(d).multiplyScalar(90); this.gunes.color.setRGB(...h.sun.c); this.gunes.intensity = h.sun.e * (gece ? 1 : .92); this.r.toneMappingExposure = 2 ** (h.exp || 0) * (gece ? 1.5 : h.id.includes('03') ? 1.25 : .92); this.hac.hEnv.value = Math.max(.02, ort);
    const gok = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: new THREE.Color(...h.sky[0]) }, b: { value: new THREE.Color(...h.sky[1]) }, d: { value: d }, g: { value: gece ? 0 : 1 }, s: { value: new THREE.Color(...h.sun.c) } }, vertexShader: 'varying vec3 y; void main(){ y = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 y; uniform vec3 a, b, d, s; uniform float g; float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 v = normalize(y); float k = max(v.y, 0.); vec3 c = mix(a, b, pow(1. - k, 3.2)); float q = max(dot(v, d), 0.); c += s * (pow(q, 900.) * 9. + pow(q, 24.) * .16) * g; if (v.y > .02) { vec2 p = v.xz / (v.y + .12) * 1.3; float f = n(p) * .5 + n(p * 2.1 + 3.) * .28 + n(p * 4.3) * .14 + n(p * 9.) * .08; c = mix(c, mix(b, vec3(1.02), .5) * (g * .92 + .08), smoothstep(.52, .86, f) * .62 * smoothstep(.02, .22, v.y)); if (g < .5) c += step(.9975, h(floor(v.xz / (v.y + .4) * 160.))) * .5; } gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); gok.renderOrder = -1; gok.frustumCulled = false; this.gok = gok; this.harita.add(gok);
    const p = new THREE.PMREMGenerator(this.r), cs = new THREE.Scene(); cs.add(gok.clone()); const yer = new THREE.Mesh(new THREE.CircleGeometry(300, 24).rotateX(-Math.PI / 2).translate(0, -3, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(...h.sky[1]).multiplyScalar(gece ? .5 : .38) })); cs.add(yer); if (gece) for (const [x, y, z, e, r, g, b] of h.lights.slice(0, 24)) { const l = new THREE.Mesh(new THREE.SphereGeometry(1.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b).multiplyScalar(2.5) })); l.position.set(x, z, -y); cs.add(l); } const tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; this.sahne.environment?.dispose(); this.sahne.environment = p.fromScene(cs, .02, .1, 700).texture; this.r.toneMapping = tm; p.dispose();
    this.sahne.fog = null; this.r.shadowMap.needsUpdate = true; this.golgeSay = 40; this.gece = gece;
  }

  // ---------------------------------------------------------------- paketten mesh
  geo(h) {
    const P = new Float32Array(h.p.length / 4 * 3); for (let i = 0; i < P.length / 3; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = h.lo[k] + h.p[i * 4 + k] / 65535 * h.sc[k];
    const A = { position: new THREE.BufferAttribute(P, 3), normal: new THREE.BufferAttribute(h.n, 4, true), uv: h.ul ? new THREE.BufferAttribute(Float32Array.from(h.u, (v, i) => h.ul[i % 2] + v / 65535 * h.us[i % 2]), 2) : new THREE.Float16BufferAttribute(h.u, 2) }; if (h.j) { A.skinIndex = new THREE.BufferAttribute(h.j, 4); A.skinWeight = new THREE.BufferAttribute(h.w, 4, true); }
    const I = new THREE.BufferAttribute(h.i, 1); const yap = f => { const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(A)) g.setAttribute(k, a); g.setIndex(I); g.groups = h.g.filter(f).map(q => ({ start: q[1], count: q[2], materialIndex: q[0] })); g.boundingSphere = new THREE.Sphere(V(0, 0, h.j ? .9 : 0), 2.2); return g; };
    return { P, govde: yap(q => !q[3]), ek: yap(q => q[3]), hep: yap(() => true), mats: h.m.map(a => this.mat(a)) };
  }
  silahYukle(id) { return this.paketler[id] ??= (async () => { const h = await paket(`silah/f_${id}.bin`), g = this.geo(h); g.h = h; const s = h.sock, mz = s.Muzzle || [.4, 0, 0]; let sx = h.cat === 'Pistol' || h.cat === 'Revolver' ? null : Math.min(.33, Math.max(.16, mz[0] * .46)); if (/Bullpup/.test(h.cat) || id === 'SMG_P90') sx = Math.min(.2, mz[0] * .5); if (id === 'SMG_MAC10' || id === 'SMG_UZI') sx = Math.min(.1, mz[0] * .5); let sz = -.028; if (sx !== null) { let mn = 0; const ek = new Set(); for (const q of h.g) if (q[3]) for (let i = q[1]; i < q[1] + q[2]; i++) ek.add(h.i[i]); for (let i = 0; i < g.P.length / 3; i++) if (!ek.has(i) && Math.abs(g.P[i * 3] - sx) < .02 && Math.abs(g.P[i * 3 + 1]) < .03 && g.P[i * 3 + 2] > -.1) mn = Math.min(mn, g.P[i * 3 + 2]); sz = mn || -.03; } const gr = s.Grip || [-.025, 0, -.055], pan = id === 'LMG_DP28'; g.bilgi = { tut: [(gr[0] - .021) * 1000, 0, (gr[2] - .033) * 1000], sol: h.sol ? [h.sol[0] * 1000, 0, h.sol[1] * 1000] : sx === null ? [-38, 22, -72] : [sx * 1000, 0, sz * 1000], klip: sx !== null && !!s.Magazine && !pan, pivot: s.Magazine, sarj: pan ? [s.Magazine[0] * 1000, 0, 85] : s.Magazine ? [s.Magazine[0] * 1000, 0, s.Magazine[2] * 1000 - 60] : [60, 0, -110], kisa: sx === null || /MAC10|UZI/.test(id), namlu: mz, kovan: s.Eject || [0, 0, .02], uzun: mz[0] }; return g; })(); }
  silahMesh(id) { const g = new THREE.Group(); g.userData.id = id; g.bilgi = { tut: [-46, 0, -88], sol: [235, 0, -28], sarj: [60, 0, -110], kisa: false, namlu: [.4, 0, 0], kovan: [0, 0, .02], uzun: .4 }; g.matrixAutoUpdate = false; this.silahYukle(id).then(p => { g.govde = new THREE.Mesh(p.govde, p.mats); g.sarjor = new THREE.Mesh(p.ek, p.mats); for (const m of [g.govde, g.sarjor]) { m.castShadow = m.receiveShadow = true; m.layers.mask = g.layers.mask; g.add(m); } g.bilgi = p.bilgi; g.dolu = true; }).catch(e => console.error(e)); return g; }
  bicakMesh(takim) { const g = this.silahMesh('bicak_' + (takim ? 1 : 0)); Object.defineProperty(g, 'bilgi', { get: () => BICAK, set() { } }); return g; }
  /** el yapımı küçük modeller: bıçak, el bombaları, C4 */
  kucukMesh(tur) {
    const g = new THREE.Group(), M = this.kucuk ??= { siyah: this.duz(0x1a1b1d, .6), celik: this.duz(0xb9bcc0, .28, .95), yesil: this.duz(0x47552f, .6), gri: this.duz(0x72777a, .5, .4), kirmizi: this.duz(0x8f1d18, .5), cam: this.duz(0x8a6a2a, .15), bez: this.duz(0xcfc6b0, .9), tan: this.duz(0x9b835a, .7), ekran: this.duz(0x101010, .4, 0, 0xff2a10), beyaz: this.duz(0xd8dadc, .5) }; g.matrixAutoUpdate = false;
    const ek = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.set(rx, ry, rz); q.castShadow = q.receiveShadow = true; g.add(q); return q; }, sil = (r, h, r2 = r) => new THREE.CylinderGeometry(r2, r, h, 18).rotateX(Math.PI / 2), kutu = (x, y, z) => new THREE.BoxGeometry(x, y, z);
    if (tur === 'bicak') { const s = new THREE.Shape(); s.moveTo(0, -.017); s.lineTo(.13, -.017); s.quadraticCurveTo(.175, -.012, .195, .012); s.lineTo(.15, .017); s.lineTo(0, .017); const b = new THREE.ExtrudeGeometry(s, { depth: .003, bevelEnabled: true, bevelThickness: .0015, bevelSize: .0018, bevelSegments: 1 }).rotateX(Math.PI / 2); ek(b, M.celik, -.02, .002, -.075); ek(kutu(.012, .02, .055), M.siyah, -.026, 0, -.075); ek(new THREE.CapsuleGeometry(.0145, .095, 4, 12).rotateZ(Math.PI / 2), M.siyah, -.085, 0, -.076); g.bilgi = { tut: [-88, 0, -92], sol: [60, 120, -150], kisa: true, namlu: [.15, 0, 0], uzun: .2, bicak: 1 }; }
    else if (tur === 'c4') { ek(kutu(.2, .13, .06), M.tan, 0, 0, 0); for (const y of [-.042, 0, .042]) ek(kutu(.19, .036, .03), M.bez, 0, y, .034); ek(kutu(.085, .075, .022), M.siyah, .02, 0, .06); ek(kutu(.055, .022, .004), M.ekran, .035, 0, .072).name = 'isik'; for (let i = 0; i < 6; i++) ek(kutu(.012, .012, .004), M.beyaz, .012 - .018 * (i / 3 | 0), (i % 3 - 1) * .018, .072); ek(kutu(.21, .012, .072), M.siyah, 0, .03, 0); ek(kutu(.21, .012, .072), M.siyah, 0, -.03, 0); g.bilgi = { tut: [-60, -70, -40], sol: [0, 75, -40], kisa: true, namlu: [.1, 0, 0], uzun: .1 }; }
    else { const y = -.075, x = -.045; if (tur === 'he') { ek(new THREE.SphereGeometry(.032, 18, 14).scale(1, 1, 1.18), M.yesil, x, 0, y); ek(sil(.012, .03), M.gri, x, 0, y + .045); ek(kutu(.012, .014, .06), M.gri, x + .02, 0, y + .03, 0, .35); } else if (tur === 'mo') { ek(sil(.034, .12), M.cam, x, 0, y); ek(sil(.034, .04, .014), M.cam, x, 0, y + .08); ek(sil(.013, .06), M.bez, x, 0, y + .125); ek(sil(.0345, .05), M.beyaz, x, 0, y); } else { ek(sil(.026, .115), tur === 'sm' ? M.gri : M.siyah, x, 0, y); ek(sil(.0265, .018), tur === 'sm' ? M.yesil : M.beyaz, x, 0, y + .025); ek(sil(.013, .03), M.celik, x, 0, y + .07); ek(kutu(.01, .013, .085), M.celik, x + .026, 0, y + .035); } g.bilgi = { tut: [-46, 0, -88], sol: [40, 130, -140], kisa: true, namlu: [.1, 0, 0], uzun: .1 }; }
    g.dolu = true; return g;
  }
  aletMesh(e) { return typeof e === 'string' ? this.kucukMesh(e === 'c4' ? 'c4' : e.slice(1)) : null; }

  // ---------------------------------------------------------------- karakter
  karakterYukle(id) { return this.paketler[id] ??= (async () => this.geo(await paket(`bot/${id}.bin`)))(); }
  karakter(id) {
    const g = new THREE.Group(); g.rotation.order = 'YXZ'; const ic = new THREE.Group(); ic.matrixAutoUpdate = false; ic.matrix.copy(CERCEVE); g.add(ic); g.ic = ic; g.M = new Float32Array(16 * KEMIK.length); this.kisiler.add(g); g.id_ = id;
    this.karakterYukle(id).then(p => { const m = new Skin(p.hep, p.mats); g.ten = m; m.layers.mask = g.maske ?? 1; ic.add(m); }).catch(e => console.error(e));
    if (!this.k.canli) { const l = new THREE.Mesh(new THREE.CircleGeometry(.42, 20).rotateX(-Math.PI / 2), this.leke ??= new THREE.MeshBasicMaterial({ map: this.efekt.puf, color: 0, transparent: true, opacity: .55, depthWrite: false })); l.position.y = .025; g.add(l); }
    return g;
  }
  kisiPoz(g, p) { if (g.ten) g.ten.kemik(p.M); }
  /** birinci şahıs eller */
  elKur(id) { this.elTen?.removeFromParent(); this.elTen = null; if (!id) return; this.karakterYukle(id).then(p => { this.elTen?.removeFromParent(); const m = new Skin(p.ek, p.mats); m.layers.set(1); m.receiveShadow = true; m.renderOrder = 1; this.elIc.add(m); this.elTen = m; }); }

  // ---------------------------------------------------------------- kare
  ciz(dt, elVar) {
    if (this.mobil) this.uyarla(dt); this.efekt.adim(dt); this.elKam.position.copy(this.kam.position); this.elKam.quaternion.copy(this.kam.quaternion); this.elKam.updateMatrixWorld(); this.kam.updateMatrixWorld(); this.el.position.copy(this.kam.position); this.el.quaternion.copy(this.kam.quaternion); this.el.visible = elVar; if (this.gok) this.gok.position.copy(this.kam.position);
    const r = this.r; r.info.reset(); if (this.k.canli || this.golgeSay > 0) { if (this.k.canli || this.golgeSay % 13 === 0) { this.kisiler.visible = this.k.canli; r.shadowMap.needsUpdate = true; if (!this.k.canli) { r.render(this.sahne, this.kam); this.kisiler.visible = true; } } this.golgeSay--; }
    if (this.bes) { this.elGecis.enabled = elVar; this.isima.strength = this.gece ? .5 : .16; this.bes.render(dt); } else { r.clear(); r.render(this.sahne, this.kam); if (elVar) { r.clearDepth(); r.render(this.sahne, this.elKam); } }
  }
}

const BICAK = { tut: [-88, 0, -92], sol: [60, 120, -150], kisa: true, namlu: [.15, 0, 0], uzun: .2, bicak: 1 };
/** kemik matrisleri dışarıdan yazılan mesh */
class Skin extends THREE.SkinnedMesh {
  constructor(geo, mats) {
    super(geo, mats); const n = KEMIK.length, b = Array.from({ length: n }, () => new THREE.Bone()), i = b.map(() => new THREE.Matrix4()); this.bindMode = 'detached'; this.bind(new THREE.Skeleton(b, i), new THREE.Matrix4()); this.castShadow = this.receiveShadow = true; this.frustumCulled = false; this.skeleton.update = () => { }; this.skeleton.computeBoneTexture();
  }
  kemik(M) { this.skeleton.boneMatrices.set(M); this.skeleton.boneTexture.needsUpdate = true; }
}

// ================================================================ efektler
const NP = 1500;
class Efekt {
  constructor(g) {
    this.g = g; this.puf = pufDoku(); this.delik = delikDoku(); const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4); this.aR = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4); this.aD = new THREE.InstancedBufferAttribute(new Float32Array(NP * 2), 2); for (const a of [this.aP, this.aR, this.aD]) a.setUsage(THREE.DynamicDrawUsage); q.setAttribute('aP', this.aP); q.setAttribute('aR', this.aR); q.setAttribute('aD', this.aD); q.instanceCount = 0;
    this.nok = new THREE.Mesh(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { t: { value: this.puf } }, vertexShader: `attribute vec4 aP, aR; attribute vec2 aD; varying vec2 u; varying vec4 c; varying float ek; void main(){ float s = sin(aD.x), k = cos(aD.x); u = position.xy * .5 + .5; c = aR; ek = aD.y; vec4 m = viewMatrix * vec4(aP.xyz, 1.); c.a *= clamp((-m.z - .15) * 1.6, 0., 1.); m.xy += mat2(k, s, -s, k) * position.xy * aP.w; gl_Position = projectionMatrix * m; }`, fragmentShader: `uniform sampler2D t; varying vec2 u; varying vec4 c; varying float ek; void main(){ float a = texture2D(t, u).a * c.a; if (a < .004) discard; gl_FragColor = vec4(c.rgb, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1. - ek));
      }` })); this.nok.frustumCulled = false; this.nok.renderOrder = 5; g.sahne.add(this.nok); this.p = [];
    this.iz = []; this.izG = new THREE.CylinderGeometry(.006, .006, 1, 5, 1, true).translate(0, .5, 0).rotateX(Math.PI / 2); this.izM = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 1), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false });
    this.dl = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: this.delik, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: .9 }), 260); g.yama(this.dl.material); this.dl.count = 0; this.dl.frustumCulled = false; this.dlN = 0; this.dl.receiveShadow = true; g.sahne.add(this.dl); this.kaynak = []; this.isikT = 0; this.kovG = new THREE.CylinderGeometry(.0045, .005, .022, 7); this.kov = [];
  }
  temizle() { this.p = []; this.kaynak = []; this.dl.count = 0; this.dlN = 0; for (const i of this.iz) i.m.removeFromParent(); this.iz = []; for (const k of this.kov) k.m.removeFromParent(); this.kov = []; }
  at(o) { if (this.p.length < NP) this.p.push({ t: 0, vx: 0, vy: 0, vz: 0, g: 0, s2: o.s, a: 1, d: Math.random() * 6.28, dv: (Math.random() - .5) * .8, ek: 0, sur: 0, ...o }); }
  tozRenk(s, l) { const c = [[.62, .59, .54], [.35, .35, .36], [.5, .38, .24], [.72, .62, .46], [.55, .48, .36], [.7, .8, .85]][s] || [.5, .5, .5], k = l || [.4, .4, .4]; return c.map((v, i) => v * (k[i] * 2.1 + .03)); }
  /** mermi çarpması */
  carpma(x, y, z, nx, ny, nz, s, uzak) {
    const l = this.g.isikAl(x + nx * .3, y + ny * .3, z + nz * .3), r = this.tozRenk(s, l); for (let i = 0; i < (uzak ? 2 : 4); i++) this.at({ x: x + nx * .04, y: y + ny * .04, z: z + nz * .04, vx: nx * (.6 + Math.random()) + (Math.random() - .5) * .8, vy: ny + Math.random() * .7, vz: nz * (.6 + Math.random()) + (Math.random() - .5) * .8, s: .04, s2: .26 + Math.random() * .2, o: .5 + Math.random() * .4, r, a: .55, sur: 2 });
    if (s === 1 || s === 0) for (let i = 0; i < (s ? 6 : 2); i++) this.at({ x, y, z, vx: nx * 3 + (Math.random() - .5) * 4, vy: ny * 3 + Math.random() * 3, vz: nz * 3 + (Math.random() - .5) * 4, g: 11, s: .013, s2: .003, o: .3, r: [5, 2.6, .8], ek: 1 });
    const m = new THREE.Matrix4(), n = V(nx, ny, nz); m.lookAt(n, V(0, 0, 0), Math.abs(ny) > .9 ? V(1, 0, 0) : V(0, 1, 0)); const k = s === 5 ? .13 : .06 + Math.random() * .025; m.scale(V(k, k, k)); m.setPosition(x + nx * .004, y + ny * .004, z + nz * .004); this.dl.setMatrixAt(this.dlN, m); this.dlN = (this.dlN + 1) % 260; this.dl.count = Math.max(this.dl.count, this.dlN || 260); this.dl.instanceMatrix.needsUpdate = true;
  }
  kan(x, y, z) { const l = this.g.isikAl(x, y, z); for (let i = 0; i < 6; i++) this.at({ x, y, z, vx: (Math.random() - .5) * 2, vy: Math.random() * 1.2, vz: (Math.random() - .5) * 2, g: 5, s: .03, s2: .13, o: .35, r: [.34 * (l[0] * 2 + .1), .02, .02], a: .75, sur: 2 }); }
  mermiIzi(a, b) { const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); if (L < 4) return; const m = new THREE.Mesh(this.izG, this.izM); d.divideScalar(L); m.lookAt(d); this.g.sahne.add(m); this.iz.push({ m, a: V(...a), d, L, t: 1.5 }); }
  namlu(x, y, z, guc = 1, el) { const L = this.g.parlama; L.position.set(x, y, z); L.color.set(0xffb060); this.isikG = 9 * guc; this.isikT = .05; if (!el) { this.at({ x, y, z, s: .16 * guc, s2: .24 * guc, o: .05, r: [6, 3.4, 1.2], ek: 1 }); this.at({ x, y, z, s: .06, s2: .4, o: .5, r: [.5, .5, .5].map((v, i) => v * (this.g.isikAl(x, y, z)[i] * 2)), a: .16, vy: .3 }); } }
  kovan(p, yon) { if (this.kov.length > 24) this.kov.shift().m.removeFromParent(); const m = new THREE.Mesh(this.kovG, this.kovM ??= this.g.duz(0xb58a3c, .3, .9)); m.position.copy(p); this.g.sahne.add(m); this.kov.push({ m, v: yon, t: 0, y: p.y - 1.55 }); }
  patlama(x, y, z, b = 1) {
    const L = this.g.parlama; L.position.set(x, y + .5, z); L.color.set(0xff9040); this.isikG = 90 * b; this.isikT = .22; const l = this.g.isikAl(x, y + 1, z), g = l.map(v => v * .5 + .02);
    for (let i = 0; i < 26 * b; i++) { const a = Math.random() * 6.28, e = Math.random() * 1.4, v = (2 + Math.random() * 5) * b; this.at({ x, y: y + .2, z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v, vz: Math.sin(a) * Math.cos(e) * v, sur: 4, s: .35 * b, s2: 1.1 * b, o: .22 + Math.random() * .2, r: [3.4, 1.3, .28], ek: 1 }); this.at({ x, y: y + .3, z, vx: Math.cos(a) * v * .55, vy: Math.random() * 2.4 + .4, vz: Math.sin(a) * v * .55, sur: 2.2, s: .4 * b, s2: (1.4 + Math.random()) * b, o: 1.4 + Math.random() * 1.4, r: g, a: .62 }); }
    for (let i = 0; i < 26; i++) this.at({ x, y: y + .1, z, vx: (Math.random() - .5) * 18, vy: Math.random() * 9, vz: (Math.random() - .5) * 18, g: 12, s: .022, s2: .006, o: .7, r: [5, 2.4, .7], ek: 1 });
  }
  flas(x, y, z) { const L = this.g.parlama; L.position.set(x, y + .3, z); L.color.set(0xffffff); this.isikG = 140; this.isikT = .16; this.at({ x, y, z, s: .4, s2: 1.8, o: .14, r: [12, 12, 12], ek: 1 }); for (let i = 0; i < 6; i++) this.at({ x, y, z, vx: Math.random() - .5, vy: Math.random(), vz: Math.random() - .5, s: .2, s2: .9, o: 1.2, r: [.5, .5, .5], a: .3 }); }
  sis(x, y, z, sure) { const l = this.g.isikAl(x, y + 1.5, z), r = l.map(v => Math.min(1.1, v * 1.7 + .05)); for (let i = 0; i < 85; i++) { const a = Math.random() * 6.28, u = Math.random() * 2 - .55, k = Math.cbrt(Math.random()) * 2.9, c = Math.sqrt(Math.max(0, 1 - u * u)), f = .82 + Math.random() * .25, hx = Math.cos(a) * c * k, hy = Math.max(-.7, Math.min(1.9, u * k * .8)), hz = Math.sin(a) * c * k, q = this.g.kati && !this.g.kati.acik(x, y + .4, z, x + hx, y + 1 + hy, z + hz) ? .35 : 1; this.at({ x, y: y + .3, z, hx: x + hx * q, hy: y + 1 + hy * q, hz: z + hz * q, s: .5, s2: 1.55, o: sure - Math.random() * 1.5, r: r.map(v => v * f), a: .8, kal: 1, dv: (Math.random() - .5) * .22 }); } }
  yangin(n, x, y, z, sure) { this.kaynak.push({ n, x, y, z, t: 0, o: sure, b: 0 }); }
  sondur(n) { this.kaynak = this.kaynak.filter(k => k.n !== n); }
  adim(dt) {
    const L = this.g.parlama; if (this.isikT > 0) { this.isikT -= dt; L.intensity = this.isikG * Math.max(0, Math.min(1, this.isikT * 22)); } else L.intensity = 0;
    for (const k of this.kaynak) { k.t += dt; k.b += dt * 170; const R = Math.min(3.1, .8 + k.t * 3); while (k.b > 1) { k.b--; const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * R; this.at({ x: k.x + Math.cos(a) * r, y: k.y + .05, z: k.z + Math.sin(a) * r, vy: 1.1 + Math.random() * 1.5, s: .42, s2: .05, o: .5 + Math.random() * .4, a: .55, r: [2.3, .62 + Math.random() * .5, .08], ek: 1 }); if (Math.random() < .09) this.at({ x: k.x + Math.cos(a) * r, y: k.y + .8, z: k.z + Math.sin(a) * r, vy: 1.3, s: .3, s2: 1, o: 1.5, r: [.06, .055, .05], a: .28 }); } if (this.isikT <= 0) { L.position.set(k.x, k.y + .8, k.z); L.color.set(0xff8030); L.intensity = 14 + Math.random() * 5; } } this.kaynak = this.kaynak.filter(k => k.t < k.o);
    let n = 0; const P = this.aP.array, R = this.aR.array, D = this.aD.array; let w = 0; for (const q of this.p) { q.t += dt; if (q.t >= q.o) continue; this.p[w++] = q; const u = q.t / q.o; if (q.kal) { const e = 1 - Math.exp(-q.t * 2.4); q.cx = q.x + (q.hx - q.x) * e; q.cy = q.y + (q.hy - q.y) * e; q.cz = q.z + (q.hz - q.z) * e; } else { const s = Math.exp(-q.sur * dt); q.vx *= s; q.vy = q.vy * s - q.g * dt; q.vz *= s; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.cx = q.x; q.cy = q.y; q.cz = q.z; } const i = n * 4, bs = q.kal ? 1 - Math.exp(-q.t * 2.2) : Math.sqrt(u); P[i] = q.cx; P[i + 1] = q.cy; P[i + 2] = q.cz; P[i + 3] = q.s + (q.s2 - q.s) * bs; R[i] = q.r[0]; R[i + 1] = q.r[1]; R[i + 2] = q.r[2]; R[i + 3] = q.a * (q.kal ? Math.min(1, q.t * 3, (q.o - q.t) / 2.5) : q.ek ? 1 - u * u : 1 - u); D[n * 2] = q.d + q.dv * q.t; D[n * 2 + 1] = q.ek; n++; } this.p.length = w; this.nok.geometry.instanceCount = n; this.aP.needsUpdate = this.aR.needsUpdate = this.aD.needsUpdate = true;
    for (const i of this.iz) { i.t += dt * 260; const u = Math.min(7, i.L - i.t); if (u <= .2) { i.m.removeFromParent(); i.bitti = 1; continue; } i.m.position.copy(i.a).addScaledVector(i.d, i.t); i.m.scale.set(1, 1, u); } this.iz = this.iz.filter(i => !i.bitti);
    for (const k of this.kov) { k.t += dt; if (k.m.position.y > k.y) { k.v.y -= 12 * dt; k.m.position.addScaledVector(k.v, dt); k.m.rotation.x += dt * 19; k.m.rotation.z += dt * 13; } if (k.t > 5) { k.m.removeFromParent(); k.bitti = 1; } } this.kov = this.kov.filter(k => !k.bitti);
  }
}
function pufDoku() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 46; i++) { const a = Math.random() * 6.28, r = Math.random() * 30, s = 18 + Math.random() * 18, g = x.createRadialGradient(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 0, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, s); g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } const t = new THREE.CanvasTexture(c); return t; }
function delikDoku() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 30); g.addColorStop(0, 'rgba(6,5,5,1)'); g.addColorStop(.26, 'rgba(12,11,10,.96)'); g.addColorStop(.4, 'rgba(60,56,50,.6)'); g.addColorStop(1, 'rgba(70,66,60,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); x.strokeStyle = 'rgba(20,18,16,.5)'; for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28; x.beginPath(); x.moveTo(32, 32); x.lineTo(32 + Math.cos(a) * 24, 32 + Math.sin(a) * 24); x.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
