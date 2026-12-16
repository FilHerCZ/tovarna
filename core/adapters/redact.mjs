// Shared secret redaction. Every notify adapter must apply it before anything leaves the process.
export const REDACTED = '[REDACTED]';

/** [name, pattern] pairs; patterns are generic token shapes, never project-specific values. */
export const SECRET_PATTERNS = [
  ['bot-token', /\b\d{6,}:[A-Za-z0-9_-]{30,}\b/g],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g],
  ['bearer', /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi],
  ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g],
  ['assignment', /\b([A-Za-z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_?KEY)[A-Za-z0-9_]*\s*[=:]\s*)\S+/gi],
];

/** Replace anything that looks like a credential with a fixed marker. */
export function redactSecrets(text) {
  let out = String(text ?? '');
  for (const [name, re] of SECRET_PATTERNS) {
    out = out.replace(re, name === 'assignment' ? `$1${REDACTED}` : REDACTED);
  }
  return out;
}

/** Probe string used by the contract to verify an adapter's `redact` really removes credentials. */
export const REDACTION_PROBE = 'ghp_0123456789abcdefghijABCDEFGHIJ';
