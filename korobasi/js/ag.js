// Kor Obası çevrimiçi: tarayıcılar doğrudan bağlanır, odayı kuran cihaz oyunu yönetir.
// Ortak tanıştırma sunucusu (peerjs.com) yalnız iki tarafı buluşturur; oyun verisi oradan geçmez.
const yerel = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('tanis'), ADRES = yerel || 'wss://0.peerjs.com/peerjs?key=peerjs&version=1.5.4', ON = 'korobasi1-', ICE = yerel ? [] : [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const rast = (n, s = 'abcdefghijklmnopqrstuvwxyz0123456789') => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => s[b % s.length]).join('');
export const yeniKod = () => rast(5, 'ABCDEFGHJKLMNPRSTUVYZ23456789'), temizKod = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5), temizAd = s => String(s ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16);
class Tanis {
  ac(id) { return new Promise((ok, red) => { const w = this.w = new WebSocket(`${ADRES}&id=${id}&token=${rast(12)}`); let son = false; const bit = (f, v) => { if (!son) { son = true; clearTimeout(g); f(v); } }, g = setTimeout(() => { bit(red, new Error('sunucu')); w.close(); }, 10000); w.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.type == 'OPEN') { this.nab = setInterval(() => this.yolla({ type: 'HEARTBEAT' }), 5000); bit(ok); } else if (m.type == 'ID-TAKEN') bit(red, new Error('dolu')); else if (m.type == 'ERROR') bit(red, new Error('sunucu')); else this.gelen?.(m); }; w.onclose = () => { clearInterval(this.nab); bit(red, new Error('sunucu')); if (!this.olu) this.koptu?.(); }; }); }
  yolla(m) { if (this.w?.readyState == 1) this.w.send(JSON.stringify(m)); }
  kapat() { this.olu = true; clearInterval(this.nab); this.w?.close(); }
}
class Hat {
  constructor(tn, oteki, no) {
    Object.assign(this, { tn, oteki, no, bek: [] }); const p = this.p = new RTCPeerConnection({ iceServers: ICE }), k = this.k = p.createDataChannel('oyun', { negotiated: true, id: 1 }); k.binaryType = 'arraybuffer';
    k.onopen = () => this.acildi?.(); k.onclose = () => this.kapat(); k.onmessage = e => { if (typeof e.data != 'string') return this.ikili?.(e.data); if (e.data.length > 400000) return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m == 'object') this.mesaj?.(m); };
    p.onicecandidate = e => e.candidate && this.soyle('CANDIDATE', { candidate: e.candidate }); p.onconnectionstatechange = () => { if (p.connectionState == 'failed') this.kapat(); };
  }
  soyle(type, x) { this.tn.yolla({ type, dst: this.oteki, payload: { ...x, type: 'data', connectionId: this.no } }); }
  async cagir() { await this.p.setLocalDescription(); this.soyle('OFFER', { sdp: this.p.localDescription, label: this.no, serialization: 'raw', reliable: true }); }
  async al(m) { const x = m.payload; try { if (m.type == 'OFFER') { await this.p.setRemoteDescription(x.sdp); await this.p.setLocalDescription(); this.soyle('ANSWER', { sdp: this.p.localDescription }); } else if (m.type == 'ANSWER') await this.p.setRemoteDescription(x.sdp); else if (m.type == 'CANDIDATE') { if (!this.p.remoteDescription) return this.bek.push(x.candidate); await this.p.addIceCandidate(x.candidate); return; } for (const c of this.bek.splice(0)) await this.p.addIceCandidate(c); } catch { this.kapat(); } }
  yolla(m) { if (this.k.readyState == 'open') this.k.send(m instanceof ArrayBuffer ? m : JSON.stringify(m)); }
  kapat() { if (this.olu) return; this.olu = true; this.p.close(); this.gitti?.(); }
}
export class Oda { // kurucu
  async ac(kod) { this.kod = kod; this.hat = new Map(); const t = this.tn = new Tanis(); t.gelen = m => { const no = m.payload?.connectionId; if (!no) return; let h = this.hat.get(m.src + no); if (!h) { if (m.type != 'OFFER' || this.hat.size > 12) return; h = new Hat(t, m.src, no); this.hat.set(m.src + no, h); h.acildi = () => this.geldi?.(h); h.gitti = () => { this.hat.delete(m.src + no); this.ayrildi?.(h); }; const g = setTimeout(() => h.k.readyState != 'open' && h.kapat(), 25000); } h.al(m); }; t.koptu = () => { if (!this.olu) setTimeout(() => !this.olu && t.ac(ON + kod.toLowerCase()).catch(() => {}), 4000); }; await t.ac(ON + kod.toLowerCase()); }
  kapat() { this.olu = true; this.tn?.kapat(); for (const h of this.hat.values()) h.kapat(); }
}
export async function katil(kod) { const t = new Tanis(); await t.ac(ON + rast(14)); const h = new Hat(t, ON + kod.toLowerCase(), 'dc_' + rast(10)); return new Promise((ok, red) => { const g = setTimeout(() => { h.kapat(); red(new Error('ulasilamadi')); }, 20000); t.gelen = m => { if (m.type == 'EXPIRE') { clearTimeout(g); t.kapat(); h.kapat(); red(new Error('yok')); } else h.al(m); }; h.acildi = () => { clearTimeout(g); setTimeout(() => t.kapat(), 3000); ok(h); }; h.cagir(); }); }
