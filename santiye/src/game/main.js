/** Oyunun girişi: menü, sahne, döngü, oda mesajları ve kayıt. */
import * as THREE from 'three';
import { AssetRegistry } from '../assets/AssetRegistry.js';
import { setTextureAnisotropy, setTextureScale } from '../assets/ProceduralTextures.js';
import { ROLE_PRESETS } from '../assets/WorkerCharacter.js';
import { Avatar, cleanState } from './Avatar.js';
import { Machines } from './Machines.js';
import { Net } from './Net.js';
import { PeerNet } from './PeerNet.js';
import { Player } from './Player.js';
import { Sound } from './Sound.js';
import { Touch, isTouch } from './Touch.js';
import { buildingOf } from './Buildings.js';
import { UI } from './UI.js';
import { Finish, advance, bakeSky, detail, createEnvironment, createSky, plantGrass } from './Visuals.js';
import { GameWorld } from './World.js';
import { Operator } from '../izmir/Operator.js';
import { WonderWorld } from '../izmir/Site.js';
import { wonderOf } from '../izmir/Wonders.js';

/** Her modun kendi kaydı var. */
const SAVE_KEYS = { sandbox: 'santiye-kayit', classic: 'santiye-kayit-klasik', wonders: 'santiye-kayit-harikalar' };
const SKY = 0xbfd6e6;
const STEP = 1 / 60;
/** ratio: en yüksek piksel oranı; ekran kartı yetişmezse çözünürlük kendiliğinden düşer. */
const QUALITY = {
  ultra: { ratio: 2, shadow: 4096, clouds: true, grass: 30000, finish: true },
  high: { ratio: 2, shadow: 2048, clouds: true, grass: 13000 },
  medium: { ratio: 1.25, shadow: 1024, clouds: true, grass: 5000 },
  low: { ratio: 0.8, shadow: 0, clouds: false, grass: 0, plain: true },
  /** Telefon: hazır gökyüzü, yarı boy doku, dar gölge alanı. */
  phone: { ratio: 1.5, shadow: 1024, grass: 1600, plain: true, baked: true, textures: 0.5, reach: 15, shadowEvery: 3 },
};
const LOWEST_RATIO = 0.65;
const canvas = document.getElementById('view');
const ui = new UI();
const sound = new Sound();
let session = null;

/* ========================================================================== */
/* Sahne                                                                       */
/* ========================================================================== */

