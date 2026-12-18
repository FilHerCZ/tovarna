// wizard/js/app.js — glue of the wizard (T28c, #467): state in a variable, one repaint function, events by delegation. The backend is only touched through WizardApi (`?demo=1` = the fake one).
// T50b: the Claude path holds no secret any more: the last step is a link that opens a new Claude chat with the message written (`?q=`), the glue only starts the installation (`finish-claude`).
(function () {
  'use strict';
  var M = window.WizardModel;
  var R = window.WizardRender;
  var A = window.WizardApi;
  var V = window.WizardAdvisor;
  var DRAFT_KEY = 'tovarna.wizard.draft';
  var LANG_KEY = 'tovarna.lang';
  var MAX_POLLS = 400;
  var finishing = false;

  var cfg = {};
  var api = null;
  var advisor = V.createAdvisor();
  var dicts = {};
  var state = M.initialState('en');
  // T50f (#535): the time zone comes from the browser of the person (the task runs in THEIR hours); a browser without it = UTC
  try { state.tz = M.timezoneOf(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch (e) { /* no Intl: UTC stays */ }
  var timer = null;
  var polls = 0;
  var focusHeading = false;
  var root = document.getElementById('app');

  function store(area, key, value) {
    try { var s = window[area]; if (value === undefined) return s.getItem(key); if (value === null) s.removeItem(key); else s.setItem(key, value); } catch (e) { /* storage may be blocked: nothing is remembered */ }
    return null;
  }
  function firstLang() {
    var saved = store('localStorage', LANG_KEY);
    if (M.LANGS.indexOf(saved) >= 0) return saved;
    var nav = String(navigator.language || '');
    return /^cs\b/i.test(nav) ? 'cs' : /^de\b/i.test(nav) ? 'de' : 'en';
  }
  /** The draft holds only harmless answers (never a code, a token or an advisor block). */
  function saveDraft() {
    store('sessionStorage', DRAFT_KEY, JSON.stringify({ screen: state.screen, projectName: state.project.name, waiting: state.project.waiting, build: state.build, look: state.look, aiChoice: state.ai.choice, aiWindow: state.ai.window }));
  }
  function loadDraft() {
    try {
      var d = JSON.parse(store('sessionStorage', DRAFT_KEY) || 'null');
      if (!d) return;
      state.project.name = String(d.projectName || '');
      state.project.waiting = d.waiting === true; // the install card must survive the return from GitHub (the page is loaded again)
      if (d.build) state.build = { name: String(d.build.name || ''), kind: M.KINDS.indexOf(d.build.kind) >= 0 ? d.build.kind : M.RECOMMENDED_KIND, description: String(d.build.description || ''), firstWin: String(d.build.firstWin || ''), audience: M.AUDIENCES.indexOf(d.build.audience) >= 0 ? d.build.audience : '', devices: M.DEVICE_ANSWERS[d.build.devices] ? d.build.devices : '', data: M.DATA_ANSWERS.indexOf(d.build.data) >= 0 ? d.build.data : '' };
      if (d.look && M.LOOKS.indexOf(d.look.mode) >= 0) state.look = { mode: d.look.mode, primary: String(d.look.primary || ''), link: String(d.look.link || ''), note: String(d.look.note || '') };
      if (M.AIS.indexOf(d.aiChoice) >= 0) state.ai.choice = d.aiChoice;
      if (M.WINDOWS.indexOf(d.aiWindow) >= 0) state.ai.window = d.aiWindow;
      if (M.SCREENS.indexOf(d.screen) >= 0 && d.screen !== 'building') state.screen = d.screen;
    } catch (e) { /* a broken draft is ignored */ }
  }

  function loadDict(lang) {
    if (dicts[lang]) return Promise.resolve(dicts[lang]);
    return fetch('locales/' + lang + '/wizard.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('catalog'); return r.json(); }).then(function (d) { dicts[lang] = d; return d; });
  }

  function paint() {
    var active = document.activeElement;
    var focusId = active && active.id && root.contains(active) ? active.id : '';
    var caret = focusId && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
    var dict = dicts[state.lang] || dicts.en || {};
    document.documentElement.lang = state.lang;
    document.title = dict.title || 'tovarna';
    root.innerHTML = R.render(state, dict, cfg);
    var pv = root.querySelector('[data-preview-color]');
    if (pv && pv.getAttribute('data-preview-color')) pv.style.setProperty('--p', pv.getAttribute('data-preview-color'));
    if (focusId) { var el = document.getElementById(focusId); if (el) { el.focus(); if (caret && el.setSelectionRange && el.type !== 'url') { try { el.setSelectionRange(caret[0], caret[1]); } catch (e) { /* not every type has a caret */ } } } }
    var h = root.querySelector('h2');
    if (h && focusHeading) { focusHeading = false; h.setAttribute('tabindex', '-1'); h.focus(); }
    Array.prototype.forEach.call(document.querySelectorAll('[data-lang-btn]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lang-btn') === state.lang)); });
    document.getElementById('skip').textContent = dict.skip || 'Skip';
    document.getElementById('title').textContent = dict.title || '';
  }
  function setLang(lang) {
    return loadDict(lang).then(function () { state.lang = lang; store('localStorage', LANG_KEY, lang); paint(); }, function () { state.problem = 'err.network'; paint(); });
  }

  function stopPolling() { if (timer) { clearInterval(timer); timer = null; } polls = 0; }
  function startPolling(fn) {
    stopPolling();
    timer = setInterval(function () { polls += 1; if (polls > MAX_POLLS) { stopPolling(); return; } fn(); }, cfg.pollMs || 3000);
    fn();
  }
  function pollLookup() {
    if (M.repoProblem(state.project.name)) return;
    var name = state.project.name;
    api.lookup(name).then(function (r) {
      if (state.screen !== 'project' || state.project.name !== name) return;
      var p = state.project;
      p.lookup = r; p.failures = 0; p.reason = ''; p.expired = false;
      if (M.projectReady(r)) { p.waiting = false; stopPolling(); saveDraft(); }
      paint();
    }, function (err) {
      if (state.screen !== 'project' || state.project.name !== name) return;
      var p = state.project;
      // never swallowed (T43): an expired sign-in is shown at once, other failures after LOOKUP_FAIL_LIMIT in a row (then the polling stops until "Try again")
      if (err && err.status === 401) { p.expired = true; stopPolling(); paint(); return; }
      p.failures += 1; p.reason = M.checkReason(err);
      if (p.failures >= M.LOOKUP_FAIL_LIMIT) stopPolling();
      paint();
    });
  }
  /** Check at once (not at the next tick) when the person comes back from GitHub: the tab gets focus / becomes visible. */
  var lastKick = 0;
  function kickLookup() {
    var now = Date.now();
    var p = state.project;
    if (now - lastKick < 1000 || state.screen !== 'project' || !state.login || !api || p.expired || M.repoProblem(p.name) || M.projectReady(p.lookup)) return;
    lastKick = now;
    startPolling(pollLookup);
  }
  function pollProgress() {
    api.progress(state.project.name).then(function (r) {
      if (state.screen !== 'building') return;
      state.progress = r;
      var seen = M.visibleSteps(r.steps);
      var all = seen.length && seen.every(function (s) { return s.state === 'done'; });
      if (all || seen.some(function (s) { return s.state === 'failed'; })) stopPolling();
      paint();
    }, function () { /* retried */ });
  }

  function go(screen) {
    if (!M.canEnter(state, screen)) return;
    stopPolling();
    state.screen = screen; state.errors = {}; state.problem = null; focusHeading = true;
    saveDraft(); paint();
    if (screen === 'project' && state.login && !M.repoProblem(state.project.name)) startPolling(pollLookup);
    if (screen === 'building') startPolling(pollProgress);
    window.scrollTo(0, 0);
  }
  function step(delta) { var i = M.SCREENS.indexOf(state.screen) + delta; if (i >= 0 && i < M.SCREENS.length) go(M.SCREENS[i]); }

  function validate(screen) {
    var e = {};
    if (screen === 'build') e = M.buildProblem(state.build);
    if (screen === 'look') { var p = M.lookProblem(state.look); if (p) e[state.look.mode === 'colors' ? 'primary' : state.look.mode === 'link' ? 'link' : 'note'] = p; }
    state.errors = e;
    return !Object.keys(e).length;
  }

  /** The text of the problem line for a failed call: by the fixed code of the backend, never by a value. */
  function problemOf(err) {
    var c = err && err.code;
    if (err && err.status === 401) return 'err.expired';
    if (c === 'template-not-ready') return 'err.notReady';
    if (c === 'app-not-installed') return 'err.noApp';
    if (c === 'not-admin' || c === 'not-from-template' || c === 'repo') return 'err.repo';
    if (err && err.status === 429) return 'err.busy';
    return 'err.network';
  }

  /**
   * The click on "Finish with Claude" (the link itself opens the new tab): the installation issue is opened (a second press = `already-started`, fine) and the page moves on to the progress.
   * The idea rides in the field `advisor`: it is read ONCE MORE by the existing parser before it leaves the page (a block it refuses is never sent).
   */
  function finishClaude() {
    if (finishing) return;
    var name = state.project.name;
    var answers = M.buildAnswers(state);
    finishing = true;
    advisor.parse(answers.advisor || '').then(function (v) {
      if (!v.ok) { state.problem = 'err.idea'; paint(); return null; }
      return api.createProject(name, answers).then(function (r) { state.issueUrl = r && r.url; }, function (err) { if (!(err && err.code === 'already-started')) throw err; })
        .then(function () { go('building'); });
    }).catch(function (err) { state.problem = problemOf(err); paint(); }).then(function () { finishing = false; });
  }

  function useAdvisor() {
    var text = state.advisorText;
    advisor.parse(text).then(function (r) {
      if (r.ok) { state.build = r.prefill; state.advisorResult = r.result; state.advisorError = null; state.advisorOk = true; }
      else { state.advisorError = r.error; state.advisorResult = null; state.advisorOk = false; }
      saveDraft(); paint();
    });
  }
  function useExample(el) {
    var dict = dicts[state.lang] || dicts.en || {};
    var fill = M.exampleFill(el && el.getAttribute('data-example'), function (k) { return dict[k] || ''; });
    if (!fill || !fill.description) return;
    Object.assign(state.build, fill);
    state.errors = {}; saveDraft(); paint();
  }
  function copyBrief() {
    fetch('advisor/prompt.' + state.lang + '.md', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('brief'); return r.text(); })
      .then(function (t) { return navigator.clipboard.writeText(t); })
      .then(function () { state.briefNote = 'build.advisor.copied'; paint(); }, function () { state.briefNote = 'build.advisor.copyFail'; paint(); });
  }

  var ACTIONS = {
    next: function () { if (state.screen === 'intro' || validate(state.screen)) step(1); else paint(); },
    back: function () { step(-1); },
    // the repaint waits one tick: the click on the link must finish (the new tab opens) before the markup under it is replaced
    'open-create': function () { state.project.waiting = true; saveDraft(); startPolling(pollLookup); setTimeout(paint, 0); },
    'retry-lookup': function () { Object.assign(state.project, M.freshCheck()); startPolling(pollLookup); paint(); },
    'open-install': function () { startPolling(pollLookup); },
    'use-advisor': useAdvisor,
    'use-example': useExample, // T55 (#553): one click fills the description and the first success; the person edits them freely
    'copy-brief': copyBrief,
    'finish-claude': finishClaude,
    'finish-provider': finishClaude, // T59a (#589): ChatGPT / Copilot = the same start of the installation; the link itself opens the GitHub page
    'retry-finish': finishClaude, // T50e: the same start of the installation again (the link already opened the Claude tab)
  };
  root.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (el && ACTIONS[el.getAttribute('data-action')]) ACTIONS[el.getAttribute('data-action')](el);
  });

  var FIELDS = {
    lang: function (v) { if (M.LANGS.indexOf(v) >= 0) setLang(v); },
    repoName: function (v) { state.project.name = v.trim(); state.project.lookup = null; state.project.waiting = false; Object.assign(state.project, M.freshCheck()); stopPolling(); state.errors = v.trim() && M.repoProblem(v) ? { repoName: 'shape' } : {}; return true; },
    name: function (v) { state.build.name = v; },
    kind: function (v) { if (M.KINDS.indexOf(v) >= 0) { state.build.kind = v; return true; } },
    description: function (v) { state.build.description = v; },
    firstWin: function (v) { state.build.firstWin = v; },
    audience: function (v) { state.build.audience = v; },
    devices: function (v) { state.build.devices = v; },
    data: function (v) { state.build.data = v; },
    advisorText: function (v) { state.advisorText = v; state.advisorOk = false; },
    lookMode: function (v) { if (M.LOOKS.indexOf(v) >= 0) { state.look.mode = v; state.errors = {}; return true; } },
    primary: function (v) { state.look.primary = v; var pv = root.querySelector('[data-preview-color]'); var ok = /^#[0-9a-fA-F]{6}$/.test(v.trim()); if (pv && ok) pv.style.setProperty('--p', v.trim()); },
    link: function (v) { state.look.link = v; },
    note: function (v) { state.look.note = v; },
    aiChoice: function (v) { if (M.AIS.indexOf(v) >= 0) { state.ai.choice = v; return true; } },
    aiWindow: function (v) { if (M.WINDOWS.indexOf(v) >= 0) { state.ai.window = v; return true; } },
  };
  function onField(ev) {
    var el = ev.target;
    var name = el.getAttribute && el.getAttribute('data-field');
    if (!name || !FIELDS[name]) return;
    var repaint = FIELDS[name](String(el.value));
    saveDraft();
    if (repaint && (name === 'repoName' || ev.type === 'change')) paint();
  }
  root.addEventListener('input', function (ev) { if (ev.target.type !== 'radio') onField(ev); });
  root.addEventListener('change', onField);
  window.addEventListener('focus', kickLookup);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') kickLookup(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-lang-btn]'), function (b) { b.addEventListener('click', function () { setLang(b.getAttribute('data-lang-btn')); }); });

  /** The OAuth return: `#code=…` -> the fragment is removed at once, then the code is exchanged for a session token (kept in memory / sessionStorage by WizardApi). */
  function takeCode() {
    var m = /^#code=([A-Za-z0-9._~-]{1,200})$/.exec(String(window.location.hash || ''));
    if (!m) return null;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    return m[1];
  }

  function start() {
    var demo = /(^|[?&])demo=1(&|$)/.test(window.location.search);
    fetch('config.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (c) {
      cfg = c;
      api = demo ? A.createDemoApi({ lookupAfter: 2, scenario: (/[?&]scenario=([a-z]+)/.exec(window.location.search) || [])[1] }) : A.createApi({ base: c.backendUrl, storage: window.sessionStorage });
      cfg.loginUrl = api.loginUrl();
      if (demo) cfg.pollMs = 600;
      var lang = firstLang();
      loadDraft();
      return loadDict('en').then(function () { return lang === 'en' ? null : loadDict(lang); }).then(function () { state.lang = lang; });
    }).then(function () {
      var code = takeCode();
      var ready = code ? api.exchangeCode(code).catch(function () { state.problem = 'err.signin'; }) : Promise.resolve();
      return ready.then(function () { return api.hasSession() ? api.me() : null; });
    }).then(function (me) {
      state.login = me ? me.login : null;
      if (!state.login && M.SCREENS.indexOf(state.screen) > 1) state.screen = 'project';
      if (state.login && !M.canEnter(state, state.screen)) state.screen = 'project';
      paint();
      if (state.screen === 'project' && state.login && !M.repoProblem(state.project.name)) startPolling(pollLookup);
    }).catch(function () { state.problem = 'err.network'; paint(); });
  }
  start();
}());
