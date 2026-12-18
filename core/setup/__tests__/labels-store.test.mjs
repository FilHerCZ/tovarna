// T18e (#400): the setup creates the label `tovarna:store` (the store-release issue form uses it). OFFLINE: a fake `gh` (fake-gh.mjs), nothing leaves the process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSetup } from '../run.mjs';
import { STORE_LABEL, wantedLabels } from '../steps/labels.mjs';
import { FIXTURE_PROJECT } from '#core/fixtures/project.mjs';
import { ANSWERS, DATE, SECRET, fakeGithub, noDoctor, project } from './fake-gh.mjs';

const gh = (fake) => ({ exec: fake.exec, yes: true, canConfirm: false, readSecret: async () => SECRET, confirm: async () => true, date: DATE });
const run = (dir, fake) => runSetup({ raw: { ...ANSWERS }, dir, skipRepoCheck: true, doctor: noDoctor, env: {}, github: gh(fake) });
/** POST calls that create a label with this name (the body is the JSON of `--input`). */
const creates = (fake, name) => fake.calls.filter((c) => c.args[0] === 'api' && c.args.includes('/repos/acme/demo/labels') && c.args.includes('POST') && JSON.parse(c.input ?? '{}').name === name);

test('wantedLabels: the store label is one of the factory labels (the form issue gets its label)', () => {
  assert.equal(STORE_LABEL, 'tovarna:store');
  assert.ok(wantedLabels(FIXTURE_PROJECT).names.includes('tovarna:store'));
});

test('setup creates tovarna:store once; a second run creates nothing (idempotence)', async () => {
  const f = fakeGithub();
  const r = await run(project(), f);
  assert.equal(r.code, 0, r.lines.join('\n'));
  assert.equal(creates(f, 'tovarna:store').length, 1, 'created on the first run');
  assert.ok(f.st.labels.includes('tovarna:store'));
  const g = fakeGithub({ labels: f.st.labels });
  await run(project(), g);
  assert.equal(creates(g, 'tovarna:store').length, 0, 'an existing label is never created again');
});

test('an existing tovarna:store (any letter case) is not created again', async () => {
  const f = fakeGithub({ labels: ['Tovarna:Store'] });
  await run(project(), f);
  assert.equal(creates(f, 'tovarna:store').length, 0);
});
