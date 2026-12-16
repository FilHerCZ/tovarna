// Adapter options: config.adapterOptions['sessions-codex']. Names of environment variables, runner labels and paths only - never a token, key or auth.json content.
import { AUTH_MODES, BRANCH_RE, HOSTED_RUNNER_RE, CODEX_HOME_RE, DEFAULT_TOKEN_ENV, DEFAULT_TIER, DEFAULT_WORKFLOW_FILE, ENV_NAME_RE, MODEL_RE, MODES, OPTIONS_KEY, REPO_RE, ROLE_RE, TIERS, WORKFLOW_FILE_RE } from './constants.mjs';

const bad = (path, what) => new Error(`adapterOptions.${OPTIONS_KEY}.${path} ${what}`);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** @returns validated options with defaults; throws on any invalid value (a pasted secret is refused, never echoed). */
export function readOptions(ctx = {}) {
  const cfg = ctx?.config ?? {};
  const raw = cfg.adapterOptions?.[OPTIONS_KEY] ?? {};
  if (!isObj(raw)) throw bad('', 'must be an object');
  const mode = raw.mode ?? 'action';
  if (!MODES.includes(mode)) throw bad('mode', `must be one of ${MODES.join(' | ')}`);
  const repo = raw.repo ?? cfg.project?.repo;
  if (typeof repo !== 'string' || !REPO_RE.test(repo)) throw bad('repo', 'must be owner/name (default: project.repo)');
  const defaultBranch = cfg.project?.defaultBranch ?? 'main';
  if (typeof defaultBranch !== 'string' || !BRANCH_RE.test(defaultBranch)) throw new Error('project.defaultBranch has an invalid shape');
  const workflowFile = raw.workflowFile ?? DEFAULT_WORKFLOW_FILE;
  if (typeof workflowFile !== 'string' || !WORKFLOW_FILE_RE.test(workflowFile)) throw bad('workflowFile', 'must be a workflow file name (*.yml)');
  // T8i: the credential of an ACCOUNT (dispatch.accounts) arrives as `ctx.secretEnv` = the NAME of a variable; it replaces the default one. A value pasted here is refused without being echoed.
  const accountEnv = ctx?.secretEnv;
  if (accountEnv !== undefined && !(typeof accountEnv === 'string' && ENV_NAME_RE.test(accountEnv))) throw new Error('secretEnv must be the NAME of an environment variable');
  const dispatchTokenEnv = accountEnv ?? raw.dispatchTokenEnv ?? DEFAULT_TOKEN_ENV;
  if (typeof dispatchTokenEnv !== 'string' || !ENV_NAME_RE.test(dispatchTokenEnv)) throw bad('dispatchTokenEnv', 'must be the NAME of an environment variable (A-Z, 0-9, _)');
  const auth = raw.auth ?? 'chatgpt';
  if (!AUTH_MODES.includes(auth)) throw bad('auth', `must be one of ${AUTH_MODES.join(' | ')}`);
  const codexEnvironment = raw.codexEnvironment ?? '';
  if (typeof codexEnvironment !== 'string' || !/^[A-Za-z0-9_.-]*$/.test(codexEnvironment)) throw bad('codexEnvironment', 'must be a GitHub environment name');
  const codexHome = raw.codexHome ?? '';
  if (typeof codexHome !== 'string' || (codexHome !== '' && !CODEX_HOME_RE.test(codexHome))) throw bad('codexHome', 'must be an absolute path without .. (persistent CODEX_HOME on the runner)');
  const runsOn = raw.runsOn ?? (auth === 'chatgpt' ? ['self-hosted', 'Linux'] : 'ubuntu-24.04');
  const labelOk = (l) => typeof l === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(l);
  if (!(labelOk(runsOn) || (Array.isArray(runsOn) && runsOn.length > 0 && runsOn.length <= 8 && runsOn.every(labelOk)))) throw bad('runsOn', 'must be a runner label or a list of labels');
  const models = raw.models ?? {};
  if (!isObj(models)) throw bad('models', 'must be an object tier -> model');
  for (const [t, m] of Object.entries(models)) {
    if (!TIERS.includes(t)) throw bad('models', `has an unknown tier (${TIERS.join(' | ')})`);
    if (typeof m !== 'string' || !MODEL_RE.test(m)) throw bad(`models.${t}`, 'must be a model name');
  }
  const roleTiers = raw.roleTiers ?? {};
  if (!isObj(roleTiers)) throw bad('roleTiers', 'must be an object role -> tier');
  for (const [r, t] of Object.entries(roleTiers)) {
    if (!ROLE_RE.test(r)) throw bad('roleTiers', 'has an invalid role name');
    if (!TIERS.includes(t)) throw bad(`roleTiers.${r}`, `must be one of ${TIERS.join(' | ')}`);
  }
  const labels = Array.isArray(runsOn) ? runsOn : [runsOn];
  // the renewed auth.json of a ChatGPT login can be written back safely only on a runner the project owns (persistent CODEX_HOME)
  if (auth === 'chatgpt' && mode === 'action' && (!labels.includes('self-hosted') || labels.some((l) => HOSTED_RUNNER_RE.test(l)))) throw bad('runsOn', 'must contain "self-hosted" (and no hosted label) for auth "chatgpt"');
  if (auth === 'chatgpt' && mode === 'action' && codexHome === '') throw bad('codexHome', 'is required for auth "chatgpt" (persistent CODEX_HOME of a self-hosted runner)');
  return { mode, repo, defaultBranch, workflowFile, dispatchTokenEnv, auth, codexEnvironment, codexHome, runsOn, models, roleTiers, tierOf: (role) => roleTiers[role] ?? DEFAULT_TIER };
}
