[Čeština](README.md) · [Deutsch](README.de.md)

# tovarna

## Installation

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/FilHerCZ/tovarna)

Klicke auf das Badge: Ein Codespace öffnet sich (im Browser, funktioniert auch auf dem Tablet). Nach dem Start läuft im Terminal von selbst der Assistent und fragt, in welches Repository die Fabrik installiert werden soll. Du installierst nichts bei dir. Falls das Terminal sich schließt, starte es erneut: `node scripts/setup/codespace-start.mjs`.

Alternativen:

- **Über die Kommandozeile** (Node 22+, `gh auth login`): `npx github:FilHerCZ/tovarna setup` im Stammverzeichnis des Ziel-Repositorys.
- **Über einen KI-Agenten**: Sag ihm „installiere die tovarna nach [INSTALL.md](INSTALL.md)“.

Was du brauchen wirst (Konten, Tokens, Zeitschätzung): [`docs/instalace.md`](docs/instalace.md). Schritt für Schritt im Codespace und auf dem Tablet: [`docs/instalace-codespace.md`](docs/instalace-codespace.md).

Private, wiederverwendbare Fabrik von FilHerCZ: Aufgabe als GitHub-Issue → Claude-Code-Session → Draft-PR → Review → Merge → Deployment.

Sie entstand aus der internen Fabrik eines unserer Projekte und wird als eigenständiges Produkt weiterentwickelt.
Die „Chat“-Schicht (Aufgaben, Review, Wache; dieselbe für Claude Project und ChatGPT Project): [`docs/chat/README.md`](docs/chat/README.md), aktivieren mit `tovarna init --chat`.

**Dashboard** (T10e): eine Seite mit Anleitung, Live-Checkliste und dem, was gerade passiert (en/cs, funktioniert auch auf dem Handy). Im Web unter `https://<owner>.github.io/<repo>/tovarna/` (Deploy-Adapter `pages`, die Seite wird vom Workflow `deploy-pages` in den Slot `tovarna/` deployt) oder bei dir lokal: `npx tovarna ui` → `http://localhost:3000` (hört nur auf 127.0.0.1, liest den Status über deine `gh`-Anmeldung, nur lesend). Details: [`docs/pulpit.md`](docs/pulpit.md).

Überblick darüber, was bei der Installation passiert und wer was macht (Assistent / KI / du) und warum: `tovarna overview` (Stand erledigt / offen: `tovarna overview --status`), generierter Abschnitt in [`docs/instalace.md`](docs/instalace.md).

Installation ohne Terminal (Repo-Vorlage „tovarna-start“: Use this template → Formular → Checkliste): [`docs/zacatecnik.md`](docs/zacatecnik.md).

Installation als Assistent: `tovarna setup` (Anleitung und Kontentabelle in [`docs/instalace.md`](docs/instalace.md); `--plan` gibt nur die Schritte aus).

## Lizenz

Du kannst Tovarna kostenlos für den eigenen Bedarf nutzen, ändern und weitergeben, auch in einer Firma; als Konkurrenzprodukt oder -dienst verkaufen darfst du sie nicht. Jede Version wird 2 Jahre nach der Veröffentlichung zu MIT.

Text: [LICENSE](LICENSE) (Functional Source License, FSL-1.1-MIT). Sicherheitslücken melden: [SECURITY.md](SECURITY.md), mitwirken: [CONTRIBUTING.md](CONTRIBUTING.md).
