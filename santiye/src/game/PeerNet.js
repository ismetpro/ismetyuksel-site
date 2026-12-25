/**
 * Sunucusuz oda: tarayıcılar WebRTC ile doğrudan bağlanır. Ortak buluşma sunucusu
 * (PeerJS) yalnızca tanıştırır, oyun verisi oradan geçmez. Arayüzü Net ile aynıdır.
 */
const MEET = 'wss://0.peerjs.com/peerjs?key=peerjs&version=1.5.4';
const PREFIX = 'santiye2-';
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const MAX_PLAYERS = 8;
/** Uzun mesajlar (katılırken bütün saha) bu boyda parçalanır. */
const PIECE = 15000;
const MAX_FROM_GUEST = 1e6;
const MAX_FROM_HOST = 16e6;
const MAX_PENDING = 12e6;

const random = (length, set = 'abcdefghijklmnopqrstuvwxyz0123456789') => Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => set[byte % set.length]).join('');
const newCode = () => random(4, 'ABCDEFGHJKLMNPQRSTUVWXYZ');

/** Buluşma sunucusundaki bir adres. */
class Meeting {
  constructor(id) {
    this.id = id;
    this.token = random(12);
    this.closed = false;
    this.onMessage = () => {};
    this.onLost = () => {};
  }

  /** @returns {Promise<boolean>} false: adres başkasında */
  open() {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(`${MEET}&id=${this.id}&token=${this.token}`);
      this.socket = socket;
      let live = false;
      const fail = () => reject(new Error('Oda servisine ulaşılamadı. İnternet bağlantını kontrol et.'));
      const late = setTimeout(() => {
        fail();
        socket.close();
      }, 10000);
      socket.onmessage = ({ data }) => {
        let message;
        try {
          message = JSON.parse(data);
        } catch {
          return;
        }
        if (message.type === 'OPEN') {
          live = true;
          clearTimeout(late);
          clearInterval(this.beat);
          this.beat = setInterval(() => this.send({ type: 'HEARTBEAT' }), 5000);
          resolve(true);
        } else if (message.type === 'ID-TAKEN') {
          resolve(false);
          socket.close();
        } else if (message.type === 'ERROR' || message.type === 'INVALID-KEY') {
          fail();
          socket.close();
        } else this.onMessage(message);
      };
      socket.onclose = () => {
        clearTimeout(late);
        fail();
        if (!live) return;
        clearInterval(this.beat);
        if (!this.closed) this.onLost();
      };
    });
  }

  send(message) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  close() {
    this.closed = true;
    clearInterval(this.beat);
    this.socket?.close();
  }
}

/** İki tarayıcı arasındaki güvenilir, sıralı hat. */
class Link {
  constructor(meeting, other, limit) {
    Object.assign(this, { meeting, other, limit, name: `dc_${random(10)}`, waiting: [], parts: [], size: 0, closed: false, id: 0 });
    this.onOpen = () => {};
    this.onMessage = () => {};
    this.onClose = () => {};
    this.peer = new RTCPeerConnection({ iceServers: ICE });
    this.channel = this.peer.createDataChannel('s', { negotiated: true, id: 1 });
    this.channel.onopen = () => this.onOpen();
    this.channel.onclose = () => this.close();
    this.channel.onmessage = ({ data }) => this.collect(data);
    this.peer.onicecandidate = ({ candidate }) => {
      if (candidate) this.tell('CANDIDATE', { candidate });
    };
    this.peer.onconnectionstatechange = () => {
      if (this.peer.connectionState === 'failed') this.close();
    };
  }

  tell(type, payload) {
    this.meeting.send({ type, dst: this.other, payload: { ...payload, type: 'data', connectionId: this.name } });
  }

  async offer() {
    await this.peer.setLocalDescription();
    this.tell('OFFER', { sdp: this.peer.localDescription, label: this.name, serialization: 'raw', reliable: true });
  }

  async take({ type, payload }) {
    if (type === 'CANDIDATE') {
      if (this.peer.remoteDescription) await this.peer.addIceCandidate(payload.candidate);
      else if (this.waiting.length < 40) this.waiting.push(payload.candidate);
      return;
    }
    await this.peer.setRemoteDescription(payload.sdp);
    for (const candidate of this.waiting.splice(0)) await this.peer.addIceCandidate(candidate).catch(() => {});
    if (type !== 'OFFER') return;
    await this.peer.setLocalDescription();
    this.tell('ANSWER', { sdp: this.peer.localDescription });
  }

  /** İlk karakter: '+' devamı var, '.' son parça. */
  collect(piece) {
    if (typeof piece !== 'string') return;
    this.size += piece.length;
    if (this.size > this.limit) return this.close();
    this.parts.push(piece.slice(1));
    if (piece[0] === '+') return;
    const text = this.parts.join('');
    this.parts = [];
    this.size = 0;
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (message && typeof message === 'object') this.onMessage(message);
  }

