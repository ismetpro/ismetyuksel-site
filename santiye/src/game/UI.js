/** Menü, gösterge ve ayarlar. Oyun mantığı içermez. */
import * as THREE from 'three';
import { AssetRegistry, HOTBAR } from '../assets/AssetRegistry.js';
import { ROLE_PRESETS } from '../assets/WorkerCharacter.js';
import { isTouch } from './Touch.js';

const $ = (id) => document.getElementById(id);
const SETTINGS_KEY = 'santiye-ayarlar';
const LABELS = { steel_ibeam: 'I profil çelik', rebar: 'Nervürlü demir', cut_piece: 'Kesik parça' };

export class UI {
  constructor() {
    this.settings = { name: '', role: 'amele', mode: 'sandbox', quality: isTouch() ? 'phone' : 'high', sensitivity: 1, volume: 0.7 };
    try {
      Object.assign(this.settings, JSON.parse(localStorage.getItem(SETTINGS_KEY)));
    } catch {
      localStorage.removeItem(SETTINGS_KEY);
    }
    // Telefon ayarı çıkmadan önce kaydedilmiş ağır görüntü ayarı bir kez hafifletilir.
    if (isTouch() && !this.settings.phoneReady) Object.assign(this.settings, { quality: 'phone', phoneReady: true });
    if (!ROLE_PRESETS[this.settings.role]) this.settings.role = 'amele';
    this.last = {};
    this.buildMenu();
  }

  buildMenu() {
    for (const [role, preset] of Object.entries(ROLE_PRESETS)) {
      const label = document.createElement('label');
      const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'role', value: role, checked: role === this.settings.role });
      const chip = document.createElement('i');
      chip.style.background = `linear-gradient(${preset.hardhatColor} 42%, ${preset.vestColor} 42%)`;
      label.append(input, chip, preset.title);
      $('roles').append(label);
    }
    $('name').value = this.settings.name;
    for (const input of document.querySelectorAll('input[name=mode]')) {
      input.checked = input.value === this.settings.mode;
      input.addEventListener('change', () => {
        this.settings.mode = input.value;
        this.save();
        this.onMode(input.value);
      });
    }
    $('quality').value = this.settings.quality;
    $('sensitivity').value = this.settings.sensitivity;
    $('volume').value = this.settings.volume;
    $('menu-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.settings.name = $('name').value.trim();
      this.settings.role = new FormData(event.target).get('role');
      this.settings.quality = $('quality').value;
      this.save();
      const kind = event.submitter?.value ?? 'solo';
      const code = $('code').value.trim().toUpperCase();
      if (!this.settings.name) return this.menuError('Önce adını yaz.');
      if (kind === 'join' && code.length !== 4) return this.menuError('Oda kodu dört harftir.');
      this.menuError('');
      return this.onStart(kind, { code, mode: this.settings.mode, resume: $('continue').checked && !$('continue-row').hidden });
    });
    // Kod kutusunda Enter, odaya katılır.
    $('code').addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      $('menu-form').requestSubmit(document.querySelector('button[value=join]'));
    });
    $('sensitivity').addEventListener('input', (event) => this.change('sensitivity', Number(event.target.value)));
    $('volume').addEventListener('input', (event) => this.change('volume', Number(event.target.value)));
    $('resume').addEventListener('click', () => this.onResume());
    $('quit').addEventListener('click', () => this.onQuit());
    $('back').addEventListener('click', () => location.reload());
  }

  change(key, value) {
    this.settings[key] = value;
    this.save();
    this.onSetting(key, value);
  }

  save() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
  }

  menuError(text) {
    $('menu-error').textContent = text;
  }

  offerSave(available) {
    $('continue-row').hidden = !available;
  }

  show(...ids) {
    for (const id of ['menu', 'loading', 'pause', 'ended']) $(id).hidden = !ids.includes(id);
    $('hud').hidden = !ids.includes('hud');
  }

  progress(value, text) {
    $('progress').value = value;
    if (text) $('loading-text').textContent = text;
  }

  ended(text) {
    $('ended-text').textContent = text;
    this.show('ended');
  }

  toast(text) {
    const item = document.createElement('div');
    item.textContent = text;
    $('toasts').append(item);
    while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
    setTimeout(() => item.remove(), 3200);
  }

  /** Hotbar resimlerini gerçek modellerden çeker. */
  drawIcons(renderer) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x3b3e42);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8578, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.position.set(2, 4, 3);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 50);
    renderer.setPixelRatio(1);
    renderer.setSize(132, 132, false);
    this.icons = {};
    for (const id of new Set(HOTBAR.flatMap((item) => item.variants ?? [item.held]))) {
      // Uzun çubukların kısası çizilir; yoksa resimde çizgi gibi kalırlar.
      const asset = AssetRegistry.create(id, ['steel_ibeam', 'rebar', 'wood_beam', 'ladder'].includes(id) ? { length: { rebar: 0.3, ladder: 1.3 }[id] ?? 0.7 } : {});
      scene.add(asset);
      const sphere = new THREE.Box3().setFromObject(asset).getBoundingSphere(new THREE.Sphere());
      camera.position.set(0.75, 0.6, 1).normalize().multiplyScalar((sphere.radius * 1.02) / Math.sin(THREE.MathUtils.degToRad(14))).add(sphere.center);
      camera.lookAt(sphere.center);
      renderer.render(scene, camera);
      this.icons[id] = renderer.domElement.toDataURL('image/png');
      AssetRegistry.dispose(asset);
    }
    $('hotbar').replaceChildren(
      ...HOTBAR.map((item) => {
        const slot = Object.assign(document.createElement('div'), { className: 'slot' });
        const image = Object.assign(new Image(), { src: this.icons[item.held], alt: item.label });
        slot.append(image, Object.assign(document.createElement('b'), { textContent: item.slot }));
        return slot;
      })
    );
  }

  /** Yalnızca değişen yazılar DOM'a gider. */
  text(id, value) {
    if (this.last[id] === value) return;
    this.last[id] = value;
    $(id).textContent = value;
  }

  update(player, gauge) {
    const { held, entry } = player;
    // Dokunmatikte öneri, düğmenin kendisidir.
    this.text('prompt', isTouch() && player.target?.id ? '' : player.prompt);
    this.hintsOff ||= isTouch(); // telefonda düğmelerin üstü yazılı
    this.text('hint', this.hintsOff ? '' : player.hint);
    $('hint').hidden = this.hintsOff;
    this.text('label', player.place ? '' : LABELS[held] ?? entry.label);
    this.text('gauge', gauge);
    $('gauge').hidden = !gauge;
    const plan = player.game.plan?.text() ?? '';
    this.text('plan', plan);
    $('plan').hidden = !plan;
    $('cross').hidden = player.thirdPerson;
    const key = `${player.slot}:${player.variant}:${Boolean(player.place)}`;
    if (this.last.slot === key) return;
    this.last.slot = key;
    $('hotbar').hidden = Boolean(player.place);
    HOTBAR.forEach((item, i) => {
      const slot = $('hotbar').children[i];
      slot.classList.toggle('on', item.slot === player.slot);
      if (item.variants && item.slot === player.slot) slot.firstChild.src = this.icons[item.variants[player.variant]];
    });
  }

  people(code, list) {
    $('room').hidden = !code;
    $('room-code').textContent = code ?? '';
    $('people').replaceChildren(...list.map(({ name, role }) => Object.assign(document.createElement('li'), { textContent: `${name}, ${ROLE_PRESETS[role].title}` })));
  }
}
