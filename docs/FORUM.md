# fhem-cms – dein Smart Home. Deine Oberfläche.

**Live-Dashboard, Raumplan und persönliche Hauszentrale in einem: fhem-cms macht aus deinen FHEM-Geräten eine Oberfläche, die zu deinem Zuhause passt.**

Hallo zusammen,

ich möchte euch **fhem-cms** vorstellen: eine frei gestaltbare Browseroberfläche für FHEM. Statt dich an ein festes Dashboard zu binden, kombinierst du Gerätebedienung, Livewerte, Diagramme, Bilder und eigene Inhalte auf deinen Seiten – für den Rechner, das Smartphone oder das Tablet an der Wand.

Das Besondere ist die Verbindung von **Smart-Home-Bedienung und Content-Management**. Eine Seite kann gleichzeitig die Heizung regeln, den Solarertrag zeigen, den Grundriss abbilden und eine Hausnotiz für die Familie enthalten. Den Aufbau erledigst du im grafischen Editor. HTML brauchst du dafür nicht; für eigene Anzeigen bleibt es trotzdem verfügbar.

![Zuhause im Blick](https://raw.githubusercontent.com/wiki/stapetz/fhem-cms/images/handbuch/dashboard.png)

## Die Schwerpunkte

- **Dein Layout statt einer starren Oberfläche:** übersichtliches Raster, pixelgenaue freie Seiten und interaktive Grundrisse.
- **FHEM bleibt FHEM:** vorhandene Devices, Readings, Set-Befehle und FileLog-/DbLog-Daten werden eingebunden.
- **Inhalte und Bedienung zusammen:** Widgets, Texte, Bilder, Tabellen und Links ergeben eine persönliche Hauszentrale.
- **Änderungen entspannt vorbereiten:** im Entwurf gestalten, in der Vorschau prüfen und erst dann veröffentlichen.
- **Vom Überblick ins Detail:** kompakte Kacheln und Pins, vollständige Detailansichten, interaktive Verläufe und Systeminformationen.

## Seiten, Navigation und grafischer Editor

- Eigene Seiten mit hierarchischer Navigation und Unterseiten.
- Vier Navigationsstile: Klassisch, Register, Unterstrichen und Kacheln mit Seitenvorschauen.
- Rasterlayout und freies Pixel-Layout auf unterschiedlichen Seiten.
- Widgets per Maus oder Touch verschieben und skalieren; Position, Größe und Ebene gezielt einstellen.
- Mehrfachauswahl über Cmd/Strg/Alt-Klick oder den Auswahlschalter.
- Ausgewählte Widgets gemeinsam verschieben, gruppieren und Gruppierungen wieder auflösen.
- Jede Auswahl wird direkt an ihren Mitgliedern sichtbar – ohne andere Widgets einzurahmen.
- Ganze Auswahlen und Gruppen auf andere freie Seiten verschieben.
- Widgets und Seiten kopieren, Widgets im Entwurf löschen.
- Alphabetische Widget-Auswahl mit Suche, echten Vorschauen und vergrößerter Ansicht.
- Geräte zuerst auswählen und passende Widgets vorschlagen lassen.
- Bearbeitungsraster, Ausrichtungshilfen und feinere Positionierung.
- Entwurf, Vorschau, Veröffentlichen und Verwerfen.
- Smartphone- und Tablet-Vorschau, Hoch- und Querformatdarstellung.

## Interaktive Floorplans

- Grundriss oder Raumplan als Seitenbild verwenden.
- Geräte als kompakte Pins genau ihrem Raum zuordnen.
- Temperatur, Sollwert, Schaltzustand und weitere ausgewählte Readings direkt am Pin anzeigen.
- Vollständiges Widget über den Pin öffnen; Schalter und Taster kurz antippen oder für Details halten.
- Positionen bezogen auf die Bildfläche einstellen und mit der Tastatur feinjustieren.
- Normale Widgetkarten und Pins auf derselben Seite kombinieren.
- Mehrfachauswahl und Gruppen auch für Floorplan-Pins.
- Hintergrundbild pro Seite wählen und individuell abdunkeln.

![Gruppen im Editor](https://raw.githubusercontent.com/wiki/stapetz/fhem-cms/images/handbuch/gruppen.png)

## Neuer produktiver Funktionsstand

- **Netzwerkkarte:** Gerätehierarchie mit bestätigten Verbindungen, Router- und Repeaterknoten, APP-/Herstellerlogos und direkten Diensteinbindungen.
- **FHEM- und Systemstatus:** vorhandene SYSMON-Systemwerte, RAM/Swap/CPU/Netzwerk und optionale Verlaufsdaten in einer gemeinsamen Übersicht.
- **Neue Widgetdialoge:** gemeinsame Vorschau rechts neben dem Formular, Hilfe direkt darunter und ein von Vorschau/Hilfe getrenntes Close-X.
- **Demo:** Netzwerk & System zeigt eine lokale Demonstration mit FRITZ!Box, Switch, Raspberry Pi, openWB, Apple-Geräten und NPM.

![Netzwerkkarte und Systemstatus](https://raw.githubusercontent.com/wiki/stapetz/fhem-cms/images/handbuch/netzwerk-system.png)

## Anzeigen und Gerätebedienung – 20 Widgettypen

| Bereich | Widgets und Möglichkeiten |
|---|---|
| Raumklima | **Thermostat** mit Ist-/Solltemperatur und passenden Gerätebefehlen |
| Werte | **Wert-Anzeige**, **Readings-Tabelle**, **Status-Symbol** mit zustandsabhängigem Icon und Farbe |
| Schalten | **Schalter** mit Zustandspaaren, **Taster/Befehlsknopf**, **Schieberegler**, **Wert auswählen** als Dropdown oder Buttonleiste |
| Zeit und Kommunikation | **Uhr/Datum** analog oder digital, **Anrufliste** mit Kontakt, Status, Zeitpunkt und Dauer |
| Inhalte | **Textbaustein** mit Formatierung und Live-Platzhaltern, **Freies HTML** mit HTML/SVG/CSS und Readings |
| Navigation | **LinkWidget** mit gestaltbaren internen und externen Links sowie internen Seiten als Popup |
| Historie | **Diagramm** für einen Readingverlauf, **Graph** für mehrere Datenreihen und Diagrammtypen |
| Energie | **SolarFlow**, **Solar und Energiefluss** mit konfigurierbaren Quellen und Ertragskarten |
| Fahrzeug | **VolvoConnect** mit Fahrzeugzustand, Ladeinformationen und verfügbaren Bedienaktionen |
| Wetter | **DWD-Wetter** mit aktuellem Wetter, Vorhersage, Warnungen und wählbarer Temperaturquelle |
| Betrieb | **Systemstatus** mit SYSMON, Logstatus, Werteboxen und Verlaufsdiagrammen |

Das VolvoConnect-Widget benötigt das vorhandene VolvoConnect-Modul. Für Thermostat-, Schalt- und Fahrzeugaktionen stehen die vom jeweiligen FHEM-Gerät angebotenen Befehle zur Verfügung.

## Graphen und historische Daten

- Bestehende FileLog- und DbLog-Quellen nutzen.
- Mehrere Geräte und Readings in einem Graphen vergleichen.
- Linien-, Stapel- und Tortendiagramme.
- Beschriftungen, Einheiten, Farben und Achsenzuordnung je Datenreihe.
- Zeitraum und Auflösung auswählen oder einen eigenen Zeitraum untersuchen.
- Datenreihen über die Legende ein- und ausblenden.
- Detailwerte interaktiv anzeigen; Escape beendet die Werteanzeige.
- Zeitbereich durch Ziehen auswählen.
- Mit Leertaste und Maus oder zwei Fingern durch die Historie navigieren.
- Die Kurve bleibt beim Nachladen am verschobenen Ort stehen.
- Ladeanzeige und Zeitpunkt der letzten erfolgreichen Aktualisierung.
- Gemeinsame Logquellen-Ermittlung mit Übersicht in der Administration.

![Graph mit mehreren Datenreihen](https://raw.githubusercontent.com/wiki/stapetz/fhem-cms/images/handbuch/widget-fhem-graph.png)

## Energie, Wetter und Fahrzeug

- Solarleistung, Hausverbrauch, Netz und Speicher übersichtlich darstellen.
- Ladezustand und Energieflüsse in SolarFlow verfolgen.
- Mehrere Ertragsbereiche mit Stunden-, Tages-, Monats-, Jahres- und Gesamtwerten ergänzen.
- Quellen frei den vorhandenen Readings zuordnen.
- DWD-Wetter online oder über ein vorhandenes DWD_OpenData-Device anzeigen.
- Ort suchen, Temperaturquelle wählen und ein eigenes FHEM-Thermometer einbinden.
- Wetterdetails, Stundenverlauf und Warntexte öffnen.
- VolvoConnect als kompakte Fahrzeugkarte oder ausführliche Ansicht nutzen.
- Fahrzeug-Detailkarten, sichtbare Readings und verfügbare Aktionen anpassen.

## Bedingungen und individuelle Inhalte

- Ein gemeinsamer Bedingungsassistent für ganze Widgets, HTML-Bereiche und Textpassagen.
- Mehrere Reading-Regeln mit UND/ODER verknüpfen.
- Zahlen und Texte vergleichen; unter anderem Gleichheit, Größenvergleiche, Enthaltensein und reguläre Ausdrücke.
- Ergebnis unmittelbar in der Vorschau prüfen.
- Widgets ausblenden und ihren Platz freigeben oder beibehalten.
- Bedingte Inhalte mit optionalem Alternativzweig erstellen.
- Live-Platzhalter im Text und HTML, mit Formatierungsfiltern.
- Zustandsabhängige CSS-Klassen für eigene Anzeigen.
- Validierte deklarative FHEM-Set-Aktionen im freien HTML, ohne eigene JavaScript-Eventhandler.
- HTML/SVG/CSS-Anzeigen mit Animationen und bis zu 50.000 Unicode-Zeichen gestalten.
- Verständliche Quelltextmeldungen mit Zeile und markierter Problemstelle.

## Gestaltung und Medien

- Themes **Forest Green, Hell, Liquid Glass, OLED Black und Catppuccin Mocha**.
- Liquid-Glass-Intensität und Transparenz einstellen.
- Gemeinsame oder individuelle Seitenhintergründe.
- Bilder und Icons im Assetmanager verwalten und auswählen.
- Ordner, Uploads und Bildvarianten; Bilder zuschneiden und skalieren.
- Texte formatieren, Bilder und Tabellen einfügen.
- Einheitliche Widgettitel, Statusfarben und Schließen-Schaltflächen.
- Kioskseiten mit ausgeblendeter Live-Navigation und direkt kopierbarer URL.

## Systemstatus, Eventmonitor und Administration

- FHEM-Erreichbarkeit, Laufzeiten, CPU, RAM, Swap, Dateisystem und Netzwerk anzeigen.
- Erkannte Reading-Zuordnungen übernehmen, bearbeiten und zusätzliche Werteboxen hinzufügen.
- Sichtbarkeit direkt pro Wertebox einstellen.
- Zusätzliche Vergleichsreadings zu einem Verlauf hinzufügen und wieder entfernen.
- Vorhandene SYSMON-Quellen bewusst auswählen.
- Logstatus und aktuelle Dateigrößen im Blick behalten.
- **Eventmonitor** mit Live-Events, Textfilter, Pause/Fortsetzen und Pufferanzeige.
- Eventmonitor im Fenster über dem CMS oder separat öffnen.
- Zentrale Administration für mehrere CMS-Devices.
- JSON je CMS exportieren und als Entwurf importieren.
- Sicherungen und Wiederherstellung über die CMS-Befehle.
- CMS-Daten und verwaiste Strukturen mit expliziter Bestätigung bereinigen.
- Zugriffsschutz über die vorhandenen FHEM-/FHEMWEB-Einstellungen.

## Loslegen

Die stabile Version ist **1.15.0**.

```text
update all https://raw.githubusercontent.com/stapetz/fhem-cms/main/controls_fhem-cms.txt
shutdown restart
```

Danach ein CMS anlegen und im Browser öffnen:

```text
define MeinCMS FHEMCMS
```

**Projekt:** https://github.com/stapetz/fhem-cms  
**Bebildertes Anwenderhandbuch:** https://github.com/stapetz/fhem-cms/wiki  
**Vom Grundriss zur Bedienoberfläche:** https://github.com/stapetz/fhem-cms/wiki/Floorplan-Kueche

Ich freue mich über eure Oberflächen, Erfahrungen und Ideen. Ob kompakte Familien-Startseite, Energie-Dashboard oder Wandtablet mit Grundriss: **fhem-cms gibt deinen FHEM-Daten ein Zuhause.**
