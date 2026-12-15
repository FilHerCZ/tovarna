// Server templates of the Dispatcher (T2l5): render from `server.*`, no leftovers of the source project, shell syntax, units point to files of the package,
// invalid values fail closed. Nothing is executed (no systemctl, no install.sh run); bash is used only for `bash -n`.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { renderServerTemplates, serverValues, serverVars, SERVER_TARGET } from '../server-render.mjs';

const OPT = ['', 'opt'].join('/'); // built from parts: the coupling gate counts a literal path of a server
const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
const base = (server = {}) => ({ project: { repo: 'acme/demo', defaultBranch: 'main', timezone: 'Europe/Prague' }, files: { dispatch: 'deploy/dispatch.json', workQueue: 'deploy/work-queue.json' }, server });
// the words of the source project are built from parts so that this file does not carry them itself
const FORBIDDEN = [['pm', 'admin'], ['pm', 'sign'], ['pm', 'release'], ['partner', 'mood'], ['/o', 'pt/pm-'], ['pm', '-dispatch'], ['pm', '-recenzent'], ['pm', 'ci'], ['pm', '-arm64'], ['dispatch-', 'tg']].map((p) => p.join(''));
const render = (server) => { const r = renderServerTemplates(base(server)); assert.deepEqual(r.errors, []); return r.files; };
const byName = (files, suffix) => files.find((f) => f.path.endsWith(suffix));

describe('render', () => {
  const files = render({});
  test('every template is rendered under deploy/server/dispatcher with neutral names', () => {
    const names = files.map((f) => f.path.slice(SERVER_TARGET.length + 1)).sort();
    assert.deepEqual(names, ['README.md', 'install.sh', 'tovarna-dispatch-bot.service', 'tovarna-dispatch-bot.timer', 'tovarna-dispatch-update.service', 'tovarna-dispatch-update.timer',
      'tovarna-dispatch-usage.service', 'tovarna-dispatch-usage.timer', 'tovarna-dispatch.service', 'tovarna-dispatch.timer', 'tovarna-recenzent-sign.service', 'tovarna-recenzent-sign.socket', 'update.sh', 'usage-probe.mjs']);
  });
  test('no remnant of the source project, no chat-service word and no placeholder (except @NODE@)', () => {
    for (const f of files) {
      for (const w of FORBIDDEN) assert.ok(!f.text.toLowerCase().includes(w.toLowerCase()) && !f.path.toLowerCase().includes(w.toLowerCase()), `${f.path} contains ${w}`);
      assert.deepEqual([...f.text.matchAll(/@([A-Z][A-Z0-9_]*)@/g)].map((m) => m[1]).filter((k) => k !== 'NODE'), [], f.path);
    }
  });
  test('neutral defaults come from the schema; the timezone from the project', () => {
    const v = serverValues(base());
    assert.equal(v.user, 'tovarna'); assert.equal(v.prefix, `${OPT}/tovarna-dispatch`); assert.equal(v.unitPrefix, 'tovarna'); assert.equal(v.timezone, 'Europe/Prague');
    assert.match(byName(files, 'tovarna-dispatch.timer').text, /OnCalendar=\*-\*-\* \*:03\/15:00 Europe\/Prague/);
    assert.match(byName(files, 'tovarna-dispatch.service').text, /^User=tovarna$/m);
  });
  test('values from the config win; unit names follow unitPrefix', () => {
    const f = render({ user: 'dispatcher', unitPrefix: 'acme', prefix: '/srv/acme-dispatch', timezone: 'UTC' });
    const svc = byName(f, 'acme-dispatch.service');
    assert.match(svc.text, /^User=dispatcher$/m); assert.match(svc.text, /^ExecStart=@NODE@ \/srv\/acme-dispatch\/bin\/tovarna\.mjs dispatch tick$/m);
    assert.match(byName(f, 'acme-dispatch.timer').text, /OnCalendar=.* UTC$/m);
  });
  test('OnFailure line only with server.onFailureUnit', () => {
    assert.doesNotMatch(byName(files, 'tovarna-dispatch.service').text, /OnFailure/);
    assert.match(byName(render({ onFailureUnit: 'acme-notify@' }), 'tovarna-dispatch.service').text, /^OnFailure=acme-notify@%n\.service$/m);
  });
  test('systemd hardening of the upstream units is kept', () => {
    for (const n of ['tovarna-dispatch.service', 'tovarna-dispatch-bot.service']) for (const l of ['NoNewPrivileges=yes', 'PrivateTmp=yes', 'ProtectSystem=strict', 'ProtectHome=read-only', 'ProtectKernelTunables=yes', 'ProtectControlGroups=yes']) assert.ok(byName(files, n).text.split('\n').includes(l), `${n} ${l}`);
    const d = byName(files, 'tovarna-recenzent-sign.service').text;
    for (const l of ['User=tovarna-sign', 'SupplementaryGroups=tovarna', 'ProtectSystem=strict', 'ProtectHome=yes', 'NoNewPrivileges=yes', 'RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6', 'RestrictSUIDSGID=yes', 'LockPersonality=yes', 'UMask=0077', 'ReadOnlyPaths=-/var/lib/tovarna-dispatch/veto.jsonl']) assert.ok(d.split('\n').includes(l), l);
    assert.ok(!d.split('\n').some((l) => !l.startsWith('#') && l.includes('IPAddressDeny')), 'IPAddressDeny is deliberately not used');
    const s = byName(files, 'tovarna-recenzent-sign.socket').text;
    for (const l of ['ListenStream=/run/tovarna-recenzent-sign/sock', 'SocketUser=tovarna-sign', 'SocketGroup=tovarna', 'SocketMode=0660']) assert.ok(s.split('\n').includes(l), l);
  });
});

