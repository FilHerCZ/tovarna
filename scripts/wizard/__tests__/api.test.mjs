// T28c (#467): the contract of the backend (wizard/js/api.js) — paths, methods, the Bearer header, the session without a cookie; the fake backend has the same shapes; the OAuth fragment is removed first; the pages workflow is least-privilege.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wiz, mutant, source, ROOT } from './helpers.mjs';
import { unpinned } from '../../workflows/__tests__/actions-pinned.test.mjs';

const A = wiz('api');
const CODE = ['sk', 'ant', 'fake', 'starting', 'code', '0123456789'].join('-'); // built from parts: no key-shaped literal in the repo
/** A fetch that records the calls and answers from a table. */
function fakeFetch(table) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    const hit = table[`${init.method} ${new URL(url, 'https://b.example').pathname}`];
    if (!hit) return { ok: false, status: 404, json: async () => ({}) };
    const [status, body] = hit;
    return { ok: status < 400, status, json: async () => body };
  };
  return { f, calls };
}
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };

describe('the real client follows the contract', () => {
  test('session: the code is exchanged for a token, kept in the storage, and sent as Authorization: Bearer; no cookie is sent', async () => {
    const { f, calls } = fakeFetch({ 'POST /api/session': [200, { token: 'tok-1' }], 'GET /api/me': [200, { login: 'jana' }] });
    const st = memory();
    const api = A.createApi({ base: 'https://b.example', fetch: f, storage: st });
    assert.equal(api.hasSession(), false);
    await api.exchangeCode('abc');
    assert.deepEqual(JSON.parse(calls[0].init.body), { code: 'abc' });
    assert.equal(calls[0].init.headers.Authorization, undefined, 'no token yet');
    assert.deepEqual(await api.me(), { login: 'jana' });
    assert.equal(calls[1].init.headers.Authorization, 'Bearer tok-1');
    for (const c of calls) assert.equal(c.init.credentials, 'omit');
    assert.equal(st.m.get(A.SESSION_KEY), 'tok-1');
    assert.equal(A.createApi({ base: 'https://b.example', fetch: f, storage: st }).hasSession(), true, 'a reload of the tab keeps the session');
  });
  test('401 on /me = signed out: the token is forgotten; another error is thrown', async () => {
    const st = memory(); st.setItem(A.SESSION_KEY, 'old');
    const api = A.createApi({ fetch: fakeFetch({ 'GET /api/me': [401, {}] }).f, storage: st });
    assert.equal(await api.me(), null);
    assert.equal(api.hasSession(), false); assert.equal(st.m.has(A.SESSION_KEY), false);
    await assert.rejects(A.createApi({ fetch: fakeFetch({ 'GET /api/me': [500, {}] }).f }).me(), (e) => e.status === 500);
  });
  test('every call: the method, the path and the body of the contract; the starting code is only in the body of the PUT', async () => {
    const t = { 'GET /api/projects/shop/lookup': [200, { exists: true, fromTemplate: true, appInstalled: false, installUrl: 'https://github.com/apps/x' }], 'POST /api/projects': [200, { url: 'https://github.com/jana/shop/issues/1' }], 'PUT /api/projects/shop/secret': [204, null], 'GET /api/projects/shop/progress': [200, { steps: [], pulpitUrl: '' }] };
    const { f, calls } = fakeFetch(t);
    const st = memory(); st.setItem(A.SESSION_KEY, 'tok-2');
    const api = A.createApi({ base: 'https://b.example/', fetch: f, storage: st });
    assert.equal((await api.lookup('shop')).exists, true);
    await api.createProject('shop', { projectLanguage: 'cs' });
    assert.equal(await api.putSecret('shop', 'https://claude.ai/r/1', CODE), null);
    await api.progress('shop');
    assert.deepEqual(calls.map((c) => `${c.init.method} ${new URL(c.url).pathname}`), Object.keys(t));
    assert.deepEqual(JSON.parse(calls[1].init.body), { repo: 'shop', answers: { projectLanguage: 'cs' } });
    assert.deepEqual(JSON.parse(calls[2].init.body), { routineUrl: 'https://claude.ai/r/1', token: CODE });
    for (const c of calls) { assert.ok(c.url.startsWith('https://b.example/api/')); assert.ok(!c.url.includes(CODE), 'never in a URL'); assert.equal(c.init.headers.Authorization, 'Bearer tok-2'); }
    for (const c of [calls[0], calls[1], calls[3]]) assert.ok(!String(c.init.body ?? '').includes(CODE));
    assert.equal(st.m.size, 1, 'the only thing stored is the session token');
    assert.ok(![...st.m.values()].some((v) => v.includes(CODE)));
  });
  test('a repository name is encoded in the path; the login is a navigation to /api/login', async () => {
    const { f, calls } = fakeFetch({});
    const api = A.createApi({ base: 'https://b.example', fetch: f });
    await api.lookup('a/b?c').catch(() => {});
    assert.equal(new URL(calls[0].url).pathname, '/api/projects/a%2Fb%3Fc/lookup');
    assert.equal(api.loginUrl(), 'https://b.example/api/login');
  });
  test('mutation: without the Bearer header the contract test notices', async () => {
    const bad = mutant('api', "if (token) headers.Authorization = 'Bearer ' + token;", '');
    const { f, calls } = fakeFetch({ 'GET /api/me': [200, { login: 'x' }] });
    const st = memory(); st.setItem(A.SESSION_KEY, 'tok');
    await bad.createApi({ fetch: f, storage: st }).me();
    assert.equal(calls[0].init.headers.Authorization, undefined);
  });
  test('mutation: with cookies on (credentials not omitted) the session would no longer be "without a cookie"', async () => {
    const bad = mutant('api', "credentials: 'omit'", "credentials: 'include'");
    const { f, calls } = fakeFetch({ 'GET /api/me': [200, { login: 'x' }] });
    await bad.createApi({ fetch: f }).me();
    assert.equal(calls[0].init.credentials, 'include');
  });
});

