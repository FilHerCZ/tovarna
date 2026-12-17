// T28c (#467): the logic of the wizard — every field of the install form has a screen (or a beginner default) and the other way round, validation sits at the field, the answers are accepted by the factory.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, normalizeAnswers } from '#core/setup/answers.mjs';
import { FORM_KEYS, ADVISOR_KEY, parseIssueForm, issueFormYaml } from '#core/setup/issue-form.mjs';
import { designDetailProblem } from '#core/design/brief.mjs';
import { parseAdvisorResult } from '#core/profiles/advisor-result.mjs';
import { LANGUAGES } from '#core/i18n/index.mjs';
import { wiz, mutant } from './helpers.mjs';

const M = wiz('model');
const state = (o = {}) => ({ ...M.initialState('cs'), ...o });

describe('map screen <-> field of the issue form', () => {
  test('every field of the form has a screen or a default, and the wizard knows no field the form does not have', () => {
    assert.deepEqual(Object.keys(M.FIELD_MAP).sort(), [...FORM_KEYS].sort());
    for (const [k, v] of Object.entries(M.FIELD_MAP)) assert.ok(('screen' in v) !== ('default' in v), `${k}: either a screen or a default`);
    assert.equal(M.ADVISOR_FIELD, ADVISOR_KEY);
    for (const screen of Object.values(M.FIELD_MAP).map((v) => v.screen).filter(Boolean)) assert.ok(M.SCREENS.includes(screen), screen);
    for (const screen of Object.values(M.EXTRA_FIELDS)) assert.ok(M.SCREENS.includes(screen), screen);
  });
  test('the beginner defaults are the defaults of the question itself (no second source of truth)', () => {
    for (const [k, v] of Object.entries(M.FIELD_MAP)) {
      if (!('default' in v)) continue;
      const q = QUESTIONS.find((x) => x.key === k);
      assert.ok(q, k);
      assert.equal(v.default, q.when ? undefined : q.def({}), `${k}: wizard default = QUESTIONS default`);
    }
  });
  test('the answers of every kind of look pass normalizeAnswers; repo and owner are added by the backend', () => {
    for (const look of [{ mode: 'colors', primary: '#6B9080' }, { mode: 'link', link: 'https://example.com/design' }, { mode: 'images', note: 'logo' }, { mode: 'images', note: '' }, { mode: 'suggest' }]) {
      for (const choice of M.AIS) {
        const a = M.buildAnswers(state({ look: { ...state().look, ...look }, ai: { ...state().ai, choice } }));
        const { errors, answers } = normalizeAnswers({ ...a, repo: 'me/shop', owner: 'me' }, { lenient: false });
        assert.deepEqual(errors, [], JSON.stringify(a));
        assert.equal(answers.projectLanguage, 'cs');
      }
    }
  });
  test('the answers can be read back by the form parser of the factory: the form made of them parses to the same answers', () => {
    const a = M.buildAnswers(state({ look: { mode: 'colors', primary: '#6b9080', link: '', note: '' } }));
    const yaml = issueFormYaml('en', { advisor: true });
    assert.match(yaml, /id: design/);
    const body = FORM_KEYS.filter((k) => a[k] !== undefined && a[k] !== '').map((k) => `### ${formLabelOf(k)}\n\n${a[k]}`).join('\n\n');
    const { errors, answers } = parseIssueForm(body);
    assert.deepEqual(errors, []);
    assert.equal(answers.design, 'brand');
    assert.equal(answers.designDetail, 'primary=#6b9080');
  });
  test('sessions: Claude -> claude-routines; the ChatGPT branch is a valid choice too (it only cannot be submitted yet)', () => {
    assert.equal(M.buildAnswers(state()).sessions, 'claude-routines');
    assert.equal(M.buildAnswers(state({ ai: { ...state().ai, choice: 'chatgpt' } })).sessions, 'codex');
  });
});
import { formLabel as formLabelOf } from '#core/setup/issue-form.mjs';