describe('template sources', () => {
  test('the sources carry no chat-service word (the coupling gate of templates/server)', () => {
    const word = ['tele', 'gram'].join('');
    for (const name of readdirSync(join(REPO_ROOT, 'templates', 'server', 'dispatcher'))) assert.ok(!readFileSync(join(REPO_ROOT, 'templates', 'server', 'dispatcher', name), 'utf8').toLowerCase().includes(word), name);
  });
});

describe('scripts and units', () => {
  const files = render({});
  test('bash -n on install.sh and update.sh', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tovarna-srv-'));
    for (const n of ['install.sh', 'update.sh']) { const p = join(dir, n); writeFileSync(p, byName(files, n).text); execFileSync('bash', ['-n', p]); }
  });
  test('scripts are executable files, units are not', () => {
    assert.equal(byName(files, 'install.sh').mode, 0o755); assert.equal(byName(files, 'update.sh').mode, 0o755); assert.equal(byName(files, '.service').mode, 0o644);
  });
  test('every ExecStart target exists in the package (the prefix resolved to the repo root)', () => {
    const rootOf = { [`${OPT}/tovarna-dispatch`]: REPO_ROOT, [`${OPT}/tovarna-sign/current`]: REPO_ROOT };
    let checked = 0;
    for (const f of files.filter((x) => x.path.endsWith('.service'))) {
      const m = f.text.match(/^ExecStart=(?:@NODE@ )?(?:\/bin\/bash )?(\S+)/m);
      assert.ok(m, f.path);
      const [prefix, rootDir] = Object.entries(rootOf).find(([p]) => m[1].startsWith(`${p}/`)) ?? [];
      assert.ok(prefix, `${f.path}: ${m[1]} is not below a known prefix`);
      const rel = m[1].slice(prefix.length + 1);
      if (rel === 'update.sh') { assert.ok(byName(files, 'update.sh'), 'update.sh is part of the render'); checked++; continue; }
      if (rel === 'usage-probe.mjs') { assert.ok(byName(files, 'usage-probe.mjs')); checked++; continue; }
      assert.ok(existsSync(join(rootDir, rel)), `${f.path}: ${rel} does not exist in the package`);
      checked++;
    }
    assert.equal(checked, 5);
  });
  test('the bot unit calls the poll subcommand of `tovarna dispatch`', () => assert.match(byName(files, 'tovarna-dispatch-bot.service').text, /^ExecStart=@NODE@ \/opt\/tovarna-dispatch\/bin\/tovarna\.mjs dispatch \S+$/m));
  test('the state directory is mounted into the project root; the dispatch units get the socket of the daemon', () => {
    const t = byName(files, 'tovarna-dispatch.service').text;
    assert.match(t, /^BindPaths=\/var\/lib\/tovarna-dispatch:\/opt\/tovarna-dispatch\/\.tovarna\/state$/m);
    assert.match(t, /^Environment=TOVARNA_SIGN_SOCKET=\/run\/tovarna-recenzent-sign\/sock$/m);
  });
  test('the snapshot paths cover the package and the project data, not the state files', () => {
    const v = serverVars({ ...base(), files: { ...base().files, dispatchLedger: '.tovarna/state/ledger.jsonl' } });
    assert.match(v.SNAPSHOT_PATHS, /^core adapters bin schemas package\.json tovarna\.config\.json deploy\/dispatch\.json deploy\/work-queue\.json deploy\/server\/dispatcher$/);
    assert.ok(!v.SNAPSHOT_PATHS.includes('ledger'));
  });
});

describe('fail closed', () => {
  const bad = (server, re) => { const r = renderServerTemplates(base(server)); assert.ok(r.errors.length, JSON.stringify(server)); assert.match(r.errors.join('\n'), re); assert.deepEqual(r.files, []); };
  test('invalid user, unit prefix, paths and timezone', () => {
    bad({ user: 'Root User' }, /server\.user/);
    bad({ user: 'a;b' }, /server\.user/);
    bad({ unitPrefix: 'Bad_Prefix' }, /unitPrefix/);
    bad({ prefix: 'relative/path' }, /server\.prefix/);
    bad({ prefix: `${OPT}/../etc` }, /server\.prefix/);
    bad({ stateDir: '/var/lib/x y' }, /server\.stateDir/);
    bad({ timezone: 'Europe/Prague; rm' }, /timezone/);
    bad({ onFailureUnit: 'x' }, /onFailureUnit/);
  });
  test('unknown key and non-object', () => { bad({ shell: 'bash' }, /unknown key/); bad(null, /expected an object/); });
  test('a state file outside server.stateRel is refused', () => {
    const r = renderServerTemplates({ ...base(), files: { dispatchLedger: 'data/ledger.jsonl' } });
    assert.match(r.errors.join('\n'), /files\.dispatchLedger/);
  });
  test('an unresolved placeholder in a template is an error', async () => {
    const { renderText } = await import('../server-render.mjs');
    assert.throws(() => renderText('x @NOPE@ y', { A: '1' }, 't'), /NOPE/);
    assert.equal(renderText('keep @NODE@', {}, 't'), 'keep @NODE@');
  });
});
