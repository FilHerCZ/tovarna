// T28c (#467): the page — catalogs en/cs/de in parity, every text key exists, the starting code is a password field and goes nowhere, the static files obey the CSP, palette without purple.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGES } from '#core/i18n/index.mjs';
import { wiz, mutant, json, source, WIZ } from './helpers.mjs';
import { siteFiles, backendOrigin, stageWizard, routinePrompt } from '../stage.mjs';
import { run } from '../../../bin/tovarna.mjs';
import { runInit } from '#core/init/init.mjs';
import { tmp } from '#core/doctor/__tests__/helpers.mjs';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';

const M = wiz('model');
const R = wiz('render');
const cat = Object.fromEntries(LANGUAGES.map((l) => [l, json(`locales/${l}/wizard.json`)]));
const cfg = json('wizard/config.json');
const placeholders = (s) => [...s.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]).sort().join(',');
const signed = (o = {}) => ({ ...M.initialState('en'), login: 'jana', project: { name: 'muj-obchod', lookup: { exists: true, fromTemplate: true, appInstalled: true, scope: 'selected', installUrl: 'https://github.com/apps/x/installations/new' }, waiting: false }, ...o });
const html = (state, lang = 'en') => R.render(state, cat[lang], { ...cfg, loginUrl: '/api/login' });

describe('catalogs', () => {
  test('en, cs and de have the same keys and the same {placeholders}; no empty text', () => {
    const keys = Object.keys(cat.en).sort();
    for (const l of LANGUAGES) {
      assert.deepEqual(Object.keys(cat[l]).sort(), keys, l);
      for (const k of keys) { assert.ok(cat[l][k].trim(), `${l}.${k} empty`); assert.equal(placeholders(cat[l][k]), placeholders(cat.en[k]), `${l}.${k}`); }
    }
  });
  test('the English catalog has no Czech letters (the cs one is the only place for them)', () => {
    for (const [k, v] of Object.entries(cat.en)) assert.doesNotMatch(v, /[ěščřžýáíéůúťďňĚŠČŘŽÝÁÍÉŮÚŤĎŇ]/, k);
  });
  test('every key the code asks for exists, and no key is left unused', () => {
    const asked = new Set(R.usedKeys(source('js/render.js') + source('js/app.js')).filter((k) => !k.endsWith('.'))); // `k.` = a prefix completed below
    for (const lit of (source('js/render.js') + source('js/app.js')).matchAll(/'([a-z]+(?:\.[A-Za-z0-9-]+)+)'|dict\.([a-z]+)\b/g)) { const k = lit[1] ?? lit[2]; if (k in cat.en) asked.add(k); } // any quoted catalog key / dict.<key> (other literals are not keys)
    for (const id of M.SCREENS) asked.add(`step.${id}`);
    for (const k of M.KINDS) { asked.add(`build.kind.${k}.title`); asked.add(`build.kind.${k}.text`); }
    for (const m of M.LOOKS) { asked.add(`look.${m}.title`); asked.add(`look.${m}.text`); }
    for (const a of M.AIS) { asked.add(`ai.${a}.title`); asked.add(`ai.${a}.text`); }
    for (const c of ['empty', 'shape', 'long']) asked.add(`err.field.${c}`);
    for (const s of wiz('api').STEP_IDS) asked.add(`building.step.${s}`);
    for (const s of ['pending', 'running', 'done', 'failed']) asked.add(`building.state.${s}`);
    for (const k of asked) assert.ok(k in cat.en, `missing key ${k}`);
    const unused = Object.keys(cat.en).filter((k) => !asked.has(k));
    assert.deepEqual(unused, [], 'unused keys');
  });
});

