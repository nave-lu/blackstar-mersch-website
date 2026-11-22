/* ===========================================================================
   Black Star Mersch - Admin-Beräich (Editor). Gëtt eréischt no "Login" gelueden.

   - Texter: am Bearbeiten-Modus antippen a lostippen (all Säit, all Sprooch).
   - Fotoen: antippen -> ersetzen, verstoppen, Original.
   - Lëschten (Knäppchen "Inhalte"): Spillbäll, Diashow, Erfolleger, Trainingen,
     Matcher, News, Agenda, Sponsoren.
   - Späicheren: ee Commit op GitHub (direkt, oder iwwer de Worker), duerno fir all Besucher.
   D'Bedéngung ass op Däitsch (wéi bei Rondpoint / HB Péiteng).
   =========================================================================== */
(function () {
  'use strict';
  var B = window.BSM, C = B.CONFIG, LS = B.LS, SS = B.SS, KEY = B.KEY;
  var GH = C.mode !== 'worker';
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  var esc = B.esc;
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }

  var LANGS = [['lu', 'LB'], ['fr', 'FR'], ['de', 'DE'], ['en', 'EN']];
  var state = null, savedJson = '', undoStack = [], editing = true, started = false, bar = null;

  /* ======================= Späicher & Login ======================= */
  /* ---- Verschlësselung (Web Crypto) ----
     accounts.json: { v, token: {iv,c}, users: { numm: {s,n,iv,c} } }
     De GitHub-Schlëssel ass mat engem Zoufalls-Schlëssel K verschlësselt; K steet fir all
     Konto mat sengem Passwuert (PBKDF2, 600 000 Ronnen) verschlësselt dran. */
  var te = new TextEncoder();
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  async function pwKey(pass, salt, n) {
    var base = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: n }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  function rawKey(raw) { return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
  async function seal(key, bytes) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv: b64(iv), c: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, bytes))) };
  }
  async function open_(key, o) { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.c))); }
  async function wrapK(pass, K) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), n = 600000;
    var o = await seal(await pwKey(pass, salt, n), K);
    return { s: b64(salt), n: n, iv: o.iv, c: o.c };
  }
  async function fetchAccounts() {
    try {
      var r = await fetch(B.BASE + 'assets/edit/accounts.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return null;
      var j = await r.json();
      return j && j.users && Object.keys(j.users).length ? j : null;
    } catch (e) { return null; }
  }
  function cleanName(u) { return String(u || '').trim().toLowerCase(); }

  /* ---- GitHub ---- */
  async function gh(path, init) {
    var tok = SS.get(KEY.session);
    var r = await fetch('https://api.github.com/repos/' + C.repo + path, Object.assign({}, init || {}, {
      headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      cache: 'no-store'
    }));
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) { var e = new Error('GitHub ' + r.status + (j.message ? ': ' + j.message : '')); e.status = r.status; throw e; }
    return j;
  }
  /* files: [{path, content (Text) | data (base64)}] -> EEN Commit */
  async function commitFiles(files, message) {
    for (var attempt = 0; attempt < 3; attempt++) {
      var ref = await gh('/git/ref/heads/' + C.branch);
      var parent = await gh('/git/commits/' + ref.object.sha);
      var tree = [];
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        var blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify(f.data != null ? { content: f.data, encoding: 'base64' } : { content: f.content, encoding: 'utf-8' }) });
        tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      var t = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: parent.tree.sha, tree: tree }) });
      var c = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: message, tree: t.sha, parents: [ref.object.sha] }) });
      try { await gh('/git/refs/heads/' + C.branch, { method: 'PATCH', body: JSON.stringify({ sha: c.sha, force: false }) }); return c.sha; }
      catch (e) { if (e.status !== 422 || attempt === 2) throw e; }   // z. B. de Spiller-Bot huet grad gepusht
    }
  }
  function contentFile(content) {
    return '/* Verëffentlechte Ännerungen aus dem Admin-Beräich. Dës Datei schreift den Admin beim\n' +
      '   Späicheren (ee Commit); net vun Hand änneren. Eidel = d\'Säit wéi gebaut. */\n' +
      'window.BSM_PUBLISHED = ' + JSON.stringify(content).replace(/</g, '\\u003c') + ';\n';
  }
  async function checkToken() {
    var repo = await gh('');
    if (!repo.permissions || !repo.permissions.push) { var e = new Error('Der GitHub-Schlüssel darf in diesem Repository nicht schreiben.'); e.status = 403; throw e; }
  }

  /* ---- Worker (Alternativ) ---- */
  function api(path, body) {
    var tok = SS.get(KEY.session);
    return fetch(C.api.replace(/\/$/, '') + path, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || ('Server ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  /* ---- Login ---- */
  var accountsCache = null;
  async function login(user, pass) {
    var name = cleanName(user);
    if (!GH) {
      var j;
      try { j = await api('/api/login', { user: name, pass: pass }); }
      catch (e) { if (e.status === 401) return false; throw e; }
      if (!j.token) return false;
      SS.set(KEY.session, j.token); SS.set(KEY.user, name);
      return true;
    }
    var acc = accountsCache || await fetchAccounts();
    var u = acc && acc.users[name];
    if (!u) return false;
    var K;
    try { K = await open_(await pwKey(pass, unb64(u.s), u.n), u); }
    catch (e) { return false; }                              // falscht Passwuert
    var token = new TextDecoder().decode(await open_(await rawKey(K), acc.token));
    SS.set(KEY.session, token); SS.set(KEY.master, b64(K)); SS.set(KEY.user, name);
    accountsCache = acc;
    return true;
  }
  function putImage(blob) {
    var key = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    return B.idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('img', 'readwrite');
        tx.objectStore('img').put(blob, key);
        tx.oncomplete = function () { B.blobs['idb:' + key] = URL.createObjectURL(blob); res('idb:' + key); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  function getImage(ref) {
    return B.idb().then(function (db) {
      return new Promise(function (res) {
        var q = db.transaction('img').objectStore('img').get(ref.slice(4));
        q.onsuccess = function () { res(q.result || null); };
        q.onerror = function () { res(null); };
      });
    });
  }
  function blobToBase64(blob) {
    return new Promise(function (res) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(',')[1]); };
      r.readAsDataURL(blob);
    });
  }
  async function hashHex(blob) {
    var buf = await crypto.subtle.digest('SHA-1', await blob.arrayBuffer());
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('').slice(0, 16);
  }
  function refsIn(v, out) {
    out = out || {};
    if (typeof v === 'string') { if (v.indexOf('idb:') === 0) out[v] = 1; }
    else if (v && typeof v === 'object') for (var k in v) refsIn(v[k], out);
    return out;
  }
  function replaceRefs(v, map) {
    if (typeof v === 'string') return map[v] || v;
    if (Array.isArray(v)) return v.map(function (x) { return replaceRefs(x, map); });
    if (v && typeof v === 'object') { var o = {}; for (var k in v) o[k] = replaceRefs(v[k], map); return o; }
    return v;
  }

  async function publish() {
    var out = clone(state);
    out.savedAt = new Date().toISOString();
    var refs = Object.keys(refsIn(out)), files = [], map = {};
    for (var i = 0; i < refs.length; i++) {
      var blob = await getImage(refs[i]);
      if (!blob) continue;
      var ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp';
      var path = 'assets/uploads/' + (await hashHex(blob)) + '.' + ext;
      map[refs[i]] = path;
      files.push({ path: path, data: await blobToBase64(blob) });
    }
    out = replaceRefs(out, map);
    if (GH) {
      files.push({ path: 'assets/edit/content.js', content: contentFile(out) });
      await commitFiles(files, 'Website-Admin: Ännerunge vum ' + (SS.get(KEY.user) || 'Admin'));
    } else await api('/api/publish', { content: out, files: files });
    LS.set(KEY.pending, JSON.stringify({ state: out, at: out.savedAt }));
    return out;
  }

  /* ======================= Zoustand ======================= */
  function persist() {
    var j = JSON.stringify(state);
    if (j === savedJson) LS.del(KEY.draft); else LS.set(KEY.draft, j);
    B.setContent(state);
    updateBar();
  }
  function change(fn) {
    undoStack.push(JSON.stringify(state));
    if (undoStack.length > 60) undoStack.shift();
    fn(state);
    persist();
    saveUndo();
  }
  /* Réckgängeg bleift och iwwer e Säitewiessel erhalen (Fënster "Übernehmen" lued nei) */
  function saveUndo() { try { sessionStorage.setItem('bsm-edit-undo', JSON.stringify(undoStack.slice(-30))); } catch (e) { undoStack = undoStack.slice(-10); } }
  function dirty() { return JSON.stringify(state) !== savedJson; }
  function reloadKeep() { SS.set(KEY.open, '1'); location.reload(); }

  /* ======================= Bild verklengeren ======================= */
  function loadImg(file) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { res(im); };
      im.onerror = rej;
      im.src = u;
    });
  }
  async function shrink(file, max, logo) {
    var im = await loadImg(file);
    var w = im.naturalWidth, hgt = im.naturalHeight, s = Math.min(1, max / Math.max(w, hgt));
    var c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(hgt * s);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    function blob(type, q) { return new Promise(function (r) { c.toBlob(r, type, q); }); }
    var b = await blob('image/webp', 0.86);
    if (!b || b.type !== 'image/webp') b = logo ? await blob('image/png') : await blob('image/jpeg', 0.86);
    return b;
  }
  function chooseImage(max, logo) {
    return new Promise(function (res) {
      var inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
      inp.addEventListener('change', async function () {
        var f = inp.files && inp.files[0];
        inp.remove();
        if (!f) { res(null); return; }
        toast('Foto wird vorbereitet …');
        try { res(await putImage(await shrink(f, max || 1600, logo))); }
        catch (e) { toast('Dieses Foto konnte nicht gelesen werden.', true); res(null); }
      });
      document.body.appendChild(inp);
      inp.click();
    });
  }

  /* ======================= Kleng Bausteng ======================= */
  var toastTimer = 0;
  function toast(msg, bad) {
    var t = $('.bsm-toast') || document.body.appendChild(h('div', { class: 'bsm-ui bsm-toast' }));
    t.textContent = msg;
    t.classList.toggle('bad', !!bad);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3800);
  }
  function modal(title, body, buttons, wide) {
    closeModal();
    var box = h('div', { class: 'bsm-ui bsm-modal-bg', onclick: function (e) { if (e.target === box) closeModal(); } }, [
      h('div', { class: 'bsm-modal' + (wide ? ' wide' : '') }, [
        h('div', { class: 'bsm-modal-head' }, [h('h3', { text: title }), h('button', { class: 'bsm-x', type: 'button', 'aria-label': 'Schließen', text: '×', onclick: closeModal })]),
        h('div', { class: 'bsm-modal-body' }, [body]),
        h('div', { class: 'bsm-modal-foot' }, buttons || [])
      ])
    ]);
    document.body.appendChild(box);
    document.body.classList.add('bsm-noscroll');
    var f = $('input,textarea,select', box);
    if (f && !('ontouchstart' in window)) f.focus();
    return box;
  }
  function closeModal() { var m = $('.bsm-modal-bg'); if (m) m.remove(); document.body.classList.remove('bsm-noscroll'); }
  function btn(text, cls, onclick) { return h('button', { type: 'button', class: 'bsm-btn ' + (cls || ''), text: text, onclick: onclick }); }
  function field(label, input, hint) { return h('label', { class: 'bsm-field' }, [h('span', { text: label }), input, hint ? h('small', { text: hint }) : null]); }
  function inp(value, attrs) { return h('input', Object.assign({ type: 'text', value: value == null ? '' : value }, attrs || {})); }
  function langInputs(obj, onchange, multiline) {
    obj = typeof obj === 'string' ? { lu: obj } : (obj || {});
    var wrap = h('div', { class: 'bsm-langs' });
    LANGS.forEach(function (l) {
      var i = h(multiline ? 'textarea' : 'input', { type: 'text', rows: multiline ? 2 : null, placeholder: l[1], value: obj[l[0]] || '' });
      i.addEventListener('input', function () { obj[l[0]] = i.value; onchange(obj); });
      wrap.appendChild(h('div', { class: 'bsm-lang' }, [h('b', { text: l[1] }), i]));
    });
    return wrap;
  }
  function moveBtns(list, i, rerender) {
    return h('div', { class: 'bsm-rowtools' }, [
      btn('↑', 'small', function () { if (i > 0) { var x = list.splice(i, 1)[0]; list.splice(i - 1, 0, x); rerender(); } }),
      btn('↓', 'small', function () { if (i < list.length - 1) { var x = list.splice(i, 1)[0]; list.splice(i + 1, 0, x); rerender(); } }),
      btn('Löschen', 'small danger', function () { if (confirm('Diesen Eintrag löschen?')) { list.splice(i, 1); rerender(); } })
    ]);
  }
  function thumb(ref, cls) {
    var im = h('img', { class: cls || 'bsm-thumb', alt: '' });
    if (ref) B.resolve(ref, function (u) { im.src = u; });
    return im;
  }
  /* Fënster fir eng Lëscht: schafft op enger Kopie, "Übernehmen" schreift se an de Stand */
  function listPanel(title, getList, renderRows, save, extra) {
    var list = clone(getList());
    var body = h('div', { class: 'bsm-list' });
    function rerender() { body.innerHTML = ''; renderRows(list, body, rerender); }
    rerender();
    modal(title, h('div', {}, [extra ? extra(list, rerender) : null, body]), [
      btn('Abbrechen', '', closeModal),
      btn('Übernehmen', 'primary', function () { change(function (s) { save(s, list); }); closeModal(); toast('Übernommen. Zum Veröffentlichen „Speichern“ drücken.'); setTimeout(reloadKeep, 600); })
    ], true);
  }

  /* ======================= Leescht ënnen ======================= */
  function updateBar() {
    if (!bar) return;
    var n = changeCount();
    var save = $('[data-a=save]', bar);
    save.classList.toggle('primary', n > 0);
    $('[data-a=undo]', bar).disabled = !undoStack.length;
    $('[data-a=edit]', bar).classList.toggle('on', editing);
    var small = innerWidth < 560;
    $('[data-a=edit]', bar).textContent = small ? (editing ? '✎ An' : '✎ Aus') : (editing ? '✎ Bearbeiten: an' : '✎ Bearbeiten: aus');
    $('[data-a=save]', bar).textContent = (small ? '💾' : 'Speichern') + (n ? ' (' + n + ')' : '');
    $('[data-a=more]', bar).textContent = small ? '⋯' : 'Mehr ▾';
    $('[data-a=content]', bar).textContent = small ? 'Inhalte' : 'Inhalte ▾';
  }
  function changeCount() {
    var a = state, b = JSON.parse(savedJson || '{}'), n = 0;
    var keys = {}; Object.keys(a).concat(Object.keys(b)).forEach(function (k) { if (k !== 'savedAt') keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if (k === 'texts' || k === 'photos' || k === 'gameEdits' || k === 'ballSponsors') {
        var x = a[k] || {}, y = b[k] || {};
        if (k === 'texts') {
          var all = {}; [x, y].forEach(function (o) { for (var l in o) for (var t in o[l]) all[l + '\u0001' + t] = 1; });
          Object.keys(all).forEach(function (q) { var p = q.split('\u0001'); if ((x[p[0]] || {})[p[1]] !== (y[p[0]] || {})[p[1]]) n++; });
        } else {
          var ks = {}; Object.keys(x).concat(Object.keys(y)).forEach(function (q) { ks[q] = 1; });
          Object.keys(ks).forEach(function (q) { if (JSON.stringify(x[q]) !== JSON.stringify(y[q])) n++; });
        }
      } else if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) n++;
    });
    return n;
  }
  function buildBar() {
    bar = h('div', { class: 'bsm-ui bsm-bar' }, [
      h('div', { class: 'bsm-bar-in' }, [
        h('span', { class: 'bsm-brand', text: 'Admin' }),
        btn('✎ Bearbeiten', 'toggle', function () { setEditing(!editing); }),
        btn('Inhalte ▾', '', function (e) { menu(e.currentTarget, contentMenu()); }),
        btn('↶', '', undo),
        btn('Speichern', '', saveDialog),
        btn('Mehr ▾', '', function (e) { menu(e.currentTarget, moreMenu()); })
      ])
    ]);
    var bs = $$('button', bar);
    bs[0].dataset.a = 'edit'; bs[1].dataset.a = 'content'; bs[4].dataset.a = 'more'; bs[2].dataset.a = 'undo';
    addEventListener('resize', updateBar); bs[2].title = 'Rückgängig'; bs[3].dataset.a = 'save';
    document.body.appendChild(bar);
    document.body.classList.add('bsm-admin');
    updateBar();
  }
  function menu(anchor, items) {
    var old = $('.bsm-menu'); if (old) { old.remove(); if (old._anchor === anchor) return; }
    var m = h('div', { class: 'bsm-ui bsm-menu' }, items.map(function (it) {
      if (!it) return h('hr');
      return h('button', { type: 'button', class: it.danger ? 'danger' : '', onclick: function () { m.remove(); it.fn(); } }, [h('b', { text: it.label }), it.sub ? h('small', { text: it.sub }) : null]);
    }));
    m._anchor = anchor;
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
    m.style.bottom = (innerHeight - r.top + 8) + 'px';
    setTimeout(function () {
      document.addEventListener('click', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off, true); } }, true);
    }, 0);
  }
  function contentMenu() {
    return [
      { label: 'Spielbälle', sub: 'Sponsoren im Ball: Name, Logo, Link', fn: panelBalls },
      { label: 'Diashow', sub: 'Fotos oben auf der Startseite', fn: panelHero },
      { label: 'News', sub: 'Neue Artikel, alte ausblenden', fn: panelNews },
      { label: 'Spiele', sub: 'Uhrzeit, Datum, eigene Spiele', fn: panelGames },
      { label: 'Trainings', sub: 'Zeiten und Hallen aller Teams', fn: panelPlan },
      { label: 'Erfolge', sub: 'Leiste „Eis Geschicht“', fn: panelTimeline },
      { label: 'Agenda', sub: 'Nächste Veranstaltungen', fn: panelAgenda },
      { label: 'Sponsoren', sub: 'Laufende Leiste und Sponsoren-Seite', fn: panelSponsors }
    ];
  }
  var PAGES = [['index.html', 'Startseite'], ['news.html', 'News'], ['sponsoring.html', 'Fill the Basketball'], ['sponsors.html', 'Sponsoren'],
    ['committee.html', 'Comité'], ['inscriptions.html', 'Inscriptioun'], ['merchandise.html', 'Merchandise'], ['tribute.html', 'Merci Romain & Marcy'],
    ['teams/senior-a-men.html', 'Senior A Hären'], ['teams/senior-a-women.html', 'Senior A Dammen'], ['teams/senior-b-men.html', 'Senior B Hären'],
    ['teams/senior-b-women.html', 'Senior B Dammen'], ['teams/senior-c-men.html', 'Senior C Hären'], ['teams/u18-cadets.html', 'U18 Cadets'],
    ['teams/u16-scolaires.html', 'U14 + U16'], ['teams/u12-poussins.html', 'U12 Poussins'], ['teams/u10-prepoussins.html', 'U10 Prépoussins'],
    ['teams/babybasket.html', 'U7 Babybasket'], ['teams/referees.html', 'Schiedsrichter'], ['gyms/hall-omnisport.html', 'Hall Omnisport'],
    ['gyms/hall-krounebierg.html', 'Hall Krounebierg'], ['gyms/eimab.html', 'EIMAB'], ['gyms/lycee-ermesinde.html', 'Lycée Ermesinde'],
    ['impressum.html', 'Impressum'], ['datenschutz.html', 'Datenschutz']];
  function moreMenu() {
    return [
      { label: 'Kurzanleitung', fn: help },
      { label: 'Seite öffnen …', sub: 'zu einer anderen Seite wechseln', fn: pagesDialog },
      { label: 'Sprache der Seite', sub: 'Texte in LB / FR / DE / EN bearbeiten', fn: langDialog },
      null,
      { label: 'Diese Seite zurücksetzen', sub: 'Texte und Fotos dieser Seite auf Original', fn: resetPage },
      GH ? { label: 'Konten & GitHub-Schlüssel', sub: 'Personen mit Zugang, Passwort ändern', fn: accountsDialog } : null,
      { label: 'Abmelden', fn: logout }
    ].filter(function (x, i, a) { return x !== null || (i > 0 && a[i - 1] !== null); });
  }
  function pagesDialog() {
    var list = h('div', { class: 'bsm-pages' }, PAGES.map(function (p) {
      return h('a', { href: B.url(p[0]), class: p[0] === B.PAGE ? 'cur' : '', text: p[1] });
    }));
    modal('Seite öffnen', list, [btn('Schließen', '', closeModal)]);
  }
  function langDialog() {
    var cur = B.lang();
    var box = h('div', { class: 'bsm-pages' }, LANGS.map(function (l) {
      return h('button', { type: 'button', class: l[0] === cur ? 'cur' : '', text: { lu: 'Lëtzebuergesch', fr: 'Français', de: 'Deutsch', en: 'English' }[l[0]],
        onclick: function () { LS.set('bsm_lang', l[0]); closeModal(); reloadKeep(); } });
    }));
    modal('Sprache der Seite', h('div', {}, [h('p', { class: 'bsm-note', text: 'Feste Texte (Menü, Überschriften, Knöpfe) gibt es in vier Sprachen. Wähle die Sprache und tippe dann die Texte an.' }), box]), [btn('Schließen', '', closeModal)]);
  }
  function help() {
    modal('Kurzanleitung', h('div', { class: 'bsm-help', html:
      '<p><b>Texte:</b> „Bearbeiten: an“, dann einen Text antippen und lostippen. Texte, die es in mehreren Sprachen gibt (Menü, Überschriften), gelten für die gerade gewählte Sprache (unter „Mehr → Sprache der Seite“).</p>' +
      '<p><b>Fotos:</b> ein Foto antippen → ersetzen, ausblenden oder Original. Das Foto wird automatisch verkleinert.</p>' +
      '<p><b>Inhalte:</b> Spielbälle (Sponsor mit Logo, Größe und Position im Kreis), Diashow, News, Spiele, Trainings, Erfolge, Agenda und Sponsoren.</p>' +
      '<p><b>Zu einer anderen Seite:</b> „Bearbeiten: aus“, dann normal klicken, oder „Mehr → Seite öffnen“.</p>' +
      '<p><b>Speichern:</b> Änderungen bleiben bis zum Speichern in diesem Browser (auch beim Seitenwechsel). ' +
      '„Speichern“ veröffentlicht für alle Besucher. Sichtbar nach etwa 1–2 Minuten (manche Browser zeigen bis zu 10 Minuten noch die alte Version).</p>' +
      '<p><b>↶</b> nimmt den letzten Schritt zurück.</p>' }), [btn('Verstanden', 'primary', closeModal)]);
  }

  /* ======================= Bearbeiten op der Säit ======================= */
  var UNIT_TAGS = /^(H1|H2|H3|H4|H5|H6|P|LI|SPAN|B|STRONG|EM|I|A|FIGCAPTION|TD|TH|DT|DD|SMALL|LABEL|DIV|BUTTON|BLOCKQUOTE|U)$/;
  function ownText(el) {
    for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && c.nodeValue.trim()) return true;
    return false;
  }
  function hasBlockChild(el) {
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (/^(DIV|P|UL|OL|H\d|TABLE|SECTION|FIGURE|IMG|FORM|NAV)$/.test(c.tagName)) return true;
    return false;
  }
  function markUnits() {
    $$('[data-bsm-unit]').forEach(function (e) { e.removeAttribute('data-bsm-unit'); });
    $$('[data-i18n]').forEach(function (el) {
      if (el.closest('.bsm-ui,#langswitch,.cc-banner') || el.tagName === 'OPTION') return;
      el.setAttribute('data-bsm-unit', 'i18n');
    });
    (function walk(el) {
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
        if (c.matches('header,footer,.bsm-ui,script,style,svg,noscript,iframe') || c.matches(B.DYNAMIC)) continue;
        if (c.hasAttribute('data-i18n')) continue;
        if (UNIT_TAGS.test(c.tagName) && ownText(c) && !hasBlockChild(c) && !c.querySelector('[data-i18n],img')) { c.setAttribute('data-bsm-unit', 'el'); continue; }
        walk(c);
      }
    })(document.body);
  }
  function setEditing(on) {
    editing = on;
    LS.set('bsm-edit-mode', on ? '1' : '0');
    document.body.classList.toggle('bsm-editing', on);
    if (on) markUnits();
    B.applyPhotos();
    updateBar();
  }
  var active = null;
  function startEdit(el) {
    if (active === el) return;
    if (active) active.blur();
    active = el;
    el.dataset.bsmBefore = el.getAttribute('data-bsm-unit') === 'i18n' ? el.textContent : el.innerHTML;
    el.setAttribute('contenteditable', el.getAttribute('data-bsm-unit') === 'i18n' ? 'plaintext-only' : 'true');
    if (el.contentEditable !== 'plaintext-only' && el.getAttribute('data-bsm-unit') === 'i18n') el.setAttribute('contenteditable', 'true');
    el.focus();
    el.addEventListener('blur', finishEdit, { once: true });
    el.addEventListener('keydown', keyEdit);
  }
  function keyEdit(e) {
    var el = e.currentTarget;
    if (e.key === 'Escape') { if (el.getAttribute('data-bsm-unit') === 'i18n') el.textContent = el.dataset.bsmBefore; else el.innerHTML = el.dataset.bsmBefore; el.blur(); }
    if (e.key === 'Enter' && (el.getAttribute('data-bsm-unit') === 'i18n' || !e.shiftKey)) { e.preventDefault(); el.blur(); }
  }
  function finishEdit(e) {
    var el = e.currentTarget;
    el.removeEventListener('keydown', keyEdit);
    el.removeAttribute('contenteditable');
    active = null;
    if (el.getAttribute('data-bsm-unit') === 'i18n') {
      var v = el.textContent.replace(/\s+/g, ' ').trim();
      if (v === el.dataset.bsmBefore.replace(/\s+/g, ' ').trim()) return;
      if (!v) { el.textContent = el.dataset.bsmBefore; toast('Ein Text darf nicht leer sein.', true); return; }
      var key = el.getAttribute('data-i18n'), l = B.lang();
      change(function (s) { s.texts = s.texts || {}; s.texts[l] = s.texts[l] || {}; s.texts[l][key] = v; });
      $$('[data-i18n="' + key + '"]').forEach(function (x) { if (l === 'lu') x.dataset.i18nOrig = v; x.textContent = v; });
      if (l !== 'lu' && typeof i18n !== 'undefined') { i18n[l] = i18n[l] || {}; i18n[l][key] = v; }
    } else {
      var html = B.clean(el.innerHTML).replace(/(<br>\s*)+$/, '');
      if (html === B.clean(el.dataset.bsmBefore)) return;
      if (!el.textContent.trim()) { el.innerHTML = el.dataset.bsmBefore; toast('Ein Text darf nicht leer sein.', true); return; }
      var id = B.elementId(el);
      change(function (s) { s.texts = s.texts || {}; s.texts['*'] = s.texts['*'] || {}; s.texts['*'][id] = html; });
      el.innerHTML = html;
    }
    toast('Geändert. Mit „Speichern“ veröffentlichen.');
  }

  /* ---- Fotoen ---- */
  function photoTarget(t) {
    var el = t.closest('img,[style*="background-image"]');
    if (!el || el.closest('header,footer,.bsm-ui,#ticker,#merchTicker,#heroSlides,#ballGames,#ballHighlights,.gameday-card,#planTable')) return null;
    if (el.tagName !== 'IMG' && !/url\(/.test(el.style.backgroundImage) && !el.dataset.bsmSrc) return null;
    return el;
  }
  function photoKey(el) {
    if (el.dataset.bsmSrc) return el.dataset.bsmSrc;
    if (el.tagName === 'IMG') return B.norm(el.getAttribute('src'));
    var m = /url\(['"]?([^'")]+)['"]?\)/.exec(el.style.backgroundImage);
    return m ? B.norm(m[1]) : '';
  }
  function photoMenu(el, anchorEvt) {
    var key = photoKey(el);
    if (!key || /^blob:|^data:/.test(key)) return;
    var changed = state.photos && key in state.photos;
    var items = [
      { label: 'Foto ersetzen', sub: 'aus der Galerie oder Kamera', fn: async function () {
        var ref = await chooseImage(1800);
        if (!ref) return;
        change(function (s) { s.photos = s.photos || {}; s.photos[key] = ref; });
        el.dataset.bsmSrc = key;
        B.applyPhotos();
        toast('Foto ersetzt. Gilt überall, wo dieses Foto vorkommt.');
      } },
      { label: el.dataset.bsmHidden ? 'Wieder einblenden' : 'Ausblenden', fn: function () {
        var hide = !el.dataset.bsmHidden;
        change(function (s) { s.photos = s.photos || {}; if (hide) s.photos[key] = ''; else delete s.photos[key]; });
        el.dataset.bsmSrc = key;
        restorePhoto(key); B.applyPhotos();
      } }
    ];
    if (changed) items.push({ label: 'Original', sub: 'ursprüngliches Foto', fn: function () {
      change(function (s) { delete s.photos[key]; });
      restorePhoto(key); B.applyPhotos();
    } });
    var fake = h('span', { class: 'bsm-ui bsm-anchor' });
    fake.style.left = anchorEvt.clientX + 'px'; fake.style.top = anchorEvt.clientY + 'px';
    document.body.appendChild(fake);
    menu(fake, items);
    setTimeout(function () { fake.remove(); }, 50);
  }
  function restorePhoto(key) {
    $$('[data-bsm-src]').forEach(function (x) {
      if (x.dataset.bsmSrc !== key) return;
      x.style.display = ''; x.style.opacity = ''; x.removeAttribute('data-bsm-hidden');
      if (x.tagName === 'IMG') x.src = B.url(key); else x.style.backgroundImage = "url('" + B.url(key) + "')";
    });
  }

  function onClick(e) {
    if (!editing || e.target.closest('.bsm-ui')) return;
    var unit = e.target.closest('[data-bsm-unit]');
    var photo = photoTarget(e.target);
    if (unit && !(photo && !unit.contains(photo) && photo.contains(unit))) {
      e.preventDefault(); e.stopPropagation();
      startEdit(unit);
      return;
    }
    if (photo) { e.preventDefault(); e.stopPropagation(); photoMenu(photo, e); return; }
    var a = e.target.closest('a[href]');
    if (a && !a.closest('nav')) { e.preventDefault(); toast('Zum Öffnen von Links „Bearbeiten: aus“ wählen.'); }
  }

  /* ======================= Späicheren ======================= */
  function saveDialog() {
    if (active) active.blur();
    var n = changeCount();
    if (!n) { toast('Keine neuen Änderungen.'); return; }
    var body = h('div', {}, [
      h('p', { text: n + (n === 1 ? ' Änderung' : ' Änderungen') + ' seit dem letzten Speichern.' }),
      h('p', { class: 'bsm-note', text: 'Nach dem Speichern sehen alle Besucher die neue Version in etwa 1–2 Minuten. In diesem Browser ist sie sofort zu sehen.' })
    ]);
    modal('Speichern', body, [
      btn('Abbrechen', '', closeModal),
      btn('Änderungen verwerfen', 'danger', function () {
        if (!confirm('Alle nicht gespeicherten Änderungen verwerfen?')) return;
        LS.del(KEY.draft); closeModal(); reloadKeep();
      }),
      btn('Jetzt veröffentlichen', 'primary', async function (ev) {
        var b = ev.currentTarget; b.disabled = true; b.textContent = 'Speichert …';
        try {
          var out = await publish();
          state = out; savedJson = JSON.stringify(out); undoStack = []; saveUndo();
          LS.del(KEY.draft); B.setContent(state);
          closeModal(); updateBar();
          toast('Gespeichert. In 1–2 Minuten für alle sichtbar.');
        } catch (err) {
          b.disabled = false; b.textContent = 'Nochmal versuchen';
          if (err.status === 401) { SS.del(KEY.session); SS.del(KEY.master); toast('Anmeldung abgelaufen, bitte neu anmelden. Die Änderungen bleiben erhalten.', true); closeModal(); showLogin(); }
          else toast('Speichern fehlgeschlagen: ' + err.message, true);
        }
      })
    ]);
  }
  function undo() {
    if (!undoStack.length) return;
    state = JSON.parse(undoStack.pop());
    persist();
    saveUndo();
    reloadKeep();
  }
  function resetPage() {
    if (!confirm('Alle geänderten Texte und Fotos dieser Seite auf das Original zurücksetzen? (Erst mit „Speichern“ endgültig.)')) return;
    var keys = {}; $$('[data-i18n]').forEach(function (e) { keys[e.getAttribute('data-i18n')] = 1; });
    var photos = {}; $$('[data-bsm-src]').forEach(function (e) { photos[e.dataset.bsmSrc] = 1; });
    change(function (s) {
      var t = s.texts || {};
      Object.keys(t).forEach(function (l) {
        Object.keys(t[l]).forEach(function (k) { if (l === '*' ? k.split('|')[0] === B.PAGE : keys[k]) delete t[l][k]; });
      });
      Object.keys(s.photos || {}).forEach(function (k) { if (photos[k]) delete s.photos[k]; });
    });
    reloadKeep();
  }
  function logout() {
    if (dirty() && !confirm('Es gibt nicht gespeicherte Änderungen. Sie bleiben in diesem Browser für die nächste Anmeldung. Trotzdem abmelden?')) return;
    if (!GH) api('/api/logout', {}).catch(function () {});
    SS.del(KEY.session); SS.del(KEY.master); SS.del(KEY.user); SS.del(KEY.open); SS.del('bsm-edit-undo');
    location.reload();
  }

  /* ======================= Fënsteren ======================= */
  function loadScriptOnce(src, test) {
    return new Promise(function (res) {
      if (test()) { res(); return; }
      var s = h('script', { src: B.BASE + src + '?v=' + Date.now() });
      s.onload = function () { res(); }; s.onerror = function () { res(); };
      document.head.appendChild(s);
    });
  }
  function defaults() { return loadScriptOnce('assets/edit/defaults.js', function () { return !!window.BSM_DEFAULTS; }).then(function () { return window.BSM_DEFAULTS || {}; }); }

  /* ---- Spillbäll ---- */
  async function homeGames() {
    try {
      var html = await (await fetch(B.url('teams/senior-a-men.html'), { cache: 'no-store' })).text();
      var block = (html.match(/GAMES_DATA_START([\s\S]*?)GAMES_DATA_END/) || [])[1] || '';
      var re = /\{date:"([^"]+)"[^}]*?homeAway:"(\w+)"[^}]*?opponent:"([^"]+)"/g, m, out = [];
      while ((m = re.exec(block))) if (m[2] === 'home') out.push({ date: m[1], opponent: m[3].replace(/\s*\(\d+-\d+\)$/, '') });
      return out;
    } catch (e) { return []; }
  }
  function shortDate(iso) { var p = (iso || '').split('-'); return p.length === 3 ? Number(p[2]) + '.' + Number(p[1]) : ''; }
  async function panelBalls() {
    await loadScriptOnce('assets/ballsponsors.js', function () { return !!window.BSM_BALL_SPONSORS_DEFAULT; });
    var games = await homeGames();
    var base = state.ballSponsors || window.BSM_BALL_SPONSORS_DEFAULT || {};
    var list = Object.keys(base).sort().map(function (d) { return Object.assign({ date: d }, base[d]); });
    listPanel('Spielbälle (gestiftet von …)', function () { return list; }, function (list, body, rerender) {
      if (!list.length) body.appendChild(h('p', { class: 'bsm-note', text: 'Noch kein gestifteter Spielball.' }));
      list.forEach(function (sp, i) {
        var prev = h('div', { class: 'bsm-ballprev' });
        function draw() {
          prev.innerHTML = '<span class="ball-hl-circle">' + bsmSponsorMark(sp, B.REL + 'assets/') + '<b>' + esc(shortDate(sp.date)) + '</b><span class="ball-hl-opp">' + esc(sp.opponent || '') + '</span></span>' +
            '<span class="bsm-ballprev-big ball-pick is-taken">' + bsmSponsorMark(sp, B.REL + 'assets/') + '<b>' + esc(shortDate(sp.date)) + '</b><span>' + esc(sp.opponent || '') + '</span></span>';
          B.fixIdb(prev);
        }
        function set(k) { return function (e) { sp[k] = e.target.type === 'range' ? Number(e.target.value) : e.target.value; draw(); }; }
        var gameSel = h('select', { onchange: function (e) { var g = games[e.target.value]; if (g) { sp.date = g.date; sp.opponent = g.opponent; rerender(); } } },
          [h('option', { value: '', text: 'Heimspiel wählen …' })].concat(games.map(function (g, gi) { return h('option', { value: gi, text: shortDate(g.date) + ' ' + g.opponent }); })));
        var logoBox = h('div', { class: 'bsm-inline' }, [
          sp.logo ? thumb(sp.logo.indexOf('/') < 0 && sp.logo.indexOf('idb:') ? 'assets/ballsponsors/' + sp.logo : sp.logo, 'bsm-thumb logo') : h('span', { class: 'bsm-note', text: 'Kein Logo: der Name steht in der Kugel (wie bei Privatpersonen).' }),
          btn(sp.logo ? 'Anderes Logo' : 'Logo hochladen', 'small', async function () { var r = await chooseImage(600, true); if (r) { sp.logo = r; rerender(); } }),
          sp.logo ? btn('Logo entfernen', 'small', function () { delete sp.logo; delete sp.logoSize; delete sp.logoX; delete sp.logoY; rerender(); }) : null
        ]);
        var adj = sp.logo ? h('div', { class: 'bsm-grid3' }, [
          field('Größe', h('input', { type: 'range', min: 12, max: 95, value: sp.logoSize || 38, oninput: set('logoSize') })),
          field('Links / rechts', h('input', { type: 'range', min: -40, max: 40, value: sp.logoX || 0, oninput: set('logoX') })),
          field('Hoch / runter', h('input', { type: 'range', min: -60, max: 60, value: sp.logoY || 0, oninput: set('logoY') }))
        ]) : null;
        draw();
        body.appendChild(h('div', { class: 'bsm-card' }, [
          h('div', { class: 'bsm-row2' }, [
            h('div', {}, [
              games.length ? field('Spiel', gameSel) : null,
              h('div', { class: 'bsm-grid2' }, [
                field('Datum', inp(sp.date, { type: 'date', oninput: set('date') })),
                field('Gegner', inp(sp.opponent, { oninput: set('opponent') }))
              ]),
              h('div', { class: 'bsm-grid2' }, [
                field('Gestiftet von (Name)', inp(sp.name, { oninput: set('name') })),
                field('Website (freiwillig)', inp(sp.url, { type: 'url', placeholder: 'https://…', oninput: set('url') }))
              ]),
              logoBox, adj
            ]),
            prev
          ]),
          moveBtns(list, i, rerender)
        ]));
      });
    }, function (s, list) {
      var map = {};
      list.forEach(function (sp) {
        if (!sp.date || !sp.name) return;
        var o = { name: sp.name.trim(), opponent: (sp.opponent || '').trim() };
        if (sp.url) o.url = sp.url.trim();
        if (sp.logo) { o.logo = sp.logo; if (sp.logoSize) o.logoSize = sp.logoSize; if (sp.logoX) o.logoX = sp.logoX; if (sp.logoY) o.logoY = sp.logoY; }
        map[sp.date] = o;
      });
      s.ballSponsors = map;
    }, function (list, rerender) {
      return h('div', { class: 'bsm-toolbar' }, [btn('+ Spielball', 'primary small', function () { list.push({ date: '', opponent: '', name: '' }); rerender(); })]);
    });
  }

  /* ---- Diashow ---- */
  async function panelHero() {
    var d = await defaults();
    listPanel('Diashow (Startseite oben)', function () { return (state.hero || d.hero || []).map(function (p) { return { src: p }; }); }, function (list, body, rerender) {
      list.forEach(function (it, i) {
        body.appendChild(h('div', { class: 'bsm-card bsm-inline' }, [thumb(it.src, 'bsm-thumb wide'),
          btn('Ersetzen', 'small', async function () { var r = await chooseImage(2400); if (r) { it.src = r; rerender(); } }),
          moveBtns(list, i, rerender)]));
      });
      if (!list.length) body.appendChild(h('p', { class: 'bsm-note', text: 'Mindestens ein Foto hinzufügen.' }));
    }, function (s, list) { s.hero = list.map(function (x) { return x.src; }).filter(Boolean); },
    function (list, rerender) {
      return h('div', { class: 'bsm-toolbar' }, [btn('+ Foto', 'primary small', async function () { var r = await chooseImage(2400); if (r) { list.push({ src: r }); rerender(); } }),
        h('span', { class: 'bsm-note', text: 'Querformat, mindestens 1600 Pixel breit. Wechselt alle 10 Sekunden.' })]);
    });
  }

  /* ---- Erfolleger ---- */
  async function panelTimeline() {
    var d = await defaults();
    listPanel('Erfolge („Eis Geschicht“)', function () { return state.timeline || d.timeline || []; }, function (list, body, rerender) {
      list.forEach(function (t, i) {
        body.appendChild(h('div', { class: 'bsm-card' }, [
          h('div', { class: 'bsm-row-year' }, [field('Jahr', inp(t.year, { oninput: function (e) { t.year = e.target.value; } })),
            field('Text', langInputs(t.text, function (o) { t.text = o; }))]),
          moveBtns(list, i, rerender)]));
      });
    }, function (s, list) { s.timeline = list.filter(function (t) { return t.year || (t.text && t.text.lu); }); },
    function (list, rerender) { return h('div', { class: 'bsm-toolbar' }, [btn('+ Erfolg (oben)', 'primary small', function () { list.unshift({ year: String(new Date().getFullYear()), text: { lu: '' } }); rerender(); })]); });
  }

  /* ---- Agenda ---- */
  async function panelAgenda() {
    var d = await defaults();
    listPanel('Agenda', function () { return state.agenda || d.agenda || []; }, function (list, body, rerender) {
      list.forEach(function (ev, i) {
        body.appendChild(h('div', { class: 'bsm-card' }, [
          h('div', { class: 'bsm-grid2' }, [field('Von', inp(ev.start, { type: 'date', oninput: function (e) { ev.start = e.target.value; if (!ev.end || ev.end < ev.start) ev.end = ev.start; } })),
            field('Bis', inp(ev.end, { type: 'date', oninput: function (e) { ev.end = e.target.value; } }))]),
          field('Titel', langInputs(ev.title, function (o) { ev.title = o; })),
          moveBtns(list, i, rerender)]));
      });
      body.appendChild(h('p', { class: 'bsm-note', text: 'Vergangene Termine verschwinden automatisch von der Startseite.' }));
    }, function (s, list) { s.agenda = list.filter(function (e) { return e.start; }).map(function (e) { if (!e.end) e.end = e.start; return e; }); },
    function (list, rerender) { return h('div', { class: 'bsm-toolbar' }, [btn('+ Termin', 'primary small', function () { list.push({ start: '', end: '', title: { lu: '' } }); rerender(); })]); });
  }

  /* ---- Sponsoren ---- */
  async function panelSponsors() {
    var d = await defaults();
    listPanel('Sponsoren', function () { return state.sponsors || d.sponsors || []; }, function (list, body, rerender) {
      list.forEach(function (sp, i) {
        body.appendChild(h('div', { class: 'bsm-card' }, [
          h('div', { class: 'bsm-inline' }, [sp.logo ? thumb(sp.logo, 'bsm-thumb logo white') : h('span', { class: 'bsm-thumb empty', text: 'kein Logo' }),
            btn(sp.logo ? 'Anderes Logo' : 'Logo hochladen', 'small', async function () { var r = await chooseImage(600, true); if (r) { sp.logo = r; rerender(); } }),
            h('label', { class: 'bsm-check' }, [h('input', { type: 'checkbox', checked: sp.hidden, onchange: function (e) { sp.hidden = e.target.checked; } }), ' ausblenden'])]),
          h('div', { class: 'bsm-grid2' }, [field('Name', inp(sp.name, { oninput: function (e) { sp.name = e.target.value; } })),
            field('Website', inp(sp.url, { type: 'url', placeholder: 'https://…', oninput: function (e) { sp.url = e.target.value; } }))]),
          moveBtns(list, i, rerender)]));
      });
    }, function (s, list) { s.sponsors = list.filter(function (x) { return x.name; }); },
    function (list, rerender) { return h('div', { class: 'bsm-toolbar' }, [btn('+ Sponsor', 'primary small', function () { list.push({ name: '', url: '', logo: '' }); rerender(); }),
      h('span', { class: 'bsm-note', text: 'Gilt für die laufende Leiste auf der Startseite und die Seite „Sponsoren“.' })]); });
  }

  /* ---- Trainingen ---- */
  var DAYNAMES = { mon: 'Mo', tue: 'Di', wed: 'Mi', thu: 'Do', fri: 'Fr' };
  async function panelPlan() {
    var d = await defaults();
    listPanel('Trainings (Trainingsplan und Team-Seiten)', function () { return state.plan || d.plan || []; }, function (list, body, rerender) {
      list.forEach(function (r, i) {
        r.slots = r.slots || {};
        var days = h('div', { class: 'bsm-days' }, ['mon', 'tue', 'wed', 'thu', 'fri'].map(function (dk) {
          var s = r.slots[dk] || {};
          var gym = h('select', { onchange: function (e) { ensure().gym = e.target.value; } },
            [h('option', { value: '', text: '– Halle –' })].concat(Object.keys(B.GYMS).map(function (g) { return h('option', { value: g, text: B.GYMS[g].name, selected: s.gym === g ? true : null }); })));
          function ensure() { r.slots[dk] = r.slots[dk] || {}; return r.slots[dk]; }
          return h('div', { class: 'bsm-day' }, [h('b', { text: DAYNAMES[dk] }),
            inp(s.from, { type: 'time', oninput: function (e) { ensure().from = e.target.value; if (!e.target.value) delete r.slots[dk]; } }),
            inp(s.to, { type: 'time', oninput: function (e) { ensure().to = e.target.value; } }), gym]);
        }));
        var linked = Object.keys(B.TEAM_PLAN).filter(function (p) { return B.TEAM_PLAN[p] === r.key; });
        body.appendChild(h('div', { class: 'bsm-card' }, [
          field('Team', langInputs(r.name, function (o) { r.name = o; })),
          h('div', { class: 'bsm-grid2' }, [field('Jahrgänge', inp(r.years, { placeholder: 'z. B. 2015 – 2016 oder <2009', oninput: function (e) { r.years = e.target.value; } })),
            h('label', { class: 'bsm-check' }, [h('input', { type: 'checkbox', checked: r.hidden, onchange: function (e) { r.hidden = e.target.checked; } }), ' im Plan ausblenden'])]),
          days,
          h('p', { class: 'bsm-note', text: linked.length ? 'Erscheint auch auf: ' + linked.map(function (p) { return p.replace('teams/', '').replace('.html', ''); }).join(', ') : 'Nur im Trainingsplan auf der Startseite.' }),
          moveBtns(list, i, rerender)]));
      });
    }, function (s, list) { s.plan = list; },
    function (list, rerender) { return h('div', { class: 'bsm-toolbar' }, [btn('+ Training', 'primary small', function () { list.push({ key: 'plan.own-' + Date.now().toString(36), name: { lu: '' }, years: '', slots: {} }); rerender(); }),
      h('span', { class: 'bsm-note', text: 'Uhrzeit leer lassen = an diesem Tag kein Training.' })]); });
  }

  /* ---- Matcher ---- */
  var TEAMS = [['teams/senior-a-men.html', 'Senior A Hären'], ['teams/senior-a-women.html', 'Senior A Dammen'], ['teams/senior-b-men.html', 'Senior B Hären'],
    ['teams/senior-b-women.html', 'Senior B Dammen'], ['teams/senior-c-men.html', 'Senior C Hären'], ['teams/u18-cadets.html', 'U18 – Cadets'],
    ['teams/u16-scolaires.html', 'U14 + U16'], ['teams/u12-poussins.html', 'U12 – Poussins'], ['teams/u10-prepoussins.html', 'U10 – Prépoussins'], ['teams/babybasket.html', 'U7 – Babybasket']];
  function panelGames() {
    var today = new Date().toISOString().slice(0, 10);
    var raw = (window.BSM_GAMES_RAW || []).filter(function (g) { return g.gameNumber && g.date >= today && g._page !== 'ball'; });
    var seen = {}; raw = raw.filter(function (g) { if (seen[g.gameNumber]) return false; seen[g.gameNumber] = 1; return true; });
    var edits = clone(state.gameEdits || {}), own = clone(state.ownGames || []);
    var body = h('div', {});
    function render() {
      body.innerHTML = '';
      body.appendChild(h('h4', { text: 'Spiele von der FLBB' }));
      if (!raw.length) body.appendChild(h('p', { class: 'bsm-note', text: 'Auf dieser Seite stehen keine kommenden FLBB-Spiele. Öffne die Seite eines Teams (oder die Startseite), um seine Spiele zu ändern.' }));
      raw.forEach(function (g) {
        var e = edits[g.gameNumber] || {};
        function set(k, v) { edits[g.gameNumber] = edits[g.gameNumber] || {}; edits[g.gameNumber][k] = v; }
        body.appendChild(h('div', { class: 'bsm-card bsm-game' + (e.hidden ? ' off' : '') }, [
          h('div', { class: 'bsm-game-t' }, [h('b', { text: (g.homeAway === 'home' ? 'Black Star – ' : '') + g.opponent.replace(/\s*\(\d+-\d+\)$/, '') + (g.homeAway === 'home' ? '' : ' – Black Star') }),
            h('small', { text: (g.teamLabel || '') + ' · FLBB: ' + shortDate(g.date) + ' ' + (g.time || 'Zeit offen') })]),
          h('div', { class: 'bsm-grid3' }, [
            field('Datum', inp(e.date || g.date, { type: 'date', oninput: function (ev) { set('date', ev.target.value === g.date ? undefined : ev.target.value); } })),
            field('Uhrzeit', inp(e.time !== undefined ? e.time : (g.time || ''), { type: 'time', oninput: function (ev) { set('time', ev.target.value); } })),
            h('label', { class: 'bsm-check' }, [h('input', { type: 'checkbox', checked: e.hidden, onchange: function (ev) { set('hidden', ev.target.checked || undefined); render(); } }), ' ausblenden'])
          ]),
          edits[g.gameNumber] ? btn('FLBB-Daten verwenden', 'small', function () { delete edits[g.gameNumber]; render(); }) : null
        ]));
      });
      body.appendChild(h('h4', { text: 'Eigene Spiele (z. B. Freundschaftsspiele)' }));
      own.forEach(function (g, i) {
        body.appendChild(h('div', { class: 'bsm-card' }, [
          h('div', { class: 'bsm-grid3' }, [
            field('Team', h('select', { onchange: function (e) { g.teamPage = e.target.value; g.teamLabel = TEAMS.filter(function (t) { return t[0] === g.teamPage; })[0][1]; } },
              TEAMS.map(function (t) { return h('option', { value: t[0], text: t[1], selected: g.teamPage === t[0] ? true : null }); }))),
            field('Datum', inp(g.date, { type: 'date', oninput: function (e) { g.date = e.target.value; } })),
            field('Uhrzeit', inp(g.time, { type: 'time', oninput: function (e) { g.time = e.target.value; } }))
          ]),
          h('div', { class: 'bsm-grid3' }, [
            field('Gegner', inp(g.opponent, { oninput: function (e) { g.opponent = e.target.value; } })),
            field('Heim / Auswärts', h('select', { onchange: function (e) { g.homeAway = e.target.value; } }, [
              h('option', { value: 'home', text: 'Heimspiel', selected: g.homeAway !== 'away' ? true : null }), h('option', { value: 'away', text: 'Auswärts', selected: g.homeAway === 'away' ? true : null })])),
            field('Art (freiwillig)', inp(g.competition, { placeholder: 'z. B. Freundschaftsspiel', oninput: function (e) { g.competition = e.target.value; } }))
          ]),
          moveBtns(own, i, render)]));
      });
      body.appendChild(btn('+ Eigenes Spiel', 'primary small', function () { own.push({ id: 'own-' + Date.now().toString(36), teamPage: TEAMS[0][0], teamLabel: TEAMS[0][1], date: '', time: '', opponent: '', homeAway: 'home' }); render(); }));
    }
    render();
    modal('Spiele', body, [btn('Abbrechen', '', closeModal), btn('Übernehmen', 'primary', function () {
      Object.keys(edits).forEach(function (k) { Object.keys(edits[k]).forEach(function (f) { if (edits[k][f] === undefined) delete edits[k][f]; }); if (!Object.keys(edits[k]).length) delete edits[k]; });
      change(function (s) { s.gameEdits = edits; s.ownGames = own.filter(function (g) { return g.date && g.opponent; }); });
      closeModal(); toast('Übernommen. Zum Veröffentlichen „Speichern“ drücken.'); setTimeout(reloadKeep, 600);
    })], true);
  }

  /* ---- News ---- */
  async function staticNews() {
    try {
      var html = await (await fetch(B.url('news.html'), { cache: 'no-store' })).text();
      var doc = new DOMParser().parseFromString(html, 'text/html');
      return $$('#newsList > a.news-item', doc).map(function (a) { var hq = a.querySelector('h3'); return { href: a.getAttribute('href').split('?')[0], title: hq ? hq.textContent : a.getAttribute('href') }; });
    } catch (e) { return []; }
  }
  async function panelNews() {
    var stat = await staticNews();
    var hidden = clone(state.newsHidden || []), list = clone(state.news || []);
    var body = h('div', {});
    function render() {
      body.innerHTML = '';
      body.appendChild(h('div', { class: 'bsm-toolbar' }, [btn('+ Neuer Artikel', 'primary small', function () {
        list.unshift({ id: 'n' + Date.now().toString(36), date: new Date().toISOString().slice(0, 10), eyebrow: '', title: '', teaser: '', body: '', image: '' }); render();
      })]));
      list.forEach(function (n, i) {
        function set(k) { return function (e) { n[k] = e.target.value; }; }
        body.appendChild(h('div', { class: 'bsm-card' + (n.hidden ? ' off' : '') }, [
          h('div', { class: 'bsm-grid3' }, [field('Datum', inp(n.date, { type: 'date', oninput: set('date') })), field('Kategorie (gelb)', inp(n.eyebrow, { placeholder: 'z. B. Veräin', oninput: set('eyebrow') })),
            h('label', { class: 'bsm-check' }, [h('input', { type: 'checkbox', checked: n.hidden, onchange: function (e) { n.hidden = e.target.checked; } }), ' ausblenden'])]),
          field('Titel', inp(n.title, { oninput: set('title') })),
          field('Kurztext (Vorschau)', h('textarea', { rows: 2, value: n.teaser || '', oninput: set('teaser') })),
          field('Text des Artikels', h('textarea', { rows: 7, value: n.body || '', oninput: set('body') }), 'Leere Zeile = neuer Absatz.'),
          h('div', { class: 'bsm-grid2' }, [field('Knopf: Link (freiwillig)', inp(n.link, { placeholder: 'https://… oder sponsoring.html', oninput: set('link') })),
            field('Knopf: Text', inp(n.linkText, { placeholder: 'Méi →', oninput: set('linkText') }))]),
          h('div', { class: 'bsm-inline' }, [n.image ? thumb(n.image, 'bsm-thumb wide') : h('span', { class: 'bsm-note', text: 'Kein Foto.' }),
            btn(n.image ? 'Anderes Foto' : 'Foto hinzufügen', 'small', async function () { var r = await chooseImage(1800); if (r) { n.image = r; render(); } }),
            n.image ? btn('Foto entfernen', 'small', function () { n.image = ''; render(); }) : null]),
          moveBtns(list, i, render)]));
      });
      if (stat.length) {
        body.appendChild(h('h4', { text: 'Bestehende Artikel' }));
        body.appendChild(h('p', { class: 'bsm-note', text: 'Ihre Texte und Fotos ändert man direkt auf der Seite des Artikels. Hier nur ein- oder ausblenden.' }));
        stat.forEach(function (s) {
          var off = hidden.indexOf(s.href) >= 0;
          body.appendChild(h('label', { class: 'bsm-check bsm-statnews' + (off ? ' off' : '') }, [h('input', { type: 'checkbox', checked: !off, onchange: function (e) {
            var j = hidden.indexOf(s.href); if (e.target.checked && j >= 0) hidden.splice(j, 1); if (!e.target.checked && j < 0) hidden.push(s.href);
          } }), ' ' + s.title]));
        });
      }
    }
    render();
    modal('News', body, [btn('Abbrechen', '', closeModal), btn('Übernehmen', 'primary', function () {
      change(function (s) { s.news = list.filter(function (n) { return n.title; }); s.newsHidden = hidden; });
      closeModal(); toast('Übernommen. Zum Veröffentlichen „Speichern“ drücken.'); setTimeout(reloadKeep, 600);
    })], true);
  }

  /* ======================= Login-Fënster ======================= */
  async function showLogin() {
    if (GH) {
      var acc = await fetchAccounts();
      accountsCache = acc;
      if (!acc) { showSetup(); return; }
    }
    var user = inp('', { autocomplete: 'username', autocapitalize: 'none' });
    var pass = inp('', { type: 'password', autocomplete: 'current-password' });
    var err = h('p', { class: 'bsm-err', hidden: true });
    var go = btn('Anmelden', 'primary', submit);
    async function submit() {
      go.disabled = true; go.textContent = 'Prüft …'; err.hidden = true;
      try {
        if (await login(user.value, pass.value)) { closeModal(); init(); toast('Angemeldet. Tippe einen Text oder ein Foto an.'); }
        else { err.textContent = 'Benutzername oder Passwort stimmt nicht.'; err.hidden = false; }
      } catch (e) { err.textContent = e.status === 429 ? 'Zu viele Versuche. Bitte später nochmal.' : 'Anmeldung nicht möglich: ' + e.message; err.hidden = false; }
      go.disabled = false; go.textContent = 'Anmelden';
    }
    var form = h('form', { class: 'bsm-login', onsubmit: function (e) { e.preventDefault(); submit(); } }, [
      field('Benutzername', user), field('Passwort', pass), err,
      h('button', { type: 'submit', style: 'display:none' })
    ]);
    modal('Admin Black Star Mersch', form, [btn('Abbrechen', '', closeModal), go]);
  }

  /* ---- Ersteinrichtung: GitHub-Schlëssel + éischte Konto ---- */
  var TOKEN_HELP = 'GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token. ' +
    'Repository access: nur „' + C.repo + '“. Permissions: Contents → Read and write. Ablaufdatum notieren.';
  function passOk(p1, p2) {
    if (p1.length < 12) return 'Das Passwort braucht mindestens 12 Zeichen.';
    if (p1 !== p2) return 'Die beiden Passwörter sind nicht gleich.';
    return '';
  }
  function showSetup() {
    var tok = inp('', { type: 'password', autocomplete: 'off', placeholder: 'github_pat_…' });
    var user = inp('', { autocapitalize: 'none', placeholder: 'z. B. comite' });
    var p1 = inp('', { type: 'password', autocomplete: 'new-password' });
    var p2 = inp('', { type: 'password', autocomplete: 'new-password' });
    var err = h('p', { class: 'bsm-err', hidden: true });
    var go = btn('Einrichten', 'primary', async function () {
      err.hidden = true;
      var name = cleanName(user.value), msg = !/^[a-z0-9._-]{3,40}$/.test(name) ? 'Benutzername: 3–40 Zeichen (a–z, 0–9, . _ -).' : passOk(p1.value, p2.value);
      if (!tok.value.trim()) msg = 'Bitte den GitHub-Schlüssel eingeben.';
      if (msg) { err.textContent = msg; err.hidden = false; return; }
      go.disabled = true; go.textContent = 'Richtet ein …';
      try {
        SS.set(KEY.session, tok.value.trim());
        await checkToken();
        var K = crypto.getRandomValues(new Uint8Array(32));
        var acc = { v: 1, repo: C.repo, token: await seal(await rawKey(K), te.encode(tok.value.trim())), users: {} };
        acc.users[name] = await wrapK(p1.value, K);
        await commitFiles([{ path: 'assets/edit/accounts.json', content: JSON.stringify(acc, null, 1) + '\n' }], 'Website-Admin: Ersteinrichtung (Konto ' + name + ')');
        SS.set(KEY.master, b64(K)); SS.set(KEY.user, name); accountsCache = acc;
        closeModal(); init(); toast('Eingerichtet und angemeldet.');
      } catch (e) {
        SS.del(KEY.session);
        err.textContent = e.status === 401 ? 'Der GitHub-Schlüssel ist ungültig oder abgelaufen.' : e.message; err.hidden = false;
        go.disabled = false; go.textContent = 'Einrichten';
      }
    });
    modal('Admin einrichten', h('div', {}, [
      h('p', { text: 'Einmalig: Der Admin speichert direkt im GitHub-Repository der Website. Dafür braucht er einen GitHub-Schlüssel. Er wird hier mit dem Passwort verschlüsselt und nie im Klartext gespeichert.' }),
      field('GitHub-Schlüssel', tok, TOKEN_HELP),
      h('div', { class: 'bsm-grid2' }, [field('Benutzername', user), h('span')]),
      h('div', { class: 'bsm-grid2' }, [field('Passwort (mind. 12 Zeichen)', p1), field('Passwort wiederholen', p2)]),
      err
    ]), [btn('Abbrechen', '', closeModal), go]);
  }

  /* ---- Konten verwalten ---- */
  async function accountsDialog() {
    var acc = await fetchAccounts() || accountsCache;
    if (!acc) { toast('Konten konnten nicht geladen werden.', true); return; }
    acc = clone(acc);
    var me = SS.get(KEY.user) || '';
    var Kraw = SS.get(KEY.master);
    if (!Kraw) { toast('Bitte einmal ab- und wieder anmelden.', true); return; }
    var K = unb64(Kraw);
    var body = h('div', {});
    var err = h('p', { class: 'bsm-err', hidden: true });
    function render() {
      body.innerHTML = '';
      body.appendChild(h('h4', { text: 'Personen mit Zugang' }));
      Object.keys(acc.users).sort().forEach(function (n) {
        body.appendChild(h('div', { class: 'bsm-card bsm-inline' }, [h('b', { text: n + (n === me ? ' (du)' : '') }), h('span', { style: 'flex:1' }),
          n === me ? null : btn('Entfernen', 'small danger', function () { if (confirm('Zugang für „' + n + '“ entfernen?')) { delete acc.users[n]; render(); } })]));
      });
      var nu = inp('', { autocapitalize: 'none', placeholder: 'Benutzername' }), np1 = inp('', { type: 'password', placeholder: 'Passwort (mind. 12 Zeichen)', autocomplete: 'new-password' }), np2 = inp('', { type: 'password', placeholder: 'Passwort wiederholen', autocomplete: 'new-password' });
      body.appendChild(h('h4', { text: 'Neue Person' }));
      body.appendChild(h('div', { class: 'bsm-grid3' }, [nu, np1, np2]));
      body.appendChild(btn('+ Hinzufügen', 'small', async function () {
        var n = cleanName(nu.value), m = !/^[a-z0-9._-]{3,40}$/.test(n) ? 'Benutzername: 3–40 Zeichen (a–z, 0–9, . _ -).' : acc.users[n] ? 'Diesen Namen gibt es schon.' : passOk(np1.value, np2.value);
        if (m) { err.textContent = m; err.hidden = false; return; }
        err.hidden = true; acc.users[n] = await wrapK(np1.value, K); render();
      }));
      var op1 = inp('', { type: 'password', placeholder: 'Neues Passwort', autocomplete: 'new-password' }), op2 = inp('', { type: 'password', placeholder: 'Wiederholen', autocomplete: 'new-password' });
      body.appendChild(h('h4', { text: 'Mein Passwort ändern' }));
      body.appendChild(h('div', { class: 'bsm-grid3' }, [op1, op2, btn('Ändern', 'small', async function () {
        var m = passOk(op1.value, op2.value); if (m) { err.textContent = m; err.hidden = false; return; }
        err.hidden = true; acc.users[me] = await wrapK(op1.value, K); op1.value = op2.value = ''; toast('Neues Passwort wird mit „Übernehmen“ gespeichert.');
      })]));
      var nt = inp('', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off' });
      body.appendChild(h('h4', { text: 'GitHub-Schlüssel ersetzen (z. B. abgelaufen)' }));
      body.appendChild(h('div', { class: 'bsm-grid2' }, [nt, btn('Ersetzen', 'small', async function () {
        var old = SS.get(KEY.session);
        try { SS.set(KEY.session, nt.value.trim()); await checkToken(); acc.token = await seal(await rawKey(K), te.encode(nt.value.trim())); nt.value = ''; toast('Neuer Schlüssel wird mit „Übernehmen“ gespeichert.'); }
        catch (e) { SS.set(KEY.session, old); err.textContent = 'Schlüssel ungültig: ' + e.message; err.hidden = false; }
      })]));
      body.appendChild(h('p', { class: 'bsm-note', text: TOKEN_HELP }));
      body.appendChild(err);
    }
    render();
    modal('Konten & GitHub-Schlüssel', body, [btn('Abbrechen', '', closeModal), btn('Übernehmen', 'primary', async function (ev) {
      var b = ev.currentTarget; b.disabled = true; b.textContent = 'Speichert …';
      try {
        await commitFiles([{ path: 'assets/edit/accounts.json', content: JSON.stringify(acc, null, 1) + '\n' }], 'Website-Admin: Konten geändert (' + me + ')');
        accountsCache = acc; closeModal(); toast('Gespeichert.');
      } catch (e) { err.textContent = 'Speichern fehlgeschlagen: ' + e.message; err.hidden = false; b.disabled = false; b.textContent = 'Übernehmen'; }
    })], true);
  }

  /* ======================= Start ======================= */
  function init() {
    if (started) return;
    started = true;
    savedJson = JSON.stringify(B.savedState() || {});
    state = clone(B.content || {});
    if (!state || typeof state !== 'object') state = {};
    editing = LS.get('bsm-edit-mode') !== '0';
    try { undoStack = JSON.parse(sessionStorage.getItem('bsm-edit-undo') || '[]'); } catch (e) { undoStack = []; }
    buildBar();
    setEditing(editing);
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', function () { if (active) active.blur(); });
    SS.del(KEY.open);
  }
  function start(openLogin) {
    if (B.loggedIn()) { init(); return; }
    if (openLogin) showLogin();
  }
  window.BSM_EDITOR = { start: start };
})();
