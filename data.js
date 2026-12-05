// Busca o "banco de dados" (arquivos JSON em /content, editados pelo painel
// em /admin) e monta a página com o conteúdo atual — hero, lista de séries,
// e a grade de fotos de cada série.

async function fetchJSON(path) {
  var res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error('não encontrado: ' + path);
  return res.json();
}

function toRoman(n) {
  var map = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  var res = '';
  map.forEach(function (pair) {
    while (n >= pair[0]) { res += pair[1]; n -= pair[0]; }
  });
  return res;
}

// Pré-carrega uma imagem antes de exibi-la (evita mostrar foto pela metade
// ou "quebrada" enquanto ainda baixa). Nunca trava mais que timeoutMs por
// foto, mesmo se ela falhar ou demorar demais numa rede lenta.
function preloadImage(src, timeoutMs) {
  return new Promise(function (resolve) {
    var done = false;
    function finish() { if (!done) { done = true; resolve(); } }
    var img = new Image();
    img.onload = finish;
    img.onerror = finish;
    img.src = src;
    setTimeout(finish, timeoutMs || 4500);
  });
}

// Embaralha uma cópia da lista (Fisher-Yates): toda posição tem a mesma
// chance para toda foto. Usado nas séries com "ordem_aleatoria": true.
function shuffle(list) {
  var a = list.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

// Ao voltar pelo botão do navegador, a página pode vir pronta da memória;
// nesse caso recarrega, para a ordem ser sorteada de novo.
var hasRandomOrder = false;
window.addEventListener('pageshow', function (e) {
  if (e.persisted && hasRandomOrder) window.location.reload();
});

// Séries com "versoes_menores": true têm nome-800.webp e nome-1600.webp ao lado
// de nome.webp (2400 px), geradas pela skill otimizar-imagens. Os valores "w"
// são o lado maior da foto, que é o que importa nas células quadradas e na capa.
// Se uma versão não existir (foto enviada pelo /admin), usa a foto principal.
function srcsetAttr(src, widths, sizes) {
  var set = widths.map(function (w) {
    var file = w === 2400 ? src : src.replace(/\.webp$/i, '-' + w + '.webp');
    return file + ' ' + w + 'w';
  }).join(', ');
  return ' srcset="' + set + '" sizes="' + sizes + '"' +
    ' onerror="this.onerror=null;this.removeAttribute(&quot;srcset&quot;)"';
}

async function loadHero() {
  var isMobile = window.matchMedia('(max-width: 760px)').matches;

  // ---- Celular: foto ESTÁTICA definida em content/hero.json ----
  // (painel /admin, coleção "Hero (celular)", ou editando o arquivo direto —
  // fotos ficam em images/uploads/hero-mobile/)
  if (isMobile) {
    await loadStaticHero('content/hero.json', 'heroSingle', 'heroSingleImg');
    return;
  }

  // ---- Computador: foto ESTÁTICA definida em content/hero-desktop.json ----
  // (painel /admin, coleção "Hero (computador)", ou editando o arquivo direto —
  // fotos ficam em images/uploads/hero-desktop/)
  await loadStaticHero('content/hero-desktop.json', 'heroDesktop', 'heroDesktopImg');
}

async function loadStaticHero(jsonPath, wrapId, imgId) {
  var wrap = document.getElementById(wrapId);
  var img = document.getElementById(imgId);
  if (!wrap || !img) return;
  try {
    var hero = await fetchJSON(jsonPath);
    if (!hero.image_webp) return; // sem foto cadastrada ainda: mantém o HTML como está
    await preloadImage(hero.image_webp);
    img.setAttribute('src', hero.image_webp);
    if (hero.alt) img.setAttribute('alt', hero.alt);
    wrap.classList.add('ready');
  } catch (e) {
    // sem esse JSON ainda: mantém o que já estiver no HTML
  }
}

async function loadSeriesOrder() {
  try {
    var idx = await fetchJSON('content/series-index.json');
    return idx.order || [];
  } catch (e) {
    return [];
  }
}

async function loadSeries(slug) {
  return fetchJSON('content/series/' + slug + '.json');
}

function seriePageHref(slug) {
  return 'serie-' + slug + '.html';
}

async function renderHomeSeries() {
  var menuList = document.querySelector('.series-menu--home ul');
  var grid = document.querySelector('.series-index-grid');
  if (!menuList || !grid) return;

  var slugs = await loadSeriesOrder();
  if (!slugs.length) return; // sem dado ainda: mantém o HTML estático como está

  var menuHtml = '';
  var gridHtml = '';
  var i = 1;

  for (var s = 0; s < slugs.length; s++) {
    var slug = slugs[s];
    var data;
    try {
      data = await loadSeries(slug);
    } catch (e) {
      continue; // série referenciada no índice mas sem arquivo ainda
    }
    var num = i < 10 ? '0' + i : '' + i;
    var href = seriePageHref(slug);
    var count = (data.plates || []).length;
    // Série sorteada: nem a capa é fixa
    var cover = data.cover;
    if (data.ordem_aleatoria && count) {
      hasRandomOrder = true;
      cover = shuffle(data.plates)[0].image_webp;
    }
    var metaParts = [];
    if (data.local) metaParts.push(data.local);
    if (data.ano) metaParts.push(data.ano);
    metaParts.push(count + (count === 1 ? ' imagem' : ' imagens'));

    menuHtml += '<li><a href="' + href + '"><span class="n">' + num + '</span> ' + data.title + '</a></li>';
    gridHtml += '' +
      '<a class="series-card" href="' + href + '">' +
      '<img src="' + cover + '"' +
      (data.versoes_menores ? srcsetAttr(cover, [1600, 2400], '(max-width: 760px) 140vw, 740px') : '') +
      ' alt="Capa da série ' + data.title + '">' +
      '<div class="label">' +
      '<p class="name">' + data.title + '</p>' +
      '<p class="meta mono">' + metaParts.join(' — ') + '</p>' +
      '</div>' +
      '</a>';
    i++;
  }

  menuList.innerHTML = menuHtml;
  grid.innerHTML = gridHtml;
}

async function renderSeriePage(slug) {
  var data;
  try {
    data = await loadSeries(slug);
  } catch (e) {
    return; // sem dado ainda: mantém o HTML estático como está
  }

  document.title = data.title + ' — Paulo Melo';

  var h1 = document.querySelector('.series-header h1');
  var meta = document.querySelector('.series-header .meta');
  var intro = document.querySelector('.series-header .intro');
  if (h1) h1.textContent = data.title;
  if (meta) {
    var metaParts = [];
    if (data.local) metaParts.push(data.local);
    if (data.ano) metaParts.push(data.ano);
    var count = (data.plates || []).length;
    metaParts.push(count + (count === 1 ? ' imagem' : ' imagens'));
    meta.textContent = metaParts.join(', ');
  }
  if (intro && data.intro) intro.textContent = data.intro;

  // Menu lateral com todas as séries, destacando a atual
  var menuList = document.querySelector('.series-menu ul');
  var slugs = await loadSeriesOrder();
  if (menuList && slugs.length) {
    var menuHtml = '';
    for (var i = 0; i < slugs.length; i++) {
      var sl = slugs[i];
      var num = (i + 1) < 10 ? '0' + (i + 1) : '' + (i + 1);
      var title = sl === slug ? data.title : sl;
      try {
        if (sl !== slug) { var other = await loadSeries(sl); title = other.title; }
      } catch (e) { /* mantém o slug como nome se o arquivo não existir */ }
      var curClass = sl === slug ? ' class="current"' : '';
      menuHtml += '<li><a' + curClass + ' href="' + seriePageHref(sl) + '"><span class="n">' + num + '</span> ' + title + '</a></li>';
    }
    menuList.innerHTML = menuHtml;
  }

  // Grade de fotos + visualizador em tela cheia
  var grid = document.getElementById('platesGrid');
  var lightboxTrack = document.querySelector('#lightbox .lightbox-track');
  if (grid && lightboxTrack && data.plates && data.plates.length) {
    var gridHtml = '';
    var trackHtml = '';
    var plates = data.plates;
    if (data.ordem_aleatoria) {
      hasRandomOrder = true;
      plates = shuffle(plates);
      // sem numeração e com células do mesmo tamanho (ver styles.css)
      grid.classList.add('equal');
      document.getElementById('lightbox').classList.add('equal');
    }
    plates.forEach(function (p, idx) {
      var num = data.ordem_aleatoria ? '' : toRoman(idx + 1);
      var metaLine = [p.local, p.ano].filter(Boolean).join(', ');
      gridHtml += '' +
        '<button class="plate-cell">' +
        '<img src="' + p.image_webp + '"' +
        (data.versoes_menores ? srcsetAttr(p.image_webp, [800, 1600, 2400],
          '(max-width: 440px) 90vw, (max-width: 760px) 45vw, (max-width: 900px) 30vw, 340px') : '') +
        ' loading="lazy" alt="' + p.title + '">' +
        (num ? '<span class="num mono">' + num + '</span>' : '') +
        (p.title || metaLine ? '<span class="cap">' +
        (p.title ? '<p class="title">' + p.title + '</p>' : '') +
        (metaLine ? '<p class="meta mono">' + metaLine + '</p>' : '') +
        '</span>' : '') +
        '</button>';
      trackHtml += '' +
        '<div class="lightbox-slide">' +
        '<img src="' + p.image_webp + '" loading="lazy" alt="' + p.title + '">' +
        '<div class="lightbox-caption">' +
        '<p class="num">' + num + '</p>' +
        (p.title ? '<p class="title">' + p.title + '</p>' : '') +
        (metaLine ? '<p class="meta mono">' + metaLine + '</p>' : '') +
        '</div></div>';
    });
    grid.innerHTML = gridHtml;
    lightboxTrack.innerHTML = trackHtml;
    if (window.initLightboxGrid) initLightboxGrid();
  }

  // Rodapé: link pra próxima série
  var slugsForPager = slugs.length ? slugs : [];
  var pos = slugsForPager.indexOf(slug);
  if (pos !== -1 && slugsForPager.length > 1) {
    var nextSlug = slugsForPager[(pos + 1) % slugsForPager.length];
    var nextData;
    try { nextData = await loadSeries(nextSlug); } catch (e) { nextData = { title: nextSlug }; }
    var nextLink = document.querySelector('.series-pager .next-name');
    var nextAnchor = document.querySelector('.series-pager a[href^="serie-"]');
    if (nextAnchor) nextAnchor.setAttribute('href', seriePageHref(nextSlug));
    if (nextLink) nextLink.textContent = nextData.title + ' →';
  }
}
