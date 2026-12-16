// ui/js/app.js — glue of the dashboard (T10e, #259): reads status.json next to the page, draws it with TovarnaRender, switches the screen and the language.
// The only network call is one read of status.json from the SAME origin; there is no token, no cookie, no third-party address. Opened from a disk (file://) the fetch fails: the guide is shown anyway.
(function () {
  'use strict';
  var R = window.TovarnaRender;
  var S = window.TovarnaStrings;
  var C = window.TovarnaComposer;
  var SCREENS = ['guide', 'checklist', 'now', 'secret', 'help'];
  var state = { status: null, problem: null, lang: 'en', screen: 'guide' };
  var POLL_MS = 60000;

  function store(key, value) { try { if (value === undefined) return window.localStorage.getItem(key); window.localStorage.setItem(key, value); } catch (e) { /* private mode: nothing is remembered */ } return null; }
  function firstLang() {
    var saved = store('tovarna.lang');
    if (S.LANGS.indexOf(saved) >= 0) return saved;
    var nav = String(navigator.language || '');
    return /^cs\b/i.test(nav) ? 'cs' : /^de\b/i.test(nav) ? 'de' : 'en';
  }
  function screenFromHash() { var h = String(window.location.hash || '').slice(1); return SCREENS.indexOf(h) >= 0 ? h : 'guide'; }

  function paint() {
    var lang = state.lang;
    document.documentElement.lang = lang;
    document.title = R.tr(lang, 'app.title');
    var screens = document.getElementById('screens');
    var typed = C.snapshot(screens.querySelector('[data-composer-box]')); // typed values survive a repaint in a variable only
    screens.innerHTML = R.render(state.status, lang, { problem: state.problem });
    C.restore(screens.querySelector('[data-composer-box]'), typed);
    SCREENS.forEach(function (id) {
      var tab = document.getElementById('tab-' + id);
      tab.textContent = R.tr(lang, 'tab.' + id);
      tab.setAttribute('aria-selected', String(id === state.screen));
      var el = document.getElementById('screen-' + id);
      if (el) el.hidden = id !== state.screen;
    });
    document.getElementById('title').textContent = R.tr(lang, 'app.title');
    document.getElementById('lang').textContent = R.tr(lang, 'lang.switch');
  }

  function load() {
    if (window.location.protocol === 'file:') { state.status = null; paint(); return; } // a browser blocks fetch from a disk
    window.fetch('status.json', { cache: 'no-store', credentials: 'omit' })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, json: j }; }); })
      .then(function (r) {
        var sig = JSON.stringify(r.ok && r.json && r.json.v === 1 ? r.json : [r.ok, r.json && r.json.error]);
        if (sig === state.sig) return; // nothing changed: no repaint, so a person typing in the secret composer keeps the focus
        state.sig = sig;
        if (r.ok && r.json && r.json.v === 1) { state.status = r.json; state.problem = null; } else { state.status = null; state.problem = r.json && r.json.error === 'gh' ? 'gh' : null; }
        paint();
      })
      .catch(function () { state.status = null; paint(); });
  }

  function init() {
    state.lang = firstLang();
    state.screen = screenFromHash();
    SCREENS.forEach(function (id) {
      document.getElementById('tab-' + id).addEventListener('click', function () { state.screen = id; window.location.hash = id; paint(); });
    });
    document.getElementById('lang').addEventListener('click', function () { state.lang = S.LANGS[(S.LANGS.indexOf(state.lang) + 1) % S.LANGS.length]; store('tovarna.lang', state.lang); paint(); });
    window.addEventListener('hashchange', function () { state.screen = screenFromHash(); paint(); });
    C.bind(document.getElementById('screens'), function () { return state.lang; }, document, window.navigator);
    paint();
    load();
    if (window.location.protocol !== 'file:') window.setInterval(load, POLL_MS);
  }
  if (!R || !S || !C) { document.body.textContent = 'tovarna dashboard: a script did not load'; return; }
  init();
})();
