#!/usr/bin/env node
// scripts/wizard/stage.mjs — assembles the static site of the install wizard (T28c, #467): the page (`wizard/`), its catalogs, the advisor briefs and the EXISTING advisor parser of the factory.
//   node scripts/wizard/stage.mjs <dest>            copies the site into <dest> (created)
//   node scripts/wizard/stage.mjs <dest> --serve [port]   ... and serves it on 127.0.0.1 (a manual walk: open /?demo=1)
// No build step and no bundler: files are copied as they are. The backend origin of `wizard/config.json` is written into `connect-src` of the page (an empty `backendUrl` = same origin only).
import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGUAGES } from '#core/i18n/index.mjs';

export const ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));
export const WIZARD_DIR = join(ROOT, 'wizard');
/** The parser the wizard reuses (a result block of the advisor): the module and the two it imports, copied unchanged next to the page. */
export const PARSER_FILES = Object.freeze(['advisor-result.mjs', 'catalog.mjs', 'select.mjs']);
/** Files of `wizard/` that are not part of the page (the CommonJS marker for node). */
export const NOT_PUBLISHED = Object.freeze(['package.json']);
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8' };

/** Relative POSIX paths of the regular files under a directory (no links), sorted. */
function walk(dir) {
  const out = [];
  const rec = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (e.name !== '__tests__') rec(p); } else if (e.isFile()) out.push(relative(dir, p).split(sep).join('/'));
    }
  };
  rec(dir);
  return out.sort();
}

/** Origin of the backend for `connect-src`: `''` (same origin) or a plain https origin; anything else is refused. */
export function backendOrigin(url) {
  if (!url) return '';
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw new Error(`backendUrl must be a plain https origin, got ${JSON.stringify(url)}`);
  return u.origin;
}

/** The list `[sourceAbsolute, destRelative]` of everything the site consists of (files read from the repository; the generated ones, if any, are in `generatedFiles`). */
export function siteFiles() {
  const files = walk(WIZARD_DIR).filter((f) => !NOT_PUBLISHED.includes(f)).map((f) => [join(WIZARD_DIR, f), f]);
  for (const l of LANGUAGES) {
    files.push([join(ROOT, 'locales', l, 'wizard.json'), `locales/${l}/wizard.json`]);
    files.push([join(ROOT, 'templates', 'advisor', `prompt.${l}.md`), `advisor/prompt.${l}.md`]);
  }
  for (const f of PARSER_FILES) files.push([join(ROOT, 'core', 'profiles', f), `vendor/profiles/${f}`]);
  return files;
}

/**
 * Files made at stage time: relative name -> text. None since T50e (#533): the page used to copy `routine/prompt.<lang>.md` (the prompt of the ONE Routine) in the API path; the Claude path
 * ("Finish with Claude", T50b) builds its message in the page and nothing reads that file any more. The function stays so a generated file has one place to come back to.
 */
export function generatedFiles() {
  return {};
}

/** Copies the site into `dest`; returns the relative names. */
export function stageWizard(dest) {
  const origin = backendOrigin(JSON.parse(readFileSync(join(WIZARD_DIR, 'config.json'), 'utf8')).backendUrl);
  const names = [];
  for (const [from, rel] of siteFiles()) {
    if (lstatSync(from).isSymbolicLink()) throw new Error(`${from} is a link`);
    mkdirSync(dirname(join(dest, rel)), { recursive: true });
    if (rel === 'index.html' && origin) writeFileSync(join(dest, rel), readFileSync(from, 'utf8').replace("connect-src 'self';", `connect-src 'self' ${origin};`));
    else copyFileSync(from, join(dest, rel));
    names.push(rel);
  }
  for (const [rel, text] of Object.entries(generatedFiles())) {
    mkdirSync(dirname(join(dest, rel)), { recursive: true });
    writeFileSync(join(dest, rel), text);
    names.push(rel);
  }
  return names.sort();
}

function serve(dir, port) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = resolve(dir, `.${path.endsWith('/') ? `${path}index.html` : path}`);
    if (file !== dir && !file.startsWith(dir + sep)) { res.writeHead(403).end(); return; }
    try { res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(readFileSync(file)); } catch { res.writeHead(404).end('not found'); }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dest, flag, port] = process.argv.slice(2);
  if (!dest) { console.error('usage: node scripts/wizard/stage.mjs <dest> [--serve [port]]'); process.exit(2); }
  const abs = resolve(dest);
  const names = stageWizard(abs);
  console.log(`wizard: ${names.length} files -> ${abs}`);
  if (flag === '--serve') { const s = await serve(abs, Number(port) || 8787); console.log(`serving http://127.0.0.1:${s.address().port}/?demo=1`); }
}
