// bin/commands/routines.mjs — `tovarna routines [--dir P] [--print]` (T9f, #245): the ready package to create the Routines of the `claude-routines` adapter + the prompt for Claude in Chrome.
// Writes `.tovarna/routines-setup.md` (names only, no secret value); `--print` writes nothing. Exit: 0 ok, 2 bad usage / the project is not `claude-routines`.
import { runRoutines } from '#core/setup/routines-run.mjs';
import { parse } from './common.mjs';

export const USAGE = 'tovarna routines [--dir P] [--print]';
const OPTIONS = { print: { type: 'boolean', default: false } };

export async function main(argv, { env = process.env, write = (s) => console.log(s) } = {}) {
  const { values, positionals, error } = parse(argv, OPTIONS);
  if (error || positionals.length) { write(`${error ?? `unknown argument: ${positionals.join(' ')}`}\nusage: ${USAGE}`); return 2; }
  const r = runRoutines({ dir: values.dir ?? env.TOVARNA_PROJECT_ROOT ?? '.', write: !values.print });
  for (const l of r.lines) write(l);
  return r.code;
}