describe('screens', () => {
  test('every screen renders in every language without a missing text (a key shown instead of a text)', () => {
    const states = { intro: signed({ screen: 'intro' }), project: signed({ screen: 'project' }), build: signed({ screen: 'build' }), look: signed({ screen: 'look', look: { mode: 'colors', primary: '#6b9080', link: '', note: '' } }), ai: signed({ screen: 'ai' }), building: signed({ screen: 'building', progress: { steps: wiz('api').STEP_IDS.map((id) => ({ id, state: 'running' })), pulpitUrl: 'https://x.github.io/a/' } }) };
    for (const l of LANGUAGES) for (const [id, st] of Object.entries(states)) {
      const out = html({ ...st, lang: l }, l);
      assert.match(out, new RegExp(`id="screen-${id}"`));
      assert.doesNotMatch(out, />[a-z]+\.[a-zA-Z0-9.-]+</, `${l}/${id}: a key is shown instead of a text`);
    }
  });
  test('unsigned: only the sign-in button; signed in: the login, the name field, and the two GitHub steps', () => {
    const out = html({ ...signed({ screen: 'project' }), login: null });
    assert.match(out, /data-action="login" href="\/api\/login"/);
    assert.doesNotMatch(out, /data-field="repoName"/);
    const ok = html(signed({ screen: 'project' }));
    assert.match(ok, /jana/); assert.match(ok, /github\.com\/new\?template_owner=moodal-sro&amp;template_name=tovarna-start&amp;owner=jana&amp;name=muj-obchod&amp;visibility=public/);
    assert.match(ok, /<h3>2\./);
  });
  test('"Continue" on the project screen waits until the repository exists and the app is installed', () => {
    assert.match(html(signed({ screen: 'project', project: { name: 'a', lookup: { exists: true, appInstalled: false, installUrl: 'https://github.com/apps/x' }, waiting: true } })), /data-action="next" disabled/);
    assert.doesNotMatch(html(signed({ screen: 'project' })), /data-action="next" disabled/);
  });
  const proj = (look, extra = {}) => signed({ screen: 'project', project: { ...M.initialState('en').project, name: 'muj-obchod', lookup: look, waiting: false, ...extra } });
  const INVISIBLE = { exists: false, fromTemplate: false, appInstalled: false, installUrl: 'https://api.example.test/api/install?target=1', scope: null, installationId: null, private: false };
  test('T43: step 2 appears right after "Create the repository" (waiting) even when the app cannot see the repository; it names the repository to pick and links to the install page', () => {
    const before = html(proj(INVISIBLE));
    assert.doesNotMatch(before, /<h3>2\./, 'before the click there is no step 2');
    for (const l of LANGUAGES) {
      const out = html({ ...proj(INVISIBLE, { waiting: true }), lang: l }, l);
      assert.match(out, /<h3>2\./); assert.match(out, /data-action="open-install"/); assert.match(out, /Only select repositories/);
      assert.match(out, /muj-obchod/); assert.match(out, /data-action="next" disabled/);
      assert.doesNotMatch(out, />[a-z]+\.[a-zA-Z0-9.-]+</, l);
    }
    assert.doesNotMatch(/<a [^>]*data-action="open-install"[^>]*>/.exec(html(proj(INVISIBLE, { waiting: true })))[0], /target="_blank"/, 'same tab, like before');
  });
  test('T43: a visible repository keeps today\'s step 2 (the repository is preselected, no "pick" text)', () => {
    const out = html(proj({ exists: true, fromTemplate: true, appInstalled: false, installUrl: 'https://api.example.test/api/install?target=1&repo=2', scope: null, installationId: null, private: false }));
    assert.match(out, /data-action="open-install"/); assert.doesNotMatch(out, /Only select repositories/);
  });
  test('T43: an app that sees ALL repositories blocks "Next" and shows the card with the link to the installation settings (number only)', () => {
    for (const l of LANGUAGES) {
      const out = html({ ...proj({ exists: true, fromTemplate: true, appInstalled: true, scope: 'all', installationId: 77, installUrl: null, private: false }), lang: l }, l);
      assert.match(out, /data-action="next" disabled/); assert.match(out, /class="card failure" role="alert"/);
      assert.match(out, /href="https:\/\/github\.com\/settings\/installations\/77"/); assert.match(out, /muj-obchod/);
      assert.doesNotMatch(out, /class="ok">✓/);
    }
    assert.doesNotMatch(html(proj({ exists: true, appInstalled: true, scope: 'all', installationId: '77; x' })), /settings\/installations/, 'no link from a non-number');
    assert.doesNotMatch(html(proj({ exists: true, fromTemplate: true, appInstalled: true, scope: 'selected', installationId: 77 })), /data-action="next" disabled/);
  });
  test('T43: three failed checks in a row = a visible message with the reason and "Try again"; fewer = nothing yet; an expired sign-in = a link to sign in again, the name stays', () => {
    const none = html(proj(null, { failures: 2, reason: 'network' }));
    assert.doesNotMatch(none, /retry-lookup/);
    for (const l of LANGUAGES) {
      const out = html({ ...proj(null, { failures: 3, reason: 'HTTP 502' }), lang: l }, l);
      assert.match(out, /data-action="retry-lookup"/); assert.match(out, /HTTP 502/); assert.match(out, /role="alert"/);
      const exp = html({ ...proj(null, { expired: true }), lang: l }, l);
      assert.match(exp, /data-action="login" href="\/api\/login"/); assert.match(exp, /value="muj-obchod"/); assert.doesNotMatch(exp, /retry-lookup/);
    }
    assert.doesNotMatch(html(proj(null, { failures: 3, reason: '<img src=x onerror=1>' })), /<img/);
  });
  test('T43: a private repository gets the (non-blocking) warning about the app preview and the dashboard; a public one does not', () => {
    const priv = html(proj({ exists: true, fromTemplate: true, appInstalled: true, scope: 'selected', private: true }));
    assert.match(priv, /role="note"/); assert.match(priv, /free GitHub/); assert.doesNotMatch(priv, /data-action="next" disabled/);
    assert.doesNotMatch(html(proj({ exists: true, fromTemplate: true, appInstalled: true, scope: 'selected', private: false })), /free GitHub/);
  });
  test('T43: the glue never swallows a failed check, checks at once on focus / visibility, and the install card survives the return from GitHub', () => {
    const app = source('js/app.js');
    const poll = /function pollLookup\(\) \{[\s\S]*?\n  \}\n/.exec(app)[0];
    assert.doesNotMatch(poll, /retried by the next tick|\/\* [^*]*\*\/ \}\);/, 'no empty handler');
    assert.match(poll, /status === 401/); assert.match(poll, /LOOKUP_FAIL_LIMIT/); assert.match(poll, /checkReason/);
    assert.match(app, /addEventListener\('focus', kickLookup\)/); assert.match(app, /visibilitychange/);
    assert.match(app, /'retry-lookup'/);
    assert.match(/function saveDraft\(\) \{[\s\S]*?\n  \}/.exec(app)[0], /waiting: state\.project\.waiting/);
    assert.match(app, /d\.waiting === true/);
    assert.match(app, /setTimeout\(paint, 0\)/, 'the click on the GitHub link finishes before the markup under it is replaced');
  });
  test('T43: the AI step tells the person to let Claude reach the repository, with the link of the Claude app on GitHub (Claude path only)', () => {
    for (const l of LANGUAGES) {
      const out = html({ ...signed({ screen: 'ai' }), lang: l }, l);
      assert.match(out, /href="https:\/\/github\.com\/apps\/claude\/installations\/new"/); assert.match(out, new RegExp(cat[l]['ai.claude.access'].slice(0, 20)));
    }
    assert.doesNotMatch(html(signed({ screen: 'ai', ai: { choice: 'chatgpt', routineUrl: '', token: '' } })), /apps\/claude\/installations/);
  });
  test('T43: the template READMEs no longer say a private repository is fine', () => {
    for (const l of LANGUAGES) {
      const md = readFileSync(join(WIZ, '..', 'templates/template-repo', `README.${l}.md`), 'utf8');
      assert.doesNotMatch(md, /private is fine|soukromé je v pořádku|privat ist in Ordnung/);
      assert.match(md, /GitHub/);
    }
    assert.match(readFileSync(join(WIZ, '..', 'templates/template-repo/README.en.md'), 'utf8'), /no app preview and no dashboard/);
  });
  test('the recommended card is the web; the ChatGPT branch shows "coming soon" and cannot be submitted', () => {
    const b = html(signed({ screen: 'build' }));
    assert.match(b, /value="web" checked/);
    assert.match(b, /Recommended/);
    const g = html(signed({ screen: 'ai', ai: { choice: 'chatgpt', routineUrl: '', token: '' } }));
    assert.match(g, /Coming soon/); assert.match(g, /tree\/chatgpt/); assert.doesNotMatch(g, /data-action="submit"/);
  });
  test('values from the state are escaped; a link that is not plain https is not rendered as a link', () => {
    const evil = '"><img src=x onerror=alert(1)>';
    const out = html(signed({ screen: 'build', build: { name: evil, kind: 'web', description: evil, firstWin: evil } }));
    assert.doesNotMatch(out, /<img/);
    const link = html(signed({ screen: 'building', progress: { steps: [], pulpitUrl: 'javascript:alert(1)' } }));
    assert.doesNotMatch(link, /javascript:/);
  });
  test('the preview takes the color from a valid hex only (set by script, never as an inline style)', () => {
    assert.match(html(signed({ screen: 'look', look: { mode: 'colors', primary: '#6b9080', link: '', note: '' } })), /data-preview-color="#6b9080"/);
    assert.match(html(signed({ screen: 'look', look: { mode: 'colors', primary: 'red;x', link: '', note: '' } })), /data-preview-color=""/);
    for (const f of ['js/render.js']) assert.doesNotMatch(source(f), /style="/);
  });
  test('a field error is shown at the field with role=alert and aria-invalid', () => {
    const out = html(signed({ screen: 'look', look: { mode: 'link', link: '', note: '', primary: '' }, errors: { link: 'empty' } }));
    assert.match(out, /id="f-link"[^>]*aria-invalid="true"/);
    assert.match(out, /id="err-link" role="alert">Fill this in\./);
  });
  test('every field has a label and the groups of cards are real radio buttons (keyboard, screen reader)', () => {
    for (const id of M.SCREENS.filter((s) => s !== 'building')) {
      const out = html(signed({ screen: id }));
      for (const m of out.matchAll(/<(?:input|textarea|select) id="(f-[A-Za-z]+)"/g)) assert.match(out, new RegExp(`<label for="${m[1]}"`), `${id}: ${m[1]}`);
    }
    assert.match(html(signed({ screen: 'look' })), /type="radio" name="look"/);
  });
});

