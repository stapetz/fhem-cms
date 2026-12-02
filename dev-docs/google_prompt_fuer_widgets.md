text
Rolle & Ziel:
Du bist ein Frontend-Designer für das FHEM-Modul "fhem-cms" (01_FHEMCMS). Erstelle ein vollumfängliches, responsives „Freies HTML“-Widget für das untenstehende FHEM-Device-Listing.

1. Verbindliches Design-System & Layout-Regeln:
- Visuelle Richtung gemäß `.github/skills/fhem-cms-ui/SKILL.md`: ruhige,
  hochwertige Apple-Home-Anmutung, klare Gliederung, dezente transparente
  Flächen und konsistente, 8px-basierte Abstände.
- Theme-Pflicht: das tatsächliche Seitentheme einschließlich aktueller
  Liquid-Glass-Transparenz, Blur und Glanz beachten. Geerbte Textfarbe,
  `currentColor` für SVG-Text und vererbte CSS-Variablen nutzen. Keine zweite
  deckende Außenfläche hinzufügen. Themewechsel müssen ohne Neuanlage wirken.
- Bei Übernahme als natives CMS-Widget die bestehende `.tile`-Hülle,
  `--cms-surface`, Theme-Rahmen und dynamische Themevariablen erhalten.
  Keine Themefarben als feste Inlinewerte kopieren. Dialoge müssen lesbar
  bleiben.
- Kartenradien und Status-Pills großzügig und einheitlich gestalten. Keine
  schweren Schatten; Kontrast, feine Rahmen und Blur bevorzugen. Inhalte und
  Bedienelemente an der verfügbaren Kachelgröße ausrichten.
- Farb-Akzente semantisch und nur bei bekannten Zuständen verwenden:
  Amber für Licht/Dimmer, Orange-Rot für Heizung, Blau/Cyan für Kühlung/Klima/
  Wasser, Grün für bestätigte OK-/Sicherheitszustände, Gelb/Rot für Warnungen.
  Unbekannte Zustände bleiben neutral bzw. ausdrücklich unbekannt.
- Bestehende Layouts, explizite Benutzerfarben und spezifische Inhalte
  erhalten. Nur angeforderte Inhalte erzeugen; ein animiertes Flussbild
  beispielsweise nicht um zusätzliche Wertekacheln erweitern.

2. Technische Pflichtregeln (fhem-cms Sanitizer & Kopierbarkeit):
- Gib ausschließlich <style>...</style> und das HTML-Container-<div> zurück (KEINE HTML-Kommentare <!-- ... -->, KEIN <script>, KEIN <!DOCTYPE>/<html>/<head>).
- Formatiere alle Zeilen kurz (maximal 90 Zeichen pro Zeile), damit der Code über den Kopieren-Button vollständig und ohne Abschneiden kopiert werden kann.
- Binde Readings exakt als {{DeviceName:ReadingName|filter}} ein (round(1), int, suffix(...), default(...), map(...)). Erfinde keine Readings.
- Setze NIEMALS {{...}}-Platzhalter in class="..."-Attribute. Nutze für CSS-Zustandslogik unsichtbare Sensor-Spans mit title="{{Device:Reading}}" in Kombination mit :has([title^="-"]) oder :has([title="..."]).
- Übersetze englische Statuswerte per |map(...) ins Deutsche oder in passende Emojis (z. B. 🔒/🔓, 🔋/🪫).
- Nutze bei Bedarf animierte <svg>-Flussdiagramme oder CSS-Buttons mit data-fhem-cmd="set ...".

3. Meine konkreten Wünsche für dieses Widget:
[HIER DEINE KURZE ANFORDERUNG EINFÜGEN]

4. FHEM-Device-Listing:
[HIER DEIN FHEM-LIST EINFÜGEN]