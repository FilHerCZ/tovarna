# __APP_NAME__

Eine kleine Web-App (PWA) mit **Anmeldung per E-Mail-Link** und **Listen, die mehrere Personen teilen**, auf einer Supabase-Datenbank. Per Link öffnen, auf den Startbildschirm legen.

- Ohne Verbindung zur Datenbank läuft die App im **Demo-Modus** (ein Hinweis und eine Liste nur auf dem Gerät); der Build scheitert deshalb nie.
- `src/core/` — die Logik (ohne Browser, Framework und Netz); eigene Tests: `npm test`
- `src/ui/` — was du siehst (Preact); `src/ui/backend.ts` ist die einzige Stelle, die die Verbindung aufbaut
- `backend/` — die Datenbank: Tabellen, Regeln, wer was sieht (Row Level Security), Demodaten, Tests der Regeln. Siehe `backend/README.de.md`
- `npm run dev` zum Ausprobieren, `npm run build` zum Bauen, `npm run check:manifest` prüft die Installation der App

## Mit deiner Datenbank verbinden (einmalig)

1. Lege kostenlos ein Projekt auf supabase.com an und führe darin die Migration aus `backend/supabase/migrations/` aus (SQL-Editor oder `supabase db push` im Ordner `backend/`).
2. Öffne in Supabase **Authentication → URL configuration** und trage die Adresse deiner App bei den erlaubten Weiterleitungsadressen ein (der Link in der E-Mail führt dorthin zurück).
3. Kopiere `.env.example` nach `.env` und fülle `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` aus (der **Publishable**-Key; Project settings → API keys).
4. `npm run dev`.

## Schlüssel

In die App gehören nur die Projektadresse und der **öffentliche** Schlüssel. Der geheime Schlüssel (`sb_secret_…`, älterer Name `service_role`) und Zugriffstokens (`sbp_…`) umgehen alle Regeln: Lege sie nie in der App, in `.env`, diesem Repository oder einem Chat ab. Die App lehnt einen geheimen Schlüssel ab, und der Geheimnis-Scan der Fabrik schlägt bei einem Fund fehl.

- Fehler: Ein unbehandelter Fehler zeigt eine Meldung mit dem Knopf **Fehler melden** (vorbefülltes GitHub-Issue, die App sendet selbst nichts). Setze `REPORT_REPO` in `src/ui/config.ts`.
- Zahlungen: Setze `PAYMENT_LINK` in `src/ui/config.ts` auf einen Stripe Payment Link, dann erscheint der Knopf **Bezahlen** (ohne Server, ohne geheimen Schlüssel).
