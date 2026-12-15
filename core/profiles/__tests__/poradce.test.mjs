// T14k (#325): the role "poradce" in the repository (fake client, no network).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ADVISOR_ASK_MARK, ADVISOR_DONE_MARK, ADVISOR_LABEL } from '#core/human/constants.mjs';
import { advisorState, runPoradce } from '../poradce.mjs';
import { fakeRepo } from './fake-repo.mjs';

const REPO = 'acme/demo';
const ACTORS = ['acme-owner'];
const BLOCK = (profile = 'web-auth', data = 'shared') => ['text before', '<!-- tovarna-profile v1 -->', '```json', JSON.stringify({ schema: 'tovarna-profile/1', profile, params: { audience: 'family', devices: ['ipad'], distribution: 'link', data, offline: 'no', visibility: 'public', has: { mac: false, appleDev: false, googlePlay: false }, budget: '0', native: [] }, appName: 'Nakupy', why: 'Shared list' }), '```'].join('\n');
const issue = (o = {}) => ({ number: 9, state: 'open', labels: [{ name: ADVISOR_LABEL }], user: { login: 'acme-owner' }, body: '', ...o });
const c = (login, body) => ({ user: { login }, body });

describe('advisorState', () => {
  test('skips: no label, a pull request, closed, a stranger', () => {
    assert.equal(advisorState(issue({ labels: [] }), [], ACTORS).reason, 'label');
    assert.equal(advisorState(issue({ pull_request: {} }), [], ACTORS).reason, 'pull');
    assert.equal(advisorState(issue({ state: 'closed' }), [], ACTORS).reason, 'closed');
    assert.equal(advisorState(issue({ user: { login: 'stranger' } }), [], ACTORS).reason, 'author');
  });
  test('a block from a stranger never counts, a trusted one does', () => {
    assert.equal(advisorState(issue(), [c('stranger', BLOCK())], ACTORS).state, 'empty');
    assert.equal(advisorState(issue(), [c('acme-owner', BLOCK())], ACTORS).state, 'run');
  });
  test('the done and ask marks count only from a trusted author', () => {
    assert.equal(advisorState(issue({ body: BLOCK() }), [c('acme-owner', `${ADVISOR_DONE_MARK}\nx`)], ACTORS).state, 'done');
    assert.equal(advisorState(issue({ body: BLOCK() }), [c('stranger', `${ADVISOR_DONE_MARK}\nx`)], ACTORS).state, 'run');
    assert.equal(advisorState(issue({ body: BLOCK() }), [c('acme-owner', `${ADVISOR_ASK_MARK}\nx`)], ACTORS).state, 'wait');
    assert.equal(advisorState(issue({ body: BLOCK() }), [c('acme-owner', `${ADVISOR_ASK_MARK}\nx`), c('acme-owner', 'newer')], ACTORS).state, 'run');
  });
});

/** The role over a fake client that also serves the issue. */
function world({ issueObj = issue(), comments = [], ...rest } = {}) {
  const gh = fakeRepo(rest);
  const base = gh.call;
  gh.posted = [];
  gh.call = async (m, p, b) => {
    if (m === 'GET' && p === '/issues/9') return issueObj;
    if (m === 'POST' && p === '/issues/9/comments') { gh.posted.push(b.body); return {}; }
    return base(m, p, b);
  };
  gh.paginate = async () => comments;
  return gh;
}

describe('runPoradce', () => {
  test('a valid block opens a draft PR that changes only the profile and says so on the issue', async () => {
    const gh = world({ comments: [c('acme-owner', BLOCK())] });
    const r = await runPoradce(gh, { repo: REPO, issueNumber: 9, actors: ACTORS, lang: 'cs' });
    assert.equal(r.status, 'created');
    assert.equal(gh.state.pr.draft, true);
    assert.match(gh.state.pr.body, /Refs #9/);
    assert.deepEqual(JSON.parse(Buffer.from(gh.state.put.content, 'base64').toString('utf8')).app, { profile: 'web-auth' });
    assert.equal(gh.posted.length, 1);
    assert.ok(gh.posted[0].startsWith(ADVISOR_DONE_MARK));
  });
  test('the AI claims a harder profile than its answers: the simpler one wins (D3)', async () => {
    const gh = world({ comments: [c('acme-owner', BLOCK('expo', 'none'))] });
    const r = await runPoradce(gh, { repo: REPO, issueNumber: 9, actors: ACTORS, lang: 'en' });
    assert.equal(r.status, 'same', 'answers lead to web-pwa which the project already has');
  });
  test('a bad block asks once with fixed sentences and writes nothing', async () => {
    const gh = world({ comments: [c('acme-owner', '<!-- tovarna-profile v1 -->\n```json\n{"schema":"tovarna-profile/1","evil":"$(rm -rf /)"}\n```')] });
    const r = await runPoradce(gh, { repo: REPO, issueNumber: 9, actors: ACTORS, lang: 'en' });
    assert.equal(r.status, 'ask');
    assert.equal(gh.state.put, null);
    assert.ok(gh.posted[0].startsWith(ADVISOR_ASK_MARK));
    assert.ok(!gh.posted[0].includes('rm -rf'));
    const again = world({ comments: [c('acme-owner', BLOCK()), c('acme-owner', gh.posted[0])] });
    assert.equal((await runPoradce(again, { repo: REPO, issueNumber: 9, actors: ACTORS, lang: 'en' })).status, 'wait');
    assert.equal(again.posted.length, 0, 'does not ask twice');
  });
  test('done and a stranger issue do nothing', async () => {
    const done = world({ comments: [c('acme-owner', `${ADVISOR_DONE_MARK}\nok`)] });
    assert.equal((await runPoradce(done, { repo: REPO, issueNumber: 9, actors: ACTORS, lang: 'en' })).status, 'done');
    const stranger = world({ issueObj: issue({ user: { login: 'x' }, body: BLOCK() }) });
    assert.equal((await runPoradce(stranger, { repo: REPO, issueNumber: 9, actors: ACTORS, lang: 'en' })).status, 'skip');
    assert.equal(stranger.state.put, null);
  });
});