  /** @param {string} text JSON */
  send(text) {
    if (this.channel.readyState !== 'open') return;
    if (this.channel.bufferedAmount > MAX_PENDING) return this.close();
    try {
      for (let at = 0; at < text.length; at += PIECE) this.channel.send((at + PIECE < text.length ? '+' : '.') + text.slice(at, at + PIECE));
    } catch {
      this.close();
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.peer.close();
    this.onClose();
  }
}

export class PeerNet {
  constructor() {
    this.id = 1;
    this.code = null;
    /** Kurucuda: oyuncu no -> hat. Konukta yalnızca 1 (kurucu). */
    this.links = new Map();
    this.meeting = null;
    this.closed = false;
    this.onMessage = () => {};
    this.onPeer = () => {};
    this.onClose = () => {};
    // Sekme kapanınca karşı taraf zaman aşımını beklemesin.
    addEventListener('pagehide', () => this.close(), { once: true });
  }

  /** @param {string|null} code null: yeni oda kur */
  connect(code) {
    return code ? this.join(code.toUpperCase()) : this.host();
  }

  async host() {
    do {
      this.code = newCode();
      this.meeting = new Meeting(PREFIX + this.code.toLowerCase());
    } while (!(await this.meeting.open()));
    const { meeting } = this;
    const knocking = new Map();
    meeting.onMessage = (message) => {
      if (!message.src || !message.payload) return;
      let link = knocking.get(message.src);
      if (message.type === 'OFFER' && !link) {
        if (knocking.size > 24) return;
        link = new Link(meeting, message.src, MAX_FROM_GUEST);
        knocking.set(message.src, link);
        const late = setTimeout(() => link.id || link.close(), 20000);
        link.onMessage = (note) => this.heard(link, note);
        link.onClose = () => {
          clearTimeout(late);
          knocking.delete(message.src);
          if (link.id && this.links.delete(link.id) && !this.closed) this.onPeer(link.id, false);
        };
      }
      if (link && (message.type === 'OFFER' || message.type === 'CANDIDATE')) link.take(message).catch(() => link.close());
    };
    // Buluşma hattı koparsa oyun sürer; yeni gelenler için yeniden açılır.
    meeting.onLost = async () => {
      for (let wait = 1500; !this.closed; wait = Math.min(20000, wait * 2)) {
        await new Promise((resolve) => setTimeout(resolve, wait));
        if (this.closed || (await meeting.open().catch(() => false))) return;
      }
    };
    return { id: this.id, code: this.code };
  }

  /** Kurucu: bir konuktan gelen mesaj. */
  heard(link, message) {
    if (message.t === 'm' && link.id) return this.onMessage(link.id, message.d);
    if (message.t !== 'join' || link.id) return undefined;
    if (this.links.size >= MAX_PLAYERS - 1) {
      link.send(JSON.stringify({ t: 'full' }));
      return undefined;
    }
    this.nextId = (this.nextId ?? 1) + 1;
    link.id = this.nextId;
    this.links.set(link.id, link);
    link.send(JSON.stringify({ t: 'room', id: link.id }));
    this.onPeer(link.id, true);
    return undefined;
  }

  async join(code) {
    const meeting = new Meeting(`${PREFIX}p-${random(16)}`);
    this.meeting = meeting;
    if (!(await meeting.open())) throw new Error('Odaya bağlanılamadı, yeniden dene.');
    const link = new Link(meeting, PREFIX + code.toLowerCase(), MAX_FROM_HOST);
    let [answered, joined] = [false, false];
    try {
      await new Promise((resolve, reject) => {
        const missing = () => reject(new Error('Bu kodla açık bir oda yok.'));
        const blocked = () => reject(new Error('Odaya doğrudan bağlanılamadı. İkinizden biri başka bir ağdan (ör. telefon interneti) denesin.'));
        setTimeout(() => answered || missing(), 8000);
        setTimeout(blocked, 20000);
        meeting.onMessage = (message) => {
          if (message.type === 'EXPIRE' && !answered) return missing();
          if (message.src !== link.other || !message.payload) return undefined;
          if (message.type === 'ANSWER') answered = true;
          if (message.type === 'ANSWER' || message.type === 'CANDIDATE') link.take(message).catch(blocked);
          return undefined;
        };
        link.onOpen = () => link.send(JSON.stringify({ t: 'join' }));
        link.onClose = () => {
          (answered ? blocked : missing)();
          if (joined && !this.closed) this.onClose('Odayla bağlantı koptu ya da kurucu ayrıldı.');
        };
        link.onMessage = (message) => {
          if (message.t === 'm') this.onMessage(1, message.d);
          else if (message.t === 'full') reject(new Error('Oda dolu (en fazla 8 kişi).'));
          else if (message.t === 'room' && !joined) {
            joined = true;
            this.id = message.id;
            this.code = code;
            this.links.set(1, link);
            resolve();
          }
        };
        link.offer().catch(blocked);
      });
    } catch (error) {
      this.close();
      link.close();
      throw error;
    }
    meeting.close();
    return { id: this.id, code };
  }

  /** @param {number} [to] 0: herkes (konukta her zaman kurucu) */
  send(data, to = 0) {
    const text = JSON.stringify({ t: 'm', d: data });
    if (to && this.id === 1) this.links.get(to)?.send(text);
    else for (const link of [...this.links.values()]) link.send(text);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.meeting?.close();
    for (const link of [...this.links.values()]) link.close();
  }
}
