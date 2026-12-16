# Entwickler-Dokumentation: FHEM Custom UI Framework (FCUI)

Dieses Dokument definiert die vollständige Architektur, die Implementierungs-Standards und die Schnittstellen-Spezifikationen für das *FHEM Custom UI Framework (FCUI)*. Dieses Framework dient als hochperformante, responsive und interaktive Alternative zu bestehenden FHEM-Frontends (wie FTUI).

Dieses Dokument ist für die zukünftige Entwicklung und das Refactoring von fhem-cms
führend. Es beschreibt das Zielbild; bestehende Funktionen und Daten werden
schrittweise und unter Wahrung ihrer Kompatibilität umgestellt. Die
[Entwicklungsdokumentation](./ENTWICKLUNG.md) beschreibt den bisherigen Stand,
Sicherheitsanforderungen und den Entwicklungs- und Freigabeprozess. Die folgenden
Codebeispiele sind Implementierungsmuster und dürfen bestehende Sicherheitsprüfungen
nicht ersetzen.

Für neue visuelle Gestaltungsentscheidungen ist der
[fhem-cms-ui-Skill](../.github/skills/fhem-cms-ui/SKILL.md) führend. Die
konkreten Architektur-, Barrierefreiheits-, Sicherheits- und
Kompatibilitätsverträge dieses Styleguides bleiben verbindlich.

---

### Einheitliche Farbauswahl

Alle bestehenden und zukünftigen Widgets und Editoren verwenden für frei
wählbare Farben den nativen Browser-Farbwähler (`input type="color"`), wie
das Anzeigeinstrument. Keine eigene vorgeschaltete Farbpalette oder ein
abweichender Farbdialog. Der Dialog kann je nach Browser und Betriebssystem
unterschiedlich aussehen. Transparenz und semantische Farbvorschläge bleiben
bei Bedarf als ausdrücklich beschriftete zusätzliche Optionen verfügbar;
gespeicherte Farben und Abbruchverhalten bleiben erhalten. Farbfelder benötigen
eine zugängliche Beschriftung und mindestens 48 × 48 CSS-Pixel.

### Einheitliche Geräteauswahl und Titeloption

Geräteauswahldialoge in bestehenden und künftigen Widgets orientieren sich am
Thermostat: Tabelle mit Device, Alias, Typ, Raum und übergeordnetem Kanal,
Suche über alle Spalten sowie kombinierbare Spaltenfilter. Der gemeinsame
Device-Picker ist für neue Dialoge zu verwenden. Gerätetyp- und
Berechtigungsfilter, bestehende Zuordnungen, Abbruch und Fehlermeldungen bleiben
erhalten. Auswahlfeld und Auswahlbutton öffnen denselben Dialog; die Auswahl
allein speichert nichts und sendet keine Gerätebefehle. Sonderauswahlen mit
eingeschränktem Datenbestand müssen dieselbe Darstellung und Bedienung nutzen.

Die Checkbox „Titel anzeigen“ steht in allen Widgetdialogen mit Beschriftung
in einer Zeile unmittelbar beim Titel und vor einem optionalen Untertitel; sie
verwendet den gemeinsamen Stil aus `dialog-groups.js`.
Neue Widgets und Änderungen daran prüfen die Ausrichtung und das gespeicherte
Ergebnis in Desktop- und Mobilansicht.

Widgettitel nutzen die verfügbare Breite der Kachel und eine an deren Breite
angepasste Schriftgröße. Mehrworttitel dürfen umbrechen, lange Einzelwörter
werden bei Bedarf innerhalb der Kachel umgebrochen. Bedienelemente dürfen den
Titel nicht auf eine schmale Spalte zusammendrücken; bei Graph und Diagramm
stehen Zeitraum und Granularität unter dem Titel. Untertitel und Widgetinhalt
bleiben getrennt und überdecken den Titel nicht. Diese Vorgabe gilt auch für
neue Widgettypen, deren Vorschauen und kleine Kacheln. Browserregressionen
prüfen lange Titel und Größenänderungen für alle registrierten Varianten.

### Widget-Auswahl und Vorschauen

Jeder vorhandene und jeder kuenftige Widgettyp benoetigt in
`js/widget-preview.js` eine eigene aussagekraeftige Funktionsbeschreibung und eine
demonstrationsfaehige Konfiguration mit Dummywerten. Die Widget-Auswahl
sortiert nach deutschem Namen und zeigt neben dem Auswahlknopf eine Vorschau;
ein eigener, beschrifteter Vorschauknopf oeffnet die groessere Vorschau mit
Beschreibung. Es werden die echten Widgetkomponenten verwendet, aber keine
realen Device-Daten, Netzwerkdienste oder schreibenden Aktionen. Vorschauen
muessen inaktiv sein und beim Entfernen ihre Ressourcen freigeben. Neue
Widgettypen sind zusammen mit ihren Vorschauen und Browserregressionen zu
registrieren; eine fehlende Vorschau darf nicht stillschweigend ersetzt werden.
Beschreibungen nennen die wesentliche Anzeige, Quellen und gegebenenfalls
Steuerung oder Grenzen; sie umfassen mehr als 60 Zeichen und werden fuer alle
registrierten Typen getestet.

Für alle bestehenden und künftigen Widgets muss die Vorschau bei gleicher
Konfiguration, gleichen Daten, gleichem Theme und gleichen logischen
Widget-Abmessungen der Darstellung auf der Seite entsprechen. Eine kleinere
Vorschau skaliert die echte Komponente proportional statt ihr ein anderes
Layout aufzuzwingen. Unterschiede durch Beispieldaten oder veraltete Daten
müssen kenntlich sein. Bei Änderungen sind Darstellung und Vorschau im
Browser einschließlich Größe, Inhalt, Theme und Zuschnitt zu vergleichen.
Konfigurationsdialoge zeigen eine inaktive Vorschau der echten Komponente mit
dem gültigen Formularentwurf. Die nebenwirkungsfreie Konfigurationssammlung
wird von Vorschau und Speichern gemeinsam genutzt; unvollständige Eingaben und
nicht verfügbare Daten werden sichtbar erklärt. Geräteaktionen und das Speichern
sind aus der Dialogvorschau ausgeschlossen.

Widgetkonfigurationen in Schema 5 und 6 unterstützen einen optionalen
Untertitel (1–64 Zeichen, keine Steuerzeichen). Er bleibt beim Bearbeiten,
in Blueprints und in der tatsächlichen Kachel erhalten und erscheint auch
ohne Titel. Native Smart-Card- und Schalteranzeigen dürfen nicht um eine zweite
Anzeige ergänzt werden. Pins behalten ihre sichtbare Informationsauswahl und
übernehmen den Untertitel in Hinweistext und barrierefreie Beschriftung.
Vergleichbare Smart Cards, Wert- und Statussymbolwidgets sowie beschriftete
Schalter und Taster verwenden dieselbe responsive Symbolgröße. Reine
Symbolschalter und -taster dürfen den verfügbaren Platz ausfüllen;
Spezialwidgets bewahren ihre inhaltsspezifische Darstellung.

### Widget-Verbund: allgemeiner Inhaltsflaechenvertrag (Refs #191)

**Status: lokaler Schema-7-Editorpilot fuer Container und Kind-Widgets.**
Der unabhaengige Slideshow-Hoehenfix fuehrt keine Containerdaten ein.
`widget-tree.js`, `cms-widget-container.js` und `widget-tree-preview.js`
bilden die Hierarchie-/Darstellungsbasis. Der regulaere Widgetdialog kann
Container anlegen, Widgets einer benannten Inhaltsflaeche zuordnen und
Geschwisterreihenfolge sowie Phone-Hochformatregeln speichern. Der produktive
Renderer mountet nur Wurzelwidgets in GridStack/Freeform und setzt Kindwidgets
rekursiv in Container-Slots ein. Das flache `page.widgets`-Register bleibt die
Quelle der Wahrheit. Schema 5/6 bleiben flach; Struktur- und Responsive-Daten
heben den Entwurf ausdruecklich auf Schema 7 an.

Slottypen und Ressourcenlimits stammen gemeinsam aus
`FHEM/lib/FHEMCMS/widget-tree-contract.json`; `widgetSlots` nutzt das beim
Build erzeugte und tief eingefrorene Browsermodul. Das Backend nutzt dieselbe
Quelle fuer `FHEMCMS_ValidateWidgetTree`, nicht eine zweite unabhaengige
Typenliste. Schema 7 wird ueber die vorhandenen `version6state`- und
`version6draft`-Transportpfade gelesen und geschrieben; der Backendpfad
validiert den Baum und verhindert, dass Schema-7-Entwurf oder Livebestand
auf ein aelteres Schema zurueckgesetzt werden. Die Strukturpruefung ersetzt
weder typspezifische Blattvalidierung noch die Groessenpruefung der echten
Transportbytes. Nach Vertragsaenderungen immer `npm run build` ausfuehren;
Buildcheck prueft die generierte Ausgabe.

Der Editor speichert Elternflaeche und Geschwisterreihenfolge; Phone-
Hochformatreihenfolge und -sichtbarkeit sind optional. Live-Snapshots und
Sichtbarkeit werden auch fuer Kinder angewendet. Das Loeschen entfernt den
gesamten Unterbaum. Allgemeines Undo/Redo und Teilbaumvorlagen sind noch nicht
integriert. Die Abnahme weiterer
Widget-Lifecyclepfade ist noch offen.

Ab 1.56.0-dev verschiebt der reguläre Editor Container und verschachtelte
Widgets mit ihrem gesamten Teilbaum zwischen kompatiblen Seiten auf die
Zielseitenfläche. Die Slotgröße des gewählten Widgets entfällt. Rasterziele erhalten eine
validierte Position, Freeform-Ziele erfordern gleiche Canvas-Abmessungen und
übernehmen die zuletzt gespeicherte Seitengeometrie, auch wenn sie andere
Widgets überdeckt. Grundrisse, Gruppen im Teilbaum, gemischte Layouts
und ID-Konflikte werden ausdrücklich abgelehnt; der Transfer bleibt atomar.

Ab 1.55.0-dev dupliziert der reguläre Editor Container und Kinder mit ihrem
vollständigen Teilbaum. Die vorhandene Teilbaumoperation vergibt neue,
seitenübergreifend eindeutige IDs und schreibt interne Elternverweise um;
die Platzierung der Kopie wird im selben validierten Entwurf gespeichert.
Kinder folgen dem Original im Slot; äußere Rasterkopien erhalten einen freien
Platz, Freeform-Kopien folgen der bestehenden versetzten Kopierkonvention.

Ab dem lokalen Stand 1.54.9-dev kann ein Kind optional
`placement.size = {width, height}` erhalten: `width` ist eine ganze Zahl
von 1 bis 12 im Slotraster, `height` eine ganze Zahl von 40 bis 2000
CSS-Pixeln. Ohne Groesse bleibt die volle Breite und automatische Hoehe
erhalten. Im Smartphone-Hochformat gelten volle Breite und automatische
Hoehe. Beim Loesen aus einem Container entfaellt die Slotgroesse. Vorschau
und produktiver Renderer nutzen denselben Groessenhelfer; JavaScript und
Perl validieren die Grenzen. Ab 1.55.0-dev bietet der Editor ausgewaehlten
Kindern einen Maus-/Touch-Groessengriff; Breite rastet auf die Slotspalten,
Hoehe auf Pixel. Escape und Pointer-Abbruch verwerfen die Vorschau. Die
Tastaturalternative oeffnet den bestehenden Widgetdialog. Im Phone-Hochformat
bleibt die automatische Groesse aktiv; dort ist der Griff nicht nutzbar.
Ab 1.57.0-dev kann ein Kind außerdem `placement.position = {x,y}` erhalten.
Beide Werte sind ganzzahlige Slotkoordinaten von 0 bis 2000 CSS-Pixeln und
setzen eine validierte `placement.size` voraus. Ohne Position gilt das
bisherige Flexlayout. Positionierte Kinder werden im Slot absolut dargestellt;
der Slot bleibt mindestens bis zur Unterkante gefüllt. Überlagerungen sind
möglich. Vorschau und Renderer verwenden denselben Größen-/Positionshelfer.
In Phone-Portrait bleiben DOM-Reihenfolge und automatisches Flusslayout aktiv.
Neue Koordinaten werden im Editor auf die tatsächliche Slotbreite begrenzt;
bei einer später schmaleren Darstellung werden sie visuell begrenzt, nicht
stillschweigend überschrieben. **✥** bietet direkte Maus-/Touchgesten sowie
einen Dialog mit Rückkehr zum Flusslayout; Escape und Pointer-Abbruch verwerfen
die Vorschau. Slotwechsel entfernen die Position, Größenänderungen und
Widgetbearbeitung im gleichen Slot erhalten sie.

Ab 1.56.1-dev bieten Containerkinder zusätzlich **↔** für einen direkten
Breiten-/Höhendialog. Er speichert dieselbe validierte Slotgröße wie der
Ziehgriff und weist auf das automatische Phone-Layout hin. Diagramme, Graphen
und Textbausteine erhalten ohne Slotgröße eine Standardhöhe von 160 CSS-Pixeln;
im Phone-Hochformat eine Mindesthöhe. Seit 1.57.0-dev gelten 320 Pixel für
Diagramme und Graphen und 240 Pixel für Text. Eine größere ursprüngliche
Freeform-Höhe wird bis zu 2000 Pixeln beibehalten. Dieselbe Regel gilt für die
Vorschau. Der Containerhintergrund füllt die feste äußere Höhe; überlange
Inhalte bleiben scrollbar.

