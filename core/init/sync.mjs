// core/init/sync.mjs — `tovarna sync [--check]`: render again and compare. A file the user did not change since `init` / the last `sync` (fingerprint in
// the manifest) is updated; a changed one is only reported (diff, exit 1). `--check` writes nothing and exits 1 when anything would change.
import { realRoot, readText, stateOf, writeSafe } from './fs-safe.mjs';
import { lineDiff } from './diff.mjs';
import { MANIFEST_FILE, manifestText, sha256 } from './manifest.mjs';
import { buildPlan } from './plan.mjs';
import { loadProject } from './project.mjs';
import { defaultRef } from './init.mjs';
import { pickLanguage, translator } from '#core/i18n/index.mjs';

/** Catalog key of the report line per kind (`apply` = what was done, `check` = what would be done). */
const SYNC_ACTION = { apply: { create: 'cli.sync.create', update: 'cli.sync.update' }, check: { create: 'cli.sync.wouldCreate', update: 'cli.sync.wouldUpdate' } };

/**
 * Per file: `same` | `create` | `update` | `adopt` (identical to the template, not yet in the manifest) | `conflict` | `deleted` (user removed a tracked file).
 * @param {{ path: string, text: string }} file rendered file
 * @param {'missing'|'file'} state
 * @param {string|null} disk current text
 * @param {string|undefined} recorded fingerprint from the manifest
 */
export function classify(file, state, disk, recorded) {
  if (state === 'missing') return recorded ? 'deleted' : 'create';
  if (disk === file.text) return recorded === sha256(disk) ? 'same' : 'adopt';
  return recorded && recorded === sha256(disk) ? 'update' : 'conflict';
}

/** `lang` forces the language of the lines (doctor filters them by their English prefix). @returns {{ code: number, lines: string[] }} 0 = in sync (or applied without conflicts), 1 = conflict, or drift under `--check`, 2 = input / render problem */
export function runSync({ dir, check = false, ref, lang }) {
  const lines = [];
  const fail = (code, ...msgs) => ({ code, lines: [...lines, ...msgs] });
  let root; let project; let plan; let tr = translator(pickLanguage());
  const useRef = ref ?? defaultRef();
  try {
    root = realRoot(dir);
    project = loadProject(root);
    tr = translator(lang ?? pickLanguage({ config: project.config })); // `lang` (doctor parses the English lines) > project.language, an existing config without it = cs
    plan = buildPlan(project.config, { vars: project.vars, ref: useRef, releaseTrain: project.releaseTrain, dispatch: project.dispatch });
  } catch (e) { return fail(2, e.message); }
  if (plan.missing.length || plan.errors.length) return fail(2, ...plan.missing.map((m) => tr('cli.sync.missingVariable', { name: m })), ...plan.errors);
  const recorded = Object.fromEntries(Object.entries(project.manifest.files).map(([p, e]) => [p, e.sha256]));
  const next = { ...recorded };
  const todo = [];
  let conflicts = 0; let drift = 0;
  try {
    for (const f of plan.files) {
      const state = stateOf(root, f.path);
      const disk = state === 'file' ? readText(root, f.path) : null;
      // T6e: a starter data file is the project's own data. Only one `init` wrote (it is in the manifest) is followed; the user's edits are never a conflict.
      if (f.starter && !recorded[f.path]) continue;
      const kind = classify(f, state, disk, recorded[f.path]);
      if (kind === 'same' || (f.starter && kind === 'conflict')) continue;
      if (kind === 'conflict') { conflicts++; lines.push(tr('cli.sync.conflict', { path: f.path }), lineDiff(disk, f.text, f.path).trimEnd()); continue; }
      if (kind === 'deleted') { lines.push(tr('cli.sync.skipped', { path: f.path })); continue; }
      if (kind === 'adopt') { next[f.path] = sha256(f.text); lines.push(tr('cli.sync.adopt', { path: f.path })); drift++; continue; }
      drift++;
      lines.push(tr(SYNC_ACTION[check ? 'check' : 'apply'][kind], { path: f.path }));
      todo.push({ f, kind });
      next[f.path] = sha256(f.text);
    }
  } catch (e) { return fail(2, e.message); }
  for (const p of Object.keys(recorded)) if (!plan.files.some((f) => f.path === p)) lines.push(tr('cli.sync.orphan', { path: p }));
  const manifestChanged = project.manifest.ref !== useRef || JSON.stringify(next) !== JSON.stringify(recorded);
  if (!check) {
    try {
      for (const { f, kind } of todo) writeSafe(root, f.path, f.text, { mode: f.mode, overwrite: kind === 'update' });
      if (manifestChanged && (todo.length || drift || project.manifest.ref !== useRef)) writeSafe(root, MANIFEST_FILE, manifestText(useRef, next), { overwrite: stateOf(root, MANIFEST_FILE) === 'file' });
    } catch (e) { return fail(2, e.message); }
  }
  lines.push(tr(check ? 'cli.sync.summaryCheck' : 'cli.sync.summary', { files: plan.files.length, changed: drift, conflicts }));
  return { code: conflicts || (check && drift) ? 1 : 0, lines };
}
