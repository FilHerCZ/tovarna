// T10d: options, the staging of the site (empty build = skipped, the dashboard slot `tovarna/` is copied) and the contract of the adapter.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertDeployAdapter, probeDeployAdapter } from '#core/adapters/contract.mjs';
import { loadAdapters } from '#core/adapters/load.mjs';
import adapter from '../index.mjs';
import { DEFAULT_DIR, DEFAULT_UI_DIR, UI_TARGET, pathProblem, resolveOptions } from '../lib/options.mjs';
import { stagePages } from '../lib/stage.mjs';

const root = () => mkdtempSync(join(tmpdir(), 'pages-'));
const put = (r, rel, text = 'x') => { mkdirSync(join(r, rel, '..'), { recursive: true }); writeFileSync(join(r, rel), text); };

describe('options', () => {
  test('defaults and a valid override', () => {
    assert.deepEqual(resolveOptions({ config: {} }), { dir: DEFAULT_DIR, uiDir: DEFAULT_UI_DIR });
    assert.deepEqual(resolveOptions({ config: { adapterOptions: { 'deploy-pages': { dir: 'site/out', uiDir: 'ui' } } } }), { dir: 'site/out', uiDir: 'ui' });
  });
  test('a path that could publish the repository itself, leave the project or hold a secret is refused', () => {
    for (const bad of ['.', '..', '../x', '/etc', 'a/../b', '.git', '.github/workflows', 'node_modules/x', '.env', 'a b', 'a;b', '', 'a//b', './dist']) assert.notEqual(pathProblem(bad, 'dir'), null, JSON.stringify(bad));
    for (const ok of ['dist', 'build', 'public/site', '.tovarna/ui']) assert.equal(pathProblem(ok, 'dir'), null, ok);
    assert.throws(() => resolveOptions({ config: { adapterOptions: { 'deploy-pages': { dir: 'x', uiDir: 'x' } } } }), /different folders/);
    assert.throws(() => resolveOptions({ config: { adapterOptions: { 'deploy-pages': { dir: '..' } } } }), /adapterOptions\.deploy-pages\.dir/);
  });
});