function createStage(quality) {
  const { ratio, shadow, clouds, grass, finish, plain, baked, textures = 1, reach = 24, shadowEvery = 2 } = QUALITY[quality] ?? QUALITY.high;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = shadow > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  setTextureScale(textures);
  setTextureAnisotropy(Math.min(baked ? 4 : 8, renderer.capabilities.getMaxAnisotropy()));

  const scene = new THREE.Scene();
  const haze = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(haze, 48, 175);
  const sunDirection = new THREE.Vector3(0.5, 0.78, -0.42).normalize();
  const sky = baked ? new THREE.Object3D() : createSky(haze, sunDirection, clouds);
  if (baked) scene.background = bakeSky(renderer, haze, sunDirection);
  // Gökyüzü ışığı çevre haritasından gelir; yarım küre ışığı yalnızca gölgeleri doldurur.
  detail.rich = !plain;
  if (!plain) scene.environment = createEnvironment(renderer, haze, sunDirection);
  scene.environmentIntensity = 0.62;
  sky.renderOrder = -100; // uzaktaki şehirden önce çizilir
  scene.add(sky, new THREE.HemisphereLight(0xd6e8f7, 0x8a7a62, plain ? 1.55 : 0.5));
  const sun = new THREE.DirectionalLight(0xffecd0, 3.5);
  sun.castShadow = shadow > 0;
  sun.shadow.mapSize.set(shadow || 1, shadow || 1);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 110 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun, sun.target);

  const camera = new THREE.PerspectiveCamera(72, 1, 0.04, 260);
  scene.add(camera);
  const highest = Math.min(devicePixelRatio, ratio);
  let current = Math.min(highest, 1.25);
  const resize = () => {
    renderer.setPixelRatio(current);
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  /** Gökdelen şantiyesinde gölge alanı ve görüş geniştir. */
  let wide = false;
  const widen = () => {
    wide = true;
    // Uzaktaki ince parçalarda tek piksellik aşırı parlamalar ışık lekesine dönmesin.
    const { ShaderChunk } = THREE;
    if (!ShaderChunk.opaque_fragment.includes('GLINT')) ShaderChunk.opaque_fragment = `outgoingLight = min(outgoingLight, vec3(12.0)); // GLINT\n${ShaderChunk.opaque_fragment}`;
    Object.assign(camera, { near: 0.12, far: 3400 });
    Object.assign(scene.fog, { near: 260, far: 2600 });
    const span = plain ? 70 : 105;
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 700 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.12;
  };
  /** Güneş oyuncuyla kayar; gölge titremesin diye tam metrelerde. */
  const follow = (position) => {
    sky.position.copy(position);
    const step = wide ? 8 : 2;
    const snap = (v) => Math.round(v / step) * step;
    sun.target.position.set(snap(position.x), wide ? snap(Math.max(0, position.y - 20)) : 0, snap(position.z));
    sun.position.copy(sun.target.position).addScaledVector(sunDirection, wide ? 350 : 55);
  };
  /** Son 40 karenin süresine göre çözünürlüğü ayarlar: hedef saniyede 45-60 kare. */
  const spans = [];
  const polish = finish ? new Finish(renderer) : null;
  const draw = (span) => {
    advance(span);
    // Sekme değişimi ve takılmalar ölçüyü bozmasın.
    if (span > 0.004 && span < 0.12) spans.push(span);
    if (spans.length >= 40) {
      const typical = spans.sort((a, b) => a - b)[20];
      spans.length = 0;
      const next = THREE.MathUtils.clamp(typical > 0.024 ? current * 0.85 : typical < 0.0175 ? current * 1.08 : current, LOWEST_RATIO, highest);
      if (Math.abs(next - current) > 0.02) {
        current = next;
        resize();
      }
    }
    renderer.shadowMap.needsUpdate = renderer.info.render.frame % shadowEvery === 0;
    if (polish) polish.render(scene, camera);
    else renderer.render(scene, camera);
  };
  return { renderer, scene, camera, grass, resize, follow, draw, widen };
}

/* ========================================================================== */
/* Oturum                                                                      */
/* ========================================================================== */

const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'İşçi';
const cleanRole = (role) => (Object.hasOwn(ROLE_PRESETS, role) ? role : 'amele');

class Session {
  constructor(kind, stage, RAPIER, net) {
    Object.assign(this, { kind, stage, RAPIER, net });
    this.authority = kind !== 'join';
    this.id = net?.id ?? 1;
    this.avatars = new Map();
    this.ready = false;
    this.waiting = [];
    this.lag = 0;
    this.clock = performance.now();
    this.sendWait = 0;
    this.fieldWait = 0;
    this.saveWait = 30;
  }

  createWorld(mode) {
    this.giant = mode === 'wonders';
    if (this.giant) this.stage.widen();
    this.game = new (this.giant ? WonderWorld : GameWorld)({
      rich: detail.rich,
      RAPIER: this.RAPIER,
      scene: this.stage.scene,
      authority: this.authority,
      sound,
      notify: (text) => this.notify(text),
      broadcast: (event) => this.net?.send({ k: 'ev', e: event }),
    });
  }

  createPlayer() {
    const { settings } = ui;
    this.player = new (this.giant ? Operator : Player)({
      game: this.game,
      id: this.id,
      camera: this.stage.camera,
      sound,
      settings,
      toast: (text) => ui.toast(text),
      request: (action) => (this.authority ? this.game.act(this.id, action) : this.net.send({ k: 'act', a: action })),
    });
    this.addAvatar(this.id, { name: cleanName(settings.name), role: cleanRole(settings.role) });
    this.game.machines.onSeat = (id, place, before) => {
      this.avatars.get(id)?.setPlace(place, before);
      if (id === this.id) this.player.setPlace(place, before);
    };
  }

