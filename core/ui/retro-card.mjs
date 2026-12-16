// core/ui/retro-card.mjs — the tile "Passed on the first try" of `status.json` (T23b, #452): the share of tasks merged after one round, for 7 and 30 days.
// Reads `retro-ledger.jsonl` (T20a, #451) NEXT TO the dispatch ledger. PUBLIC document: only counts and percentages — never a cause, an area, a title or a text.
// No file / no rows in 30 days / a damaged file = `null` (no key in the document): the page then shows "no data yet", never a zero.
// The tile is independent of the T20a code (a closed list of fields is read here); the definition is the same: merged, rounds = 1, the task has no STOP / budget row.
import { closeSync, constants as fsConst, openSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ledgerFile } from '#core/dispatch/ledger-path.mjs';

export const RETRO_CARD_FILE = 'retro-ledger.jsonl';
export const RETRO_WINDOWS = Object.freeze({ week: 7, month: 30 });
const DAY = 86_400_000;
const OUTCOMES = ['merged', 'closed', 'stop', 'budget'];
const NOFOLLOW = fsConst.O_NOFOLLOW ?? 0;
const only = (obj, keys) => (obj && typeof obj === 'object' && !Array.isArray(obj) ? Object.keys(obj).filter((k) => !keys.includes(k)).map((k) => `unknown field ${k}`) : ['not an object']);

/** Rows of the file reduced to the fields this tile needs; damaged lines are skipped; no file = []. A symlink at the path throws. */
export function readRetroRows(file) {
  let fd;
  try { fd = openSync(file, fsConst.O_RDONLY | NOFOLLOW); } catch (err) { if (err?.code === 'ENOENT') return []; throw err; }
  let text;
  try { text = readFileSync(fd, 'utf8'); } finally { closeSync(fd); }
  return text.split('\n').filter(Boolean).flatMap((l) => {
    try {
      const r = JSON.parse(l);
      const ok = Number.isInteger(r?.issue) && r.issue > 0 && OUTCOMES.includes(r.outcome) && !Number.isNaN(Date.parse(r?.ts));
      return ok ? [{ issue: r.issue, outcome: r.outcome, rounds: Number.isInteger(r.rounds) ? r.rounds : null, ts: Date.parse(r.ts) }] : [];
    } catch { return []; }
  });
}

/** Tasks seen in the window and how many of them passed on the first try. `pct` is null when there is no task (never 0 % of nothing). */
function windowOf(rows, now, days) {
  const inWin = rows.filter((r) => r.ts >= now.getTime() - days * DAY && r.ts <= now.getTime());
  const stopped = new Set(rows.filter((r) => r.outcome === 'stop' || r.outcome === 'budget').map((r) => r.issue));
  const tasks = new Set(inWin.map((r) => r.issue)).size;
  const firstPass = new Set(inWin.filter((r) => r.outcome === 'merged' && r.rounds === 1 && !stopped.has(r.issue)).map((r) => r.issue)).size;
  return { tasks, firstPass, pct: tasks === 0 ? null : Math.round((firstPass / tasks) * 100) };
}

/** Pure part. `null` = no row in the last 30 days (no data). */
export function retroCard({ rows, now }) {
  const month = windowOf(rows, now, RETRO_WINDOWS.month);
  if (month.tasks === 0) return null;
  return { week: windowOf(rows, now, RETRO_WINDOWS.week), month };
}

/** The tile from the state file next to the dispatch ledger; any problem (no file, a symlink, damaged) = `null`. */
export function buildRetro({ config, root, now = new Date() }) {
  try { return retroCard({ rows: readRetroRows(join(dirname(ledgerFile(config, root)), RETRO_CARD_FILE)), now }); } catch { return null; }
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
