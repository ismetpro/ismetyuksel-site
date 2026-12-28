// Telefon ve tablet kumandaları. Simülatör her karede read() ile okur, göstergeleri write() ile yollar.
// Parmakla kullanılan cihazda window.phone dolar; bilgisayarda boş kalır ve hiçbir şey değişmez.
(() => {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const $ = id => document.getElementById(id);
  const FLAPS_DOWN = 1, FLAPS_UP = 2, CAMERA = 4, RUNWAY = 8, APPROACH = 16, ASSIST = 32, MUTE = 64, MAP = 128, GEAR = 256, PARKING = 512, AUTOPILOT = 1024, SPOILERS = 2048, PAUSE = 4096, SECOND = 8192, THIRD = 16384;
  const takeoff = kt => `Gazı sonuna kadar yukarı sür. ${kt} kt olunca sağdaki kolu hafifçe aşağı çek.`;
  const landing = kt => `${kt} kt tut, flapı ve takımı aç. Yere yaklaşınca gazı kes, kolu hafifçe aşağı çek.`;
  const HOVER = 'Kolu yarının üstüne sür, helikopter yükselir. Yarıda irtifayı korur, altında iner.';
  const now = { pitch: 0, roll: 0, throttle: -1, brake: 0, looking: 0, lookX: 0, lookY: 0, taps: 0, trim: 0, first: 0 };
  let flying = false;

  const tap = bit => { now.taps |= bit; };
  let guide = '', said = '', hintAt = 0;                // guide: kalkış ya da iniş öğüdü, said: simülatörün kısa bilgisi
  const showHint = () => { const text = said || guide; $('hint').textContent = text; $('hint').hidden = !text; };
  const hint = text => { guide = text; hintAt = performance.now(); showHint(); };

  // Bir parmağı bırakılana kadar aynı kumandaya bağlar.
  function hold(el, { down, move, up }) {
    let id = null;
    const end = e => {
      if (id === null || (e && e.pointerId !== id)) return;
      id = null;
      up?.();
    };
    el.addEventListener('pointerdown', e => {
      if (id !== null) return;
      e.preventDefault();
      id = e.pointerId;
      try { el.setPointerCapture(id); } catch { /* parmak çoktan kalkmış */ }
      down(e);
    });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) move?.(e); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, end);
    releases.push(() => end());
  }
  const releases = [];
  const releaseAll = () => releases.forEach(f => f());

  // ---- sağ kol: parmağın değdiği yer orta noktadır
  const stick = $('stick'), knob = stick.firstElementChild, REACH = 58;
  let cx = 0, cy = 0;
  const curve = v => Math.sign(v) * Math.max(0, (Math.abs(v) - .08) / .92) ** 1.4;
  const aim = (x, y) => {
    const d = Math.hypot(x, y), k = d > REACH ? REACH / d : 1;
    knob.style.transform = `translate(${x * k}px,${y * k}px)`;
    now.roll = curve(x * k / REACH);
    now.pitch = curve(y * k / REACH);          // aşağı çekmek burnu kaldırır
  };
  hold($('zone'), {
    down(e) {
      stick.style.transform = '';
      const r = stick.getBoundingClientRect();
      cx = e.clientX; cy = e.clientY;
      stick.style.transform = `translate(${cx - r.left - r.width / 2}px,${cy - r.top - r.height / 2}px)`;
      aim(0, 0);
    },
    move(e) { aim(e.clientX - cx, e.clientY - cy); },
    up() { stick.style.transform = ''; aim(0, 0); }
  });

  // ---- gaz kolu: bırakılan yerde kalır
  const throttle = $('throttle'), lever = throttle.firstElementChild;
  const showThrottle = v => {
    const p = Math.round(v * 100);
    lever.style.transform = `translateY(${(100 - p) * .97}%)`;      // sıfırda da çizgisi görünür
    $('g-thr').textContent = '%' + p;
    throttle.setAttribute('aria-valuenow', p);
  };
  const setThrottle = e => {
    const r = throttle.getBoundingClientRect(), edge = 14;
    now.throttle = Math.min(1, Math.max(0, (r.bottom - edge - e.clientY) / (r.height - 2 * edge)));
    showThrottle(now.throttle);
  };
  let letGo = 0;
  hold(throttle, { down: setThrottle, move: setThrottle, up() { letGo = 2; } });   // son değer en az bir kare okunsun

  hold($('brake'), {
    down() { now.brake = 1; $('brake').classList.add('on'); },
    up() { now.brake = 0; $('brake').classList.remove('on'); }
  });

  // ---- ortak uçuş düğmeleri; adlarını simülatör yazar
  hold($('a-1'), {
    down() { now.first = 1; $('a-1').classList.add('on'); },
    up() { now.first = 0; $('a-1').classList.remove('on'); }
  });
  for (const [id, bit] of [['a-2', SECOND], ['a-3', THIRD]]) $(id).addEventListener('pointerdown', () => tap(bit));

  // ---- boş yerde sürükleyince etrafa bakılır
  let lx = 0, ly = 0;
  hold($('look'), {
    down(e) { lx = e.clientX; ly = e.clientY; now.looking = 1; closeMenu(); },
    move(e) { now.lookX += (e.clientX - lx) * 1.8; now.lookY -= (e.clientY - ly) * 1.8; lx = e.clientX; ly = e.clientY; },
    up() { now.looking = 0; }
  });

  // ---- düğmeler
  const menu = $('menu'), more = $('more');
  const toggleMenu = open => { menu.hidden = !open; more.setAttribute('aria-expanded', open); };
  const closeMenu = () => toggleMenu(false);
  const press = (id, act) => $(id).addEventListener('click', act);
  let speeds = [55, 65], rotor = false, kind = '';
  const advise = what => { kind = what; hint(!what ? '' : rotor ? HOVER : what === 'takeoff' ? takeoff(speeds[0]) : landing(speeds[1])); };
  const runway = () => { tap(RUNWAY); advise('takeoff'); closeMenu(); };
  press('flap-down', () => tap(FLAPS_DOWN));
  press('flap-up', () => tap(FLAPS_UP));
  press('camera', () => tap(CAMERA));
  press('more', () => toggleMenu(menu.hidden));
  press('gear', () => tap(GEAR));
  press('f-gear', () => tap(GEAR));
  press('auto', () => tap(AUTOPILOT));
  press('map', () => { closeMenu(); tap(MAP); });
  press('m-plane', () => { closeMenu(); tap(PAUSE); });
  press('m-parking', () => tap(PARKING));
  press('m-spoiler', () => tap(SPOILERS));
  for (const [id, way] of [['trim-down', -1], ['trim-up', 1]]) hold($(id), { down() { now.trim = way; }, up() { now.trim = 0; } });
  press('again', runway);
  press('m-runway', runway);
  press('m-approach', () => { tap(APPROACH); advise('landing'); closeMenu(); });
  press('m-assist', () => tap(ASSIST));
  press('m-mute', () => tap(MUTE));
  press('m-close', closeMenu);
  press('m-full', () => { closeMenu(); fullscreen(); });

  // ---- simülatörle alışveriş
  const text = (id, value) => { const el = $(id); if (el.textContent !== value) el.textContent = value; };
  let reason = '', wasOn = false, wasGroup = 0, names = ['', '', '', '', ''];
  const dots = [...$('papi').children];
  const show = (id, on) => { if ($(id).hidden === on) $(id).hidden = !on; };
  const light = (id, on) => { $(id).classList.toggle('on', on); $(id).setAttribute('aria-pressed', on); };
  const flight = {
    read(a) {
      a[0] = 1;
      a[1] = now.pitch; a[2] = now.roll; a[3] = now.throttle; a[4] = now.brake;
      a[5] = now.looking; a[6] = now.lookX; a[7] = now.lookY; a[8] = now.taps;
      a[9] = now.trim; a[10] = now.first; a[11] = $('view').width / $('view').clientWidth || 1;
      now.lookX = now.lookY = now.taps = 0;
      if (letGo && --letGo === 0) now.throttle = -1;
    },
    write(a) {
      const [speed, alt, vs, heading, thr, flap, ground, stall, crashed, assist, muted, , on, gear, auto, parking, spoiler, fuel, route, bearing, km, minutes, above, final, heli, rotate, approach, over, group] = a;
      // menü, harita ve sonuç ekranında kumandalar gizlenir; dokunuşlar simülatörün kendi ekranına gider
      if (!!on !== wasOn) {
        wasOn = !!on;
        $('touch').hidden = !on;
        if (!on) { releaseAll(); closeMenu(); return; }
        speeds = [Math.round(rotate), Math.round(approach)]; rotor = !!heli;
        advise(group === 1 ? '' : ground ? 'takeoff' : alt < 1500 && final ? 'landing' : '');
      }
      if (!on) return;
      if (group !== wasGroup) {
        wasGroup = group;                       // 1 ortak uçuş, 2 tek başına
        $('touch').classList.toggle('group', group === 1);
        $('touch').classList.toggle('solo', group === 2);
        $('arms').hidden = !wasGroup;
        text('map', wasGroup ? names[3] : 'Harita');
        if (wasGroup) advise('');
      }
      $('touch').classList.toggle('low', !!ground);
      text('g-speed', String(Math.round(speed)));
      text('g-alt', String(Math.max(0, Math.round(alt))));
      text('g-vs', String(Math.round(vs / 10) * 10 || 0));
      text('g-hdg', String(Math.round(heading) % 360).padStart(3, '0'));
      text('g-flap', heli ? '–' : '%' + Math.round(flap * 100));
      text('g-fuel', '%' + Math.ceil(fuel * 100));
      show('gear', gear > 0);
      text('gear', gear === 2 ? 'Takım …' : 'Takım'); light('gear', gear === 1);
      light('f-gear', gear === 1); light('auto', !!auto); light('m-parking', !!parking); light('m-spoiler', spoiler > .1);
      show('next', !!route);
      if (route) {
        $('arrow').style.transform = `rotate(${bearing}deg)`;
        text('n-far', `${km.toFixed(1).replace('.', ',')} km · ${minutes < 1 ? '1 dk altı' : Math.round(minutes) + ' dk'}`);
        show('papi', !!final);
        if (final) {
          // dört ışık: çok beyaz yüksek, çok kırmızı alçak
          const angle = 3 + Math.atan(above / Math.max(120, km * 1000)) * 180 / Math.PI;
          dots.forEach((d, i) => d.classList.toggle('low', angle <= 3.5 - .33 * i));
        }
      }
      if (now.throttle < 0) showThrottle(thr);
      const warn = crashed ? reason : fuel <= 0 ? 'Yakıt bitti: düz bir yere süzül' : stall ? 'STALL! Burnu indir, gaz ver' : over ? 'Hız sınırı! Gazı kes' : '';
      text('warn', warn);
      $('warn').hidden = !warn;
      $('again').hidden = !crashed || group === 1;
      text('m-assist', (group ? names[4] : 'Uçuş yardımı') + ': ' + (assist ? 'açık' : 'kapalı'));
      text('m-mute', 'Ses: ' + (muted ? 'kapalı' : 'açık'));
      if (performance.now() - hintAt > 1500 && (crashed || (kind === 'takeoff' && !ground && performance.now() - hintAt > 9000) || (kind === 'landing' && ground && speed < 40))) advise('');
    },
    text(kind, value) {
      if (kind === 0) reason = value;
      else if (kind === 1) text('n-name', value);
      else if (kind === 3) { names = value.split('|'); [1, 2, 3].forEach(i => { text('a-' + i, names[i - 1]); show('a-' + i, !!names[i - 1]); }); }
      else { said = value; showHint(); }
    }
  };

  // ---- ses: iPhone'da ancak dokunuşla başlar, arka plana geçince susar
  const contexts = [], Audio = window.AudioContext || window.webkitAudioContext;
  if (Audio) window.AudioContext = class extends Audio { constructor(...a) { super(...a); contexts.push(this); } };
  const wake = () => contexts.forEach(c => { if (c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => {}); });
  for (const type of ['pointerup', 'touchend', 'click']) document.addEventListener(type, () => { if (flying) wake(); }, { capture: true, passive: true });

  // ---- ekran
  let lock = null;
  const stayAwake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } };
  async function fullscreen() {
    try {
      const box = document.querySelector('.sim');
      if (document.fullscreenEnabled && !document.fullscreenElement) await box.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation?.lock?.('landscape');
    } catch { /* iPhone desteklemez; sayfa olduğu gibi çalışır */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (!flying) return;
    if (document.hidden) { releaseAll(); contexts.forEach(c => c.suspend().catch(() => {})); }
    else { wake(); stayAwake(); }
  });
  addEventListener('blur', releaseAll);
  const showFull = () => { $('m-full').hidden = !document.fullscreenEnabled || !!document.fullscreenElement; };
  document.addEventListener('fullscreenchange', showFull);
  showFull();
  document.querySelector('.sim').addEventListener('contextmenu', e => e.preventDefault());
  for (const type of ['gesturestart', 'dblclick']) document.addEventListener(type, e => e.preventDefault());

  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  window.phone = {
    flight,
    tip: apple && !installed && !document.fullscreenEnabled ? "Tam ekran için Safari'de Paylaş düğmesine, sonra “Ana Ekrana Ekle”ye dokun." : '',
    // Çözünürlük: en çok 2 kat, toplam 1,6 milyon nokta
    pixelRatio() { return Math.max(1, Math.min(devicePixelRatio, 2, Math.sqrt(1.6e6 / (innerWidth * innerHeight)))); },
    begin() {
      flying = true;
      wake(); stayAwake(); fullscreen();
    },
    stop() { flying = wasOn = false; releaseAll(); $('touch').hidden = true; }
  };
})();
