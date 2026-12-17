// T3a: structure of the reusable workflow tovarna-codex-session.yml and its caller template (text based, no YAML parser, like the other workflow tests).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { TEMPLATE_DIR, WF_DIR, effectivePermissions, jobsOf, permissionsAt, read, runBlocks, stripComments, usesOf } from './wf-helpers.mjs';

const wf = read(join(WF_DIR, 'tovarna-codex-session.yml'));
const tpl = read(join(TEMPLATE_DIR, 'codex-session.yml'));
const code = stripComments(wf);
const jobs = jobsOf(wf);
const CODEX_ACTION = 'openai/codex-action@7c536bb5d85a1862fb9196883f1e73ac7f857114';

describe('shape', () => {
  test('workflow_call only, `permissions: {}` at the top, no own trigger / concurrency / run-name / inherit / id-token / write-all', () => {
    assert.match(code, /^on:\n {2}workflow_call:/m);
    assert.doesNotMatch(code, /\n {2}(push|pull_request|pull_request_target|schedule|workflow_dispatch):/);
    assert.match(code, /^permissions: \{\}$/m);
    assert.doesNotMatch(code, /^concurrency:|^run-name:|secrets:\s*inherit|id-token|write-all|read-all/m);
  });
  test('jobs are prepare, claim, codex, publish', () => assert.deepEqual(Object.keys(jobs), ['prepare', 'claim', 'codex', 'publish']));
  test('prepare carries the guard: dispatch, default branch, repository, first attempt, a non-empty environment (an empty one = refused); the others depend on it', () => {
    const g = /\n {4}if: (.+)\n/.exec(jobs.prepare ? `\n${jobs.prepare}` : '')[1];
    for (const part of ["github.event_name == 'workflow_dispatch'", "github.ref == format('refs/heads/{0}', inputs.default-branch)", 'github.repository == inputs.repo', 'github.run_attempt == 1', "inputs.codex-environment != ''"]) assert.ok(g.includes(part), part);
    assert.match(jobs.claim, /needs: prepare/); assert.match(jobs.codex, /needs: \[prepare, claim\]/); assert.match(jobs.publish, /needs: codex/);
  });
});

describe('permissions job by job', () => {
  const eff = effectivePermissions(wf);
  test('prepare: contents read + issues read; claim: issues write only; codex: contents read only; publish: contents + pull-requests + issues write', () => {
    assert.deepEqual(eff.prepare, { contents: 'read', issues: 'read' });
    assert.deepEqual(eff.claim, { issues: 'write' });
    assert.deepEqual(eff.codex, { contents: 'read' });
    assert.deepEqual(eff.publish, { contents: 'write', 'pull-requests': 'write', issues: 'write' });
  });
  test('the caller job grants exactly the union (a called workflow may not ask for more)', () => assert.deepEqual(permissionsAt(tpl.split('\n').map((l) => l).join('\n'), 4), { contents: 'write', 'pull-requests': 'write', issues: 'write' }));
});

describe('the Codex job holds no GitHub token and no write', () => {
  const c = jobs.codex;
  test('no github.token / GH_TOKEN / secrets.GITHUB_TOKEN anywhere in the job; checkout keeps no credentials', () => {
    assert.doesNotMatch(stripComments(c), /github\.token|GH_TOKEN|GITHUB_TOKEN|secrets\.(?!OPENAI_API_KEY)/);
    for (const m of stripComments(c).matchAll(/uses: actions\/checkout@[0-9a-f]{40}\n((?: {10}.+\n)+)/g)) assert.match(m[1], /persist-credentials: false/);
  });
  test('Codex steps: action pinned to the v1.15 commit, permission-profile `:workspace`, safety-strategy drop-sudo only, never unsafe / read-only', () => {
    const uses = usesOf(c).filter((u) => u.startsWith('openai/'));
    assert.deepEqual(uses, [CODEX_ACTION, CODEX_ACTION]);
    const strategies = [...stripComments(c).matchAll(/safety-strategy:\s*(\S+)/g)].map((m) => m[1]);
    assert.equal(strategies.length, 2);
    for (const s of strategies) assert.ok(['drop-sudo', 'unprivileged-user'].includes(s), s);
    assert.doesNotMatch(c, /\bunsafe\b|read-only/);
    assert.equal([...stripComments(c).matchAll(/permission-profile:\s*(\S+)/g)].filter((m) => m[1] === "':workspace'").length, 2);
  });
  test('the OpenAI key is read only by the api-key step (an environment secret), only there', () => {
    assert.equal([...stripComments(wf).matchAll(/secrets\.OPENAI_API_KEY/g)].length, 1);
    assert.match(c, /name: Codex \(OpenAI API key\)\n {8}id: codex_key\n {8}if: \$\{\{ inputs\.auth == 'api-key' \}\}/);
    assert.match(c, /environment: \$\{\{ inputs\.codex-environment \}\}/);
  });
  test('.git is moved out of the workspace before Codex runs and the patch is made from it with hooks / fsmonitor / ext-diff / textconv off', () => {
    const i = c.indexOf('mv work/.git'); const j = c.indexOf('openai/codex-action'); const k = c.indexOf('Make the patch');
    assert.ok(i > 0 && i < j && j < k);
    assert.match(c, /GIT_DIR="\$RUNNER_TEMP\/gitdir"/);
    for (const flag of ['core.hooksPath=/dev/null', 'core.fsmonitor=false', '--no-ext-diff', '--no-textconv']) assert.ok(c.includes(flag), flag);
  });
  test('ChatGPT auth: a hosted runner is refused in prepare, the home must be outside the checkout, mode 700, auth.json mode 600', () => {
    assert.match(jobs.prepare, /auth chatgpt needs a self-hosted runner/);
    for (const part of ['outside the checkout', '= "700"', '= "600"']) assert.ok(c.includes(part), part);
  });
});

