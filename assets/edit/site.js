/* ===========================================================================
   Black Star Mersch - Admin-Beräich: Deel fir all Besucher (kleng).

   Muster wéi bei Rondpoint, Krombach an HB Péiteng: "Login" ënnen am Footer,
   duerno gëtt direkt op der Säit geännert. Dës Datei:
     - liest de verëffentlechte Stand (assets/edit/content.js -> BSM_PUBLISHED)
       oder, am Browser vum Admin, den nach net gespäicherten Entworf,
     - gëtt de Säiten d'Donnéeë fir d'Lëschten (Diashow, Erfolleger, Trainingen,
       Matcher, Spillbäll, News, Agenda, Sponsoren),
     - setzt geännert Texter a Fotoen,
     - setzt "Login" an de Footer a lued den Editor (editor.js) eréischt no dem Login.

   Späicheren: CONFIG.mode
     'github' - de Browser schreift de Stand als EEN Commit direkt an d'GitHub-Repo.
                De GitHub-Schlëssel läit nëmme verschlësselt an assets/edit/accounts.json
                a gëtt eréischt beim Login mam Passwuert opgemaach (keen eegene Server).
     'worker' - Alternativ: iwwer de Cloudflare-Worker (worker/, kuck ADMIN.md).
   GitHub Pages weist den neie Stand no e puer Minutten.
   =========================================================================== */
