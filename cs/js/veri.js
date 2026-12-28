// © İsmet Yüksel. Tüm hakları saklıdır.
// Sıkıştırılmış paketleri açar.
const TIP = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, f32: Float32Array };
export const KOK = new URL('../veri/', import.meta.url).href;

/** kısa süreli ağ kesintisinde iki kez daha dener */
async function getir(yol) { for (let i = 0; ; i++) { try { const r = await fetch(KOK + yol); if (r.ok) return r; throw new Error(`${yol}: ${r.status}`); } catch (e) { if (i > 1) throw e; await new Promise(t => setTimeout(t, 500 * (i + 1))); } } }

export async function paket(yol, ilerle) {
  const r = await getir(yol);
  let govde = r.body;
  if (ilerle) { const top = +r.headers.get('content-length') || 0; let n = 0; govde = govde.pipeThrough(new TransformStream({ transform(p, c) { n += p.byteLength; if (top) ilerle(Math.min(1, n / top)); c.enqueue(p); } })); }
  const b = await new Response(govde.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o = 4 + n;
  for (const [k, [t, u, y]] of Object.entries(h.d)) h[k in h ? k + 'D' : k] = new TIP[t](b, o + y, u); delete h.d; return h;
}
export const json = async yol => (await getir(yol)).json();

/** harita paketinden çarpışma ve yürüme verisi (çizim gerekmez) */
export async function haritaVeri(no, ilerle) {
  const { Kati, Ag } = await import('./carpisma.js'), h = await paket(`harita/${no}.bin`, ilerle), n = h.ct.length, T = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = h.ct[i] * 3, x = h.cp[k] / 65535 * 112 - 56, y = h.cp[k + 1] / 65535 * 112 - 56, z = h.cp[k + 2] / 65535 * 56 - 8; T[i * 3] = x; T[i * 3 + 1] = z; T[i * 3 + 2] = -y; }
  return { h, kati: new Kati(T, h.cc), ag: new Ag(h.nav), pts: h.pts };
}