describe('inputs never reach a shell', () => {
  test('no `${{ inputs.* }}` / event data inside any run block (only through env)', () => {
    for (const [id, block] of Object.entries(jobs)) for (const r of runBlocks(block)) assert.doesNotMatch(String(r.text ?? r), /\$\{\{/, id);
  });
  test('inputs are validated: issue number, role, tier, kod (32 hex or empty), runs-on, auth', () => {
    for (const re of ['^[1-9][0-9]{0,9}$', '^[a-z][a-z0-9-]{0,30}$', 'small|medium|large', '^[0-9a-f]{32}$', 'chatgpt)', 'api-key)']) assert.ok(jobs.prepare.includes(re), re);
  });
  test('model comes from the config of the DEFAULT branch checkout; a tier without a model is refused (no model name in tovarna)', () => {
    assert.match(jobs.prepare, /models\?\.\[process\.env\.TIER\]/);
    assert.match(jobs.prepare, /is not set in tovarna\.config\.json of the default branch/);
    assert.doesNotMatch(code, /gpt-|\bo[0-9]-|codex-mini/i);
  });
});

describe('publish: data in, protected paths out, never merges', () => {
  const p = jobs.publish;
  test('refuses workflows, tovarna control files (config + files.*), links and submodules; resets and comments on refusal', () => {
    for (const part of ['.github/*', 'tovarna.config.json', 'Object.values(c.files', '120000|160000', 'git reset -q --hard', 'the patch touches protected paths']) assert.ok(p.includes(part), part);
  });
  test('the patch is applied only as data (git apply), no script / action of the project runs; an empty patch is a failed run with a comment, not a PR', () => {
    assert.match(p, /git apply --index result\/changes\.patch/);
    assert.doesNotMatch(p, /npm |node result|bash result|sh result|\.\/result/);
    assert.match(p, /nic nezměnila/);
  });
  test('draft PR into the default branch with `Refs #N`, comment `## REPORT pro Chat`, final message redacted and cut, labels like a Claude session; no merge anywhere', () => {
    for (const part of ['-F draft=true', 'Refs #%s', '## REPORT pro Chat', 'head -c 20000', 's/github_pat_', 's/\\bsk-', 'prompt:review'.replace('prompt:review', 'LABEL_REVIEW'), 'LABEL_RUNNING', 'LABEL_READY']) assert.ok(p.includes(part), part);
    assert.doesNotMatch(code, /\/merge|merge_method|gh pr merge|auto_merge|enable-auto/);
    assert.match(p, /Generated-By: OpenAI Codex/);
  });
  test('the branch is `codex/issue-<N>-<run_id>`, the other jobs run on GitHub-hosted runners, only the Codex job takes the caller runner', () => {
    assert.match(p, /branch="codex\/issue-\$ISSUE-\$GITHUB_RUN_ID"/);
    for (const id of ['prepare', 'claim', 'publish']) assert.match(jobs[id], /runs-on: \$\{\{ fromJSON\(inputs\.runs-on-hosted\) \}\}/);
    assert.match(jobs.codex, /runs-on: \$\{\{ fromJSON\(inputs\.runs-on\) \}\}/);
  });
});

describe('pins', () => {
  test('every third-party action is pinned to a full SHA (the same pins as ci.yml for checkout)', () => {
    for (const u of usesOf(wf)) assert.match(u, /@[0-9a-f]{40}$/, u);
    const ci = read(join(WF_DIR, 'ci.yml'));
    assert.ok(ci.includes('actions/checkout@93cb6efe18208431cddfb8368fd83d5badbf9bfd') && wf.includes('actions/checkout@93cb6efe18208431cddfb8368fd83d5badbf9bfd'));
    assert.match(wf, /NPM_CONFIG_IGNORE_SCRIPTS: 'true'/);
  });
});

describe('caller template', () => {
  test('workflow_dispatch only with issue / role / tier / kod, `permissions: {}`, one session per issue, same inputs as the reusable workflow', () => {
    const c = stripComments(tpl);
    assert.match(c, /^on:\n {2}workflow_dispatch:/m);
    assert.doesNotMatch(c, /\n {2}(push|pull_request|pull_request_target|schedule):|\$\{\{ secrets|secrets:/);
    assert.match(c, /group: codex-issue-\$\{\{ inputs\.issue \}\}/);
    assert.match(c, /uses: moodal-sro\/tovarna\/\.github\/workflows\/tovarna-codex-session\.yml@__TOVARNA_REF__/);
    const declared = [...wf.matchAll(/^ {6}([a-z-]+): \{/gm)].map((m) => m[1]);
    for (const k of ['repo', 'default-branch', 'runs-on', 'auth', 'codex-home', 'codex-environment', 'issue', 'role', 'tier', 'kod']) assert.ok(declared.includes(k), k);
    for (const m of c.matchAll(/^ {6}([a-z-]+): /gm)) if (!['issue', 'role', 'tier', 'kod', 'repo', 'default-branch', 'runs-on', 'auth', 'codex-home', 'codex-environment', 'runs-on-hosted', 'contents', 'pull-requests', 'issues'].includes(m[1])) assert.fail(`unknown input ${m[1]}`);
  });
});
