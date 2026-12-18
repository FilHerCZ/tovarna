# __APP_NAME__

A small web app (PWA) with **sign-in by e-mail link** and **lists shared between people**, on top of a Supabase database. Open it from a link, add it to the home screen.

- Without a database connection the app runs in **demo mode** (a notice and a list that stays on the device); the build never fails because of it.
- `src/core/` — the logic (no browser, no framework, no network); it has its own tests: `npm test`
- `src/ui/` — what you see (Preact); `src/ui/backend.ts` is the only place that creates the connection
- `backend/` — the database: tables, the rules who sees what (row level security), demo data, tests of the rules. See `backend/README.en.md`
- `npm run dev` to try it, `npm run build` to build it, `npm run check:manifest` checks the installation of the app

## Connect it to your database (once)

1. Create a free project at supabase.com and run the migration of `backend/supabase/migrations/` in it (SQL editor, or `supabase db push` from `backend/`).
2. In Supabase open **Authentication → URL configuration** and add the address of your app to the allowed redirect addresses (the link in the e-mail leads back there).
3. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (the **publishable** key; Project settings → API keys).
4. `npm run dev`.

## Keys

Only the project address and the **public** key belong into the app. The secret key (`sb_secret_…`, older name `service_role`) and access tokens (`sbp_…`) skip all the rules: never put them into the app, `.env`, this repository or a chat. The app refuses a secret key, and the secret scan of the factory fails when one appears.

- Errors: an unhandled error shows a message with a **Report the error** button (prefilled GitHub issue, nothing is sent by the app). Set `REPORT_REPO` in `src/ui/config.ts`.
- Payments: set `PAYMENT_LINK` in `src/ui/config.ts` to a Stripe Payment Link to show a **Pay** button (no server, no secret key).
