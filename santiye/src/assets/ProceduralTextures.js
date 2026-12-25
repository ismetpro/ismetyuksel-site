/**
 * ProceduralTextures.js
 * ---------------------------------------------------------------------------
 * Tüm oyun dokularını <canvas> üzerinde üreten PBR doku ve materyal kütüphanesi.
 * Harici dosya kullanılmaz; tek bağımlılık `three`.
 *
 * TEMEL KURALLAR
 *  - Her doku seti iki canvas'tan oluşur:
 *      map    : sRGB renk
 *      packed : R = yükseklik (bumpMap), G = pürüzlülük (roughnessMap), B = metallik (metalnessMap)
 *    Three.js bu üç haritayı zaten sırasıyla R, G ve B kanallarından okur; tek
 *    doku paylaşmak GPU belleğini üçte bire indirir.
 *  - Bütün dokular dikişsiz tekrarlanır (tek istisna: `wood_end`, kesit merkezli).
 *  - UV'ler METRE cinsindendir. Her setin `tileMeters` değeri, dokunun gerçek
 *    dünyada kaç metrede bir tekrarlandığını söyler. Geometriler `applyBoxUV()`
 *    ile kaplanır; kesilen yeni yüzeyler de aynı fonksiyonla kaplanmalıdır.
 *  - Üretim deterministiktir: aynı ad her istemcide aynı pikselleri verir.
 *  - Dokular ilk istendiğinde üretilir ve önbelleğe alınır. Oyun içinde takılma
 *    yaşamamak için yükleme ekranında `await preloadTextures()` çağırın.
 *  - `getMaterial()` PAYLAŞILAN materyal döndürür; üzerinde değişiklik yapmayın ve
 *    dispose etmeyin. Nesneye özel materyal için
 *    `createDebrisMaterial()` ve `createWetDryMaterial()` kullanın.
 */

import * as THREE from 'three';

/* ========================================================================== */
/* 1. DETERMİNİSTİK RASTGELELİK VE MATEMATİK                                   */
/* ========================================================================== */

/** Tohumlu rastgele sayı üreteci (mulberry32). 0 <= x < 1 döndürür. */
export function createRandom(seed = 1) {
  let state = (Math.floor(seed) ^ 0x9e3779b9) >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (v) => v - Math.floor(v);
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/* ========================================================================== */
/* 2. DİKİŞSİZ GÜRÜLTÜ ALANLARI                                                */
/* ========================================================================== */

/**
 * Dikişsiz fraktal değer gürültüsü; 0..1 aralığına normalize edilir.
 * periodX ve periodY farklı verilirse yönlü (ahşap damarı, fırça izi) desen çıkar.
 */
function fbmField(size, periodX, periodY, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  const random = createRandom(seed);
  let amplitude = 1;
  let px = periodX;
  let py = periodY;

  for (let octave = 0; octave < octaves; octave++) {
    if (px > size || py > size) break;
    const lattice = new Float32Array(px * py);
    for (let i = 0; i < lattice.length; i++) lattice[i] = random();

    const ix0 = new Int32Array(size);
    const ix1 = new Int32Array(size);
    const fx = new Float32Array(size);
    for (let x = 0; x < size; x++) {
      const u = (x / size) * px;
      const i = Math.floor(u);
      const f = u - i;
      ix0[x] = i % px;
      ix1[x] = (i + 1) % px;
      fx[x] = f * f * (3 - 2 * f);
    }

    for (let y = 0; y < size; y++) {
      const v = (y / size) * py;
      const j = Math.floor(v);
      const f = v - j;
      const fy = f * f * (3 - 2 * f);
      const row0 = (j % py) * px;
      const row1 = ((j + 1) % py) * px;
      const offset = y * size;
      for (let x = 0; x < size; x++) {
        const a = lattice[row0 + ix0[x]];
        const b = lattice[row0 + ix1[x]];
        const c = lattice[row1 + ix0[x]];
        const d = lattice[row1 + ix1[x]];
        const top = a + (b - a) * fx[x];
        const bottom = c + (d - c) * fx[x];
        out[offset + x] += (top + (bottom - top) * fy) * amplitude;
      }
    }
    amplitude *= gain;
    px *= 2;
    py *= 2;
  }

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < out.length; i++) {
    if (out[i] < min) min = out[i];
    if (out[i] > max) max = out[i];
  }
  const inv = max > min ? 1 / (max - min) : 1;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - min) * inv;
  return out;
}

/**
 * Dikişsiz hücresel gürültü.
 *  f1   : en yakın noktaya uzaklık (hücre birimi)
 *  f2   : ikinci en yakın noktaya uzaklık
 *  cell : en yakın noktanın 0..1 rastgele kimliği
 */
function cellField(size, cellsX, cellsY, seed, jitter = 1) {
  const random = createRandom(seed);
  const count = cellsX * cellsY;
  const pointX = new Float32Array(count);
  const pointY = new Float32Array(count);
  const ids = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pointX[i] = 0.5 + (random() - 0.5) * jitter;
    pointY[i] = 0.5 + (random() - 0.5) * jitter;
    ids[i] = random();
  }

  const f1 = new Float32Array(size * size);
  const f2 = new Float32Array(size * size);
  const cell = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = (y / size) * cellsY;
    const cy = Math.floor(v);
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cellsX;
      const cx = Math.floor(u);
      let best = Infinity;
      let second = Infinity;
      let bestId = 0;
      for (let oy = -1; oy <= 1; oy++) {
        const gy = cy + oy;
        const wy = ((gy % cellsY) + cellsY) % cellsY;
        for (let ox = -1; ox <= 1; ox++) {
          const gx = cx + ox;
          const wx = ((gx % cellsX) + cellsX) % cellsX;
          const index = wy * cellsX + wx;
          const dx = gx + pointX[index] - u;
          const dy = gy + pointY[index] - v;
          const distance = dx * dx + dy * dy;
          if (distance < best) {
            second = best;
            best = distance;
            bestId = ids[index];
          } else if (distance < second) {
            second = distance;
          }
        }
      }
      const i = y * size + x;
      f1[i] = Math.sqrt(best);
      f2[i] = Math.sqrt(second);
      cell[i] = bestId;
    }
  }
  return { f1, f2, cell };
}

/* ========================================================================== */
/* 3. CANVAS ALTYAPISI                                                         */
/* ========================================================================== */

function createCanvas(size) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size, size);
  throw new Error('ProceduralTextures: canvas desteği olmayan bir ortamda çalıştırıldı.');
}

/**
 * Bir doku setini piksel piksel üretir. `shade(i, x, y, p)` geri çağrısı `p`
 * nesnesini doldurur: r,g,b (0..255), h (yükseklik), rough, metal (0..1).
 * `decorate(ctx, size)` verilirse renk canvas'ına 2D API ile çizim eklenir.
 */
