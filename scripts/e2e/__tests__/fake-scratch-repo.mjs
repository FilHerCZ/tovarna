// A fake GitHub for the live test (T22a, #420): the REST routes the test uses, in memory, with a clock the tests move. No network. Records every request (method, path, body, headers).
export const FAKE_TOKEN = 'FAKE-E2E-TOKEN-value-1234567890';

/**
 * `firstPush` (T28a): what the repository shows right after the first push: `{ runs: [{ name, status, conclusion }], issues: [{ title, pull_request? }] }` (default: nothing = quiet).
 * @param {{ jobs?: (profile: string, workflow: string) => Record<string, string>, repoEmpty?: boolean, dispatch404?: number, leakTokenInErrors?: boolean }} o
 *   `jobs` -> job id -> conclusion (`success`, `failure`, `skipped`, `running` = never finishes). Default: every expected job succeeds.
 */
export function fakeScratch({ jobs, repoEmpty = false, dispatch404 = 0, leakTokenInErrors = false, cancelFirstRuns = 0, firstPush = {} } = {}) {
  const st = { clock: Date.parse('2026-12-15T12:00:00Z'), requests: [], mainSha: repoEmpty ? null : 'c0', commit: 0, variables: {}, refs: { ...(repoEmpty ? {} : { 'refs/heads/main': 'c0' }) }, runs: [], dispatches: 0, deleted: [], commits: {}, issues: [] };
  const send = (status, data) => ({ ok: status >= 200 && status < 300, status, text: async () => (data === undefined ? '' : JSON.stringify(data)) });
  const defaultJobs = () => ({});
  const fetchImpl = async (url, init = {}) => {
    const path = url.replace('https://api.github.com', '');
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    st.requests.push({ method, path, url, body, headers: init.headers ?? {} });
    if (leakTokenInErrors && path.includes('/git/trees')) throw new Error(`socket hang up while sending ${init.headers.authorization}`);
    let m;
    if (method === 'GET' && (m = path.match(/\/git\/ref\/heads\/main$/))) return st.mainSha ? send(200, { object: { sha: st.mainSha } }) : send(404, { message: 'Not Found' });
    if (method === 'PUT' && path.includes('/contents/')) { st.mainSha = 'c0'; st.refs['refs/heads/main'] = 'c0'; return send(201, {}); }
    // T22c (#453): the start form issue opens the bootstrap run (event `issues`, on the commit the default branch had) and the bootstrap commits the project to the default branch (a new commit).
    if (method === 'POST' && /\/repos\/[^/]+\/[^/]+\/issues$/.test(path)) {
      const number = st.issues.length + 1;
      st.issues.push({ number, title: body.title, body: body.body, state: 'open' });
      if (String(body.title).startsWith('[tovarna:start]')) {
        const id = 100 + st.runs.length;
        st.runs.push({ id, workflow: 'tovarna-bootstrap.yml', event: 'issues', head_sha: st.mainSha, created_at: new Date(st.clock).toISOString(), html_url: `https://github.com/FilHerCZ/tovarna-e2e/actions/runs/${id}`, profile: st.variables.TOVARNA_PROFILE, cancelled: false });
        st.commit += 1; st.commits[`c${st.commit}`] = { committer: { date: new Date(st.clock).toISOString() } }; st.mainSha = `c${st.commit}`; st.refs['refs/heads/main'] = st.mainSha;
      }
      return send(201, { number });
    }
    if (method === 'PATCH' && (m = path.match(/\/issues\/(\d+)$/))) { Object.assign(st.issues.find((i) => i.number === Number(m[1])), body); return send(200, {}); }
    if (method === 'DELETE' && (m = path.match(/\/actions\/variables\/(\w+)$/))) { if (!(m[1] in st.variables)) return send(404, { message: 'Not Found' }); delete st.variables[m[1]]; return send(204); }
    if (method === 'POST' && path.endsWith('/git/blobs')) return send(201, { sha: `blob${st.requests.length}` });
    if (method === 'POST' && path.endsWith('/git/trees')) return send(201, { sha: `tree${st.requests.length}` });
    if (method === 'POST' && path.endsWith('/git/commits')) { st.commit += 1; const sha = `c${st.commit}`; st.commits[sha] = { committer: { date: new Date(st.clock).toISOString() } }; return send(201, { sha }); }
    if (method === 'POST' && path.endsWith('/git/refs')) { st.refs[body.ref] = body.sha; return send(201, {}); }
    if (method === 'PATCH' && path.endsWith('/git/refs/heads/main')) { st.mainSha = body.sha; st.refs['refs/heads/main'] = body.sha; return send(200, {}); }
    if (method === 'PATCH' && (m = path.match(/\/actions\/variables\/(\w+)$/))) { if (!(m[1] in st.variables)) { return send(404, { message: 'Not Found' }); } st.variables[m[1]] = body.value; return send(200, {}); }
    if (method === 'POST' && path.endsWith('/actions/variables')) { st.variables[body.name] = body.value; return send(201, {}); }
    if (method === 'POST' && (m = path.match(/\/actions\/workflows\/([^/]+)\/dispatches$/))) {
      if (st.dispatches < dispatch404) { st.dispatches += 1; return send(404, { message: 'Not Found' }); }
      st.runs.push({ id: 100 + st.runs.length, workflow: decodeURIComponent(m[1]), event: 'workflow_dispatch', head_sha: st.mainSha, created_at: new Date(st.clock).toISOString(), html_url: `https://github.com/FilHerCZ/tovarna-e2e/actions/runs/${100 + st.runs.length}`, profile: st.variables.TOVARNA_PROFILE, cancelled: st.runs.length < cancelFirstRuns });
      return send(204);
    }
    if (method === 'GET' && (m = path.match(/\/actions\/workflows\/([^/]+)\/runs\?/))) return send(200, { workflow_runs: st.runs.filter((r) => r.workflow === decodeURIComponent(m[1]) && r.event === (/[?&]event=([^&]+)/.exec(path)?.[1] ?? r.event)).map(({ id, head_sha, created_at, html_url }) => ({ id, head_sha, created_at, html_url })) });
    if (method === 'GET' && (m = path.match(/\/actions\/runs\/(\d+)\/jobs/))) {
      const run = st.runs.find((r) => r.id === Number(m[1]));
      if (run.cancelled) return send(200, { jobs: [] });
      const conclusions = (jobs ?? defaultJobs)(run.profile, run.workflow);
      return send(200, { jobs: Object.entries(conclusions).map(([name, c]) => ({ name, status: c === 'running' ? 'in_progress' : 'completed', conclusion: c === 'running' ? null : c, html_url: `${run.html_url}/job/${name}` })) });
    }
    if (method === 'GET' && (m = path.match(/\/actions\/runs\/(\d+)$/))) { const run = st.runs.find((r) => r.id === Number(m[1])); if (run.cancelled) return send(200, { status: 'completed', conclusion: 'cancelled' }); const c = (jobs ?? defaultJobs)(run.profile, run.workflow); return send(200, { status: Object.values(c).includes('running') ? 'in_progress' : 'completed' }); }
    if (method === 'GET' && /\/actions\/runs\?head_sha=/.test(path)) return send(200, { workflow_runs: (firstPush.runs ?? []).map((r, i) => ({ id: 900 + i, html_url: `https://github.com/FilHerCZ/tovarna-e2e/actions/runs/${900 + i}`, status: 'completed', ...r })) });
    if (method === 'GET' && /\/issues\?state=all/.test(path)) return send(200, (firstPush.issues ?? []).map((i, n) => ({ number: 500 + n, created_at: new Date(st.clock).toISOString(), html_url: `https://github.com/FilHerCZ/tovarna-e2e/issues/${500 + n}`, ...i })));
    if (method === 'GET' && path.includes('/git/matching-refs/heads/e2e/')) return send(200, Object.entries(st.refs).filter(([r]) => r.startsWith('refs/heads/e2e/')).map(([ref, sha]) => ({ ref, object: { sha } })));
    if (method === 'GET' && (m = path.match(/\/git\/commits\/(\w+)$/))) return send(200, st.commits[m[1]] ?? { committer: { date: '2026-01-01T00:00:00Z' } });
    if (method === 'DELETE' && (m = path.match(/\/git\/refs\/heads\/(.+)$/))) { delete st.refs[`refs/heads/${decodeURIComponent(m[1])}`]; st.deleted.push(decodeURIComponent(m[1])); return send(204); }
    return send(500, { message: `fake: no route ${method} ${path}` });
  };
  const sleep = async (ms) => { st.clock += ms; };
  return { st, fetchImpl, sleep, now: () => st.clock };
}

/** The jobs each profile owns, all with one conclusion (override single jobs by `over`). */
export function jobsAll(conclusion, over = {}) {
  const byWorkflow = { 'deploy-pages.yml': ['build'], 'app-build.yml': ['eas', 'flutter', 'android', 'ios', 'python'], 'app-preview.yml': ['preview', 'preview-flutter'] };
  return (profile, workflow) => {
    const own = { 'web-pwa': ['build'], 'web-auth': ['build'], expo: ['eas', 'preview'], flutter: ['flutter', 'preview-flutter'], 'android-kotlin': ['android'], 'ios-swift': ['ios'], 'python-data': ['python'] }[profile] ?? [];
    return Object.fromEntries((byWorkflow[workflow] ?? []).map((j) => [j, own.includes(j) ? (over[`${profile}/${j}`] ?? conclusion) : 'skipped']));
  };
}