describe('validation sits at the field', () => {
  test('"I have a link" with an empty or broken link is an error of the link field; the verdicts agree with designDetailProblem of the factory', () => {
    assert.equal(M.lookProblem({ mode: 'link', link: '' }), 'empty');
    assert.equal(M.lookProblem({ mode: 'link', link: '   ' }), 'empty');
    for (const bad of ['not a link', 'http://example.com/x', 'https://u:p@example.com', 'https://localhost', 'javascript:alert(1)', 'https://a b.com']) {
      assert.equal(M.lookProblem({ mode: 'link', link: bad }), 'shape', bad);
    }
    assert.equal(M.lookProblem({ mode: 'link', link: 'https://example.com/a' }), '');
    for (const v of ['https://example.com/a', '', 'x y', 'https://u:p@example.com']) {
      assert.equal(M.lookProblem({ mode: 'link', link: v }) === '', designDetailProblem('link', v) === null, `parity for ${JSON.stringify(v)}`);
    }
    assert.equal(designDetailProblem('brand', M.designAnswer({ mode: 'colors', primary: '#6B9080' }).designDetail), null, 'the brand line the wizard writes is accepted'); // core only warns about the shape of a brand line; the wizard is stricter (a hex color)
  });
  test('colors: a hex color is required; suggest needs nothing; images take a short note', () => {
    assert.equal(M.lookProblem({ mode: 'colors', primary: '' }), 'empty');
    assert.equal(M.lookProblem({ mode: 'colors', primary: 'green' }), 'shape');
    assert.equal(M.lookProblem({ mode: 'colors', primary: '#6B9080' }), '');
    assert.equal(M.lookProblem({ mode: 'suggest' }), '');
    assert.equal(M.lookProblem({ mode: 'images', note: 'x'.repeat(M.LIMITS.detail + 1) }), 'long');
    assert.equal(M.lookProblem({ mode: 'bogus' }), 'empty');
  });
  test('name of the app, name of the repository, the starting code and the address of the routine', () => {
    assert.deepEqual(M.buildProblem({ name: '', kind: 'web', description: '', firstWin: '' }), { name: 'empty' });
    assert.deepEqual(M.buildProblem({ name: 'Shop', kind: 'x', description: '', firstWin: '' }), { kind: 'empty' });
    assert.deepEqual(M.buildProblem({ name: 'Shop', kind: 'web', description: 'x'.repeat(301), firstWin: '' }), { description: 'long' });
    assert.equal(M.repoProblem(''), 'empty'); assert.equal(M.repoProblem('my shop'), 'shape'); assert.equal(M.repoProblem('..'), 'shape'); assert.equal(M.repoProblem('muj-obchod'), '');
    assert.equal(M.slug('Můj Obchod 2!'), 'muj-obchod-2');
    assert.deepEqual(M.secretProblem({ routineUrl: '', token: '' }), { routineUrl: 'empty', token: 'empty' });
    assert.deepEqual(M.secretProblem({ routineUrl: 'http://x.example.com', token: 'sk-ant-0123456789abcdef' }), { routineUrl: 'shape' });
    assert.deepEqual(M.secretProblem({ routineUrl: 'https://claude.ai/x', token: 'short' }), { token: 'shape' });
    assert.deepEqual(M.secretProblem({ routineUrl: 'https://claude.ai/x', token: 'sk-ant-0123456789 abcdef' }), { token: 'shape' });
    assert.deepEqual(M.secretProblem({ routineUrl: 'https://claude.ai/x', token: 'sk-ant-0123456789abcdef' }), {});
  });
  test('T43: the project is ready only when the app is installed AND limited to selected repositories; `all` blocks, an unknown scope blocks', () => {
    const l = (o) => ({ exists: true, appInstalled: true, scope: 'selected', ...o });
    assert.equal(M.projectReady(l()), true);
    for (const bad of [l({ scope: 'all' }), l({ scope: null }), l({ scope: undefined }), l({ scope: 'weird' }), l({ appInstalled: false }), l({ exists: false }), null, undefined]) assert.equal(M.projectReady(bad), false, JSON.stringify(bad));
    assert.equal(M.scopeTooWide(l({ scope: 'all' })), true); assert.equal(M.scopeTooWide(l()), false); assert.equal(M.scopeTooWide(null), false);
    const s = state();
    const wide = { ...s, login: 'jana', project: { name: 'x', lookup: l({ scope: 'all' }), waiting: false }, build: { ...s.build, name: 'Shop' } };
    assert.equal(M.canEnter(wide, 'build'), false, 'an app that sees everything does not let the person go on');
    assert.equal(M.canEnter({ ...wide, project: { ...wide.project, lookup: l() } }, 'build'), true);
  });
  test('T43: the settings link only from a real installation id; the reason of a failed check is a fixed code, a status or `network` (never a message)', () => {
    assert.equal(M.installSettingsUrl(77), 'https://github.com/settings/installations/77');
    for (const bad of [0, -1, 1.5, '77', null, undefined, NaN]) assert.equal(M.installSettingsUrl(bad), '', String(bad));
    assert.equal(M.checkReason({ status: 502, code: 'installation' }), 'installation');
    assert.equal(M.checkReason({ status: 502, code: '' }), 'HTTP 502');
    assert.equal(M.checkReason(new Error('Failed to fetch https://x?token=abc')), 'network');
    assert.equal(M.checkReason({ code: 'a b <script>' }), 'network', 'a code that is not a plain token is not shown');
    assert.equal(M.LOOKUP_FAIL_LIMIT, 3);
    assert.deepEqual(M.freshCheck(), { failures: 0, reason: '', expired: false });
  });
  test('the link to the first GitHub screen: template, owner, name, public; nothing else', () => {
    const url = new URL(M.createRepoUrl({ templateOwner: 'moodal-sro', templateName: 'tovarna-start' }, 'jana', 'muj-obchod'));
    assert.equal(url.origin + url.pathname, 'https://github.com/new');
    assert.deepEqual(Object.fromEntries(url.searchParams), { template_owner: 'moodal-sro', template_name: 'tovarna-start', owner: 'jana', name: 'muj-obchod', visibility: 'public' });
  });
  test('no screen can be entered over an unfinished one', () => {
    const s = state();
    assert.equal(M.canEnter(s, 'project'), true);
    assert.equal(M.canEnter(s, 'build'), false, 'not signed in');
    const ready = { ...s, login: 'jana', project: { name: 'x', lookup: { exists: true, appInstalled: true, scope: 'selected' }, waiting: false }, build: { ...s.build, name: 'Shop' } };
    assert.equal(M.canEnter(ready, 'look'), true);
    assert.equal(M.canEnter({ ...ready, look: { mode: 'link', link: '' } }, 'ai'), false);
    assert.equal(M.canEnter({ ...ready, build: { ...ready.build, name: '' } }, 'look'), false);
    assert.equal(M.canEnter({ ...ready, project: { ...ready.project, lookup: { exists: true, appInstalled: false } } }, 'build'), false);
  });
});