  /** Dünya hazır: bekleyen mesajlar işlenir. */
  open() {
    this.ready = true;
    this.waiting.splice(0).forEach(([from, message]) => this.receive(from, message));
  }

  notify(text) {
    ui.toast(text);
    if (this.authority) this.net?.send({ k: 'say', text });
  }

  /* ------------------------------- oyuncular ------------------------------- */

  addAvatar(id, { name, role }) {
    if (this.avatars.has(id)) return;
    this.avatars.set(id, new Avatar(this.game, id, { name: cleanName(name), role: cleanRole(role), solid: id !== this.id }));
    if (id !== this.id) this.game.players.set(id, { input: {}, yaw: 0, pitch: 0 });
    this.listPeople();
  }

  dropAvatar(id) {
    const avatar = this.avatars.get(id);
    if (!avatar) return;
    avatar.dispose();
    this.avatars.delete(id);
    this.game.players.delete(id);
    this.listPeople();
  }

  listPeople() {
    ui.people(this.net?.code ?? null, [...this.avatars.values()]);
  }

  setPlayerState(id, raw) {
    const state = cleanState(raw);
    const avatar = this.avatars.get(id);
    if (!state || !avatar || id === this.id) return;
    avatar.setState(state);
    Object.assign(this.game.players.get(id), { input: state.i, yaw: state.y, pitch: state.t, eye: { x: state.p[0], y: state.p[1] + 1.62, z: state.p[2] } });
  }

  /* -------------------------------- mesajlar ------------------------------- */

  peer(id, joined) {
    if (joined || !this.avatars.has(id)) return;
    const { name } = this.avatars.get(id);
    this.game.act(id, { a: 'leave' });
    this.dropAvatar(id);
    this.net.send({ k: 'bye', id });
    this.notify(`${name} ayrıldı.`);
  }

  receive(from, message) {
    if (!message) return;
    if (!this.ready) {
      this.waiting.push([from, message]);
      return;
    }
    if (this.authority) this.receiveAsHost(from, message);
    else this.receiveAsGuest(message);
  }

  receiveAsHost(from, message) {
    if (message.k === 'hello') {
      if (this.avatars.has(from)) return;
      this.addAvatar(from, message);
      const people = [...this.avatars].map(([id, { name, role }]) => ({ id, name, role }));
      this.net.send({ k: 'welcome', state: this.game.serialize(), people }, from);
      const { name, role } = this.avatars.get(from);
      this.net.send({ k: 'hi', id: from, name, role });
      this.notify(`${name} şantiyeye geldi.`);
    } else if (!this.avatars.has(from)) return;
    else if (message.k === 'me') this.setPlayerState(from, message.s);
    else if (message.k === 'act') this.game.act(from, message.a);
  }

  receiveAsGuest(message) {
    if (message.k === 'ev') this.game.apply(message.e);
    else if (message.k === 'snap') {
      this.game.readSnapshot(message);
      message.players.forEach(([id, state]) => this.setPlayerState(id, state));
    } else if (message.k === 'hi' && message.id !== this.id) this.addAvatar(message.id, message);
    else if (message.k === 'bye') this.dropAvatar(message.id);
    else if (message.k === 'say') ui.toast(message.text);
  }

  sync(dt) {
    if (!this.net) return;
    this.sendWait -= dt;
    this.fieldWait -= dt;
    const guests = this.avatars.size > 1;
    if (this.authority && this.fieldWait <= 0 && guests) {
      this.fieldWait = 0.2;
      this.game.flushFields();
    }
    if (this.sendWait > 0) return;
    this.sendWait = 0.05;
    const own = this.player.write();
    if (!this.authority) this.net.send({ k: 'me', s: own });
    else if (guests) {
      const players = [[this.id, own]];
      this.avatars.forEach((avatar, id) => avatar.goal && id !== this.id && players.push([id, avatar.goal]));
      this.net.send({ k: 'snap', ...this.game.writeSnapshot(), players });
    }
  }

