// The notify channel of the Dispatcher (T2l4, new in the port): the one shape the watches, the bot step and the signing step call - the core does not know what is behind it.
//   channel = { ok: true, send(text, { silent, alert }) → Promise<{ sent, ref?, error?, reason? }>, poll?({ offset }) → Promise<{ ok, items, ignored, nextOffset, error? }>, redact(text) → string }
// Built from a notify ADAPTER (core/adapters/contract.mjs): `send({ level, text, silent })` and the optional `poll({ offset })`. `alert` (the kind of the alert, e.g. for a ring policy)
// only raises the level to `warn`; delivering it differently is the adapter's business. A missing adapter = `{ ok: false }` (the callers skip sending, fail quiet).
const ident = (s) => String(s ?? '');

export function notifyChannel(adapter, ctx = {}) {
  if (!adapter || typeof adapter.send !== 'function') return { ok: false, send: async () => ({ sent: false, error: 'no notify adapter' }), redact: ident };
  return {
    ok: true,
    send: (text, { silent, alert = null } = {}) => adapter.send({ level: alert ? 'warn' : 'info', text, ...(silent === undefined ? {} : { silent }) }, ctx),
    ...(typeof adapter.poll === 'function' ? { poll: (opts) => adapter.poll(opts, ctx) } : {}),
    redact: typeof adapter.redact === 'function' ? adapter.redact : ident,
  };
}
