// core/update/pr.mjs - OPTIONAL path (b): with a token that may change `.github/workflows/` (a PAT or a GitHub App token the person added as the secret
// TOVARNA_UPDATE_TOKEN) the update is a ready pull request instead of an issue. The token is only handed to the client; it is never printed or put into a text.
// The pull request is never merged here (the person merges it). Any error is thrown: the caller falls back to the issue.
import { MAX_FILES, updateBranch } from './constants.mjs';
import { rewritePins } from './version.mjs';
import { updateCommitMessage, updatePrBody, updatePrTitle } from './plan.mjs';

const enc = (p) => p.split('/').map(encodeURIComponent).join('/');

/**
 * @param {{ gh: { call: Function }, repo: string, base: string, files: { name: string, text: string }[], release: { tag: string, url?: string, body?: string }, lang: string }} o `files` = only the files that change
 * @returns {Promise<{ action: 'exists'|'created', number: number }>}
 */
export async function openUpdatePr({ gh, repo, base, files, release, lang }) {
  const branch = updateBranch(release.tag);
  const owner = repo.split('/')[0];
  const open = await gh.call('GET', `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`);
  if (Array.isArray(open) && open.length) return { action: 'exists', number: open[0].number };
  const ref = await gh.call('GET', `/repos/${repo}/git/ref/heads/${enc(base)}`);
  try { await gh.call('POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: ref.object.sha }); } catch (e) { if (e?.status !== 422) throw e; /* the branch of an earlier try */ }
  for (const f of files.slice(0, MAX_FILES)) {
    const path = `.github/workflows/${f.name}`;
    const cur = await gh.call('GET', `/repos/${repo}/contents/${enc(path)}?ref=${encodeURIComponent(branch)}`);
    const text = rewritePins(f.text, release.tag);
    if (text === f.text) continue;
    await gh.call('PUT', `/repos/${repo}/contents/${enc(path)}`, { message: updateCommitMessage(release.tag, lang), content: Buffer.from(text, 'utf8').toString('base64'), sha: cur.sha, branch });
  }
  const pr = await gh.call('POST', `/repos/${repo}/pulls`, { title: updatePrTitle(release.tag, lang), head: branch, base, body: updatePrBody({ release, lang }) });
  return { action: 'created', number: pr.number };
}
