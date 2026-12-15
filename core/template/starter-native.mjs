// core/template/starter-native.mjs — the app starters of the profiles `android-kotlin`, `ios-swift` and `expo` for the bootstrap (T14m, issue #355; pattern: T14l #341, core/template/starter-web.mjs).
// The starters live as plain files in templates/starter-app/<android|ios|expo>; this module lists them, fills the app name (escaped for the type of file it lands in) and plans what the bootstrap may write.
// Pure: reads the template directory and the target folder, writes nothing. The bootstrap (core/setup/ci.mjs) writes the result; it never overwrites a file that is there.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stateOf } from '#core/init/fs-safe.mjs';
import { STARTER_LIMITS, STARTER_LOCK, STARTER_PACKAGE, planStarterWrites, slugify } from '#core/template/starter-web.mjs';

const TEMPLATES = fileURLToPath(new URL('../../templates', import.meta.url));
/** Technical profile (`app.profile`) -> folder of its starter in templates/starter-app (one source). `web-auth` has no starter yet. */
export const NATIVE_STARTERS = Object.freeze({ 'android-kotlin': 'android', 'ios-swift': 'ios', expo: 'expo' });
/** Files that must stay executable (the Gradle wrapper script): the mode is set here, not taken from the checkout. */
export const EXECUTABLE_FILES = Object.freeze(['gradlew']);
const PLACEHOLDER = '__APP_NAME__';
/** The check script of a starter talks ABOUT the placeholder (it checks the raw template): it is copied byte for byte. */
const VERBATIM = Object.freeze(['scripts/check-starter.mjs']);
const ANY_PLACEHOLDER = /__[A-Z][A-Z_]*__/g;

/** Folder of the starter of `profile` (path built from segments), or null when the profile has no native starter. */
export const starterDirOf = (profile) => (Object.hasOwn(NATIVE_STARTERS, profile) ? join(TEMPLATES, 'starter-app', NATIVE_STARTERS[profile]) : null);

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Android string resource: backslash, quotes and a leading `@` / `?` are special for aapt2 (the XML escaping comes after).
const androidString = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/^([@?])/, '\\$1');
// Swift literal: backslash and quote, control characters as \u{..} (an unescaped `\(` would be an interpolation).
const swiftLiteral = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\u0000-\u001f\u007f]/g, (c) => `\\u{${c.charCodeAt(0).toString(16)}}`);
// Kotlin literal: backslash, quote and `$` (a template).
const kotlinLiteral = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$').replace(/[\u0000-\u001f\u007f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/**
 * The name as it goes into a file of type `rel`. A type that is not listed here THROWS: a placeholder in a file the escaping does not know would be an injection.
 * @param {string} rel relative POSIX path @param {string} value display text
 */
export function escapeNative(rel, value) {
  if (/(^|\/)strings\.xml$/.test(rel)) return xml(androidString(value));
  if (/\.xml$/.test(rel)) return xml(value);
  if (/\.json$/.test(rel)) return JSON.stringify(value).slice(1, -1);
  if (/\.swift$/.test(rel)) return swiftLiteral(value);
  if (/\.(kt|kts)$/.test(rel)) return kotlinLiteral(value);
  if (/\.md$/.test(rel)) return value; // README text: shown, not interpreted
  throw new Error(`${rel}: no escaping for a placeholder in this type of file`);
}

/** Text file = no NUL byte (the Gradle wrapper jar, images and so on are binary and stay byte for byte). */
const isText = (buf) => !buf.includes(0);

function walk(dir) {
  return readdirSync(dir).sort().flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
}

/** Expo has no placeholder in `app.json`: the display name and the slug are values of it; replaced exactly once or it throws (the template changed). */
function expoAppJson(text, name) {
  const swap = (key, value) => {
    const re = new RegExp(`("${key}"\\s*:\\s*)"[^"\\\\]*"`, 'g');
    if ((text.match(re) ?? []).length !== 1) throw new Error(`app.json: "${key}" not found exactly once`);
    text = text.replace(re, (_, head) => `${head}${JSON.stringify(value)}`);
  };
  swap('name', name);
  swap('slug', slugify(name));
  return text;
}

