// Constants of the sessions-agent-cli adapter (T5b, #159): one source for the allowlist of agents. No model names, no versions, no tokens: those are project data.
import { ENV_NAME_RE, REPO_RE, BRANCH_RE, WORKFLOW_FILE_RE, TOKEN_RE, ROLE_RE, TIERS, DEFAULT_TIER, HOSTED_RUNNER_RE } from '#adapters/sessions-codex/lib/constants.mjs';

export { ENV_NAME_RE, REPO_RE, BRANCH_RE, WORKFLOW_FILE_RE, TOKEN_RE, ROLE_RE, TIERS, DEFAULT_TIER, HOSTED_RUNNER_RE };
/** Model name as the agent expects it; a `/` is allowed (OpenCode takes `provider/model`). Same rule as the workflow `prepare` and the schema. */
export const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,95}$/;
export const OPTIONS_KEY = 'sessions-agent-cli';
export const DEFAULT_TOKEN_ENV = 'AGENT_DISPATCH_TOKEN';
export const DEFAULT_WORKFLOW_FILE = 'agent-session.yml';
/** Persistent home of the agent on a self-hosted runner: absolute, outside the checkout, no `..`. */
export const AGENT_HOME_RE = /^\/(?!.*(^|\/)\.\.?(\/|$))(?!.*\/\/)[A-Za-z0-9_./-]+(?<!\/)$/;
/** An exact version, no range / tag / URL (same rule as the workflow input `agent-version`). */
export const VERSION_RE = /^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$/;
/** Variables an API key must never be exported as (GitHub / runner / loader). Same list as the workflow. */
export const FORBIDDEN_KEY_ENV_RE = /^(GH_|GITHUB_|ACTIONS_|RUNNER_|NODE_|NPM_|LD_)|^(PATH|HOME|BASH_ENV|ENV|SHELL)$/;
/** `api-key` = environment secret AGENT_API_KEY; `home` = persistent home of the agent on a self-hosted runner (codex: the ChatGPT login). */
export const AUTH_MODES = ['api-key', 'home'];
/**
 * Allowlist of agents. `pkg` = the pinned package (npm / pip) installed by the workflow; codex runs through its pinned action (no package, no version).
 * `keyEnv` = the usual API key variable (null = depends on the provider, the project names it). `status`: `overeno` = the headless command is documented by the vendor,
 * `experimentalni` = at least one flag / package was not verified against an official source (docs/adaptery.md, docs/rozhodnuti/T5b-agent-cli.md).
 */
export const AGENTS = Object.freeze({
  codex: { pm: null, pkg: null, keyEnv: 'OPENAI_API_KEY', status: 'overeno' },
  opencode: { pm: 'npm', pkg: 'opencode-ai', keyEnv: null, status: 'experimentalni' },
  gemini: { pm: 'npm', pkg: '@google/gemini-cli', keyEnv: 'GEMINI_API_KEY', status: 'experimentalni' },
  aider: { pm: 'pip', pkg: 'aider-chat', keyEnv: null, status: 'overeno' },
});
export const AGENT_NAMES = Object.freeze(Object.keys(AGENTS));
