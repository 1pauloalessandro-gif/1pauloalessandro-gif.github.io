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
// ratio: largura / lado maior; menor que 1 em foto vertical fora da grade quadrada
function srcsetAttr(src, widths, sizes, ratio) {
  var set = widths.map(function (w) {
    var file = w === 2400 ? src : src.replace(/\.webp$/i, '-' + w + '.webp');
    return file + ' ' + Math.round(w * (ratio || 1)) + 'w';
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

// Cada série é um "projeto" ou uma "serie" (campo "tipo" no JSON).
function isProjeto(data) {
  return data.tipo === 'projeto';
}

// Todas as séries do índice, na ordem do site (ignora as sem arquivo).
async function loadAllSeries() {
  var slugs = await loadSeriesOrder();
  var list = await Promise.all(slugs.map(function (slug) {
    return loadSeries(slug).then(
      function (data) { return { slug: slug, data: data }; },
      function () { return null; }
    );
  }));
  return list.filter(Boolean);
}

// Menu lateral agrupado em Projetos e Séries
function menuHtml(list, current) {
  return [['Projetos', true], ['Séries', false]].map(function (group) {
    var items = list.filter(function (s) { return isProjeto(s.data) === group[1]; });
    if (!items.length) return '';
    return '<li class="menu-group mono">' + group[0] + '</li>' + items.map(function (s, i) {
      var num = (i + 1) < 10 ? '0' + (i + 1) : '' + (i + 1);
      var cur = s.slug === current ? ' class="current"' : '';
      return '<li><a' + cur + ' href="' + seriePageHref(s.slug) + '"><span class="n">' + num + '</span> ' + s.data.title + '</a></li>';
    }).join('');
  }).join('');
}

// Nome do arquivo sem pasta nem extensão, ex.: "DSCF1766"
function photoName(path) {
  return decodeURIComponent(path).split('/').pop().replace(/[.][a-z]+$/i, '');
}

function loadSize(src) {
  return new Promise(function (resolve) {
    var img = new Image();
    img.onload = function () { resolve({ w: img.naturalWidth, h: img.naturalHeight }); };
    img.onerror = function () { resolve(null); };
    img.src = src;
  });
}

// Capa sorteada: fica de fora o que está em "capa_bloqueada" e toda foto
// vertical (conferida pela versão menor, quando existe).
async function pickCover(data) {
  var blocked = (data.capa_bloqueada || []).map(photoName);
  var candidates = shuffle((data.plates || []).filter(function (p) {
    return blocked.indexOf(photoName(p.image_webp)) === -1;
  }));
  for (var i = 0; i < candidates.length; i++) {
    var src = candidates[i].image_webp;
    var size = data.versoes_menores ? await loadSize(src.replace(/[.]webp$/i, '-800.webp')) : null;
    if (!size) size = await loadSize(src);
    if (size && size.w >= size.h) return src;
  }
  return data.cover;
}

function coverImg(s, widths, sizes) {
  var data = s.data;
  var cover = s.cover || data.cover;
  return '<img src="' + cover + '"' +
    (data.versoes_menores ? srcsetAttr(cover, widths, sizes) : '') +
    ' alt="Capa de ' + data.title + '">';
}

function projectCard(s) {
  var data = s.data;
  var resumo = data.resumo || (data.intro || '').split('. ')[0];
  // capa sorteada aparece inteira, para fotos verticais não serem cortadas
  return '<a class="project-card" href="' + seriePageHref(s.slug) + '">' +
    '<div class="project-img' + (data.ordem_aleatoria ? ' whole' : '') + '">' +
    coverImg(s, [800, 1600, 2400], '(max-width: 760px) 100vw, 780px') +
    '</div><div class="project-text">' +
    '<h3 class="display">' + data.title + '</h3>' +
    (resumo ? '<p>' + resumo + '</p>' : '') +
    '</div></a>';
}

function serieCard(s) {
  var data = s.data;
  var count = (data.plates || []).length;
  var metaParts = [];
  if (data.local) metaParts.push(data.local);
  if (data.ano) metaParts.push(data.ano);
  metaParts.push(count + (count === 1 ? ' imagem' : ' imagens'));
  return '<a class="series-card" href="' + seriePageHref(s.slug) + '">' +
    coverImg(s, [1600, 2400], '(max-width: 760px) 140vw, 600px') +
    '<div class="label">' +
    '<p class="name">' + data.title + '</p>' +
    '<p class="meta mono">' + metaParts.join(' — ') + '</p>' +
    '</div></a>';
}

async function renderHomeSeries() {
  var projects = document.getElementById('projectList');
  var grid = document.querySelector('.series-index-grid');
  if (!projects || !grid) return;

  var list = await loadAllSeries();
  if (!list.length) return; // sem dado ainda: mantém o HTML estático como está

  // Série sorteada: nem a capa é fixa
  await Promise.all(list.map(async function (s) {
    if (!s.data.ordem_aleatoria) return;
    hasRandomOrder = true;
    s.cover = await pickCover(s.data);
  }));

  projects.innerHTML = list.filter(function (s) { return isProjeto(s.data); }).map(projectCard).join('');
  grid.innerHTML = list.filter(function (s) { return !isProjeto(s.data); }).map(serieCard).join('');
  // a página cresceu depois de carregar: reposiciona quem chegou por um link #
  var alvo = window.location.hash && document.getElementById(window.location.hash.slice(1));
  if (alvo) alvo.scrollIntoView();
}

async function renderSeriePage(slug) {
  var data;
  try {
    data = await loadSeries(slug);
  } catch (e) {
    return; // sem dado ainda: mantém o HTML estático como está
  }

  document.title = data.title + ' — Paulo Melo';

  var kicker = document.querySelector('.series-header .kicker');
  if (kicker) kicker.textContent = isProjeto(data) ? 'Projeto' : 'Série';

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

  // Menu lateral com projetos e séries, destacando a página atual
  var menuList = document.querySelector('.series-menu ul');
  var list = await loadAllSeries();
  if (menuList && list.length) menuList.innerHTML = menuHtml(list, slug);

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
          '(max-width: 440px) 90vw, (max-width: 760px) 45vw, (max-width: 900px) 30vw, 340px',
          p.vertical && !data.ordem_aleatoria ? 0.66 : 1) : '') +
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

  // Rodapé: link pro próximo, na ordem do índice
  var pos = list.findIndex(function (s) { return s.slug === slug; });
  if (pos !== -1 && list.length > 1) {
    var next = list[(pos + 1) % list.length];
    var nextAnchor = document.querySelector('.series-pager a[href^="serie-"]');
    if (nextAnchor) {
      nextAnchor.setAttribute('href', seriePageHref(next.slug));
      nextAnchor.querySelector('.next-label').textContent = isProjeto(next.data) ? 'Próximo projeto ' : 'Próxima série ';
      nextAnchor.querySelector('.next-name').textContent = next.data.title + ' →';
    }
  }
}
