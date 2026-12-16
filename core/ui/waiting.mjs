// core/ui/waiting.mjs — the "Waiting for your answers" card of `status.json` (T19a, #391): the open issues with the label `tovarna:ceka-na-info`.
// PUBLIC document: only the number and the link of an issue, never its title or text. Older documents have no `waiting`: no card.
import { WAITING_LABEL } from '#core/human/constants.mjs';
import { httpsUrl } from './status.mjs';

/** More than this many issues are cut (the card is a pointer, not a list of everything). */
export const MAX_WAITING = 10;
const only = (obj, keys) => (obj && typeof obj === 'object' && !Array.isArray(obj) ? Object.keys(obj).filter((k) => !keys.includes(k)).map((k) => `unknown field ${k}`) : ['not an object']);

/** `{ items: [{ number, url }] }` of the open issues that wait for answers, or `null` when there are none (no card). Never throws: no right to read issues = no card. */
export async function buildWaiting({ api, repo }) {
  try {
    const list = await api('GET', `/repos/${repo}/issues?state=open&labels=${encodeURIComponent(WAITING_LABEL)}&per_page=${MAX_WAITING}`);
    const items = (Array.isArray(list) ? list : []).filter((i) => !i.pull_request && Number.isInteger(i.number) && httpsUrl(i.html_url)).map((i) => ({ number: i.number, url: httpsUrl(i.html_url) })).slice(0, MAX_WAITING);
    return items.length > 0 ? { items } : null;
  } catch { return null; }
}

/** Problems of `s.waiting` (optional; `null` = no card). @returns {string[]} */
export function waitingProblems(s) {
  if (!('waiting' in s) || s.waiting === null) return [];
  const out = only(s.waiting, ['items']);
  if (out[0] === 'not an object') return out;
  if (!Array.isArray(s.waiting.items) || s.waiting.items.length === 0 || s.waiting.items.length > MAX_WAITING) return [...out, `waiting.items: a list of 1 to ${MAX_WAITING}`];
  s.waiting.items.forEach((i, n) => {
    out.push(...only(i, ['number', 'url']).map((p) => `waiting.items[${n}]: ${p}`));
    if (!Number.isInteger(i?.number) || i.number < 1) out.push(`waiting.items[${n}].number: positive integer`);
    if (httpsUrl(i?.url) === null) out.push(`waiting.items[${n}].url: https URL`);
  });
  return out;
}
