/**
 * Klasik modun binaları: 550 ayrı proje ve her birinin yapım sırası. Betonarme iskelet
 * gerçekteki gibi yürür: kazı, demir, temel, kolon kalıbı, döküm, söküm, tabla, duvar, çatı.
 * Yerel eksenler: X bina boyu, Z derinlik (+Z ön cephe), Y yukarı; ölçüler metre.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const QUARTER = Math.PI / 2;
const MODULE = 0.6; // bir blok boyu
const COLUMN = 0.3;
const CLEAR = 2.4; // tabandan tavana
const SLAB = 0.2;
const STOREY = CLEAR + SLAB;
const GROUND = 0.1;
const SKIN = 0.0125; // bordex kalınlığı
const COURSE = 0.4;
const DOOR_TOP = 5; // kapı ve pencere üstü: 5. sıra
const SILL = 2;
const HATCH = 1.2;
const PIT = 0.42;

/* ========================================================================== */
/* Projeler                                                                    */
/* ========================================================================== */

/** Açıklıklar, blok sayısıyla: [3, 3] iki açıklık, her biri 3 blok. */
const LENGTHS = [[3], [4], [5], [6], [3, 3], [4, 4], [5, 5], [6, 6], [3, 3, 3], [4, 4, 4]];
const DEPTHS = [[3], [4], [5], [6], [3, 3], [4, 4], [5, 5]];
const ROOFS = [['flat', 0, 'düz çatı'], ['gable', 22, 'kırma çatı'], ['gable', 36, 'dik çatı']];
const COUNT = 550;
const span = (bays) => bays.reduce((sum, n) => sum + n * MODULE + COLUMN, COLUMN);

function nameOf({ storeys, area }) {
  if (storeys === 1) return area < 9 ? 'Kulübe' : area < 17 ? 'Bağ evi' : area < 32 ? 'Müstakil ev' : 'Dükkân';
  if (storeys === 2) return area < 13 ? 'Kule ev' : area < 30 ? 'Dubleks' : 'Villa';
  if (storeys === 3) return area < 30 ? 'Konak' : 'Apartman';
  return area < 34 ? 'Yüksek apartman' : 'İş hanı';
}

function listBuildings() {
  const all = [];
  for (const length of LENGTHS) {
    for (const depth of DEPTHS) {
      const [w, d] = [span(length), span(depth)];
      for (let storeys = 1; storeys <= 4; storeys++) {
        if (Math.min(w, d) < [0, 0, 2.9, 3.5, 4.4][storeys]) continue;
        for (const [roof, slope, roofName] of ROOFS) {
          for (const clad of [false, true]) {
            for (const windows of [0, 1, 2]) all.push({ length, depth, w, d, storeys, roof, slope, roofName, clad, windows, area: w * d });
          }
        }
      }
    }
  }
  const size = (b) => b.area * b.storeys * (1 + b.slope / 200) + (b.clad ? 1.5 : 0) + b.windows * 0.2;
  all.sort((a, b) => size(a) - size(b));
  return Array.from({ length: COUNT }, (_, i) => {
    const building = all[Math.round((i * (all.length - 1)) / (COUNT - 1))];
    const id = i + 1;
    return Object.freeze({ ...building, id, name: nameOf(building), group: Math.min(3, Math.floor((i / COUNT) * 4)) });
  });
}

export const BUILDINGS = Object.freeze(listBuildings());
export const GROUPS = Object.freeze(['Küçük', 'Orta', 'Büyük', 'Dev']);
export const buildingOf = (id) => BUILDINGS[THREE.MathUtils.clamp(Math.floor(Number(id)) || 1, 1, COUNT) - 1];

export function describe(building) {
  const metre = (v) => v.toFixed(1).replace('.', ',');
  return `${metre(building.w)} × ${metre(building.d)} m · ${building.storeys} kat · ${building.roofName}${building.clad ? ' · bordex cephe' : ''}`;
}