function paintSet(size, shade, decorate) {
  const colorCanvas = createCanvas(size);
  const packedCanvas = createCanvas(size);
  const colorCtx = colorCanvas.getContext('2d');
  const packedCtx = packedCanvas.getContext('2d');
  const colorImage = colorCtx.createImageData(size, size);
  const packedImage = packedCtx.createImageData(size, size);
  const color = colorImage.data;
  const packed = packedImage.data;
  const p = { r: 0, g: 0, b: 0, h: 0.5, rough: 0.8, metal: 0 };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const o = i * 4;
      p.metal = 0;
      shade(i, x, y, p);
      color[o] = p.r;
      color[o + 1] = p.g;
      color[o + 2] = p.b;
      color[o + 3] = 255;
      packed[o] = clamp01(p.h) * 255;
      packed[o + 1] = clamp01(p.rough) * 255;
      packed[o + 2] = clamp01(p.metal) * 255;
      packed[o + 3] = 255;
    }
  }
  colorCtx.putImageData(colorImage, 0, 0);
  packedCtx.putImageData(packedImage, 0, 0);
  if (decorate) decorate(colorCtx, size);
  return { colorCanvas, packedCanvas };
}

/** Kenardan taşan çizgileri karşı kenarda tekrar çizerek dikişsizliği korur. */
function strokeWrapped(ctx, size, x0, y0, x1, y1) {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const dx = ox * size;
      const dy = oy * size;
      if (maxX + dx < -4 || minX + dx > size + 4) continue;
      if (maxY + dy < -4 || minY + dy > size + 4) continue;
      ctx.beginPath();
      ctx.moveTo(x0 + dx, y0 + dy);
      ctx.lineTo(x1 + dx, y1 + dy);
      ctx.stroke();
    }
  }
}

/* ========================================================================== */
/* 4. DOKU TARİFLERİ                                                           */
/* ========================================================================== */

/** Tel kesim izli, gözenekli pişmiş kil: tek bir tuğlanın yüzeyi. */
function recipeBrick(size) {
  const tone = fbmField(size, 3, 3, 5, 101);
  const grain = fbmField(size, 64, 64, 3, 102, 0.7);
  const drag = fbmField(size, 2, 96, 2, 103, 0.6);
  const burn = fbmField(size, 4, 3, 4, 104);
  const pits = cellField(size, 34, 34, 105);
  return paintSet(size, (i, x, y, p) => {
    // Gözenek boyu hücreye göre değişir, kenarı tel kesim yönünde bozulur.
    const pitRadius = 0.05 + Math.max(0, pits.cell[i] - 0.7) * 0.75;
    const pitDistance = pits.f1[i] + (drag[i] - 0.5) * 0.16 + (grain[i] - 0.5) * 0.12;
    const pit = pits.cell[i] > 0.7 ? 1 - smoothstep(pitRadius * 0.4, pitRadius, pitDistance) : 0;
    const sand = pits.cell[i] < 0.12 ? 1 - smoothstep(0.05, 0.16, pits.f1[i]) : 0;
    const scorch = smoothstep(0.62, 0.92, burn[i]) * 0.45;
    const shadeFactor = 0.8 + tone[i] * 0.28 + (grain[i] - 0.5) * 0.2 + (drag[i] - 0.5) * 0.14;
    const dark = (1 - scorch) * (1 - pit * 0.34);
    p.r = 182 * shadeFactor * dark + sand * 40;
    p.g = 84 * shadeFactor * dark + sand * 48;
    p.b = 56 * shadeFactor * dark + sand * 44;
    p.h = 0.55 + (drag[i] - 0.5) * 0.3 + (grain[i] - 0.5) * 0.25 - pit * 0.5 + sand * 0.15;
    p.rough = 0.86 + (grain[i] - 0.5) * 0.18 + pit * 0.08;
  });
}

/** Kırılan tuğlanın taze, taneli iç yüzeyi. */
function recipeBrickCore(size) {
  const tone = fbmField(size, 5, 5, 5, 111, 0.6);
  const grain = fbmField(size, 48, 48, 3, 112, 0.75);
  const chips = cellField(size, 22, 22, 113);
  return paintSet(size, (i, x, y, p) => {
    const facet = chips.cell[i];
    const edge = smoothstep(0.0, 0.16, chips.f2[i] - chips.f1[i]);
    const grit = facet > 0.88 ? 1 - smoothstep(0.15, 0.35, chips.f1[i]) : 0;
    const k = 0.76 + tone[i] * 0.22 + facet * 0.14 + (grain[i] - 0.5) * 0.24;
    p.r = lerp(205 * k, 226, grit * 0.55);
    p.g = lerp(103 * k, 186, grit * 0.55);
    p.b = lerp(66 * k, 152, grit * 0.55);
    p.h = 0.25 + facet * 0.35 + (grain[i] - 0.5) * 0.35 + edge * 0.15 + tone[i] * 0.15;
    p.rough = 0.93 + (grain[i] - 0.5) * 0.1;
  });
}

/** Örülmüş tuğla duvar (komşu evler ve bahçe duvarları). 4 x 8 sıra, şaşırtmalı. */
function recipeBrickWall(size) {
  const tone = fbmField(size, 8, 8, 5, 121);
  const grain = fbmField(size, 96, 96, 2, 122, 0.7);
  const wobble = fbmField(size, 10, 10, 3, 123);
  const columns = 4;
  const rows = 8;
  const random = createRandom(124);
  const tint = new Float32Array(columns * rows);
  for (let i = 0; i < tint.length; i++) tint[i] = random();
  return paintSet(size, (i, x, y, p) => {
    const v = (y / size) * rows;
    const row = Math.floor(v) % rows;
    const u = (x / size) * columns + (row % 2) * 0.5;
    const column = Math.floor(u) % columns;
    const fu = fract(u);
    const fv = fract(v);
    const w = (wobble[i] - 0.5) * 0.02;
    const edgeX = Math.min(fu, 1 - fu) * 2;
    const edgeY = Math.min(fv, 1 - fv);
    const face = smoothstep(0.045, 0.1, Math.min(edgeX * 0.5 + w, edgeY + w));
    const id = tint[row * columns + column];
    const k = 0.7 + id * 0.32 + tone[i] * 0.2 + (grain[i] - 0.5) * 0.22;
    const m = 0.85 + tone[i] * 0.18 + (grain[i] - 0.5) * 0.24;
    p.r = lerp(176 * m, 174 * k, face);
    p.g = lerp(170 * m, (78 + id * 14) * k, face);
    p.b = lerp(158 * m, 54 * k, face);
    p.h = lerp(0.18, 0.74, face) + (grain[i] - 0.5) * 0.22;
    p.rough = lerp(0.95, 0.84, face) + (grain[i] - 0.5) * 0.08;
  });
}

/** Kum taneli çimento harcı. */
function recipeMortar(size) {
  const tone = fbmField(size, 4, 4, 5, 131);
  const grain = fbmField(size, 80, 80, 2, 132, 0.8);
  const sand = cellField(size, 56, 56, 133);
  return paintSet(size, (i, x, y, p) => {
    const grainMask = 1 - smoothstep(0.12, 0.42, sand.f1[i]);
    const id = sand.cell[i];
    const bright = id > 0.8 ? grainMask * 26 : id < 0.18 ? -grainMask * 34 : 0;
    const k = 0.86 + tone[i] * 0.2 + (grain[i] - 0.5) * 0.18;
    p.r = 171 * k + bright;
    p.g = 166 * k + bright;
    p.b = 154 * k + bright;
    p.h = 0.36 + grainMask * 0.3 * (0.4 + id * 0.6) + (grain[i] - 0.5) * 0.25 + tone[i] * 0.16;
    p.rough = 0.92 + (grain[i] - 0.5) * 0.12;
  });
}

