// core/ui/retro-card.mjs — the tile "Passed on the first try" of `status.json` (T23b, #452): the share of tasks merged after one round, for 7 and 30 days.
// Reads `retro-ledger.jsonl` (T20a, #451) NEXT TO the dispatch ledger. PUBLIC document: only counts and percentages — never a cause, an area, a title or a text.
// No file / no rows in 30 days / a damaged file = `null` (no key in the document): the page then shows "no data yet", never a zero.
// One reader and one definition (T20b #459): the rows come from `readRetro` and the numbers from `retroSummary` of the retro ledger; this file only shapes the public tile.
import { dirname, join } from 'node:path';
import { ledgerFile } from '#core/dispatch/ledger-path.mjs';
import { RETRO_FILE_NAME, readRetro, retroSummary } from '#core/dispatch/retro-ledger.mjs';

export const RETRO_CARD_FILE = RETRO_FILE_NAME;
export const RETRO_WINDOWS = Object.freeze({ week: 7, month: 30 });
const only = (obj, keys) => (obj && typeof obj === 'object' && !Array.isArray(obj) ? Object.keys(obj).filter((k) => !keys.includes(k)).map((k) => `unknown field ${k}`) : ['not an object']);

/** Tasks seen in the window and how many of them passed on the first try (the one definition lives in `retroSummary` of the ledger, T20b #459). `pct` is null when there is no task (never 0 % of nothing). */
const windowOf = (rows, now, days) => { const { tasks, firstPass, pct } = retroSummary(rows, { now, days }); return { tasks, firstPass, pct }; };

/** Pure part. `null` = no row in the last 30 days (no data). */
export function retroCard({ rows, now }) {
  const month = windowOf(rows, now, RETRO_WINDOWS.month);
  if (month.tasks === 0) return null;
  return { week: windowOf(rows, now, RETRO_WINDOWS.week), month };
}

/** The tile from the state file next to the dispatch ledger; any problem (no file, a symlink, damaged) = `null`. */
export function buildRetro({ config, root, now = new Date() }) {
  try { return retroCard({ rows: readRetro(join(dirname(ledgerFile(config, root)), RETRO_CARD_FILE)), now }); } catch { return null; }
}

/** Problems of `s.retro` (optional; `null` = no tile). @returns {string[]} */
export function retroProblems(s) {
  if (!('retro' in s) || s.retro === null) return [];
  const out = only(s.retro, ['week', 'month']);
  if (out[0] === 'not an object') return out;
  for (const k of ['week', 'month']) {
    const w = s.retro[k];
    out.push(...only(w, ['tasks', 'firstPass', 'pct']).map((p) => `retro.${k}: ${p}`));
    if (!Number.isInteger(w?.tasks) || w.tasks < 0 || w.tasks > 1e6) out.push(`retro.${k}.tasks: integer`);
    if (!Number.isInteger(w?.firstPass) || w.firstPass < 0 || w.firstPass > (w?.tasks ?? 0)) out.push(`retro.${k}.firstPass: integer not above tasks`);
    if (w?.pct !== null && !(Number.isInteger(w?.pct) && w.pct >= 0 && w.pct <= 100)) out.push(`retro.${k}.pct: 0-100 or null`);
  }
  return out;
}
