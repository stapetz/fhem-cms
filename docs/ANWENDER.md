# fhem-cms - Anwenderdokumentation

## Voraussetzungen

- Eine laufende FHEM-Installation mit FHEMWEB. fhem-cms integriert sich direkt in diese Umgebung.
- Keine zusätzliche Datenbank, kein eigener Webserver und kein weiterer Node-/Backend-Server sind erforderlich.
- FHEMWEB muss laufen. Das CMS nutzt dessen Sitzung, Rechte und CSRF-Schutz; es gibt keine eigene Anmeldung.
- Ein aktueller Browser mit ES-Modulen, Web Components und `<dialog>`.

### Live-Werte: WebSocket empfohlen, nicht erforderlich

Laden, Speichern und Gerätebefehle laufen über HTTP-Anfragen. Für zeitnahe
Wertänderungen öffnet das CMS zusätzlich eine eigene WebSocket-Verbindung zum
FHEMWEB-Inform-Endpunkt: `ws://` bei HTTP, `wss://` bei HTTPS.

**WebSockets sind keine Pflichtvoraussetzung.** Ist die Verbindung nicht nutzbar,
bleibt das CMS bedienbar und liest Gerätewerte per HTTP-Polling alle 30 Sekunden
neu ein. WebSocket-Ereignisse lösen ein früheres Nachladen aus; das regelmäßige
Polling bleibt auch bei bestehender WebSocket-Verbindung aktiv.
Nach einer Wiederverbindung kennzeichnet das CMS vorhandene Werte bis zum
erfolgreichen erneuten Abruf als veraltet. Ein Schalter mit unbekanntem oder
veraltetem Zustand sendet keinen Befehl.

Dieses HTTP-Polling ist **nicht FHEMWEB-Longpoll**; einen eigenen Longpoll-Transport
verwendet das CMS nicht. Eine vorhandene Longpoll-Einstellung allein verlangt
deshalb keine Umstellung von FHEMWEB: Ohne WebSocket greift das HTTP-Polling.

Für möglichst unmittelbare Aktualisierungen muss ein Reverse Proxy
WebSocket-Upgrades und langlebige Verbindungen zum FHEMWEB-Endpunkt weiterleiten.
Im Netzwerkbereich der Browser-Entwicklerwerkzeuge unter **WS** bestätigt
`101 Switching Protocols` den Verbindungsaufbau. Fehlt die Verbindung,
Proxy, Anmeldung und Verbindung prüfen; den FHEMWEB-Zugriffsschutz nicht abschalten.

## Installation

**Empfehlung für zeitnahe Live-Werte:** WebSocket-Verbindungen zum
FHEMWEB-Inform-Endpunkt ermöglichen und bei einem Reverse Proxy
WebSocket-Upgrades sowie langlebige Verbindungen weiterleiten.
Das CMS baut die Verbindung selbst auf; im Browser lässt sie sich unter
**Netzwerk → WS** prüfen (`101 Switching Protocols`).
Ohne WebSocket bleibt das CMS mit HTTP-Polling alle 30 Sekunden bedienbar.
Eine vorhandene FHEMWEB-Longpoll-Einstellung allein erfordert keine Umstellung.

```text
update add https://raw.githubusercontent.com/stapetz/fhem-cms/main/controls_fhem-cms.txt
update all https://raw.githubusercontent.com/stapetz/fhem-cms/main/controls_fhem-cms.txt
```

Danach FHEM neu starten (`shutdown restart` oder `sudo systemctl restart fhem`), damit das Modul geladen wird. Anschließend:

```text
define CMS fhemcms
```

Das Device erscheint im Raum `FHEM CMS` mit den Links `CMS starten` und `Zeige Homepage`. Alternativ: `get CMS url`.
Die eingebettete deutsche Gerätehilfe öffnen Sie mit `help CMS de`
(bei `attr global language DE` genügt `help CMS`).
Neu angelegte Devices verwenden Schema 5 mit 12 Spalten. Vorhandene
Konfigurationen behalten ihr bisheriges Format bis zur bestätigten Umstellung.
Fehlt die Live-Konfiguration in einem bereits vorhandenen Datenverzeichnis oder
fehlt bei einer vorhandenen Startseite das ganze Datenverzeichnis, werden die
Daten nicht neu angelegt: In diesem Fall die Sicherung prüfen und wiederherstellen.

## Erster Network-Map-Testscan

Der erste Scan ist eine manuelle, begrenzte Bestandsaufnahme fuer die
Netzwerkkarte. Fuege **Netzwerkkarte** ueber **Einfuegen → Widget** hinzu und
trage den privaten Netzbereich im Widgetdialog ein, zum Beispiel
`192.168.1.0/24`. Der Bereich wird mit der CMS-Seite gespeichert. Erlaubt sind
ausgerichtete RFC1918-IPv4-Netze von `/24` bis `/30` (hoechstens 254
Zieladressen). Speichere das Widget, danach kannst du den einmaligen Scan ueber
das Scan-Symbol starten. Der Scan ist in Live und Edit verfuegbar, nicht in
Vorschauen oder der Demo. Waehrenddessen dreht mittig auf der Karte ein Spinner.

Der gespeicherte Bereich bleibt Teil des Network-Map-Widgets. Ein manueller
FHEM-Set-Aufruf referenziert dieselbe Auswahl mit
`set CMS scanNetwork live network1` oder im Editorentwurf mit
`set CMS scanNetwork draft network1`; `network1` ist die Widget-ID.

Das Modul sendet im Hintergrund pro Adresse eine leere UDP-Nachbarprobe und
liest danach die Linux-ARP-Tabelle `/proc/net/arp`. Es werden keine Ports oder
Dienste geprueft und keine Folgescans gestartet. Der FHEM-Prozess braucht
keinen Root-Zugriff; FHEM muss aber auf einem System mit `/proc/net/arp` laufen
und das konfigurierte Netz lokal erreichen koennen.

Gefundene Geraete werden einmal pro CMS-Device in
`fhem-cms-data/<Device>/network.json` gespeichert. Live- und Editansicht
verwenden dieselbe Liste; nur der CIDR-Bereich kommt aus der jeweiligen
Live-/Entwurfskonfiguration. Ein Klick auf eine Geraetekarte oeffnet Details.
Anzeigename, Rolle, Parent-Geraet und Verbindungstyp koennen dort bearbeitet
werden. Diese Angaben bleiben beim naechsten Scan erhalten. Eine Linie wird
nur fuer einen gespeicherten Parent gezeichnet. Bestaetigte Verbindungen
erscheinen als eingerueckte Baumstruktur; Geraete ohne bestaetigten Parent
stehen separat. Durchgezogen bedeutet LAN, gestrichelt WLAN, gepunktet einen
unbekannten Verbindungstyp. DNS-Namen allein beweisen weder Router noch
Mesh-Verbindung.

**Stand der Daten:** Unter der Gerätezahl steht, wann zuletzt gescannt
wurde, zum Beispiel „Letzter Scan: 14.12.2026 10:41“. Ist der Scan älter als
ein Tag, steht das Alter dabei („vor 3 Tagen“). Online und Offline geben den
Stand dieses Scans wieder; für aktuelle Angaben den Scan erneut starten.

**Bedienung der Karte:** Das Mausrad scrollt die Karte und danach die Seite
bzw. das umgebende Fenster; es vergrößert nicht mehr. **Strg + Mausrad**
(am Mac auch Cmd + Mausrad) vergrößert und verkleinert um den Mauszeiger,
ebenso die Knöpfe **+**, **−** und **Gesamtansicht**. Zum Verschieben den
Mauszeiger über die Karte bewegen, die **Leertaste gedrückt halten** und mit
der Maus ziehen – wie bei den Diagrammen; Shift + Ziehen funktioniert
weiterhin. Bei vergrößerter Karte verschiebt das Mausrad zuerst den
Ausschnitt (Shift + Mausrad seitlich). Mit Tastaturfokus auf der Karte
verschieben die Pfeiltasten, `+`/`-` zoomen und `0` zeigt wieder alles.

**Tablet und Smartphone:** Mit **zwei Fingern** lässt sich die Karte
verschieben; Auseinander- und Zusammenziehen der Finger vergrößert und
verkleinert. Ein Finger scrollt wie gewohnt, Antippen öffnet die
Gerätedetails. **Gesamtansicht** zeigt wieder alles.

**Demo und Screenshot:** Die öffentliche Demo zeigt auf der Seite **Netzwerk & System** eine repräsentative Karte mit FRITZ!Box, Repeater, Switch, openWB, Apple-Geräten und NPM:

![Netzwerkkarte und Systemstatus in der fhem-cms-Demo](images/handbuch/netzwerk-system.png)

**Gerätedetails:** Der Dialog ist wie die übrigen Detaildialoge aufgebaut:
Im Kopf stehen Name, Hersteller, IP-Adresse und DNS-Name sowie das
Schließen-X. Darunter folgen die Karten „Geräteinformationen“, „Name und
Zuordnung“ und „Bestätigte Dienste“; dieser Bereich scrollt, **Schließen**
und **Speichern** bleiben unten immer sichtbar.
Wird das CMS über HTTPS aufgerufen, öffnet ein Dienst mit `http://`-Adresse
immer in einem neuen Tab, weil der Browser solche Seiten nicht einbettet;
der Eintrag weist darauf hin.
Jeder Dienst nennt seine Herkunft: „Automatisch erkannt“ oder „Manuell
eingetragen“.
Ein im Dialog geöffneter Dienst zeigt im Kopf Name und Adresse und wird
über dasselbe Schließen-X beendet. Der Konfigurationsdialog der Karte zeigt
die verknüpfte FRITZ!Box jetzt auch beim Öffnen korrekt an.

Reverse-DNS-Namen erscheinen, wenn der konfigurierte Systemresolver einen
PTR-Namen liefert. Ein fehlender oder langsamer Eintrag bleibt unbekannt.
Findet das CMS ein FHEM-Device vom Typ `FritzSmart`, erscheint in der Karte
**Verknüpfen …**. Die Auswahl im Widgetdialog ist ausdrücklich; erst danach
werden Mesh-Daten dieses Devices read-only geladen. Aktualisierungsintervalle
von 5, 15, 30 oder 60 Minuten aktualisieren nur die Router-Mesh-Liste und
starten keinen aktiven Netzwerkscan.

Mesh-Einträge werden nur bei eindeutigen Namen und Mesh-UIDs mit der gemeinsamen
Inventarliste verknüpft. Nicht eindeutige Geräte bleiben unverknüpft. FritzSmart
kann Hersteller- und Mesh-Status liefern; `meshInfo` sagt nicht zuverlässig,
ob ein direkter Link LAN oder WLAN ist. Unbekannte Verbindungstypen bleiben
gepunktet, bis sie manuell oder durch eine passende Routerauskunft bestätigt
werden. Rollen können im Gerätedialog gepflegt werden; Symbol und lesbare Rolle
werden gemeinsam angezeigt. Scan und Meshabgleich erkennen oder prüfen keine
Dienste oder offenen Ports; das geschieht nur auf ausdrücklichen Klick im
Gerätedialog (siehe unten).

Mesh-Geräte ohne IP-Adresse bleiben als Router-Knoten im Baum sichtbar. Beim
Öffnen ihrer Details fragt das CMS gezielt `lanDeviceInfo` für die bereits
bekannte Mesh-UID ab. So kann beispielsweise ein Switch nur mit MAC oder ein
Powerline-Gerät mit `DEVTYPE=plc` angezeigt werden. Die Angaben werden nicht ins
Inventar geschrieben; es werden keine Ports geprüft.

Beim Öffnen der Gerätedetails wird außerdem lesend nach passenden FHEM-Devices
gesucht. Dafür werden nur gültige MAC-, IPv4- und Hostnamefelder exakt verglichen;
Teiltreffer werden ignoriert. Mehrere Treffer erscheinen als mehrdeutig und
werden nicht automatisch verbunden. Typ und FHEM-Zustand erscheinen nur, wenn
sie vorliegen; die Zuordnung wird nicht gespeichert.

Im Gerätedialog lassen sich Dienste mit einem Namen und einer expliziten absoluten
HTTP(S)-URL manuell eintragen. Jeder Eintrag muss ausdrücklich bestätigt werden;
Zugangsdaten, Query-Strings und Fragmente sind nicht erlaubt. Ein Klick öffnet den
Dienst wahlweise in einem neuen Tab mit `noopener` oder in einem isolierten Dialog.
Der Dialog bietet einen Tab-Fallback, falls die Zielseite keine Einbettung zulässt.
Ohne Klick wird die URL nicht aufgerufen. Der Startmodus **Smart** öffnet den
Dialog nur, wenn die Web-UI-Erkennung bestätigt hat, dass sich die Seite
einbetten lässt; sonst öffnet er einen neuen Tab. Für einen manuell
eingetragenen Dienst heißt das: neuer Tab, bis die Erkennung gelaufen ist
oder der Startmodus **Dialog** gewählt wird. Lehnt eine Seite das Einbetten
ab, öffnet sie auch im Startmodus Dialog in einem neuen Tab. Der Eintrag
nennt jeweils den Grund.

**Web-UI automatisch erkennen** im Gerätedialog erspart das Abtippen: Erst nach
dem Klick fragt der FHEM-Server im Hintergrund einzelne HTTP(S)-Ports der
gespeicherten privaten IPv4-Adresse genau dieses Geräts ab. Ohne Angabe sind
das zwölf übliche Ports (80, 443, 3000, 5000, 5001, 8006, 8080, 8081, 8083,
8123, 8443, 9000); optional lassen sich bis zu zwölf eigene Ports oder eine URL
auf diesem Gerät angeben. Gelesen werden nur Statuszeile, Antwortkopf und
Seitentitel der Startseite; es werden keine Zugangsdaten gesendet. Gefundene
Oberflächen werden sofort als bestätigte Dienste mit Startmodus Smart
gespeichert und als „Automatisch erkannt“ gekennzeichnet. Passt ein Treffer zu
einem vorhandenen Eintrag, bleiben dessen Name, URL und Startmodus unverändert;
ergänzt werden nur die erkannten Angaben (Anwendungstyp, Webserver, Einbettbarkeit,
Favicon-Adresse). Der vorgeschlagene Name stammt aus Seitentitel oder Port und
kann falsch sein – bitte prüfen und bei Bedarf umbenennen oder entfernen. Die
Erkennung läuft nie automatisch, wiederholt sich nicht und prüft keine anderen
Geräte oder Netze. Nicht gespeicherte Dienständerungen im Dialog müssen vorher
gespeichert werden.

**Hersteller:** Aus den ersten drei Bytes der MAC-Adresse ergänzt das CMS den
Hersteller. Eine mitgelieferte Basisliste kennt typische Smart-Home- und
Heimnetz-Hersteller und schlägt zusätzlich eine Geräterolle vor (zum Beispiel
Smart Home, NAS, Gateway, Access Point, Medien oder Server). Der Vorschlag
ersetzt nur die Rollen „Unbekannt“ und „Client“. Wer im Gerätedialog bewusst
eine andere Rolle wählt, behält sie dauerhaft. Ein bereits eingetragener
Hersteller wird nie überschrieben.

„Gateway“ wird nur für Router (FRITZ!Box) vorgeschlagen. Smart-Home-Zentralen
wie Homematic/eQ-3 oder Philips Hue erhalten den Vorschlag „Smart Home“;
bereits gespeicherte Vorschläge werden beim nächsten Scan, beim
Aktualisieren der Hersteller-DB oder beim Speichern eines Geräts angepasst.

Der Hersteller steht auf der Gerätekachel neben dem Status (bei wenig Platz
gekürzt) und vollständig in den Gerätedetails – dort im Kopf unter dem
Gerätenamen und im Feld „Hersteller“. Eine nur vorgeschlagene Rolle
ist in den Details und im Markdownexport als Vorschlag gekennzeichnet und
gilt nicht als bestätigt: Ein Gerät mit vorgeschlagener Rolle „Gateway“
erscheint deshalb nicht unter „Bestätigte Verbindungen“, solange ihm kein
Gerät zugeordnet ist. Nach einem Update bitte die CMS-Seite neu laden, damit
die neue Oberfläche aktiv wird.

Die Schaltfläche **Hersteller-DB aktualisieren** (Datenbank-Symbol neben dem
Scan) lädt die vollständige, öffentliche Herstellerliste von Wireshark
(rund 40.000 Einträge) auf den FHEM-Server und ergänzt fehlende Hersteller.
Dabei werden keine Gerätedaten übertragen. Unter der Karte steht der Stand,
etwa „Hersteller-DB: 40.418 Hersteller (Stand: 13.12.2026)“ oder „nur
Basis-Liste aktiv“. Wireshark aktualisiert die Liste wöchentlich; ein erneuter
Klick innerhalb einer Woche lädt deshalb nichts neu, ergänzt aber neu
gefundene Geräte. Alternativ: `set <CMS> updateOuiDb`; der Stand steht im
Reading `ouiDbStatus`. Zufällige (private) MAC-Adressen von Smartphones lassen
sich keinem Hersteller zuordnen.

**Logos und App-Typ:** Jeder Dienst kann einen App-Typ tragen (zum Beispiel
`home-assistant`, `grafana`); automatisch erkannte Dienste bringen ihn mit.
Im Dienstformular schlägt das Feld **App-Typ** beim Tippen passende Apps vor.
Ohne weitere Freigabe stammen die Vorschläge aus der mitgelieferten App-Liste
und Dienste zeigen ein Standardsymbol.

Logos liegen im **Assetmanager** im Ordner `device-icons` (direkt unter dem
Stammordner). Ein Bild mit dem Dateinamen des App-Typs, zum Beispiel
`grafana.svg` oder `home-assistant.png`, wird als Logo dieses App-Typs an den
Diensten und auf der Gerätekarte gezeigt. Eigene Logos können Sie dort einfach
hochladen; das funktioniert ohne jede externe Freigabe. Weil es normale Assets
sind, lassen sie sich auch in Bild/Slideshow, LinkWidget, Texten und freiem
HTML auswählen. Wird ein Logo gelöscht oder umbenannt, erscheint wieder das
Standardsymbol.

Mit `attr <CMS> allowExternalLookups 1` (Standard: aus) lädt FHEM das Logo
eines App-Typs einmalig aus dem Projekt „Dashboard Icons“ über jsDelivr und
legt es als SVG, ersatzweise als PNG, in diesem Ordner ab; der Ordner wird
beim ersten Logo angelegt. Ist der Assetmanager gerade geöffnet, übernimmt er
den ergänzten Katalog bei der nächsten Aktion mit einem Hinweis. Zusätzlich lädt der Browser für die App-Suche die Icon-Liste von
GitHub (sieben Tage im Browser zwischengespeichert) und Logo-Vorschauen von
jsDelivr. Übertragen wird dabei nur der Name der App, keine Geräteadresse;
GitHub und jsDelivr sehen jedoch die IP-Adresse des FHEM-Servers bzw. des
Browsers. Gibt es kein passendes Logo, bleibt das Standardsymbol.

Über **Netzwerkdokumentation herunterladen** erzeugt die Karte eine lokale
Markdown-Datei mit Inventar, bestätigten Parents, FritzSmart-Details und
eindeutigen FHEM-Zuordnungen sowie bestätigten manuellen Dienstnamen und URLs.
Unbekannte oder mehrdeutige Werte bleiben gekennzeichnet. Der Export lädt nichts
hoch und löst selbst keine Port- oder Diensterkennung aus.
Zu jedem Dienst stehen Startmodus und Herkunft (automatisch erkannt oder
manuell eingetragen). Namen, die mit `=`, `-`, `+` oder `@` beginnen, werden
so geschrieben, dass eine Tabellenkalkulation sie nicht als Formel ausführt.

Nur Eintraege aus der aktuellen ARP-Tabelle gelten als online; fehlende
Eintraege werden nicht als offline behauptet. Ein leerer Scan kann bedeuten,
dass das Betriebssystem keine aktuellen ARP-Eintraege hat oder
`/proc/net/arp` nicht bereitstellt.

## Von FTUI nach fhem-cms umsteigen

**Zurückgestellt:** Der FTUI-/FUIP-Migrationsassistent wird derzeit überarbeitet
und ist im Datei-Menü nicht verfügbar. Die folgende Beschreibung dokumentiert
den bisherigen Stand und ist keine Anleitung für den aktuell sichtbaren Editor.
Der Assistent übernimmt FTUI-2- und FTUI-3-HTML in **neue CMS-Seiten**.
Er steht im aktuellen CMS-Layoutformat Schema 5/6 zur Verfügung.
Ihre vorhandenen CMS-Seiten und ein bereits begonnener Entwurf bleiben erhalten.
Die bisherige FTUI-Oberfläche wird weder verändert noch ersetzt. FHEM-Geräte,
Readings, Automatisierungen und Logdaten verwenden Sie weiterhin aus Ihrer
bestehenden Installation.

### Schritt für Schritt

1. **Sichern:** FTUI-Dateien und CMS-Konfiguration sichern. Lassen Sie FTUI
   während des Umstiegs parallel in Betrieb.
2. **Quellen auswählen:** Mit **FTUI-Devices suchen** vorhandene HTTPSRV- und
   FUIP-Devices anzeigen. Bei einem HTTPSRV-Einstieg **Seiten dieses Devices
   anzeigen** wählen. Der Dialog zeigt den Device-Namen, den URL-Pfad und das
   tatsächliche Dateiverzeichnis: Beispielsweise kann `/ftui/` Dateien aus
   `www/tablet` liefern. Der Abruf verwendet den registrierten URL-Pfad.
   Auch sichere Unterverzeichnisse innerhalb von `www` können so ausgewählt
   werden. HTTPSRV-Einstiege sind HTML-Kandidaten, nicht zwingend FTUI.
   **FUIP migrieren:** Bei einem FUIP-Device **FUIP-Seiten dieses Devices anzeigen**
   wählen. Der Dialog liest die bereits geladene Konfiguration, auch bei
   `configDB`, ohne Dateien hochzuladen oder Konfigurationscode auszuführen.
   Alias und Device-Name, Seiten-ID sowie Kachel-/Viewanzahlen werden angezeigt.
   Gewünschte Seiten markieren und **Ausgewählte FUIP-Seiten laden** wählen.
   Zielseiten von Menülinks ebenfalls auswählen. Einfache Readinganzeigen,
   Titel, Uhren, Menülinks und explizite Bedienbindungen werden übersetzt;
   Schreibaktionen benötigen weiterhin eine einzelne Freigabe. Fehlende
   Defaults/Bindings werden nicht erfunden. Spezialviews, Templates, Popups,
   Remote-Systeme und komplexe Anzeigen bleiben prüfbare Platzhalter.
   FUIP-Styles und Zusatzfunktionen werden nicht übernommen. Seine Oberfläche entsteht dynamisch;
   ein Menüpfad wie `/ipad/` bezeichnet nicht automatisch ein Verzeichnis
   `www/ipad`. Es werden nur bereits geladene Seiten angeboten, keine neuen
   FUIP-Seiten erzeugt und keine gespeicherten CFG-Dateien separat eingelesen.
   Devices und Seiten stehen in Tabellen; die Aktionen befinden sich neben
   dem jeweiligen Pfad bzw. der Seite. **Seitendetails** zeigt Titel, Version,
   Bindings und Widgetstruktur in einem eigenen Dialog; Dateigröße und
   Änderungszeit stehen bei HTML bereits in der Liste.
   **Sichere Vorschau** öffnet die tatsächliche statische Quellseite mit ihren
   lokalen Styles in einem isolierten Popup. Quellskripte, Geräteaktionen,
   Live-Verbindungen, Bilder und Fonts bleiben gesperrt. Dynamische Widgets
   können fehlen; skriptgesteuerte Rasterpositionen werden angenähert.
   Das ist keine vollständig aktive FUIP-/FTUI-Oberfläche.
   Nicht unterstützte/externe Stylesheets oder Abruffehler werden gemeldet,
   statt eine leere Vorschau als Erfolg anzuzeigen.
   **Originalseite öffnen** ist als Button gestaltet und öffnet nach
   Warnbestätigung einen separaten Tab: dort können echte Geräteaktionen
   stattfinden. FUIP-Readinglisten und lokale Batterieanzeigen werden als
   native Readingtabellen vorgeschlagen. Zeilen und Quellfilter müssen
   geprüft werden; eine native Tabelle übernimmt nicht alle FUIP-Symbole
   und Zeitstempeldarstellungen.
   Nicht unterstützte Pfade und symbolische Links werden ebenfalls
   gekennzeichnet; die Device-Auswahl beachtet FHEMWEB-Geräteberechtigungen.
   Alternativ mit **In FHEM suchen** nach HTML-Seiten in den
   üblichen Verzeichnissen `www/tablet` und `www/ftui` suchen. Optional den
   Namen eines anderen Verzeichnisses direkt unter `www` angeben. Gewünschte
   Seiten markieren und mit **Ausgewählte Seiten laden** über FHEMWEB lesen.
   Die Suche findet HTML-Kandidaten, nicht ausschließlich FTUI-Seiten; die
   Version wird bei der Analyse geprüft. Sie durchsucht höchstens drei
   Unterverzeichnisebenen, keine symbolischen Links und keine üblichen
   Ressourcenverzeichnisse wie `js` und `components`. Der FHEMWEB-Zugriff
   muss für die ausgewählten Seiten erlaubt sein. Gefunden werden Pfade mit
   Buchstaben A–Z, Ziffern, Punkt, Unterstrich, Bindestrich und Leerzeichen;
   Dateinamen und Unterverzeichnisse müssen mit einem Buchstaben, einer Ziffer
   oder einem Unterstrich beginnen. Der optionale Verzeichnisname direkt unter
   `www` darf keine Leerzeichen enthalten. Wer den FHEMCMS-Get-Befehl
   `ftuisources` ausführen darf, kann dabei die Namen passender HTML-Dateien
   in diesen Verzeichnissen sehen; das Laden der Inhalte erfolgt separat über
   FHEMWEB und dessen Zugriffsrechte.
   Alternativ eine oder mehrere HTML-Dateien auswählen. Geben Sie den relativen Seitenpfad an,
   beispielsweise `index.html` oder `rooms/light.html`. Bei mehreren Dateien
   muss jeder Pfad eindeutig sein. Andere Installationsorte und nicht gefundene
   Seiten können weiterhin über eine Datei importiert werden.
3. **Analysieren:** Der Bericht zeigt jedes erkannte Kachelelement mit seinem
   vorgesehenen CMS-Widget und dem Status **Bereit**, **Prüfung erforderlich**
   oder **Nicht unterstützt**.
4. **Zuordnen:** Öffnen Sie den jeweiligen Berichtseintrag. Sie können das
   Zielwidget auswählen, Device und Reading korrigieren, Titel und Einheit
   angeben oder ein Element mit **Nicht übernehmen** auslassen.
   Die Elemente sind nach Quellseite gruppiert und tragen nach Möglichkeit
   ihren ursprünglichen Titel. Offene Zuordnungen sind hervorgehoben.
   **Bearbeiten** öffnet die passenden Einstellungen; **Nicht importieren**
   schließt ein Element aus, **Wieder aufnehmen** stellt es wieder her.
   Die sichere Originalseitenansicht zeigt die ganze Quellseite ohne aktive
   Funktionen. Der gesonderte Link öffnet die aktive Originalseite und kann
   Geräteaktionen auslösen. Die CMS-Layoutskizze ist keine Originalvorschau.
   Ist für ein FUIP-Device keine zugehörige FHEMWEB-Route registriert, meldet
   der Assistent, dass die Originalansicht nicht verfügbar ist.
   Auch ein Kasten der Layoutskizze öffnet die zugehörigen Einstellungen.
   Dort erscheinen nur die zum gewählten Widget passenden Felder.
   **Readings und Set-Methoden dieses Devices ermitteln** liest die verfügbaren
   Optionen des eingetragenen Devices, ohne Zuordnungen zu überschreiben.
   Alle Felder bleiben manuell bearbeitbar. Bei einem FUIP-Schalter werden
   vorhandenes `state`-Reading und die Set-Befehle `on` und `off` automatisch
   vorgeschlagen, wenn FHEM diese ausdrücklich bereitstellt. Unter
   **Readings der Tabelle** können Sie Zeilen über Eingabefelder korrigieren (höchstens 40 eindeutige
   Device-/Readingpaare; Bezeichner höchstens 32 Zeichen).
   Gibt es kein passendes natives Widget, übersetzt der Assistent unterstützte
   Inhalte automatisch in **Freies HTML**, ohne Quellcode anzuzeigen.
   Einfache FTUI-Labels werden zu `{{Device:reading}}`, einfache Taster zu
   geprüften CMS-Set-Aktionen. Beliebige Quellskripte, FUIP-Flexfields und
   Spezialfunktionen werden nicht automatisch übersetzt: Wählen Sie ein
   anderes Widget und konfigurieren Sie es oder lassen Sie das Element aus.
   Fehlen nach einer Teilübersetzung Funktionen, weist der Dialog darauf hin;
   übernehmen Sie diese nur nach ausdrücklicher Prüfung der Abweichung.
   Der Assistent erzeugt keine generischen Textplatzhalter mehr. Für
   Statussymbole können Werte, Icons und Farben als kommagetrennte Listen
   konfiguriert werden. FUIP-Fenster mit explizitem Reading werden als
   Wertanzeige übernommen; Zustandsicons und Darstellung können abweichen.
5. **Schreibaktionen prüfen:** Schalter, Taster, Regler und Thermostate benötigen
   eine einzelne Freigabe. Prüfen Sie das Device und den tatsächlichen Set-Befehl
   getrennt vom Reading. Für Thermostate geben Sie Ist- und Sollreading an;
   das Sollreading muss dem Set-Befehl entsprechen. Es wird niemals ein
   Schreibbefehl aus einem Readingnamen erfunden.
6. **Vorschau aktualisieren:** Nach jeder Korrektur **Zuordnung und Vorschau
   aktualisieren** wählen. Erst die aktualisierte Vorschau kann bestätigt werden.
   Sie zeigt das angenäherte Layout ohne Livewerte und ohne Geräteaktionen.
   **Alle Zuordnungen und Vorschau aktualisieren** übernimmt alle Korrekturen
   gemeinsam. Solange Elemente ungeklärt sind oder Tabellenangaben ungültig sind,
   bleiben Prüfcheckbox und Import gesperrt. Ein erneutes **Analysieren**
   beginnt dagegen eine neue Analyse und verwirft die bisherigen Zuordnungen.
7. **Übernehmen:** Den Prüfhinweis bestätigen und **Als neue Seiten zum Entwurf
   hinzufügen** wählen. Eine abschließende Sicherheitsabfrage bestätigt die
   Übernahme. **Abbrechen** übernimmt keine Seiten.
