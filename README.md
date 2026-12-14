# tovarna

Deutsch: [README.de.md](README.de.md)

## Instalace

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/FilHerCZ/tovarna)

Klikni na odznak: otevře se Codespace (prohlížeč, funguje i na tabletu), po startu se v terminálu sám spustí průvodce a zeptá se, do kterého repozitáře továrnu nainstalovat. Nic neinstaluješ u sebe. Kdyby terminál zavřel, spusť ho znovu: `node scripts/setup/codespace-start.mjs`.

Alternativy:

- **Z příkazové řádky** (Node 22+, `gh auth login`): `npx github:FilHerCZ/tovarna setup` v kořeni cílového repozitáře.
- **Přes AI agenta**: řekni mu „nainstaluj tovarnu podle [INSTALL.md](INSTALL.md)“.

Co budeš potřebovat (účty, tokeny, odhad času): [`docs/instalace.md`](docs/instalace.md). Krok za krokem v Codespace a na tabletu: [`docs/instalace-codespace.md`](docs/instalace-codespace.md).

Privátní, znovupoužitelná továrna FilHerCZ: zadání jako GitHub issue → Claude Code session → draft PR → review → merge → nasazení.

Vznikla z interní továrny jednoho z našich projektů a dál se vyvíjí jako samostatný produkt.
Vrstva „Chat“ (zadání, review, hlídka; stejná pro Claude Project i ChatGPT Project): [`docs/chat/README.md`](docs/chat/README.md), zapnutí `tovarna init --chat`.

**Pulpit** (T10e): jedna stránka s průvodcem, živým checklistem a tím, co se právě děje (en/cs, funguje i na mobilu). Na webu `https://<owner>.github.io/<repo>/tovarna/` (deploy adaptér `pages`, stránku nasazuje workflow `deploy-pages` do slotu `tovarna/`), nebo u sebe: `npx tovarna ui` → `http://localhost:3000` (poslouchá jen na 127.0.0.1, stav čte přes tvoje přihlášení `gh`, jen čtení). Podrobnosti: [`docs/pulpit.md`](docs/pulpit.md).

Přehled, co se při instalaci stane a kdo co dělá (průvodce / AI / ty) a proč: `tovarna overview` (stav hotovo / zbývá: `tovarna overview --status`), generovaná sekce v [`docs/instalace.md`](docs/instalace.md).

Instalace bez terminálu (šablona repa „tovarna-start“: Use this template → formulář → checklist): [`docs/zacatecnik.md`](docs/zacatecnik.md).

Instalace jako průvodce: `tovarna setup` (návod a tabulka účtů v [`docs/instalace.md`](docs/instalace.md); `--plan` jen vypíše kroky).

## Licence

Tovarnu můžeš zdarma používat, upravovat a sdílet pro vlastní potřebu, i ve firmě; nesmíš ji ale prodávat jako konkurenční produkt nebo službu. Každá verze se po 2 letech od vydání stává MIT.

Text: [LICENSE](LICENSE) (Functional Source License, FSL-1.1-MIT). Hlášení zranitelností: [SECURITY.md](SECURITY.md), přispívání: [CONTRIBUTING.md](CONTRIBUTING.md).