  /* --------------------------------- döngü --------------------------------- */

  /** @param {boolean} draw sekme gizliyken yalnızca hesap yapılır */
  tick(draw) {
    const now = performance.now();
    const dt = Math.min(0.25, (now - this.clock) / 1000);
    this.clock = now;
    this.lag = Math.min(this.lag + dt, STEP * (draw ? 4 : 15));
    while (this.lag >= STEP) {
      this.lag -= STEP;
      this.player.step(STEP);
      this.game.step();
    }
    this.player.frame(dt, this.lag / STEP);
    this.game.eye.copy(this.stage.camera.position);
    this.game.animate(dt);
    const own = this.avatars.get(this.id);
    own.setState(cleanState(this.player.write()));
    this.avatars.forEach((avatar, id) => avatar.update(dt, id !== this.id || this.player.thirdPerson));
    this.sync(dt);
    if (this.authority) {
      this.saveWait -= dt;
      if (this.saveWait <= 0) {
        this.saveWait = 30;
        this.save();
      }
    }
    if (!draw) return;
    this.hear();
    ui.update(this.player, this.gauge());
    touch?.update(this.player);
    this.stage.follow(this.stage.camera.position);
    this.stage.draw(dt);
  }

  hear() {
    const { camera } = this.stage;
    Object.assign(sound.ears, { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: this.player.yaw });
    if (this.giant) {
      this.game.hear(sound);
      return sound.endFrame();
    }
    const { machines } = this.game;
    for (const machine of machines.list) {
      if (machine.type === 'wheelbarrow') continue;
      const input = machines.inputOf(machine.object, 'driver');
      const busy = machine.pouring || (machine.type === 'concrete_pump' && machines.occupantOf(machine.object, 'nozzle') !== null);
      if (!input && !busy) continue;
      const work = input ? Math.max(...['f', 's', 'a', 'b', 'c', 'd'].map((key) => Math.abs(input[key] ?? 0))) : 0.35;
      sound.loop(machine.object.id, 'engine', machine.asset.position, work);
    }
    if (machines.pouringNow) sound.loop('pour', 'pour', machines.find('concrete_pump').asset.position, 1);
    if (this.player.sawSpeed > 0.05) sound.loop('saw', 'saw', null, this.player.sawSpeed);
    for (const [id, avatar] of this.avatars) if (id !== this.id && avatar.goal?.w) sound.loop(`saw${id}`, 'saw', avatar.character.position, 1);
    return sound.endFrame();
  }

  gauge() {
    if (this.giant) return this.player.gauge();
    const { place } = this.player;
    const machine = place && this.game.machines.machineOf(place.object);
    if (!machine) return '';
    const percent = (v) => `%${Math.round(v * 100)}`;
    if (machine.type === 'concrete_pump') return `Haznede beton ${percent(machine.hopper)}`;
    if (machine.type === 'excavator') return `Kepçede toprak ${percent(machine.load)}`;
    if (machine.type === 'concrete_mixer') {
      const pump = this.game.machines.find('concrete_pump');
      const near = this.game.machines.hopperUnder(machine.asset.userData.anchors.concrete_spawn_point.getWorldPosition(new THREE.Vector3()));
      if (near) return `${machine.pouring ? 'Pompa doluyor' : `Oluk haznenin üstünde, ${touch ? 'Beton düğmesiyle' : 'Q ile'} doldur`} ${percent(pump.hopper)}`;
      return machine.pouring ? 'Beton akıyor' : 'Kazan karışıyor';
    }
    const names = { soil: 'toprak', concrete: 'beton', mortar: 'harç' };
    return machine.tray.amount > 0.01 ? `Teknede ${names[machine.tray.kind]} ${percent(machine.tray.amount)}` : 'Tekne boş';
  }

