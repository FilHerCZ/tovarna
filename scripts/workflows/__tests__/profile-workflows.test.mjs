// T14e (#319): the profile workflows of the superset (app-preview, app-build, backend-migrate, backend-keepalive) - skeletons with the profile gate of T14d.
// Pinned here: the job `profile` is the LITERAL pattern `profileGateJob(ids, { slug })`, every other job has `needs: profile` + PROFILE_ON_IF and the fork guard chosen
// for its trigger, which job runs for which profile, the triggers, least privilege, no secret, the light runner of a skeleton, and that only the BEGINNER template renders them.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { parseProjectConfig } from '#core/config/index.mjs';
import { CONFIG_PROFILE_IDS } from '#core/profiles/catalog.mjs';
import { gateDecision } from '#core/profiles/gate.mjs';
import { tovarnaSlug } from '#core/template/bootstrap.mjs';
import { BEGINNER } from '#core/template/profile.mjs';
import { buildPlan } from '#core/init/plan.mjs';
import { starterConfig } from '#core/init/init.mjs';
import {
  APP_BUILD_JOBS, FORK_GUARD, PROFILE_GATE_JOB, PROFILE_GATE_PROFILE_OUTPUT, PROFILE_ON_IF, PROFILE_WORKFLOWS, profileGateJob, profileIs,
} from '#core/init/workflows.mjs';
import { main } from '../profile-gate.mjs';
import { PROFILE_TEMPLATES, TEMPLATE_DIR, read, templateFiles, triggersOf } from './wf-helpers.mjs';

const tpl = (f) => read(join(TEMPLATE_DIR, f));
/** The tovarna repository the caller templates name (one spelling, the same way the template build finds it). */
const SLUG = tovarnaSlug(new Map(templateFiles().map((f) => [f, { text: tpl(f) }])));
/** Raw text (comments included) of the job `id`: from `  id:` to the next job at indent 2 or the end. */
function rawJob(text, id) {
  const lines = text.split('\n');
  const start = lines.indexOf(`  ${id}:`);
  assert.ok(start >= 0, `job ${id} missing`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) if (/^ {2}[A-Za-z0-9_-]+:\s*$/.test(lines[i]) || /^\S/.test(lines[i])) { end = i; break; }
  return `${lines.slice(start, end).join('\n').replace(/\n+$/, '')}\n`;
}
const PR_FROM_SAME_REPO = "(github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)";
/** The `if:` every work job must have, per workflow and job (the fork guard decided by the trigger). */
const EXPECTED_IF = {
  'app-preview.yml': { preview: `${PROFILE_ON_IF} && ${FORK_GUARD} && ${PR_FROM_SAME_REPO}` },
  'app-build.yml': Object.fromEntries(Object.entries(APP_BUILD_JOBS).map(([job, id]) => [job, `${PROFILE_ON_IF} && ${profileIs(id)} && ${FORK_GUARD}`])),
  'backend-migrate.yml': { migrate: `${PROFILE_ON_IF} && ${FORK_GUARD}` },
  'backend-keepalive.yml': { keepalive: `${PROFILE_ON_IF} && ${FORK_GUARD}` },
};
const TRIGGERS = {
  'app-preview.yml': ['pull_request', 'workflow_dispatch'],
  'app-build.yml': ['workflow_dispatch', 'push'],
  'backend-migrate.yml': ['workflow_dispatch'],
  'backend-keepalive.yml': ['schedule', 'workflow_dispatch'],
};

/** Jobs that already carry real steps (T14j: android, T14i: ios). Every other work job is still a skeleton: no permission, light runner, a plain echo. */
const REAL_JOBS = { 'app-build.yml': { android: { permissions: { contents: 'read' }, runsOn: '__RUNS_ON_HOSTED__', maxMinutes: 30 }, ios: { permissions: { contents: 'read' }, runsOn: 'macos-15', maxMinutes: 20 } } };
const isReal = (f, id) => REAL_JOBS[f]?.[id] !== undefined;

