// © İsmet Yüksel. Tüm hakları saklıdır. İzinsiz kopyalanamaz ve başka sitede yayınlanamaz.
// Simülatörü düğmeye basılınca yükler. Büyük dosyalar gzip'li parçalar halinde gelir ve burada açılır.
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
  let next = run, together = false;           // together: yüklenince oda paneli açılır

  const fail = (text, then = run) => {
    phone?.stop();
    window.room.close();
    info.textContent = text;
    bar.hidden = true;
    go.hidden = false;
    label('Yeniden dene');
    many.hidden = true;
    start.classList.add('one');
    start.hidden = false;
    next = then;
  };

  // Parçalar şifrelidir; anahtar sitenin adresinden üretilir, başka adreste açılmaz.
  const hex = text => Uint8Array.from(text.match(/../g), h => parseInt(h, 16));
  async function makeKey(salt) {
    const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + location.hostname));
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  }

  // Parçalar aynı anda iner, sırayla açılır; açılmış kopyalar bellekte birikmez.
  async function unpack(files, type, key, onBytes) {
    const responses = files.map(f => fetch('data/' + f.name));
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
          await out.write(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: hex(files[i].iv) }, key, sealed)));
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

  async function run() {
    if (window.top !== window.self || location.hostname !== 'ismetyuksel.dev') return fail('Flight Sim yalnızca ismetyuksel.dev adresinde çalışır.');
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) return fail('Bu tarayıcıda 3B grafik (WebGL 2) kapalı. ' + UPDATE);
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    if (typeof DecompressionStream === 'undefined') return fail('Tarayıcı çok eski. ' + UPDATE);

    go.hidden = many.hidden = true;
    start.classList.remove('one');
    bar.hidden = false;
    bar.value = 0;
    info.textContent = 'Yükleniyor…';
    const urls = [];
    let failed = false;                       // bir parça inmezse kalanlar uyarı yazısını silmesin
    try {
      const list = await (await fetch('data/list.json', { cache: 'no-cache' })).json();
      const key = await makeKey(list.salt);
      const total = [...list.data, ...list.code].reduce((n, f) => n + f.size, 0);
      let got = 0;
      const onBytes = n => {
        if (failed) return;
        got += n;
        bar.value = Math.min(.8, .8 * got / total);
        info.textContent = `Yükleniyor… ${(got / 1e6).toFixed(0)} / ${(total / 1e6).toFixed(0)} MB`;
      };
      const [dataUrl, codeUrl] = await Promise.all([
        unpack(list.data, 'application/octet-stream', key, onBytes),
        unpack(list.code, 'application/wasm', key, onBytes),
        script('data/' + list.loader)
      ]);
      urls.push(dataUrl, codeUrl);
      info.textContent = 'Hazırlanıyor…';
      await createUnityInstance(canvas, {
        arguments: [], dataUrl, codeUrl, frameworkUrl: 'data/' + list.framework,
        streamingAssetsUrl: 'StreamingAssets', companyName: 'Ismet Yuksel', productName: 'Flight Sim', productVersion: '1.0',
        devicePixelRatio: phone ? phone.pixelRatio() : 1, flight: phone?.flight, room: window.room.api,
        showBanner: (message, kind) => (kind === 'error' ? console.error : console.warn)(message)
      }, p => { bar.value = .8 + .2 * p; });
      if (phone) window.room.onhide = () => phone.begin();
      else full.hidden = !document.fullscreenEnabled;
      if (together) { start.hidden = true; return window.room.show(); }
      if (phone) return ready();
      start.hidden = true;
      canvas.focus();
    } catch (error) {
      console.error(error);
      failed = true;
      fail('Yüklenemedi. İnternet bağlantını kontrol edip yeniden dene.');
    } finally {
      urls.forEach(u => URL.revokeObjectURL(u));
    }
  }

  // Telefonda ses ve tam ekran yeni bir dokunuş ister.
  function ready() {
    bar.hidden = true;
    info.textContent = 'Sonraki ekranda uçağını, kalkış yerini ve rotanı seç. Uçarken solda gaz, flap ve fren, sağda kumanda kolu olur; kolu aşağı çekince burun kalkar.';
    label('Uçağını seç');
    start.classList.add('one');
    go.hidden = false;
    next = () => { start.hidden = true; phone.begin(); };
  }

  go.addEventListener('click', () => next());
  many.addEventListener('click', () => { together = true; next(); });
  canvas.addEventListener('webglcontextlost', () => fail('Cihaz belleği boşalttı ve görüntü kapandı.', () => location.reload()));
  const invited = window.room.invited;
  if (invited) info.textContent = `${invited} odasına çağrıldın. “Çok oyunculu”ya bas; oda kodu hazır yazılı gelir.`;
  if (phone) {
    if (!invited) info.textContent = 'Uçağını ve havalimanını seç, haritada rotanı çiz, kalk ve in. Ekrandaki kollarla kumanda edilir; telefonu yan tutmak daha rahattır.';
    $('tip').textContent = phone.tip;
    $('tip').hidden = !phone.tip;
    return;
  }
  full.addEventListener('click', async () => {
    try {
      await document.querySelector('.sim').requestFullscreen();
      await navigator.keyboard?.lock?.(['ControlLeft', 'KeyW', 'KeyS', 'KeyD', 'KeyA', 'KeyR', 'KeyF', 'Tab']);     // Ctrl+W sekmeyi kapatmasın
    } catch (error) { console.warn(error); }
    canvas.focus();
  });
  // Fare uçağı yönetirken Ctrl+W gibi bir kısayola basılırsa tarayıcı önce sorar.
  addEventListener('beforeunload', e => { if (document.pointerLockElement === canvas) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('fullscreenchange', () => { full.hidden = !!document.fullscreenElement; canvas.focus(); });
})();
