// scripts/release/plan.mjs — pure part of the release plan (T9a, issue #233): checks the references of a release and builds the git commands. Pushes nothing.
// The reference the users pin: generated workflows use `v<package.json version>` (`defaultRef` in core/init/init.mjs), the actions and reusable workflows inside tovarna use the moving tag `v<major>`.
import { t } from '#core/i18n/index.mjs';

export const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
export const TAG_REMOTE = 'origin';
/** `uses: <owner>/tovarna/<path>@<ref>` — the references of tovarna to itself (workflows and composite actions). */
const SELF_USES = /uses:\s*[^\s/]+\/tovarna\/[^\s@]+@(\S+)/;

/** The release notes must carry the section the weekly `update` workflow of projects sends to users (T12c). */
export const USER_SECTION = /^##[ \t]+(Pro uživatele|For users)[ \t]*$/m;
export const hasUserSection = (notes) => USER_SECTION.test(String(notes ?? ''));

/** @returns {{ tag: string, major: string } | null} `0.1.0` -> `{ tag: 'v0.1.0', major: 'v0' }` */
export function tagsOf(version) {
  const m = SEMVER.exec(String(version));
  return m ? { tag: `v${version}`, major: `v${m[1]}` } : null;
}

/** Self references of tovarna in `files` ({ path: text }) -> [{ file, ref }] (commented lines ignored). */
export function selfRefs(files) {
  const out = [];
  for (const [file, text] of Object.entries(files)) for (const line of String(text).split('\n')) { const m = !line.trimStart().startsWith('#') && SELF_USES.exec(line); if (m) out.push({ file, ref: m[1] }); }
  return out;
}

/**
 * @param {{ version: string, sha?: string, files: Record<string,string>, packageVersion: string, main?: { state: 'green'|'red'|'unknown', detail?: string }, existingTags?: string[], notes?: string, lang?: string }} i
 * @returns {{ ok: boolean, lines: string[], commands: string[] }}
 */
export function releasePlan({ version, sha, files, packageVersion, main = { state: 'unknown', detail: 'not checked' }, existingTags = [], notes, lang = 'en' }) {
  const T = (k, v) => t(`release.${k}`, v, lang);
  const tags = tagsOf(version);
  if (!tags) return { ok: false, lines: [`✗ ${T('check.semver', { version })}`], commands: [] };
  const { tag, major } = tags;
  const problems = [];
  const good = [];
  if (!sha) problems.push(T('check.shaMissing'));
  const short = (sha ?? '').slice(0, 12);
  const refs = selfRefs(files);
  if (!refs.length) problems.push(T('check.noRefs'));
  for (const r of refs.filter((x) => x.ref !== major)) problems.push(T('check.refMismatch', { file: r.file, ref: r.ref, major }));
  if (refs.length && refs.every((x) => x.ref === major)) good.push(T('ok.refs', { n: refs.length, major }));
  const want = tagsOf(packageVersion);
  if (want?.tag !== tag) problems.push(T('check.defaultRef', { version: packageVersion, tag: want?.tag ?? packageVersion, want: tag }));
  else good.push(T('ok.defaultRef', { tag }));
  if (existingTags.includes(tag)) problems.push(T('check.tagExists', { tag, detail: 'refs/tags/' + tag }));
  if (notes === undefined) problems.push(T('check.notesMissing'));
  else if (!hasUserSection(notes)) problems.push(T('check.notesNoUserSection'));
  else good.push(T('ok.notes'));
  if (main.state === 'red') problems.push(T('check.mainRed', { sha: short, detail: main.detail ?? '' }));
  else if (main.state === 'unknown') problems.push(T('check.mainUnknown', { sha: short, detail: main.detail ?? '' }));
  else good.push(T('ok.main', { sha: short }));
  const lines = [T('title', { tag, major, sha: short || '?' }), ...good.map((l) => `✓ ${l}`), ...problems.map((l) => `✗ ${l}`)];
  if (problems.length) return { ok: false, lines: [...lines, '', T('blocked')], commands: [] };
  // The moving tag is the only one that is ever moved (-f); the full tag is annotated and created once.
  const commands = [
    `git fetch ${TAG_REMOTE} main`,
    `git tag -a ${tag} ${sha} -m "tovarna ${version}"`,
    `git tag -f -a ${major} ${sha} -m "tovarna ${major} -> ${version}"`,
    `git push ${TAG_REMOTE} ${tag}`,
    `git push --force ${TAG_REMOTE} ${major}`,
  ];
  return { ok: true, lines: [...lines, '', T('commands'), ...commands.map((c) => `  ${c}`), '', T('after', { tag })], commands };
}
