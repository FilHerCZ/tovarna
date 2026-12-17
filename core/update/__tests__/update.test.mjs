// T12c (#267): the pure parts of the self-update - versions / pins, the changelog section, the plan of the ONE issue, the optional PR.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyPins, compareTags, parseTag, pinsOf, rewritePins } from '../version.mjs';
import { userSection } from '../changelog.mjs';
import { markerVersion, planUpdate, updateIssue } from '../plan.mjs';
import { openUpdatePr } from '../pr.mjs';
import { MAX_SECTION_CHARS, UPSTREAM_REPO as UP } from '../constants.mjs';
import { missingKeys, resetMissing } from '../../i18n/index.mjs';

const wf = (ref, more = '') => `jobs:\n  a:\n    uses: ${UP}/.github/workflows/tovarna-help.yml@${ref}\n${more}`;

describe('versions and pins', () => {
  test('exact tags only; newer / same / older compare as numbers (v0.10.0 > v0.9.0)', () => {
    assert.deepEqual(parseTag('v1.2.3'), [1, 2, 3]);
    for (const bad of ['v1', 'v1.2', '1.2.3', 'v1.2.3-rc1', 'main', '', null]) assert.equal(parseTag(bad), null, String(bad));
    assert.equal(compareTags('v0.9.0', 'v0.10.0'), -1);
    assert.equal(compareTags('v1.0.0', 'v1.0.0'), 0);
    assert.equal(compareTags('v2.0.0', 'v1.9.9'), 1);
    assert.equal(compareTags('v1', 'v1.0.0'), null);
  });
  test('newer release: the outdated files, the oldest pin is "current"; one file with two pins counts both', () => {
    const r = classifyPins([{ name: 'a.yml', text: wf('v0.1.0', wf('v0.1.0')) }, { name: 'b.yml', text: wf('v0.2.0') }, { name: 'c.yml', text: wf('v0.3.0') }], 'v0.3.0');
    assert.equal(r.status, 'outdated');
    assert.equal(r.current, 'v0.1.0');
    assert.deepEqual(r.outdated, [{ file: 'a.yml', old: 'v0.1.0', count: 2 }, { file: 'b.yml', old: 'v0.2.0', count: 1 }]);
  });
  test('the same version and an OLDER release (the project is ahead) = current, nothing to do', () => {
    assert.equal(classifyPins([{ name: 'a.yml', text: wf('v0.3.0') }], 'v0.3.0').status, 'current');
    assert.equal(classifyPins([{ name: 'a.yml', text: wf('v0.4.0') }], 'v0.3.0').status, 'current');
  });
  test('a moving tag, a SHA and files without any pin are left alone (status none)', () => {
    const sha = 'a'.repeat(40);
    assert.equal(classifyPins([{ name: 'a.yml', text: wf('v0') }, { name: 'b.yml', text: wf(sha) }, { name: 'c.yml', text: 'name: x\n' }], 'v1.0.0').status, 'none');
    assert.equal(rewritePins(wf('v0'), 'v1.0.0'), wf('v0'));
    assert.equal(rewritePins(wf(sha), 'v1.0.0'), wf(sha));
  });
  test('only lines `uses: <owner>/tovarna/...@ref` count; another repository or a comment does not', () => {
    const text = `# uses: ${UP}/x@v0.1.0\n  uses: other/tovarna/x@v0.1.0\n  uses: ${UP}/actions/setup@v0\n  uses: ${UP}/.github/workflows/a.yml@v0.1.0 # pin\n`;
    assert.deepEqual(pinsOf(text), ['v0', 'v0.1.0']);
    assert.equal(rewritePins(text, 'v0.2.0'), text.replace('a.yml@v0.1.0', 'a.yml@v0.2.0'));
  });
});

