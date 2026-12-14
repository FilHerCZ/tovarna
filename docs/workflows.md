# Workflows tovarny (reusable + akce + šablony)

Stav: T2g1 (issue #11), T2g2a (issue #79: kapitán), T2g2b (issue #83: schvalování), T2g3a (issue #80: dávka), T2g3b (issue #88: okno, hotfix, zdraví, souhrny), T2g4b0 (issue #108: CLI nasazení + napojení do `run-task`), T2g4b1 (issue #103: workflow nasazení funkcí), T2g4b2 (issue #104: workflow hostingu a jeho rollbacku). Architektura: **reusable workflows** (`on: workflow_call`) v `.github/workflows/tovarna-*.yml`, **composite actions** v `actions/`
(skripty přes `github.action_path`, data projektu z `GITHUB_WORKSPACE`) a **tenké volající šablony** v `templates/workflows/`, které `tovarna init` (#13)
zkopíruje do projektu. Logika žije jen v tovarně; projekt má trigger, hodnoty z `tovarna.config.json` a jména svých tajemství.

## Co je kde

| upstream workflow | reusable (job → název kontroly) | šablona volajícího | akce / úloha |
|---|---|---|---|
| `pr-tests.yml` | `tovarna-pr-tests.yml` (`pr-tests` → `PR testy`) | `pr-tests.yml` | `trusted-classify`, `run-task: local-checks` |
| `ci-pm-arm64.yml` | `tovarna-ci-manual.yml` (`build` → `Build + tests (manual)`) | `ci-manual.yml` (jen `workflow_dispatch`) | `run-task: local-checks` |
| `security-probe.yml` | `tovarna-security-probe.yml` (`probe` → `Endpoint probe`, `issue` → `Issue SEC-PROBE`) | `security-probe.yml` | `run-task: endpoint-probe` |
| `fingerprints-check.yml` | `tovarna-fingerprints-check.yml` (`verify` → `verify-records --compute`) | `fingerprints-check.yml` | `run-task: verify-records` |
| `prompt-label-sync.yml` | `tovarna-prompt-label-sync.yml` (`sync` → `Issue labels from Refs #N`, `sweep` → `Weekly clean-up of prompts and branches`) | `prompt-label-sync.yml` | `run-task: label-sync`, `run-task: repo-sweep` |
| `release-captain.yml` | `tovarna-captain.yml` (`deploy_busy` → `Is a window or workflows merge running?`, `guard` → `Window (time zone)`, `plan` → `Captain plan`, `after` → `Slots, merge and summary`) | `captain.yml` (`schedule` + `workflow_dispatch`) | `run-task: assume-ready-guard`, `window-guard`, `captain-plan` |
| `release-captain-after.yml` | `tovarna-captain-after.yml` (`slot1`–`slot8` → `PR no. 1 in order`, `PR no. 2 in order`, `PR no. 3 in order`, `PR no. 4 in order`, `PR no. 5 in order`, `PR no. 6 in order`, `PR no. 7 in order`, `PR no. 8 in order`, `workflows` → `PR changing workflows (gate + approval)`, `b_request` → `Request for approval (risk B)`, `batch` → `Batch gate (CAPTAIN_BATCH)`, `after_merge` → `After merge (default-branch checks)`, `report` → `Summary (notification)`) | – (volá jen kapitán) | `after-merge`, `captain-report` |
| `release-ship-one.yml` | `tovarna-ship-one.yml` (`route` → `Workflows path - who needs approval`, `verify` → `Review bound to SHA`, `prepare` → `Prepare PR`, `prepare_wf` → `Prepare PR (workflows identity)`, `gate` → `Gate check:full`, `finish` → `Merge`, `await_wf` → `Awaiting approval`) | – (volá jen `captain-after`) | `captain-workflows`, `captain-review`, `captain-prepare`, `gate-classify`, `gate-stamp`, `captain-finish`, `wf-veto-verify`, `captain-approval`, akce `gate-run` |
| `release-b-request.yml` | `tovarna-b-request.yml` (`request` → `Approval request (notification)`) | – (volá jen `captain-after`) | `captain-b-approval` |
| `release-batch.yml` | `tovarna-batch.yml` (`verify` → `Batch - review bound to SHA`, `prepare` → `Batch - prepare`, `push_wf` → `Batch - push (workflow from the default branch)`, `gate0`–`gate3` → `Gate - whole batch`, `Gate - probe 1`, `Gate - probe 2`, `Gate - probe 3`, `decide0`–`decide2` → `Decision after gate of the whole batch`, `Decision after probe 1`, `Decision after probe 2`, `finish` → `Batch - merge`, `report` → `Batch summary (notification)`) | – (volá jen `captain-after`, job `batch`) | `captain-review --batch`, `batch-prepare`, `batch-push-wf`, `batch-decide`, `batch-finish`, `batch-report` |
| `release-batch-gate.yml` | `tovarna-batch-gate.yml` (`gate` → `Batch gate check:full`) | – (volá jen `batch`, jobs `gate0`–`gate3`) | `trusted-classify`, akce `gate-run` |
| `release-ship-workflows.yml` | `tovarna-ship-workflows.yml` (`verify` → `Verify the approval`, `merge` → `Merge (identity with the workflows right)`, `gate_r1` → `Regate 1 - check:full over the head + the new default branch`, `merge_r1` → `Regate 1 - merge`, `gate_r2` → `Regate 2 - check:full over the head + the new default branch`, `merge_r2` → `Regate 2 - merge`, `close` → `Close the approval status`, `report` → `Result (notification)`) | `ship-workflows.yml` (`workflow_dispatch`) | `captain-approval`, `wf-veto-verify`, `captain-finish`, `gate-stamp`, `captain-report`, akce `gate-run` |
| `release-b-tap.yml` | `tovarna-b-tap.yml` (`tap` → `Verify and write the tap`, `captain` → `Start the captain after the approval`) | `b-tap.yml` (`workflow_dispatch`) | `captain-b-approval`, `tap-captain` |
| `review-record.yml` | `tovarna-review-record.yml` (`record` → `Record the reviewed SHA`) | `review-record.yml` (`pull_request_target` labeled) | `review-record` |
| `release-unblock-on-push.yml` | `tovarna-unblock-on-push.yml` (`unblock` → `Remove ship-blocked after a new push`, `ready` → `Remove ready-to-ship after a push that is not derived`) | `unblock-on-push.yml` (`pull_request_target` synchronize) | `unblock-on-push`, `ready-on-push` |
| `brake-train.yml` | `tovarna-brake-train.yml` (`brake` → `Brake issue`) | `brake-train.yml` (`workflow_dispatch`) | – (jen `gh api` tokenem běhu) |
| `release-window.yml` | `tovarna-window.yml` (`guard` → `Deploy window (time zone)`, `run` → `Start the deployment`) | `window.yml` (`schedule` + `workflow_dispatch`) | `run-task: window-guard`, `window-run` |
| `hotfix-deploy.yml` | `tovarna-hotfix.yml` (`hotfix` → `Hotfix (check -> dispatch)`) | `hotfix.yml` (`workflow_dispatch`, výchozí nanečisto) | `run-task: hotfix-check`, `hotfix-run` |
| `master-health.yml` | `tovarna-master-health.yml` (`decide` → `Was the tree already tested by the captain gate?`, `gate` → `Gate check:full (default branch)`, `report` → `Report of the default branch gate`) | `master-health.yml` (`push`, `workflow_dispatch`) | `run-task: master-health-skip`, `local-checks`, `semgrep-run`, `deps-audit`, `gate-classify`, `master-health-report` |
| `pr-health.yml` | `tovarna-pr-health.yml` (`health` → `Conflicts of PRs with the ready label`) | `pr-health.yml` (`workflow_run` kapitána, `push`, `schedule`, `workflow_dispatch`) | `run-task: pr-health` |
| `night-summary.yml` | `tovarna-night-summary.yml` (`summary` → `Morning summary of the night`) | `night-summary.yml` | `run-task: night-summary` |
| `day-summary.yml` | `tovarna-day-summary.yml` (`summary` → `Daily summary`) | `day-summary.yml` | `run-task: day-summary` |
| – (T6c, vlastní zobecnění) | `tovarna-dispatch-tick.yml` (`tick` → `Dispatcher tick`) | `dispatch-tick.yml` (`schedule` z `dispatch.actions.cron` + `workflow_dispatch` s `confirm_state`; jen s `dispatch.mode: actions`) | `run-task: dispatch-actions` (`prepare` / `tick` / `finish`), `docs/servery.md` |
| `canary.yml` | `tovarna-canary.yml` (`canary` → `Canary`) | `canary.yml` (`schedule` 2× denně + `workflow_dispatch`, ruční běh nanečisto) | `run-task: canary` |
| `branches-cleanup.yml` | `tovarna-branches-cleanup.yml` (`cleanup` → `Branches cleanup`) | `branches-cleanup.yml` (`schedule` z `workflows.branchesCleanup.cron` + `workflow_dispatch`, ruční běh nanečisto) | `run-task: branches-cleanup` |
| `nightly-flake-hunt.yml` | `tovarna-flake-hunt.yml` (`hunt` → `Hunt for flaky checks (3x check:full)`, `report` → `Report of the hunt`) | `flake-hunt.yml` | `run-task: flake-hunt` |
| `deploy-functions-*.yml` | `tovarna-deploy-functions.yml` (`rollback-gate` → `Rollback gate (switch and context)`, `deploy` → `Functions deploy`, `records` → `Fingerprints and tags (branch + PR)`, `smoke-http` → `HTTP smoke (control runner)`, `rollback` → `Rollback (traffic to the previous revisions)`, `after` → `Summary and hosting (control runner)`) | `deploy-functions.yml` (`workflow_dispatch`; **název souboru musí začínat `deploy-`** kvůli podmínce WIF) | `run-task: rollback-gate`, `project-command`, `check-functions-env`, `deploy-auth`, `check-secrets`, `plan`, `rules-drift`, `window-plan`, `smoke`, `ci-steps`, `check-live-env`, `rollback-run`, `prepare-dotenv`, `filter-debug-log`, `verify-records`, `records-merge`, `after-run`, akce `deploy-steps`, `deploy-record` |
| `deploy-<site>-*.yml` (hosting) | `tovarna-deploy-hosting.yml` (`deploy` → `Hosting deploy`, `smoke-web` → `Web smoke (control runner)`, `notify` → `Notification (hosting)`) | `deploy-hosting.yml` (`workflow_dispatch`; **název souboru musí začínat `deploy-`** kvůli podmínce WIF) | `run-task: hosting-config`, `rules-drift`, `filter-debug-log`, `web-smoke`, `hosting-notify` |
| `deploy-hosting-rollback.yml` | `tovarna-deploy-hosting-rollback.yml` (`guard` → `Branch, inputs and a running hosting deploy`, `plan` → `Plan (live version -> target, read only)`, `rollback` → `Rollback (one releases.create)`, `smoke` → `Smoke after the rollback (HTTP 200)`) | `deploy-hosting-rollback.yml` (`workflow_dispatch`, výchozí nanečisto; schválení = GitHub environment) | `run-task: hosting-rollback`, `web-smoke` |
| `deploy-new-fn.yml` | `tovarna-deploy-new-fn.yml` (`guard` → `Check of the branch, the inputs and the preconditions`, `approval` → `Approval of the environment`, `iam-preflight` → `Check of the permissions (testIamPermissions)`, `deploy` → `New function deploy`, `smoke-http` → `HTTP smoke of the new functions`, `records` → `Fingerprints and the build account (branch + PR)`, `notify` → `Summary of the new-function deploy (notification)`) | `deploy-new-fn.yml` (`workflow_dispatch`, výchozí nanečisto; **název souboru musí začínat `deploy-`** kvůli podmínce WIF; schválení = GitHub environment) | `run-task: new-fn-deploy`, `deploy-precheck`, `iam-preflight`, `scheduler-check`, `project-command`, `check-functions-env`, `plan`, `check-live-env`, `prepare-dotenv`, `record`, `smoke`, `records-merge`, `verify-records`, `admin-notify`, `filter-debug-log` |
| `release-newfn-request.yml` | `tovarna-newfn-request.yml` (`check` → `Are there new functions?`, `request` → `Request for the tap (notification)`) | `newfn-request.yml` (`workflow_dispatch`; kapitán ho zatím nevolá) | `run-task: newfn-request` |
| `release-newfn-tap.yml` | `tovarna-newfn-tap.yml` (`tap` → `Verify and write the tap of the new functions`, `run` → `Deploy the new functions (one run)`, `settle` → `Failure -> a new request (status error)`) | `newfn-tap.yml` (`workflow_dispatch`; název = `names.newFnTapWorkflow`) | `run-task: newfn-request`, `newfn-run`, `admin-notify` |
| `deploy-manual-gate.yml` (T4f) | `tovarna-deploy-manual-gate.yml` (`guard` → `Check of the branch, the PR number and the head`, `approve` → `Approval of the manual gate environment`, `gate` → `Gate check:full (manual gate)`, `stamp` → `Stamp brana/check-full (manual gate)`) | `deploy-manual-gate.yml` (`workflow_dispatch`; schválení = GitHub environment) | `run-task: gate-classify`, `gate-stamp` |
| `deploy-prod-read.yml` (T4f) | `tovarna-deploy-prod-read.yml` (`read` → `Plan --live and the scheduler (read only)`) | `deploy-prod-read.yml` (`workflow_dispatch`; jen čtení) | `run-task: iam-preflight`, `plan`, `scheduler-check`, `check-live-env` |
| `deploy-admin-pm-fn.yml` (T4f) | `tovarna-deploy-admin-fn.yml` (`guard` → `Admin deploy: branch and inputs`, `approval` → `Approval of the admin deploy environment`, `iam-preflight` → `Admin deploy: permissions check (testIamPermissions)`, `deploy` → `Admin function deploy`, `smoke-http` → `HTTP smoke of the admin deploy`, `records` → `Fingerprints and tags (admin deploy)`, `notify` → `Summary of the admin deploy (notification)`) | `deploy-admin-fn.yml` (`workflow_dispatch`, výchozí nanečisto; název souboru začíná `deploy-`; schválení = GitHub environment) | `run-task: admin-deploy`, `probe-dispatch`, `deploy-precheck`, `iam-preflight`, `plan`, `check-live-env`, `scheduler-check`, `record`, `smoke`, `records-merge`, `admin-notify` |
| `deploy-rules.yml` | `tovarna-deploy-rules.yml` (`guard` → `Rules: branch and inputs`, `test` → `Rules: tests (emulator)`, `diff` → `Rules: live vs default branch (reader)`, `approval` → `Rules: approval of the environment`, `deploy` → `Rules: deploy (rules deployer)`, `notify` → `Rules: summary (notification)`) | `deploy-rules.yml` (`workflow_dispatch`, dry run výchozí) | `run-task: rules-drift`, `rules-config`, `filter-debug-log`, `rules-notify` |
| `rules-tests.yml` | `tovarna-rules-tests.yml` (`rules-tests` → `Rules tests (emulator, PR)`) | `rules-tests.yml` (`pull_request`, `push` výchozí větve, `workflow_dispatch`; jen na cestách pravidel) | — (příkaz testů je vstup `commands.rulesTest`) |

Názvy v tabulce (v zpětných apostrofech) hlídá test: jsou jedinečné a nikdy se nerovnají razítku brány `brana/check-full`.
**Jméno kontroly na GitHubu je `<id jobu volajícího> / <název jobu reusable>`** (např. `pr-tests / PR testy`). Chce-li projekt kontrolu v `requiredChecks`
(`files.ruleset`), zapíše ji v tomto složeném tvaru; strážná kontrola `requiredChecksProblems` čte jen workflow projektu, takže ji u volajícího nenajde,
dokud projekt neuvede název jobu přímo (řeší #13 `doctor`).

## Kapitán (T2g2a)

Řetěz `captain.yml` (šablona projektu) → `tovarna-captain.yml` → `tovarna-captain-after.yml` → `tovarna-ship-one.yml` / `tovarna-b-request.yml`.
- **Vnoření:** projekt → captain → after → ship-one = 4 úrovně (limit GitHubu 10), v jednom běhu nejvýš 10 volání reusable workflow z `after` (limit 50). Vnořená volání jsou plně kvalifikovaná
  `FilHerCZ/tovarna/.github/workflows/tovarna-*.yml@v0` (`./` by ukázalo do repa volajícího) a mají **stejný ref jako akce** (`@v0`); platí totéž upozornění na pin jako výše.
- **Spouštěče, `run-name`, `concurrency`** (skupina `release-train`) patří šabloně; skupina v reusable i ve volajícím by běh zablokovala. Každý job reusable má výslovné události (`schedule` / `workflow_dispatch` volajícího) a pojistku repa.
- **Přepínače nanečisto jsou fail closed:** ostře jen pro `schedule` nebo `dry-run == 'false'`; `assume-ready` jen s nanečisto (`assume-ready-guard`).
- **Tajemství:** šablona předává **jménem** (`NOTIFY_BOT_TOKEN`, `NOTIFY_CHAT_ID`, `EVENT_HMAC`, `APPROVAL_HMAC_KEY`, `WORKFLOWS_TOKEN`, `DOCS_VERIFY_TOKEN`, vše `required: false`); uvnitř řetězu zůstává `secrets: inherit`
  jen tam, kde ho má upstream (POUCENI #1134). Klíč HMAC čtou jen `verify`, `await_wf` a `request`, token workflows jen `prepare_wf`; brána žádné tajemství nevidí.
  ⚠️ **Token workflows a klíč HMAC NIKDY jako repo/org secrets** (review PR #86): repo secret přečte i workflow `on: push` z jakékoli větve (session s právem na workflow PR) → token sloučí jakékoli workflow PR, klíčem jde podvrhnout klepnutí. Ukládají se **jen jako environment secrets** environmentu `names.environment` (pravidlo nasazení: jen výchozí větev) **přesně pod jmény `WORKFLOWS_TOKEN` a `APPROVAL_HMAC_KEY`** — GitHub v jobu reusable, který deklaruje `environment:`, použije environment secret stejného jména před hodnotou předanou volajícím (předaná hodnota je pak prázdná, nevadí). Ověřit na zkušebním repu před zapnutím; `tovarna doctor` (#13) musí odmítnout repo/org secret těchto jmen a environment bez omezení na výchozí větev.
- **Environmenty:** `names.environment` (token workflows + klíč HMAC: `verify`, `prepare_wf`, `await_wf`, `request`) a `names.notifyEnvironment` (výchozí `factory-secrets`: `guard`, `report`) přicházejí jako vstupy.
  Joby s environmentem, které čtou tajemství (`verify`, `prepare_wf`, `await_wf`, `request`), běží na GitHub-hosted runneru (literál `ubuntu-slim` / `ubuntu-24.04` jako upstream); `guard` a `report` mají environment notifikací,
  ale jdou na `inputs.runs-on` (= runner projektu, stejně jako upstream).
- **Brána:** kód z PR běží jen v jobu `gate` (`contents: read`, bez tokenu a tajemství). Akce `actions/gate-run` si před jakýmkoli krokem s kódem PR zkopíruje skripty tovarny z připnuté verze akce **a z `origin/<defaultBranch>`
  vybalí důvěryhodná data projektu** (`trusted-project`: `tovarna.config.json` a `files.*`, tedy i seznam kontrol `files.localChecks`) do `$TRUSTED/project`. Otisk (kopie skriptů + data projektu + hash binárky Node) se ověří po
  `install-command` a `prepare-command` (neshoda = exit 5). Verdikt je exit kód `local-checks --full --gate --root <checkout PR>` z kopie: **seznam kontrol je z výchozí větve, kód PR běží jen jako jednotlivé kontroly z tohoto seznamu**
  uvnitř `--root`; v režimu `--gate` se razítka nečtou ani nezapisují a podproces nedostane soubory příkazů Actions ani URL runtime služeb (`core/checks/lib/gate-mode.mjs`, 1:1 z upstreamu). `--gate` s důvěryhodným kořenem
  rovným `--root` končí exit 2. `--run-as=<uživatel>` (každá kontrola pod jiným uid přes `sudo -n -u`) je od T4d (`core/checks/lib/run-as.mjs`, `core/gate/sandbox.mjs`, `docs/rozhodnuti/T4d-bezpecnost-brany.md`).
  - **Self-hosted runner:** vyžaduje root-vlastněný Node (`gate-node`), jinak chyba (fail closed).
  - ⚠️ **GitHub-hosted runner (výchozí) – verdikt brány NENÍ důvěryhodný.** Node leží v adresáři zapisovatelném uživatelem runneru a ten má `sudo`: kód PR (testy ze seznamu) je fakticky root a může ovládnout rodičovský proces
    i kopii. Obrana jen tam, kde je levná: `prepare-command` na hosted runneru = chyba (exit 1), otisk kryje i binárku Node. **Ostrý vlak (`RELEASE_TRAIN_ENABLED`) proto vyžaduje self-hosted bránu s `gate-node`**
    (ideálně navíc jiný uid, upstream `--run-as`). Kontrolu patří `tovarna doctor` (#13); rozhodnutí o výchozím stavu je na Filipovi (`docs/rozhodnuti/T2g2a-workflows-kapitan.md`).
- **Mimo tento krok:** dávka (`CAPTAIN_BATCH`) je od T2g3a (níže), `newfn_request` → T2g4; `release-ship-workflows`, b-tap, review-record, unblock a brake jsou v T2g2b (níž).

## Schvalování (T2g2b)

Pět workflowů cesty schvalování, každý jako reusable `tovarna-*.yml` + tenká šablona projektu (spouštěč, `run-name`, `concurrency` patří šabloně; v reusable žádné není). ID jobů i `permissions` po jobech jsou jako upstream (test `ship.test.mjs` porovnává s klonem PM (`npm run parity:tests`)).
- **`ship-workflows`** (`workflow_dispatch` z výchozí větve; spouští ho schvalovací webhook projektu, ručně jen vlastník se vstupy tlačítka): `verify` (znovu ověří prostředí, hlavu, nonce a razítko brány; v režimu `veto` kód `wf-veto-verify`) → `merge` (jediné místo s `WORKFLOWS_TOKEN`, spolu s `merge_r1` / `merge_r2`) → při pohybu výchozí větve **přebrana** (`gate_r1` / `gate_r2`, nejvýš 2) → `close` (uzavře status schválení) → `report`.
  Skupina `release-ship-wf-<PR>` v šabloně (ne `release-train`, jinak by novější běh kapitána zrušil čekající sloučení), `cancel-in-progress: false`.
  **Nonce** není vstupem reusable workflowu ani nikde v `env:` / `with:` / `run:`; skripty ho čtou ze souboru události dispatche (SHIP-B-2). Šablona ho deklaruje jen proto, aby ho webhook mohl poslat.
  Brána přebrany je **inline** (strom commitu před kódem PR + `actions/gate-run`, třída `code`), protože upstream volal `release-batch-gate.yml` (dávka, T2g3), který v tovarně ještě není; sourozenecký checkout APP repa se jako v T2g2a nepřenáší.
  Hodnoty `sha` a `mode` se ověřují v jobu `verify` (40 hex; přesně `tap` nebo `veto`), protože se dostávají do `args` úlohy dělených mezerou; špatná hodnota zastaví všechny další joby.
- **`b-tap`** (`workflow_dispatch`): `tap` (klíč HMAC, zápis výsledku klepnutí) a `captain` (po schválení spustí kapitána, jen environment notifikací a `actions: write`). `run-name` obsahuje ` r=<běh> `, podle čeho webhook pozná běžící klepnutí.
- **`review-record`** a **`unblock-on-push`** (`pull_request_target`, 🔴): kód PR se nečte ani nespouští, checkout je výchozí větev, hodnoty události jdou jen přes `env`, bez `run:`; `review-record` má jen `statuses: write` + `contents: read`, `unblock` / `ready` jen `pull-requests` + `issues: write` a **fork guard** v `if:` (jako upstream; `review-record` ho upstream nemá a port ho nepřidává – `recordReview` si repo hlavy ověřuje sám a test pinuje, že zapíše jen status). Štítky (`labels.ready`, `labels.blocked`) jdou jako vstupy; prázdný vstup = job neběží.
- **`brake-train`** (`workflow_dispatch`): bez checkoutu, kódu a tajemství, jen `issues: write`; štítek brzdy (`labels.platformBrake`) je vstup a zároveň skupina `concurrency` šablony. Guard kapitána čte `platform-brake` doslova (`tovarna-captain.yml`, T2g2a) – změna štítku v datech projektu se tam musí promítnout (zapsáno v `docs/rozhodnuti/T2g2b-workflows-schvalovani.md`).
- **Tajemství a environmenty** jako T2g2a: jménem (`APPROVAL_HMAC_KEY`, `WORKFLOWS_TOKEN`, `NOTIFY_*`, `EVENT_HMAC`, vše `required: false`), `inherit` nikde; klíč HMAC čtou jen `verify`, `merge_r1`, `merge_r2`, `close` (ship-workflows), `tap` (b-tap) a `record` (review-record); token workflows jen krok „Merge“ v `merge`, `merge_r1`, `merge_r2`. Environment tokenu = `names.environment`, notifikací = `names.notifyEnvironment`. Platí i tu nejistota z T2g2a: **environment secrets × pojmenované předání** (viz `docs/rozhodnuti/T2g2a-workflows-kapitan.md`, D3) – neověřeno spuštěním.
- **Výstupy úloh:** složená akce předá volajícímu jen deklarované výstupy; `actions/run-task` je proto deklaruje (seznam názvů, které workflowy čtou). Bez toho byly `steps.<id>.outputs.*` z `run-task` vždy prázdné (oprava chyby portu, viz rozhodnutí).

## Dávka (T2g3a)

Řetěz `captain.yml` → `tovarna-captain.yml` → `tovarna-captain-after.yml` → **`tovarna-batch.yml`** → **`tovarna-batch-gate.yml`** (5 úrovní s voláním projektu, limit GitHubu 10). Šablonu dávka nemá (volá ji jen job `batch` kapitána); ID jobů i `permissions` po jobech jsou jako upstream (test `batch.test.mjs` porovnává s klonem PM (`npm run parity:tests`)).
- **Zapnutí:** proměnná repa `CAPTAIN_BATCH` s přesnou hodnotou `true` → plán dostane `--batch` (jiná hodnota = bez argumentu = sériový tok po jednom PR; plán na divnou hodnotu upozorní). O skutečném režimu rozhoduje **výstup plánu `batch`** (`batchForRun`: dávka je vypnuta i při PR s workflow z výchozí větve), ne proměnná. Při `batch == 'true'` neběží žádný slot (`slot1`–`slot8`), bez něj žádný job dávky; dry-run dávku nikdy nespouští a souhrn kapitána hlásí i v dávkovém režimu.
- **Tok:** `verify` (hlava PR = zrevidované SHA) → `prepare` (větev `release/batch-<run>` = výchozí větev + PR v pořadí, manifest; kód PR neběží) → `push_wf` (jen když výchozí větev přinesla workflow, ověřený bundle) → `gate0` (JEDNA brána přes celou dávku) → zelená: `finish` (sloučí otestovaný prefix, invariant „strom výchozí větve = strom dávky“); červená: `decide0` → `gate1` → … (půlení, nejvýš 3 sondy) → `finish` → `report`. PR, které mění `.github/workflows`, do dávky nejdou (cesta „workflows“, `needsWf` jen když workflow přinesla výchozí větev).
- **Brána dávky = `actions/gate-run`** (žádná vlastní kopie runneru): checkout commitu dávky (`sha` z manifestu), **strom se vypíše před kódem PR** (výstup `tree`; `finish` ho porovná s manifestem), třída `docs`/`code` z důvěryhodného klasifikátoru (`trusted-classify`, pravidla výchozí větve; `docs` jen když souhlasí příprava i klasifikátor), pak `gate-run` (kopie skriptů z připnuté verze akce + data projektu z `origin/<defaultBranch>` + otisk vč. Node, `local-checks --full --gate --root`, `--retry-failed`). Job má `contents: read`, žádné tajemství, žádný `environment`; výstupy `kind` a `tree` vznikají v krocích **před** kódem PR a vstupy workflow nikdy nejdou do `run:` ani do `args` (jen přes `env`). Platí totéž upozornění na hosted runner jako u brány kapitána (verdikt není důvěryhodný, ostrý vlak = self-hosted brána s `gate-node`).
- **Tajemství a environmenty:** jménem (`APPROVAL_HMAC_KEY`, `WORKFLOWS_TOKEN`, `NOTIFY_BOT_TOKEN`, `NOTIFY_CHAT_ID`, `EVENT_HMAC`, vše `required: false`), `inherit` jen na `batch` v `captain-after` (jako upstream); `tovarna-batch.yml` ani brána `inherit` nemají. Klíč HMAC čte jen `verify`; token workflows jen `push_wf` a `finish` (⚠️ jen environment secrets, viz výše); notifikace `finish` a `report`. Environmenty: `verify`, `push_wf`, `finish` = `names.environment` (hosted: `ubuntu-slim`, `finish` `ubuntu-24.04` – čeká až 300 s na PR), `report` = `names.notifyEnvironment` (na `inputs.runs-on`); `decide0`–`decide2` čtou jen výstupy jobů (`inputs.runs-on`, bez environmentu).
- **Manifest dávky není podepsaný** (jako upstream; slabina je zapsaná pro PM v `docs/rozhodnuti/T2c2c-davky.md`), každý spotřebitel ověřuje jeho tvar (`validateManifest`, neplatný = nic se neslučuje).
- **Nepřeneseno:** cache závislostí (`actions/cache@v4` bez SHA, cesty specifické pro produkt; jen rychlost), sourozenecký checkout APP repa s `DOCS_VERIFY_TOKEN` v bráně (`--no-sibling`) a `vendor-core.mjs --prepare` (skript PM – projekt ho předá jako `prepare-command`; na hosted runneru je `prepare-command` chyba). `DOCS_VERIFY_TOKEN` se v dávce nečte vůbec (jádro tovarny ho v dávce nikde nepoužívá, generátory projekt dodává přes `deps.generators`).
- **Druhý volající brány upstreamu** (`release-ship-workflows.yml` › `gate_r1` / `gate_r2`) zůstává inline z T2g2b (viz `docs/rozhodnuti/T2g2b-workflows-schvalovani.md`): přepnutí na `tovarna-batch-gate.yml` by měnilo schvalovací cestu mimo zadání T2g3a.

## Akce

- `actions/setup` – Node 22 (`actions/setup-node` připnutý na SHA).
- `actions/trusted-classify` – třída PR (`docs`/`code`) a oblasti kontrol **podle pravidel výchozí větve**: `scripts/workflows/trusted-project.mjs` vybalí `tovarna.config.json`
  a `files.*` z `origin/<defaultBranch>` přes `git archive`, `gate-classify` běží s `TOVARNA_PROJECT_ROOT` na tomto výřezu. Chyba = plná sada (fail closed). PR tak nemůže změnit pravidla, podle kterých se testuje.
- `actions/gate-run` – brána kapitána (viz výše): důvěryhodná kopie skriptů a dat projektu + ověření otisku (vč. Node) + `local-checks --full --gate --root` z kopie. Vstup `default-branch` je povinný.
- `actions/run-task` – spustí **jednu úlohu ze seznamu** `scripts/workflows/run-task.mjs` (`TASKS`). Vstup akce je data: jen jméno ze seznamu, argumenty jen `--flag` / `--flag=hodnota`
  bez mezer a shellových znaků, skript běží bez shellu. `allow-failure: 'true'` vrátí výstup `code` místo pádu kroku (sonda).

Skripty tovarny vždy pocházejí z **připnuté verze akce** (ne z PR). Data projektu: `trusted-classify` z výchozí větve; `run-task` z `GITHUB_WORKSPACE` (hlava PR u CI, výchozí větev u sondy a štítků – jako upstream).

## Připnutí a verze

- Akce třetích stran: plné SHA (jako upstream; `actions/checkout`, `actions/setup-node`).
- Akce a reusable workflow tovarny: jeden ref `@v0` ve všech `uses: FilHerCZ/tovarna/actions/...` (test vynucuje, že je právě jeden, tag `vN` nebo plné SHA). Volající šablona
  pinuje reusable workflow na `__TOVARNA_REF__` (tag / SHA tovarny). Přepnutí = jedna hodnota; `tovarna sync` (#13) ji posune. Dokud tag `v0` neexistuje, nejde reusable workflow z jiného repa spustit – záměrně se nespouštějí.
- ⚠️ **Pin volajícího na SHA nepinuje akce** (review PR #82): kód akcí (`run-task`, `trusted-classify`, všechny skripty) se bere z toho, kam ukazuje `@v0` v okamžiku běhu. Před vytvořením tagu `v0` proto: ruleset tagů `v*` (zákaz přepsání a smazání, vytváří jen správce) a `tovarna sync` (#13) přepíše interní `@v0` na stejné SHA jako `__TOVARNA_REF__`. Upstream tuto cestu nemá (kód ve stejném repu, mění se jen přes PR).

## Bezpečnost (shrnutí)

- `permissions:` jsou u každého jobu **nejvýš** upstreamové (test porovnává s klonem PM (`npm run parity:tests`) job po jobu); žádné `secrets: inherit` (kromě řetězu kapitána, kde ho má upstream), žádné `id-token`; `pull_request_target` jen ve dvou workflowech jako upstream (`review-record`, `unblock-on-push`) a bez kódu PR (viz výše).
- Tajemství jen v sondě, jménem (`NOTIFY_BOT_TOKEN`, `NOTIFY_CHAT_ID`, `EVENT_HMAC` deklarované v `workflow_call.secrets`), volající je mapuje na vlastní jména; tajemství vidí jediný krok.
- Pojistka repa `github.repository == inputs.repo` (z `project.repo`) u každého jobu a hned za ní **pojistka proti forku** `github.event.repository.full_name == github.repository && github.event.repository.fork == false` (T10b0, #261); runner z `runners.*` jako JSON (`fromJSON(inputs.runs-on)`). Joby bez pojistky jsou jen ty, které `needs:` hlídaný job (seznam v testu `fork-guard.test.mjs`).
- Do `run:` se nevkládá žádný výraz `${{ }}`: vstupy a data událostí jdou přes `env`.
- PR z forku se nespustí (`pr-tests`), self-hosted runner jen z `workflow_dispatch` (`ci-manual`).

### `workflows.repoRef` — workflowy bez jména repa (T10b0, #261)

- Volitelný klíč configu `workflows.repoRef`. **Chybí = beze změny:** `__REPO__` se vykreslí jako doslovné `project.repo` (test: celá matice `init` bajt po bajtu stejná). Jediná povolená hodnota `github.repository` vykreslí `repo: ${{ github.repository }}` v každém volání reusable workflow; ve vykreslených workflowech pak není jméno repa (šablona repa, #252). Jiná hodnota = chyba schématu i `tovarna doctor` (`repo-ref`).
- S `repoRef` je pojistka repa vždy pravdivá (vstup = běžící repo), proto chrání **pojistka proti forku**: `github.event` je v `workflow_call` událost volajícího, `repository` nese každá událost, kterou volající používají (`schedule` od 9/2022). Ve forku je `fork == true` → job se přeskočí. Událost bez `repository` (např. starý GHES) → `full_name` je `null` a porovnání s textem je nepravdivé → job se přeskočí (fail-closed; samotné `fork == false` by prošlo, protože GitHub převádí `null` i `false` na 0).
- Proč je výsledek stejně silný jako dnes: bez `repoRef` zůstává porovnání s doslovným repem beze změny a pojistka proti forku jen přidává podmínku. S `repoRef` nahrazuje porovnání s doslovným repem dvojice „payload patří běžícímu repu“ + „repo není fork“. Cizí repo může reusable workflow zavolat i dnes jen ze svého vlastního workflow se svými tajemstvími; pojistka bránila hlavně běhu kopie (forku) – a ten zastaví `fork == false`.
- Kroky s `GUARD_REPO` (deploy workflowy) porovnávají `$GITHUB_REPOSITORY` se vstupem `repo`; s `repoRef` jsou také vždy pravdivé, chrání job-level pojistka proti forku.
- `tovarna doctor` (`repo-ref`): s `repoRef` musí mít každý hlídaný job připnuté tovarny pojistku proti forku; starší pin bez ní = chyba (projekt by neměl žádnou ochranu proti forku).

## Okno, hotfix, zdraví a souhrny (T2g3b)

Sedm upstreamových workflowů, každý jako reusable `tovarna-*.yml` + tenká šablona. Úlohy `run-task` jsou nové: `window-run`, `hotfix-check`, `hotfix-run`, `master-health-skip`, `master-health-report`, `pr-health`, `night-summary`, `day-summary`, `flake-hunt`.
- **Okno** (`tovarna-window.yml`): jen `guard` (časové pásmo, brzda, běžící okno) + `window-run`, který pustí deploy workflow projektu přes deploy adaptér. Žádný plán, build ani npm. Ostře jen pro `schedule` nebo přesnou hodnotu `dry-run == 'false'`. Samotné deploy workflow je T2g4 (#81).
- **Hotfix:** nejdřív `hotfix-check` (výstup `only` = vyčištěný seznam funkcí), pak `hotfix-run`; jen ruční spuštění, výchozí je nanečisto.
- **Zdraví výchozí větve:** `decide` (už strom testoval kapitánský gate?) → `gate` (`check:full` na runneru `runners.gate`, bez tajemství i tokenu; výstup `gate_run`) → `report` (červený výsledek hned oznámí). Skip-rozhodnutí je `master-health-skip`.
- **`pr-health`** běží i z `workflow_run` kapitána: nečte žádná data spouštějící události ani PR, checkout je vždy výchozí větve, štítky (`ready`, konflikt) jdou z dat projektu.
- **Souhrny a flake-hunt:** ruční spuštění je nanečisto, dokud není `dry-run == 'false'`. Jádro `core/train/day-summary.mjs` a `core/train/flake-hunt.mjs` jsou 1:1 port (včetně `bin/`); časové pásmo a názvy workflowů jdou z konfigurace (`names.evalWorkflow` je volitelné).
- **Tajemství:** `NOTIFY_BOT_TOKEN`, `NOTIFY_CHAT_ID`, `EVENT_HMAC` jménem, jen tam, kde je má upstream, vždy v env jediného kroku; `environment: inputs.notify-environment`.
- `actions/run-task` nově vrací výstupy `skip`, `only`, `gate_run`.

## Nasazení: CLI a allowlist `run-task` (T2g4b0)

Příprava pro deploy workflow (#103, T2g4b1). Workflow YAML tu **není**; přibyla CLI a jejich napojení.

- **Nové CLI** v `adapters/deploy-firebase/bin/`: `plan.mjs` (sloučení otisků codebases, `--live`, `--json`, `--allow-frozen`; exit 0 / 1 / 2 jako upstream), `deploy-auth.mjs probe|classify`, `rules-drift.mjs` (tenký bin nad `lib/rules-drift-cli.mjs`). Všechna berou token **jen od volajícího** (`--token-env`, výchozí `GCP_ACCESS_TOKEN`), klient se vkládá, bez klienta / tokenu je **exit 2**.
- **`run-task` allowlist** (`scripts/workflows/run-task.mjs`): navíc `rollback-gate`, `window-plan`, `after-run`, `records-merge` (core/train) a bin adaptéru pod vlastním jménem: `plan`, `deploy-auth`, `rules-drift`, `check-functions-env`, `check-live-env`, `check-secrets`, `prepare-dotenv`, `filter-debug-log`, `ci-steps`, `rollback-run`, `record`, `smoke` (`verify-records` už byl). **Nejsou** v allowlistu `fingerprint`, `fingerprint-baseline`, `rebaseline` (zapisují otisky, žádný workflow je nevolá); test hlídá, že každý bin je právě v jednom z obou seznamů.
- **Výstupy akce `run-task`** doplněny o `rollback`, `drill`, `count`, `manual`, `alert`, `warning`, `deferred_steps`, `drift`, `drift_error`, `merge`, `pr_url` (composite akce předá volajícímu jen deklarované výstupy).
- **Konfigurace** `adapterOptions.deploy-firebase.prepareCommand` a `checkCommand` (volitelné, výchozí `null`): příkaz před nasazením a jeho kontrola jako **pole argv** (`["node", "deploy/vendor-core.mjs", "--prepare"]`). Bez shellu: položky jen `A-Za-z0-9_@%+=:,./-` (žádná mezera, žádný metaznak shellu), žádné `..`, žádná absolutní cesta, 1–16 položek, program nesmí začínat `-` ani být shell (`sh`, `bash`, `cmd`, `powershell`, `env`, `xargs` …). Schéma kontroluje typ a vzor položek, `resolveOptions` navíc počet a program. Nic se tu nespouští; spustí to až deploy workflow.
- **Záměrně není:** `approval check|consume`, `frozen-gate` / `deploy-velky-den` (druhá service account, ruční schválení velkého dne) → po #10 approve adaptér; `aif-window` (mrtvé). Frozen funkce proto zůstávají ruční (`plan --allow-frozen "<důvod>"` jde spustit jen ručně: důvod s mezerou neprojde `ARG_RE` v `run-task`).
- Podrobnosti a mapa upstream → port: `docs/rozhodnuti/T2g4b0-cli-napojeni.md`.

## Mimo T2g1 (odloženo)

newfn → T2g4; `deploy-*.yml` → T2g4. Dávka je hotová v T2g3a, okno / hotfix / health / souhrny v T2g3b (výše).

## Nasazení funkcí (T2g4b1, #103)

Reusable `tovarna-deploy-functions.yml` = port upstreamového deploy workflow (joby `rollback-gate`, `deploy`, `records`, `smoke-http`, `rollback`, `after`); volající šablona `deploy-functions.yml` vlastní spouštěč (`workflow_dispatch`),
vstupy, `run-name` a `concurrency` (skupina `deploy`). Window a hotfix ho spouštějí přes deploy adaptér (`dispatch-deploy`) se vstupy `codebase`, `only`, `dry_run`, `include_critical`, `mode`, `origin`, `context`.

| job | oprávnění (= upstream) | WIF | poznámka |
|---|---|---|---|
| `rollback-gate` | `contents: read` | ne | rozhodne o rollbacku / zkoušce; `context` (volný JSON) sem končí, do `deploy` nejde |
| `deploy` | `contents: read`, `id-token: write`, `pull-requests: read` | ano (3 pokusy) | build, plán, kroky, zápis otisků do artefaktu; do repa nepíše; `NPM_CONFIG_IGNORE_SCRIPTS=true` |
| `records` | `contents: write`, `pull-requests: write`, `statuses: write`, `checks: read` | ne | větev + tagy + PR s otisky + automatické sloučení (`records-merge`) |
| `smoke-http` | `contents: read` | ne | HTTP smoke na řídicím runneru |
| `rollback` | `contents: read`, `id-token: write` | ano | `rollback-run --apply --snapshot` jen po červeném smoke, se snímkem, `origin=window|hotfix` |
| `after` | `contents: read`, `actions: write`, `issues: write` | ne | souhrn, hosting, notifikace (`NOTIFY_BOT_TOKEN`, `NOTIFY_CHAT_ID` jen v kroku, environment `names.notifyEnvironment`) |

- **Token:** `deploy` a `rollback` si od auth akce berou `token_format: access_token`; výstup jde jen do `env` kroků (`GCP_ACCESS_TOKEN`), nikdy do `GITHUB_ENV`, výstupu jobu ani logu. Credentials file pro `firebase` zůstává jako upstream. Token žije hodinu → kroky po nasazení dostanou nový (stejná SA).
- **Bez schvalování v této verzi:** `frozen-gate`, `approval-check`, `approval-consume`, `deploy-velky-den`, vstup `allow_frozen` (po approve adaptéru #10 a schvalování kroků #54); `aif-window` a události pulpitu (`factory-events`) se nepřenášejí.
- **Zobecnění:** projekt, WIF provider, SA, runnery, časové pásmo, adresář otisků, řádek dotenv, soubor živých výchozích hodnot env, install / build příkaz = vstupy ze šablony; `vendor-core` = volitelné `prepareCommand` / `checkCommand` z configu (úloha `project-command`, argv bez shellu).
- **Akce:** `deploy-steps` (smyčka `firebase deploy` po krocích + sonda + opakování před startem nasazení), `deploy-record` (zápis otisků po codebase); `run-task` má volitelný `stdout-file` (plán a seznam kroků jdou do souboru).
- **Vstupy:** nikdy `${{ inputs.* }}` v `run:`; hodnoty přes `env` a validaci v kroku „Check the inputs“, do `run-task` jen jako validované argumenty.

## Hosting: nasazení a rollback (T2g4b2, #104)

Dva reusable workflowy a dvě šablony: `tovarna-deploy-hosting.yml` + `deploy-hosting.yml`, `tovarna-deploy-hosting-rollback.yml` + `deploy-hosting-rollback.yml` (oba `workflow_dispatch` jen z výchozí větve, názvy volajících začínají `deploy-` kvůli podmínce WIF). Mapa kroků, oprávnění a rozhodnutí: `docs/rozhodnuti/T2g4b2-hosting.md`.

- **Cíle hostingu jsou data projektu:** `adapterOptions.deploy-firebase.hostingTargets` = `{ "<cíl>": "<adresář>" }` nebo `{ "<cíl>": { "dir": "...", "site": "<id situ>" } }` (jméno cíle = výchozí id situ; jména `[a-z][a-z0-9-]`, adresář relativní bez `..`). Jména cílů jsou zároveň `hosting[].id` v datech vlaku (vstup `sites` posílá `after` funkcí). `adapterOptions.deploy-firebase.webPrefix` = zdrojový prefix SSR balíku (zapíná upozornění v plánu).
- **Nasazení:** `hosting-config` (firebase konfigurace jen vybraných cílů) → install v adresáři každého cíle (`NPM_CONFIG_IGNORE_SCRIPTS`) → login WIF (3 pokusy, token jen v `env`) → `firebase deploy --dry-run` (výchozí) nebo ostrý → report `rules-drift` (jen čtení) → `web-smoke` → `hosting-notify`. Vstup `sha` (#2002): předek výchozí větve, jen z okna / hotfixu, nejvýš `max-behind` (50) commitů za hlavou.
- **Rollback:** `plan` (GET, cíl = konkrétní verze) → `rollback` (`--apply --expect`, jen `dry_run=false`, první pokus a **GitHub environment s povinným schválením** ze vstupu `approval-environment`; prázdný = ostrý běh se odmítne) → ověření živé verze (uvnitř `hosting-rollback`) → `web-smoke`. Neběží, dokud běží nebo čeká nasazení hostingu.

## Nové funkce: nasazení, žádost a klepnutí (T2g4b3w, #123)

Tři reusable workflowy a tři šablony; kód (`new-fn-deploy`, `iam-preflight`, `scheduler-check`, `admin-notify`, `newfn-request`, `newfn-run`, HMAC klepnutí `nfa:` / `nfr:`) přišel v #126. Mapa kroků, oprávnění, náhrada schvalování a mutační kontrola: `docs/rozhodnuti/T2g4b3w-workflow-nove-funkce.md`.

- **Tok:** `newfn-request.yml` (ručně; kapitán ho zatím nevolá) pošle ke klepnutí JEDNU žádost → klepnutí spustí `newfn-tap.yml` (ověří HMAC a seznam z gitu na SHA žádosti, zapíše status) → job `run` spustí `deploy-new-fn.yml` s ověřeným seznamem (`function`, `list_hash`, `request_sha`) a čeká na konec → ostrý běh čeká na **GitHub environment se schvalovateli** (`workflows.newFnApprovalEnvironment`; prázdný = ostrý běh se odmítne už v jobu `guard`).
- **Pořadí jobů `deploy-new-fn`:** `guard` → `approval` → `iam-preflight` → `deploy` → `smoke-http` / `records` → `notify`. Upstream: `approval-check` → `iam-preflight` → `approval-consume`; environment se „jen zkontrolovat bez spotřeby“ nedá, proto schválení předchází preflight (po neúspěšném preflightu je nový běh a nové schválení; Re-run se odmítá jako upstream).
- **Účty:** dry-run se přihlašuje jako čtecí účet (`workflows.readerSa`), ostrý běh jako **admin deployer** (`workflows.adminDeployerSa`), a to jen po schválení a úspěšném preflightu; WIF vazba admin deployeru musí mířit jen na soubor `deploy-new-fn.yml`. `id-token: write` má jen `iam-preflight` a `deploy`.
- **Data projektu:** build účet je v seznamu `files.buildMigrated` (job `records` ověří, že přibyla jen jména nasazených funkcí, a PR sloučí `records-merge` jen s `RECORDS_BUILD_SA_ADD`).
- **Název běhu:** `run-name` volajícího končí `(deploy) fn=<seznam>` a tap `r=<běh>`; podle nich `newfn-run` a webhook poznají své běhy — nezasahovat do nich.
- **Bez sekretů navíc:** `NOTIFY_BOT_TOKEN`, `NOTIFY_CHAT_ID` (jen job `notify` / `run`), klíč HMAC jen v kroku klepnutí (job `tap`, environment `names.environment`).

## Pravidla Firestore / Storage: nasazení a testy (T2g4b4, #106)

Dva reusable workflowy a dvě šablony: `tovarna-deploy-rules.yml` + `deploy-rules.yml` (`workflow_dispatch`; název volajícího začíná `deploy-` kvůli WIF podmínce), `tovarna-rules-tests.yml` + `rules-tests.yml`. Mapa kroků, oprávnění a mutací: `docs/rozhodnuti/T2g4b4-rules.md`.

- **Tok `deploy-rules`:** `guard` → `test` (emulátor, bez cloudu) → `diff` (čtecí účet, jen čtení, rozdíl živé vs výchozí větev v souhrnu) → `approval` (jen ostrý běh) → `deploy` (účet nasazovače pravidel) + kontrola `rules-drift --expect-zero` → `notify`. Dry run je výchozí a končí po `diff`.
- **Schválení = GitHub environment** (`workflows.rulesApprovalEnvironment`, povinní schvalovatelé nastaví projekt), ne Telegramový záznam upstreamu. Prázdný vstup = ostrý běh odmítne už `guard` (fail closed); `deploy` běží jen po `approval == success`, jen v 1. pokusu (re-run schválení nedostane).
- **Konfigurace nasazení se generuje** (`rules-config`: jen klíče `firestore` a `storage`, cesty z `rulesFiles`, žádný `predeploy` / `postdeploy`); `firebase deploy --config … --only … --non-interactive`, nikdy `--force` (indexy jen živě se nemažou).
- **Účty:** `diff` = `workflows.readerSa`, `deploy` = `workflows.rulesDeployerSa` (WIF vazba jen na soubor `deploy-rules.yml`); `id-token` jen v těchto dvou jobech, bez npm a bez zápisu do repozitáře. `rules-tests` a `test` běží bez tajemství a bez `id-token`.
- **Data projektu:** `commands.rulesTest` (příkaz emulátorových testů), `files.rulesTestDir`, `adapterOptions.deploy-firebase.rulesFiles` (výchozí `firestore.rules`, `firestore.indexes.json`, `storage.rules`); JDK 21 musí mít runner (hosted: `JAVA_HOME_21_X64`).


## T4f — ruční nasazení a čtení produkce

Tři reusable workflowy a tři šablony: `deploy-manual-gate.yml` (ruční brána pro PR mimo kapitána; schválení = environment `manualGateApprovalEnvironment`, razítko jen pro hlavu vypsanou jobem `guard`), `deploy-prod-read.yml` (jen čtení: `plan --live`, `scheduler-check`, `check-live-env`; `id-token` jen job `read`) a `deploy-admin-fn.yml` (nasazení vybraných funkcí po schválení, environment `adminFnApprovalEnvironment`; dry-run čtecím účtem). Prázdný environment = ostrý běh se odmítne v `guard` i v `if` jobu. Mapa a nálezy: `docs/rozhodnuti/T4f-rucni-nasazeni.md`.

## Brána profilu (T14d, #318)

Návrh: `docs/rozhodnuti/2026-12-14-poradce-a-profily.md` § 6 (D1 = šablona nese **nadmnožinu** workflowů, profil se čte za běhu).

- **Task `profile-gate`** (`scripts/workflows/profile-gate.mjs`, logika `core/profiles/gate.mjs`): `--for=<id>[,<id>…]` (jen ID z `app.profile`, ne `unsure`). Čte `tovarna.config.json` kořene projektu, zapíše `on=true|false` a `profile=<id>`. Mimo profil exit 0 (běh zelený). Chybné `--for` = exit 2, nečitelný config = exit 1 — nikdy tiché „vypnuto“. Config bez sekce `app` = `web-pwa`.
- **Vzor jobu** `profileGateJob(ids, { slug })` v `core/init/workflows.mjs` (`slug` = repo tovarny ze šablon, `tovarnaSlug`) (T14e ho vloží doslova na začátek každého profilového workflowu): job `profile` na `__RUNS_ON_LIGHT__`, jen `contents: read`, sparse checkout **jen `tovarna.config.json` z výchozí větve** (PR si svůj profil nezapne), bez uložených credentials. Ostatní joby: `needs: profile` + `if: ${{ needs.profile.outputs.on == 'true' }}` (`PROFILE_ON_IF`).
- **Rychlá cesta `vars.TOVARNA_PROFILE`** (nepovinná): `if:` jobu `profile` = `vars.TOVARNA_PROFILE == '' || contains(fromJSON('[…]'), vars.TOVARNA_PROFILE)` — přesná shoda položky pole, ne podřetězec. Nastavená proměnná = běh mimo profil nespustí ani runner. Zdroj pravdy zůstává config; `tovarna doctor --online` hlásí nesoulad jako **chybu** (jiná hodnota by přeskočila workflowy skutečného profilu).
- **Doctor `app-profile`**: offline neznámé ID / `undecided` s jiným profilem = chyba, `ios-swift` (fáze 2, D2) = varování (Mac + členství Apple); online proměnná `TOVARNA_PROFILE` (viz výše) a soukromé repo + webový profil na Pages = varování (Pages u soukromého repa chce placený plán; plán doctor nepřečte).
- **Profil není vstup vykreslení**: test `core/init/__tests__/profile-gate.test.mjs` vykreslí BEGINNER se všemi 6 profily (a každou identitou z `PROBES`) → bajtově shodné workflowy; změna `app.profile` v nainstalovaném projektu → `sync --check` = 0.

### Ruční zkouška „přeskočený job = success“ na živém GitHubu (zatím neověřeno)

GitHub dokumentuje, že job přeskočený přes `if:` hlásí povinné kontrole stav **Success**, takže PR mimo profil nebude blokovaný. V cloudové session to ověřit nejde (chce živé repo a ruleset); postup pro Filipa / T14e:

1. Testovací repo ze šablony `tovarna-start` (jednou **veřejné**, jednou **soukromé**), `app.profile: web-pwa` v `tovarna.config.json` na výchozí větvi.
2. Na větvi přidej `.github/workflows/gate-probe.yml`: `on: pull_request` + `workflow_dispatch`, `jobs:` = výstup `profileGateJob(['expo'], { slug })` (vyplněný `tovarna sync`/`fillWorkflow`) + job `work` s `needs: profile`, `if: ${{ needs.profile.outputs.on == 'true' }}`, krokem `run: echo ok`. Slouč do výchozí větve.
3. Ruleset výchozí větve: povinná kontrola `work` (název jobu).
4. Otevři PR se změnou README. **Očekávané:** job `profile` proběhne (log „profile web-pwa is not in [expo] … skipped“), `work` = *Skipped*, kontrola `work` v PR = **Successful**, PR jde sloučit. Zapiš odkaz na běh.
5. Nastav proměnnou repa `TOVARNA_PROFILE=web-pwa`, znovu spusť běh PR. **Očekávané:** i `profile` je *Skipped*, kontrola `work` = Successful, spotřeba minut 0 (soukromé repo: Settings → Billing → Actions usage).
6. Změň `app.profile` na `expo` (sloučit) a `TOVARNA_PROFILE` smaž. **Očekávané:** `work` běží a projde. `tovarna doctor --online` s `TOVARNA_PROFILE=web-pwa` musí hlásit chybu `online-app-profile`.
7. Výsledek (odkazy na běhy, minuty soukromého repa za no-op běh — zaokrouhlení na celou minutu) zapiš sem místo „zatím neověřeno“.

## Nadmnožina profilových workflowů (T14e, #319)

Návrh: `docs/rozhodnuti/2026-12-14-poradce-a-profily.md` § 6 (D1). Šablona BEGINNER (`adapters.deploy: pages`) vykreslí navíc čtyři **kostry** s bránou profilu (T14d); projekt s jiným deploy adaptérem nový soubor nedostane (`PROFILE_WORKFLOWS` v `core/init/workflows.mjs`, filtr v `core/init/plan.mjs`). BEGINNER tím má 28 workflowů místo 24. Profil zůstává mimo vykreslení: všech 6 profilů = stejné bajty (test T14d).

| šablona | spouštěč | brána `--for` | joby (co doplní) | pojistka proti forku |
|---|---|---|---|---|
| `app-preview.yml` („App · Preview“) | `pull_request` s `paths: app.json, src/**` + `workflow_dispatch` | `expo` | `preview` (T14h: Expo web export / EAS Update) | `FORK_GUARD` + PR jen z větve tohoto repa (`head.repo.full_name == github.repository`): skutečný náhled bude potřebovat token z environmentu, PR z forku ho nikdy nedostane |
| `app-build.yml` („App · Build“) | `workflow_dispatch` + `push` tagu `v*` (nikdy push větve) | `expo, android-kotlin, ios-swift` | `eas` (expo, T14h), `android` (android-kotlin, T14j), `ios` (ios-swift, T14i) | `FORK_GUARD` (obě události nesou `repository`) |
| `backend-migrate.yml` („Backend · Migrate“) | jen `workflow_dispatch` | `web-auth` | `migrate` (T14g: `supabase db push` po schválení environmentu) | `FORK_GUARD` |
| `backend-keepalive.yml` („Backend · Keepalive“) | `schedule` (po 03:17 UTC) + `workflow_dispatch` | `web-auth` | `keepalive` (T14g: T13a5) | `FORK_GUARD`; `schedule` nese `repository` (viz pojistka proti forku výše), událost bez něj job přeskočí (fail-closed), plány ve forku GitHub stejně nespouští |

- **Job `profile`** je doslova `profileGateJob(ids, { slug })`; test `scripts/workflows/__tests__/profile-workflows.test.mjs` porovná text jobu (včetně komentářů) se vzorem. Ostatní joby: `needs: profile`, `if: ${{ <PROFILE_ON_IF> && … }}`.
- **Druhý výstup brány `profile`** (T14e): vzor nově mapuje i výstup `profile` tasku `profile-gate` (task ho zapisoval už v T14d). `app-build` podle něj pustí jen job svého profilu (`profileIs(id)`), takže drahý job jednoho profilu (macOS u `ios`) se pro jiný nikdy nespustí.
- **Kostra = zelený no-op**: každý job je jeden krok `echo` na `__RUNS_ON_LIGHT__`, `permissions: {}`, bez secretu, tokenu a environmentu. I `ios` běží v kostře na lehkém runneru (no-op nestojí minuty macOS); runner macOS, environment se schvalováním a tajemství přidají T14g–T14j.
- **`android` naplněn (T14j, #324):** job běží na `__RUNS_ON_HOSTED__` (ubuntu-24.04: JDK 17 a Android SDK platforma 35 s přijatými licencemi; 1jádrový lehký runner SDK nemá a job tam má strop 15 min), `timeout-minutes: 30`, `permissions: { contents: read }` (jen kvůli checkoutu soukromého repa; žádný secret, environment ani jiný token). Kroky: checkout (`persist-credentials: false`) → kontrola `gradlew` + SDK + JDK 17 s lidskou chybou → `./gradlew --no-daemon --stacktrace assembleDebug test` → artefakt `apk-debug` (chybějící APK = chyba) → při červeném běhu `test-reports`. Akce jsou připnuté na SHA (`checkout` v5.0.1, `upload-artifact` v6.0.0, stejné jako jinde v repu); `setup-java`, `setup-gradle` a `setup-android` se nepoužívají, protože je nelze připnout na ověřený SHA (viz zdroj JDK a SDK z image). Wrapper stahuje Gradle s `distributionSha256Sum`. Licence SDK workflow nikdy neodsouhlasí (rozhodnutí člověka); chybí-li platforma, job skončí srozumitelnou chybou. **Podepsaný release build zde není**: bude to samostatný job v environmentu se schvalovateli (klíč jen tam, README startéru). Starter: `templates/starter-app/android/` (Gradle 8.14.3 wrapper, AGP 8.7.3, Kotlin 2.0.21, Compose BOM 2024.12.01, `scripts/check-starter.mjs`).
- **Ověření:** `core/template/__tests__/starter-android.test.mjs` (kontroly startéru, shoda s jobem) a `profile-workflows.test.mjs` (SHA piny, bez secretu/environmentu, APK, žádná licence). **Zatím neověřeno:** skutečný běh `./gradlew assembleDebug test` na hostovaném runneru (v cloudové session není Android SDK a licence odsouhlasuje člověk) a stažení SDK/Gradle přes allowlist session (dosažitelné jsou `dl.google.com`, `services.gradle.org`, Maven Central; samotná instalace SDK neproběhla). První ruční běh: `workflow_dispatch` s `TOVARNA_PROFILE=android-kotlin` nebo `app.profile: android-kotlin`.
- **`ios` naplněn (T14i, #323; ios-swift je fáze 2, poradce zatím doporučuje Expo):** job běží na literálním štítku `macos-15` (hostovaný štítek povolený `HOSTED_LABEL`; žádný klíč `runners.*` macOS nenese a nový klíč by byl změna jádra, proto výjimka), `timeout-minutes: 20`, `permissions: { contents: read }` (žádný secret, environment ani token). Spouští se jen ručně nebo tagem `v*`, nikdy pushem větve. Kroky: checkout (`persist-credentials: false`, SHA pin jako u `android`) → kontrola `Package.swift`, `xcodebuild` a simulátoru `IOS_SIMULATOR` (`iPhone 16`) s lidskou chybou → `swift test` (logika startéru, bez simulátoru) → je-li v repu `.xcodeproj`, `xcodebuild test` na simulátoru s `CODE_SIGNING_ALLOWED=NO` (jinak jen zpráva, že projekt se zakládá na Macu) → při červeném běhu artefakt `xcode-test-results`. **Podepisování, archiv a TestFlight zde nejsou**: jsou krokem člověka v Xcode / Xcode Cloud (README startéru). Cena: veřejné repo zdarma; soukromé 0,062 USD/min macOS (20 min ≈ 1,24 USD horní mez jednoho běhu), proto u soukromého repa doporučujeme Xcode Cloud (25 compute hodin/měsíc v členství 99 USD/rok). Starter: `templates/starter-app/ios/` (Swift Package `StarterCore` s XCTest, SwiftUI `App/`, `Localizable.xcstrings` en+cs+de, `scripts/check-starter.mjs`, README en/cs/de s návodem Xcode Cloud). **Zatím neověřeno:** skutečný běh na `macos-15` (cloudová session nemá macOS), existence simulátoru `iPhone 16` na obrazu a to, že `.xcodeproj` založený podle README se sestaví; soubor `.xcodeproj` startér nenese (ručně psaný `project.pbxproj` bez Xcode nejde ověřit). Test: `core/template/__tests__/starter-ios.test.mjs`, `profile-workflows.test.mjs`.
- Co poběží: `web-pwa` nic · `web-auth` `migrate` (ručně) + `keepalive` · `expo` `preview` + `eas` · `android-kotlin` `android` · `ios-swift` `ios` (test „which job runs for which profile“).

### Minuty Actions za no-op běhy

Přeskočený job se neúčtuje; účtuje se jen job `profile` (sparse checkout + `setup` + task, odhad < 1 min, u soukromého repa zaokrouhleno na celou minutu — **neověřeno**, viz ruční zkouška výše).

| zdroj no-op běhů (profil mimo) | běhů / měsíc (odhad) | minut Linux / měsíc |
|---|---|---|
| `app-preview` (PR měnící `app.json` / `src/**`; webová appka má `src/**` taky) | ≈ 60 | ≈ 60 |
| `backend-keepalive` (týdně) | ≈ 4–5 | ≈ 5 |
| `app-build`, `backend-migrate` (jen ručně / tag) | ≈ 0 | ≈ 0 |
| **celkem** | ≈ 65 | ≈ 65 min ≈ 0,39 USD (Linux 0,006 USD/min) ≈ 3 % z 12 USD zahrnutých v GitHub Free |

- **Veřejné repo:** standardní runnery zdarma → 0 USD.
- **S proměnnou `TOVARNA_PROFILE`** (rychlá cesta T14d) se mimo profil nespustí ani job `profile` → ≈ 0 minut.
- Cena `ubuntu-slim` (1 jádro) může být nižší než 0,006 USD/min — **neověřeno**; odhad výše je horní mez podle 2-core Linuxu (zdroje v návrhu § 9).
