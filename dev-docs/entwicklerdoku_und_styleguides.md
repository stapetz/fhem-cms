# UI/UX Styleguide & Komponentenvertrag (FCUI)

Dieser Styleguide definiert die verbindlichen Design-, Layout- und Interaktionsregeln für alle bestehenden und künftigen Widgets, Dialoge und Editoren in `fhem-cms`.
*   **Visuelle Gestaltung & Ästhetik:** [fhem-cms-ui-Skill](../.github/skills/fhem-cms-ui/SKILL.md) (führend für Farben, Flächen, Radien und Typografie).

---

## 1. Themes & Oberflächen (Liquid Glass)

*   **Theme-Vererbung:** Alle Widgets nutzen ausschließlich geerbte `--cms-*`-Variablen (`--cms-surface`, `--cms-frame`, `--cms-icon-color`, `currentColor`). Farben dürfen beim Initialisieren **nicht** per `getComputedStyle` ausgelesen oder eingefroren werden, damit Live-Themewechsel (Hell, Dunkel, OLED, Catppuccin, Liquid Glass) ohne Remount wirken.
*   **Liquid Glass:** `.tile` übernimmt Transparenz, Blur und Glanz dynamisch aus den Seiteneinstellungen. Innere Unterflächen bleiben dezent transparent (keine doppelten deckenden `--cms-surface`-Ebenen in Tabellenköpfen oder SVG-Stationen).
*   **Icons:** FHEM-Icons werden als einfarbige CSS-Maske (`mask-image`) gezeichnet, damit sie in jedem Theme lesbar bleiben.

---

## 2. Typografie & Inhaltsanpassung

*   **Responsive Basisschrift (`widgetTypographyCss`):** Der Custom-Element-Host ist ein `inline-size`-Container. Innerhalb des Shadow-DOMs gilt `font-size: clamp(1rem, 4.5cqi, 1.5rem); line-height: 1.35`.
*   **Kompakt-Widgets (`widget-content-fit.js`):** Wert, Schalter, Taster und Status-Symbol skalieren ihren Inhalt messend auf mindestens `90 %` der knapperen Achse (Mindestschrift `12 px`).
*   **Titel & Untertitel:**
    *   Widgettitel stehen im normalen Fluss oben links, nutzen die verfügbare Breite und dürfen umbrechen (Bedienelemente wie Zeitraum-Selects stehen bei Graphen darunter).
    *   Optionaler Untertitel (`1–64` Zeichen) bleibt auch ohne Titel sichtbar.
*   **Mobile Darstellung:** Im mobilen Hochformat (`< 600 px` bzw. Touch-Geräte) wachsen Kacheln mit ihrem Inhalt (`height: auto`), statt interne Scrollbars zu erzwingen. Einfache Smart Cards stehen ab `360 px` paarweise nebeneinander.

---

## 3. Interaktion, Touch & Barrierefreiheit

*   **Mindest-Touchfläche:** Alle klick-/antippbaren Elemente (Buttons, Inputs, Pins, Schließen-X, Editor-Werkzeuge) müssen mindestens **48 × 48 sichtbare CSS-Pixel** groß sein (bei Freeform-Skalierung `--cms-freeform-scale` kompensieren).
*   **Tastatur & Fokus:** Alle Kernaktionen sind ohne Hover per Tastatur erreichbar und zeigen einen deutlichen Fokusring (`:focus-visible`).
*   **Semantische Farben:**
    *   **Amber:** Licht / Dimmer
    *   **Orange-Rot:** Heizung
    *   **Blau / Cyan:** Kühlung / Klima / Wasser
    *   **Grün:** Bestätigte Sicherheits-/OK-Zustände (nicht pauschal für generische „An“-Schalter!)
    *   **Gelb / Rot:** Warnungen / Alarm / niedrige Batterie (`<= 20 %`)
    *   **Neutral:** Inaktive, unbekannte oder veraltete (`stale`) Zustände. Status wird niemals allein über Farbe vermittelt.
*   **Kontrast:** Mindestens `4.5:1` für normalen Text und `3:1` für großen Text (WCAG 2.2 AA).

---

## 4. Gemeinsame UI-Bausteine (Pflichtverwendung)

Eigene Nachbauten von Buttons, Pickern oder Dialog-Headern sind unzulässig:

