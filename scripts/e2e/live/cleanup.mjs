// scripts/e2e/live/cleanup.mjs - T22a (#420): deletes the branches `e2e/*` of the scratch repository that are older than 7 days. It never touches another ref.
import { BRANCH_MAX_AGE_DAYS, BRANCH_PREFIX, E2E_REPO } from './constants.mjs';

const DAY = 24 * 60 * 60 * 1000;
/** @param {{ name: string, date: string }[]} branches name without `refs/heads/`, date = ISO date of the tip commit. @returns {string[]} the names to delete */
export function staleBranches(branches, now = new Date(), maxAgeDays = BRANCH_MAX_AGE_DAYS) {
  return branches.filter((b) => b.name.startsWith(BRANCH_PREFIX) && Number.isFinite(Date.parse(b.date)) && now.getTime() - Date.parse(b.date) > maxAgeDays * DAY).map((b) => b.name);
}

export async function cleanupBranches(api, { repo = E2E_REPO, now = new Date(), log = () => {} } = {}) {
  const refs = await api.request('GET', `/repos/${repo}/git/matching-refs/heads/${BRANCH_PREFIX}`);
  const branches = [];
  for (const r of refs.data ?? []) {
    const commit = await api.request('GET', `/repos/${repo}/git/commits/${r.object.sha}`);
    branches.push({ name: r.ref.replace(/^refs\/heads\//, ''), date: commit.data?.committer?.date });
  }
  const stale = staleBranches(branches, now);
  for (const name of stale) { await api.request('DELETE', `/repos/${repo}/git/refs/heads/${name.split('/').map(encodeURIComponent).join('/')}`); log(`deleted ${name}`); }
  return { checked: branches.length, deleted: stale };
}
