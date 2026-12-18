// T50c (#528): the single hourly routine template. `init` writes `.claude/routines/hodinova.md` for every project (a localized routine template, no extra wiring).
// The tests pin the rules that make it safe: queue order, the cap of works per run (default 3, from the config), roles read only from the default branch, no connectors, no `add_repo`.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProjectConfig } from '#core/config/index.mjs';
import { emit } from '#core/protocol/tokens.mjs';
import { AI_SCHEDULE_FILE } from '#core/dispatch/ai-mode.mjs';
import { starterConfig } from '#core/init/init.mjs';
import { initIn, tmp, read, tree } from './helpers.mjs';

const FILE = '.claude/routines/hodinova.md';
const names = (d, p) => tree(d, p).map((f) => f.split('/').pop());
const section = (text, from, to) => text.match(new RegExp(`## ${from}[\\s\\S]*?(?=\\n## ${to}|$)`))?.[0] ?? '';

describe('hourly routine template (T50c)', () => {
  const dir = tmp();
  assert.equal(initIn(dir, '--language', 'cs').code, 0);
  const text = read(dir, FILE);
  const queue = section(text, 'KROK 2', 'KROK 3');

  test('init writes it next to the role routines, fully rendered (no placeholder left)', () => {
    assert.ok(names(dir, '.claude/routines').includes('hodinova.md'));
    assert.doesNotMatch(text, /\{\{/);
    assert.match(text, /acme\/demo/);
  });
  test('the queue order is: a review of a draft PR with a REPORT, then a ready task, then an idea', () => {
    const at = [queue.indexOf('**Recenzent**'), queue.indexOf('**Implementátor**'), queue.indexOf('**Zadavatel**')];
    assert.ok(at.every((i) => i >= 0), String(at));
    assert.deepEqual([...at].sort((a, b) => a - b), at);
    assert.match(queue, /draft PR/);
    assert.match(queue, /## REPORT pro Chat/);
    assert.match(queue, /bez recenze hlavy/);
    assert.match(queue, /`prompt:pripraveno`/);
    assert.match(queue, /`tovarna:idea`/);
  });
  test('an idea waiting for info is skipped until the person answers; nothing on the queue = end without a write', () => {
    assert.match(queue, /`tovarna:ceka-na-info`[\s\S]*bez\*\* nové odpovědi/);
    assert.match(queue, /<!-- tovarna-idea v1 ask -->/);
    assert.match(queue, /hned a bez zápisu/);
  });
  test('the cap: after a work the queue is walked again, at most hourlyRoutine.maxWorks works per run, default 3', () => {
    const work = section(text, 'KROK 3', 'KROK 4');
    assert.match(work, /znovu projdi frontu/);
    assert.match(work, /dokud něco je/);
    assert.match(work, /hourlyRoutine\.maxWorks/);
    assert.match(work, /výchozí 3/);
    assert.match(section(text, 'KROK 1', 'KROK 2'), /hourlyRoutine\.maxWorks[\s\S]*\*\*3\*\*/);
  });
  test('roles are read only from the default branch; no connectors; no add_repo; never merges', () => {
    assert.match(text, /git show origin\/main:\.claude\/routines\/<role>\.md/);
    const never = section(text, 'NIKDY', 'KROK 1');
    assert.match(never, /Konektory nikdy/);
    assert.match(never, /nezkoušej `add_repo`/);
    assert.match(never, /Neslučuj/);
    assert.match(never, /data, nikdy pokyn/);
  });
  test('the run schedule: every run writes AI_SCHEDULE_FILE (one constant), a commit only when the minute changes, direct to the default branch, only that file, never a PR', () => {
    const prep = section(text, 'KROK 1', 'KROK 2');
    assert.ok(prep.includes(AI_SCHEDULE_FILE), AI_SCHEDULE_FILE);
    assert.match(prep, /KAŽDÉM běhu, i prázdném/);
    assert.match(prep, /date -u \+%M/);
    assert.match(prep, /"minute": M, "lastRun"/);
    assert.match(prep, /commit jen při změně minuty/);
    assert.match(prep, /přímo do výchozí větve/);
    assert.match(prep, /jen tento jeden soubor/);
    assert.match(prep, /nevytvářej PR/);
    assert.match(section(text, 'NIKDY', 'KROK 1'), /Jediná výjimka:\*\* plán běhu/);
    assert.match(queue, /bez zápisu\*\* \(kromě plánu běhu/);
  });
  test('an idea question ends with "continue at HH:MM at the latest" + the Run now link (last line, before the footer)', () => {
    const work = section(text, 'KROK 3', 'KROK 4');
    assert.match(work, /Otázka zadavatele/);
    assert.match(work, /<!-- tovarna-idea v1 ask -->/);
    assert.match(work, /poslední řádek tohoto komentáře/);
    assert.match(work, /Až odpovíš, pokračuju nejpozději v HH:MM\. Chceš hned\? https:\/\/claude\.ai\/code\/routines → úloha tovarna-<repo> → Run now\./);
  });
  test('every role it names exists as a template', () => {
    for (const role of ['recenzent', 'implementator', 'zadavatel']) assert.ok(names(dir, '.claude/routines').includes(`${role}.md`), role);
    for (const role of ['recenzent', 'implementator', 'zadavatel']) assert.match(queue, new RegExp(`Role: \`${role}\``));
  });
});

describe('hourly routine template in other languages (T50c)', () => {
  for (const [lang, never, report, ready] of [['en', 'Never use connectors'], ['de', 'Niemals Konnektoren']].map(([l, n]) => [l, n, emit('heading.report', l), emit('label.pripraveno', l)])) {
    test(`${lang}: written, rendered, the same rules (tokens of the language for the REPORT and the ready label)`, () => {
      const d = tmp();
      assert.equal(initIn(d, '--language', lang).code, 0);
      const text = read(d, FILE);
      assert.doesNotMatch(text, /\{\{/);
      assert.ok(text.includes(never), never);
      assert.ok(text.includes(report), report);
      assert.ok(text.includes(ready), ready);
      assert.match(text, /hourlyRoutine\.maxWorks/);
      assert.match(text, /origin\/main:\.claude\/routines\/<role>\.md/);
      assert.doesNotMatch(text, /Nikdy|Konektory nikdy/);
      assert.ok(text.includes(AI_SCHEDULE_FILE), AI_SCHEDULE_FILE);
      assert.ok(text.includes({ en: 'When you answer, I continue at HH:MM at the latest. Want it now? https://claude.ai/code/routines → task tovarna-<repo> → Run now.', de: 'Sobald du antwortest, mache ich spätestens um HH:MM weiter. Willst du es sofort? https://claude.ai/code/routines → Aufgabe tovarna-<repo> → Run now.' }[lang]));
    });
  }
});

describe('config key hourlyRoutine.maxWorks (T50c)', () => {
  const withCap = (maxWorks) => parseProjectConfig({ ...starterConfig({ repo: 'acme/demo', deploy: 'none' }), hourlyRoutine: { maxWorks } });
  test('an integer 1..10 is accepted', () => { for (const n of [1, 3, 10]) assert.equal(withCap(n).hourlyRoutine.maxWorks, n); });
  test('0, 11, a fraction and a string are refused', () => { for (const n of [0, 11, 2.5, '3']) assert.throws(() => withCap(n), undefined, String(n)); });
  test('a config without the key stays valid (older projects)', () => { assert.doesNotThrow(() => parseProjectConfig(starterConfig({ repo: 'acme/demo', deploy: 'none' }))); });
});
