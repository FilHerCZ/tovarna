#!/usr/bin/env node
// scripts/workflows/update.mjs - the task `update` of `tovarna-update.yml` (T12c, #267): the weekly "is there a newer tovarna?" check of a project.
//   node scripts/workflows/run-task.mjs update
// 1. reads the exact pins (`uses: <owner>/tovarna/...@vX.Y.Z`) of the installed `.github/workflows/*.yml` of the checkout (the default branch),
// 2. asks the PUBLIC API for the latest release (no token: a failure is a ::warning:: and exit 0 - GitHub being down must not turn a project red),
// 3. newer release: with the optional secret TOVARNA_UPDATE_TOKEN a ready pull request (path b), otherwise - and when the PR fails - the ONE issue with the plain-words
//    changelog and the clicks (path a; GITHUB_TOKEN may not change `.github/workflows/`). Up to date: an open update issue is closed.
// Everything from the release (text, tag, URL) is DATA: validated, cut, never interpolated into a shell. exit 2 = bad input (no token / config), 0 otherwise.
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ghClient } from '#core/github/gh.mjs';
import { DEFAULT_LANGUAGE, isLanguage, t } from '#core/i18n/index.mjs';
import { loadProject } from '#core/init/project.mjs';
import { LATEST_RELEASE_URL, MAX_FILES, UPDATE_LABEL, UPDATE_LABEL_COLOR, UPDATE_TOKEN_ENV } from '#core/update/constants.mjs';
import { parseTag, classifyPins } from '#core/update/version.mjs';
import { hasMarker, planUpdate, updateIssue } from '#core/update/plan.mjs';
import { openUpdatePr } from '#core/update/pr.mjs';

const isBot = (u) => u?.type === 'Bot';
const fail = (out, msg) => { out(`::error::update: ${msg}`); return 2; };
const WF_FILE = /^[A-Za-z0-9._-]+\.ya?ml$/;

/** The installed workflow files of the checkout (a plain directory listing; names are validated again before they become links). */
export function readWorkflows(root) {
  const dir = join(root, '.github', 'workflows');
  let names = [];
  try { names = readdirSync(dir).filter((f) => WF_FILE.test(f)).sort().slice(0, MAX_FILES * 2); } catch { /* no workflows installed */ }
  return names.map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
}

/** The latest release without a token. `null` = cannot be read or has no exact tag (the caller warns and stops). */
export async function fetchLatest(fetchImpl = fetch) {
  try {
    const res = await fetchImpl(LATEST_RELEASE_URL, { headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'tovarna-update' } });
    if (!res.ok) return null;
    const r = await res.json();
    if (!parseTag(r?.tag_name)) return null;
    return { tag: r.tag_name, url: typeof r.html_url === 'string' ? r.html_url : '', body: typeof r.body === 'string' ? r.body : '' };
  } catch { return null; }
}

async function ensureLabel(gh, repo) {
  try { await gh.call('GET', `/repos/${repo}/labels/${encodeURIComponent(UPDATE_LABEL)}`); } catch (e) { if (e?.status === 404) await gh.call('POST', `/repos/${repo}/labels`, { name: UPDATE_LABEL, color: UPDATE_LABEL_COLOR }); else throw e; }
}

/** The update issues of the factory (label + marker + written by a bot), newest first, open and closed. */
async function findIssues(gh, repo) {
  const list = await gh.paginate(`/repos/${repo}/issues?state=all&labels=${encodeURIComponent(UPDATE_LABEL)}`);
  return list.filter((i) => !i.pull_request && isBot(i.user) && hasMarker(i.body)).sort((a, b) => b.number - a.number).map((i) => ({ number: i.number, state: i.state, title: i.title, body: i.body }));
}

/**
 * @param {{ argv?: string[], env?: object, client?: object, patClient?: object, fetchImpl?: Function, out?: (line: string) => void, summary?: (text: string) => void }} o `client` / `patClient` / `fetchImpl` are injected by the tests
 * @returns {Promise<number>} the exit code
 */