/** Bir cephedeki açıklıklar: kolon arası başına { from, bays, door?, window? }. */
function facade(building, side, storey) {
  const bays = side < 2 ? building.length : building.depth;
  const middle = Math.floor((bays.length - 1) / 2);
  let at = -span(bays) / 2 + COLUMN;
  return bays.map((n, i) => {
    const from = at;
    at += n * MODULE + COLUMN;
    const door = side === 0 && i === middle;
    const window = !door && (side === 0 || (side === 1 && building.windows > 0 && (building.windows === 2 || i % 2 === 0)) || (side > 1 && building.windows === 2 && (i + storey) % 2 === 0));
    const start = (n - 2) >> 1;
    return { from, n, opening: door || window ? { door, start, low: door ? 0 : SILL } : null };
  });
}

/* ========================================================================== */
/* Yapım aşamaları                                                             */
/* ========================================================================== */

/** Malzeme adları: göstergede "sırada ne var" yazısı. */
export const TOOL_NAMES = Object.freeze({
  shovel: 'kürekle kaz',
  rebar: 'nervürlü demir',
  concrete: 'beton hortumu',
  bordex_panel: 'bordex',
  wood_beam: 'ahşap kiriş',
  hammer: 'çekiç ve çivi',
  trowel: 'harç',
  aac_block: 'gaz beton',
  ladder: 'merdiven',
});

/**
 * Her yuva: { kind, type, size, position, quaternion } ve gerekirse options, needs, target.
 * kind: put (malzeme), dig (çukur), pour (döküm), nail (çivi), mortar (harç), strip (söküm).
 */
