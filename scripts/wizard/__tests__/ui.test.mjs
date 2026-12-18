// T28c (#467): the page — catalogs en/cs/de in parity, every text key exists, the starting code is a password field and goes nowhere, the static files obey the CSP, palette without purple.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGES } from '#core/i18n/index.mjs';
import { wiz, mutant, json, source, WIZ } from './helpers.mjs';
import * as stageModule from '../stage.mjs';
import { siteFiles, backendOrigin, stageWizard, generatedFiles } from '../stage.mjs';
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
    for (const id of M.EXAMPLES) for (const part of ['title', 'description', 'firstWin']) asked.add(`build.example.${id}.${part}`); // T55 (#553): the keys are built from the id
    for (const m of M.LOOKS) { asked.add(`look.${m}.title`); asked.add(`look.${m}.text`); }
    for (const a of M.AIS) { asked.add(`ai.${a}.title`); asked.add(`ai.${a}.text`); }
    for (const a of M.AIS) for (const part of ['title', 'lead', 'button', 'hint', 'failed']) asked.add(a === 'claude' ? `ai.finish.${part}` : `ai.finish.${a}.${part}`); // T59a (#589): built from the provider
    for (const [q, values] of [['audience', M.AUDIENCES], ['devices', Object.keys(M.DEVICE_ANSWERS)], ['data', M.DATA_ANSWERS]]) for (const v of ['unsure', ...values]) asked.add(`build.${q}.${v}`);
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
  test('T50f (#535): the window choice (daytime default / round the clock) is on the Claude step, and the link carries the hours and the browser time zone', () => {
    const hrefMsg = (out) => decodeURIComponent(/href="([^"]+)"[^>]*data-action="finish-claude"|data-action="finish-claude"[^>]*href="([^"]+)"/.exec(out).slice(1).find(Boolean).replace(/&amp;/g, '&').slice(`${cfg.claudeUrl}?q=`.length));
    for (const l of LANGUAGES) {
      const day = html({ ...signed({ screen: 'ai' }), lang: l, tz: 'America/New_York' }, l);
      assert.match(day, /name="aiWindow" data-field="aiWindow" value="day" checked/, `${l}: daytime is the default`);
      assert.match(day, /name="aiWindow" data-field="aiWindow" value="always"/);
      assert.ok(day.includes(cat[l]['ai.window.day']) && day.includes('America/New_York'), l);
      const msg = hrefMsg(day);
      assert.match(msg, /\b7\b.*\b22\b/, l); assert.ok(msg.includes('America/New_York'), l);
      const all = html({ ...signed({ screen: 'ai', ai: { choice: 'claude', window: 'always' } }), lang: l, tz: 'America/New_York' }, l);
      assert.match(all, /value="always" checked/);
      assert.ok(!hrefMsg(all).includes('America/New_York'), `${l}: no hours, no zone in the round-the-clock message`);
    }
    const app = source('js/app.js');
    assert.match(app, /Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone/, 'the zone comes from the browser');
    assert.match(app, /aiWindow: function/); assert.match(app, /aiWindow: state\.ai\.window/, 'the choice survives the return from GitHub (draft)');
  });
  test('T50b: the Claude step is ONE link to a new Claude chat with the message written; the old steps (routine, trigger, code, "allow access") are gone', () => {
    for (const l of LANGUAGES) {
      const out = html({ ...signed({ screen: 'ai' }), lang: l }, l);
      assert.match(out, new RegExp(`<h2[^>]*>${cat[l]['ai.finish.title'].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</h2>`));
      const tag = /<a [^>]*data-action="finish-claude"[^>]*>/.exec(out)[0];
      assert.match(tag, /target="_blank"/); assert.match(tag, /rel="noopener noreferrer"/);
      const href = /href="([^"]+)"/.exec(tag)[1].replace(/&amp;/g, '&');
      assert.ok(href.startsWith(`${cfg.claudeUrl}?q=`));
      const msg = decodeURIComponent(href.slice(`${cfg.claudeUrl}?q=`.length));
      assert.ok(msg.length <= 2000, `${l}: ${msg.length} characters`);
      for (const part of ['jana/muj-obchod', 'add_repo', 'push', 'tovarna-muj-obchod', 'Sonnet 5.5', 'hodinova.md']) assert.ok(msg.includes(part), `${l}: ${part}`);
      assert.doesNotMatch(msg, /\{[a-z]+\}/, 'every placeholder is filled');
      assert.ok(out.includes(cat[l]['ai.finish.hint'].replace(/&/g, '&amp;')), `${l}: the sentence under the button`);
      assert.doesNotMatch(out, /apps\/claude\/installations|f-routineUrl|f-token|copy-routine|data-action="submit"/);
    }
  });
  test('T50b: the message stays under 2 000 characters even for the longest owner and repository, in every language', () => {
    for (const l of LANGUAGES) {
      const msg = M.claudeMessage(cat[l]['ai.claude.message'], 'o'.repeat(39), 'r'.repeat(M.LIMITS.repo));
      assert.ok(msg.length > 0 && msg.length <= 2000, `${l}: ${msg.length}`);
      assert.ok(M.claudeLink(cfg.claudeUrl, msg), `${l}: the link is made`);
    }
  });
  test('T50b: without a signed-in owner or a valid name the button is disabled (no link to an empty repository)', () => {
    const out = html(signed({ screen: 'ai', project: { ...signed().project, name: '' } }));
    assert.doesNotMatch(out, /finish-claude/); assert.match(out, /<button type="button" class="primary finish" disabled>/);
  });
  test('T50b: the Claude step goes on by itself: the glue opens the installation at the click, never twice, and the progress does not wait for the secret step', () => {
    const app = source('js/app.js');
    assert.match(app, /'finish-claude': finishClaude/);
    assert.match(/function finishClaude\(\) \{[\s\S]*?\n  \}/.exec(app)[0], /if \(finishing\) return;[\s\S]*api\.createProject\(name, answers\)[\s\S]*go\('building'\)/);
    assert.match(app, /M\.visibleSteps\(r\.steps\)/);
    const out = html({ ...signed({ screen: 'building' }), progress: { steps: wiz('api').STEP_IDS.map((id) => ({ id, state: id === 'secret' ? 'pending' : 'done' })), pulpitUrl: 'https://x.github.io/a/' } });
    assert.doesNotMatch(out, /AI connected/); assert.match(out, /Open your dashboard/, 'the dashboard link appears although the secret step never fills');
  });
  test('T43: the template READMEs no longer say a private repository is fine', () => {
    for (const l of LANGUAGES) {
      const md = readFileSync(join(WIZ, '..', 'templates/template-repo', `README.${l}.md`), 'utf8');
      assert.doesNotMatch(md, /private is fine|soukromé je v pořádku|privat ist in Ordnung/);
      assert.match(md, /GitHub/);
    }
    assert.match(readFileSync(join(WIZ, '..', 'templates/template-repo/README.en.md'), 'utf8'), /no app preview and no dashboard/);
  });
  test('the recommended card is the web; every provider has its own finish button (T59a, #589)', () => {
    const b = html(signed({ screen: 'build' }));
    assert.match(b, /value="web" checked/);
    assert.match(b, /Recommended/);
    const g = html(signed({ screen: 'ai', ai: { choice: 'chatgpt' } }));
    assert.doesNotMatch(g, /Coming soon/); assert.doesNotMatch(g, /tree\/chatgpt/); assert.doesNotMatch(g, /data-action="finish-claude"/);
    assert.match(g, /<a [^>]*href="https:\/\/github\.com\/[^"/]+\/[^"/]+\/actions\/workflows\/codex-login\.yml"[^>]*data-action="finish-provider"[^>]*>Finish with ChatGPT<\/a>/);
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

describe('T50b: no secret travels through the page any more', () => {
  test('no field for the address of the routine or the starting code, no worker call to store it, nothing of it in the draft', () => {
    for (const choice of ['claude', 'chatgpt']) assert.doesNotMatch(html(signed({ screen: 'ai', ai: { choice } })), /type="password"|f-token|f-routineUrl/);
    const app = source('js/app.js');
    assert.doesNotMatch(app, /console\.(log|info|warn|error|debug)/);
    assert.doesNotMatch(app, /putSecret|routineUrl|data-field="token"/);
    for (const f of ['js/app.js', 'js/api.js', 'js/render.js', 'js/model.js', 'js/advisor.js']) assert.doesNotMatch(source(f), /location\.(href|search)\s*=|document\.cookie/, f);
    assert.doesNotMatch(/function saveDraft\(\) \{[\s\S]*?\n  \}/.exec(app)[0], /token|advisor|routine/i, 'the draft in sessionStorage holds neither a code nor the advisor block');
  });
});

describe('T50b: build screen questions and the loader', () => {
  test('three optional questions, each with "not sure yet" first; the draft remembers valid answers only', () => {
    const out = html(signed({ screen: 'build', build: { ...M.initialState('en').build, audience: 'family', devices: 'phone', data: 'shared' } }));
    for (const f of ['audience', 'devices', 'data']) assert.match(out, new RegExp(`<select id="f-${f}" data-field="${f}"[^>]*><option value="">Not sure yet</option>`));
    assert.match(out, /<option value="family" selected>/); assert.match(out, /<option value="phone" selected>/); assert.match(out, /<option value="shared" selected>/);
    const app = source('js/app.js');
    assert.match(app, /M\.AUDIENCES\.indexOf\(d\.build\.audience\)/); assert.match(app, /M\.DEVICE_ANSWERS\[d\.build\.devices\]/);
  });
  test('the page has a skeleton inside <main> until the first paint (no empty white flash), styled by classes only (CSP), announced to screen readers in all three languages', () => {
    const main = /<main id="app">([\s\S]*?)<\/main>/.exec(source('index.html'))[1];
    assert.match(main, /class="skeleton" role="status" aria-busy="true"/); assert.match(main, /Loading… \/ Načítám… \/ Lädt…/); assert.doesNotMatch(main, /style=|<script/);
    assert.match(source('app.css'), /\.skeleton|\.sk \{/); assert.match(source('app.css'), /prefers-reduced-motion: no-preference/);
    assert.match(source('js/app.js'), /root\.innerHTML = R\.render/, 'the first paint replaces the skeleton');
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
  test('T50e (#533): the stage makes no `routine/prompt.*.md` any more (nothing reads it); the site is exactly the copied files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wiz-'));
    const names = stageWizard(dir);
    assert.deepEqual(names.filter((n) => n.startsWith('routine/')), []);
    assert.equal(existsSync(join(dir, 'routine')), false);
    assert.deepEqual(generatedFiles(), {});
    assert.equal(names.length, siteFiles().length, 'every staged file comes from siteFiles()');
    assert.equal(stageModule.routinePrompt, undefined, 'the function is gone');
  });
  test('the page no longer copies a routine prompt (the Claude message carries the task)', () => {
    assert.doesNotMatch(source('js/app.js'), /routine\/prompt\./);
    assert.doesNotMatch(R.render(signed({ screen: 'ai' }), cat.en, cfg), /copy-routine/);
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

describe('T50e (#533): the safety net of "Finish with Claude"', () => {
  test('without a problem there is no retry button; after a failed start (the app is not installed, ...) the page says what to do and offers to try again WITHOUT a second tab', () => {
    assert.doesNotMatch(html(signed({ screen: 'ai' })), /retry-finish/);
    for (const lang of LANGUAGES) for (const problem of ['err.noApp', 'err.network', 'err.notReady']) {
      const out = html(signed({ screen: 'ai', problem }), lang);
      assert.match(out, /<button type="button" class="primary" data-action="retry-finish">/, `${lang} ${problem}`);
      assert.ok(out.includes(cat[lang]['ai.finish.failed'].replace(/&/g, '&amp;')), `${lang} ${problem}: the instruction`);
      assert.ok(out.includes(cat[lang][problem]), `${lang} ${problem}: the reason stays above`);
      assert.equal((out.match(/data-action="finish-claude"/g) ?? []).length, 1, 'the link stays as it was');
      assert.doesNotMatch(out.match(/<button[^>]*retry-finish[^>]*>/)[0], /target=/, 'a button never opens a tab');
    }
  });
  test('the page glue starts the same installation again on the retry button', () => {
    assert.match(source('js/app.js'), /'retry-finish': finishClaude/);
  });
  test('ChatGPT and Copilot get the same safety net (T59a, #589): the retry button and their own instruction', () => {
    for (const choice of ['chatgpt', 'copilot']) for (const lang of LANGUAGES) {
      const out = html(signed({ screen: 'ai', ai: { choice }, problem: 'err.network' }), lang);
      assert.match(out, /<button type="button" class="primary" data-action="retry-finish">/, `${choice} ${lang}`);
      assert.ok(out.includes(cat[lang][`ai.finish.${choice}.failed`]), `${choice} ${lang}`);
    }
  });
});

describe('T59a (#589): "Finish with ChatGPT / Copilot" next to "Finish with Claude"', () => {
  const buttons = { claude: { re: /^https:\/\/claude\.ai\/new\?q=/, text: { en: 'Finish with Claude', cs: 'Dokončit s Claude', de: 'Mit Claude abschließen' }, action: 'finish-claude' },
    chatgpt: { re: /^https:\/\/github\.com\/jana\/muj-obchod\/actions\/workflows\/codex-login\.yml$/, text: { en: 'Finish with ChatGPT', cs: 'Dokončit s ChatGPT', de: 'Mit ChatGPT abschließen' }, action: 'finish-provider' },
    copilot: { re: /^https:\/\/github\.com\/jana\/muj-obchod\/settings\/copilot\/coding_agent$/, text: { en: 'Finish with Copilot', cs: 'Dokončit s Copilotem', de: 'Mit Copilot abschließen' }, action: 'finish-provider' } };
  test('every provider has exactly one finish button, as a real link that opens a new tab, with the text in cs / en / de', () => {
    for (const [choice, b] of Object.entries(buttons)) for (const lang of LANGUAGES) {
      const out = html(signed({ screen: 'ai', ai: { choice, window: 'day' } }), lang);
      const links = [...out.matchAll(/<a class="primary btn finish" href="([^"]+)"([^>]*)>([^<]+)<\/a>/g)];
      assert.equal(links.length, 1, `${choice} ${lang}`);
      assert.match(links[0][1].replace(/&amp;/g, '&'), b.re, `${choice} ${lang}`);
      assert.match(links[0][2], /target="_blank"/); assert.match(links[0][2], new RegExp(`data-action="${b.action}"`));
      assert.equal(links[0][3], b.text[lang]);
    }
  });
  test('the choice offers all three providers and no card says "coming soon" any more', () => {
    const out = html(signed({ screen: 'ai' }));
    for (const v of ['claude', 'chatgpt', 'copilot']) assert.match(out, new RegExp(`name="ai" data-field="aiChoice" value="${v}"`));
    for (const lang of LANGUAGES) assert.doesNotMatch(JSON.stringify(cat[lang]), /ai\.chatgpt\.(soon|branch)/);
  });
  test('no token is typed or pasted here, and the Claude-only schedule choice stays on the Claude path', () => {
    for (const choice of ['chatgpt', 'copilot']) {
      const out = html(signed({ screen: 'ai', ai: { choice } }));
      assert.doesNotMatch(out, /type="password"|type="text"|<textarea|aiWindow/);
    }
    assert.match(html(signed({ screen: 'ai' })), /aiWindow/);
  });
  test('without a valid login / repository name there is no link, only a disabled button', () => {
    const out = html({ ...signed({ screen: 'ai', ai: { choice: 'copilot' } }), login: null });
    assert.doesNotMatch(out, /finish-provider/); assert.match(out, /<button type="button" class="primary finish" disabled>Finish with Copilot<\/button>/);
  });
  test('the page glue starts the installation at the same click for the new buttons too', () => {
    assert.match(source('js/app.js'), /'finish-provider': finishClaude/);
  });
});
