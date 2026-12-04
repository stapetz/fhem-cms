# Bild anzeigen / Slideshow

Ein Lieblingsbild dauerhaft anzeigen oder mehrere Bilder automatisch wechseln
lassen: Beides übernimmt dasselbe Widget unter
**Einfügen → Widget hinzufügen → Bild anzeigen / Slideshow**.

Die Aufnahmen zeigen echte CMS-Komponenten mit selbst erstellten, neutralen
Beispielbildern.

## Kurzer Rundgang

![Slideshow und Bildauswahl, sechs Ansichten mit je 2,5 Sekunden](images/slideshow/bild-slideshow.gif)

[Animiertes GIF herunterladen](images/slideshow/bild-slideshow.gif).
Jedes Bild bleibt **2,5 Sekunden** sichtbar; die Animation läuft in Schleife.

## Einzelbild und Galerie auf derselben Seite

Links wechselt die Slideshow durch mehrere Bilder, rechts bleibt das
Einzelbild stehen. Die Player sind unabhängig; ein Einzelbild benötigt
keinen Wechseltimer.

![Slideshow und statisches Einzelbild nebeneinander](images/slideshow/01-galerie.png)
![Dasselbe Dashboard nach dem Bildwechsel](images/slideshow/02-bildwechsel.png)

## Bilder und Wiedergabe einstellen

Im automatisch hohen mobilen Freeform-Stapel bleibt die Bildfläche sichtbar:
Sie verwendet dort ein stabiles **4:3-Seitenverhältnis**. In Kacheln mit
festgelegter Höhe füllt die Galerie weiterhin die konfigurierte Fläche.
**Füllend / Vollständig** bestimmt den Bildzuschnitt.

Übereinander gelegte Widgets sind eigenständige Elemente. Eine Galerie wird
durch Überlagerung nicht Teil eines Textwidgets. Um Widgets zusammen
anzuordnen, können sie stattdessen in einen
[Container](ANWENDER.md#widgets-in-containern-anordnen) eingefügt werden.

- **Bilder auswählen:** feste Auswahl, auch aus verschiedenen Assetordnern.
- **Ordner auswählen:** alle direkten Bilder dieses Ordners; keine Unterordner.
  Änderungen werden bei einem Durchlauf beziehungsweise beim regelmäßigen
  Abruf nach spätestens 30 Sekunden eingelesen. Ein langsamer Katalogabruf
  blockiert die laufende Bildfolge nicht.
- **Reihenfolge:** manuell bei festen Bildern, alphabetisch, nach Upload-Datum
  oder zufällig. Bilder ohne bekanntes Upload-Datum stehen bei Datumssortierung
  zuletzt.
- **Füllend / Vollständig:** Bild beschneiden oder vollständig einpassen.
- **Automatisch abspielen:** erst nach Aktivierung erscheint daneben die Dauer
  in Sekunden (1–3600). Aus-/Einschalten erhält die Eingabe im offenen Dialog.
- **Übergang:** Überblenden, Schieben oder kein Übergang.
- **Pfeile und Punkte:** bei Bedarf einblenden. Tastatur und horizontales
  Wischen erlauben den manuellen Wechsel; dieser startet das Intervall neu.

![Konfiguration mit Autoplay-Dauer und Navigationsoptionen](images/slideshow/03-konfiguration.png)

## Hintergrundfarbe und Transparenz

Das Feld **Hintergrundfarbe** öffnet direkt den nativen Farbwähler.
Mit **Transparent** lässt sich der Hintergrund durchsichtig schalten.
Eine gewählte Farbe schaltet Transparenz aus; beim erneuten Aktivieren bleibt
die zuletzt ausgewählte Farbe erhalten.
Ein transparenter Hintergrund ist besonders bei **Vollständig** sichtbar,
wenn Bild und Kachel unterschiedliche Seitenverhältnisse haben.

![Hintergrundfarbe und Transparenz im Slideshow-Dialog](images/slideshow/04-farbauswahl.png)

## Bildauswahl verstehen und sortieren

Die Auswahl zeigt zu jedem Bild Vorschaubild, Wiedergabenummer, Dateiname
und Ordnerpfad. Die Reihenfolge läuft von oben nach unten.

![Bildauswahl mit Thumbnails und Ordnernamen](images/slideshow/05-bildauswahl.png)

Die Pfeile ändern die Reihenfolge; die Nummern passen sich sofort an.
**Entfernen** nimmt nur den Verweis aus der Auswahl und löscht keine Datei.

![Neu sortierte Wiedergabereihenfolge](images/slideshow/06-reihenfolge.png)

**Bilder auswählen** übernimmt die Auswahl in den Widgetdialog.
**Speichern** ändert den Seitenentwurf; erst **Veröffentlichen** macht die
Widgetkonfiguration live. Upload, Umbenennen oder Löschen im Assetmanager
wirken dagegen sofort und unabhängig vom Seitenentwurf.

Direkt ausgewählte Bilder und referenzierte Ordner sind bei Verwendung in
Live oder Entwurf gegen Löschen geschützt. Einzelne Bilder innerhalb eines
dynamisch ausgewählten Ordners dürfen weiter geändert oder gelöscht werden.
Fehlende Bilder und Katalogfehler werden ausdrücklich gemeldet.

Erlaubte Typen und Speichergrenzen verwaltet der Administrator je aktivem
CMS über **globale CMS-Administration → Assetmanager verwalten**, nicht im
normalen Assetmanager. Unterstützt sind freigegebene PNG-, JPEG-, GIF- und
WebP-Dateien. Ein Seitenbackup enthält keine Assetdateien.

[Anwenderhandbuch](ANWENDER.md) · [Einrichtungsassistent](EINRICHTUNG.md)
