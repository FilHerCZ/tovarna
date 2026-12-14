// T9f (#245): `init --sessions claude-routines` writes the role map (names only); an existing map is never overwritten.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDotenv } from '#core/dispatch/actions-state.mjs';
import { mergeRoutinesOptions, envNamesOf } from '#core/setup/routines.mjs';
import { initIn, tmp, read } from './helpers.mjs';

const KEY = 'sessions-claude-routines';
const OWNERS = ['implementator-sonnet', 'recenzent-a']; // T10c: the ENABLED roles of the starter data (the others are switched off and need no variables)
const ROLES = [...OWNERS, 'zadavatel-sonnet']; // T10h: the idea role shares the Routine (and the variables) of the reviewer A: it has an entry in the map, but no variables of its own

describe('init --sessions claude-routines (T9f)', () => {
  test('writes id + token variable names for every role of deploy/dispatch.json, without values and without a refused prefix', () => {
    const dir = tmp();
    const r = initIn(dir, '--sessions', 'claude-routines');
    assert.equal(r.code, 0, r.lines.join('\n'));
    const o = JSON.parse(read(dir, 'tovarna.config.json')).adapterOptions[KEY];
    assert.deepEqual(Object.keys(o.routines), ROLES);
    assert.deepEqual(Object.keys(o.tokenEnvByRole), ROLES);
    const dispatchRoles = Object.entries(JSON.parse(read(dir, 'deploy/dispatch.json')).routines).filter(([, r]) => r.enabled !== false).map(([k]) => k);
    assert.deepEqual(Object.keys(o.routines), dispatchRoles);
    assert.equal(o.routines['zadavatel-sonnet'], o.routines['recenzent-a'], 'a shared Routine = the same id variable');
    assert.equal(o.tokenEnvByRole['zadavatel-sonnet'], o.tokenEnvByRole['recenzent-a'], 'and the same token variable');
    const names = [...OWNERS.map((r) => o.routines[r]), ...OWNERS.map((r) => o.tokenEnvByRole[r])];
    assert.equal(new Set(names).size, names.length);
    for (const n of [...Object.values(o.routines), ...Object.values(o.tokenEnvByRole)]) {
      assert.match(n, /^ROUTINE_[A-Z0-9_]+_(ID|TOKEN)$/);
      assert.deepEqual(parseDotenv(`${n}=x`).problems, [], `${n} must be accepted by the Dispatcher`);
    }
    assert.ok(r.lines.some((l) => /tovarna routines/.test(l)));
    assert.doesNotMatch(read(dir, 'tovarna.config.json'), /trig_|sk-ant-/);
  });
  test('other session adapters get no routines map', () => {
    const dir = tmp();
    assert.equal(initIn(dir, '--sessions', 'copilot').code, 0);
    assert.equal(JSON.parse(read(dir, 'tovarna.config.json')).adapterOptions[KEY], undefined);
  });
  test('an existing config (with an edited map) is a conflict: exit 1, nothing overwritten', () => {
    const dir = tmp();
    assert.equal(initIn(dir, '--sessions', 'claude-routines').code, 0);
    const file = join(dir, 'tovarna.config.json');
    const cfg = JSON.parse(readFileSync(file, 'utf8'));
    cfg.adapterOptions[KEY].routines['recenzent-a'] = 'MY_OWN_NAME';
    writeFileSync(file, JSON.stringify(cfg, null, 2));
    const before = readFileSync(file, 'utf8');
    assert.equal(initIn(dir, '--sessions', 'claude-routines').code, 1);
    assert.equal(readFileSync(file, 'utf8'), before);
  });
  test('mergeRoutinesOptions keeps every existing entry and only adds the missing roles', () => {
    const merged = mergeRoutinesOptions({ routines: { a: 'MINE_A' }, tokenEnv: 'MY_TOKEN' }, ['a', 'b']);
    assert.equal(merged.routines.a, 'MINE_A');
    assert.equal(merged.routines.b, envNamesOf('b').id);
    assert.equal(merged.tokenEnv, 'MY_TOKEN');
    assert.equal(merged.tokenEnvByRole.a, envNamesOf('a').token);
  });
});
