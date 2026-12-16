// core/doctor/checks-secrets.mjs - T4g (#171): the secret rotation data (`files.secretRotation`). Pure: `(facts) => Finding[]`. Names, dates and numbers only - never a value.
// overdue = error (the limit the project set itself has passed); no date recorded / due soon = warning; a date in the future or a broken file = error (the data cannot be trusted).
import { evaluateRotation, STATE, statusLine } from '#core/security/secret-rotation.mjs';
import { error, warn } from './finding.mjs';
import { trOf } from './msg.mjs';

export function checkSecretRotation(facts) {
  const file = facts.config?.files?.secretRotation;
  if (!file) return [];
  if (facts.errors?.secretRotation) return [error('secret-rotation', `files.secretRotation (${file}): ${facts.errors.secretRotation}`)];
  if (facts.secretRotation === null || facts.secretRotation === undefined) return [warn('secret-rotation', trOf(facts)('doctor.secretRotation.missing', { file }))];
  const { statuses, errors } = evaluateRotation(facts.secretRotation, facts.now ?? new Date());
  const out = errors.map((e) => error('secret-rotation', `${file}: ${e}`));
  for (const s of statuses) {
    if (s.state === STATE.overdue || s.state === STATE.futureDate) out.push(error('secret-rotation', statusLine(s)));
    else if (s.state === STATE.dueSoon || s.state === STATE.noDate) out.push(warn('secret-rotation', statusLine(s)));
  }
  return out;
}