describe('advisor: the EXISTING parser, no second one', () => {
  const PARAMS = { audience: 'family', devices: ['ipad'], distribution: 'link', data: 'none', offline: 'read', visibility: 'public', has: { mac: false, appleDev: false, googlePlay: false }, budget: '0', native: [] };
  const RESULT = { schema: 'tovarna-profile/1', profile: 'web-pwa', params: PARAMS, appName: 'Nákupy', firstWin: 'Seznam funguje i v obchodě', why: 'Jedno zařízení, bez obchodu.' };
  const block = (o) => `<!-- tovarna-profile v1 -->\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\`\n`;
  const advisor = () => wiz('advisor').createAdvisor(async () => ({ parseAdvisorResult }));

  test('a valid block pre-fills name, kind, description and the first success', async () => {
    const r = await advisor().parse(`Tady:\n${block(RESULT)}`);
    assert.equal(r.ok, true);
    assert.deepEqual(r.prefill, { name: 'Nákupy', kind: 'web', description: 'Jedno zařízení, bez obchodu.', firstWin: 'Seznam funguje i v obchodě' });
    assert.equal(r.result.appName, 'Nákupy', 'the parsed result is handed on (profile and params are kept for the block)');
    const sent = M.buildAnswers(state({ build: r.prefill, advisorResult: r.result })).advisor;
    const again = parseAdvisorResult(sent);
    assert.equal(again.ok, true, 'the block that is sent is read by the same parser');
    assert.equal(again.result.profile, 'web-pwa');
    assert.deepEqual(again.result.params.devices, ['ipad'], 'the params of the pasted block are kept');
    assert.equal(again.result.appName, 'Nákupy'); assert.equal(again.result.firstWin, 'Seznam funguje i v obchodě');
  });
  test('a wrong block is an error with a code (shown at the field), never a guess', async () => {
    for (const [text, code] of [['no block here', 'no-block'], [block({ ...RESULT, schema: 'tovarna-profile/9' }), 'unsupported-version'], [`${block(RESULT)}${block(RESULT)}`, 'multiple-blocks'], ['<!-- tovarna-profile v1 -->\n```json\n{oops\n```', 'bad-json']]) {
      const r = await advisor().parse(text);
      assert.equal(r.ok, false);
      assert.equal(r.error.code, code);
    }
  });
  test('a mobile-app result gives the app card, a tool gives the tool card', () => {
    assert.equal(M.prefillFromAdvisor({ appName: 'A', profile: 'expo-native', params: { kind: 'app' } }).kind, 'app');
    assert.equal(M.prefillFromAdvisor({ appName: 'A', profile: 'web-pwa', params: { kind: 'tool' } }).kind, 'tool');
  });
  test('the browser has no Buffer: the loader works with the stand-in, and the parser reports sizes the same way', async () => {
    const real = globalThis.Buffer;
    try {
      delete globalThis.Buffer;
      const r = await wiz('advisor').createAdvisor(async () => ({ parseAdvisorResult: (t) => { assert.equal(typeof globalThis.Buffer.byteLength, 'function'); return parseAdvisorResult(t); } })).parse(block(RESULT));
      assert.equal(r.ok, true);
    } finally { globalThis.Buffer = real; }
  });
});

