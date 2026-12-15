// core/template/neutral.mjs — which rendered workflows are the same for every repository (T10b, #252).
// Proof by rendering, not by trust: the beginner profile is rendered with two different repositories / owners / tovarna paths and in both languages;
// a workflow that differs anywhere would make `tovarna sync --check` report a drift after the bootstrap, so it is reported by name (the build stops).
import { LANGUAGES } from '#core/i18n/index.mjs';
import { PROBES } from './profile.mjs';
import { isWorkflow, renderProfile } from './render.mjs';

/**
 * @param {{ language: string, ref: string }} o
 * @returns {{ workflows: Map<string, { text: string, mode: number }>, varying: { path: string, why: string }[] }}
 *   `workflows` = the ones identical in every probe; `varying` = workflows that are not (a non-empty list = the template cannot be built).
 */
export function neutralWorkflows({ language, ref }) {
  const base = renderProfile({ ...PROBES[0], language, ref });
  const others = [
    { why: 'another repository, owner and tovarna path', files: renderProfile({ ...PROBES[1], language, ref }) },
    ...LANGUAGES.filter((l) => l !== language).map((l) => ({ why: `language ${l}`, files: renderProfile({ ...PROBES[0], language: l, ref }) })),
  ];
  const workflows = new Map();
  const varying = [];
  for (const [path, file] of base) {
    if (!isWorkflow(path)) continue;
    const diff = others.find((o) => o.files.get(path)?.text !== file.text);
    if (diff) varying.push({ path, why: diff.why }); else workflows.set(path, file);
  }
  return { workflows, varying };
}
