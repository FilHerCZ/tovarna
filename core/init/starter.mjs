// core/init/starter.mjs — T6e: the starter DATA files of a fresh project (templates/starter/*.json). `init` writes them, `files.*` of the config names them,
// the manifest fingerprints them, so a new project has the data the Dispatcher, the queue, the train, the gate and `tovarna setup` read (doctor 0 errors, shadow tick works).
// Only generalisation: the values are safe defaults (risk A only, one session, no deploy); nothing of any real project is in the templates (a test pins it).
// What the user typically changes in each file: STARTER_HINTS (also printed in docs/instalace.md).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildContext } from '#core/templates/context.mjs';
import { render } from '#core/templates/render.mjs';
import { readText, stateOf } from './fs-safe.mjs';
import { splitArgv } from './node-project.mjs';

export const STARTER_DIR = 'starter';
/** `files.<key>` of the config -> template file (in templates/starter/) -> path in the project. The single list of the starter files. */
export const STARTER_FILES = Object.freeze([
  { key: 'dispatch', template: 'dispatch.json', path: 'deploy/dispatch.json' },
  { key: 'workQueue', template: 'work-queue.json', path: 'deploy/work-queue.json' },
  { key: 'releaseTrain', template: 'release-train.json', path: 'deploy/release-train.json' },
  { key: 'risk', template: 'risk.json', path: 'deploy/risk.json' },
  { key: 'gateRisk', template: 'gate-risk.json', path: 'deploy/gate-risk.json' },
  { key: 'prRepair', template: 'pr-repair.json', path: 'deploy/pr-repair.json' },
  { key: 'approvalTiers', template: 'approval-tiers.json', path: 'deploy/approval-tiers.json' },
  { key: 'localChecks', template: 'local-checks.json', path: 'deploy/local-checks.json' },
  { key: 'ruleset', template: 'ruleset.json', path: 'deploy/ruleset.json' },
]);

/** `files` section the new config gets. */
export const starterFilesSection = () => Object.fromEntries(STARTER_FILES.map((f) => [f.key, f.path]));

/** One sentence per file: what the project typically changes (user-facing text in ONE place, ready to be translated). */
export const STARTER_HINTS = Object.freeze({
  dispatch: 'Routines (names of your sessions) and the Dispatcher limits; usually the routine list once your sessions exist.',
  workQueue: 'Labels, the header of an issue (`prompt-meta`), limits of parallel sessions and the night shift, paths a session may never touch.',
  releaseTrain: 'Merge / deploy windows and the time zone, which paths always need a human tap (`riskB`).',
  risk: 'Paths and accounts that make a pull request risk B (needs a human review); add the security-relevant folders of your project.',
  gateRisk: 'Which folders are code and which are docs, and which checks each area needs.',
  prRepair: 'Names of the repair labels (rarely changed).',
  approvalTiers: 'Which steps need which approval level (A merge after review, B needs a human, C owner only).',
  localChecks: 'The commands of your checks (`npm run check`, `npm run check:full`); change them to what your project really runs.',
  ruleset: 'The checks the default branch requires before a merge (the gate stamp stays).',
});

/**
 * The rendered starter files for `config` (the project paths come from `config.files`). Throws on a render problem.
 * @returns {{ path: string, text: string, mode: number, template: string, starter: true }[]}
 */
export function renderStarter(config, { templatesDir, vars = {} }) {
  const { context } = buildContext(config, { vars }); // `render` itself fails on a variable the starter templates use and the context lacks
  return STARTER_FILES.filter((f) => config.files?.[f.key]).map((f) => {
    const name = `${STARTER_DIR}/${f.template}`;
    const text = render(readFileSync(join(templatesDir, STARTER_DIR, f.template), 'utf8'), context, name);
    try { JSON.parse(text); } catch (e) { throw new Error(`${name}: the rendered file is not valid JSON (${e.message})`); }
    return { path: config.files[f.key], text: f.key === 'localChecks' ? localChecksText(text, config) : text, mode: 0o644, template: name, starter: true };
  });
}

/** The Dispatcher data `init` plans against: the project's own file when it exists and parses, else the starter one (decides whether the canary workflow is rendered). */
export function dispatchDataFor(root, config, templatesDir) {
  const path = config.files?.dispatch;
  if (!path) return undefined;
  try { if (stateOf(root, path) === 'file') return JSON.parse(readText(root, path)); } catch { return undefined; }
  const f = STARTER_FILES.find((x) => x.key === 'dispatch');
  return JSON.parse(readFileSync(join(templatesDir, STARTER_DIR, f.template), 'utf8'));
}

/** T9e: the checks file runs `commands.check` / `commands.checkFull` of the config (argv, no shell), so a project with its own stack gets ITS commands. The default commands leave the template text untouched. */
function localChecksText(text, config) {
  const data = JSON.parse(text);
  const byName = { check: config.commands?.check, 'check-full': config.commands?.checkFull };
  let changed = false;
  for (const c of data.checks) {
    const argv = byName[c.name] ? splitArgv(byName[c.name]) : c.argv;
    if (JSON.stringify(argv) !== JSON.stringify(c.argv)) { c.argv = argv; changed = true; }
  }
  if (!changed) return text;
  return `${JSON.stringify(data, null, 2).replace(/\[\s+("(?:[^"\\]|\\.)*"(?:,\s+"(?:[^"\\]|\\.)*")*)\s+\]/g, (_, items) => `[${items.replace(/,\s+/g, ', ')}]`)}\n`; // argv stays on one line, like the template
}
