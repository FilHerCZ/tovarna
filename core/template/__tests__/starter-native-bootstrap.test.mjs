// T14m (#355): the bootstrap writes the starter of the profiles android-kotlin, ios-swift and expo into the NEW repository (never over a file that is there; a second run changes nothing).
// OFFLINE: the lockfile maker of the web starter is a function that must NOT be asked for a native profile (the Expo lockfile comes from the template).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stagedInit } from '#core/setup/ci.mjs';
import { STARTER_LOCK, STARTER_PACKAGE } from '../starter-web.mjs';
import { NATIVE_STARTERS, escapeNative, planNativeStarterWrites, planStarter, starterDirOf, starterFilesFor } from '../starter-native.mjs';
import { starterLines } from '../advisor.mjs';

const BASE = { repo: 'acme/demo', ref: 'v1.2.3', sessions: 'claude-routines', packageJson: 'create', deploy: 'pages' };
const noLock = () => { throw new Error('the lockfile maker must not be asked for a native profile'); };
const dirs = [];
const fresh = () => { const d = mkdtempSync(join(tmpdir(), 't14m-')); dirs.push(d); return d; };
const read = (d, rel) => readFileSync(join(d, rel), 'utf8');
const run = (dir, profile, extra = {}) => stagedInit({ ...BASE, dir, lockfile: noLock, app: { profile }, ...extra });
const tpl = (profile, rel) => readFileSync(join(starterDirOf(profile), rel));
const HOSTILE = `O'Brien "Q" & <b> \\ \${x} \\(1) @home %d`;
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

