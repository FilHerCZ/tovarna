// wizard/js/render.js — the pure function `render(state, dict, cfg)` -> an HTML string of the current screen (T28c, #467). No DOM, no network, no storage.
// Every value from the state is escaped; a link is shown only when it is a plain https link. The starting code field is `type=password`, `autocomplete=off` and never gets a `value`.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./model.js'));
  else root.WizardRender = factory(root.WizardModel);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  var LANG_NAMES = { en: 'English', cs: 'Čeština', de: 'Deutsch' };

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function makeTr(dict) {
    return function (key, vars) {
      var text = dict && typeof dict[key] === 'string' ? dict[key] : key;
      return text.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, function (m, k) { return vars && vars[k] != null ? String(vars[k]) : m; });
    };
  }
  /** `sameTab`: the link leaves this tab (the install page returns to the wizard through the OAuth redirect; the draft and the session live in THIS tab's sessionStorage). */
  function link(url, cls, label, attrs, sameTab, max) {
    var safe = M.safeUrl(url, max);
    return safe ? '<a class="' + cls + '" href="' + esc(safe) + '"' + (sameTab ? ' rel="noopener noreferrer"' : ' target="_blank" rel="noopener noreferrer"') + (attrs || '') + '>' + esc(label) + '</a>' : '';
  }
  function fieldError(state, tr, name) {
    var code = state.errors && state.errors[name];
    return code ? '<p class="err" id="err-' + name + '" role="alert">' + esc(tr('err.field.' + code)) + '</p>' : '';
  }
  function describedBy(state, name, hintId) {
    var ids = [];
    if (hintId) ids.push(hintId);
    if (state.errors && state.errors[name]) ids.push('err-' + name);
    return ids.length ? ' aria-describedby="' + ids.join(' ') + '"' : '';
  }
  function input(state, tr, o) {
    var invalid = state.errors && state.errors[o.name] ? ' aria-invalid="true"' : '';
    var tag = o.area
      ? '<textarea id="f-' + o.name + '" data-field="' + o.name + '" rows="3" maxlength="' + (o.max || 300) + '"' + invalid + describedBy(state, o.name, o.hint ? 'hint-' + o.name : '') + '>' + esc(o.value) + '</textarea>'
      : '<input id="f-' + o.name + '" data-field="' + o.name + '" type="' + (o.type || 'text') + '"' + (o.type === 'password' ? ' autocomplete="off" autocapitalize="off" spellcheck="false"' : ' autocomplete="off"')
        + (o.type === 'password' ? '' : ' value="' + esc(o.value) + '"') + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : '') + invalid + describedBy(state, o.name, o.hint ? 'hint-' + o.name : '') + '>';
    return '<div class="field"><label for="f-' + o.name + '">' + esc(tr(o.label)) + '</label>' + (o.hint ? '<p class="hint" id="hint-' + o.name + '">' + esc(tr(o.hint)) + '</p>' : '') + tag + fieldError(state, tr, o.name) + '</div>';
  }
  /** A <select> whose first option is "not sure yet" (value ''); the option texts are `<prefix>.<value>`. */
  function select(state, tr, o) {
    var opts = [''].concat(o.values).map(function (v) { return '<option value="' + v + '"' + (o.value === v ? ' selected' : '') + '>' + esc(tr(o.prefix + '.' + (v || 'unsure'))) + '</option>'; }).join('');
    return '<div class="field"><label for="f-' + o.name + '">' + esc(tr(o.label)) + '</label><select id="f-' + o.name + '" data-field="' + o.name + '"' + (state.errors && state.errors[o.name] ? ' aria-invalid="true"' : '') + describedBy(state, o.name, '') + '>' + opts + '</select>' + fieldError(state, tr, o.name) + '</div>';
  }
  function nav(tr, o) {
    return '<div class="nav">' + (o.back ? '<button type="button" class="ghost" data-action="back">' + esc(tr('nav.back')) + '</button>' : '<span></span>')
      + (o.next ? '<button type="button" class="primary" data-action="' + o.next + '"' + (o.disabled ? ' disabled' : '') + '>' + esc(tr(o.label || 'nav.next')) + '</button>' : '') + '</div>';
  }
  function problem(state, tr) { return state.problem ? '<p class="problem" role="alert">' + esc(tr(state.problem)) + '</p>' : ''; }

  function stepper(state, tr) {
    var n = M.SCREENS.indexOf(state.screen);
    var items = M.SCREENS.map(function (id, i) {
      return '<li' + (i === n ? ' aria-current="step"' : '') + ' class="' + (i < n ? 'done' : i === n ? 'now' : 'todo') + '">' + esc(tr('step.' + id)) + '</li>';
    }).join('');
    return '<p class="count">' + esc(tr('step.of', { n: n + 1, total: M.SCREENS.length })) + '</p><ol class="steps" aria-label="' + esc(tr('title')) + '">' + items + '</ol>';
  }

  function intro(state, tr) {
    var langs = M.LANGS.map(function (l) { return '<option value="' + l + '"' + (l === state.lang ? ' selected' : '') + '>' + esc(LANG_NAMES[l]) + '</option>'; }).join('');
    return '<h2>' + esc(tr('intro.title')) + '</h2><p class="lead">' + esc(tr('intro.lead')) + '</p><ul class="points"><li>' + esc(tr('intro.point1')) + '</li><li>' + esc(tr('intro.point2')) + '</li><li>' + esc(tr('intro.point3')) + '</li></ul>'
      + '<div class="field"><label for="f-lang">' + esc(tr('intro.lang')) + '</label><select id="f-lang" data-field="lang">' + langs + '</select></div>' + nav(tr, { next: 'next', label: 'nav.start' });
  }

  function project(state, tr, cfg) {
    var p = state.project;
    var look = p.lookup || {};
    var out = '<h2>' + esc(tr('project.title')) + '</h2><p class="lead">' + esc(tr('project.lead')) + '</p>' + problem(state, tr);
    if (!state.login) return out + '<a class="primary btn" data-action="login" href="' + esc(cfg.loginUrl || '#') + '">' + esc(tr('project.login')) + '</a>' + nav(tr, { back: true });
    out += '<p class="signed">' + esc(tr('project.signedIn', { login: state.login })) + '</p>'
      + input(state, tr, { name: 'repoName', label: 'project.name.label', hint: 'project.name.hint', value: p.name });
    var nameOk = !M.repoProblem(p.name);
    var createUrl = nameOk ? M.createRepoUrl(cfg, state.login, p.name) : '';
    out += checkMessage(state, tr, cfg);
    out += '<section class="card"><h3>' + esc(tr('project.step1.title')) + '</h3><p>' + esc(tr('project.step1.text')) + '</p>'
      + (createUrl ? link(createUrl, 'primary btn', tr('project.step1.button'), ' data-action="open-create"') : '<button type="button" class="primary" disabled>' + esc(tr('project.step1.button')) + '</button>')
      + (look.exists ? '<p class="ok" aria-label="OK">✓</p>' : (p.waiting ? '<p class="wait" role="status">' + esc(tr('project.waiting.repo')) + '</p>' : '')) + '</section>';
    // T43: step 2 appears right after "Create the repository" (waiting), not only once the repository is visible: the app sees a PRIVATE repository only after it is installed on it
    if (look.exists || p.waiting) out += installCard(state, tr, look);
    if (look.private === true) out += '<p class="hint" role="note">' + esc(tr('project.privateWarning')) + '</p>';
    return out + nav(tr, { back: true, next: 'next', disabled: !M.projectReady(look) });
  }

  /** Step 2: install the app (with the repository preselected when it is visible; else the person picks it), or ask to narrow an app that sees everything. */
  function installCard(state, tr, look) {
    var name = state.project.name;
    if (M.scopeTooWide(look)) {
      return '<section class="card failure" role="alert"><h3>' + esc(tr('project.scopeAll.title')) + '</h3><p>' + esc(tr('project.scopeAll.text', { repo: name })) + '</p>'
        + link(M.installSettingsUrl(look.installationId), 'primary btn', tr('project.scopeAll.button')) + '<p class="wait" role="status">' + esc(tr('project.waiting.scope')) + '</p></section>';
    }
    var head = '<section class="card"><h3>' + esc(tr('project.step2.title')) + '</h3>';
    if (M.projectReady(look)) return head + '<p class="ok">✓ ' + esc(tr('project.ready')) + '</p></section>';
    return head + '<p>' + esc(look.exists ? tr('project.step2.text') : tr('project.step2.textPick', { repo: name })) + '</p>'
      + link(look.installUrl, 'primary btn', tr('project.step2.button'), ' data-action="open-install"', true) + '<p class="wait" role="status">' + esc(tr('project.waiting.app')) + '</p></section>';
  }

  /** Visible failure of the check (never swallowed): an expired sign-in -> link to sign in again; 3 failed checks in a row -> the reason and "Try again". */
  function checkMessage(state, tr, cfg) {
    var p = state.project;
    if (p.expired) {
      return '<section class="card failure" role="alert"><h3>' + esc(tr('project.expired.title')) + '</h3><p>' + esc(tr('project.expired.text')) + '</p>'
        + '<a class="primary btn" data-action="login" href="' + esc(cfg.loginUrl || '#') + '">' + esc(tr('project.expired.button')) + '</a></section>';
    }
    if (p.failures >= M.LOOKUP_FAIL_LIMIT) {
      return '<section class="card failure" role="alert"><p>' + esc(tr('project.check.failed', { reason: p.reason || 'network' })) + '</p>'
        + '<button type="button" class="primary" data-action="retry-lookup">' + esc(tr('project.check.retry')) + '</button></section>';
    }
    return '';
  }

  function build(state, tr, cfg) {
    var b = state.build;
    var cards = M.KINDS.map(function (k) {
      var on = b.kind === k;
      return '<label class="card choice' + (on ? ' on' : '') + '"><input type="radio" name="kind" data-field="kind" value="' + k + '"' + (on ? ' checked' : '') + '><span class="ct">' + esc(tr('build.kind.' + k + '.title')) + (k === M.RECOMMENDED_KIND ? ' <em class="tag">' + esc(tr('build.kind.recommended')) + '</em>' : '') + '</span><span class="cx">' + esc(tr('build.kind.' + k + '.text')) + '</span></label>';
    }).join('');
    var advisor = '<section class="card"><h3>' + esc(tr('build.advisor.title')) + '</h3><p>' + esc(tr('build.advisor.text')) + '</p><div class="row">'
      + link(cfg.claudeUrl, 'ghost btn', tr('build.advisor.claude')) + link(cfg.chatgptUrl, 'ghost btn', tr('build.advisor.chatgpt'))
      + '<button type="button" class="ghost" data-action="copy-brief">' + esc(tr('build.advisor.copy')) + '</button></div>'
      + (state.briefNote ? '<p class="hint" role="status">' + esc(tr(state.briefNote)) + '</p>' : '')
      + '<div class="field"><label for="f-advisorText">' + esc(tr('build.paste.label')) + '</label><textarea id="f-advisorText" data-field="advisorText" rows="5" maxlength="20000">' + esc(state.advisorText) + '</textarea></div>'
      + '<button type="button" class="ghost" data-action="use-advisor">' + esc(tr('build.paste.button')) + '</button>'
      + (state.advisorError ? '<p class="err" role="alert">' + esc(tr('build.paste.err', { code: state.advisorError.code, path: state.advisorError.path ? ' ' + state.advisorError.path : '' })) + '</p>' : '')
      + (state.advisorOk ? '<p class="ok" role="status">' + esc(tr('build.paste.ok')) + '</p>' : '') + '</section>';
    var examples = '<section class="card" aria-labelledby="examples-title"><h3 id="examples-title">' + esc(tr('build.examples.title')) + '</h3><p class="hint">' + esc(tr('build.examples.hint')) + '</p><div class="cards two">'
      + M.EXAMPLES.map(function (id) { return '<button type="button" class="card example" data-action="use-example" data-example="' + id + '"><span class="ct"><span aria-hidden="true">' + M.EXAMPLE_ICONS[id] + '</span> ' + esc(tr('build.example.' + id + '.title')) + '</span></button>'; }).join('') + '</div></section>';
    return '<h2>' + esc(tr('build.title')) + '</h2><p class="lead">' + esc(tr('build.lead')) + '</p>' + problem(state, tr) + advisor + examples
      + input(state, tr, { name: 'name', label: 'build.name.label', value: b.name })
      + '<fieldset class="field"><legend>' + esc(tr('build.kind.label')) + '</legend><div class="cards">' + cards + '</div>' + fieldError(state, tr, 'kind') + '</fieldset>'
      + input(state, tr, { name: 'description', label: 'build.description.label', value: b.description, area: true })
      + input(state, tr, { name: 'firstWin', label: 'build.firstWin.label', value: b.firstWin, area: true })
      + '<p class="hint">' + esc(tr('build.optional')) + '</p>'
      + select(state, tr, { name: 'audience', label: 'build.audience.label', prefix: 'build.audience', values: M.AUDIENCES, value: b.audience })
      + select(state, tr, { name: 'devices', label: 'build.devices.label', prefix: 'build.devices', values: Object.keys(M.DEVICE_ANSWERS), value: b.devices })
      + select(state, tr, { name: 'data', label: 'build.data.label', prefix: 'build.data', values: M.DATA_ANSWERS, value: b.data })
      + nav(tr, { back: true, next: 'next' });
  }

  function look(state, tr) {
    var l = state.look;
    var modes = M.LOOKS.map(function (m) {
      var on = l.mode === m;
      return '<label class="card choice' + (on ? ' on' : '') + '"><input type="radio" name="look" data-field="lookMode" value="' + m + '"' + (on ? ' checked' : '') + '><span class="ct">' + esc(tr('look.' + m + '.title')) + '</span><span class="cx">' + esc(tr('look.' + m + '.text')) + '</span></label>';
    }).join('');
    var detail = '';
    if (l.mode === 'colors') detail = input(state, tr, { name: 'primary', label: 'look.primary.label', value: l.primary, placeholder: '#6b9080' });
    if (l.mode === 'link') detail = input(state, tr, { name: 'link', label: 'look.link.label', value: l.link, type: 'url', placeholder: 'https://' });
    if (l.mode === 'images') detail = '<p class="hint">' + esc(tr('look.images.hint')) + '</p>' + input(state, tr, { name: 'note', label: 'look.note.label', value: l.note, area: true });
    var color = l.mode === 'colors' && /^#[0-9a-fA-F]{6}$/.test(String(l.primary).trim()) ? String(l.primary).trim() : '';
    var preview = '<section class="preview" data-preview-color="' + esc(color) + '" aria-label="' + esc(tr('look.preview.title')) + '"><h3>' + esc(tr('look.preview.title')) + '</h3><div class="mock"><div class="bar">' + esc(tr('look.preview.sample')) + '</div><div class="body"><span class="btn-mock">' + esc(tr('look.preview.button')) + '</span></div></div></section>';
    return '<h2>' + esc(tr('look.title')) + '</h2><p class="lead">' + esc(tr('look.lead')) + '</p><div class="cards two">' + modes + '</div>' + detail + preview + nav(tr, { back: true, next: 'next' });
  }

  /**
   * The last step (T50b): the person picks the AI; the page ends with ONE button, a link that opens the one place where the person finishes the connection.
   * Claude: a new Claude chat with the message already written (`?q=`). T59a (#589): ChatGPT (Codex) and Copilot: the GitHub page of the new repository (run "Codex login" / switch the Copilot agent on).
   * It is a real link (target=_blank), so the browser opens the tab at once (no popup block); the glue (`finish-claude` / `finish-provider`) starts the installation at the same click. No token is typed here.
   */
  function ai(state, tr, cfg) {
    var a = state.ai;
    var claude = a.choice === 'claude';
    var pick = M.AIS.map(function (k) {
      var on = a.choice === k;
      return '<label class="card choice' + (on ? ' on' : '') + '"><input type="radio" name="ai" data-field="aiChoice" value="' + k + '"' + (on ? ' checked' : '') + '><span class="ct">' + esc(tr('ai.' + k + '.title')) + '</span><span class="cx">' + esc(tr('ai.' + k + '.text')) + '</span></label>';
    }).join('');
    var key = claude ? 'finish' : 'finish.' + a.choice; // ai.finish.* (Claude) / ai.finish.chatgpt.* / ai.finish.copilot.*
    var url, action;
    var body = '';
    if (claude) {
      var when = M.claudeWhen(state, tr('ai.claude.when.day'), tr('ai.claude.when.always'));
      url = M.claudeLink(cfg.claudeUrl, M.claudeMessage(tr('ai.claude.message'), state.login, state.project.name, when));
      action = ' data-action="finish-claude"';
      var hours = M.WINDOWS.map(function (k) {
        var on = a.window === k;
        return '<label class="card choice' + (on ? ' on' : '') + '"><input type="radio" name="aiWindow" data-field="aiWindow" value="' + k + '"' + (on ? ' checked' : '') + '><span class="ct">' + esc(k === 'day' ? tr('ai.window.day') : tr('ai.window.always')) + '</span></label>';
      }).join('');
      body = '<h3>' + esc(tr('ai.window.title')) + '</h3><div class="cards two">' + hours + '</div><p class="hint">' + esc(tr('ai.window.hint', { tz: M.timezoneOf(state.tz) })) + '</p>';
    } else {
      url = M.providerLink(a.choice, state.login, state.project.name);
      action = ' data-action="finish-provider"';
    }
    body += (url ? link(url, 'primary btn finish', tr('ai.' + key + '.button'), action, false, M.LIMITS.claudeUrl) : '<button type="button" class="primary finish" disabled>' + esc(tr('ai.' + key + '.button')) + '</button>')
      + '<p class="hint">' + esc(tr('ai.' + key + '.hint')) + '</p>'
      // T50e (#533): the click already opened the next tab; when the installation could not start, say what to do and offer to try again WITHOUT a second new tab (a button, not the link)
      + (state.problem ? '<section class="card retry" role="group"><p>' + esc(tr('ai.' + key + '.failed')) + '</p><button type="button" class="primary" data-action="retry-finish">' + esc(tr('ai.finish.retry')) + '</button></section>' : '');
    return '<h2>' + esc(tr('ai.' + key + '.title')) + '</h2><p class="lead">' + esc(tr('ai.' + key + '.lead')) + '</p>' + problem(state, tr) + '<div class="cards two">' + pick + '</div>' + body
      + nav(tr, { back: true });
  }

  function building(state, tr, cfg) {
    var pr = state.progress;
    var list = pr && pr.steps ? M.visibleSteps(pr.steps) : [];
    var failed = list.some(function (s) { return s.state === 'failed'; });
    var allDone = list.length > 0 && list.every(function (s) { return s.state === 'done'; });
    var steps = list.map(function (s) {
      var st = ['pending', 'running', 'done', 'failed'].indexOf(s.state) >= 0 ? s.state : 'pending';
      return '<li class="' + st + '"><span>' + esc(tr('building.step.' + s.id)) + '</span><b>' + esc(tr('building.state.' + st)) + '</b></li>';
    }).join('');
    // the backend sends the dashboard address from the start (it is only the address it WILL have): the link appears when every step is done
    var failure = failed ? '<section class="card failure" role="alert"><h3>' + esc(tr('building.failed.title')) + '</h3><p>' + esc(tr('building.failed.text')) + '</p>'
      + link(state.issueUrl || M.repoIssuesUrl(state.login, state.project.name), 'primary btn', tr('building.failed.help')) + '</section>' : '';
    return '<h2>' + esc(tr('building.title')) + '</h2><p class="lead">' + esc(tr('building.lead')) + '</p>' + problem(state, tr) + '<ul class="progress" role="status" aria-live="polite">' + steps + '</ul>' + failure
      + (allDone && pr.pulpitUrl ? link(pr.pulpitUrl, 'primary btn', tr('building.pulpit')) : '') + (state.issueUrl ? '<p>' + link(state.issueUrl, 'ghost btn', tr('building.issue')) + '</p>' : '');
  }

  var SCREEN = { intro: intro, project: project, build: build, look: look, ai: ai, building: building };

  /** @param {object} state see WizardModel.initialState @param {object} dict catalog of one language (locales/<lang>/wizard.json) @param {object} cfg config.json + `loginUrl` */
  function render(state, dict, cfg) {
    var tr = makeTr(dict);
    return stepper(state, tr) + '<section class="screen" id="screen-' + state.screen + '">' + SCREEN[state.screen](state, tr, cfg || {}) + '</section>';
  }

  /** Every catalog key the renderer may ask for (a test pins that each exists in all languages). */
  function usedKeys(src) {
    var keys = {};
    String(src).replace(/tr\('([A-Za-z0-9_.-]+)'/g, function (m, k) { keys[k] = 1; return m; });
    String(src).replace(/(?:label|hint): '([a-z]+\.[A-Za-z0-9_.-]+)'/g, function (m, k) { keys[k] = 1; return m; });
    return Object.keys(keys);
  }

  return { render: render, esc: esc, makeTr: makeTr, usedKeys: usedKeys, LANG_NAMES: LANG_NAMES };
});
