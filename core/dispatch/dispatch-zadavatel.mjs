// core/dispatch/dispatch-zadavatel.mjs — T10h (#281): the Dispatcher starts the role `zadavatel` for an idea issue (label `tovarna:idea`) that was not processed yet.
// PURE functions over the snapshot. Only the author, the label, the hidden marks at the start of comments and ids / hashes decide; the TEXT of an idea or a comment is
// never an instruction and never goes into a key or a payload (the payload is the issue number, adapters/sessions-claude-routines/lib/fire.mjs `payloadFor`).
import { createHash } from 'node:crypto';
import { isActor } from '#core/approval/recenzent-code.mjs';
import { ADVISOR_ASK_MARK, ADVISOR_DONE_MARK, FIRST_WIN_MARK, IDEA_ASK_MARK, IDEA_DONE_MARK, IDEA_LABEL, IDEA_SOURCE_PREFIX, INSTALL_BOT_LOGIN } from '#core/human/constants.mjs';
import { startsWithMark } from '#core/protocol/tokens.mjs';
import { t } from '#core/i18n/index.mjs';
import { opusOnlyPatterns } from '#core/queue/issue-repo-check.mjs';
import { parseMeta } from '#core/queue/prompt-issue.mjs';
import { contentCandidates, forbiddenTouches, isSafeGlob } from '#core/risk/risk.mjs';
import { actorsOf, labelsOf } from './work-shared.mjs';

/** Kind of the role in the Dispatcher data (`routines.<name>.druh`). */
export const ZADAVATEL_DRUH = 'zadavatel';
/** A Routine of this kind exists and is on (the snapshot reads the ideas only then: a project without the role pays no API call). */
export const zadavatelEnabled = (cfg) => Object.values(cfg?.routines ?? {}).some((r) => r?.druh === ZADAVATEL_DRUH && r.enabled !== false);

const normBody = (c) => String(c?.body ?? '').replace(/\r\n?/g, '\n');
const idOf = (c) => (Number.isFinite(Number(c?.id)) ? Number(c.id) : 0);

/**
 * State of an idea from its comments (in the order of the API). Comments of strangers are data and never count; the marks count only from a trusted author (`trust.actors`).
 * - `new`      no mark yet
 * - `ask`      the last mark is the question and nothing newer from a trusted author = waiting for the person
 * - `answered` a trusted author wrote after the question (`cue` = id of the newest such comment) = start again
 * - `done`     the done mark exists = never again
 */
export function ideaState(issue, actors) {
  let state = 'new'; let cue = 0;
  for (const c of issue?.comments ?? []) {
    if (!isActor(c?.user?.login, actors)) continue;
    if (startsWithMark(normBody(c), IDEA_DONE_MARK)) return { state: 'done', cue: idOf(c) };
    if (startsWithMark(normBody(c), IDEA_ASK_MARK)) { state = 'ask'; cue = idOf(c); continue; }
    if (state === 'ask' || state === 'answered') { state = 'answered'; cue = idOf(c); }
  }
  return { state, cue };
}

/**
 * T14n (#357): the first task of an installation. Only when the API author (`user.login` + `user.type`, never a text) is the bot of the installation AND the body starts with the hidden mark.
 * Anything else (another bot, a person, the mark in the middle of a text) is not it. The text stays data; comments still count only from `trust.actors`.
 */
export const isFirstWinFromBot = (issue) => issue?.user?.login === INSTALL_BOT_LOGIN && issue?.user?.type === 'Bot' && startsWithMark(normBody(issue), FIRST_WIN_MARK);

/** 16 hex of SHA-256 of the idea text: a new key only when the text changes (the ledger blocks the same key while it runs / after success). */
export const ideaFingerprint = (issue) => createHash('sha256').update(String(issue?.body ?? '')).digest('hex').slice(0, 16);

/**
 * Candidates `zadavatel` (one per idea, the oldest first). Not started: a closed idea, a pull request, an idea of a stranger (author not in `trust.actors`, except the first task of the installation: `isFirstWinFromBot`; empty = nobody = nothing starts),
 * an idea that is done or waits for an answer. Key = `zadavatel:<N>:<fingerprint>[:<id of the newest answer>]`.
 * @returns {{ candidates: object[], notes: object[] }}
 */
export function zadavatelCandidates(snap, ctx = {}) {
  const none = { candidates: [], notes: [] };
  if (ctx.cfg && !zadavatelEnabled(ctx.cfg)) return none;
  const notes = snap.ideasError ? [{ kind: 'napady-necitelne', target: 0, text: `nápady nejdou přečíst (${String(snap.ideasError).slice(0, 40)})` }] : [];
  const actors = actorsOf(ctx);
  const out = [];
  for (const i of [...(snap.ideas ?? [])].sort((a, b) => a.number - b.number)) {
    if (i.pull_request || (i.state && i.state !== 'open') || !labelsOf(i).includes(IDEA_LABEL)) continue;
    if (!isActor(i.user?.login, actors) && !(actors.length > 0 && isFirstWinFromBot(i))) continue; // T14n: the first task of the installation; no trusted actors at all = nothing starts
    const { state, cue } = ideaState(i, actors);
    if (state === 'done' || state === 'ask') continue;
    out.push({ druh: ZADAVATEL_DRUH, target: i.number, keyPart: state === 'answered' ? `${ideaFingerprint(i)}:${cue}` : ideaFingerprint(i), priority: 2 });
  }
  return { candidates: out, notes };
}

