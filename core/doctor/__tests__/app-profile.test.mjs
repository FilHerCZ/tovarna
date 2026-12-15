// Doctor `app-profile` (T14d, #318): offline the `app` section of the config, online the variable TOVARNA_PROFILE (fast path of the profile gate) and a private repository with Pages.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAppProfile, checkAppProfileOnline } from '../checks-app-profile.mjs';
import { CHECKS } from '../run.mjs';
import { translator } from '#core/i18n/index.mjs';
import { baseFacts, errorIds, ids } from './helpers.mjs';

const withApp = (app, deploy = 'pages') => baseFacts({}, (c) => ({ ...c, adapters: { ...c.adapters, deploy }, ...(app === undefined ? {} : { app }) }));
const raw = (facts, app) => ({ ...facts, config: { ...facts.config, app } }); // built past the schema: the check must not trust it

/** A read-only fake: `routes` path -> data, or an Error with `status`. Unknown path = 404. */
const fake = (routes = {}) => ({
  calls: [],
  async call(method, path) {
    this.calls.push(`${method} ${path}`);
    const r = routes[path];
    if (r instanceof Error) throw r;
    if (r === undefined) throw Object.assign(new Error('Not Found'), { status: 404 });
    return r;
  },
});
const VAR = '/repos/acme/demo/actions/variables/TOVARNA_PROFILE';
const REPO = '/repos/acme/demo';

describe('app-profile (offline)', () => {
  test('is part of the offline checks', () => assert.ok(CHECKS.some(([id]) => id === 'app-profile')));
  test('no `app` section = nothing (today\'s behaviour)', () => assert.deepEqual(checkAppProfile(withApp(undefined)), []));
  test('every phase-1 profile is clean, so is unsure (web-pwa + undecided) and an empty section', () => {
    for (const app of [{ profile: 'web-pwa' }, { profile: 'web-auth' }, { profile: 'expo' }, { profile: 'android-kotlin' }, { profile: 'web-pwa', undecided: true }, {}]) assert.deepEqual(checkAppProfile(withApp(app)), [], JSON.stringify(app));
  });
  test('ios-swift (phase 2, D2) = a warning naming the Mac and the membership', () => {
    const f = checkAppProfile(withApp({ profile: 'ios-swift' }));
    assert.deepEqual(ids(f), ['warn:app-profile']);
    assert.match(f[0].message, /Mac.*Apple membership.*expo/);
  });
  test('an unknown profile / undecided with another profile are errors (hand-built config)', () => {
    const f = checkAppProfile(raw(withApp({}), { profile: 'cobol' }));
    assert.deepEqual(errorIds(f), ['app-profile']);
    assert.match(f[0].message, /"cobol".*allowed: web-pwa, web-auth, expo, flutter, android-kotlin, ios-swift, python-data/);
    assert.deepEqual(errorIds(checkAppProfile(raw(withApp({}), { profile: 'expo', undecided: true }))), ['app-profile']);
  });
  test('texts exist in cs and de (no key falls through)', () => {
    for (const lang of ['cs', 'de']) {
      const f = checkAppProfile({ ...withApp({ profile: 'ios-swift' }), tr: translator(lang) });
      assert.ok(!f[0].message.startsWith('doctor.'), lang);
      assert.notEqual(f[0].message, checkAppProfile(withApp({ profile: 'ios-swift' }))[0].message, lang);
    }
  });
});

describe('app-profile (online)', () => {
  test('variable missing (404) = clean; same value or empty = clean', async () => {
    assert.deepEqual(await checkAppProfileOnline(fake({ [REPO]: { private: false } }), withApp({ profile: 'expo' })), []);
    for (const value of ['expo', '']) assert.deepEqual(await checkAppProfileOnline(fake({ [VAR]: { value }, [REPO]: { private: false } }), withApp({ profile: 'expo' })), [], value);
  });
  test('the variable names another profile = error with the fix', async () => {
    const f = await checkAppProfileOnline(fake({ [VAR]: { value: 'web-pwa' } }), withApp({ profile: 'expo' }));
    assert.deepEqual(errorIds(f), ['online-app-profile']);
    assert.match(f[0].message, /TOVARNA_PROFILE.*\(expo\).*set TOVARNA_PROFILE to expo or delete it/);
  });
  test('a value that is no profile = error; never echoed', async () => {
    const f = await checkAppProfileOnline(fake({ [VAR]: { value: 'expo,web-auth;rm' } }), withApp({ profile: 'expo' }));
    assert.deepEqual(errorIds(f), ['online-app-profile']);
    assert.ok(!f[0].message.includes(';rm'));
  });
  test('without the `app` section: a set variable is still compared with the default web-pwa; an unreadable one says nothing', async () => {
    assert.deepEqual(errorIds(await checkAppProfileOnline(fake({ [VAR]: { value: 'expo' } }), withApp(undefined))), ['online-app-profile']);
    assert.deepEqual(await checkAppProfileOnline(fake({ [VAR]: { value: 'web-pwa' } }), withApp(undefined)), []);
    const g = fake({ [VAR]: Object.assign(new Error('Forbidden'), { status: 403 }) });
    assert.deepEqual(await checkAppProfileOnline(g, withApp(undefined)), []);
    assert.deepEqual(g.calls, [`GET ${VAR}`], 'no repository read without the section');
  });
  test('with the section an unreadable variable is a warning (not a pass)', async () => {
    const f = await checkAppProfileOnline(fake({ [VAR]: Object.assign(new Error('Forbidden'), { status: 403 }), [REPO]: { private: false } }), withApp({ profile: 'web-pwa' }));
    assert.deepEqual(ids(f), ['warn:online-app-profile']);
    assert.match(f[0].message, /could not read the variable TOVARNA_PROFILE \(403\)/);
  });
  test('a private repository with a web profile on Pages = warning; public, expo, or another deploy adapter = nothing', async () => {
    const priv = { [REPO]: { private: true } };
    assert.deepEqual(ids(await checkAppProfileOnline(fake(priv), withApp({ profile: 'web-pwa' }))), ['warn:online-app-profile']);
    assert.deepEqual(ids(await checkAppProfileOnline(fake(priv), withApp({ profile: 'web-auth' }))), ['warn:online-app-profile']);
    assert.deepEqual(await checkAppProfileOnline(fake(priv), withApp({ profile: 'expo' })), []);
    assert.deepEqual(await checkAppProfileOnline(fake(priv), withApp({ profile: 'web-pwa' }, 'none')), []);
    assert.deepEqual(await checkAppProfileOnline(fake({ [REPO]: { private: false } }), withApp({ profile: 'web-pwa' })), []);
  });
  test('only GET is ever used', async () => {
    const g = fake({ [VAR]: { value: 'expo' }, [REPO]: { private: true } });
    await checkAppProfileOnline(g, withApp({ profile: 'web-pwa' }));
    assert.ok(g.calls.every((c) => c.startsWith('GET ')));
  });
});
