# Security policy

## Reporting a vulnerability

Please do **not** open a public issue for a security problem. Use GitHub private vulnerability reporting: the **Security** tab of this repository → **Report a vulnerability**. If that is not available, contact the maintainers privately through the address on the GitHub profile of the owner (`FilHerCZ`).

Please include: what you found, how to reproduce it, which version (tag) it affects. Never include real secrets in the report; describe where they are instead. We aim to answer within 7 days and to fix confirmed problems in the next release. We will credit you in the release notes unless you prefer not to be named.

## Supported versions

Only the latest released version (the moving tag `vN` of the newest major) receives fixes.

## Install wizard backend

The wizard backend (`worker/`, a Cloudflare Worker) sees your GitHub login and id, the name of the repository you created from `tovarna-start` and your answers to the wizard (they go into the installation issue of that repository). The start code of your routine (routine address and token) only passes through: it is encrypted with the public key of your repository inside the one request and written as a repository secret, never logged, stored or sent back. It keeps one thing: your GitHub user token, encrypted, under a random session id, until the token expires (8 hours at most); your browser holds only a signed session id (sent as a Bearer header, no cookie). Its log holds event names and status codes only. You install the GitHub App on that one repository only; it asks for Actions (read), Contents (read), Issues, Secrets and Metadata of it and nothing else (no Administration: you create the repository yourself), and you can uninstall it at any time in GitHub Settings → Applications. Report a problem with it the same way as above and name "wizard backend" in the report.
