// T10a (#251): the issue form of `tovarna setup --ci`: the parser (en, cs, empty values, unknown section, ...) and the generated YAML (the form and QUESTIONS cannot drift apart).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse as parseYaml } from 'yaml';
import { LANGUAGES, missingKeys, resetMissing } from '#core/i18n/index.mjs';
import { QUESTIONS, normalizeAnswers } from '../answers.mjs';
import { FORM_KEYS, formChoices, formLabel, issueFormYaml, optionText, parseIssueForm } from '../issue-form.mjs';
import { formBody } from './form-body.mjs';

test('form keys are keys of QUESTIONS; the labels differ per question in every language; the catalog has no hole', () => {
  resetMissing();
  const keys = new Set(QUESTIONS.map((q) => q.key));
  for (const k of FORM_KEYS) assert.ok(keys.has(k), k);
  for (const lang of LANGUAGES) {
    const labels = FORM_KEYS.map((k) => formLabel(k, lang));
    assert.equal(new Set(labels.map((l) => l.toLowerCase())).size, labels.length, `labels in ${lang} are unique`);
    for (const l of labels) assert.ok(l && !l.startsWith('setup.'), l);
  }
  // nothing a beginner cannot answer: no repo / owner (come from the job), no secrets, no commands of another stack
  for (const bad of ['repo', 'owner', 'agent', 'packageJson', 'installCommand', 'buildCommand', 'checkCommand', 'checkFullCommand']) assert.ok(!FORM_KEYS.includes(bad), bad);
  issueFormYaml('en'); issueFormYaml('cs');
  assert.deepEqual(missingKeys(), []);
});

test('parser: an English form, every value is mapped by the label to the key of the question', () => {
  const { answers, errors, warnings, lang } = parseIssueForm(formBody({ projectLanguage: 'en', approvers: 'bob, acme/platform', sessions: 'codex', run: 'manual', deploy: 'firebase', notify: 'webhook', format: 'teams', build: 'codemagic', trialIssue: 'no', chat: 'yes', language: 'English', collaborators: 'no' }));
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.equal(lang, 'en');
  assert.deepEqual(answers, { projectLanguage: 'en', approvers: 'bob, acme/platform', sessions: 'codex', run: 'manual', deploy: 'firebase', notify: 'webhook', format: 'teams', build: 'codemagic', trialIssue: 'ne', chat: 'ano', language: 'English', collaborators: 'ne' });
  assert.deepEqual(normalizeAnswers({ ...answers, repo: 'acme/demo' }).errors, [], 'the answers are accepted by the wizard');
});

test('parser: a Czech form (Czech labels, ano / ne) gives the same answers; the language of the labels is the language of the run', () => {
  const body = formBody({ approvers: 'bob', sessions: 'claude-routines', trialIssue: 'ano', chat: 'ne', collaborators: 'ne' }, 'cs');
  assert.ok(body.includes('### Další schvalovatelé'));
  const { answers, errors, lang } = parseIssueForm(body);
  assert.deepEqual(errors, []);
  assert.equal(lang, 'cs');
  assert.deepEqual(answers, { approvers: 'bob', sessions: 'claude-routines', trialIssue: 'ano', chat: 'ne', collaborators: 'ne' });
  assert.equal(parseIssueForm(formBody({ projectLanguage: 'en' }, 'cs')).lang, 'en', 'the answered project language wins over the language of the labels');
});

test('parser: `_No response_` (and an empty value) is the default of the question: the key is NOT in the answers', () => {
  const { answers, errors } = parseIssueForm(formBody({}));
  assert.deepEqual(errors, []);
  assert.deepEqual(answers, {});
  const norm = normalizeAnswers({ ...answers, repo: 'acme/demo' });
  assert.deepEqual(norm.errors, []);
  assert.equal(norm.answers.sessions, 'claude-routines');
  assert.equal(norm.answers.trialIssue, 'ano');
  assert.equal(parseIssueForm('### Project language\n\n').answers.projectLanguage, undefined);
});

