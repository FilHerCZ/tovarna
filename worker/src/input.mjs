// worker/src/input.mjs — everything the wizard backend accepts from the browser is checked here (T28d, #468). Pure functions, no IO.
// The browser is untrusted: unknown keys, wrong types, too long values and line breaks where one line is expected are refused (400) - the bad VALUE is never echoed back.
// The installation itself still validates the answers (core/setup/issue-form.mjs parses the issue body this file writes); a test in scripts/wizard/__tests__/ reads the body
// back with that very parser, so the labels below cannot drift from the form.

/** English labels of the questions of the form "Install tovarna" (locales/en/setup.json `setup.form.label.*`), by the answer key of core/setup/issue-form.mjs FORM_KEYS. */
export const FORM_LABELS = Object.freeze({
  projectLanguage: 'Project language',
  approvers: 'More approvers',
  sessions: 'Who does the work',
  run: 'How the factory is started',
  deploy: 'Deployment',
  notify: 'Notifications',
  format: 'Webhook format',
  build: 'Mobile build',
  trialIssue: 'Trial issue',
  chat: 'Chat layer',
  language: 'Language of the Chat',
  collaborators: 'Outside collaborators',
  design: 'Do you have a design?',
  designDetail: '👉 Link or description of the design (empty only for none)',
  advisor: 'Advisor result',
  aiMode: 'AI mode',
  aiWindow: 'AI window',
  timezone: 'Time zone',
});
/** The multi-line field (the pasted `tovarna-profile` block of the advisor). */
export const ADVISOR_KEY = 'advisor';
/** T50e (#533): how the AI is connected (`ai.mode` of the config). The values of core/dispatch/ai-mode.mjs (the worker is deployed alone, so it keeps its own copy; a test keeps both the same). */
export const AI_MODE_KEY = 'aiMode';
export const AI_MODES = Object.freeze(['routines-api', 'chat-task']);
export const AI_MODE_CHAT_TASK = 'chat-task';
/** T50g: when the hourly chat task runs (`day` = daytime, `always`) and the time zone of the person. The values of core/dispatch/ai-mode.mjs (own copy, pinned by a test). */
export const AI_WINDOW_KEY = 'aiWindow';
export const AI_WINDOWS = Object.freeze(['day', 'always']);
export const TIMEZONE_KEY = 'timezone';
export const TIMEZONE_RE = /^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/;
/** What GitHub writes for an empty field (the parser reads it as "left empty"). */
export const EMPTY_RESPONSE = '_No response_';
/** Title prefix the bootstrap workflow of the template starts on (core/template/profile.mjs START_TITLE_PREFIX). */
export const START_TITLE_PREFIX = '[tovarna:start]';
export const ISSUE_TITLE = `${START_TITLE_PREFIX} Install tovarna`;
/** The repository secret of the beginner profile that holds the lines NAME=value of the Dispatcher (core/dispatch/actions-config.mjs ACTIONS_SECRETS.env). */
export const DISPATCH_SECRET = 'TOVARNA_DISPATCH_ENV';
export const LIMITS = Object.freeze({ answer: 300, advisor: 8000, routineUrl: 300, token: 300, body: 16384 });

const REPO_NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;
const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const ROLE_RE = /^[a-z][a-z0-9-]{0,39}$/;
// The same shapes as adapters/sessions-claude-routines/lib/constants.mjs (ROUTINE_ID_RE, TOKEN_RE) and the composer of the dashboard.
export const ROUTINE_ID_RE = /^trig_[A-Za-z0-9]+$/;
export const ROUTINE_TOKEN_RE = /^sk-ant-[A-Za-z0-9_-]+$/;
/** Hosts a routine address may come from (the routine page in claude.ai or its /fire endpoint). */
export const ROUTINE_HOSTS = Object.freeze(['claude.ai', 'api.anthropic.com']);

/** A name for the new repository (GitHub's own rule, without `.`/`..` and `.git` at the end) or null. */
export function repoName(v) {
  if (typeof v !== 'string' || !REPO_NAME_RE.test(v) || v === '.' || v === '..' || /\.git$/i.test(v)) return null;
  return v;
}

/** `:repo` of a path: `name` (the owner is the signed-in user) or `owner/name` url-encoded; the owner must be that user. -> `{ owner, name }` | null. */
export function repoOfPath(segment, login) {
  let text;
  try { text = decodeURIComponent(segment); } catch { return null; }
  const parts = text.split('/');
  if (parts.length > 2) return null;
  const [owner, name] = parts.length === 2 ? parts : [login, parts[0]];
  if (!LOGIN_RE.test(owner) || owner.toLowerCase() !== String(login).toLowerCase() || !repoName(name)) return null;
  return { owner: login, name };
}