export function buildStages(building) {
  const stages = [];
  let slots;
  const stage = (title) => stages.push({ title, slots: (slots = []) });
  const add = (slot) => {
    const full = { options: {}, quaternion: Q(), needs: [], temp: false, target: null, of: null, parts: null, ...slot };
    full.quaternion = full.quaternion.clone(); // aynı sıradakiler yönü paylaşmasın
    slots.push(full);
    return full;
  };
  const put = (type, options, size, position, quaternion = Q(), extra = {}) => add({ kind: 'put', type, options, size: V(...size), position: V(...position), quaternion, ...extra });
  const wood = (length, position, quaternion, extra) => put('wood_beam', { length }, [length, 0.15, 0.1], position, quaternion, extra);
  const panel = (width, height, position, quaternion, extra) => put('bordex_panel', { width, height }, [width, height, SKIN], position, quaternion, extra);
  const nail = (of, position) => add({ kind: 'nail', type: 'hammer', size: V(0.07, 0.07, 0.07), position: V(...position), of });
  const strip = (target) => add({ kind: 'strip', type: 'hammer', size: target.size.clone().addScalar(0.01), position: target.position.clone(), quaternion: target.quaternion.clone(), target });
  /** boxes: [x0, x1, y0, y1, z0, z1] */
  const pour = (boxes) => {
    const box = new THREE.Box3();
    const parts = boxes.map(([x0, x1, y0, y1, z0, z1]) => {
      const part = new THREE.Box3(V(x0, y0, z0), V(x1, y1, z1));
      box.union(part);
      return { position: part.getCenter(V()), size: part.getSize(V()) };
    });
    return add({ kind: 'pour', type: 'concrete', size: box.getSize(V()), position: box.getCenter(V()), parts });
  };
  const UPRIGHT = Q(0, QUARTER, 0).multiply(Q(0, 0, QUARTER));
  const SIDE = Q(0, QUARTER, 0);

  const [X, Z] = [building.w / 2, building.d / 2];
  const lines = (bays) => {
    const list = [-span(bays) / 2 + COLUMN / 2];
    for (const n of bays) list.push(list.at(-1) + n * MODULE + COLUMN);
    return list;
  };
  const columns = lines(building.length).flatMap((x) => lines(building.depth).map((z) => [x, z]));
  /** Merdiven boşluğu katlara göre karşılıklı iki köşeye geçer: üst merdiven dolu döşemeye basar. */
  const hatchOf = (storey) => {
    const [a, b, c, e] = [-X + COLUMN, -X + COLUMN + HATCH, -Z + COLUMN, -Z + COLUMN + HATCH];
    return storey % 2 ? { x0: -b, x1: -a, z0: -e, z1: -c, turn: -1 } : { x0: a, x1: b, z0: c, z1: e, turn: 1 };
  };
  const floorOf = (hatch) => [[-X, hatch.x0, -Z, Z], [hatch.x1, X, -Z, Z], [hatch.x0, hatch.x1, -Z, hatch.z0], [hatch.x0, hatch.x1, hatch.z1, Z]].filter(([x0, x1, z0, z1]) => x1 - x0 > 0.02 && z1 - z0 > 0.02);
  const cut = (from, to, most) => {
    const count = Math.max(1, Math.ceil((to - from) / most - 1e-6));
    return Array.from({ length: count }, (_, i) => [from + ((to - from) * i) / count, from + ((to - from) * (i + 1)) / count]);
  };
  const columnBars = (from, to) => {
    for (const [x, z] of columns) for (const dx of [-0.09, 0.09]) for (const dz of [-0.09, 0.09]) put('rebar', { length: to - from }, [to - from, 0.02, 0.02], [x + dx, (from + to) / 2, z + dz], Q(0, 0, QUARTER));
  };

  stage('Kolon çukurları');
  for (const [x, z] of columns) add({ kind: 'dig', type: 'shovel', size: V(0.9, PIT, 0.9), position: V(x, -PIT / 2 + 0.02, z) });
  stage('Kolon demirleri');
  columnBars(-0.36, GROUND + STOREY + (building.storeys > 1 ? 0.35 : -0.04));
  stage('Temel betonu');
  for (const [x, z] of columns) pour([[x - 0.67, x + 0.67, -PIT, 0.012, z - 0.67, z + 0.67]]);
  stage('Zemin betonu');
  pour([[-X - 0.1, X + 0.1, -0.05, GROUND, -Z - 0.1, Z + 0.1]]);

  /* ---- iskelet ---- */
  let ladder = null;
  for (let storey = 0; storey < building.storeys; storey++) {
    const F = GROUND + storey * STOREY;
    const top = F + CLEAR;
    const tag = building.storeys > 1 ? `${storey + 1}. kat ` : '';
    const hatch = hatchOf(storey);
    const floorRects = floorOf(hatch);
    const label = (text) => (tag ? tag + text : text[0].toLocaleUpperCase('tr') + text.slice(1));
    if (storey) {
      stage(label('kolon demirleri'));
      columnBars(F + 0.02, top + SLAB + (storey < building.storeys - 1 ? 0.35 : -0.04));
    }
    stage(label('kolon kalıbı'));
    const forms = [];
    const half = COLUMN / 2 + SKIN / 2;
    for (const [x, z] of columns) {
      for (const s of [1, -1]) {
        forms.push(panel(COLUMN, CLEAR, [x, F + CLEAR / 2, z + s * half], Q(), { temp: true }));
        forms.push(panel(COLUMN + 2 * SKIN, CLEAR, [x + s * half, F + CLEAR / 2, z], SIDE, { temp: true }));
      }
    }
    stage(label('kalıbı çivile'));
    forms.forEach((form, i) => {
      const [x, z] = columns[Math.floor(i / 4)];
      const [a, b] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][i % 4];
      nail(form, [x + a * (half + 0.01), F + (i % 2 ? 0.7 : 1.6), z + b * (half + 0.01)]);
    });
    stage(label('kolon betonu'));
    for (const [x, z] of columns) pour([[x - COLUMN / 2, x + COLUMN / 2, F, top, z - COLUMN / 2, z + COLUMN / 2]]);
    stage(label('kolon kalıbını sök'));
    forms.forEach(strip);

    stage(label('tabla kalıbı'));
    const deck = [];
    for (const [x0, x1, z0, z1] of floorRects) {
      const alongX = x1 - x0 > z1 - z0;
      for (const [xa, xb] of cut(x0, x1, alongX ? 2.4 : 1.2)) {
        for (const [za, zb] of cut(z0, z1, alongX ? 1.2 : 2.4)) {
          const [cx, cz, lx, lz] = [(xa + xb) / 2, (za + zb) / 2, xb - xa, zb - za];
          const needs = [];
          if (Math.min(lx, lz) > 0.5 && columns.every(([x, z]) => Math.abs(x - cx) > 0.3 || Math.abs(z - cz) > 0.3)) needs.push(wood(CLEAR - SKIN, [cx, F + (CLEAR - SKIN) / 2, cz], UPRIGHT, { temp: true }));
          const flat = Q(QUARTER, 0, 0);
          deck.push(panel(alongX ? lz : lx, alongX ? lx : lz, [cx, top - SKIN / 2, cz], alongX ? flat.multiply(Q(0, 0, QUARTER)) : flat, { temp: true, needs }));
        }
      }
    }
    const props = slots.filter(({ type }) => type === 'wood_beam');
    const rims = [];
    const rim = (from, to, across, alongX) => {
      for (const [a, b] of cut(from, to, 2.4)) {
        const middle = (a + b) / 2;
        rims.push(panel(SLAB, b - a, alongX ? [middle, top + SLAB / 2, across] : [across, top + SLAB / 2, middle], alongX ? Q(0, 0, QUARTER) : SIDE.clone().multiply(Q(0, 0, QUARTER)), { temp: true }));
      }
    };
    for (const s of [1, -1]) {
      rim(-X, X, s * (Z + SKIN / 2), true);
      rim(-Z, Z, s * (X + SKIN / 2), false);
    }
    rim(hatch.x0, hatch.x1, hatch.z0 + SKIN / 2, true);
    rim(hatch.x0, hatch.x1, hatch.z1 - SKIN / 2, true);
    rim(hatch.z0, hatch.z1, hatch.x0 + SKIN / 2, false);
    rim(hatch.z0, hatch.z1, hatch.x1 - SKIN / 2, false);
    stage(label('tabla kalıbını çivile'));
    for (const piece of [...deck, ...rims]) nail(piece, piece.position.toArray());
    stage(label('tabla demirleri'));
    for (const x of cut(-X + 0.1, X - 0.1, 1.2).flatMap(([a, b], i) => (i ? [b] : [a, b]))) {
      const inside = x > hatch.x0 - 0.05 && x < hatch.x1 + 0.05;
      const from = inside && hatch.turn > 0 ? hatch.z1 + 0.05 : -Z + 0.05;
      const length = (inside && hatch.turn < 0 ? hatch.z0 - 0.05 : Z - 0.05) - from;
      if (length > 0.3) put('rebar', { length }, [length, 0.02, 0.02], [x, top + 0.08, from + length / 2], SIDE);
    }
    stage(label('tabla betonu'));
    pour(floorRects.map(([x0, x1, z0, z1]) => [x0, x1, top, top + SLAB, z0, z1]));
    stage(label('tabla kalıbını sök'));
    [...rims, ...deck, ...props].forEach(strip);
    stage(label('merdiven'));
    const lean = THREE.MathUtils.degToRad(6);
    const rise = V(hatch.turn * Math.sin(lean), Math.cos(lean), 0);
    ladder = put('ladder', {}, [0.46, 3.4, 0.07], V(hatch.turn > 0 ? hatch.x0 + 0.72 : hatch.x1 - 0.72, F + 0.012, (hatch.z0 + hatch.z1) / 2).addScaledVector(rise, 1.7).toArray(), Q(0, -hatch.turn * QUARTER, 0).multiply(Q(-lean, 0, 0)));
  }

  /* ---- örme ---- */
  const mortar = (length, thickness, position, quaternion) => add({ kind: 'mortar', type: 'trowel', size: V(length, 0.01, thickness), position: V(...position), quaternion });
  /** Harç ve blok; şaşırtmalı sıra yarım blokla başlar. place(u): cephe boyunca u'nun yeri. */
  const lay = (from, to, y, shifted, spot, quaternion) => {
    let at = from;
    while (at < to - 0.02) {
      const length = Math.min(to - at, shifted && at === from ? MODULE / 2 : MODULE);
      const [x, z] = spot(at + length / 2);
      mortar(length - 0.01, 0.14, [x, y + 0.005, z], quaternion);
      put('aac_block', { length: length - 0.006, height: COURSE - 0.01, thickness: 0.15 }, [length - 0.006, COURSE - 0.01, 0.15], [x, y + 0.01 + (COURSE - 0.01) / 2, z], quaternion);
      at += length;
    }
  };
  const sides = [
    { half: X, turn: 0, spot: (out) => (u) => [u, Z - out] },
    { half: X, turn: 0, spot: (out) => (u) => [u, -Z + out] },
    { half: Z, turn: QUARTER, spot: (out) => (u) => [X - out, u] },
    { half: Z, turn: QUARTER, spot: (out) => (u) => [-X + out, u] },
  ];

  const roofTop = GROUND + building.storeys * STOREY;
  if (building.roof === 'flat') {
    stage('Çatı parapeti');
    for (const s of [1, -1]) {
      lay(-X, X, roofTop, false, (u) => [u, s * (Z - 0.075)], Q());
      lay(-Z + 0.15, Z - 0.15, roofTop, false, (u) => [s * (X - 0.075), u], SIDE);
    }
  } else {
    const slope = THREE.MathUtils.degToRad(building.slope);
    const [cos, sin, tan] = [Math.cos(slope), Math.sin(slope), Math.tan(slope)];
    const plate = roofTop + 0.15;
    const centre = plate + (Z - 0.05) * tan + 0.075 / cos;
    const ridge = centre - 0.02;
    const hatch = hatchOf(building.storeys - 1);
    stage('Çatı kirişleri');
    const joints = [];
    for (const s of [1, -1]) for (const [a, b] of cut(-X, X, 4.5)) joints.push([wood(b - a, [(a + b) / 2, roofTop + 0.075, s * (Z - 0.05)]), [(a + b) / 2, plate, s * (Z - 0.05)]]);
    for (const x of cut(-X + 0.05, X - 0.05, 2.4).flatMap(([a, b], i) => (i ? [b] : [a, b]))) {
      if (x > hatch.x0 - 0.1 && x < hatch.x1 + 0.1 && hatch.z1 > -0.12 && hatch.z0 < 0.12) continue;
      const height = ridge - 0.075 - roofTop;
      joints.push([wood(height, [x, roofTop + height / 2, 0], UPRIGHT), [x, ridge - 0.12, 0.08]]);
    }
    for (const [a, b] of cut(-X, X, 4.5)) wood(b - a, [(a + b) / 2, ridge, 0]);
    stage('Mertekler');
    const reach = Z + 0.25;
    const slopeOf = (s) => Q(s * slope, 0, 0);
    for (const x of cut(-X + 0.05, X - 0.05, 1.2).flatMap(([a, b], i) => (i ? [b] : [a, b]))) {
      for (const s of [1, -1]) joints.push([wood(reach / cos, [x, centre - (0.05 + reach / 2) * tan, s * (0.05 + reach / 2)], slopeOf(s).multiply(Q(0, -s * QUARTER, 0))), [x, plate + 0.02, s * (Z - 0.02)]]);
    }
    stage('Çatıyı çivile');
    joints.forEach(([of, at]) => nail(of, at));
    stage('Çatı kaplaması');
    const sheets = [];
    const lift = 0.075 + SKIN / 2 + 0.001;
    const total = (reach + 0.08) / cos;
    for (const s of [1, -1]) {
      for (const [a, b] of cut(0, total, 2.4)) {
        const along = (a + b) / 2 - lift * tan;
        for (const [xa, xb] of cut(-X - 0.2, X + 0.2, 1.2)) sheets.push(panel(xb - xa, b - a, [(xa + xb) / 2, centre - along * sin + lift * cos, s * (along * cos + lift * sin)], Q(s * (QUARTER + slope), 0, 0)));
      }
    }
    stage('Kaplamayı çivile');
    sheets.forEach((sheet) => nail(sheet, sheet.position.toArray()));
    // Ucu kaplamayı deler; çatı kapanınca iner.
    ladder.temp = true;
    stage('Çatı merdivenini sök');
    strip(ladder);
  }

  for (let storey = 0; storey < building.storeys; storey++) {
    const F = GROUND + storey * STOREY;
    const tag = building.storeys > 1 ? `${storey + 1}. kat duvarları` : 'Duvarlar';
    const frames = [];
    stage(tag);
    sides.forEach(({ turn, spot }, side) => {
      const at = spot(0.075);
      const quaternion = Q(0, turn, 0);
      for (const { from, n, opening } of facade(building, side, storey)) {
        const to = from + n * MODULE;
        const [left, right] = opening ? [from + opening.start * MODULE, from + (opening.start + 2) * MODULE] : [];
        for (let course = 0; course < CLEAR / COURSE; course++) {
          const y = F + course * COURSE;
          const shifted = course % 2 === 1;
          if (opening && course >= opening.low && course < DOOR_TOP) {
            lay(from, left, y, shifted, at, quaternion);
            lay(right, to, y, shifted, at, quaternion);
          } else lay(from, to, y, shifted, at, quaternion);
        }
        if (!opening) continue;
        const [low, high] = [F + opening.low * COURSE, F + DOOR_TOP * COURSE];
        const lay3 = (u, y) => {
          const [x, z] = at(u);
          return [x, y, z];
        };
        for (const u of [left + 0.05, right - 0.05]) wood(high - 0.1 - low, lay3(u, (low + high - 0.1) / 2), quaternion.clone().multiply(UPRIGHT));
        const head = wood(right - left, lay3((left + right) / 2, high - 0.05), quaternion.clone().multiply(Q(QUARTER, 0, 0)));
        frames.push([head, lay3(left + 0.05, high - 0.1)], [head, lay3(right - 0.05, high - 0.1)]);
      }
    });
    stage(building.storeys > 1 ? `${storey + 1}. kat kasalarını çivile` : 'Kasaları çivile');
    frames.forEach(([of, at]) => nail(of, at));
  }

  if (building.clad) {
    for (let storey = 0; storey < building.storeys; storey++) {
      const F = GROUND + storey * STOREY;
      stage(building.storeys > 1 ? `${storey + 1}. kat dış cephe` : 'Dış cephe');
      sides.forEach(({ half, turn, spot }, side) => {
        const [dab, skin] = [spot(-0.004), spot(-0.0148)];
        const quaternion = Q(0, turn, 0);
        const sheet = (a, b, low, high) => {
          const u = (a + b) / 2;
          const y = F + (low + high) / 2;
          const [dx, dz] = dab(u);
          const glue = add({ kind: 'mortar', type: 'trowel', size: V(Math.min(0.4, (b - a) * 0.7), 0.008, Math.min(0.2, (high - low) * 0.6)), position: V(dx, y, dz), quaternion: quaternion.clone().multiply(Q(QUARTER, 0, 0)) });
          const [x, z] = skin(u);
          panel(b - a, high - low, [x, y, z], quaternion, { needs: [glue] });
        };
        let start = -half;
        for (const { from, opening } of facade(building, side, storey)) {
          if (!opening) continue;
          const [left, right] = [from + opening.start * MODULE, from + (opening.start + 2) * MODULE];
          for (const [a, b] of cut(start, left, 1.2)) sheet(a, b, 0, CLEAR);
          if (opening.low) sheet(left, right, 0, opening.low * COURSE);
          sheet(left, right, DOOR_TOP * COURSE, CLEAR);
          start = right;
        }
        for (const [a, b] of cut(start, half, 1.2)) sheet(a, b, 0, CLEAR);
      });
    }
  }
  return stages.filter((item) => item.slots.length);
}

