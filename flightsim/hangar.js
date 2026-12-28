// © İsmet Yüksel. Tüm hakları saklıdır. İzinsiz kopyalanamaz ve başka sitede yayınlanamaz.
// Uçak seçim ekranı. Simülatörden bağımsızdır: dosyalar inerken açılır, açıkken 3B dünya çizilmez.
// Sıra, simülatördeki uçak listesiyle aynı olmalıdır.
(() => {
  const $ = id => document.getElementById(id);
  const LEVELS = ['', 'Kolay', 'Orta', 'Zor'];
  const FLEET = [
    // dosya, ad, zorluk, seyir kt, stall kt, kalkış m, pist m, açıklama
    ['egitim', 'Eğitim Uçağı', 1, 100, 49, 330, 600, 'Tek motorlu, sakin ve affedici. İlk uçuş için en doğru seçim, her piste sığar.'],
    ['turboprop', 'Turboprop', 2, 210, 114, 725, 1150, 'Çift motorlu bölgesel yolcu uçağı. Kısa pistlere iner, kumandası sakindir.'],
    ['isjeti', 'İş Jeti', 2, 260, 109, 580, 1150, 'Çevik ve hızlı küçük jet. Çabuk tırmanır; inişte hızı erken azaltmak gerekir.'],
    ['savas', 'Savaş Uçağı', 3, 350, 129, 405, 1200, 'Çift motorlu, çok güçlü ve atak. Hızı kolay artar, hataları affetmez.'],
    ['kargo', 'Askerî Kargo', 2, 220, 122, 720, 1200, 'Dört pervaneli ağır nakliye uçağı. Kısa ve yüksek pistler için yapılmıştır.'],
    ['jetdar', 'Yolcu Jeti', 3, 280, 141, 870, 1450, 'İki motorlu dar gövdeli yolcu jeti. Uzun pist, erken planlama ister.'],
    ['jetgenis', 'Geniş Gövde', 3, 290, 152, 1010, 1650, 'Dört motorlu dev yolcu jeti. Ağır ve yavaş tepki verir, en uzun pistleri ister.'],
    ['helikopter', 'Helikopter', 3, 100, 0, 0, 0, 'Kurtarma helikopteri. Olduğu yerden kalkar, pist gerekmez. Gaz kolu yarının üstünde yükselir, altında alçalır.'],
    ['f16', 'F-16', 3, 380, 122, 250, 900, 'Tek motorlu, çok kıvrak jet. Sert dönüşte bile hızını korur; platforma inip kalkabilir.'],
    ['spitfire', 'Spitfire', 2, 220, 74, 190, 480, 'Pervaneli avcı. Jetlerden yavaş ama çok dar döner; altı makineli tüfeği vardır, füzesi yoktur.'],
    ['stuka', 'Stuka', 2, 165, 76, 250, 550, 'Pike bombardıman uçağı. Dik dalışta freni kendiliğinden açılır, düdüğü çalar; üç bomba taşır.']
  ];
  const make = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
  const picture = f => `planes/${f[0]}.webp`;
  let chosen = 0;

  function choose(i) {
    const f = FLEET[chosen = i];
    $('h-image').src = picture(f);
    $('h-name').textContent = f[1];
    $('h-text').textContent = f[7];
    const facts = [['Seyir', f[3] + ' kt'], ['Stall', f[4] ? f[4] + ' kt' : 'yok'], ['Kalkış', f[5] ? f[5] + ' m' : 'dikey'], ['Pist', f[6] ? f[6] + ' m+' : 'gerekmez']];
    $('h-facts').replaceChildren(...facts.map(([k, v]) => { const d = make('div'); d.append(make('dt', k), make('dd', v)); return d; }));
  }

  $('h-list').append(...FLEET.map((f, i) => {
    const card = make('label'), input = make('input'), img = make('img');
    input.type = 'radio'; input.name = 'plane'; input.checked = i === 0;
    input.onchange = () => choose(i);
    img.src = picture(f); img.alt = ''; img.width = 416; img.height = 232;
    card.append(input, img, make('b', f[1]), make('span', LEVELS[f[2]]));
    return card;
  }));
  choose(0);

  const go = $('h-go');
  window.hangar = {
    get chosen() { return chosen; },
    get open() { return !$('hangar').hidden; },
    onnext: null, onback: null,
    show() { this.wait(null); $('hangar').hidden = false; $('h-list').querySelectorAll('input')[chosen].focus({ preventScroll: true }); },
    hide() { $('hangar').hidden = true; },
    /** part: 0-1 arası ilerleme; null ise düğme normale döner. */
    wait(part, text = 'İleri') {
      go.classList.toggle('busy', part !== null);
      $('h-bar').style.transform = `scaleX(${part ?? 0})`;
      if ($('h-label').textContent !== text) $('h-label').textContent = text;
    }
  };
  $('hangar').onsubmit = e => { e.preventDefault(); window.hangar.onnext?.(); };
  $('h-back').onclick = () => window.hangar.onback?.();
})();