describe('the starting code of the routine', () => {
  const ai = () => html(signed({ screen: 'ai' }));
  test('the field is type=password, autocomplete=off, has no value and is never in the state, a link, a storage or a log', () => {
    const tag = /<input id="f-token"[^>]*>/.exec(ai())[0];
    assert.match(tag, /type="password"/); assert.match(tag, /autocomplete="off"/); assert.doesNotMatch(tag, /value=/);
    const app = source('js/app.js');
    assert.doesNotMatch(app, /console\.(log|info|warn|error|debug)/);
    assert.doesNotMatch(app, /state\.ai\.token\s*=/, 'the code is never copied into the state');
    assert.match(app, /field\.value = ''/, 'the field is cleared on submit');
    for (const f of ['js/app.js', 'js/api.js', 'js/render.js', 'js/model.js', 'js/advisor.js']) assert.doesNotMatch(source(f), /location\.(href|search)\s*=|document\.cookie/, f);
    const draft = /function saveDraft\(\) \{[\s\S]*?\n  \}/.exec(app)[0];
    assert.doesNotMatch(draft, /token|advisor/i, 'the draft in sessionStorage holds neither the code nor the advisor block');
  });
  test('mutation: a text field instead of a password field fails the check above', () => {
    const bad = mutant('render', `(o.type === 'password' ? ' autocomplete="off" autocapitalize="off" spellcheck="false"' : ' autocomplete="off"')`, `' autocomplete="on"'`, { model: M });
    const out = bad.render(signed({ screen: 'ai' }), cat.en, cfg);
    assert.doesNotMatch(/<input id="f-token"[^>]*>/.exec(out)[0], /autocomplete="off"/);
  });
  test('mutation: a value written into the field is noticed', () => {
    const bad = mutant('render', `(o.type === 'password' ? '' : ' value="' + esc(o.value) + '"')`, `' value="' + esc(o.value) + '"'`, { model: M });
    const out = bad.render(signed({ screen: 'ai', ai: { choice: 'claude', routineUrl: '', token: 'sk-ant-secret' } }), cat.en, cfg);
    assert.match(/<input id="f-token"[^>]*>/.exec(out)[0], /value=/);
  });
});