export async function run({ env = process.env, client, patClient, fetchImpl, out = console.log, summary } = {}) {
  const root = env.TOVARNA_PROJECT_ROOT || env.GITHUB_WORKSPACE || process.cwd();
  let project;
  try { project = loadProject(root); } catch (e) { return fail(out, String(e.message).split('\n')[0]); }
  const { project: p } = project.config;
  if (env.GITHUB_REPOSITORY && env.GITHUB_REPOSITORY.toLowerCase() !== p.repo.toLowerCase()) return fail(out, `this run is in ${env.GITHUB_REPOSITORY}, the config is for ${p.repo}`);
  const lang = isLanguage(p.language) ? p.language : DEFAULT_LANGUAGE;
  let gh = client;
  if (!gh) {
    if (!env.GITHUB_TOKEN) return fail(out, 'GITHUB_TOKEN is missing');
    gh = ghClient({ token: env.GITHUB_TOKEN, repo: p.repo });
  }
  const release = await fetchLatest(fetchImpl);
  if (!release) { out('::warning::update: the latest release of tovarna cannot be read (no exact tag or the API is unreachable); nothing was changed'); return 0; }
  const files = readWorkflows(root);
  const pins = classifyPins(files, release.tag);
  const done = (text) => { out(`update: ${text}`); summary?.(`### tovarna update\n\n${t('update.summary', { status: text }, lang)}\n`); };
  try {
    const issues = await findIssues(gh, p.repo);
    let fallbackWhy;
    if (pins.status === 'outdated' && env[UPDATE_TOKEN_ENV]) {
      try {
        const changed = files.filter((f) => pins.outdated.some((o) => o.file === f.name));
        const pr = await openUpdatePr({ gh: patClient ?? ghClient({ token: env[UPDATE_TOKEN_ENV], repo: p.repo }), repo: p.repo, base: p.defaultBranch, files: changed, release, lang });
        const open = issues.find((i) => i.state === 'open');
        if (open) await gh.call('POST', `/repos/${p.repo}/issues/${open.number}/comments`, { body: `PR #${pr.number}` }).catch(() => {});
        done(`${release.tag} - pull request #${pr.number} (${pr.action})`);
        return 0;
      } catch (e) { fallbackWhy = String(e?.message ?? e).split('\n')[0].replace(/\s+/g, ' ').slice(0, 120).replaceAll(env[UPDATE_TOKEN_ENV], '***'); out(`::warning::update: the pull request did not work out (${fallbackWhy}); falling back to the issue`); }
    }
    const issue = pins.status === 'outdated' ? updateIssue({ repo: p.repo, branch: p.defaultBranch, release, current: pins.current, outdated: pins.outdated, lang, fallbackWhy }) : null;
    const plan = planUpdate({ issues, status: pins.status, issue, latest: release.tag, current: pins.current, lang });
    if (plan.action === 'create') {
      await ensureLabel(gh, p.repo);
      const made = await gh.call('POST', `/repos/${p.repo}/issues`, { title: plan.title, body: plan.body, labels: [UPDATE_LABEL] });
      done(`${release.tag} - created the issue #${made?.number ?? '?'}`);
    } else if (plan.action === 'update') {
      await gh.call('PATCH', `/repos/${p.repo}/issues/${plan.number}`, { title: plan.title, body: plan.body });
      done(`${release.tag} - updated the issue #${plan.number}`);
    } else if (plan.action === 'close') {
      await gh.call('POST', `/repos/${p.repo}/issues/${plan.number}/comments`, { body: plan.comment });
      await gh.call('PATCH', `/repos/${p.repo}/issues/${plan.number}`, { state: 'closed', state_reason: 'completed' });
      done(`up to date - closed the issue #${plan.number}`);
    } else done(pins.status === 'none' ? 'no exact version pin to compare, nothing to do' : `${release.tag} - nothing to change (${pins.status})`);
    return 0;
  } catch (e) {
    const why = String(e?.message ?? e).split('\n')[0].slice(0, 200);
    out(`::warning::update: nothing was written (${why}). The workflow needs \`issues: write\` and \`contents: read\`.`);
    summary?.(`### tovarna update\n\nNothing was written: ${why}\n`);
    return 0;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  process.exitCode = await run({ summary: file ? (text) => appendFileSync(file, text) : undefined });
}
