#!/usr/bin/env node
// core/dispatch/bin/wiring-watch.mjs - T36 (#491): the daily wiring watch of the Dispatcher. Logic: core/checks/wiring-watch.mjs. 0 tokens; READS GitHub, closes and edits nothing.
//   node core/dispatch/bin/wiring-watch.mjs [--root <dir>] [--json] [--comment] [--language en|cs|de]
// Prints the alarms (an issue of a mark is closed / missing), the stale marks (older than 14 days) and the umbrellas whose parts are all closed.
// `--comment` adds ONE comment "all parts done, close?" under each such umbrella (once: the hidden mark UMBRELLA_MARK). The desk gets the same facts through core/ui/waiting.mjs.
// NOT-WIRED(#502): the daily start by the Dispatcher tick is not connected yet (dispatcher.mjs is being changed by #484); the desk part already runs through core/ui/waiting.mjs.
// Exit: 0 = nothing to report, 1 = something to look at, 2 = tool error.
import { resolve } from 'node:path';
import { parseArgs } from '#core/github/cli.mjs';
import { loadProjectConfig, projectRoot } from '#core/config/index.mjs';
import { ghClient } from '#core/github/gh.mjs';
import { ghToken } from '#core/github/token.mjs';
import { isLanguage, pickLanguage, t } from '#core/i18n/index.mjs';
import { UMBRELLA_MARK, STALE_DAYS, watchWiring } from '#core/checks/wiring-watch.mjs';

const { opt, flag } = parseArgs(process.argv.slice(2));
try {
  const root = resolve(opt('--root', '') || projectRoot());
  const config = loadProjectConfig(root);
  const lang = isLanguage(opt('--language', '')) ? opt('--language', '') : pickLanguage({ config });
  const gh = ghClient({ token: ghToken(process.env), repo: config.project.repo });
  const api = (method, path, body) => gh.call(method, path, body);
  const r = await watchWiring({ root, api, repo: config.project.repo });
  if (flag('--json')) console.log(JSON.stringify({ alarms: r.alarms, stale: r.stale, umbrellas: r.umbrellas }));
  else {
    for (const n of r.alarms) console.log(`🔴 ${t('gate.wiring.alarm', { n }, lang)}`);
    for (const n of r.stale) console.log(`🟡 ${t('gate.wiring.stale', { n, days: STALE_DAYS }, lang)}`);
    for (const n of r.umbrellas) console.log(`🟢 #${n}: ${t('gate.wiring.umbrellaDone', {}, lang)}`);
    if (!r.alarms.length && !r.stale.length && !r.umbrellas.length) console.log('✅ wiring-watch: nothing to report');
  }
  if (flag('--comment')) {
    for (const n of r.umbrellas) {
      const comments = await api('GET', `/repos/${config.project.repo}/issues/${n}/comments?per_page=100`);
      if (Array.isArray(comments) && comments.some((c) => String(c.body ?? '').includes(UMBRELLA_MARK))) continue;
      await api('POST', `/repos/${config.project.repo}/issues/${n}/comments`, { body: `${UMBRELLA_MARK}\n${t('gate.wiring.umbrellaDone', {}, lang)}` });
    }
  }
  process.exitCode = r.alarms.length || r.stale.length || r.umbrellas.length ? 1 : 0;
} catch (err) {
  console.error(`❌ wiring-watch: ${err.message}`);
  process.exitCode = 2;
}
