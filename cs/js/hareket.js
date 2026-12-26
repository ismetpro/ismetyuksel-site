// © İsmet Yüksel. Tüm hakları saklıdır.
// Yürüyüş fiziği: Source tarzı ivme, sürtünme, havada yön verme, eğilme, basamak. 1 birim = 1 inç = 0.0254 m

export const BIRIM = .0254, YARICAP = .3, BOY = 1.83, BOY_EGIK = 1.37, GOZ = 1.63, GOZ_EGIK = 1.17;
const YERCEKIMI = 800 * BIRIM, ZIPLA = 301.99 * BIRIM, SURTUNME = 5.2, IVME = 5.5, DUR = 80 * BIRIM, HAVA = 12, HAVA_HIZ = 30 * BIRIM, BASAMAK = .46;

export const yeniGovde = (x = 0, y = 0, z = 0, yaw = 0) => ({ x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, yer: true, egik: 0, yavas: 0, adim: 0, dustu: 0 });
export const gozY = o => GOZ + (GOZ_EGIK - GOZ) * o.egik;
export const boy = o => BOY + (BOY_EGIK - BOY) * o.egik;

/** g: {ileri, yan (-1..1), zipla, egil, yuru, donuk} hiz: birim/sn cinsinden silah hızı */
export function adim(o, g, dt, kati, hiz, sinir) {
  o.dustu = 0;
  const h = Math.hypot(o.vx, o.vy, o.vz) * dt, n = Math.min(6, Math.max(1, Math.ceil(h / .13)));
  for (let i = 0; i < n; i++) kucuk(o, g, dt / n, kati, hiz, sinir);
}

function kucuk(o, g, dt, K, hiz, sinir) {
  // eğilme: kalkarken tavan kontrolü
  if (g.egil) o.egik = Math.min(1, o.egik + dt / .16);
  else if (o.egik > 0) { const e = Math.max(0, o.egik - dt / .16), b = BOY + (BOY_EGIK - BOY) * e; if (!K.isin(o.x, o.y + 1, o.z, 0, 1, 0, b - .98)) o.egik = e; }
  let f = g.ileri || 0, s = g.yan || 0; const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
  if (g.donuk) f = s = 0;
  const si = Math.sin(o.yaw), co = Math.cos(o.yaw), wx = -si * f + co * s, wz = -co * f - si * s;
  let en = hiz * BIRIM * (1 - .66 * o.egik) * (g.yuru && o.egik < .5 ? .52 : 1) * (1 - o.yavas);
  o.yavas = Math.max(0, o.yavas - dt * 1.1);
  if (g.zipla && o.yer && !g.donuk) { o.vy = ZIPLA; o.yer = false; o.zipladi = true; }
  if (o.yer) {
    const v = Math.hypot(o.vx, o.vz); if (v > 0) { const k = Math.max(0, v - Math.max(v, DUR) * SURTUNME * dt) / v; o.vx *= k; o.vz *= k; }
    hizlan(o, wx, wz, en * Math.min(1, l), IVME * Math.max(en, 250 * BIRIM * .6), dt); o.vy = 0;
  } else {
    const ist = Math.min(en * Math.min(1, l), HAVA_HIZ), w = Math.hypot(wx, wz);
    if (w > 0) { const dx = wx / w, dz = wz / w, ek = ist - (o.vx * dx + o.vz * dz); if (ek > 0) { const a = Math.min(ek, HAVA * en * dt); o.vx += dx * a; o.vz += dz * a; } }
    o.vy -= YERCEKIMI * dt;
  }
  const x0 = o.x, y0 = o.y, z0 = o.z, vx0 = o.vx, vz0 = o.vz, yerde = o.yer, H = boy(o);
  o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
  if (sinir) { o.x = Math.min(sinir[1], Math.max(sinir[0], o.x)); o.z = Math.min(sinir[3], Math.max(sinir[2], o.z)); }
  let r = coz(o, K, H), zemin = r.zemin;
  // basamak: duvara takıldıysa yukarı kaldırıp yeniden dene
  if (yerde && r.duvar) {
    const ix = vx0 * dt, iz = vz0 * dt, il = Math.hypot(ix, iz), gx = o.x - x0, gz = o.z - z0;
    if (il > 1e-5 && (gx * ix + gz * iz) / il < il * .75) {
      const t = { ...o, x: x0, y: y0 + BASAMAK, z: z0, vx: vx0, vy: 0, vz: vz0 };
      if (!K.kapsul(t.x, t.y, t.z, H, YARICAP - .02)) {
        t.x += ix; t.z += iz; const q = coz(t, K, H), d = (t.x - x0) * ix + (t.z - z0) * iz;
        if (!q.duvar || d > (gx * ix + gz * iz) + 1e-7) { const y = altBul(K, t.x, t.y, t.z, BASAMAK * 1.05); if (y !== null && y > y0 + .02 && y - y0 < BASAMAK + .01) { o.x = t.x; o.z = t.z; o.y = y; o.vx = vx0; o.vz = vz0; coz(o, K, H); zemin = true; } }
      }
    }
  }
  if (!zemin && yerde && o.vy <= 0) { const y = altBul(K, o.x, o.y + .1, o.z, BASAMAK + .1); if (y !== null) { o.y = y; o.vy = 0; zemin = true; } }
  if (zemin && !yerde) { o.dustu = Math.max(o.dustu, -Math.min(0, r.vy)); }
  if (o.vy > 1) zemin = false;
  o.yer = zemin; if (zemin && o.vy < 0) o.vy = 0;
  if (o.y < -12) { o.y = 3; o.vy = 0; }
  if (o.yer) o.adim += Math.hypot(o.x - x0, o.z - z0);
}

