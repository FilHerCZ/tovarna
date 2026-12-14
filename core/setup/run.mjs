// core/setup/run.mjs — `tovarna setup`: answers -> plan -> existing `runInit` -> docs/instalace.md -> offline `doctor` -> "what remains by hand" (T6a, issue #178).
// A wrapper over `init` / `doctor`: no new factory logic. T6b (#182): with `github` the steps of core/setup/steps/ then configure the repository through `gh` (labels, environments, ruleset,
// secrets, files as a draft PR, online doctor, trial issue); without `github` (`--no-github`) nothing is written to GitHub (the only call is the read-only `gh repo view`, injectable).
// Exit codes: 0 ok (doctor findings are reported, not an exit code: a fresh project has placeholders), 1 init conflict, 2 bad input / repo not found / `gh` not logged in, 3 a GitHub step failed (the rest ran).
import { runInit } from '#core/init/init.mjs';
import { runDoctor } from '#core/doctor/run.mjs';
import { realRoot, stateOf, writeSafe } from '#core/init/fs-safe.mjs';
import { lacksPackageJson, missingScripts } from '#core/init/node-project.mjs';
import { CONFIG_FILE } from '#core/config/index.mjs';
import { loadProject } from '#core/init/project.mjs';
import { accountsLines } from './accounts.mjs';
import { approverList, initOptions, normalizeAnswers } from './answers.mjs';
import { GUIDE_FILE, manualLines, planLines, projectGuide } from './guide.mjs';
import { authProblem, brief, realExec, repoProblem } from './steps/exec.mjs';
import { privateActionsWarning, repoIsPrivate } from './steps/preflight.mjs';
import { STEPS, runSteps } from './steps/index.mjs';
import { overviewLines } from './overview.mjs';
import { installItems, isBeginnerConfig, statusLines, syncChecklistIssue, verifyItems } from './checklist.mjs';
import { ghApi } from './steps/exec.mjs';
import { t } from '#core/i18n/index.mjs';

/** Default repo check (T9c): REST `GET /repos/{repo}` (existence + admin right), read-only; `gh repo view` (GraphQL) is blocked behind proxies. Name kept for the CLI. @returns {string|null} an error text or null */
export function ghRepoView(repo, exec = realExec) { return repoProblem(exec, repo); }

/** T9e: what the questions may depend on in the target directory: `noPackageJson` = it has no package.json (an unreadable / missing directory = false: nothing is asked, `init` reports the problem). */
export function setupContext(dir) {
  try { return { noPackageJson: lacksPackageJson(realRoot(dir)) }; } catch { return { noPackageJson: false }; }
}

/** Where the person finishes what the wizard could not do (Settings pages of the repository). */
export const settingsUrls = (repo) => ({ environments: `https://github.com/${repo}/settings/environments`, rules: `https://github.com/${repo}/settings/rules`, actions: `https://github.com/${repo}/settings/actions`, secrets: `https://github.com/${repo}/settings/secrets/actions`, pulls: `https://github.com/${repo}/pulls` });

/**
 * @param {{ raw: object, dir: string, plan?: boolean, skipRepoCheck?: boolean, checkRepo?: (repo: string) => string|null, doctor?: Function,
 *   github?: { exec: Function, confirm: (text: string) => Promise<boolean>, readSecret: (name: string, env: string) => Promise<string|null>, yes?: boolean, canConfirm?: boolean, date?: string }|null }} o
 * @returns {Promise<{ code: number, lines: string[] }>}
 */
