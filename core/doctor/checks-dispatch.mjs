// core/doctor/checks-dispatch.mjs - `dispatch-*` checks (T6c): who starts the Dispatcher tick (`dispatch.mode`: actions | server | manual). Offline checks read facts only; the online one reads NAMES of environment secrets (GET), never a value.
//  1. `actions` and `server` at once = an ERROR (two tickers: the same work picked twice, the minutes spent twice); `server` without the `server` section = an error (no unit to run the tick); the caller
//     `dispatch-tick.yml` installed next to a `server` section or in another mode = an error (it would tick as well).
//  2. `actions` needs the Dispatcher data (`files.dispatch`), a cron GitHub accepts, and a sessions adapter that starts something (live + `none` = an error, shadow + `none` = a warning).
//  3. online: the GitHub environment and its secret TOVARNA_DISPATCH_ENV (the sessions credentials) must exist - `actions` without them is an ERROR (the tick would stop at the first start).
import { ACTIONS_SECRETS, actionsValues, cronProblem, isActionsMode } from '#core/dispatch/actions-config.mjs';
import { error, warn } from './finding.mjs';
import { trOf } from './msg.mjs';

const CALLER = 'dispatch-tick.yml';
const enc = encodeURIComponent;

export function checkDispatchMode(facts) {
  const { config } = facts;
  const t = trOf(facts);
  const d = config?.dispatch;
  if (!d && !(CALLER in (facts.workflows ?? {}))) return [];
  const out = [];
  const hasServer = config?.server !== undefined;
  const callerInstalled = CALLER in (facts.workflows ?? {});
  if (isActionsMode(config) && hasServer) out.push(error('dispatch-mode', t('doctor.dispatch.actionsWithServer')));
  if (d?.mode === 'server' && !hasServer) out.push(error('dispatch-mode', t('doctor.dispatch.serverNoSection')));
  if (callerInstalled && !isActionsMode(config)) out.push(error('dispatch-mode', t('doctor.dispatch.callerInstalled', { file: `.github/workflows/${CALLER}`, other: t(hasServer ? 'doctor.dispatch.otherServer' : 'doctor.dispatch.otherOwn') })));
  if (d?.actions && d.mode !== 'actions') out.push(warn('dispatch-mode', t('doctor.dispatch.actionsIgnored')));
  if (!isActionsMode(config)) return out;
  const a = actionsValues(config);
  if (!config.files?.dispatch) out.push(error('dispatch-actions-data', t('doctor.dispatch.noData')));
  const c = cronProblem(a.cron);
  if (c) out.push(error('dispatch-actions-cron', `dispatch.actions.cron: ${c}`));
  const sessions = config.adapters?.sessions ?? 'none';
  if (sessions === 'none') out.push(a.mode === 'live' ? error('dispatch-actions-sessions', t('doctor.dispatch.liveNoSessions')) : warn('dispatch-actions-sessions', t('doctor.dispatch.shadowOnly')));
  return out;
}

/** Online: the environment and the secret names of the `actions` mode. `gh` = the read-only client of online.mjs. */
export async function checkDispatchActionsOnline(gh, facts) {
  const { config } = facts;
  const t = trOf(facts);
  if (!isActionsMode(config)) return [];
  const a = actionsValues(config);
  const base = `/repos/${config.project.repo}/environments/${enc(a.environment)}`;
  try { await gh.call('GET', base); } catch (e) {
    if (e?.status === 404) return [error('online-dispatch-secrets', t('doctor.dispatch.envMissing', { environment: a.environment, secret: ACTIONS_SECRETS.env }))];
    return [warn('online-dispatch-secrets', t('doctor.dispatch.envUnreadable', { environment: a.environment, status: e?.status ?? String(e?.message ?? e).slice(0, 60) }))];
  }
  let list;
  try { list = await gh.call('GET', `${base}/secrets?per_page=100`); } catch (e) { return [warn('online-dispatch-secrets', t('doctor.dispatch.secretsUnreadable', { environment: a.environment, status: e?.status ?? String(e?.message ?? e).slice(0, 60) }))]; }
  const names = new Set((list?.secrets ?? []).map((s) => s.name));
  const out = [];
  if (!names.has(ACTIONS_SECRETS.env)) out.push(error('online-dispatch-secrets', t('doctor.dispatch.secretMissing', { secret: ACTIONS_SECRETS.env, environment: a.environment })));
  if (!names.has(ACTIONS_SECRETS.githubToken)) out.push(warn('online-dispatch-secrets', t('doctor.dispatch.tokenMissing', { secret: ACTIONS_SECRETS.githubToken })));
  return out;
}
