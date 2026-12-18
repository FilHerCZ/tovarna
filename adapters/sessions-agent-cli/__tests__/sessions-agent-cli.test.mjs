// T5b: sessions-agent-cli. No network: every HTTP call goes through an injected fake fetch; credentials are synthetic and assembled at run time.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertSessionsAdapter, probeSessionsAdapter } from '#core/adapters/contract.mjs';
import { loadAdapters } from '#core/adapters/load.mjs';
import { SESSION_AGENTS } from '#core/init/init.mjs';
import { createSessionsAgentCli, create } from '../index.mjs';
import { AGENTS, AGENT_NAMES } from '../lib/constants.mjs';
import { readOptions } from '../lib/options.mjs';

const GH = ['gh', 'p'].join('') + '_SYNTHETIC0123456789abcdefgh';
const KOD = '0123456789abcdef0123456789abcdef';
const base = { agent: 'aider', agentVersion: '0.86.2', apiKeyEnv: 'ANTHROPIC_API_KEY', agentEnvironment: 'agent-session', models: { medium: 'm-med' }, roleTiers: { 'recenzent-b': 'large' } };
const cfg = (opts = {}) => ({ project: { repo: 'acme/app', defaultBranch: 'main' }, adapterOptions: { 'sessions-agent-cli': { ...base, ...opts } } });
const env = { AGENT_DISPATCH_TOKEN: GH };
const spy = (status = 204) => { const seen = []; const f = async (url, init) => { seen.push({ url, init }); return { status, json: async () => ({}), headers: new Map() }; }; f.seen = seen; return f; };
const mk = (fetchImpl, opts, e = env) => createSessionsAgentCli({ config: cfg(opts), env: e, fetchImpl, clock: () => new Date('2026-12-10T10:00:00Z').getTime() });

describe('contract and dispatch', () => {
  test('passes the sessions contract and the probe without network / environment; the loader finds it as `agent-cli`', async () => {
    const a = createSessionsAgentCli({ config: cfg(), env: new Proxy({}, { get() { throw new Error('env read in a probe'); } }), fetchImpl: () => { throw new Error('network in a probe'); } });
    assertSessionsAdapter(a, 'agent-cli');
    await probeSessionsAdapter(a);
    assert.equal(create(cfg()).name, 'agent-cli');
    const all = await loadAdapters({ adapters: { deploy: 'none', approve: 'none', notify: 'console', sessions: 'agent-cli' }, ...cfg() });
    assert.equal(all.sessions.name, 'agent-cli');
  });
  test('dispatches agent-session.yml on the default branch with issue / role / tier / kod only (the agent is NOT a dispatch input)', async () => {
    const f = spy(204);
    const r = await mk(f).fire({ routine: 'recenzent-b', payload: `#7 kod:${KOD}` });
    assert.deepEqual(r, { fired: true, started: true, http: 204, outcome: 'ceka' });
    const { url, init } = f.seen[0];
    assert.equal(url, 'https://api.github.com/repos/acme/app/actions/workflows/agent-session.yml/dispatches');
    assert.deepEqual(JSON.parse(init.body), { ref: 'main', inputs: { issue: '7', role: 'recenzent-b', tier: 'large', kod: KOD } });
    assert.equal(init.headers.Authorization, `Bearer ${GH}`);
  });
  test('bad payload, bad role, missing or malformed token: refused before any request', async () => {
    const f = spy();
    for (const p of ['7', '#0', `#7 kod:${KOD} x`, null]) assert.equal((await mk(f).fire({ routine: 'implementator', payload: p })).fired, false, String(p));
    assert.equal((await mk(f).fire({ routine: 'BAD', payload: '#7' })).fired, false);
    assert.match((await mk(f, {}, {}).fire({ routine: 'implementator', payload: '#7' })).error, /missing environment variable: AGENT_DISPATCH_TOKEN/);
    assert.match((await mk(f, {}, { AGENT_DISPATCH_TOKEN: 'x y' }).fire({ routine: 'implementator', payload: '#7' })).error, /does not look like a GitHub token/);
    assert.equal(f.seen.length, 0);
  });
  test('4xx = chyba, 5xx = nezname (same classes as the other sessions adapters)', async () => {
    const r4 = await mk(async () => ({ status: 422, json: async () => ({ message: 'no dispatch' }), headers: new Map() })).fire({ routine: 'implementator', payload: '#7' });
    const r5 = await mk(async () => ({ status: 503, json: async () => ({}), headers: new Map() })).fire({ routine: 'implementator', payload: '#7' });
    assert.deepEqual([r4.outcome, r5.outcome], ['chyba', 'nezname']);
  });
});

