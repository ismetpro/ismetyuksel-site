// Kor Obası: modelleri okur, tek malzemeyle (doku dizisi) çizer, birim hareketini ekran kartında yapar.
import * as T from 'three';
export const ortak = { uRenk: { value: null }, uYuzey: { value: null }, uSis: { value: null }, uZaman: { value: 0 }, uHarita: { value: 176 }, uSisVar: { value: 0 } };
const resim = async u => createImageBitmap(await (await fetch(u)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
async function dizi(u, srgb) {
  const b = await resim(u), w = b.width, n = b.height / w, c = new OffscreenCanvas(w, w), x = c.getContext('2d', { willReadFrequently: true }), d = new Uint8Array(w * w * 4 * n);
  for (let i = 0; i < n; i++) { x.drawImage(b, 0, -i * w); d.set(x.getImageData(0, 0, w, w).data, i * w * w * 4); }
  const t = new T.DataArrayTexture(d, w, w, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; b.close(); return t;
}
export async function dokular(kok) {
  const [a, b, y] = await Promise.all([dizi(kok + 'renk.webp', true), dizi(kok + 'yuzey.webp', false), resim(kok + 'yaprak.webp')]);
  ortak.uRenk.value = a; ortak.uYuzey.value = b; const t = new T.Texture(y); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export async function paket(u) {
  const b = await new Response((await fetch(u)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(b).getUint32(0, true), dz = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), kok = 4 + n, r = {};
  for (const ad in dz) {
    const o = kok + dz[ad][0], m = new DataView(b).getUint32(o, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, o + 4, m))); let p = o + 4 + m;
    const al = (C, k) => { const a = new C(b, p, k); p += a.byteLength; p += -(p - o) & 3; return a; }, on = (C, k, b) => { const a = al(C, k), f = new Float32Array(k); for (let i = 0; i < k; i++) f[i] = a[i] / b; return f; }, dort = k => { const a = al(Int8Array, k * 3), f = new Int8Array(k * 4); for (let i = 0; i < k; i++) { f[i * 4] = a[i * 3]; f[i * 4 + 1] = a[i * 3 + 1]; f[i * 4 + 2] = a[i * 3 + 2]; } return f; }, g = new T.BufferGeometry(), N = h.n;
    const kur = (g, N, I, kat) => { g.setAttribute('position', new T.BufferAttribute(on(Int16Array, N * 3, 2048), 3)); g.setAttribute('uv', new T.BufferAttribute(on(Uint16Array, N * 2, 1024), 2)); g.setAttribute('normal', new T.BufferAttribute(dort(N), 4, true)); g.setAttribute('aTon', new T.BufferAttribute(al(Uint8Array, N * 4), 4, true)); if (kat) g.setAttribute('aKat', new T.BufferAttribute(al(Uint8Array, N * 4), 4)); g.setIndex(new T.BufferAttribute(al(kat && h.u32 ? Uint32Array : Uint16Array, I), 1)); g.computeBoundingBox(); g.computeBoundingSphere(); };
    kur(g, N, h.i, true); let y = null; if (h.yn) { y = new T.BufferGeometry(); kur(y, h.yn, h.yn / 4 * 6, false); }
    r[ad] = { ad, g, y, pv: h.pv, yuk: g.boundingBox.max.y };
  }
  return r;
}
const VBAS = `
attribute vec4 aTon; attribute vec4 aKat; attribute vec3 iRenk; attribute vec4 iAnim; attribute vec2 iEk; uniform vec3 uPv[18]; uniform float uTur, uAt, uZaman;
varying vec2 vU; varying vec4 vTon; varying vec3 vRenk; varying vec3 vDunya; varying vec2 vEk; varying float vY; flat varying float vKat; varying float vTk;
vec3 dnX(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,p.y*c+p.z*s,-p.y*s+p.z*c);}
vec3 dnY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);}
void oynat(inout vec3 p,inout vec3 n){
  int b=int(aKat.y+.5); float w=aKat.z/255.;
  if(b==18){ float t=uZaman*3.2+instanceMatrix[3].x*.7+instanceMatrix[3].z*.5; p+=w*vec3(.10*sin(t+p.y*2.+p.z),.03*sin(t*1.3+p.x*3.),.16*sin(t*.9+p.x*2.5))*(uPv[7].y>0.?.45+.8*iAnim.x:1.); }
  float yu=iAnim.x, f=iAnim.y, s=iAnim.z, o=iAnim.w, ek=0.;
  float kk=smoothstep(0.,.32,s)*(1.-smoothstep(.36,.5,s)), vr=smoothstep(.36,.5,s)*(1.-smoothstep(.62,1.,s)), ni=smoothstep(0.,.12,s)*(1.-smoothstep(.85,1.,s));
  float ar=1.-uAt, a=0.;
  if(uTur>4.5){ if(b>=8&&b<=11){ a=-f; p=dnX(p-uPv[b],a)+uPv[b]; n=dnX(n,a); } else if(b==5) p.z+=-.7*kk+1.1*vr; else if(b==6){ a=1.75*smoothstep(.4,.52,s)*(1.-smoothstep(.7,1.,s)); p=dnX(p-uPv[6],a)+uPv[6]; n=dnX(n,a); }
    p.y+=.02*sin(f*3.)*yu; if(o>0.){ float d=smoothstep(0.,.45,o); p.y*=1.-.72*d; p.x*=1.+.25*d; p.y-=1.2*smoothstep(.75,1.,o); } return; }
  if(b==3||b==4){ float q=b==3?f:f+3.1416; a=-(.12+.95*max(0.,cos(q)))*yu*ar*w; p-=uPv[b]; p=dnX(p,a)+uPv[b]; n=dnX(n,a); w=1.; b-=2; }
  if(b==1||b==2){ float q=b==1?f:f+3.1416; a=(.62*sin(q)+.08)*yu*ar*w; p=dnX(p-uPv[b],a)+uPv[b]; n=dnX(n,a); }
  else if(b==5||b==6){
    float q=b==5?f+3.1416:f; a=(b==5?.5:.28)*sin(q)*yu*ar; vec3 kay=vec3(0.);
    if(uTur<.5||uTur>3.5){ if(b==6) a+=1.75*kk-.75*vr; else a+=(uTur>3.5?.9*kk-.4*vr:.25*kk); }
    else if(uTur<1.5){ if(b==6) kay=vec3(0.,.12*kk+.1*vr,-.3*kk+.62*vr); }
    else if(uTur<2.5){ a=b==5?mix(-.95+a*.4,0.,ni):mix(-.75,0.,ni); if(b==6) kay.z=-.16*kk; }
    else { if(b==6) a+=.35*kk-1.5*vr; else a+=.5*kk; }
    p=dnX(p-uPv[b],a*w)+uPv[b]+kay*w; n=dnX(n,a*w);
  } else if(b==7){ a=.05*sin(uZaman*.7+instanceMatrix[3].x*3.)*(1.-yu); p=dnY(p-uPv[7],a*4.)+uPv[7]; n=dnY(n,a*4.); }
  else if(b>=8&&b<=15){
    int k=b>=12?b-4:b; bool arka=k>=10; float q=f+((k==8||k==11)?0.:3.1416)+(arka?.5:0.);
    if(b>=12){ a=(arka?-.75:-1.15)*max(0.,cos(q))*yu*w; p=dnX(p-uPv[b],a)+uPv[b]; n=dnX(n,a); w=1.; }
    a=.55*sin(q)*yu*w; p=dnX(p-uPv[k],a)+uPv[k]; n=dnX(n,a);
  } else if(b==16){ a=(-.1*sin(f*2.)*yu-.06*sin(uZaman*.8+instanceMatrix[3].z)*(1.-yu)-.12*yu)*w; p=dnX(p-uPv[16],a)+uPv[16]; n=dnX(n,a); }
  else if(b==17){ a=-(.35*yu+.12*sin(uZaman*1.7+instanceMatrix[3].x))*w; p=dnX(p-uPv[17],a)+uPv[17]; n=dnX(n,a); }
  if((b<=7&&b!=1&&b!=2)||(b==18&&uPv[7].y>0.)){ float g=smoothstep(.8,1.3,p.y-uAt*.55); a=.13*sin(f)*yu*ar*g; p=dnY(p,a); n=dnY(n,a); if(uTur<.5||uTur>2.5){ a=(.5*kk-.45*vr)*g; p=dnY(p,-a); n=dnY(n,-a);} a=-(.09*yu*ar+.22*vr+.02*sin(uZaman*1.8+instanceMatrix[3].x))*g; vec3 m=vec3(0.,.95+uAt*.55,0.); p=dnX(p-m,a)+m; n=dnX(n,a); }
  float zp=yu*(uAt>.5?.07*sin(f*2.):.045*abs(cos(f))); if(b<8||b>=16) p.y+=zp;
  if(o>0.){ float d=smoothstep(0.,.45,o); a=1.5*d*d; float c=cos(a),q=sin(a); p=vec3(p.x*c+p.y*q,-p.x*q+p.y*c+.28*d,p.z); n=vec3(n.x*c+n.y*q,-n.x*q+n.y*c,n.z); p.y-=.9*smoothstep(.75,1.,o); }
}
`;
const FBAS = `
uniform highp sampler2DArray uRenk, uYuzey; uniform sampler2D uSis; uniform float uZaman, uHarita, uSisVar;
varying vec2 vU; varying vec4 vTon; varying vec3 vRenk; varying vec3 vDunya; varying vec2 vEk; varying float vY; flat varying float vKat; varying float vTk; vec3 gYz; vec3 gKor; float gMet;
`;
export const SIS = `if(uSisVar>.5){ float gs=texture2D(uSis,vDunya.xz/uHarita).r; gl_FragColor.rgb*=mix(.0,1.,smoothstep(.0,.95,gs)); }`;
const KIRP = `if(vEk.x<1.&&vY>vEk.x) discard; if(vEk.y>0.&&mod(gl_FragCoord.x+gl_FragCoord.y,3.)<1.) discard;`;
export function malzeme(model, golge) {
  const m = golge ? new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }) : new T.MeshStandardMaterial({ roughness: 1, metalness: 1, envMapIntensity: 1 });
  const pv = Array.from({ length: 18 }, (_, i) => new T.Vector3(...(model?.pv?.[i] || [0, 0, 0]))), u = { uPv: { value: pv }, uTur: { value: model?.pv?.a ?? 0 }, uAt: { value: model?.pv?.at ?? 0 }, ...ortak }, canli = model?.pv?.a !== undefined;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = VBAS + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position; ${golge ? 'vec3 objectNormal=normal; oynat(transformed,objectNormal);' : 'transformed=gP;'} vY=position.y; vEk=iEk; vU=uv; vTon=aTon; vKat=aKat.x; vTk=aKat.w/255.; vRenk=iRenk; vDunya=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`);
    if (!golge) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal; vec3 gP=position; oynat(gP,objectNormal);');
    s.fragmentShader = FBAS + s.fragmentShader;
    if (golge) { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', KIRP); return; }
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `${KIRP}
      vec3 uk=vec3(vU.x,-vU.y,vKat+.1); vec3 c0=texture(uRenk,uk).rgb; gYz=texture(uYuzey,uk).rgb; vec3 tn=pow(vTon.rgb*2.008,vec3(2.2)); int k=int(vKat+.5);
      vec3 tkr=vRenk*tn*(.35+dot(c0,vec3(.45,.5,.2))*1.05); c0=mix(c0*tn,tkr,vTk); c0*=mix(.6,1.,vTon.a); gMet=(k==10||k==11||k==27||k==28)?.92:k==22?.8:k==21?1.-smoothstep(.45,.75,gYz.b):0.;
      gKor=k==24?c0*c0*4.2*(.75+.25*sin(uZaman*5.+vDunya.x*3.+vDunya.y*4.)):vec3(0.); if(vEk.y>0.) c0=mix(c0,vEk.y<1.5?vec3(.25,.9,.35):vec3(1.,.15,.08),.6); diffuseColor.rgb=c0;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gYz.b,.2,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gMet;')
      .replace('#include <normal_fragment_maps>', `{ vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 s0=dFdx(vU),s1=dFdy(vU); vec3 a1=cross(q1,normal),a0=cross(normal,q0); vec3 t=a1*s0.x+a0*s1.x,b=a1*s0.y+a0*s1.y; float d=max(dot(t,t),dot(b,b)); float sc=d==0.?0.:inversesqrt(d); vec3 nn=vec3(gYz.xy*2.-1.,0.); nn.z=sqrt(max(.05,1.-dot(nn.xy,nn.xy))); normal=normalize(t*sc*nn.x+b*sc*nn.y+normal*nn.z); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gKor;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=vTon.a; reflectedLight.indirectSpecular*=vTon.a*vTon.a;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + SIS);
  };
  m.customProgramCacheKey = () => golge ? 'kg' : 'km'; return m;
}
export function yaprakMal(doku, golge) {
  const m = golge ? new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: doku, alphaTest: .4, side: T.DoubleSide }) : new T.MeshStandardMaterial({ map: doku, alphaTest: .4, side: T.DoubleSide, roughness: .85, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, ortak); s.vertexShader = `attribute vec4 aTon; attribute vec4 iAnim; uniform float uZaman; varying vec4 vTon; varying vec3 vDunya;
` + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position; float t=uZaman*1.4+instanceMatrix[3].x*.31+instanceMatrix[3].z*.23; float h=max(0.,position.y)*.018; transformed.x+=h*(sin(t)+.5*sin(t*2.7+position.z*2.)); transformed.z+=h*.7*cos(t*1.2+position.x*2.); vTon=aTon; vDunya=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`);
    if (golge) return; s.fragmentShader = `uniform sampler2D uSis; uniform float uHarita,uSisVar; varying vec4 vTon; varying vec3 vDunya;
` + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb*=pow(vTon.rgb*2.008,vec3(2.2));').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal=normalize(vNormal);').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + SIS);
  };
  m.customProgramCacheKey = () => golge ? 'yg' : 'ym'; return m;
}
// Aynı modelin bütün kopyaları tek çizimde
export class Toplu {
  constructor(sahne, model, doku, kap = 32, golge = true) { Object.assign(this, { sahne, model, doku, golge }); this.kur(kap); }
  kur(kap) {
    this.sil(); this.kap = kap; this.m = [];
    const ek = (g0, mal, der) => { const g = new T.BufferGeometry(); g.index = g0.index; for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); g.boundingSphere = g0.boundingSphere; g.setAttribute('iRenk', this.iRenk); g.setAttribute('iAnim', this.iAnim); g.setAttribute('iEk', this.iEk); const im = new T.InstancedMesh(g, mal, kap); im.instanceMatrix = this.mat; im.customDepthMaterial = der; im.frustumCulled = false; im.castShadow = im.receiveShadow = this.golge; im.count = 0; this.sahne.add(im); this.m.push(im); };
    const at = n => { const a = new T.InstancedBufferAttribute(new Float32Array(kap * n), n); a.setUsage(T.DynamicDrawUsage); return a; };
    this.iRenk = at(3); this.iAnim = at(4); this.iEk = at(2); this.mat = at(16); this.mal ??= [malzeme(this.model), malzeme(this.model, true), this.model.y && yaprakMal(this.doku), this.model.y && yaprakMal(this.doku, true)];
    ek(this.model.g, this.mal[0], this.mal[1]); if (this.model.y) ek(this.model.y, this.mal[2], this.mal[3]);
  }
  sil() { for (const m of this.m || []) { this.sahne.remove(m); m.geometry.dispose(); m.dispose(); } }
  basla() { this.n = 0; }
  // x,y,z, yön, ölçek, renk[3], anim, inşa, hayalet
  ekle(x, y, z, a, o, r, yu = 0, f = 0, s = 0, ol = 0, ins = 1e3, hy = 0) {
    if (this.n >= this.kap) { const e = [this.mat, this.iRenk, this.iAnim, this.iEk], n = this.n; this.kur(this.kap * 2);[this.mat, this.iRenk, this.iAnim, this.iEk].forEach((b, i) => b.array.set(e[i].array)); this.n = n; }
    const i = this.n++, m = this.mat.array, k = i * 16, oy = o.length ? o[1] : o; if (o.length) o = o[0]; const c = Math.cos(a) * o, q = Math.sin(a) * o;
    m[k] = c; m[k + 1] = 0; m[k + 2] = -q; m[k + 3] = 0; m[k + 4] = 0; m[k + 5] = oy; m[k + 6] = 0; m[k + 7] = 0; m[k + 8] = q; m[k + 9] = 0; m[k + 10] = c; m[k + 11] = 0; m[k + 12] = x; m[k + 13] = y; m[k + 14] = z; m[k + 15] = 1;
    this.iRenk.array.set(r, i * 3); const an = this.iAnim.array; an[i * 4] = yu; an[i * 4 + 1] = f; an[i * 4 + 2] = s; an[i * 4 + 3] = ol; this.iEk.array[i * 2] = ins; this.iEk.array[i * 2 + 1] = hy;
  }
  ekleMat(m4, r) { this.ekle(0, 0, 0, 0, 1, r); m4.toArray(this.mat.array, (this.n - 1) * 16); }
  bitir() { for (const m of this.m) m.count = this.n; for (const a of [this.mat, this.iRenk, this.iAnim, this.iEk]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } }
}
// Gökyüzü ışığı: yumuşak, sıcak güneşli
export function isik(cizer, sahne, golgeBoy = 2048) {
  const s = new T.Scene(), g = new T.Mesh(new T.SphereGeometry(50, 32, 16), new T.ShaderMaterial({ side: T.BackSide, vertexShader: 'varying vec3 v; void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 v; void main(){vec3 d=normalize(v);vec3 c=mix(vec3(.75,.80,.85),vec3(.20,.38,.72),smoothstep(0.,.8,d.y));c=mix(c,vec3(.20,.17,.11),smoothstep(.02,-.12,d.y));float g=max(0.,dot(d,normalize(vec3(-.55,.62,.42))));c+=vec3(1.,.8,.5)*(pow(g,6.)*.5+pow(g,60.)*4.);gl_FragColor=vec4(c,1.);}' }));
  s.add(g); const p = new T.PMREMGenerator(cizer); sahne.environment = p.fromScene(s, .02).texture; sahne.environmentIntensity = 1.05; p.dispose();
  const gun = new T.DirectionalLight(0xffe2b8, 3.3); gun.position.set(-55, 62, 42); gun.castShadow = golgeBoy > 0; if (golgeBoy) gun.shadow.mapSize.set(golgeBoy, golgeBoy); gun.shadow.bias = -.0006; gun.shadow.normalBias = .04; sahne.add(gun, gun.target); return gun;
}
