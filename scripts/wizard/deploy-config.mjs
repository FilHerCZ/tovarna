#!/usr/bin/env node
// scripts/wizard/deploy-config.mjs — T28h (#476): fills the `SET_<NAME>` placeholders of worker/wrangler.toml from environment variables (the repository VARIABLES in the
// deploy-worker workflow), so nobody edits the file by hand. A missing or unsafe value stops BEFORE any deploy; the message names the variable, never its value.
//   node scripts/wizard/deploy-config.mjs worker/wrangler.toml     (reads process.env, rewrites the file, prints names only)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The placeholders of wrangler.toml, one repository variable each (a single source; a test keeps it equal to the file). */
export const CONFIG_VARS = Object.freeze(['WIZARD_ORIGIN', 'WIZARD_URL', 'WORKER_ORIGIN', 'GH_APP_ID', 'GH_APP_CLIENT_ID', 'GH_APP_SLUG', 'KV_NAMESPACE_ID']);
/** A value is written into a TOML string and into a URL: no whitespace, control characters, quotes or backslashes (a newline or a quote would break out of the string). */
const SAFE_VALUE = /^[^\s"'\\\u0000-\u001f\u007f]{1,300}$/;

/**
 * @param {string} toml  content of wrangler.toml
 * @param {Record<string, string | undefined>} env  values by variable name
 * @returns {{ toml: string, filled: string[] }}
 * @throws {Error} naming every missing / unsafe variable (names only, no values)
 */
export function fillConfig(toml, env) {
  const missing = CONFIG_VARS.filter((n) => typeof env[n] !== 'string' || env[n] === '');
  const unsafe = CONFIG_VARS.filter((n) => !missing.includes(n) && !SAFE_VALUE.test(env[n]));
  if (missing.length || unsafe.length) {
    const parts = [];
    if (missing.length) parts.push(`missing repository variable(s): ${missing.join(', ')}`);
    if (unsafe.length) parts.push(`unsafe value (space, newline, quote or backslash) in: ${unsafe.join(', ')}`);
    throw new Error(parts.join('; '));
  }
  let out = toml;
  const filled = [];
  for (const name of CONFIG_VARS) {
    const token = `"SET_${name}"`;
    if (!out.includes(token)) continue;
    out = out.split(token).join(`"${env[name]}"`); // split/join: a value like `$&` is written literally
    filled.push(name);
  }
  const left = [...new Set(out.match(/SET_[A-Z0-9_]+/g) ?? [])];
  if (left.length) throw new Error(`placeholder(s) without a variable: ${left.join(', ')}`);
  return { toml: out, filled };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node scripts/wizard/deploy-config.mjs <wrangler.toml>'); process.exit(2); }
  try {
    const { toml, filled } = fillConfig(readFileSync(file, 'utf8'), process.env);
    writeFileSync(file, toml);
    console.log(`wrangler.toml: filled ${filled.join(', ')}`); // names only
  } catch (e) {
    console.error(`::error::${e.message}`);
    process.exit(1);
  }
}
