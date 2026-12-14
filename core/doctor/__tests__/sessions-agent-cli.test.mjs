// T5b: doctor checks of the `agent-cli` sessions adapter (offline). Facts are synthetic; the patch is applied AFTER schema validation (the checks must hold on what the schema lets through).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSessionsAgentCli } from '../checks-sessions.mjs';
import { runInit } from '#core/init/init.mjs';
import { runDoctor } from '../run.mjs';
import { REPO_ROOT, baseFacts, errorIds, ids, tmp } from './helpers.mjs';

const OPTS = { agent: 'aider', agentVersion: '0.86.2', auth: 'api-key', apiKeyEnv: 'ANTHROPIC_API_KEY', agentEnvironment: 'agent-session', models: { small: 'm-s', medium: 'm-m', large: 'm-l' } };
const agentCli = (opts = {}) => {
  const facts = baseFacts({}, (c) => ({ ...c, adapters: { ...c.adapters, sessions: 'agent-cli' } }));
  const o = { ...OPTS, ...opts };
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  facts.config = { ...facts.config, adapterOptions: { ...facts.config.adapterOptions, 'sessions-agent-cli': o } };
  return facts;
};
const only = (f) => f.filter((x) => x.level === 'error');

describe('doctor: sessions agent-cli (offline)', () => {
  test('a healthy project (aider, verified) has no finding; opencode / gemini only the "experimental" warning; a project on another adapter has no finding; codex has none', () => {
    assert.deepEqual(checkSessionsAgentCli(agentCli()), []);
    for (const agent of ['opencode', 'gemini']) assert.deepEqual(ids(checkSessionsAgentCli(agentCli({ agent, apiKeyEnv: 'SOME_KEY' }))), ['warn:sessions-agent-cli-experimental'], agent);
    assert.deepEqual(checkSessionsAgentCli(baseFacts()), []);
    assert.deepEqual(checkSessionsAgentCli(agentCli({ agent: 'codex', agentVersion: undefined, apiKeyEnv: undefined })), []);
  });
  test('unknown or missing agent → error', () => {
    for (const agent of ['claude', 'x; id', undefined]) assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ agent }))), ['sessions-agent-cli-agent'], String(agent));
  });
  test('a package agent without an exact version → error (empty, range, tag); codex with a version → error', () => {
    for (const v of [undefined, '', 'latest', '^1.0.0', '1.0']) assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ agentVersion: v }))), ['sessions-agent-cli-version'], String(v));
    assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ agent: 'codex', agentVersion: '1.0.0', apiKeyEnv: undefined }))), ['sessions-agent-cli-version']);
  });
  test('missing environment → error; a missing model of a tier → error naming the tier, never a value', () => {
    assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ agentEnvironment: '' }))), ['sessions-agent-cli-environment']);
    const r = only(checkSessionsAgentCli(agentCli({ models: { small: 'm-s', medium: '' } })));
    assert.deepEqual(r.map((f) => f.id), ['sessions-agent-cli-models']);
    assert.match(r[0].message ?? r[0].text ?? JSON.stringify(r[0]), /medium, large/);
    assert.ok(!JSON.stringify(r).includes('m-s'));
  });
  test('api-key: the key variable is required (opencode / aider) and must not be a GitHub / runner / loader variable; gemini has a default', () => {
    assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ apiKeyEnv: undefined }))), ['sessions-agent-cli-key-env']);
    assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ apiKeyEnv: 'GITHUB_TOKEN' }))), ['sessions-agent-cli-key-env']);
    assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ agent: 'gemini', apiKeyEnv: undefined }))), []);
  });
  test('auth home needs a self-hosted runner and a home; an unknown auth is an error', () => {
    assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ auth: 'home', runsOn: 'ubuntu-24.04', agentHome: '/var/lib/a' }))), ['sessions-agent-cli-runner']);
    assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ auth: 'home', agentHome: undefined }))), ['sessions-agent-cli-home']);
    assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ auth: 'home', agentHome: '/var/lib/a' }))), []);
    assert.deepEqual(errorIds(checkSessionsAgentCli(agentCli({ auth: 'oidc' }))), ['sessions-agent-cli-auth']);
  });
  test('registered in the real run: a project made by `init --sessions agent-cli --agent opencode` reports the check (no crash)', async () => {
    const dir = tmp();
    const r = runInit({ dir, repo: 'acme/demo', tovarnaDir: REPO_ROOT, sessions: 'agent-cli', agent: 'opencode' });
    assert.equal(r.code, 0, r.lines.join('\n'));
    const d = await runDoctor({ dir, online: false, json: true, env: {} });
    const out = JSON.parse(d.lines.join('\n'));
    const found = (out.findings ?? out).map((f) => f.id);
    assert.ok(found.includes('sessions-agent-cli-experimental'), found.join(','));
  });
});