1.  **Schließen-X (`js/close-button.js`):** Einheitliches 48×48px SVG-X oben rechts (`showCmsModal`, `styleCloseButton`, `closeButtonCss`). Nutzt immer den Cancel-Pfad (Dirty-/Busy-Schutz) und schließt bei verschachtelten Dialogen nur die oberste Ebene.
2.  **Info- & Aktions-Buttons (`js/widget-design.js`):** `createWidgetIconButton('info' | 'actions', label)` + `widgetIconButtonCss` (28px SVG-Kreis, 48×48px Touchfläche).
3.  **Einheiten-Eingabe (`js/unit-input.js`):** Freitextfeld (max. 16 Zeichen, leer = keine Einheit) + umbrechende Vorschlagsbuttons (`unitSuggestions`, `unitInputCss`). Kein `<datalist>` oder Dropdown für freie Einheiten.
4.  **Farbauswahl:** Nativer Browser-Farbwähler (`<input type="color">`). Transparenz bei Bedarf als separate Checkbox.
5.  **Picker:**
    *   Geräte: `js/device-picker.js` (Tabelle mit Suche & Spaltenfiltern).
    *   Readings: `js/reading-picker.js` (Inline-Teilstringsuche direkt unter dem Feld).
    *   Icons: `js/icon-picker.js` | Platzhalter: `js/placeholder-picker.js` | Medien: `js/asset-manager.js` (`services.pickAsset`).
6.  **Datum & Zeit (`js/date-display.js`):** Formatierung ausschließlich über `formatDateDisplay` (`TT.MM.JJJJ` bzw. `TT.MM.JJJJ HH:mm:ss` in `Europe/Berlin`).
7.  **Seitenweite Befehls-Meldung:** Schreibende Dienste zeigen nach Übergabe eines Set-Befehls 4 Sekunden lang einen roten Hinweis links unten (Device, Befehl, Wert, ausstehende Bestätigung).

---

## 5. Layout-Modi, Editor & Grundriss-Pins

### Raster & Freeform
*   **Editor-Werkzeuge (`.cms-widget-tools`):** Einblendung erst nach Auswahl per Klick/Tap oder Tastatur (nicht allein durch Hover). Immer einzeilig außerhalb des Widget-Inhalts (`fitWidgetTools`), Knöpfe mindestens 48×48px.
*   **Freeform & Smart Guides:** Canvas (`200–7680` px), Fangraster (`1/5/10/20` px), Smart Guides innerhalb `5` Canvas-Pixeln. Pfeiltasten verschieben um `1 px` (mit Shift um `10 px`), `Alt` deaktiviert Raster/Guides während des Ziehens.

### Grundriss- & Pin-Modus (`renderAsPins`)
*   **Darstellung (`cms-pin-badge`):** Proportional eingepasstes Hintergrundbild (`contain`), optionale Abdunklung (`0–50 %`).
    *   **Kreis (`36×36 px`):** Nur Status-Icon (ohne ausgewählte Werte).
    *   **Pille (`32 px` Höhe):** Icon + 1 Wert + Einheit (`tabular-nums`).
    *   **Multi-Pille (`32 px` Höhe):** Ab 2 Werten mit `1×12 px` Trenner.
    *   *Wichtig:* Die unsichtbare Interaktionsfläche bleibt mindestens **48 × 48 CSS-Pixel** groß, ohne Nachbar-Pins zu überdecken. Im mobilen Hochformat werden statt Pins normale Karten gestapelt.
*   **Interaktion (`pin-gesture.js`):**
    *   Schalter/Taster: Tap `< 400 ms` schaltet direkt (nur bei bekanntem, aktuellem Zustand), Hold `>= 400 ms` öffnet die vollständige Widget-Karte.
    *   Alle anderen Pins & Tastatur/Screenreader: Öffnen die vollständige Widget-Karte direkt.
    *   Bewegung `> 6 px` bricht die Geste ab.
*   **Icons & Werte (`pin-readings.js`):** Zeigt nur explizit ausgewählte (`showOnPin`) oder Standard-Livequellen (Wert, Thermostat-Istwert). Ohne konfiguriertes Icon wird kein Platzhalter-Symbol gerendert.

### Container-Verbund (Schema 7)
*   Container (`cms-widget-container`) organisieren Kind-Widgets in benannten Slots (`header`, `content`, `footer`) als Flusslayout (`1–12` Spalten, `40–2000 px` Höhe) oder frei positioniert (`x, y` in `0–2000 px`). Im Smartphone-Hochformat greift immer das einspaltige Flusslayout.
