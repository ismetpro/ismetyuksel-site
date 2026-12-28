/**
 * Telefon ve tablet kumandası. Sol taraf yürüme çubuğu, sağ taraf bakış; düğmeler
 * klavyeyle aynı yoldan geçer (Player.keyDown / keyUp), oyun kuralı içermez.
 */
export const isTouch = () => matchMedia('(hover: none) and (pointer: coarse)').matches;

const STICK = 52; // çubuğun tam itildiği uzaklık, piksel
const SPRINT = 88; // bunun ötesi koşu
const LOOK = 2.3; // parmak, fareden az yol alır

/** [yazı, tuş, başlık] · '@' ile başlayanlar tuş değil, oyuncu eylemidir. */
const BUILD = [['↺', '@left', 'Sola çevir'], ['↻', '@right', 'Sağa çevir'], ['90°', 'KeyR'], ['Yatır', 'KeyT'], ['Hizala', 'KeyG'], ['Fırlat', 'KeyQ']];
const LADDER = [['Fırlat', 'KeyQ']];
const DRIVE = [['Doğrult', 'KeyU'], ['Kamera', 'KeyC']];
const SETS = {
  concrete_mixer: { row: DRIVE, pad: [['Oluk ▲', 'ArrowUp'], ['Oluk ◀', 'ArrowLeft'], ['Beton', 'KeyQ'], ['Oluk ▼', 'ArrowDown'], ['Oluk ▶', 'ArrowRight'], ['Fren', 'Space']] },
  concrete_pump: { row: DRIVE, pad: [['Ayaklar', 'KeyQ'], ['Fren', 'Space']] },
  excavator: { row: DRIVE, pad: [['Bom ▲', 'ArrowUp'], ['Kol dışa', 'KeyR'], ['Kepçe topla', 'KeyT'], ['Dön ◀', 'ArrowLeft'], ['Bom ▼', 'ArrowDown'], ['Kol içe', 'KeyF'], ['Kepçe boşalt', 'KeyG'], ['Dön ▶', 'ArrowRight']] },
  wheelbarrow: { row: [], pad: [], act: 'Boşalt' },
  nozzle: { row: [], pad: [], act: 'Dök' },
  contractor_chair: { row: [], pad: [] },
};
const GIANT = [['Sıradaki iş', 'KeyX'], ['Dron', 'KeyV']];
const HOIST = [['Kat ▼', 'ArrowDown', 'Asansör: aşağı kat seç'], ['Kat ▲', 'ArrowUp', 'Asansör: yukarı kat seç'], ['Asansör', 'KeyB']];
const CRANE = [['İndir', 'KeyF'], ['Kaldır', 'KeyR']];
const RIG_ACTS = { rig: 'Del', excavator: 'Kaz', pump: 'Dök', crane: 'Bağla' };
const ACTS = { hammer: 'Çak', trowel: 'Harç sür', sledgehammer: 'Vur', shovel: 'Kaz', cutting_saw: 'Kes' };

export class Touch {
  /** @param {{ player: () => object, playing: () => boolean, pause: Function }} setup */
  constructor({ player, playing, pause }) {
    Object.assign(this, { player, playing });
    this.root = document.getElementById('touch');
    this.root.hidden = false;
    document.body.classList.add('touch');
    const find = (id) => document.getElementById(id);
    this.stick = find('stick');
    this.act = find('t-act');
    this.use = find('t-use');
    this.row = find('t-row');
    this.pad = find('t-pad');
    this.jump = find('t-jump');
    this.take = find('t-take');
    this.pointers = new Map();
    this.held = new Map();
    this.shown = '';

    this.root.addEventListener('pointerdown', (event) => this.down(event));
    this.root.addEventListener('pointermove', (event) => this.move(event));
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) this.root.addEventListener(name, (event) => this.up(event));
    // Tarayıcının sayfayı kaydırması, büyütmesi ve uzun basma menüsü oyuna karışmasın.
    for (const name of ['touchstart', 'touchmove']) this.root.addEventListener(name, (event) => event.preventDefault(), { passive: false });
    for (const name of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(name, (event) => event.target.closest?.('.sheet') || event.preventDefault());
    find('t-menu').addEventListener('pointerup', pause);
    find('plan').addEventListener('pointerup', () => this.playing() && this.player().equipNext());
    find('hotbar').addEventListener('pointerup', (event) => {
      const index = [...find('hotbar').children].indexOf(event.target.closest('.slot'));
      if (index >= 0 && this.playing()) this.player().selectSlot((index + 1) % 10);
    });
  }

  down(event) {
    if (!this.playing()) return;
    const player = this.player();
    this.root.setPointerCapture?.(event.pointerId);
    const button = event.target.closest('button');
    const pointer = { x: event.clientX, y: event.clientY, kind: 'look' };
    if (button) {
      pointer.button = button;
      pointer.kind = button === this.act ? 'look' : 'button';
      button.classList.add('on');
      this.press(player, button.dataset.key);
    } else if (event.clientX < innerWidth * 0.42 && ![...this.pointers.values()].some(({ kind }) => kind === 'stick')) {
      pointer.kind = 'stick';
      this.stick.style.left = `${event.clientX}px`;
      this.stick.style.top = `${event.clientY}px`;
      this.stick.classList.add('on');
    }
    this.pointers.set(event.pointerId, pointer);
  }

