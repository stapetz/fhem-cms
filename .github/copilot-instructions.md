# Projekt-Instruktionen: fhem-cms

## 1. Sprache, Kommunikation & Arbeitsweise
- **Entwickler:** Stefan. Kommunikation immer auf Deutsch, präzise und ohne Fülltext.
- **Surgical Changes:** Keine Sammel-Edits an unbeteiligten Dateien. Große Dateien (`FHEM/01_FHEMCMS.pm`, `fcui-runtime.js`) niemals komplett einlesen (immer gezielt suchen und abschnittsweise max. 120 Zeilen lesen).
- **Keine Altlasten:** Keine `.bak`-Dateien im Repo ablegen. Lokale Entwicklungskonfigurationen (`.fhem-cms-dev.local.json`, lokale Dev-Docs) bleiben über `.git/info/exclude` streng lokal.

## 2. Git-Workflow, Issues & Releases
- **Branches:** `dev` ist der Arbeitsbranch, `main` der stabile Release-Branch.
- **Push-Sperre:** Niemals `git push` oder ein Deployment ohne ausdrückliche Ja/Nein-Freigabe von Stefan ausführen. Vor jedem Push `git pull --rebase --autostash`.
- **Commits:** Jeder inhaltliche Commit gehört zu genau einem Issue und endet auf `Refs #<Nr>` (`Closes #<Nr>` nur beim `main`-Release). Bei KI-Commits Trailer ergänzen:
  `Co-authored-by: Copilot <223556219+Copilot@https://github.com>`
- **Generierte Dateien (nicht manuell editieren):**
  - `controls_fhem-cms.txt` wird vom GitHub-Workflow erzeugt.
  - `CHANGED` wird aus `release-notes/YYYY-MM-DD-<kennung>.json` (nur ASCII, max. 79 Spalten, Felder: `date`, `version`, `title`, `changes`) generiert.
- **main-Release:** Nur auf ausdrückliches „Go“. Release-Branch vom aktuellen `main` erstellen und ausschließlich freigegebene Commits per `cherry-pick` übernehmen (kein `dev`-Merge). Nach dem `main`-Push genau einen kompakten deutschen Forumstext (nur Neuerungen mit Versionsnummer, ohne Installationsanleitung) im Chat ausgeben.

## 3. Sicherheits- & Architektur-Grundsätze
- **Vertrauensgrenze:** Das Frontend ist nicht vertrauenswürdig. Alle Eingaben, Schemata, Pfade und Berechtigungen werden serverseitig in Perl validiert.
- **FHEMWEB-Integration:** Keine eigene Benutzerverwaltung oder CORS-Freigaben. Authentifizierung (`allowed`), CSRF-Prüfung (`fwcsrf`) und Rechte liegen bei FHEMWEB.
- **Sanitizing & XSS:** Fremde Texte, Readings und Fehlermeldungen ausschließlich als Text (`textContent`) rendern, niemals per `innerHTML`. Freies HTML und Richtext durchlaufen strikte Allowlists in Frontend und Backend.
- **Keine externen CDNs:** Alle JS-/CSS-Bibliotheken (Lit, GridStack, Leaflet, mpegts.js) werden lokal gebündelt ausgeliefert.

## 4. Pflicht-Preflight vor jedem Commit
1. JS-Syntax: `find www -name "*.js" -exec node --check {} +`
2. Kein bare `'lit'`-Import im Frontend-Code.
3. Perl-Syntax: `perl -I FHEM -c FHEM/01_FHEMCMS.pm`
4. Build-Check: `npm run build:check` (und `npm run build`, falls `widget-tree-contract.json` oder Abhängigkeiten geändert wurden).
5. Release-Notes-Check: `python3 scripts/generate_changed.py --validate`
6. Tests: Passende `node --test t/*.test.js`, `prove -I FHEM t/*.t` sowie Browser-Regressionen (`node --test t/35_schema5_scaling.test.js`) ohne Konsolenfehler ausführen.
