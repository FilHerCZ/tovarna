# __APP_NAME__

Malá webová appka (PWA) s **přihlášením odkazem z e-mailu** a **seznamy sdílenými mezi lidmi**, nad databází Supabase. Otevřeš ji z odkazu a přidáš na plochu.

- Bez připojení k databázi appka běží v **ukázkovém režimu** (hláška a seznam jen v zařízení); build kvůli tomu nikdy nespadne.
- `src/core/` — logika (bez prohlížeče, frameworku a sítě); má vlastní testy: `npm test`
- `src/ui/` — co vidíš (Preact); `src/ui/backend.ts` je jediné místo, kde vzniká připojení
- `backend/` — databáze: tabulky, pravidla, kdo co vidí (row level security), ukázková data, testy pravidel. Viz `backend/README.cs.md`
- `npm run dev` ji vyzkouší, `npm run build` ji postaví, `npm run check:manifest` zkontroluje instalaci appky

## Připojení k tvé databázi (jednou)

1. Založ zdarma projekt na supabase.com a spusť v něm migraci z `backend/supabase/migrations/` (SQL editor, nebo `supabase db push` ze složky `backend/`).
2. V Supabase otevři **Authentication → URL configuration** a přidej adresu své appky mezi povolené adresy pro přesměrování (odkaz v e-mailu vede zpátky tam).
3. Zkopíruj `.env.example` do `.env` a vyplň `VITE_SUPABASE_URL` a `VITE_SUPABASE_PUBLISHABLE_KEY` (**publishable** klíč; Project settings → API keys).
4. `npm run dev`.

## Klíče

Do appky patří jen adresa projektu a **veřejný** klíč. Tajný klíč (`sb_secret_…`, starší název `service_role`) a přístupové tokeny (`sbp_…`) obcházejí všechna pravidla: nikdy je nedávej do appky, `.env`, tohoto repa ani do chatu. Appka tajný klíč odmítne a sken tajemství továrny při jeho nálezu selže.

- Chyby: nezachycená chyba ukáže hlášku s tlačítkem **Nahlásit chybu** (předvyplněné issue na GitHubu, appka sama nic neposílá). Nastav `REPORT_REPO` v `src/ui/config.ts`.
- Platby: nastav `PAYMENT_LINK` v `src/ui/config.ts` na Stripe Payment Link a objeví se tlačítko **Zaplatit** (bez serveru, bez tajného klíče).
