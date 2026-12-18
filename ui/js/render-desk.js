// ui/js/render-desk.js — the screens "Desk" and "Settings" and the strip "Waiting for you" (T28e, #471). Pure functions -> an HTML string, like render.js (which passes its helpers in `h`).
// No DOM, no network, no storage. Every value of status.json is escaped, a link is drawn only when it is plain https (h.link / h.safeUrl). The page changes nothing on GitHub:
// every action is a LINK to the place where the existing mechanism lives (the change page, the idea form, the control issue); copying a text is the only thing the page does.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TovarnaRenderDesk = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var MARK = { ok: '✅', fail: '❌', pending: '⏳', unknown: '⚠️' };
  var CHECKS = ['tests', 'review', 'look'];
  var PAUSE_LINE = '/tovarna pauza';

  function pulpit(status) { return status && status.pulpit && typeof status.pulpit === 'object' ? status.pulpit : null; }
  function approvals(status) { var p = pulpit(status); return p && Array.isArray(p.approvals) ? p.approvals.filter(function (a) { return a && typeof a.number === 'number'; }) : []; }
  /** The two proposals of a look; anything but exactly two valid links = no proposals (the screen stays hidden). */
  function looks(status, h) {
    var p = pulpit(status);
    var list = p && Array.isArray(p.looks) ? p.looks.filter(function (l) { return l && h.safeUrl(l.url); }) : [];
    return list.length === 2 ? list : [];
  }
  /** T20c (#483): open rule proposals of the factory (number + link + one sentence of the cause); a bad link or a missing sentence = not drawn. */
  function ruleItems(status, h, lang) {
    var p = pulpit(status);
    return p && Array.isArray(p.rules) ? p.rules.filter(function (r) { return r && typeof r.number === 'number' && h.safeUrl(r.url) && typeof (h.pick(r.text, lang).text) === 'string'; }) : [];
  }
  function waitingItems(status, h) { var w = status && status.waiting; return w && Array.isArray(w.items) ? w.items.filter(function (i) { return i && typeof i.number === 'number' && h.safeUrl(i.url); }) : []; }

  /** The strip "Waiting for you": always on top of the page, whatever screen is open. Only what really waits (approvals, answers, a look to pick). */
  function need(status, lang, h) {
    if (!status) return '';
    var T = function (k, v) { return h.esc(h.tr(lang, k, v)); };
    var items = approvals(status).map(function (a) { return '<li><a href="#desk">' + T('need.approve', { n: a.number }) + '</a></li>'; })
      .concat(waitingItems(status, h).map(function (i) { return '<li><a href="' + h.esc(h.safeUrl(i.url)) + '" target="_blank" rel="noopener noreferrer">' + T('need.answer', { n: i.number }) + '</a></li>'; }))
      .concat(ruleItems(status, h, lang).map(function (r) { return '<li><a href="' + h.esc(h.safeUrl(r.url)) + '" target="_blank" rel="noopener noreferrer">' + T('need.rule', { n: r.number }) + '</a> <span class="muted">' + h.esc(h.pick(r.text, lang).text) + '</span></li>'; }))
      .concat(looks(status, h).length ? ['<li><a href="#desk">' + T('need.look') + '</a></li>'] : []);
    return '<section id="need" class="need' + (items.length ? '' : ' calm') + '" aria-label="' + T('need.heading') + '"><strong class="need-h">' + (items.length ? '👤 ' : '🟢 ') + T('need.heading') + '</strong>' +
      (items.length ? '<ul>' + items.join('') + '</ul>' : '<p class="muted">' + T('need.empty') + '</p>') + '</section>';
  }

  function copyButton(lang, h, o) {
    var T = function (k) { return h.esc(h.tr(lang, k)); };
    return '<button type="button" class="button" data-copy="' + h.esc(o.from) + '" data-done="' + T(o.done) + '" data-empty="' + (o.empty ? T(o.empty) : '') + '" data-fail="' + T(o.fail || 'ask.copyFailed') + '">' + T(o.label) + '</button><p class="msg" role="status" data-copy-msg="' + h.esc(o.from) + '"></p>';
  }

  /** T52c (#588): the preview of a change (the page of the built app + its QR to scan with a phone). Older documents have no `previews`: nothing is drawn. */
  function previewOf(status, number) { var l = status && Array.isArray(status.previews) ? status.previews : []; return l.filter(function (p) { return p && p.number === number; })[0] || null; }
  function previewBox(pv, lang, h) {
    var url = pv && h.safeUrl(pv.url);
    return url ? '<div class="app preview">' + h.link(url, h.tr(lang, 'preview.open'), 'button') + h.qr(pv.qrSvg, 'preview.qrAlt', 'preview.scan', lang) + '</div>' : '';
  }

  function approval(a, lang, h, pv) {
    var T = function (k, v) { return h.esc(h.tr(lang, k, v)); };
    var checks = a.checks && typeof a.checks === 'object' ? a.checks : {};
    var rows = CHECKS.filter(function (k) { return k !== 'look' || checks.look; }).map(function (k) {
      var st = MARK[checks[k]] ? checks[k] : 'unknown';
      return '<li class="check check-' + st + '"><span aria-hidden="true">' + MARK[st] + '</span> ' + T('check.' + k) + ': <strong>' + T('check.' + st) + '</strong></li>';
    }).join('');
    var id = 'note-' + h.esc(a.number);
    var files = h.safeUrl(h.safeUrl(a.url) + '/files');
    return '<div class="card approval" id="approval-' + h.esc(a.number) + '"><h3>' + T('approve.heading', { n: a.number }) + '</h3><p>' + h.esc(h.pick(a.changes, lang).text || '') + '</p>' +
      '<h4>' + T('approve.checks') + '</h4><ul class="checks">' + rows + '</ul>' +
      (checks.tests === 'fail' ? '<p class="problem" role="alert">' + T('approve.checkFail') + '</p>' : '') +
      previewBox(pv, lang, h) + '<div class="app">' + h.link(a.url, h.tr(lang, 'approve.yes'), 'button big') + h.link(files, h.tr(lang, 'approve.files'), 'button alt') + '</div><p class="muted">' + T('approve.yesHow') + '</p>' +
      '<h4>' + T('approve.no') + '</h4><p class="muted">' + T('approve.noHow') + '</p>' +
      '<label class="field"><span>' + T('approve.noteLabel') + '</span><textarea id="' + id + '" rows="3" maxlength="500" autocomplete="off"></textarea></label>' +
      copyButton(lang, h, { from: id, label: 'approve.noteCopy', done: 'approve.noteCopied', empty: 'approve.noteEmpty' }) + '</div>';
  }

  function looksCard(list, lang, h) {
    var T = function (k) { return h.esc(h.tr(lang, k)); };
    return '<div class="card looks" id="looks"><h3>' + T('look.heading') + '</h3><p>' + T('look.lead') + '</p><div class="app">' +
      list.map(function (l, n) { return h.link(l.url, h.tr(lang, 'look.open', { n: n + 1 }), 'button'); }).join('') + '</div></div>';
  }

  /** Something went wrong: what happened + what to do (the same two lines as in the wizard), with the link to the issue and to Help. */
  function failure(f, lang, h) {
    var T = function (k) { return h.esc(h.tr(lang, k)); };
    if (!f || !h.safeUrl(f.url)) return '';
    return '<div class="card error" id="failure" role="alert"><h3>⚠️ ' + T('err.failure.heading') + '</h3><p>' + T('err.failure.what') + '</p><p><strong>' + T('err.failure.do') + '</strong></p><div class="app">' +
      h.link(f.url, h.tr(lang, 'err.failure.open'), 'button') + '<a class="button alt" href="#help">' + T('tab.help') + '</a></div></div>';
  }

  function desk(status, lang, h) {
    var T = function (k) { return h.esc(h.tr(lang, k)); };
    var head = '<section id="screen-desk" class="screen" data-screen="desk"><h2>' + T('desk.heading') + '</h2>';
    var p = pulpit(status);
    if (!p) return head + h.none(lang, null) + '</section>';
    var list = approvals(status);
    var out = head + '<p class="lead">' + T('desk.lead') + '</p>' + failure(p.failure, lang, h);
    out += list.length ? list.map(function (a) { return approval(a, lang, h, previewOf(status, a.number)); }).join('') : '<p class="empty">' + T('approve.none') + '</p>';
    if (looks(status, h).length) out += looksCard(looks(status, h), lang, h);
    out += '<div class="card idea" id="idea"><h3>' + T('idea.heading') + '</h3><p>' + T('idea.text') + '</p><div class="app">' + h.link(p.idea && p.idea.url, h.tr(lang, 'idea.open'), 'button big') + '</div></div>';
    var ask = p.ask && h.safeUrl(p.ask.url) ? p.ask : null;
    if (ask) {
      out += '<div class="card ask" id="ask"><h3>' + T('ask.heading') + '</h3><p>' + T('ask.text') + '</p><label class="field"><span class="muted">' + T('ask.summaryLabel') + '</span><textarea id="ask-summary" rows="4" readonly>' + h.esc(h.pick(ask.summary, lang).text || '') + '</textarea></label>' +
        copyButton(lang, h, { from: 'ask-summary', label: 'ask.copy', done: 'ask.copied' }) + '<div class="app">' + h.link(ask.url, h.tr(lang, 'ask.open'), 'button big') + '</div></div>';
    }
    return out + '</section>';
  }

  function card(lang, h, id, body) {
    var T = function (k) { return h.esc(h.tr(lang, k)); };
    return '<div class="card" id="set-' + id + '"><h3>' + T('set.' + id + '.heading') + '</h3><p>' + T('set.' + id + '.text') + '</p>' + body + '</div>';
  }

  function settings(status, lang, h) {
    var T = function (k) { return h.esc(h.tr(lang, k)); };
    var head = '<section id="screen-settings" class="screen" data-screen="settings"><h2>' + T('settings.heading') + '</h2>';
    var p = pulpit(status);
    if (!p) return head + h.none(lang, null) + '</section>';
    var s = p.settings || {};
    var open = function (id, url) { return '<div class="app">' + h.link(url, h.tr(lang, 'set.' + id + '.open'), 'button') + '</div>'; };
    var local = function (id, hash) { return '<div class="app"><a class="button" href="#' + hash + '">' + T('set.' + id + '.open') + '</a></div>'; };
    var pause = s.pause && h.safeUrl(s.pause.url)
      ? '<label class="field"><span class="muted">' + T('set.pause.heading') + '</span><input id="pause-line" type="text" readonly value="' + h.esc(PAUSE_LINE) + '"></label>' + copyButton(lang, h, { from: 'pause-line', label: 'set.pause.copy', done: 'set.pause.copied' }) + open('pause', s.pause.url)
      : '<p class="muted">' + T('set.pause.none') + '</p>';
    return head + '<p class="lead">' + T('settings.lead') + '</p>' +
      card(lang, h, 'code', local('code', 'secret')) + card(lang, h, 'codex', open('codex', s.codex && s.codex.url)) + card(lang, h, 'cap', local('cap', 'now')) +
      card(lang, h, 'people', open('people', s.people && s.people.url)) + card(lang, h, 'pause', pause) + '</section>';
  }

  return { need: need, desk: desk, settings: settings, PAUSE_LINE: PAUSE_LINE };
});