  move(event) {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer || !this.playing()) return;
    const player = this.player();
    const [dx, dy] = [event.clientX - pointer.x, event.clientY - pointer.y];
    if (pointer.kind === 'stick') {
      const length = Math.hypot(dx, dy);
      const amount = length < 7 ? 0 : Math.min(1, length / STICK) / length;
      player.stick.x = dx * amount;
      player.stick.y = -dy * amount;
      player.stick.run = length > SPRINT;
      const reach = Math.min(length, STICK) / Math.max(1, length);
      this.stick.firstElementChild.style.transform = `translate(${dx * reach}px, ${dy * reach}px)`;
      this.stick.classList.toggle('run', player.stick.run);
    } else if (pointer.kind === 'look') {
      // Kullan düğmesinden kaydırınca da bakılır: harç sürerken nişan alınabilsin.
      player.look(dx * LOOK, dy * LOOK);
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    }
  }

  up(event) {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) return;
    this.pointers.delete(event.pointerId);
    const player = this.player();
    if (pointer.kind === 'stick') this.centre(player);
    if (!pointer.button) return;
    pointer.button.classList.remove('on');
    if (player) this.lift(player, pointer.button.dataset.key);
  }

  centre(player) {
    if (player) Object.assign(player.stick, { x: 0, y: 0, run: false });
    this.stick.classList.remove('on', 'run');
    this.stick.firstElementChild.style.transform = '';
  }

  press(player, key) {
    if (key === '@act') player.press();
    else if (key === '@take') player.pickUp();
    else if (key === '@left' || key === '@right') {
      const turn = () => this.playing() && player.wheel(key === '@left' ? 1 : -1, false);
      turn();
      clearInterval(this.held.get(key));
      this.held.set(key, setInterval(turn, 130));
    } else player.keyDown(key);
  }

  lift(player, key) {
    if (key === '@act') player.release();
    else if (this.held.has(key)) {
      clearInterval(this.held.get(key));
      this.held.delete(key);
    } else if (!key.startsWith('@')) player.keyUp(key);
  }

  /** Oyun durunca basılı kalan bir şey olmasın. */
  releaseAll() {
    this.held.forEach((timer) => clearInterval(timer));
    this.held.clear();
    this.pointers.forEach(({ button }) => button?.classList.remove('on'));
    this.pointers.clear();
    this.centre(this.player());
  }

  /** Eldekine ya da binilen makineye göre düğmeler; yalnızca değişince yazılır. */
  update(player) {
    const { place, held, placing } = player;
    if (player.giant && (place || player.drone || !placing)) return void this.updateOperator(player);
    const type = place && (place.seat === 'nozzle' ? 'nozzle' : place.object.type);
    const offer = place ? 'Bırak' : player.target?.id ? player.prompt.replace(/^E: /, '') : '';
    const leave = place && ['driver', 'sit'].includes(place.seat) ? 'İn' : offer;
    const shown = [type, held, placing, leave, player.soil, player.giant].join();
    if (shown === this.shown) return;
    this.shown = shown;
    const set = SETS[type];
    const act = set ? set.act : held === 'ladder' ? 'Kur' : placing ? 'Koy' : held === 'shovel' && player.soil ? 'Boşalt' : ACTS[held];
    this.act.hidden = !act;
    this.act.textContent = act ?? '';
    this.use.hidden = !leave;
    this.use.textContent = leave;
    this.jump.hidden = Boolean(place);
    this.take.hidden = Boolean(place);
    this.fill(this.row, [...(set ? set.row : held === 'ladder' ? LADDER : placing ? BUILD : []), ...(player.giant ? [...GIANT, ...HOIST] : [])]);
    this.fill(this.pad, set?.pad ?? []);
    this.pad.classList.toggle('wide', (set?.pad.length ?? 0) > 6);
  }

  /** Dünya harikaları: yayayken asansör ve sıradaki iş, makinede kumanda. */
  updateOperator({ rig, target, held, soil, drone }) {
    const offer = rig ? 'İn' : target?.id ? target.text.replace(/^E: /, '') : '';
    const act = drone ? '' : rig ? (rig.kind === 'excavator' && rig.s.load ? 'Boşalt' : rig.over && rig.s.load >= 0 ? 'Bırak' : RIG_ACTS[rig.kind]) : held === 'shovel' && soil ? 'Boşalt' : ACTS[held];
    const shown = ['giant', offer, act, drone, rig?.kind].join();
    if (shown === this.shown) return;
    this.shown = shown;
    this.act.hidden = !act;
    this.act.textContent = act ?? '';
    this.use.hidden = !offer || drone;
    this.use.textContent = offer;
    this.jump.hidden = this.take.hidden = Boolean(rig) || drone;
    this.fill(this.row, drone ? [['Dronu kapat', 'KeyV']] : rig ? [...GIANT, ['Kabin', 'KeyC'], ...(rig.over ? CRANE : [])] : [...GIANT, ...HOIST]);
    this.fill(this.pad, []);
  }

  fill(parent, list) {
    const key = list.map(([, code]) => code).join();
    if (parent.dataset.list === key) return;
    parent.dataset.list = key;
    parent.replaceChildren(...list.map(([text, code, title = text]) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: text, ariaLabel: title });
      button.dataset.key = code;
      return button;
    }));
  }
}
