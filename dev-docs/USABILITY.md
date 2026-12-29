# Usability-Leitfaden für fhem-cms

Dieser Leitfaden überträgt die UX-Vorgaben auf die Architektur von `fhem-cms`. Die verbindlichen Gestaltungsregeln stehen im [Styleguide](./entwicklerdoku_und_styleguides.md) und im [fhem-cms-ui-Skill](../.github/skills/fhem-cms-ui/SKILL.md).

---

## 1. Kernprinzipien

1. **Systemstatus erkennen:** Lade-, Verbindungs-, Entwurfs-, Erfolgs- und Fehlerzustände werden zeitnah und verständlich angezeigt. Unbekannte oder veraltete Werte (`stale`) werden niemals wie bestätigte Live-Werte dargestellt.
2. **Vorhersehbare Abläufe:** Aktionsbeschriftungen benennen das Ergebnis; Navigation, Dialoge, Bedienelemente und Zustandsdarstellungen verhalten sich über alle Widgets hinweg konsistent.
3. **Fehler vermeiden:** Eingaben werden verständlich beschriftet und validiert. Abbruch, Rückmeldung und Bestätigungsdialoge schützen vor unbeabsichtigtem Datenverlust.
4. **Schrittweise Komplexität:** Hauptansichten zeigen nur die nötigen Informationen. Erweiterte Einstellungen werden im Dialog geordnet angeboten.
5. **Bestandsschutz:** Neue Funktionen dürfen gespeicherte Layouts, Konfigurationen, beide Platzhalter-Schreibweisen und Berechtigungsprüfungen nicht stillschweigend brechen.

---

## 2. Verbindliche UX-Regeln

### Bearbeiten, Vorschau und Live-Bedienung
* **Modus-Trennung:** Bearbeitungsmodus, Vorschau (`?mode=preview`) und Live-Ansicht müssen visuell und funktional unterscheidbar bleiben. Ein sichtbarer Entwurfsstatus macht Änderungen gegenüber dem Live-Stand nachvollziehbar.
* **Schreibschutz:** Steuerungswidgets lösen im Bearbeitungsmodus und in Vorschauen keine realen FHEM-Befehle aus.
* **Rückmeldung bei Aktionen:** Eine sofortige visuelle Reaktion darf den bestätigten FHEM-Zustand nicht vortäuschen (während der Anfrage als ausstehend markieren). Erfolg gilt erst nach Rückmeldung; bei Fehlern wird der tatsächliche Zustand neu geladen.
* **Sofortige Wirkung & Destruktive Aktionen:** Asset-Uploads und -Löschungen wirken unabhängig vom Entwurf (sichtbarer Hinweis). Destruktive Aktionen erläutern ihre konkrete Auswirkung und verlangen den festgelegten Bestätigungsdialog (inkl. Verwendungsprüfung).

### Touch, Tastatur und responsive Darstellung
* **Touch-Ziele:** Alle interaktiven Flächen sind mindestens **48 × 48 CSS-Pixel** groß. Kernaktionen sind ohne Hover mit Maus, Touch und Tastatur erreichbar.
* **Fokus & Semantik:** Tastaturfokus (`:focus-visible`) ist immer sichtbar. Status wird niemals allein über Farbe vermittelt (immer kombiniert mit Symbol, Text oder Rahmen).
* **Responsive Layout:** Phone-, Tablet- und Desktop-Ansichten werden geprüft. Auf schmalen Ansichten ist kein horizontales Seiten-Scrolling nötig. Ziehen und Slider dürfen das vertikale Scrollen nicht versehentlich blockieren oder Werte verstellen.

### Lesbarkeit, Kontrast und Sicherheit
* **Kontrast (WCAG 2.2 AA):** Mindestens `4.5:1` für normalen Text und `3:1` für großen Text.
* **Skalierung:** Ein automatisches Einpassen darf Inhalte nicht unlesbar klein machen (Mindestschrift `12 px` bei Kompakt-Widgets).
* **Vorschauen & Texte:** Formatierungsoptionen zeigen eine Vorschau mit dem aktuellen Wert (Beispieldaten werden als solche gekennzeichnet). Gerätewerte und Nutzereingaben werden ausschließlich als Text gerendert (`textContent`).

### Fehler & Verbindungsabbruch
* **Verständliche Meldungen:** Fehler nennen den betroffenen Vorgang und den nächsten sicheren Schritt (keine rohen Stacktraces oder Tokens).
* **Offline-Verhalten:** Bei Verbindungsverlust bleiben alte Werte als veraltet markiert; nach Wiederverbindung wird der aktuelle Stand neu geladen. Ein fehlgeschlagener Speichervorgang darf nicht als Erfolg erscheinen.

---

## 3. Abnahme-Checkliste für UI-Änderungen

Bei neuen Features oder UI-Anpassungen sind die zutreffenden Punkte im zugehörigen GitHub-Issue zu prüfen:

- [ ] **Responsive:** Desktop, Tablet und Phone geprüft; kein horizontales Scrollen und keine abgeschnittenen Inhalte.
- [ ] **Bedienbarkeit:** Kernaktionen mit Maus, Touch und Tastatur erreichbar; sichtbarer Fokus und mindestens `48 × 48` CSS-Pixel Touch-Ziele.
- [ ] **Zustände:** Laden, Erfolg, Fehler, leere Daten, Verbindungsabbruch, Wiederverbindung und veraltete Werte (`stale`) geprüft.
- [ ] **Modi:** Bearbeiten, Vorschau und Live geprüft; keine FHEM-Befehle im Editor/Preview, keine Verwechslung von Draft und Live.
- [ ] **Sicherheit:** HTML-Sanitizer, FHEMWEB-Rechte und CSRF-Schutz aktiv; keine ungeschützten DOM-Updates mit `innerHTML`.
- [ ] **Kompatibilität:** Bestehende Konfigurationen, Raster und Platzhalter bleiben unverändert; Regressionstests (`t/35_schema5_scaling.test.js`) sind grün.
