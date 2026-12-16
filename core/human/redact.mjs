// core/human/redact.mjs — a log tail that is safe to show (T10g, issue #257): secrets are covered BEFORE the lines are cut, never after.
// Patterns of known token shapes are the ones of the secret scan (core/security/secrets.mjs, one source); the generic ones below catch what has no known shape.
// Redaction here is deliberately greedy (a placeholder-looking value is covered too): a needlessly covered line costs nothing, a leaked token a lot.
import { PATTERNS } from '#core/security/secrets.mjs';
import { MAX_LINE_CHARS, MAX_NAME_CHARS, TAIL_LINES } from './constants.mjs';

export const REDACTED = '[redacted]';
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z /;
const BLOCK_KEY = /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)/g;
/** [pattern, replacement]: generic shapes without a known token prefix. */
const GENERIC = [
  [/\b(authorization\s*[:=]\s*)(?:bearer|basic|token)\s+\S+/gi, `$1${REDACTED}`],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, REDACTED], // JWT
  [/(:\/\/[^\s:@/]+:)[^\s@/]+@/g, `$1${REDACTED}@`], // user:password@host
  [/\b([A-Za-z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|CREDENTIAL)[A-Za-z0-9_]*)\s*[=:]\s*(?:"[^"\n]*"|'[^'\n]*'|[^\s"',;]+)/gi, `$1=${REDACTED}`],
];

/** Covers every secret-looking value in a text (the text is never shortened here). */
export function redactSecrets(text) {
  let out = String(text ?? '').replace(ANSI, '').replace(BLOCK_KEY, REDACTED);
  for (const { re } of PATTERNS) out = out.replace(new RegExp(re.source, re.flags), REDACTED);
  for (const [re, to] of GENERIC) out = out.replace(re, to);
  return out;
}

/** The last `n` non-empty lines of a log, redacted, without Actions timestamps, each cut to MAX_LINE_CHARS. @returns {string} */
export function safeTail(log, n = TAIL_LINES) {
  const lines = redactSecrets(log).replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(STAMP, '').trimEnd()).filter((l) => l !== '');
  return lines.slice(-n).map((l) => (l.length > MAX_LINE_CHARS ? `${l.slice(0, MAX_LINE_CHARS)}…` : l)).join('\n');
}

/** A name from a run (job, step, workflow) as one safe markdown line: no control characters, no markup, cut. */
export function plainName(value) {
  const s = redactSecrets(String(value ?? '')).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/[`<>|\[\]*_#]/g, '').replace(/\s+/g, ' ').trim();
  return s.length > MAX_NAME_CHARS ? `${s.slice(0, MAX_NAME_CHARS)}…` : s;
}

/** A fenced code block that the content cannot break out of (the fence is longer than any run of backticks inside). */
export function fence(text) {
  const longest = Math.max(2, ...[...String(text).matchAll(/`+/g)].map((m) => m[0].length));
  const f = '`'.repeat(longest + 1);
  return `${f}\n${text}\n${f}`;
}