/** Gaz beton dış yüzeyi: tel kesim izi ve sığ gözenekler. */
function recipeAacPores(size) {
  const tone = fbmField(size, 3, 3, 4, 141);
  const powder = fbmField(size, 72, 72, 2, 142, 0.7);
  const saw = fbmField(size, 3, 128, 2, 143, 0.6);
  const small = cellField(size, 60, 60, 144);
  const large = cellField(size, 24, 24, 145);
  return paintSet(size, (i, x, y, p) => {
    const rs = 0.1 + small.cell[i] * 0.24;
    const a = small.cell[i] > 0.35 ? 1 - smoothstep(rs * 0.6, rs, small.f1[i]) : 0;
    const rl = 0.08 + large.cell[i] * 0.16;
    const b = large.cell[i] > 0.55 ? 1 - smoothstep(rl * 0.7, rl, large.f1[i]) : 0;
    const pore = Math.max(a * 0.75, b);
    const k = 0.95 + tone[i] * 0.07 + (powder[i] - 0.5) * 0.05 + (saw[i] - 0.5) * 0.05;
    const shade = k * (1 - pore * 0.27);
    p.r = 232 * shade;
    p.g = 231 * shade;
    p.b = 224 * shade;
    p.h = 0.78 + (saw[i] - 0.5) * 0.18 + (powder[i] - 0.5) * 0.08 - pore * 0.55;
    p.rough = 0.95 - pore * 0.05;
  });
}

/** Gaz beton kesit yüzeyi: açılmış iri hava kabarcıkları. */
function recipeAacCut(size) {
  const tone = fbmField(size, 4, 4, 4, 151);
  const powder = fbmField(size, 64, 64, 3, 152, 0.75);
  const small = cellField(size, 52, 52, 153);
  const mid = cellField(size, 30, 30, 154);
  const large = cellField(size, 15, 15, 155);
  return paintSet(size, (i, x, y, p) => {
    const rs = 0.2 + small.cell[i] * 0.22;
    const a = 1 - smoothstep(rs * 0.55, rs, small.f1[i]);
    const rm = 0.16 + mid.cell[i] * 0.26;
    const b = mid.cell[i] > 0.25 ? 1 - smoothstep(rm * 0.65, rm, mid.f1[i]) : 0;
    const rl = 0.12 + large.cell[i] * 0.2;
    const c = large.cell[i] > 0.6 ? 1 - smoothstep(rl * 0.75, rl, large.f1[i]) : 0;
    const pore = Math.max(a * 0.55, b * 0.85, c);
    const k = (0.93 + tone[i] * 0.09 + (powder[i] - 0.5) * 0.12) * (1 - pore * 0.36);
    p.r = 226 * k;
    p.g = 224 * k;
    p.b = 215 * k;
    p.h = 0.85 + (powder[i] - 0.5) * 0.24 - pore * 0.75;
    p.rough = 0.97;
  });
}

