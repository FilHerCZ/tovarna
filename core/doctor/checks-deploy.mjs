// core/doctor/checks-deploy.mjs — deploy and hosting set-up (adapter `firebase`; a project with `deploy: none` has nothing to check here). Pure: `(facts) => Finding[]`.
import { hostingTargets } from '#core/train/hosting.mjs';
import { OPTIONS_KEY as PAGES_KEY, SETTINGS_URL, pathProblem } from '#adapters/deploy-pages/lib/options.mjs';
import { pagesState } from '#adapters/deploy-pages/lib/enable.mjs';
import { error, warn } from './finding.mjs';
import { trOf } from './msg.mjs';

/** Values `tovarna init` writes as a starting point; they are valid shapes but name nothing real. */
export const STARTER_MARKERS = ['my-firebase-project', '000000000000', '/POOL/', '/PROVIDER'];
const isStarter = (v) => typeof v === 'string' && STARTER_MARKERS.some((m) => v.includes(m));
export const HOSTING_ROLLBACK = 'deploy-hosting-rollback.yml';
export const HOSTING_DEPLOY = 'deploy-hosting.yml';
export const FUNCTIONS_DEPLOY = 'deploy-functions.yml';

const active = ({ config }) => config.adapters?.deploy === 'firebase';

export function checkDeployIdentity(facts) {
  if (!active(facts)) return [];
  const { config } = facts;
  const w = config.workflows ?? {};
  const t = trOf(facts);
  const out = [];
  const need = [['workflows.wifProvider', w.wifProvider], ['workflows.deployerSa', w.deployerSa], ['adapterOptions.deploy-firebase.projectId', config.adapterOptions?.['deploy-firebase']?.projectId]];
  for (const [key, v] of need) {
    if (!v) out.push(error('deploy-wif', t('doctor.deploy.notSet', { key })));
    else if (isStarter(v)) out.push(error('deploy-wif', t('doctor.deploy.starter', { key })));
  }
  return out;
}

export function checkDeployFirstRun(facts) {
  const text = facts.workflows[FUNCTIONS_DEPLOY];
  if (!active(facts) || text === undefined) return [];
  const m = /^\s{6}dry_run:\s*\n(?:\s{8}.*\n)*?\s{8}default:\s*(\S+)/m.exec(text);
  if (m && m[1] !== 'true') return [error('deploy-first-run', trOf(facts)('doctor.deploy.dryRunDefault', { file: FUNCTIONS_DEPLOY, value: m[1] }))];
  return [warn('deploy-first-run', trOf(facts)('doctor.deploy.firstRun', { file: FUNCTIONS_DEPLOY }))];
}

export function checkHosting(facts) {
  if (!active(facts)) return [];
  const { config, workflows, releaseTrain, errors } = facts;
  const w = config.workflows ?? {};
  const t = trOf(facts);
  const targets = Object.keys(config.adapterOptions?.['deploy-firebase']?.hostingTargets ?? {});
  const installed = HOSTING_DEPLOY in workflows || HOSTING_ROLLBACK in workflows;
  if (!installed && targets.length === 0) return [];
  const out = [];
  if (!w.hostingInstallCommand) out.push(warn('hosting-values', t('doctor.hosting.installCommand', { fallback: config.commands?.install })));
  if (!w.hostingBuildCommand) out.push(warn('hosting-values', t('doctor.hosting.buildCommand', { fallback: config.commands?.build })));
  if (!w.smokeSite) out.push(warn('hosting-values', t('doctor.hosting.smokeEmpty')));
  else if (releaseTrain && !errors.releaseTrain) {
    let ids = [];
    try { ids = hostingTargets(releaseTrain).map((h) => h.id); } catch (e) { out.push(error('hosting-values', String(e.message).split('\n')[0])); }
    if (ids.length && !ids.includes(w.smokeSite)) out.push(error('hosting-values', t('doctor.hosting.smokeUnknown', { site: w.smokeSite, ids: ids.join(', ') })));
  }
  if (!w.hostingApprovalEnvironment) out.push(warn('hosting-approval', t('doctor.hosting.approvalEnv')));
  return out;
}

/** T4f (#155): callers of the manual gate and the admin deploy and the environment each of them waits for (a real run is refused without it). */
export const T4F_ENVIRONMENTS = Object.freeze([
  Object.freeze({ file: 'deploy-manual-gate.yml', key: 'manualGateApprovalEnvironment', labelKey: 'doctor.approvalEnv.manualGate' }),
  Object.freeze({ file: 'deploy-admin-fn.yml', key: 'adminFnApprovalEnvironment', labelKey: 'doctor.approvalEnv.adminDeploy' }),
]);

export function checkApprovalEnvironments(facts) {
  if (!active(facts)) return [];
  const w = facts.config.workflows ?? {};
  const t = trOf(facts);
  const out = [];
  for (const { file, key, labelKey } of T4F_ENVIRONMENTS) {
    if (!(file in facts.workflows)) continue;
    if (!w[key]) out.push(warn('approval-environment', t('doctor.approvalEnv.notSet', { key, label: t(labelKey) })));
  }
  return out;
}

// T10d (#256): the `pages` deploy adapter. Offline: the folder options and the installed caller workflow; online (read-only GET): is Pages switched on with the source GitHub Actions.
const pagesActive = ({ config }) => config?.adapters?.deploy === 'pages';
export const PAGES_WORKFLOW = 'deploy-pages.yml';

export function checkDeployPages(facts) {
  if (!pagesActive(facts)) return [];
  const t = trOf(facts);
  const o = facts.config.adapterOptions?.[PAGES_KEY] ?? {};
  const out = [];
  for (const [key, def] of [['dir', 'dist'], ['uiDir', '.tovarna/ui']]) {
    const problem = pathProblem(o[key] ?? def, key);
    if (problem) out.push(error('deploy-pages-option', t('doctor.pages.option', { message: problem })));
  }
  if (o.dir !== undefined && o.dir === o.uiDir) out.push(error('deploy-pages-option', t('doctor.pages.option', { message: `adapterOptions.${PAGES_KEY}: dir and uiDir must be different folders` })));
  if (!(PAGES_WORKFLOW in facts.workflows) && !facts.errors?.workflows) out.push(warn('deploy-pages-workflow', t('doctor.pages.workflowMissing')));
  return out;
}

/** Online part (`gh` is the read-only client of online.mjs): Pages off / another source = a warning with the page of the settings; unreadable = a warning, never a pass. */
export async function checkPagesOnline(gh, facts) {
  if (!pagesActive(facts)) return [];
  const t = trOf(facts);
  const repo = facts.config.project.repo;
  const r = await pagesState(gh, repo);
  const settings = SETTINGS_URL(repo);
  if (r.state === 'off') return [warn('deploy-pages-enabled', t('doctor.pages.disabled', { settings }))];
  if (r.state === 'other') return [warn('deploy-pages-enabled', t('doctor.pages.otherSource', { settings }))];
  if (r.state === 'unreadable') return [warn('deploy-pages-enabled', t('doctor.online.cannotRead', { what: 'GitHub Pages', status: r.status }))];
  return [];
}
