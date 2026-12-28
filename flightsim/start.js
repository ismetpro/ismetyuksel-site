// © İsmet Yüksel. Tüm hakları saklıdır. İzinsiz kopyalanamaz ve başka sitede yayınlanamaz.
// Simülatör sayfa açılır açılmaz arkada iner ve hazırlanır; oyuncu bu sırada uçağını seçer.
// Büyük dosyalar gzip'li parçalar halinde gelir, burada açılır ve tarayıcıda saklanır; sonraki açılış indirme beklemez.
(() => {
  const $ = id => document.getElementById(id);
  const start = $('start'), go = $('go'), bar = $('bar'), info = $('info'), many = $('many'), full = $('full'), canvas = $('view');
  // Görüntü ve dosyalar sayfadan sürüklenip ya da sağ tuşla kaydedilmesin.
  for (const type of ['contextmenu', 'dragstart']) document.addEventListener(type, e => e.preventDefault());
  // Tarayıcı fareyi vermezse (ör. Esc'den hemen sonra) hata simülatörü durdurmasın; ekrana yeniden tıklanınca denenir.
  const grab = canvas.requestPointerLock?.bind(canvas);
  canvas.requestPointerLock = () => { try { grab?.()?.catch?.(() => {}); } catch { /* fare yakalanamadı */ } };
  const phone = window.phone;                 // touch.js parmakla kullanılan cihazda doldurur
  const UPDATE = phone ? "Telefonunu ve tarayıcını güncelleyip yeniden dene (iPhone'da iOS 16.4 veya üstü gerekir)." : 'Güncel bir Chrome, Edge veya Firefox ile dene.';
  const label = text => { go.firstElementChild.textContent = text; };
  const hangar = window.hangar, MENU = 0, PICK = 100, LOOK = 200;
  let next = pick, game = null, loading = null, progress = 0, status = '';
  let wanted = null;                          // hazır olunca yapılacak iş; null ise oyuncu henüz uçak seçiyor
  let inside = false, state = MENU, page = '', applying = false;

  // Seçim ekranı açıkken 3B dünya çizilmez: simülatörün kareleri bekletilir.
  const frame = window.requestAnimationFrame.bind(window), held = [];
  let paused = false;
  window.requestAnimationFrame = f => paused ? (held.push(f), 0) : frame(f);
  const sounds = [], Audio = window.AudioContext || window.webkitAudioContext;
  if (Audio) window.AudioContext = class extends Audio {
    constructor(...a) { super(...a); sounds.push(this); }
    resume() { return paused ? Promise.resolve() : super.resume(); }
  };
  const pause = () => { paused = true; sounds.forEach(c => c.suspend().catch(() => {})); };
  const resume = () => { paused = false; sounds.forEach(c => c.resume().catch(() => {})); held.splice(0).forEach(f => frame(f)); };

  const fail = (text, then) => {
    wanted = null;
    inside = false;
    phone?.stop();
    window.room.close();
    hangar.hide();
    info.textContent = text;
    bar.hidden = true;
    go.hidden = false;
    label('Yeniden dene');
    many.hidden = true;
    start.classList.add('one');
    start.hidden = false;
    next = then ?? (() => { home(); pick(); });
  };

  function home() {
    if (game) pause();
    inside = false;
    wanted = null;
    hangar.hide();
    bar.hidden = true;
    go.hidden = many.hidden = false;
    label('Tek oyunculu');
    start.classList.remove('one');
    info.textContent = welcome;
    start.hidden = false;
    next = pick;
  }

  // Parçalar şifrelidir; anahtar sitenin adresinden üretilir, başka adreste açılmaz.
  const hex = text => Uint8Array.from(text.match(/../g), h => parseInt(h, 16));
  async function makeKey(salt) {
    const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + location.hostname));
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  }

  const shelf = window.caches ? caches.open('flightsim').catch(() => null) : Promise.resolve(null);
  async function tidy(list) {                 // eski sürümün parçaları silinir
    const store = await shelf, names = [...list.data, ...list.code].map(f => f.name);
    for (const r of await store?.keys() ?? []) if (!names.includes(r.url.split('/').pop())) await store.delete(r);
  }

  // Parçalar aynı anda iner, sırayla açılır; açılmış kopyalar bellekte birikmez.
  async function unpack(files, type, key, onBytes) {
    const store = await shelf, saved = [];
    const responses = files.map(async (f, i) => {
      const old = await store?.match('data/' + f.name).catch(() => null);
      saved[i] = !!old;
      return old ?? fetch('data/' + f.name);
    });
    responses.forEach(r => r.catch(() => {}));
    const { readable, writable } = new TransformStream();
    const feed = async () => {
      const out = writable.getWriter();
      try {
        for (const [i, waiting] of responses.entries()) {
          const response = await waiting;
          if (!response.ok) throw new Error(files[i].name + ' ' + response.status);
          const reader = response.body.getReader(), sealed = new Uint8Array(files[i].size);
          let at = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            onBytes(value.length);
            sealed.set(value, at);
            at += value.length;
          }
          const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: hex(files[i].iv) }, key, sealed).catch(error => {
            store?.delete('data/' + files[i].name).catch(() => {});      // bozuk kopya bir daha kullanılmasın
            throw error;
          });
          await out.write(new Uint8Array(plain));
          if (!saved[i]) store?.put('data/' + files[i].name, new Response(sealed)).catch(() => {});
        }
        await out.close();
      } catch (error) {
        out.abort(error).catch(() => {});
        throw error;
      }
    };
    const [blob] = await Promise.all([new Response(readable.pipeThrough(new DecompressionStream('gzip'))).blob(), feed()]);
    return URL.createObjectURL(blob.slice(0, blob.size, type));
  }

  const script = src => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(src));
    document.head.append(s);
  });

  // ---- arkada indirme ve hazırlama
  function report(part, text) {
    progress = part; status = text;
    if (!wanted) return;
    if (hangar.open) hangar.wait(part, text);
    else { bar.value = part; info.textContent = text; }
  }

  const unfit = () => {
    if (window.top !== window.self || location.hostname !== 'ismetyuksel.dev') return 'Flight Sim yalnızca ismetyuksel.dev adresinde çalışır.';
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) return 'Bu tarayıcıda 3B grafik (WebGL 2) kapalı. ' + UPDATE;
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    if (typeof DecompressionStream === 'undefined') return 'Tarayıcı çok eski. ' + UPDATE;
    return '';
  };

  // Son hazırlık tarayıcıyı bir an meşgul eder; oyuncunun elinin durduğu bir ana denk getirilir.
  let touched = 0;
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchmove']) addEventListener(type, () => { touched = performance.now(); }, { passive: true, capture: true });
  async function quiet() {
    const limit = performance.now() + 4000;
    while (!wanted && performance.now() < limit && performance.now() - touched < 500) await new Promise(r => setTimeout(r, 100));
  }

  async function prepare() {
    const urls = [];
    let failed = false;                       // bir parça inmezse kalanlar uyarı yazısını silmesin
    try {
      report(0, 'Yükleniyor…');
      const list = await (await fetch('data/list.json', { cache: 'no-cache' })).json();
      tidy(list).catch(() => {});
      const key = await makeKey(list.salt);
      const total = [...list.data, ...list.code].reduce((n, f) => n + f.size, 0);
      let got = 0;
      const onBytes = n => {
        if (failed) return;
        got += n;
        report(Math.min(.8, .8 * got / total), `Yükleniyor… ${(got / 1e6).toFixed(0)} / ${(total / 1e6).toFixed(0)} MB`);
      };
      const [dataUrl, codeUrl] = await Promise.all([
        unpack(list.data, 'application/octet-stream', key, onBytes),
        unpack(list.code, 'application/wasm', key, onBytes),
        script('data/' + list.loader)
      ]);
      urls.push(dataUrl, codeUrl);
      report(.8, 'Hazırlanıyor…');
      await quiet();
      game = await createUnityInstance(canvas, {
        arguments: [], dataUrl, codeUrl, frameworkUrl: 'data/' + list.framework,
        streamingAssetsUrl: 'StreamingAssets', companyName: 'Ismet Yuksel', productName: 'Flight Sim', productVersion: '1.0',
        devicePixelRatio: phone ? phone.pixelRatio() : 1, flight, room: window.room.api,
        showBanner: (message, kind) => (kind === 'error' ? console.error : console.warn)(message)
      }, p => report(.8 + .2 * p, 'Hazırlanıyor…'));
      dress();
      await new Promise(r => frame(() => frame(r)));
      if (wanted) wanted(); else pause();
    } catch (error) {
      failed = true;
      loading = null;
      throw error;
    } finally {
      urls.forEach(u => URL.revokeObjectURL(u));
    }
  }

  const load = () => {
    if (!loading) { loading = prepare(); loading.catch(error => { console.error(error); if (wanted) fail(LOST); }); }
  };
  const LOST = 'Yüklenemedi. İnternet bağlantını kontrol edip yeniden dene.';

  /** Simülatör hazırsa hemen, değilse hazır olunca yapar; bu arada ilerleme görünür. */
  function whenReady(act) {
    if (game) return act();
    wanted = act;
    load();
    report(progress, status || 'Yükleniyor…');
  }

  // ---- ekranlar
  function pick() {
    const problem = game ? '' : unfit();
    if (problem) return fail(problem);
    load();
    start.hidden = true;
    hangar.show();
  }

  function enter() {
    wanted = null;
    inside = true;
    start.hidden = true;
    bar.hidden = true;
    hangar.hide();
    if (!phone) full.hidden = !document.fullscreenEnabled || !!document.fullscreenElement;
    resume();
    canvas.focus();
  }

  hangar.onnext = () => {
    if (wanted) return;
    if (phone) phone.begin();                 // ses ve tam ekran dokunuş ister
    whenReady(() => {
      applying = true;
      try {
        game.SendMessage('Arayuz', 'Go', PICK + hangar.chosen);      // uçağı seçer
        game.SendMessage('Arayuz', 'Go', 1);                         // kalkış sayfası
      } finally { applying = false; }
      page = '';
      enter();
    });
  };
  hangar.onback = home;

  // Simülatör, uçak sayfasını açmak isteyince hafif ekran gösterilir.
  function back() {
    page = '';
    inside = false;
    full.hidden = true;
    hangar.show();
    pause();
  }
  // Menüde uzak orman, şehir ve gölgeler çizilmez; uçuş başlayınca oyuncunun görüntü ayarı geri gelir.
  let level = null, dimming = false, light = false;
  function dress() {
    const want = state === MENU;
    if (!game || level === null || want === light) return;
    light = want;
    dimming = true;
    try { game.SendMessage('Dunya', 'Set', want ? 0 : level); } finally { dimming = false; }
  }
  const none = { read(a) { a[0] = 0; }, write() {}, text() {} };
  const flight = {
    read: a => (phone?.flight ?? none).read(a),
    write: a => (phone?.flight ?? none).write(a),
    text(kind, value) {
      if (kind >= LOOK) { if (!dimming) level = kind - LOOK; }
      else if (kind >= PICK) { state = kind - PICK; if (state !== MENU) page = ''; queueMicrotask(dress); }
      else if (kind === 90) { if (!applying) { page = 'plane'; queueMicrotask(settle); } }
      else (phone?.flight ?? none).text(kind, value);
    }
  };
  function settle() { if (inside && page === 'plane' && state === MENU && $('room').hidden) back(); }

  window.room.onhide = () => {
    if (window.room.flying) {
      if (phone) phone.begin();
      if (game) return enter();
      go.hidden = many.hidden = true;
      bar.hidden = false;
      start.hidden = false;
      whenReady(enter);
    } else if (!inside) home();
    else settle();
  };

  go.addEventListener('click', () => next());
  many.addEventListener('click', () => {
    const problem = game ? '' : unfit();
    if (problem) return fail(problem);
    load();
    start.hidden = true;
    window.room.show();
  });
  canvas.addEventListener('webglcontextlost', () => fail('Cihaz belleği boşalttı ve görüntü kapandı.', () => location.reload()));
  const invited = window.room.invited;
  let welcome = info.textContent;
  if (invited) info.textContent = `${invited} odasına çağrıldın. “Çok oyunculu”ya bas; oda kodu hazır yazılı gelir.`;
  if (phone) {
    if (!invited) info.textContent = 'Uçağını ve havalimanını seç, haritada rotanı çiz, kalk ve in. Ekrandaki kollarla kumanda edilir; telefonu yan tutmak daha rahattır.';
    $('tip').textContent = phone.tip;
    $('tip').hidden = !phone.tip;
  }
  welcome = info.textContent;
  if (!navigator.connection?.saveData && !unfit()) load();       // veri tasarrufu açıksa düğmeye basılınca iner
  if (phone) return;
  full.addEventListener('click', async () => {
    try {
      await document.querySelector('.sim').requestFullscreen();
      await navigator.keyboard?.lock?.(['ControlLeft', 'KeyW', 'KeyS', 'KeyD', 'KeyA', 'KeyR', 'KeyF', 'Tab']);     // Ctrl+W sekmeyi kapatmasın
    } catch (error) { console.warn(error); }
    canvas.focus();
  });
  // Fare uçağı yönetirken Ctrl+W gibi bir kısayola basılırsa tarayıcı önce sorar.
  addEventListener('beforeunload', e => { if (document.pointerLockElement === canvas) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('fullscreenchange', () => { full.hidden = !inside || !!document.fullscreenElement; if (inside) canvas.focus(); });
})();