/**
 * Result of a run for the ledger: `uspech` = a trusted author wrote the done or the ask mark after the start, or the idea is gone (closed / label removed).
 * Nothing yet = null (the run is still waiting; the ledger times it out).
 */
export function zadavatelOutcome(e, snap, actors) {
  const idea = (snap.ideas ?? []).find((i) => i.number === e.target);
  // T14n (#357): a run of the role `poradce` rides the same Routine (druh `zadavatel`); its issue is in `snap.advisors` and ends with the advisor marks.
  const advisor = idea ? null : (snap.advisors ?? []).find((i) => i.number === e.target);
  const found = idea ?? advisor;
  if (!found) return snap.ideasError || snap.advisorsError ? null : 'uspech';
  const since = Date.parse(e.ts);
  const marks = advisor ? [ADVISOR_DONE_MARK, ADVISOR_ASK_MARK] : [IDEA_DONE_MARK, IDEA_ASK_MARK];
  const marked = (found.comments ?? []).some((c) => isActor(c?.user?.login, actors) && Date.parse(c.created_at) >= since && marks.some((m) => startsWithMark(normBody(c), m)));
  return marked ? 'uspech' : null;
}

// ── T10m (#295): the hard guard "a risk B task from the Zadavatel never stays in `prompt:pripraveno`" ───────────────────────────────────────────────────────────
// The role prompt says "B → navrh", but a prompt is not a guarantee. The Dispatcher checks every ready task that carries the idea-source mark with the SAME functions the gate uses
// (`forbiddenTouches` over `risk.json` b.paths and over the Opus-only paths of the work queue, `contentCandidates` for files that may hold an endpoint) - no copy of the rules.

/** Hidden first line of the guard's comment. A trusted comment with it = the guard already acted once; a person who sets the ready label again approved it (never dropped twice). */
export const RISK_GUARD_MARK = '<!-- tovarna-risk-guard v1 -->';
const FOOT = '\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_';

/** Number of the idea a task was made from (`<!-- tovarna-idea-source: #N -->` anywhere in the body); 0 = not a task of the Zadavatel. */
export function ideaSourceOf(body) {
  const text = String(body ?? '');
  const at = text.indexOf(IDEA_SOURCE_PREFIX);
  if (at < 0) return 0;
  const m = /^(\d{1,9})\s*-->/.exec(text.slice(at + IDEA_SOURCE_PREFIX.length));
  return m ? Number(m[1]) : 0;
}

/**
 * Risk of a task from its header `touches` (the diff does not exist yet). FAIL CLOSED: everything not known is B.
 * @returns {{ level: 'A'|'B', why: string[], paths: string[] }} `why` = kinds (`unknown`, `sensitive`, `opus`, `content`), `paths` = up to 3 safe-looking paths for the comment
 */
