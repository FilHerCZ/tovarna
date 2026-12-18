// core/update/version.mjs - which version of tovarna a project pins and what has to change (T12c). Pure: text in, text / lists out.
// Only exact tags `vX.Y.Z` are compared. A moving `vX` follows the releases by itself, a full SHA is a deliberate choice: both are left alone.
import { UPSTREAM_REPO } from './constants.mjs';

const SEMVER_TAG = /^v(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;
const USES_RE = new RegExp(`(^[ \\t]*(?:-[ \\t]+)?uses:[ \\t]*${UPSTREAM_REPO.replace('/', '\\/')}\\/[A-Za-z0-9._/-]+@)([^\\s#'"]+)`, 'gm');

/** `v1.2.3` -> `[1, 2, 3]`; anything else -> `null`. */
export const parseTag = (tag) => { const m = SEMVER_TAG.exec(String(tag ?? '')); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };

/** -1 / 0 / 1, or `null` when one of them is not an exact tag. */
export function compareTags(a, b) {
  const x = parseTag(a);
  const y = parseTag(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

/** Every ref the text pins the tovarna to (`uses: <owner>/tovarna/...@REF`). */
export const pinsOf = (text) => [...String(text ?? '').matchAll(USES_RE)].map((m) => m[2]);

/**
 * What has to change for the `latest` tag.
 * @param {{ name: string, text: string }[]} files installed workflow files
 * @param {string} latest tag of the newest release
 * @returns {{ status: 'none'|'current'|'outdated', current: string|null, outdated: { file: string, old: string, count: number }[] }}
 *   `none` = no exact pin to compare (nothing to do); `current` = every exact pin is the latest or newer; `current` (field) = the OLDEST exact pin
 */
export function classifyPins(files, latest) {
  const outdated = [];
  let oldest = null;
  let seen = false;
  for (const { name, text } of files) {
    const old = pinsOf(text).filter((r) => parseTag(r));
    if (old.length) seen = true;
    const behind = old.filter((r) => compareTags(r, latest) === -1);
    if (!behind.length) continue;
    for (const r of behind) if (oldest === null || compareTags(r, oldest) === -1) oldest = r;
    // the oldest pin of the file is the one the person sees in the step ("replace X by Y")
    outdated.push({ file: name, old: behind.reduce((a, b) => (compareTags(b, a) === -1 ? b : a)), count: behind.length });
  }
  if (!seen) return { status: 'none', current: null, outdated: [] };
  return outdated.length ? { status: 'outdated', current: oldest, outdated } : { status: 'current', current: null, outdated: [] };
}

/** The text with every exact pin older than `latest` moved to it (other refs and every other byte stay). */
export const rewritePins = (text, latest) => String(text).replace(USES_RE, (all, head, ref) => (compareTags(ref, latest) === -1 ? `${head}${latest}` : all));
