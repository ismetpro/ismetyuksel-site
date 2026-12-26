// © İsmet Yüksel. Tüm hakları saklıdır.
// Lobiler. Tarayıcılar birbirine doğrudan bağlanır; lobiyi kuran cihaz oyunu yönetir, ayrılırsa sıradaki devralır.
// Ortak tanıştırma sunucusu yalnız bağlantıyı kurar; oyun verisi oradan geçmez.

const ADRES = 'wss://0.peerjs.com/peerjs?key=peerjs&version=1.5.4', ON = 'ismetcs1-', ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
export const ACIK = ['ACIK1', 'ACIK2', 'ACIK3', 'ACIK4', 'ACIK5', 'ACIK6'];
const bekle = ms => new Promise(r => setTimeout(r, ms)), simdi = () => performance.now();
const rast = (n, s) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => s[b % s.length]).join(''), KUCUK = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const temizAd = s => String(s ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
export const temizKod = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const kimlik = kod => ON + kod.toLowerCase();

class Tanis {
  constructor(id) { this.id = id; this.jeton = rast(12, KUCUK); this.olu = false; this.hat = new Map(); }
  ac() {
    return new Promise((ok, red) => {
      let bitti = false, canli = false; const son = (f, v) => { if (!bitti) { bitti = true; clearTimeout(gec); f(v); } }, gec = setTimeout(() => { son(red, new Error('tanis')); w.close(); }, 9000), w = this.w = new WebSocket(`${ADRES}&id=${this.id}&token=${this.jeton}`);
      w.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.type === 'OPEN') { canli = true; clearInterval(this.nabiz); this.nabiz = setInterval(() => this.yolla({ type: 'HEARTBEAT' }), 5000); son(ok, true); } else if (m.type === 'ID-TAKEN') { son(ok, false); w.close(); } else if (m.type === 'ERROR' || m.type === 'INVALID-KEY') { son(red, new Error('tanis')); w.close(); } else this.gelen?.(m); };
      w.onclose = () => { son(red, new Error('tanis')); if (canli) { clearInterval(this.nabiz); if (!this.olu) this.kapandi?.(); } };
    });
  }
  yolla(m) { if (this.w?.readyState === 1) this.w.send(JSON.stringify(m)); }
  kapat() { this.olu = true; clearInterval(this.nabiz); this.w?.close(); }
}

class Hat {
  constructor(t, oteki) {
    this.t = t; this.oteki = oteki; this.ad = 'dc_' + rast(10, KUCUK); this.sira = []; this.say = 0; this.bas = 0; const pc = this.pc = new RTCPeerConnection({ iceServers: ICE });
    this.saglam = pc.createDataChannel('s', { negotiated: true, id: 1 }); this.hizli = pc.createDataChannel('h', { negotiated: true, id: 2, ordered: false, maxRetransmits: 0 });
    for (const c of [this.saglam, this.hizli]) c.onmessage = e => { if (simdi() - this.bas > 1000) { this.bas = simdi(); this.say = 0; } if (++this.say > 700 || typeof e.data !== 'string' || e.data.length > 16000) return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m === 'object') this.mesaj?.(m); };
    this.saglam.onopen = () => this.acildi?.(); this.saglam.onclose = () => this.kapat(); pc.onicecandidate = e => { if (e.candidate) this.soyle('CANDIDATE', { candidate: e.candidate }); }; pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.kapat(); };
  }
  soyle(type, p) { this.t.yolla({ type, dst: this.oteki, payload: { ...p, type: 'data', connectionId: this.ad } }); }
  async cagir() { await this.pc.setLocalDescription(); this.soyle('OFFER', { sdp: this.pc.localDescription, label: this.ad, serialization: 'raw', reliable: true }); }
  async al(m) { if (m.type === 'CANDIDATE') { const c = m.payload.candidate; if (this.pc.remoteDescription) await this.pc.addIceCandidate(c); else if (this.sira.length < 40) this.sira.push(c); return; } await this.pc.setRemoteDescription(m.payload.sdp); for (const c of this.sira.splice(0)) await this.pc.addIceCandidate(c).catch(() => { }); if (m.type === 'OFFER') { await this.pc.setLocalDescription(); this.soyle('ANSWER', { sdp: this.pc.localDescription }); } }
  yolla(m, hizli) { const c = hizli ? this.hizli : this.saglam; if (c.readyState !== 'open' || c.bufferedAmount > (hizli ? 3e4 : 2e6)) return; try { c.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch { /* hat kapanıyor */ } }
  kapat() { if (this.kapali) return; this.kapali = true; this.pc.close(); this.bitti?.(); }
}

