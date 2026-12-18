// T9a (issue #233): the release plan checks the references and prints commands; it never pushes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { releasePlan, selfRefs, tagsOf } from '../plan.mjs';
import { repoOfRemote, stateOfRuns } from '../tag.mjs';

const SHA = '0123456789abcdef0123456789abcdef01234567';
const WF = { '.github/workflows/a.yml': 'jobs:\n  x:\n    steps:\n      - uses: acme/tovarna/actions/setup@v0\n      # - uses: acme/tovarna/actions/old@v9\n    uses: acme/tovarna/.github/workflows/b.yml@v0\n' };
const base = (o = {}) => ({ version: '0.1.0', notes: '## Pro uživatele\n- x', sha: SHA, files: WF, packageVersion: '0.1.0', main: { state: 'green' }, ...o });

test('tagsOf: X.Y.Z gives the full and the moving tag; anything else is null', () => {
  assert.deepEqual(tagsOf('0.1.0'), { tag: 'v0.1.0', major: 'v0' });
  assert.deepEqual(tagsOf('12.3.4'), { tag: 'v12.3.4', major: 'v12' });
  for (const v of ['v0.1.0', '0.1', '0.1.0-rc1', '', undefined]) assert.equal(tagsOf(v), null, String(v));
});

test('selfRefs reads uses: <owner>/tovarna/...@ref and ignores comments', () => {
  assert.deepEqual(selfRefs(WF), [{ file: '.github/workflows/a.yml', ref: 'v0' }, { file: '.github/workflows/a.yml', ref: 'v0' }]);
});

test('a consistent green release prints git tag / git push commands and nothing else', () => {
  const r = releasePlan(base());
  assert.equal(r.ok, true);
  assert.deepEqual(r.commands, ['git fetch origin main', `git tag -a v0.1.0 ${SHA} -m "tovarna 0.1.0"`, `git tag -f -a v0 ${SHA} -m "tovarna v0 -> 0.1.0"`, 'git push origin v0.1.0', 'git push --force origin v0']);
  assert.ok(r.commands.every((c) => c.startsWith('git ')), 'only git commands');
});

test('every problem blocks the commands', () => {
  const cases = {
    'a wrong moving ref': base({ files: { 'x.yml': '      - uses: acme/tovarna/actions/setup@v1\n' } }),
    'package.json differs from the release': base({ packageVersion: '0.2.0' }),
    'no references at all': base({ files: {} }),
    'main is red': base({ main: { state: 'red', detail: 'failure' } }),
    'main cannot be verified': base({ main: { state: 'unknown', detail: 'gh api failed' } }),
    'the tag already exists': base({ existingTags: ['v0.1.0'] }),
    'no commit': base({ sha: undefined }),
    'bad version': base({ version: 'v0.1' }),
  };
  for (const [name, input] of Object.entries(cases)) {
    const r = releasePlan(input);
    assert.equal(r.ok, false, name);
    assert.deepEqual(r.commands, [], name);
    assert.ok(r.lines.some((l) => l.startsWith('✗')), name);
  }
});

test('the plan is localized (cs) through t()', () => assert.match(releasePlan(base({ lang: 'cs' })).lines[0], /^Plán vydání tovarny v0\.1\.0/));

test('stateOfRuns: only finished successful runs are green; failures are red; the rest is unknown', () => {
  assert.equal(stateOfRuns(['success', 'skipped']).state, 'green');
  assert.equal(stateOfRuns(['success', 'failure']).state, 'red');
  assert.equal(stateOfRuns(['success', 'pending']).state, 'unknown');
  assert.equal(stateOfRuns([]).state, 'unknown');
});

test('repoOfRemote: https and ssh remotes', () => {
  assert.equal(repoOfRemote('https://github.com/acme/tovarna.git'), 'acme/tovarna');
  assert.equal(repoOfRemote('git@github.com:acme/tovarna.git'), 'acme/tovarna');
  assert.equal(repoOfRemote('https://example.com/x/y'), null);
});

test('the real repository: the references of tovarna itself and the default ref of generated workflows are the same release (v0 / v0.1.0)', async () => {
  const { readdirSync } = await import('node:fs');
  const root = new URL('../../../', import.meta.url);
  const files = Object.fromEntries(readdirSync(new URL('.github/workflows/', root)).filter((f) => f.endsWith('.yml')).map((f) => [f, readFileSync(new URL(`.github/workflows/${f}`, root), 'utf8')]));
  const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const r = releasePlan({ version, sha: SHA, files, packageVersion: version, main: { state: 'green' }, notes: '## For users\n- x' });
  assert.equal(r.ok, true, r.lines.join('\n'));
});