describe('profile workflows (T14e)', () => {
  test('exactly the four profile workflows of the design exist, and no other template runs the profile gate', () => {
    assert.deepEqual([...PROFILE_TEMPLATES], ['app-build.yml', 'app-preview.yml', 'backend-keepalive.yml', 'backend-migrate.yml']);
    const all = readdirSync(TEMPLATE_DIR).filter((f) => f.endsWith('.yml'));
    for (const f of PROFILE_TEMPLATES) assert.ok(all.includes(f), f);
    for (const f of all.filter((x) => !PROFILE_TEMPLATES.includes(x))) assert.doesNotMatch(tpl(f), /task: profile-gate/, f);
    assert.equal(SLUG, 'FilHerCZ/tovarna');
  });

  test('the job `profile` is the literal pattern profileGateJob(ids, { slug }) of core/init/workflows.mjs (comments included) and the first job', () => {
    for (const [f, ids] of Object.entries(PROFILE_WORKFLOWS)) {
      assert.equal(rawJob(tpl(f), PROFILE_GATE_JOB), profileGateJob([...ids], { slug: SLUG }), f);
      assert.equal(Object.keys(parse(tpl(f)).jobs)[0], PROFILE_GATE_JOB, f);
    }
  });

  test('every other job: needs the gate, PROFILE_ON_IF first, the fork guard of its trigger (the PR preview also refuses a fork PR); app-build picks its job by the profile output', () => {
    for (const f of PROFILE_TEMPLATES) {
      const { jobs } = parse(tpl(f));
      const work = Object.keys(jobs).filter((id) => id !== PROFILE_GATE_JOB);
      assert.deepEqual(work.sort(), Object.keys(EXPECTED_IF[f]).sort(), f);
      for (const id of work) {
        assert.equal(jobs[id].needs, PROFILE_GATE_JOB, `${f} › ${id}`);
        assert.equal(jobs[id].if, `\${{ ${EXPECTED_IF[f][id]} }}`, `${f} › ${id}`);
      }
    }
    assert.deepEqual(Object.values(APP_BUILD_JOBS).sort(), [...PROFILE_WORKFLOWS['app-build.yml']].sort(), 'every profile of the app-build gate has its job');
  });

  test('which job runs for which profile (gate decision + the job conditions)', () => {
    const runs = (profile) => {
      const config = parseProjectConfig({ ...starterConfig({ repo: 'acme/demo', deploy: 'pages' }), app: { profile } });
      const out = [];
      for (const [f, ids] of Object.entries(PROFILE_WORKFLOWS)) {
        const d = gateDecision(config, [...ids]);
        const outputs = { on: String(d.on), [PROFILE_GATE_PROFILE_OUTPUT]: d.profile };
        for (const [job, cond] of Object.entries(EXPECTED_IF[f])) {
          // only the profile terms decide here (the fork terms are true in the repository itself, fork-guard.test.mjs)
          const terms = cond.split(' && ').filter((t) => t.startsWith(`needs.${PROFILE_GATE_JOB}.outputs.`));
          if (terms.every((t) => { const [, k, v] = /^needs\.profile\.outputs\.(\w+) == '([^']*)'$/.exec(t); return outputs[k] === v; })) out.push(`${f.replace('.yml', '')}/${job}`);
        }
      }
      return out.sort();
    };
    assert.deepEqual(Object.fromEntries(CONFIG_PROFILE_IDS.map((id) => [id, runs(id)])), {
      'web-pwa': [],
      'web-auth': ['backend-keepalive/keepalive', 'backend-migrate/migrate'],
      expo: ['app-build/eas', 'app-preview/preview'],
      'android-kotlin': ['app-build/android'],
      'ios-swift': ['app-build/ios'],
    });
  });

  test('the gate task writes the profile output app-build reads (one name)', () => {
    let written;
    const code = main(['--for=expo'], { env: {}, load: () => parseProjectConfig({ ...starterConfig({ repo: 'acme/demo', deploy: 'pages' }), app: { profile: 'ios-swift' } }), out: () => {}, err: () => {}, output: (o) => { written = o; } });
    assert.equal(code, 0);
    assert.deepEqual(written, { on: 'false', [PROFILE_GATE_PROFILE_OUTPUT]: 'ios-swift' });
  });

  test('triggers: preview on a PR touching the app (never _target) + by hand; build by hand or a v* tag (never a branch push); migration by hand only; keepalive weekly + by hand', () => {
    for (const [f, want] of Object.entries(TRIGGERS)) {
      assert.deepEqual(triggersOf(tpl(f)), want, f);
      assert.doesNotMatch(tpl(f), /pull_request_target|workflow_run/, f);
    }
    const on = (f) => parse(tpl(f)).on;
    assert.deepEqual(on('app-preview.yml').pull_request, { paths: ['app.json', 'src/**'] });
    assert.deepEqual(on('app-build.yml').push, { tags: ['v*'] }, 'tags only: a push to a branch never builds');
    assert.equal(on('backend-keepalive.yml').schedule.length, 1);
  });

  test('least privilege and no secret: workflow `permissions: {}`, the gate reads contents only, the skeleton jobs have no permission (a real job only what REAL_JOBS lists), no environment, no secret, no token', () => {
    for (const f of PROFILE_TEMPLATES) {
      const wf = parse(tpl(f));
      assert.deepEqual(wf.permissions, {}, f);
      assert.deepEqual(wf.jobs[PROFILE_GATE_JOB].permissions, { contents: 'read' }, f);
      for (const [id, job] of Object.entries(wf.jobs)) {
        if (id !== PROFILE_GATE_JOB) assert.deepEqual(job.permissions, isReal(f, id) ? REAL_JOBS[f][id].permissions : {}, `${f} › ${id}`);
        assert.equal(job.environment, undefined, `${f} › ${id}: a skeleton has no environment (the real job adds it with required reviewers)`);
      }
      assert.doesNotMatch(tpl(f), /secrets\.|secrets:|GITHUB_TOKEN|github\.token|id-token/, f);
    }
  });

  test('skeleton = a green no-op on the light runner (no macOS minutes), short timeout, every run step names bash and holds no expression', () => {
    for (const f of PROFILE_TEMPLATES) {
      for (const [id, job] of Object.entries(parse(tpl(f)).jobs)) {
        if (isReal(f, id)) { assert.equal(job['runs-on'], REAL_JOBS[f][id].runsOn, `${f} › ${id}`); assert.ok(job['timeout-minutes'] <= REAL_JOBS[f][id].maxMinutes, `${f} › ${id}`); continue; }
        assert.equal(job['runs-on'], '__RUNS_ON_LIGHT__', `${f} › ${id}`);
        assert.ok(job['timeout-minutes'] <= 15, `${f} › ${id}: ubuntu-slim caps a job at 15 min`);
        if (id === PROFILE_GATE_JOB) continue;
        for (const step of job.steps) {
          assert.equal(step.shell, 'bash', `${f} › ${id}`);
          assert.match(step.run, /^echo "[^"$`]*"$/, `${f} › ${id}: a plain echo, no expression`);
          assert.equal(step.uses, undefined, `${f} › ${id}`);
        }
      }
    }
  });

  test('T14j: the job android builds the Gradle starter: every action pinned to a SHA, no secret / environment, checkout without credentials, the APK uploaded (a missing one is an error)', () => {
    const job = parse(tpl('app-build.yml')).jobs.android;
    const steps = job.steps;
    for (const st of steps.filter((x) => x.uses)) assert.match(st.uses, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/, `pinned: ${st.uses}`);
    assert.equal(steps[0].uses.split('@')[0], 'actions/checkout');
    assert.equal(steps[0].with['persist-credentials'], false);
    const runs = steps.filter((x) => x.run).map((x) => x.run);
    assert.ok(runs.some((r) => /^\.\/gradlew\b.*\bassembleDebug\b.*\btest\b/m.test(r)), 'the build runs ./gradlew assembleDebug test');
    assert.doesNotMatch(runs.join('\n'), /--licenses|sdkmanager|assembleRelease|bundleRelease|signingConfig|\$\{\{/, 'a person accepts licences; no release build, no expression in a script');
    for (const st of steps.filter((x) => x.run)) assert.equal(st.shell, 'bash');
    const upload = steps.find((x) => x.uses?.startsWith('actions/upload-artifact@') && x.with.name === 'apk-debug');
    assert.equal(upload.with['if-no-files-found'], 'error');
    assert.match(upload.with.path, /\.apk$/);
    assert.ok(steps.some((x) => x.uses?.startsWith('actions/upload-artifact@') && x.if === '${{ failure() }}'), 'test reports after a red run');
    assert.equal(job.env.ANDROID_PLATFORM, 'android-35');
  });

  test('T14i: the job ios runs on macOS only after the gate, by hand or a tag: SHA pins, no secret / environment / signing, checkout without credentials, swift test + xcodebuild without signing, results only after a red run', () => {
    const wf = parse(tpl('app-build.yml'));
    const job = wf.jobs.ios;
    assert.match(job['runs-on'], /^macos-\d+$/, 'a literal hosted macOS label');
    assert.equal(job.needs, PROFILE_GATE_JOB);
    assert.deepEqual(Object.keys(wf.on).sort(), ['push', 'workflow_dispatch'], 'macOS minutes never on a branch push');
    assert.deepEqual(wf.on.push, { tags: ['v*'] });
    const steps = job.steps;
    for (const st of steps.filter((x) => x.uses)) assert.match(st.uses, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/, `pinned: ${st.uses}`);
    assert.equal(steps[0].uses.split('@')[0], 'actions/checkout');
    assert.equal(steps[0].with['persist-credentials'], false);
    const runs = steps.filter((x) => x.run).map((x) => x.run).join('\n');
    assert.match(runs, /^swift test$/m);
    assert.match(runs, /xcodebuild test .*CODE_SIGNING_ALLOWED=NO/);
    assert.doesNotMatch(runs, /archive|exportArchive|altool|notarytool|security (create|import)|certificate|provisioning|\$\{\{|DEVELOPMENT_TEAM/i, 'no signing, no upload to a store, no expression in a script');
    for (const st of steps.filter((x) => x.run)) assert.equal(st.shell, 'bash');
    assert.ok(steps.some((x) => x.uses?.startsWith('actions/upload-artifact@') && x.if === '${{ failure() }}' && /xcresult$/.test(x.with.path)), 'results after a red run');
    assert.ok(job['timeout-minutes'] <= 20, 'a strict cap: macOS minutes cost money');
  });

  test('only the BEGINNER template (deploy adapter pages) renders them; an existing project with another deploy adapter gets no new file', () => {
    const rendered = (o) => {
      const plan = buildPlan(parseProjectConfig(starterConfig({ repo: 'acme/demo', ...o })), { vars: { tovarnaDir: '/srv/pin' }, ref: 'v1' });
      assert.deepEqual([plan.errors, plan.missing], [[], []], JSON.stringify(o));
      return plan.files.filter((x) => x.path.startsWith('.github/workflows/')).map((x) => x.path.replace('.github/workflows/', ''));
    };
    const beginner = rendered(BEGINNER);
    for (const f of PROFILE_TEMPLATES) assert.ok(beginner.includes(f), f);
    const none = rendered({ deploy: 'none' });
    for (const f of PROFILE_TEMPLATES) assert.ok(!none.includes(f), `deploy none: ${f}`);
  });
});
