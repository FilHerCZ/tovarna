// core/init/tovarna-dir.mjs — where the routines find the pinned tovarna checkout (T10i, issue #280).
// A routine runs in a cloud session that sees neither the machine `init` ran on nor the runner of `setup --ci`. So for `claude-routines`
// the default path is ONE fixed place that the session hook (templates/hooks/session-start.sh) fills from the pin; the rendering then
// does not depend on where `init` runs (local, `--ci`). An explicit `--tovarna-dir` always wins; other session kinds keep the package path.
import { TOVARNA_ROOT } from './plan.mjs';

export const CLOUD_TOVARNA_DIR = '/tmp/tovarna';

/** @param {string|undefined} sessions the `--sessions` choice @returns {string} the absolute `tovarnaDir` default */
export const defaultTovarnaDir = (sessions) => (sessions === 'claude-routines' ? CLOUD_TOVARNA_DIR : TOVARNA_ROOT);