describe('mutations: switching a protection off must fail a test', () => {
  test('without the https check a link with a password or plain http is accepted -> the validation test would fail', () => {
    const bad = mutant('model', "u.protocol === 'https:' && !u.username && !u.password", 'true');
    assert.equal(bad.lookProblem({ mode: 'link', link: 'http://example.com/x' }), '', 'the mutant lets http through');
    assert.equal(M.lookProblem({ mode: 'link', link: 'http://example.com/x' }), 'shape', 'the real one refuses it');
  });
  test('without the "empty link" rule the field is not flagged', () => {
    const bad = mutant('model', "!trim(look.link) ? 'empty' : safeUrl(look.link) ? '' : 'shape'", "safeUrl(look.link) ? '' : ''");
    assert.equal(bad.lookProblem({ mode: 'link', link: '' }), '');
    assert.notEqual(M.lookProblem({ mode: 'link', link: '' }), '');
  });
  test('without the gate a screen could be entered unfinished', () => {
    const bad = mutant('model', 'if (!state.login || !projectReady(state.project.lookup)) return false;', '');
    assert.equal(bad.canEnter(state(), 'build'), true);
    assert.equal(M.canEnter(state(), 'build'), false);
  });
  test('without the name sanitizer a name with a character the parser refuses would make the whole idea unreadable', () => {
    const bad = mutant('model', ".replace(/[^\\p{L}\\p{N} -]+/gu, ' ')", '');
    const s = state({ build: { name: 'Shop!', kind: 'web', description: '', firstWin: '' } });
    assert.equal(parseAdvisorResult(bad.buildAnswers(s).advisor).ok, false, 'the mutant writes a block the parser refuses');
    assert.equal(parseAdvisorResult(M.buildAnswers(s).advisor).ok, true);
  });
  test('without the length cap a long description would make the block unreadable', () => {
    const bad = mutant('model', '.slice(0, TEXT_MAX)', '.slice(0, 100000)');
    const s = state({ build: { name: 'Shop', kind: 'web', description: 'x'.repeat(300), firstWin: 'y' } });
    s.build.description = 'x'.repeat(300); // the field limit is 300; the model also cuts text that is longer (a pasted block can hold more)
    const long = { ...s, build: { ...s.build, description: 'word '.repeat(200) } };
    assert.equal(parseAdvisorResult(bad.buildAnswers(long).advisor).ok, false, 'the mutant writes a block the parser refuses');
    assert.equal(parseAdvisorResult(M.buildAnswers(long).advisor).ok, true);
  });
  test('the languages of the wizard are the languages of the factory', () => {
    assert.deepEqual([...M.LANGS].sort(), [...LANGUAGES].sort());
  });
});

