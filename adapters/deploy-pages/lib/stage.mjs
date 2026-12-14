// Prepares the site folder for GitHub Pages (T10d, #256): checks that the build produced something and puts the dashboard slot (`tovarna/`) next to it.
// Pure file work on a project root; never runs project code. Symbolic links are never followed or copied (a link could point out of the project).
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { UI_TARGET } from './options.mjs';

/** Files (not folders, not links) below a folder; stops counting at `limit`. */
export function countFiles(dir, limit = 1) {
  let n = 0;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(join(d, e.name)); else if (e.isFile()) n += 1;
      if (n >= limit) return;
    }
  };
  walk(dir);
  return n;
}

const insideRoot = (root, path) => { const r = realpathSync(root); const p = realpathSync(path); return p === r || p.startsWith(r + sep); };

/** The dashboard folder when it is a real folder inside the project (a link or a folder outside is never published), else `null`. */
const uiFolder = (root, uiDir) => {
  const ui = resolve(root, uiDir);
  return existsSync(ui) && lstatSync(ui).isDirectory() && insideRoot(root, ui) ? ui : null;
};

/**
 * @param {{ root: string, dir: string, uiDir: string }} o folders are relative to `root`
 * @returns {{ deploy: boolean, reason: 'missing'|'empty'|'outside'|null, ui: 'copied'|'none'|'exists', dir: string, webless?: boolean }}
 *   `deploy: false` = nothing to publish (the build made no web AND the project has no dashboard folder): the run is skipped with a message, never red.
 *   T10j (#284): a project WITHOUT a web (no build folder / an empty one) still publishes the dashboard slot (`webless: true`): the beginner's dashboard must not depend on an app.
 */
export function stagePages({ root, dir, uiDir }) {
  const site = resolve(root, dir);
  const ui = uiFolder(root, uiDir);
  const copyUi = (webless) => {
    const target = join(site, UI_TARGET);
    if (existsSync(target)) return { deploy: true, reason: null, ui: 'exists', dir, ...(webless ? { webless } : {}) }; // the project's own `tovarna/` in the build is never overwritten
    cpSync(ui, target, { recursive: true, filter: (src) => !lstatSync(src).isSymbolicLink() });
    return { deploy: true, reason: null, ui: 'copied', dir, ...(webless ? { webless } : {}) };
  };
  const present = (() => { try { lstatSync(site); return true; } catch { return false; } })(); // a dangling link counts as present: it is never replaced
  if (!present) {
    if (!ui) return { deploy: false, reason: 'missing', ui: 'none', dir };
    mkdirSync(site, { recursive: true });
    return copyUi(true);
  }
  if (!lstatSync(site).isDirectory()) return { deploy: false, reason: 'missing', ui: 'none', dir }; // a link or a file as the site folder is not a folder
  if (!insideRoot(root, site)) return { deploy: false, reason: 'outside', ui: 'none', dir };
  if (countFiles(site) === 0) return ui ? copyUi(true) : { deploy: false, reason: 'empty', ui: 'none', dir };
  return ui ? copyUi(false) : { deploy: true, reason: null, ui: 'none', dir };
}
