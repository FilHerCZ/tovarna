// T6c: the `actions` run mode of the Dispatcher (the same `tick`, started by a scheduled GitHub workflow instead of a systemd timer). New in tovarna (a generalisation, no upstream file);
// docs/rozhodnuti/T6c-dispecer-actions.md. Pure: no file, no network. One source of the defaults, the modes and the names that init, doctor and scripts/workflows/dispatch-actions.mjs share.

/** Who starts the tick (`dispatch.mode` of tovarna.config.json). */
export const DISPATCH_MODES = Object.freeze(['actions', 'server', 'manual']);

/** Defaults of `dispatch.actions` (the schema `x-default` values; a test pins the equality). `shadow` is the fail-closed default: nothing starts until the project says `live`. */
export const ACTIONS_DEFAULTS = Object.freeze({ cron: '*/15 * * * *', environment: 'tovarna-dispatch', mode: 'shadow', labelMode: 'shadow' });

/** Names of the environment secrets the scheduled workflow reads (one source for the workflow, the docs and the doctor). */
export const ACTIONS_SECRETS = Object.freeze({ env: 'TOVARNA_DISPATCH_ENV', githubToken: 'TOVARNA_DISPATCH_GITHUB_TOKEN' });

/** Where the files of the run live inside RUNNER_TEMP (mode, label mode, read token, credentials, the cache directory of the state). */
export const ACTIONS_TEMP = Object.freeze({ dir: 'tovarna-dispatch', stateDir: 'tovarna-dispatch-state' });

/** Environment variables that move the `dispatch.paths` of the project data to files of the run (an Actions runner has no fixed absolute paths; the loader validates every value like a configured path). */
export const PATH_ENV = Object.freeze({ mode: 'TOVARNA_DISPATCH_MODE_FILE', labelMode: 'TOVARNA_DISPATCH_LABEL_MODE_FILE', githubToken: 'TOVARNA_DISPATCH_GITHUB_TOKEN_FILE', secretsFile: 'TOVARNA_DISPATCH_SECRETS_FILE' });

/** `dispatch.actions` with the defaults filled in (the project's own values win). */
export const actionsValues = (config) => ({ ...ACTIONS_DEFAULTS, ...(config?.dispatch?.actions ?? {}) });

/** True when the project runs the tick from Actions. */
export const isActionsMode = (config) => config?.dispatch?.mode === 'actions';

/**
 * Problem with a GitHub Actions cron (5 fields; the minute must not be `*`, GitHub runs a schedule at most every 5 minutes; `*\/N` needs N >= 5), or null.
 * Deliberately shallow: the schema already restricts the characters; this catches the values GitHub would silently slow down or refuse.
 */
export function cronProblem(cron) {
  const f = String(cron ?? '').trim().split(/\s+/);
  if (f.length !== 5) return `cron must have 5 fields, got ${f.length}`;
  const [minute] = f;
  if (minute === '*') return 'the minute field is `*` (every minute): GitHub runs a schedule at most every 5 minutes';
  const step = /^(?:\*|[0-9]+-[0-9]+)\/([0-9]+)$/.exec(minute);
  if (step && Number(step[1]) < 5) return `the minute step */${step[1]} is below the 5 minutes GitHub allows`;
  return null;
}
