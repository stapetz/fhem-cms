---
applyTo: "www/fhem-cms/**/*.{js,css,html}"
---

# Frontend- & UI-Vorgaben (FCUI / Lit)

## 1. Imports, Web Components & Build
- **Kein Bundler beim Endanwender:** Niemals `import ... from 'lit'` schreiben. `LitElement`, `html`, `css`, `unsafeCSS` ausschließlich aus `../js/fcui-runtime.js` (bzw. `./fcui-runtime.js`) importieren.
- **Custom Elements:** Immer mit `if (!customElements.get('...')) { customElements.define(...); }` absichern.
- **Shadow DOM:** Im `constructor()` niemals `this.attachShadow()` aufrufen. Externe Style-Imports in `static styles = css`...`` zwingend in `unsafeCSS(...)` wrappen.
- **Lifecycle & Live-Updates:** Bei `disconnectedCallback()` alle Timer, Observer und WebSocket-Abonnements sauber bereinigen. Laufende Fetch-Requests per `AbortController` abbrechen. Reine Reading-Updates aktualisieren nur betroffene DOM-Knoten/Attribute ohne Remount.

## 2. Verbindliche UI-Helfer (keine Eigenbauten)
- **Visuelle Gestaltung:** `.github/skills/fhem-cms-ui/SKILL.md` ist führend.
- **CSS-Tokens:** Ausschließlich `--cms-*` Variablen verwenden (`--cms-surface`, `--cms-frame`, `--cms-icon-color`, `--cms-freeform-scale`). Keine Farben per `getComputedStyle` einfrieren, damit Themewechsel (inkl. Liquid Glass) live wirken.
- **Datum & Zeit:** Immer `formatDateDisplay` aus `www/fhem-cms/js/date-display.js` nutzen (`TT.MM.JJJJ` bzw. `TT.MM.JJJJ HH:mm:ss` in `Europe/Berlin`).
- **Buttons & Dialoge:**
  - Info-/Aktions-Buttons: `createWidgetIconButton('info'|'actions', label)` und `widgetIconButtonCss` aus `js/widget-design.js`.
  - Schließen-Buttons: `closeButtonCss` / `styleCloseButton` aus `js/close-button.js` (48×48px SVG-X oben rechts).
  - Modale Dialoge: `showCmsModal(dialog)` aus `js/modal-dialog.js`.
  - Einheiten-Felder: `unitSuggestions(input)` und `unitInputCss` aus `js/unit-input.js` (Freitext max. 16 Zeichen + Vorschlagsbuttons, kein `<datalist>`).
  - Farben: Nativer `<input type="color">` (Transparenz ggf. als separate Checkbox).
  - Picker & Assets: `js/device-picker.js`, `js/reading-picker.js`, `js/icon-picker.js`, `js/placeholder-picker.js` und `services.pickAsset()` aus `js/asset-manager.js` verwenden.

## 3. Layout, Touch & Barrierefreiheit
- **Touch-Ziele:** Alle interaktiven Elemente (Buttons, Inputs, Pins, Close-X) müssen mindestens **48 × 48 sichtbare CSS-Pixel** groß sein (ggf. `--cms-freeform-scale` kompensieren).
- **Widget-Konfigurationsdialoge:** Enthalten immer eine inaktive Live-Vorschau der echten Komponente über `collectWidget()`, senden niemals FHEM-Befehle und speichern nur nach explizitem Klick auf „Speichern“ (als Entwurf).
- **Semantische Farben:** Nur für fachlich gesicherte Zustände (Amber = Licht, Orange-Rot = Heizung, Blau/Cyan = Klima/Wasser, Grün = OK/Sicher, Gelb/Rot = Warnung/Alarm). Unbekannte/veraltete Werte (`stale`) bleiben neutral und werden textlich/visuell markiert (nicht als `0` oder `off` raten).

## 4. Safari / WebKit-Pflichtregeln
- **Flexbox in Dialogen:** In Containern mit inhaltsabhängiger Höhe (`height: fit-content`) niemals `flex: 1` nutzen (kollabiert in WebKit auf 0px). Immer `flex: 0 1 auto` verwenden.
- **Timer-Kontext:** Native Timer immer im globalen Kontext aufrufen (`globalThis.setTimeout`, `globalThis.clearTimeout`), niemals als Methode einer Klasseninstanz.
- **Selection im Shadow DOM:** `getComposedRanges` und `Selection.setBaseAndExtent` statt `removeAllRanges`/`addRange` verwenden.
