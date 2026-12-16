# Backend of the install wizard (T28d, T28h) — deployed by GitHub Actions, no terminal. Contract: `src/app.mjs`; a session never deploys or creates the GitHub App.
1. **Cloudflare** → My Profile → API Tokens → template "Edit Cloudflare Workers" → repo secret `CLOUDFLARE_API_TOKEN`; Account ID → repo variable `CLOUDFLARE_ACCOUNT_ID`.
2. **GitHub App** (Settings → Developer settings → New): exactly `github-app.json`, callback `<WORKER_ORIGIN>/api/callback`; generate a client secret and a private key.
3. **Repo variables:** `WIZARD_ORIGIN`, `WIZARD_URL`, `WORKER_ORIGIN`, `GH_APP_ID`, `GH_APP_CLIENT_ID`, `GH_APP_SLUG`. **Repo secrets:** `GH_APP_PRIVATE_KEY` (the PEM as GitHub gives it), `GH_APP_CLIENT_SECRET`.
4. **Actions → Deploy wizard Worker → Run workflow:** tests, deploy, secrets (SESSION_KEY made on first run), smoke test `/api/me` = 401. Summary says if to save `KV_NAMESPACE_ID`.
5. **Check live** (static reading cannot decide it): sign in on the wizard page (no `#code` left in the URL, `/api/me` shows your login), create the repo, install the app on that one repository, start a test project.
6. Rotate: new value into the repo secret → run again (`rotate_session_key` signs everyone out); write the date to `tovarna.secret-rotation.json`.
