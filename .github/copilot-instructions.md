# Hinweise für KI-Agenten (fhem-cms)

- **Ansprache & Sprache:** Entwickler ist **Stefan** – sprich ihn direkt mit **Stefan** an. Kommunikation immer auf **Deutsch** (präzise, ohne Fülltext).

## 1. Verbindliche Referenzdokumente
Vor Änderungen prüfen:
1. **UI-/Design-Skill:** [`fhem-cms-ui`](./skills/fhem-cms-ui/SKILL.md) (verbindlich für alle Frontend-, UI-, CSS-, Lit- und Widget-Aufgaben).
2. **Architektur & Styleguide:** [`dev-docs/entwicklerdoku_und_styleguides.md`](../dev-docs/entwicklerdoku_und_styleguides.md).
3. **Projektdokumentation & Prozesse:** [`dev-docs/ENTWICKLUNG.md`](../dev-docs/ENTWICKLUNG.md).

**Projekt-Grundsätze:**
- Vision/Roadmap sind Zielbild, keine bestätigten Details. Offene Anforderungen vorab klären und Änderungen in `dev-docs/ENTWICKLUNG.md` festhalten.
- Bestehende Architekturverträge, Sicherheits-, Barrierefreiheits- und Kompatibilitätsregeln bleiben verbindlich. Bestand und Nutzerdaten schrittweise und abwärtskompatibel umstellen; beide [Platzhalter-Schreibweisen](../docs/PLATZHALTER.md) beibehalten.

---

## 2. Coding Guidelines (Verbindliche Arbeitsweise)

1. **Think Before Coding:**
   - Annahmen vor dem Codieren explizit benennen. Bei Unsicherheit oder fehlendem Zugriff (z. B. lokaler Testserver) stoppen, Unklarheit benennen und **Stefan fragen**, statt stillschweigend zu raten.
   - Bei mehreren Interpretationsmöglichkeiten diese kurz vorstellen statt eigenmächtig zu wählen.
2. **Simplicity First:**
   - Minimalen Code schreiben, der das Problem löst – nichts Spekulatives, keine ungefragten Features.
   - Keine Abstraktionen, Flexibilität oder Konfigurierbarkeit für Einmal-Code. Wenn 50 Zeilen reichen, keine 200 schreiben.
3. **Surgical Changes:**
   - Nur anfassen, was für die Aufgabe zwingend nötig ist. Bestehenden Code-Stil exakt übernehmen.
   - Kein ungefragtes Refactoring, Umformatieren oder „Verbessern“ benachbarter Code-Passagen.
   - Nur selbst verursachte ungenutzte Imports/Variablen/Funktionen entfernen; bestehenden Dead Code nur auf ausdrücklichen Auftrag anfassen.
4. **Goal-Driven Execution:**
   - Vor der Implementierung klare Erfolgskriterien definieren. Aufgaben in prüfbare Ziele übersetzen (z. B. erst Test/Reproduktion, dann Fix) und iterieren, bis alle Prüfungen bestehen.

5. **Kontext- und Kostensteuerung:**
   - Unabhängige Issues oder Featurestränge getrennt bearbeiten und ihre Tests/Commits nicht vermischen.
   - Nach einem abgeschlossenen Meilenstein und bei langem, thematisch gewachsenem Chat kurz einschätzen, ob ein neuer Chat den Kontext schlanker und fokussierter hält. Stefan proaktiv darauf hinweisen, aber den laufenden Auftrag nicht ohne seine Entscheidung abbrechen.
   - Bei gewünschtem Chatwechsel eine knappe Übergabe mit Ziel, erledigten Änderungen, offenen Entscheidungen, Branch/Commit, relevanten Dateien und bestandenen/ausstehenden Tests vorbereiten. Keinen neuen Chat als bereits erstellt oder gestartet darstellen; der Agent kann die VS-Code-Chatoberfläche nicht selbst wechseln.
   - Große Dateien, Logs und Toolausgaben nicht vollständig in den Chat übernehmen, wenn gezielte Ausschnitte genügen. Für GitHub-Status kurze `gh api --jq`-Abfragen bevorzugen; interaktive oder lang laufende Watch-Befehle nicht wiederholt offen halten.
   - Einmalige Builds, Tests und Git-Befehle im bestehenden Chat-Terminal ausführen. Keine VS-Code-Taskdefinition/`tasks.json` für einen Einmalbefehl anlegen; Tasks nur für dauerhaft benötigte Dienste oder auf ausdrücklichen Wunsch erstellen.
   - Geänderte Bereiche zuerst mit dem kleinsten passenden Test prüfen. Große Gesamtsuiten pro Änderungslauf höchstens einmal ausführen; nach erfolgreichem Abschluss keine redundanten Volltests starten.

---