/**
 * The files of the starter of `profile`: relative POSIX path -> `{ data: string | Buffer, mode }`. `appName` is display text; it is never put into a path or a command.
 * @param {string} profile `android-kotlin` | `ios-swift` | `expo`
 * @param {{ appName?: string }} o
 */
export function starterFilesFor(profile, { appName } = {}) {
  const dir = starterDirOf(profile);
  if (!dir) throw new Error(`no native starter for the profile "${profile}"`);
  const name = typeof appName === 'string' && appName.trim() ? appName.trim().replace(/\s+/g, ' ') : STARTER_LIMITS.fallbackName;
  const files = new Map();
  for (const abs of walk(dir)) {
    const rel = relative(dir, abs).split('\\').join('/');
    if (rel.startsWith('.github/')) throw new Error(`${rel}: a starter never carries a workflow`); // the hard rule of the bootstrap, again at the source
    const raw = readFileSync(abs);
    const mode = EXECUTABLE_FILES.includes(rel) ? 0o755 : 0o644;
    if (VERBATIM.includes(rel) || !isText(raw)) { files.set(rel, { data: raw, mode }); continue; }
    let text = raw.toString('utf8');
    if (profile === 'expo' && rel === 'app.json') text = expoAppJson(text, name);
    if (text.includes(PLACEHOLDER)) text = text.replaceAll(PLACEHOLDER, escapeNative(rel, name));
    const left = text.match(ANY_PLACEHOLDER);
    if (left) throw new Error(`${rel}: unresolved placeholder ${left[0]}`);
    files.set(rel, { data: text === raw.toString('utf8') ? raw : text, mode });
  }
  return files;
}

const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
const PAIR = Object.freeze([STARTER_PACKAGE, STARTER_LOCK]);

/**
 * What the bootstrap writes into the project at `root` for a native `profile`. Never overwrites: a file that is there is skipped (and named when its content differs); a second run changes nothing.
 * Expo: package.json and its lockfile (both from the template: no network) are written together and only when BOTH are missing, never a half pair (as T14l).
 * @returns {{ status: 'other-profile'|'written'|'nothing', files: Map<string, {data: string|Buffer, mode: number}>, skipped: string[] }}
 */
export function planNativeStarterWrites({ root, profile, appName }) {
  const files = new Map();
  const skipped = [];
  if (!starterDirOf(profile)) return { status: 'other-profile', files, skipped };
  const all = starterFilesFor(profile, { appName });
  const pairOk = PAIR.every((rel) => stateOf(root, rel) === 'missing');
  for (const [rel, f] of all) {
    const missing = stateOf(root, rel) === 'missing';
    if (PAIR.includes(rel) && all.has(STARTER_PACKAGE) && !pairOk) {
      if (!missing && !same(readFileSync(join(root, ...rel.split('/'))), f.data)) skipped.push(rel);
      else if (missing && rel === STARTER_PACKAGE) skipped.push(rel); // a lockfile without a package.json is somebody's: the pair is never written half
      continue;
    }
    if (missing) files.set(rel, f);
    else if (!same(readFileSync(join(root, ...rel.split('/'))), f.data)) skipped.push(rel);
  }
  return { status: files.size ? 'written' : 'nothing', files, skipped };
}

/**
 * One entry for the bootstrap: the native starters of this module, the web starter of `starter-web.mjs` for the rest (it answers `other-profile` for a profile without a starter, e.g. `web-auth`).
 * @param {{ root: string, profile?: string, appName?: string, lockfile?: (packageText: string) => string }} o
 */
export function planStarter({ root, profile, appName, lockfile }) {
  if (starterDirOf(profile)) return planNativeStarterWrites({ root, profile, appName });
  return planStarterWrites({ root, profile, appName, ...(lockfile ? { lockfile } : {}) });
}