/** Cam elyaf şilte kaplı dış cephe levhası yüzeyi. */
function recipeBordexFiberglass(size) {
  const tone = fbmField(size, 3, 3, 4, 161);
  const mat = fbmField(size, 128, 128, 2, 162, 0.8);
  const fibreA = fbmField(size, 12, 160, 2, 163, 0.6);
  const fibreB = fbmField(size, 160, 12, 2, 164, 0.6);
  return paintSet(
    size,
    (i, x, y, p) => {
      const fibres = Math.max(smoothstep(0.6, 0.86, fibreA[i]), smoothstep(0.6, 0.86, fibreB[i]));
      const k = 0.92 + tone[i] * 0.08 + (mat[i] - 0.5) * 0.1 + fibres * 0.06;
      p.r = 226 * k;
      p.g = 186 * k;
      p.b = 74 * k + fibres * 16;
      p.h = 0.42 + fibres * 0.3 + (mat[i] - 0.5) * 0.32;
      p.rough = 0.86 - fibres * 0.12 + (mat[i] - 0.5) * 0.1;
    },
    (ctx) => {
      const random = createRandom(165);
      ctx.lineCap = 'round';
      for (let n = 0; n < 1500; n++) {
        const x = random() * size;
        const y = random() * size;
        const angle = random() * Math.PI * 2;
        const length = size * (0.008 + random() * 0.026);
        const light = random() > 0.42;
        ctx.strokeStyle = light ? 'rgba(255,238,176,0.30)' : 'rgba(128,92,22,0.20)';
        ctx.lineWidth = 0.6 + random() * 0.7;
        strokeWrapped(ctx, size, x, y, x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      }
      ctx.fillStyle = 'rgba(62,48,22,0.62)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Panelin orta ekseni u = 0'dır; yazı iki kenara birden çizilir ki ortalansın.
      for (const x of [0, size]) {
        ctx.font = `700 ${Math.round(size * 0.034)}px Arial, Helvetica, sans-serif`;
        ctx.fillText('DIŞ CEPHE LEVHASI', x, size * 0.27);
        ctx.font = `600 ${Math.round(size * 0.02)}px Arial, Helvetica, sans-serif`;
        ctx.fillText('12,5 mm   CAM ELYAF TAKVİYELİ', x, size * 0.305);
      }
    }
  );
}

/** Bordex kesiti: beyaz alçı çekirdek, kopuk cam elyaf uçları, mikro kabarcık. */
function recipeBordexCut(size) {
  const tone = fbmField(size, 4, 4, 4, 171);
  const powder = fbmField(size, 72, 72, 3, 172, 0.75);
  const bubbles = cellField(size, 48, 48, 173);
  return paintSet(
    size,
    (i, x, y, p) => {
      const radius = 0.08 + bubbles.cell[i] * 0.14;
      const hole = bubbles.cell[i] > 0.5 ? 1 - smoothstep(radius * 0.6, radius, bubbles.f1[i]) : 0;
      const k = (0.91 + tone[i] * 0.08 + (powder[i] - 0.5) * 0.14) * (1 - hole * 0.28);
      p.r = 236 * k;
      p.g = 232 * k;
      p.b = 220 * k;
      p.h = 0.6 + (powder[i] - 0.5) * 0.5 - hole * 0.4;
      p.rough = 0.95;
    },
    (ctx) => {
      const random = createRandom(174);
      for (let n = 0; n < 620; n++) {
        const x = random() * size;
        const y = random() * size;
        const angle = random() * Math.PI * 2;
        const length = size * (0.006 + random() * 0.018);
        ctx.strokeStyle = random() > 0.5 ? 'rgba(196,164,84,0.55)' : 'rgba(150,146,134,0.45)';
        ctx.lineWidth = 0.8 + random() * 0.8;
        strokeWrapped(ctx, size, x, y, x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      }
    }
  );
}

/** U ekseni boyunca akan çam kerestesi damarı, budaklı. */
function recipeWoodGrain(size) {
  const warp = fbmField(size, 2, 5, 4, 181);
  const fibre = fbmField(size, 5, 170, 2, 182, 0.7);
  const tone = fbmField(size, 2, 3, 4, 183);
  const pore = fbmField(size, 12, 200, 1, 184);
  const knots = [
    { x: 0.23, y: 0.31, r: 0.03 },
    { x: 0.71, y: 0.74, r: 0.024 },
    { x: 0.87, y: 0.14, r: 0.014 },
  ];
  const wrapDelta = (d) => d - Math.round(d);
  return paintSet(size, (i, x, y, p) => {
    const u = x / size;
    const v = y / size;
    let bend = 0;
    let knot = 0;
    let knotRing = 0;
    for (let k = 0; k < knots.length; k++) {
      const dx = wrapDelta(u - knots[k].x) * 0.55;
      const dy = wrapDelta(v - knots[k].y);
      const d = Math.sqrt(dx * dx + dy * dy);
      const influence = Math.exp(-(d * d) / (knots[k].r * knots[k].r * 9));
      bend += Math.sign(dy || 1) * influence * knots[k].r * 1.6;
      const core = 1 - smoothstep(knots[k].r * 0.75, knots[k].r, d);
      if (core > knot) {
        knot = core;
        knotRing = 0.5 + 0.5 * Math.sin((d / knots[k].r) * 15);
      }
    }
    // 14 tam çevrim: v ekseninde dikişsiz.
    const phase = (v - bend) * 14 + (warp[i] - 0.5) * 2.6;
    const ring = fract(phase);
    const late = smoothstep(0.45, 0.93, ring) * (1 - smoothstep(0.93, 1, ring));
    const poreDark = smoothstep(0.78, 0.95, pore[i]) * 0.1;
    const k = 0.92 + tone[i] * 0.12 + (fibre[i] - 0.5) * 0.16 - late * 0.24 - poreDark;
    p.r = lerp(219 * k, 118 + knotRing * 26, knot);
    p.g = lerp(170 * (k - late * 0.05), 70 + knotRing * 18, knot);
    p.b = lerp(108 * (k - late * 0.08), 38 + knotRing * 10, knot);
    p.h = 0.5 + late * 0.2 + (fibre[i] - 0.5) * 0.42 - poreDark * 1.6 + knot * 0.12;
    p.rough = 0.76 + (fibre[i] - 0.5) * 0.18 - late * 0.06 - knot * 0.12;
  });
}

/** Kerestenin baş kesiti: yıllık halkalar ve kuruma çatlakları (merkez 0.5, 0.5). */
function recipeWoodEnd(size) {
  const warp = fbmField(size, 4, 4, 4, 191);
  const grain = fbmField(size, 96, 96, 2, 192, 0.7);
  const cracks = [0.35, 1.9, 3.3, 5.1];
  return paintSet(size, (i, x, y, p) => {
    const dx = x / size - 0.42;
    const dy = y / size - 0.4;
    const radius = Math.sqrt(dx * dx + dy * dy) + (warp[i] - 0.5) * 0.035;
    const angle = Math.atan2(dy, dx) + Math.PI;
    const ring = fract(radius * 30);
    const late = smoothstep(0.4, 0.9, ring) * (1 - smoothstep(0.9, 1, ring));
    let crack = 0;
    for (let c = 0; c < cracks.length; c++) {
      const bent = cracks[c] + (warp[i] - 0.5) * 0.35;
      const offset = Math.abs(Math.sin(angle - bent)) * radius;
      const facing = Math.cos(angle - bent) > 0 ? 1 : 0;
      const reach = smoothstep(0.04, 0.09, radius) * (1 - smoothstep(0.2, 0.34 + c * 0.05, radius));
      crack = Math.max(crack, facing * reach * (1 - smoothstep(0.0015, 0.006, offset)));
    }
    const k = (0.88 + (grain[i] - 0.5) * 0.26 - late * 0.26) * (1 - crack * 0.65);
    p.r = 206 * k;
    p.g = 154 * k;
    p.b = 96 * k;
    p.h = 0.56 + late * 0.18 + (grain[i] - 0.5) * 0.4 - crack * 0.5;
    p.rough = 0.9;
  });
}

/** Baklava desenli kaymaz çelik sac. */
function recipeDiamondPlate(size) {
  const tone = fbmField(size, 4, 4, 5, 201);
  const scratch = fbmField(size, 3, 128, 2, 202, 0.7);
  const cells = 8;
  return paintSet(size, (i, x, y, p) => {
    const u = (x / size) * cells;
    const v = (y / size) * cells;
    const cx = Math.floor(u);
    const cy = Math.floor(v);
    const fx = u - cx - 0.5;
    const fy = v - cy - 0.5;
    const direction = (cx + cy) % 2 === 0 ? 1 : -1;
    const a = (fx + fy * direction) * Math.SQRT1_2;
    const b = (fy - fx * direction) * Math.SQRT1_2;
    // İki yay kesişimi: uçları sivri klasik baklava dişi.
    const lens = Math.abs(b) + a * a * 0.55;
    const bump = (1 - smoothstep(0.06, 0.125, lens)) * (1 - smoothstep(0.38, 0.46, Math.abs(a)));
    const grime = smoothstep(0.5, 0.9, tone[i]) * (1 - bump) * 0.3;
    const k = (0.82 + bump * 0.18 + (scratch[i] - 0.5) * 0.14) * (1 - grime);
    p.r = 172 * k;
    p.g = 177 * k;
    p.b = 183 * k;
    p.h = 0.22 + bump * 0.68 + (scratch[i] - 0.5) * 0.05;
    p.rough = 0.44 - bump * 0.14 + (scratch[i] - 0.5) * 0.16 + grime * 0.7;
    p.metal = 0.8 - grime;
  });
}

/** Haddelenmiş yapı çeliği: gri tufal kabuğu, hafif pas lekeleri. */
function recipeSteelRaw(size) {
  const tone = fbmField(size, 4, 4, 5, 211);
  const roll = fbmField(size, 2, 72, 3, 212, 0.65);
  const rustField = fbmField(size, 5, 5, 6, 213, 0.62);
  const speck = fbmField(size, 90, 90, 2, 214, 0.7);
  return paintSet(size, (i, x, y, p) => {
    const rust = smoothstep(0.63, 0.9, rustField[i] + (speck[i] - 0.5) * 0.2) * 0.85;
    const k = 0.82 + tone[i] * 0.24 + (roll[i] - 0.5) * 0.2;
    const rk = 0.75 + speck[i] * 0.5;
    p.r = lerp(122 * k, 116 * rk, rust);
    p.g = lerp(129 * k, 68 * rk, rust);
    p.b = lerp(138 * k, 46 * rk, rust);
    p.h = 0.5 + (roll[i] - 0.5) * 0.18 + rust * (speck[i] - 0.3) * 0.5;
    p.rough = lerp(0.46 + (roll[i] - 0.5) * 0.2, 0.92, rust);
    p.metal = lerp(0.72, 0.08, rust);
  });
}

/** Fırçalanmış parlak çelik: alet ağızları, piston milleri, kesit yüzeyleri. */
function recipeSteelBrushed(size) {
  const brush = fbmField(size, 3, 200, 2, 221, 0.7);
  const tone = fbmField(size, 3, 3, 4, 222);
  return paintSet(size, (i, x, y, p) => {
    const k = 0.9 + tone[i] * 0.1 + (brush[i] - 0.5) * 0.2;
    p.r = 190 * k;
    p.g = 194 * k;
    p.b = 199 * k;
    p.h = 0.5 + (brush[i] - 0.5) * 0.3;
    p.rough = 0.32 + (brush[i] - 0.5) * 0.26 + tone[i] * 0.08;
    p.metal = 0.85;
  });
}

/** Islak ve kuru beton aynı alanları kullanır; böylece geçişte desen kaymaz. */
let concreteFieldCache = null;
function concreteFields(size) {
  if (concreteFieldCache && concreteFieldCache.size === size) return concreteFieldCache;
  concreteFieldCache = {
    size,
    tone: fbmField(size, 3, 3, 6, 231, 0.55),
    grain: fbmField(size, 90, 90, 2, 232, 0.75),
    stones: cellField(size, 20, 20, 233),
    holes: cellField(size, 26, 26, 234),
    crack: cellField(size, 3, 3, 235),
    crackMask: fbmField(size, 4, 4, 3, 236),
  };
  return concreteFieldCache;
}

function concreteHoleMask(f, i) {
  const id = f.holes.cell[i];
  if (id < 0.7) return 0;
  const radius = 0.05 + (id - 0.7) * 0.42;
  return 1 - smoothstep(radius * 0.7, radius, f.holes.f1[i]);
}

function recipeConcreteWet(size) {
  const f = concreteFields(size);
  return paintSet(size, (i, x, y, p) => {
    const stone = f.stones.cell[i] > 0.45 ? 1 - smoothstep(0.18, 0.4, f.stones.f1[i]) : 0;
    const k = 0.86 + f.tone[i] * 0.22 + (f.grain[i] - 0.5) * 0.1 + stone * (f.stones.cell[i] - 0.6) * 0.3;
    p.r = 108 * k;
    p.g = 111 * k;
    p.b = 110 * k;
    p.h = 0.42 + stone * 0.18 + (f.tone[i] - 0.5) * 0.4 + (f.grain[i] - 0.5) * 0.12;
    p.rough = 0.2 + (1 - f.tone[i]) * 0.16 + (f.grain[i] - 0.5) * 0.12;
  });
}

function recipeConcreteDry(size) {
  const f = concreteFields(size);
  return paintSet(size, (i, x, y, p) => {
    const hole = concreteHoleMask(f, i);
    const crackWidth = Math.abs(f.crack.f2[i] - f.crack.f1[i] + (f.tone[i] - 0.5) * 0.5);
    const crack = (1 - smoothstep(0.002, 0.011, crackWidth)) * smoothstep(0.66, 0.84, f.crackMask[i]) * 0.8;
    const k = 0.84 + f.tone[i] * 0.2 + (f.grain[i] - 0.5) * 0.15;
    const dark = (1 - hole * 0.36) * (1 - crack * 0.34);
    p.r = 180 * k * dark;
    p.g = 177 * k * dark;
    p.b = 169 * k * dark;
    p.h = 0.62 + (f.grain[i] - 0.5) * 0.24 + (f.tone[i] - 0.5) * 0.16 - hole * 0.5 - crack * 0.35;
    p.rough = 0.93 + (f.grain[i] - 0.5) * 0.1;
  });
}

/** 45 derece sarı/siyah ikaz şeridi, aşınmış boya. */
function recipeHazardStripes(size) {
  const wear = fbmField(size, 6, 6, 6, 241, 0.62);
  const grime = fbmField(size, 3, 3, 4, 242);
  return paintSet(size, (i, x, y, p) => {
    const s = fract(((x + y) / size) * 2);
    const yellow = smoothstep(0.0, 0.012, s) * (1 - smoothstep(0.5, 0.512, s));
    const chip = smoothstep(0.74, 0.8, wear[i]);
    const dirt = 0.86 + grime[i] * 0.18;
    p.r = lerp(lerp(30, 246, yellow) * dirt, 128, chip);
    p.g = lerp(lerp(30, 186, yellow) * dirt, 126, chip);
    p.b = lerp(lerp(32, 22, yellow) * dirt, 122, chip);
    p.h = 0.62 - chip * 0.35 + (wear[i] - 0.5) * 0.06;
    p.rough = lerp(0.5, 0.72, chip) + (grime[i] - 0.5) * 0.12;
    p.metal = chip * 0.5;
  });
}

/** Dikey yarıklı ağaç kabuğu. */
function recipeBark(size) {
  const plates = cellField(size, 9, 3, 251);
  const warp = fbmField(size, 5, 4, 4, 252);
  const fibre = fbmField(size, 90, 8, 3, 253, 0.65);
  const tone = fbmField(size, 4, 4, 5, 254);
  return paintSet(size, (i, x, y, p) => {
    const gap = plates.f2[i] - plates.f1[i] + (warp[i] - 0.5) * 0.2;
    const ridge = smoothstep(0.02, 0.34, gap);
    const k = 0.5 + ridge * 0.42 + (fibre[i] - 0.5) * 0.4 + (tone[i] - 0.5) * 0.24;
    const moss = smoothstep(0.72, 0.94, tone[i]) * ridge * 0.35;
    p.r = lerp(122 * k, 92, moss);
    p.g = lerp(92 * k, 104, moss);
    p.b = lerp(68 * k, 58, moss);
    p.h = 0.1 + ridge * 0.6 + (fibre[i] - 0.5) * 0.36;
    p.rough = 0.95;
  });
}

/** Bindirmeli oluklu kiremit: 4 sütun x 4 sıra. */
function recipeRoofTiles(size) {
  const tone = fbmField(size, 6, 6, 5, 261);
  const grain = fbmField(size, 80, 80, 2, 262, 0.7);
  const columns = 4;
  const rows = 4;
  const random = createRandom(263);
  const tint = new Float32Array(columns * rows);
  for (let i = 0; i < tint.length; i++) tint[i] = random();
  return paintSet(size, (i, x, y, p) => {
    const u = (x / size) * columns;
    const v = (y / size) * rows;
    const column = Math.floor(u);
    const row = Math.floor(v);
    const fu = u - column;
    const fv = v - row;
    const crown = Math.pow(Math.sin(fu * Math.PI), 0.7);
    const seam = smoothstep(0, 0.05, Math.min(fu, 1 - fu));
    // Canvas'ta y aşağı iner: fv = 1 kiremidin öne taşan alt ucudur.
    const lip = smoothstep(0.93, 0.985, fv);
    const overlapShadow = 1 - smoothstep(0.0, 0.16, fv);
    const id = tint[row * columns + column];
    const weather = smoothstep(0.6, 0.95, tone[i]) * 0.22;
    let k = 0.72 + id * 0.24 + tone[i] * 0.14 + (grain[i] - 0.5) * 0.14;
    k *= (0.66 + crown * 0.36) * (0.62 + seam * 0.38) * (1 - overlapShadow * 0.42) * (1 - lip * 0.18);
    p.r = lerp(192 * k, 104, weather);
    p.g = lerp((88 + id * 16) * k, 90, weather);
    p.b = lerp(60 * k, 74, weather);
    p.h = 0.1 + crown * 0.5 + fv * 0.32 + (grain[i] - 0.5) * 0.06;
    p.rough = 0.82 + (grain[i] - 0.5) * 0.12;
  });
}

/** Kazılmış nemli toprak: kürek, kepçe ve arazi. */
function recipeSoil(size) {
  const tone = fbmField(size, 4, 4, 6, 271, 0.6);
  const grain = fbmField(size, 72, 72, 3, 272, 0.75);
  const clods = cellField(size, 16, 16, 273);
  const stones = cellField(size, 22, 22, 274);
  return paintSet(size, (i, x, y, p) => {
    const clod = 1 - smoothstep(0.1, 0.72, clods.f1[i]);
    const stoneRadius = 0.08 + Math.max(0, stones.cell[i] - 0.86) * 1.5;
    const stoneDistance = stones.f1[i] + (tone[i] - 0.5) * 0.25 + (grain[i] - 0.5) * 0.08;
    const stone = stones.cell[i] > 0.86 ? 1 - smoothstep(stoneRadius * 0.75, stoneRadius, stoneDistance) : 0;
    const k = 0.62 + tone[i] * 0.34 + (grain[i] - 0.5) * 0.36 + clod * 0.18;
    p.r = lerp(121 * k, 134 * (0.6 + k * 0.4), stone * 0.75);
    p.g = lerp(86 * k, 118 * (0.6 + k * 0.4), stone * 0.75);
    p.b = lerp(57 * k, 98 * (0.6 + k * 0.4), stone * 0.75);
    p.h = 0.2 + clod * 0.4 + (grain[i] - 0.5) * 0.4 + tone[i] * 0.16 + stone * 0.25;
    p.rough = 0.96 - stone * 0.18;
  });
}

/** Asfalt yol yüzeyi. */
function recipeAsphalt(size) {
  const tone = fbmField(size, 3, 3, 5, 281);
  const grain = fbmField(size, 110, 110, 2, 282, 0.8);
  const stones = cellField(size, 64, 64, 283);
  return paintSet(size, (i, x, y, p) => {
    const stone = 1 - smoothstep(0.2, 0.5, stones.f1[i]);
    const id = stones.cell[i];
    const k = 0.8 + tone[i] * 0.3 + (grain[i] - 0.5) * 0.26;
    const chip = stone * (id > 0.7 ? 34 : id * 14);
    p.r = 62 * k + chip;
    p.g = 63 * k + chip;
    p.b = 66 * k + chip;
    p.h = 0.25 + stone * 0.45 * (0.5 + id * 0.5) + (grain[i] - 0.5) * 0.25;
    p.rough = 0.9 - stone * 0.1;
  });
}

/** Mala izli dış cephe sıvası; nötr renklidir, materyal `color` ile boyanır. */
function recipeStucco(size) {
  const tone = fbmField(size, 3, 3, 5, 291);
  const swirl = fbmField(size, 14, 14, 4, 292, 0.6);
  const grain = fbmField(size, 100, 100, 2, 293, 0.8);
  return paintSet(size, (i, x, y, p) => {
    const k = 0.9 + tone[i] * 0.08 + (swirl[i] - 0.5) * 0.08 + (grain[i] - 0.5) * 0.08;
    p.r = 240 * k;
    p.g = 238 * k;
    p.b = 232 * k;
    p.h = 0.5 + (swirl[i] - 0.5) * 0.6 + (grain[i] - 0.5) * 0.35;
    p.rough = 0.93;
  });
}

/** Bahçe ve arsa çimi. */
function recipeGrass(size) {
  const tone = fbmField(size, 4, 4, 5, 301);
  const blades = fbmField(size, 120, 40, 2, 302, 0.8);
  const clumps = cellField(size, 30, 30, 303);
  return paintSet(size, (i, x, y, p) => {
    const clump = 1 - smoothstep(0.1, 0.75, clumps.f1[i]);
    const dry = smoothstep(0.62, 0.95, tone[i]) * 0.5;
    const k = 0.6 + tone[i] * 0.2 + (blades[i] - 0.5) * 0.5 + clump * 0.24;
    p.r = lerp(92 * k, 150 * k, dry);
    p.g = lerp(132 * k, 140 * k, dry);
    p.b = lerp(52 * k, 70 * k, dry);
    p.h = 0.2 + clump * 0.35 + (blades[i] - 0.5) * 0.6;
    p.rough = 0.95;
  });
}

/* ========================================================================== */
/* 5. DOKU KAYIT DEFTERİ                                                       */
/* ========================================================================== */

/** size: piksel, tileMeters: dokunun dünyada kapladığı [u, v] metre. */
const TEXTURE_RECIPES = {
  brick: { build: recipeBrick, size: 512, tileMeters: [0.3, 0.3] },
  brick_core: { build: recipeBrickCore, size: 512, tileMeters: [0.2, 0.2] },
  brick_wall: { build: recipeBrickWall, size: 1024, tileMeters: [1.0, 0.64] },
  mortar: { build: recipeMortar, size: 512, tileMeters: [0.25, 0.25] },
  aac_pores: { build: recipeAacPores, size: 512, tileMeters: [0.25, 0.25] },
  aac_cut: { build: recipeAacCut, size: 512, tileMeters: [0.18, 0.18] },
  bordex_fiberglass: { build: recipeBordexFiberglass, size: 1024, tileMeters: [1.2, 1.2] },
  bordex_cut: { build: recipeBordexCut, size: 256, tileMeters: [0.08, 0.08] },
  wood_grain: { build: recipeWoodGrain, size: 1024, tileMeters: [1.5, 0.4] },
  wood_end: { build: recipeWoodEnd, size: 512, tileMeters: [0.24, 0.24] },
  diamond_plate_steel: { build: recipeDiamondPlate, size: 512, tileMeters: [0.32, 0.32] },
  steel_raw: { build: recipeSteelRaw, size: 512, tileMeters: [0.6, 0.6] },
  steel_brushed: { build: recipeSteelBrushed, size: 256, tileMeters: [0.25, 0.25] },
  concrete_wet: { build: recipeConcreteWet, size: 512, tileMeters: [0.6, 0.6] },
  concrete_dry: { build: recipeConcreteDry, size: 512, tileMeters: [0.6, 0.6] },
  hazard_stripes: { build: recipeHazardStripes, size: 512, tileMeters: [0.4, 0.4] },
  bark: { build: recipeBark, size: 512, tileMeters: [0.8, 0.8] },
  roof_tiles: { build: recipeRoofTiles, size: 1024, tileMeters: [1.0, 1.4] },
  soil: { build: recipeSoil, size: 512, tileMeters: [0.6, 0.6] },
  asphalt: { build: recipeAsphalt, size: 512, tileMeters: [1.2, 1.2] },
  stucco: { build: recipeStucco, size: 512, tileMeters: [1.2, 1.2] },
  grass: { build: recipeGrass, size: 512, tileMeters: [1.5, 1.5] },
};

export const TEXTURE_NAMES = Object.freeze(Object.keys(TEXTURE_RECIPES));

const textureCache = new Map();
let textureAnisotropy = 8;
let textureScale = 1;

/** Telefonda dokular yarı boyda üretilir: açılış hızlanır, bellek dörtte bire iner. İlk dokudan önce çağrılır. */
export function setTextureScale(value) {
  textureScale = value;
}

function wrapCanvas(canvas, name, isColor) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = name;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = textureAnisotropy;
  return texture;
}

/**
 * Doku setini döndürür (ilk çağrıda üretir).
 * @returns {{name:string, map:THREE.CanvasTexture, bumpMap:THREE.CanvasTexture,
 *   roughnessMap:THREE.CanvasTexture, metalnessMap:THREE.CanvasTexture, tileMeters:number[]}}
 */
export function getTextureSet(name) {
  const cached = textureCache.get(name);
  if (cached) return cached;
  const recipe = TEXTURE_RECIPES[name];
  if (!recipe) {
    throw new Error(`ProceduralTextures: "${name}" adlı doku yok. Geçerli adlar: ${TEXTURE_NAMES.join(', ')}`);
  }
  const { colorCanvas, packedCanvas } = recipe.build(Math.max(256, recipe.size * textureScale));
  const map = wrapCanvas(colorCanvas, `${name}_color`, true);
  const packed = wrapCanvas(packedCanvas, `${name}_packed`, false);
  const set = Object.freeze({
    name,
    map,
    bumpMap: packed,
    roughnessMap: packed,
    metalnessMap: packed,
    tileMeters: recipe.tileMeters,
  });
  textureCache.set(name, set);
  return set;
}

/** Dokuyu üretmeden, metre cinsinden tekrar ölçüsünü verir. */
export function getTileMeters(name) {
  const recipe = TEXTURE_RECIPES[name];
  if (!recipe) throw new Error(`ProceduralTextures: "${name}" adlı doku yok.`);
  return recipe.tileMeters;
}

/**
 * Dokuları kareler arasına yayarak üretir; yükleme ekranı donmaz.
 * @param {string[]} names
 * @param {(done:number, total:number, name:string) => void} [onProgress]
 */
export async function preloadTextures(names = TEXTURE_NAMES, onProgress) {
  for (let i = 0; i < names.length; i++) {
    getTextureSet(names[i]);
    if (onProgress) onProgress(i + 1, names.length, names[i]);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  concreteFieldCache = null;
}

/** Örnek: setTextureAnisotropy(renderer.capabilities.getMaxAnisotropy()) */
export function setTextureAnisotropy(value) {
  textureAnisotropy = Math.max(1, value);
  textureCache.forEach((set) => {
    set.map.anisotropy = textureAnisotropy;
    set.bumpMap.anisotropy = textureAnisotropy;
    set.map.needsUpdate = true;
    set.bumpMap.needsUpdate = true;
  });
}

/* ========================================================================== */
/* 6. METRE TABANLI UV KAPLAMA                                                 */
/* ========================================================================== */

/**
 * Geometriyi altı yönden, metre ölçekli olarak kaplar. Yazılar hiçbir yüzde
 * aynalanmaz. Kesme (slicing) sonrası oluşan geometrilere de uygulanabilir.
 *
 * @param {THREE.BufferGeometry} geometry
 * @param {number[]|number[][]} tileMeters Tek [u,v] ya da materyal grubu başına bir [u,v].
 * @param {object} [options]
 * @param {number[]} [options.origin]   Kaplamanın sıfır noktası (geometri uzayında).
 * @param {number[]|number[][]} [options.offset] UV'ye eklenen kaydırma (grup başına olabilir).
 */
export function applyBoxUV(geometry, tileMeters, { origin = [0, 0, 0], offset = [0, 0] } = {}) {
  const position = geometry.getAttribute('position');
  const count = position.count;
  const uv = new Float32Array(count * 2);
  const perGroupTile = Array.isArray(tileMeters[0]);
  const perGroupOffset = Array.isArray(offset[0]);
  const materialOf = new Uint8Array(count);
  const index = geometry.getIndex();

  for (const group of geometry.groups) {
    for (let k = group.start; k < group.start + group.count; k++) {
      materialOf[index ? index.getX(k) : k] = group.materialIndex;
    }
  }

  const write = (v, nx, ny, nz) => {
    const x = position.getX(v) - origin[0];
    const y = position.getY(v) - origin[1];
    const z = position.getZ(v) - origin[2];
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);
    let s;
    let t;
    if (ay >= ax && ay >= az) {
      s = x;
      t = ny >= 0 ? -z : z;
    } else if (ax >= az) {
      s = nx >= 0 ? -z : z;
      t = y;
    } else {
      s = nz >= 0 ? x : -x;
      t = y;
    }
    const m = materialOf[v];
    const tile = perGroupTile ? tileMeters[Math.min(m, tileMeters.length - 1)] : tileMeters;
    const shift = perGroupOffset ? offset[Math.min(m, offset.length - 1)] : offset;
    uv[v * 2] = s / tile[0] + shift[0];
    uv[v * 2 + 1] = t / tile[1] + shift[1];
  };

  if (index) {
    const normal = geometry.getAttribute('normal');
    for (let v = 0; v < count; v++) write(v, normal.getX(v), normal.getY(v), normal.getZ(v));
  } else {
    // İndekssiz geometride üçgen normali kullanılır; bir üçgen iki izdüşüme bölünmez.
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let v = 0; v < count; v += 3) {
      a.fromBufferAttribute(position, v);
      b.fromBufferAttribute(position, v + 1).sub(a);
      c.fromBufferAttribute(position, v + 2).sub(a);
      b.cross(c).normalize();
      write(v, b.x, b.y, b.z);
      write(v + 1, b.x, b.y, b.z);
      write(v + 2, b.x, b.y, b.z);
    }
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/* ========================================================================== */
/* 7. PAYLAŞILAN MATERYAL KÜTÜPHANESİ                                          */
/* ========================================================================== */

/** texture: doku adı; diğer alanlar MeshStandardMaterial parametreleridir. */
const MATERIAL_DEFINITIONS = {
  brick: { texture: 'brick', bumpScale: 1.6 },
  brick_core: { texture: 'brick_core', bumpScale: 2.6 },
  brick_hole: { color: 0x2b120b, roughness: 1 },
  brick_wall: { texture: 'brick_wall', bumpScale: 3 },
  mortar: { texture: 'mortar', bumpScale: 2 },
  aac_pores: { texture: 'aac_pores', bumpScale: 1.8 },
  aac_cut: { texture: 'aac_cut', bumpScale: 2.6 },
  bordex_fiberglass: { texture: 'bordex_fiberglass', bumpScale: 0.8 },
  bordex_cut: { texture: 'bordex_cut', bumpScale: 1.6 },
  wood_grain: { texture: 'wood_grain', bumpScale: 1.4 },
  wood_end: { texture: 'wood_end', bumpScale: 1.4 },
  diamond_plate_steel: { texture: 'diamond_plate_steel', bumpScale: 3, metal: true },
  steel_raw: { texture: 'steel_raw', bumpScale: 1, metal: true },
  steel_brushed: { texture: 'steel_brushed', bumpScale: 0.5, metal: true },
  concrete_wet: { texture: 'concrete_wet', bumpScale: 2 },
  concrete_dry: { texture: 'concrete_dry', bumpScale: 1.6 },
  hazard_stripes: { texture: 'hazard_stripes', bumpScale: 0.6, metal: true },
  bark: { texture: 'bark', bumpScale: 5 },
  roof_tiles: { texture: 'roof_tiles', bumpScale: 5 },
  soil: { texture: 'soil', bumpScale: 4 },
  asphalt: { texture: 'asphalt', bumpScale: 2 },
  stucco: { texture: 'stucco', bumpScale: 1.5 },
  grass: { texture: 'grass', bumpScale: 3 },
  rubber: { color: 0x1d1e20, roughness: 0.92 },
  black_plastic: { color: 0x26282b, roughness: 0.58 },
  chrome: { color: 0xdfe4ea, roughness: 0.16, metalness: 0.9 },
  glass: { color: 0x9fc4d4, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false },
};

export const MATERIAL_NAMES = Object.freeze(Object.keys(MATERIAL_DEFINITIONS));

const materialCache = new Map();

function buildStandardMaterial(definition, overrides) {
  const { texture, metal, ...rest } = definition;
  const parameters = { roughness: 1, metalness: metal ? 1 : 0, ...rest };
  if (texture) {
    const set = getTextureSet(texture);
    parameters.map = set.map;
    parameters.bumpMap = set.bumpMap;
    parameters.roughnessMap = set.roughnessMap;
    if (metal) parameters.metalnessMap = set.metalnessMap;
  }
  return new THREE.MeshStandardMaterial({ ...parameters, ...overrides });
}

/** PAYLAŞILAN materyal döndürür. */
export function getMaterial(name) {
  let material = materialCache.get(name);
  if (material) return material;
  const definition = MATERIAL_DEFINITIONS[name];
  if (!definition) {
    throw new Error(`ProceduralTextures: "${name}" adlı materyal yok. Geçerli adlar: ${MATERIAL_NAMES.join(', ')}`);
  }
  material = buildStandardMaterial(definition, { name });
  materialCache.set(name, material);
  return material;
}

/** Bir kütüphane materyalinin renklendirilmiş, PAYLAŞILAN sürümü (tuğla tonları, sıva boyası). */
export function getTintedMaterial(name, color) {
  const hex = new THREE.Color(color).getHexString();
  const key = `${name}#${hex}`;
  let material = materialCache.get(key);
  if (!material) {
    material = getMaterial(name).clone();
    material.name = key;
    material.color.set(`#${hex}`);
    materialCache.set(key, material);
  }
  return material;
}

/** Makine ve alet gövdeleri için PAYLAŞILAN boyalı metal; renk başına bir kez üretilir. */
export function getPaintMaterial(color, { roughness = 0.42, metalness = 0.15 } = {}) {
  const hex = new THREE.Color(color).getHexString();
  const key = `paint#${hex}:${roughness}:${metalness}`;
  let material = materialCache.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ name: key, color: `#${hex}`, roughness, metalness });
    materialCache.set(key, material);
  }
  return material;
}