## 3. Frontend-Checkliste (Lit, Web Components & UI)
Vor Abschluss jeder Frontend-, UI-, CSS-, Lit- oder Widget-Aufgabe prüfen:
1. **Stack & Kapselung:** Native Web Components mit **Lit** (`LitElement`) und modernen ES-Modulen; Komponenten-CSS im Shadow DOM kapseln. Vorhandene Muster prüfen, bevor neue Abhängigkeiten eingeführt werden.
2. **Tokens & Themes:** Bestehende CSS Custom Properties (`--cms-*`, `--fcui-*`) wiederverwenden; `--fhem-*` nur nutzen, wenn im Projekt definiert. Neue gemeinsame Tokens zentral anlegen. Gespeicherte Nutzergestaltung, Themes und Lesbarkeit erhalten.
3. **Apple-Home-Ästhetik (`fhem-cms-ui`):** Ruhige Flächen, dezentes Glassmorphism, Squircle-Radien, `tabular-nums` und Farbe ausschließlich als semantisches Signal für bestätigte aktive Zustände.
4. **Responsive GridStack-Widgets:** CSS Container Queries (`container-type: inline-size`, `@container`) nutzen, sofern Layout und unterstützte Browser dies zulassen.
5. **Smart-Home-UX & FHEM-Semantik:** Split-Tap, Slider und Detail-Sheets passend einsetzen. FHEM-Readings validieren; bekannte States menschenlesbar darstellen, unbekannte/veraltete Zustände niemals als bestätigt ausgeben.
6. **Einheitliche Auswahl und Dialoge:** Gleichartige Dialoge haben dieselbe Darstellung, Führung und Bedienung. Device- und Readingfelder öffnen ihren Suchdialog direkt ohne zusätzlichen Auswahlbutton. Wo fachlich möglich, dient der kombinierte Device-/Readingdialog der Bedingungsauswahl als gemeinsames Muster; Einheiten und Filter nur anbieten, wenn das Zielfeld sie unterstützt. Bei mehreren Readings zu einem bereits gewählten Device bleibt die Suche auf dieses Device beschränkt. Vorhandene Auswahl, fachliche Einschränkungen, Tastaturbedienung und Abbrechen erhalten.

---

## 4. Perl- & FHEM-Richtlinien (`01_FHEMCMS.pm`)
- `use strict;` und `use warnings;` verwenden; `my`-Variablen im kleinstmöglichen Scope deklarieren.
- Alle FHEM-Device- und Benutzereingaben vor Verarbeitung, Reading-Update oder Logging validieren. Keine Passwörter/API-Keys im Code oder in Logs.
- Keine blockierenden Netzwerkzugriffe (`HttpUtils_NonblockingGet` nutzen). Keine variablen Argumente in interpolierten Shell-Strings.
- Standard-FHEM-APIs (`Log3`, `readingsSingleUpdate`, `readingsBeginUpdate`/`readingsEndUpdate`) verwenden; neue CPAN-Abhängigkeiten vermeiden.
- Internal `VERSION` beim Definieren/Redefinieren aus `FHEMCMS_VERSION` setzen (`-dev` Suffix auf `dev`, stabile SemVer-Version auf `main`).

---

## 5. Git-, Test- & Release-Workflow

| Bereich | Verbindliche Regel |
| :--- | :--- |
| **Arbeitsbranch (`dev`)** | Entwicklung findet auf `dev` statt. **Ein Implementierungs-, Änderungs- oder Testauftrag ist keine Push-Freigabe.** |
| **Lokale Validierung** | Vor jedem Push/Deployment: Perl-Syntax/Tests ausführen und UI/Funktion über den etablierten lokalen Testserver prüfen. Ist der lokale Testserver nicht verfügbar, **nicht** auf eine entfernte `dev`-Instanz ausweichen – Einschränkung melden und Stefan fragen. |
| **Push-Freigabe** | Nach bestandener lokaler Prüfung Ergebnis & Umfang melden und vor Push/Deployment nach `dev` ausdrücklich **Ja/Nein-Freigabe** von Stefan einholen (gilt auch bei notwendigen Zielsystemtests nach Build-Änderungen; dort zuerst Grund, Commits und Zielbranch nennen). |
| **Release (`main`)** | Bestehenden Branch `main` niemals neu anlegen, löschen oder per Force-Push überschreiben. Nur nach ausdrücklichem „Go“ (gibt Umfang aus `Ready to publish` frei) integrieren. Diese Instructions verbleiben auf `dev`, sofern nicht anders beauftragt. |
| **Commits & `CHANGED`** | Kurze, aussagekräftige Commit-Messages inkl. vereinbartem `Co-authored-by`-Trailer und genau einem `Refs #<Nr>`. Funktionale Änderungen als datierte JSON-Datei unter `release-notes/` dokumentieren und mit `python3 scripts/generate_changed.py --validate` prüfen. `CHANGED` und `controls_fhem-cms.txt` erzeugt der Workflow; nicht von Hand ändern. |
| **Kanban-Workflow** | Start: `Ready` -> `In Progress`. Nach Implementierung, lokaler Prüfung und Doku sofort auf `In Review` setzen (bereit zur Abnahme; eine ausstehende Geräte-/FHEM-Prüfung durch Stefan hält das Issue nicht in `In Progress`). |
| **Post-Release (Wiki)** | Nach jedem erfolgreichen `main`-Deployment Stefan ausdrücklich an die Aktualisierung von https://fhem.de erinnern. Vorab [`docs/fhem-cms-fhem-wiki.mediawiki`](../docs/fhem-cms-fhem-wiki.mediawiki) mit dem veröffentlichten Stand abgleichen und **automatisch im VS-Code-Workspace öffnen** (nicht nur verlinken). |