describe('static files', () => {
  const html0 = source('index.html');
  test('CSP: self only, no inline script or style, no third-party address anywhere in the page files', () => {
    const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html0)[1];
    assert.match(csp, /^default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self';/);
    assert.doesNotMatch(csp, /unsafe-|\*/);
    assert.doesNotMatch(html0, /<script(?![^>]*\ssrc=)[^>]*>|\son[a-z]+=|style=/i);
    for (const f of ['index.html', 'app.css', ...readdirSync(join(WIZ, 'js')).map((n) => `js/${n}`)]) assert.doesNotMatch(source(f).replace(/https:\/\/(www\.w3\.org)/g, ''), /(?:src|href)=["']https?:\/\/|url\(\s*["']?https?:|@import\s+url\(\s*["']?https?:|\bimport\s*\(\s*["']https?:/i, f);
    assert.match(html0, /<html lang="en">/); assert.match(html0, /name="viewport"/);
  });
  test('palette: the sage and the cream of the factory, nothing purple', () => {
    const css = source('app.css');
    assert.match(css, /#6b9080/i); assert.match(css, /#f6f4e8/i);
    for (const m of css.matchAll(/#([0-9a-f]{6})\b/gi)) {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
      const purple = b > r && b > g && r > g + 15 && b - g > 40; // blue and red both well above green
      assert.equal(purple, false, `#${m[1]} looks purple`);
    }
  });
  test('contrast: the text colors on their backgrounds reach 4.5:1', () => {
    const lum = (hex) => { const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const pairs = [['1f2a25', 'f6f4e8'], ['4a5750', 'f6f4e8'], ['4a5750', 'ffffff'], ['ffffff', '3f5f51'], ['3f5f51', 'ffffff'], ['3f5f51', 'eef3ee'], ['a3262a', 'f6f4e8'], ['2f6b3f', 'f6f4e8'], ['3f5f51', 'e4ece6']];
    for (const [fg, bg] of pairs) assert.ok(ratio(fg, bg) >= 4.5, `${fg} on ${bg}: ${ratio(fg, bg).toFixed(2)}`);
  });
  test('the site: page, catalogs, briefs and the three files of the EXISTING parser; the backend origin goes into connect-src; a path or http origin is refused', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wiz-'));
    const names = stageWizard(dir);
    for (const f of ['index.html', 'app.css', 'config.json', 'js/app.js', 'js/model.js', 'js/render.js', 'js/api.js', 'js/advisor.js', ...LANGUAGES.map((l) => `locales/${l}/wizard.json`), ...LANGUAGES.map((l) => `advisor/prompt.${l}.md`), 'vendor/profiles/advisor-result.mjs', 'vendor/profiles/catalog.mjs', 'vendor/profiles/select.mjs']) assert.ok(names.includes(f) && existsSync(join(dir, f)), f);
    assert.ok(!names.includes('package.json'));
    assert.equal(readFileSync(join(dir, 'vendor/profiles/advisor-result.mjs'), 'utf8'), readFileSync(join(WIZ, '..', 'core/profiles/advisor-result.mjs'), 'utf8'), 'the parser is copied unchanged');
    assert.equal(backendOrigin(''), ''); assert.equal(backendOrigin('https://api.example.com'), 'https://api.example.com');
    for (const bad of ['http://api.example.com', 'https://api.example.com/x', 'https://u:p@api.example.com', 'https://api.example.com?x=1']) assert.throws(() => backendOrigin(bad), bad);
    assert.ok(siteFiles().length >= 17);
  });
  test('step 2 of the Claude path copies the prompt of the ONE routine: the staged file is the very text `tovarna routines` writes for a beginner project, in every language', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wiz-'));
    assert.ok(stageWizard(dir).includes('routine/prompt.en.md'));
    for (const lang of LANGUAGES) {
      const staged = readFileSync(join(dir, `routine/prompt.${lang}.md`), 'utf8');
      const project = tmp();
      assert.equal(runInit({ dir: project, repo: 'acme/demo', tovarnaDir: join(WIZ, '..'), sessions: 'claude-routines', language: lang }).code, 0);
      assert.equal((await run(['routines', '--dir', project])).code, 0);
      const setup = readFileSync(join(project, '.tovarna/routines-setup.md'), 'utf8');
      assert.ok(setup.includes(staged.trimEnd()), `${lang}: the prompt of \`tovarna routines\` contains the staged text verbatim`);
      for (const kind of ['implementator', 'recenzent', 'zadavatel']) assert.match(staged, new RegExp(`role: ${kind}\``), `${lang}: ${kind}`);
      assert.doesNotMatch(staged, /acme|owner\/project|trig_|sk-ant-/, 'no name of a project and no secret in the file');
    }
    assert.equal(routinePrompt('en'), readFileSync(join(dir, 'routine/prompt.en.md'), 'utf8'));
  });
  test('the "copy" button of step 2 is in the markup and the page fetches exactly the staged file of the language', () => {
    const html = R.render(signed({ screen: 'ai' }), cat.en, cfg);
    assert.match(html, /data-action="copy-routine"/);
    assert.match(source('js/app.js'), /fetch\('routine\/prompt\.' \+ state\.lang \+ '\.md'/);
    assert.doesNotMatch(R.render(signed({ screen: 'ai', ai: { choice: 'chatgpt', routineUrl: '', token: '' } }), cat.en, cfg), /copy-routine/, 'only the Claude path has it');
  });
  test('the install link leaves in the SAME tab (the draft and the session live in this tab; the OAuth return comes back to it), the repository link opens a new one', () => {
    const st = signed({ screen: 'project', project: { name: 'a', lookup: { exists: true, appInstalled: false, installUrl: 'https://api.example.test/api/install?target=1&repo=2' }, waiting: false } });
    const html = R.render(st, cat.en, cfg);
    const install = /<a [^>]*data-action="open-install"[^>]*>/.exec(html)[0];
    assert.doesNotMatch(install, /target="_blank"/);
    assert.match(/<a [^>]*data-action="open-create"[^>]*>/.exec(R.render(signed({ screen: 'project', project: { name: 'a', lookup: null, waiting: false } }), cat.en, cfg))[0], /target="_blank"/);
  });
  test('an unknown state of a step (an older or newer backend) is shown as waiting, never as a missing text', () => {
    const html = R.render({ ...signed({ screen: 'building' }), progress: { steps: [{ id: 'repo', state: 'weird' }], pulpitUrl: '' } }, cat.en, cfg);
    assert.match(html, /<li class="pending"><span>Repository checked<\/span><b>waiting<\/b>/);
  });
});
