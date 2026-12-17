// wizard/js/model.js — pure logic of the install wizard (T28c, #467): screens, the map "screen -> field of the install form", validation, the answers sent to the backend.
// No DOM, no network, no storage: the same file runs in the browser (window.WizardModel) and in the tests (CommonJS).
// Every answer of the wizard is a field of the issue form (core/setup/answers.mjs `QUESTIONS`, FORM_KEYS of issue-form.mjs); a test pins the map in both directions.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WizardModel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SCREENS = ['intro', 'project', 'build', 'look', 'ai', 'building'];
  var LANGS = ['en', 'cs', 'de'];
  var KINDS = ['web', 'app', 'tool'];
  var RECOMMENDED_KIND = 'web';
  var LOOKS = ['colors', 'link', 'images', 'suggest'];
  var AIS = ['claude', 'chatgpt'];
  /** T43: this many failed checks of the repository in a row = a visible message with "Try again" (nothing is swallowed silently). */
  var LOOKUP_FAIL_LIMIT = 3;
  /** T43: where the person lets the Claude app on GitHub reach ONE repository (otherwise a private or brand new repository is not offered in Claude). */
  var CLAUDE_APP_INSTALL_URL = 'https://github.com/apps/claude/installations/new';
  var LIMITS = { detail: 300, name: 40, text: 300, repo: 100, url: 300, token: 400 };

  /** Field of the issue form -> where the wizard gets it: a screen (the person answers) or `default` (a beginner default, never asked). Mirrors FORM_KEYS. */
  var FIELD_MAP = {
    projectLanguage: { screen: 'intro' },
    approvers: { default: '' },
    sessions: { screen: 'ai' },
    run: { default: 'actions' },
    deploy: { default: 'none' },
    notify: { default: 'none' },
    format: { default: undefined },
    build: { default: 'none' },
    trialIssue: { default: 'ano' },
    chat: { default: 'ne' },
    language: { default: undefined },
    collaborators: { default: 'ne' },
    design: { screen: 'look' },
    designDetail: { screen: 'look' },
  };
  /** What the wizard asks that is NOT its own field of the form: the repository name (the path of the backend) and the idea (name, card, description, first success) - the idea travels INSIDE the form field `advisor` (see `advisorBlock`). */
  var EXTRA_FIELDS = { repo: 'project', name: 'build', kind: 'build', description: 'build', firstWin: 'build' };
  /** The form field that carries the idea: the result block of the advisor (`tovarna-profile/1`), pasted by the person or written from the build screen. The installation reads it with the existing parser. */
  var ADVISOR_FIELD = 'advisor';
  var BLOCK_MARKER = '<!-- tovarna-profile v1 -->';
  var RESULT_SCHEMA = 'tovarna-profile/1';
  var APP_NAME_MAX = 40;
  var TEXT_MAX = 300;
  /** Card -> profile of the catalog. The params below are the ones the rules of select.mjs turn back into the same profile (a test pins it): web -> R5, app -> R3, tool -> R8. */
  var PROFILE_BY_KIND = { web: 'web-pwa', app: 'expo', tool: 'python-data' };
  var SESSIONS = { claude: 'claude-routines', chatgpt: 'codex' };

  function trim(v) { return String(v == null ? '' : v).trim(); }
  function hasControl(s) { return /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/.test(s); }

  /** https link without credentials, one token, within the limit; '' when it is not one (same rule as safeUrl of core/design/brief.mjs, plus https only). */
  function safeUrl(text) {
    var v = trim(text);
    if (!v || v.length > LIMITS.url || /\s/.test(v) || hasControl(v)) return '';
    try {
      var u = new URL(v);
      return u.protocol === 'https:' && !u.username && !u.password && u.hostname.indexOf('.') > 0 ? u.href : '';
    } catch (e) { return ''; }
  }

  /** Repository name as GitHub accepts it: letters, digits, `.`, `_`, `-`; a suggestion from a free name. */
  function slug(text) {
    var s = trim(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').replace(/-{2,}/g, '-');
    return s.slice(0, LIMITS.repo);
  }
  function repoProblem(name) {
    var v = trim(name);
    if (!v) return 'empty';
    if (v.length > LIMITS.repo || !/^[A-Za-z0-9_.-]+$/.test(v) || /^\.+$/.test(v) || /\.git$/i.test(v)) return 'shape';
    return '';
  }

  /** The repository is checked, the app is installed AND limited to selected repositories (`scope` of the lookup). Anything else (also an unknown scope) does not let the person go on. */
  function projectReady(look) { return !!(look && look.exists && look.appInstalled && look.scope === 'selected'); }
  /** The app sees ALL repositories of the person: the wizard asks them to narrow it down to the one project. */
  function scopeTooWide(look) { return !!(look && look.appInstalled && look.scope === 'all'); }
  /** Settings of the installation on GitHub (a personal account; the id is a number from the lookup), '' when there is no valid id. */
  function installSettingsUrl(id) { return Number.isInteger(id) && id > 0 ? 'https://github.com/settings/installations/' + id : ''; }
  /** A fixed, harmless reason for the message "I cannot verify your repository (…)": the code of the backend, or the HTTP status, or `network`. Never a value of the request. */
  function checkReason(err) {
    var code = err && typeof err.code === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(err.code) ? err.code : '';
    if (code) return code;
    return err && Number.isInteger(err.status) && err.status > 0 ? 'HTTP ' + err.status : 'network';
  }
  /** Fresh state of the check of the repository (the name changed, "Try again", the check succeeded). */
  function freshCheck() { return { failures: 0, reason: '', expired: false }; }

  /** Validation of one field of the look screen: returns an error code (`empty`, `shape`, `long`) or ''. Same verdicts as designDetailProblem of core for the matching design choice. */
  function lookProblem(look) {
    var mode = look && look.mode;
    if (LOOKS.indexOf(mode) < 0) return 'empty';
    if (mode === 'colors') return /^#[0-9a-fA-F]{6}$/.test(trim(look.primary)) ? '' : (trim(look.primary) ? 'shape' : 'empty');
    if (mode === 'link') return !trim(look.link) ? 'empty' : safeUrl(look.link) ? '' : 'shape';
    if (mode === 'images') return trim(look.note).length > LIMITS.detail ? 'long' : hasControl(look.note || '') ? 'shape' : '';
    return '';
  }

  /** The pair (design, designDetail) of the form for the look screen. */
  function designAnswer(look) {
    if (look.mode === 'colors') return { design: 'brand', designDetail: 'primary=' + trim(look.primary).toLowerCase() };
    if (look.mode === 'link') return { design: 'link', designDetail: safeUrl(look.link) };
    if (look.mode === 'images') return { design: 'screenshots', designDetail: trim(look.note).replace(/\s+/g, ' ') };
    return { design: 'none', designDetail: '' };
  }

  function buildProblem(b) {
    var out = {};
    if (!trim(b.name)) out.name = 'empty';
    else if (trim(b.name).length > LIMITS.name) out.name = 'long';
    if (KINDS.indexOf(b.kind) < 0) out.kind = 'empty';
    if (trim(b.description).length > LIMITS.text) out.description = 'long';
    if (trim(b.firstWin).length > LIMITS.text) out.firstWin = 'long';
    return out;
  }

  /** The secret of the Claude branch: the address of the routine (https link) and the starting code. Errors by field. */
  function secretProblem(s) {
    var out = {};
    if (!trim(s.routineUrl)) out.routineUrl = 'empty'; else if (!safeUrl(s.routineUrl)) out.routineUrl = 'shape';
    var tk = trim(s.token);
    if (!tk) out.token = 'empty'; else if (/\s/.test(tk) || tk.length < 16 || tk.length > LIMITS.token) out.token = 'shape';
    return out;
  }

  /** The answers object of `POST /api/projects`: ONLY fields of the issue form (the backend refuses any other key), the idea inside `advisor`. */
  function buildAnswers(state) {
    var d = designAnswer(state.look);
    var a = { projectLanguage: state.lang, sessions: SESSIONS[state.ai.choice] || SESSIONS.claude };
    Object.keys(FIELD_MAP).forEach(function (k) { if (FIELD_MAP[k].default !== undefined && !(k in a)) a[k] = FIELD_MAP[k].default; });
    a.design = d.design;
    if (d.designDetail) a.designDetail = d.designDetail;
    var block = advisorBlock(state);
    if (block) a[ADVISOR_FIELD] = block; // the idea; the submit step lets the existing parser read it again before anything is sent
    return a;
  }
  /** A name the parser of the advisor accepts (letters, digits, space, hyphen; max 40): other characters become spaces. '' when nothing is left. */
  function appNameOf(text) {
    var n = trim(text).normalize('NFC').replace(/[^\p{L}\p{N} -]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ -]+|[ -]+$/g, '');
    return Array.from(n).slice(0, APP_NAME_MAX).join('').replace(/[ -]+$/, '');
  }
  /** One line of display text for the block: no control characters (a line break is a control character for the parser), shortened to the limit. */
  function lineOf(text) { return Array.from(trim(text).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, TEXT_MAX).join('').trim(); }

  /** Params the rules turn into the profile of the card (the person was not asked these; the profile is simple on purpose and the factory re-checks it). */
  function paramsOfKind(kind) {
    var base = { audience: 'me', devices: ['computer'], distribution: 'link', data: 'none', offline: 'no', visibility: 'public', has: { mac: false, appleDev: false, googlePlay: false }, budget: '0', native: [], unknown: 0, kind: 'app', experience: 'none', sameUi: false };
    if (kind === 'app') return Object.assign(base, { devices: ['iphone', 'android'], distribution: 'store' });
    if (kind === 'tool') return Object.assign(base, { kind: 'tool' });
    return base;
  }

  /**
   * The idea of the person (name, card, description, first success) as the result block of the advisor: the ONE form field that carries it (the installation turns `firstWin` into the first task).
   * With a block pasted from an advisor (`state.advisorResult`, read by the existing parser) its profile and params are kept as long as the card was not changed afterwards; the texts are always the CURRENT fields.
   */
  function advisorBlock(state) {
    var b = state.build;
    var name = appNameOf(b.name);
    if (!name) return '';
    var r = state.advisorResult;
    var kept = r && r.params && prefillFromAdvisor(r).kind === b.kind;
    var out = { schema: RESULT_SCHEMA, profile: kept ? r.profile : PROFILE_BY_KIND[b.kind] || PROFILE_BY_KIND[RECOMMENDED_KIND], params: kept ? r.params : paramsOfKind(b.kind), appName: name };
    if (lineOf(b.firstWin)) out.firstWin = lineOf(b.firstWin);
    if (lineOf(b.description)) out.why = lineOf(b.description);
    return BLOCK_MARKER + '\n```json\n' + JSON.stringify(out, null, 2) + '\n```\n';
  }

  /** The issues of the project on GitHub: where the failed installation is explained and where the person asks for help. */
  function repoIssuesUrl(login, name) { return 'https://github.com/' + encodeURIComponent(login || '') + '/' + encodeURIComponent(name || '') + '/issues'; }

  /** Link to the first GitHub screen: create the repository from the template (one click on their side). */
  function createRepoUrl(cfg, login, name) {
    var q = ['template_owner=' + encodeURIComponent(cfg.templateOwner), 'template_name=' + encodeURIComponent(cfg.templateName), 'owner=' + encodeURIComponent(login), 'name=' + encodeURIComponent(name), 'visibility=public'];
    return 'https://github.com/new?' + q.join('&');
  }

  /** Values of a profile of the advisor (a result of the EXISTING parser) -> fields of the build screen. `kind` of the advisor (app|tool|dashboard) -> a card. */
  function prefillFromAdvisor(result) {
    var kind = result.params && result.params.kind;
    return {
      name: result.appName || '',
      kind: kind === 'tool' ? 'tool' : kind === 'dashboard' ? 'web' : (result.profile && /^web/.test(result.profile) ? 'web' : 'app'),
      description: result.why || '',
      firstWin: result.firstWin || '',
    };
  }

  function initialState(lang) {
    return {
      lang: LANGS.indexOf(lang) >= 0 ? lang : 'en', screen: 'intro', login: null, problem: null,
      project: { name: '', lookup: null, waiting: false, failures: 0, reason: '', expired: false },
      build: { name: '', kind: RECOMMENDED_KIND, description: '', firstWin: '' }, advisorText: '', advisorResult: null, advisorError: null, advisorOk: false,
      look: { mode: 'suggest', primary: '#6b9080', link: '', note: '' },
      ai: { choice: 'claude', routineUrl: '', token: '' },
      errors: {}, progress: null,
    };
  }

  /** The screen a person may enter given the answers so far (no skipping over an unfinished step). */
  function canEnter(state, screen) {
    var i = SCREENS.indexOf(screen);
    if (i <= 1) return true;
    if (!state.login || !projectReady(state.project.lookup)) return false;
    if (i >= 3 && Object.keys(buildProblem(state.build)).length) return false;
    if (i >= 4 && lookProblem(state.look)) return false;
    return true;
  }

  return {
    SCREENS: SCREENS, LANGS: LANGS, KINDS: KINDS, RECOMMENDED_KIND: RECOMMENDED_KIND, LOOKS: LOOKS, AIS: AIS, LIMITS: LIMITS, LOOKUP_FAIL_LIMIT: LOOKUP_FAIL_LIMIT, CLAUDE_APP_INSTALL_URL: CLAUDE_APP_INSTALL_URL, FIELD_MAP: FIELD_MAP, EXTRA_FIELDS: EXTRA_FIELDS, ADVISOR_FIELD: ADVISOR_FIELD, SESSIONS: SESSIONS,
    safeUrl: safeUrl, projectReady: projectReady, scopeTooWide: scopeTooWide, installSettingsUrl: installSettingsUrl, checkReason: checkReason, freshCheck: freshCheck, slug: slug, repoProblem: repoProblem, lookProblem: lookProblem, designAnswer: designAnswer, buildProblem: buildProblem, secretProblem: secretProblem,
    buildAnswers: buildAnswers, advisorBlock: advisorBlock, appNameOf: appNameOf, PROFILE_BY_KIND: PROFILE_BY_KIND, createRepoUrl: createRepoUrl, repoIssuesUrl: repoIssuesUrl, prefillFromAdvisor: prefillFromAdvisor, initialState: initialState, canEnter: canEnter,
  };
});
