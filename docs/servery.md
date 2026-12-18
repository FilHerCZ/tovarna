# Vlastní server místo minut GitHubu (např. Oracle Free)

> **Dispečer (tick) si může běžet i bez serveru** — režim `dispatch.mode: actions`, viz oddíl [Tři způsoby, jak spustit Dispečera](#tři-způsoby-jak-spustit-dispečera) dole. Zbytek tohoto dokumentu je o serveru s self-hosted runnery.

Tovarna běží celá na GitHub Actions. Placené minuty se dají šetřit vlastním (i bezplatným, např. Oracle Cloud Free) Linuxovým serverem se self-hosted runnery. Server je **volitelný**: bez něj nic z tohoto nemusíš dělat a vše běží jako dřív.

## Co kde běží

| role | klíč v `tovarna.config.json` | co smí běžet | server? |
|---|---|---|---|
| řídicí joby (guard, plan, report, souhrny) | `runners.control` | joby bez kódu z PR | ano (řídicí runner) |
| brána (testy PR) | `runners.gate` | kód z PR, **bez tajemství** | ano (JIT pool) |
| nasazení | `runners.deploy` | přihlášení do cloudu | jen vlastní uživatel a runner, nikdy sdílený s bránou |
| lehké / ostatní hostované joby | `runners.light` (výchozí `ubuntu-slim`), `runners.hosted` (výchozí `ubuntu-24.04`) | joby s environmentem a tajemstvím, objekty PR, dlouhá čekání | **ne — jen GitHub-hosted štítky** |

`runners.light` a `runners.hosted` jsou přepis 1:1 pro jinou hostovanou velikost (např. `ubuntu-latest`). `tovarna doctor` (kontrola `runners`) odmítne štítek self-hosted nebo vlastní štítek: job s tajemstvím nebo kódem z PR nesmí na sdílený server (seznam jobů a důvodů: `core/runners/hosted-allowlist.mjs`, převzato z upstreamu). Doctor hlídá i to, že každý z těchto jobů bere runner z klíče a že lehký job má `timeout-minutes` ≤ 15 (strop `ubuntu-slim`).

Přehled jobů a klíčů: `light` = b-request (request), batch (verify, prepare, push_wf), newfn-request (request), review-record (record), ship-one (verify, prepare, prepare_wf), ship-workflows (verify, merge, merge_r1, merge_r2, close), unblock-on-push (unblock, ready); `hosted` = b-tap (tap, captain), batch (finish), brake-train (brake), codex-session (prepare, claim, publish), flake-hunt (report), hotfix (hotfix), newfn-tap (tap, run), ship-one (await_wf).

## Postup

1. **Server.** Linux (Ubuntu 22.04+, systemd ≥ 247), root, `python3`, `curl`, `iptables`/`ip6tables`, Node ≥ 20 mimo `/home`. Egress firewall s řetězci pro uživatele jobů a systemd slice `tovarna-ci.slice` s limity (jména jsou v konfiguraci; slice a firewall si zakládáš sám — šablona je jen vyžaduje, bez firewallu pool nespustí job).
2. **Konfigurace.** V `tovarna.config.json` přidej `"servers": { "runnerPool": {}, "ctlRunner": {} }` (každá sekce zvlášť; hodnoty mají neutrální výchozí, viz schéma `servers.*`). Doporuč `runnerPool.mode: "shadow"` (jen loguje). `runnerPool.repos` je výchozí `project.repo` se štítkem `tovarna-ci`; `ctlRunner.label` = štítek řídicího runneru.
3. **Render.** `tovarna sync` (nebo `runInit({ runners: true })` při založení) vytvoří `deploy/server/runner-pool/` a `deploy/server/ctl-runner/`. Příznak `tovarna init --runners` existuje (`bin/tovarna.mjs`, test `bin/__tests__/cli.test.mjs`); `tovarna sync` ho nepřijímá.
4. **Runnery v GitHubu.** Tokeny (fine-grained, jen tento repozitář): *Administration: write* (JIT runnery) a *Actions: read*; ulož je root 600 do `<configDir>/factory-token`. Runner volí jen štítky z konfigurace.
5. **Instalace** (člověk, `sudo`, nejdřív `--dry-run`): `install.sh` v obou adresářích; ověří soubory proti git blob id zadaného commitu (`--sha`, `--expected`), nainstaluje, zapne jednotku. Pool nejdřív v `shadow`, pak `live`.
6. **Přepnutí jobů.** Až runnery fungují, nastav `runners.control` (např. `["self-hosted","Linux","tovarna-ctl"]`) a `runners.gate`, `tovarna sync`, spusť `tovarna doctor`. `gate` ≠ `control` ≠ `deploy` (jiný uživatel / host).
7. **Zpět.** Vrať `runners.*` na hostované štítky a `tovarna sync`; `install.sh --uninstall` odstraní jednotky.

## Hranice důvěry (pevně, ne konfigurace)

- Pool **nikdy** neobslouží štítek řídicího ani nasazovacího runneru (`ctlLabel`, `deployLabel` jsou povinné; bez nich pool nevznikne) ani štítek mimo `baseLabels` + štítky repa; porovnání bez ohledu na velikost písmen.
- Každý job běží pod vlastním jednorázovým uživatelem v transientní jednotce, JIT konfigurace jen v prostředí, token jen přes stdin a jen root.
- Hook řídicího runneru je allow-list (repo, výchozí větev, dvojice soubor workflow + událost; `pull_request*` nikdy). Další dvojice jen v datech projektu: `servers.ctlRunner.extraAllow`.
- Brána na vlastním serveru: viz `docs/rozhodnuti/BRANA-RUNNER.md` (jednorázový runner, jiný uid, root-owned Node, bez tajemství).

Nic z toho se nespouští samo ani z testů (žádná síť, žádný systemd).

## Časovač vlaku a pulse (T4b)

Obojí je **volitelné** a běží z kódu snapshotu Dispečera (`server.prefix` + `packageDir`), proto obě sekce vyžadují `server` v konfiguraci. Bez sekcí `servers.releaseTimer` / `servers.pulse` se nerenderuje nic a vše běží jako dřív.

**Časovač vydání** (`servers.releaseTimer`, výchozí `enabled: false`). Systemd časovače na serveru spouštějí kapitána (hodinový slot v minutě `captainSlotMinute`), okno nasazení (`windowHours`) a událostního kapitána (`captainEventMinutes`) přes `workflow_dispatch`; GitHub `schedule:` nespouští nic. Postup:

1. `servers.releaseTimer: { "enabled": false }` + `server` → `tovarna sync` vytvoří `deploy/server/release-timer/` (sedm jednotek, `install.sh`, README). Cron v `captain.yml` / `window.yml` zůstává, nic se nemění.
2. Token (fine-grained, jen tento repozitář, *Actions: write*) root/uživatel časovače, mode 600, do `<configDir>/token`. Uživatel časovače **nesmí** být uživatel runneru ani zakázaný uživatel (`forbiddenUser`).
3. `install.sh --dry-run`, pak instalace člověkem (`sudo`). Časovač si ověř v logu jednotek.
4. Teprve potom `enabled: true` + `tovarna sync`: workflow `captain.yml` a `window.yml` se vyrenderují **bez** bloku `schedule:` (značky `TIMER-CRON-BEGIN/END`). `tovarna doctor` hlásí chybu `release-timer-cron`, pokud je časovač zapnutý a cron zůstal, a varování `release-timer-hours`, když `windowHours` nepokrývá hodinu z `windows.deploy`.
5. Zpět: `enabled: false` + `tovarna sync` (cron se vrátí), `install.sh --uninstall`.

Oznámení o selhání jednotky jdou jen přes adaptér `notify` (přihlašovací údaje z `EnvironmentFile=-<notifyEnvFile>`, výchozí `<configDir>/dispatch.env`).

**Pulse** (`servers.pulse`, výchozí `enabled: true`, jen pozorování). Jednotka `…-pulse-probe` po deseti minutách zapíše do deníku, zda kapitán, okno, tap a rutiny Dispečera běžely v rytmu (`ok|pozde|mrtvy|neznamy`); nic neřídí a neoznamuje. Čte stav Dispečera jen pro čtení (`BindReadOnlyPaths`), má vlastní `StateDirectory`. Instalace ručně dle `deploy/server/pulse/README.md` (bez `install.sh`; čtení tokenu `githubTokenFile`, strop `maxApiCalls`, retence `retentionDays`).

**Zpráva o čekání runnerů** (`core/runners/wait-report-cli.mjs`): výchozí repo = `project.repo`, bez sítě v testech.

Příznaky `tovarna init --release-timer` / `--pulse` jsou zatím jen programové (`runInit({ releaseTimer, pulse })`); v `bin/tovarna.mjs` chybí (`bin/` není v `touches` zadání #149) — navazující zadání.


## Tři způsoby, jak spustit Dispečera (T6c)

`dispatch.mode` v `tovarna.config.json` říká, kdo spouští `tovarna dispatch tick` (hledání práce a start sessions). Právě jeden z nich; doctor (`dispatch-mode`) odmítne `actions` spolu se sekcí `server` i nainstalovaný `dispatch-tick.yml` mimo režim `actions`.
`tovarna init --dispatch actions|server|manual` zapíše volbu (`server` přidá i sekci `server`). Rozhodnutí a protokol stavu: `docs/rozhodnuti/T6c-dispecer-actions.md`.

| | **server** (`dispatch.mode: server`) | **actions** (`dispatch.mode: actions`) | **manual** (`dispatch.mode: manual`) |
|---|---|---|---|
| Co spouští tick | systemd časovač každých 15 min (:03, :18, :33, :48) | naplánovaný workflow `dispatch-tick.yml`, `dispatch.actions.cron` (výchozí `*/15 * * * *`, UTC) | nic; spustíš `tovarna dispatch tick` sám |
| Náklad | vlastní server (Oracle Free = 0 Kč); minuty Actions nic | minuty Actions: ≈ 2 900 běhů / měsíc při 15 min × 1–2 min = **2 900–5 800 min**; Free 2 000, Pro/Team 3 000, veřejný repozitář a self-hosted runner 0 (tabulka podle cronu: rozhodnutí T6c) | 0 |
| Rychlost reakce | tick do 15 min; příkazy bota do 1 min | tick do `cron` + zpoždění GitHubu (typicky minuty, ve špičce víc); minimum 5 min | podle toho, kdy to spustíš |
| Příkazový kanál bota (`/pause`, `/limit`, `/strop`, `/veto`) | ano (jednotka `-dispatch-bot`, každou minutu) | **ne** (žádný proces mezi běhy; pozastavení = `dispatch.actions.mode: shadow` commitem nebo zakázání workflow) | ne |
| Podpis Recenzenta B (démon s klíčem) | ano | **ne** (kód Recenzenta B se nevydá, B se spouští jen s `chat-ok`) | ne |
| Měření týdenního využití (sonda `-dispatch-usage`) | ano | **ne** (hlídání tokenů počítá jen z ledgeru) | ne |
| Pulse (mrtvý muž), časovač vlaku, runner pool, řídicí runner | ano (volitelně, oddíly výše) | **ne** — to jsou serverové věci; vlak běží dál na `schedule` v `captain.yml` / `window.yml` | ne |
| Stav mezi běhy | disk serveru | `actions/cache` + marker; po ztrátě **shadow, dokud člověk nespustí workflow s `confirm_state=true`** | disk, kde to spouštíš |
| Tajemství sessions / notify | soubory v `<configDir>` (600) | environment secret `TOVARNA_DISPATCH_ENV` (řádky `dispatch.env`), volitelně `TOVARNA_DISPATCH_GITHUB_TOKEN` | proměnné prostředí |
| Přepnutí na ostro | soubor `dispatch-mode` = `live` | `dispatch.actions.mode: live` (commit) + jednou `confirm_state` | `dispatch-mode` |

### Instalace režimu `actions`

1. `tovarna init --dispatch actions` (nebo ručně `"dispatch": { "mode": "actions" }`), nastav `files.dispatch` (data Dispečera: Routines, limity) a `adapters.sessions`.
2. V repozitáři vytvoř GitHub environment `tovarna-dispatch` (jméno: `dispatch.actions.environment`) a v něm secret `TOVARNA_DISPATCH_ENV` — řádky `NAME=value` (id a tokeny Routines podle `adapterOptions`, přihlašovací údaje notify), stejný obsah jako `dispatch.env` na serveru, jedna hodnota na řádek. Doporučeno i `TOVARNA_DISPATCH_GITHUB_TOKEN` (fine-grained PAT jen tento repozitář: Issues write, Pull requests / Contents / Actions / Statuses / Checks read) — bez něj štítky zapsané workflow nespustí další workflowy.
3. `tovarna sync` vykreslí `.github/workflows/dispatch-tick.yml` (i s `schedule`; šablona `tovarna-start` ho nese bez cronu a bez tohoto kroku se nespouští sám); `tovarna doctor --online` ověří prostředí a secret.
4. Spusť workflow jednou ručně s `confirm_state=true` (první stav neexistuje, bez potvrzení běží tick jen jako shadow). Pak běží sám podle cronu; `dispatch.actions.mode` je `shadow`, dokud ho v commitu nepřepneš na `live`.
5. Interval a minuty: `dispatch.actions.cron`. Soukromý repozitář na Free/Pro/Team: `*/30 * * * *` nebo pracovní okno (např. `*/15 5-19 * * 1-5`), jinak limit minut přeteče.
6. Zpět na server: `dispatch.mode: server` + sekce `server`, smazat `dispatch-tick.yml` (`tovarna sync`), doctor musí být bez chyby `dispatch-mode`.