/** Kurulan ya da katılınan lobi. Olaylar: mesaj(kim, m), geldi(kim, ad), gitti(kim), koptu(), bilgi() -> tarayıcı listesinde görünecek özet */
export class Oda {
  constructor(kod) { this.kod = kod; this.sahip = false; this.no = 0; this.hatlar = new Map(); this.sayac = 1; }

  // ---- sahip
  static async kur(kod, bilgi) {
    const o = new Oda(kod); o.sahip = true; o.no = 'ben'; o.bilgi = bilgi; o.kapi = new Map(); o.ts = new Map(); return await o.kapiAc(kod, true) ? o : null;
  }
  /** lobiyi verilen adreste de dinler; tek değilse adres boşalana kadar dener */
  async kapiAc(kod, tek) {
    const o = this, kapi = o.kapi, t = new Tanis(kimlik(kod)); for (let i = 0; ; i++) { let r = false; try { r = await t.ac(); } catch (e) { if (tek) throw e; } if (o.kapali) { t.kapat(); return false; } if (r) break; if (tek) return false; if (i > 30) return false; await bekle(5000); } o.ts.set(kod, t);
    t.gelen = m => {
      if (!m.src || !m.payload) return; let h = kapi.get(m.src);
      if (m.type === 'OFFER' && !h) { if (kapi.size > 40) return; h = new Hat(t, m.src); kapi.set(m.src, h); const gec = setTimeout(() => { if (!h.no && !h.bakan) h.kapat(); }, 20000); h.mesaj = n => o.duy(h, n); h.bitti = () => { clearTimeout(gec); kapi.delete(m.src); if (h.no && o.hatlar.get(h.no) === h) { o.hatlar.delete(h.no); o.gitti?.(h.no); } }; }
      if (h && (m.type === 'OFFER' || m.type === 'CANDIDATE')) h.al(m).catch(() => h.kapat());
    };
    t.kapandi = async () => { for (let i = 0; !o.kapali; i++) { await bekle(Math.min(20000, 1500 * (i + 1))); if (o.kapali || t.olu) return; try { if (await t.ac()) return; } catch { /* internet yok */ } } };
    return true;
  }
  /** yalnız bu adres açık kalır */
  kapiKapat(haric) { for (const [k, t] of this.ts) if (k !== haric) { this.ts.delete(k); setTimeout(() => t.kapat(), 4000); } }
  duy(h, m) {
    if (this.kapali) return;
    if (m.t === 'bak') { h.bakan = true; h.yolla({ t: 'bilgi', ...this.bilgi() }); return; }
    if (m.t === 'gir' && !h.no) { const b = this.bilgi(); if (b.kisi >= 6) { h.yolla({ t: 'dolu' }); return; } const no = Number.isInteger(m.no) && m.no > 0 && !this.hatlar.has(m.no) ? m.no : null; h.no = no ?? this.sayac; this.sayac = Math.max(this.sayac, h.no) + 1; this.hatlar.set(h.no, h); h.yolla({ t: 'girdin', no: h.no }); this.geldi?.(h.no, temizAd(m.ad) || 'Oyuncu ' + h.no); return; }
    if (m.t === 'nabiz') return h.yolla(m, true);
    if (h.no) this.mesaj?.(h.no, m);
  }
  duyur() { const b = { t: 'bilgi', ...this.bilgi() }; for (const h of this.kapi.values()) if (h.bakan && !h.no) h.yolla(b); }