(function () {
  'use strict';

  var CONFIG = {
    mode: 'github',                         // 'github' | 'worker'
    repo: 'nave-lu/blackstar-mersch-website',
    branch: 'main',
    api: ''                                 // nëmme fir 'worker'
  };

  /* ---------- Basis-Adress (Säiten op verschiddenen Niveauen) ---------- */
  var self = document.currentScript;
  var BASE = (self && self.src ? self.src : '').replace(/assets\/edit\/site\.js.*$/, '');
  var REL = (function () {
    // relativen Prefix fir Bild-Adressen: "" op der Wuerzel, "../" an Ënnerdossieren
    var p = location.pathname.replace(/[^/]*$/, '');
    var b = BASE.replace(/^https?:\/\/[^/]+/, '');
    if (!b || p.indexOf(b) !== 0) return '';
    var depth = p.slice(b.length).split('/').filter(Boolean).length;
    return new Array(depth + 1).join('../');
  })();
  var PAGE = (function () {
    var b = BASE.replace(/^https?:\/\/[^/]+/, '') || '/';
    var p = decodeURIComponent(location.pathname);
    if (p.indexOf(b) === 0) p = p.slice(b.length);
    p = p.replace(/^\/+/, '');
    if (!p || /\/$/.test(p)) p += 'index.html';
    return p;
  })();

  /* ---------- Späicher (alles try/catch: privat Fënster) ---------- */
  var LS = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  var SS = {
    get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { try { sessionStorage.removeItem(k); } catch (e) {} }
  };
  var KEY = { draft: 'bsm-edit-draft', pending: 'bsm-edit-pending', session: 'bsm-edit-session', open: 'bsm-edit-open', master: 'bsm-edit-k', user: 'bsm-edit-user' };
  function parse(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }

  var published = window.BSM_PUBLISHED || {};
  function savedState() {
    var pend = parse(LS.get(KEY.pending));
    // ofgeschéckt, awer GitHub Pages weist et nach net: bis dohin dee Stand weisen
    if (pend && pend.state && (!published.savedAt || published.savedAt < pend.state.savedAt)) return pend.state;
    if (pend) LS.del(KEY.pending);
    return published;
  }
  function loggedIn() { return !!SS.get(KEY.session); }
  var content = (loggedIn() && parse(LS.get(KEY.draft))) || savedState() || {};

  /* ---------- Hëllefen ---------- */
  function url(p) {
    if (!p) return '';
    if (/^(https?:|data:|blob:|\/\/)/.test(p)) return p;
    if (p.indexOf('idb:') === 0) return '';                    // neit Foto, nach net gespäichert: gëtt duerno gesat
    return REL + p.replace(/^\.?\//, '');
  }
  function norm(src) {
    // Bild-Adress -> Wuerzel-relativ, ouni ../ an ouni ?v=
    if (!src) return '';
    var a = document.createElement('a');
    a.href = src;
    if (a.protocol === 'blob:' || a.protocol === 'data:') return src;
    var b = BASE || (location.origin + '/');
    var full = a.href.split('?')[0].split('#')[0];
    return full.indexOf(b) === 0 ? full.slice(b.length) : full;
  }
  function data(name, fallback) {
    var v = content[name];
    return v === undefined || v === null ? fallback : v;
  }
  function lang() { var l = LS.get('bsm_lang'); return l && l !== 'lu' ? l : 'lu'; }
  function pick(obj, l) { if (!obj) return ''; if (typeof obj === 'string') return obj; return obj[l || lang()] || obj.lu || obj.de || obj.fr || obj.en || ''; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* Erlaabt Formatéierung an engem geännerten Text */
  function clean(html) {
    var box = document.createElement('div');
    box.innerHTML = html;
    (function walk(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1) { c.remove(); return; }
        var t = c.tagName.toLowerCase();
        if (['b', 'strong', 'i', 'em', 'br', 'a', 'span', 'u'].indexOf(t) < 0) {
          walk(c);
          while (c.firstChild) n.insertBefore(c.firstChild, c);
          c.remove();
          return;
        }
        Array.prototype.slice.call(c.attributes).forEach(function (at) {
          var keep = (t === 'a' && (at.name === 'href' || at.name === 'target' || at.name === 'rel' || at.name === 'class')) ||
                     (t === 'span' && at.name === 'data-i18n');
          if (!keep || /^\s*javascript:/i.test(at.value)) c.removeAttribute(at.name);
        });
        walk(c);
      });
    })(box);
    return box.innerHTML;
  }

  /* ---------- Spiller (Trainingen) ---------- */
  var GYMS = {
    omnisport: { plan: 'rue des Prés', name: 'Hall Omnisport Mersch', page: 'gyms/hall-omnisport.html' },
    krounebierg: { plan: 'Krounebierg', name: 'Krounebierg', page: 'gyms/hall-krounebierg.html' },
    eimab1: { plan: 'EIMAB 1', name: 'EIMAB 1', page: 'gyms/eimab.html' },
    eimab2: { plan: 'EIMAB 2', name: 'EIMAB 2', page: 'gyms/eimab.html' },
    ermesinde: { plan: 'Ermesinde', name: 'Lycée Ermesinde', page: 'gyms/lycee-ermesinde.html' }
  };
  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  /* Wéi eng Zeil vum Trainingsplang op wéi enger Ekippe-Säit steet */
  var TEAM_PLAN = {
    'teams/babybasket.html': 'plan.cat11', 'teams/u10-prepoussins.html': 'plan.cat0', 'teams/u12-poussins.html': 'plan.cat1',
    'teams/u16-scolaires.html': 'plan.cat3', 'teams/u18-cadets.html': 'plan.cat4', 'teams/senior-a-men.html': 'plan.cat5',
    'teams/senior-b-men.html': 'plan.cat6', 'teams/senior-c-men.html': 'plan.cat6', 'teams/senior-a-women.html': 'plan.cat7',
    'teams/senior-b-women.html': 'plan.cat8'
  };
  function gymFromLabel(label) {
    for (var k in GYMS) if (GYMS[k].plan === label || GYMS[k].name === label) return k;
    return '';
  }

  /* ---------- Matcher ---------- */
  function games(arr, page) {
    if (!arr) return arr;
    /* Originalen fir den Admin (fir verstoppt Matcher erëm ze weisen) */
    window.BSM_GAMES_RAW = (window.BSM_GAMES_RAW || []).concat(JSON.parse(JSON.stringify(arr)).map(function (g) { g._page = page || PAGE; return g; }));
    var ov = data('gameEdits', {});
    for (var i = arr.length - 1; i >= 0; i--) {
      var g = arr[i], o = ov[g.gameNumber];
      if (!o) continue;
      if (o.hidden) { arr.splice(i, 1); continue; }
      if (o.time !== undefined) g.time = o.time || null;
      if (o.date) {
        g.date = o.date;
        var d = new Date(o.date + 'T12:00:00');
        g.weekday = (d.getDay() + 6) % 7;
      }
    }
    var own = data('ownGames', []);
    var today = new Date(); today = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    own.forEach(function (g) {
      if (g.hidden || !g.date) return;
      if (page === 'index' ? g.date < today : page === 'ball' ? g.teamPage !== 'teams/senior-a-men.html' : g.teamPage !== PAGE) return;
      var d = new Date(g.date + 'T12:00:00');
      arr.push({
        date: g.date, weekday: (d.getDay() + 6) % 7, time: g.time || null, homeAway: g.homeAway || 'home',
        opponent: g.opponent || '', opponentCode: null, venue: g.venue || '', gameNumber: '', competition: g.competition || '',
        teamPage: g.teamPage, teamLabelKey: (/teams\/(senior-[abc]-(?:men|women))\.html/.exec(g.teamPage || '') || [])[1] ? 'team.' + /teams\/(senior-[abc]-(?:men|women))\.html/.exec(g.teamPage)[1] : null,
        teamLabel: g.teamLabel || '', bsmName: 'Black Star Mersch', own: true
      });
    });
    return arr;
  }

  /* ---------- Texter a Fotoen setzen ---------- */
  var DYNAMIC = '#heroSlides,#ticker,#merchTicker,#games,#gamesGrid,#agendaGrid,#planTable,#committeeGrid,#timeline,#nextGamesList,' +
    '#ballGames,#ballHighlights,#teamDivision,#dots,#newsList [data-own],#newswrap [data-own],.bsm-ui,#articleState,#notFoundState,' +
    'script,style,noscript,svg,.cc-banner,.map-consent,iframe';

  /* Elementer, déi Skripter derbäisetzen (eegen News, Admin), zielen net mat,
     soss géif sech d'Adress vun de feste Elementer verschieben. */
  function skip(el) { return el.hasAttribute('data-own') || el.classList.contains('bsm-ui') || el.hasAttribute('data-bsm-login'); }
  function elementId(el) {
    var parts = [];
    while (el && el !== document.body && el.parentElement) {
      var t = el.tagName.toLowerCase(), i = 0, s = el;
      while ((s = s.previousElementSibling)) if (s.tagName === el.tagName && !skip(s)) i++;
      parts.unshift(t + ':' + i);
      el = el.parentElement;
    }
    return PAGE + '|' + parts.join('>');
  }
  function byId(eid) {
    var parts = eid.split('|');
    if (parts[0] !== PAGE) return null;
    var el = document.body;
    var steps = parts[1].split('>');
    for (var i = 0; i < steps.length && el; i++) {
      var m = /^([a-z0-9-]+):(\d+)$/.exec(steps[i]);
      if (!m) return null;
      var n = +m[2], found = null;
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
        if (c.tagName.toLowerCase() === m[1] && !skip(c)) { if (n === 0) { found = c; break; } n--; }
      }
      el = found;
    }
    return el;
  }

  function applyTexts() {
    var texts = data('texts', {});
    var cur = lang();
    var hasI18n = typeof i18n !== 'undefined';
    ['fr', 'de', 'en'].forEach(function (l) {
      var t = texts[l]; if (!t || !hasI18n) return;
      i18n[l] = i18n[l] || {};
      for (var k in t) i18n[l][k] = t[k];
    });
    var lu = texts.lu || {};
    for (var k in lu) {
      document.querySelectorAll('[data-i18n="' + k + '"]').forEach(function (el) {
        el.dataset.i18nOrig = lu[k];
        if (cur === 'lu') el.textContent = lu[k];
      });
    }
    if (cur !== 'lu' && hasI18n && typeof window.setLang === 'function' && (texts.fr || texts.de || texts.en)) window.setLang(cur);
    var any = texts['*'] || {};
    for (var id in any) {
      var el = byId(id);
      if (el && !el.closest(DYNAMIC)) { if (!el.dataset.bsmOrig) el.dataset.bsmOrig = el.innerHTML; el.innerHTML = clean(any[id]); }
    }
  }

  var photoMap = null;
  function applyPhotos(root) {
    var photos = data('photos', {});
    photoMap = photos;
    if (!Object.keys(photos).length) return;
    (root || document).querySelectorAll('img').forEach(function (img) {
      if (img.closest('.bsm-ui')) return;
      var orig = img.dataset.bsmSrc || norm(img.getAttribute('src'));
      if (!(orig in photos)) return;
      img.dataset.bsmSrc = orig;
      var v = photos[orig];
      if (!v) {
        img.dataset.bsmHidden = '1';
        if (document.body.classList.contains('bsm-editing')) { img.style.display = ''; img.style.opacity = '.3'; }
        else img.style.display = 'none';
        return;
      }
      img.style.display = ''; img.style.opacity = ''; img.removeAttribute('data-bsm-hidden');
      setSrc(img, v);
    });
    (root || document).querySelectorAll('[style*="background-image"]').forEach(function (el) {
      var m = /url\(['"]?([^'")]+)['"]?\)/.exec(el.style.backgroundImage);
      if (!m) return;
      var orig = el.dataset.bsmSrc || norm(m[1]);
      if (!(orig in photos)) return;
      el.dataset.bsmSrc = orig;
      var v = photos[orig];
      if (!v) { el.style.backgroundImage = 'none'; return; }
      resolve(v, function (u) { el.style.backgroundImage = "url('" + u + "')"; });
    });
  }
  function setSrc(img, v) { resolve(v, function (u) { img.src = u; }); }

  /* Nei, nach net gespäichert Fotoen leien an IndexedDB ("idb:schlëssel") */
  var blobs = {};
  function idb() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('bsm-edit', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('img'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function resolve(v, cb) {
    if (v.indexOf('idb:') !== 0) { cb(url(v)); return; }
    if (blobs[v]) { cb(blobs[v]); return; }
    idb().then(function (db) {
      var q = db.transaction('img').objectStore('img').get(v.slice(4));
      q.onsuccess = function () { if (q.result) { blobs[v] = URL.createObjectURL(q.result); cb(blobs[v]); } };
    }).catch(function () {});
  }
  /* Bilder, déi d'Säit selwer mat "idb:" zeechent (Lëschten), nach ersetzen */
  function fixIdb(root) {
    (root || document).querySelectorAll('img[src^="idb:"],img[data-idb]').forEach(function (img) {
      var k = img.getAttribute('data-idb') || img.getAttribute('src');
      img.setAttribute('data-idb', k);
      resolve(k, function (u) { img.src = u; });
    });
    (root || document).querySelectorAll('[data-idb-bg]').forEach(function (el) {
      resolve(el.getAttribute('data-idb-bg'), function (u) { el.style.backgroundImage = "url('" + u + "')"; });
    });
  }
  function img(p) {
    // fir d'Säiten: <img src="…"> fir e gespäichert Bild (och en neit, lokalt)
    return p && p.indexOf('idb:') === 0 ? 'src="" data-idb="' + esc(p) + '"' : 'src="' + esc(url(p)) + '"';
  }

  /* ---------- Ekippe-Säit: Trainingszäiten aus dem Plang ---------- */
  function applyTeamTrainings() {
    var plan = data('plan'), key = TEAM_PLAN[PAGE];
    if (!plan || !key) return;
    var row = null;
    plan.forEach(function (r) { if (r.key === key) row = r; });
    var head = document.querySelector('.teampage-card h3[data-i18n="nav.training"]');
    if (!row || !head) return;
    var card = head.parentElement;
    card.querySelectorAll('.practice-row').forEach(function (r) { r.remove(); });
    DAYS.forEach(function (d) {
      var s = row.slots && row.slots[d];
      if (!s || !s.from) return;
      var g = GYMS[s.gym] || null;
      var div = document.createElement('div');
      div.className = 'practice-row';
      div.innerHTML = '<b data-i18n="day.' + d + '"></b><span>' + esc(s.from + (s.to ? ' – ' + s.to : '')) +
        (g ? ' — <a class="gym-link" href="' + url(g.page) + '">' + esc(g.name) + '</a>' : (s.gymText ? ' — ' + esc(s.gymText) : '')) + '</span>';
      var dict = (typeof i18n !== 'undefined' && i18n[lang()]) || {};
      var names = { mon: 'Méindeg', tue: 'Dënschdeg', wed: 'Mëttwoch', thu: 'Donneschdeg', fri: 'Freideg', sat: 'Samschdeg', sun: 'Sonndeg' };
      var b = div.querySelector('b');
      b.dataset.i18nOrig = names[d];
      b.textContent = dict['day.' + d] || names[d];
      card.appendChild(div);
    });
  }

  /* ---------- News ---------- */
  function ownNews() {
    return data('news', []).filter(function (n) { return !n.hidden && n.title; })
      .sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
  }
  function newsHref(n) { return REL + 'news/post.html?id=' + encodeURIComponent(n.id); }
  function hideStaticNews(sel) {
    var hidden = data('newsHidden', []);
    if (!hidden.length) return;
    document.querySelectorAll(sel).forEach(function (a) {
      var h = norm(a.getAttribute('href'));
      if (hidden.indexOf(h) >= 0) a.remove();
    });
  }
  function renderNewsList() {
    var list = document.getElementById('newsList');
    if (!list) return;
    hideStaticNews('#newsList > a.news-item');
    var html = ownNews().map(function (n) {
      return '<a class="news-item" data-own="' + esc(n.id) + '" href="' + newsHref(n) + '"><div class="news-item-body">' +
        (n.eyebrow ? '<div class="eyebrow">' + esc(n.eyebrow) + '</div>' : '') + '<h3>' + esc(n.title) + '</h3>' +
        (n.teaser ? '<p>' + esc(n.teaser) + '</p>' : '') + '</div>' +
        (n.image ? '<img class="news-item-thumb" ' + img(n.image) + ' alt="">' : '') + '</a>';
    }).join('');
    list.insertAdjacentHTML('afterbegin', html);
  }
  function renderNewsCards(wrap) {
    if (!wrap) return;
    hideStaticNews('#newswrap > a.newscard');
    var html = ownNews().map(function (n) {
      return '<a class="newscard" data-own="' + esc(n.id) + '" href="' + newsHref(n) + '"><div class="newscard-body">' +
        (n.eyebrow ? '<div class="eyebrow">' + esc(n.eyebrow) + '</div>' : '') + '<h3>' + esc(n.title) + '</h3>' +
        (n.teaser ? '<p>' + esc(n.teaser) + '</p>' : '') + '<span class="newscard-more" data-i18n="news.readmore">Weider liesen →</span></div>' +
        (n.image ? '<img class="newscard-thumb" ' + img(n.image) + ' alt="">' : '') + '</a>';
    }).join('');
    wrap.insertAdjacentHTML('afterbegin', html);
    var cards = wrap.querySelectorAll('.newscard');
    cards.forEach(function (c, i) { c.classList.toggle('active', i === 0); });
  }

  /* ---------- Sponsoren (Leescht op der Startsäit a Sponsoresäit) ---------- */
  function sponsors(def) {
    var s = data('sponsors');
    if (!s) return def;
    return s.filter(function (x) { return !x.hidden; }).map(function (x) { return [x.name, x.url || '', x.logo ? (x.logo.indexOf('idb:') === 0 ? x.logo : url(x.logo)) : '']; });
  }
  function renderSponsorsPage() {
    var grid = document.getElementById('sponsorsGrid');
    var s = data('sponsors');
    if (!grid || !s) return;
    grid.innerHTML = s.filter(function (x) { return !x.hidden; }).map(function (x) {
      var inner = x.logo ? '<img ' + img(x.logo) + ' alt="' + esc(x.name) + '">' : '<h4>' + esc(x.name) + '</h4>';
      return x.url ? '<a class="sponsor-card' + (x.logo ? '' : ' text-only') + '" href="' + esc(x.url) + '" target="_blank" rel="noopener">' + inner + '</a>'
                   : '<div class="sponsor-card' + (x.logo ? '' : ' text-only') + '">' + inner + '</div>';
    }).join('');
  }

  /* ---------- Login am Footer, Editor lueden ---------- */
  var editorLoading = null;
  function loadEditor(openLogin) {
    if (window.BSM_EDITOR) { window.BSM_EDITOR.start(openLogin); return; }
    if (editorLoading) return;
    var v = (self && /\?v=(\d+)/.exec(self.src) || [])[1] || '';
    var css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = BASE + 'assets/edit/editor.css' + (v ? '?v=' + v : '');
    document.head.appendChild(css);
    editorLoading = document.createElement('script');
    editorLoading.src = BASE + 'assets/edit/editor.js' + (v ? '?v=' + v : '');
    editorLoading.onload = function () { window.BSM_EDITOR && window.BSM_EDITOR.start(openLogin); };
    document.head.appendChild(editorLoading);
  }
  function addLoginLink() {
    /* lénks nieft "© 2026 Black Star Mersch"; d'Mëtt vum Footer bleift symmetresch */
    var copy = document.querySelector('footer > [data-i18n="footer.copy"]');
    if (!copy || document.querySelector('[data-bsm-login]')) return;
    var wrap = document.createElement('span'); wrap.className = 'footer-left';
    copy.parentNode.insertBefore(wrap, copy);
    wrap.appendChild(copy);
    var sep = document.createElement('span'); sep.className = 'sep'; sep.setAttribute('aria-hidden', 'true'); sep.textContent = ' · ';
    var a = document.createElement('a'); a.href = '#login'; a.setAttribute('data-bsm-login', ''); a.textContent = 'Login';
    wrap.appendChild(sep); wrap.appendChild(a);
    a.addEventListener('click', function (e) { e.preventDefault(); loadEditor(true); });
  }

  function onReady() {
    applyTexts();
    applyPhotos();
    applyTeamTrainings();
    renderNewsList();
    renderSponsorsPage();
    fixIdb();
    addLoginLink();
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(function (ms) {
        ms.forEach(function (m) {
          m.addedNodes.forEach(function (n) {
            if (n.nodeType !== 1 || n.closest('.bsm-ui')) return;
            if (photoMap && Object.keys(photoMap).length) applyPhotos(n.parentNode || n);
            fixIdb(n.parentNode || n);
          });
        });
      }).observe(document.body, { childList: true, subtree: true });
    }
    if (loggedIn() || location.hash === '#login') loadEditor(location.hash === '#login' && !loggedIn());
  }

  window.BSM = {
    CONFIG: CONFIG, BASE: BASE, REL: REL, PAGE: PAGE, KEY: KEY, LS: LS, SS: SS,
    content: content, published: published,
    setContent: function (c) { content = c; window.BSM.content = c; }, savedState: savedState, loggedIn: loggedIn,
    data: data, url: url, img: img, norm: norm, pick: pick, lang: lang, esc: esc, clean: clean,
    games: games, sponsors: sponsors, renderNewsCards: renderNewsCards, ownNews: ownNews,
    GYMS: GYMS, DAYS: DAYS, TEAM_PLAN: TEAM_PLAN, gymFromLabel: gymFromLabel,
    elementId: elementId, byId: byId, DYNAMIC: DYNAMIC, idb: idb, resolve: resolve, blobs: blobs,
    applyPhotos: applyPhotos, applyTexts: applyTexts, fixIdb: fixIdb, loadEditor: loadEditor
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady);
  else onReady();
})();
