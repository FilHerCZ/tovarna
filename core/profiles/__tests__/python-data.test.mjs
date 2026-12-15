// T17a (#377): profile `python-data` (tool / automation / bot / dashboard) and the advisor question "an app, or a tool?" (rule R8, checked first).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, missingKeys, resetMissing, t } from '#core/i18n/index.mjs';
import { BLOCK_MARKER, CATALOG, CONFIG_PROFILE_IDS, ENABLED_PHASE, KINDS, LIMITS, PROFILE_IDS, appSection } from '../catalog.mjs';
import { selectProfile } from '../select.mjs';
import { parseAdvisorResult } from '../advisor-result.mjs';
import { describeProfile, explainDecision, noteText } from '../text.mjs';
import { planChange } from '../change.mjs';

const P = (o = {}) => ({ ...o, has: { mac: false, appleDev: false, googlePlay: false, ...(o.has ?? {}) } });
const pick = (o, opt) => selectProfile(P(o), opt);
const RESULT = { schema: 'tovarna-profile/1', profile: 'web-pwa', params: P({ audience: 'me', devices: ['computer'], distribution: 'link', data: 'none', offline: 'no', visibility: 'public', budget: '0' }), appName: 'Stock tool', firstWin: 'A daily report arrives', why: 'A tool, not an app.' };
const block = (o) => `${BLOCK_MARKER}\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\`\n`;

describe('catalog entry', () => {
  test('python-data: phase 2, ranked after the native profiles, no Mac, github required, hosting optional, stored as itself in the config', () => {
    const c = CATALOG['python-data'];
    assert.deepEqual([c.phase, c.requiresMac, c.stack, c.preview, c.accounts, c.optionalAccounts], [2, false, ['python'], 'none', ['github', 'streamlit'], ['streamlit']]);
    assert.ok(c.rank > CATALOG['ios-swift'].rank);
    assert.equal(PROFILE_IDS.length, 8);
    assert.equal(PROFILE_IDS.at(-1), 'python-data');
    assert.ok(CONFIG_PROFILE_IDS.includes('python-data'));
    assert.deepEqual(appSection('python-data'), { profile: 'python-data' });
    assert.ok(Object.isFrozen(c) && Object.isFrozen(c.stack));
    assert.deepEqual(KINDS, ['app', 'tool', 'dashboard']);
  });
});

describe('R8 (checked first)', () => {
  test('today (phase 1): a dashboard = web-pwa, a tool = unsure, both with a note saying why and deferredFrom', () => {
    assert.equal(ENABLED_PHASE, 1);
    const d = pick({ kind: 'dashboard' });
    assert.deepEqual([d.profile, d.rule, d.deferredFrom, d.notes], ['web-pwa', 'R8', 'python-data', ['pythonDashboardDeferred']]);
    const t = pick({ kind: 'tool' });
    assert.deepEqual([t.profile, t.rule, t.deferredFrom, t.notes], ['unsure', 'R8', 'python-data', ['pythonToolDeferred']]);
  });
  test('from phase 2 on both are python-data without a deferral note', () => {
    for (const kind of ['tool', 'dashboard']) {
      const r = pick({ kind }, { phase: 2 });
      assert.deepEqual([r.profile, r.rule, r.deferredFrom, r.notes], ['python-data', 'R8', undefined, []], kind);
    }
  });
  test('R8 is before every other rule: store, native features, Flutter, shared data and "I do not know" never turn a tool into an app', () => {
    const noisy = { distribution: 'store', native: ['nfc'], devices: ['android'], data: 'shared', experience: 'flutter', sameUi: true, unknown: 9, has: { mac: true, appleDev: true } };
    for (const kind of ['tool', 'dashboard']) assert.equal(pick({ ...noisy, kind }).rule, 'R8', kind);
    assert.equal(pick({ ...noisy, kind: 'tool' }).profile, 'unsure');
    assert.equal(pick({ ...noisy, kind: 'app' }).rule, 'R2', 'the same answers for an app still follow R1-R7');
  });
  test('R8 also beats R1 (Apple-only feature + Mac + membership) and R2 (Android hardware, only Android)', () => {
    const apple = { native: ['healthkit'], devices: ['iphone'], has: { mac: true, appleDev: true } };
    assert.equal(pick({ ...apple, kind: 'app' }, { phase: 2 }).rule, 'R1');
    assert.deepEqual([pick({ ...apple, kind: 'tool' }, { phase: 2 }).profile, pick({ ...apple, kind: 'tool' }, { phase: 2 }).rule], ['python-data', 'R8']);
    assert.equal(pick({ native: ['nfc'], devices: ['android'], kind: 'dashboard' }, { phase: 2 }).rule, 'R8');
  });
  test('old results without kind, kind app and garbage mean "an app": R1-R7 are untouched', () => {
    for (const kind of [undefined, 'app', 'robot', 5, null]) assert.deepEqual([pick({ kind }).profile, pick({ kind }).rule], ['web-pwa', 'R5'], String(kind));
    assert.equal(pick({ kind: 'tool', unknown: 0 }, { phase: 2 }).profile, 'python-data');
  });
  test('the private-repository hint still comes with a tool that falls back to unsure', () => {
    assert.ok(pick({ kind: 'tool', visibility: 'private' }).notes.includes('privateRepoNeedsPro'));
  });
});

