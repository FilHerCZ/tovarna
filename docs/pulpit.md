# Pulpit továrny (T10e, #259)
Jedna statická stránka na dvou místech: na GitHub Pages (`https://<owner>.github.io/<repo>/tovarna/`, bez terminálu) a lokálně přes `tovarna ui` (`http://localhost:3000`).
Bez build kroku, bez závislostí a bez CDN (vanilla JS, jeden CSS), mobil first, přepínač en/cs, barvy továrny (sage #6B9080, cream #F6F4E8, nikdy fialová).
## Obrazovky
1. **Průvodce**: co se děje, 🤖 továrna / 🧠 AI / 👤 ty a proč, animovaný tok zadání → AI → kontrola → náhled (čisté CSS). Funguje i bez `status.json`, třeba otevřený z disku.
2. **Checklist**: živý stav (✅ ⬜ ⚠️ ⚪), u nedokončeného kroku tlačítko „Udělat teď“ (odkaz na přesnou stránku GitHubu), kdo, proč, minuty.
3. **Co se teď děje**: lidské věty z `core/human/status.mjs` (#257) pro otevřená zadání a změny + „Otevři svoji appku“.
## Pulpit v3 (T28e, #471)
Po instalaci se dá schválit změna a zadat další věc bez obrazovek GitHubu; akce jsou jen **odkazy** na místo stávající mechaniky (stránka nic nezapisuje, jen kopíruje text do schránky).
- **Čeká na tebe** (pruh nahoře na každé obrazovce): změny ve stavu review, otázky `waiting`, otevřené návrhy pravidel z retra (`pulpit.rules`: číslo, odkaz, věta o příčině z katalogu; T20c #483), výběr vzhledu. Nic nečeká = klidná věta.
- **Pulpit** (`#desk`): detail změny (lidská věta o počtu souborů z katalogu `ui`, kontroly testy / recenze / vzhled, ✅ jen když to továrna ověřila, jinak „tady se neví“), „Schválit a zveřejnit“ = stránka změny na GitHubu, „Poslat zpět AI“ = poznámka zkopírovaná do komentáře. Formulář nápadu, „Zeptej se“ (odkaz na poradce + shrnutí bez tajemství) a chybová karta (číslo + odkaz na issue `tovarna:failure`, co udělat). Výběr vzhledu (2 návrhy) se ukáže jen s `pulpit.looks`; zatím je nic nezapisuje.
- **Nastavení** (`#settings`): výměna kódu (záložka Secret), Codex, strop (stránka Právě teď), lidé, pozastavení (řádek `/tovarna pauza` do řídicího issue). „Moje projekty“ čeká na backend #468.
- `status.json` má volitelné pole `pulpit` (`core/ui/pulpit.mjs`, uzavřená množina: odkazy jen na github.com, `ask` jen na prompt poradce, `codex` jen `CODEX_URL`). Karta „Prošlo napoprvé“ má volitelný `retro.trend` (4 týdny: zastavení a kola oprav, jen čísla). `?demo=1` vykreslí vzorový `demo-status.json`. Testy kontrol (`checks`) token workflow bez `checks: read` neověří: zůstanou „tady se neví“; lokálně `tovarna ui` je ukáže.
## Kde se bere `status.json`
- **Pages:** workflow `deploy-pages` spustí úlohu `ui-status` (`scripts/workflows/ui-status.mjs`). Ta zkopíruje soubory stránky (`ui/`) do složky `adapterOptions.deploy-pages.uiDir` (výchozí `.tovarna/ui`) v checkoutu a vedle nich zapíše `status.json`. Soubory se **nikdy necommitují**; adaptér `deploy-pages` složku zkopíruje do webu jako `tovarna/`. Token workflow čte jen `contents`, `issues`, `pull-requests`; co jím ověřit nejde (environmenty, secrets, ruleset, práva), zůstane ⚠️, nikdy falešné ✅.
- **Obnova bez commitu:** po každém běhu workflow „Setup checklist“, který nebyl push (denně, změna štítků, ruční běh), se `deploy-pages` spustí znovu (`workflow_run`) a stránka dostane čerstvý stav. Push spouští `deploy-pages` sám.
- **Lokálně:** `tovarna ui [--port N]` spočítá stejný dokument přes `gh` s právy přihlášeného člověka (jen GET), cache 15 s, a servíruje ho na `127.0.0.1` jako `/status.json`. Server nemá jinou cestu než soubory stránky a `/status.json`, odmítá cizí `Host` a zápisy.

## Secret, Pomoc, náklady (T10f, #260)
- **Skladač secretu** (záložka Secret, `ui/js/composer.js`): pro zapnuté role (z dispatch dat, jen u `claude-routines`) políčka id (`trig_…`) a token (`sk-ant-…`) → hotový text `ROUTINE_<ROLE>_ID=…` / `_TOKEN=…` pro secret `TOVARNA_DISPATCH_ENV` + tlačítko „Otevřít nastavení secretů“. **Čistě v prohlížeči**: žádné síťové volání, žádné ukládání (ani localStorage), `autocomplete=off`, po zkopírování se políčka vymažou; rozepsané hodnoty přežijí překreslení jen v proměnné. Kontrola tvaru je bez odeslání (hodnota s mezerou nebo zalomením je chyba, jinak by přidala řádek do secretu).
- **Pomoc** (záložka Pomoc): otevře formulář `help.yml` (#257 / #264), pokud ho projekt má; jinak nové issue s předvyplněným titulkem.
- **Kolik to stojí**: karta bez cen; GitHub zdarma pro veřejné repo, Claude Pro/Max nutný, co znamená veřejné repo; odkazy na oficiální stránky (`COST_LINKS` v `core/ui/extras.mjs`).
- `status.json` nese navíc `secrets` (jen JMÉNA proměnných, nebo `null`), `help.url`, `costs`. Starší dokument bez nich se vykreslí dál.

## Schéma `status.json` (verze 1)
`{ v, generatedAt, source: workflow|local, language, progress: {done,total}, items: [{ id, who: auto|ai|user, state: done|todo|unknown|manual, optional, minutes, url|null, text: {en,cs: {what, why, risk?}} }], activity: [{ kind: issue|pr, number, url, status, text: {en,cs: {text}} }], app: { url|null }, secrets: null | { name, url, roles: [{ role, idName, tokenName }] }, help: { url }, costs: { github, claude } }`.
Veřejný dokument: jen uzavřená množina polí (`validateStatus` v `core/ui/status.mjs` odmítne jakékoli další), žádné tajemství, žádné přihlašovací jméno, **žádný název issue** (jen číslo, odkaz a věta o stavu). Hodnota podobná tokenu dokument zneplatní. Stránka: 

## Známá omezení
- Deploy adaptér `pages` publikuje web projektu (`dir`) a vedle něj pulpit (`tovarna/`). Projekt **bez webu** (T10j, #284) zveřejní aspoň pulpit: když složka `dir` chybí nebo je prázdná a existuje složka pulpitu (`uiDir`), vznikne web jen z `tovarna/`. Bez webu i bez pulpitu se běh přeskočí (zelený).
- Šablona začátečníka má `deploy: pages` (`BEGINNER.deploy`, T10j): obsahuje `deploy-pages.yml` a `setup --ci` Pages zapne sám (krok `pages`), takže pulpit se zveřejní i bez terminálu.