8. **Nachbearbeiten und testen:** Im CMS-Editor Layout, Platzhalter, Diagramme und
   mobile Darstellung prüfen. Gerätebefehle erst anschließend bewusst testen.
   Veröffentlichen Sie den Entwurf erst, wenn die neue Oberfläche wie gewünscht
   funktioniert.

Mit **Migrationsbericht herunterladen** sichern Sie die Übersicht der
Zuordnungen und Prüfhinweise. Der Bericht enthält keine HTML-Quelltexte und keine
Gerätewerte.

### Mehrere Seiten, Bilder und Grenzen

- **Seitenlinks:** Laden Sie alle verlinkten HTML-Dateien gemeinsam.
  Relative Links werden von der jeweiligen Quelldatei aus aufgelöst:
  `rooms/index.html` mit einem Link auf `light.html` benötigt die Datei unter
  `rooms/light.html`. Fehlende oder externe Ziele werden nicht automatisch geladen.
- **Bilder:** Bei Bild-Elementen wählen Sie **Bild separat im Assetmanager
  zuordnen**. Dort können Sie ein vorhandenes CMS-Bild auswählen oder eine eigene
  Bilddatei hochladen. Quell-URLs werden nicht übernommen oder abgerufen.
  Eine separat hochgeladene Bilddatei bleibt auch bei Abbruch des Seitenimports
  im Assetmanager vorhanden.
- **Zusammengesetzte Kacheln:** Die enthaltenen Elemente werden zu einzelnen
  CMS-Widgets. Das Raster bleibt kollisionsfrei, übernimmt aber kein berechnetes
  CSS-Layout. Größen und Anordnung können Sie anschließend im Editor anpassen.
- **FTUI 3:** Eindeutige Eingabe- und Ausgabebindings werden getrennt analysiert.
  `round` und `fix` mit 0–6 Nachkommastellen können als formatierter CMS-Text
  übernommen werden. Andere Transformationen werden nicht stillschweigend
  entfernt; sie erfordern Nacharbeit.
- **Spezialfälle:** FUIP-Popups, laufzeitgenerierte Inhalte, unbekannte Widgets,
  komplexe Mehrgerätebindungen und nicht passende Status-/Befehlszuordnungen
  bleiben Prüfaufgaben. Nicht zugeordnete Elemente erscheinen als sichtbare
  Textplatzhalter, bis Sie sie ersetzen oder entfernen.
- **Schalter und Regler:** Native CMS-Schalter benötigen direkte, zum Status
  passende Ein-/Ausbefehle. Parameterisierte FTUI-Schaltbefehle werden nicht
  ungeprüft übernommen. Regler verwenden die Grenzen aus FHEM PossibleSets.
- **Grenzen:** Alle HTML-Quelltexte zusammen maximal 1 MiB, pro Seite maximal
  200 Kacheln und 200 Widgets; insgesamt maximal 50 CMS-Seiten. Gemischte
  FTUI-Versionen innerhalb einer HTML-Datei bitte in getrennte Seiten aufteilen.
- **Fehler:** Bei einem Speicherfehler oder Konflikt wird kein Erfolg angezeigt.
  Schließen Sie den Dialog und laden Sie den Zustand erneut, bevor Sie den
  Import wiederholen.

## Updates einspielen

Nach `update all …` hängt das weitere Vorgehen davon ab, was sich geändert hat:

| Geändert | Nötig |
|---|---|
| Nur Frontend-Dateien (`www/fhem-cms/`: JS, CSS, Komponenten) | `set <CMS> rebuild`, dann Browser hart neu laden. Ein Neustart ist nicht nötig. |
| Das Modul (`FHEM/01_FHEMCMS.pm`) | Neustart (`shutdown restart` oder `sudo systemctl restart fhem`). Ein zusätzliches `rebuild` ist dann überflüssig. |

`rebuild` erzeugt nur die Startseite `www/fhem-cms/<Device>/index.html` neu und aktualisiert dabei die Versionsparameter, damit der Browser die neuen Dateien lädt. Konfiguration, Entwurf und Backups bleiben unberührt. Dieselbe Neuerzeugung läuft automatisch bei jedem FHEM-Start. Meldet `update` „nothing to do“, obwohl es Änderungen gibt, ist meist das Manifest auf GitHub noch nicht fertig (ein bis zwei Minuten nach dem Push) oder gecacht.

Bei einer DEV-Version des FHEMCMS-Moduls zeigt die CMS-Seite den grünen Hinweis
**TEST - DEV Version**. In der Geräte-Vorschau wird er ausgeblendet, damit die
Vorschau die verfügbare Bildschirmfläche zeigt.

## CMS-Systeme verwalten (seit 1.10.0)

Die zentrale Verwaltung ist direkt unter `/fhem/fhem-cms/admin.html` erreichbar
(bei abweichendem FHEMWEB-Pfad entsprechend anpassen). Erst nach expliziter
Freigabe mit `attr <CMS-Device> adminMenu 1` oeffnet im Bearbeitungsmodus
**Bearbeiten → Globale FHEM-CMS Administration** dieselbe Seite als Popup,
auch im bisherigen Schema-4-Editor. Über **In eigenem Fenster öffnen** wird
das Popup geschlossen und die Administration in einem separaten Fenster geöffnet.
Beim Aufruf uebernimmt die Administration das aktuelle CMS-Theme einschliesslich
Seitenhintergrund und Liquid-Glass-Darstellung. Direktaufrufe ohne diesen
Darstellungskontext verwenden weiterhin das dunkle Standardtheme.
Ohne Attribut oder mit `adminMenu 0` ist der Menuepunkt ausgeblendet.
Nach Aenderung die CMS-Seite neu laden. Die Freigabe gilt nur fuer den
Menueeintrag, nicht als Zugriffsschutz fuer den direkten URL-Aufruf;
dafuer gelten die FHEMWEB-Berechtigungen.
Der Button **CMS oeffnen** steht rechts in der jeweiligen CMS-Zeile.
Nach einem Update die Verwaltungsseite neu laden. Ihre CSS- und
JavaScript-Einstiegsdateien tragen eine Versionskennung gegen veraltete
Browsercaches.

- Die Verwaltung zeigt den CMS-/Dateibestand. In jeder CMS-Zeile stehen
  **JSON importieren** und **JSON exportieren** für dieses Device; verwaiste
  Verzeichnisse bieten diese Aktionen nicht an. Unterstützt werden Schema 5
  und 6. Exportiert wird der aktuelle Entwurf, andernfalls der Live-Stand.
  Medien und Assetkatalog sind nicht enthalten. Bei Slideshows bleiben nur
  die Verweise auf Bild- und Ordner-IDs erhalten; damit Bilder nach einem
  Import auf einem anderen CMS angezeigt werden, muss dort der passende
  Assetbestand einschließlich Katalog und IDs vorhanden sein.
- Der JSON-Import ersetzt nach Bestätigung ausschließlich den Entwurf, nicht
  den Live-Stand. Medien werden nicht importiert. Dateien über 1 MiB,
  ungültige Konfigurationen, Zugriffsfehler und veraltete Zustandskennungen
  werden angezeigt. Ist eine Speicherung nicht bestätigt, kann sie dennoch
  erfolgt sein: Vor einem erneuten Import den aktuellen Stand über den
  JSON-Export prüfen. Jede Aktion lädt den Zustand des Devices erneut.
- **Assetmanager verwalten** öffnet je aktivem, nicht gesperrtem CMS ein
  Popup für erlaubte Dateitypen sowie Bild-, Dokument- und Gesamtspeichergrenzen.
  Änderungen werden erst mit **Speichern** übernommen; **Abbrechen** und
  **×** fragen bei ungespeicherten Änderungen nach. **Neu laden** übernimmt
  den aktuellen Serverstand, etwa nach einem Bearbeitungskonflikt.
  Diese Einstellungen sind nicht mehr im normalen Assetmanager enthalten.
- **×** oben rechts und `Esc` schließen das Popup. Laufende Vorgänge und
  geöffnete Bestätigungsdialoge müssen vorher abgeschlossen werden. Im separat
  geöffneten Fenster versuchen **×** und `Esc`, das Fenster zu schließen.
  Bei einem direkten Aufruf kann der Browser dies verweigern; dann erscheint
  ein Hinweis und der Tab muss manuell geschlossen werden.
- CMS-Devices per Checkbox auswaehlen und **Purge + Delete** starten.
- Der Bestaetigungsdialog nennt alle ausgewaehlten Devices. Erst die Eingabe
  `DELETE` gibt die unwiderrufliche Loeschung frei.
- Purge entfernt Konfiguration, Entwurf, Sicherungen und Medien. Nur nach
  erfolgreichem Purge wird das Device geloescht. Nach vollstaendig erfolgreicher
  Loeschung wird die Seite automatisch neu geladen. Bei Fehlern oder
  Teilerfolgen bleiben die Einzelergebnisse sichtbar; bei einem Verbindungsfehler
  vor einem weiteren Versuch den Bestand pruefen.
- Verwaiste Verzeichnisse geloeschter Devices erscheinen getrennt, mit ihrer
  Dateistruktur. Sie werden separat ausgewaehlt und bestaetigt. Unbekannte
  Verzeichnisse, fremde Dateien, Symlinks und Namen anderer Devices sind gesperrt.
- Hoechstens 20 Eintraege pro Vorgang. Ein zwischenzeitlich geaenderter Bestand
  muss neu geladen und bestaetigt werden.
- Es gelten die FHEMWEB-Berechtigungen fuer `get`, `set`, `delete` und den
  jeweiligen Device-Namen. Die CSRF-Pruefung folgt der FHEMWEB-Konfiguration:
  Bei ausdruecklichem `csrfToken none` ist Loeschen ohne CSRF-Token moeglich;
  ansonsten ist ein gueltiger Token erforderlich. Die WEB-Einstellung wird
  nicht automatisch geaendert. Die Seite hat keine eigene Anmeldung.

Die Verwaltung erstellt kein automatisches Backup und fuehrt kein globales
`save` aus. Die geaenderte FHEM-Konfiguration nach Pruefung bei Bedarf in
FHEMWEB speichern. Ohne verbliebene CMS-Devices funktioniert die Verwaltung
weiter, solange das Modul in der laufenden FHEM-Sitzung geladen ist. Nach einem
Neustart ohne CMS-Device muss das Modul erst wieder geladen werden.

## Umstellung und Wiederherstellung testen

Im Bearbeitungsmodus steht bei alten CMS-Devices **Jetzt umstellen** direkt über
dem Editor. Ein Klick stellt alle Seiten auf Schema 5 mit 12 Spalten um.
Es gibt keine Rastervorschau, Sicherungs-Checkbox oder Einzelbestätigung mehr.
Alternativ `/fhem/fhem-cms/examples/migration-preview.html` öffnen, das CMS-Device
eingeben und denselben Button wählen (FHEMWEB-Webnamen gegebenenfalls anpassen).

Alle gespeicherten Widgets, Einstellungen, Seiten und beide Platzhalterformen
bleiben erhalten. Live und ein vorhandener Entwurf werden **getrennt** umgestellt:
Der Entwurf wird weder veröffentlicht noch verworfen. Die Navigation erhält die
erste Rasterzeile; Widgets werden in ihrer bisherigen Reihenfolge mit drei Kacheln
je Zeile neu angeordnet. Positionen und Größen danach im Editor anpassen.
Medien werden nicht verändert. Neue Devices starten bereits in Schema 5.

Vor dem Austausch prüft das Modul beide Konfigurationen und erstellt bytegenaue
Sicherungen. Auf der separaten Umstellungsseite werden Live- und Entwurfssicherung
mit ihren jeweiligen Dateinamen angezeigt; beim Button direkt im Editor stehen
die Namen im FHEM-Log. Die Dateien liegen im CMS-Datenverzeichnis.
Ein kleines `layout-upgrade.json`-Journal hält einen begonnenen Auftrag fest.
Bei einem Abbruch bleiben die Sicherungen erhalten; Zugriffe auf ein gemischtes
Layout werden gesperrt. Beim Neustart wird derselbe Auftrag abgeschlossen.
Extern veränderte oder ungültige Daten werden nicht überschrieben.
Bei einer Fehlermeldung zuerst Zustand, Journal und Sicherungen prüfen; nicht
blind weitere Schreibbefehle ausführen.

Eine vollständige externe Sicherung von FHEM-Konfiguration, CMS-Daten, Medien,
Modul und Assets bleibt vor Tests empfohlen. Die automatische Sicherung umfasst
nur Konfigurationsdateien und ist keine Zusicherung gegen Stromausfall oder
gleichzeitige externe Dateischreiber.

Für eine Wiederherstellung im Schema-5-Editor **Sicherungen / Wiederherstellung**
im Menü **Datei** öffnen. Der Dialog lädt die Backups, zeigt nach `Backup prüfen`
Live und Backup zum Vergleich, verlangt die Bestätigung der geprüften externen
Sicherung und stellt erst mit `Backup wiederherstellen` wieder her. Ein vorhandener
Entwurf muss nur für diese Wiederherstellung vorher veröffentlicht oder verworfen werden.
Eine Entwurfssicherung wird beim Restore nicht automatisch als Entwurf erkannt:
Die ausgewählte Datei ersetzt immer den Live-Stand. Für einen vollständigen
Rollback mit Entwurf beide Originaldateien bei gestopptem FHEM aus den jeweils
zugehörigen Sicherungen wiederherstellen.

`version5draft` und `restorecommit` sind interne Schnittstellen für die Oberfläche,
keine direkt auszuführenden Set-Menüpunkte.

Für einen Rollback auf eine ältere CMS-Version ausschließlich eine zusammengehörige
vollständige Code-, Asset- und Datensicherung auf einer isolierten Instanz
wiederherstellen: Ältere Module können Schema 5 nicht sicher interpretieren.
Die automatische Konfigurationssicherung enthält keine Medien oder FHEM-Konfiguration.

Einheiten zur Beschriftung werden in **Wert**, **Anzeigeinstrument**, **Diagramm**, **Tabelle** und
im Platzhalterdialog einheitlich eingegeben: freies Textfeld mit anklickbaren
Vorschlägen darunter. Leeren bedeutet keine Einheit. Eigene Einheiten sind
möglich (höchstens 16 Zeichen). Die Summeneinheit einer Tabelle kann alternativ
automatisch aus den Einzelwerten übernommen werden; diese Automatik wird
separat ein-/ausgeschaltet. SolarFlow behält die begrenzte W/kW-Auswahl, weil
sie die Umrechnung seiner Leistungsreadings steuert.

Ein Klick auf das Reading-Feld in Widgetdialogen öffnet eine durchsuchbare
Liste. Die Suche findet auch Teile eines Namens und
unterscheidet nicht zwischen Groß- und Kleinschreibung. Mehrere Wörter
müssen im Readingnamen vorkommen. Abbrechen lässt die bisherige Auswahl
unverändert; angeboten werden nur die für das jeweilige Feld verfügbaren
Readings.

Die Device-Felder öffnen die Geräteauswahl direkt. Bei **Wert** und
**Anzeigeinstrument** können Device, Reading und Einheit gemeinsam gewählt
werden. Im Texteditor öffnen **Farbe** und **Hervorheben** unmittelbar den
Farbwähler für die markierte Textstelle.

