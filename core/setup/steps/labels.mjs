// core/setup/steps/labels.mjs — step "labels": creates the factory labels that are missing (T6b, issue #182).
// The list is NOT new: it is `labels` of the work-queue data (`files.workQueue`, the same data prompt-label-sync and the queue read) plus the release-train `labels` when that file exists.
// Existing labels are never changed (names compare case-insensitively like GitHub); only POST /labels for the missing ones.
import { loadProjectFile } from '#core/config/index.mjs';
import { ADVISOR_LABEL, HELP_LABEL, FAILURE_LABEL, IDEA_LABEL } from '#core/human/constants.mjs';
import { ghApi, ghList, stepT } from './exec.mjs';

/** Label names the project's data asks for. @returns {{ names: string[], color: string }} (throws when the work-queue data cannot be read) */
export function wantedLabels(root) {
  const q = loadProjectFile('workQueue', root).labels;
  const names = [q.prompt, ...Object.values(q.state ?? {}), q.needsChanges];
  try { names.push(...Object.values(loadProjectFile('releaseTrain', root).labels ?? {}).filter((v) => typeof v === 'string')); } catch { /* the train data is optional here */ }
  names.push(HELP_LABEL, FAILURE_LABEL, IDEA_LABEL, ADVISOR_LABEL); // T14n (#357): + the advisor label; T10g2 (#264): the help issue form and the single failure issue (core/human/constants.mjs, one source)
  return { names: [...new Set(names.filter((n) => typeof n === 'string' && n.trim()))], color: q.defaultColor ?? 'ededed' };
}

export const labelsStep = {
  id: 'labels',
  plan: (ctx) => [stepT(ctx)('setup.labels.plan')],
  async apply(ctx) {
    const tr = stepT(ctx);
    let want;
    try { want = wantedLabels(ctx.root); } catch (e) { return { status: 'skipped', lines: [`labels: skipped (${String(e.message).split('\n')[0]})`], manual: [tr('setup.labels.manualData')] }; }
    const have = new Set(ghList(ctx.exec, `/repos/${ctx.repo}/labels`).map((l) => String(l.name).toLowerCase()));
    const missing = want.names.filter((n) => !have.has(n.toLowerCase()));
    if (!missing.length) return { status: 'nochange', lines: [`labels: all ${want.names.length} exist`] };
    if (!(await ctx.confirm(tr('setup.labels.confirm', { count: missing.length, repo: ctx.repo, names: missing.join(', ') })))) return { status: 'skipped', lines: ['labels: declined'], manual: [tr('setup.labels.manualCreate', { names: missing.join(', ') })] };
    const lines = [];
    for (const name of missing) {
      try { ghApi(ctx.exec, 'POST', `/repos/${ctx.repo}/labels`, { name, color: want.color }); lines.push(`labels: created ${name}`); } catch (e) { return { status: 'failed', lines: [...lines, `labels: ${e.message}`], manual: [tr('setup.labels.manualFinish')] }; }
    }
    return { status: 'done', lines };
  },
};