describe('advisor result with kind', () => {
  test('a block without kind stays valid (old blocks); kind is filled with app', () => {
    const r = parseAdvisorResult(block(RESULT));
    assert.equal(r.ok, true);
    assert.equal(r.result.params.kind, 'app');
    assert.equal(r.decision.rule, 'R5');
  });
  test('kind tool: the rules say unsure; an AI claiming web-pwa or python-data gets the simpler profile and the reason', () => {
    for (const claimed of ['unsure', 'web-pwa', 'python-data']) {
      const r = parseAdvisorResult(block({ ...RESULT, profile: claimed, params: { ...RESULT.params, kind: 'tool' } }));
      assert.equal(r.ok, true, claimed);
      assert.deepEqual([r.decision.computed, r.decision.profile, r.decision.rule, r.decision.app], ['unsure', 'unsure', 'R8', { profile: 'web-pwa', undecided: true }], claimed);
      assert.ok(r.decision.notes.includes('pythonToolDeferred'));
    }
  });
  test('kind dashboard: web-pwa wins over a claimed python-data; the AI cannot smuggle python-data into a config', () => {
    const r = parseAdvisorResult(block({ ...RESULT, profile: 'python-data', params: { ...RESULT.params, kind: 'dashboard' } }));
    assert.deepEqual([r.ok, r.decision.profile, r.decision.agreed, r.decision.app], [true, 'web-pwa', false, { profile: 'web-pwa' }]);
  });
  test('an AI that claims python-data for an app is overruled by the rules', () => {
    const r = parseAdvisorResult(block({ ...RESULT, profile: 'python-data' }));
    assert.deepEqual([r.decision.profile, r.decision.rule], ['web-pwa', 'R5']);
  });
  test('a bad kind, a text instead of an enum and a wrong type are refused', () => {
    for (const kind of ['bot', 'TOOL', '', 1, ['tool'], null]) {
      const r = parseAdvisorResult(block({ ...RESULT, params: { ...RESULT.params, kind } }));
      assert.equal(r.ok, false, JSON.stringify(kind));
      assert.equal(r.errors[0].code, 'bad-value');
    }
  });
  test('the question count limit allows 11 "I do not know" answers (Q1 kind added) and still refuses 12', () => {
    assert.equal(LIMITS.unknownMax, 11);
    assert.equal(parseAdvisorResult(block({ ...RESULT, params: { ...RESULT.params, unknown: 11 } })).ok, true);
    assert.equal(parseAdvisorResult(block({ ...RESULT, params: { ...RESULT.params, unknown: 12 } })).ok, false);
  });
});

describe('texts and change checklist', () => {
  test('profile title, notes, decision text and checklist texts exist in en, cs and de (no key falls through)', () => {
    resetMissing();
    for (const lang of LANGUAGES) {
      assert.ok(describeProfile('python-data', lang).title.length > 0);
      for (const code of ['pythonDashboardDeferred', 'pythonToolDeferred']) assert.ok(noteText(code, lang).length > 10);
      const r = parseAdvisorResult(block({ ...RESULT, params: { ...RESULT.params, kind: 'tool' } }));
      assert.ok(explainDecision(r.decision, lang).length >= 2);
      for (const code of planChange({ app: { profile: 'web-pwa' } }, 'python-data').checklist) assert.ok(t(`profiles.change.check.${code}`, {}, lang).length > 10);
    }
    assert.deepEqual(missingKeys(), []);
  });
  test('change to python-data: later phase = risk B, checklist has the Python version, secrets only in the environment and the dashboard host; no bundle ID', () => {
    const p = planChange({ app: { profile: 'web-pwa' } }, 'python-data');
    assert.deepEqual([p.later, p.risk, p.verdict, p.app], [true, 'B', 'newProject', { profile: 'python-data' }]);
    assert.deepEqual(p.checklist, ['pythonVersion', 'secretsInEnv', 'dashboardHost', 'profileVariable']);
  });
});