/* ========================================================================== */
/* 8. MOLOZ (FADE-OUT) MATERYALLERİ                                            */
/* ========================================================================== */

/**
 * Kütüphane materyalinin opaklığı değiştirilebilen ÖZEL kopyası. Dokular
 * paylaşıldığı için ucuzdur. Moloz kaldırılınca `material.dispose()` çağrılmalı.
 */
export function createDebrisMaterial(name, tint = 0xffffff) {
  const material = getMaterial(name).clone();
  material.name = `${name}_debris`;
  material.color.multiply(new THREE.Color(tint));
  material.transparent = true;
  material.opacity = 1;
  material.depthWrite = true;
  return material;
}

/* ========================================================================== */
/* 9. ISLAK -> KURU GEÇİŞLİ MATERYALLER                                        */
/* ========================================================================== */

const WET_DRY_PRESETS = {
  concrete: {
    wet: 'concrete_wet',
    dry: 'concrete_dry',
    wetTint: 0xffffff,
    dryTint: 0xffffff,
    wetRoughness: 1,
    bumpScale: 1.8,
  },
  mortar: {
    wet: 'mortar',
    dry: 'mortar',
    wetTint: 0xa29f98,
    dryTint: 0xdcd8d0,
    wetRoughness: 0.42,
    bumpScale: 2,
  },
};

