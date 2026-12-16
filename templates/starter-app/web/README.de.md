# __APP_NAME__

Eine kleine Web-App (PWA): per Link öffnen, zum Home-Bildschirm hinzufügen, und nach dem ersten Besuch funktioniert sie auch ohne Internet.

- `src/core/` — die Logik (ohne Browser und Framework), mit eigenen Tests: `npm test`
- `src/ui/` — was du siehst (Preact); die einzige Stelle, die den Browser anfasst
- `public/manifest.webmanifest` und `public/sw.js` — Installation auf dem Home-Bildschirm und Offline-Modus
- `npm run check:manifest` — prüft, ob sich die App installieren lässt (Symbole, Farben, Service Worker)
- `npm run dev` zum Ausprobieren, `npm run build` zum Bauen
- Fehler: Ein unbehandelter Fehler zeigt eine Meldung mit der Schaltfläche **Fehler melden** (vorausgefülltes GitHub-Issue, die App sendet selbst nichts). `REPORT_REPO` in `src/ui/config.ts` setzen
- Zahlungen: setze `PAYMENT_LINK` in `src/ui/config.ts` auf einen Stripe Payment Link, dann erscheint ein **Bezahlen**-Knopf (ohne Server und geheimen Schlüssel; siehe `docs/platby.md`).
