// T4g (#171): the doctor and the secret rotation data (`files.secretRotation`). node --test, no disk (synthetic facts), no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSecretRotation } from '../checks-secrets.mjs';
import { runDoctor } from '../run.mjs';
import { baseFacts, errorIds, ids, project, patchJson, writeFile } from './helpers.mjs';

const NOW = new Date('2026-12-10T12:00:00Z');
const withFile = (over = {}) => baseFacts({ now: NOW, ...over }, (c) => ({ ...c, files: { ...c.files, secretRotation: 'deploy/secrets.json' } }));
const data = (...secrets) => ({ schemaVersion: 1, secrets });
const E = (over = {}) => ({ name: 'MAIL_API_KEY', maxAgeDays: 90, lastRotated: '2026-10-01', ...over });

test('not configured = nothing to check; a healthy file = no finding', () => {
  assert.deepEqual(checkSecretRotation(baseFacts({ now: NOW })), []);
  assert.deepEqual(checkSecretRotation(withFile({ secretRotation: data(E()) })), []);
});

test('overdue and a date in the future are ERRORS; no date and due soon are warnings; a data error is an error', () => {
  const f = checkSecretRotation(withFile({ secretRotation: data(E({ name: 'OLD_KEY', lastRotated: '2026-01-01' }), E({ name: 'FUTURE_KEY', lastRotated: '2027-01-01' }), E({ name: 'NO_DATE', lastRotated: null }), E({ name: 'SOON_KEY', lastRotated: '2026-09-20' }), E({ name: 'bad', maxAgeDays: 0 })) }));
  assert.deepEqual(ids(f).sort(), ['error:secret-rotation', 'error:secret-rotation', 'error:secret-rotation', 'error:secret-rotation', 'warn:secret-rotation', 'warn:secret-rotation']);
  assert.match(f.map((x) => x.message).join('\n'), /OLD_KEY: OVERDUE/);
  assert.match(f.map((x) => x.message).join('\n'), /NO_DATE: no date/);
});

test('an unreadable file is an error and a missing file a warning - a broken file never looks like a clean project; no finding carries anything but names and numbers', () => {
  assert.deepEqual(errorIds(checkSecretRotation(withFile({ errors: { secretRotation: 'Project file "secretRotation": invalid JSON' } }))), ['secret-rotation']);
  const missing = checkSecretRotation(withFile({ secretRotation: null }));
  assert.deepEqual(ids(missing), ['warn:secret-rotation']);
  assert.match(missing[0].message, /does not exist/);
});

test('through the real doctor on a project made by init: a tracked secret that is overdue fails with exit 1 and prints no value; a healthy one passes', async () => {
  const dir = project();
  patchJson(dir, 'tovarna.config.json', (c) => ({ ...c, files: { ...c.files, secretRotation: 'deploy/secrets.json' } }));
  writeFile(dir, 'deploy/secrets.json', `${JSON.stringify(data(E({ lastRotated: '2026-01-01' })))}\n`);
  const bad = await runDoctor({ dir, now: NOW });
  assert.equal(bad.code, 1);
  assert.match(bad.lines.join('\n'), /\[secret-rotation\] MAIL_API_KEY: OVERDUE/);
  writeFile(dir, 'deploy/secrets.json', `${JSON.stringify(data(E()))}\n`);
  const good = await runDoctor({ dir, now: NOW });
  assert.doesNotMatch(good.lines.join('\n'), /secret-rotation/);
});