describe('stagePages', () => {
  test('a build without a folder or with no file means no web: skipped, never an error', () => {
    const r = root();
    assert.deepEqual(stagePages({ root: r, dir: 'dist', uiDir: '.tovarna/ui' }), { deploy: false, reason: 'missing', ui: 'none', dir: 'dist' });
    mkdirSync(join(r, 'dist/sub'), { recursive: true });
    assert.equal(stagePages({ root: r, dir: 'dist', uiDir: '.tovarna/ui' }).reason, 'empty');
    assert.equal(existsSync(join(r, 'dist', UI_TARGET)), false, 'nothing is added to an empty build');
  });
  test('T10j: a project WITHOUT a web still publishes the dashboard (missing or empty build folder + a dashboard folder)', () => {
    const r = root();
    put(r, '.tovarna/ui/index.html', 'pulpit');
    assert.deepEqual(stagePages({ root: r, dir: 'dist', uiDir: '.tovarna/ui' }), { deploy: true, reason: null, ui: 'copied', dir: 'dist', webless: true });
    assert.equal(readFileSync(join(r, 'dist/tovarna/index.html'), 'utf8'), 'pulpit');
    const e = root();
    mkdirSync(join(e, 'dist/sub'), { recursive: true });
    put(e, '.tovarna/ui/index.html', 'pulpit');
    assert.deepEqual(stagePages({ root: e, dir: 'dist', uiDir: '.tovarna/ui' }), { deploy: true, reason: null, ui: 'copied', dir: 'dist', webless: true });
    // a project WITH a web is unchanged (no `webless` flag)
    const w = root();
    put(w, 'dist/index.html');
    put(w, '.tovarna/ui/index.html', 'pulpit');
    assert.equal('webless' in stagePages({ root: w, dir: 'dist', uiDir: '.tovarna/ui' }), false);
  });
  test('T10j: no web and no dashboard folder is still skipped; a dashboard folder that is a link or outside the project is not published', () => {
    const r = root();
    assert.equal(stagePages({ root: r, dir: 'dist', uiDir: '.tovarna/ui' }).deploy, false);
    const outside = root();
    put(outside, 'index.html', 'secret');
    const l = root();
    mkdirSync(join(l, '.tovarna'), { recursive: true });
    symlinkSync(outside, join(l, '.tovarna/ui'));
    const s = stagePages({ root: l, dir: 'dist', uiDir: '.tovarna/ui' });
    assert.deepEqual([s.deploy, s.reason], [false, 'missing']);
    assert.equal(existsSync(join(l, 'dist')), false, 'nothing is created for a refused slot');
  });
  test('the dashboard slot: `.tovarna/ui` is copied into the site as `tovarna/`', () => {
    const r = root();
    put(r, 'dist/index.html', '<h1>app</h1>');
    put(r, '.tovarna/ui/index.html', 'pulpit');
    put(r, '.tovarna/ui/assets/a.js', 'js');
    const s = stagePages({ root: r, dir: 'dist', uiDir: '.tovarna/ui' });
    assert.deepEqual(s, { deploy: true, reason: null, ui: 'copied', dir: 'dist' });
    assert.equal(readFileSync(join(r, 'dist/tovarna/index.html'), 'utf8'), 'pulpit');
    assert.equal(readFileSync(join(r, 'dist/tovarna/assets/a.js'), 'utf8'), 'js');
    assert.equal(readFileSync(join(r, 'dist/index.html'), 'utf8'), '<h1>app</h1>');
  });
  test('no dashboard folder = published without the slot; an own `tovarna/` of the build is never overwritten', () => {
    const r = root();
    put(r, 'dist/index.html');
    assert.equal(stagePages({ root: r, dir: 'dist', uiDir: '.tovarna/ui' }).ui, 'none');
    put(r, '.tovarna/ui/index.html', 'pulpit');
    put(r, 'dist/tovarna/own.html', 'mine');
    assert.equal(stagePages({ root: r, dir: 'dist', uiDir: '.tovarna/ui' }).ui, 'exists');
    assert.equal(existsSync(join(r, 'dist/tovarna/index.html')), false);
    assert.equal(readFileSync(join(r, 'dist/tovarna/own.html'), 'utf8'), 'mine');
  });
  test('symbolic links are not copied and a folder that is a link out of the project is not published', () => {
    const r = root();
    const outside = root();
    put(outside, 'secret.txt', 'S');
    put(r, 'dist/index.html');
    put(r, '.tovarna/ui/index.html', 'pulpit');
    symlinkSync(join(outside, 'secret.txt'), join(r, '.tovarna/ui/link.txt'));
    assert.equal(stagePages({ root: r, dir: 'dist', uiDir: '.tovarna/ui' }).ui, 'copied');
    assert.equal(existsSync(join(r, 'dist/tovarna/link.txt')), false);
    const r2 = root();
    symlinkSync(outside, join(r2, 'dist'));
    assert.deepEqual(stagePages({ root: r2, dir: 'dist', uiDir: 'ui' }).reason, 'missing', 'a link as the site folder is not a folder');
  });
});

describe('adapter contract', () => {
  test('satisfies the deploy contract, has no unit, no step and no secret (the workflow publishes, not the window)', async () => {
    await probeDeployAdapter(assertDeployAdapter(adapter, 'pages'));
    assert.deepEqual(await adapter.inventory({}), []);
    assert.deepEqual(await adapter.secretsUsed(), []);
    assert.equal((await adapter.windowPlan()).go, false);
  });
  test('the loader finds it by the name `pages`', async () => {
    const { deploy } = await loadAdapters({ adapters: { deploy: 'pages', approve: 'none', notify: 'console' } });
    assert.equal(deploy.name, 'pages');
  });
});
