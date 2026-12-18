// T59 (#573): provider parity. Every factory function has a state for every AI provider (no empty cell), every partial / missing cell points to a gap with a replacement path.
// The table lives in docs/rozhodnuti/T59-parita-poskytovatelu.md between the parity-matrix / parity-gaps markers; this test reads only that table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const doc = readFileSync(`${root}docs/rozhodnuti/T59-parita-poskytovatelu.md`, 'utf8');

export const PROVIDERS = ['Claude', 'Codex', 'Gemini', 'Copilot'];
/** The functions of the T59 inventory: a word that must appear in the first column of exactly one row. */
export const FUNCTIONS = ['Připojení bez tokenu', 'ack', 'Hodinová', 'Recenzent', 'Implementátor', 'Zadavatel', 'Opravář', 'spotřeby', 'AI nezačala', 'Okno', 'Směrování modelů', 'firmy', 'Doctor', 'Pulpit', 'Průvodce', 'kapacita'];
const OK = ['✅', '➖'];
const GAP = ['🟡', '❌'];

/** Rows of the table between `<!-- name -->` markers as arrays of trimmed cells (header and separator dropped). */
function table(name) {
  const m = doc.match(new RegExp(`<!-- ${name} -->\\n([\\s\\S]*?)<!-- /${name} -->`));
  assert.ok(m, `marker ${name} is missing`);
  return m[1].split('\n').filter((l) => l.startsWith('|')).slice(2).map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
}

const matrix = table('parity-matrix');
const gaps = table('parity-gaps');

test('matrix: the header names the four providers', () => {
  const head = doc.match(/<!-- parity-matrix -->\n\|(.*)\|/)[1].split('|').map((c) => c.trim());
  assert.deepEqual(head, ['funkce', ...PROVIDERS]);
});

test('matrix: every function of the inventory has exactly one row', () => {
  for (const f of FUNCTIONS) assert.equal(matrix.filter((r) => r[0].includes(f)).length, 1, `function "${f}" must have exactly one row`);
  assert.equal(matrix.length, FUNCTIONS.length);
});

test('matrix: no empty cell, every cell starts with a state', () => {
  for (const r of matrix) {
    assert.equal(r.length, PROVIDERS.length + 1, `row "${r[0]}" must have ${PROVIDERS.length} provider cells`);
    for (const cell of r.slice(1)) assert.ok([...OK, ...GAP].some((s) => cell.startsWith(s)), `row "${r[0]}": cell "${cell}" has no state`);
  }
});

test('matrix: a partial or missing cell names an existing gap, and no gap is orphaned', () => {
  const ids = new Set(gaps.map((g) => g[0]));
  const used = new Set();
  for (const r of matrix) for (const cell of r.slice(1)) {
    if (!GAP.some((s) => cell.startsWith(s))) continue;
    const id = cell.match(/\bG\d+\b/)?.[0];
    assert.ok(id, `row "${r[0]}": "${cell}" needs a gap id`);
    assert.ok(ids.has(id), `row "${r[0]}": gap ${id} is not in the gap table`);
    used.add(id);
  }
  for (const id of ids) assert.ok(used.has(id), `gap ${id} is not used by any cell`);
});

test('gaps: every gap has a reason, a replacement path, an estimate and an issue candidate', () => {
  assert.ok(gaps.length > 0);
  for (const g of gaps) {
    assert.equal(g.length, 5, `gap ${g[0]} must have 5 columns`);
    assert.match(g[0], /^G\d+$/);
    for (const c of g.slice(1)) assert.ok(c.length > 0, `gap ${g[0]} has an empty column`);
    assert.match(g[3], /^(\d+|viz T58)$/, `gap ${g[0]}: sessions must be a number`);
    assert.match(g[4], /T\d+[a-z+]*|#\d+/, `gap ${g[0]}: issue candidate`);
  }
});

test('rule: CLAUDE.md carries the parity rule and points to the document', () => {
  const claude = readFileSync(`${root}CLAUDE.md`, 'utf8');
  assert.match(claude, /Parita poskytovatelů AI/);
  assert.ok(claude.includes('docs/rozhodnuti/T59-parita-poskytovatelu.md'));
});
