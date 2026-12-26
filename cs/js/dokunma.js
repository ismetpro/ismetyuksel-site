// © İsmet Yüksel. Tüm hakları saklıdır.
// Telefon ve tablet: sol başparmak yürütür, sağ başparmak bakar, düğmeler ateş eder. Tam ekran ve ekranı açık tutma da burada.

import { S } from './silahlar.js';
import { sesBaslat } from './ses.js';

const ua = navigator.userAgent, $ = i => document.getElementById(i), sim = () => performance.now() / 1000;
export const DOKUN = matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
document.documentElement.classList.toggle('dk', DOKUN);

const CAP = 52, aci = a => { a %= 6.283185; return a > Math.PI ? a - 6.283185 : a < -Math.PI ? a + 6.283185 : a; };
const yaz = (e, k, v) => { if (e[k] !== v) e[k] = v; };

export class Dokunma {
  constructor(oyun) {
    this.o = oyun; this.k = $('dokun'); this.c = $('d-cubuk'); this.p = new Map(); this.ileri = this.yan = 0; this.yavas = this.egil = false; this.sur = 1; this.k.hidden = false; this.birak();
    const s = this.sinyal = new AbortController(), o = { signal: s.signal }, k = this.k, tik = e => e.target.closest?.('[data-tik]');
    k.addEventListener('pointerdown', e => { if (!tik(e)) this.bas(e); }, o); k.addEventListener('pointermove', e => this.kay(e), o);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) k.addEventListener(t, e => this.kalk(e), o);
    k.addEventListener('touchstart', e => { if (!tik(e)) e.preventDefault(); }, { ...o, passive: false }); k.addEventListener('contextmenu', e => e.preventDefault(), o);
    // tarayıcı sesi ve tam ekranı yalnız dokunuşla açar
    addEventListener('pointerup', () => { sesBaslat(); if (!this.tam) { this.tam = true; tamEkran(); } }, o);
    $('h-silahlar').addEventListener('pointerdown', e => { const d = e.target.closest('[data-k]'); if (d) { e.preventDefault(); oyun.sec(+d.dataset.k); } }, o);
    $('h-tablo').addEventListener('click', () => oyun.hud.tablo(false), o);
    $('d-satin').onclick = () => oyun.hud.satin(true); $('d-menu').onclick = () => oyun.hud.menu(true); $('d-skor').onclick = () => oyun.hud.tablo($('h-tablo').hidden); $('d-sohbet').onclick = () => oyun.hud.yaz();
    $('d-sohbet').hidden = !!oyun.hud.tek;
  }

  // ---------------------------------------------------------------- parmaklar
  bas(e) {
    if (e.pointerType === 'mouse' && e.button) return; e.preventDefault(); try { this.k.setPointerCapture(e.pointerId); } catch { /* parmak çoktan kalktı */ }
    const o = this.o, d = e.target.closest?.('button'), ad = d?.id.slice(2), p = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, bas: e.timeStamp, d, tur: ad || 'bak' }; this.p.set(e.pointerId, p); d?.classList.add('basili');
    if (ad === 'ates') o.basFare(0); else if (ad === 'durbun') { if (o.slot === 4) o.basFare(2); else o.sag(); } else if (ad === 'zipla') o.tus.add('Space'); else if (ad === 'egil') this.egil = !this.egil; else if (ad === 'doldur') { if (o.canli()) o.doldur(); } else if (ad === 'birak') o.bas('KeyG'); else if (ad === 'kullan') { o.tus.add('KeyE'); o.bas('KeyE'); }
    else if (o.canli() && e.clientX < innerWidth * .42 && ![...this.p.values()].some(q => q.tur === 'cubuk')) { p.tur = 'cubuk'; this.c.classList.add('basili'); this.cubuk(p); }
  }
  kay(e) {
    const p = this.p.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y, dt = Math.max(1, e.timeStamp - p.t); p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
    if (p.tur === 'cubuk') return this.cubuk(p); if (p.tur !== 'bak' && p.tur !== 'ates' && p.tur !== 'durbun') return;
    const hizli = 1 + Math.min(1, Math.hypot(dx, dy) / dt / 1.6) * .6; this.bakT = sim(); this.o.bak(dx, dy, .0052 * this.o.a.dokHassas * hizli * this.sur * this.o.v.kam.fov / this.o.a.fov);
  }
  kalk(e) {
    const p = this.p.get(e.pointerId), o = this.o; if (!p) return; this.p.delete(e.pointerId); p.d?.classList.remove('basili');
    if (p.tur === 'cubuk') this.cubuk(null); else if (p.tur === 'ates') o.cekFare(0); else if (p.tur === 'durbun') o.cekFare(2); else if (p.tur === 'zipla') o.tus.delete('Space'); else if (p.tur === 'kullan') { o.tus.delete('KeyE'); o.kul(false); }
    else if (p.tur === 'bak' && !o.canli() && e.timeStamp - p.bas < 250 && Math.hypot(p.x - p.x0, p.y - p.y0) < 12) o.izleSonraki();
  }
  /** çubuk parmağın değdiği yerde belirir; azıcık itmek sessiz yürütür */
  cubuk(p) {
    const c = this.c; if (!p) { this.ileri = this.yan = 0; this.yavas = false; c.classList.remove('basili'); c.style.transform = c.firstElementChild.style.transform = ''; return; }
    let dx = p.x - p.x0, dy = p.y - p.y0; const L = Math.hypot(dx, dy); if (L > CAP) { p.x0 += dx * (1 - CAP / L); p.y0 += dy * (1 - CAP / L); dx *= CAP / L; dy *= CAP / L; }
    const l = Math.min(1, L / CAP), var_ = l > .16; this.yan = var_ ? dx / Math.hypot(dx, dy) : 0; this.ileri = var_ ? -dy / Math.hypot(dx, dy) : 0; this.yavas = var_ && l < .6;
    c.style.transform = `translate(${p.x0 - c.offsetLeft - c.offsetWidth / 2}px,${p.y0 - c.offsetTop - c.offsetHeight / 2}px)`; c.firstElementChild.style.transform = `translate(${dx}px,${dy}px)`;
  }
  birak() { const o = this.o; for (const p of this.p.values()) p.d?.classList.remove('basili'); this.p.clear(); this.cubuk(null); o.fare = [0, 0, 0]; o.tus.delete('Space'); o.tus.delete('KeyE'); }
  yeni() { this.egil = false; }

  // ---------------------------------------------------------------- kare
  kare(dt, t, canli, w) {
    const o = this.o, h = o.hud, ac = h.acik() || !$('h-tablo').hidden && h.m?.faz === 'bitti'; if (ac && this.p.size) this.birak(); yaz(this.k, 'hidden', ac); if (ac) return;
    if (canli !== this.canliydi) { this.canliydi = canli; this.k.classList.toggle('olu', !canli); if (!canli) { this.birak(); this.egil = false; } }
    const silah = canli && o.slot < 3 && w && !w.yakin; yaz($('d-durbun'), 'hidden', !((silah && w.zoom) || (canli && o.slot === 4))); $('d-durbun').classList.toggle('kisa', o.slot === 4); yaz($('d-doldur'), 'hidden', !silah); yaz($('d-birak'), 'hidden', !(silah || (canli && o.slot === 5)));
    const e = canli ? h.eylem || '' : ''; if (e !== this.ey) { this.ey = e; $('d-kullan').textContent = e; $('d-kullan').hidden = !e; if (!e) { o.tus.delete('KeyE'); if (o.slot !== 5) o.kul(false); } }
    yaz($('d-satin'), 'hidden', !(canli && h.m?.sat - (t - o.macT) > 0)); if (this.egil !== this.egY) { this.egY = this.egil; $('d-egil').setAttribute('aria-pressed', this.egil); }
    // tek atımlı silah: basılı tutunca arka arkaya
    if (o.fare[0] && silah && !w.oto && t - o.sonAtis > Math.max(60 / w.rpm, .2)) o.tikT = t;
    this.sur = 1; if (o.a.yardim && canli && (silah || o.slot === 3)) this.nisan(dt, t);
  }
  /** nişan yardımı: rakibin üstünde bakış yavaşlar, bakarken ya da ateş ederken nişan hafifçe rakibe kayar */
  nisan(dt, t) {
    const o = this.o, g = o.g, [x, y, z] = o.kulak(); if (o.korS && t - o.korT < o.korS * .8) return; let en = null, eo = 1;
    for (const q of o.kisi.values()) {
      if (!q.p || !q.sag || q.takim === o.takim || q.id === o.id) continue; const dx = q.p[0] - x, dy = q.p[1] + 1.22 - .4 * (q.egik || 0) - y, dz = q.p[2] - z, m = Math.hypot(dx, dz); if (m > 55 || m < .5) continue;
      const a = aci(Math.atan2(-dx, -dz) - g.yaw), b = Math.atan2(dy, m) - g.pitch, sinir = Math.min(.17, Math.max(.045, .75 / m)), r = Math.hypot(a, b * .8) / sinir; if (r < eo) { eo = r; en = [a, b, x + dx, y + dy, z + dz]; }
    }
    if (!en || !o.K.acik(x, y, z, en[2], en[3], en[4])) return; for (const s of o.sisler) { const ux = en[2] - x, uy = en[3] - y, uz = en[4] - z, k = Math.max(0, Math.min(1, ((s.x - x) * ux + (s.y - y) * uy + (s.z - z) * uz) / (ux * ux + uy * uy + uz * uz))); if (Math.hypot(x + ux * k - s.x, y + uy * k - s.y, z + uz * k - s.z) < 2.6) return; }
    this.sur = .5 + .4 * eo; const ates = o.fare[0], bak = t - (this.bakT || 0) < .12; if (!ates && !bak) return; const k = 1 - Math.exp(-(ates ? 4 : 1.4) * dt); g.yaw = aci(g.yaw + en[0] * k); if (Math.abs(en[1]) > .012) g.pitch += en[1] * k * .8;
  }
  kapat() { this.birak(); this.sinyal.abort(); this.k.hidden = true; }
}

// ================================================================ ekran
let kilit = null, istenen = false;
export async function tamEkran() { if (!DOKUN) return; try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { /* bu tarayıcıda yok */ } }
export function tamEkranBirak() { try { screen.orientation?.unlock?.(); } catch { /* yok */ } if (DOKUN && document.fullscreenElement) document.exitFullscreen().catch(() => { }); }
/** maç sürerken telefon ekranı kapanmasın */
export async function uyanik(v) { istenen = v && DOKUN; if (!istenen) { kilit?.release().catch(() => { }); kilit = null; return; } try { kilit = await navigator.wakeLock?.request('screen') ?? null; if (!istenen) uyanik(false); } catch { /* izin yok */ } }
document.addEventListener('visibilitychange', () => { if (istenen && !document.hidden) uyanik(true); });