describe('options', () => {
  test('the allowlist is codex | opencode | gemini | aider and the init list is the same', () => {
    assert.deepEqual(AGENT_NAMES, ['codex', 'opencode', 'gemini', 'aider']);
    assert.deepEqual(SESSION_AGENTS, AGENT_NAMES);
  });
  test('unknown / missing agent is refused with the option path', () => {
    for (const agent of ['claude', 'rm -rf', '', undefined, 7]) assert.throws(() => readOptions({ config: cfg({ agent }) }), /agent/, String(agent));
  });
  test('a package agent needs an EXACT version (no range, tag, URL, empty); codex takes none', () => {
    for (const v of ['', 'latest', '^1.2.3', '1.2', '1.2.3-beta', 'git+https://x/y', '1.2.3 && id']) assert.throws(() => readOptions({ config: cfg({ agentVersion: v }) }), /agentVersion/, v);
    assert.equal(readOptions({ config: cfg() }).agentVersion, '0.86.2');
    assert.throws(() => readOptions({ config: cfg({ agent: 'codex', agentVersion: '1.0.0', apiKeyEnv: undefined }) }), /empty for codex/);
    assert.equal(readOptions({ config: cfg({ agent: 'codex', agentVersion: undefined, apiKeyEnv: undefined }) }).apiKeyEnv, 'OPENAI_API_KEY');
  });
  test('api-key needs a key variable name (default for codex / gemini, required for opencode / aider) that is not a GitHub / runner / loader variable', () => {
    assert.throws(() => readOptions({ config: cfg({ apiKeyEnv: undefined }) }), /apiKeyEnv/);
    assert.equal(readOptions({ config: cfg({ agent: 'gemini', apiKeyEnv: undefined }) }).apiKeyEnv, 'GEMINI_API_KEY');
    for (const v of ['GITHUB_TOKEN', 'GH_TOKEN', 'ACTIONS_RUNTIME_TOKEN', 'RUNNER_TEMP', 'NODE_OPTIONS', 'LD_PRELOAD', 'PATH', 'HOME', 'lower', 'A B']) assert.throws(() => readOptions({ config: cfg({ apiKeyEnv: v }) }), /apiKeyEnv/, v);
  });
  test('auth home needs a self-hosted runner and an absolute agentHome; hosted + home is refused; api-key may be hosted', () => {
    assert.throws(() => readOptions({ config: cfg({ auth: 'home', agentHome: '/var/lib/a/home', runsOn: 'ubuntu-24.04' }) }), /self-hosted/);
    assert.throws(() => readOptions({ config: cfg({ auth: 'home' }) }), /agentHome/);
    for (const h of ['relative', '/a/../b', '/a//b', '/a/b/']) assert.throws(() => readOptions({ config: cfg({ auth: 'home', agentHome: h }) }), /agentHome/, h);
    assert.deepEqual(readOptions({ config: cfg({ auth: 'home', agentHome: '/var/lib/a/home' }) }).runsOn, ['self-hosted', 'Linux']);
    assert.equal(readOptions({ config: cfg() }).runsOn, 'ubuntu-24.04');
    assert.throws(() => readOptions({ config: cfg({ auth: 'oidc' }) }), /auth/);
  });
  test('a model may carry a provider prefix (opencode `provider/model`)', () => { assert.equal(readOptions({ config: cfg({ models: { medium: 'prov/model-x' } }) }).models.medium, 'prov/model-x'); });
  test('models are project data (no model names in the adapter); an unknown tier / bad model / bad role tier is refused; a pasted secret is not echoed', () => {
    for (const a of Object.values(AGENTS)) assert.equal(JSON.stringify(a).match(/gpt|claude|gemini-\d/i), null);
    assert.deepEqual(readOptions({ config: cfg({ models: undefined }) }).models, {});
    for (const [k, v] of [['models', { huge: 'm' }], ['models', { small: 'a b' }], ['roleTiers', { x: 'giant' }], ['dispatchTokenEnv', GH]]) {
      try { readOptions({ config: cfg({ [k]: v }) }); assert.fail(k); } catch (e) { assert.ok(!e.message.includes('SYNTHETIC'), k); assert.match(e.message, /adapterOptions/); }
    }
  });
});

const LITERAL_RES = [/\bsk-[A-Za-z0-9_-]{16,}/, /\bgh[pousr]_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];
describe('no secret literals in the adapter sources', () => {
  test('adapter tree is clean', () => {
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
    for (const f of walk(join(import.meta.dirname, '..'))) {
      const text = readFileSync(f, 'utf8').replace(/[A-Za-z0-9_-]*SYNTHETIC[A-Za-z0-9]*/g, '');
      for (const re of LITERAL_RES) assert.doesNotMatch(text, re, f);
    }
  });
});
