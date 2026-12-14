// core/security/secret-scan.mjs - SEC-GATE-1: scan of the WHOLE project tree for secret keys (docs, *.md, *.json, infra too).
// Ported from <upstream> scripts/security/secret-scan.mjs @ 8e2a2651357968b9afe7009bccd2138089b9f61a (UPSTREAM.md).
//
//   node core/security/bin/secret-scan.mjs [--root=<project dir>]      (self test: --self-test)
// Exit: 0 = clean, 1 = finding, 2 = tool error (config / allowlist cannot be loaded, nothing was read).
//
// RED RULE: the output NEVER contains the value of a key: only `file:line`, the type and the first 4 characters of the match.
// A finding is not "fixed" by a commit that repeats the key: the key is rotated.

import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { projectRoot } from '#core/config/index.mjs';
import { trustedDataRoot } from '#core/config/index.mjs';
import { loadSecretAllowlist } from './registry.mjs';
import { listRepoFiles } from './files.mjs';
import { scanText, isAllowed, isExcludedPath, decodeContent, MAX_FILE_BYTES } from './secrets.mjs';
export { fakeKeys, runSelfTest } from './secret-scan-selftest.mjs';
import { runSelfTest } from './secret-scan-selftest.mjs';

/**
 * Projde soubory a vrátí { findings, allowed, files, unused }. Nález = { file, line, type, prefix, fp }.
 * Nic se nepřeskakuje potichu: binární soubory (NUL) se čtou po bajtech, soubor nad limit je nález `unscanned`.
 */
export function scanTree(root, allowlist = [], excluded) {
  const findings = [];
  const used = new Set();
  let allowed = 0;
  let files = 0;
  for (const file of listRepoFiles(root)) {
    if (isExcludedPath(file, excluded)) continue;
    let st;
    try { st = statSync(join(root, file)); } catch { continue; } // smazaný, ale ještě sledovaný soubor
    if (!st.isFile()) continue;
    if (st.size > MAX_FILE_BYTES) {
      const f = { file, line: 0, type: 'unscanned', prefix: '----', fp: 'size' };
      if (isAllowed(f, file, allowlist)) { allowed += 1; used.add(`${file}#unscanned#size`); } else findings.push(f);
      continue;
    }
    files += 1;
    for (const f of scanText(decodeContent(readFileSync(join(root, file))))) {
      if (isAllowed(f, file, allowlist)) { allowed += 1; used.add(`${file}#${f.type}#${f.fp}`); continue; }
      findings.push({ file, ...f });
    }
  }
  const unused = allowlist.filter((a) => !used.has(`${a?.file}#${a?.type}#${a?.fingerprint}`)).map((a) => `${a?.file}#${a?.type}`);
  return { findings, allowed, files, unused };
}

export function formatFindings(findings) {
  return findings.map((f) => `  🔴 ${f.file}:${f.line}  ${f.type}  ${f.prefix}…  fp=${f.fp}`).join('\n');
}


const opt = (args, n) => args.find((a) => a.startsWith(`${n}=`))?.slice(n.length + 1);

/** CLI body; returns the exit code (the bin file sets process.exitCode). */
export function main(args = process.argv.slice(2), { out = console.log, err = console.error, env = process.env, cwd = process.cwd() } = {}) {
  if (args.includes('--self-test')) {
    const results = runSelfTest();
    for (const r of results) out(`  ${r.ok ? '✅' : '❌'} ${r.label}${r.ok ? '' : ` - ${r.detail}`}`);
    const bad = results.filter((r) => !r.ok).length;
    out(`\nself test secret-scan: ${results.length - bad}/${results.length}`);
    return bad === 0 ? 0 : 1;
  }
  const root = opt(args, '--root') ? resolve(opt(args, '--root')) : projectRoot(env, cwd);
  let allowlist;
  // T12a3: config and allowlist from the trusted copy in the gate (TOVARNA_TRUSTED_ROOT), never from the scanned PR tree; locally = the project itself.
  try { ({ allowlist } = loadSecretAllowlist(trustedDataRoot(env, root))); } catch (e) {
    err(`❌ secret-scan: the project data cannot be loaded - ${e.message}`);
    return 2;
  }
  const { findings, allowed, files, unused } = scanTree(root, allowlist);
  for (const u of unused) err(`⚠️  secretAllowlist: the exception ${u} relieved nothing (delete it)`);
  if (files === 0) { err('❌ secret-scan: NOT A SINGLE file was read - the scan went blind'); return 2; }
  if (findings.length > 0) {
    err(`❌ secret-scan: ${findings.length} suspected keys in ${files} files (values are not printed)\n${formatFindings(findings)}`);
    err('\nDO NOT try to delete the key with another commit and do not commit it again: the key is exposed -> rotate it.\nA public value (e.g. a Firebase web apiKey): add an exception to the data file `files.publicEndpoints` -> secretAllowlist (file, type, fingerprint = fp from the list, reason).');
    return 1;
  }
  out(`✅ secret-scan: ${files} files, no key (allowlist exceptions used ${allowed})`);
  return 0;
}