Im Platzhalterdialog des Texteditors können Sie unter **Einheit hinter dem
Wert** etwa °C, W, kWh oder % anklicken oder eine eigene Einheit eingeben. Die Einheit wird hinter dem eingefügten
Reading angezeigt und beim erneuten Bearbeiten übernommen. Details stehen
unter [Platzhalter](./PLATZHALTER.md#platzhalter-suchen-statt-tippen).

Beim **SolarFlow** bleibt der sichtbare Titel oberhalb des Diagramms frei.
Seit 1.11.0 verwendet es das neue transparente Design mit themefähigen
Stationen und der Außenfläche des Seitenthemes einschließlich Glass-Transparenz.
Es zeigt ausschließlich das animierte Flussdiagramm mit Leistungen und Ladestand
in den Stationen, keine zusätzlichen Wertekacheln. Nicht konfigurierte
Stationen entfallen weiterhin. Sehr kleine Kacheln scrollen
vertikal, statt Schrift und Diagramm unlesbar zu verkleinern. Titel und
globale Titelausrichtung bleiben konfigurierbar; gespeicherte Raster und
Datenquellen werden durch das neue Design nicht verändert.

## Schema-5-Editor bedienen

Eine [bebilderte Schritt-für-Schritt-Anleitung mit animiertem Rundgang](EINRICHTUNG.md)
zeigt die einzelnen Konfigurationsstrecken.

Der Einrichtungsassistent wird bei einer neuen,
leeren CMS-Konfiguration einmal angeboten. Solange noch keine eingerichtete
Oberfläche veröffentlicht wurde, lässt er sich über
**Einfügen → Einrichtungsassistent** erneut öffnen. Nach Veröffentlichung
verschwindet dieser Eintrag; auch bei älteren, bereits aktiven CMS-Geräten
wird er nicht angeboten. Nach `purge` und Neuanlage erscheint
er automatisch erneut. Die manuelle Auswahl zeigt vor dem Speichern eine Vorschau.
**Magic - auf gut Glück** erstellt einen Entwurf, veröffentlicht ihn aber nicht:
Beim experimentellen Freeform-Layout wird die echte, aktionsfreie Vorschau
vorher gezeigt und muss bestätigt werden. Die Vorschauseite lässt sich wechseln;
Geräte und Räume, für die keine Widgets automatisch erkannt wurden, werden dort
aufgeführt; ebenso weist Magic auf mehrdeutige Klimaquellen hin. Bei Magic und
der geführten Auswahl ist die Übernahme erst nach
erfolgreichem Laden der aktuellen Freeform-Vorschau möglich. Im Rastermodus
wird Magic direkt gespeichert.
Wenn bereits ein Entwurf vorhanden ist, verlangt die Übernahme eine zusätzliche
Bestätigung mit dem Hinweis **Alle bisher erstellten Seiten im Entwurf werden
gelöscht und neu angelegt**. Erst **Entwurf ersetzen** übernimmt die neue
Einrichtung vollständig; vorhandene Entwurfsseiten werden nicht ergänzt.
Bis dahin bleibt der bisherige Entwurf unverändert.
Die veröffentlichte Oberfläche wird nicht verändert. Nach dem Speichern kann die
letzte Wizard-Erstellung im Datei-Menü rückgängig gemacht werden. Dabei wird der
vorherige Entwurf bytegenau wiederhergestellt; die Live-Oberfläche bleibt
unverändert. Die Rücknahme ist nur verfügbar, solange der Entwurf nicht
anderweitig geändert wurde.
Findet Magic zu einem Gerät mehrere geeignete Thermostatkanäle, wird keiner
davon automatisch zugeordnet. Die Freeform-Vorschau nennt die Kandidaten;
im Rastermodus wird die Erstellung gestoppt. Über die geführte Einrichtung
können Sie die passenden Geräte und Kanäle selbst auswählen.
Ein Kanal mit einer abweichenden Raumzuordnung wird ebenfalls nicht automatisch
dem Raum des übergeordneten Geräts zugeordnet. Tür-/Fensterreadings eines
Volvo-Spezialwidgets und die Thermostateinstellungen für Fenster-offen-Dauer
und -Temperatur gelten nicht als mehrdeutige Kontaktkarten.
Magic verwendet das mitgelieferte Strandfoto als Standardhintergrund auf allen
neu erzeugten Seiten, auch bei Freeform. Die Freeform-Vorschau zeigt das Bild
ohne Upload; erst bei der Übernahme wird es als dedupliziertes Medium des
CMS-Geräts gespeichert. Ein fehlgeschlagener Upload verhindert das Speichern.
Für Freeform stehen Smartphone (390 × 844), Tablet (1024 × 768),
großes Tablet (1280 × 800) und Desktop (1920 × 1080) als Zielgeräte bereit;
Smartphone und Tablets können über das Drehsymbol direkt an der Vorschau
gedreht werden. Für Desktop und bereits vorgegebene Seitenformate wird es
nicht angeboten. Auch in der geführten
Freeform-Zusammenfassung lassen sich die erzeugten Vorschauseiten umschalten.
Bei der Freeform-Auswahl zeigt der Einstieg die aktuelle Startseite als
aktionsfreie Orientierung in den gewählten Maßen und dem gewählten Farbschema.
Diese Ansicht ist noch nicht der generierte Vorschlag; der folgt nach dem Scan.
Mit **Räume und Geräte prüfen** können Sie bereits im Einstieg lesend sehen,
welche Räume und Gerätenamen FHEM liefert, einschließlich Geräten ohne Raum.
Die Übersicht speichert nichts; ein erfolgreicher Scan wird innerhalb derselben
Assistentensitzung auch für Magic und die geführte Auswahl verwendet.
Bei der geführten Freeform-Auswahl wählen Sie den Einsatzzweck und die Räume.
Für Räume und Geräte zeigt der Assistent eine vorläufige Vorschau ohne
historische Daten. Anschließend prüfen Sie die vorgeschlagenen Seiten und
Widgets und wählen in einem eigenen Schritt eine komfortable
oder kompakte Layoutdichte. Die Vorschau zeigt die jeweilige Anordnung;
anschließend prüfen Sie die Zusammenfassung vor der Übernahme. Mit **Zurück**
bleiben die getroffenen Entscheidungen erhalten. In Magic wählen Sie die
Layoutdichte direkt in der Vorschau.

Komplexe Geräte ohne passendes Spezialwidget, etwa MQTT-Geräte oder
Telefonmonitore, erhalten bei mehreren geeigneten Readings eine lesende
Tabelle statt einer reinen Statusanzeige. Die automatische Auswahl enthält
höchstens 20 Readings; sie kann danach im Widgetdialog angepasst werden.
Neue Freeform-Navigationen werden passend zum Inhalt bemessen. Bei sehr vielen
Einträgen erscheint ein kompaktes Menü; daneben steht im Bearbeitungsmodus
ein eigener Knopf **Navigation bearbeiten**.

**Wizard auf demselben CMS-Device neu testen:** Solange die erzeugten Seiten
nur im Entwurf liegen und die veröffentlichte Oberfläche noch leer ist,
öffnen Sie erneut **Einfügen → Einrichtungsassistent**. Bei der Übernahme
bestätigen Sie **Entwurf ersetzen**. Dabei gehen sämtliche Änderungen dieses
Entwurfs verloren; ein vorheriges Verwerfen oder ein neues CMS-Device ist
nicht erforderlich. Ein Abbruch erhält den bisherigen Entwurf.
Raster, Seitenformat, Navigation und Freeform-Geometrie werden aus dem neuen
Wizardlauf aufgebaut, nicht aus dem alten Entwurf übernommen. Auch der Wechsel
von Freeform zurück zu einem neuen Raster ist möglich. Das technische
Speicherformat bleibt dabei gegebenenfalls Schema 6; das bedeutet nicht, dass
Freeform aktiv bleibt. Bereits veröffentlichte Seiten und vorhandene Assets
werden dadurch nicht gelöscht. Es ist kein vollständiger CMS-Purge.
Bei einer unveränderten leeren Erstinstallation erzeugt Freeform-Magic eine
Startübersicht mit bis zu zwölf erkannten Widgets aus den Räumen und zusätzlich
für jeden geeigneten Raum eine eigene, über die Navigation erreichbare Seite.
Alle erkannten Widgets bleiben auf ihren Raumseiten erhalten. Die Startübersicht
zählt zum Seitenlimit; vorhandene Startseiten werden nicht ersetzt.
Für passende Dimmer oder Beschattung kann der Assistent einen Slider
vorschlagen, wenn ein unterstützter Slider-Set-Befehl und ein passendes,
gültiges Reading nachgewiesen sind.
In der manuellen Raumauswahl können Sie die Reihenfolge durch Ziehen am Griff
oder mit den Pfeilschaltflächen ändern; der erste ausgewählte Raum wird zunächst
als Startseite vorgeschlagen. Die Geräteauswahl zeigt vorhandene Gruppen und
den FHEM-Gerätetyp-Hinweis; ungültige Hinweise werden benannt und nicht
verwendet. Sie berechtigen nicht zu Gerätebefehlen: Dafür müssen passende
Set-Befehle ausdrücklich verfügbar sein. Sind mehrere Temperatur- oder Feuchtequellen
möglich, erklärt die Zusammenfassung die Mehrdeutigkeit. Über **Zurück** lässt
sich die Geräteauswahl ändern.
Für die geführte Auswahl können Sie als Einsatzzweck ganzes Haus, ein Raum,
Energie oder Sicherheit wählen. Bei „Ein Raum“ wird beim ersten Einlesen nur
der erste nichttechnische Raum mit einem Nicht-Systemgerät vorausgewählt.
„Energie“ wählt zunächst Räume und Geräte mit eindeutig erkanntem PV-Reading;
„Sicherheit“ wählt erkannte Tür-/Fensterkontakte. Andere Energie- oder
Sicherheitsgeräte werden nicht erraten, bleiben aber manuell auswählbar. Falls
nichts erkannt wird, wählen Sie Räume und Geräte selbst aus. Bereits
manuell gewählte Räume bleiben beim Zurückgehen und Wechsel des Zwecks erhalten.
Hat ein Gerät mehrere mögliche Kontakt-Readings, wird keines automatisch
zugeordnet. In der geführten Geräteauswahl können Sie ein Kandidaten-Reading
ausdrücklich wählen; nur ein beim Einlesen erkennbarer Kontaktzustand wird als
lesende Kontaktkarte vorgeschlagen. Ohne Auswahl nennt die Vorschau die
Kandidaten; die Kontaktkarte kann danach manuell eingerichtet werden.
Magic im Rastermodus stoppt in diesem Fall vor
dem Speichern und verweist auf die geführte Auswahl oder Freeform-Vorschau.
Technische Räume und Systemgeräte sind zunächst abgewählt, bleiben aber manuell
auswählbar. Geräte ohne gültige Raumzuordnung stehen ebenfalls in einer
zunächst abgewählten Gruppe zur Auswahl; Magic weist in der Freeform-Vorschau
auf diese Geräte hin, übernimmt sie aber nicht automatisch. Eine vorhandene
Freeform-Startseite wird weiterhin geschützt.
Die Geräteliste wird während eines Assistentendurchlaufs einmal erfolgreich
geladen; öffnen Sie den Assistenten erneut, um inzwischen geänderte Geräte
einzulesen. Bei einem Ladefehler können Sie es erneut versuchen.
Magic berücksichtigt geeignete Räume und Geräte bis zu den CMS-Grenzen von
50 Seiten und 200 Widgets pro Seite, ohne sie stillschweigend abzuschneiden.
Bei Überschreitung hilft die geführte Auswahl. Im aktuellen
Entwicklungsstand (dev) können Geräte unabhängig vom Typ vorgeschlagen werden,
wenn ihre Readings und angebotenen Befehle zu den unterstützten Widgets passen.
Technische Typen wie `notify`, `at` und `DOIF` sowie Räume mit bekannten
technischen Namen wie `CUL_HM` oder `hidden` werden ausgelassen. Ein Schalter
wird nur bei einem bekannten `on`-/`off`-Zustand und passenden angebotenen
Befehlen vorgeschlagen; unbekannte Zustände können als Wert erscheinen.
Für Geräte mit nachgewiesenen RGB- oder Farbtemperatur-Readings und passenden
angebotenen Befehlen schlagen Magic und die geführte Auswahl eine
Lichtsteuerung vor. Sie übernimmt nur nachweisbare Funktionen; ein separater
Schalter oder bereits in der Lichtsteuerung enthaltener Helligkeitsregler wird
nicht doppelt angelegt. Ein gewöhnlicher Dimmer allein gilt nicht als
Lichtnachweis.
Ein `DWD_OpenData`-Gerät mit datierter Temperaturprognose kann als
Wetter-Widget vorgeschlagen werden. Der Assistent verwendet das vorhandene
Gerät und ermittelt keinen zusätzlichen Standort. Andere Wetterquellen lassen
sich weiterhin manuell im Wetter-Widget konfigurieren.
Homematic-Thermostate werden anhand des zugehörigen steuerbaren Kanals erkannt.
Innerhalb eines Raums werden Thermostate, Schalter und
Messwerttabellen bevorzugt; Wohnzimmer und Küche werden bei der Raumauswahl
bevorzugt. Mehrere Messwerte eines Geräts werden zu einer Tabelle
zusammengefasst; gleichartige einzelne Temperaturanzeigen können ebenfalls
in einer Tabelle stehen. Für Temperatur-Readings, die nachweislich in DbLog
oder FileLog protokolliert werden, ergänzt der Assistent ein Verlaufsdiagramm;
bei `auto` wird DbLog bevorzugt. Ohne geloggtes Temperatur-Reading wird kein
Diagramm erzeugt. Schalter können zusätzlich Messwerte anzeigen.
Temperaturvorschläge benötigen einen gültigen numerischen Istwert.
**Seit Version 1.10.0:** Unter dem Spinner zeigt eine gepunktete Linie den Fortschritt
beim Laden, Prüfen, Planen, Anordnen und Speichern. Zur DbLog-Prüfung wird
kein Jahresverlauf mehr geladen: Die vorhandenen gespeicherten Readings
reichen als Nachweis, auch bei älteren Daten. Echte Abfragefehler werden
weiterhin angezeigt und verhindern die automatische Erstellung.
Schalter und Thermostate können in der Ansicht Geräte steuern.
Für SolaxModbus nutzt SolarFlow die PV-Gesamtleistung und gegebenenfalls Batterie-
Readings; ein nicht eindeutig zuordenbarer Hausverbrauch und Energiefluss werden
nicht geraten. Die Berechnung des Hausverbrauchs kann in der Widget-Konfiguration
bei Bedarf aktiviert werden.
Nach dem Einrichten werden die Widgets automatisch angeordnet; ausgelassene
Geräte lassen sich später im Editor hinzufügen.

- **Datei:** Entwurf veröffentlichen/verwerfen sowie Sicherungen und Wiederherstellung.
- **Bearbeiten:** Seiteneinstellungen (Theme, Navigationsstil, Widget-Rahmen, Titelausrichtung und Rastergröße)
  sowie die globale FHEM-CMS Administration, wenn freigegeben, und der Assetmanager.
- **Einfügen:** Container hinzufügen, Widget hinzufügen (mit Suche) oder Gerät hinzufügen. Vorhandene Widgets lassen sich direkt am Widget duplizieren.

### Kioskseiten (seit 1.13.0)

In den Navigationseinstellungen kann jede Seite mit **Im Kioskmodus anzeigen**
markiert werden. Navigationseinstellungen sind auf allen Seiten erreichbar.
Kioskseiten zeigen live keine CMS-Navigation; im Editor bleibt der
Navigationspunkt sichtbar und farblich hervorgehoben.
Unter **Bearbeiten → Seiteneinstellungen** der gewünschten Seite stehen
**Direkte Live-URL dieser Seite** und **Live-URL kopieren** bereit.
Die Einstellung zunächst im Entwurf speichern und anschließend unter
**Datei → Entwurf veröffentlichen** freigeben.
Die kopierte URL ohne Bearbeitungsmodus normal öffnen; ein zusätzlicher
Kioskparameter ist nicht nötig. Kiosk blendet die CMS-Navigation aus,
aktiviert aber nicht automatisch den Browser-Vollbildmodus.

### Batterieübersicht und Reading Group

Unter **Einfügen → Widget hinzufügen** zeigt die **Batterieübersicht** bekannte
Batterie-Readings aller für den FHEMWEB-Zugang sichtbaren Geräte kompakt pro
Device. Prozentwerte bis 20 % erscheinen rot, bis 50 % gelb, darüber grün.
Bekannte Statuswerte wie `ok`, `low` und `nicht ok` erscheinen als Text;
unbekannte Werte bleiben neutral. Einheitenlose Zahlen gelten nur bei eindeutig
als Prozent benannten Readings wie `batteryPercent`, `batteryChargeLevel`,
`batterySOC` und `battery_remain_capacity` als Prozentwerte. Spannung wird
nicht als Ladestand ausgegeben.

Die **Reading Group** kann Raumklima, Solar-/Energiewerte, bestätigte
Schalter/Steckdosen oder explizit als Lampe markierte Geräte anzeigen. Eine
generische FHEM-Gruppe wird nicht mehr automatisch in eine Widgetgruppe
umgewandelt; bereits gespeicherte Widgets fordern zur Neuauswahl auf. Schalter
werden nur erkannt, wenn ein bekanntes Zustands-Reading `on`/`off` meldet und
beide Set-Befehle angeboten werden. Lampen verwenden `fm_type=lamp` oder
`genericDeviceType=light`. Lampen dürfen zusätzlich in der Schaltergruppe
erscheinen. Bestätigte Zustände erscheinen als farbige Stecker- oder
Lampensymbole; unbekannte Zustände werden nicht als Ein/Aus dargestellt. Ein
separates Kontrollkästchen schaltet die Live-Schaltknöpfe ein oder aus. Editor
und Vorschau bleiben schreibgeschützt.

Die Standardansicht wird im Widgetdialog festgelegt; ein einzelnes Ansichtssymbol
am Widget wechselt zwischen Kacheln und Liste. Das gilt auch für die
Batterieübersicht. Im kompakten Dialog sind Quell-Device und jedes Reading ohne
Aufklappen sichtbar. Alle Readings sind standardmäßig aktiviert; einzelne
Devices oder Readings lassen sich gezielt abwählen. Der Alias, sonst der
Device-Name, ist die Hauptbeschriftung. Räume können für alle Reading-Group-
Einträge gemeinsam ein- oder ausgeblendet werden. Reading-Namen sind in
Kacheln und Listen optional und standardmäßig ausgeblendet; Raum- und
Reading-Namen lassen sich nebeneinander einstellen. Die Liste enthält je
Messwert eine eigene Zeile mit Device sowie Wert und Einheit direkt
nebeneinander. Die Nachkommastellen der Reading Group sind global einstellbar,
voreingestellt ist eine. Lange Namen werden gekürzt und bleiben per Titel
vollständig lesbar. Batteriekacheln zeigen den Alias klein in der ersten Zeile
und den zugehörigen Batteriestatus darunter. So ist „Batterie niedrig“ immer
einem Device-Alias zugeordnet. Batterien lassen sich einzeln ausblenden; eine
Nachkommastelleneinstellung gibt es dort nicht. Die Auswahl im Dialog zeigt
Checkbox, Device und Alias kompakt in einer Zeile.
Solargruppen unterscheiden aktuelle PV-Leistung von kumulierten Ertragszählern.
Für `SolaxModbus`-Readings sind W, kWh und Prozent gemäß Moduldefinition
zugeordnet; bei anderen Solarreadings wird eine Einheit nur aus dem Readingwert
übernommen. Fehlende oder unbekannte Einheiten werden nicht geraten.
`virtualSolar` liefert eine Gesamt-PV-Leistung, aber keine separate aktuelle
Leistung für Dach und Garage; dafür werden nur die vorhandenen Ertragszähler
gezeigt und die fehlende Leistung ausdrücklich markiert. Das Verlaufsymbol
erscheint nur bei numerischen Messwerten. Es öffnet den vollständigen Graphen
mit Zeitraum, Granularität und Messwert-Hover in einem großen Dialog; Logdaten
werden erst beim Öffnen geladen. Beide Widgets aktualisieren ihre Geräteliste
alle 60 Sekunden; bei Fehlern werden vorhandene Werte als veraltet markiert.

### FHEM- und Systemstatus

![FHEM- und Systemstatus in der fhem-cms-Demo](images/handbuch/netzwerk-system.png)

Das Widget erstellt **niemals automatisch ein SYSMON-Device**. Wenn kein
zugängliches SYSMON-Device vorhanden ist, zeigt es statt leerer Kennzahlen
einen aufgeräumten Hinweis: Zuerst ein SYSMON-Device im FHEM-Backend anlegen
(oder ein vorhandenes Device für den FHEMWEB-Zugang freigeben), anschließend
die Widgetkonfiguration erneut öffnen und die Quelle bewusst auswählen.
Der Hinweis wird bei der regelmäßigen Quellenprüfung aktualisiert.

Die Startboxen kombinieren Kennzahlen und vorhandene 24h-Verläufe:

- **CPU:** Prozentwert aus `cpu_usage`, statt des langen CPU-Rohtexts.
- **RAM/Swap:** Belegt/Gesamt in MB, Prozentwert und schmaler Belegungsbalken.
  Ohne erkannte Gesamtkapazität wird kein Prozentwert oder Balken erfunden.
- **Dateisystem /:** Belegung aus `root_used_percent` mit Balken.
- **Netzwerk:** Empfang (`net_rx_kbs`) und Versand (`net_tx_kbs`) in KiB/s,
  mit zwei verschiedenfarbigen Linien in einem gemeinsamen Graphen.
  Diese Readings müssen vom Device in KiB/s geliefert werden;
  fehlende Werte erscheinen als „–“, nicht als Null.

Das Infofenster zeigt dieselben formatierten Kennzahlen und Speicherbalken
wie die Dashboardboxen in einem großzügigen Raster. Abweichende Rohtexte
bleiben unter **Originalwert anzeigen** aufklappbar. Die Netzwerkbox lässt sich wie
die übrigen Boxen in der Widgetkonfiguration ausblenden. Das Widget richtet
weder Netzwerk-Readings noch Logging selbst ein.

Unter **Reading-Zuordnung und Einheiten** sind bekannte Werte automatisch
vorbelegt. Pro Box können Bezeichnung, Wert-Reading und Einheit überschrieben
werden. **Automatische Erkennung verwenden** entfernt die manuelle Zuordnung.
Unveränderte Boxen bleiben automatisch anpassbar; explizite Zuordnungen bleiben
auch beim Wechsel der SYSMON-Quelle erhalten.

**Weitere Wertebox hinzufügen** ergänzt bis zu zwölf eigene Kennzahlen aus dem
gewählten SYSMON-Device, auch Textwerte. Optional lässt sich ein Gesamt-Reading
für Belegt/Gesamt und Fortschritt auswählen. Beide Readings müssen dieselbe
Einheit besitzen. **Weiteres Reading hinzufügen** ergänzt beliebig weitere
Kennzahlen und Verlaufskurven, beispielsweise Empfang/Versand oder mehrere
Temperaturen. Jede zusätzliche Reihe lässt sich einzeln entfernen.
Zwei unterschiedliche Einheiten nutzen getrennte Y-Achsen; mehr Einheiten
oder mehr als 20 Reihen werden übersichtlich auf Teilgraphen verteilt.
Das Häkchen direkt im Bereich jeder Box steuert deren Sichtbarkeit:
ausgeschaltet sind die Eingaben ausgeblendet, die Zuordnung bleibt erhalten.
Einheiten sind auswählbar, werden aber nicht automatisch umgerechnet.
Fehlende Readings bleiben sichtbar unbekannt; ein leeres Wert-Reading schaltet
die Zuordnung ab. Eigene Boxen lassen sich ausblenden oder entfernen.
Verlaufskurven erscheinen nur für numerische Readings, die im Logcache stehen.
Die Zuordnungen werden im Entwurf gespeichert und benötigen das entsprechend
aktualisierte FHEMCMS-Modul.

Das Widget **FHEM- und Systemstatus** zeigt den Stand einer FHEM-Abfrage sowie
ausgewählte Systemwerte. Im Widgetdialog lässt sich ein vorhandenes SYSMON-Device
als Quelle auswählen; für den lokalen Rechner muss dieses Device ausdrücklich
dessen Werte liefern. Ohne Auswahl oder ohne SYSMON bleiben die Systemwerte
„Nicht verfügbar“. Das Info-Symbol öffnet Details einschließlich der gefundenen
DbLog- und FileLog-Devices und ihrer verfügbaren Status-Readings.

Die Abfrage wird während der Anzeige alle 60 Sekunden aktualisiert. Reading-
Zeitpunkte werden angezeigt, sofern FHEM sie liefert; ein erfolgreicher Abruf
allein bestätigt nicht, dass die Readings aktuell oder Datenbank und Logs
fehlerfrei sind. Bei Abfragefehlern bleiben letzte Werte sichtbar und werden
als nicht aktuell gekennzeichnet. Dateisystembelegung steht im Detail, sofern
SYSMON `fs_root` oder `root` liefert. Die Größe der aktuellen FileLog-Dateien und des
FHEM-Logs wird im Hintergrund in Bytes ermittelt, ohne Dateiinhalte zu lesen.

Archive werden nicht summiert. Fehlende, unlesbare oder über Symlinks erreichbare
Dateien werden ausdrücklich gemeldet. Es gelten die FHEMWEB-Deviceberechtigungen;
maximal 100 Logquellen und 20 Sekunden Hintergrundlaufzeit sind zugelassen.
Datenbankgrößen werden nicht selbst ermittelt; vorhandene Readings `DbFileSize`,
`logfileSize` oder `LogFileSize` werden unverändert mit ihrem Readingnamen
angezeigt. Der Backend-Befehl lautet `get <CMS-Device> systemlogs`; nach einer
Modulaktualisierung muss das Backend neu geladen werden. Es werden keine Server im Netzwerk direkt abgefragt;
ein separat eingerichtetes SYSMON-Device kann als Quelle ausgewählt werden.

Die Werteboxen haben eine Mindestbreite von 320 sichtbaren CSS-Pixeln, soweit
Platz vorhanden ist, und umbrechen bei schmalerem Widget oder verkleinertem
Canvas. Die Graphen sind größer dargestellt. Im Widgetdialog zeigt
**Sichtbare Werteboxen** die erkannten Werte sowie fehlende Werte ausdrücklich
an. Über die Häkchen lassen sich einzelne Boxen ausblenden; ihre Werte bleiben
im Detaildialog zugänglich. Ohne individuelle Auswahl erscheinen wie bisher
alle Boxen. Die Auswahl wird im Entwurf gespeichert.

**Verlaufsgraphen:** Das Widget prüft alle 60 Sekunden über den vorhandenen
Logcache, welche numerischen Readings der gewählten Systemquelle sowie
numerischen DbLog-/FileLog-Statuswerte protokolliert sind. Über **ⓘ** werden
dazu Diagramme mit Zeitraumwahl angezeigt. Neue Cache-Einträge ergänzen die
Graphen, entfernte Einträge entfernen sie. Die bestehende Cache-Aktualisierung
gilt weiterhin; das Widget stößt keinen vollständigen Datenbankscan an.
Passende Systemgraphen stehen zusätzlich direkt in den jeweiligen Werteboxen:
rollierende letzte 24 Stunden, ohne Zeitraum-/Auflösungswahl, mit Aktualisierung
alle fünf Minuten. Die minütliche Werte-/Cacheprüfung lädt diese Graphen nicht
erneut. Zusätzliche ausführliche Diagramme werden nur im offenen Detaildialog
geladen.

Auch diese Diagramme lassen sich mit zwei Fingern oder mit gehaltener
Leertaste und linker Maustaste horizontal verschieben. Der Zeitraum bleibt
24 Stunden breit. Die Kurve nach rechts ziehen zeigt ältere Daten; nach links
ziehen führt zurück, höchstens bis jetzt. Beim Loslassen werden Daten für
das verschobene Fenster geladen. Dieses Fenster bleibt während der
Fünf-Minuten-Aktualisierung fest; Neuöffnen startet wieder bei den letzten
24 Stunden. Die gespeicherte Widgetkonfiguration bleibt unverändert.

Zusammengesetzte Texte wie `ram`, `loadavg` oder `stat_cpu_percent` werden nicht
als einzelne Zahl interpretiert. Dafür müssen passende numerische Readings
wie `ram_used`, `loadavg_1` oder `root_used_percent` vorhanden und protokolliert
sein. Fehlende Werte werden nicht als Null gezeichnet. Es werden keine
UserReadings oder Logging-Regeln automatisch angelegt. Die Anzeige ist auf
12 Devices und 24 Graphen begrenzt; Cache- und Abfragefehler bleiben sichtbar.

### Live-Eventmonitor

Im Bearbeitungsmodus öffnet **Ansicht → Eventmonitor** den Live-Monitor als
Popup über der aktuellen CMS-Seite. **In eigenem Fenster öffnen** öffnet den
Monitor separat und schließt anschließend das Popup. Das Popup lässt sich
außerdem mit **X** oder **Escape** schließen. Die CMS-Seite bleibt dabei geöffnet.
Auch das separate Fenster lässt sich mit **X** oder **Escape** schließen.
Verweigert der Browser das Schließen bei einem direkten Aufruf, erscheint ein
Hinweis zum manuellen Schließen des Tabs.
Popup und separates Fenster übernehmen beim Öffnen das aktuelle CMS-Theme
einschließlich Seitenhintergrund und Liquid-Glass-Einstellungen.
Beim Wechsel ins eigene Fenster beginnt der Ereignispuffer neu.
Der Monitor nutzt eine eigene FHEMWEB-Inform-WebSocket-Verbindung. Angezeigt
werden Zeit, Device, Reading und Wert. Der Textfilter durchsucht diese Angaben,
**Anzeige pausieren** friert die Liste ein, während neue Ereignisse weiter
gepuffert werden. Neue Ereignisse stehen oben; beim Blättern in älteren
Einträgen bleibt die Leseposition erhalten. **Puffer leeren** entfernt die
aktuell gespeicherten Einträge. Auf schmalen Bildschirmen lässt sich die Tabelle
auch waagerecht verschieben.

Der Puffer enthält höchstens 1.000 Ereignisse. Bei weiteren Ereignissen werden
die ältesten Einträge verworfen. Ohne WebSocket zeigt der Monitor den
Verbindungsstatus an, kann aber keine Ereignisse empfangen oder per Polling
nachliefern. Es werden keine FHEM-Befehle gesendet; Sichtbarkeit und Zugriff
richten sich nach der bestehenden FHEMWEB-Sitzung und deren Berechtigungen.

### Gemeinsame Darstellung und Vorschau

Die Größe und Skalierung für alle Raster- und Freeform-Seiten stellst du unter
**Seiteneinstellungen** auf der Startseite ein. Auch die Position und Größe
der Navigation bearbeitest du dort direkt an der Navigation. Andere Seiten
übernehmen diese Einstellungen; ihr Widget-Layout bleibt Raster oder Freeform.
Für Freeform stehen Fangraster von 1, 5, 10 und 20 Pixeln zur Auswahl.
Das experimentelle Freeform-Layout des Einrichtungsassistenten verwendet
20 Pixel. Ältere CMS-Versionen können diese Einstellung nicht lesen; vor einem
Downgrade eine passende Sicherung der Konfiguration wiederherstellen.
Im Einrichtungsassistenten kann für neue Freeform-Seiten „Komfortabel und
luftig“ oder „Kompakt“ gewählt werden. Kompakt verkleinert dafür geeignete
Schalter-, Wert- und Thermostatkacheln; Tabellen und andere komplexe Kacheln
behalten ihren Platzbedarf. Die geführte Vorschau zeigt die gewählte Größe.
Sind bereits Freeform-Seiten oder ein gemeinsames Seitenformat vorhanden,
übernehmen neue Seiten dieses Format und das Farbschema; die bestehende
Startseite bleibt erhalten. Wenn
die ausgewählten Widgets nicht in dieses Format passen, müssen weniger Widgets
ausgewählt werden. Bestehende Seiten werden dafür nicht umskaliert.
Unter **Seiteneinstellungen → Navigationsstil** stehen Klassisch, Register,
Unterstrichen und Kacheln zur Auswahl. Die Auswahl gilt für alle Seiten und
ist sofort in der Vorschau sichtbar. **Speichern** übernimmt sie in den Entwurf;
erst das Veröffentlichen aktiviert sie live. Bestehende Seiten behalten ohne
Änderung den klassischen Stil.
- **Ansicht:** Vorschau, Raster anzeigen und Widgets automatisch anordnen.
  Die Rasteranzeige wird dauerhaft pro CMS in diesem Browser gespeichert,
  unabhängig vom Entwurf. Auf anderen Browsern oder Geräten gilt deren eigene Wahl.
  **Vorschau** blendet das Raster immer aus; beim Zurückkehren zur Bearbeitung
  gilt wieder die gespeicherte Rasteranzeige.

### Widgets in Containern anordnen

![Ausgewähltes Widget in einer Container-Testanordnung](images/container/direkt-bearbeiten.png)

Füge über **Einfügen → Container hinzufügen** einen Container hinzu.
Im Bearbeitungsmodus wählt der kleine Stift oben rechts den Container aus und
blendet seine Aktionsleiste ein, auch wenn Widgets seine Fläche belegen.
Ein erneuter Klick auf den sichtbaren Eckstift hebt die Auswahl wieder auf.
Der Stift **✎** in dieser Leiste öffnet die Containereinstellungen.
Bei sehr schmalen ausgewählten Containern verschwindet der Eckstift, damit
die Ziehpunkte erreichbar bleiben; die Aktionsleiste bleibt verfügbar.
Ist ein Container ausgewählt, legen die drei Aktionen unter **Einfügen**
neue Container, Widgets und Geräte-Widgets in seinem Inhaltsbereich an;
ansonsten auf der Seite. Sind bereits Inhalte vorhanden, erscheint das neue
Widget darunter. Hierfür müssen die vorhandenen Inhalte sichtbar und die
Desktopansicht aktiv sein.
Wähle ein Widget und ziehe seinen zusätzlichen Griff **↕** auf eine der
eingeblendeten Einfügestellen im Kopf-, Inhalts- oder Fußbereich des
Containers. Derselbe Griff verschiebt ein Kind innerhalb des Containers, in
einen anderen Container oder zurück auf eine freie Stelle der Seite. Bei
langen Inhalten am Rand des Containers verweilen, damit dieser scrollt.
Dies funktioniert auch an der Bildschirmkante, wenn der Containerrand
außerhalb des sichtbaren Bereichs liegt. Beim Herausziehen rücken sichtbare
Kinder unterhalb in den betroffenen Spalten nach oben; verborgene, bereits
frei positionierte Kinder ebenfalls. Sind verborgene Kinder noch automatisch
angeordnet, müssen sie vor dem Herausziehen sichtbar gemacht werden.
Alternativ lässt sich ein ausgewähltes Widget auf seiner Grifffläche direkt
über den Containerrand ziehen: auf die Seitenfläche, in einen anderen oder
in einen leeren Container. Ebenso lässt sich ein Seitenwidget in einen
Container ziehen. Das Ziel wird während des Ziehens markiert; vorhandene
Kinder weichen bei Bedarf aus. Auf Rasterseiten wird der Griff bei
Touchbedienung zunächst kurz gehalten.
Beim Herausziehen auf eine Rasterseite bestimmen die sichtbaren Abmessungen
des Kindes seine neue Rastergröße. Die ursprüngliche Rastergröße von vor dem
Einfügen in den Container wird dafür nicht übernommen. Belegte Rasterflächen
bleiben gesperrt.
Für die Reihenfolge kann ein Kind auch direkt auf ein anderes Kind gezogen
werden: Links bzw. rechts von dessen Mitte wird es davor bzw. dahinter
eingefügt; bei voller Breite gilt stattdessen oben bzw. unten.

Kopf-, Inhalts- und Fußbereich sind derzeit gleich gestaltete Gruppen, die
in dieser Reihenfolge untereinander erscheinen. Leere Bereiche werden
ausgeblendet; Kopf und Fuß sind nicht an den Containerrändern fixiert.
Wenn nur ein Bereich belegt ist, kann der Wechsel deshalb ohne sichtbare
Positionsänderung bleiben. Für eine einfache Bildergruppe genügt ein Bereich.

Alternativ den Griff **↕** antippen oder mit der Tastatur aktivieren: Im
Dialog lassen sich Ziel und Reihenfolge wählen; für die Seitenfläche werden
Koordinaten eingegeben. Der ganze Unterbaum eines Containers bleibt erhalten.
Auf freien Seiten sind Überlappungen wie beim normalen Verschieben möglich;
belegte Rasterpositionen und ungültige Koordinaten werden abgelehnt.
Die Gruppenzuordnung bleibt erhalten. Eine Mehrfachauswahl auf der Seitenfläche
kann nicht als einzelnes Widget in einen Container gezogen werden; dazu zuerst
die Auswahl oder Gruppe aufheben. Auf Grundrissseiten ist diese Verschiebung
noch nicht verfügbar.

Kinder derselben Inhaltsfläche lassen sich mit Strg-/Cmd-/Alt-Klick gemeinsam
auswählen und verschieben. Dafür gibt es auch den Schalter **Mehrfachauswahl**.
Eine solche Auswahl kann nicht teilweise über die
Containergrenze verschoben werden; dazu zuerst die Auswahl aufheben.

Um die Größe direkt zu ändern, das Kind im Container auswählen und einen
der Ziehpunkte am blauen Rahmen mit Maus oder Finger ziehen. Die Breite rastet
in zwölf Spalten ein, die Höhe wird in Pixeln eingestellt. Beim Ziehen am
oberen oder linken Rand bleibt die gegenüberliegende Kante stehen; dafür wird
das Kind gegebenenfalls frei positioniert. Mit Escape lässt sich ein
Ziehvorgang abbrechen. Über Tastatur öffnen die Ziehpunkte die Einstellungen.
Mit **↔** öffnen Sie direkt einen Größen-Dialog für das ausgewählte Kind.
Die Aktionsleiste bleibt auch bei schmalen Kindern vollständig sichtbar und
kann über den Containerrand hinausragen. Bei schmalem Bildschirm werden ihre
Aktionen umgebrochen. Mit der Tabulatortaste sind sie erreichbar.
Zwei Kinder mit je sechs Spalten stehen nebeneinander, sofern sie in derselben
Inhaltsfläche aufeinander folgen. Ohne diese Einstellung nimmt ein Kind die
volle Breite und seine automatische Höhe ein. Im Smartphone-Hochformat
stehen Kinder untereinander und verwenden ihre automatische Höhe.
Diagramme und Graphen erhalten ohne eingestellte Größe eine Standardhöhe von
mindestens 320 CSS-Pixeln, Textbausteine mindestens 240 CSS-Pixel. Eine größere
ursprüngliche Freeform-Höhe wird bis zu 2000 Pixeln übernommen. Die Containerfläche nutzt die
gesamte Höhe des äußeren Widgets; längere Inhalte können gescrollt werden.
Die direkte Größenänderung ist dort nicht verfügbar; sie kann in einer
breiteren Ansicht vorgenommen werden.
Standardmäßig ergeben sich Positionen aus Reihenfolge und Breite. Für eine
freie Position das Widget im Container auswählen und auf seiner Fläche mit
Maus oder Finger ziehen. Alternativ den blauen Rahmen zwischen den
Ziehpunkten ziehen. Andere Widgets derselben Inhaltsfläche weichen bei
Überlappung zum nächstgelegenen freien Platz nach oben oder unten aus.
Ist kein zulässiger Platz verfügbar, wird die Bewegung nicht gespeichert.
Bedienelemente außerhalb der Grifffläche bleiben
bedienbar.
Durch Tastaturaktivierung des oberen Rahmens lassen sich X und Y in
Pixeln eingeben; **Automatisch anordnen** stellt das Flusslayout wieder her.
Die Koordinaten beziehen sich auf die gewählte Inhaltsfläche. Ihre Reihenfolge bestimmt die Darstellung
im Smartphone-Hochformat und die Leserichtung. Ein separater Ebenenregler
ist nicht verfügbar. Bei schmaleren Flächen wird die Darstellung am Rand
begrenzt; gespeicherte Koordinaten bleiben erhalten. Freies Positionieren
ist im Smartphone-Hochformat nicht per Ziehen verfügbar. Ein Kind, das die
volle Breite seiner Inhaltsfläche belegt, kann erst nach einer Verkleinerung
horizontal verschoben werden.
Beim Wechsel der Inhaltsfläche über **↕** entfällt die bisherige freie
Position. Direktes Ziehen legt eine neue Position in der Zielfläche fest.
Beim Ziehen eines Containers werden seine eigenen Inhaltsflächen und die
seiner Untercontainer nicht als Ziele angeboten: Ein Container kann nicht
in sich selbst verschoben werden.
Die Änderungen werden im Entwurf gespeichert und erst durch **Veröffentlichen**
live.

Mit **⧉** lässt sich auch ein Containerkind oder ein ganzer Container
duplizieren. Bei einem Container werden alle enthaltenen Unterwidgets mit
ihren Einstellungen mitkopiert. Die Kopie erhält eigene Widget-IDs; die
ursprünglichen Widgets bleiben unverändert. Ein Kind erscheint direkt nach
dem Original im selben Bereich; ein frei positioniertes Kind wird leicht
versetzt. Auf Freeform-Seiten wird eine Containerkopie
wie andere Widgetkopien leicht versetzt und kann das Original überlappen.

Ein Container oder ein ausgewähltes Containerkind lässt sich mit **⇄** samt
allen eigenen Unterwidgets auf eine andere Seite verschieben. Das verschobene
Widget erscheint dort zunächst auf der Seitenfläche, nicht in einem Container.
Seine bisherige Größenangabe für die Inhaltsfläche entfällt; anschließend
kann es dort neu positioniert oder einem Container zugeordnet werden.
Beide Seiten müssen dasselbe Layout verwenden;
bei Freeform zusätzlich dieselben Canvas-Abmessungen. Grundrissseiten sind
ausgeschlossen, Widgetgruppen im Container müssen vorher aufgelöst werden.
Doppelte Widget-IDs auf verschiedenen Seiten müssen vor dem Transfer
ebenfalls behoben werden.
Auf Rasterseiten wird das Widget unterhalb der vorhandenen Widgets
eingefügt. Bei Freeform wird die zuletzt gespeicherte Seitenposition verwendet;
insbesondere bei zuvor verschachtelten Widgets kann sie andere Widgets
überdecken und muss gegebenenfalls angepasst werden. Die Aktion ändert nur
den Entwurf.

### Graph: mehrere historische Datenreihen

Unter **Einfügen → Widget hinzufügen → Graph** können bis zu 20 Device- und
Reading-Kombinationen ausgewählt werden. Die Geräteauswahl zeigt nur Devices,
für die in der gewählten Quelle geloggte Readings nachgewiesen wurden.
Ausstehende Logprüfungen und Fehler werden unter der Liste angezeigt.
Auch die Reading-Auswahl enthält ausschließlich geloggte Readings.
Bei FileLog werden bis zu zehn Jahre durchsucht; wird das
Zeilenlimit erreicht, meldet der Dialog eine möglicherweise unvollständige Liste.
Je Reihe sind Quelle (automatisch, DbLog oder FileLog), Legendentext und Farbe
wählbar. Automatisch bevorzugt DbLog und verwendet bei fehlenden Werten ein
passendes FileLog, sofern keine andere CMS-Quellenpräferenz gesetzt ist.

Zur Auswahl stehen Linien, gestapelte Flächen und eine Torte. Gestapelte Reihen
führen den letzten Messwert bis zur nächsten Messung fort; vor dem ersten Wert
bleibt die Reihe leer. Optional verbindet **Messpunkte linear verbinden** die
Stapelwerte mit geraden Linien; Zwischenwerte werden interpoliert, nicht
gemessen oder mathematisch geglättet. Nach dem letzten Messwert bleibt der
letzte Wert erhalten. Die Einstellung benötigt ein entsprechend aktuelles
FHEMCMS-Backend. Für die Torte wählen Sie den letzten Rohwert, Durchschnitt,
Minimum oder Maximum aller gelesenen Rohwerte im Zeitraum. Die Auswahl ist
auch direkt am Tortenwidget möglich, ohne die Konfiguration zu ändern.
Minimum und Maximum erfordern das aktuelle Backend. Sind alle Werte null oder
negativ, erscheint ein leerer Kreis; bei gemischten positiven und negativen
Werten oder gekürzten Daten erscheint eine Fehlermeldung.
Bei Torten ist **Bezeichner und Wert im Tortenstück einblenden** standardmäßig
aktiviert. Die zweizeilige Beschriftung verwendet den konfigurierten Reihenbezeichner und das
Werteformat der Reihe und passt sich dem Segment an. Bei sehr kleinen
Segmenten wird die Schrift entsprechend klein; Legende und Werte-Popup bleiben
verfügbar. Die Beschriftung lässt sich im Konfigurationsdialog ausschalten.
Alle Graph-Typen laden ihre Daten automatisch alle fünf Minuten nach.
Relative Zeiträume wie „24 Stunden“ wandern dabei mit; eigene Von-/Bis-Bereiche
bleiben fest und werden erneut abgefragt. Es sind keine sekundengenauen
Liveupdates.
Linien- und Stapelgraphen sowie das Diagramm-Widget lassen sich mit zwei
Fingern oder Leertaste plus linker Maustaste horizontal verschieben:
nach rechts ziehen für ältere Daten, nach links bis höchstens jetzt.
Die Fensterbreite bleibt unverändert; nach dem Loslassen wird der gewählte
Zeitbereich nachgeladen, während die Kurve an ihrer gezogenen Position bleibt.
Auch Größenänderungen während des Ladens zeichnen nicht den alten,
unverschobenen Verlauf neu.
Auch aus einem leeren historischen Fenster kann
zurückgeschoben werden. Ein Finger bleibt für Werteanzeige und
Zeitraumauswahl beim Graph-Widget verfügbar.
Pro Datenreihe ist eine optionale Einheit (z. B. W oder °C) frei eintragbar
oder aus Vorschlägen wählbar. Sie erscheint an Messwerten und in der Legende;
es erfolgt keine Umrechnung. Vergleichen Sie in einer Torte nur fachlich
vergleichbare Größen mit gleichen Einheiten.
Unter jedem Graphen steht **Letzte Aktualisierung: tt.mm.jjjj - hh:mm:ss**.
Dies ist der Zeitpunkt des letzten erfolgreichen Datenabrufs (Europe/Berlin),
nicht der Zeitpunkt des letzten Messwerts. Bei einem Fehler bleibt die letzte
erfolgreiche Aktualisierung stehen, zusätzlich erscheint die Fehlermeldung.
Der Zeitraum ist auch bei Torten sinnvoll: „Letzter Wert“ vergleicht den
jeweils letzten Messwert innerhalb der Auswahl, „Durchschnitt“ die Mittelwerte
über diesen Bereich. Messreihen können unterschiedliche letzte Messzeitpunkte
haben. Eine Summe wird nicht berechnet; für Energie aus Leistung wäre eine
zeitgewichtete Integration erforderlich, für Zählerstände eine Differenz.
Die Vorschau im Konfigurationsdialog zeigt den gewählten Typ und verwendet
echte Verlaufsdaten, ohne einen Entwurf zu speichern. Klick auf einen
Legendeneintrag blendet die Reihe ein oder aus. Zeitraum und Granularität sind
im Dialog wählbar; live kann der Zeitraum auch ohne Widgettitel gewechselt werden. Bei fehlenden
Daten oder nicht verfügbarer Quelle erscheint eine Meldung.
Neben festen Zeiträumen kann ein eigener Zeitraum von bis zu zehn Jahren
gewählt oder durch Ziehen im Diagramm markiert werden. Auch die Auflösung und
das Raster lassen sich in der Ansicht ändern. Wochen, Monate und Jahre werden
als Kalenderzeiträume ausgewertet. Für jede Reihe eines Liniendiagramms sind Achsseite, Linientyp,
Linienstärke und eine Flächenfüllung konfigurierbar; die Y-Achsen links und
rechts besitzen getrennte automatische Wertebereiche. Nach Aktivierung per
Klick zeigt das Diagramm beim Bewegen der Maus die nächstgelegenen Messwerte.
Auf Touchgeräten zeigt die Berührung die Detailwerte; bei Torten erscheint
der Wert des berührten Segments. Loslassen blendet die Werte aus.
Ein horizontales Ziehen im Linien-
oder Stapeldiagramm wählt weiterhin einen Zeitraum; vertikales Wischen scrollt.
Dies gilt auch für die Vorschau, die keine Bereichsauswahl anbietet.
Ab 1.41.0-dev lässt sich die Ansicht im Linien- und Stapeldiagramm zeitlich
verschieben: auf Touchgeräten mit zwei Fingern, am Desktop mit gehaltener
Leertaste und gedrückter Maustaste (der Mauszeiger wird dabei zur Hand). Nach
rechts ziehen zeigt ältere Daten, nach links geht es bis zum aktuellen Zeitpunkt; in die
Zukunft lässt sich nicht verschieben. Beim Loslassen wird der verschobene
Zeitraum als eigener Zeitraum geladen. Während Daten aus FileLog oder DbLog
geladen werden, dreht mittig auf dem Diagramm ein Ladesymbol.
Werte-Popups in Graphen und Diagrammen (auch den System-Mini-Charts) werden
am Desktop mit einem einfachen Klick aktiviert. Danach folgt die Werteanzeige
der Maus; ein weiterer Klick schaltet sie aus. Auch **Escape** beendet eine
aktive Werteanzeige; erst ein weiteres
Escape kann den umgebenden Detaildialog schließen. Reines Darüberfahren zeigt
kein Popup. Auf Touch-Geräten erscheinen Werte während der Berührung und
verschwinden beim Loslassen oder Abbruch. Ein zweiter Finger schaltet die
Werteanzeige aus und beginnt das Verschieben; horizontales Einfinger-Ziehen
behält beim Graph-Widget die Zeitraumauswahl.
Das Werte-Popup steht in der linken Diagrammhälfte rechts der
Markierungslinie, ab der Mitte links davon.
Im Graph-Popup steht das Datum mit Jahr und Uhrzeit einmal oben; maßgeblich ist
der neueste der angezeigten Messzeitpunkte.
Das Graph-Popup zeigt zusätzlich Summen dieser angezeigten Rohwerte, getrennt
nach Achse und Einheit und mit dem Zeichen ∑. Die größte Nachkommazahl der
angezeigten Reihen einer Gruppe bestimmt die Darstellung der Summe;
ausgeblendete und leere Reihen zählen nicht mit.
Reihen ohne Einheit werden gemeinsam aufgeführt; ihre
fachliche Vergleichbarkeit muss selbst geprüft werden. Messzeitpunkte können
voneinander abweichen; es wird weder zeitlich integriert noch umgerechnet.
Zeitraum und Auflösung stehen auch ohne Titel rechts oben. Bis einschließlich
24 Stunden zeigt die X-Achse Uhrzeiten und das Mouseover Datum und Uhrzeit.
Bis einschließlich sieben Tagen zeigen beide Datum und Uhrzeit, bei längeren
Zeiträumen das Datum und bei einem Jahreswechsel zusätzlich das Jahr (Zeitzone
Europe/Berlin). Die Y-Achsentitel stehen senkrecht neben den Achsen; die
Schriftunterseite zeigt jeweils zur Achse.
Pro Datenreihe ist unter **Format** die Anzeige wählbar: Runden auf null bis
sechs Nachkommastellen (`round(0)` bis `round(6)`), Abschneiden (`int`) oder
unverändert. Jede Y-Achse verwendet das Format ihrer ersten sichtbaren
Datenreihe; beim Ausblenden wechselt es gegebenenfalls. Ohne Format bleibt
die automatische Achsenbeschriftung erhalten. Berechnungen und Kurven bleiben
unverändert.

### Gerät zuerst hinzufügen (ab 1.11.0)

**Einfügen → Gerät hinzufügen** öffnet die gemeinsame Gerätesuche nach Name,
Alias, Typ und Raum. Nach der Auswahl erscheinen nur Widgettypen, für die das
Gerät passende Readings oder Set-Angebote besitzt. Ein reines Thermometer
erhält beispielsweise keinen Thermostat- oder Schieberegler-Vorschlag.
Wartungsbefehle wie Batteriewechsel, Aufwecken oder Werksreset begründen
keinen Tastervorschlag. Schalter benötigen angebotene An-/Aus-Befehle und
einen passenden `on`-/`off`-Status; Slider und Auswahllisten zusätzlich
ein zuordenbares Statusreading. Die automatische Auswahl ist bewusst
zurückhaltend; mit **Alle Widget-Typen anzeigen** lässt sich der Filter für
die manuelle Konfiguration abschalten und anschließend wieder einschalten.
Beim Thermostat wird das ausgewählte Gerät übernommen. Ist- und Soll-Reading
sowie bei Bedarf ein abweichender Set-Befehl lassen sich im Dialog zuordnen.
**Standard** verwendet die erkannten Quellen. Unter **Erweitert** können Sie
für Temperatur, Luftfeuchtigkeit, bis zu 20 Ventile, Betriebsart und Batterie
jeweils ein anderes Device und Reading wählen. Solltemperatur und Betriebsart
können über getrennte Set-Devices und Befehle gesteuert werden. Ohne passenden
angebotenen Befehl bleibt die jeweilige Steuerung gesperrt.
Für ein frei angebotenes Sollwert-Set ohne Zahlenbereich können Sie Minimum,
Maximum und Schrittweite ausdrücklich eintragen. Nennt das Device bereits
zulässige Werte oder einen Bereich, verwendet der Regler dessen Angebot.
Beim Wechsel zu Standard gelten die erkannten Quellen; bis zum Speichern können
Sie zu Ihren erweiterten Eingaben zurückkehren. Über **Ventil hinzufügen**
ergänzen Sie weitere Ventile und ändern deren Reihenfolge mit den Pfeilen.
Ihre Beschriftung ist optional; ohne eigene
Beschriftung erscheint der Alias des Quell-Devices, sonst dessen Name. Das X
entfernt die Ventilzeile beziehungsweise die optionale Readingzuordnung aus
dem Widget, aber nicht das Device oder Reading aus FHEM.
Ein noch nicht vorhandenes Reading eines sichtbaren Devices kann mit Warnung
eingetragen werden; sein Wert bleibt bis zum Eintreffen unbekannt.
Die Vorschau im Dialog ist inaktiv und sendet keine Gerätebefehle. Vorschau,
Hilfe und [ausführliche Thermostatdokumentation](https://github.com/stapetz/fhem-cms/wiki/Thermostat-und-Steuerung#thermostat)
stehen im Dialog rechts beziehungsweise auf schmalen Ansichten darunter.
Die Suchdialoge bieten kombinierbare Gerätefilter; für Sollwert- und
Betriebsartsteuerung werden Device und Set-Befehl gemeinsam ausgewählt.
Die Vorschau wächst bei zusätzlichen Ventilreihen mit. Die Luftfeuchtigkeit
steht unter der Isttemperatur.
Bei einem Thermostatkanal stehen außerdem Batterie-Readings des zugehörigen
Hauptgeräts oder eindeutig zugeordneter weiterer Kanäle zur Auswahl. Bereits
vorhandene Widgets ohne Batterieanzeige im Dialog öffnen und die gewünschte
Batterieauswahl übernehmen. Mehrdeutige Quellen werden nicht automatisch
zugeordnet; die Temperatursteuerung bleibt beim gewählten Kanal.
Ein einzelnes eindeutiges DOIF-Temperaturreading kann vorgeschlagen werden;
bei mehreren muss die passende Quelle manuell gewählt werden. Bietet das Gerät
eine diskrete Sollwertliste an, lässt der Regler nur diese Werte zu.
Nicht unterstützte Wertelisten oder Bereiche werden als Fehler angezeigt,
statt einen geratenen Wert zu senden.
Thermostatkanäle werden berücksichtigt. **Textbaustein** und **Freies HTML**
stehen immer bereit; **Diagramm** nur bei einem nachgewiesenen geloggten
numerischen Reading. Fehler dieser Prüfung werden angezeigt und verhindern
die übrigen Vorschläge nicht; über **Gerät ändern** lässt sich erneut prüfen.

Die **Lichtsteuerung** unterstützt auch einfache Schalter wie einen Shelly 1
mit den angebotenen Befehlen `on` und `off`; zusätzliche Lichtregler erscheinen
nur bei passenden Zuordnungen. Bei unbekanntem oder veraltetem Status und bei
fehlendem aktuellem Set-Angebot ist das Schalten gesperrt. Ist die Kachel für
ihren Inhalt zu klein, bleibt dieser durch Scrollen erreichbar.

In der Lichtsteuerung können Sie im Konfigurationsdialog eigene Presets verwalten.
**Aktuellen Zustand als Preset speichern** übernimmt Ein-/Aus-Zustand sowie Helligkeit,
RGB-Farbe und Farbtemperatur aus dem aktuellen Gerätestand. Presets lassen sich
benennen, nach oben oder unten sortieren und löschen. Ein Preset wird mit einem
Tap angewendet; das gespeicherte Ein-/Aus-Zustands- und Lichtangebot wird dabei
explizit geprüft. Nach einer manuellen Slider- oder Farbeingabe erlischt die
aktive Preset-Markierung. Vorschauen senden keine Befehle.

Die Widgetwahl öffnet den gewohnten Konfigurationsdialog mit vorbelegtem Gerät,
passenden Readings und gegebenenfalls Befehlen. Diese Angaben bleiben änderbar.
Erst **Speichern** übernimmt das Widget in den Entwurf, nicht in die Live-Seite.
**Abbrechen** im Widgetdialog kehrt zur Vorschlagsliste zurück; die Geräteauswahl
oder den gesamten Vorgang abzubrechen speichert und schaltet nichts.
**Einfügen → Widget hinzufügen** bleibt als geräteunabhängiger Weg erhalten.

### Einheitliche Widget-Konfigurationsdialoge (ab 1.11.0)

Widget-Konfigurationsdialoge sind auf dem Desktop bis **1100 Pixel** breit.
Alle Widgettypen nutzen dieselbe Größenregel; auf kleinen Bildschirmen passt
sich die Breite an. Die Höhe folgt dem Inhalt, längere Formulare bleiben
innerhalb des Bildschirms scrollbar. Verschachtelte Geräte-/Medienauswahlen
behalten ihre auf die jeweilige Aufgabe abgestimmten Größen.
In Tabellen stehen Einheit und Vorschläge in einer eigenen Zeile über die
volle Breite unter Device, Bezeichner und Reading – auch im Ein-Device-Modus.

Die kleine **Vorschau** im Konfigurationsdialog zeigt das Widget mit den
aktuellen, noch nicht gespeicherten Eingaben. Sie ist nicht bedienbar und
sendet keine Gerätebefehle. Bei unvollständigen oder ungültigen Eingaben
erklärt ein Hinweis, welche Angabe fehlt; die letzte gültige Vorschau bleibt
sichtbar. Gerätedaten können fehlen oder älter als die Live-Seite sein.
**Abbrechen** verwirft die Eingaben, **Speichern** übernimmt sie in den Entwurf.

### Eindeutige Widget-IDs (ab 1.11.0)

Widgets im Schema-5-CMS besitzen seitenübergreifend eindeutige IDs. Auch
Widget-/Seitenkopien und Vorlagen erhalten eigene IDs. Bereits vorhandene
Duplikate werden beim nächsten Speichern eines Entwurfs oder Veröffentlichen
eindeutig gemacht; Inhalte, Raster und Seitenlinks bleiben erhalten.
Das bloße Laden verändert keine gespeicherten Dateien. Widgets mit bisherigen
ID-Kollisionen können zwischen Seiten verschoben werden, ohne ein anderes
Widget zu überschreiben. Die Live-Seite bleibt bis zur Veröffentlichung erhalten.

### Automatische Tabellenbezeichner (ab 1.11.0)

Ohne eigenen Bezeichner zeigt eine Tabelle mit Werten aus einem einzigen Device
jeweils den **Readingnamen**. Bei mehreren tatsächlichen Quellen erscheint
**Gerätename: Readingname**; der Alias wird dafür nicht verwendet.
Entscheidend sind die ausgewählten Quellen, nicht der Ein-/Mehr-Device-Modus.
Der Konfigurationsdialog zeigt den aktuellen Standard als Platzhalter im
leeren Bezeichnerfeld. Quellen oder Readings ändern, hinzufügen und entfernen
aktualisiert diese Vorgabe automatisch. Eigene Bezeichner bleiben erhalten;
ein geleertes Bezeichnerfeld verwendet wieder die automatische Beschriftung.
Auch nach Speichern und Neuladen bleibt diese Unterscheidung erhalten.
Beim Auswählen eines Devices werden dessen Readings frisch aus FHEM geladen.
Die Readingauswahl wird neu vorbelegt, auch wenn zuvor manuell ein anderes
Reading gewählt war. Das gilt für das gemeinsame Device und einzelne Zeilen
im Mehr-Device-Modus. Eigene Bezeichner bleiben unverändert.

### Diagramme ohne Logdaten (nur dev, noch nicht in 1.11.0)

Findet die Logprüfung für ein Device keine geloggten Readings, erscheint
**Keine Daten zum Device vorhanden**. Der Diagrammdialog bietet dann keine
alte Readingauswahl an; im Weg **Gerät hinzufügen** erklärt dieselbe Meldung,
warum kein Diagramm vorgeschlagen wird. Laufende Prüfungen leeren die Auswahl,
damit keine veraltete Quelle gespeichert wird. Fehler beim Zugriff auf DbLog
oder FileLog werden getrennt angezeigt und nicht als „keine Daten“ ausgegeben.
Bei vorhandener Protokollierung, aber einem leeren gewählten Zeitraum, lautet
die Diagramm-Rückmeldung weiterhin **Keine Werte im gewählten Zeitraum**.

### Wert auswählen (ab 1.11.0)

**Einfügen → Widget hinzufügen → Wert auswählen** zeigt diskrete FHEM-Set-Listen
wie `mode:auto,eco,boost` als Dropdown oder kompakte Buttons. Auch **Gerät hinzufügen**
bietet diesen Typ bei passenden Set-Angeboten an. Gerät, Befehl und optionales
Statusreading werden im gewohnten Dialog gewählt. Eigene Anzeigenamen können
technische Werte lesbar machen, etwa `eco` als „Sparbetrieb“; gesendet wird der
unveränderte technische Wert.

Slider-, Freitext- und andere FHEM-Eingabetypen sind keine diskreten Wertelisten.
Das Widget sendet nur in der normalen Ansicht und nur Befehle/Werte aus dem
aktuellen Geräteangebot. Laufende Anforderungen sperren die Bedienelemente;
Fehler bleiben sichtbar. Im Editor wird nicht geschaltet.

### Freeform: Mehrfachauswahl und Gruppen (dev, ab 1.45.0-dev)

Im Bearbeitungsmodus auf freien Pixel-Seiten kannst du mehrere Widgets mit
**Cmd-Klick** am Mac bzw. **Strg-Klick** unter Windows auswählen. **Alt-Klick**
ist ebenfalls möglich. Ein weiterer Auswahlklick entfernt das Widget bzw.
seine ganze Gruppe aus der Auswahl. Für Touch-Geräte gibt es über dem Canvas
den Schalter **Mehrfachauswahl**; danach Widgets antippen. Bei aktiver
Mehrfachauswahl oder mehreren ausgewählten Widgets heißt derselbe Menüpunkt
**Auswahl aufheben**. Anklicken löscht die Auswahl und beendet den Modus.
Die Gruppierungsfunktionen und der Auswahlzähler stehen in einer eigenen,
leicht farblich abgesetzten Menübox neben der normalen Bearbeitungsmenüleiste.
Auf schmalen Bildschirmen bricht die Box in die nächste Zeile um.
Bei mehreren ausgewählten Widgets sind alle Mitglieder farbig umrandet.
Nur die ausgewählten Widgets selbst erhalten einen Rahmen, keinen gemeinsamen
Außenrahmen. Mehrfachauswahlen sind gestrichelt, gespeicherte Gruppen
durchgezogen umrandet. Beim Anklicken eines Gruppenmitglieds
werden alle Mitglieder markiert, auch Floorplan-Pins. Die Markierungen bleiben
beim Verschieben sichtbar und verschwinden beim Aufheben der Auswahl.

Ziehe ein ausgewähltes Widget an seiner Verschiebefläche: Die gesamte Auswahl
bewegt sich mit unveränderten Abständen und Größen. Pfeiltasten verschieben
die Auswahl um einen Canvas-Pixel, mit Shift um zehn. Alt während des Ziehens
deaktiviert wie bisher Raster und Hilfslinien. Die gesamte Auswahl bleibt
innerhalb des Canvas. Escape bzw. ein abgebrochener Pointer verwirft die Geste;
**Escape ohne aktive Geste hebt die Auswahl auf.** Diese Tastaturhinweise
stehen nur hier in der Dokumentation, nicht als zusätzlicher Text in der Menübox.

**Gruppieren** speichert die gemeinsame Zuordnung als Entwurf. Ein Klick auf
ein Mitglied wählt künftig die ganze Gruppe. Der Menüpunkt wechselt dann von
**Gruppieren** zu **Gruppe aufheben**; dieser entfernt
die Zuordnung, nicht die Widgets. **Auf andere Seite** überträgt die gesamte
Auswahl mit Inhalt und Gruppen auf eine andere Freeform-Seite. Bei kleineren
Canvas-Maßen wird sie gemeinsam an den Rand geschoben, nicht einzeln skaliert.
Passt die Gruppe nicht hinein, erscheint eine Fehlermeldung und es wird nichts
gespeichert. Raster- und Pin-Seiten sind für diesen Gruppentransfer keine Ziele.

**Floorplan-Seiten:** Mehrfachauswahl, Gruppierung und gemeinsames Verschieben
funktionieren auch mit Pins und gemischten Auswahlen aus Pins und normalen
Karten. Pins behalten ihre prozentuale Bildposition (auf zwei Nachkommastellen
gerundet); die Bewegung wird gemeinsam an den Bildrändern begrenzt, Karten
bleiben im Canvas. Auch Pfeiltasten, Shift und Escape funktionieren.
Der Seitentransfer einer Auswahl von Floorplan-Seiten ist weiterhin deaktiviert.

Die Navigation bleibt einzeln bedienbar. Gruppen haben keine gemeinsamen
Resize-Griffe; zum Ändern einer einzelnen Größe zunächst die Gruppe aufheben.
Einzelne Widget-Einstellungen bleiben zugänglich. Eine Widget-Kopie oder
Vorlagen-Einfügung wird nicht automatisch Mitglied der Quellgruppe.
Der Wechsel einer Seite ins Raster löst ihre Gruppen auf.
Alle Änderungen betreffen zunächst nur den Entwurf; Live bleibt bis zur
Veröffentlichung unverändert.

### Theme-Manager und Hintergrundbilder

Unter **Bearbeiten → Seiteneinstellungen**
stehen für das gesamte CMS-Device die Themes **Forest Green**, **Hell**,
**Liquid Glass**, **OLED Black** und **Catppuccin Mocha** zur Auswahl.
OLED Black verwendet ohne eigenes Bild einen schwarzen Hintergrund.
Das bisherige Theme **Dunkel** heißt **Forest Green**; bestehende Einstellungen
bleiben erhalten.
Unabhängig vom Theme kann für jede Seite über den Assetmanager ein eigenes Hintergrundbild
ausgewählt oder entfernt werden. Der Dialog zeigt den aktuellen Namen und Ordnerpfad
aus dem Assetmanager; fehlende Bilder oder Katalogfehler werden dort angezeigt.
Auf der Startseite aktiviert der Schalter
**Bild auf allen Seiten verwenden** das gemeinsame
Bild. Die individuellen Bilder der anderen Seiten bleiben gespeichert und
werden nach dem Ausschalten wieder verwendet. Wird die Seitenreihenfolge
geändert, liefert die neue erste Seite das gemeinsame Bild. Hat sie keines,
erscheint auf allen Seiten der Theme-Hintergrund. Die Einstellungen werden als Entwurf gespeichert und
erst beim Veröffentlichen auf der Homepage sichtbar. Verwendete Hintergrundbilder
sind im Assetmanager gegen Löschen geschützt.
**Seit 1.14.0:** Auf einzelnen Nicht-Startseiten erlaubt
**Hintergrundvererbung von der Startseite überschreiben** ein eigenes Bild
oder bewusst keinen Bildhintergrund. Beispielsweise kann ein Grundriss das
gemeinsame Standardbild ersetzen. Ausschalten der Ausnahme stellt die Vererbung
wieder her; das eigene Bild bleibt gespeichert.
Auf **Freeform-Seiten** lässt sich das wirksame Bild mit
**Hintergrund-Abdunklung** um 0–50 % abdunkeln. Der Regler wirkt nur auf
das Bild, nicht auf Widgets oder Navigation, und gilt individuell pro Seite,
auch wenn das Bild von der Startseite geerbt wird. Ohne Bild hat er keinen
sichtbaren Effekt. Die Vorschau folgt unmittelbar; erst **Speichern**
übernimmt die Änderung in den Entwurf, **Abbrechen** verwirft sie.
Bei Liquid Glass gelten die Regler **Liquid-Effekt** (Unschärfe und Glanz) und **Transparenz**
für alle Seiten und Widget-Karten im Raster und im freien Layout. Pins behalten
ihre eigene Darstellung. Die Seitenvorschau im Dialog aktualisiert sich beim Verschieben
und verwendet das wirksame Seitenbild. Erst
**Speichern** übernimmt die Werte in den Entwurf; **Abbrechen** verwirft sie.
Hohe Transparenz kann die Lesbarkeit je nach Hintergrundbild verringern.
Auf Freeform-Seiten steht unter **Seitenlayout** zusätzlich
**Widgets als Pins darstellen** zur Verfügung. Die Vorschau zeigt die
kompakte Darstellung sofort; **Speichern** übernimmt sie in den Entwurf,
erst das Veröffentlichen aktiviert sie live. Das Grundrissbild wird dabei
proportional in die vorhandene Seitenfläche eingepasst. Fehlende oder
defekte Bilder werden sichtbar gemeldet; dann dient die Seitenfläche als Bezug.

Wert-Anzeigen zeigen ihr vorhandenes Reading automatisch auf dem Pin,
Thermostate die Isttemperatur. Im Widgetdialog auf einer Pin-Seite wählen Sie
neben den festen Readingquellen mit **Auf Pin anzeigen**, welche Werte sichtbar
sind. Kein ausgewählter Wert ergibt einen Kreis, einer eine Pille, mehrere
eine Multi-Pille. Die kleine Dialogvorschau zeigt sofort die Form mit den
Readingnamen; die Geräte-Vorschau zeigt die tatsächlichen Werte.
Werte und Einheiten werden live aktualisiert; fehlende Werte erscheinen als
„–“, veraltete Daten mit gestricheltem Rahmen. Eine Einheit wird nicht aus dem
Readingnamen geraten: Für „Garten“ bei Bedarf im Wert-Widget **°C** eintragen.
Die Auswahl steht für Wert-Anzeige, Thermostat, Schalter, Status-Symbol,
Schieberegler, Anzeigeinstrument, Select, Tabelle sowie beide Solar-/Energie-Widgets bereit.
Ohne feste Live-Readingquellen (etwa freies HTML, Diagramm, Wetter,
Anrufliste und automatisch aufgebaute Volvo-Karten) bleibt der Pin ohne Werte;
deren vollständige Inhalte stehen in der normalen Karte.
In der Liveansicht schalten **Schalter und Taster** bei kurzem Tippen unter
400 ms mit ihrem konfigurierten Befehl. **Halten ab 400 ms** öffnet stattdessen
die normale Widgetkarte; anschließendes Loslassen schaltet nicht zusätzlich.
Eine Bewegung über 6 sichtbare Pixel bricht die Geste ab. Bei unbekanntem
Schalterzustand oder veralteten Daten öffnet sich die Karte, ohne einen
Schaltbefehl zu raten. Laufende Sendevorgänge sperren weitere Pin-Befehle;
Fehler werden sichtbar im Popup gemeldet.
Alle anderen Pins öffnen ihre normale Karte beim Tippen. Mit Tastatur oder
Screenreader öffnet die Aktivierung grundsätzlich die normale Karte, in der
die gewohnten Bedienelemente ohne zeitkritisches Halten verfügbar sind.
Das klassische **X oben rechts** oder Escape schließt das Popup und entfernt
die Karte. Die Vorschau und der Editor senden keine Pin-Gerätebefehle.
Uhr, Text und LinkWidget bleiben standardmäßig normale Karten. Im jeweiligen
Widgetdialog können Sie mit **Nicht als Pin darstellen (normale Kachel behalten)**
die Darstellung auf Pin-Seiten ändern.
Im mobilen Hochformat erscheinen stets normale Karten untereinander.
**Seit 1.14.0:** Auch der Editor zeigt kompakte Pins. Anklicken wählt aus und
blendet die Werkzeuge darüber ein; Ziehen verschiebt direkt auf dem Grundriss.
X/Y werden in Prozent des Bildes angezeigt und mit zwei Nachkommastellen
gespeichert. Pfeile verschieben um einen Canvaspixel, Shift+Pfeile um zehn.
Escape oder eine abgebrochene Touchgeste verwirft die laufende Bewegung.
Neue Widgets starten in der Bildmitte. Normale Kachelgrößen bleiben erhalten;
bei Rückkehr zur Kachelansicht werden Karten am Canvasrand eingepasst.
Eine vollständige [Schritt-für-Schritt-Anleitung „Floorplan Küche“](FLOORPLAN.md)
führt mit elf echten Screenshots von der neuen Navigationsseite über die
Assetauswahl bis zu Temperatur-, Thermostat- und Schalter-Pins und zur
Veröffentlichung. Der räumliche Überblick und die vollständige Bedienkarte
hinter jedem Pin stehen dabei im Mittelpunkt.

Pins verwenden das im Widget konfigurierte Icon. Ist keines ausgewählt,
erscheint kein Ersatzzeichen wie `#` oder ein Dreistrich. Konfigurierte
An-/Aus- und Status-Icons wechseln mit dem aktuellen Reading.
Für Temperaturwerte muss die gewünschte Einheit (z. B. **°C**) im
Wert-Widget eingetragen sein; ein Readingname legt keine Einheit fest.

Die zusätzliche Smartphone-Quervorschau zeigt die aktuelle Seite und das wirksame
Seitenbild. Änderungen an Darstellung, Hintergrund, Rahmen, Titelausrichtung und
Raster erscheinen dort unmittelbar, ohne sie zu speichern. Ist kein Seitenbild
gesetzt, zeigt auch die Vorschau keines.

Die Geräteauswahl oben rechts im Editiermodus bietet Smartphone- und
Tabletprofile sowie verschiedene Desktopauflösungen. Die Drehfunktion wechselt
zwischen Hoch- und Querformat. Die Vorschau zeigt den responsiven Entwurf,
ohne die gespeicherten Desktoppositionen zu verändern; zum Positionieren und
Skalieren der Widgets zurück in den Editor wechseln.

**Entwicklungsstand (Refs #254):** Rasterseiten mit gemeinsamem Canvas zeigen
auf Smartphones im kurzen Querformat die Kacheln in einem umgebrochenen,
inhaltshohen Raster und die Navigation als Burger-Menü. Die Geräte-Vorschau
verwendet dieselbe Darstellung; die gespeicherte Anordnung bleibt erhalten.
Die Prüfung auf dem echten iPhone steht noch aus.

Unter **Ansicht → Widgets automatisch anordnen** rücken die Widgets der
aktuellen Seite kompakt nach oben und links. Ihre bisherige Reihenfolge
(zeilenweise von links nach rechts, dann von oben nach unten) bleibt erhalten.
Leicht vertikal versetzte Nachbarn werden dabei als gemeinsame Zeile erkannt,
wenn sich ihre Höhenbereiche mindestens zur Hälfte des kleineren Bereichs
überdecken. Ein hohes Widget zieht keine getrennten Zeilen zusammen.
Widgetgrößen und Inhalte, die Navigation und alle anderen Seiten bleiben
unverändert. Zugunsten der Reihenfolge können einzelne Lücken bleiben; Widgets
werden nicht beliebig vertauscht. Die Anordnung wird sofort als Entwurf
gespeichert, nicht veröffentlicht. Ein vorhandener Entwurf wird verwendet;
Live ändert sich erst mit **Entwurf veröffentlichen**. Bereits angeordnete
Seiten und leere Seiten verursachen keinen zusätzlichen Schreibzugriff.

Unter **Bearbeiten → Seiteneinstellungen → Rastergröße** wählen Sie 12, 24, 48,
96 oder 192 Spalten: mehr Spalten erlauben feinere Positionen und Größen. Die Auswahl gilt
für alle Seiten und die gemeinsame Navigation. Bestehende Positionen und Größen
werden proportional in beiden Richtungen umgerechnet. Beim Vergröbern werden
sie gerundet; Überschneidungen werden durch Verschieben nach unten aufgelöst.
Die Umrechnung erfolgt erst mit **Speichern** als Entwurf. **Abbrechen**
verändert weder Live noch den vorhandenen Entwurf. Der Dialog enthält nur
Layout- und Look-&-Feel-Einstellungen, keine Widgetpositionen oder -größen.
Widgets werden ausschließlich direkt im Editiermodus verschoben und skaliert.
Mit der Maus erscheinen die Bearbeitungsknöpfe erst, wenn Sie das jeweilige
Widget überfahren. Eine dezente farbige Hervorhebung zeigt das aktive Widget.
Die Knöpfe werden auch bei Tastaturfokus im Widget sichtbar und bleiben beim
Ziehen eingeblendet. Auf Touchgeräten ohne Hover werden sie dauerhaft angezeigt.
Dies gilt ebenfalls für das Navigationswidget; Ansicht und Vorschau ändern sich
dadurch nicht.
Die Größenänderung erfolgt über die Ecke unten rechts, auch bei der Navigation.
Die Werkzeugknöpfe stehen links neben dieser Griffzone, damit flache Widgets
weiterhin greifbar bleiben. Die optionalen Größen der Navigationspunkte sind
davon unabhängig und können auf automatisch bleiben.
Die Navigation gilt für alle Seiten. Wird sie vergrößert oder verschoben,
weichen kollidierende Widgets auf allen Seiten nach unten aus, einschließlich
dadurch entstehender Folgeüberschneidungen. Navigation und betroffene Seiten
werden gemeinsam als Entwurf gespeichert. Widgetgrößen und Inhalte bleiben
erhalten; Verkleinern zieht Widgets nicht automatisch wieder nach oben.
Reicht das Raster nach unten nicht aus, wird die gesamte Änderung mit einer
Fehlermeldung verworfen; Live bleibt unverändert.
Beim Wechsel zwischen horizontaler und vertikaler Ausrichtung mit **Speichern**
wird die äußere Navigationsgröße automatisch passend zu den aktuellen Punkten
auf Rasterzellen aufgerundet und innerhalb der Seitenbreite platziert.
Danach können Sie sie weiterhin manuell skalieren. Vertikal erscheint das
Burger-Menü erst, wenn die breiteste Schaltfläche oder die gesamte Höhe der
Punkte nicht in das Widget passt. Horizontal muss die ganze Zeile hineinpassen.
Auf breiten Desktopansichten nutzt die Vorschau dieselbe Navigationsposition und -größe
wie der Editor. Auf Touchgeräten und in der Geräte-Vorschau bleibt die mobile
Anordnung auch im Querformat aktiv. Bei höchstens 600 Pixel Inhaltsbreite wird
die Navigation zum Burger-Menü, das über den Widgets liegt und keinen Platz im
Inhaltsfluss belegt; beim Drehen wird die verfügbare Breite neu ausgewertet.
Wird die Navigation auch im schmalen Bearbeitungsfenster zum Burger-Menü,
liegt das Menü über dem Raster; die gespeicherten Widgetpositionen bleiben
für die präzise Bearbeitung erhalten.
Das Raster nutzt die gesamte verfügbare Inhaltsbreite, auch auf großen Monitoren.
Das exakte Bearbeitungsraster bricht nicht um und passt seine Spaltenbreite
an den Arbeitsbereich an, statt rechts Fläche unbenutzbar zu lassen oder
seitliches Scrollen zu verlangen. Kleine Außenabstände und sichere Geräte-
Ränder bleiben erhalten. Zoom und
Fensteränderungen verändern keine gespeicherten Rasterpositionen. Die Vorschau
zeigt dieselbe Anordnung wie die spätere Ansicht.

**Widgettitel ausrichten (alle Seiten)** legt linksbündige, zentrierte oder
rechtsbündige Titel für alle Widgets dieses CMS-Devices fest. Ohne Einstellung
bleiben Titel linksbündig. Die Auswahl wird als Entwurf gespeichert und gilt auch
in der Vorschau; nach dem Veröffentlichen in der Homepage. Dialogüberschriften
und Textformatierungen innerhalb von Text-/HTML-Widgets bleiben unverändert.

### Fenstergröße, Browser-Zoom und Drehen

Homepage, Vorschau und Editor zeigen bei gleicher verfügbarer Inhaltsbreite
auf breiten Desktopansichten dieselben Positionen, Zeilen und Größenverhältnisse. Widgets und
Navigationsschaltflächen wachsen bzw. schrumpfen gemeinsam mit der Fensterbreite.
Wertanzeigen, Schalter, Taster und Statussymbole nutzen ihren Innenraum mit
kleinem Sicherheitsabstand aus. Titel und eventuelle Fehlermeldungen bleiben
separat; lange Werte und Beschriftungen werden kleiner eingepasst statt
abgeschnitten. Schieberegler reichen bis nahe an die seitlichen Ränder.
**Seit Version 1.9.0 (stapetz/fhem-cms#155):**
Das Raster bleibt auch beim Browserzoom über die volle verfügbare Inhaltsbreite
eingepasst. Im Editor behalten Widgets ihre gespeicherten Rasteranteile;
Zoom vergrößert deshalb nicht mehr zwingend die gesamte Kachel. Homepage
und Vorschau können bei geringerer verfügbarer CSS-Breite früher umbrechen;
deren Mindestgrößen für lesbare Inhalte bleiben erhalten. Zoom und Resize
ändern weder gespeicherte Positionen noch Inhalte.

Bis einschließlich 600 Pixel Inhaltsbreite ordnen Homepage und Vorschau die
Widgets automatisch in Leserichtung mit Zeilenumbruch an, auch beim Drehen eines
Smartphones. Im Hochformat nutzen Widgets dabei die gesamte verfügbare Breite;
im kurzen Querformat erhalten sie mindestens 40 Prozent, damit Inhalte lesbar
bleiben. Auf Touchgeräten und in der mobilen Vorschau wächst die Höhe bei allen
Widgettypen mit dem Inhalt: Titel, Werte, Solar-Ertragskarten und Summen bleiben
sichtbar, statt innerhalb der Kachel scrollen zu müssen. Bewusst scrollbare
Tabellen/Listen und eigene HTML-Scrollbereiche sind davon ausgenommen.
Im schmalen Desktopbrowser folgt die Höhe weiterhin dem gespeicherten
Seitenverhältnis, mindestens jedoch 6 rem (bei Standardschrift 96 Pixel).
Gespeicherte Rasterpositionen werden dabei nicht verändert; der Editor bleibt
immer beim exakten Raster.
Auf Geräten mit primär grober Zeigereingabe und in der Smartphone-/Tablet-Vorschau
wird das Ansichts-Raster bei Bedarf an die Breite angepasst, damit es auch im
Querformat nicht horizontal scrollt. Auf breiteren Ansichten bleibt dabei die
gespeicherte Anordnung erhalten.

**Seit Version 1.9.0 (stapetz/fhem-cms#141):**
Homepage und Vorschau brechen auch im schmalen Desktopbrowser bis 80 rem
Inhaltsbreite (bei Standardschrift 1280 Pixel) in Leserichtung um, statt Teile
des Rasters horizontal abzuschneiden. Oberhalb dieser Grenze bleibt das exakte
Desktop-Raster erhalten; das Bearbeitungsraster bleibt bei jeder Breite unverändert.
Im kurzen mobilen Querformat füllen Kacheln den restlichen Platz ihrer Zeile:
Zwei kleinere Kacheln nutzen gemeinsam die Breite, eine alleinstehende
Diagrammkachel die ganze Zeile. Phone-Hochformat und Tablet-Hoch-/Querformat
behalten ihre bisherigen Regeln.
Auf Geräten mit Kamera-Aussparung wird die volle Bildschirmfläche angefordert;
Inhalte bleiben innerhalb der sicheren Ränder. Sicherheitsabstand und normaler
Seitenabstand werden nicht addiert. Die Geräte-Vorschau simuliert keine
Hardware-Aussparung; diese Ränder müssen auf dem echten Gerät geprüft werden.

Die Navigation bleibt auf dem Desktop an ihrer Rasterposition und steht nur
in der schmalen Ansicht vor den Widgets. Auch ihre konfigurierten Buttonbreiten
und -höhen skalieren mit; Pixelangaben beziehen sich auf 1200 Pixel Inhaltsbreite
bei Standardschrift. Passen alle sichtbaren
Menüeinträge einschließlich Abständen in ihre verfügbare Breite, bleiben sie
direkt sichtbar. Ist bei horizontaler Navigation nur die Höhe knapp, werden die
Einträge um höchstens 20 Prozent verkleinert. Reicht Breite oder Höhe auch dann
nicht, erscheint das aufklappbare ☰-Menü. Die Platzprüfung
reagiert auf Drehen, Größenänderungen, Beschriftungen und geladene Schriften.
Widgets folgen ihrer ursprünglichen Zeilen-/Spaltenreihenfolge.
Die Anordnung ist unabhängig von der gewählten Rasterdichte.
Beim Drehen oder Vergrößern bleiben Inhalte und Live-Daten bestehen; es werden
keine Positionen gespeichert. Im Editor selbst bleibt das präzise Raster aktiv.
Zum Prüfen der Umbrüche dort die Geräte-Vorschau verwenden.

Die mobile Ansicht funktioniert auch beim Start über ein iPhone-Homescreen-Icon.
Nach dem Drehen bleiben die Kachelabstände erhalten; das Navigationsmenü wird
anhand des tatsächlich verfügbaren Platzes erneut geprüft.
Liveupdates ändern bestehende Inhalte, ohne ganze HTML-Dashboards oder
Solar-Ertragskarten neu aufzubauen. Scrollposition, Fokus, aufgeklappte
HTML-Details, eingebettete Frames und laufende Animationen bleiben dabei
erhalten. Die Prüfung auf dem eigenen iPhone beziehungsweise als Homescreen-App
bleibt wichtig, da die Browser-Vorschau Safari nicht vollständig nachbildet.

### Datumsanzeigen in Widgets

Datumswerte erscheinen als **TT.MM.JJJJ**, Zeitstempel als
**TT.MM.JJJJ HH:mm:ss**. Zeitstempel mit `Z` oder UTC-Offset werden nach
**Europe/Berlin** umgerechnet (inklusive Sommerzeit). Reine Datumswerte und
lokale FHEM-Zeiten ohne Zeitzone behalten ihren Kalendertag bzw. ihre Uhrzeit.
Das gilt auch für Reading-Platzhalter in Text und freiem HTML.
Rohreadings, Bedingungen, Wertzuordnungen und gesendete Befehle bleiben unverändert;
selbst geschriebener statischer HTML-Text wird nicht umformatiert.
Ungültige oder nicht eindeutig erkennbare Datumswerte bleiben zur Diagnose
unverändert sichtbar. Zahlen und Zeitdauern werden nicht als Datum interpretiert.

### VolvoConnect für das Fahrzeug

**Dieses Widget arbeitet ausschließlich mit dem FHEM-Modul VolvoConnect aus
[stapetz/fhem-modules](https://github.com/stapetz/fhem-modules/tree/main/docs/volvo)
zusammen.** Es ist keine eigenständige Volvo-API-Anbindung und unterstützt keine
beliebigen anderen Fahrzeugmodule. Das Modul muss in derselben FHEM-Installation
eingerichtet und bei Volvo angemeldet sein.
Die [Installation und Bedienung im GitHub-Wiki](https://github.com/stapetz/fhem-cms/wiki/VolvoConnect-Widget#modul-installieren-und-einrichten)
verlinkt die maßgebliche
[Installations- und Betriebsanleitung des Moduls](https://github.com/stapetz/fhem-modules/blob/main/docs/volvo/DOKUMENTATION.md).

Unter **Widget hinzufügen → VolvoConnect** oder **Gerät hinzufügen** ein
Device vom Typ **VolvoConnect** auswählen. Das Widget übernimmt die
Readingnamen, Einheiten und Gruppen des VolvoConnect-Modul-Dashboards
automatisch; ein manuelles Mapping ist nicht erforderlich.

Die kompakte Kachel zeigt nur Akkustand und Restreichweite. Das
**Informationssymbol ⓘ** öffnet die vollständige Fahrzeugansicht als Popup,
mit Ladeinformationen, Galerie und tatsächlich vorhandenen Modulgruppen.
Symbole kennzeichnen Readings und Zustände wie verriegelte Türen oder
Warnungen, ohne redundanten Zustandstext. Beschreibungen bleiben für
Screenreader und als Tooltip verfügbar. VIN und Ø-Verbrauchsangaben
halten die Beschriftungen kurz; Fahrzeugspezifikationen sind deutsch beschriftet.
Fehlende oder nicht unterstützte Werte und leere Gruppen
werden nicht angezeigt; echte Nullwerte bleiben sichtbar. Das Popup
verwendet das gewählte Theme und scrollt auf kleinen Bildschirmen innerhalb
des Fensters. Schließen per **✕**, **Escape** oder Klick außerhalb des Popups;
danach kehrt der Fokus zum Informationssymbol zurück.
Informations- und Aktionssymbol stehen nebeneinander rechts. Ein kleines
grünes Häkchen zeigt auch auf der Hauptkachel die verbundene API an.
Beide Symbole sind gleich große, rahmenlose Grafiken mit ausreichend großer
unsichtbarer Touchfläche. Popupüberschriften zeigen den konfigurierten
Fahrzeugnamen (ersatzweise den Devicenamen), gefolgt von
**- Fahrzeugdetails** bzw. **- Fahrzeugaktionen**.
Alle Detailkarten und Aktionskacheln verwenden dieselbe Darstellung wie
**Energie & Akku**. API-Fehlermeldungen wie
`Not authorized to access this resource.` erscheinen nicht als Readingzeilen.
Die Hauptkachel berücksichtigt neben `state_batteryChargeLevel` und
`state_electricRange` auch `fuel_batteryChargeLevel`,
`fuel_distanceToEmptyBattery` und `statistics_distanceToEmptyBattery`,
wie sie unter anderem bei Keycloak-Geräten vorhanden sind.

Im Widgetdialog steht die **Device-Zuordnung direkt unter dem Titel**.
Das **ⓘ neben dem Modulhinweis** erklärt das VolvoConnect-Modul, seine
Installation über die stabile FHEM-Updatequelle und die anschließende
Einrichtung des Volvo-Zugangs. Die vollständige Moduldokumentation ist verlinkt.
Die Hilfe führt keine Installation oder Befehle aus. **✕** oder **Escape**
schließt nur die Hilfe; der Widgetdialog und ungespeicherte Eingaben bleiben erhalten.
**Zeige Detaildaten im Popup** ist standardmäßig eingeschaltet.
Bei ausgeschalteter Option erscheinen alle freigegebenen Karten direkt im
Widget, ohne Informationssymbol. Die vorhandene Rastergröße bleibt erhalten
und kann bei Bedarf im Editor vergrößert werden.
In dieser Vollansicht stehen Fahrzeugbezeichnung, Verbindungsstatus und
Aktionssymbol gemeinsam in einer Kopfzeile; eine zusätzliche Symbolzeile entfällt.
Die Dialogaktionen stehen einheitlich in der Fußzeile:
**Widget löschen** links, **Abbrechen** und **Speichern** rechts.

Im geöffneten Popup im **Editmodus → Anordnung bearbeiten** wählen:
Kacheln am **⠿**-Griff mit Maus oder Touch an die gewünschte Stelle ziehen.
Dabei arbeitet dieselbe GridStack-Technik wie beim Verschieben der Hauptwidgets:
Die ganze Karte folgt dem Griff, die gestrichelte Kachel markiert den Platz,
und überlappende Karten werden verschoben. Freie Rasterpositionen und Lücken
bleiben nach **Übernehmen** erhalten. Am oberen/unteren Rand des Inhalts wird
beim Ziehen gescrollt. Auf Touchgeräten den Griff kurz halten und dann ziehen.
Auch die normale Kartenansicht verwendet diese freie Anordnung statt starrer
Zeilen: Kürzere Karten können neben höheren Karten aufrücken. Gespeicherte
Positionen, Abstände und Lücken bleiben beim Verlassen des Verschiebemodus gleich.
**Escape** bzw. eine abgebrochene Touchgeste verwirft zuerst nur das laufende
Verschieben einschließlich der dabei verdrängten Karten.
Es gibt keine separaten Hoch-/Runter-Schaltflächen; mit fokussiertem Griff
ist dieselbe Bedienung über die Pfeiltasten möglich.
Die **Auge-Schalter** blenden einzelne Karten einschließlich Galerie ein
oder aus. Ausgeblendete und noch nicht verfügbare Karten bleiben in dieser
Bearbeitungsansicht erreichbar; durchgestrichenes Auge und gestrichelter
Rahmen kennzeichnen ausgeblendete Karten.
Verschiebegriff und Kartenauge stehen rechtsbündig an jeder Karte.
An der **unteren rechten Ecke** lässt sich zusätzlich die **Breite und Höhe**
ändern – mit demselben Eckgriff wie bei den Hauptwidgets, per Maus oder Touch.
Mit fokussiertem Eckgriff ändern die Pfeiltasten Breite bzw. Höhe.
**Raster anzeigen** aus dem Menü **Ansicht** gilt auch hier während
**Anordnung bearbeiten**. Spaltenzahl und Zeilenhöhe werden vom Seitenraster
übernommen – auch bei feinen Rastern mit 96 oder 192 Spalten.
Bei eingebetteter Vollansicht hat die Bearbeitung dieselbe nutzbare Breite
wie die eingebetteten Karten, nicht die begrenzte Breite eines normalen Popups.
**Automatisch anordnen** behält die Kachelgrößen und Sichtbarkeit bei und
ordnet die sichtbaren Karten nach Größe. Ausgeblendete Karten einschließlich
Galerie wandern geschlossen unter alle sichtbaren Karten.
Manuell nach oben verschobene Karten bleiben auch optisch oben; insbesondere
lässt sich eine vollbreite Energiekarte am oberen Inhaltsrand wieder vor
die erste Karte ziehen.
**Standardreihenfolge** stellt nur die Kartenreihenfolge zurück, nicht die Größen.
Auf kleinen Displays bis 600px Inhaltsbreite stehen die Karten immer
einspaltig mit vollständigem Inhalt. Die manuellen Größen bleiben für größere
Displays gespeichert; Größenänderungen am Handy gelten für diese große Ansicht.
Bei begrenzter Kartenhöhe auf größeren Displays lässt sich der Karteninhalt
scrollen. Ohne gespeicherte Größen bleibt das bisherige responsive Layout erhalten.
Größen werden zusammen mit der Anordnung erst durch **Übernehmen** gespeichert;
**Abbrechen** verwirft beides. Escape verwirft zuerst eine laufende Größenänderung.
Bereits gespeicherte Größen aus dem älteren groben Raster bleiben lesbar.
Bei erneuter Bearbeitung werden sie passend zum Seitenraster umgerechnet
(Breitenanteil und Höhe bleiben bis auf eine Rastereinheit erhalten).
Die einzelnen angezeigten Readings haben im Anordnungsmodus einen
**Auge-Schalter am Zeilenanfang**, vor der Beschriftung.
**Ausnahme Energie & Akku:** Alle vorhandenen Werte dieser Karte sind fix
sichtbar und besitzen keine einzelnen Augenschalter. Die Karte selbst bleibt
verschiebbar und als Ganzes ein-/ausblendbar.
Der Verbindungsstatus bleibt bei vorhandenem Statusreading immer sichtbar,
auch im Hauptwidget und bei früher gespeicherten Ausblendungen.
Er besitzt keinen Augenschalter. Letztes Update bleibt einzeln schaltbar.
Technische **Code**-Zeilen (etwa `state_code: AUTHORIZATION_ERROR`) werden
nicht im Widget angezeigt. Die Readings im VolvoConnect-Modul bleiben unverändert.
Ausgeblendete Werte bleiben dort erreichbar und werden abgedimmt gezeigt.
Die Auswahl bleibt beim Wechsel der Energie-Readingvarianten und bei
vorübergehend fehlenden Readings erhalten.
**Übernehmen** speichert Reihenfolge und Sichtbarkeit im CMS-Entwurf,
lässt das Popup offen und blendet die Bearbeitungswerkzeuge wieder aus.
Die normale Veröffentlichung bleibt separat.
**Abbrechen** verwirft die Vorschau. Escape bricht zuerst einen laufenden
Ziehvorgang, danach die Anordnungsbearbeitung ab und schließt erst dann das Popup.
Im Ansichts-/Vorschaumodus gibt es keine Verschiebegriffe.
Auch bei ausgeschaltetem Detailpopup öffnet **Anordnung bearbeiten** im
Editmodus diese Bearbeitungsansicht als Popup. Die Karten auf der Seite
werden dabei nicht live umsortiert. Eine doppelte Gruppenliste oder
interaktive Vorschau im Konfigurationsdialog gibt es nicht.
Die kompakte Batterie-/Reichweitenanzeige bleibt unabhängig von den
Gruppeneinstellungen sichtbar; Akkustand, Reichweite und Ladebalken sind bei
vorhandenen Daten fest eingeblendet. Frühere einzelne Ausblendungen von
Energie-Readings haben keine Wirkung mehr. Fehlende Werte werden weiterhin
nicht erfunden. Ausgeblendete Koordinaten verbergen zusätzlich die Karte.
Im Standort stehen Straße, Ort, Bundesland, Land, Breitengrad und Längengrad
in dieser Reihenfolge, danach der Positionszeitpunkt.

Die Standardreihenfolge ist Energie & Akku, Statistik, Fahrzeuginformationen,
Galerie, Standort, Licht, Türen, Fenster, Diagnose und die übrigen Gruppen.
Eigene gespeicherte Reihenfolgen bleiben bestehen; im Anordnungsmodus setzt
**Standardreihenfolge** die Vorschau auf diese Vorgabe zurück.
Die Galerie hat dieselbe Breite wie die übrigen Karten. Auf breiten Bildschirmen
stehen drei gleich breite Spalten nebeneinander; auf kleineren entsprechend
weniger. Kurze Karten werden nicht auf die Höhe langer Nachbarkarten gestreckt.
`PROPERTY_NOT_FOUND` und `PROPERTY_NOT_SUPPORTED` werden in allen Gruppen
als fehlende Werte behandelt; ihre gesamten Zeilen entfallen.
Nur beim Ladetyp steht bei vorhandenen Energiedaten für einen fehlenden/nicht verfügbaren Wert
ein **−** statt „Keiner“.
Der Akkustand wird nicht zusätzlich als Tabellenzeile wiederholt.
Neue Widgets starten im Standardraster mit 4 × 4 Zellen. Vorhandene
Rastergrößen und HTML-Widgets werden nicht automatisch verändert; eine
bisher große VolvoConnect-Kachel lässt sich im Editor kleiner ziehen.

Die **Bildergalerie** ist standardmäßig eingeschaltet.
Außen- und Innenansicht erscheinen nur mit entsprechenden Bildreadings;
zwischen den Bildern kann gewischt oder per Tastatur gescrollt werden.
Die Galerie lässt sich über ihr Auge im Anordnungsmodus abschalten. Standortdaten
verwenden die vorhandene Fahrzeugkarte; dabei werden Kartenkacheln von
OpenStreetMap geladen. Bilder und Karte werden erst bei angezeigten Details
aufgebaut, im Popup oder in der vollständigen Inline-Ansicht.
Liveupdates erhalten das offene Popup, seine Scrollposition,
Galerieposition und Kartenzoom; beim Schließen wird die Karte freigegeben.

Das **Ⓐ-Symbol** öffnet ein eigenes kleines Modal für die vom Device
angebotenen Fahrzeugaktionen. Diese sind nur im Ansichtsmodus ausführbar;
ein Klick sendet die Aktion direkt, ohne weitere Bestätigungsabfrage.
Im Editor sind Fahrzeugaktionen gesperrt.
„Befehl gesendet“ bedeutet nicht, dass
das Fahrzeug den Auftrag bereits abgeschlossen hat; maßgeblich sind die
zurückkommenden Readings. Vorhandene freie HTML-Widgets bleiben unverändert.

Nach einem erfolgreich übergebenen Gerätebefehl zeigt das CMS unten links im
sichtbaren Browserbereich kurz Gerät, Befehl und gegebenenfalls den Wert an.
Das gilt auch für Thermostat, Schalter und andere steuernde Widgets. Die Meldung
bestätigt nur die Übergabe, nicht die Ausführung durch das Gerät. Fehler und
veraltete Zustände bleiben gesondert sichtbar.
Erkennbare ausstehende Modi erscheinen in Thermostat-, Wert-, Tabellen-,
Status-, Auswahl- und Pin-Anzeigen ohne technische Präfixe wie `set_`. Eine
ausstehende Bestätigung bleibt für Screenreader gekennzeichnet und bedeutet
keinen bestätigten Gerätezustand. Rohwerte und Platzhalter bleiben unverändert.

### Anrufliste für FB_CALLLIST

Im Schema-5-Editor unter **Widget hinzufügen → Anrufliste** ein
`FB_CALLLIST`-Device auswählen. Standardmäßig erscheinen fünf Anrufe mit Status,
Name oder Nummer, Datum/Uhrzeit und Dauer. Die Anzahl ist von 1 bis 20
einstellbar; die sichtbaren Spalten können im Widgetdialog gewählt werden.
Die Reihenfolge der Anrufe übernimmt das Widget vom Device.
Gibt es genau ein `FB_CALLLIST`-Device, ist es beim Anlegen vorausgewählt;
bei mehreren wählen Sie das gewünschte Device. Die Anfangshöhe richtet sich nach
der gewählten Anzahl. Spätere Änderungen der Anzahl verändern die Widgetgröße
nicht automatisch; diese können Sie im Rastereditor anpassen.

Am `FB_CALLLIST`-Device muss `create-readings` auf `1` stehen. Das Attribut
`visible-columns` muss die benötigten Felder enthalten, und `number-of-calls`
begrenzt die vom Device bereitgestellte Anzahl. Das Widget erzeugt keine
zusätzlichen Readings und ändert keine Device-Attribute. Fehlende Spalten
werden kenntlich gemacht; eine leere Anrufliste wird von fehlenden Readings unterschieden.
Unbekannte Status erscheinen neutral. Ein fehlgeschlagener ausgehender Anruf
ist anhand dieser Readings nicht zuverlässig als „besetzt“ unterscheidbar.
Anrufdaten sind persönlich: Zugriff auf CMS und FHEMWEB entsprechend schützen.

### DWD-Wetter

Unter **Widget hinzufügen → DWD-Wetter** wählen Sie die Quelle je nach Zweck:

- **Nur im CMS anzeigen:** Nutzen Sie die Online-Quelle ohne FHEM-Gerät und
  ohne API-Schlüssel. Suchen Sie nach einem Ort oder einer Postleitzahl. Die
  Suche läuft über Open-Meteo; Bright Sky liefert DWD-Wetter und Warnungen für
  die ausgewählten Koordinaten. Falls die PLZ fehlt, suchen Sie nach dem Ort.
- **Readings in FHEM weiterverwenden:** Wenn Sie beispielsweise eine Automation
  über Wetter-Readings steuern, richten Sie ein `DWD_OpenData`-Gerät in FHEM ein
  und wählen dasselbe Gerät im Widget. Das CMS liest die vorhandenen Readings
  und stellt für diese Quelle keine eigenen externen Anfragen.

Die Kachel zeigt je nach Einstellung aktuelles Wetter, bis zu acht
Vorhersagetage und amtliche DWD-Warnungen. Das **ⓘ** am Widget öffnet verfügbare
Messwerte, Warntexte, die Vorhersage für die nächsten 48 Stunden und
bis zu zehn Tage. Ein Klick auf das Warnfeld öffnet die Warntexte auch dann,
wenn das Informationssymbol ausgeschaltet ist. Die Stundenwerte stehen in einer Tabelle im vertikal
scrollenden Detailfenster. Datum, Uhrzeit, Wetter und Temperatur bleiben als
Kopfzeile bis zum Ende der Stundentabelle sichtbar. Über den Pfeil am Ende
jeder Stundenzeile lassen sich die weiteren Wetterwerte aufklappen.
Beim erneuten Öffnen beginnen die Wetterdetails wieder ganz oben.
Der Vorhersageort steht auch bei einem eigenen Widget-Titel
auf der Kachel und im Detailfenster. Online ist das der ausgewählte Ort; die
angezeigte Messstation kann davon abweichen. Bei `DWD_OpenData` stammen der
Stationsname und ersatzweise die Stationskennung aus den Vorhersage-Readings.
Das Gerät liefert keine Stationsmessungen: Die Kachel zeigt, für welchen
Zeitpunkt der Vorhersagewert gilt. Der FHEM-Stand bezeichnet dagegen den
Zeitpunkt, zu dem FHEM die Vorhersage-Readings aktualisiert hat.

Der Browser fragt bei erfolgreichem Abruf etwa alle fünf Minuten beim CMS
nach; gültige Antworten speichert das CMS bis zu 15 Minuten zwischen. Das
stößt keine Aktualisierung des FHEM-Geräts an. Dessen Einstellungen
`forecastRefresh` und `forecastResolution` bestimmen getrennt den Abruf-
und den Vorhersagetakt. Die Gerätewarnungen richten sich nach `alertArea`.
Ein Hinweis auf nicht verfügbare Warnungen bedeutet keine Entwarnung.

Für **DWD Online** lässt sich die **Ist-Temperatur** separat einstellen:

- **Automatisch:** Das CMS prüft bis zu acht von Bright Sky gemeldete
  SYNOP-Stationen in bis zu 50 km Entfernung. Es nimmt die nächstgelegene
  unter ihnen mit einer Temperaturmessung aus den letzten 90 Minuten.
- **DWD-Station auswählen:** Die Liste zeigt Entfernung, Temperatur und
  Messzeit bzw. ob gerade kein frischer Wert vorliegt.
- **Eigenes FHEM-Thermometer:** Wählen Sie ein Device und dessen numerisches
  Temperatur-Reading in Grad Celsius. Der Wert wird nur aus FHEM gelesen
  und nicht an Bright Sky gesendet. Unter **Anzeigename der Quelle** wählen
  Sie Gerätename, FHEM-Alias oder eigenen Text. Fehlt der Alias, erscheint
  der Gerätename. Die Anzeige **Quelle: …** ändert den Widget-Titel nicht.

Wenn die gewählte Quelle keinen frischen Wert liefert, wechselt die Anzeige
mit Hinweis zur DWD-Automatik. Gibt es auch dort keinen frischen Wert, bleibt
die Ist-Temperatur leer. Die Auswahl ändert nicht den Vorhersageort, die
Warnungen oder die übrigen Wetterwerte.

### LinkWidget: Seiten- und Bildlinks

Im Schema-5-Editor unter **Widget hinzufügen → LinkWidget** anlegen.
Das Widget kann 1 bis 200 Linkkacheln enthalten. Ein neuer Link verweist zunächst
auf eine vorhandene CMS-Seite; im Dialog wählen Sie das gewünschte Ziel:

- **Interne CMS-Seite:** Auswahl aus den vorhandenen Seiten. Öffnet immer im
  gleichen Fenster/Tab und erhält den aktuellen Ansichtsmodus.
- **Externe Webseite:** Vollständige `http://`- oder `https://`-Adresse.
  Wahlweise gleiches Fenster, neuer Tab oder neues Browserfenster.
  Ein separates Fenster wird vom Browser angefordert; Browser- und Popupregeln
  können daraus einen Tab machen oder das Öffnen verhindern.
  Zugangsdaten in der Adresse und andere Protokolle sind nicht erlaubt.
- **Dokument aus Assetmanager:** Ein abgelegtes Dokument auswählen.
  Es wird über einen Download-Link angeboten.

**Seit Version 1.9.0:** Für interne
Linkkacheln lässt sich unter **Öffnen als** statt Seitenwechsel **Popup (Modal)**
mit kleiner, mittlerer oder großer Breite wählen. Die Zielseite erscheint über
der unveränderten aktuellen Seite und wird mit Live-Daten versorgt. Schließen
über **×**, Escape oder einen Klick außerhalb. Ein weiteres Popup innerhalb
eines geöffneten Popups ist nicht möglich und wird mit einer Meldung abgewiesen.
Die Einstellung wird wie andere Widgetänderungen erst als Entwurf gespeichert.
Bestehende Links behalten den Seitenwechsel. Für ein Zurücksetzen auf einen
älteren Programmstand müssen dazu passende Code- und Konfigurationssicherungen
gemeinsam wiederhergestellt werden.

Jede Kachel benötigt einen **Linktext**, der auch bei ausgeblendetem Text als
zugängliche Linkbeschriftung erhalten bleibt. Mit **Linktext anzeigen** lässt er
sich ein-/ausblenden. Bei sichtbarem Text sind **Oberhalb des Bildes**, **Im Bild**
und **Unterhalb des Bildes** möglich. **Bild hinzufügen …** öffnet den gemeinsamen
Assetmanager für Auswahl und Upload. **Bild entfernen** entfernt nur den Verweis
aus dieser Kachel, nicht die Datei. Uploads bleiben auch nach Abbrechen des
Widgetdialogs im Assetmanager erhalten.

Im **Konfigurationsdialog** eine Kachel über ihren Griff verschieben und unten
rechts skalieren. Das innere Raster hat unabhängig vom Seitenraster 12 Spalten
und höchstens 1000 Zeilen; bei vielen Kacheln scrollt der Rasterbereich.
Über die Beschriftung der Kachel wählen Sie deren Einstellungen aus.
Ein feines Raster bleibt während der Kachelbearbeitung dauerhaft sichtbar.
Position und Größe werden ausschließlich grafisch geändert.
Überlappungen sind nicht speicherbar. Das äußere LinkWidget verschieben und
skalieren Sie weiterhin wie andere Widgets auf der CMS-Seite.

**Seit Version 1.9.0:** Beim Speichern
passt sich die äußere Widgetgröße an die belegte Fläche der Linkkacheln an.
Bei einem neuen Widget benötigt ein einzelner Link mit 4 × 3 inneren Rasterfeldern bei 12 Seitenspalten
4 × 3 äußere Felder; ein sichtbarer Widgettitel ergänzt eine Zeile.
Feinere Seitendichten skalieren diese Außenmaße entsprechend.
Bei bestehenden Widgets bleibt der bisherige Maßstab für Breite und Höhe
erhalten, auch nach manueller Größenänderung auf der Seite. Unveränderte
Linkflächen ändern daher die Außenmaße nicht. Größere oder kleinere belegte
Linkflächen passen die Außenmaße proportional an, auf ganze Rasterfelder gerundet.
Ein volles inneres 12-Spalten-Raster bedeutet nicht volle Seitenbreite.
Leere Randzeilen und -spalten werden in der Anzeige nicht mitgezählt;
Abstände zwischen den Kacheln bleiben erhalten. Die Außenposition bleibt
unverändert. Braucht das LinkWidget mehr Platz, erscheint beim Speichern eine
**Vorher-/Nachher-Vorschau** der Seite mit markierten und benannten Widgets,
die dafür nach unten rücken müssen. Noch wird nichts gespeichert.
Erst **Platz schaffen und speichern** übernimmt das gewachsene LinkWidget und
die angezeigten Verschiebungen gemeinsam in den Entwurf. Die anderen Widgets
behalten Inhalte, Breite, Höhe und horizontale Position; Navigation und andere
Seiten bleiben unverändert. Auch notwendige Folgeverschiebungen werden gezeigt.
**Zurück zur Linkbearbeitung** erhält alle Eingaben, Bilder und die Anordnung.
**Abbrechen** verwirft die Dialogänderungen ohne Schreibzugriff.
Bei zu wenig Platz am rechten/unteren Seitenrand oder einer Kollision mit der
Navigation ist kein automatisches Platzschaffen möglich: Der Dialog bleibt mit
einer Meldung offen. Dann Kacheln verkleinern oder das äußere Widget verschieben.
Ausgewählte Bilder erscheinen sofort auch auf den Kacheln im Bearbeitungsraster.
Das Entfernen eines Bildes löscht dort ebenfalls die Vorschau.

**Speichern** übernimmt Links und innere Positionen gemeinsam in den Entwurf
(bei nötigen Nachbarverschiebungen erst nach der zusätzlichen Bestätigung);
**Abbrechen** verwirft diese Dialogänderungen. Die Homepage ändert sich erst mit
**Veröffentlichen**. Interne Links werden beim Umbenennen einer Seitendatei
automatisch mitgeführt. Vor dem Löschen einer verlinkten Seite müssen die
betroffenen Links geändert oder entfernt werden.

### Bild anzeigen / Slideshow

Die [Galerieanleitung mit Screenshots und GIF](BILDERGALERIE.md) zeigt den Ablauf.

Über **Einfügen → Widget hinzufügen → Bild anzeigen / Slideshow** lässt sich eine Bildfolge
aus lokalen Assets anlegen. Wählen Sie einzelne Bilder in ihrer gewünschten
Reihenfolge oder einen Ordner im Assetmanager. Der Ordner enthält nur seine
direkten Bilder; Änderungen werden beim nächsten Durchlauf beziehungsweise
spätestens nach 30 Sekunden eingelesen. Unterstützt werden PNG, JPEG, GIF,
WebP und SVG, sofern der jeweilige Dateityp im Assetmanager freigegeben ist.
Bei einer turnusmäßigen Aktualisierung zwischen Bildwechseln bleibt das
gerade angezeigte Bild erhalten, solange es im Ordner vorhanden ist. Wurde es
entfernt, beginnt die Bildfolge mit dem ersten verfügbaren Bild.

Im Dialog sind Bild-Einpassung, transparenter oder farbiger Hintergrund,
Autoplay, Intervall (1–3600 Sekunden, Standard 10), Übergang und optionale
Pfeile und Punkte einstellbar. Das Farbfeld öffnet direkt den nativen
Farbwähler; **Transparent** schaltet den Hintergrund durchsichtig. Die Abspieldauer erscheint nur bei aktivem
Autoplay neben dessen Checkbox; Pfeile und Punkte stehen nebeneinander.
Die Bildauswahl zeigt Thumbnails, Wiedergabenummer, Dateiname und Ordner.
Mit Pfeiltasten oder horizontalem Wischen
wechseln Sie Bilder; ein manueller Wechsel setzt das Autoplay-Intervall
zurück. Ist die Punktleiste breiter als die Kachel, lässt sie sich horizontal
scrollen. Ein einzelnes Bild benötigt keinen Wechseltimer. Fehlende Bilder und
Katalogfehler werden angezeigt; bei Datumssortierung stehen Bilder ohne
bekanntes Uploaddatum zuletzt.

Direkt ausgewählte Bilder und referenzierte Ordner sind gegen Löschen
geschützt, solange Live oder Entwurf darauf verweisen. Die Bilder innerhalb
eines dynamisch ausgewählten Ordners können weiterhin geändert oder gelöscht
werden. Einstellungen werden als Entwurf gespeichert und erst durch
Veröffentlichen live.

### Assetmanager: Bilder und Dokumente

Über **Bearbeiten → Assetmanager** verwalten Sie die Assets des aktuellen CMS-Devices.
Denselben Dialog öffnen **Bild hinzufügen …** im Texteditor und LinkWidget sowie
**Dokument auswählen …** bei Dokumentlinks. Die Bildauswahl zeigt nur Bilder,
die Dokumentauswahl nur Dokumente. Bereits früher im Textwidget hochgeladene
Bilder stehen automatisch im gemeinsamen Stammordner zur Verfügung.

- In der großen Übersicht auf eine **Ordnerkachel** klicken. Ein Klick öffnet den
  Ordner; er verändert oder löscht keine Dateien. Es gibt keine linke
  Baumstruktur und keinen getrennten Bereich „Ordner verwalten“.
  Die Übersicht zeigt dessen direkte Unterordner und Dateien. Der **Stammordner**
  zeigt ebenfalls nur seine eigenen Inhalte, nicht zusätzlich alle Unterordner.
  Über den klickbaren Pfad oberhalb zur übergeordneten Ebene zurückkehren.
  **Ordner erstellen** oberhalb der Übersicht öffnet die Namenseingabe und legt
  den neuen Ordner im aktuell geöffneten Ordner an. Die Ansicht bleibt im
  bisherigen Ordner, sodass die neue Kachel direkt sichtbar ist.
  Zum Umbenennen, Verschieben oder Löschen **⋯** an der jeweiligen Ordnerkachel
  wählen. Die Eigenschaften erscheinen dann bei Bedarf rechts. Nur leere Ordner
  lassen sich löschen, nach einer zusätzlichen Bestätigung mit vollständigem Pfad.
  Auch die Zielordnerauswahl verwendet ausschließlich Kacheln und Pfad.
- Unter **Dateien in diesen Ordner hochladen** eine oder mehrere Dateien wählen.
  Alternativ eine oder mehrere Bild-/Dokumentdateien vom Rechner direkt in die
  große Ordneransicht ziehen (**Drag-and-drop**). Die Ablagefläche wird beim
  Darüberziehen hervorgehoben. Ganze Ordner werden nicht importiert.
  Alle Dateien eines Auftrags landen direkt im aktuell geöffneten Ordner.
  Die Übersicht bleibt dort; Dateidetails mit Umbenennen/Verschieben werden
  nach dem Upload nicht automatisch geöffnet. Erst der Klick auf eine Datei
  öffnet deren Eigenschaften.
  Fortschritt und Fehler werden mit der Anzahl abgeschlossener Dateien
  angezeigt. **Upload abbrechen** verwirft den laufenden Upload und startet
  die übrigen Dateien nicht; bereits abgeschlossene Uploads bleiben erhalten.
  Dasselbe gilt beim ersten Fehler eines Auftrags.
  Identische Dateien werden wiederverwendet, nicht dupliziert; eine vorhandene
  Datei bleibt dabei in ihrem bisherigen Ordner.
  Neue Uploads erhalten einen serverseitigen Uploadzeitpunkt. Für ältere oder
  über den früheren Medien-Upload angelegte Dateien ist dieser Zeitpunkt nicht
  bekannt. Beim Umbenennen, Verschieben oder erneuten Hochladen identischer
  Dateien bleibt der ursprüngliche Eintrag unverändert.
- Die Suche ist vorerst nicht verfügbar. Eine verlässliche Suchfunktion ist als
  spätere Erweiterung in [Issue #126](https://github.com/stapetz/fhem-cms/issues/126)
  vorgemerkt. Zur Navigation Ordnerkacheln und Pfad verwenden.
- Ein Asset anklicken: Dateinamen ändern (ohne Wechsel der Endung),
  herunterladen oder Verwendungen anzeigen. Der **Dateiname** ist ohne
  Endung editierbar, die unveränderbare Endung steht daneben.
  **Umbenennen** direkt darunter speichert nur den Namen.
  **Verschieben** öffnet die grafische Zielauswahl: Zum Ziel navigieren und
  **Diesen Ordner verwenden** wählen. Diese Bestätigung führt das Verschieben
  sofort aus; ein weiterer Speichern-Knopf ist nicht notwendig. Nicht gespeicherte
  Änderungen im Namensfeld werden dabei nicht übernommen. Der Manager zeigt
  das Asset anschließend im Zielordner und bestätigt den Speicherort.
  Abbrechen der Zielauswahl verschiebt nichts. Verschieben/Umbenennen ändert
  gespeicherte Bild-/Dokumentadressen nicht.
- Ausgewählte Bilder werden rechts als **Bildvorschau** angezeigt. Beim
  Darüberfahren steht **Bild in voller Größe anschauen**; Klick öffnet das
  Original in einem neuen Tab. Vorhandene EXIF-Daten in JPEG-, PNG- und WebP-Bildern werden
  lokal im Browser ausgelesen. **i** auf der Vorschau öffnet die Informationen
  (z. B. Kamera, Aufnahmedatum, Belichtung und gegebenenfalls GPS-Standort).
  Es werden keine Metadaten an externe Dienste übertragen. Ohne EXIF erscheint
  kein i; Lesefehler werden ausdrücklich angezeigt. Herstellerspezifische
  Binärfelder erscheinen als Rohwerte, lange Werte gekürzt und unbekannte Tags
  mit ihrer Nummer. Die Originaldatei wird nicht verändert oder bereinigt.
- **Seit Version 1.9.0:** Bei einem Bild
  stehen rechts das Original und seine Varianten mit Dateigröße und Bildmaßen
  (Breite × Höhe in Pixeln) zur Auswahl. Der Detailkopf zeigt dieselben Angaben
  für das ausgewählte Bild; die Maße werden aus der geladenen Vorschau gelesen.
  **Schließen** und gegebenenfalls **Auswählen** stehen über der eingeklappten
  Administration. Dort liegt **Neu laden** für Änderungen aus anderen Fenstern
  oder einen erneuten Ladeversuch nach einem Verbindungsfehler; eigene Änderungen
  erscheinen automatisch.
  **Bild bearbeiten** zeigt die Auflösung des Quellbildes. Die Ausschnittgröße
  wird in Quellpixeln angezeigt; die Ausgabegröße ist die
  finale Auflösung der neuen Variante nach Zuschnitt und möglicher Verkleinerung.
  Sie entspricht zunächst dem Ausschnitt und kann nicht größer als dieser sein.
  Das Crop-Symbol über dem Bild aktiviert die Auswahl per Maus oder Touch.
  Den Rahmen innen ziehen, um ihn zu verschieben; die acht Rand- und Eckgriffe
  verkleinern oder vergrößern ihn. Außerhalb des Rahmens lässt sich ein neuer
  Ausschnitt aufziehen. Numerische Zuschnittsfelder gibt es nicht.
  Rahmen und Griffe sind auch per Pfeiltasten bedienbar (mit Umschalt: 10 Pixel).
  Die kompakte Option **Seitenverhältnis beibehalten** erscheint beim aktiven
  Zuschneidewerkzeug neben OK/Abbrechen und hält das Verhältnis der
  aktuellen Auswahl fest. Die getrennte, zunächst aktivierte Option bei der
  Ausgabegröße führt beim Ändern von Breite oder Höhe die andere Dimension
  passend zum Ausschnitt nach; ohne Haken sind beide Werte frei wählbar.
  Zum reinen Verkleinern muss das Zuschneidewerkzeug nicht aktiviert werden.
  **OK** bestätigt den Ausschnitt, **Abbrechen** verwirft ihn. Erst
  **Variante erstellen** lädt das Ergebnis als neue Variante hoch; das Original
  bleibt unverändert. PNG und JPEG bleiben in ihrem
  Format, einzelne GIF- und WebP-Bilder werden als PNG gespeichert; Bildmetadaten werden
  nicht in die Variante übernommen. Animierte GIFs, APNGs und WebP-Bilder werden abgewiesen.
  Bearbeitung ist auf 8192 Pixel je Seite und 16 Megapixel begrenzt; die
  konfigurierten Uploadlimits und erlaubten Dateitypen gelten auch für Varianten.
  Varianten lassen sich einzeln auswählen und löschen. Beim Verschieben folgt
  die Gruppe dem Original. Wird das Original gelöscht, bleiben seine Varianten
  als eigenständige Bilder erhalten. Für jede Datei gilt der Verwendungs- und
  Löschschutz einzeln. Für einen Rollback ältere Programmstände nur gemeinsam
  mit einer passenden gesicherten Version des Assetkatalogs und der Dateien
  verwenden.
- **Löschen** öffnet einen Bestätigungsdialog mit dem Dateinamen; der bisherige
  dauerhafte Bestätigungshaken entfällt. Verwendete
  Assets sind unabhängig davon gesperrt: Die Warnung nennt **Live/Entwurf,
  Seite und Widget**. Zuerst diese Verweise entfernen; die Verwendung wird beim
  Löschen serverseitig erneut geprüft.
  **Verwendungen anzeigen** öffnet dafür ein eigenes Popup, ebenso die
  Verwendungswarnung bei gesperrter Löschung. Ohne Verweise steht dies
  ausdrücklich im Popup. **Schließen** steht wie bei EXIF rechts.
  Löschdialoge zeigen **Abbrechen** und **Löschen** ebenfalls rechts,
  beide als normale Standardbuttons.

Dateinamen im Assetmanager sind Anzeigenamen. Die Dateien behalten ihre
Hash-Dateinamen im Dateisystem; Umbenennen verändert keine eingebundenen
Bildadressen. Eine Umstellung auf echte Dateinamen ist nicht vorgesehen.

Assetänderungen gelten **sofort**, nicht erst nach Veröffentlichen des
Seitenentwurfs. Entfernen eines Bildes/Links aus einem Widget löscht niemals das
Asset. Umgekehrt ist eine bestätigte Assetlöschung unwiderruflich. Ältere
Konfigurationssicherungen enthalten keine Assetdateien und können auf danach
gelöschte Dateien verweisen. Assets deshalb separat mit sichern.
Die Verwendungsprüfung umfasst die gespeicherten Live-/Entwurfsseiten dieses
CMS-Devices, nicht externe Verweise oder noch ungespeicherte Dialogänderungen.

Das FHEM-CMS ist bewusst kein klassisches Mehrbenutzer-CMS, sondern ein
leichtgewichtiges Frontend, mit dem sich schnell FHEM-Oberflächen und
redaktionelle Texte erstellen lassen. Deshalb gibt es keine eigenen CMS-Konten,
Rollen oder persönlichen Entwürfe. Anmeldung und Zugriffsrechte bleiben bei
FHEMWEB. Alle dort berechtigten Bearbeiter arbeiten am selben CMS-Datenbestand;
gleichzeitige Bearbeitungen können zu Konflikten führen. Schütze den Zugriff
deshalb mit den passenden FHEMWEB-Rechten.

Die Richtlinien werden in der **globalen FHEM-CMS Administration** über
**Assetmanager verwalten** beim jeweiligen CMS eingestellt. Die bestehenden
FHEMWEB-Berechtigungen gelten unverändert; der Verwaltungsbutton führt keine
zusätzliche Benutzerrolle ein.

| Vorgabe | Standard |
|---|---|
| Bilder | PNG, JPEG, GIF, WebP, SVG; höchstens 3 MiB je Datei (SVG höchstens 1 MiB) |
| Dokumente | PDF, Word (`doc`, `docx`), Excel (`xls`, `xlsx`), PowerPoint (`ppt`, `pptx`), OpenDocument (`odt`, `ods`, `odp`), TXT und CSV |
| Dokumentgröße | höchstens 20 MiB je Datei |
| Gesamtspeicher | 500 MiB je CMS-Device |

Typen können per Checkbox für neue Uploads gesperrt/freigegeben werden.
In bestehenden Assetkatalogen bleibt die bisherige Dateitypen-Einstellung
unverändert; fehlt dort WebP, kann die Endung `webp` unter **Assetmanager verwalten**
ergänzt und freigegeben werden.
In freiem HTML können lokale WebP-Bilder auch in CSS-Hintergründen über
`url(media/<Asset-ID>.webp)` eingebunden werden; der gespeicherte Pfad bleibt
dabei unverändert.
**SVG** ist als Bildtyp freigegeben, auch in bestehenden Assetkatalogen, und
kann unter **Assetmanager verwalten** abgeschaltet werden. Angenommen werden
nur passive Vektorgrafiken: SVG-Dateien mit Skripten, Ereignisattributen,
Animationen, eingebettetem HTML oder Verweisen auf externe Adressen weist der
Upload mit einer Meldung ab. In Inkscape hilft dann **Speichern als →
Normales SVG** bzw. **Optimiertes SVG**. SVG-Bilder werden nicht im
Web-Verzeichnis abgelegt, sondern ausschließlich über eine abgeschottete
Bildadresse ausgeliefert; Bildvarianten und der Bildeditor stehen für SVG
nicht zur Verfügung. Komprimiertes SVG (`svgz`) bleibt gesperrt.
Weitere Endungen können ergänzt werden; aktive Web-/Skriptformate wie HTML
oder JavaScript bleiben gesperrt. Bestehende Dateien eines später gesperrten
Typs bleiben erhalten. Größenlimits lassen sich konfigurieren, mit technischen
Obergrenzen von 50 MiB je Datei und 2048 MiB gesamt. Ein niedrigeres Limit löscht
keine vorhandenen Assets, verhindert aber weitere Uploads, solange es überschritten
ist. Weitere Schutzgrenzen: 2000 Assets, 200 Ordner, höchstens 10 Ordnerebenen.
Der Katalog selbst darf 1 MiB Metadaten enthalten; sehr lange Namen können
diese Grenze vor der maximalen Assetanzahl erreichen.

Dokumente werden außerhalb des Web-Verzeichnisses abgelegt und ausschließlich
als Download ausgeliefert; es gibt keine Office-Vorschau oder Skriptausführung im
CMS. Formatprüfungen sind **kein Virenscanner** – nur vertrauenswürdige Dokumente
öffnen. Größere Uploads und Dokumentdownloads werden in 64-KiB-Blöcken übertragen,
damit FHEM zwischen den Blöcken weiterarbeiten kann. Ein Upload läuft höchstens
15 Minuten; je Device ist ein gleichzeitiger Upload möglich.
Bei parallelen Katalogänderungen erscheint eine Konfliktmeldung: **Neu laden**
und die gewünschte Aktion erneut ausführen.

### Navigation und Widgets bearbeiten

Das Stiftsymbol an der Navigation öffnet **Navigation bearbeiten** – die zentrale
Seitenverwaltung: Reihenfolge am ≡-Griff ziehen (oder Pfeiltasten), je Seite
Dateiname, Seitentitel, Beschriftung, Größe und der Haken **Anzeigen**, dazu
„Neue Seite erstellen“ und das Löschen von Seiten. Ohne „Anzeigen“ erscheint
eine Seite nicht in der veröffentlichten Navigation, bleibt im Bearbeitungsmodus
aber gedimmt erreichbar – zum Vorbereiten neuer Seiten oder als Parkplatz für
gerade nicht benötigte Widgets. Unter „Größe für alle Navigationspunkte“
überstimmen gemeinsame Werte die Einzelgrößen, bis die Option wieder
deaktiviert wird. Feste Größen wirken als Maximum: Auf schmalen Kacheln und
Fenstern schrumpfen die Punkte mit. Im Schema-5-Renderer entscheidet die
tatsächlich benötigte Menübreite statt eines festen Bildschirm-Breakpoints
über das ☰-Menü.

Für jeden Navigationspunkt lässt sich ein Icon auswählen und als Darstellung
**Text**, **Icon** oder **Icon und Text** festlegen. Das Icon steht links vom
Text; reine Iconpunkte behalten ihren Seitennamen für Screenreader. Die
Iconsuche öffnet sich direkt unter dem Iconfeld; die Trefferliste ist scrollbar.
Das gewählte Icon erscheint neben dem Auswahlbutton; ohne Auswahl zeigt ein
Platzhalter dessen Position.
**Anzeigen** bestimmt, ob der Seitenlink in der gemeinsamen Navigation erscheint.
**Kiosk** blendet dagegen die CMS-Navigation beim Live-Aufruf dieser Seite aus.
Bei aktiviertem Kiosk zeigt der Dialog die direkte Live-URL mit Kopierfunktion.
Neue oder umbenannte Seiten und die Kioskeinstellung gelten live erst nach
Veröffentlichung; Kiosk ersetzt keine FHEMWEB-Zugriffskontrolle.

Mit **Seite löschen** entfernen Sie eine Seite einschließlich ihrer Widgets.
Bei belegten Seiten bestätigen Sie den Hinweis auf den Verlust der Widgets.
Wenn Sie Widgets behalten möchten, verschieben Sie diese vorher mit dem ⇄-Symbol
auf eine andere Seite. Die letzte Seite kann nicht gelöscht werden.
**Speichern** übernimmt die Löschung in den Entwurf; **Abbrechen** verwirft sie.
Die Liveansicht bleibt bis zum Veröffentlichen erhalten. Links auf die zu
löschende Seite müssen Sie vorher ändern oder entfernen.

Seit Version 1.10.0: Mit **Seite duplizieren** in der Seitenverwaltung
entsteht eine Kopie mit eigener Seiten-ID, Widgets und Layout. Sie wird erst
mit **Speichern** im Entwurf angelegt; die Live-Seite bleibt unverändert.

Seit Version 1.10.0: Das X am Widget entfernt es nach einer Bestätigung
direkt aus dem Entwurf. Die veröffentlichte Seite bleibt bis zur Veröffentlichung
des Entwurfs unverändert.

Alle Dialoge haben unten die Knöpfe **Speichern** und **Abbrechen**: Speichern
übernimmt die Änderungen als Entwurf und schließt den Dialog, Abbrechen verwirft
die Eingaben.

Widgets am Punktgriff oben rechts ziehen. Am markierten Griff unten rechts
Breite und Höhe ändern. Der Widget-Titel ist zugleich der interne Name in den
Verwaltungsdialogen; der Haken „Titel anzeigen“ im Widget-Dialog blendet ihn
auf der Kachel ein oder aus. Das Stiftsymbol öffnet direkt die Widgeteinstellungen
(einheitlich mit „Widget löschen“ zum Entfernen); das ⇄-Symbol verschiebt das
Widget auf eine andere Seite, wo es unterhalb der vorhandenen Inhalte einsortiert
wird. Bei der Navigation öffnet das Stiftsymbol deren Einstellungen. Auch die
Navigation ist verschiebbar und skalierbar. Änderungen werden automatisch **nur als Entwurf** gespeichert.
Erst **Datei → Entwurf veröffentlichen** ändert die Homepage.
Andere Widgets derselben Seite können beim Ziehen ausweichen; ihre neuen
Positionen werden gemeinsam gespeichert. Die Navigation gilt für alle Seiten:
Würde ihre neue Position dort kollidieren, wird die Änderung sichtbar abgelehnt
und das vorherige Raster wieder angezeigt.

Während der Speicherung sind weitere Änderungen gesperrt. Bei einer verlorenen
oder unklaren Antwort zuerst **Zustand erneut laden**, nicht blind wiederholen.
Einstellungen öffnen als kompakte
Dialoge; **Abbrechen** oder Escape schließt sie, bei ungespeicherten Änderungen
mit Rückfrage.

## Sicherheit: FHEMWEB absichern

Das CMS liest und schreibt über FHEMWEB. Ist FHEMWEB nicht abgesichert (FHEM meldet beim Start „WEB is not password protected“), kann jeder im Netz die CMS-Konfiguration ändern und Sollwerte setzen. Bitte vor dem produktiven Einsatz ein `allowed`-Device anlegen:

```text
define allowed allowed
attr allowed validFor WEB
attr allowed basicAuth <base64 von benutzer:passwort>
```

Das CMS speichert keine Zugangsdaten und erlaubt keine fremden Origins (kein CORS).

## Bedienung

### Dialoge schließen

Das X oben rechts schließt Dialoge, Widgetkarten und Vorschauen. Bei
verschachtelten Dialogen wird nur der vorderste geschlossen.

![Widgetdialog mit Vorschau und getrenntem Close-X](images/handbuch/widgetdialog-thermostat.png)

Vorhandene
Rückfragen zu ungespeicherten Änderungen bleiben bestehen; das X veröffentlicht
und verwirft keinen Entwurf automatisch. „Abbrechen“ und „Speichern“ behalten
ihre bisherige Bedeutung.

Die folgenden Beschreibungen betreffen vor allem das bisherige 48-Spalten-Format.
Im 12-Spalten-Format stehen im Bearbeitungsmodus separate Schaltflächen für Raster,
Seiten, Widgets, Navigation und Darstellung zur Verfügung. Änderungen werden als
Entwurf gespeichert und erst nach Bestätigung veröffentlicht. Die normale
Homepage zeigt Live, `?mode=preview` den Entwurf und `?mode=edit` den Editor.

- **Navigation:** Die Seite hat keinen Kopfbereich mehr; eine Überschrift schreiben Sie bei Bedarf selbst in einen Textbaustein. Die Navigation ist ein eigenes Widget und gilt auf allen Seiten gleich. Im Bearbeitungsmodus öffnet der Button `Navigation` (links in der Werkzeugleiste) einen Dialog: Ausrichtung horizontal oder vertikal, Seiten mit `+ Seite` anlegen, per Ziehen am ☰-Griff umsortieren, mit ✎ umbenennen und mit ✕ löschen (die letzte Seite kann nicht gelöscht werden). Beim Löschen einer Seite mit Widgets fragt der Dialog, ob die Widgets vorher verschoben werden sollen; wenn ja, wählen Sie je Widget eine Zielseite, Widgets ohne Zielseite („– löschen –“) werden mit der Seite gelöscht. Änderungen im Dialog gelten erst nach `Speichern`; `Abbrechen` verwirft sie. Im Layout-Modus lässt sich die Navigation wie jede Kachel verschieben und in der Größe ändern. Seiten sind per Link `#/<id>` aufrufbar.
- **Widgets:** `+ Widget` fügt eine Thermostat-Kachel oder einen Textbaustein hinzu. Das Zahnrad an der Kachel öffnet die Konfiguration. Beim Thermostat kann ein Hauptdevice oder ein einzelner Kanal gewählt werden. Genau dieses Device wird übernommen; bei einem Hauptdevice werden zusätzlich dessen Kanäle nach Readings durchsucht. Ein Gerätewechsel aktualisiert sofort die Reading-Auswahl im Dialog; Solltemperaturbereich und Betriebsarten ergeben sich danach aus den Set-Befehlen des neu zugeordneten Geräts. Erst „Speichern“ übernimmt die Änderung, „Abbrechen“ erhält die bisherige Konfiguration. Der Dialog filtert pro Spalte (Device, Alias, Typ, Raum). Unter dem gewählten Device steht – falls vorhanden – sein Alias. Die Thermostat-Kachel setzt die Solltemperatur (Bereich aus dem Gerät, 0,5-Schritte) und die Betriebsart (Auswahlfeld, nur wenn das Gerät sie anbietet); bei kleiner Kachel werden weniger Details gezeigt.
  **Darstellung der Thermostat-Kachel** (wie im Thermostat-Dashboard): kleiner Titel als Label oben links (kein Kopfbereich, keine Linie); darunter zwei Boxen „Isttemperatur“ und „Solltemperatur“ (Zahl groß, Einheit °C klein, unter der Solltemperatur der Schieber); unten eine Zeile mit Betriebsart-Auswahl (abgerundeter Metallic-Knopf mit Doppelpfeil), Ventilbalken mit Prozentwert (blau bis rot, weiße Marke) und Batterie-Symbol mit Zustand. Die Wert-Anzeige zeigt Icon und Wert mittig in der Kachel; ein gesetzter Titel steht als kleines Label oben links. Alle Kacheln haben einen dünnen Rahmen mit stark abgerundeten Ecken (Stil wie in FTUI); das Zahnrad sitzt klein oben rechts und ist nur im Bearbeitungsmodus sichtbar. Der Inhalt jeder Kachel sitzt oben an der Kante und ist kompakt gesetzt; überschüssiger Platz bleibt unten frei. Je nach Kachelform wechselt das Thermostat das Layout: breit und flach zweispaltig, hoch und schmal einspaltig (Ist-Box über Soll-Box, Modus/Ventil/Batterie am unteren Rand), sodass die Kachel möglichst ausgefüllt ist. Das Raster nutzt die volle Fensterbreite; Spaltenbreite, Abstand und Zeilenhöhe wachsen und schrumpfen gemeinsam, sodass Raster und Kacheln beim Ändern der Fenstergröße oder des Browser-Zooms flüssig mitskalieren. Erst unterhalb von ca. 40 rem Breite (stark hineingezoomt oder Handy) werden die Kacheln einspaltig untereinander gezeigt. Der gesamte Inhalt skaliert proportional zur Kachelgröße (Schrift, Boxen, Schieber), sodass er die Kachel ohne große Leerflächen füllt. Wird sie sehr klein, entfallen zuerst die Batterie, dann die untere Zeile, dann der Schieber und zuletzt die Titelzeile; ganz klein bleibt nur die Solltemperatur.
- **Navigationseinträge:** Im Navigations-Dialog öffnet ⚙ je Seite Beschriftung (Standard: Seitenname), Breite und Höhe in Pixeln. Ohne eigene Maße haben alle Einträge die Größe des größten Eintrags.
- **Textfarbe und Hervorhebung:** Im Editor Text markieren, `Farbe` öffnen, Farbe wählen und `Anwenden`; `Entfernen` nimmt die Farbe zurück.
- **Wert-Anzeige:** `Einfügen → Wert-Anzeige` zeigt ein Reading eines beliebigen Devices als große Zahl. Im Dialog wählen Sie das Device wie bei der Thermostat-Kachel über „Auswählen …“ (Suchdialog mit Filtern je Spalte), danach das Reading aus der Liste der Readings dieses Devices, optional ein Titel (steht klein über dem Wert), optional eine Einheit (Vorschläge wie °C, %, km, kWh – oder frei eintippen) und ein Icon aus dem Icon-Verzeichnis von FHEM (Filterfeld, Klick auf das Icon). Das Icon steht vor dem Wert, die Einheit dahinter. Ohne Wert erscheint „–“. Der Wert aktualisiert sich live.
- **Uhr / Datum:** Über `Einfügen → Uhr / Datum` wählen Sie eine digitale Uhr, eine digitale Uhr mit Datum oder eine Analoguhr. Sekunden, Datum und Wochentag lassen sich ergänzend einblenden. Die Anzeige verwendet die lokale Zeit des Browsers. Systemschrift und klare Kopfzeile folgen dem neuen Widget-Design; Textfarbe und Außenfläche übernehmen das Seitentheme einschließlich der gewählten Liquid-Glass-Transparenz.
- **Linkwidget:** Die Linkkacheln verwenden dezente transparente Teilflächen und eine klare Kopfzeile. Seitentheme und Glass-Einstellungen bleiben sichtbar; Linkziele, Bilder, Textposition und gespeichertes Linkraster ändern sich dadurch nicht. Auf Bildern bleibt der Text zur besseren Lesbarkeit weiß auf einem dunklen Overlay.
- **Einheitliches Widget-Design:** Alle vorhandenen Widgettypen verwenden jetzt klare, umbrechende Titel und das Seitentheme einschließlich Liquid-Glass-Einstellungen. Zusätzliche Flächen bleiben dezent transparent. Bei kleinen Kacheln sind Inhalte nötigenfalls intern scrollbar, statt unlesbar klein zu werden. Eigene HTML-/Textformatierungen, gespeicherte Raster und ausdrücklich gewählte Symbolfarben bleiben erhalten.
- **Solarwidget mobil und in Safari:** „Solar und Energiefluss“ wächst im responsiven Seitenlayout mit seinen Ertragskarten und Summen. Es hat dort keine interne Scrollbar; auf langen Seiten scrollen Sie wie gewohnt die gesamte Seite. Die unteren Stationen für Speicher, Haus und Netz haben auf schmalen und breiten Kacheln getrennte, gleich hohe Rahmen und ausgerichtete Leistungswerte. Der Ladestandbalken hat browserübergreifend einen eigenen Bereich unter der Speicherbeschreibung. Stromflusslinien enden vor den tatsächlichen Stationsrändern und werden bei Größenänderungen angepasst; die Netz-Speicher-Verbindung verläuft unterhalb der Stationen. Gespeicherte Desktop-Rastergrößen bleiben erhalten. Dach, Garage und Gartenhaus erhalten die Emojis der HTML-Vorlage.
- **Solarwidget einrichten:** Neu angelegte Widgets starten im Seitenraster mit 6 × 6 Feldern und eingeklappten Einzelanlagen und Verbrauchern. Bereits gespeicherte Größen und Einstellungen bleiben erhalten. Im Editor folgen auf die allgemeinen Einstellungen zuerst Erzeugung, Speicher und Hausverbrauch mit Einzelverbrauchern, danach Stromnetz und Erträge. Erklärungstexte erläutern die Felder.
- **Große Solarkacheln:** Vergrößern Sie „Solar und Energiefluss“ im Editor, verteilen sich Energiefluss und Ertragskarten über die verfügbare Höhe; die Summen stehen nahe am unteren Rand. Der Gesamtertrag jeder Ertragskarte steht als letzte Zeile unter „Jahr“. Auf herunterskalierten Seiten werden Erträge und Summen innerhalb der verfügbaren Breite besser lesbar dargestellt. Bei kleinen Kacheln bleibt der Inhalt scrollbar; mobile Kacheln wachsen weiterhin mit ihrem Inhalt.
- **Widget-Auswahl:** Die verfügbaren Widgettypen sind alphabetisch sortiert und zeigen neben ihrem Namen eine Vorschau mit Beispieldaten. Ein Klick auf das Vorschaubild öffnet eine größere Ansicht mit einer kurzen Beschreibung. Zum Einfügen weiterhin den Widgetnamen auswählen; die Vorschauen greifen nicht auf Ihre Geräte zu.
- **Schalter-Symbol:** Wählen Sie ein Icon; ein eindeutig benanntes An-/Aus-Paar wird automatisch verwendet. Gibt es kein eindeutiges Paar, zeigt das gewählte Symbol „An“ orange und „Aus“ in der Akzentfarbe des Themes. „Nur Symbol“ blendet auch einen zuvor für den Pin ausgewählten State aus, ohne die Auswahl zu löschen. Mit „Symbol + Beschriftung“ erscheint er wieder.
- **Automatische Zustands-Symbole:** Ohne selbst gewähltes Icon zeigen Schalter und Lichtkarten unterschiedliche Symbole für An, Aus und unbekannten Zustand. Kontakt-, Batterie- und Gerätestatuskarten zeigen passende Symbole für ihre erkannten Zustände; bei Temperatur, Luftfeuchtigkeit und eindeutig erkennbaren Batterie- und Kontakt-Readings erhalten auch Wert- und Sensor-Anzeigen automatisch passende Symbole. Bei der Temperatur kennzeichnen unterschiedliche Füllhöhen Werte unter 15 °C, 15 bis unter 25 °C und ab 25 °C; bei der Luftfeuchtigkeit unter 30 %, 30 bis 60 % und über 60 %. Batterie-Symbole unterscheiden bis 20 %, über 20 bis 60 % und über 60 %. Diese Bereiche sind reine Darstellungshilfen und keine medizinischen oder sicherheitstechnischen Bewertungen. Ein vorhandenes eigenes Icon bleibt erhalten und hat Vorrang. Die Batterieanzeige im Thermostat zeigt ebenfalls ein zustandsabhängiges Symbol. Unbekannte Werte werden nicht geraten; bei veralteten Daten bleibt die Kennzeichnung sichtbar.
  Bei Kontakt-, Batterie- und Gerätestatuskarten kann „Statustext anzeigen“ ausgeschaltet werden. Prozentwerte bleiben sichtbar, auch wenn der ergänzende Batteriewarntext ausgeblendet ist; unbekannte Werte bleiben sichtbar. Die Zustandsinformation bleibt für assistive Technik zugänglich. Vorschau, Karte und Pin verwenden dieselben Symbole; die Textoption gilt auch für Pins. Bei Schaltern steuert weiterhin „Nur Symbol“ beziehungsweise „Symbol + Beschriftung“ die Textanzeige.
- **Gerätestatus:** Gerätestatuskarten zeigen `opened` als „Offen“ und `closed` als „Geschlossen“, ohne daraus die Erreichbarkeit abzuleiten.
- **Beschattungskarte:** Über `Einfügen → Beschattungskarte` ordnen Sie explizit Device, Positionsreading und die Set-Befehle für Auf, Stopp, Ab und Position zu. Die Position wird nur über ein bestätigtes FHEM-Sliderangebot mit Mindestwert, Schrittweite und Höchstwert gelesen und geschrieben. Auf, Ab und Stopp erscheinen nur bei passenden Angeboten; unbekannte, veraltete oder offline gemeldete Werte sperren Fahrbefehle und zeigen den Zustand ausdrücklich. Stopp bleibt bei unbekannter Position verfügbar, wenn das Stoppangebot bestätigt ist. Vorschauen und Konfigurationsdialoge bleiben aktionsfrei.
- **Schalterkarten:** Licht- und Schalterkarten unterstützen wie Smart Cards einen optionalen Untertitel.
- **Schalterfarben:** Eigene Schalter-Icons verwenden im ausgeschalteten Zustand die Akzentfarbe des Themes und im eingeschalteten Zustand Orange.
- **Widgetplatzierung:** Neue Widgets werden im freien Layout mittig angelegt, im Raster möglichst mittig auf einem freien Platz. Bestehende Rasterwidgets werden dabei nicht verschoben.
- **Seitenvorschau:** Die Seitenvorschau im Editor und die Geräteansicht sind bedienbar: **Schaltaktionen wirken auf echte Geräte.** Die Vorschauen innerhalb von Widget- und Seiteneinstellungen bleiben dagegen aktionsfrei.
- **Untertitel:** In den Widget-Einstellungen kann ein optionaler Untertitel mit bis zu 64 Zeichen ergänzt oder wieder gelöscht werden. Er erscheint auch bei ausgeblendetem Titel auf der Kachel; ohne Eintrag wird kein Untertitel und keine ersatzweise Datenquelle angezeigt. Pins behalten ihre eigenen ausgewählten Angaben; der Untertitel erscheint im Hinweistext und für Screenreader sowie auf der geöffneten Kachel.
- **Einheitliche Symbole:** Statussymbole in Sensor-, Kontakt-, Batterie-, Geräte-, Raumklima- und beschrifteten Schalterkarten sowie in Wert-, Statussymbol- und beschrifteten Tasterwidgets verwenden bei gleicher Kartengröße dieselbe Größe. Titel, Untertitel und Werte der Smart Cards und Schalter passen in die getestete Standardkarte. Reine Symbolschalter und -taster nutzen weiterhin den verfügbaren Platz.
- **Solar und Energiefluss (Schema 5):** In der Widgetauswahl für neue Solarwidgets verfügbar. Es kombiniert ein rechteckiges Energieflussbild mit frei benannten Ertragskarten (z. B. Dach, Garage, Gartenhaus) und optionalen Gesamterträgen. Im Dialog kann alternativ die kreisförmige SolarFlow-Darstellung gewählt werden; die Vorschau reagiert sofort und die Ertragskarten bleiben darunter sichtbar. Bereits gespeicherte Widgets behalten ihre bisherige Darstellung. Im Dialog wählen Sie für jedes Reading Device und Reading separat; ein gemeinsames Device lässt sich als Eingabehilfe für alle Felder übernehmen. Bis zu acht Ertragskarten und insgesamt 20 verschiedene Devices sind möglich. PV-Leistung ist Pflicht; Haus, Netz, Speicher, Ladestand, Systemstatus sowie Erträge sind optional. Je Ertragskarte sind Gesamt, Stunde, Heute, Monat, Vormonat und Jahr zuordenbar. Nicht zugeordnete Felder bleiben ausgeblendet, fehlende Werte erscheinen als „–“, nicht als Null. Leistungsquellen verwenden W oder kW, Ertragsquellen Wh, kWh oder MWh. Standardmäßig sind Netzbezug und Speicherentladung negativ; Einspeisung und Laden positiv. Die Einheiten und Vorzeichen lassen sich wie unten beschrieben konfigurieren. Ohne Hausverbrauchsreading bleibt die Verbrauchswertanzeige standardmäßig ausgeblendet; nur der ausdrücklich gewählte Bilanzmodus berechnet einen Ersatzwert. Alte Einstellungen aktivieren diesen Modus nicht. Echte Messwerte einschließlich Null bleiben sichtbar. Unbekannte Leistungsbilanzen erzeugen keine animierten Ersatzflüsse. Animationen beachten „Bewegung reduzieren“. Bestehende HTML-Entwürfe werden nicht automatisch verändert oder ersetzt.

- **Solar-Quellenauswahl:** Beide Solardialoge laden die Geräteliste beim Öffnen neu. In jedem Quellenfeld stehen die Readings des ausgewählten Devices ohne Filter nach Gerätetyp oder vermuteter Bedeutung zur Auswahl. Vorschläge legen die Auswahl nicht fest. Neu angelegte Readings erscheinen nach erneutem Öffnen des Dialogs; die bestehenden Sicherheitsregeln für Device- und Reading-Namen gelten weiterhin.
  Beim neuen Widget werden bekannte Readingnamen automatisch zugeordnet, sofern genau ein PV-Device erkannt wird (auch bei Dummy-Devices). Bekannte Leistungsquellen, Ladestand und Status werden vorgeschlagen; `EnergyTotal` mit `statEnergyTotalHour/Day/Month/Year` liefert Summen, `Energy<Anlagenteil>` und passende `statEnergy<Anlagenteil>Hour/Day/Month/MonthLast/Year` liefern benannte Ertragskarten. Eindeutige zusätzliche Leistungsquellen dürfen aus anderen Devices stammen. Bei mehreren PV-Devices wählen Sie zuerst das PV-Device; dessen passende Readings werden dann vorbelegt. Das funktioniert auch bei **Gemeinsames Device für alle Felder wählen** und **Gerät zur Seite hinzufügen**. Mit **Freie Felder automatisch zuordnen** können Sie freie Felder später ergänzen; vorhandene und manuell geleerte Felder bleiben dabei erhalten. Das gemeinsame Device ausdrücklich neu zu wählen ordnet dagegen die Felder diesem Device zu. Beim bloßen Bearbeiten eines vorhandenen Widgets wird nichts automatisch ergänzt. Vorschläge vor dem Speichern auf Quelle, Einheit und Vorzeichen prüfen; unbekannte oder mehrdeutige Readings bleiben zur manuellen Auswahl frei.
- **Solar-Darstellung:** Neben FlowCards (bisheriges Layout) und FlowCircle (SolarFlow) stehen Luminous Core, Cockpit Tachos, Classic Hub und Busbar zur Auswahl. Die Ertragskarten bleiben bei jeder Darstellung sichtbar. Über **Darstellung im Live-Modus wechseln erlauben** lassen sich sechs auswählbare Miniaturen auf der Kachel freigeben. Die Auswahl wird für dieses Widget im jeweiligen Browser gespeichert; sie ändert weder den Entwurf noch die konfigurierte Standarddarstellung. Bestehende Widgets zeigen die Miniaturen erst nach ausdrücklicher Freigabe. Die farbigen Bänder und Richtungspfeile in Luminous Core kennzeichnen schematische Flüsse. Die Cockpit-Skala passt sich den aktuellen Messwerten an und wird angezeigt; fehlende Werte bleiben unbekannt.
- **Leistungseinheiten:** Für jede Leistungsquelle oder gemeinsam lässt sich „Automatisch (W / kW)“ wählen. Ein Reading mit `kW` wird in Watt umgerechnet; ein Reading mit `W` oder ohne Einheit wird als Watt interpretiert. Ungültige Werte bleiben unbekannt. Bestehende Einstellungen bleiben unverändert.
- **Mehrere PV-Erzeuger:** Im Bereich „Erzeugung“ lassen sich die erste Anlage benennen und zusätzliche Device-/Reading-Quellen mit eigener Einheit ergänzen. Ihre Leistungen werden zur PV-Gesamtleistung addiert; ein zusätzliches Gesamt-Reading würde dieselben Anlagen doppelt zählen. Ein Klick auf den PV-Summenknoten zeigt die einzelnen Anlagen; ein weiterer Klick klappt sie wieder ein. Optional wird pro Anlage die Nennleistung in kWp eingetragen; daraus wird ihre Auslastung berechnet. Bereits gespeicherte Nennleistungen bleiben erhalten. Die Gesamtauslastung erscheint nur, wenn für alle PV-Quellen Nennleistungen und gültige Messwerte vorliegen. Fehlt ein Wert, bleiben Gesamterzeugung und Energiebilanz unbekannt; es wird keine Teilsumme als Gesamtwert ausgegeben.
- **Hausverbrauch und Autarkie:** Optional kann der Hausverbrauch statt eines Readings aus PV, Netz und Speicher berechnet werden. Dazu müssen alle drei Messwerte verfügbar sein; unbekannte Quellen werden nicht als null angenommen. Die optionale Autarkieanzeige berücksichtigt den Netzbezug und zeigt bei unvollständiger oder nicht ausgeglichener Bilanz `–`. Ohne ausdrückliche Auswahl bleibt das bisherige Verhalten erhalten; alte `deriveHome`-Einstellungen aktivieren die Berechnung nicht.
- **Getrennte Netz- und Speicher-Readings:** Für Netz und Speicher lässt sich jeweils zwischen einem vorzeichenbehafteten Reading und zwei getrennten Readings wählen. Im getrennten Modus müssen Bezug und Einspeisung beziehungsweise Laden und Entladen jeweils zugeordnet und nicht negativ sein; pro Reading kann ein anderes Device und eine eigene Einheit gewählt werden. Fehlende, negative oder gleichzeitig in beide Richtungen positive Werte bleiben unbekannt. Die Vorzeichenwahl gilt nur für den Modus mit einem Reading. Beim Wechsel bleiben die anderen Zuordnungen erhalten.
- **Historie und Bilanz:** Die optional aktivierbare Historie lädt erst nach dem Öffnen der Ansicht über „Historie und Bilanz“ Werte über den bestehenden FHEM-Logdienst. Bis zu zwölf Serien können über Device, Reading, Bezeichnung, Farbe, Einheit und DbLog/FileLog-Quelle konfiguriert werden. Optional lassen sich Tageswerte für PV-Ertrag, Netzbezug, Einspeisung und Autarkie als echte KPI-Readings zuordnen. Zeitraum und Aggregation lassen sich in der Ansicht wechseln. PV-Unterknoten und Verbraucher-Unterknoten besitzen eigenständig konfigurierbare Startzustände; die Hauptknoten öffnen und schließen die Unterknoten. Ohne aktivierte Historie bleibt der Historie-Button unsichtbar und es entstehen keine Log-Abfragen.
- **Einzelverbraucher:** Mess-Readings können mit eigener Einheit und der Zuordnung „im Hausverbrauch enthalten“ oder „separater Zähler“ hinzugefügt werden. Ein Klick auf den Hausverbrauch zeigt die einzelnen Verbraucher und den verbleibenden Hausverbrauch; ein weiterer Klick klappt sie ein. Separat gezählte Verbraucher erscheinen nur einzeln und verändern Hausverbrauch und Bilanz nicht. Für den verbleibenden Hausverbrauch werden ausschließlich enthaltene Verbraucher abgezogen; fehlen dafür Messwerte, bleibt er unbekannt.
- **Feste Verbraucherleistung:** Alternativ zum Leistungs-Reading kann ein Schalt-Reading mit einer festen Leistung in Watt verwendet werden, etwa `3500` W für einen Heizstab. Die konfigurierbaren Ein- und Aus-Werte werden ohne Beachtung der Groß-/Kleinschreibung verglichen. Bei Ein gilt die eingetragene Leistung, bei Aus `0 W`; fehlende oder andere Zustände bleiben unbekannt. Die Anzeige kennzeichnet die feste Leistung, weil sie kein gemessener Momentanwert ist.
- **Einheiten und Vorzeichen der Energiequellen:** In „Solar und Energiefluss“ und „SolarFlow“ können Sie für PV, Haus, Netz und Speicher die Einheit W oder kW einzeln wählen. „Gemeinsame Einheit“ übernimmt die bisherige Einstellung des Widgets; bestehende Konfigurationen bleiben dadurch unverändert. Für Netz und Speicher legen Sie getrennt fest, was ein positiver Readingwert bedeutet. Standard bleibt Netz-Einspeisung beziehungsweise Speicher-Laden; bei umgekehrten Messwerten wählen Sie Bezug beziehungsweise Entladen. Kacheln und Pins zeigen Beträge ab 1.000 W in kW mit höchstens zwei Nachkommastellen, kleinere Werte in W mit höchstens einer Nachkommastelle. Das Info-Symbol öffnet **Messwerte und Quellen** mit Rohwerten, Readings und eingestellten Einheiten; im Solar-Energie-Konfigurator steht eine aufklappbare Momentaufnahme unter der Vorschauhilfe. Ungespeicherte Einstellungen werden dort berücksichtigt; FHEM-Readings werden nicht verändert. SolarFlow akzeptiert reine Zahlen sowie passende Einheitenanhänge (W, kW oder % beim Ladestand); unpassende oder ungültige Werte bleiben unbekannt.
- **Energiebilanz:** Eine Flussanimation erscheint nur, wenn PV, Haus, Netz und Speicher zugeordnet und verfügbar sind. Nicht konfigurierte oder fehlende Quellen gelten nicht als Null. Bei Abweichungen zwischen den Messwerten, etwa durch zeitversetzte Messungen, werden die tatsächlich zugeordneten Werte nicht verändert. Negative PV- oder Hauswerte gelten als unbekannt. Die Verteilung der angezeigten Flüsse ist schematisch und misst nicht die einzelnen Verbindungen.
- **Balkonkraftwerk mit Messsteckdose:** Bei **Gerät zur Seite hinzufügen** bieten auch Shelly-/MQTT-Geräte und andere Leistungsmesser „Solar und Energiefluss“ an. Erkannte Namen sind beispielsweise `power`, `powerActual`, `apower`, `ENERGY_Power` und kanalbezogene Leistungsreadings wie `power_0`. Eine eindeutige Leistung wird nach Ihrer Geräteauswahl als PV-Quelle vorgeschlagen; mehrere Kanäle erfordern Ihre Reading-Auswahl. Prüfen Sie Einheit und Vorzeichen. Energiezähler, Spannung, Stromstärke oder Leistungsfaktor allein werden nicht als PV-Leistung interpretiert. Ein normaler Verbraucher wird nicht automatisch zur Solaranlage; die automatische Einrichtung benötigt weiterhin ein PV-spezifisches Reading. Ohne Hausverbrauchsmessung wird kein Verbrauchswert angezeigt.
- **Status-Symbol:** Über `Einfügen → Status-Symbol` wählen Sie Device und Reading und legen Wert-Zuordnungen mit Icon und Farbe an. Nicht zugeordnete Reading-Werte erscheinen als Text; das Widget liest nur und sendet keine FHEM-Befehle.
- **Sensor-Karte:** Über `Einfügen → Sensor-Karte` wählen Sie ein Device und ein Reading sowie optional Titel, Untertitel, Einheit und Icon. Die kleine Vorschau unter den Einstellungen bleibt beim Scrollen sichtbar und zeigt Änderungen sofort, ohne sie zu speichern. Wenn keine Live-Daten vorliegen, zeigt sie den Stand aus der zuletzt geladenen Geräteliste. Veraltete Daten werden gekennzeichnet; fehlende Werte erscheinen als „–“. Sie ist rein lesend und sendet keine Gerätebefehle.
- **Fenster-/Türkontakt-Karte:** Über `Einfügen → Fenster-/Türkontakt-Karte` wählen Sie Device und Reading. `open`, `opened`, `auf`, `offen`, `geöffnet` und `geoeffnet` werden als offen, `closed`, `close`, `zu` und `geschlossen` als geschlossen erkannt; Groß- und Kleinschreibung spielt keine Rolle. Andere Werte, insbesondere `on`, `off`, `0` und `1`, müssen Sie bei Bedarf im Dialog ausdrücklich zuordnen. Eine eigene Zuordnung ersetzt die automatische Erkennung für den jeweiligen Zustand. Unbekannte oder fehlende Werte erscheinen als „Unbekannt“, veraltete Daten werden zusätzlich gekennzeichnet. Die Vorschau und Pins zeigen dieselbe Zustandsübersetzung; die Karte sendet keine Gerätebefehle. Prüfen Sie die Zuordnung mit Ihrem Kontaktgerät.
- **Batterie-Karte:** Über `Einfügen → Batterie-Karte` wählen Sie Device und Batterie-Reading. Bekannte Textwerte wie `ok` und `low` werden übersetzt; Prozentwerte mit `%` oder aus `batteryPercent` bzw. `batteryChargeLevel` erscheinen als Ladestand. Bis einschließlich 20 % erscheint zusätzlich „Batterie niedrig“. Andere Zahlen, etwa Spannungen in Volt, werden nicht als Prozent geraten, sondern als „Unbekannt“ angezeigt. Veraltete Daten werden markiert; Vorschau und Pin verwenden dieselbe Übersetzung. Die Karte sendet keine Gerätebefehle.
- **Gerätestatus-Karte:** Über `Einfügen → Gerätestatus-Karte` wählen Sie ein Device und dessen Erreichbarkeits-Reading. `alive`, `online`, `reachable` und `connected` werden als „Erreichbar“ angezeigt; `dead`, `offline`, `unreachable` und `disconnected` als „Nicht erreichbar“. Andere oder fehlende Werte bleiben „Unbekannt“. Die Anzeige beruht ausschließlich auf dem gewählten Reading und ist keine eigene Verfügbarkeitsprüfung. Veraltete Daten werden gekennzeichnet; Vorschau und Pin verwenden dieselbe Übersetzung.
- **Licht-/Schalter-Karte:** Über `Einfügen → Licht-/Schalter-Karte` wählen Sie ein Device mit den Befehlen `on` und `off` und das Zustandsreading. Dieses muss ebenfalls `on` bzw. `off` anzeigen. Die Karte schaltet nur bei bekanntem, aktuellem Zustand; vor jedem Schalten werden Device, Zustand und verfügbarer Befehl erneut geprüft. Bei unbekanntem oder veraltetem Zustand wird nicht geschaltet. Ein Pin öffnet zunächst die Karte; dort erfolgt das geprüfte Schalten. Die Vorschau im Dialog ist inaktiv und sendet keine Befehle. Testen Sie die Zuordnung vor der Nutzung mit Ihrem Gerät.
- **Raumklima-Karte:** Über `Einfügen → Raumklima-Karte` wählen Sie ein Device und dessen Temperatur-Reading in °C; ein Luftfeuchtigkeits-Reading desselben Devices ist optional und wird in Prozent angezeigt. Bei bekannten Readingnamen werden passende Quellen vorgeschlagen. Fehlende oder ungültige Werte erscheinen als „–“, veraltete Daten werden gekennzeichnet. Die inaktive Vorschau und Pins zeigen dieselben Werte. Die Karte ist rein lesend.
- **SolarFlow:** Bestehende SolarFlow-Widgets sind als veraltet gekennzeichnet und bleiben bearbeitbar; neue SolarFlow-Widgets können nicht mehr angelegt oder kopiert werden. Seiten mit SolarFlow lassen sich erst nach der Übertragung des Widgets duplizieren. Im aktuellen Widgeteditor überträgt **Zu Solar und Energiefluss übertragen** das Widget mit den gerade im Dialog gewählten Einstellungen in den Entwurf; Position, Sichtbarkeit, Pin-Auswahl und unterstützte Quellen, Einheiten und Vorzeichen bleiben erhalten. Nicht übertragbare Einstellungen werden konkret genannt und verhindern den Tausch. Im älteren Editor ist die Übertragung nicht verfügbar. Bei einem Device wählen Sie es einmal und danach nur noch die Readings für PV, Haus, Netz, Batterie und Ladestand; bei mehreren Devices wählen Sie für jede Station Device und Reading getrennt (höchstens 5 Devices). Die Darstellung skaliert mit der Kachelgröße und passt den Bildausschnitt an die sichtbaren Stationen an. Nur die PV-Leistung ist Pflicht; fehlt das Reading für den Hausverbrauch, bleibt dessen Wertanzeige ausgeblendet, ohne Netz- oder Batterie-Reading entfällt die Station. Es wird kein Ersatzverbrauch berechnet, auch nicht bei alten Einstellungen. Zugeordnete, aber fehlende Messwerte erscheinen als „–“; ein echter Nullwert bleibt sichtbar. Netzbezug und Batterieentladung sind standardmäßig negativ, Einspeisung und Laden positiv. Einheiten und Vorzeichen lassen sich wie oben beschrieben konfigurieren. Die Verbindungen sind immer grau und gleich dick; nur die Punkte zeigen den Fluss, Tempo und Punktanzahl wachsen mit der Leistung. Bei unbekanntem Hausverbrauch und unterhalb des Schwellwerts laufen keine Punkte. Bei der Einstellung „Bewegung reduzieren“ des Systems stehen die Punkte still. Das Widget liest nur.
- **Schieberegler:** Device, numerischen Set-Befehl und das Reading für den aktuellen Wert auswählen. Für FHEM-Slider werden Bereich und Schrittweite aus der Set-Beschreibung übernommen. Bei freien Set-Befehlen und zu großen Sliderbereichen Minimum, Maximum und Schrittweite selbst passend zum Gerät festlegen; gemeldete Gerätegrenzen bleiben verbindlich. Nicht jeder freie Set-Befehl nimmt Zahlen an: die Geräteanleitung beachten. Änderungen werden 1,5 Sekunden nach der letzten Bewegung gesendet.
  - *Voraussetzung für die Bedienung:* Der gewählte Set-Befehl muss entweder einen FHEM-Sliderbereich melden oder freie numerische Werte akzeptieren. Für freie Befehle ist ein eigener Bereich erforderlich; Wertelisten wie `desired-temp:5,5.5,…,30` werden nicht als Slider unterstützt.
- **Anzeigeinstrument:** Über **Einfügen → Widget hinzufügen → Anzeigeinstrument**
  ein Device und ein numerisches Reading wählen. Darstellung als Balken oder
  Halbkreis, Minimum, Maximum, Einheit und die beiden Verlaufsfarben sind
  einstellbar. Der tatsächliche Wert bleibt auch außerhalb des eingestellten
  Bereichs sichtbar; die Füllung endet am jeweiligen Rand. Fehlende oder
  nicht numerische Werte werden als „Kein gültiger Wert“ angezeigt. Bei
  bekanntem Offline-Zustand oder veralteten Daten erscheint ein Hinweis.
  Der Farbverlauf hat keine automatische Sicherheits- oder Warnbedeutung.
  Das Instrument liest nur und sendet keine Gerätebefehle; ein schreibender
  Rundregler ist noch nicht enthalten.

  ![Anzeigeinstrument als Balken und Halbkreis mit neutralen Beispielwerten](images/anzeigeinstrument/darstellung.png)
- **Diagramm:** `Einfügen → Diagramm` zeigt den Verlauf eines Readings als Liniendiagramm mit Min-/Max-Band sowie letztem, kleinstem und größtem Wert. Nach Auswahl des Devices bietet der Dialog die Readings an, die tatsächlich geloggt werden. Einheit, Standard-Zeitraum (24 Stunden, 7, 30 oder 365 Tage), Granularität (automatisch, Rohdaten, 15 Minuten, 1 Stunde, 1 Tag) und Datenquelle sind einstellbar; Besucher können Zeitraum und Granularität in der Kachel vorübergehend umschalten. Das Diagramm wird alle 5 Minuten aktualisiert.
  - *Datenquellen:* DbLog (Vorrang) oder FileLog, wie beim TemperatureCollector. Standardmäßig wird das erste passende DbLog- bzw. FileLog-Device verwendet; mit den Attributen `dbLog`, `fileLog` (Device-Name) und `historySource` (`auto`, `dblog`, `filelog`) am CMS-Device lässt sich das festlegen. Beim FileLog muss dessen Regexp das Reading abdecken.
  - *Grenzen:* höchstens 400 Punkte je Diagramm (längere Zeiträume werden zu Mittelwert, Minimum und Maximum zusammengefasst), Ergebnisse werden 30 Sekunden zwischengespeichert. Nur numerische Werte werden dargestellt.
  - *Seit 1.10.0:* DbLog-/FileLog-Verläufe und die Erkennung protokollierter Readings laufen in separaten Hintergrundprozessen. FHEMs Hauptschleife wartet nicht auf die Abfrage; Gerätebedienung und Automatisierungen können weiterlaufen. Identische laufende Anfragen werden zusammengefasst. Höchstens vier Worker arbeiten gleichzeitig; insgesamt sind bis zu 32 laufende oder wartende Aufträge vorgesehen. Ein Worker hat ein Zeitlimit von 20 Sekunden. Ladezustand, Fehler und Zeitüberschreitungen werden angezeigt; ohne verfügbare Hintergrundverarbeitung gibt es einen Fehler statt einer blockierenden Ersatzabfrage. CPU-, Datenbank- und Datenträgerlast entfallen dadurch nicht.
- **Tabelle:** `Einfügen → Tabelle` zeigt Readings in einer laufend aktualisierten Tabelle. Im Dialog wählen Sie zuerst, ob die Werte aus einem Device (Standard) oder aus mehreren Devices kommen: Bei einem Device wählen Sie es einmal und danach je Zeile nur noch das Reading; bei mehreren Devices wählen Sie je Zeile Device und Reading. Beim Umschalten bleiben die Zeilen erhalten. Optional blendet eine Summenzeile unter der Tabelle die Summe der numerischen Einzelwerte ein (Beschriftung Standard „Summe“, änderbar); die Einheit ist wählbar oder „Automatisch“ (nur wenn alle summierten Werte dieselbe haben); die Beschriftung kann auch ausgeblendet werden, dann steht nur der Wert da. Die Tabellenüberschrift lässt sich ganz ausblenden; die Überschrift der Wertespalte (Standard „Wert“, rechtsbündig) ist änderbar oder einzeln ausblendbar. Die Überschrift der Geräte-/Bezeichnungsspalte ist anpassbar; Readings bleiben intern und werden nicht als eigene Spalte angezeigt. Für jeden Wert können gängige Einheiten wie °C, km, m, %, W oder kWh sowie eine eigene Einheit gewählt werden. Als Name einer Zeile erscheint der FHEM-Alias, sonst der Device-Name; im Feld „Bezeichner“ lässt sich ein eigener Name vergeben.
- **Freies HTML:** Menü `Einfügen` → `Freies HTML` (Schema 5: **Einfügen → Widget hinzufügen**). HTML/SVG/CSS werden gegen Positivlisten geprüft: sichere Struktur einschließlich `<button>`, Tabellen, moderne Layouts, Animationen, Variablen, Filter, Bilder/Links sowie SVG mit lokalen Referenzen und numerischen Reading-Platzhaltern sind möglich. Schreibaktionen sind deklarativ über `set-device` und `set-cmd` auf `<button>`, `<div>`, `<span>` und `<a>` möglich; FHEM-Authentifizierung, CSRF-Schutz und Berechtigungen bleiben wirksam. `fixed` bleibt auf die Kachel begrenzt; `z-index` höchstens 100. URLs dürfen HTTP, HTTPS oder relative Pfade verwenden und werden auch als Reading live geprüft. Iframes haben keine Anbieterbeschränkung, aber eine feste Sandbox ohne Originfreigabe, Popups oder Topnavigation; Anbieter-/Browserregeln können Einbettungen trotzdem blockieren. Skripte im eigenen HTML, Formulare, native Eventhandler, `srcdoc`, aktive SVG-Inhalte und interne `data-cms-*`-Attribute (außer `data-cms-class` und den geprüften Bedingungsmarkierungen) bleiben gesperrt. Externe Ressourcen kontaktieren ihre Anbieter; eigene und importierte Styles können die Widget-Hülle beeinflussen, und importierte Stylesheets werden nicht rekursiv geprüft. Dialoghilfe und [PLATZHALTER.md](PLATZHALTER.md) beschreiben die Positivliste und Beispiele.
- **Taster:** Menü *Einfügen* → *Taster* (im Schema-5-Editor **Einfügen → Widget hinzufügen**). Device wählen und einen Befehl ohne Parameter (z. B. `toggle`, `on`, `up`) festlegen. Standardmäßig erscheint ein Symbol statt des Befehlstexts: Umschaltpfeile für `toggle`, An-/Aus-Symbol für `on`/`off`, sonst ein Tastensymbol. Unter **Darstellung** wählen Sie **Nur Symbol** oder **Symbol + Beschriftung**. Die optionale Beschriftung ersetzt den Befehlstext. Ein Klick in der Ansicht sendet unverändert den Befehl; im Bearbeitungsmodus wird nichts gesendet.
- **Schalter:** Menü *Einfügen* → *Schalter* (im Schema-5-Editor **Einfügen → Widget hinzufügen**). Device, Zustandsreading (meist `state`) und die Befehle für „An“ und „Aus“ wählen. Das Symbol selbst ist die Schaltfläche, ohne zusätzlichen Schieber; An, Aus und unbekannter Zustand sind unterscheidbar. Unter **Darstellung** können Sie zusätzlich Text einblenden (Standard An/Aus/Zustand unbekannt, eigene Beschriftung möglich). In der Ansicht schaltet ein Klick; im Bearbeitungsmodus wird nicht geschaltet.
- **Gemeinsame Symboldarstellung:** Auch vorhandene Schalter und Taster verwenden ohne explizite Einstellung **Nur Symbol**; gespeicherte Beschriftungen gehen nicht verloren und lassen sich wieder zuschalten. Widgettitel bleiben unabhängig davon sichtbar bzw. separat ausblendbar. **Icon wählen …** überschreibt das eingebaute Standardsymbol mit einem eigenen Icon. Im Icon-Picker setzt **Standardsymbol** bzw. **Standardsymbol / Vererbung** die Auswahl zurück. Beim Schalter gilt ein eigenes An-Icon auch für Aus, solange kein eigenes Aus-Icon gewählt wurde; ohne eigene Icons gelten die eingebauten Zustandssymbole. Standardsymbole benötigen keine nachinstallierten FHEM-Iconpakete.
- **Platzhalter suchen:** Im freien HTML (Knopf *Platzhalter suchen und einfügen …*) und im Textbaustein (Knopf `{{ }}`) suchen Sie ein Device und ein Reading und fügen den Wert ein; im Textbaustein lässt sich der Platzhalter per Klick nachträglich ändern und wie normaler Text formatieren (fett, kursiv, unterstrichen, durchgestrichen, Farbe, Hervorhebung). Details in [PLATZHALTER.md](PLATZHALTER.md).
- **Textbaustein:** WYSIWYG-Editor mit Fett, Kursiv, Unterstrichen, Durchgestrichen, Überschriften, Listen, Ausrichtung, Links, Tabellen und Bildern. Markieren Sie den gewünschten Text und wählen Sie die Formatierung; auch in Safari bleibt die markierte Stelle beim Bedienen der Werkzeugleiste erhalten. Für Textfarbe oder Hervorhebung wählen Sie unter **Farbe** den Farbwert und anschließend **Anwenden**. Bilder (PNG, JPEG, GIF, höchstens 3 MiB) werden hochgeladen oder aus bereits vorhandenen gewählt; ein Klick auf das Bild öffnet Position (links, Mitte, rechts, voll) und Alternativtext. Die Größe ändern Sie am grünen Ziehpunkt unten rechts am Bild: ziehen (das Seitenverhältnis bleibt erhalten, feinste Auflösung 1 % der Textbreite) oder den Ziehpunkt fokussieren und die Pfeiltasten nutzen. Der Text wird beim Einfügen und Speichern bereinigt, Skripte und fremde Bildquellen sind nicht möglich. Alte Markdown-Bausteine werden beim Bearbeiten umgewandelt.
- **Reading-Bedingungen (Schema 5/6):** Im Widgetdialog legt **Sichtbarkeitsbedingung hinzufügen** Regeln für die ganze Kachel fest. Im Texteditor markiert **Wenn …** eine Passage; im freien HTML umschließt **Bedingten Bereich einfügen / bearbeiten …** die Auswahl oder fügt an der Cursorposition einen neuen Bereich ein. Der Assistent bietet optional einen Sonst-Zweig und eine Vorschau mit aktuellen Werten. Setzen Sie den Cursor in einen bestehenden Bereich, um seine Bedingung erneut zu öffnen oder zu entfernen; beim Entfernen bleiben beide Texte erhalten. Bei einer absatzübergreifenden Textauswahl wird jeder betroffene Absatz separat markiert.
  Regeln vergleichen Text exakt mit `==`, `!=` oder `contains`; `<`, `<=`, `>` und `>=` benötigen endliche Dezimalzahlen. `regex` unterstützt Literale, `.`, `^`, `$`, `*`, `+`, `?` und die Escapes dieser Zeichen, jedoch keine Gruppen, Alternativen, Klassen oder Zähler.
  Jede Gruppe ist eine sichtbare Klammer mit eigener Verknüpfung UND, ODER oder XOR; XOR ist bei einer ungeraden Anzahl wahrer Einträge wahr. **NICHT** kehrt das Gruppenergebnis um und ermöglicht auch NAND, NOR und XNOR. Beispielsweise für `(A UND B) ODER C` erst A und B anlegen, **Alle Regeln in eine Untergruppe setzen**, außen ODER wählen und C hinzufügen. Einzelne Regeln lassen sich auch mit **Gruppieren** einklammern und mit **In Gruppe darüber** verschieben; Gruppen können verschachtelt oder aufgelöst werden. Beim Auflösen entfällt die Verknüpfung und Negation der Gruppe. Es gelten nur die sichtbaren Klammern, keine impliziten Operatorprioritäten.
  Ein fehlender oder ungültiger Wert ist unbekannt; dann erscheint weder Wenn noch Sonst, sofern nicht eine andere Regel das Gesamtergebnis bereits eindeutig bestimmt. XOR mit unbekanntem Eintrag und NICHT unbekannt bleiben unbekannt. Maximal 20 Regeln, 60 Knoten und 8 Ebenen einschließlich Regeln pro Bedingung sowie 200 Regeln und 4096 Regex-Musterzeichen pro Seite; ein Sonst-Zweig zählt mit.
  Bei `collapse` rücken Widgets nur in fließenden Layouts nach; feste Raster- und Freeformpositionen bleiben erhalten. `keep-space` lässt den Platz frei. Im Bearbeitungsmodus bleiben ausgeblendete Widgets zugänglich und sind gestrichelt markiert. Bestehende `data-cms-class`-Regeln, Platzhalter und deklarative Aktionen funktionieren unverändert.
  **Ohne Auswahl/manuell im freien HTML:** Cursor platzieren und **Bedingten Bereich einfügen / bearbeiten …** wählen; eine Markierung ist nicht erforderlich.
  Für direkt geschriebenes HTML gibt es zwei Möglichkeiten:

  **Einfache Zustandsklasse:** `Device:reading Operator Wert : Klasse`, zum Beispiel:
  ```html
  <style>.nicht-an { display: none; }</style>
  <div data-cms-class="Lampe:state!=on:nicht-an">Die Lampe ist eingeschaltet.</div>
  ```
  Die Klasse wird gesetzt, wenn `Lampe:state` nicht `on` ist. Dies ist eine
  CSS-Regel, kein Wenn-/Sonst-Bereich: Bei fehlendem Reading wird keine Klasse
  gesetzt und der Text bleibt sichtbar. Operatoren und weitere Beispiele:
  [Zustandsklassen](PLATZHALTER.md#zustandsklassen-bedingungen).

  **Echter Wenn-/Sonst-Bereich:** `data-cms-if` und `data-cms-unless` auf
  `div` oder `span`. Beide Attribute enthalten dieselbe Bedingung als
  hexadezimal kodiertes UTF-8-JSON, nicht als FHEM-/Perl-Ausdruck.
  Dieses direkt einsetzbare Beispiel prüft `Lampe:state == on`:
  ```html
  <div data-cms-if="7b226a6f696e223a22616e64222c2272756c6573223a5b7b22646576696365223a224c616d7065222c2272656164696e67223a227374617465222c226f70657261746f72223a223d3d222c2276616c7565223a226f6e227d5d7d">
    Die Lampe ist eingeschaltet.
  </div>
  <div data-cms-unless="7b226a6f696e223a22616e64222c2272756c6573223a5b7b22646576696365223a224c616d7065222c2272656164696e67223a227374617465222c226f70657261746f72223a223d3d222c2276616c7565223a226f6e227d5d7d">
    Die Lampe ist nicht eingeschaltet.
  </div>
  ```
  Der Sonst-Bereich ist optional. Bei unbekanntem Reading erscheinen beide
  Bereiche nicht. Zum Erzeugen eines eigenen Attributwerts können Sie dieses
  JavaScript **außerhalb des Widgets**, beispielsweise in der Browserkonsole,
  ausführen und die ausgegebene Zeichenfolge in beide Attribute kopieren:
  ```javascript
  const bedingung = {
    join: "and",
    rules: [{device: "Lampe", reading: "state", operator: "==", value: "on"}]
  };
  console.log(Array.from(new TextEncoder().encode(JSON.stringify(bedingung)),
    byte => byte.toString(16).padStart(2, "0")).join(""));
  ```
  `join` ist `and` oder `or`; `rules` enthält die Regeln. Device, Reading und
  Vergleichswert passen Sie vor dem Kodieren an. Der Vergleichswert ist immer
  eine Zeichenfolge, auch bei Zahlen (`value: "25"`). Für verschachtelte
  UND/ODER/XOR/NICHT-Bedingungen empfiehlt sich der Assistent. Skripte im
  HTML-Widget bleiben gesperrt; die Attribute werden beim Speichern validiert.
- **Zwei Einstiege am Device:** Beide Links öffnen ein neues Browserfenster. „CMS starten“ öffnet den Bearbeitungsmodus (`?mode=edit`). „Zeige Homepage“ öffnet die Seite ohne Parameter (Standard), also nur die fertige Seite ohne Kopf, Werkzeugleiste und Zahnräder. Die Seitennavigation und die Kachelwerte bleiben. Achtung: Das ist nur eine Ansicht und keine Zugriffssperre, wer `?mode=edit` an die Adresse hängt, kann bearbeiten. Schutz bieten nur `allowed` und FHEMWEB.
- **Vorschau:** Öffnet in einem neuen Fenster den aktuellen Entwurf so, wie die Seite nach dem Veröffentlichen ausgeliefert würde (ohne Bearbeitungsknöpfe). Der Entwurf wird bei jeder Änderung gespeichert, ein Neuladen des Vorschaufensters zeigt den neuesten Stand.
- **Kacheln verschieben und skalieren:** Im Bearbeitungsmodus ist das immer möglich (kein eigener Modus). Jede Kachel hat oben rechts nebeneinander die Symbole ⇄ („Widget auf andere Seite verschieben“), ⠿ („Widget auf dieser Seite verschieben“, Griff) und ⚙ („Widget konfigurieren“); Ziehen mit Maus oder Touch, oder Griff fokussieren und Pfeiltasten nutzen. Die Größe ändern Sie am Griff unten rechts der Kachel, der beim Darüberfahren erscheint (ziehen) oder mit Umschalt+Pfeiltasten am fokussierten Kachel-Griff. Position und Größe rasten im gewählten Raster ein (12, 24 oder 48 Spalten, siehe „Seite einrichten“). Was mit anderen Kacheln passiert, hängt von der Positionierung ab: Im Raster rutschen überlappende Kacheln nach unten, bei Fluss und Spalten ordnen sich alle neu an, bei Frei bleiben sie unberührt. Verdrängte Kacheln gleiten an ihren neuen Platz. Das Layout wird gespeichert. Der Konfigurationsdialog der Kacheln enthält keine Rasterfelder mehr. Der Knopf ⇄ oben rechts an jeder Kachel verschiebt sie auf eine andere Seite (unten angehängt, Konfiguration bleibt erhalten); das gilt für alle Widget-Typen. Auf schmalen Bildschirmen ist der Modus ausgeblendet.
- **Farbschema:** Im Bearbeitungsmodus unter „Datei › Seite einrichten …“ das Theme Forest Green oder Hell wählen. Die Auswahl gilt für das gesamte CMS-Device und wird mit dem Entwurf erst nach „Veröffentlichen“ auf der Homepage sichtbar.
- **Geräte-Vorschau:** Auch im Schema-5-Bearbeitungsmodus wählen Sie oben rechts ein Gerät (iPhone, iPad, Android oder Desktop-Auflösung). Der Entwurf erscheint in einem Rahmen mit der echten Bildschirmgröße und wird bei Bedarf verkleinert, damit er ins Fenster passt. Die Seite reagiert wie auf dem Gerät. Mit ⟳ wechseln Sie zwischen Hoch- und Querformat; „Vorschau: Aus“ oder Esc schließt die Ansicht.
- **Seite einrichten:** `Datei › Seite einrichten …` öffnet einen Dialog mit seitenübergreifenden Einstellungen: **Theme** (Forest Green/Hell; ersetzt die früheren Einträge im Menü „Ansicht“) und **Rahmen am Widget anzeigen** (ja/nein). Dazu kommt die **Positionierung** (mit Vorschau je Modus): **Raster** (feste Zellen, Überlappendes rutscht nach unten), **Fluss** (Reihenfolge links nach rechts mit automatischem Umbruch), **Spalten/Masonry** (lückenlos von oben nach unten) und **Frei** (beliebig platzieren, Überlappung erlaubt). Die **Rastergröße** (12/24/48 Spalten) bestimmt die Schrittweite beim Verschieben und Skalieren; bei „Frei“ gilt immer 48. Beim Wechsel werden alle Seiten umgerechnet, die Positionen bleiben im 48er-Raster gespeichert. Die Einstellungen gelten für alle Seiten und werden im Entwurf gespeichert (`theme`, `settings.showFrames`, `settings.layoutMode` = `grid`/`flow`/`masonry`/`free`, `settings.gridColumns` = 12/24/48).
- **Werkzeugleiste und Meldungen:** Die Leiste ist eine Menüleiste wie in klassischen Programmen mit den Menüs **Datei** (Seite einrichten …, Vorschau, Veröffentlichen, Entwurf verwerfen, Backups …, Daten löschen …), **Bearbeiten** (Navigation bearbeiten …), **Einfügen** (Thermostat-Kachel, Wert-Anzeige, Schalter, Taster, Freies HTML, Uhr / Datum, Status-Symbol, Tabelle, Schieberegler, Diagramm, Textbaustein) und **Ansicht** (Raster anzeigen, mit Häkchen) (sie schwebt oben links in Blau über der Seite, auf gleicher Höhe wie die Geräte-Auswahl rechts, und gehört nicht zum Inhaltsraster; Kacheln lassen sich bis ganz nach oben schieben). Meldungen (z. B. „Layout gespeichert“, Hinweis auf einen unveröffentlichten Entwurf) erscheinen als rotes Ausrufezeichen oben rechts; ein Klick darauf öffnet eine kleine Box mit den Meldungen (Klick daneben oder Esc schließt sie). Im Ansichtsmodus erscheinen nur akute Fehler.
- **Raster anzeigen:** Im Menü Ansicht blendet „Raster anzeigen“ das Raster des Seiteninhalts als Gitterlinien ein oder aus (wird im Browser gemerkt). Es erscheint nur im Bearbeitungsmodus und folgt der gewählten Rastergröße.
- **HTML-Livegestaltung (ab 1.11.0):** Numerische Inline-Styles wie `width:{{MeinElch:state_batteryChargeLevel|int}}%;` aktualisieren sich live. `data-value="{{Device:power|int}}"` und `data-state="{{Device:state}}"` ermöglichen CSS-Attributselektoren mit sicheren Textwerten. Sprungmarken `#id` und `:target` wirken innerhalb desselben Widgets, ohne CMS-Seitenwechsel. OpenStreetMap unterstützt numerische Koordinaten im Querystring von `/export/embed.html`, nicht direkt hinter der Domain. Ungültige Werte zeigen Hinweise; `map` akzeptiert `key=value` und `key:value`. Beispiele und Grenzen in [PLATZHALTER.md](PLATZHALTER.md).
- **Lokale Fahrzeugkarte (ab 1.11.0):** Ein HTML-Div mit `id`, `data-map="vehicle"`, `data-latitude`, `data-longitude`, `data-zoom="16"` und fester CSS-Höhe zeigt eine lokal bereitgestellte interaktive Karte mit weißem Automarker. Koordinaten dürfen Reading-Platzhalter sein. Standortwechsel zentrieren die Karte; normale Updates erhalten den selbst gewählten Zoom und Kartenausschnitt. OpenStreetMap-Kacheln bleiben externe Inhalte, die angefragten Kartenbereiche werden an den Anbieter übertragen. Beispiel in [PLATZHALTER.md](PLATZHALTER.md).
- **Wiederherstellen per Modul:** `set <CMS> restore` bietet die 20 neuesten Backups als Auswahlliste an.
- **Entwurf und Veröffentlichen:** Änderungen im Bearbeitungsmodus landen in einem Entwurf. „Zeige Homepage“ zeigt weiter den bisherigen Live-Stand. `Veröffentlichen` übernimmt den Entwurf als Live-Stand, `Entwurf verwerfen` löscht ihn. Es gibt einen gemeinsamen Entwurf pro Device. Speichert ein anderer Bearbeiter zwischenzeitlich, wird ein veralteter Speicherversuch abgelehnt, statt den neueren Stand zu überschreiben. Lade dann den aktuellen Stand neu und übernimm deine Änderungen erneut. Eine Bearbeitungssperre oder Anzeige, wer gerade bearbeitet, gibt es nicht.
- **Backups:** Jede Veröffentlichung sichert den bisherigen Live-Stand als Backup. `Backups` zeigt die Liste; ein Klick stellt den Live-Stand nach Bestätigung wieder her (der aktuelle Live-Stand wird vorher gesichert). Ein offener Entwurf bleibt dabei unverändert.
- **Unbekanntes Datenformat:** Meldet ein Schreibbefehl eine nicht unterstützte `schemaVersion` in Live-Daten oder Entwurf, werden Speichern, Veröffentlichen, Verwerfen und Wiederherstellen zum Schutz der Daten abgelehnt. Sichern Sie die Daten und verwenden Sie den zum Datenformat passenden CMS-Stand. Bei beschädigtem JSON können Sie einen Entwurf ausdrücklich verwerfen oder ein gültiges Backup wiederherstellen; beim Verwerfen geht der Entwurf verloren.
- **CMS-Daten löschen:** Unter `Datei → Daten löschen …` zeigt der Dialog die beiden betroffenen Device-Ordner sowie die Folgen. `Behalten` schließt den Dialog ohne Änderung, `Abbrechen` verwirft die Aktion. `Daten endgültig löschen` entfernt Konfiguration, Entwurf, Backups, Medien und Startseite; danach muss das FHEM-Device gelöscht oder FHEM neu gestartet werden.
- **Verbindungsabbruch:** Die Kachel zeigt die letzten Werte gedämpft mit „Veraltet seit …“, der Regler ist gesperrt. Nach Wiederherstellung der Verbindung wird sofort neu gelesen.

## Dateien und Daten

| Pfad | Inhalt |
|---|---|
| `<modpath>/www/fhem-cms/` | Gemeinsame Frontend-Dateien (werden durch `update` ersetzt) |
| `<modpath>/www/fhem-cms/<Device>/index.html` | Generierte Startseite (nicht bearbeiten) |
| `<modpath>/fhem-cms-data/<Device>/config.json` | Live-Konfiguration inkl. Backups (`config.json.<Zeit>.bak`) |
| `<modpath>/fhem-cms-data/<Device>/draft.json` | Offener Entwurf (nur vorhanden, solange nicht veröffentlicht) |

`fhem-cms-data` liegt außerhalb von `www` und wird nicht ausgeliefert. Das Betriebssystem-Konto von FHEM braucht dort Schreibrechte; empfohlen sind Verzeichnisrechte 0750 und Dateirechte 0640.

## Befehle

| Befehl | Wirkung |
|---|---|
| `get <CMS> url` | Pfad der Startseite |
| `get <CMS> config` | Konfiguration als JSON |
| `get <CMS> backups` | Liste der Backups |
| `get <CMS> draft` | Entwurf als JSON (ohne Entwurf der Live-Stand) |
| `get <CMS> status` | `{"draft":true|false}` |
| `get <CMS> logreadings <Device> [auto\|dblog\|filelog]` | Geloggte Readings eines Devices als JSON |
| `get <CMS> history <Device> <Reading> [24h\|7d\|30d\|365d] [auto\|raw\|15m\|1h\|1d] [auto\|dblog\|filelog]` | Verlauf eines Readings als JSON (Punkte `[Zeit, Mittel, Min, Max]`) |
| `set <CMS> config <Base64-JSON>` | Live-Konfiguration direkt speichern (wird validiert, mit Backup) |
| `set <CMS> draft <Base64-JSON>` | Entwurf speichern (ohne Backup) |
| `set <CMS> publish` | Entwurf als Live-Stand übernehmen (Backup des alten Stands) |
| `set <CMS> discard` | Entwurf verwerfen |
| `set <CMS> restore <Backupname>` | Backup wiederherstellen |
| `set <CMS> rebuild` | Startseite neu erzeugen (nach Updates der Frontend-Dateien; läuft auch bei jedem FHEM-Start) |
| `set <CMS> purge <CMS>` | Daten und Startseite endgültig löschen, danach `delete <CMS>` |

`delete <CMS>` allein lässt Daten und Startseite bewusst bestehen.

## Fehlerbehebung

| Symptom | Ursache und Abhilfe |
|---|---|
| Seite zeigt altes Verhalten nach Update | `set <CMS> rebuild` und Browser neu laden. Steht ein Proxy mit Cache davor, diesen umgehen oder leeren. |
| „Konfiguration konnte nicht geladen werden“ | `get <CMS> config` in FHEM prüfen; Rechte auf `fhem-cms-data`; Logfile ansehen. |
| „Speichern fehlgeschlagen: …“ | Meldung nennt den Validierungsfehler (unbekanntes Feld, doppelte ID, zu lang). |
| Kachel „Veraltet“ | Verbindung oder Rechte fehlen (HTTP 401/403/5xx). FHEMWEB-Anmeldung und `allowed` prüfen. |
| Live-Werte kommen nur alle 30 s | WebSocket-Inform ist nicht nutzbar, etwa bei einem Proxy ohne WebSocket-Weiterleitung. Das CMS bleibt mit HTTP-Polling bedienbar; für schnellere Updates WebSocket-Verbindung im Browser unter **WS** und Proxy prüfen. Das ist kein FHEMWEB-Longpoll-Fallback. |
| `update` entfernt gelöschte Dateien nicht | Bekanntes FHEM-Verhalten; veraltete Dateien unter `www/fhem-cms/` bei Bedarf von Hand löschen. |
| Startseite nicht neu erzeugt | Eine Datei ohne Modul-Marker wird nie überschrieben. Datei entfernen und `set <CMS> rebuild` ausführen. |

Für die noch nicht integrierte FCUI-Oberfläche lässt sich die Bereitstellung
der Bibliotheken separat prüfen: Im Browser unter dem FHEMWEB-Pfad
`fhem-cms/examples/fcui-check.html` öffnen, zum Beispiel
`/fhem/fhem-cms/examples/fcui-check.html`. Die Seite meldet Erfolg oder einen
Ladefehler. Sie ändert keine CMS-Daten und ersetzt keinen Test der späteren
Oberfläche.

## Fragen, Fehler und Ideen

Fragen, Fehler und Ideen bitte als [GitHub-Issue](https://github.com/stapetz/fhem-cms/issues/new/choose) melden. Issues sind öffentlich sichtbar und können von Suchmaschinen gefunden werden; bitte keine Passwörter, Tokens oder Adressen posten.
