# templates

Project-side templates of tovarna: `routines/` (8 agent routines), `rules/` (Claude Code rules), `hooks/session-start.sh`, `settings.json`.
Workflow callers live in `templates/workflows/` (own README, `__PLACEHOLDER__` syntax).

Here the syntax is `{{name}}` / `{{a.b}}`, rendered by `core/templates/render.mjs`:

- unknown variable, non-scalar value or an unterminated `{{` = error (never a silent empty value); an empty string is a valid value,
- one pass: a value is never rendered again,
- values come from `core/templates/context.mjs` (`tovarna.config.json`, the release-train / pr-repair data, the project's own `tovarna.templates.json` for what the config does not hold).

The full variable list with sources and defaults, and the upstream → template map: `docs/sablony.md`.
Commands in the templates run from the pinned checkout (`{{tovarnaDir}}`), never from the PR; steps that tovarna does not have yet are marked `→ #54` (Dispatcher); `{{tovarnaBin}}` (= `node {{tovarnaDir}}/bin/tovarna.mjs`) runs the CLI subcommands `chat-ok`, `approval require` and `touches-scope`.
`rules/deploy-firebase.md` is installed only with the `firebase` deploy adapter; `workflows/codex-session.yml` only with `adapters.sessions: codex`.

## Installing into a project (`bin/tovarna.mjs`, #13)

`tovarna init --repo owner/name [--dir P] [--adapter-deploy firebase|none] [--agent claude|agents-md|both] [--owner login] [--tovarna-dir P] [--ref R] [--dry-run]`
writes `tovarna.config.json` (from `tovarna.config.example.json`), `tovarna.templates.json` (`tovarnaDir`), then renders:

| template | project file |
|---|---|
| `routines/*.md`, `rules/*.md` (`deploy-firebase.md` only with the adapter), `hooks/session-start.sh`, `settings.json` | `.claude/routines/`, `.claude/rules/`, `.claude/hooks/`, `.claude/settings.json` |
| `workflows/*.yml` (`__PLACEHOLDER__`, filled from the config; `security-probe`, `fingerprints-check`, `deploy-functions` only with the adapter) | `.github/workflows/` (the five files whose names the release train waits for carry the `names.*` of the train: default `tovarna-<file>`) |
| `agent: agents-md` or `both`: all rules and routines in one file (front matter removed, rules first) | `AGENTS.md` (with `agents-md` instead of the `.claude/**` files; `hooks` and `settings.json` are Claude Code only) |
| manifest with a fingerprint of every written file | `.tovarna/manifest.json` |

`tovarna init --chat [--chat-language <language>]` also writes the provider-independent Chat layer to `.tovarna/chat/` (instructions rendered from `templates/<lang>/chat/`, `cs` or `en` by `project.language`, playbooks copied from `docs/chat/`; not tracked by `sync`); see `docs/chat/README.md`.

`init` never overwrites: one existing target = conflict, exit 1, nothing written. `tovarna sync [--dir P] [--check] [--ref R]` renders again: files the user did not
change (fingerprint) are updated, changed ones are only reported with a diff (exit 1); `--check` writes nothing (exit 1 on drift or conflict). The pin
`uses: …/tovarna-*.yml@<ref>` is `v<version of package.json>`; `--ref` (tag or full SHA) overrides it. Exit codes: 0 ok, 1 conflict / drift, 2 bad input.

`tovarna doctor [--dir P] [--online] [--json]` only reads (the project; with `--online` also GitHub by GET) and reports: an error exits 1, a warning exits 0. Checks and their sources: `docs/rozhodnuti/T2i2-doctor.md`.