describe('the fake backend (?demo=1) has the same shapes', () => {
  test('lookup -> repository, then the app; the secret is recorded without the code; progress advances to the dashboard link', async () => {
    const d = A.createDemoApi({ lookupAfter: 2, stepEvery: 1 });
    assert.deepEqual(Object.keys(await d.lookup('shop')).sort(), ['appInstalled', 'exists', 'fromTemplate', 'installUrl', 'installationId', 'private', 'scope']);
    assert.equal((await d.lookup('shop')).exists, true);
    const last = await d.lookup('shop');
    assert.equal(last.appInstalled, true); assert.equal(last.scope, 'selected'); assert.equal(last.installationId, 99);
    assert.deepEqual(await d.me(), { login: 'demo-user' });
    assert.ok((await d.createProject('shop', {}, {})).url.startsWith('https://'));
    assert.equal((await d.progress('shop')).pulpitUrl, '' , 'the first poll: the software is not set up yet');
    for (let i = 0; i < 4; i++) await d.progress('shop');
    const noSecret = await d.progress('shop');
    assert.deepEqual(noSecret.steps.map((s) => s.state), ['done', 'done', 'done', 'pending'], 'T50b: without `putSecret` (the Claude path) the step `secret` stays pending while the rest finishes');
    assert.ok(noSecret.pulpitUrl.startsWith('https://'));
    assert.equal(await d.putSecret('shop', 'https://claude.ai/r', CODE), null);
    assert.ok(!JSON.stringify(d.calls).includes(CODE), 'even the fake does not keep the code');
    let end;
    for (let i = 0; i < 8; i++) end = await d.progress('shop');
    assert.deepEqual(end.steps.map((s) => s.id), A.STEP_IDS);
    assert.ok(end.steps.every((s) => s.state === 'done') && end.pulpitUrl.startsWith('https://'));
  });
});