export async function runSetup({ raw, dir, plan = false, skipRepoCheck = false, checkRepo = ghRepoView, doctor = runDoctor, env = process.env, github = null }) {
  const { answers: a, errors } = normalizeAnswers(raw, { lenient: plan, ctx: setupContext(dir) });
  if (errors.length) return { code: 2, lines: errors.map((e) => `setup: ${e}`) };
  // T7q: the texts of the wizard and the config `init` writes share ONE language: the answer `projectLanguage` (its default is `en`, normalizeAnswers fills it), so an answers file without it is English everywhere.
  const lang = a.projectLanguage;
  const T = (k, v) => t(`setup.run.${k}`, v, lang);
  const profile = { repo: a.repo, sessions: a.sessions, deploy: a.deploy, notify: a.notify, run: a.run, trialIssue: a.trialIssue, beginner: github?.ci === true }; // T10c: `--ci` = the template's beginner profile
  const overview = overviewLines(profile, lang);
  const lines = [...accountsLines(a, lang), '', ...planLines(a, { github: Boolean(github), lang })];
  if (plan) return { code: 0, lines: [...lines, '', ...overview] };
  if (!skipRepoCheck) { const err = checkRepo(a.repo); if (err) return { code: 2, lines: [...lines, `setup: ${err}`, 'nothing was written'] }; }
  const warnings = [];
  if (github) {
    if (!github.yes && !github.canConfirm) return { code: 2, lines: [...lines, 'setup: GitHub is written only after your confirmation: run in a terminal, or pass --yes (or --no-github for the files only)', 'nothing was written'] };
    const auth = github.ci ? null : authProblem(github.exec); // T10a: the token of a workflow has no `GET /user` (an installation token); `--ci` reads the issue with it instead
    if (auth) return { code: 2, lines: [...lines, `setup: ${auth}`, 'nothing was written'] };
    if (a.run === 'actions' && repoIsPrivate(github.exec, a.repo) === true) warnings.push(...privateActionsWarning(undefined, lang));
  }
  // T9g (#246): the overview comes BEFORE the first change, with a question (a person at the terminal); `say` prints at once, otherwise it is part of the result.
  if (github?.say) github.say(overview.join('\n')); else lines.push('', ...overview);
  if (github && !github.yes && !(await github.confirm(t('overview.proceed', {}, lang)))) return { code: 2, lines: [...lines, 'setup: stopped after the overview', 'nothing was written'] };
  let root;
  try { root = realRoot(dir); } catch (e) { return { code: 2, lines: [...lines, e.message] }; }
  const files = [];
  if (github && stateOf(root, CONFIG_FILE) === 'file') {
    // T6b: a second run (the files are already there): `init` would refuse to overwrite, so only the GitHub steps run (they are idempotent). Another repository = refused.
    let have;
    try { have = loadProject(root).config.project.repo; } catch (e) { return { code: 2, lines: [...lines, `setup: ${CONFIG_FILE} exists but cannot be read (${String(e.message).split('\n')[0]})`] }; }
    if (have.toLowerCase() !== a.repo.toLowerCase()) return { code: 2, lines: [...lines, `setup: ${CONFIG_FILE} in ${root} is for ${have}, not ${a.repo}`, 'nothing was written'] };
    lines.push('', `init: ${CONFIG_FILE} already exists (same repository): the files are not written again, only the GitHub steps run`);
  } else {
    const init = await (github?.initWith ?? runInit)(initOptions(a, root)); // T10a: `--ci` stages the init and never writes workflows (core/setup/ci.mjs)
    lines.push('', ...init.lines);
    if (init.code !== 0) return { code: init.code, lines };
    files.push(...(init.files ?? []));
    try {
      if (stateOf(root, GUIDE_FILE) === 'file') lines.push(`guide: ${GUIDE_FILE} already exists, left as it is`);
      else { writeSafe(root, GUIDE_FILE, projectGuide(a, lang)); lines.push(`create ${GUIDE_FILE}`); files.push(GUIDE_FILE); }
    } catch (e) { lines.push(`guide: not written (${e.message})`); }
  }
  const d = await doctor({ dir: root, online: false, env });
  lines.push('', T('doctorOffline'), ...d.lines.map((l) => `  ${l}`), `  ${T('placeholdersExpected')}`);
  if (warnings.length) lines.push('', ...warnings);
  const manual = [...manualLines(a, lang)];
  let code = 0;
  // T9e: an existing package.json without the scripts the factory commands call is reported (never changed): the CI would be red until the person adds them.
  const lacking = (() => { try { return missingScripts(root, loadProject(root).config.commands); } catch { return []; } })();
  if (lacking.length) manual.push(T('missingScripts', { scripts: lacking.join(', ') }));
  let prUrl;
  let extra = {};
  if (github) {
    const r = await githubSteps({ a, root, files, github, doctor, env, lines, lang });
    manual.push(...r.manual);
    prUrl = r.prUrl;
    extra = { results: r.results, checklist: r.checklist, stepManual: r.manual, stepOptional: r.optional }; // T10a: the structured result for the summary of `--ci`
    if (r.failed) code = 3;
  }
  // T9e: the LAST line says what is the only mandatory click of a person (the captain does not run yet, so nothing merges the installation PR by itself).
  if (prUrl) manual.push(T('mergePr', { url: prUrl }));
  lines.push('', T('manualHeader'), ...manual.map((l, i) => `  ${i + 1}. ${l}`));
  if (github) lines.push('', T('linksHeader'), ...Object.entries(settingsUrls(a.repo)).map(([k, v]) => `  ${k}: ${v}`));
  return { code, lines, manual, prUrl, ...extra };
}

