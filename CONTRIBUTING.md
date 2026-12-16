# Contributing

Issues are welcome: bug reports, ideas, questions. Please write what you expected and what happened; never paste secrets or tokens.

Tovarna is developed by tovarna itself: work is an issue with a `prompt-meta` header, an agent session turns it into a draft pull request, a human reviews and merges. Because of that, large outside pull requests are usually answered with an issue first; small fixes (typos, docs, a clear bug with a test) are fine.

Rules for code: Node.js 22, ESM (`.mjs`), tests with `node --test` (`npm ci && npm test` must be green), max 350 lines per file, code and comments in English. Security problems: see [SECURITY.md](SECURITY.md), not a public issue.

The license is [FSL-1.1-MIT](LICENSE); by contributing you agree that your contribution is licensed under it.