describe('native starters in the bootstrap', () => {
  test('(a1) android-kotlin: the Gradle project is in the repository root, the wrapper is executable and the jar is untouched', () => {
    const d = fresh();
    const r = run(d, 'android-kotlin', { appName: 'Nákupy' });
    assert.equal(r.code, 0, r.lines.join('\n'));
    assert.equal(r.starter.status, 'written');
    for (const rel of ['gradlew', 'settings.gradle.kts', 'build.gradle.kts', 'app/build.gradle.kts', 'app/src/main/AndroidManifest.xml', 'app/src/main/res/values/strings.xml']) assert.ok(existsSync(join(d, rel)), rel);
    assert.ok(statSync(join(d, 'gradlew')).mode & 0o100, 'gradlew keeps the executable bit');
    assert.ok(readFileSync(join(d, 'gradle/wrapper/gradle-wrapper.jar')).equals(tpl('android-kotlin', 'gradle/wrapper/gradle-wrapper.jar')), 'binary file byte for byte');
    assert.ok(readFileSync(join(d, 'gradlew')).equals(tpl('android-kotlin', 'gradlew')), 'script byte for byte');
    assert.match(read(d, 'app/src/main/res/values/strings.xml'), /<string name="app_name">Nákupy<\/string>/);
    assert.ok(!existsSync(join(d, '.github', 'workflows')), 'no workflow is written by the bootstrap');
    assert.ok(r.files.includes('gradlew') && r.files.includes('settings.gradle.kts'));
  });

  test('(a2) ios-swift: Package.swift and the SwiftUI files, the name in the title', () => {
    const d = fresh();
    const r = run(d, 'ios-swift', { appName: 'Nákupy' });
    assert.equal(r.code, 0, r.lines.join('\n'));
    assert.equal(r.starter.status, 'written');
    for (const rel of ['Package.swift', 'Sources/StarterCore/Items.swift', 'App/ContentView.swift']) assert.ok(existsSync(join(d, rel)), rel);
    assert.match(read(d, 'App/ContentView.swift'), /\.navigationTitle\("Nákupy"\)/);
  });

  test('(a3) expo: app.json carries the name and slug, package.json and the lockfile are the template ones (no network, no regeneration)', () => {
    const d = fresh();
    const r = run(d, 'expo', { appName: 'Moje Nákupy' });
    assert.equal(r.code, 0, r.lines.join('\n'));
    assert.equal(r.starter.status, 'written');
    const app = JSON.parse(read(d, 'app.json')).expo;
    assert.equal(app.name, 'Moje Nákupy');
    assert.equal(app.slug, 'moje-nakupy');
    assert.ok(readFileSync(join(d, STARTER_PACKAGE)).equals(tpl('expo', STARTER_PACKAGE)));
    assert.ok(readFileSync(join(d, STARTER_LOCK)).equals(tpl('expo', STARTER_LOCK)));
    assert.match(JSON.parse(read(d, STARTER_PACKAGE)).scripts.typecheck, /tsc/, 'the starter package.json replaced the placeholder one of init');
    assert.equal(r.files.filter((f) => f === STARTER_PACKAGE).length, 1);
    assert.match(read(d, 'README.en.md'), /^# Moje Nákupy/);
  });

  test('(b) a hostile app name is escaped for the type of file it lands in', () => {
    const android = starterFilesFor('android-kotlin', { appName: HOSTILE });
    const xmlText = android.get('app/src/main/res/values/strings.xml').data;
    const inner = xmlText.match(/<string name="app_name">(.*)<\/string>/)[1];
    assert.ok(!/[<>]/.test(inner) && !/&(?!amp;|lt;|gt;)/.test(inner), 'XML special characters are entities');
    const resource = inner.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    assert.ok(!/(^|[^\\])(\\\\)*'/.test(resource) && !/(^|[^\\])(\\\\)*"/.test(resource), 'aapt2: quotes are backslash-escaped');
    assert.equal(resource.replace(/\\(.)/g, '$1'), HOSTILE);
    assert.equal(escapeNative('values/strings.xml', '@x'), '\\@x');
    // Swift: the literal is closed only by its own quote and `\(` is not an interpolation
    const swift = starterFilesFor('ios-swift', { appName: HOSTILE }).get('App/ContentView.swift').data;
    const lit = swift.match(/\.navigationTitle\("((?:[^"\\]|\\.)*)"\)/)[1];
    assert.equal(lit.replace(/\\(.)/g, '$1'), HOSTILE);
    assert.ok(!/(^|[^\\])(\\\\)*\\\(/.test(lit), 'no interpolation');
    // Expo: app.json is valid JSON and holds the name as written; the slug is safe
    const expo = JSON.parse(starterFilesFor('expo', { appName: HOSTILE }).get('app.json').data).expo;
    assert.equal(expo.name, HOSTILE);
    assert.match(expo.slug, /^[a-z0-9][a-z0-9-]*$/);
    // Kotlin / JSON / markdown / unknown type
    assert.equal(escapeNative('A.kt', 'a"$b\\'), 'a\\"\\$b\\\\');
    assert.equal(escapeNative('a.json', 'a"b'), 'a\\"b');
    assert.equal(escapeNative('README.en.md', '<b>'), '<b>');
    assert.throws(() => escapeNative('run.sh', 'x'), /no escaping/);
    for (const files of [android, starterFilesFor('expo', { appName: HOSTILE }), starterFilesFor('ios-swift', { appName: HOSTILE })]) {
      for (const [rel, f] of files) assert.ok(!/__APP_NAME__/.test(typeof f.data === 'string' && rel !== 'scripts/check-starter.mjs' ? f.data : ''), rel);
    }
  });

  test('(b2) mutation guard: without the escaping the hostile name would break the file (so test (b) can fail)', () => {
    const naive = tpl('android-kotlin', 'app/src/main/res/values/strings.xml').toString().replaceAll('__APP_NAME__', HOSTILE);
    assert.match(naive, /<b>/, 'a raw replacement puts a tag into the XML');
    assert.ok(!/<b>/.test(starterFilesFor('android-kotlin', { appName: HOSTILE }).get('app/src/main/res/values/strings.xml').data));
    const naiveSwift = tpl('ios-swift', 'App/ContentView.swift').toString().replaceAll('__APP_NAME__', HOSTILE);
    assert.ok(!/\.navigationTitle\("((?:[^"\\]|\\.)*)"\)/.test(naiveSwift) || naiveSwift.match(/\.navigationTitle\("((?:[^"\\]|\\.)*)"\)/)[1].replace(/\\(.)/g, '$1') !== HOSTILE);
  });

  test('(c) an existing file is not overwritten and is named; the rest is written', () => {
    for (const [profile, rel] of [['android-kotlin', 'settings.gradle.kts'], ['ios-swift', 'Package.swift'], ['expo', 'app.json']]) {
      const d = fresh();
      writeFileSync(join(d, rel), 'mine');
      const r = run(d, profile);
      assert.equal(r.code, 0, r.lines.join('\n'));
      assert.equal(read(d, rel), 'mine', rel);
      assert.ok(r.starter.skipped.includes(rel), rel);
      assert.ok(starterLines(r.starter, 'en').join('\n').includes(`\`${rel}\``));
      assert.ok(r.starter.written > 3, `${profile}: the other files are written`);
    }
  });

  test('(d) a second run changes nothing and reports nothing as skipped', () => {
    for (const profile of Object.keys(NATIVE_STARTERS)) {
      const d = fresh();
      assert.equal(run(d, profile, { appName: 'Nákupy' }).code, 0);
      const plan = planNativeStarterWrites({ root: d, profile, appName: 'Nákupy' });
      assert.equal(plan.status, 'nothing', profile);
      assert.equal(plan.files.size, 0);
      assert.deepEqual(plan.skipped, [], profile);
    }
  });

  test('(e) a profile gets only its own starter; web-auth and the web profiles are not touched by this module', () => {
    const d = fresh();
    assert.equal(run(d, 'expo').code, 0);
    assert.ok(!existsSync(join(d, 'Package.swift')) && !existsSync(join(d, 'gradlew')), 'expo: no iOS or Android files');
    const d2 = fresh();
    const r = run(d2, 'web-auth');
    assert.equal(r.starter.status, 'other-profile');
    assert.ok(!existsSync(join(d2, 'app.json')) && !existsSync(join(d2, 'gradlew')));
    assert.equal(planStarter({ root: fresh(), profile: 'web-auth' }).status, 'other-profile');
    assert.equal(starterDirOf('web-pwa'), null);
    assert.equal(starterDirOf('constructor'), null, 'a prototype key is no profile');
    assert.throws(() => starterFilesFor('web-pwa', {}), /no native starter/);
    const web = planStarter({ root: fresh(), profile: 'web-pwa', lockfile: () => '{"fake":1}\n' });
    assert.equal(web.status, 'written');
    assert.ok(web.files.has('public/sw.js'), 'web-pwa still gets the web starter');
  });

  test('(f) expo: an existing package.json or lockfile means no half pair is written', () => {
    const d = fresh();
    writeFileSync(join(d, 'package.json'), '{"name":"own"}\n');
    const plan = planNativeStarterWrites({ root: d, profile: 'expo' });
    assert.ok(!plan.files.has(STARTER_PACKAGE) && !plan.files.has(STARTER_LOCK));
    assert.ok(plan.skipped.includes('package.json'));
    assert.ok(plan.files.has('app.json'), 'the rest of the starter is written');
    const d2 = fresh();
    writeFileSync(join(d2, STARTER_LOCK), '{"own":1}\n');
    const plan2 = planNativeStarterWrites({ root: d2, profile: 'expo' });
    assert.ok(!plan2.files.has(STARTER_PACKAGE) && !plan2.files.has(STARTER_LOCK));
    assert.ok(plan2.skipped.includes('package.json') && plan2.skipped.includes(STARTER_LOCK));
  });

  test('(g) the executable bit comes from the list, not from the checkout; no starter carries a workflow', () => {
    assert.equal(starterFilesFor('android-kotlin', {}).get('gradlew').mode, 0o755);
    assert.equal(starterFilesFor('android-kotlin', {}).get('gradlew.bat').mode, 0o644);
    for (const profile of Object.keys(NATIVE_STARTERS)) for (const rel of starterFilesFor(profile, {}).keys()) assert.ok(!rel.startsWith('.github/'), `${profile}: ${rel}`);
  });

  test('(h) the comment names the starter in en, cs and de (its own sentence per profile, with the count)', () => {
    const seen = new Set();
    for (const profile of Object.keys(NATIVE_STARTERS)) for (const lang of ['en', 'cs', 'de']) {
      const text = starterLines({ status: 'written', written: 42, skipped: [], profile }, lang).join('\n');
      assert.match(text, /42/, `${profile}/${lang}`);
      assert.ok(!/Pages/.test(text), `${profile}/${lang}: not the web sentence`);
      seen.add(text);
    }
    assert.equal(seen.size, 9, 'nine different sentences');
    assert.match(starterLines({ status: 'written', written: 3, skipped: [], profile: 'web-pwa' }, 'en').join(''), /Pages/);
  });

  test('mutation guard: the "never overwrite" protection is what test (c) relies on', () => {
    const d = fresh();
    mkdirSync(join(d, 'App'), { recursive: true });
    writeFileSync(join(d, 'App/ContentView.swift'), 'mine');
    const plan = planNativeStarterWrites({ root: d, profile: 'ios-swift' });
    assert.ok(!plan.files.has('App/ContentView.swift'));
    assert.deepEqual(plan.skipped, ['App/ContentView.swift']);
  });

  // T14o (#371): the first `npm run check:starter` in a finished project must not fail on a check that is meant for the raw template.
  test('(h) check-starter is green in the finished repository of every native profile (default mode), the exit code is 0', () => {
    for (const profile of Object.keys(NATIVE_STARTERS)) {
      const d = fresh();
      const r = run(d, profile, { appName: 'Moje Appka' });
      assert.equal(r.code, 0, r.lines.join('\n'));
      const res = spawnSync(process.execPath, [join(d, 'scripts/check-starter.mjs'), d], { encoding: 'utf8' });
      assert.equal(res.status, 0, `${profile}: ${res.stderr}${res.stdout}`);
      assert.match(res.stdout, /ok/);
    }
  });

  test('(i) --template is the raw-template mode: green on the raw template, red on a finished project (mutation: the placeholder check is on)', () => {
    const script = join(starterDirOf('expo'), 'scripts/check-starter.mjs');
    const exp = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    assert.equal(exp([starterDirOf('expo'), '--template']).status, 0);
    assert.equal(exp(['--template', starterDirOf('expo')]).status, 0, 'the flag may come before the directory');
    const d = fresh();
    run(d, 'expo', { appName: 'Moje Appka' });
    const red = exp([d, '--template']);
    assert.equal(red.status, 1);
    assert.match(red.stderr, /readme-content: README\.en\.md lacks the title placeholder/);
    // a finished project that lost its web-preview mention is still caught in the default mode
    writeFileSync(join(d, 'README.en.md'), read(d, 'README.en.md').replace(/web-preview/g, 'x'));
    assert.equal(spawnSync(process.execPath, [join(d, 'scripts/check-starter.mjs'), d], { encoding: 'utf8' }).status, 1);
  });
});
