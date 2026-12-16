// core/doctor/checks-config.mjs — config, data files, secret NAMES, drift of the installed templates, unfilled placeholders. Pure: `(facts) => Finding[]`.
// Secret values are never read; messages carry the key of a bad setting, never the setting itself.
import { trainNames } from '#core/train/names.mjs';
import { ACTIONS_SECRETS, isActionsMode } from '#core/dispatch/actions-config.mjs';
import { error, warn } from './finding.mjs';
import { trOf } from './msg.mjs';
import { secretNames } from './yaml-lite.mjs';

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/;
const PLACEHOLDER_RE = /__[A-Z][A-Z0-9_]*__/g;
const SHOWN = 8;

/** The reasons why config / data files / manifest could not be read (each is an error: a project that cannot be read is not healthy). */
export function checkReadable(facts) {
  const { errors } = facts;
  const labels = { config: 'tovarna.config.json', releaseTrain: trOf(facts)('doctor.label.releaseTrain'), vars: 'tovarna.templates.json', manifest: '.tovarna/manifest.json', workflows: '.github/workflows' };
  return Object.entries(labels).filter(([k]) => errors[k]).map(([k, l]) => error('config', `${l}: ${errors[k]}`));
}

/** The secret names the callers can use, by config key. Names only. */
export function configuredSecrets({ config, releaseTrain }) {
  const w = config.workflows ?? {};
  const tn = trainNames(releaseTrain);
  const n = tn.ok ? tn.names : {};
  return { 'workflows.notifyBotTokenSecret': w.notifyBotTokenSecret, 'workflows.notifyChatIdSecret': w.notifyChatIdSecret, 'workflows.eventHmacSecret': w.eventHmacSecret, 'workflows.docsVerifyTokenSecret': w.docsVerifyTokenSecret, 'names.secret': n.secret, 'names.hmacSecret': n.hmacSecret };
}

export function checkSecretNames(facts) {
  const t = trOf(facts);
  const out = [];
  const known = configuredSecrets(facts);
  for (const [key, v] of Object.entries(known)) {
    if (typeof v !== 'string' || v === '') out.push(error('secret-names', t('doctor.secretNames.empty', { key })));
    else if (!NAME_RE.test(v)) out.push(error('secret-names', t('doctor.secretNames.invalid', { key })));
  }
  const values = Object.values(known).filter((v) => typeof v === 'string' && v !== '');
  const dup = values.filter((v, i) => values.indexOf(v) !== i);
  if (dup.length) out.push(error('secret-names', t('doctor.secretNames.duplicate', { names: [...new Set(dup)].join(', ') })));
  const used = new Set(Object.values(facts.workflows).flatMap(secretNames));
  // T6e: the secrets of the scheduled Dispatcher tick have fixed names (ACTIONS_SECRETS), they are not config keys; `dispatch-mode` / the online check cover them.
  const fixed = isActionsMode(facts.config) ? Object.values(ACTIONS_SECRETS) : [];
  const unknown = [...used].filter((s) => !values.includes(s) && !fixed.includes(s));
  if (unknown.length) out.push(warn('secret-names', t('doctor.secretNames.unknown', { names: unknown.join(', ') })));
  return out;
}

/** `sync --check` of the installed templates: drift or a conflict is a warning (the project may have changed a file on purpose), a failure to render is an error. */
export function checkDrift(facts) {
  const { sync, errors } = facts;
  const t = trOf(facts);
  if (errors.sync) return [error('templates-drift', t('doctor.drift.syncFailed', { reason: errors.sync }))];
  if (!sync) return [];
  const shown = sync.lines.filter((l) => /^(would |conflict:|skipped:|orphan:)/.test(l));
  if (sync.code === 2) return [error('templates-drift', t('doctor.drift.syncFailedLast', { reason: sync.lines.at(-1) ?? t('doctor.drift.cannotRender') }))];
  if (sync.code === 1 || shown.length) return [warn('templates-drift', t('doctor.drift.differs', { count: shown.length, files: `${shown.slice(0, SHOWN).join('; ')}${shown.length > SHOWN ? ' …' : ''}` }))];
  return [];
}

/** A `__NAME__` left in an installed workflow was never filled (a hand-copied template, or a value that was missing). */
export function checkPlaceholders(facts) {
  const { workflows } = facts;
  const t = trOf(facts);
  return Object.entries(workflows).flatMap(([file, text]) => {
    const left = [...new Set(text.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n').match(PLACEHOLDER_RE) ?? [])];
    return left.length ? [error('placeholders', t('doctor.placeholders.left', { file, names: left.join(', ') }))] : [];
  });
}