describe('user section of the release', () => {
  const body = '## Co je nového\ndev stuff\n\n## Pro uživatele\nTovárna umí **víc**.\n\n- jedno\n- druhé\n\n## Technicky\nnope\n';
  test('only the section, up to the next heading of the same level; the English heading works too; no section = empty', () => {
    assert.equal(userSection(body), 'Továrna umí **víc**.\n\n- jedno\n- druhé');
    assert.equal(userSection('### For users\nHello\n#### detail\nmore\n### Other\nx'), 'Hello\n#### detail\nmore');
    assert.equal(userSection('## Technicky\nx'), '');
    assert.equal(userSection(null), '');
  });
  test('release text is data: HTML and comments inert, @mentions broken, an unclosed fence closed, a long text cut', () => {
    const s = userSection('## Pro uživatele\n<script>x</script> <!-- hidden --> ping @someone and mail a@b.cz\n```\nunclosed');
    assert.ok(!s.includes('<script>') && !s.includes('hidden'));
    assert.ok(s.includes('@\u200bsomeone') && s.includes('a@b.cz'));
    assert.equal((s.match(/```/g) ?? []).length % 2, 0);
    const long = userSection(`## Pro uživatele\n${'řádek textu\n'.repeat(1000)}`);
    assert.ok(long.length <= MAX_SECTION_CHARS + 5 && long.endsWith('…'));
  });
});

describe('plan of the one issue', () => {
  const release = { tag: 'v0.3.0', url: `https://github.com/${UP}/releases/tag/v0.3.0`, body: '## Pro uživatele\nNovinky.\n' };
  const outdated = [{ file: 'help.yml', old: 'v0.1.0', count: 2 }, { file: 'x y.yml', old: 'v0.1.0', count: 1 }];
  const issue = updateIssue({ repo: 'acme/demo', branch: 'main', release, current: 'v0.1.0', outdated, lang: 'cs' });
  test('the issue: marker with the version, changelog, a link per file (a strange file name gets no link), the exact steps, the optional token hint', () => {
    assert.equal(markerVersion(issue.body), 'v0.3.0');
    assert.match(issue.title, /v0\.3\.0/);
    assert.ok(issue.body.includes('Novinky.'));
    assert.ok(issue.body.includes('(https://github.com/acme/demo/edit/main/.github/workflows/help.yml)'));
    assert.ok(!issue.body.includes('x y.yml'));
    assert.match(issue.body, /Commit changes/);
    assert.match(issue.body, /TOVARNA_UPDATE_TOKEN/);
    assert.match(issue.body, /tovarna sync --ref v0\.3\.0/);
  });
  test('a release without the section says so and links the release; English texts exist', () => {
    const i = updateIssue({ repo: 'acme/demo', branch: 'main', release: { ...release, body: 'x' }, current: 'v0.1.0', outdated, lang: 'cs' });
    assert.match(i.body, /chybí.*\[stránce vydání\]\(https:\/\/github\.com\/[^)]+\/tovarna\/releases\/tag\/v0\.3\.0\)/);
    assert.match(updateIssue({ repo: 'acme/demo', branch: 'main', release, current: 'v0.1.0', outdated, lang: 'en' }).title, /^New tovarna version/);
    resetMissing();
    updateIssue({ repo: 'acme/demo', branch: 'main', release, current: 'v0.1.0', outdated, lang: 'en', fallbackWhy: 'x' });
    assert.deepEqual(missingKeys(), []);
  });
  test('no issue yet -> create; the same issue open and unchanged -> nothing (never a second one); changed -> update the SAME issue', () => {
    const base = { status: 'outdated', issue, latest: 'v0.3.0', current: 'v0.1.0', lang: 'cs' };
    assert.equal(planUpdate({ ...base, issues: [] }).action, 'create');
    const open = { number: 4, state: 'open', title: issue.title, body: issue.body };
    assert.equal(planUpdate({ ...base, issues: [open] }).action, 'none');
    assert.deepEqual(planUpdate({ ...base, issues: [{ ...open, body: 'old' }] }), { action: 'update', number: 4, ...issue });
  });
  test('closed by the person for THIS version = not asked again; a newer release opens a new one; up to date closes the open one', () => {
    const base = { status: 'outdated', issue, latest: 'v0.3.0', current: 'v0.1.0', lang: 'cs' };
    assert.equal(planUpdate({ ...base, issues: [{ number: 4, state: 'closed', title: 't', body: issue.body }] }).action, 'none');
    assert.equal(planUpdate({ ...base, issues: [{ number: 4, state: 'closed', title: 't', body: issue.body.replace('v0.3.0', 'v0.2.0') }] }).action, 'create');
    const open = { number: 4, state: 'open', title: 't', body: issue.body };
    assert.equal(planUpdate({ issues: [open], status: 'current', latest: 'v0.3.0', lang: 'cs' }).action, 'close');
    assert.equal(planUpdate({ issues: [], status: 'current', latest: 'v0.3.0', lang: 'cs' }).action, 'none');
    assert.equal(planUpdate({ issues: [], status: 'none', latest: 'v0.3.0', lang: 'cs' }).action, 'none');
  });
});

describe('optional pull request (token that may change workflows)', () => {
  const release = { tag: 'v0.3.0', url: '', body: '## Pro uživatele\nNovinky.' };
  function fakeGh({ existing = [], branchExists = false } = {}) {
    const calls = [];
    const call = async (method, path, body) => {
      calls.push({ method, path, body });
      if (method === 'GET' && path.includes('/pulls?')) return existing;
      if (method === 'GET' && path.includes('/git/ref/heads/main')) return { object: { sha: 'abc' } };
      if (method === 'POST' && path.endsWith('/git/refs')) { if (branchExists) { const e = new Error('exists'); e.status = 422; throw e; } return {}; }
      if (method === 'GET' && path.includes('/contents/')) return { sha: 'blob1' };
      if (method === 'PUT') return {};
      if (method === 'POST' && path.endsWith('/pulls')) return { number: 9 };
      throw new Error(`unexpected ${method} ${path}`);
    };
    return { call, calls };
  }
  test('branch from the default branch, one commit per file with ONLY the pins changed, a PR with the changelog; nothing is merged', async () => {
    const gh = fakeGh();
    const r = await openUpdatePr({ gh, repo: 'acme/demo', base: 'main', files: [{ name: 'help.yml', text: wf('v0.1.0', '# keep\n') }], release, lang: 'cs' });
    assert.deepEqual(r, { action: 'created', number: 9 });
    const put = gh.calls.find((c) => c.method === 'PUT');
    assert.equal(put.body.branch, 'tovarna/update-v0.3.0');
    assert.equal(put.body.sha, 'blob1');
    assert.equal(Buffer.from(put.body.content, 'base64').toString(), wf('v0.3.0', '# keep\n'));
    assert.ok(gh.calls.find((c) => c.path.endsWith('/pulls') && c.method === 'POST').body.body.includes('Novinky.'));
    assert.ok(!gh.calls.some((c) => /merge/.test(c.path)));
  });
  test('an open PR of that version = no second one; a branch left from an earlier try is reused', async () => {
    const a = fakeGh({ existing: [{ number: 3 }] });
    assert.deepEqual(await openUpdatePr({ gh: a, repo: 'acme/demo', base: 'main', files: [], release, lang: 'cs' }), { action: 'exists', number: 3 });
    assert.equal(a.calls.filter((c) => c.method !== 'GET').length, 0);
    const b = fakeGh({ branchExists: true });
    assert.equal((await openUpdatePr({ gh: b, repo: 'acme/demo', base: 'main', files: [{ name: 'a.yml', text: wf('v0.1.0') }], release, lang: 'cs' })).action, 'created');
  });
});
