// core/ui/stage.mjs — the files of the dashboard (`ui/` of the tovarna package) as an explicit list (T10e, #259).
// Used by the local server (it serves ONLY these names) and by the workflow task (it copies them into the dashboard slot `.tovarna/ui` that deploy-pages publishes as `tovarna/`).
import { mkdirSync, readdirSync, copyFileSync, lstatSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const UI_DIR = fileURLToPath(new URL('../../ui/', import.meta.url));
/** Files of `ui/` that are not part of the page (the CommonJS marker for node). */
export const NOT_PUBLISHED = Object.freeze(['package.json']);
export const MIME = Object.freeze({ '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' });

/** Relative POSIX paths of the page files (regular files only, no links), sorted. */
export function uiFiles(dir = UI_DIR) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) { const rel = relative(dir, p).split(sep).join('/'); if (!NOT_PUBLISHED.includes(rel)) out.push(rel); }
    }
  };
  walk(dir);
  return out.sort();
}

/** Copies the page files into `dest` (created); returns the relative names. A file that is a link in the source is never copied. */
export function copyUi(dest, src = UI_DIR) {
  const files = uiFiles(src);
  for (const rel of files) {
    const from = join(src, rel);
    if (lstatSync(from).isSymbolicLink()) continue;
    mkdirSync(dirname(join(dest, rel)), { recursive: true });
    copyFileSync(from, join(dest, rel));
  }
  return files;
}
