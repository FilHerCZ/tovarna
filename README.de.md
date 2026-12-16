# tovarna

**Tovarna ist eine KI-Softwarefabrik:** Du beschreibst eine Idee, eine KI-Session baut sie als Pull Request, du prüfst und mergst ihn, und sie wird deployt. Zum Start brauchst du keinen Fachjargon.

[English](README.md) · [Čeština](README.cs.md) · Deutsch

## Start in 5 Minuten

Der einfachste Weg braucht kein Terminal und nichts auf deinem Rechner:

1. Öffne die Vorlage [moodal-sro/tovarna-start](https://github.com/moodal-sro/tovarna-start) und klicke auf **Use this template**, damit entsteht dein eigenes Repository.
2. Öffne in deinem neuen Repository **Issues**, wähle **Start the factory** (englisch) und beantworte die 3 kurzen Fragen.
3. GitHub Actions richtet alles ein und schreibt eine Checkliste in dieses Issue.
4. Arbeite die Checkliste ab (sie zeigt, was erledigt ist, was offen ist und wer es macht).
5. Öffne das Dashboard, beschreibe, was deine App können soll, und die Fabrik übernimmt den Rest.

Details für Einsteiger: [`docs/zacatecnik.md`](docs/zacatecnik.md) (vorerst auf Tschechisch).

## Was du bekommst

- **Dashboard**: eine Seite mit Anleitung, Live-Checkliste und dem, was gerade passiert, auch auf dem Handy ([`docs/pulpit.md`](docs/pulpit.md)).
- **Einrichtungs-Checkliste**, die zeigt, was erledigt ist, was offen ist und wer es macht: Assistent, KI oder du.
- **Kostenlose Vorschau** des Ergebnisses, bevor du dich auf etwas festlegst.
- **Von der Idee zu Aufgaben**: Du schreibst in einfachen Worten, was die App können soll, und die Fabrik macht daraus kleine, prüfbare Aufgaben.
- **Hilfe und Rückgängig**: ein eingebautes Hilfeformular, und jede Änderung kommt als Draft-Pull-Request, den du ablehnen kannst.
- **Schutz von Geheimnissen**: Tokens gehören nicht ins Repository, und die Einrichtung prüft das.
- **Updates**: Neue Versionen der Fabrik holst du mit `tovarna sync` in dein Projekt.

## Was es kostet

Tovarna selbst darfst du kostenlos nutzen (siehe Lizenz). Der Betrieb braucht ein KI-Abonnement mit seinen Limits und GitHub-Actions-Minuten. Preise stehen hier nicht, weil sie sich ändern; das Dashboard hat eine Karte „Was kostet das“ mit aktuellen Links, beschrieben in [`docs/pulpit.md`](docs/pulpit.md).

## Erweiterte Installation

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/moodal-sro/tovarna)

- **Codespaces**: Klicke auf das Badge. Ein Codespace öffnet sich im Browser (funktioniert auch auf dem Tablet), im Terminal startet von selbst ein Assistent und fragt, in welches Repository installiert werden soll. Falls sich das Terminal schließt, starte `node scripts/setup/codespace-start.mjs`. Schritt für Schritt: [`docs/instalace-codespace.md`](docs/instalace-codespace.md).
- **Kommandozeile** (Node 22+, `gh auth login`): Führe `npx github:moodal-sro/tovarna setup` im Stammverzeichnis des Ziel-Repositorys aus (`--plan` gibt nur die Schritte aus).
- **KI-Agent**: Sag ihm „installiere tovarna nach [INSTALL.md](INSTALL.md)“.

Was du brauchen wirst (Konten, Tokens, Zeitschätzung): [`docs/instalace.md`](docs/instalace.md). Überblick, was passiert und wer was macht: `tovarna overview`. Die optionale „Chat“-Schicht (Aufgaben, Review, Wache): [`docs/chat/README.md`](docs/chat/README.md).

## Lizenz

Du darfst Tovarna kostenlos für den eigenen Bedarf nutzen, ändern und weitergeben, auch in einer Firma. Als Konkurrenzprodukt oder -dienst verkaufen darfst du sie nicht. Jede Version wird 2 Jahre nach der Veröffentlichung zu MIT.

Text: [LICENSE](LICENSE) (Functional Source License, FSL-1.1-MIT). Sicherheitslücken melden: [SECURITY.md](SECURITY.md), mitwirken: [CONTRIBUTING.md](CONTRIBUTING.md).

## Autor

Erstellt von **Filip Hemerka** ([LinkedIn](https://www.linkedin.com/in/hemerka/)), betrieben von Mood Al s.r.o. Mit KI in Prag gebaut.

## Unterstützen

Wenn dir tovarna Zeit spart, kannst du die Entwicklung über [GitHub Sponsors](https://github.com/sponsors/moodal-sro) unterstützen. Danke!