  save() {
    if (!this.authority || !this.ready) return;
    try {
      localStorage.setItem(SAVE_KEYS[this.game.mode], JSON.stringify(this.game.serialize()));
    } catch {
      if (!this.saveFailed) ui.toast('Şantiye çok büyüdü, tarayıcıya kaydedilemedi.');
      this.saveFailed = true;
    }
  }
}

/* ========================================================================== */
/* Başlatma                                                                    */
/* ========================================================================== */

function readSave(mode) {
  try {
    const state = JSON.parse(localStorage.getItem(SAVE_KEYS[mode]));
    // Şemasız klasik kayıt, bina seçimi gelmeden öncekidir; yeni şemaya uymaz.
    return state?.version === 1 && (mode === 'sandbox' || state.plan) ? state : null;
  } catch {
    return null;
  }
}

/** Kendi sunucusundan açıldıysa oda oradan, siteden ya da dosyadan açıldıysa doğrudan bağlantıyla kurulur. */
async function openRoom(code) {
  if (location.protocol === 'http:') {
    const net = new Net();
    try {
      await net.connect(code);
      return net;
    } catch (error) {
      if (!error.unreachable) throw error;
    }
  }
  const net = new PeerNet();
  await net.connect(code);
  return net;
}

async function start(kind, { code, mode, building, resume }) {
  sound.volume = ui.settings.volume;
  sound.start();
  ui.show('loading');
  ui.progress(0, 'Şantiye kuruluyor…');
  let net = null;
  try {
    if (kind !== 'solo') net = await openRoom(kind === 'join' ? code : null);
    const module = await import('rapier');
    const RAPIER = module.default ?? module;
    await RAPIER.init();
    const stage = createStage(ui.settings.quality);
    await AssetRegistry.preload(undefined, (value) => ui.progress(value * 0.7));
    ui.drawIcons(stage.renderer);
    session = new Session(kind, stage, RAPIER, net);
    if (net) {
      net.onClose = finish;
      net.onPeer = (id, joined) => session.peer(id, joined);
    }
    if (kind === 'join') {
      ui.progress(0.75, 'Şantiyenin son hali alınıyor…');
      const welcome = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Odayı kuran oyuncu yanıt vermedi.')), 20000);
        net.onMessage = (from, message) => {
          if (message?.k === 'welcome') {
            clearTimeout(timer);
            resolve(message);
            // Karşılamadan sonra gelen olaylar dünya hazır olana dek bekler.
            net.onMessage = (sender, next) => session.receive(sender, next);
          }
        };
        net.onClose = (text) => reject(new Error(text));
        net.send({ k: 'hello', name: ui.settings.name, role: ui.settings.role });
      });
      net.onClose = finish;
      session.createWorld(welcome.state.mode);
      welcome.people.forEach(({ id, name, role }) => id !== session.id && session.addAvatar(id, { name, role }));
      session.createPlayer();
      session.game.restore(welcome.state);
    } else {
      if (net) net.onMessage = (from, message) => session.receive(from, message);
      ui.progress(0.8);
      session.createWorld(mode);
      const saved = resume ? readSave(mode) : null;
      if (saved && mode === 'wonders') session.game.restore(saved);
      else session.game.setMode(mode, building);
      if (saved && mode !== 'wonders') session.game.restore(saved);
      session.createPlayer();
    }
    session.game.world.step(session.game.queue); // çim ekimi zemini ışınla yoklar
    session.game.queue.clear();
    if (!session.giant) plantGrass(session.game, stage.grass);
    session.open();
    ui.progress(0.95);
    stage.resize();
    stage.renderer.compile(stage.scene, stage.camera);
    document.getElementById('pause-title').textContent = 'Nasıl oynanır';
    ui.show('hud', 'pause');
    run();
    if (net && kind === 'host') ui.toast(`Oda kodun: ${net.code}`);
  } catch (error) {
    console.error(error);
    net?.close();
    if (session) return finish(`Oyun başlatılamadı: ${error.message}`);
    ui.show('menu');
    ui.menuError(error.message);
  }
  return undefined;
}

