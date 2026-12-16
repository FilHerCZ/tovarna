// core/init/manifest.mjs — `.tovarna/manifest.json`: which files `init` / `sync` wrote and the fingerprint of what they wrote.
// A file whose current fingerprint equals the recorded one was not touched by the user and may be updated by `sync`.
import { createHash } from 'node:crypto';

export const MANIFEST_FILE = '.tovarna/manifest.json';
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/** Parses the manifest text; a missing manifest (null) = nothing recorded. An invalid one is an error (never a guess). */
export function parseManifest(text) {
  if (text === null) return { schemaVersion: 1, ref: null, files: {} };
  let m;
  try { m = JSON.parse(text); } catch (e) { throw new Error(`${MANIFEST_FILE} is not valid JSON: ${e.message}`); }
  if (m?.schemaVersion !== 1 || typeof m.files !== 'object' || m.files === null || Array.isArray(m.files)) throw new Error(`${MANIFEST_FILE}: unexpected shape`);
  for (const [path, e] of Object.entries(m.files)) if (!/^[0-9a-f]{64}$/.test(e?.sha256 ?? '')) throw new Error(`${MANIFEST_FILE}: bad fingerprint of ${path}`);
  return m;
}

/** Manifest text (stable key order, trailing newline). `files`: { path: sha256 }. */
export function manifestText(ref, files) {
  const sorted = Object.fromEntries(Object.keys(files).sort().map((p) => [p, { sha256: files[p] }]));
  return `${JSON.stringify({ schemaVersion: 1, ref, files: sorted }, null, 2)}\n`;
}
