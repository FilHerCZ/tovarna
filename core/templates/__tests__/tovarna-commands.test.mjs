// T2i3: templates call the tovarna CLI as `{{tovarnaBin}} <subcommand>` (never the old core/…/bin/*.mjs form, no `→ #13` marker),
// and every such subcommand exists in bin/tovarna.mjs (plain ones) or bin/commands/*.mjs.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '../render.mjs';
import { ROOT, sampleContext, templateFiles } from './sample.mjs';

const files = templateFiles();
const BIN_SRC = readFileSync(join(ROOT, 'bin', 'tovarna.mjs'), 'utf8');
/** Subcommand -> true when the CLI really dispatches it (`init`/`sync`/`doctor` inline, the others via `ASYNC` + bin/commands/<name>.mjs). */
const exists = (cmd) => (['init', 'sync', 'doctor'].includes(cmd) ? BIN_SRC.includes(`'${cmd}'`) || BIN_SRC.includes(`tovarna ${cmd}`) : existsSync(join(ROOT, 'bin', 'commands', `${cmd}.mjs`)) && new RegExp(`['"]?${cmd}['"]?\\s*:`).test(BIN_SRC));

describe('tovarna subcommands in templates', () => {
  test('no `→ #13` marker is left (the CLI exists)', () => {
    assert.deepEqual(files.filter((f) => /→\s*#13/.test(f.text)).map((f) => f.path), []);
  });
  test('no template names the old `core/…/bin/{chat-ok,require,touches-scope}.mjs` form', () => {
    assert.deepEqual(files.filter((f) => /(chat-ok|require|touches-scope)\.mjs/.test(f.text)).map((f) => f.path), []);
  });
  test('every `{{tovarnaBin}} <subcommand>` names an existing subcommand', () => {
    const used = files.flatMap((f) => [...f.text.matchAll(/\{\{tovarnaBin\}\}\s+([a-z][a-z-]*)/g)].map((m) => ({ file: f.path, cmd: m[1] })));
    assert.ok(used.length >= 4, 'the templates should call chat-ok (2x), approval require and touches-scope');
    assert.deepEqual(used.filter((u) => !exists(u.cmd)).map((u) => `${u.file}: ${u.cmd}`), []);
    assert.deepEqual([...new Set(used.map((u) => u.cmd))].sort(), ['approval', 'chat-ok', 'profile', 'touches-scope']);
  });
  test('the variable renders to the CLI of the pinned checkout (an existing file in bin/)', () => {
    const ctx = sampleContext();
    assert.equal(ctx.tovarnaBin, `node ${ctx.tovarnaDir}/bin/tovarna.mjs`);
    assert.ok(existsSync(join(ROOT, 'bin', 'tovarna.mjs')));
    const text = render('{{tovarnaBin}} chat-ok 1', ctx, 't');
    assert.equal(text, `node ${ctx.tovarnaDir}/bin/tovarna.mjs chat-ok 1`);
  });
});
