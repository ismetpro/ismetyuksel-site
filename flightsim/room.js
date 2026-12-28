// © İsmet Yüksel. Tüm hakları saklıdır. İzinsiz kopyalanamaz ve başka sitede yayınlanamaz.
// Pilot odası. Tarayıcılar birbirine doğrudan bağlanır: odayı kuran cihaz paketleri dağıtır, ayrılırsa sıradaki pilot devralır.
// Ortak sunucu yalnız tanıştırma içindir; uçuş bilgisi oradan geçmez.
(() => {
  const $ = id => document.getElementById(id);
  const MEET = 'wss://0.peerjs.com/peerjs?key=peerjs&version=1.5.4', PREFIX = 'fsr7-', MOST = 8, EVERYONE = 255, OPEN_ROOMS = 6;
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const TEAMS = [['Mavi', '#6bb8ff'], ['Kırmızı', '#ff6b5c'], ['Yeşil', '#73eb8c'], ['Sarı', '#ffd94d']];
  const BREAK = 12000;                                          // turlar arası (ms)
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const random = (n, set) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => set[b % set.length]).join('');
  const clean = s => String(s ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
  const cleanCode = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const whole = (v, lo, hi, or) => Number.isInteger(v) && v >= lo && v <= hi ? v : or;
  const now = () => performance.now();

  // ---------------------------------------------------------------- tanıştırma
  class Meeting {
    constructor(id) { this.id = id; this.token = random(12, 'abcdefghijklmnopqrstuvwxyz0123456789'); this.dead = false; }
    open() {
      return new Promise((resolve, reject) => {
        let settled = false, live = false;
        const done = (f, v) => { if (!settled) { settled = true; clearTimeout(late); f(v); } };
        const late = setTimeout(() => { done(reject, new Error('meet')); ws.close(); }, 9000);
        const ws = this.ws = new WebSocket(`${MEET}&id=${this.id}&token=${this.token}`);
        ws.onmessage = e => {
          let m; try { m = JSON.parse(e.data); } catch { return; }
          if (m.type === 'OPEN') { live = true; clearInterval(this.beat); this.beat = setInterval(() => this.send({ type: 'HEARTBEAT' }), 5000); done(resolve, true); }
          else if (m.type === 'ID-TAKEN') { done(resolve, false); ws.close(); }
          else if (m.type === 'ERROR' || m.type === 'INVALID-KEY') { done(reject, new Error('meet')); ws.close(); }
          else this.onmessage?.(m);
        };
        ws.onclose = () => { done(reject, new Error('meet')); if (live) { clearInterval(this.beat); if (!this.dead) this.onclose?.(); } };
      });
    }
    send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
    close() { this.dead = true; clearInterval(this.beat); this.ws?.close(); }
  }

  // ---------------------------------------------------------------- iki cihaz arasındaki hat
  class Link {
    constructor(meeting, other) {
      this.meeting = meeting; this.other = other; this.name = 'dc_' + random(10, 'abcdefghijklmnopqrstuvwxyz0123456789'); this.waiting = []; this.count = 0; this.since = 0;
      const pc = this.pc = new RTCPeerConnection({ iceServers: ICE });
      this.sure = pc.createDataChannel('s', { negotiated: true, id: 1 });
      this.fast = pc.createDataChannel('f', { negotiated: true, id: 2, ordered: false, maxRetransmits: 0 });
      for (const c of [this.sure, this.fast]) {
        c.binaryType = 'arraybuffer';
        c.onmessage = e => {
          // aşırı hızlı ya da büyük paketler alınmaz
          if (now() - this.since > 1000) { this.since = now(); this.count = 0; }
          if (++this.count > 400) return;
          if (typeof e.data === 'string') { if (e.data.length < 4000) { let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m === 'object') this.onnote?.(m); } }
          else if (e.data.byteLength >= 2 && e.data.byteLength <= 1200) this.ondata?.(new Uint8Array(e.data), c === this.sure);
        };
      }
      this.sure.onopen = () => this.onopen?.();
      this.sure.onclose = () => this.close();
      pc.onicecandidate = e => { if (e.candidate) this.tell('CANDIDATE', { candidate: e.candidate }); };
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.close(); };
    }
    // tanıştırma hizmeti yalnız bu alanları taşıyan mesajları iletir, ötekinde hattı kapatır
    tell(type, payload) { this.meeting.send({ type, dst: this.other, payload: { ...payload, type: 'data', connectionId: this.name } }); }
    async offer() { await this.pc.setLocalDescription(); this.tell('OFFER', { sdp: this.pc.localDescription, label: this.name, serialization: 'raw', reliable: true }); }
    async take(m) {
      if (m.type === 'CANDIDATE') { const c = m.payload.candidate; if (this.pc.remoteDescription) await this.pc.addIceCandidate(c); else if (this.waiting.length < 40) this.waiting.push(c); return; }
      await this.pc.setRemoteDescription(m.payload.sdp);
      for (const c of this.waiting.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
      if (m.type === 'OFFER') { await this.pc.setLocalDescription(); this.tell('ANSWER', { sdp: this.pc.localDescription }); }
    }
    note(m) { if (this.sure.readyState === 'open') try { this.sure.send(JSON.stringify(m)); } catch { /* hat kapanıyor */ } }
    data(bytes, sure) {
      const c = sure ? this.sure : this.fast;
      if (c.readyState !== 'open' || c.bufferedAmount > (sure ? 1e6 : 2e4)) return;
      try { c.send(bytes); } catch { /* hat kapanıyor */ }
    }
    close() { if (this.closed) return; this.closed = true; this.pc.close(); this.onclose?.(); }
  }

  // ---------------------------------------------------------------- oda
  const inbox = [];
  let room = null, busy = 0, panel = false, flying = false, dirty = true, connecting = false, message = '', onHide = null;
  const PLANES = ['Çift motorlu jet', 'F-16', 'Spitfire', 'Stuka'];
  let myPlane = 0; try { myPlane = whole(Number(localStorage.getItem('plane') ?? 0), 0, PLANES.length - 1, 0); } catch { /* depolama kapalı */ }
  let myName = ''; try { myName = clean(localStorage.getItem('pilot')); } catch { /* depolama kapalı */ }

  const put = bytes => { if (flying) { inbox.push(bytes); if (inbox.length > 800) inbox.splice(0, 200); } };
  const changed = () => { dirty = true; draw(); };
  const newRoom = code => ({ code, me: 0, host: 0, teams: 0, minutes: 10, round: 1, over: false, endAt: 0, pilots: [], links: new Map(), ghosts: new Map() });
  const idOf = code => PREFIX + code.toLowerCase();

  function smallest(r) {
    if (!r.teams) return 0;
    const n = Array(r.teams).fill(0);
    r.pilots.forEach(p => n[p.team]++);
    return n.indexOf(Math.min(...n));
  }

  // ---- odayı kuran cihaz
  async function claim(code, old, live = () => true) {
    const meeting = new Meeting(idOf(code));
    if (!await meeting.open()) return false;
    if (!live()) { meeting.close(); return false; }
    const r = newRoom(code);
    if (old) {
      // oda sahibi ayrıldı: ayarlar ve pilotlar korunur, kısa süre içinde bağlanmayan silinir
      Object.assign(r, { me: old.me, host: old.me, teams: old.teams, minutes: old.minutes, round: old.round, over: old.over, endAt: old.endAt });
      r.pilots = old.pilots.filter(p => p.id !== old.host);
      r.pilots.forEach(p => { if (p.id !== r.me) r.ghosts.set(p.id, now() + 15000); });
    } else r.pilots = [{ id: 0, name: myName, team: 0 }];
    r.meeting = meeting; r.isHost = true;
    room = r;
    const knocking = new Map();
    meeting.onmessage = m => {
      if (!m.src || !m.payload) return;
      let link = knocking.get(m.src);
      if (m.type === 'OFFER' && !link) {
        if (knocking.size > 24) return;
        link = new Link(meeting, m.src);
        knocking.set(m.src, link);
        const late = setTimeout(() => { if (!link.pilot) link.close(); }, 20000);
        link.onnote = note => heard(r, link, note);
        link.ondata = (bytes, sure) => relay(r, link, bytes, sure);
        link.onclose = () => { clearTimeout(late); knocking.delete(m.src); if (link.pilot && r.links.get(link.pilot.id) === link) drop(r, link.pilot.id); };
      }
      if (link && (m.type === 'OFFER' || m.type === 'CANDIDATE')) link.take(m).catch(() => link.close());
    };
    // tanıştırma hattı koparsa oda sürer; hat yeniden kurulur, adres başkasına geçtiyse ona katılınır
    meeting.onclose = async () => {
      for (let i = 0; room === r; i++) {
        await wait(Math.min(20000, 1500 * (i + 1)));
        if (room !== r) return;
        try {
          if (await meeting.open()) return;
          if (r.links.size === 0) { shut(r); again({ ...r, host: -1 }); return; }
        } catch { /* internet yok, yeniden denenir */ }
      }
    };
    r.tick = setInterval(() => hostTick(r), 500);
    changed();
    return true;
  }

  function hostTick(r) {
    if (room !== r) return;
    let news = false;
    for (const [id, until] of r.ghosts) if (now() > until) { r.ghosts.delete(id); r.pilots = r.pilots.filter(p => p.id !== id); news = true; }
    if (r.endAt && now() >= r.endAt) {
      if (r.over) { r.over = false; r.round = r.round % 250 + 1; r.endAt = now() + r.minutes * 60000; } else { r.over = true; r.endAt = now() + BREAK; }
      news = true;
    }
    if (news) share(); else if (now() - (r.sharedAt || 0) > 2500) share(false);
  }

  function share(news = true) {
    const r = room;
    if (!r?.isHost) return;
    r.sharedAt = now();
    const s = { t: 'state', host: r.me, teams: r.teams, minutes: r.minutes, round: r.round, over: r.over, left: r.endAt ? Math.max(0, r.endAt - now()) : -1, pilots: r.pilots };
    r.links.forEach((l, id) => l.note({ ...s, me: id }));
    if (news) changed();
  }

  function heard(r, link, m) {
    if (room !== r) return;
    if (m.t === 'hello' && !link.pilot) {
      let id = whole(m.want, 0, MOST - 1, -1);
      if (id < 0 || (r.pilots.some(p => p.id === id) && !r.ghosts.has(id))) id = [...Array(MOST).keys()].find(i => !r.pilots.some(p => p.id === i)) ?? -1;
      if (id < 0) { link.note({ t: 'full' }); setTimeout(() => link.close(), 800); return; }
      r.ghosts.delete(id);
      r.pilots = r.pilots.filter(p => p.id !== id);
      const pilot = { id, name: clean(m.name) || 'Pilot ' + (id + 1), team: r.teams ? whole(m.team, 0, r.teams - 1, smallest(r)) : 0 };
      r.pilots.push(pilot);
      link.pilot = pilot; r.links.set(id, link);
      share();
    } else if (!link.pilot) return;
    else if (m.t === 'team') { const p = r.pilots.find(p => p.id === link.pilot.id); if (p && r.teams) { p.team = whole(m.team, 0, r.teams - 1, p.team); share(); } }
    else if (m.t === 'fly') startClock(r);
    else if (m.t === 'bye') link.close();
  }

  const startClock = r => { if (!r.endAt) { r.endAt = now() + r.minutes * 60000; share(); } };

  function relay(r, link, bytes, sure) {
    if (room !== r || !link.pilot) return;
    const to = bytes[0];
    bytes[0] = link.pilot.id;                                   // gönderen kimliğini yalnız oda sahibi yazar
    if (to === EVERYONE) { r.links.forEach((l, id) => { if (id !== link.pilot.id) l.data(bytes, sure); }); put(bytes); }
    else if (to === r.me) put(bytes);
    else r.links.get(to)?.data(bytes, sure);
  }

  function drop(r, id) {
    r.links.delete(id);
    r.pilots = r.pilots.filter(p => p.id !== id);
    if (room === r) share();
  }

  // ---- odaya katılan cihaz: 'ok' | 'none' (oda yok) | 'full' | 'blocked' (ağ izin vermedi) | 'late' (vazgeçildi)
  async function join(code, live = () => true, want = -1, team = -1) {
    const meeting = new Meeting(PREFIX + 'p-' + random(16, 'abcdefghijklmnopqrstuvwxyz0123456789'));
    if (!await meeting.open()) return 'none';
    const link = new Link(meeting, idOf(code)), r = newRoom(code);
    let answered = false;
    const result = await new Promise(resolve => {
      const quiet = setTimeout(() => { if (!answered) resolve('none'); }, 7000), late = setTimeout(() => resolve('blocked'), 14000);
      const end = v => { clearTimeout(quiet); clearTimeout(late); resolve(v); };
      meeting.onmessage = m => {
        if (m.type === 'EXPIRE' && !answered) return end('none');
        if (m.src !== link.other || !m.payload) return;
        if (m.type === 'ANSWER') answered = true;
        if (m.type === 'ANSWER' || m.type === 'CANDIDATE') link.take(m).catch(() => end('blocked'));
      };
      link.onopen = () => link.note({ t: 'hello', name: myName, want, team });
      link.onclose = () => end(answered ? 'blocked' : 'none');
      link.onnote = m => {
        if (m.t === 'full') return end('full');
        if (m.t !== 'state') return;
        if (!live()) return end('late');
        r.link = link; room = r;
        take(r, m);
        link.onnote = n => { if (room === r && n.t === 'state') take(r, n); };
        link.ondata = bytes => { if (room === r) put(bytes); };
        link.onclose = () => { if (room === r) again(r); };
        r.tick = setInterval(() => { if (document.hidden) r.heardAt = now(); else if (now() - r.heardAt > 9000) link.close(); }, 1000);
        end('ok');
      };
      link.offer().catch(() => end('blocked'));
    });
    meeting.close();
    if (result !== 'ok') { link.onclose = null; link.close(); }
    return result;
  }

  function take(r, m) {
    const sum = () => JSON.stringify([r.me, r.host, r.teams, r.minutes, r.round, r.over, r.pilots]), before = sum();
    r.heardAt = now();
    r.me = whole(m.me, 0, MOST - 1, r.me); r.host = whole(m.host, 0, MOST - 1, 0);
    r.teams = whole(m.teams, 2, 4, 0); r.minutes = whole(m.minutes, 1, 60, 10); r.round = whole(m.round, 1, 250, 1); r.over = m.over === true;
    r.endAt = typeof m.left === 'number' && m.left >= 0 ? now() + Math.min(m.left, 36e5) : 0;
    r.pilots = (Array.isArray(m.pilots) ? m.pilots : []).slice(0, MOST).filter(p => p && whole(p.id, 0, MOST - 1, -1) >= 0).map(p => ({ id: p.id, name: clean(p.name) || 'Pilot ' + (p.id + 1), team: whole(p.team, 0, 3, 0) }));
    dirty = true;
    if (before !== sum()) draw();
  }

  // ---- oda sahibi gitti: en küçük numaralı pilot odayı devralır, ötekiler ona bağlanır
  async function again(old) {
    clearInterval(old.tick);
    const holder = room = { ...old, links: new Map(), ghosts: new Map(), link: null, meeting: null, isHost: false, lost: true };
    const ticket = ++busy, live = () => busy === ticket && room === holder;
    draw();
    const order = old.pilots.filter(p => p.id !== old.host).map(p => p.id).sort((a, b) => a - b), place = Math.max(0, order.indexOf(old.me));
    const team = old.pilots.find(p => p.id === old.me)?.team ?? -1, until = now() + 70000;
    if (place > 0 || old.host === -1) await wait(900 + 300 * place);
    for (let i = 0; now() < until && live(); i++) {
      try {
        if (old.host !== -1 && place <= i && await claim(old.code, old, live)) { share(); return; }
        if (!live()) return;
        if (await join(old.code, live, old.me, team) === 'ok') { draw(); return; }
      } catch { /* yeniden denenir */ }
      await wait(1200);
    }
    if (live()) leave('Odayla bağlantı koptu. Yeniden katılmayı dene.');
  }

  function shut(r) {
    if (!r) return;
    if (room === r) room = null;
    clearInterval(r.tick);
    if (r.link) { r.link.note({ t: 'bye' }); r.link.onclose = null; r.link.close(); }
    r.links?.forEach(l => { l.onclose = null; l.close(); });
    r.meeting?.close();
  }

  function leave(text = '') {
    busy++;
    shut(room);
    flying = connecting = false; inbox.length = 0; message = text;
    show();
  }

  // ---------------------------------------------------------------- düğmeler
  const MEET_DOWN = 'Tanıştırma sunucusuna ulaşılamadı. İnternetini kontrol et; okul ağı bu bağlantıyı kapatıyor olabilir.';
  const BLOCKED = 'Oda bulundu ama iki ağ birbirine doğrudan bağlanamadı. Başka bir Wi-Fi ya da mobil internet dene.';

  /** act: odaya girince true, giremezse kullanıcıya söylenecek metni verir. */
  async function attempt(text, act) {
    myName = clean($('r-name').value) || 'Pilot ' + random(2, '23456789');
    $('r-name').value = myName;
    try { localStorage.setItem('pilot', myName); } catch { /* depolama kapalı */ }
    const ticket = ++busy, live = () => busy === ticket;
    message = text; connecting = true; draw();
    let result;
    try { result = await act(live); } catch { result = MEET_DOWN; }
    if (!live()) return;
    connecting = false;
    message = typeof result === 'string' ? result : '';
    changed();
  }

  const enterOpen = () => attempt('Açık oda aranıyor…', async live => {
    for (let n = 1; n <= OPEN_ROOMS && live(); n++) {
      const code = 'ACIK' + n;
      if (await claim(code, null, live)) return true;
      if (!live()) break;
      const r = await join(code, live);
      if (r === 'ok') return true;
      if (r === 'blocked') return BLOCKED;
    }
    return 'Açık odaların hepsi dolu. Kendi odanı kurabilirsin.';
  });

  const create = () => attempt('Oda kuruluyor…', async live => {
    for (let i = 0; i < 4 && live(); i++) if (await claim(random(4, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'), null, live)) return true;
    return MEET_DOWN;
  });

  function enterCode() {
    const code = cleanCode($('r-code').value);
    $('r-code').value = code;
    if (code.length < 4) { message = 'Oda kodunu yaz.'; draw(); $('r-code').focus(); return; }
    attempt(`${code} odasına bağlanılıyor…`, async live => {
      const r = await join(code, live);
      return r === 'ok' ? true : r === 'full' ? 'Bu oda dolu.' : r === 'blocked' ? BLOCKED : 'Bu kodla açık bir oda yok. Kodu kontrol et.';
    });
  }

  function choose(team, id = room.me) {
    if (room.isHost) { const p = room.pilots.find(p => p.id === id); if (p) { p.team = team; share(); } }
    else if (id === room.me) room.link?.note({ t: 'team', team });
  }

  function settle(key, value) {
    if (!room?.isHost || room[key] === value) return;
    room[key] = value;
    if (key === 'teams') room.pilots.forEach((p, i) => { p.team = value ? i % value : 0; });
    if (room.endAt) { room.round = room.round % 250 + 1; room.over = false; room.endAt = now() + room.minutes * 60000; }      // uçarken ayar değişince yeni tur
    share();
  }

  function fly() {
    if (!room) return;
    if (!flying) inbox.length = 0;
    flying = true;
    if (room.isHost) startClock(room); else room.link?.note({ t: 'fly' });
    hide();
  }

  function hide() { panel = false; dirty = true; $('room').hidden = true; onHide?.(); $('view').focus(); }
  function show() { panel = true; dirty = true; $('room').hidden = false; draw(); }

  async function invite() {
    const url = `${location.origin}${location.pathname}#oda=${room.code}`;
    try {
      if (window.phone && navigator.share) await navigator.share({ title: 'Flight Sim', text: `Oda kodu: ${room.code}`, url });
      else { await navigator.clipboard.writeText(url); $('r-share').textContent = 'Bağlantı kopyalandı'; setTimeout(() => { $('r-share').textContent = 'Bağlantıyı paylaş'; }, 2000); }
    } catch (error) { if (error.name !== 'AbortError') { message = url; draw(); } }
  }

  // ---------------------------------------------------------------- görünüm
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const dot = color => { const i = make('i'); i.style.background = color; return i; };
  function choices(box, list, chosen, pick, off) {
    box.replaceChildren(...list.map(([value, label, color]) => {
      const b = make('button', '', label);
      b.type = 'button'; b.disabled = !!off; b.setAttribute('aria-pressed', value === chosen);
      if (color) b.prepend(dot(color));
      b.onclick = () => pick(value);
      return b;
    }));
  }

  function draw() {
    if ($('room').hidden) return;
    const r = room, inside = !!r;
    $('r-lobby').hidden = inside || connecting; $('r-in').hidden = !inside; $('r-who').hidden = inside || connecting; $('r-list').hidden = !inside; $('r-wait').hidden = inside || !connecting;
    $('r-title').textContent = inside ? r.code : 'Çok oyunculu';
    $('r-kind').hidden = !inside;
    const text = inside && r.lost ? 'Oda sahibi ayrıldı, yeniden bağlanılıyor…' : message;
    $('r-message').textContent = text; $('r-message').hidden = !text;
    $('r-main').textContent = inside ? (flying ? 'Uçuşa dön' : 'Uçuşa başla') : connecting ? 'Vazgeç' : 'Açık odaya katıl';
    $('r-out').hidden = connecting; $('r-out').textContent = inside ? 'Odadan çık' : 'Kapat';
    if (!inside) return;
    $('r-list').replaceChildren(...[...r.pilots].sort((a, b) => a.team - b.team || a.id - b.id).map(p => {
      const li = make('li');
      if (r.teams) li.append(dot(TEAMS[p.team][1]));
      li.append(make('b', '', p.name));
      const tag = [p.id === r.me ? 'sen' : '', p.id === r.host ? 'oda sahibi' : ''].filter(Boolean).join(', ');
      if (tag) li.append(make('span', '', tag));
      if (r.teams && r.isHost && p.id !== r.me) {
        const move = make('button', 'move', TEAMS[p.team][0]);
        move.type = 'button'; move.title = 'Takımını değiştir';
        move.onclick = () => choose((p.team + 1) % r.teams, p.id);
        li.append(move);
      } else if (r.teams) li.append(make('em', '', TEAMS[p.team][0]));
      return li;
    }));
    choices($('r-teams'), [[0, 'Herkes tek'], [2, '2 takım'], [3, '3 takım'], [4, '4 takım']], r.teams, v => settle('teams', v), !r.isHost);
    choices($('r-minutes'), [[5, '5 dk'], [10, '10 dk'], [20, '20 dk']], r.minutes, v => settle('minutes', v), !r.isHost);
    choices($('r-plane'), PLANES.map((n, i) => [i, n]), myPlane, v => { myPlane = v; try { localStorage.setItem('plane', v); } catch { /* depolama kapalı */ } changed(); });
    $('r-mine').hidden = !r.teams;
    choices($('r-team'), TEAMS.slice(0, r.teams).map(([n, c], i) => [i, n, c]), r.pilots.find(p => p.id === r.me)?.team, v => choose(v));
    $('r-note').textContent = r.isHost ? 'Ayarları sen belirlersin. Uçuş sürerken değiştirirsen yeni tur başlar.' : 'Ayarları oda sahibi belirler.';
  }

  $('r-name').value = myName;
  $('r-new').onclick = create;
  $('r-join').onsubmit = e => { e.preventDefault(); enterCode(); };
  $('r-main').onclick = () => { if (room) fly(); else if (connecting) leave(); else enterOpen(); };
  $('r-out').onclick = () => { if (room) leave(); else hide(); };
  $('r-share').onclick = invite;
  const invited = cleanCode(new URLSearchParams(location.hash.slice(1)).get('oda'));
  $('r-code').value = invited;
  // sayfa kapanırken ötekilere haber verilir; tarayıcı sayfayı saklayıp geri getirirse baştan açılır
  let shown = true;
  addEventListener('pagehide', () => { if (room) { shown = false; shut(room); } });
  addEventListener('pageshow', e => { if (e.persisted && !shown) location.reload(); });

  // ---------------------------------------------------------------- simülatörle alışveriş
  window.room = {
    invited, show,
    get flying() { return flying; },
    set onhide(f) { onHide = f; },                              // panel kapanınca çağrılır
    close() { busy++; shut(room); flying = connecting = panel = false; $('room').hidden = true; },
    api: {
      send(payload, sure, to) {
        if (!room || !flying) return;
        const bytes = new Uint8Array(payload.length + 1);
        bytes.set(payload, 1);
        if (room.isHost) {
          bytes[0] = room.me;
          if (to === EVERYONE) room.links.forEach(l => l.data(bytes, sure)); else room.links.get(to)?.data(bytes, sure);
        } else { bytes[0] = to; room.link?.data(bytes, sure); }
      },
      read(into) {
        const b = inbox.shift();
        if (!b) return 0;
        into.set(b.subarray(0, into.length));
        return Math.min(b.length, into.length);
      },
      state() {
        if (!dirty) return '';
        dirty = false;
        if (!room) return JSON.stringify({ live: false, flying: false, panel, pilots: [] });
        return JSON.stringify({ live: true, flying, panel, me: room.me, host: room.host, teams: room.teams, round: room.round, code: room.code, over: room.over, plane: myPlane,
          left: (room.endAt ? Math.max(0, room.endAt - now()) : room.minutes * 60000) / 1000, pilots: room.pilots });
      },
      open: show,
      leave: () => leave()
    }
  };
})();
