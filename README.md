# fhem-cms

Frontend zur Erstellung grafischer Oberflächen für FHEM, einschließlich freier Seiten und Inhalte wie in einem klassischen Content-Management-System.

**Interaktive Live-Demo:** [stapetz.github.io/fhem-cms](https://stapetz.github.io/fhem-cms/?demo=true)
zeigt Liquid-Glass-Freeform-Seiten, Bilder-Slideshow, Container, Licht-/Jalousie-/Klima-Kacheln,
Drei-Tage-Wetter für Oldenburg und ein vollständiges SolarFlow mit mehreren Ertragskarten.
Alle Demo-Änderungen bleiben lokal im Browser.

**Aktuelle stabile Version: 1.60.0**

## Neu in 1.60.0

- **Solar und Energiefluss:** Sechs Darstellungen, mehrere PV-Anlagen und
  Einzelverbraucher, optionale Historie und direkt wählbare Theme-Vorschauen.
  Vorhandene SolarFlow-Widgets können auf Wunsch übertragen werden.
- **Sat-Receiver:** Verbesserte Sender- und Bouquet-Auswahl, Radio und
  Tonspurwahl sowie zusätzliche EPG-Informationen und stabilere Wiedergabe.

## Neu in 1.59.0

- **Raumklima:** Optionaler Temperaturverlauf für geloggte Readings mit
  einstellbarem Zeitraum; bestehende Karten bleiben unverändert.
- Sensor-, Kontakt-, Batterie-, Gerätestatus- und Raumklimakarten lassen sich
  wieder speichern.

## Neu in 1.58.0

- **Sat-Receiver:** FHEM-Receiver oder SAT>IP-Gerät mit Live-TV, Radio,
  Suchlauf, Senderfiltern und gemeinsamen Receiverprofilen nutzen. Die
  Wiedergabe hängt von Receiver und Browser ab.
- **Wertverlauf:** Eine kompakte Kurve zeigt protokollierte Readingwerte
  direkt im Wert-Widget; die Demo enthält ein simuliertes Beispiel.
- **Netzwerkkarte:** Bestätigte FRITZ!Box-Mesh-Uplinks ergänzen die Hierarchie;
  die Hauptbox kann ausgewählt werden und die Darstellung ist kompakter.
- Neue Navigationsseiten werden direkt im Dialog konfiguriert. Solarwidgets
  animieren gültige Werte auch bei abweichender Leistungsbilanz.

## Seit 1.19.0

- **Widget-Verbund:** Container mit verschachtelten Widgets lassen sich direkt
  bearbeiten, verschieben und mit ihrem Inhalt kopieren. Widgets können
  zwischen Containern und Seitenfläche gezogen werden.
- **Anzeigeinstrument:** Numerische Readings als Balken oder Halbkreis mit
  einstellbarem Bereich, Einheit und Farbverlauf; ohne Gerätebefehle.
- Device- und Readingfelder öffnen die Suche direkt. Der native Farbwähler
  wird einheitlich in Widgets und Texteditor verwendet.
- Aktualisierte [Anwenderanleitung](docs/ANWENDER.md) und bebilderte
  [Galerieanleitung](docs/BILDERGALERIE.md).

Releaseumfang: #28, #191, #341 und #342. Ein schreibender Rundregler ist
nicht enthalten.

## Neu in 1.18.0

- **Einrichtungsassistent:** Magic oder geführte Auswahl mit Räumen, Geräten,
  überschreibbaren Widgetvorschlägen und echten, aktionsfreien Vorschauen.
  Zielgerät, Theme und Freeform-Dichte greifen in einem durchgängigen Ablauf
  ineinander. Die Erstinstallation bleibt bis zur Veröffentlichung wiederholbar.
- **Bild anzeigen / Slideshow:** Einzelbilder oder Bildfolgen aus lokalen
  Assets, manuelle Auswahl oder dynamische Ordner, Übergänge, Touch-/Tastatur-
  Navigation und unabhängige Wiedergabe mehrerer Kacheln.
- Hintergrundfarbe mit integrierter Transparenzwahl, kompakter Autoplay-
  Konfiguration und übersichtlicher Bildauswahl mit Thumbnails und Reihenfolge.
- Navigation direkt am Element bearbeiten und skalieren; Assetrichtlinien
  pro CMS in der globalen Administration verwalten.
- Energiequellen mit expliziten Einheiten, Flussrichtungen und Detailinformationen.
- Bebilderte Anleitungen für [Einrichtung](docs/EINRICHTUNG.md) und
  [Bildgalerie](docs/BILDERGALERIE.md), jeweils mit animiertem Rundgang
  und 2,5 Sekunden je Ansicht.

Releaseumfang: #255, #293, #318–340. Die noch offene Gesten-Story #290
ist nicht enthalten; #255 dokumentiert die bestätigte Geräteabnahme, keine
neu nachgewiesene Safari-Absturzursache.

## Neu in 1.17.0

- Einheitliche Gerätesuche mit Spaltenfiltern in den Widgetdialogen.
- Widget-Aktionen bleiben auch an Bildschirmrändern erreichbar; die Checkbox
  für die Titelanzeige ist im Lichtdialog ausgerichtet.
- Die Lichtsteuerung unterstützt einfache Shelly-Schalter und vermeidet bei
  ausreichend Platz einen überflüssigen Scrollbalken.
- Bei unklaren Antworten zeigt der Editor den Entwurfsstatus als ungeklärt.
- Release-Notizen lassen sich vor der Controls-Generierung prüfen; die
  GitHub-Actions verwenden Node-24-kompatible Versionen.

Releaseumfang: #161, #311, #312, #314, #315, #316 und #317.

## Neu in 1.16.0

- **Smart Cards:** kompakte Karten für Sensoren, Kontakte, Batterie- und
  Gerätestatus, Raumklima sowie Licht und Schalter.
- **Lampen-Widget:** Helligkeit, Farbe und Weißton abhängig von den
  tatsächlich verfügbaren Gerätebefehlen steuern.
- Konfigurationsvorschauen, optionale Untertitel und automatische
  Zustandssymbole; Formatvorschau für Platzhalter in Text und freiem HTML.
- Erweiterte Thermostat-Geräteauswahl, Vorzeichenkonventionen für Netz und
  Speicher sowie bedienbare Seitenvorschau.
- Verbesserte Dialoge und Glasdarstellung, zentrierte Platzierung,
  erneuter Aufruf des Assistenten und bestätigtes Löschen belegter Seiten.
- Das VolvoConnect-Kartenraster übernimmt die tatsächliche Zeilenhöhe der Seite.

Releaseumfang: #160, #211, #256, #280, #300–310 und die freigegebenen
Teilumfänge von #289 und #293. Die übrigen Anforderungen dieser beiden Stories
bleiben offen; die Safari-Meldung #255 ist nicht als behoben nachgewiesen.

## Neu in 1.15.0

- **Graph-Widget:** mehrere FileLog-/DbLog-Datenreihen, verschiedene Diagrammtypen,
  interaktive Detailwerte und Zeitnavigation mit Maus oder zwei Fingern.
  Die verschobene Kurve bleibt beim Nachladen an ihrer Position.
- **Systemstatus:** SYSMON-Werte, Logstatus und Verlaufsgraphen mit
  vorbelegten, überschreibbaren Zuordnungen und beliebig ergänzbaren Reihen.
  Ohne vorhandenes SYSMON-Device erscheint ein Einrichtungshinweis; es wird
  kein Device automatisch angelegt.
- **Live-Eventmonitor** mit Filter, Pause und eingebetteter Ansicht.
- **Bedingungen:** ein gemeinsamer Assistent für Widget-Sichtbarkeit sowie
  HTML- und Textbereiche, einschließlich dokumentierter manueller Syntax.
- **Freies HTML:** validierte deklarative FHEM-Set-Aktionen ohne JavaScript.
- **Mehrfachauswahl und Gruppen:** gemeinsam verschieben, gruppieren/auflösen
  und zwischen freien Seiten übertragen. Auch Floorplan-Pins sind auswählbar;
  ausschließlich ausgewählte Widgets erhalten individuelle Konturen.
- Drei Navigationsstile, alphabetische Widget-Auswahl mit Vorschauen,
  verbesserte Schalterdarstellung, Solar-Kacheln und Smartphone-Querformat.
- Gemeinsamer Logquellen-Cache mit Verwaltungsansicht; Entwicklungsstände
  sind im Seitenkopf als solche gekennzeichnet.

Releaseumfang: #144, #227, #254, #257–269. Das noch nicht nachgewiesen behobene
Safari-Rotationsproblem (#255) und unfertige Aufgaben sind nicht enthalten.

## Neu in 1.14.0

- **Interaktiver Floorplan:** Grundriss als Seitenbild, kompakte Pins mit
  ausgewählten Livewerten und vollständige normale Widgetkarten bei Bedarf.
- Bildbezogene Prozentpositionen, Direktplatzierung mit Maus/Touch und
  Tastatur-Feinjustierung; große Bedienflächen auch auf skalierten Seiten.
- Schalter/Taster live kurz tippen zum Schalten oder mindestens 400 ms halten
  für die Detailkarte; Editor und Vorschau senden keine Pin-Gerätebefehle.
- Eigenes Hintergrundbild pro Seite trotz globaler Startseitenvererbung,
  individuelle Abdunklung und optionale normale Karten auf Pin-Seiten.
- Einheitliche Schließen-X in Dialogen und Widgets sowie große,
  erst nach Auswahl eingeblendete Widget-Werkzeuge.
- [Ausführliche Anleitung „Floorplan Küche“ mit elf echten Screenshots](docs/FLOORPLAN.md)
  sowie die [GitHub-Wiki-Fassung](https://github.com/stapetz/fhem-cms/wiki/Floorplan-Kueche).

Releaseumfang: #243–253, einschließlich der fünf Pin-Stories und ihrer
abgenommenen Folgekorrekturen. Andere Entwicklungsänderungen sind nicht enthalten.

## Neu in 1.13.0

- Freehtml bewahrt die Freeform-Geometrie auch beim Speichern leerer Inhalte;
  SVG-Rechtecke unterstützen Breite und Höhe (Issue #228).
- Freehtml erlaubt jetzt bis zu 50.000 Unicode-Zeichen (#229, #233).
- Numerische SVG-Readings, lokale SVG-Referenzen, Clip-Pfade, Masken,
  Motion-Paths und numerische CSS-Standardwerte sind unterstützt (#230, #231).
- SVG-Patterns und weitere passive CSS-Eigenschaften einschließlich
  `content` für Pseudoelemente sind erlaubt (#232, #234, #235).
- Passive SVG-`animate`-Animationen sind erlaubt; für Geometrie empfiehlt sich
  `attributeType="XML"` (#236).
- HTML-Blockkommentare in CSS sind erlaubt. Freehtml-Ablehnungen zeigen
  Zeile und einen Codeausschnitt mit markierter Problemstelle (#241).
- Die globale Administration bietet Bestand, Purgen/Löschen und JSON-Import
  als Entwurf sowie Export direkt je CMS-Bestandszeile, ohne globale CMS-Auswahl.
  Seiten- und Darstellungseinstellungen bleiben im jeweiligen CMS;
  JSON-Transfer entfällt dort im Dateimenü (#237).
- Kioskseiten blenden live die Navigation aus, bleiben im Editor markiert
  erreichbar und bieten eine kopierbare Live-URL. Navigationseinstellungen
  sind auf jeder Seite erreichbar (#238).
- Größere, mit dem Widget skalierende Standardinhalte, Schaltericons und Uhr
  sowie grafische Anrufsymbole (#239). Eigene HTML-/Text-CSS-Größen bleiben erhalten.
- Ausgewogene SolarFlow-Kreiswerte, größere native Anruflistentexte und
  lesbare Solarübersicht sowie responsive Standardtextgröße im Textbaustein
  für Desktop, Tablet und Phone (#239). Eigene Freehtml-Layouts werden
  durch diese Standardwidget-Typografie nicht verändert.
- CMS-Startseiten revalidieren ihren Browsercache vor dem Laden; der
  HTML-Dialog zeigt den tatsächlich geladenen Codeprüfungsstand (#242).

Releaseumfang: #228–242. Die abgenommenen Änderungen einschließlich Kiosk
und der Release-Dokumentation (#240) werden gemeinsam veröffentlicht.

## Neu in 1.12.0

- Pixelgenaues Freeform-Layout (Schema 6) als Alternative zum Raster, mit gemeinsamen Seitengrößen und Navigation.
- DWD-Wetter online oder über `DWD_OpenData`, mit Warnungen, Vorhersage und wählbarer Quelle für die Ist-Temperatur.
- Verbesserte Mobilansicht, analoge Uhr und Popup-Scrollschutz in Safari. Widgets können weiterhin kopiert werden; das Vorlagenmenü entfällt.

## Neu in 1.11.0

- Natives VolvoConnect-Widget mit Kompakt-/Vollansicht, Info- und Aktionspopup,
  Galerie, Reading-Sichtbarkeit sowie verschiebbaren und skalierbaren Detailkarten.
  Voraussetzung ist das VolvoConnect-Modul; Anleitung und Screenshots siehe unten.
- Neues Widget **Solar und Energiefluss** mit optionalen Ertragskarten.
  Beide Solarwidgets unterstützen auch passende Leistungsmesser und zeigen
  keinen erfundenen Hausverbrauch.
- Einheitliches, themegerechtes Widgetdesign; bessere mobile Skalierung,
  Safari-Darstellung und stabile Scrollposition bei Liveupdates.
- Geräte zuerst auswählen und passende Widgets vorschlagen lassen;
  **Wert auswählen** für diskrete Set-Listen als Dropdown oder Buttonleiste.
- Einheitlich breite Widgetdialoge, übersichtliche Tabelleneinheiten,
  automatische Bezeichner und CMS-weit eindeutige Widget-IDs.
- Freies HTML mit geprüfter HTML/SVG/CSS-Positivliste, sicheren Einbettungen
  und lokaler Live-Fahrzeugkarte; keine freie Skriptausführung.
- Neu geordnete Menüs, gemerkte Bearbeitungsraster, rasterfreie Vorschau,
  einheitliches Escape-Verhalten und deutsche Datumsdarstellung.

## VolvoConnect-Widget

Das native Fahrzeugwidget bietet eine Kompaktkachel mit Info-Popup oder eine
eingebettete Vollansicht mit anpassbaren Detailkarten und Fahrzeugaktionen.
**Es funktioniert ausschließlich zusammen mit dem
[VolvoConnect-Modul](https://github.com/stapetz/fhem-modules/tree/main/docs/volvo)
aus `stapetz/fhem-modules`, nicht als eigenständige Volvo-Anbindung.**

[Bebilderte Widgetanleitung, Modulinstallation und Bedienung im GitHub-Wiki](https://github.com/stapetz/fhem-cms/wiki/VolvoConnect-Widget)
· [Installations- und Betriebsanleitung des Moduls](https://github.com/stapetz/fhem-modules/blob/main/docs/volvo/DOKUMENTATION.md)
· [FHEM-Wiki: VolvoConnect](https://wiki.fhem.de/wiki/VolvoConnect)

## VolvoConnect-Widget

Das native Fahrzeugwidget bietet eine Kompaktkachel mit Info-Popup oder eine
eingebettete Vollansicht mit anpassbaren Detailkarten und Fahrzeugaktionen.
**Es funktioniert ausschließlich zusammen mit dem
[VolvoConnect-Modul](https://github.com/stapetz/fhem-modules/tree/main/docs/volvo)
aus `stapetz/fhem-modules`, nicht als eigenständige Volvo-Anbindung.**

[Bebilderte Widgetanleitung, Modulinstallation und Bedienung im GitHub-Wiki](https://github.com/stapetz/fhem-cms/wiki/VolvoConnect-Widget)
· [Installations- und Betriebsanleitung des Moduls](https://github.com/stapetz/fhem-modules/blob/main/docs/volvo/DOKUMENTATION.md)
· [FHEM-Wiki: VolvoConnect](https://wiki.fhem.de/wiki/VolvoConnect)

## Neu in 1.10.0

- Widgets und Seiten duplizieren, Widgets als Vorlagen mit neuem Zielgerät
  wiederverwenden und direkt auf der Seite löschen; Änderungen bleiben im Entwurf.
- Widgetdialoge nach Aufgaben gruppiert, passende Geräte-/Reading-Vorschläge,
  kompakte Informationshierarchie und konsistente semantische Statusfarben.
- DbLog-Abfragen im Hintergrund mit Ladeanzeige, Cache und Timeout.
- Einrichtungsassistent mit Temperaturverläufen, gepunktetem Fortschritt und
  schlanker Datenprüfung; Magic-Seiten erhalten das mitgelieferte Strandfoto.
  Leere und geführt erstellte Seiten starten ohne Hintergrundbild.
- Globale FHEM-CMS Administration mit Bestandsübersicht und bestätigter
  Sammellöschung. Der Menüpunkt wird pro CMS mit `adminMenu 1` freigeschaltet;
  beim Aufruf werden Theme und Hintergrund des CMS übernommen.
- Zuverlässiger Assistentenstart bei neuen Liquid-Glass-CMS und eingebettete
  FHEM-Gerätehilfe auf Deutsch.

## Neu in 1.9.0

- Interne CMS-Seiten als Popup aus Linkkacheln öffnen, mit drei Größen und
  Livewerten ohne Verlassen der Hauptseite.
- Bilder im Assetmanager zuschneiden, skalieren und als Varianten speichern;
  Originale bleiben erhalten. Dateigröße und Pixelmaße werden angezeigt.
- LinkWidget-Größe passend zu den Linkkacheln; bei Platzmangel zeigt eine
  Vorschau die nötigen Verschiebungen und verlangt eine ausdrückliche Bestätigung.
  Kachelbilder sind bereits im inneren Bearbeitungsraster sichtbar.
- Raster über die gesamte Inhaltsbreite, auch im Editor bei Browserzoom;
  verbesserte mobile Navigation, Hoch-/Querformat und sichere Bildschirmränder.
- Escape schließt die Geräte-Vorschau auch bei Fokus im Vorschauinhalt.
- Das Internal `VERSION` wird auch bei fehlgeschlagener Initialisierung gesetzt.

## Neu in 1.8.0

- Theme-Manager mit Forest Green, Hell, Liquid Glass, OLED Black und Catppuccin
  Mocha; Hintergrundbilder pro Seite oder gemeinsam für alle Seiten.
- Liquid-Effekt und Transparenz einstellen und Änderungen direkt in einer
  Smartphone-Vorschau prüfen.
- Anruflisten-Widget für FB_CALLLIST mit konfigurierbaren Spalten und 1 bis 20
  Anrufen; ein einzelnes passendes Device wird automatisch ausgewählt.
- Smartphone- und Tabletansichten ohne horizontalen Raster-Scrollbar.

## Neu in 1.7.0

- Einrichtungsassistent für neue, leere CMS-Konfigurationen: leer beginnen,
  Räume und Geräte mit Vorschau auswählen oder mit Magic einen Entwurf erstellen.
- Magic berücksichtigt höchstens acht Räume mit je acht Widgets und erkennt
  ausgewählte Geräte, Thermostate, Schalter und Messwerttabellen.
- SolaxModbus kann mit vorhandener PV-Gesamtleistung und optionalen
  Batterie-Readings als SolarFlow vorgeschlagen werden, ohne unbekannte
  Energieflüsse oder den Hausverbrauch zu erraten.
- Aktive Navigationspunkte ändern nur ihren Hintergrund und nicht ihre Breite.

Automatische Temperaturverläufe sind nicht Teil dieses Releases.

## Neu in 1.6.1

- LinkWidget mit mehreren internen oder externen Links, optionalen Bildern
  und Beschriftungen sowie frei platzierbaren Kacheln im feinen Raster.
- Gemeinsamer Assetmanager für Text- und Linkwidget unter **Datei**:
  Bilder und Dokumente in Ordnern verwalten, umbenennen und verschieben.
- Mehrfachupload per Dateiauswahl oder Drag-and-drop direkt in den geöffneten
  Ordner; Bildvorschau und EXIF-Informationen.
- Verwendungsschutz mit Fundstellen in Live und Entwurf; einheitliche
  Informations- und Bestätigungsdialoge.
- Konfigurierbare Dateitypen und Speichergrenzen. Bestehende Bildadressen
  und Hash-Dateinamen bleiben erhalten.
- Einheitliche Titeldarstellung auch im Textwidget.

Die Assetsuche und eine vollständige englische Gerätehilfe bleiben
separaten Weiterentwicklungen vorbehalten. Die deutsche Gerätehilfe ist seit
1.10.0 eingebettet; der englische Einstieg verweist auf diese Referenz.

**Entwicklungsstand auf `dev`: 1.8.1-dev** – basiert auf Release 1.8.0;
die vollständige DE/EN-Gerätehilfe bleibt als offene Arbeit auf `dev`.

## Neu in 1.2.0

- Einheitliche Rasterdarstellung in Editor und Ansicht, besser ausgefüllte
  Widgets und globale Titelausrichtung.
- Zuverlässiger Thermostat-Gerätewechsel, skalierbare Navigation und
  Bearbeitungsknöpfe bei Hover oder Tastaturfokus.
- Automatisches Anordnen der Widgets unter Beibehaltung der Leserichtung.
- Safari-Textformatierung, Einheiten hinter eingefügten Readings und gemeinsame
  Einheitenfelder mit Vorschlägen; SolarFlow hält den Titelbereich frei.
- speziel Fehler von Herrn Professor bzgl kWh Darstellung gefixt

## Repositorystruktur

| Pfad | Zweck |
|---|---|
| `FHEM/` | FHEM-Integration und Moduldateien |
| `docs/` | Dokumentation für Anwender |
| `dev-docs/` | Interne Entwicklungsdokumentation |
| `www/fhem-cms/` | Frontend für FHEM; enthält gemeinsame Assets und Komponenten |
| `controls_fhem-cms.txt` | Vom Workflow erzeugte Update-Liste für alle installierbaren Dateien dieses Repositories |
| `CHANGED` | FHEM-Änderungsprotokoll für Updates |

Die wiederverwendbaren Web Components liegen unter `www/fhem-cms/components/`; die gemeinsamen Styles und der Modul-Einstieg liegen unter `css/` und `js/`.

Die Update-Historie wird aus den JSON-Dateien unter `release-notes/` und dem
unveränderten historischen Archiv erzeugt: `python3 scripts/generate_changed.py`.
Der Update-Workflow aktualisiert `CHANGED` automatisch. Die neueste
Zusammenfassung steht ohne Leerzeilen am Anfang, damit FHEM sie beim Update
ausgeben kann. `CHANGED` wird nicht als installierbare Datei geführt und
überschreibt nicht die gleichnamige FHEM-Datei.

## Version

Die aktuelle stabile Version ist **1.60.0**. Die installierte Version steht im Internal `VERSION` des FHEMCMS-Devices (`list <gerät>`), auch wenn die anschließende Initialisierung fehlschlägt. Die Angabe allein bestätigt keine erfolgreiche Initialisierung. Entwicklungsstände auf `dev` tragen den Suffix `-dev`; die stabile Versionsnummer wird für jeden freigegebenen `main`-Release nach SemVer erhöht.

## Installation und Update in FHEM

fhem-cms wird als **ein gemeinsames Repository** aktualisiert. Die zentrale Controls-Datei umfasst das FHEM-Modul und alle dazugehörigen Frontend-Dateien. Es gibt keine getrennten Update-Quellen für einzelne Module oder Komponenten.

### Schnell zur ersten Seite

1. Nach der Installation ein CMS-Device anlegen und dessen Link **CMS starten**
   öffnen. Im Editor wird bei einer neuen, leeren Konfiguration der
   Einrichtungsassistent angeboten.
2. **Räume und Geräte auswählen** führt durch die Auswahl und zeigt die
   vorgeschlagenen Widgets vor dem Speichern. Alternativ erstellt **Magic -
   auf gut Glück** automatisch einen Entwurf. Manuell ohne Assistent zu beginnen
   bleibt möglich.
3. Den Entwurf und seine Datenquellen prüfen. Schalter und Thermostate können
   Geräte steuern; echte Schaltbefehle nur bewusst auslösen. Erst
   **Entwurf veröffentlichen** übernimmt die geprüfte Seite in die Liveansicht.

Im Entwicklungsstand `dev` kann der Assistent anschließend im Editor über
**Einfügen → Einrichtungsassistent** erneut geöffnet werden. Weitere Hinweise
stehen in der [Anwenderdokumentation](docs/ANWENDER.md#schema-5-editor-bedienen).

Für den freigegebenen Stand:

```text
update add https://raw.githubusercontent.com/stapetz/fhem-cms/main/controls_fhem-cms.txt
update all https://raw.githubusercontent.com/stapetz/fhem-cms/main/controls_fhem-cms.txt
shutdown restart
```

Entwickler können stattdessen den Entwicklungsstand von `dev` verwenden:

```text
update add https://raw.githubusercontent.com/stapetz/fhem-cms/dev/controls_fhem-cms.txt
update all https://raw.githubusercontent.com/stapetz/fhem-cms/dev/controls_fhem-cms.txt
shutdown restart
```

Nach dem Update steht das Modul `FHEMCMS` zur Verfügung. fhem-cms läuft direkt in der vorhandenen FHEM-/FHEMWEB-Installation und braucht keine zusätzliche Datenbank, keinen eigenen Webserver und keinen weiteren Node-/Backend-Server. Ein Testgerät lässt sich beispielsweise mit `define CMS fhemcms` anlegen. Der Gerätetyp wird unabhängig von Groß-/Kleinschreibung erkannt. Neue Devices werden standardmäßig dem Raum `FHEM CMS` zugeordnet; in der FHEM-Raumansicht erscheint ein Link `CMS starten`, der direkt die Device-Startseite öffnet. Die Startseite und ihr URL-Pfad können auch mit `get CMS url` ermittelt werden, beispielsweise `/fhem/fhem-cms/CMS/index.html`. Jedes Device bildet eine eigene CMS-Inhaltsstruktur mit genau einer `index.html` als Einstiegspunkt ab; weitere Inhaltsseiten wie `urlaub.html` werden später darin angelegt und über die Navigation verlinkt.

Die `controls_fhem-cms.txt` wird aus den installierbaren Dateien unter `FHEM/` und `www/fhem-cms/` erzeugt. Der repositorybezogene Dateiname vermeidet Kollisionen mit Controls-Dateien anderer Update-Quellen auf demselben FHEM-Server. GitHub Actions aktualisiert sie nach Änderungen auf `dev` oder `main`; sie nicht manuell bearbeiten. Die `CHANGED`-Datei im Repository-Root enthält das Änderungsprotokoll für FHEM und wird bei funktionalen Änderungen gepflegt. Eine FHEM-Installation erhält Modul, Komponenten, Styles, Skripte und weitere Frontend-Dateien gemeinsam.

Künftige stabile GitHub-Releases erhalten zusätzlich ein ZIP-Installationsarchiv. Updates über FHEMs `update all .../controls_fhem-cms.txt` laden das ZIP-Archiv nicht herunter.

Beim Löschen einer FHEMCMS-Definition mit `delete CMS` bleiben ihr Geräteordner und dessen Dateien erhalten. Zum endgültigen Entfernen dient `set CMS purge CMS` vor dem `delete`.

Bedienung, Sicherheitshinweise (`allowed`) und Fehlerbehebung stehen in der [Anwenderdokumentation](docs/ANWENDER.md).

## Branches

- `dev` ist der Entwicklungs- und Teststand.
- `main` enthält freigegebene Stände.
- Änderungen werden zuerst auf `dev` entwickelt. Nach `main` wird nur nach ausdrücklicher Freigabe veröffentlicht.

Weitere Hinweise stehen in der [Entwicklungsdokumentation](dev-docs/ENTWICKLUNG.md).

## Fragen, Fehler und Ideen

Fragen, Fehler und Ideen bitte als [GitHub-Issue](https://github.com/stapetz/fhem-cms/issues/new/choose) melden. Issues sind öffentlich sichtbar und können von Suchmaschinen gefunden werden; bitte keine Passwörter, Tokens oder Adressen posten.
