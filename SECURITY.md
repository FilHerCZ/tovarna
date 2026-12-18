# Security policy

## Reporting a vulnerability

Please do **not** open a public issue for a security problem. Use GitHub private vulnerability reporting: the **Security** tab of this repository → **Report a vulnerability**. If that is not available, contact the maintainers privately through the address on the GitHub profile of the owner (`FilHerCZ`).

Please include: what you found, how to reproduce it, which version (tag) it affects. Never include real secrets in the report; describe where they are instead. We aim to answer within 7 days and to fix confirmed problems in the next release. We will credit you in the release notes unless you prefer not to be named.

## Supported versions

Only the latest released version (the moving tag `vN` of the newest major) receives fixes.

## Install wizard backend

The wizard backend (`worker/`, a Cloudflare Worker) sees your GitHub login and id, the name of the repository you created from `tovarna-start` and your answers to the wizard (they go into the installation issue of that repository). The start code of your routine (routine address and token) only passes through: it is encrypted with the public key of your repository inside the one request and written as a repository secret, never logged, stored or sent back. It keeps one thing: your GitHub user token, encrypted, under a random session id, for 8 hours at most. It revokes that token at GitHub as soon as the installation is complete or you sign out (`POST /api/logout`), and ends a session whose one-time sign-in code is presented twice; your browser holds only a signed session id (sent as a Bearer header, no cookie). Its log holds event names and status codes only. You install the GitHub App on that one repository only; it asks for Actions (read), Issues, Secrets and Metadata of it and nothing else (no Contents, no Administration: it cannot read your code, and you create the repository yourself), and you can uninstall it at any time in GitHub Settings → Applications. Report a problem with it the same way as above and name "wizard backend" in the report.

The wizard page and its backend should live on an origin of their own. On `https://<owner>.github.io` every GitHub Pages site of that owner is the same origin, so the backend's origin check would accept all of them; `deploy-worker` prints a warning for such a value of `WIZARD_ORIGIN`, and an own domain (`docs/domena.md`) removes the problem. Even then the session token never leaves the wizard page: the sign-in code comes back only to the fixed `WIZARD_URL`, and the dashboard (`ui/`) stores nothing but its language choice and sends no token or cookie.

## Secrets and tokens in your project

- Secret values are never put on a command line, in the repository or in the logs of the tools: `tovarna setup` passes them on stdin to `gh secret set`, and one shared redaction (`core/redact`) masks the known token shapes in the tools' output and in the public status issue.
- The result of an AI session is searched for the session's own key and scanned for secrets before the pull request is opened; a finding holds the result back.
- Tokens that may change workflows or undo a merge can be environment secrets of a protected environment (`update-environment`, `undo-environment`); `tovarna doctor` warns when such a token is a plain repository secret, and `tovarna doctor --online` warns about classic, long-lived or overly broad tokens.
- `tovarna.secret-rotation.json` lists the secrets with the date of the last rotation; write secrets are expected to be rotated at least every 90 days, and `tovarna doctor` warns when a date is missing, too old, or a secret a workflow reads is not listed.
- Third-party actions in the workflows are pinned to a full commit SHA. The workflows of tovarna itself are called through the moving tag `v0`; to stay on one version, pin the caller template to an exact release tag. Pinning the inner calls to a commit, protected release tags and immutable releases are planned, not in place yet.

## Without the wizard

You can skip the wizard backend and the GitHub App completely: `tovarna setup` (see `INSTALL.md`) runs on your machine with your own `gh` login, and nothing is sent to any service of ours. This path is described, not yet covered by a live test.
