/** Oda bağlantısı. Kurucu herkese yayın yapar; konuk yalnızca kurucuyla konuşur. */
export class Net {
  constructor() {
    this.socket = null;
    this.id = 1;
    this.code = null;
    this.onMessage = () => {};
    this.onPeer = () => {};
    this.onClose = () => {};
  }

  /** @param {string|null} code null: yeni oda kur */
  connect(code) {
    return new Promise((resolve, reject) => {
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      const socket = new WebSocket(`${scheme}://${location.host}/ws`);
      this.socket = socket;
      let joined = false;
      socket.onopen = () => socket.send(JSON.stringify(code ? { t: 'join', code } : { t: 'host' }));
      socket.onerror = () => reject(Object.assign(new Error('Oda sunucusuna bağlanılamadı.'), { unreachable: true }));
      socket.onclose = () => {
        reject(new Error('Oda sunucusu bağlantıyı kapattı.'));
        if (joined) this.onClose('Sunucuyla bağlantı koptu.');
        joined = false;
      };
      socket.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        if (message.t === 'm') this.onMessage(message.from, message.d);
        else if (message.t === 'join' || message.t === 'leave') this.onPeer(message.id, message.t === 'join');
        else if (message.t === 'error') {
          reject(new Error(message.text));
          this.close();
        } else if (message.t === 'closed') {
          joined = false;
          this.onClose('Odayı kuran oyuncu ayrıldı.');
          this.close();
        } else if (message.t === 'room') {
          joined = true;
          this.id = message.id;
          this.code = message.code;
          resolve(message);
        }
      };
    });
  }

  /** @param {number} [to] 0: herkes (konukta her zaman kurucu) */
  send(data, to = 0) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ t: 'm', to, d: data }));
  }

  close() {
    this.socket?.close();
  }
}
