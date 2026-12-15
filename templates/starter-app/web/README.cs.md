# __APP_NAME__

Malá webová appka (PWA): otevřeš ji z odkazu, přidáš na plochu a po první návštěvě funguje i bez internetu.

- `src/core/` — logika (bez prohlížeče a frameworku), má vlastní testy: `npm test`
- `src/ui/` — to, co vidíš (Preact); jediné místo, které sahá na prohlížeč
- `public/manifest.webmanifest` a `public/sw.js` — instalace na plochu a režim bez internetu
- `npm run check:manifest` — zkontroluje, že jde appku nainstalovat (ikony, barvy, service worker)
- `npm run dev` pro vyzkoušení, `npm run build` pro sestavení
- Chyby: neošetřená chyba ukáže hlášku s tlačítkem **Nahlásit chybu** (předvyplněné issue na GitHubu, appka sama nic neposílá). Nastav `REPORT_REPO` v `src/ui/config.ts`
- Platby: nastav `PAYMENT_LINK` v `src/ui/config.ts` na Payment Link ze Stripe a zobrazí se tlačítko **Zaplatit** (bez serveru a bez tajného klíče; viz `docs/platby.md`).
