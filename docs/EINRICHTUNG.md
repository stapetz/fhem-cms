# Einrichtungsassistent: vom Gerät zum Dashboard

Der Assistent schlägt aus vorhandenen FHEM-Geräten passende Seiten und Widgets
vor. **Magic** bereitet die Auswahl automatisch vor; die **geführte Einrichtung**
lässt Räume, Geräte und Darstellungen einzeln auswählen.

Die Screenshots zeigen echte CMS-Komponenten mit neutralen Beispieldaten.
Es wurden weder Geräte geschaltet noch eine produktive Konfiguration verändert.
Die Anleitung gehört zum Funktionsumfang von Version **1.18.0**.

## Ablauf als Animation

![Einrichtung in neun Ansichten, je 2,5 Sekunden](images/einrichtung/einrichtungsassistent.gif)

[GIF herunterladen](images/einrichtung/einrichtungsassistent.gif).
Jede Ansicht bleibt **2,5 Sekunden** stehen; die Animation wiederholt sich.
Alle Ansichten sind unten auch als ruhige Einzelbilder verfügbar.

## 1. Darstellung und Zweck festlegen

Bei einer neuen, leeren Oberfläche öffnet sich der Assistent automatisch.
Wähle Raster oder experimentelles Freeform/Bento. Für Freeform legst du
Zielgerät und Theme fest. Smartphone und Tablet lassen sich direkt an der
Vorschau drehen; beim Desktop ist die Drehfunktion ausgeblendet.
Der Einsatzzweck setzt einen Ausgangspunkt für die geführte Auswahl.

![Cockpit mit Zielgerät, Theme und Vorschau](images/einrichtung/01-cockpit.png)

**Räume und Geräte auswählen** startet den geführten Weg.
**Magic – auf gut Glück** schlägt eine Einrichtung automatisch vor.
Im Freeform-Modus wird auch Magic vor dem Übernehmen als Vorschau gezeigt.

## 2. Räume auswählen und sortieren

Mit **Alle auswählen** und **Keine auswählen** grenzt du den Umfang ein.
Die Griffe ganz links ändern die Raumreihenfolge per Ziehen oder Tastatur.

![Kompakte Raumauswahl](images/einrichtung/02-raeume.png)

## 3. Geräte und Widgetdarstellung bestimmen

Jedes Gerät besitzt einen Vorschlag und passende Alternativen. Wähle zum
Beispiel Tabelle statt Einzelwert oder Graph statt einfachem Diagramm.
Die Vorschau daneben zeigt das echte Widget, ohne Gerätebefehle zu senden.
Die Auswahl bleibt beim Wechsel zwischen Räumen und Schritten erhalten.

![Geräteauswahl mit echter Kontakt- und Schaltervorschau](images/einrichtung/03-geraete.png)

![Thermostat, Raumklima und Licht mit Darstellungswahl](images/einrichtung/04-widgetwahl.png)

Historische Darstellungen benötigen nachweislich geloggte numerische Readings
in FileLog oder DbLog. Fehlendes Logging wird nicht durch erfundene Daten ersetzt.
Eine Kontaktkarte zeigt offen/geschlossen; sie ist keine Rollladensteuerung.
Mehrdeutige Quellen müssen bewusst gewählt werden.

## 4. Seiten, Highlights und Dichte prüfen

Prüfe Seitentitel und die gewünschten Widgetvorschläge.

![Seiten und Highlights prüfen](images/einrichtung/05-vorschau.png)

Die aktionsfreie Seitenvorschau zeigt das vorgesehene Ergebnis. Über die
Vorschauseite wechselst du zwischen Startseite und Räumen.

![Seitenvorschau vor der Übernahme](images/einrichtung/05b-seitenvorschau.png)

Freeform fragt die Layoutdichte **erst hier** ab, nicht erneut im Cockpit.
Im Rastermodus entfällt dieser Freeform-Schritt.

![Layoutdichte an der tatsächlichen Seitenvorschau](images/einrichtung/06-layoutdichte.png)

## 5. Als Entwurf übernehmen

Prüfe die Zusammenfassung und übernimm das Ergebnis als Entwurf.
Die Live-Oberfläche bleibt unverändert, bis du ausdrücklich veröffentlichst.

![Zusammenfassung](images/einrichtung/07-zusammenfassung.png)
![Aktionsfreie Vorschau und Übernahmebutton](images/einrichtung/07b-uebernahme.png)

## Neu beginnen und zurücknehmen

Solange die erste Einrichtung nur als Entwurf vorliegt, ist der Assistent
unter **Einfügen → Einrichtungsassistent** erneut erreichbar.
Bei bestätigter Übernahme werden **alle bisherigen Entwurfsseiten einschließlich
Raster, Seitenformat und Navigation gelöscht und neu aufgebaut**. Bis dahin
bleibt der alte Entwurf erhalten.

Die letzte Wizard-Erstellung lässt sich im Datei-Menü zurücknehmen, solange
der Entwurf seitdem nicht anderweitig verändert wurde. Nach Veröffentlichung
verschwindet der Assistent aus dem Einfügen-Menü, auch bei älteren aktiven CMS.
Ein `purge` ist keine harmlose Wiederholung, sondern eine administrative
Löschung; dafür vorher sichern und die Auswirkungen in der Administration prüfen.

[Anwenderhandbuch](ANWENDER.md) · [Bild anzeigen / Slideshow](BILDERGALERIE.md)