Der Editor bietet einen separaten Ziehgriff fuer die strukturelle
Verschiebung innerhalb einer Seite: benannte Slot-Ziele und Einfuegepositionen,
Rueckkehr auf freie Freeform-/Rasterflaechen und ein gleichwertiger Dialog
fuer Tastatur und Touch. `placeWidgetTree` erstellt einen unabhaengigen
Kandidaten, normalisiert die Reihenfolge der Zielgeschwister, prueft den
gesamten Baum und die Seitengeometrie und verhindert Seitenkollisionen beim
Herausloesen. Der Controller speichert den Kandidaten mit dem aktuellen Token
als Entwurf. Der verschobene Unterbaum und die Kindgroesse bleiben beim
Slotwechsel erhalten; die Slotgroesse entfaellt beim Herausloesen.
Grundrissseiten und gruppierte Widgets sind ausgeschlossen und werden nicht
stillschweigend umgebaut. Ohne explizite freie Position folgt das Slotlayout
der Reihenfolge und Spaltenbreite. Ab
1.55.0-dev kann auch auf ein Geschwisterwidget abgelegt werden, um davor oder
dahinter einzufuegen. Kopf, Inhalt und Fuss sind gleich gestaltete Gruppen
in dieser Reihenfolge; leere Gruppen nehmen keinen Platz ein, und keine
Gruppe wird am Containerrand fixiert. Der Vertrag bleibt kompatibel.

#### Geltungsbereich und Erweiterungspunkt

Die Basis gilt fuer **alle bestehenden und zukuenftigen Widgets, bei denen
Unterwidgets sinnvoll sind**, nicht nur fuer Text, HTML, Volvo oder Solar.
Jeder vorhandene Widgettyp soll unveraendert als Kind nutzbar sein. Ob ein
Widget selbst Inhaltsflaechen anbietet, ist dagegen eine ausdrueckliche
Faehigkeit seines Typs, keine aus Titel, HTML oder Ueberlagerung abgeleitete
Heuristik. Ein Schalter benoetigt nicht automatisch eine verschachtelte
Bedienoberflaeche.

Der Pilot beginnt mit einem allgemeinen nativen Container mit benannten
Inhaltsflaechen; danach koennen geeignete Widgets dieselben Slots anbieten.
Eine gemeinsame statische Typbeschreibung definiert stabile Slot-IDs,
Beschriftungen und unterstuetzte interne Layouts. Keine zweite Liste nur
fuer den Editor, keine abweichenden Freigaben nur im Backend.
Die vorhandene Widgetfactory und Dienste bleiben der Instanziierungsweg.
Fremdes HTML darf weder Slotdefinitionen noch ausfuehrbare Komponenten
registrieren; Richtext-Sanitizer und CSP werden nicht aufgeweicht.

Text zwischen Galerien ist zunaechst eine Anordnung aus Text- und
Galerie-Kindern im gemeinsamen Container. Eine spaetere Slotintegration
direkt in Text-/HTML-Widgets braucht zusaetzlich einen vertrauenswuerdigen
Platzhaltervertrag; keine Lit-Komponenten als gespeicherte HTML-Strings.

#### Eigentum, Reihenfolge und Grenzen

Als Zielmodell bleibt `page.widgets` ein flaches, eindeutiges
Widgetregister einschliesslich aller Nachfahren. Ein Kind erhaelt genau
eine explizite Eltern-/Slotzuordnung; ein Widget ohne Eltern ist ein
Seitenwurzelwidget. Keine zusaetzlichen gespeicherten `children`-Listen,
die der Elternzuordnung widersprechen koennen. Die Hierarchie wird aus
diesem Register abgeleitet; Konfiguration und Devicebindungen existieren
weiterhin genau einmal pro Widget.

Die gemeinsame Baumvalidierung prueft vor jeder Darstellung/Speicherung:

- Eltern existieren auf derselben Seite und bieten den angegebenen Slot an.
- IDs bleiben seitenweit eindeutig, auch zwischen verschiedenen Slots.
- Keine Selbstreferenz, Zyklen, unbekannten Eltern/Slots oder mehrfachen
  Eigentumszuordnungen. Abbruch mit konkretem Fehler, niemals Abschneiden.
- Vorhandene Grenzen gelten fuer die ganze Seite: hoechstens 200 Widgets
  **inklusive** aller Container/Kinder, 200 Bedingungsregeln und
  4096 Regexzeichen; maximal 50 Seiten und 1 MiB Gesamtkonfiguration.
- Der Pilot begrenzt die Elterntiefe auf 16 Kanten; diese Schutzgrenze
  ist in JS und Perl identisch und wird bei 16/17 getestet.
  Rekursive Verschachtelung ist nicht auf eine feste Produktebene beschraenkt,
  aber kein Versprechen unbegrenzter CPU-/Speicherressourcen.
- Ziel: interne Geometrie gehoert zum jeweiligen Slot, nie zum Seitenraster;
  Eltern-/Slotwechsel validieren neue Geometrie atomar. Im aktuellen Pilot
  behalten Kindwidgets die erforderlichen Raster-/Freeformgeometriefelder;
  fuer aeussere Rasterkollisionen zaehlen nur Wurzelwidgets. Separate
  Slotgeometrie wird bei frei positionierten Kindern separat gespeichert.

Nur Wurzelwidgets gehen an das aeussere GridStack-/Freeformlayout.
Kinder bleiben Teil ihres Containers. Reihenfolge wird pro Geschwistermenge
festgelegt; ohne Override bleibt die bestehende dokumentierte Leserichtung.
Ein stabiler Ursprungsindex bricht Gleichstaende. Mobile Overrides aendern
weder Desktopgeometrie noch Widgetkonfiguration. DOM-, Fokus- und visuelle
Reihenfolge muessen gleich bleiben.

#### Darstellung und Laufzeit

Seitenpraesentation und Slotgroesse sind getrennte Eingaben: Ein schmaler
Slot auf einem Desktop darf intern umbrechen, ohne automatisch als
Phone-Hochformat zu gelten. Die Seitenpraesentation wird ueber die Hierarchie
weitergereicht, das interne Layout nutzt die tatsaechliche Inhaltsbreite.
Vorschau und Seite beziehen beide Eingaben ueber denselben Renderer.

Sichtbarkeit ist eine UND-Verknuepfung der sichtbaren Vorfahren und der
eigenen Regel. Ein Kind kann verborgene Eltern nicht ueberstimmen.
Phone-Hochformat-Overrides werden gesondert vom bestehenden
`hideOnMobile` eingefuehrt; dessen bisherige Stack-Semantik bleibt auf
unveraenderten Seiten erhalten. Bestehende datenabhaengige
`collapse`-/`keep-space`-Regeln werden nicht umgedeutet; ein verborgener
Unterbaum darf keine interaktiven oder fokussierbaren Reste hinterlassen.

Komponenten bleiben bei Liveupdates und Layoutwechseln dieselben Instanzen.
Snapshots, Stalezustand, Bedingungen, Popups und sichere Aktionen werden fuer
alle registrierten Widgets verarbeitet, nicht nur fuer Wurzelwidgets.
Die Knoten duerfen bei Umsortierung nicht unkontrolliert getrennt und neu
verbunden werden: Das wuerde etwa Slideshow-Timer und Netzwerkanfragen neu
starten. Mount/Move/Dispose gehoeren deshalb in den gemeinsamen Renderer.
Ein Timerwechsel aus dem echten Sichtbarkeitslebenszyklus ist getrennt von
einem ungewollten Remount zu testen.

Medien in automatisch hohen Inhaltsflaechen benoetigen eine eigene
intrinsische Hoehe. Die Slideshow verwendet dort ein stabiles 4:3-Verhaeltnis
und `--cms-widget-height: auto`; in explizit hohen Raster-/Freeformkacheln
fuellt sie weiter deren tatsaechliche Hoehe. Kein Groessensprung pro Bild,
keine pauschale 64px-Restflaeche und kein Ersetzen der Playerinstanz.

#### Persistenz- und Integrationsgrenze

Die internen Funktionen in `widget-tree-operations.js` bearbeiten vollstaendige
Seitenregister atomar: Entfernen aller Nachfahren, struktureller Eltern-/Slotwechsel
oder Kopie mit neuer IDabbildung fuer alle Nachfahren. Vor Rueckgabe wird der
gesamte Kandidat erneut validiert; Eingaben bleiben unveraendert.
Kopien verwenden die bestehende `uniqueWidgetCopyId`-Namensbildung.
Device-/Medienreferenzen und mobile Regeln bleiben bestehen; interne
Gruppen werden von Originalgruppen getrennt. Bestehende flache
Entwurfsloeschungen nutzen bereits denselben Loeschhelfer.
Kopier-/Verschiebehelfer entscheiden keine neue Geometrie, verschieben nicht
zwischen Seiten und schreiben nicht selbst. Vor einer oeffentlichen
Editoranbindung muss der Controller diese Schritte im neuen Format
gemeinsam mit Tokenpruefung und Gesamtvalidierung ausfuehren.
Ein allgemeiner Widgetverlauf fuer Undo/Redo ist noch zu integrieren;
die vorhandene Wizard-Ruecknahme ist kein solcher Verlauf.

`extractWidgetSubtree` entnimmt ein selbstaendiges Register mit genau
einer Wurzel ohne alte Kopfplatzierung. `insertWidgetSubtree` setzt eine
solche Auswahl oder einen Teilbaum aus einem vollstaendigen Quellregister
mit neuen IDs ins Ziel ein; die Duplizierung verwendet denselben Pfad.
JSON-Roundtrip und bestehende Blueprint-Deviceersetzung gelten fuer alle
Nachfahren. Ein Transferregister ist noch kein persistentes Vorlagenformat.
Medienreferenzen setzen denselben CMS-Assetbestand voraus; Linkziele und
Geometrie benoetigen weiterhin vollstaendige Zielkontextvalidierung.
Die bisherigen Vorlagenschnittstellen lehnen solche Register weiterhin ab.

Ein Containerdokument wird nicht heimlich als Schema 5/6 gespeichert.
Der reguläre Editor und die Entwurf-/Livepfade unterstuetzen Schema 7 bereits;
bestehende Seiten werden nicht automatisch konvertiert. Backup- und
Vorlagenpfade sowie Teilbaumkopie/-transfer sind noch nicht integriert und
muessen Schema 7 sichtbar und verlustfrei behandeln, bevor sie solche
Dokumente akzeptieren. Entwurf und Livebestand bleiben getrennt.

Die noch offenen Integrationsflaechen sind:

| Flaeche | Erforderliche Integration |
|---|---|
| Backup und Wiederherstellung | Schema 7 erkennen und ohne Datenverlust erhalten |
| Blueprints/Vorlagen | Teilbaumreferenzen, Mediennutzung und Linkziele validieren |
| Editoraktionen | Teilbaumkopie/-transfer und Undo/Redo sicher integrieren |
| Slotlayout | Separate interne Geometrie und atomare Slotwechsel definieren |
| Widget-Lifecycle | Weitere Widgettypen bei Update, Sichtbarkeit und Layoutwechsel testen |