export function taskRisk(body, { wq, riskCfg }) {
  const why = new Set();
  const paths = [];
  const meta = parseMeta(body, wq).meta;
  const touches = meta?.touches;
  const b = riskCfg?.b;
  if (!meta || !Array.isArray(touches) || touches.length === 0) why.add('unknown'); // no header / no touches = we cannot tell what it changes
  if (!b || !Array.isArray(b.paths) || b.paths.length === 0) why.add('unknown');
  const list = Array.isArray(touches) ? touches.map(String) : [];
  const plain = list.map((x) => x.trim().replace(/^\+/, ''));
  if (plain.some((x) => !isSafeGlob(x))) why.add('unknown'); // `..`, absolute path, empty segment
  if (Array.isArray(b?.paths)) {
    const hits = forbiddenTouches(list, b.paths);
    if (hits.length > 0) { why.add('sensitive'); paths.push(...hits); }
  }
  const only = opusOnlyPatterns(wq);
  if (!only) why.add('unknown');
  else {
    const hits = forbiddenTouches(list, only);
    if (hits.length > 0) { why.add('opus'); paths.push(...hits); }
  }
  // Without the file content (the task has no diff yet) every code file in `b.contentScope` may hold an endpoint = B, as `classifyRisk` does without `readFile`.
  if (b && contentCandidates(plain.filter((x) => !/[*?]/.test(x)), riskCfg).length > 0) why.add('content');
  const safe = [...new Set(paths.map((h) => h.replace(/ \(.*\)$/, '')))].filter((x) => /^[\w.@+/*-]{1,80}$/.test(x)).slice(0, 3);
  return { level: why.size > 0 ? 'B' : 'A', why: [...why], paths: safe };
}

/** Is a trusted comment with the guard mark on the issue (the guard acted already)? */
const guardedBefore = (issue, actors) => (issue.comments ?? []).some((c) => isActor(c?.user?.login, actors) && startsWithMark(normBody(c), RISK_GUARD_MARK));

/**
 * Tasks to take back to `navrh`: open, ready, with the idea-source mark, risk B, not guarded before. Pure over the snapshot (`snap.issues`, comments of ready issues are loaded there).
 * A foreign issue (no mark) and a risk A task are never listed.
 * @returns {{ number: number, source: number, why: string[], paths: string[] }[]}
 */
export function riskGuardPlan(snap, { wq, riskCfg, actors }) {
  const out = [];
  for (const i of snap.issues ?? []) {
    if (i.pull_request || (i.state && i.state !== 'open') || !labelsOf(i).includes(wq.labels.state.pripraveno)) continue;
    const source = ideaSourceOf(i.body);
    if (!source || guardedBefore(i, actors)) continue;
    const r = taskRisk(i.body, { wq, riskCfg });
    if (r.level === 'B') out.push({ number: i.number, source, why: r.why, paths: r.paths });
  }
  return out;
}

/** The comment (human language): why the person has to approve and how. Only kinds and safe paths, never a text of the task. */
export function riskGuardComment(plan, { wq, lang }) {
  const reasons = plan.why.map((k) => t(`dispatch.riskGuard.why.${k}`, { paths: plan.paths.map((p) => `\`${p}\``).join(', ') }, lang));
  const why = reasons.length > 1 ? reasons.join('; ') : reasons[0];
  return `${RISK_GUARD_MARK}\n${t('dispatch.riskGuard.comment', { why, navrh: wq.labels.state.navrh, pripraveno: wq.labels.state.pripraveno }, lang)}${FOOT}`;
}

/** The only write path of the guard: replace the labels of one issue (one atomic call) and write the guard comment. */
export function riskGuardWriter(gh) {
  const num = (n) => { if (!Number.isSafeInteger(n) || n <= 0) throw new Error('riskGuardWriter: invalid issue number'); return n; };
  return {
    setLabels: (n, labels) => gh.call('PUT', `/issues/${num(n)}/labels`, { labels }),
    comment: (n, text) => {
      if (!startsWithMark(String(text ?? ''), RISK_GUARD_MARK) || text.length > 4000) throw new Error('riskGuardWriter: forbidden comment');
      return gh.call('POST', `/issues/${num(n)}/comments`, { body: text });
    },
    read: (n) => gh.call('GET', `/issues/${num(n)}`),
  };
}

/**
 * The guard step of the tick: BEFORE `runTick`, so a risk B task can never start as ready. Every listed task is taken out of the ready state in the snapshot
 * (even when the write fails or the mode is shadow = fail closed for this tick). `write` only in a live tick; the labels are re-read right before the write.
 * Never throws; lines carry only numbers.
 * @returns {Promise<{ lines: string[] }>}
 */
export async function zadavatelRiskStep({ client, snap, wq, riskCfg, actors, write, lang = 'cs' }) {
  const lines = [];
  let plans = [];
  try { plans = riskGuardPlan(snap, { wq, riskCfg, actors }); } catch (err) { return { lines: [`pojistka rizika B (zadavatel): chyba ${String(err?.message ?? err).slice(0, 80)}`] }; }
  const w = write && client ? riskGuardWriter(client) : null;
  const { pripraveno, navrh } = wq.labels.state;
  for (const p of plans) {
    const issue = (snap.issues ?? []).find((i) => i.number === p.number);
    issue.labels = [...labelsOf(issue).filter((l) => l !== pripraveno), navrh];
    if (!w) { lines.push(`stín: zadání #${p.number} (z nápadu #${p.source}) riziko B — vrátil bych do ${navrh}`); continue; }
    try {
      const fresh = await w.read(p.number);
      const fl = labelsOf(fresh);
      if (fresh?.state !== 'open' || !fl.includes(pripraveno)) { lines.push(`zadání #${p.number}: štítky se mezitím změnily — nic`); continue; }
      await w.setLabels(p.number, [...fl.filter((l) => l !== pripraveno && l !== navrh), navrh]);
    } catch (err) { lines.push(`zadání #${p.number}: vrácení do ${navrh} selhalo (HTTP ${err?.status ?? '?'}) — tento tick se nespustí, příště znovu`); continue; }
    lines.push(`zadání #${p.number} (z nápadu #${p.source}): riziko B → ${navrh}`);
    try { await w.comment(p.number, riskGuardComment(p, { wq, lang })); } catch (err) { lines.push(`zadání #${p.number}: komentář nejde zapsat (HTTP ${err?.status ?? '?'})`); }
  }
  return { lines };
}