function hizlan(o, wx, wz, ist, ivme, dt) {
  const w = Math.hypot(wx, wz); if (!w) return; const dx = wx / w, dz = wz / w, ek = ist - (o.vx * dx + o.vz * dz); if (ek <= 0) return;
  const a = Math.min(ek, ivme * dt); o.vx += dx * a; o.vz += dz * a;
}

const R = { zemin: false, duvar: false, vy: 0 };
function coz(o, K, H) {
  R.zemin = R.duvar = false; R.vy = o.vy;
  for (let i = 0; i < 5; i++) {
    let en = 0, ax = 0, ay = 0, az = 0;
    K.kapsul(o.x, o.y, o.z, H, YARICAP, (x, y, z, d) => { if (d > en) { en = d; ax = x; ay = y; az = z; } });
    if (en < 1e-4) break;
    if (ay > .7) { R.zemin = true; o.y += Math.min(en / ay, .3); if (o.vy < 0) o.vy = 0; continue; }      // yürünebilir eğim: yana kaydırma
    if (ay > 0 && ay <= .7) { const k = Math.hypot(ax, az); if (k > .05) { R.duvar = true; o.x += ax * en; o.y += ay * en * .3; o.z += az * en; } } else { if (ay > -.7) R.duvar = true; o.x += ax * en; o.y += ay * en; o.z += az * en; }
    const v = o.vx * ax + o.vy * ay + o.vz * az; if (v < 0) { o.vx -= ax * v; o.vy -= ay * v; o.vz -= az * v; if (ay > 0 && o.yer && o.vy > 0) o.vy = 0; }
  }
  return R;
}

/** ayak altındaki en yüksek zemin (5 ışın); yok: null */
export function altBul(K, x, y, z, mes) {
  let en = null; for (const [a, b] of [[0, 0], [.18, 0], [-.18, 0], [0, .18], [0, -.18]]) { const h = K.isin(x + a, y + .02, z + b, 0, -1, 0, mes + .02); if (h && h.ny > .7) { const q = y + .02 - h.t; if (en === null || q > en) en = q; } } return en;
}