  // ---- konuk; hat: listedeyken açılmış hat varsa yeniden kullanılır
  static async gir(kod, ad, istenen, hat) {
    const o = new Oda(kod); let t = null, h = hat; if (!h || h.kapali) { t = new Tanis(ON + 'p-' + rast(16, KUCUK)); if (!await t.ac()) return 'yok'; h = new Hat(t, kimlik(kod)); }
    const r = await new Promise(ok => {
      let cevap = !!hat; const a = setTimeout(() => { if (!cevap) ok('yok'); }, 8000), b = setTimeout(() => ok('engel'), 15000), son = v => { clearTimeout(a); clearTimeout(b); ok(v); };
      if (t) t.gelen = m => { if (m.type === 'EXPIRE' && !cevap) return son('yok'); if (m.src !== h.oteki || !m.payload) return; if (m.type === 'ANSWER') cevap = true; if (m.type === 'ANSWER' || m.type === 'CANDIDATE') h.al(m).catch(() => son('engel')); };
      const iste = () => h.yolla({ t: 'gir', ad, no: istenen }); h.acildi = iste; h.bitti = () => son(cevap ? 'engel' : 'yok');
      h.mesaj = m => { if (m.t === 'dolu') return son('dolu'); if (m.t !== 'girdin') return; o.no = m.no; o.h = h; h.mesaj = n => { o.duyuldu = simdi(); if (n.t === 'nabiz') { o.gecikme = simdi() - n.z; return; } o.mesaj ? o.mesaj('ben', n) : (o.erken ??= []).push(n); }; h.bitti = () => { if (!o.kapali) { clearInterval(o.saat); o.koptu?.(); } }; son('tamam'); };
      if (hat && !hat.kapali) iste(); else h.cagir().catch(() => son('engel'));
    });
    if (t) t.kapat(); if (r !== 'tamam') { h.bitti = null; h.kapat(); return r; }
    o.duyuldu = simdi(); o.saat = setInterval(() => { h.yolla({ t: 'nabiz', z: simdi() }, true); if (document.hidden) o.duyuldu = simdi(); else if (simdi() - o.duyuldu > 7000) h.kapat(); }, 1000); return o;
  }
  dinle(f) { this.mesaj = f; for (const m of this.erken || []) f('ben', m); this.erken = null; }

  // ---- ortak
  yolla(kime, m, hizli) { if (this.sahip) this.hatlar.get(kime)?.yolla(m, hizli); else this.h.yolla(m, hizli); }
  yay(m, hizli) { const s = JSON.stringify(m); for (const h of this.hatlar.values()) h.yolla(s, hizli); }
  at(no) { const h = this.hatlar.get(no); if (h) { h.yolla({ t: 'atildin' }); setTimeout(() => h.kapat(), 300); } }
  kapat() { if (this.kapali) return; this.kapali = true; clearInterval(this.saat); if (this.h) { this.h.yolla({ t: 'cikti' }); const h = this.h; h.bitti = null; setTimeout(() => h.kapat(), 60); } for (const h of this.kapi?.values() || []) { h.bitti = null; h.kapat(); } for (const t of this.ts?.values() || []) t.kapat(); }
}

/** Açık lobileri canlı izler: degisti([{kod, ...bilgi, hat}]) */
export class Liste {
  constructor(degisti) { this.degisti = degisti; this.l = new Map(); this.ac(); }
  async ac() {
    const t = this.t = new Tanis(ON + 'p-' + rast(16, KUCUK)); try { await t.ac(); } catch { this.hata = true; this.degisti([]); return; } if (this.bitti) return t.kapat(); if (!globalThis.RTCPeerConnection) { t.kapat(); this.hata = true; this.degisti([]); return; } this.h = new Map(); this.hazir = 0;
    t.gelen = m => { const kod = [...this.h].find(([, h]) => h.oteki === m.src)?.[0], h = kod && this.h.get(kod); if (!h) return; if (m.type === 'EXPIRE') { h.kapat(); return; } if (m.payload && (m.type === 'ANSWER' || m.type === 'CANDIDATE')) h.al(m).catch(() => h.kapat()); };
    const tara = () => { if (this.bitti || document.hidden) return; for (const kod of ACIK) if (!this.h.has(kod)) this.sor(kod); }; tara(); this.saat = setInterval(tara, 10000); setTimeout(() => { this.hazir = 1; if (!this.bitti) this.bildir(); }, 5200);
  }
  sor(kod) { const h = new Hat(this.t, kimlik(kod)); this.h.set(kod, h); h.acildi = () => h.yolla({ t: 'bak' }); const g = setTimeout(() => h.kapat(), 9000); h.mesaj = m => { if (m.t === 'bilgi') { clearTimeout(g); this.l.set(kod, { ...m, kod, hat: h }); this.bildir(); } }; h.bitti = () => { clearTimeout(g); if (this.h.get(kod) === h) this.h.delete(kod); if (this.l.delete(kod)) this.bildir(); }; h.cagir().catch(() => h.kapat()); }
  bildir() { this.degisti([...this.l.values()]); }
  kapat(haric) { if (this.bitti) return; this.bitti = true; clearInterval(this.saat); for (const h of this.h?.values() || []) if (h !== haric) { h.bitti = null; h.kapat(); } if (this.t) setTimeout(() => this.t.kapat(), haric ? 4000 : 0); }
}
export const yeniKod = () => rast(5, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
