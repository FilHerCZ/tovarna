// worker/src/session.mjs — sign-in with GitHub and the session of the wizard backend (T28d, #468; no cookie session after the review of #473).
// Flow: GET /api/login (or GET /api/install, the app installed on ONE repository with "Request user authorization during installation")
//   -> random `state` in a signed short cookie on the Worker's domain + redirect to GitHub
//   -> GET /api/callback compares the state of the query with the cookie (400 on any mismatch), swaps the code for a user token, stores { login, uid, token }
//      ENCRYPTED in KV under a random session id, and redirects to WIZARD_URL#code=<one-time code> (random, 60 s, single use, stored under its hash)
//   -> the page calls POST /api/session {code} -> {token} (the signed session id) and sends `Authorization: Bearer <token>`; the GitHub token never leaves the Worker.
import { decryptJson, encryptJson, randomToken, safeEqual, sha256, sign, unsign } from './crypto.mjs';
import { authorizeUrl, currentUser, exchangeCode, installUrl } from './github.mjs';
import { bearerOf, clearCookie, cookieOf, json, redirect, setCookie, STATE_COOKIE } from './http.mjs';

export const STATE_TTL_SEC = 600;
/** A user token of a GitHub App expires after 8 hours; the session never outlives it (no refresh token is kept). */
export const SESSION_MAX_SEC = 8 * 3600;
/** Life of the one-time code of the redirect (60 s is also the shortest TTL Cloudflare KV accepts). */
export const CODE_TTL_SEC = 60;
const CODE_RE = /^[A-Za-z0-9_-]{40,64}$/;
const ID_RE = /^[1-9][0-9]{0,15}$/;
const kvKey = (sid) => `sess:${sid}`;
const codeKey = async (code) => `once:${await sha256(code)}`;
export const callbackUrl = (env) => `${env.WORKER_ORIGIN}/api/callback`;

async function stateCookie(keys, now) {
  const state = randomToken(32);
  const exp = Math.floor(now() / 1000) + STATE_TTL_SEC;
  return { state, cookie: setCookie(STATE_COOKIE, await sign(keys, `${state}~${exp}`), STATE_TTL_SEC) };
}

export async function login({ env, keys, now }) {
  const { state, cookie } = await stateCookie(keys, now);
  return redirect(authorizeUrl({ clientId: env.GH_APP_CLIENT_ID, redirectUri: callbackUrl(env), state }), [cookie]);
}

/**
 * GET /api/install?target=<account id>[&repo=<repository id>] -> the install page of the app with the account (and, when `repo` is given, only that repository) preselected,
 * plus our `state` (GitHub passes it back to the callback). Without `repo` the person chooses the repository on GitHub (T43: a private repository the app cannot see yet).
 * The ids are public numbers from /lookup; nothing secret goes through here. A `repo` that is present but not an id = 400.
 */
export async function install({ request, env, keys, now }) {
  const q = new URL(request.url).searchParams;
  const target = q.get('target');
  const repo = q.has('repo') ? q.get('repo') : null;
  if (!ID_RE.test(target ?? '') || (repo !== null && !ID_RE.test(repo))) return json(400, { error: 'install-target' });
  const { state, cookie } = await stateCookie(keys, now);
  return redirect(installUrl({ slug: env.GH_APP_SLUG, targetId: target, repoId: repo ?? undefined, state }), [cookie]);
}

/** true when the state cookie is signed, not expired and equal to `state` of the query. */
async function stateMatches(request, keys, given, nowSec) {
  const payload = await unsign(keys, cookieOf(request, STATE_COOKIE));
  if (!payload || typeof given !== 'string' || !given) return false;
  const [state, exp] = payload.split('~');
  return Number(exp) >= nowSec && safeEqual(state, given);
}

export async function callback({ request, env, keys, kv, fetch, now, log }) {
  const url = new URL(request.url);
  const nowSec = Math.floor(now() / 1000);
  if (!(await stateMatches(request, keys, url.searchParams.get('state'), nowSec))) {
    log('oauth-bad-state');
    return json(400, { error: 'bad-state' }, { 'Set-Cookie': clearCookie(STATE_COOKIE) });
  }
  const code = url.searchParams.get('code');
  if (!code || code.length > 200) return json(400, { error: 'no-code' }, { 'Set-Cookie': clearCookie(STATE_COOKIE) });
  const { token, expiresIn } = await exchangeCode(fetch, { clientId: env.GH_APP_CLIENT_ID, clientSecret: env.GH_APP_CLIENT_SECRET, code, redirectUri: callbackUrl(env) });
  const user = await currentUser(fetch, token);
  const ttl = Math.min(SESSION_MAX_SEC, expiresIn ?? SESSION_MAX_SEC);
  const sid = randomToken(32);
  await kv.put(kvKey(sid), await encryptJson(keys, { login: user.login, uid: user.id, token, exp: nowSec + ttl }, kvKey(sid)), { expirationTtl: Math.max(60, ttl) });
  const once = randomToken(32);
  const ck = await codeKey(once);
  await kv.put(ck, await encryptJson(keys, { sid, exp: nowSec + CODE_TTL_SEC }, ck), { expirationTtl: CODE_TTL_SEC });
  log('login', { status: 302 });
  // the target is FIXED by the config (no `return_to` of the query: no open redirect); a fragment never reaches a server or a Referer
  return redirect(`${env.WIZARD_URL}#code=${once}`, [clearCookie(STATE_COOKIE)]);
}

/** POST /api/session {code} -> {token, expiresIn}. The code works once and for 60 s; any other case = 401 without saying why. */
export async function openSession({ body, keys, kv, now, log }) {
  const code = body?.code;
  if (Object.keys(body ?? {}).some((k) => k !== 'code') || typeof code !== 'string' || !CODE_RE.test(code)) return json(400, { error: 'code' });
  const ck = await codeKey(code);
  const record = await kv.get(ck);
  if (!record) { log('code-refused', { status: 401 }); return json(401, { error: 'unauthorized' }); }
  // single use: delete before anything else (KV has no atomic take; see worker/README.md, the risk is the 60 s window of one fragment)
  await kv.delete(ck);
  const nowSec = Math.floor(now() / 1000);
  const c = await decryptJson(keys, record, ck);
  if (!c || typeof c.sid !== 'string' || !(c.exp >= nowSec)) { log('code-refused', { status: 401 }); return json(401, { error: 'unauthorized' }); }
  const s = await decryptJson(keys, await kv.get(kvKey(c.sid)), kvKey(c.sid));
  if (!s || !(s.exp > nowSec)) return json(401, { error: 'unauthorized' });
  log('session-opened', { status: 200 });
  return json(200, { token: await sign(keys, c.sid), expiresIn: s.exp - nowSec });
}

/** `{ sid, login, uid, token }` of a valid Bearer session, or null (no header, bad signature, unknown / expired / unreadable record). */
export async function loadSession({ request, keys, kv, now }) {
  const sid = await unsign(keys, bearerOf(request));
  if (!sid) return null;
  const record = await kv.get(kvKey(sid));
  if (!record) return null;
  const s = await decryptJson(keys, record, kvKey(sid));
  if (!s || typeof s.token !== 'string' || typeof s.login !== 'string' || !(s.exp > Math.floor(now() / 1000))) return null;
  return { sid, login: s.login, uid: s.uid, token: s.token };
}