Der Browserregressionslauf prueft das Anlegen verschachtelter Container,
Widgetdialog-Speicherung, Phone-Hochformat und produktive Darstellung auf
Desktop und Mobil. Eine Abnahme gegen eine laufende FHEM-Instanz ist noch
nicht erfolgt. Erst nach dieser Abnahme und Abschluss der offenen Pfade
weitere fachlich geeignete Elternwidgets anbinden.
Auto-Grid (#292), eigenes Phone-Pixellayout (#219) und FTUI-Import (#276)
bleiben getrennte Vorhaben, die denselben Vertrag spaeter nutzen koennen.

### Automatische Zustands-Symbole

Bestehende und künftige semantisch geeignete Widgets erhalten ohne manuelle
Icon-Auswahl verständliche, lokal erzeugte und zustandsabhängige Symbole.
Explizit gespeicherte Icons bleiben vorrangig. Unbekannte und veraltete
Zustände dürfen nicht als normal dargestellt werden; Status muss auch ohne
Farbe und bei ausgeblendetem Statustext zugänglich bleiben. Messwerte dürfen
nicht aufgrund mehrdeutiger Readingnamen oder Einheiten erfunden werden.
Vorschau, Live-Darstellung und Pins nutzen dieselbe Zustandsinterpretation;
Pin-Masken akzeptieren nur vertrauenswürdige intern erzeugte URLs oder die
bereits erlaubten FHEM-Iconpfade. Neue Widgetvarianten müssen Zustandswechsel,
fehlende Daten, bestehende Icons und Textoptionen im Browser testen.

### Verbindliche Datumsdarstellung

Alle bestehenden und neuen Widgets verwenden an der Praesentationsgrenze
`formatDateDisplay` aus `www/fhem-cms/js/date-display.js`:
`TT.MM.JJJJ`, bei Zeitstempeln `TT.MM.JJJJ HH:mm:ss`.
Zonierte Zeitstempel werden nach `Europe/Berlin` umgerechnet; Datumswerte und
lokale FHEM-Zeiten ohne Zeitzone behalten ihre Felder. Rohdaten, Bedingungen,
Filter und Befehle bleiben unveraendert. Ungueltige/mehrdeutige Daten werden
nicht erraten. Details und reproduzierbare Regressionen:
[Datumsvertrag](./ENTWICKLUNG.md#verbindliche-datumsdarstellung-aller-widgets).

### Einheitliche Info-/Aktionssymbole

Bestehende und kuenftige Widget-Launcher fuer Information und Aktionen verwenden
`createWidgetIconButton(kind, label)` (`info`/`actions`) und `widgetIconButtonCss`
aus `www/fhem-cms/js/widget-design.js`. Keine Unicode-Ersatzzeichen oder eigenen
Knopfrahmen: identische SVG-Kreisgeometrie, 28px Symbol, 1.7px Kontur, transparente
48x48px Touchflaeche ohne Hintergrund/Rahmen/Schatten. `aria-label`, Tooltip,
`aria-haspopup="dialog"` und sichtbarer Tastaturfokus bleiben Pflicht.
Hover aendert nur die Symbolfarbe. Das SVG ist dekorativ/aria-hidden.
Die gemeinsamen Styles nach allgemeinen Buttonstyles einbinden.

### Freeform-Seitenlayout

Zielbild für Seiten mit `layoutMode: "freeform"`; das bestehende Raster bleibt
Standard. Datenvertrag und Migration stehen in der
[Entwicklungsdokumentation](./ENTWICKLUNG.md#freeform-seiten-schema-6-geplant).

- Ein `.cms-freeform-viewport` umschließt den
  `.cms-freeform-canvas`. Widgets liegen in absoluten, unskalierten
  Canvas-Koordinaten und dürfen sich bewusst überlagern. Das bestehende
  Seitenbild liegt auf dem Canvas (`background-size: 100% 100%`), damit
  Bilddetails und Widget-Koordinaten beim Skalieren deckungsgleich bleiben.
  `fit` passt proportional in den verfügbaren Bereich, `width` füllt
  proportional die Breite und scrollt bei Bedarf vertikal, `none` zeigt
  höchstens 1:1 in der Ansicht (bei Platzmangel wird verkleinert). Der Editor
  lässt 1:1-Arbeit mit horizontalem Scrollen zu. Skalierung und Scrollfläche gemeinsam prüfen;
  reine CSS-Transformation ändert das Layoutmaß nicht.
- Seiteneinstellungen: „Raster (Standard)“ und „Frei (Pixelgenau)“ als
  beschriftete Auswahl; für Freeform Maße, Presets (`1280×800`, `1920×1080`),
  Bildmaß-Übernahme, Skalierung, Fangraster und Mobilverhalten anbieten.
  Maße, Skalierung, Fangraster und Mobilverhalten für Raster und Freeform
  nur auf der Startseite anbieten. Auf anderen Seiten die Startseite als
  Quelle nennen, ebenso für ein geerbtes Hintergrundbild.
- Raster und Freeform: Verschieben und Widget-Aktionen direkt am Widget;
  acht Griffe an Ecken und Kanten. Die Navigation hat in beiden Modi dieselbe
  Position und Größe und ist auf der Startseite bearbeitbar. Auf kleinen
  Ansichten steht das unskalierte Burger-Menü vor dem Canvas. Im Editor steht
  der Navigationsstift direkt neben dem Burger statt am rechten Seitenrand.
  Er waehlt die echte Navigationsflaeche mit ihren acht Groessenanpassern aus;
  waehrend der Auswahl bleibt diese aufgeklappt. Escape oder eine andere
  Auswahl aktiviert wieder die automatische Platzpruefung: Bei ausreichender
  Breite und Hoehe erscheinen die Links statt des Burgers. Der Einstellungsstift
  an der ausgewaehlten Navigation oeffnet weiterhin ihre Konfiguration.
  „Seiteneinstellungen“ zeigt
  im Menü und im Dialog den Namen der aktuellen Seite.
- Regression fuer die kompakte Navigationsbearbeitung (#336):
  `node --test --test-name-pattern='Compact navigation pencil|editor tools require activation' t/35_schema5_scaling.test.js`.
  Erwartet werden ein erreichbarer 48px-Stift direkt am Burger, Auswahl statt
  Einstellungsdialog, acht Anfasser, gespeicherte Pixelmasse und die Rueckkehr
  zu Seitenlinks nach Vergroessern und Escape. Die erste Pruefung laeuft
  zusaetzlich mit 820px und 390px Ansichtsbreite. Der zweite Fall prueft
  echte Mausgesten im gemeinsamen Raster-Canvas; kein Live-Speichern und
  keine Geraetebefehle. Die FHEM-Geraeteabnahme bleibt separat.
- Ein Klick aktiviert Widget-Aktionen, Verschiebefläche und Größenanfasser;
  erneuter Klick deaktiviert sie. Kein separates Verschiebesymbol. Während
  der Größenänderung zeigt das Widget Breite und Höhe in Pixeln. Mobile
  Stapel-Widgets wachsen mit ihrem Inhalt statt ihn in kleinen Boxen zu scrollen.
- Auf Phones, Tablets und schmalen Browserfenstern im Querformat nutzt der
  gemeinsame Canvas proportional die volle verfügbare Breite; längere
  Inhalte scrollen vertikal, ohne seitlich zu scrollen. Die Hauptansicht
  reicht im Querformat bis zu den sicheren Displayrändern; das Hintergrundbild
  deckt auch den freien Bereich unter einem kürzeren Canvas ab. Im Hochformat
  füllt das Hintergrundbild die Fläche ohne Wiederholung und wird mittig
  zugeschnitten. Der Mobilmodus „Stapeln“ stapelt die Widgets;
  „Pixel-Layout behalten“ passt ohne seitliches
  Scrollen ein. „Automatisch“ füllt am Desktop proportional die Browserbreite;
  höhere Seiten scrollen vertikal. Die gespeicherten Koordinaten bleiben unverändert. Im Pixelmodus
  gibt es kein automatisches Anordnen. Der mobile Freeform-Stapel zeigt das
  Seitenhintergrundbild und liest vertikal überlappende Zeilen von links nach
  rechts.
- Ausnahme für Rasterseiten mit gemeinsamem Canvas (dev, Refs #254): Auf
  Smartphones im kurzen Querformat verwenden Ansicht und Geräte-Vorschau
  statt des skalierten Canvas den unskalierten Rasterfluss mit inhaltshohen
  Widgets und Burger-Menü. Die gespeicherten Rasterpositionen bleiben erhalten;
  Freeform, Editor und größere Tabletansichten bleiben unverändert.
- Die Geräteauswahl steht über Breite und Höhe. Die Einstellungs-Vorschau
  verwendet die CSS-Pixelgröße und Geräteklasse der gewählten Vorgabe.
- Freeform: Pixelgeometrie am Widget in Position, Größe und Ebene gliedern.
  Die Ebene wird in Einzelschritten geändert. Nur „Übernehmen“ speichert;
  Escape und „Abbrechen“ verwerfen Eingaben. Escape außerhalb des Dialogs
  beendet die Widget-Auswahl einschließlich Verschieberahmen.
  Pfeile verschieben bei Editor-Fokus um 1, mit Shift um 10 Canvas-Pixel.
  Alt deaktiviert Raster und Smart Guides während einer Geste. Pointer-Deltas
  durch den wirksamen Canvas-Maßstab teilen; ganzzahlige Geometrie speichern.
  Gesten mit Escape oder `pointercancel` abbrechen und Ausgangsmaße erhalten;
  Eingaben, Widget-Aktionen und übergeordnete Dialoge nicht abfangen.
- Smart Guides zeigen Treffer an Widget-Kanten/-Mitten und Canvas-Mitte
  innerhalb von 5 Canvas-Pixeln. Beim Resize nur gezogene Kanten beeinflussen;
  die gegenüberliegende Kante bleibt fest. Linien sind einen sichtbaren
  CSS-Pixel stark, nicht interaktiv und nur während der Geste sichtbar.
  Griffe und Guides im Editor-Overlay halten, damit sie nicht am Widget
  abgeschnitten werden. Theme-Tokens (`--cms-*`), gut sichtbaren Fokus und
  ausreichend große Touch-Ziele (mindestens 48×48 CSS-Pixel für Bedienelemente;
  größere bestehende Vorgaben beibehalten) verwenden.
- Bei `stack` unter 640 CSS-Pixeln im Inhaltsbereich oder in der
  Phone-Vorschau einspaltig und ohne Hintergrundbild anzeigen. Kacheln in
  Zeilen-Clustern von oben nach unten, darin von links nach rechts anordnen.
  DOM-/Tab-Reihenfolge entspricht der Anzeige; `hideOnMobile` verbirgt das
  Widget auch für Tastatur und Screenreader. `scale` bleibt im Pixel-Layout.
  Widget-Typografie über lokale `@container`-Regeln an die tatsächliche
  Widget-Breite anpassen; bestehende Shadow-DOM- und Theme-Verträge wahren.
  Die Vorschau zeigt keine Griffe, Hilfslinien oder aktiven Editor-Gesten.

### Widget-Bearbeitungsknöpfe (verbindlich, Refs #244)

Alle bestehenden und künftigen Widgettypen verwenden die gemeinsame
`.cms-widget-tools`-Leiste für Einstellen, Duplizieren, Seitenwechsel, Löschen
und Freeform-Geometrie. Erst die Auswahl per Klick/Tap oder Tastatur blendet
die Aktionen ein; Hover allein genügt nicht. Erneute Auswahl bzw. Escape
blendet sie wieder aus. Live-Ansicht und Vorschau zeigen keine Editor-Aktionen.

- Jeder Knopf ist mindestens **48×48 sichtbare CSS-Pixel** groß, mit mindestens
  20px sichtbarer Symbolschrift. Keine 24px-Miniaturknöpfe und keine Skalierung
  der Werkzeugleiste auf die kleinen Inhaltsmaße des Widgets.
- Der gemeinsame CSS-Vertrag kompensiert `--cms-freeform-scale` für
  Knopfmaße, Symbolschrift, Abstände und Radius; dies gilt auch für Raster
  innerhalb eines skalierten gemeinsamen Canvas. Größere Basisschrift darf
  Ziele vergrößern, nie verkleinern.
- Die Aktionen bleiben stets in einer horizontalen Reihe und schrumpfen nicht.
  Werkzeugleiste außerhalb des Widget-Inhalts halten, ausgewähltes Widget vor
  benachbarten Widgets anzeigen und Abstand zu Größenanfassern erhalten.
  `fitWidgetTools` positioniert die Leiste oberhalb des Widgets oder bei
  fehlendem Platz darunter und hält sie innerhalb des sichtbaren Viewports.
  Passt die Mindestbreite der Ziele nicht in einen extrem schmalen Viewport,
  bleibt die Leiste einzeilig und wird horizontal scrollbar. Bei Auswahl,
  Scrollen, Gesten und Ansichtsgrößenänderungen wird sie neu eingepasst. Kleine
  Widget-Geometrie nicht automatisch ändern.
- Theme-Tokens für Fläche, Text, Rahmen und Feedback, sprechende
  `aria-label`/Tooltips, sichtbarer Tastaturfokus und unmittelbares Press-Feedback.
  Neue Widgets dürfen keine eigenen kleineren Editorleisten einführen.

### Grundriss- und Pin-Modus (geplant, Refs #243)

Die vollständige Vorlage steht im [Epic #243](https://github.com/stapetz/fhem-cms/issues/243);
Datenmodell, offene Vertragsfragen und Story-Abhängigkeiten im
[Entwicklungsvertrag](./ENTWICKLUNG.md#grundriss--und-pin-modus-geplant-refs-243).
Die erste Pin-Darstellung ist auf Freeform-Seiten optional verfügbar.
Die Hintergrund-Abdunklung steht im Freeform-Seitendialog bereit:
0–50 %, unmittelbar in der echten Vorschau, individuell auch bei geerbtem
Bild. Ein CSS-Hintergrundverlauf liegt vor dem Bild und hinter sämtlichen
Inhalten, ohne Guides, Pointer-Ziele oder Widget-Deckkraft zu verändern.
Ohne Bild keine abgedunkelte Ersatzfläche. Normale Freeform-Seiten behalten
ihre bisherige Bildskalierung; nur das ausdrückliche Aktivieren von
„Widgets als Pins darstellen“ verwendet den Pin-Bildvertrag.

Für den Pin-Modus verbindlich bestätigt: `contain` innerhalb des vorhandenen
Canvas, kein automatisches Umstellen gemeinsamer Abmessungen; fehlendes/defektes
Bild mit Canvasbezug und sichtbarem Hinweis. Im mobilen Hochformat normale
vollständige Widgetkarten als Liste. Tap `<400 ms`, Hold `>=400 ms`,
Bewegung `>6 px` bricht ab.

Der zentrale Wrapper `cms-pin-badge` und die Freeform-Anbindung sind vorhanden
(Refs #246). Seine Präsentationsschnittstelle erwartet `label`, `icon`,
`values: [{value, unit}]`, `state: normal|active|alarm` und optional `stale`.
Fremde Texte ausschließlich als Text rendern. Die Readingprojektion (#247)
verwendet ausschließlich konfigurierte feste Livequellen und aktuelle
Snapshots über `pin-readings.js`; keine erfundenen Mess-/Statuswerte.
Wert und Thermostat-Istwert erscheinen standardmäßig, andere Quellen erst
nach Auswahl. Die gemeinsame Checkbox „Auf Pin anzeigen“ steht unmittelbar
an der Readingquelle, mindestens 48px hoch und zugänglich beschriftet.
Keine typspezifischen separaten Pin-Dialoge: `pin-reading-options.js`
ergänzt die vorhandenen Formulare, auch bei dynamischen Tabellen-/Solarzeilen.
Ihre unmittelbare Vorschau bezeichnet Readingnamen ausdrücklich als solche;
die Geräte-Vorschau zeigt Livewerte. Null bleibt sichtbar; fehlende Werte
„–“ ohne Einheit, veraltete Daten gestrichelt markieren.
Ohne feste Livequellen nur den Pin ohne Werte, keine historischen oder automatisch
gewählten internen Readings als aktuelle Messwerte ausgeben.
Binäre Schalter/Taster senden live bei Pointer-Tap `<400 ms` ihren konfigurierten
Befehl; Hold `>=400 ms` öffnet nur die echte normale Karte (#248). Bewegung
`>6` sichtbare Pixel bricht ab. Keine geratenen Befehle bei unbekanntem oder
veraltetem Zustand. Andere Pins sowie Tastatur-/Screenreaderaktivierung
öffnen die normale Karte direkt; damit bleibt die Bedienung zeitunabhängig
zugänglich. Vorschau/Editor senden keine Pin-Befehle.
Popupkopf: klassisches „×“ oben rechts statt Schließen-Text, gemeinsam mit
dem Seitenpopup gestylt, mindestens 48×48px, zugänglich beschriftet und
per Escape schließbar. Nach Hold keinen nachlaufenden Klick ausführen oder
das neue Popup beim Loslassen sofort wieder schließen.
Der Editor zeigt seit #249 dieselben kompakten Pins. Auswahl per Klick/Tap
oder Tastatur blendet die gemeinsamen 48px-Werkzeuge außerhalb des Pins ein;
kein Werkzeug darf den Pin verdecken oder am sichtbaren Canvasrand verloren
gehen. Direktes Pointer-Drag ohne Browser-Ghost, X/Y-Prozenttooltip mit zwei
Nachkommastellen; Pfeile/Shift+Pfeile sind die pixelgenaue Alternative.
Verbindlich seit #252: Pins verwenden das konfigurierte Widget-Icon als
Theme-Maske über den bestehenden validierten FHEMWEB-Iconpfad. Ohne Icon kein
Ersatzzeichen und kein freigehaltener Iconabstand. Keine pauschalen Typsymbole,
Rauten oder Dreistriche. Konfigurierte Zustandsicons folgen dem Reading.
Diese Regel gilt für Live, Editor und die gemeinsame Pin-Dialogvorschau.
Einheiten kommen aus der Widgetkonfiguration, nicht aus geratenen Readingnamen.
`forceCard` wird im gemeinsamen Widgetdialog angeboten, nicht in 18 separaten
Formularvarianten. Ohne Opt-in keine Änderung normaler Freeform-Seiten.
Randentscheidung: Pin bis zum Bildrand, normale Karte bei Bedarf ins Canvas
einpassen; kein Zwang, Pinpositionen auf zulässige Kachelmittelpunkte zu begrenzen.

- Zentraler `cms-pin-badge` mit Shadow DOM oder klar abgegrenzten
  `.cms-pin__*`-Klassen, keine separat nachgebauten Full-Size-Widgets.
  Prozentualer Mittelpunkt, `translate(-50%, -50%)`; Positionen bleiben beim
  Wechsel zwischen Pin und normaler Kachel erhalten.
- **Kreis:** Ohne ausgewählte Werte `36×36px`, rund, nur Status-Icon.
  **Pille:** Ein Wert, `32px` Höhe, Icon + Wert + Einheit.
  **Multi-Pille:** Ab zwei Werten, gleiche Höhe, Trenner zwischen Werten.
  Pillenradius `999px`, Padding `0 10px 0 8px`, Abstand `6px`, kein Zeilenumbruch.
  Kreis ohne Padding. Schrift ruhig mit `font-variant-numeric: tabular-nums`;
  zusätzlich prüfen, dass wechselnde Werte die Position nicht zittern lassen.
- Trenner `1px × 12px`, `currentColor` mit Deckkraft `.25`. Basisfläche,
  Rahmen, Schatten, Blur und Text erben ausschließlich reale gemeinsame
  Theme-Tokens (`--cms-*` bzw. bestehende Widget-Aliase). Keine eigenen
  Farb-Fallbacks aus den Beispielcodes übernehmen. Dark, Light, Liquid Glass
  und künftige Themes müssen ohne Pin-Sonderfarben funktionieren.
- Aktive Zustände: semantische Akzentfarbe an Rahmen/Icon und dezenter Glow.
  Warn-/Alarmzustände: vorhandene semantische Gefahrenfarbe, optional langsamer
  Puls (`2.4s`). `prefers-reduced-motion` respektieren; Zustand zusätzlich
  zugänglich benennen und nicht ausschließlich durch Farbe vermitteln.
- Optisch kleine Pins behalten **mindestens 48×48 sichtbare CSS-Pixel**
  Interaktionsfläche, auch bei Canvas-Verkleinerung. Unsichtbare Erweiterung
  darf keine Nachbarpins verdecken; echte Hit-Tests und Randfälle prüfen.
  Die strengere bestehende 48px-Regel ersetzt die 44px-Vorlage.
- Breite Multi-Pillen und Toolbar an allen Bild-/Viewport-Rändern vollständig
  erreichbar halten. Die Musterattribute `data-clamp-x="left|right"` bei
  `<4%`/`>96%` allein reichen nicht; tatsächliche Breite und Skalierung messen.
- Hintergrund-Abdunklung als nicht interaktiver Layer über dem proportional
  eingepassten Seitenbild und unter sämtlichen Pins/Kacheln, Deckkraft `0–.5`.
  `pointer-events: none`; bestehende Guides/Editor-Overlays nicht überschreiben.
- Im Editor erscheint die schwebende Toolbar über dem ausgewählten Pin,
  nicht auf ihm. Klick/Tap und Tastatur müssen ohne Hover funktionieren.
  Aktionen gemäß dem gemeinsamen Widget-Werkzeugvertrag, keine geschrumpften
  „Mini“-Knöpfe. Auch `forceCard`-Kacheln bleiben regulär bearbeitbar.

## 1. Technologische Kern-Architektur

Das Framework trennt die Steuerungs- und Kommunikationsebene (TypeScript/ES6) strikt von der Darstellungsebene (Web Components via Lit).

### 1.1 Core-Einbindung & Runtime
Die Bereitstellung erfolgt als natives ECMAScript-Modul (ESM). Der Endanwender bindet lediglich ein zentrales Stylesheet und das kombinierte JavaScript-Bundle im HTML-Header ein. Es ist kein clientseitiger Build-Schritt beim Endanwender erforderlich.

```html
<!DOCTYPE html>
<html lang="de">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>FCUI Smart Home Dashboard</title>
    
    <!-- Core-Styles & Themes -->
    <link rel="stylesheet" href="css/fhem-theme.css">
    
    <!-- Gridstack.js (Drag-and-Drop & Resizing Engine) -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/gridstack@10.0.1/dist/gridstack.min.css" />
    <script src="https://cdn.jsdelivr.net/npm/gridstack@10.0.1/dist/gridstack.all.js"></script>
    
    <!-- Icons (Material Symbols Rounded) -->
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@24,400,0..1,0" />
    
    <!-- FCUI Widget-Bibliothek (Kompiliertes Bundle) -->
    <script type="module" src="js/fhem-widgets.bundle.js"></script>
</head>
<body data-layout="sidebar" data-theme="dark">
    <!-- App Shell & Grid Layout folgen hier -->
</body>
</html>
```

### 1.2 Ereignisgesteuertes Pub/Sub Muster (WebSocket-Anbindung)
Um Ressourcen auf Wandtablets zu schonen, abonnieren Widgets FHEM-Readings ereignisgesteuert über einen zentralen `FhemWebSocketController`.

*   **connectedCallback():** Registriert das Widget beim Controller für Live-Updates des spezifizierten `device`. Holt zeitgleich den aktuellen Initialzustand aus dem Controller-Cache.
*   **disconnectedCallback():** Meldet das Widget beim Verlassen der Ansicht ab, um Speicherlecks (*Memory Leaks*) zu verhindern.

#### Implementierungs-Muster für ein Standard-Lit-Widget:
```javascript
import { LitElement, html, css } from 'https://cdn.jsdelivr.net/gh/lit/dist@3/core/lit-core.min.js';

class FcuiIconWidget extends LitElement {
  static properties = {
    device: { type: String },
    state: { type: String },
    icon: { type: String }
  };

  constructor() {
    super();
    this.device = '';
    this.state = 'off';
    this.icon = 'lightbulb';
    this._onFhemUpdate = this.handleFhemUpdate.bind(this);
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.device) {
      const cached = FhemWebSocketController.getDeviceState(this.device);
      if (cached) this.state = cached;
      FhemWebSocketController.subscribe(this.device, this._onFhemUpdate);
    }
  }

  disconnectedCallback() {
    if (this.device) {
      FhemWebSocketController.unsubscribe(this.device, this._onFhemUpdate);
    }
    super.disconnectedCallback();
  }

  handleFhemUpdate(event) {
    if (event && event.state !== this.state) {
      this.state = event.state; // Lit triggert hocheffizientes UI Re-Rendering
    }
  }

  toggle() {
    const next = this.state === 'on' ? 'off' : 'on';
    FhemWebSocketController.sendCmd(`set ${this.device} ${next}`);
    this.state = next; // Sofortiges visuelles Feedback
  }
}
customElements.define('fcui-icon-widget', FcuiIconWidget);
```

---

## 2. Flexibles App-Shell-Layout System

Das Root-Layout des Frameworks unterstützt drei frei wählbare Struktur-Modi. Die Steuerung erfolgt dynamisch über das Attribut `data-layout` am `<body>`- oder `<html>`-Tag.

### 2.1 Die 3 Layout-Modi
1.  **`sidebar`:** Klassische Struktur mit fester, vertikaler Navigationsleiste links. Optimal für Desktop und Tablet-Querformat.
2.  **`topbar`:** Horizontale Navigationsleiste direkt unter dem Header. Ideal für breite Bildschirme oder kompakte Monitor-Anzeigen.
3.  **`spa` (Single Page Application):** Vollkommen nacktes Dashboard ohne globale Rahmen-Navigation. Perfekt für dedizierte Kiosk-Displays oder Wand-Tablets, bei denen die Navigation rein dezentral über Widgets gesteuert wird.

### 2.2 CSS Grid Struktur (`css/fhem-theme.css`)
```css
:root {
  --fcui-sidebar-width: 240px;
  --fcui-header-height: 60px;
  --fcui-grid-gap: 14px;
  --fcui-card-bg: rgba(128,128,128,.08);
  --fcui-text: inherit;
  --fcui-accent: #3b82f6;
  --fcui-border-radius: 14px;
}

/* --- Globale App Shell Zuweisung --- */
.fcui-app-shell {
  display: grid;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
}

/* Modus: Sidebar (Standard) */
[data-layout="sidebar"] .fcui-app-shell {
  grid-template-areas: 
    "header header"
    "sidebar main";
  grid-template-columns: var(--fcui-sidebar-width) 1fr;
  grid-template-rows: var(--fcui-header-height) 1fr;
}

/* Modus: Topbar */
[data-layout="topbar"] .fcui-app-shell {
  grid-template-areas: 
    "header"
    "topnav"
    "main";
  grid-template-columns: 1fr;
  grid-template-rows: var(--fcui-header-height) auto 1fr;
}

/* Modus: SPA */
[data-layout="spa"] .fcui-app-shell {
  grid-template-areas: 
    "header"
    "main";
  grid-template-columns: 1fr;
  grid-template-rows: var(--fcui-header-height) 1fr;
}

/* Ausblend-Logik für nicht genutzte Elemente im SPA-Modus */
[data-layout="spa"] .fcui-sidebar, 
[data-layout="spa"] .fcui-topnav,
[data-layout="spa"] .fcui-menu-toggle {
  display: none !important;
}

.fcui-header { grid-area: header; background: var(--fcui-card-bg); display: flex; align-items: center; padding: 0 16px; }
.fcui-sidebar { grid-area: sidebar; background: var(--fcui-card-bg); border-right: 1px solid rgba(255,255,255,0.05); }
.fcui-main-content { grid-area: main; padding: var(--fcui-grid-gap); overflow-y: auto; -webkit-overflow-scrolling: touch; }
```

### 2.3 Responsives Verhalten & Hamburger-Menü
Im aktuellen Schema-5-Renderer teilen Homepage, Vorschau und Editor einen
100 Prozent breiten Canvas im `cms-page`-Container (Refs #155).
`--cms-view-width: calc(100cqi / 1.01)` und eine Lücke von einem Prozent dieser
Bezugsbreite erhalten die bisherige Raster-/Content-Geometrie ohne künstliche
Breitenbegrenzung. Das Raster passt auch bei Browserzoom in den Arbeitsbereich;
Editor-Kacheln behalten ihren relativen Rasteranteil, nicht eine zusätzliche
zoomabhängige Mindest-Canvasbreite. Die bisherige Formel
`25rem + 66.666667cqi` gilt nur noch als Mindest-Bezugsbreite der umgebrochenen
Desktopansicht bis 80 rem, nicht für den Canvas oder mobile Ansichten.
Damit bleiben kleine Widgets im Umbruch lesbar, ohne eine breite rechte
Leerfläche oder horizontales Scrollen zu erzeugen.
Widgetbreiten im Fluss folgen dem gespeicherten Rasteranteil, mindestens
einem Viertel der Bezugsbreite; bei Platzmangel wird auch auf dem Desktop
umgebrochen. Die Navigation wächst mit ihrem Inhalt. Reflow verändert keine
Konfiguration; der Editor behält sein präzises Raster, Geräte-Vorschau und
Drehen zeigen den responsiven Umbruch. Konfigurierte Navigationsmaße sind
Referenzpixel bei 1200 Pixeln Inhaltsbreite und Standardschrift.
Dies implementiert noch nicht die folgenden App-Shell-/Drawer-Zielmodi.
Die Schema-5-Navigation schaltet unabhängig von Widget-Breakpoints nur dann
auf den Burger um, wenn die gemessenen sichtbaren Menüeinträge samt Abständen
nicht in die verfügbare Navigationsbreite passen. Wenige kurze Einträge bleiben
auch auf dem Smartphone direkt sichtbar.

Sobald die Viewport-Breite **`768px`** unterschreitet (Smartphones oder Tablets im engen Hochformat), schaltet das System unabhängig vom gewählten Layout (`sidebar` oder `topbar`) in den mobilen Modus:
*   Die globale Navigationsleiste wird aus dem Grid ausgekoppelt und als verborgener Drawer (`transform: translateX(-100%)`) links platziert.
*   Das **Hamburger-Icon** (`.fcui-menu-toggle`) im Header wird sichtbar. Ein Klick darauf schiebt die Navigation als Overlay flüssig in den Bildschirm.

---

## 3. Interaktiver Bearbeitungsmodus (Drag-and-Drop & Resize)

Der Bearbeitungsmodus schaltet die Oberfläche von einem statischen Zustand in ein dynamisch veränderbares Grid auf Basis von **Gridstack.js** (standardmäßig 12 Spalten).
Unter **Bearbeiten → Seiteneinstellungen** lässt sich die Schema-5-Rasterdichte
deviceweit auf 12, 24, 48, 96 oder 192 Spalten einstellen. Positionen und Größen aller
Seiten samt Navigation werden proportional umgerechnet; beim Vergröbern werden
sie gerundet und Kollisionen nach unten aufgelöst. Die Auswahl wird erst beim
Speichern als Entwurf umgerechnet. Seiteneinstellungen enthalten nur Look & Feel
(Raster, Theme und Rahmen), keine Widgetpositionierung oder Größenbearbeitung.
Diese erfolgt ausschließlich direkt im Editiermodus.

Für bestehende CMS-Layouts gilt die abgestimmte Übergangsregel: Ihre
48-Spalten-Koordinaten und Bearbeitbarkeit bleiben erhalten; neue FCUI-Layouts
nutzen das 12-Spalten-Raster. Eine automatische verlustbehaftete Umrechnung
findet nicht statt. Bestehende Instanzen sollen später ausdrücklich auf das
neue Format umgestellt werden können; diese Funktion ist noch nicht umgesetzt.
Nicht exakt darstellbare Positionen und Breiten sind in einer Vorschau zu
kennzeichnen und manuell anzupassen; ohne Bestätigung bleiben die alten Daten
unverändert. Ein vorhandener Entwurf muss vor der Umstellung ausdrücklich
veröffentlicht oder verworfen werden; die Umstellung selbst erledigt dies nicht.
Die Auswahl der Layout-Engine gilt für das gesamte CMS-Device; alte und neue
Layoutformate werden innerhalb einer Instanz nicht gemischt. Einzelheiten und
noch ausstehende Implementierungsschritte
stehen in der [Entwicklungsdokumentation](./ENTWICKLUNG.md#fcui-übergangsarchitektur).

### 3.1 Implementierungs-Muster & JSON-Export
Im aktiven Bearbeitungsmodus (`.fcui-edit-active`) wird der CSS-Selektor genutzt, um die Kacheln visuell zu verändern (gestrichelter Rahmen, verschiebbarer Mauszeiger). Über das Abspeichern des Grids wird ein JSON-Array extrahiert, das an FHEM zurückgegeben werden kann.

```javascript
let fhemGrid = GridStack.init({
  column: 12,
  cellHeight: '70px',
  margin: 12,
  staticGrid: true // Standardmäßig gesperrt
});

function toggleEditMode(activate) {
  fhemGrid.setStatic(!activate);
  if (activate) {
    document.body.classList.add('fcui-edit-active');
  } else {
    document.body.classList.remove('fcui-edit-active');
  }
}

function saveLayoutToFhem() {
  const currentLayout = fhemGrid.save(false);
  // Sendet das kompakte Positions-Array an FHEM zur dauerhaften Ablage
  FhemWebSocketController.sendCmd(`set d_fcui_layout layout ${JSON.stringify(currentLayout)}`);
  toggleEditMode(false);
}
```

---

### Einheitliche Assetverwaltung (verbindlich für alle Widgets)

Alle bestehenden und zukünftigen Widgets verwenden für **Bild hinzufügen** und
Dokumentauswahl ausschließlich `services.pickAsset({mode, owner})`.
`mode: "image"` filtert Bilder, `"document"` Dokumente; ohne Modus wird verwaltet.
Der gemeinsame Dialog kommt aus `js/asset-manager.js`. Keine eigenen
Datei-Inputs, Uploadabläufe oder Mediengalerien in Widgets ergänzen.
`owner` bindet den Dialog an den Lebenszyklus des aufrufenden Widgets/Editors.
Auswahl liefert ein Asset mit stabilem `href`, Abbrechen liefert `null`.
„Bild entfernen“ entfernt nur den lokalen Verweis, nie die Assetdatei.
Ordnernavigation erfolgt ausschließlich über Kacheln und Breadcrumbs, ohne
Baum-/Ordnerleiste, Dropdowns oder separaten Bereich „Ordner verwalten“.
Ein Ordner zeigt ausschließlich seine direkten Dateien/Unterordner.
„Ordner erstellen“ steht oberhalb der Inhaltsansicht und fragt den Namen ab.
Es legt im aktuell geöffneten Ordner an, ohne diesen zu verlassen.
Vorhandene Ordneraktionen liegen kontextbezogen unter „⋯“ an der Kachel.
Die Detailspalte erscheint nur bei ausgewähltem Asset/Ordner; sonst nutzt die
Übersicht die volle Breite. Auch der Zielpicker verwendet nur Kacheln und Pfad.
Assetaktionen bleiben getrennt: „Umbenennen“ unmittelbar nach dem Namensfeld
ändert nur den Basisnamen; die Originalendung ist ein nicht editierbarer Text.
„Verschieben“ öffnet den Zielpicker und dessen Bestätigung führt den Move sofort
aus. Dabei den gespeicherten Namen verwenden, keine ungespeicherten Eingaben.
Löschen benötigt einen modalen Bestätigungsdialog statt persistentem Haken;
Verwendungsprüfung bleibt zusätzlich frontend- und backendseitig wirksam.
EXIF und Verwendungen verwenden denselben Informationsdialog mit rechts
ausgerichtetem Schließen-Footer. Keine Verwendungsliste im Hauptdialog:
auch Löschsperren zeigen die Fundstellen im Popup. Eine leere Referenzliste
explizit als „Keine Verwendung“ kennzeichnen. Löschdialoge haben beide
Standardbuttons im rechten Footer, keine gesonderte Danger-Darstellung.
Anzeigenamen bleiben von Hash-Dateinamen getrennt; die zwischenzeitlich
angefragte physische Umbenennung wurde zurückgezogen. Keine Migration von
Dateipfaden oder neuen Namenseindeutigkeitsregeln daraus ableiten.
Die Bildvorschau verlinkt auf die unveränderte Originaldatei mit dem Tooltip
„Bild in voller Größe anschauen“. `asset-exif.js` liest JPEG-APP1-/PNG-eXIf-
TIFF-Daten ausschließlich lokal mit begrenzten Offsets, Eintragszahlen,
Wertlängen und maximal 50MiB Bildantwort. Keine externen EXIF-Dienste.
IFD/EXIF/GPS/Interoperabilität werden rekursiv und zyklusgeschützt gelesen;
unbekannte Tags/Rohwerte und gekürzte Werte bleiben erkennbar.
Metadatenanzeige verwendet ausschließlich Textknoten. Fehlende EXIF und
Lesefehler unterscheiden; i nur bei vorhandenen Einträgen. Requests beim
Auswahlwechsel/Schließen abbrechen und verspätete Ergebnisse verwerfen.
Mehrfachauswahl und Datei-Drops in der Inhaltsansicht verwenden denselben
sequenziellen Uploadablauf. Zielordner beim Start festhalten, Navigation während
des Auftrags sperren und Katalogtoken nach jeder Datei aktualisieren.
Upload wählt keine Datei automatisch aus: Detailspalte und EXIF-Anfragen bleiben
geschlossen. Drop-Standardverhalten verhindern, Ablagefläche hervorheben und
Ordner-Drops explizit ablehnen. Nach Abbruch/erstem Fehler keine weiteren Dateien
starten; erfolgreiche Dateien erhalten und Anzahl sichtbar melden.
Version 1.9.0 (#138) gruppiert Bildvarianten über `variantOf` beim
Original. Detailkopf und
Variantenliste ergänzen die Dateigröße nach Laden der Vorschau um deren
`naturalWidth × naturalHeight` in Pixeln; verspätete Ergebnisse einer vorherigen
Auswahl werden über die Detailrevision verworfen. Ladefehler zeigen ausdrücklich
nicht verfügbare Bildmaße an.
Der Bearbeitungsdialog zeigt Ausschnittgröße in
Quellpixeln und die finale Ausgabeauflösung getrennt. Numerische Zuschnittsfelder
entfallen: Das Crop-Symbol aktiviert den direkt verschiebbaren Auswahlrahmen mit
acht Skaliergriffen (Pointer Capture für Maus/Touch, Pfeiltasten mit optionalen
10-Pixel-Schritten). Bildgrenzen gelten für Bewegen und Skalieren; Pointer-Abbruch
stellt die Auswahl vor der Geste wieder her. Eine Zuschnittssperre hält das beim
Aktivieren gewählte Seitenverhältnis. Die getrennte, standardmäßig aktive
Ausgabesperre führt Breite/Höhe anhand des Ausschnittverhältnisses nach.
Die Zuschnittssperre steht als kompakte Checkbox neben OK/Abbrechen und wird
zusammen mit diesen Aktionen nur im aktiven Zuschneidemodus angezeigt.
`OK` bestätigt den Ausschnitt, `Abbrechen` stellt Auswahl, Ausgabemaße und Sperren
wieder her; reines Verkleinern benötigt keinen Zuschnitt. Erst „Variante erstellen“
startet den tokengebundenen Upload. Weitere Bildwerkzeuge werden über dieselbe
Werkzeugleiste oberhalb des Bildes ergänzt; Dreh-/Spiegelfunktionen sind ausdrücklich nicht Teil
des ersten Umfangs. Originale bleiben unverändert.
GIF-Animation und APNG werden nicht als Einzelbild gespeichert. Maße werden vor
dem Dekodieren und danach auf 8192 Pixel pro Seite und 16 Megapixel begrenzt.
Löschen prüft jede Datei separat; bei Originallöschung werden Varianten zu
eigenständigen Bildern. Beim Rollback sind Code, Assetkatalog und Dateien einer
zusammengehörigen Sicherung erforderlich, da alte Validatoren `variantOf` nicht
akzeptieren. Dieser Umfang ist seit Version 1.9.0 veröffentlicht.
Regression für #138:
`node --test --test-name-pattern='image variants' t/35_schema5_scaling.test.js`.
Chrome muss installiert sein (ggf. `CHROME_BIN` setzen). Der Testtreiber prüft
`t/61_asset_image.html` mit echten Mausereignissen bei 1280×900 und emuliertem
Touch bei 390×844: Bewegen, Vergrößern/Verkleinern, Bildgrenzen,
Verhältnissperren, Pointer-/Touch-Abbruch, alle acht Tastaturgriffe,
OK/Abbrechen und Größenkopplung. Anschließend wird die 5×5-PNG-Variante
pixelgenau geprüft; Original, Auswahl und Löschschutz bleiben abgedeckt.
Erwartet: beide Durchläufe mit `data-result="pass"` und jeweils mindestens
75 Prüfungen; keine FHEM-Schreibzugriffe. Der Assetmanager-Durchlauf derselben
Testdatei prüft zusätzlich die Anordnung der Hauptaktionen über der Administration
und die dort verfügbare manuelle Wiederholung des Ladens (207 Prüfungen).
Die bisherige Suche ist entfernt; Weiterentwicklung ausschließlich in #126
(later/Backlog), nicht Bestandteil des aktuellen Assetmanager-Abnahmeumfangs.
Zielordner für Assets und Ordner werden über denselben grafischen Ordnerpicker
gewählt; Auswahl allein schreibt noch nichts. Navigation darf keine Mutation
auslösen. Move-Antworten müssen die angeforderte ID, den Namen und Zielordner
bestätigen; danach zum Ziel navigieren und den Speicherort sichtbar melden.
Ordnerlöschung bleibt auf leere Ordner beschränkt und benötigt eine getrennte
Bestätigung mit Pfad. Keine rekursive Löschung an Navigationsaktionen koppeln.

Assetänderungen sind unabhängig vom Entwurf sofort wirksam. Der Datei-Menüpunkt
öffnet dieselbe Implementierung. Administration ist vorerst für alle
CMS-Bearbeiter zugänglich, kein vorgetäuschtes Rollen-/Passwortsystem.
FHEM-Authentifizierung, Geräte-/Befehlsrechte und CSRF bleiben wirksam.

Persistenz: `fhem-cms-data/<Device>/assets.json` enthält Ordner, Assetmetadaten
und Policy. Ordner sind logische Metadaten: Umbenennen/Verschieben darf keine
Datei-URLs verändern. Bestehende `media/<md5>.(png|jpg|gif|webp)`-Bilder werden ohne
Verschieben automatisch erfasst. Dokumente liegen als opake `.bin`-Dateien unter
`fhem-cms-data/<Device>/assets/`, niemals im statischen Webverzeichnis.
Gespeicherte Dokumentlinks haben die Form
`../../fhemcms-assets/<Device>/<32hex>`. Änderungen am Linkvertrag müssen
Richtext-Cleaner, Perl-HTML-Validator und LinkWidget gemeinsam berücksichtigen.

Backend: `FHEM/lib/FHEMCMS/Assets.pm`, geladen von `01_FHEMCMS.pm`.
`get <Device> assets` liest den Katalog; `set <Device> assets <base64-json>`
führt die klar begrenzten Aktionen aus. Zustandsänderungen binden den SHA256-
Katalogtoken, schreiben atomar und weisen veraltete Zustände sichtbar ab.
Upload: `begin`, geordnete `chunk`-Blöcke (64 KiB), `finish` oder `cancel`.
Je Device höchstens ein Upload, Ablauf nach 15 Minuten, keine Gesamtdatei im
FHEM-Speicher. Dokumentdownloads verwenden FHEMWEB-Authentifizierung und
`Authorized` für `get`/Device, liefern `attachment`, `octet-stream`,
`nosniff` und `sandbox`; nach jedem 64-KiB-Schreibpuffer wird der Eventloop
freigegeben. Keine blockierende Ganzdatei-Streaming-Schleife verwenden.

Löschen muss serverseitig alle Verwendungen in Live und Entwurf prüfen,
unabhängig von einer vorausgegangenen UI-Abfrage. Fundstellen enthalten Quelle,
Seite und Widget. Bei fehlenden/ungültigen Konfigurationen nicht löschen.
Historische Sicherungen und ungespeicherte Dialoge sind keine aktuellen
Referenzen; der Manager warnt vor fehlenden Dateien bei späterem Restore.
Sicherungen benötigen die Assetdateien zusätzlich zum Konfigurationsbackup.
Fehler protokollieren ohne Uploadinhalte; JSON-Parserfehler nicht mit
Originalinhalten an Log oder Browser weiterreichen.

Vorgaben: Bild3MiB, Dokument20MiB, insgesamt500MiB. Policy enthält erlaubte
Endungen mit boolescher Freigabe und Byte-Limits. Bekannte aktive Web-/Skript-
Endungen sind unabhängig von der Policy gesperrt; zusätzliche Dokumenttypen
werden nur als Download behandelt. Kein Virenscanner oder Office-Parser.
Harte Grenzen: 50MiB je Datei, 2048MiB gesamt, 2000 Assets, 200 Ordner,
10 Ordnerebenen, 1MiB serialisierte Katalogmetadaten (vor dem Schreiben prüfen).
Legacy-Bild-Uploads dürfen die Policy nicht umgehen.

Prüfungen: `t/07_asset_manager.t` (Backend/Downloads), `t/50_asset_client.test.js`
(echter persistenter Perl-Prozess mit Client-Uploads), `t/51_asset_manager.html`
(gemeinsamer Dialog, Ordner, Policy, Warnungen und Texteditorintegration).

### LinkWidget-Vertrag (Schema 5)

`fhem-link` / `cms-link` ist ein statisches Widget ohne Devices, Readings oder
Set-Kommandos. Widgetfelder: `id`, `type`, `grid`, `links`; optional `title` und
`showTitle`. Die äußere Position gehört weiterhin der Widget-Session.
Jeder der 1–200 Links besitzt eine eindeutige `id`, `kind`, `text` (1–128 Zeichen),
`showText` (Boolean), `textPosition` (`above`, `overlay`, `below`), `target`,
`grid` und optional `image`. Interne Links besitzen `page` (existierende Seiten-ID)
und zwingend `target: "self"`; externe Links `url` (HTTP(S), höchstens 2000 Zeichen,
ohne Zugangsdaten) und `target: "self" | "tab" | "window"`. Dokumentlinks besitzen
`kind: "asset"` und `asset` mit dem stabilen Dokument-Downloadpfad anstelle
von `page`/`url`; die gleichen externen Zielmodi sind möglich.

Seit Version 1.9.0 (#146): Interne Links können optional `targetMode: "modal"`
und `modalSize: "sm" | "md" | "lg"` tragen; ohne Feld gilt Seitenwechsel,
ohne Popupgröße `md`. Das optionale Feld ist nur für interne Links zulässig.
Es erweitert den strikt validierten Schema-5-Vertrag, ohne eine Schema-6-
Migration vorwegzunehmen. Backend und Frontend müssen zusammen aktualisiert
werden; ältere Validatoren weisen die neuen Felder ab. Ein Rollback erfordert
die zum Code passende Konfigurationssicherung. Das native modale `dialog`
rendert ein zweites Raster ohne die Hauptseite zu zerstören; beide teilen einen
Live-Client mit vereinigten Device-Abos. Beim Schließen werden Raster und
Popup-Abos entfernt. Verschachtelte Popups werden ausdrücklich abgewiesen.
Escape, X, Hintergrundklick und Fokus folgen dem Dialogvertrag.

Das innere `grid` enthält exakt numerische, positive Ganzzahlen `col,row,w,h`,
1-basiert, 12 Spalten, höchstens 1000 Zeilen und keine Überlappungen.
Die Seitendichte skaliert nur das äußere Raster. Gridstack wird erst beim Öffnen
des Dialogs geladen; `save(false)` erfasst **alle** inneren Knoten einschließlich
mitverschobener Kollisionspartner. Schließen/Entfernen zerstört die Instanz.
Seit Version 1.9.0 (#148): `Schema5DraftController.saveWidget` berechnet für
`fhem-link` vor dem validierten Entwurfsschreiben die Außenmaße mit
`fitLinkWidget`: belegtes Rechteck aus `linkBounds`; ein sichtbarer nichtleerer
Widgettitel ergänzt eine innere Höheneinheit. Neue Widgets verwenden den Faktor
`gridColumns / 12`. Bei Updates stammt das Referenzwidget ausschließlich aus
dem aktuellen Controller-Snapshot, nicht aus Dialogdaten. Seine Außenbreite
geteilt durch die bisher belegte Innenbreite und seine Außenhöhe geteilt durch
die bisher belegte Innenhöhe inklusive Titelzeile bestimmen getrennte Maßstäbe.
Die neuen Maße werden auf ganze Rasterfelder gerundet (mindestens eins).
Das erhält bestehende, auch manuell skalierte Außenmaße bei unveränderter
belegter Fläche; zwölf innere Spalten werden nicht zur vollen Seitenbreite.
`col,row` und sämtliche inneren Koordinaten bleiben
unverändert. Die Widget-Session akzeptiert weiterhin ausschließlich das
ursprüngliche äußere Raster vom Dialog; nur der Controller passt `w,h` an.
`previewWidget` liefert ohne Schreibzugriff einen an Token, Seite und vollständige
Widgetdaten gebundenen Plan mit Außenmaßen sowie Vorher-/Nachher-Geometrie.
`reflowSchema5Widget` hält LinkWidget und Navigation fest und verwendet den
bestehenden `moveBelowCollisions`-Mechanismus für weitere Widgets derselben Seite,
sortiert nach alter Zeile/Spalte. Nur nötige Verschiebungen nach unten sind erlaubt,
auch kaskadierend. Inhalte, horizontale Position und Größen bleiben erhalten.
Der Dialog zeigt beide Anordnungen und benennt die verschobenen Widgets.
Erst `saveWidget(..., approvedLayout)` nach ausdrücklicher Bestätigung berechnet
den Plan erneut und verlangt exakte Übereinstimmung. Ein geänderter Plan oder
Widgetinhalt wird abgewiesen; veraltete Tokens behalten die Zustandssperre.
Ohne Bestätigung werden Kollisionen weiterhin abgewiesen. Die gesamte Änderung
wird atomar mit derselben Entwurfstransaktion gespeichert. Navigation, andere
Seiten und Live werden nicht mitverschoben. Grenzen und Navigationskollisionen
bleiben Fehler. Zurück/Abbrechen verändert weder Entwurf noch Token.
Bei der Vorprüfung wirft ausschließlich der Controller vor Beginn des
Schreibtransports `WidgetLayoutError`. Die Session behandelt nur diesen Typ
als korrigierbar, ohne ihren Abschluss aufzulösen; alle anderen Fehler behalten
die bestehende Behandlung unsicherer Schreibvorgänge.
Die Darstellung verwendet dieselben belegten Grenzen und zieht deren
linke/obere Leerränder ab.
Alte Konfigurationen bleiben lesbar; nur Änderungen der belegten Fläche oder
Titelzeile passen beim Dialogspeichern die Außenmaße an. Reine Layoutänderungen
passen diese nicht an und bilden beim nächsten Dialog den neuen Referenzmaßstab.
Seit Version 1.9.0 (#70): Das Dialograster zeigt ausschließlich gegen `LINK_MEDIA`
validierte lokale Bildpfade als deckendes Hintergrundbild; Auswahl/Entfernen
und Wiederöffnen aktualisieren die Vorschau. Griff und Auswahlschaltfläche
haben darüber einen kontrastierenden Hintergrund.
`services.pages` liefert nur `{id,title}` für die Zielauswahl. Seiten-ID-Änderungen
müssen interne Referenzen atomar mitführen; Ziel-Löschungen scheitern sichtbar
an der Konfigurationsvalidierung, ohne Links stillschweigend zu entfernen.

Frontend- und Perl-Validierung müssen denselben Vertrag durchsetzen
(`js/link-widget.js`, `FHEMCMS_ValidateLinks`). Bilder verwenden ausschließlich
`media/<32 hex>.(png|jpg|gif|webp)` und den gemeinsamen Assetpicker.
Linktexte werden als Textknoten, nicht als HTML eingesetzt. Neue Tabs verwenden
`noopener noreferrer`; Fensteranfragen zusätzlich `popup`. Ein `null`-Ergebnis
bei `window.open` mit `noopener` beweist keinen Popupblocker und darf nicht als
fehlgeschlagenes Öffnen ausgegeben werden.

Regressionen: `t/48_link_widget.test.js` vergleicht Frontend und Perl;
`t/49_link_widget.html` prüft Dialog, Medien, Fehler, Rendern und echte Pointer-
Interaktionen über `t/35_schema5_scaling.test.js`. Panel-/Navigationstests sichern
tokengebundenes Speichern, unveränderte Live-Datei und Seitenreferenzen ab.

## 4. Freies HTML-Widget & Universelles Navigations-Widget

### 4.1 Freies HTML-Widget (`fcui-html-widget`)
Um benutzerdefiniertes HTML analog zu FTUI einzubinden, deaktiviert dieses Widget
gezielt das Shadow DOM. Dadurch fließen globale CSS-Klassen und Theme-Variablen in
das Widget. Der zulässige HTML- und CSS-Umfang bleibt durch die unten genannte
Sicherheitsgrenze eingeschränkt.

Die bisherige Sicherheitsgrenze bleibt auch im Light DOM bestehen: Erlaubtes HTML
wird serverseitig validiert und clientseitig bereinigt; Skripte und Ereignisattribute
werden nicht ausgeführt. FHEM-Werte werden als Text, nicht als HTML eingesetzt.
Das Beispiel zeigt nur die Rendering-Struktur, nicht die erforderliche Validierung.

```javascript
class FcuiHtmlWidget extends LitElement {
  // Deaktiviert die Kapselung -> Rendert direkt im normalen Seiten-DOM (Light DOM)
  createRenderRoot() {
    return this; 
  }
  render() {
    return html`<slot></slot>`;
  }
}
customElements.define('fcui-html-widget', FcuiHtmlWidget);
```

#### Bestehende Platzhalter beibehalten

FHEM-Werte können im Textbaustein und im freien HTML an beliebigen unterstützten
Textpositionen mit `{{Device:reading|filter}}` eingefügt werden. Der Filter ist
optional; mehrere Filter können kombiniert werden. Im freien HTML ist zusätzlich
die Elementvariante möglich:

```html
<span device="Garten" reading="temperature" filter="round(1)"></span>
```

Dabei müssen `device` und `reading` gemeinsam angegeben werden; der Elementinhalt
wird durch den Wert ersetzt. Beide Schreibweisen dürfen im freien HTML gemischt
werden. Die Elementvariante ist dort verfügbar, nicht im Textbaustein. Auch
Suchdialog, Filter, Alias- und Kanalauflösung sowie Live-Aktualisierung bleiben
erhalten. Zulässige Elemente, Attribute und weitere Grenzen stehen in der
[Platzhalter-Dokumentation](../docs/PLATZHALTER.md).

### 4.2 Universelles Navigations-Widget (`fcui-nav-widget`)
Dieses Widget kann vom Benutzer frei an jeder Stelle im Grid platziert werden, um komplexe Navigationsstrukturen innerhalb von Seiten oder Absprünge ins Web zu realisieren.

*   **Attribute:**
    *   `href`: Ziel-URL oder interne Raum-ID (z. B. `http://fhem-server:8083` oder `#wohnzimmer`).
    *   `target-type`: `internal` (schaltet per JS-Routing die Ansicht um) oder `external` (klassischer Hyperlink).
    *   `open-in`: `same` (Öffnet im aktuellen Fenster/Tab -> Standard) oder `new` (Öffnet in einem neuen Browser-Tab via `_blank`).

#### Quellcode:
```javascript
class FcuiNavWidget extends LitElement {
  static properties = {
    href: { type: String },
    targetType: { type: String, attribute: 'target-type' },
    openIn: { type: String, attribute: 'open-in' },
    icon: { type: String }
  };

  static styles = css`
    .nav-card {
      background: var(--fcui-card-bg);
      border-radius: var(--fcui-border-radius);
      padding: var(--fcui-grid-gap);
      display: flex;
      align-items: center;
      gap: 12px;
      cursor: pointer;
      text-decoration: none;
      color: var(--fcui-text);
      transition: transform 0.1s ease, background-color 0.2s ease;
    }
    .nav-card:active { transform: scale(0.97); }
    .icon { color: var(--fcui-accent); font-size: 24px; }
  `;

  render() {
    const targetWindow = this.openIn === 'new' ? '_blank' : '_self';
    
    return html`
      <a class="nav-card" href="${this.href}" target="${targetWindow}" @click="${this.handleNavigation}">
        <span class="material-symbols-rounded icon">${this.icon}</span>
        <div class="label"><slot></slot></div>
      </a>
    `;
  }

  handleNavigation(e) {
    if (this.targetType === 'internal' && this.openIn !== 'new') {
      e.preventDefault();
      // Interner Single-Page-Router-Aufruf
      window.fcuiRouter.navigateTo(this.href);
    }
  }
}
customElements.define('fcui-nav-widget', FcuiNavWidget);
```

---

## 5. UI/UX Styleguide

Ein kompromisslos stabiles und ergonomisches Dashboard basiert auf strikten Gestaltungsregeln.
Die ergänzenden, anwendungsorientierten Regeln und die Abnahmecheckliste stehen im
[Usability-Leitfaden](./USABILITY.md). Bei neuen oder geänderten Oberflächen sind
beide Dokumente anzuwenden; offene Funktionsideen im Leitfaden sind dagegen keine
automatisch freigegebenen Architektur- oder Implementierungsentscheidungen.

### 5.1 Verbindliches Widget-Design (Refs #196)

Die visuellen Vorgaben des
[fhem-cms-ui-Skills](../.github/skills/fhem-cms-ui/SKILL.md) ersetzen die
bisherigen allgemeinen optischen Widget-Vorgaben. Die nachfolgenden
Implementierungs- und Regressionserfordernisse bleiben verbindlich:
Architektur, gespeicherte Konfigurationen, Sanitizer, sichere Bedienung und
Barrierefreiheit. Technische Ausgabevorgaben für KI-HTML sind keine neue
Freigabe für Skripte oder Befehle in Widgets.

Alle 15 bestehenden Widgettypen sind auf `dev` umgestellt (Refs #196–#199):
Tabelle, SolarFlow, Uhr, Linkwidget, Thermostat, Wert-Anzeige, Schalter, Taster,
Status-Symbol, Schieberegler, Wertauswahl, Diagramm, Anrufliste, Textbaustein
und Freies HTML. Bei Freiem HTML und Text betrifft dies nur die native Hülle:
selbst verfasste Inhalte und explizite Benutzerfarben werden nicht umgestaltet.
Navigation und Verwaltungsdialoge sind keine zusätzlichen Daten-Widgettypen.

Die elf nachgezogenen Typen verwenden `js/widget-design.js` als gemeinsame
Implementierungsbasis. Die folgenden früheren allgemeinen Stilrezepte sind
nicht mehr verbindlich; neue visuelle Entscheidungen folgen dem UI-Skill.
`widget-content-fit.js` ergänzt die messende Inhaltsanpassung für Wert,
Schalter, Taster und Symbol: mindestens 12px Text, mindestens 48px Touchfläche,
bei Platzmangel scrollbare Inhalte statt unlesbarer Verkleinerung. Auch die
Kopfzeile liegt im normalen Layoutfluss und überlagert keine Inhalte.
Bestehende Raster werden nicht migriert. Neu angelegte Anruflisten erhalten
mehr Anfangshöhe für die lesbare Kopfzeile und Tabellenzeilen.
Regression: `t/84_widget_design.html` erfasst alle elf Typen im echten Raster
mit gemessenen Kachelbreiten und laufenden Theme-/Glass-Wechseln.

Vorhandene Titel, Inhalte, Ausrichtungen und explizite Benutzerfarben bleiben
erhalten. Keine erfundenen Untertitel, Badges oder Zustände zur Dekoration
hinzufügen. Tabellen behalten ihre semantischen Spalten und numerisch
ausgerichteten Werte; nicht jede Datentabelle benötigt eine Hero-Karte.

Text darf auf kleinen Kacheln nicht auf unlesbare Container-Schriftgrößen
schrumpfen. Lange Bezeichner/Werte umbrechen, zusätzliche Zeilen vertikal
scrollen. Keine horizontale Seitenverbreiterung. Transparente Flächen
übernehmen das bestehende Hell-/Dunkel-Theme; tatsächlichen Textkontrast
weiterhin prüfen. Dialogfunktionen und vorhandene Benutzerfarben bleiben
erhalten. Jede Umstellung prüft Phone-, Tablet- und Desktop-Kachelgrößen,
beide Themes, Liveupdates und unveränderte gespeicherte Konfigurationen.

**Kontakt-Karte (Refs #303):** `smart-card` mit Variante `contact` nutzt die
gleiche Komponente und echte Vorschau wie die Sensor-Karte. `contact-status.js`
übersetzt ausschließlich eindeutige oder ausdrücklich konfigurierte Werte;
unbekannte Werte dürfen nicht als geschlossen erscheinen. Pins verwenden
dieselbe Übersetzung. Die Backend-Allowlist validiert die optionalen
Zuordnungen; eine Kontakt-Karte darf keine Einheit oder Gerätebefehle speichern.
Prüfung: `prove t/131_sensor_card.t`, `node --test t/70_device_first.test.js
t/105_pin_readings.test.js` und `node --test --test-name-pattern='widget selection sorts'
t/35_schema5_scaling.test.js` müssen bestehen; der Browsertest deckt Desktop
und Mobilbreite sowie Vorschau, Zuordnung und Abbruch ab.

**Mobile Ausnahme (Refs #203):** Auf Touchgeraeten und in der mobilen Vorschau
bestimmt der Inhalt die Kachelhoehe, nicht das Desktop-Seitenverhaeltnis.
Nur die Breite wird begrenzt (`container-type: inline-size`), Titel und
Inhaltsbloecke bleiben im normalen Fluss. Keine internen Kachel-Scrollbars
als Ersatz fuer responsive Inhalte; bewusst scrollbare Tabellen/Listen oder
selbst verfasste HTML-Bereiche bleiben moeglich. Touchziele behalten mindestens
48px Hoehe. Gespeicherte Desktop-Raster und der Editor bleiben unveraendert.
Reine Liveupdates veraendern nur Werte/Attribute im bestehenden DOM:
keine unnoetigen Neuaufbauten von Karten oder HTML-Bereichen und keine
Scroll-/Fokus-Ruecksetzung. Eingebettete Frames, Karten, Animationen und
aufgeklappte Details bleiben erhalten. Pruefung aller 16 Widgettypen mit
`t/86_mobile_widgets.html`, anschliessend echte Safari-Geraeteabnahme.

#### Responsive Standardwidget-Typografie (dev, Refs #239)

`widgetTypographyCss` in `js/widget-design.js` ersetzt die festen
Inhaltsschriftgrößen der Standardwidgets. Der Custom-Element-Host ist ein
Inline-Size-Container; **innerhalb des Shadow-DOMs** erhält `.tile`
`font-size: clamp(1rem, 4.5cqi, 1.5rem)` und `line-height: 1.35`.
Die Kachel darf ihre eigene Breite nicht als Container für ihre Basisschrift
verwenden. Ihre bestehende Größen-/Inline-Containment-Regel bleibt erhalten,
insbesondere für natürliche mobile Höhen und die analoge Uhr.

Bei 180/400/600px logischer Widgetbreite ergeben sich 16/18/24px
Basisschrift, Titel bleiben zwischen 22.4 und 32px. Die Untergrenze von 16px
bewahrt die bisherige Lesbarkeit kleiner Kacheln. 4.5cqi statt des vorgeschlagenen
3.6cqi vergrößert auch mittlere 400px-Kacheln gegenüber der bisherigen
16px-Basis. Rasterinnenabstände reduzieren die tatsächlich verfügbare Breite:
im getesteten 400px-Raster sind es rund 386px und 17.36px Basisschrift.

Tabellen, Listen, Auswahlfelder, Status und Detailwerte erben diese Basis
über `em`; sekundäre Labels verwenden meist .9–.95em, Thermostatlabels
1.125em. Das kompakte Solar-Energieflussbild verwendet mindestens 16px und
bei großen Kacheln .84em der Basis (20.16px bei 24px Basis), seine Labels .9em.
Die Summenleiste behält `max(1rem, .75em)`. Das unabhängige SolarFlow-SVG
nutzt zurückhaltende 16 Koordinateneinheiten bei Gewicht 500 und eine 12er
Einheit; seine tatsächliche Bildschirmgröße hängt vom SVG-Maßstab ab.
Tabellenzellen erhalten relative vertikale Abstände und mittige Ausrichtung.
Lange Inhalte umbrechen; bei festen Desktophöhen wird gescrollt statt die
gesamte Thermostatbeschriftung per JavaScript bis auf 4px zu verkleinern.
Bestehende Raster, Freeform-Rechtecke, Abstände und Anfangskonfigurationen
(insbesondere fünf Anrufzeilen) werden nicht geändert. Größere Texte können
in niedrigen Bestandskacheln zusätzliche Scrollhöhe benötigen.
Solar-Ertragskarten bleiben oberhalb 600px Containerbreite maximal 210px hoch:
gemeinsame Subgrid-Zeilen reservieren 70px für die Überschrift und 128px für
die Ertragsliste plus den bestehenden 12px Abstand. Die vergrößerten
Ertragszeilen scrollen innerhalb ihrer Liste, alle Werte bleiben erreichbar.
Bei schmaleren Kacheln bleibt die natürliche Kartenhöhe erhalten.
Das Solar-Flussbild bleibt unter 370px, die Summenleiste unter 90px im
bestehenden Referenztest; kompaktere interne Summenabstände gleichen die
größere Schrift aus, ohne die äußeren Widget-/Rasterabstände zu ändern.
Die Stationen reservieren horizontal 4px statt 12px Innenabstand. So bleibt
auch bei abweichenden Linux-/Arial-Schriftmetriken mehr Breite für lesbare
Beschriftungen; der vertikale Verbindungskorridor ist 40px statt 80px hoch und
bietet zusätzliche Reserve gegenüber dem 370px-Limit. Der Referenztest misst
zusätzlich Arial, Georgia und Monospace einschließlich Textüberlauf,
Stationsausrichtung und Flussverbindungen.
Die Wetterkachel bricht Temperatur-/Symbolgruppen bei Platzmangel um;
unter 200px Containerbreite wird die Vorhersage zur zweispaltigen Liste,
statt mit größeren Texten horizontal überzulaufen.

Wert, Schalter, Taster und Symbol behalten die messende Inhaltsanpassung
mit mindestens 90 Prozent Ausnutzung der knapperen Achse. Die Referenzmessung
erfolgt unbeschränkt und einzeilig; anschließend werden mobile Umbruch- und
Breitengrenzen wiederhergestellt. Dadurch verfälscht ein Umbruch der großen
Referenzschrift nicht die endgültige Schriftgröße.
Freies HTML bleibt vollständig ausgenommen. Der Textbaustein erhält für
unformatierte Inhalte eine responsive Standardschrift von 18–24px; seine
Überschriften bleiben relativ. CSS überschreibt keine explizite Inlinegröße.
Der bestehende Richtext-Cleaner entfernt allerdings `font-size` bereits beim
Import und Speichern; diese Änderung erweitert ausdrücklich nicht die
Frontend-/Backend-Allowlist. Dialoge erhalten keine neue globale Basisschrift.

Anrufliste, Solar-Stationen und Textbaustein berücksichtigen zusätzlich den
Freeform-Skalierungsfaktor: Bei ausreichend breiten Kacheln werden bei 0.5
Skalierung mindestens 18px für Anruftext/Textbaustein und 14.4px für
Solarlabels auf dem Bildschirm erreicht. Die Kachelbreite begrenzt die
Gegenvergrößerung, da eine 45px breite Kachel keine lesbaren mehrspaltigen
Inhalte aufnehmen kann. Die Anrufliste gibt dem Namen mehr Platz; auf schmalen
Kacheln erscheinen die semantischen Tabellendaten als beschriftete Zeilenkarten.
Bei fester Desktop-Höhe bleiben mehr Inhalte durch Kachelscrollen erreichbar;
auf Mobilgeräten wächst die Kachel mit ihrem Inhalt.

Regression: `t/99_widget_typography.html` misst alle 16 Standardwidgets plus
HTML-/Richtextreferenzen im echten Grid und Freeform bei 180/400/600px,
Browser-Viewports 390/768/1440px und
Freeform-Skalierungen .25/.5/1/1.5; die mobile Vorschau prüft zusätzlich
unkollabierte natürliche Tabellen-/Uhrhöhen. Basisschrift, relative Labels,
90-Prozent-Inhaltsfit, horizontaler Überlauf und unveränderte Konfigurationen
werden numerisch geprüft. Aufruf:
`node --test --test-name-pattern='standard widget typography' t/35_schema5_scaling.test.js`.
Die bestehenden Titel-/Fit-, Theme-, Mobile-, Anruflisten-, Solar-Kompaktheits-
und Volvo-Tests gelten mit unveränderten Grenzwerten weiter.

#### Themevertrag für alle bestehenden und künftigen Widgets (Refs #198)

- Detail- und Aktionsbuttons verwenden wie VolvoConnect
  `createWidgetIconButton('info', label)` bzw. `createWidgetIconButton('actions', label)`
  und `widgetIconButtonCss` aus [widget-design.js](../www/fhem-cms/js/widget-design.js).
  Keine eigenen Unicode-Symbole verwenden; „a“ nur anbieten, wenn es Aktionen gibt.

**Google-Styles immer unter Beachtung des tatsächlichen Seitenthemes übernehmen.**
Referenz sind die freien HTML-Entwürfe „Solaranlage Übersicht“ und „Volvo EX40“:
geerbte Textfarbe, dezente transparente Teilflächen, keine eigenen globalen
Hintergründe. Ein einzelner Screenshot im Standard-Glass-Theme reicht nicht.

- Die äußere `.tile` behält `background: var(--cms-surface, #202e27)`,
  den Theme-Rahmen `var(--cms-frame, #7f8c84)` und den Radius der CMS-Hülle.
  `color: inherit` übernimmt den Seitentext, SVG-Text und Uhrzeiger nutzen
  `currentColor`. Nicht den Widgethintergrund ersatzlos transparent machen:
  sonst fehlt die vom Benutzer eingestellte Glass-Fläche.
- Farben und Flächen nicht beim Erstellen aus `getComputedStyle` kopieren oder
  als Inlinewerte einfrieren. CSS-Variablen müssen während der Anzeige weiter
  vererbt werden, damit Themewechsel ohne Neuaufbau wirken.
- Liquid Glass übernimmt die **aktuellen** Werte für Transparenz, Blur und Glanz
  sowohl im Raster als auch im freien Layout und in den jeweiligen Vorschauen.
  Pins bleiben von der Kartenfläche ausgenommen; Karten auf Grundrissseiten
  verwenden die Einstellungen. Keine eigenen festen
  Opazitäten für die Außenfläche und keine zweite deckende Oberfläche darüber.
  Dialoge übernehmen die eingestellte Transparenz des Seitenthemes dynamisch;
  die Seite bleibt hinter Widgetdialogen sichtbar und gesperrt. Verschachtelte
  Editorhüllen dürfen den Hintergrund nicht mehrfach abdunkeln.
- Innere Flächen nur dezent; Rahmen und Trenner folgen dem
  [fhem-cms-ui-Skill](../.github/skills/fhem-cms-ui/SKILL.md). Keine zusätzliche
  `--cms-surface`-Ebene etwa in
  Tabellenköpfen oder SVG-Stationen. Semantische Akzentfarben sind erlaubt,
  dürfen die geerbte Textfarbe aber nicht pauschal ersetzen.
- Nur die gewünschte Darstellung übernehmen, keine zusätzlichen Inhalte
  erfinden: SolarFlow bleibt **ausschließlich das animierte Flussbild** mit
  Werten in den Stationen, ohne weitere Wertekacheln.
- Abnahme auf echtem Schema-5-Raster mit Hell, Dunkel, OLED, Catppuccin und
  Liquid Glass, Themewechsel ohne Remount, mehreren Glass-Transparenzen
  (einschließlich 88 %), Intensitäten und wechselnden Hintergrundbildern.
  Gemessene Außenfläche/Textfarbe mit einem freien HTML-Referenzwidget im
  selben Raster vergleichen. Die lokale visuelle Prüfung in VS Code auf
  `127.0.0.1` erfolgt ausdrücklich mit **Liquid Glass**.

Regression: `t/83_widget_theme_design.html` vergleicht Tabelle, SolarFlow, Uhr
und Links mit einem freien HTML-Referenzwidget einschließlich dynamischer
Appearance-Änderungen. Vorhandene Größen-, Dialog- und Funktionstests bleiben
zusätzlich verbindlich.

### 5.2 Touchscreen-Optimierung für Wandtablets
*   **Mindest-Interaktionsfläche:** Kein klickbares Element oder Steuerung darf eine physische Touch-Fläche von weniger als **`48px × 48px`** aufweisen, um Fehlbedienungen an der Wand zu minimieren.
*   **Visuelles Klick-Feedback:** Jedes interaktive Element muss bei Berührung (`:active`) unverzüglich über CSS herunterskaliert werden (`transform: scale(0.96)`). Dieses haptisch-visuelle Feedback muss stattfinden, noch bevor das WebSocket-Event den Server erreicht hat, um Mehrfachtips ungeduldiger Nutzer zu unterbinden.

### 5.3 Einheiteneingaben: Freitext mit Vorschlagsbuttons (verbindlich)

Für **alle bestehenden und künftigen Widgets und gemeinsamen Dialoge** gilt
bei frei wählbaren Anzeigeeinheiten das Muster des Widgets **Wert**:

- Beschriftetes, jederzeit frei editierbares Textfeld, maximal 16 Zeichen,
  `autocomplete="off"`. Ein leeres Feld bedeutet **keine Einheit**.
- Direkt darunter eine umbrechende Gruppe anklickbarer Einheiten-Vorschläge
  wie °C, %, W oder kWh. Vorschläge sind keine abschließende Allowlist:
  eigene Beschriftungen wie `N·m` oder `kg/s` bleiben möglich.
- **Kein Einheiten-Dropdown, kein „Andere …“-Zwischenschritt und kein
  ausschließliches Datalist-Popup** für solche Anzeigeeinheiten.
- Gemeinsame Umsetzung über
  [`unit-input.js`](../www/fhem-cms/js/unit-input.js):
  `unitSuggestions(input)` für Vorschlagsbuttons und `unitInputCss` für
  Darstellung in Light DOM und Shadow DOM. Keine widgeteigenen Kopien der
  Vorschlagsliste oder abweichende Chip-Styles einführen.
- Native `button type="button"` in einer beschrifteten Gruppe
  `Einheiten-Vorschläge`; ein Vorschlag füllt ausschließlich sein zugehöriges
  Feld und löst `input`/`change`, aber keine Formularübermittlung aus.
  Eingaben und Buttons müssen per Tastatur bedienbar bleiben.
- Vorhandene Units, eigene Texte und ausdrücklich leere Units beim
  Speichern/Wiederöffnen erhalten. Steuerzeichen und Überlänge sichtbar
  ablehnen; zusätzliche Grenzen des Speicherformats beachten. Beim
  Textplatzhalter sind außerdem Filter-/HTML-Trennzeichen unzulässig.
- Einheiten ändern nur die **Beschriftung**, nicht den Messwert. Falls eine
  Auswahl fachlich eine **Umrechnung** steuert oder ausschließlich definierte
  Werte erlaubt, muss sie gesondert beschriftet und validiert bleiben.
  Beispiel: SolarFlow-Leistungsreadings akzeptieren nur W/kW und rechnen
  diese auf Watt um; dort ist die begrenzte Auswahl beabsichtigt.
- Ein Automatikmodus ist separat von der Einheit abzubilden: Bei
  Tabellensummen schaltet eine Checkbox die Übernahme aus den Einzelwerten.
  Ausgeschaltete Automatik plus leeres Feld bedeutet ausdrücklich keine
  Summeneinheit; dieser Zustand ist nicht mit Automatik gleichzusetzen.

Bei Erweiterungen sind mindestens Vorschlagsklick, eigene Einheit, Leeren,
Speichern/Wiederöffnen, Validierungsfehler und Light-/Dark-Darstellung zu
prüfen. Bestehende Referenztests:
[`44_placeholder_units.html`](../t/44_placeholder_units.html) und
[`46_unit_inputs.html`](../t/46_unit_inputs.html).

### Reading-Auswahl mit Suche (verbindlich)

Alle bestehenden und zukünftigen Widgetdialoge mit auswählbaren Readings
bieten unmittelbar beim Anklicken oder per Tastatur am jeweiligen Feld den gemeinsamen Suchdialog aus
[`reading-picker.js`](../www/fhem-cms/js/reading-picker.js). Die Suche
vergleicht Teilstrings ohne Beachtung der Groß-/Kleinschreibung; mehrere
Suchwörter müssen alle vorkommen. Vorhandene Auswahlbeschränkungen, etwa
geloggte Readings, bleiben erhalten. Optionale leere Werte und gespeicherte,
derzeit nicht verfügbare Readings dürfen nicht verloren gehen.

Die Reading-Suche erscheint unmittelbar unter dem betreffenden Feld statt
als modales Popup, sodass dessen feste Bezeichnung beziehungsweise der
benutzerdefinierte Zeilenname sichtbar bleibt. Escape schließt ausschließlich
die Suche. Dynamisch hinzugefügte Felder und nach Gerätewechsel erneuerte Optionen
müssen dieselbe Suche anbieten. Auswahl löst die bestehenden Feldereignisse
für Entwurf und Vorschau aus; Abbrechen ändert nichts. Gesperrte Felder
öffnen keinen Suchdialog. Suchfeld, Ergebnisse und Abbruch sind per
Tastatur erreichbar; die Trefferliste darf lange Namen und Listen nicht
abschneiden. Bestehende Suchdialoge für Platzhalter und Bedingungen bleiben
erhalten. Neue Widgettypen sind in der gemeinsamen Dialogintegration zu
registrieren und mit Browserregressionen für dynamische Felder zu prüfen.

Device- und Reading-Auswahldialoge sollen im gesamten CMS gleich aussehen
und gleich bedienbar sein. Wo fachlich möglich, ist die kombinierte Auswahl
des Bedingungsdialogs das Vorbild: Device und Reading gemeinsam suchen,
Einheit und Filter nur bei dafür geeigneten Zielfeldern anbieten. Bei mehreren
Readings desselben Devices bleibt deren Suche auf dieses Device beschränkt.
Zusätzliche Auswahlbuttons neben den Device- und Readingfeldern entfallen.
Bestehende Capability- und Logfilter sowie Abbruch und Tastaturbedienung
dürfen dabei nicht verloren gehen.

### 5.4 Verbindliche semantische Farbverwendung

Die Farbverwendung folgt dem [fhem-cms-ui-Skill](../.github/skills/fhem-cms-ui/SKILL.md):
Licht und Dimmer nutzen warme Amber-Akzente, Heizung Orange-Rot, Kühlung,
Klima und Wasser kühle Blau-/Cyan-Akzente, bestätigte Sicherheits-/OK-Zustände
Grün und Warnungen, ausdrücklich zugeordnete offene Zustände sowie schwache
Batterien Gelb/Rot. Inaktive Geräte bleiben neutral und zurückhaltend.

Farbkodierung ist ein Zusatzsignal und nur für eindeutig bekannte fachliche
Zustände zulässig. Bestehende Konfigurationen und explizite Benutzerfarben
bleiben erhalten; eine gestalterische Vorgabe allein autorisiert keine
automatische Umfärbung bereits gespeicherter Inhalte.

Eine generische Tabelle färbt Messwerte nicht allein anhand ihres Vorzeichens
oder Readingnamens ein. Bedeutung und Farbe müssen fachlich gesichert sein.

Generische Schalter kennen kein Gewerk und dürfen „An“ daher nicht pauschal als
sicher/erfolgreich grün markieren. An, Aus und unbekannt erhalten zusätzlich
sichtbare Symbole und zugängliche Namen; unbekannt ist weder Aus noch sicher.
Beim konfigurierbaren Status-Icon-Widget bleiben explizite Benutzerfarben
unverändert, nicht zugeordnete Werte erscheinen ausdrücklich als unbekannt,
mit Rohwert und ohne Statusfarbe.

### 5.5 Rückmeldung, Barrierefreiheit und sichere Bedienung

- **Interaktionsfläche:** Klick- und Touch-Ziele sind mindestens `48 × 48` CSS-Pixel
  gross. Kernaktionen dürfen nicht nur bei Hover erreichbar sein; Tastaturfokus
  bleibt sichtbar und Bedienelemente erhalten einen zugänglichen Namen.
- **Responsive Bedienung:** Phone, Tablet und Desktop werden geprüft. Auf Phone-
  Breite darf kein horizontales Seiten-Scrolling für die Bedienung nötig sein.
  Touch-Gesten, insbesondere Ziehen und Slider, dürfen das vertikale Scrollen
  nicht versehentlich verhindern oder Werte verändern.
- **Kontrast und Zustände:** Text erreicht mindestens `4.5:1`, grosser Text mindestens
  `3:1` Kontrast gemäss WCAG 2.2 AA. Zustände werden nicht ausschliesslich über
  Farbe vermittelt. Für frei gewählte Hintergründe ist der tatsächliche Kontrast
  der Textfarbe zu prüfen; Statusfarben und Theme-Farben allein garantieren keinen
  lesbaren Text.
- **Status und Draft/Live:** Speichern, Warten, Erfolg, Fehler, veraltete Werte,
  Offline-Zustand und abweichender Entwurf sind sichtbar und verständlich.
  Vorschau, Entwurf und veröffentlichter Stand dürfen nicht verwechselt werden.
  Eine Aktion gilt erst nach bestätigter Rückmeldung als erfolgreich; bis dahin
  wird ein ausstehender Zustand gezeigt und Fehler lassen sich nachvollziehen.
- **Bauen und Bedienen:** Steuerungswidgets senden im Bearbeitungsmodus keine
  realen FHEM-Befehle. Eine Vorschau muss klar als solche erkennbar sein. Der
  Ansichtsmodus ist nur eine Darstellung und ersetzt keine Backend-Autorisierung.
- **Dialoge:** Dialoge sind beschriftet, per Tastatur bedienbar und bieten klar
  benannte Speichern-/Abbrechen-Aktionen. Progressive Offenlegung reduziert
  unnötige Auswahl; höchstens drei Einstellungsgruppen oder Tabs sind ein
  Orientierungswert, keine Pflicht, Informationen künstlich zu verteilen.
  Destruktive Aktionen erläutern konkret, was geändert oder gelöscht wird und
  verlangen die für den freigegebenen Ablauf festgelegte Bestätigung.
- **Sichere Darstellung:** Gerätewerte und Nutzereingaben bleiben Text und werden
  nicht ungeprüft als HTML in das DOM eingefügt. Live-Vorschauen verwenden
  verfügbare, autorisierte Daten oder klar erkennbare Beispieldaten; für
  Platzhalter und freies HTML gelten weiterhin die jeweiligen Sanitizer- und
  Validierungsregeln.
- **Unmittelbare Wirkung:** Funktionen ausserhalb des Draft-/Publish-Workflows,
  insbesondere Asset-Uploads und -Löschungen, kennzeichnen ihre Wirkung vor der
  Aktion eindeutig. Einstellungen zu Formatierung oder Darstellung zeigen,
  soweit verfügbar, eine nachvollziehbare Vorschau des Ergebnisses.

### Einheitliches Schließen-X

Schließen-Flächen in Dialogen, Popups und sonstigen überlagerten Ansichten
verwenden den gemeinsamen Vertrag aus `js/close-button.js`: klassisches SVG-X,
48 × 48 CSS-Pixel, einem gut sichtbaren, grossen SVG-X, Theme-Farben, sichtbarer Fokus sowie passendes `aria-label`
und `title`. Das X steht oben rechts. Native Dialoge erhalten es über
`showCmsModal`; vorhandene Schließen-Buttons können mit `styleCloseButton`
gestaltet werden. In Shadow DOM muss `closeButtonCss` im jeweiligen Baum
verfügbar sein; für globale Flächen stellt `installCloseStyles` die Styles bereit.
Das X nutzt den vorhandenen Cancel-/Schließenpfad einschließlich Dirty- und
Busy-Schutz, niemals einen direkten Discard. Verschachtelte Dialoge schließen
nur die oberste Ebene. Escape verwendet denselben Cancel-Pfad und darf nicht
die Auswahl hinter einem Shadow-DOM-Dialog aufheben. Browserregression:
`node --test --test-name-pattern='shared close buttons|Freeform groups support|DWD weather renders' t/35_schema5_scaling.test.js`.