test('parser: an unknown section is an error (never guessed), a duplicate and text outside the sections too; CRLF and spaces are fine', () => {
  const unknown = parseIssueForm(`${formBody({})}\n\n### Favourite colour\n\nblue`);
  assert.deepEqual(unknown.errors, ['unknown section "Favourite colour"']);
  assert.ok(parseIssueForm(`${formBody({})}\n\n### ${formLabel('sessions', 'cs')}\n\ncodex`).errors.some((e) => e.includes('twice')));
  assert.ok(parseIssueForm(`hello\n\n${formBody({})}`).errors.includes('text outside of the form sections'));
  const none = parseIssueForm('just a sentence');
  assert.equal(none.errors.length, 1);
  assert.ok(none.errors[0].includes('not created from the setup form'));
  assert.deepEqual(parseIssueForm(formBody({ sessions: 'codex' }).replaceAll('\n', '\r\n')).answers, { sessions: 'codex' });
  assert.deepEqual(parseIssueForm(`###   ${formLabel('sessions', 'en').toUpperCase()}  \n\n  codex  \n`).answers, { sessions: 'codex' }, 'label compared without case and padding, value trimmed');
});

test('parser: a value outside the choices is an error that names the field; case does not matter; agent-cli and server are not offered to a beginner', () => {
  const bad = parseIssueForm(formBody({ sessions: 'magic', run: 'server', trialIssue: 'maybe', projectLanguage: 'xx' }));
  assert.equal(bad.errors.length, 4, bad.errors.join('\n'));
  assert.ok(bad.errors.every((e) => /not one of/.test(e)));
  assert.ok(bad.errors.some((e) => e.includes('Who does the work') && e.includes('"magic"')));
  assert.deepEqual(parseIssueForm(formBody({ sessions: 'CoDex', trialIssue: 'NO' })).answers, { sessions: 'codex', trialIssue: 'ne' });
  assert.ok(!formChoices(QUESTIONS.find((q) => q.key === 'sessions')).includes('agent-cli'));
  assert.deepEqual(formChoices(QUESTIONS.find((q) => q.key === 'run')), ['actions', 'manual']);
  assert.ok(parseIssueForm(formBody({ approvers: 'a\nb' })).errors.some((e) => e.includes('one line')));
});

test('parser: an answer to a conditional question that does not apply is dropped with a warning (a dropdown that cannot be left unset)', () => {
  const r = parseIssueForm(formBody({ notify: 'none', format: 'slack', chat: 'no', language: 'English' }));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.answers, { notify: 'none', chat: 'ne' });
  assert.equal(r.warnings.length, 2);
});

test('generated YAML: valid, items have `id` = key of QUESTIONS, dropdown options = the choices, defaults = the defaults of the questions (en and cs)', () => {
  for (const lang of LANGUAGES) {
    const form = parseYaml(issueFormYaml(lang));
    assert.ok(form.name && form.description && form.title);
    const items = form.body.filter((b) => b.type !== 'markdown');
    assert.deepEqual(items.map((i) => i.id), FORM_KEYS);
    assert.ok(form.body[0].type === 'markdown' && /token/i.test(form.body[0].attributes.value), 'the form warns against pasting a secret');
    assert.equal(new Set(items.map((i) => i.attributes.label)).size, items.length, 'GitHub needs unique labels');
    for (const item of items) {
      const q = QUESTIONS.find((x) => x.key === item.id);
      assert.equal(item.attributes.label, formLabel(item.id, lang));
      if (q.choices) {
        assert.equal(item.type, 'dropdown');
        const want = q.yesNo ? q.choices : formChoices(q);
        assert.deepEqual(item.attributes.options, want.map((c) => optionText(q, c, lang)));
        assert.equal(new Set(item.attributes.options).size, want.length);
        assert.ok(!item.attributes.options.some((o) => o === 'None'), 'GitHub reserves "None"');
        if (item.attributes.default !== undefined) assert.equal(want[item.attributes.default], q.def({}), `default of ${item.id}`);
        assert.equal(item.validations.required, item.attributes.default !== undefined);
      } else assert.equal(item.type, 'input');
    }
  }
  const custom = parseYaml(issueFormYaml('en', { title: 'Install: ', labels: ['tovarna:install'] }));
  assert.deepEqual([custom.title, custom.labels], ['Install: ', ['tovarna:install']]);
});

test('round trip: every option of every dropdown of the generated form is read back to its choice (both languages)', () => {
  for (const lang of LANGUAGES) {
    const items = parseYaml(issueFormYaml(lang)).body.filter((b) => b.type === 'dropdown');
    for (const item of items) {
      const q = QUESTIONS.find((x) => x.key === item.id);
      const want = q.yesNo ? q.choices : formChoices(q);
      item.attributes.options.forEach((opt, i) => {
        const r = parseIssueForm(formBody({ [item.id]: opt }, lang));
        assert.deepEqual(r.errors, [], `${lang} ${item.id}=${opt}`);
        if (!q.when) assert.equal(r.answers[item.id], want[i], `${lang} ${item.id}=${opt}`);
      });
    }
  }
});
