// T14f (#320): the web starter (profiles web-pwa / unsure): valid manifest, working service worker, src/core free of the UI, its own tests green, texts in en + cs + de.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { STARTER_WEB_DIR, shortName, slugify, starterWebFiles } from '../starter-web.mjs';
// Loaded by absolute URL, not by a relative import across areas (coupling gate).
const { checkDir, coreProblems, htmlProblems, manifestProblems, pngSize, swProblems } = await import(pathToFileURL(join(STARTER_WEB_DIR, 'scripts', 'check-starter.mjs')).href);

function render(opts) {
  const dir = mkdtempSync(join(tmpdir(), 'tovarna-t14f-'));
  for (const [rel, f] of starterWebFiles(opts)) { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), f.data); }
  return dir;
}
// A child `node --test` started from inside a test run stays silent when it inherits the parent's test context.
const childEnv = () => { const { NODE_TEST_CONTEXT, ...rest } = process.env; return { ...rest, NODE_NO_WARNINGS: '1' }; };
const codes = (list) => list.map((p) => p.code);
const manifest = () => JSON.parse(readFileSync(join(STARTER_WEB_DIR, 'public/manifest.webmanifest'), 'utf8').replaceAll('__APP_NAME__', 'App').replaceAll('__APP_SHORT_NAME__', 'App'));
const icons = { exists: () => true, png: () => ({ width: 192, height: 192 }) };
const fixedIcons = (sizes) => ({ exists: (p) => p in sizes, png: (p) => (sizes[p] ? { width: sizes[p], height: sizes[p] } : null) });

