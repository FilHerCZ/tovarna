// Wizard backend (worker/, T28d #468): PUT /api/projects/:repo/secret - who may write, what is written, and that the VALUE never leaks
// (console output of the whole request, the response, KV, every other request to GitHub). No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureConsole, harness, INSTALLATION_TOKEN, REPO_PUBLIC_KEY, ROUTINE_ID, ROUTINE_TOKEN, signIn, USER_TOKEN } from './worker-harness.mjs';

const ROUTINE_URL = `https://claude.ai/code/routines/${ROUTINE_ID}`;
const body = { routineUrl: ROUTINE_URL, token: ROUTINE_TOKEN };
const put = (h, token, b = body, opts = {}) => h.req('PUT', '/api/projects/proj/secret', { body: b, token, ...opts });
const secretWrites = (h) => h.github.calls.filter((c) => c.method === 'PUT' && c.url.includes('/actions/secrets/'));

test('an admin of a repository made from the template: 204, the secret is sealed with the key of the repository and written as TOVARNA_DISPATCH_ENV', async () => {
  const h = harness();
  const { token: session } = await signIn(h);
  const res = await put(h, session);
  assert.equal(res.status, 204);
  assert.equal(await res.text(), '');
  assert.deepEqual(h.sealed, [{ value: `ROUTINE_IMPLEMENTATOR_SONNET_ID=${ROUTINE_ID}\nROUTINE_IMPLEMENTATOR_SONNET_TOKEN=${ROUTINE_TOKEN}`, key: REPO_PUBLIC_KEY }]);
  const [w] = secretWrites(h);
  assert.equal(w.url, 'https://api.github.com/repos/alice/proj/actions/secrets/TOVARNA_DISPATCH_ENV');
  assert.deepEqual(JSON.parse(w.body), { encrypted_value: Buffer.from('sealed-1').toString('base64'), key_id: 'kid-1' });
  assert.equal(w.headers.Authorization, `Bearer ${INSTALLATION_TOKEN}`, 'the write uses the installation token, not the user token');
  const key = h.github.calls.find((c) => c.url.endsWith('/actions/secrets/public-key'));
  assert.equal(key.headers.Authorization, `Bearer ${INSTALLATION_TOKEN}`);
  const mint = h.github.calls.find((c) => c.url.endsWith('/app/installations/77/access_tokens'));
  assert.deepEqual(JSON.parse(mint.body), { repositories: ['proj'], permissions: { secrets: 'write' } }, 'one repository, secrets only');
  const who = h.github.calls.find((c) => c.url.endsWith('/repos/alice/proj'));
  assert.equal(who.headers.Authorization, `Bearer ${USER_TOKEN}`, 'admin + template are checked as the person');
});

test('the app not installed on the repository = 409, nothing is sealed or written', async () => {
  const h = harness({ gh: { installed: false } });
  const { token } = await signIn(h);
  const res = await put(h, token);
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'app-not-installed' });
  assert.equal(h.sealed.length, 0);
  assert.equal(secretWrites(h).length, 0);
});

test('the secret value appears in no console output, no response, no KV record and no request to GitHub', async () => {
  const h = harness();
  const { result, lines } = await captureConsole(async () => {
    const { token: session } = await signIn(h);
    const ok = await put(h, session);
    const bad = await put(h, session, { routineUrl: ROUTINE_URL, token: `${ROUTINE_TOKEN} x` });
    const denied = harness({ gh: { admin: false } });
    const c2 = (await signIn(denied)).token;
    const no = await put(denied, c2);
    return [ok, bad, no];
  });
  assert.ok(lines.length > 0, 'the run did log something');
  const texts = [lines.join('\n'), ...(await Promise.all(result.map((r) => r.text()))), ...result.flatMap((r) => [...r.headers.values()]), ...h.kv.store.values(), ...h.github.calls.map((c) => `${c.url} ${c.body ?? ''}`)];
  for (const t of texts) {
    assert.ok(!t.includes(ROUTINE_TOKEN), 'token leaked');
    assert.ok(!t.includes(ROUTINE_TOKEN.slice(7)), 'token body leaked');
  }
  assert.equal(result[1].status, 400);
});

test('not an admin of the repository = 403, nothing is sealed or written', async () => {
  const h = harness({ gh: { admin: false } });
  const { token: session } = await signIn(h);
  const res = await put(h, session);
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'not-admin' });
  assert.equal(h.sealed.length, 0);
  assert.equal(secretWrites(h).length, 0);
});

test('a repository not made from tovarna-start (other template or none) = 403', async () => {
  for (const template of ['someone/other-template', null]) {
    const h = harness({ gh: { template } });
    const { token: session } = await signIn(h);
    const res = await put(h, session);
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: 'not-from-template' });
    assert.equal(secretWrites(h).length, 0);
  }
});

test('the repository of another owner in the path = 400 (only repositories of the signed-in person)', async () => {
  const h = harness();
  const { token: session } = await signIn(h);
  assert.equal((await h.req('PUT', `/api/projects/${encodeURIComponent('mallory/proj')}/secret`, { body, token: session })).status, 400);
  assert.equal((await h.req('PUT', `/api/projects/${encodeURIComponent('alice/proj')}/secret`, { body, token: session })).status, 204);
});

test('values from the client: wrong host, a second id, an id-less address, a bad token shape or an extra field = 400 without echoing the value', async () => {
  const h = harness();
  const { token: session } = await signIn(h);
  const cases = [
    [{ ...body, routineUrl: `https://evil.example/${ROUTINE_ID}` }, 'routineUrl'],
    [{ ...body, routineUrl: `http://claude.ai/code/routines/${ROUTINE_ID}` }, 'routineUrl'],
    [{ ...body, routineUrl: `https://claude.ai/${ROUTINE_ID}/trig_second` }, 'routineUrl'],
    [{ ...body, routineUrl: 'https://claude.ai/code/routines' }, 'routineUrl'],
    [{ ...body, token: 'not-a-token' }, 'token'],
    [{ ...body, token: `${ROUTINE_TOKEN}\nEXTRA=1` }, 'token'],
    [{ ...body, extra: 'x' }, 'unknown-field'],
  ];
  for (const [b, error] of cases) {
    const res = await put(h, session, b);
    assert.equal(res.status, 400, error);
    assert.deepEqual(await res.json(), { error });
  }
  assert.equal(secretWrites(h).length, 0);
});

test('the fire endpoint address works as well', async () => {
  const h = harness();
  const { token: session } = await signIn(h);
  assert.equal((await put(h, session, { ...body, routineUrl: `https://api.anthropic.com/v1/claude_code/routines/${ROUTINE_ID}/fire` })).status, 204);
});

test('CSRF: another origin, no origin or a non-JSON body = refused before anything is read', async () => {
  const h = harness();
  const { token: session } = await signIn(h);
  assert.equal((await put(h, session, body, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await put(h, session, body, { origin: null })).status, 403);
  assert.equal((await put(h, session, 'routineUrl=x', { contentType: 'application/x-www-form-urlencoded' })).status, 415);
  assert.equal(secretWrites(h).length, 0);
});

test('without a session = 401; the stricter limit of the secret route = 429', async () => {
  const h = harness();
  assert.equal((await put(h, undefined)).status, 401);
  const tight = harness({ limits: { secret: false } });
  const { token: session } = await signIn(tight);
  assert.equal((await put(tight, session)).status, 429);
  assert.equal(secretWrites(tight).length, 0);
});
