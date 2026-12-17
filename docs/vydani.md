# Vydání verze (tag, který uživatelé pinují)

Workflowy, které `tovarna init` / `tovarna setup` zapíšou do cílového repa, volají tovarnu přes tag ve **veřejném** repu `moodal-sro/tovarna`. **Dokud tag (a GitHub Release) ve veřejném repu neexistuje, každý takový workflow v cílovém repu spadne** (a `tovarna doctor --online` hlásí `online-pin`).

## Nový postup (T11a, #262): dvě repa

| repo | role |
|---|---|
| `FilHerCZ/tovarna-dev` (dnešní soukromé repo; přejmenování provede Chat nebo Filip po sloučení T11a) | vývoj, issues, PR, CI, **příprava** vydání (`tag.mjs`) |
| `moodal-sro/tovarna` (veřejné, licence FSL-1.1-MIT) | jen čistý snímek bez historie + **tagy a Release**; workflowy projektů pinují `moodal-sro/tovarna@vX.Y.Z` |

**Tagy jsou jen ve veřejném repu.** V `tovarna-dev` se tag nevytváří; skripty tvoří snímek ze zadaného commitu (`--from <commit>`, nebo ze štítku, pokud lokálně existuje).

1. V `tovarna-dev`: zelené CI na `main`, `package.json` › `version` = vydávaná verze, napsaný text vydání (soubor, např. `release-notes.md`) s povinnou sekcí `## Pro uživatele` (viz níže).
2. Kontrola a plán vydání (jen čte): `node scripts/release/tag.mjs --version X.Y.Z --sha <commit> --notes release-notes.md --lang cs`. **Bez sekce „Pro uživatele“ v textu vydání skript vydání odmítne** (exit 1, nevypíše žádné příkazy).
3. Čistý snímek: `node scripts/release/publish-public.mjs --tag vX.Y.Z --from <commit> --out <prázdná-složka> --notes release-notes.md` (`--dry-run` jen zkontroluje a nic nevytvoří).
   - Povinné kontroly před snímkem (nález = exit 1, vypíšou se jen místa, nikdy hodnoty): secret-scan celého snímku; žádný text ani název souboru s názvem soukromého upstreamu mimo seznam povolených souborů (`ALLOWED_ORIGIN_FILES` v `publish-public.mjs`: prázdný seznam; `docs/dorovnani.md` je ve `publish-exclude.txt`); žádné `import/`; všechny příkazy `coupling-check` z `.github/workflows/ci.yml` zelené; `package.json` › `version` = tag; text vydání má sekci „Pro uživatele“.
   - Živý test (T22b, #442): vydání projde jen s úspěšným během „E2E · Live profiles“ na `main` pro **všechny profily** a **stejný commit** (nebo novější, kde se nezměnilo nic v `templates/`, `actions/`, `.github/workflows/tovarna-*`); jinak exit 1 a příkaz, jak test spustit. Nouzově `--skip-live-test "<důvod, aspoň 10 znaků>"`; důvod skript zapíše do poznámek vydání (`*.live-skip.md`). Test běží i každou neděli večer.
   - Výsledek: složka s **jedním commitem** „tovarna vX.Y.Z“ (bez historie, datum = datum zdrojového commitu) a anotovanými tagy `vX.Y.Z` a `vX`.
   - Skript **nic nepushuje, nezakládá repo ani Release**: jen vypíše příkazy.
4. Příkazy z výpisu spustí vlastník po schválení Filipem (pořadí: push `main`, push tagů, **až potom** `gh release create`; Release je nutný, protože workflow `update` čte `releases/latest`, samotný tag nestačí).
5. Ověření: v projektu, který pinuje `vX.Y.Z`, spusť `tovarna doctor --online`; `online-pin` už nesmí hlásit chybu.
6. **Průvodce (T42, #511):** poslední vypsaný příkaz `node scripts/release/check-pages.mjs --tag vX.Y.Z` musí být zelený (`/wizard/` = 200 a `version.json` = vydaná verze; nasazuje `pages.yml` na Release / tag). Červený = vydání není hotové; skript vypíše `gh workflow run pages.yml …`.

Veřejné repo je vždy jen poslední snímek (`git push --force origin main`); historie je v `tovarna-dev`. Plný tag `vX.Y.Z` se nepřesouvá nikdy, pohyblivý `vX` ano.

## Živý test před vydáním (T22a, #420)

- Spuštění: Actions → „E2E · Live profiles“ → Run workflow na `main` (vstup `profiles` = `all` nebo čárkou oddělené profily, `ref` = tag, který vykreslené workflowy pinují; prázdný = verze checkoutu). Potřebuje secret `E2E_TOKEN` (soukromé repo `FilHerCZ/tovarna-e2e`, rotace v `tovarna.secret-rotation.json`).
- Výsledek je jeden komentář v issue „Živý test“ (aktualizuje se) + souhrn běhu: profil → job → stav → odkaz. Zelené je jen `success`; `skipped`, chybějící job a `timeout` zelené nejsou.
- Pád profilu: otevři odkaz na běh v `tovarna-e2e`, oprav šablonu v `tovarna-dev` (typicky chybějící tag `ref` ve veřejném repu = „action not found“) a spusť jen ten profil (`profiles=<profil>`). `ios-swift` se přeskočí, dokud `runners.macos` není v `tovarna.config.json`.
- Větve `e2e/*` v `tovarna-e2e` starší než 7 dní maže každý běh sám; token (PAT) vyprší 2027-03-15, `tovarna doctor` hlásí blížící se rotaci.

## Starý postup (jen tag v jednom repu; platil do T11a)

Popis níže (odkud se ref bere, příkazy `git tag` / `git push`) platí dál pro význam tagů; příkazy z `tag.mjs` se po T11a spouštějí **nad snímkem** ve veřejném repu, ne v `tovarna-dev`.

## Odkud se ref bere

| Co | Hodnota | Zdroj |
|---|---|---|
| ref ve vykreslených workflow cílového repa (`…/.github/workflows/tovarna-*.yml@v0.1.0`) | `v` + `version` z `package.json` | `core/init/init.mjs:19` (`defaultRef`), dosazení do `__TOVARNA_REF__` v `core/init/workflows.mjs:56`, šablony `templates/workflows/*.yml` (např. `window.yml:58`) |
| ref akcí a reusable workflow uvnitř tovarny (`…/actions/setup@v0`) | pohyblivý tag hlavní verze `v<major>` | `.github/workflows/*.yml` (např. `tovarna-batch.yml:72`) a `actions/**` |

Obojí se vydává naráz: plný tag `vX.Y.Z` (nepřesouvá se) a pohyblivý `vX` (po každém vydání ukáže na stejný commit).

## Postup

1. Na `main` musí být zelené CI a `package.json` › `version` musí být vydávaná verze (`X.Y.Z`).
2. Plán a kontrola (jen čte; potřebuje `git fetch origin main` a volitelně `gh`):

   ```bash
   git fetch origin main
   node scripts/release/tag.mjs --notes release-notes.md   # verze z package.json, commit = origin/main
   node scripts/release/tag.mjs --version 0.1.0 --sha <commit> --notes release-notes.md --lang cs
   ```

   Skript ověří: verze je `X.Y.Z`; všechny odkazy tovarny na sebe (`@v0`) odpovídají pohyblivému tagu; výchozí ref vykreslených workflow (`package.json`) = vydávaný tag; commit je zelený (check runs přes `gh api`, **nejde-li ověřit, neprojde**); plný tag ještě neexistuje. Při jakémkoli problému nevypíše žádný příkaz (exit 1).
3. Příkazy, které skript při zeleném stavu vypíše (pro `0.1.0` a commit `<sha>`) spustí vlastník repa až po schválení:

   ```bash
   git fetch origin main
   git tag -a v0.1.0 <sha> -m "tovarna 0.1.0"
   git tag -f -a v0 <sha> -m "tovarna v0 -> 0.1.0"
   git push origin v0.1.0
   git push --force origin v0
   ```

4. Ověření: v projektu, který pinuje `v0.1.0`, spusť `tovarna doctor --online`; `online-pin` už nesmí hlásit chybu.

## Text vydání: povinná sekce „Pro uživatele“ (T12c)

Každé vydání (GitHub Release u tagu `vX.Y.Z`) **musí** mít v popisu sekci s nadpisem `## Pro uživatele` (anglicky `## For users` se bere také). Píše se lidskou řečí pro někoho, kdo nezná kód: co je nového, co se opravilo, jestli musí něco udělat. Bez zkratek, bez čísel PR, 3–8 krátkých odrážek.

```markdown
## Pro uživatele
- Továrna ti teď sama napíše, když vyjde nová verze.
- Opravená chyba, kvůli které se někdy nezavřel úkol po sloučení.
- Nic dalšího dělat nemusíš.

## Technicky
(odkazy na PR, změny pro vývojáře; tuhle část workflow nepřebírá)
```

Týdenní workflow `update` v projektu (`templates/workflows/update.yml` → `tovarna-update.yml`) vezme z nejnovějšího vydání (`GET /repos/moodal-sro/tovarna/releases/latest`, bez tokenu) **jen tuto sekci** (nejvýš 3 000 znaků, HTML se zneškodní, zmínky `@jméno` se rozbijí) a vloží ji do úkolu „Nová verze továrny“. Vydání bez sekce se do projektů pošle taky, ale úkol řekne, že popis chybí, a odkáže na stránku vydání: **je to chyba vydání, ne uživatele**.

Sekci vynucuje `tag.mjs` (a `publish-public.mjs`): vydání, jehož text ji nemá, se odmítne.

### Jak se verze dostane do projektu

| cesta | co je potřeba | výsledek |
|---|---|---|
| výchozí (amatér) | nic navíc | jeden úkol „Nová verze továrny: vX.Y.Z“ s changelogem a odkazem „upravit soubor“ u každého workflow, které se mění; po úpravě se úkol sám zavře při dalším běhu |
| volitelná | tajemství `TOVARNA_UPDATE_TOKEN` (PAT nebo token GitHub App s právem měnit soubory a workflowy) | hotový pull request `tovarna/update-vX.Y.Z` s changelogem; slučuje člověk; při selhání spadne zpět na úkol |
| terminál / Codespace | – | `tovarna sync --ref vX.Y.Z` |

**Proč výchozí cesta není PR:** `GITHUB_TOKEN` workflowu nesmí měnit soubory v `.github/workflows/` (GitHub to odmítne a žádné `permissions:` to nezmění; je to samostatné právo `workflows`, které tomuto tokenu nelze dát). Aktualizace tovarny mění právě tyto soubory (pin `@vX.Y.Z`), takže PR bez dalšího přístupu nejde. PAT / GitHub App je pro amatéra moc kroků, proto je jen volitelný.

### Ruleset tagů

`docs/workflows.md` (sekce Připnutí) počítá s rulesetem tagů `v*` (zákaz smazání a přepsání). Pohyblivý `vX` se ale přesouvá: ruleset proto musí dovolit správci (bypass pro vlastníka), jinak `git push --force origin v0` selže. Plný tag `vX.Y.Z` se nepřesouvá nikdy.

## Soukromé repo tovarny

Reusable workflow a akce z **soukromého** repa jde z jiných repozitářů volat jen když to dovolí jeho nastavení: `moodal-sro/tovarna` → Settings → Actions → General → **Access** → „Accessible from repositories owned by …“ (vlastník repa nebo organizace, podle toho, kam repo patří).

- Repo **organizace** nemůže použít soukromé repo **uživatele** (osobního účtu) — tam to nejde nastavit. Cílové repo musí patřit témuž vlastníkovi, nebo musí být tovarna veřejná (případně v téže organizaci).
- Nastavení Access zpřístupní repo i jeho akce; bez něj workflow v cílovém repu padá na „repository not found“ i když tag existuje.
- Tag to nenahradí: i veřejně viditelný tag soukromého repa cizí repo nenačte.

## Co hlásí doctor

`online-pin` (chyba): tag `vX.Y.Z`, který workflow pinuje, v repu tovarny neexistuje. Hláška říká, že chybí **tag ve moodal-sro/tovarna** (nejde o token) a co udělat; u soukromého repa připomíná i to, že GitHub na repo, které přihlášení nevidí, odpovídá také 404.