describe('the starter as shipped', () => {
  test('a rendered starter passes every check (manifest, index.html, service worker, src/core)', () => {
    const dir = render({ appName: 'Nákupy' });
    try { assert.deepEqual(checkDir(dir), []); } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('the raw template passes the checks too (placeholders are accepted by the standalone script)', () => {
    assert.deepEqual(checkDir(STARTER_WEB_DIR), []);
  });

  test('the starter has its own green tests (npm test of the generated project) and the icons are real PNGs of the declared sizes', () => {
    const dir = render({});
    try {
      const out = execFileSync(process.execPath, ['--test', '--experimental-strip-types', 'src/core/items.test.ts'], { cwd: dir, encoding: 'utf8', env: childEnv() });
      assert.match(out, /# fail 0/);
      for (const [file, size] of [['icon-192', 192], ['icon-512', 512], ['icon-maskable-512', 512], ['apple-touch-icon', 180]]) {
        assert.deepEqual(pngSize(readFileSync(join(dir, `public/icons/${file}.png`))), { width: size, height: size });
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('the UI texts exist in en, cs and de with the same keys; the language picker falls back to en', () => {
    const script = "import('./src/ui/texts.ts').then((m) => console.log(JSON.stringify({ keys: Object.fromEntries(Object.entries(m.TEXTS).map(([k, v]) => [k, Object.keys(v).sort()])), picked: [m.pickLang(['cs-CZ']), m.pickLang(['fr', 'de-AT']), m.pickLang([])] })))";
    const out = JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', '-e', script], { cwd: STARTER_WEB_DIR, encoding: 'utf8', env: childEnv() }));
    assert.deepEqual(Object.keys(out.keys).sort(), ['cs', 'de', 'en']);
    assert.ok(out.keys.en.length >= 6);
    assert.deepEqual(out.keys.cs, out.keys.en);
    assert.deepEqual(out.keys.de, out.keys.en);
    assert.deepEqual(out.picked, ['cs', 'de', 'en']);
  });

  test('all files have at most 350 lines', () => {
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
    for (const f of walk(STARTER_WEB_DIR).filter((p) => /\.(m?js|tsx?|json|html|css|webmanifest)$/.test(p))) assert.ok(readFileSync(f, 'utf8').split('\n').length <= 350, f);
  });
});

describe('rendering', () => {
  test('hostile app names land as data: valid JSON, escaped HTML, a safe package name', () => {
    const name = '"><script>alert(1)</script> & \\ \'x\'';
    const files = starterWebFiles({ appName: name });
    assert.equal(JSON.parse(files.get('public/manifest.webmanifest').data).name, name.replace(/\s+/g, ' '));
    const html = files.get('index.html').data;
    assert.ok(!html.includes('<script>alert'), 'no raw tag from the name');
    assert.match(html, /<title>&quot;&gt;&lt;script&gt;/);
    assert.match(JSON.parse(files.get('package.json').data).name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  test('slugify and shortName', () => {
    assert.equal(slugify('Nákupy rodiny'), 'nakupy-rodiny');
    assert.equal(slugify('!!!'), 'app');
    assert.equal(slugify('a'.repeat(100)).length, 40);
    assert.equal(shortName('Nákupy'), 'Nákupy');
    assert.equal(shortName('Nákupy rodiny Novákových'), 'Nákupy');
    assert.equal(shortName('Superdlouhéjménobezmezer'), 'Superdlouhéj');
  });

  test('no name or a blank name uses the fallback; binaries are copied verbatim', () => {
    for (const appName of [undefined, '   ', 42]) assert.equal(JSON.parse(starterWebFiles({ appName }).get('public/manifest.webmanifest').data).name, 'My app');
    const icon = starterWebFiles({}).get('public/icons/icon-192.png').data;
    assert.ok(Buffer.isBuffer(icon));
    assert.deepEqual(icon, readFileSync(join(STARTER_WEB_DIR, 'public/icons/icon-192.png')));
  });
});

describe('manifest check', () => {
  test('the starter manifest is fine; every defect is reported with its own code', () => {
    const ok = fixedIcons({ 'icons/icon-192.png': 192, 'icons/icon-512.png': 512, 'icons/icon-maskable-512.png': 512 });
    assert.deepEqual(manifestProblems(manifest(), ok), []);
    const bad = (patch, files = ok) => codes(manifestProblems({ ...manifest(), ...patch }, files));
    assert.ok(bad({ name: '' }).includes('manifest-name'));
    assert.ok(bad({ short_name: 'x'.repeat(13) }).includes('manifest-short_name-long'));
    assert.ok(bad({ start_url: '/' }).includes('manifest-start_url'));
    assert.ok(bad({ scope: 'https://evil.example/' }).includes('manifest-scope'));
    assert.ok(bad({ start_url: '../up' }).includes('manifest-start_url'));
    assert.ok(bad({ display: 'browser' }).includes('manifest-display'));
    assert.ok(bad({ theme_color: 'blue' }).includes('manifest-theme_color'));
    assert.ok(bad({ icons: [] }).includes('manifest-icons'));
    assert.ok(bad({ icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] }).includes('icon-required'), 'no 512 icon');
    assert.ok(bad({ icons: manifest().icons.map((i) => ({ ...i, sizes: '96x96' })) }).includes('icon-size'));
    assert.ok(bad({ icons: [{ src: 'nope.png', sizes: '192x192' }] }).includes('icon-missing'));
    assert.ok(bad({ icons: [{ src: '/abs.png', sizes: '192x192' }] }).includes('icon-src'));
    assert.ok(bad({ icons: manifest().icons.filter((i) => i.purpose !== 'maskable') }).includes('icon-maskable'));
    assert.deepEqual(codes(manifestProblems(null, icons)), ['manifest-shape']);
    assert.deepEqual(codes(manifestProblems([], icons)), ['manifest-shape']);
  });

  test('an icon that is not a PNG is refused', () => {
    assert.ok(codes(manifestProblems(manifest(), { exists: () => true, png: () => null })).includes('icon-not-png'));
    assert.equal(pngSize(Buffer.from('GIF89a................................')), null);
  });

  test('index.html: manifest link, viewport, theme colour, apple icon', () => {
    const html = readFileSync(join(STARTER_WEB_DIR, 'index.html'), 'utf8');
    const exists = (p) => p === 'manifest.webmanifest';
    assert.deepEqual(htmlProblems(html, exists), []);
    assert.deepEqual(codes(htmlProblems(html.replace(/<link rel="manifest"[^>]*>/, ''), exists)), ['html-manifest-link']);
    assert.deepEqual(codes(htmlProblems(html, () => false)), ['html-manifest-target']);
    assert.deepEqual(codes(htmlProblems('<html></html>', exists)), ['html-manifest-link', 'html-viewport', 'html-theme-color', 'html-apple-icon']);
  });
});

describe('service worker', () => {
  const sw = readFileSync(join(STARTER_WEB_DIR, 'public/sw.js'), 'utf8');

  test('static check: handlers, precache list, offline fallback', () => {
    assert.deepEqual(swProblems(sw, () => true), []);
    assert.ok(codes(swProblems(sw.replace(/addEventListener\(\s*'fetch'/, "addEventListener('other'"), () => true)).includes('sw-fetch'));
    assert.ok(codes(swProblems(sw, (p) => p !== 'icons/icon-512.png')).includes('sw-shell-missing'));
    assert.ok(codes(swProblems(sw.replace('const SHELL', 'const OTHER'), () => true)).includes('sw-shell'));
    assert.ok(codes(swProblems(sw.replace("caches.match('./index.html')", 'null'), () => true)).includes('sw-offline-fallback'));
  });

  test('behaviour: precaches on install, serves the shell for an offline navigation, drops old caches on activate', async () => {
    const stores = new Map([['app-shell-old', new Map()]]);
    const handlers = {};
    const cachesApi = {
      open: async (name) => { if (!stores.has(name)) stores.set(name, new Map()); const s = stores.get(name); return { addAll: async (urls) => urls.forEach((u) => s.set(u, `body:${u}`)), match: async (r) => s.get(typeof r === 'string' ? r : r.url), put: async (r, res) => s.set(r.url, res) }; },
      match: async (r) => { for (const s of stores.values()) if (s.has(r)) return s.get(r); return undefined; },
      keys: async () => [...stores.keys()],
      delete: async (k) => stores.delete(k),
    };
    const self = { location: { origin: 'https://x.github.io' }, addEventListener: (t, h) => { handlers[t] = h; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
    vm.runInNewContext(sw, { self, caches: cachesApi, fetch: async () => { throw new Error('offline'); }, URL });
    const run = async (type, event) => { let p; handlers[type]({ ...event, waitUntil: (x) => { p = x; }, respondWith: (x) => { p = x; } }); return p; };
    await run('install', {});
    assert.ok(stores.get('app-shell-v1').has('./index.html'));
    await run('activate', {});
    assert.ok(!stores.has('app-shell-old'), 'old cache removed');
    assert.equal(await run('fetch', { request: { method: 'GET', mode: 'navigate', url: 'https://x.github.io/repo/' } }), 'body:./index.html');
    let touched = false;
    handlers.fetch({ request: { method: 'POST', url: 'https://x.github.io/a' }, respondWith: () => { touched = true; } });
    handlers.fetch({ request: { method: 'GET', url: 'https://other.example/a' }, respondWith: () => { touched = true; } });
    assert.equal(touched, false, 'non-GET and cross-origin requests are left alone');
  });
});

describe('src/core stays free of the UI', () => {
  const file = (text, path = 'src/core/x.ts') => [{ path, text }];
  test('browser globals, framework and UI imports are reported; comments and the word in a string-free context are not', () => {
    assert.deepEqual(coreProblems(file('export const a = 1;\n// uses document.title in a comment only\n/* window.x */')), []);
    assert.ok(coreProblems(file('const t = document.title;')).length);
    assert.ok(coreProblems(file('localStorage.setItem("a", "b");')).length);
    assert.ok(coreProblems(file("import { h } from 'preact';")).length);
    assert.ok(coreProblems(file("import { App } from '../ui/App.tsx';")).length);
    assert.ok(coreProblems(file("import './x.css';")).length);
  });
  test('a polluted core in a rendered starter makes the check fail', () => {
    const dir = render({});
    try {
      writeFileSync(join(dir, 'src/core/bad.ts'), 'export const w = window.innerWidth;\n');
      assert.deepEqual(codes(checkDir(dir)), ['core-purity']);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