const knownLabelLine = (line) => Object.values(FORM_LABELS).some((l) => line.trim().toLowerCase() === `### ${l.toLowerCase()}`);

/** Answers of the wizard -> `{ answers }` | `{ error }` (error = the key at fault, never its value). Only the keys of the form, all strings. */
export function checkAnswers(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'answers' };
  const answers = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!Object.hasOwn(FORM_LABELS, k)) return { error: `answers.${k}` };
    if (v === undefined || v === null || v === '') continue;
    if (typeof v !== 'string') return { error: `answers.${k}` };
    if (k === AI_MODE_KEY) {
      if (!AI_MODES.includes(v)) return { error: `answers.${k}` };
    } else if (k === AI_WINDOW_KEY) {
      if (!AI_WINDOWS.includes(v)) return { error: `answers.${k}` };
    } else if (k === TIMEZONE_KEY) {
      // a name of another shape is not an error of the person: the window is counted in UTC then (the installation checks the name again)
      answers[k] = TIMEZONE_RE.test(v.trim()) && v.length <= LIMITS.answer ? v.trim() : 'UTC';
      continue;
    } else if (k === ADVISOR_KEY) {
      // the advisor block is several lines long; a line that looks like another section of the form would end the field early
      if (v.length > LIMITS.advisor || v.split(/\r?\n/).some(knownLabelLine)) return { error: `answers.${k}` };
    } else if (v.length > LIMITS.answer || /[\r\n]/.test(v) || v.trim().startsWith('###')) return { error: `answers.${k}` };
    answers[k] = v.trim();
  }
  return { answers };
}

/** The body of the installation issue in the shape GitHub renders a filled form: `### <label>`, an empty line, the value (or `_No response_`). Order = FORM_LABELS. */
export function issueBody(answers) {
  const out = [];
  for (const [key, label] of Object.entries(FORM_LABELS)) out.push(`### ${label}`, '', answers[key] ? String(answers[key]).replace(/\r\n?/g, '\n') : EMPTY_RESPONSE, '');
  return out.join('\n');
}

/** True when the installation issue (title `[tovarna:start]…`) asks for the hourly chat task (`### AI mode` = `chat-task`): the Claude path stores no secret, so `progress` does not report that step. */
export function chatTaskOfBody(body) {
  const m = new RegExp(`^###[ \\t]+${FORM_LABELS[AI_MODE_KEY]}[ \\t]*\\r?\\n\\s*\\r?\\n([^\\r\\n]*)`, 'im').exec(String(body ?? ''));
  return m !== null && m[1].trim() === AI_MODE_CHAT_TASK;
}

/** The routine id from the address the person copied (`https://claude.ai/.../trig_...` or the /fire endpoint) or null. */
export function routineIdOf(url) {
  if (typeof url !== 'string' || url.length > LIMITS.routineUrl) return null;
  let u;
  try { u = new URL(url.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !ROUTINE_HOSTS.includes(u.hostname)) return null;
  const ids = u.pathname.split('/').filter((s) => ROUTINE_ID_RE.test(s));
  return ids.length === 1 ? ids[0] : null;
}

/** The routine token or null (trimmed: a paste often brings a space or a line break; one inside is a wrong shape). */
export function routineToken(v) {
  if (typeof v !== 'string' || v.length > LIMITS.token) return null;
  const t = v.trim();
  return ROUTINE_TOKEN_RE.test(t) ? t : null;
}

/** Variable names of a role (the rule of core/setup/routines.mjs envNamesOf; a test keeps both the same). */
export function envNamesOf(role) {
  const up = String(role).toUpperCase().replaceAll('-', '_');
  return { id: `ROUTINE_${up}_ID`, token: `ROUTINE_${up}_TOKEN` };
}

/** The text of the secret TOVARNA_DISPATCH_ENV for one routine role. Both values were checked by the shapes above, so no value can add a line. */
export function dispatchEnv(role, id, token) {
  if (!ROLE_RE.test(String(role))) throw new Error('routine-role');
  const n = envNamesOf(role);
  return `${n.id}=${id}\n${n.token}=${token}`;
}

/** Address of the dashboard on GitHub Pages (core/ui/status.mjs dashboardUrl; a test keeps both the same). */
export function pulpitUrl(owner, name) {
  const host = `${String(owner).toLowerCase()}.github.io`;
  return name.toLowerCase() === host ? `https://${host}/tovarna/` : `https://${host}/${name}/tovarna/`;
}