function run() {
  let failed = false;
  const tick = (draw) => {
    if (failed || !session) return;
    try {
      session.tick(draw);
    } catch (error) {
      failed = true;
      console.error(error);
      finish(`Oyun bir hatayla durdu: ${error.message}`);
    }
  };
  const frame = () => {
    if (!session) return;
    requestAnimationFrame(frame);
    tick(true);
  };
  requestAnimationFrame(frame);
  // Kurucu sekmeyi değiştirince de oda yürüsün: tarayıcı kare çizmeyi kesince bu sayaç sürer.
  const source = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' }));
  new Worker(source).onmessage = () => {
    if (session && performance.now() - session.clock > 150) tick(false);
  };
}

function finish(text) {
  session?.save();
  session = null;
  document.exitPointerLock?.();
  ui.ended(text);
}

/* ========================================================================== */
/* Girdi                                                                       */
/* ========================================================================== */

let playing = false;
const touch = isTouch() ? new Touch({ player: () => session?.player, playing: () => playing && Boolean(session), pause: () => setPlaying(false) }) : null;

/** Telefonda tam ekran ve yan duruş; desteklemeyen tarayıcı (iPhone Safari) olduğu gibi devam eder. */
function fillScreen() {
  const page = document.documentElement;
  if (document.fullscreenElement || !page.requestFullscreen) return;
  page.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}

let dragging = false;

function setPlaying(value) {
  if (!session?.ready) return;
  playing = value;
  if (value) document.getElementById('pause-title').textContent = 'Mola';
  if (!value) {
    touch?.releaseAll();
    session.player.releaseAll();
  }
  ui.show(...(value ? ['hud'] : ['hud', 'pause']));
}

ui.onStart = start;
ui.onResume = () => {
  setPlaying(true);
  if (touch) return void fillScreen();
  canvas.focus();
  // Fare kilidi verilmezse (gömülü tarayıcı) sürükleyerek bakılır.
  Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
};
ui.onQuit = () => {
  session?.save();
  session?.net?.close();
  location.reload();
};
ui.onSetting = (key, value) => {
  if (key === 'volume') sound.setVolume(value);
};

document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && playing) setPlaying(false);
});
document.addEventListener('mousemove', (event) => {
  if (playing && (document.pointerLockElement === canvas || dragging)) session?.player.look(event.movementX, event.movementY);
});
canvas.addEventListener('mousedown', (event) => {
  if (!playing || !session) return;
  dragging = !document.pointerLockElement;
  if (event.button === 0) session.player.press();
  if (event.button === 2) session.player.pickUp();
});
addEventListener('mouseup', (event) => {
  dragging = false;
  if (event.button === 0) session?.player?.release();
});
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
addEventListener(
  'wheel',
  (event) => {
    if (!playing || !session) return;
    event.preventDefault();
    // Shift basılıyken bazı sistemler kaydırmayı yatay bildirir.
    const amount = event.deltaY || event.deltaX;
    if (amount) session.player.wheel(Math.sign(amount), event.shiftKey);
  },
  { passive: false }
);
addEventListener('keydown', (event) => {
  if (!playing || !session) return;
  if (event.code === 'Escape') return void setPlaying(false);
  if (event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  if (event.code === 'KeyH') ui.hintsOff = !ui.hintsOff;
  else session.player.keyDown(event.code);
});
addEventListener('keyup', (event) => session?.player?.keyUp(event.code));
addEventListener('blur', () => session?.player?.releaseAll());
addEventListener('pagehide', () => session?.save());
// Telefonda uygulama değişince pagehide gelmeyebilir.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  session?.save();
  if (touch && playing) setPlaying(false);
});

ui.onMode = (mode) => {
  const saved = readSave(mode);
  const building = saved?.plan && (mode === 'wonders' ? wonderOf : buildingOf)(saved.plan.building);
  ui.offerSave(saved && (building ? (mode === 'wonders' ? building.name : `${building.id}. ${building.name}`) : ''));
};
ui.onMode(ui.settings.mode);
if (new URLSearchParams(location.search).has('debug')) window.debugSession = () => session;