/** The GitHub part: steps -> online doctor (read only) -> trial issue. Appends to `lines`; returns the manual items and whether a step failed. */
async function githubSteps({ a, root, files, github, doctor, env, lines, lang }) {
  const T = (k, v) => t(`setup.run.${k}`, v, lang);
  const { config, releaseTrain } = loadProject(root);
  const pinManual = [];
  const ctx = { answers: { ...a, approvers: approverList(a.approvers) }, root, repo: a.repo, config, releaseTrain, files, exec: github.exec, confirm: github.confirm, readSecret: github.readSecret, lang, date: github.date ?? new Date().toISOString().slice(0, 10) };
  lines.push('', 'GitHub:');
  const steps = github.steps ?? STEPS; // T10a: `--ci` passes its own list (same order, three differences)
  const main = await runSteps(ctx, { steps: steps.filter((s) => s.id !== 'issue') });
  lines.push(...main.lines.map((l) => `  ${l}`));
  const tok = github.exec('gh', ['auth', 'token']);
  const token = tok.status === 0 ? String(tok.stdout).trim() : '';
  if (token) {
    const online = await doctor({ dir: root, online: true, env: { ...env, [config.doctor?.tokenEnv ?? 'GH_TOKEN']: token } });
    lines.push('', T('doctorOnline'), ...online.lines.map((l) => `  ${l}`));
    // T9c (#239 A9): a missing / unreadable tag of the tovarna repository is a manual item with the exact next step (the online doctor reports it as `online-pin`).
    for (const f of (online.findings ?? []).filter((x) => x.id === 'online-pin' && x.slug && x.ref)) pinManual.push(T(f.level === 'error' ? 'pinMissing' : 'pinUnreadable', { slug: f.slug, ref: f.ref }));
  } else lines.push('', `doctor (online): skipped (no \`gh\` token: ${brief(tok.stderr)})`);
  const trial = await runSteps(ctx, { steps: steps.filter((s) => s.id === 'issue'), skip: a.trialIssue === 'ne' ? ['issue'] : [] });
  lines.push(...trial.lines.map((l) => `  ${l}`));
  const all = [...main.results, ...trial.results];
  const ids = (status) => all.filter((r) => r.status === status).map((r) => r.id).join(', ');
  lines.push('', T('summary', { done: ids('done') || T('nothingNew'), nochange: ids('nochange') || '-', skipped: ids('skipped') || '-', manual: ids('manual') || '-', failed: ids('failed') || '-' }));
  if (ctx.prUrl) lines.push(T('prLine', { url: ctx.prUrl }));
  const state = await checklistState({ a, root, config, releaseTrain, github, lang, limited: Boolean(github.ci) });
  lines.push('', ...state.lines);
  return { prUrl: ctx.prUrl, manual: [...main.manual, ...trial.manual, ...pinManual], optional: [...main.optional, ...trial.optional], failed: all.some((r) => r.status === 'failed'), results: all, checklist: state.url };
}

/** T9g: the closing state (✅ / ⬜ / ⚠️ per item) and the checklist issue in the target project; an issue the GitHub / proxy refuses is a line, never a failed setup. */
async function checklistState({ a, root, config, releaseTrain, github, lang, limited = false }) {
  const profile = { repo: a.repo, sessions: a.sessions, deploy: a.deploy, notify: a.notify, run: a.run, trialIssue: a.trialIssue, beginner: github?.ci === true || isBeginnerConfig(config) };
  const api = (m, p, b) => ghApi(github.exec, m, p, b);
  try {
    const rows = await verifyItems(installItems(profile), { api, repo: a.repo, root, config, releaseTrain, profile, limited });
    const lines = statusLines(rows, lang);
    let url;
    try { const r = await syncChecklistIssue({ api, repo: a.repo, rows, lang }); lines.push(`checklist: ${r.url}`); url = r.url; } catch (e) { lines.push(`checklist: issue not written (${String(e.message).split('\n')[0].slice(0, 160)}) — \`tovarna overview --status\` shows the state`); }
    return { lines, url };
  } catch (e) { return { lines: [`checklist: not verified (${String(e.message).split('\n')[0].slice(0, 160)})`] }; }
}