describe('the fake backend scenarios of ?demo=1&scenario= (T43)', () => {
  test('all: the app first sees ALL repositories, later only the selected one; errors: the first checks fail; expired: 401', async () => {
    const all = A.createDemoApi({ lookupAfter: 2, scenario: 'all' });
    const scopes = [];
    for (let i = 0; i < 9; i++) scopes.push((await all.lookup('shop')).scope);
    assert.deepEqual(scopes.slice(0, 3), [null, null, 'all']); assert.equal(scopes[8], 'selected');
    const err = A.createDemoApi({ lookupAfter: 2, scenario: 'errors' });
    for (let i = 0; i < 3; i++) await assert.rejects(err.lookup('shop'), (e) => e.status === undefined);
    await assert.rejects(err.lookup('shop'), (e) => e.status === 502 && e.code === 'installation');
    assert.equal((await err.lookup('shop')).exists, true);
    await assert.rejects(A.createDemoApi({ scenario: 'expired' }).lookup('shop'), (e) => e.status === 401);
  });
});

describe('OAuth return and the page glue', () => {
  const app = source('js/app.js');
  test('the fragment with the code is removed from the address BEFORE the code is exchanged', () => {
    const take = /function takeCode\(\) \{[\s\S]*?\n  \}/.exec(app)[0];
    assert.match(take, /replaceState/);
    assert.ok(take.indexOf('replaceState') < take.indexOf('return m[1]'));
    assert.ok(app.indexOf('var code = takeCode();') < app.indexOf('api.exchangeCode(code)'));
    assert.match(take, /\^#code=\(\[A-Za-z0-9\._~-\]\{1,200\}\)\$/, 'a strict shape, nothing else is taken from the fragment');
  });
  test('T50b: the page keeps no secret (no code field, no putSecret call) and the demo mode never reaches a real backend', () => {
    assert.doesNotMatch(app, /putSecret|data-field="token"|routineUrl/);
    assert.match(app, /demo \? A\.createDemoApi/);
  });
  test('the answers go through buildAnswers only (the form fields); the backend refuses any other key, so there is no `idea` next to them', () => {
    assert.match(app, /var answers = M\.buildAnswers\(state\);/);
    assert.match(app, /api\.createProject\(name, answers\)/);
    assert.doesNotMatch(app, /buildIdea|idea:/);
  });
  test('the block of the idea is read by the existing parser BEFORE anything is sent', () => {
    const finish = /function finishClaude\(\) \{[\s\S]*?\n  \}/.exec(app)[0];
    assert.ok(finish.indexOf('advisor.parse(answers.advisor') < finish.indexOf('api.createProject'));
  });
});

describe('workflow pages.yml', () => {
  const wf = readFileSync(join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  const code = wf.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  test('triggers: a merge into main that touches the wizard, or by hand; never a pull request', () => {
    assert.match(code, /^on:\n {2}push:\n {4}branches: \[main\]\n {4}paths:\n/m);
    assert.match(code, /workflow_dispatch:/);
    assert.doesNotMatch(code, /pull_request|issue_comment|pull_request_target/);
  });
  test('least privilege: nothing by default, build reads only, deploy has pages + id-token only; actions pinned; no secret; the deploy is opt-in', () => {
    assert.match(code, /^permissions: \{\}$/m);
    assert.match(code, /build:[\s\S]*?permissions:\n {6}contents: read\n {4}steps:/);
    assert.match(code, /deploy:[\s\S]*?permissions:\n {6}pages: write\n {6}id-token: write\n/);
    assert.deepEqual(unpinned(wf), []);
    assert.doesNotMatch(code, /secrets\./);
    assert.match(code, /deploy:\n {4}needs: build\n {4}if: \$\{\{ vars\.WIZARD_PAGES == 'on' \}\}/);
    assert.match(code, /persist-credentials: false/);
    assert.match(code, /node scripts\/wizard\/stage\.mjs _site\/wizard/);
    assert.match(code, /concurrency:\n {2}group: pages-wizard\n {2}cancel-in-progress: false/);
  });
});