/**
 * Islak parlak yüzeyden kuru mat yüzeye geçebilen materyal.
 *   material.wetness = 1  -> taze, parlak, koyu
 *   material.wetness = 0  -> kürlenmiş, mat, açık
 * Kuruma eşit ilerlemez; doku yüksekliğine göre lekeler halinde yayılır.
 *
 * instanced: true ise InstancedMesh geometrisinde `aWetness` (float, örnek başına)
 * niteliği beklenir; sonuç wetness * aWetness olur.
 *
 * Not: WebGLRenderer için `onBeforeCompile` kullanır. `clone()` bu kancayı
 * taşımaz; kopya gerekiyorsa fonksiyonu yeniden çağırın.
 */
export function createWetDryMaterial(kind = 'concrete', { wetness = 1, instanced = false, ...overrides } = {}) {
  const preset = WET_DRY_PRESETS[kind];
  if (!preset) throw new Error(`ProceduralTextures: "${kind}" için ıslak/kuru tanımı yok.`);
  const wet = getTextureSet(preset.wet);
  const dry = getTextureSet(preset.dry);

  const material = new THREE.MeshStandardMaterial({
    name: `${kind}_wet_dry`,
    map: wet.map,
    bumpMap: dry.bumpMap,
    roughnessMap: wet.roughnessMap,
    bumpScale: preset.bumpScale,
    roughness: 1,
    metalness: 0,
    ...overrides,
  });

  const uniforms = {
    uWetness: { value: clamp01(wetness) },
    uDryMap: { value: dry.map },
    uDryPacked: { value: dry.roughnessMap },
    uWetTint: { value: new THREE.Color(preset.wetTint) },
    uDryTint: { value: new THREE.Color(preset.dryTint) },
    uWetRoughness: { value: preset.wetRoughness },
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    if (instanced) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aWetness;\nvarying float vWetness;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvWetness = aWetness;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWetness;
uniform float uWetRoughness;
uniform sampler2D uDryMap;
uniform sampler2D uDryPacked;
uniform vec3 uWetTint;
uniform vec3 uDryTint;
${instanced ? 'varying float vWetness;' : ''}`
      )
      .replace(
        '#include <map_fragment>',
        `
	float wdLevel = ${instanced ? 'uWetness * vWetness' : 'uWetness'};
	float wdNoise = texture2D( uDryPacked, vMapUv * 0.37 ).r;
	float wdMask = smoothstep( wdNoise - 0.35, wdNoise + 0.35, wdLevel * 1.7 - 0.35 );
	vec4 wdWet = texture2D( map, vMapUv );
	vec4 wdDry = texture2D( uDryMap, vMapUv );
	diffuseColor.rgb *= mix( wdDry.rgb * uDryTint, wdWet.rgb * uWetTint, wdMask );`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
	float roughnessFactor = roughness * mix(
		texture2D( uDryPacked, vRoughnessMapUv ).g,
		texture2D( roughnessMap, vRoughnessMapUv ).g * uWetRoughness,
		wdMask
	);`
      );
  };
  material.customProgramCacheKey = () => `wet-dry:${instanced ? 'instanced' : 'single'}`;

  Object.defineProperty(material, 'wetness', {
    get: () => uniforms.uWetness.value,
    set: (value) => {
      uniforms.uWetness.value = clamp01(value);
    },
  });
  return material;
}

const WETNESS_STEPS = 12;

/**
 * PAYLAŞILAN, kademeli ıslaklık materyali. Yüzlerce harç yaması yalnızca 13
 * materyal kullanır; kademe farkı gözle seçilmez.
 */
export function getWetnessMaterial(kind, wetness) {
  const step = Math.round(clamp(wetness, 0, 1) * WETNESS_STEPS);
  const key = `${kind}@wet${step}`;
  let material = materialCache.get(key);
  if (!material) {
    material = createWetDryMaterial(kind, { wetness: step / WETNESS_STEPS });
    materialCache.set(key, material);
  }
  return material;
}

/* ========================================================================== */
/* 10. TEMİZLİK                                                                */
/* ========================================================================== */

/** Bütün paylaşılan doku ve materyalleri GPU'dan siler (oyundan tamamen çıkarken). */
export function disposeTextureLibrary() {
  materialCache.forEach((material) => material.dispose());
  materialCache.clear();
  textureCache.forEach((set) => {
    set.map.dispose();
    set.bumpMap.dispose();
  });
  textureCache.clear();
  concreteFieldCache = null;
}
