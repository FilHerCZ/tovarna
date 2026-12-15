// core/doctor/checks-app-profile.mjs — `app-profile` check (T14d, issue #318; design docs/rozhodnuti/2026-12-14-poradce-a-profily.md § 6).
// Offline (pure, facts only): a config WITHOUT `app` = nothing is checked (today's behaviour). With it:
//  1. an unknown profile ID / an `undecided` with another profile = error (the schema refuses both; the check names the fix even for a hand-built config);
//  2. a profile of a later phase (decision D2: native Swift) = warning: it needs a Mac and the paid Apple membership and is not built yet.
// Online (GET only): the repository variable TOVARNA_PROFILE (the fast path of the profile gate) must be empty or equal the profile of the config: a different value
// skips the workflows of the REAL profile before their gate reads the config (error). A private repository with a web profile on Pages = warning (Pages on a private
// repository needs a paid GitHub plan; doctor cannot read the plan).
import { CATALOG, CONFIG_PROFILE_IDS, ENABLED_PHASE, appConfigProblems } from '#core/profiles/catalog.mjs';
import { PROFILE_VARIABLE, activeProfile, variableProblem } from '#core/profiles/gate.mjs';
import { error, warn } from './finding.mjs';
import { trOf } from './msg.mjs';

const ID = 'app-profile';

export function checkAppProfile(facts) {
  const app = facts.config?.app;
  if (app === undefined) return [];
  const t = trOf(facts);
  if (app.profile !== undefined && !CONFIG_PROFILE_IDS.includes(app.profile)) {
    return [error(ID, t('doctor.appProfile.unknown', { value: JSON.stringify(String(app.profile).slice(0, 40)), allowed: CONFIG_PROFILE_IDS.join(', ') }))];
  }
  if (appConfigProblems(app).length) return [error(ID, t('doctor.appProfile.undecided'))];
  const profile = activeProfile(facts.config);
  const p = CATALOG[profile];
  if (p.phase > ENABLED_PHASE) return [warn(ID, t(p.requiresMac ? 'doctor.appProfile.laterPhaseMac' : 'doctor.appProfile.laterPhase', { profile }))];
  return [];
}

/** Online part over a read-only client. Without the `app` section a missing / unreadable variable says nothing (the feature is not used); a SET variable is still compared. */
export async function checkAppProfileOnline(gh, facts) {
  const t = trOf(facts);
  const { config } = facts;
  const hasApp = config.app !== undefined;
  const repo = config.project.repo;
  const out = [];
  let value;
  try { value = (await gh.call('GET', `/repos/${repo}/actions/variables/${PROFILE_VARIABLE}`))?.value; } catch (e) {
    if (e?.status !== 404 && hasApp) out.push(warn('online-app-profile', t('doctor.online.cannotRead', { what: t('doctor.online.what.profileVariable', { name: PROFILE_VARIABLE }), status: e?.status ?? String(e?.message ?? e).slice(0, 60) })));
  }
  const problem = variableProblem(value, config);
  if (problem) out.push(error('online-app-profile', t(problem.kind === 'unknown' ? 'doctor.appProfile.variableUnknown' : 'doctor.appProfile.variableMismatch', { name: PROFILE_VARIABLE, profile: problem.profile, allowed: CONFIG_PROFILE_IDS.join(', ') })));
  if (hasApp && config.adapters?.deploy === 'pages' && CATALOG[activeProfile(config)].preview === 'pages-url') {
    let data;
    try { data = await gh.call('GET', `/repos/${repo}`); } catch { data = null; } // unreadable: the visibility is not judged (the Pages check reports what it can)
    if (data?.private === true) out.push(warn('online-app-profile', t('doctor.appProfile.privatePages', { repo })));
  }
  return out;
}