/* ========================================================================== */
/* Menüdeki çizim                                                              */
/* ========================================================================== */

export function drawBuilding(canvas, building) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const [X, Z] = [building.w / 2, building.d / 2];
  const body = GROUND + building.storeys * STOREY;
  const peak = building.roof === 'flat' ? body + COURSE : body + 0.2 + Z * Math.tan(THREE.MathUtils.degToRad(building.slope));
  const flat = (x, y, z) => [x * 0.82 - z * 0.57, y + -(x * 0.26 + z * 0.4)];
  const corners = [];
  for (const x of [-X - 0.3, X + 0.3]) for (const z of [-Z - 0.3, Z + 0.3]) for (const y of [0, peak]) corners.push(flat(x, y, z));
  const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
  // Küçük bina küçük görünsün: ölçek belli bir boydan sonra daralır.
  const scale = Math.min((width - 16) / Math.max(7, Math.max(...xs) - Math.min(...xs)), (height - 14) / Math.max(5, Math.max(...ys) - Math.min(...ys)));
  const [mx, my] = [(Math.max(...xs) + Math.min(...xs)) / 2, Math.min(...ys)];
  const shape = (points, fill) => {
    ctx.beginPath();
    points.forEach((p, i) => {
      const [x, y] = flat(...p);
      ctx[i ? 'lineTo' : 'moveTo'](width / 2 + (x - mx) * scale, height - 7 - (y - my) * scale);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#1b1c1e';
    ctx.lineWidth = Math.max(1, width / 380);
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();
  };
  const [front, side] = building.clad ? ['#efcf62', '#d3b04a'] : ['#e9e7df', '#c9c6bb'];
  const wall = (face, a, b, low, high, fill) => shape(face ? [[X, low, a], [X, low, b], [X, high, b], [X, high, a]] : [[a, low, Z], [b, low, Z], [b, high, Z], [a, high, Z]], fill);
  for (let storey = 0; storey < building.storeys; storey++) {
    const F = GROUND + storey * STOREY;
    for (const [face, half, tone, index] of [[1, Z, side, 2], [0, X, front, 0]]) {
      wall(face, -half, half, F, F + CLEAR, tone);
      wall(face, -half, half, F + CLEAR, F + STOREY, face ? '#8d8f90' : '#a9abab');
      for (const { from, opening } of facade(building, index, storey)) if (opening) wall(face, from + opening.start * MODULE, from + (opening.start + 2) * MODULE, F + opening.low * COURSE, F + DOOR_TOP * COURSE, opening.door ? '#7a4f2a' : '#5b7f9b');
    }
  }
  if (building.roof === 'flat') {
    shape([[-X, body, -Z], [X, body, -Z], [X, body, Z], [-X, body, Z]], '#b9bbba');
    wall(1, -Z, Z, body, body + COURSE, '#c9c6bb');
    wall(0, -X, X, body, body + COURSE, '#e9e7df');
  } else {
    const [x, z, y] = [X + 0.2, Z + 0.3, body + 0.05];
    shape([[X, body, -Z], [X, body, Z], [X, peak, 0]], '#b98a55');
    shape([[-x, y, -z], [x, y, -z], [x, peak, 0], [-x, peak, 0]], '#c9a83f');
    shape([[-x, y, z], [x, y, z], [x, peak, 0], [-x, peak, 0]], '#e6c451');
  }
}