describe('the idea travels inside the form field `advisor` (no field of its own)', () => {
  const build = (o = {}) => ({ name: 'Moje obchůdek!', kind: 'web', description: 'Prodej\nhandmade svíček', firstWin: 'První objednávka', ...o });
  test('every card gives a block the existing parser reads and the rules of the factory confirm (profile = the one of the card)', () => {
    for (const kind of M.KINDS) {
      const a = M.buildAnswers(state({ build: build({ kind }) }));
      const r = parseAdvisorResult(a.advisor);
      assert.equal(r.ok, true, `${kind}: ${JSON.stringify(r.errors)}`);
      assert.equal(r.decision.agreed, true, `${kind}: the factory computes the same profile from the params`);
      assert.equal(r.result.profile, M.PROFILE_BY_KIND[kind]);
      assert.equal(r.result.firstWin, 'První objednávka');
      assert.equal(r.result.why, 'Prodej handmade svíček', 'a line break becomes a space');
      assert.equal(r.result.appName, 'Moje obchůdek', 'a character the parser refuses is dropped from the name');
    }
  });
  test('the answers have only keys of the form (the backend answers 400 to anything else) and the idea is inside `advisor`', () => {
    const a = M.buildAnswers(state({ build: build() }));
    assert.deepEqual(Object.keys(a).filter((k) => !FORM_KEYS.includes(k)), [ADVISOR_KEY]);
    assert.equal(M.buildAnswers(state({ build: build({ name: '!!!' }) })).advisor, undefined, 'a name with nothing usable in it writes no block (the build screen asks for a name before)');
  });
  test('the issue body of the form carries it back: the parser of the factory reads the same appName and firstWin from the field `advisor`', () => {
    const a = M.buildAnswers(state({ build: build() }));
    const body = [`### ${formLabelOf('advisor')}`, '', a.advisor, '', `### ${formLabelOf('design')}`, '', a.design].join('\n');
    const { errors, advisor } = parseIssueForm(body);
    assert.deepEqual(errors, []);
    const r = parseAdvisorResult(advisor);
    assert.equal(r.ok, true);
    assert.equal(r.result.appName, 'Moje obchůdek');
  });
  test('a pasted block is kept only while the card is the one it gave; after another card the card wins', () => {
    const RESULT = { schema: 'tovarna-profile/1', profile: 'web-auth', params: { audience: 'team', devices: ['computer'], distribution: 'link', data: 'shared', offline: 'no', visibility: 'public', has: { mac: false, appleDev: false, googlePlay: false }, budget: '0', native: [] }, appName: 'Team', firstWin: 'x', why: 'y' };
    const res = parseAdvisorResult(`<!-- tovarna-profile v1 -->\n\`\`\`json\n${JSON.stringify(RESULT)}\n\`\`\`\n`).result;
    const keep = parseAdvisorResult(M.buildAnswers(state({ build: { name: 'Team', kind: 'web', description: 'y', firstWin: 'x' }, advisorResult: res })).advisor).result;
    assert.equal(keep.profile, 'web-auth');
    const changed = parseAdvisorResult(M.buildAnswers(state({ build: { name: 'Team', kind: 'tool', description: 'y', firstWin: 'x' }, advisorResult: res })).advisor).result;
    assert.equal(changed.profile, 'python-data');
  });
});
