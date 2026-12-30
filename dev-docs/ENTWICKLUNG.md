# Entwicklungsdokumentation

Diese Dokumentation richtet sich an Entwickler und KI-Agenten. Sie ist nicht für die Auslieferung an FHEM-Anwender bestimmt. Sie ist der zentrale Informationsraum für Projektziel, Anforderungen, technische Entscheidungen und Entwicklungswissen. Anforderungen dürfen und sollen hier im Entwicklungsverlauf ergänzt und angepasst werden.

## SAT-Widget: Sendungsinformationen (28.12.2026)

Die Infoansicht zeigt für SAT>IP und ENIGMA2 aktuelle und folgende Sendung mit
Start, Ende, Kurzbeschreibung und verfügbarer ausführlicher Beschreibung.
Bei SAT>IP liest der Stream EIT-Sendungsdaten einschließlich zusammengesetzter
erweiterter Beschreibungen; ENIGMA2 verwendet die entsprechenden Readings.
Nicht verfügbare Daten bleiben als solche kenntlich. Die Zeitstempel sind
absolute Zeitpunkte; Start und Ende werden einzeln in der lokalen Zeitzone des
FHEM-Servers formatiert, einschließlich Zeitumstellungen. Die Darstellung
übernimmt weder die Zeitzone des Senders noch die des Browsers.
ENIGMA2-Readings werden als UTF-8-Text verarbeitet; der DVB-Zeilenumbruch
U+008A wird in Beschreibungen zu einem normalen Zeilenumbruch. Die EPG-Antwort
verwendet ASCII-JSON-Escapes, damit FHEMWEB sie auch bei aktiver Kompression
nicht doppelt UTF-8-kodiert. Ungültige Texte werden ausdrücklich gemeldet.

Die kompakte Anzeige zeigt für aktuelle und folgende Sendung Titel und verfügbare
Serveruhrzeiten ohne Datum. Ein Fortschrittsbalken erscheint nur während einer
Sendung mit gültigem Start und gültiger Dauer und wird regelmäßig aktualisiert.
ENIGMA2 lädt die serverseitig formatierten Zeiten auch bei geschlossener
Infoansicht und erneuert sie bei Änderungen der relevanten Readings. Die
Infoansicht zeigt die Uhrzeiten kleiner vor dem Sendungstitel, darunter die
verfügbare Beschreibung, und lässt sich über X oder Escape schließen. Bei
ausreichender Breite stehen die Bedienelemente neben dem Sendernamen und der
Fortschrittsbalken endet vor den Kanaltasten; schmale Kacheln ordnen die
Steuerung darunter an. Das geöffnete Receivermenü enthält ausschließlich Senderauswahl
und Filter; Suche, Satellit, Typ, Qualität und FTA stehen bei ausreichender
Breite nebeneinander und umbrechen bei Bedarf.

## SAT>IP-Senderfilter und Suchlaufwünsche (27.12.2026)

In der Receiversteuerung stehen Typ, Qualität und FTA dauerhaft bei der
Sendersuche. FTA bleibt beim Fokuswechsel bedienbar; Qualität ist für Radio
sichtbar, aber nicht anwendbar. Die Datendienst-Checkbox im Suchlaufdialog steht
neben ihrer Beschriftung.

Die Schnellsteuerung zeigt Kanalwechsel, Lautstärke, Stummschaltung, Ein/Aus,
Tonspur, Senderinformationen und das Receivermenü auch bei geschlossenem
Receivermenü. Die Tonspurauswahl gilt für SAT>IP und ENIGMA2. ENIGMA2 liest
dazu die PMT des Originalstreams (Port 8001, ca. 10–15 Mbit/s bei HD) und
reicht dieselbe Verbindung weiter; MPEG-2- und HEVC-Sender laufen weiter über
den Transcoder ohne Tonspurwahl. Ohne Radio-Bouquet erscheinen nur Radiosender
der Satelliten aus den TV-Bouquets. Die
Senderinformationen zeigen vorhandene Programmdaten; ohne Messwerte erscheint
keine Angabe zur Empfangsstärke. ENIGMA2-Haupttuner-Messwerte werden nicht
angezeigt, weil sie nicht den unabhängig gestreamten Sender beschreiben. Die
Tonspurauswahl lässt sich mit Escape schließen. Der Export
der gespeicherten SAT>IP-Senderliste befindet sich in der Widgetkonfiguration.
Bei ENIGMA2 steuern Kanalwechsel und Ein/Aus die vom FHEM-Device angebotenen
Befehle; die Lautstärke verändert das lokale Videomedium. Fehlgeschlagene
Kanalwechsel behalten die bisherige Auswahl und melden den Fehler.
Die Suchlaufanzeige unterscheidet fehlgeschlagene Transponder zahlenmäßig von
Empfangshinweisen, die auch erfolgreiche Zuordnungen beschreiben können.

Für später vorgemerkt (Refs #417): Der Suchlauf soll wahlweise bestehende Listen
aktualisieren und ergänzen oder vollständig neu aufbauen; beim Ergänzen bleiben
Sender fehlgeschlagener und nicht gesuchter Transponder erhalten. Bei einem
unvollständigen Neuaufbau bleibt die bisherige Liste erhalten; ein Teilergebnis
darf nur nach ausdrücklicher Bestätigung übernommen werden. Hintergrundsuchlauf
und automatische receiverweite Senderliste werden nicht umgesetzt; die
bestehende ausdrückliche Bereitstellung von Receiverprofilen bleibt erhalten.

## SAT>IP-Suchlauf: PSI und Probe (27.12.2026)

Eine PMT-PID darf mehreren PAT-Servicekennungen zugeordnet sein. Der Scanner
fordert jede PID einmal an, ordnet aber jede empfangene PMT anhand ihrer
Servicekennung der PAT zu; eine fehlende PMT wird nicht aus der eines anderen
Senders ergänzt. Bei Änderung der PAT werden veraltete Zuordnungen entfernt.
Die Tonspurprobe wartet auf die PMT des gewählten Senders und ignoriert
gültige PMTs anderer Dienste auf derselben PID.

Die erste HTTP-Probe wartet höchstens fünf Sekunden auf eine gültige PAT oder
SDT. Nullpakete bestätigen weder eine Tabelle noch verkürzen sie diese Frist
oder verbrauchen das begrenzte PSI-Datenbudget. Nach einem HTTP-Fehler startet
der RTSP-Rückfall mit 400 ms nichtblockierender Verzögerung; währenddessen ist
der Suchlauf abbrechbar. Der Fehler bei fehlender PAT/SDT bleibt eine
Einzelwarnung mit unbekanntem Anschlussstatus, kein automatischer RTSP-Rückfall.

Die Messung am EyeTV zeigte bei 12032 MHz H und 12382,5 MHz H auch
HTTP-Fehler wegen unvollständiger NIT. Für einen aus einer vollständigen,
bereits positionsbestätigten NIT übernommenen Transponder bewahrt der Suchlauf
Quelle sowie Transport- und Originalnetzkennung. Sind am Zieltransponder PAT,
SDT und die erforderlichen PMTs vollständig, stimmen PAT-Transportkennung und
SDT-Originalnetzkennung mit der Herkunft überein und widerspricht keine
empfangene aktuelle NIT der Position, dürfen HTTP und RTSP nach Ablauf ihres
Sammelfensters die Sender auch ohne vollständige lokale NIT übernehmen. Dabei
erscheint ein Empfangshinweis. Widersprüchliche Transponderkennungen oder
Positionen bleiben Fehler; Starttransponder ohne Herkunft benötigen weiterhin
eine eigene vollständige aktuelle NIT. Nicht belegte Transponder werden nicht
erfunden; nur vollständige NIT-Tabellen liefern neue Kandidaten.
Die Ursache der fehlenden NIT und der tatsächliche Empfang der
Food-Network-Dienste sind nicht durch diesen Fix bestätigt.
Die HTTP-Fehlermeldung im FHEM-Log enthält nun die geprüften Tuningparameter.
Bei unvollständiger aktueller NIT nennt sie außerdem die Zahl empfangener und
erwarteter Sektionen (`0/0`: keine aktuelle NIT), Tabellenwechsel und das Ende
durch Zeitlimit, Datenlimit oder Verbindungsende. So kann eine spätere
Receiverprüfung die Ursache eingrenzen, ohne Positionen zu erfinden.
Der HTTP-Pfad wird nicht anhand des Gerätenamens ausgeschlossen und Pilot-
oder Roll-off-Werte werden nicht aus dem Sendernamen abgeleitet. Reale
Receiverprüfung nach Installation bleibt offen.

Die bekannten, nach Abhängigkeiten geordneten Umsetzungsstories stehen in der [Story- und Aufgabenliste](./STORIES.md). Diese Dokumentation beschreibt das Zielbild und die Anforderungen; die Storyliste verfolgt deren schrittweise Umsetzung.
Die Bestandsaufnahme und Gruppierung der Widget-Konfigurationsdialoge steht in
[WIDGET_DIALOGS.md](./WIDGET_DIALOGS.md) (Refs #165).

## Demo: Wertverlauf (27.12.2026, Refs #392)

Die Diagrammseite enthält eine Wertkachel mit aktiviertem 24-Stunden-Verlauf
für die simulierte Wohnzimmertemperatur. Die Demo verwendet ihre bestehenden
synthetischen Verlaufsdaten und vergrößert dafür nur die eigene Seitenfläche.
Bereits lokal gespeicherte Demoentwürfe bleiben erhalten; die neue
Standardkonfiguration erscheint nach dem vorhandenen Demo-Reset.

## Sensorkarten: Speichervertrag

Raumklimakarten können optional das Temperatur-Reading als Sparkline zeigen.
Vorhandene Karten ohne `showSparkline` bleiben unverändert; die Auswahl und der
Zeitraum werden als `showSparkline` und `range` gespeichert. Der Verlauf nutzt
die bestehende Historienabfrage und benötigt ein geloggtes Reading.
Sensor-, Kontakt-, Batterie- und Gerätestatuskarten bieten keinen Verlauf.
Der Browsertest `176_sensor_save_contract.html` prüft Anzeige, Vorschau,
Speichern und Deaktivieren; der zugehörige Test übergibt die erzeugten
Konfigurationen zusätzlich an die Perl-Validierung.

## Solar: Messbilanz ohne Warnung und Animationssperre (27.12.2026, Refs #412)

Nach ausdrücklicher Klärung entfällt der Hinweis „Energiebilanz weicht ab“
vollständig in SolarFlow und Solar/Energiefluss. Es gibt weder eine
20-Prozent-/10-Minuten-Regel noch eine zusätzliche Konfigurationsoption.
Gültige normalisierte Messwerte erlauben unabhängig von ihrer Bilanzabweichung
die bestehende Flussverteilung und Animation. Messwerte werden nicht umgeschrieben:
Der Verteiler begrenzt jede Verbindung auf vorhandene Versorgung und Nachfrage,
statt fehlende Leistung zum Ausgleich zu erfinden. Unbekannte/ungültige Quellen
bleiben getrennt mit dem bestehenden Hinweis sichtbar und ohne Flussanimation.
Bestehende Vorzeichen, Einheiten, Schwellwerte und reduzierte Bewegung bleiben
erhalten. Der interne Bilanzstatus bleibt diagnostisch verfügbar, steuert aber
nur noch bei `unknown` die Animationssperre. Bestandskonfiguration unverändert.

## Navigation: neue Seite konfigurieren und speichern (27.12.2026, Refs #411)

„Neue Seite erstellen“ ergänzt weiterhin nur eine lokale Dialogzeile, ohne
Speicheranfrage oder Veröffentlichung. Nach dem Neuaufbau der Zeilen erhält
das Seitentitelfeld der neuen Seite den Fokus mit `preventScroll`; anschließend
wird dieses Feld mittig in den sichtbaren Dialogbereich gescrollt, statt durch
die kurzzeitig verkürzte Liste am Dialoganfang zu landen.
Direkt beim neuen Seitentitel steht ein zugänglicher Statushinweis:
„Neue Seiten konfigurieren und dann den Dialog speichern. Noch nicht gespeichert.“
Der Hinweis bleibt beim lokalen Neuaufbau der Liste erhalten. Sein internes
Neuanlagekennzeichen wird nicht in die Konfiguration gespeichert.
Erst „Speichern“ überträgt die neuen Seiten in den Entwurf; Abbrechen behält die
bestehende Rückfrage zum Verwerfen ungespeicherter Änderungen bei.
Lokale Browserprüfung umfasst Desktop, 1115, 834 und 390 Pixel, Fokus,
sichtbare Eingabe/Hinweis, Speicherung/Abbrechen und keine Browserfehler.

## SDT-Klassifizierung und Senderfilter (26.12.2026, Refs #409)

CI-Korrektur vom 27.12.2026: Auch der RTSP/RTP-Integrationstest prüft die
vollständige Senderstruktur mit `type`, `quality` und echtem JSON-Boolean
`encrypted`; der bisherige Vergleich erwartete noch das alte Format.

SDT `0x42` auf PID 17 wertet `free_CA_mode` aus Bit 12 des Statusfeldes
als echtes JSON-Boolean `encrypted` aus. PMT-CA-Deskriptoren verhindern
zusätzlich eine falsche FTA-Kennzeichnung. Die Klassifizierung stammt
ausschließlich aus dem Service-Descriptor `0x48`, nicht aus Sendernamen:
`0x01/0x16` TV/SD, `0x19` TV/HD, `0x1f` TV/UHD, `0x02/0x0a`
Radio/Audio und `0x0c` Daten. Andere Service-Typen werden verworfen,
auch der bisher als TV akzeptierte Typ `0x11` gemäß diesem Auftrag.
Ungültige oder nach DVB-Dekodierung und Trimmen leere Namen werden verworfen.
Die gemeinsame DVB-Textdekodierung unterstützt die bereits für EPG vorhandenen
Zeichensätze; unbekannte Kodierungen werden nicht geraten.

**Bewusste Bestandsänderung:** Verschlüsselte Sender bleiben in neuen Listen
erhalten und werden nicht mehr vom Parser ausgeschlossen. Ihre tatsächlichen
vorhandenen PIDs werden gespeichert, fehlende Video-/Audio-PIDs nicht erfunden.
Wiedergabe und Tonspurproben sind im Widget und autorisierten Backend gesperrt,
bevor eine Receiververbindung geöffnet wird. Hinweis:
„Dieser Sender ist verschlüsselt (Pay-TV) und kann vom EyeTV Netstream 4Sat
nicht entschlüsselt werden.“ Datendienste sind ebenfalls nicht abspielbar.
`satipIncludeData` ist nach ausdrücklicher Klärung eine gespeicherte
Widgetoption (JSON-Boolean, Standard false), **kein** FHEM-Attribut.
Die Option wird an HTTP- und RTSP-Scanner sowie gemeinsame Receiverprofile
mit und ohne Senderliste weitergereicht. Änderung vor Suchlauf zuerst speichern.

Der Export `eyetv_channels.json` ergänzt `service_id`, `type`, `quality`
(SD/HD/UHD bzw. Audio) und das Boolean `encrypted`. Interne bestehende
Felder bleiben erhalten. Datendienste haben keine Qualitätsangabe.
Die direkte Receiver-URL enthält PID 0, 17, PMT und vorhandene Video-/Audio-PIDs;
PID 18 ist nur im tatsächlichen CMS-Wiedergabepfad für EPG erforderlich.
Alte unveränderliche Listen werden nicht verändert: Fehlende Qualität und
Verschlüsselung bleiben unbekannt (im Export null statt erfundener Werte).
Für neue Klassifizierung ist ein neuer ausdrücklich gestarteter Suchlauf nötig.

Korrektur #410 (27.12.2026): Direkt über dem Suchfeld und der Senderauswahlliste in der
Receiversteuerung, nicht im Kachelkopf, stehen kombinierbare Filter Alle/TV/Radio,
Alle/HD & UHD und Nur freie Sender (FTA). Satellitenfilter und Teilstringsuche
bleiben kombinierbar. Filter ändern keine aktuelle Senderauswahl und starten
keine Wiedergabe. FTA zeigt nur ausdrücklich `encrypted:false`; Altlisten mit
unbekanntem Status werden nicht als bestätigt frei dargestellt.
Die Filter erscheinen nur bei geöffneter Senderauswahl und sind vom Suchfeld
aus mit Umschalt+Tab erreichbar, ohne die Liste zu schließen.
Bestätigen einer Senderauswahl per Klick, Touch oder Enter startet die
Wiedergabe unmittelbar, auch wenn der Player vorher gestoppt war oder derselbe
Sender erneut gewählt wird. Ein bereits laufender gleicher Sender erzeugt
keinen zweiten Stream. Senderwechsel beendet den alten Player und startet
genau den gewählten Sender; überholte Auswahlfortsetzungen werden verworfen.
LR startet erst nach erfolgreichem FHEM-Senderbefehl, weiterhin genau ein
Befehl pro Bestätigung. Fehler, ungültige Auswahl, Pay-TV, Datendienste und
Settings-Vorschau starten keinen Ersatzstream. Browser-Autoplayblockaden
bleiben sichtbar; die Play-Schaltfläche bleibt als manueller Weg verfügbar.
HD/UHD erhalten kleine Textbadges, Pay-TV ein zugängliches Schloss und
dezente graue Schrift. Radio wird unabhängig vom eingestellten Listenfilter
am ausgewählten Sender erkannt und an ein echtes `<audio>`-Element im
kompakten Radiofeld angehängt, nicht an einen leeren Videoplayer.
Bestehende LR-Widgets bleiben unverändert; deren TV-/Radio-Metadaten fehlen weiterhin.
Echte EyeTV-/Safari-/iPad-Abnahme bleibt nach Update offen.

## DiSEqC, NIT und Satellitenexport (26.12.2026, Refs #407)

**Korrektur #408:** Einstellungen gehören in die Widgetoberfläche, nicht in
Attribute am CMS-Device. Das in #407 neu eingeführte `diseqcSources`-Attribut
wird nicht mehr registriert oder für Suchläufe ausgewertet. Vorhandene andere
CMS-Attribute bleiben unberührt. Ein eventuell noch gespeichertes
`diseqcSources` wird nicht ungefragt gelöscht.

DiSEqC-Quellen stehen als Checkboxen und automatische Vierquellenprüfung im
SAT-Widgetdialog. `satipSources` (Standard `1,2`) und `satipSatellites`
(Standard `[192]`) werden mit der Widgetkonfiguration gespeichert.
Eindeutige explizite Quellenlisten (beispielsweise `1,3`) und `auto` sind möglich;
`auto` prüft Quellen 1 bis 4, nicht alle Satelliten.
Nur im Widget ausgewählte Satelliten werden geprüft. Am bestehenden Multischalter
wurde 19,2° auf Quellen 1 und 3 gefunden; für dessen vollständige Prüfung muss
Stefan im Widget die automatische Vierquellenprüfung oder Quellen 1 und 3 wählen.
Quellenänderungen vor einem Suchlauf zuerst speichern und den Dialog erneut öffnen.
Ein laufender Scan behält die beim Start gespeicherten Quellen.

Gemeinsame Receiverprofile liegen in `fhem-cms-data/@sat-receivers/`, getrennt
von CMS-Verzeichnissen (kein gültiger CMS-Name, daher keine Verwechslung bei
der Administration/Bereinigung). Profile sind an die private Receiver-IP
gebunden und unveränderlich versioniert; maximal 256 Versionen je Receiver,
je maximal 1 MiB und 10.000 Sender. Alle berechtigten CMS auf demselben
FHEM-Server können verfügbare Versionen für ihren gespeicherten Receiver laden.
Neue Suchläufe bieten Senderliste und Sucheinstellungen als neue Version an.
Bereits bestehende Listen lassen sich ausdrücklich bereitstellen, ohne ihre
Originaldatei zu verändern; erforderliche neue Metadaten bekommen eine eigene
Profilkennung. Gespeicherte Receivereinstellungen können auch ohne Suchlauf
als ausdrücklich gekennzeichnetes Einstellungsprofil bereitgestellt werden.

`profiles` ist lesend; `settings`, `share` und `adopt` erfordern set-Berechtigung,
CMS-Zugriff und CSRF. Übernahme einer Senderliste kopiert einen unveränderlichen
Snapshot ins Ziel-CMS, damit bestehende Stream-/Listenbindungen erhalten bleiben.
Die Oberfläche übernimmt Quellen und Satelliten in ihren Entwurf.
Reine Einstellungsprofile ändern die vorhandene Senderlistenreferenz nicht.
Erst Widget speichern und veröffentlichen aktiviert die Auswahl.
Andere Widgets bleiben auf ihrer bisherigen Version. Kein automatischer
Listenwechsel, keine zweite Receiververbindung, keine fremde CMS-Konfigurationsänderung.
Gemeinsame Profile sind nicht Bestandteil einzelner CMS-Snapshots; übernommene
Senderlistenkopien und Widgeteinstellungen bleiben dagegen im bisherigen CMS-Datenbestand.

Die erste HTTP-Phase fordert `pids=0,16,17` an. Innerhalb von fünf Sekunden
muss eine gültige PAT oder SDT eintreffen; danach erhält die Tabellenphase
ihre normale Sammelzeit. Ohne gültige PAT/SDT wird nur diese Probe übersprungen,
ausdrücklich mit unbekanntem Anschlussstatus. Weitere Starttransponder werden
versucht; kein RTSP-Rückfall verlängert diese Probe. Ein Syncbyte beweist keinen
Satelliten. Die Zuordnung benötigt PAT/SDT und entweder die aktuelle
vollständige NIT `0x40` oder die oben beschriebene bestätigte NIT-Herkunft.
Vollständige NIT-other-Netzwerke (`0x41`, maximal 16) liefern weitere
Transponderkandidaten, ersetzen aber niemals die aktuelle NIT oder deren
Empfangsbestätigung. Unvollständige Tabellen werden nicht als vollständige
Transponderliste ausgegeben. Nur passende ausgewählte Ostpositionen werden
auf der bestätigten Quelle weiterverfolgt.

Neue Senderdateien enthalten zusätzlich `satellite` (`19.2E`, `28.2E` usw.)
und die vorhandene `src`. Alte Dateien bleiben lesbar; das Frontend erhält
die Satellitenbezeichnung aus der gespeicherten bestätigten Position.
Der Player bietet einen Satellitenfilter ohne Umschaltbefehl.
`Senderliste herunterladen` lädt ausdrücklich `eyetv_channels.json` je
veröffentlichtem Widget über den autorisierten Exportpfad herunter. Die
Exportfelder enthalten die Tuningdaten und die private Receiver-HTTP-
`stream_url` mit korrekter Quelle. Diese URL ist kein browserkompatibler
CMS-Proxy; für die Widgetwiedergabe bleibt der Same-Origin-Proxy maßgeblich.
Es gibt keine globale, automatisch überschriebene Exportdatei.

Externer `satellites.xml`-Fallback ist nach Stefans Entscheidung ein separater
Schritt. URL, Berechtigungen, Größenlimit und Importvertrag bleiben offen.
Reale DiSEqC-/Astra-28,2-Abnahme bleibt ausstehend.

## Astra-28,2-Suchlauf (26.12.2026, Refs #405)

Geräteabnahme zu #405: Die veröffentlichte Senderliste enthält Position und
Quelle je Sender, aber ausschließlich 19,2° auf Quellen 1 und 3. Der
Suchlaufzustand bestätigt vier fehlgeschlagene Astra-28,2-Proben auf 11778 V
(`RTSP-SETUP: RTSP-Verbindung wurde geschlossen`). Die Ursache des
Empfangsfehlers ist nicht bestimmt; der einzelne Starttransponder hat bislang
die NIT-Erschließung des gesamten Satelliten verhindert.
Zusätzliche Starttransponder für 28,2° auf Quellen 1–4: 11225 H,
DVB-S/QPSK, SR 27500, FEC 2/3 (Europa-Beam) und 10773,3 H,
DVB-S2/8PSK, SR 23000, FEC 3/4 (UK-Beam). Referenzen:
[KingOfSat Positionsliste](https://en.kingofsat.net/pos-28.2E) und
[BBC-Transponder](https://en.kingofsat.net/tp503), geprüft am 26.12.2026.
Nur ausgewählte Satelliten werden geprüft. Bestehende Listen werden nicht
automatisch verändert; realer Empfang dieser Referenzen bleibt abzunehmen.

## Letzten SAT>IP-Sender wiederherstellen (26.12.2026, Refs #406)

Der zuletzt gestartete SAT>IP-Sender wird zentral je CMS/Widget in
`sat-last-channel-<widget>.json` atomar gespeichert. Die POST-Aktion `remember`
benötigt set-Berechtigung und CSRF; Sender und Listenreferenz werden gegen
die veröffentlichte Konfiguration geprüft. Gespeichert werden Receiverhost
und Senderidentität (Quelle, Position, Frequenz, Polarisation, Service-ID),
nicht der nach erneutem Suchlauf veränderliche Listenindex.
Beim nächsten Live-Aufruf wird ein noch vorhandener Sender inklusive TV-/Radio-
Modus wiederhergestellt und die Wiedergabe versucht. Bei Browserblockade bleibt
der Sender ausgewählt und Play verfügbar; kein stummer Ersatzstart.
Der automatische Versuch erfolgt einmal je Widgetinitialisierung; ein
ausdrücklicher Stop wird durch spätere Senderlisten-/Statusupdates nicht aufgehoben.
Vorschauen bleiben nebenwirkungsfrei. Ohne gespeicherten Sender bleibt der
bisherige manuelle Erststart erhalten. LR verwendet weiterhin den aktuellen,
zentralen FHEM-Gerätezustand; dieser Ausbau betrifft direkte SAT>IP-Widgets.

## SAT>IP-EPG: Jetzt / Danach (26.12.2026, Refs #404)

Der laufende HTTP-Stream fordert zusätzlich PID 18 an. EIT present/following
für den gewählten Service wird CRC-geprüft und getrennt von den Medienpaketen
ausgewertet; die EIT-Pakete werden nicht an den Browserplayer weitergereicht.
Metadaten bleiben ausschließlich im begrenzten aktiven Streamzustand. Die
autorisierte GET-Abfrage `epg=now` am bestehenden Streamendpoint liest diesen
Zustand, öffnet keinen weiteren Receiverstream und bindet das Ergebnis an CMS,
Widget, Sender, Receiverhost und veröffentlichte Senderlistenreferenz.

Das Widget fragt während der Wiedergabe alle 15 Sekunden ab (acht Sekunden
Abfragezeitlimit). Stoppen, Senderwechsel und Entfernen beenden die Abfragen
und entfernen alte Sendungsinformationen. Aktueller und nächster Titel stehen
unter dem Video; Beginn, Dauer und die DVB-Kurzbeschreibung sind in der
Receiversteuerung zugänglich. Abgelaufene Ereignisse werden nicht als aktuell
ausgegeben. Fehlende EIT und Lesefehler werden ausdrücklich angezeigt und
stoppen das Video nicht. LR-Readings und Tonwahl bleiben unverändert.

Textdecoder: ASCII, explizites UTF-8, gültige ISO-8859-Selektoren und
lateinische ISO-6937-Akzentfolgen einschließlich Umlauten und scharfem S.
Weitere ISO-6937-Sonderzeichen werden derzeit ausdrücklich als nicht
unterstützt gemeldet, statt Zeichen zu raten. Erweiterte EIT-Beschreibungen,
vollständiger Programmführer und EPG ohne laufenden Stream sind nicht Teil
dieses Schritts. Reale EyeTV-/Safari-/iPad-Abnahme, insbesondere PID-18-Lieferung
und die tatsächlich verwendeten Textkodierungen, steht aus.

Kanban-Abgleich: Enigma2-Radioreferenzen werden backendseitig bereits in
TV- und Radiobouquets gesucht. Die LR-Senderliste im Frontend besitzt aber
noch keine eindeutige TV-/Radio-Kennzeichnung; #400/#401 bleiben deshalb offen.
Der lokal geprüfte Discovery-/Suchlaufdialog aus #403 ist bereit zur Abnahme.
Die komplette schrittübergreifende Abnahme aus #399 bleibt offen.

## SAT>IP-Erweiterung: Anforderungen

Die beauftragten Anforderungen und Freigabeschritte für die SAT-Receiver-Erweiterung
stehen in [SAT-RECEIVER-SATIP-SPEC.md](./SAT-RECEIVER-SATIP-SPEC.md).
Die Spezifikation beschreibt den Zielzustand, nicht bereits implementierte Funktionen.
Geräte- und Sendersuche werden im Widgetdialog bedient. Für SAT>IP ist kein
eigenes FHEM-Device nötig; das FHEMCMS-Backend auf dem FHEM-Server übernimmt
die Kommunikation. Enigma2 bleibt über sein FHEM-Device angebunden.
Ergänzte Anforderung vom 26.12.2026: Gespeicherte SAT>IP-Senderlisten sollen
zentral abgelegt und von mehreren Widgets und CMS gemeinsam genutzt werden
können. Bestehende widget-/CMS-bezogene Listen und Referenzen müssen dabei
abwärtskompatibel erhalten bleiben. Später soll zusätzlich zum Sendersuchlauf
der Import fertiger Senderlisten aus dem Internet möglich sein. Listenformat,
Quellen, Receiverzuordnung und Berechtigungen sind vor der Umsetzung zu klären;
beide Erweiterungen sind noch nicht implementiert.
Satellitenpositionen sollen anhand empfangener SI-Daten nachgewiesen und
andernfalls als unbekannt angezeigt werden; ein Signal allein bestätigt die
Zuordnung nicht. Die Checkboxen sind eine manuelle Auswahl, keine automatische
Erkennung angeschlossener Satelliten. Zur Auswahl stehen Astra 19,2° Ost,
Hotbird 13,0° Ost und Astra 28,2° Ost; Checkbox und Name stehen nebeneinander.
Nur ausgewählte Satelliten werden auf den SAT>IP-Quellpositionen 1 bis 4
geprüft. Weitere Transponder werden aus passender NIT übernommen. Bestehende
Senderlisten bleiben unverändert; es wird kein Suchlauf automatisch gestartet.
Der Suchlauf zeigt den aktuellen Zielsatelliten (keine Empfangsbestätigung),
Quelle, Frequenz und Polarisation sowie geprüfte Transponder und TV-/Radiozahlen.
Der Fortschrittsbalken bezieht sich auf die bisher bekannten Transponder; neue
NIT-Transponder können die Gesamtzahl erhöhen und den Balken zurücksetzen.
Fehlgeschlagene Einzelproben werden getrennt als Empfangshinweise gezählt;
die letzten fünf technischen Meldungen bleiben aufklappbar. Ein geschlossenes
RTSP-SETUP ist ein fehlgeschlagener Sitzungsaufbau, kein normaler Abschluss.
Es beendet nicht den gesamten Suchlauf; die Ursache ist damit nicht bestimmt.
Wenn keine Probe gelingt, bleibt der Gesamtfehler ausdrücklich sichtbar.
Für Astra 28,2° dient 11778 MHz V, DVB-S/QPSK, SR 27500, FEC 2/3 als
Starttransponder (Quellen: [SatExpat](https://en.satexpat.com/tp/28.2e/11778V)
und [Satellite Frequency](https://www.satellitefrequency.com/automatic-channel-scan-astra-28-2e-uk/),
geprüft am 26.12.2026). Empfang und NIT-Abdeckung am realen Receiver bleiben
abzunehmen. Schritt 1 beschränkt den Suchlauf zunächst auf DVB-S/S2;
DVB-C/T wird erkannt, aber ein entsprechender Suchlauf ausdrücklich als nicht
unterstützt ausgewiesen. Frequenzlisten und Empfangsparameter dafür sind offen.
Stefan wünscht für die SAT>IP-Wiedergabe keine zusätzliche Installation auf dem
FHEM-Server. Abweichend vom ursprünglichen ffmpeg-Entwurf wird für kompatible
HTTP-Receiver der MPEG-TS-Strom unverändert bezüglich Bild- und Tonkodierung
weitergereicht; eine Anpassung der PAT wählt das gewünschte Programm. Nicht
browserkompatible Codecs können damit nicht umgewandelt werden. Ein allgemeiner
RTSP-Wiedergabepfad für Receiver ohne HTTP-Streaming ist noch offen.
Ein isolierter Test mit dem EyeTV und dem Widget zeigte bei Das Erste HD
1280 × 720 Bildpunkte und messbares Audio. Bayern 1 scheiterte im verwendeten
Testbrowser am nicht unterstützten HE-AAC-Format; das Widget meldete den Fehler.
Die Tonausgabe auf Endgeräten und der vollständige FHEM-Proxy bleiben zu prüfen.
Gerätebefund vom 26.12.2026: Bei der direkten EyeTV-Wiedergabe von „Das Erste
HD“ meldet das iPad ein nicht unterstütztes Video- oder Tonformat; über das
LR-FHEM-Device funktioniert die Wiedergabe. Der untersuchte EyeTV-Stream enthält
H.264 und MPEG-1 Audio Layer II; der Player bezeichnet diese Audiospur als
`mp3`. Die PMT nennt zusätzlich eine AC-3-Spur. Ob das iPad diese über den
verwendeten MediaSource-Player wiedergeben kann, ist nicht geprüft. Die
gespeicherte Senderliste enthält aktuell nur die erste Audio-PID.
Stefan bestätigte nach Aktualisierung des laufenden Backends die Wiedergabe
von „Das Erste“ auf dem iPad und die Wiedergabe in Safari; der integrierte
Workspace-Browser unterstützt AC-3 weiterhin nicht.
Die Tonwahl für direkte SAT>IP-Receiver liegt nun im Live-Player, nicht im
Konfigurationsdialog. Vor dem Start liefert derselbe autorisierte Streamendpunkt
mit `audio=tracks` nach einer begrenzten PMT-Probe JSON mit
`{status:"done",tracks:[{pid,codec,language}]}` und schließt den Probe-Upstream.
Erkannt werden MPEG-Audio, AAC, AC-3 und E-AC-3; die ISO-639-Sprache wird nur
bei vorhandenem gültigem Deskriptor angezeigt. Die Codec-MIME-Prüfung des
Browsers dient der Vorauswahl, garantiert jedoch nicht jede Profil-/Layer-
Variante. Unbekannte Sprache und fehlende Browserunterstützung bleiben sichtbar.
Der Player bevorzugt unterstützte Spuren und merkt eine ausdrückliche Auswahl
je Widget nur in der laufenden Sitzung. Beim Senderwechsel wird die Kombination
aus Sprache und Codec bevorzugt, andernfalls erneut eine unterstützte Spur.
Bestehendes `satipAudio` bleibt gültig und wird als nachrangige Startpräferenz
gelesen; eine Player-Umschaltung verändert keine veröffentlichte Konfiguration.
Mit `audio=<pid>` validiert das Backend die Auswahl erneut anhand der PMT
und fordert Video-, Audio- und gegebenenfalls separate PCR-PIDs an. Die
ausgegebene PMT enthält nur die gewählte Audio- und gegebenenfalls Video-Spur.
DVB-Dolby erhält den vom Player erkannten Streamtyp `0x81` beziehungsweise
`0x87`; die Audiodaten bleiben unverändert. Fehlende ausgewählte Spuren führen
zu HTTP 422 ohne Rückfall. Bestehende Aufrufe ohne `audio` behalten ihr Verhalten.
Eine zusätzliche Serverinstallation oder Tonumwandlung erfolgt nicht.
Die SAT>IP-Senderauswahl bietet eine Teilstringsuche ohne Beachtung der
Groß-/Kleinschreibung direkt im einzigen Sender-Auswahlfeld mit gefilterter
Trefferliste. Pfeiltasten markieren Treffer, Enter oder Antippen bestätigt,
Escape oder Verlassen bricht ab; Suchen allein schaltet nicht um. Dieselbe
Senderwahl gilt auch für LR/Enigma2; erst die Bestätigung sendet den validierten
FHEM-Senderbefehl. Die Wiedergabe- und Tonpfade bleiben unverändert.
Stefan bestätigte die Live-Tonwahl nach dem Start des Videos
auch in Safari und auf dem iPad; dafür ist keine weitere Änderung nötig.
Bei nativer Vollbildrückkehr setzt das Widget eine vom Browser pausierte,
zuvor laufende Wiedergabe ohne Playerneustart fort. Eine ausdrückliche Pause
im Vollbild beziehungsweise eine schon vor dem Eintritt bestehende Pause
wird beibehalten. PMT, tatsächliche PID-Auswahl, Suchfilter und Vollbild-
Ereignisfolgen werden lokal mit gezielten Backend-/Browserfixtures geprüft.
Die neue Live-Tonwahl und native Vollbildrückkehr in Safari/iPad/iPhone müssen
noch am Gerät abgenommen werden; ein passendes lokales FHEM-Backend fehlt.
Ein zusätzlicher echter Vollbildversuch mit laufendem Video wird im lokalen
Headless-Browser mit `TypeError: not granted` abgelehnt und zählt nicht als
bestandener Vollbildtest.
Erster lokaler Backend-Baustein (Refs #402): `POST /fhemcms-sat-discover`
startet nach CMS-Berechtigungs- und CSRF-Prüfung einen asynchronen Auftrag;
`GET` fragt dessen Status ab (`cms`, `op=start|status`, optional `host`).
Die SSDP-Suche läuft zwei Sekunden im `BlockingCall`-Worker; Gerätebeschreibungen
werden nacheinander über `HttpUtils_Connect` nicht blockierend mit begrenzten
Lesevorgängen ohne Redirects abgerufen. Stefan hat diese Abweichung von der
ursprünglichen `HttpUtils_NonblockingGet`-Vorgabe freigegeben, weil dort kein
hartes Empfangslimit verfügbar ist. Bei manueller
IPv4-Eingabe werden `/description.xml` an Port 80 und 81 geprüft. Beschreibungs-
URLs müssen die private IPv4-Adresse des SSDP-Absenders verwenden.
Der XML-Parser weist DTDs und externe Entitäten ab, beschränkt die Auswertung
auf 64 KiB und prüft Namespaces sowie Tunerangaben. Dafür muss `XML::Parser`
auf dem FHEM-Server vorhanden sein; andernfalls meldet die Erkennung einen
Fehler. HTTP-Antworten sind inklusive Header und Chunk-Overhead auf 80 KiB
und die XML-Daten auf 64 KiB begrenzt. Die lokale SSDP-Probe fand den EyeTV
Netstream 4Sat, dessen echte Beschreibung isoliert erfolgreich ausgewertet
wurde. FHEM-Integration und vollständige Discovery sind nicht geprüft;
eine separate automatische Probe fehlt weiterhin.
Ein isoliert getesteter Baustein validiert Satellitenparameter und PIDs und
erzeugt daraus RTSP-Adresse und ffmpeg-Argumentliste für TV beziehungsweise
Radio. Er startet noch keinen Prozess und ist nicht an den Proxy angeschlossen.
Der Konfigurationsvalidator unterscheidet nun SAT>IP ohne FHEM-Device von
explizitem und bisherigem Enigma2. SAT>IP-Adressen müssen private IPv4-Adressen
sein; Tunerangaben und Medienmodus werden geprüft. SAT>IP-Streams werden bis
zur Veröffentlichung einer gespeicherten Senderliste abgewiesen.
Der Widgetdialog enthält eine als unvollständig gekennzeichnete Testoberfläche
für die SSDP- und manuelle IPv4-Erkennung. Ergebnisse zeigen Namen, Adresse und
Tuner und können als SAT>IP-Quelle in den Entwurf übernommen werden. Ein als
SAT>IP konfiguriertes Widget fordert keine FHEM-Devices an. Der Browser fragt den
asynchronen Status ab und bricht seine Abfrage beim Schließen des Dialogs ab;
ein bereits gestarteter Backendauftrag läuft bis zu seinem Abschluss weiter.
Beim ersten Test auf der FHEM-Instanz lieferte `XHR=1` auf POST-Anfragen eine
leere Antwort, weil FHEMWEB diese vor der Erweiterungsroute verarbeitet.
Ohne `XHR` und mit `cms` in der URL erreichte derselbe POST den Endpunkt; der
Netzwerkscan und die manuelle IP-Prüfung fanden den EyeTV Netstream 4Sat.
Bei der manuellen Prüfung meldete die zusätzliche Abfrage an Port 80 eine
Warnung über einen ungültigen HTTP-Header; die Beschreibung an Port 81 wurde
dennoch erfolgreich gelesen. Die Routingkorrektur gilt auch für Start und Abbruch
des Sendersuchlaufs. Der Dialog unterscheidet nun direkt zwischen FHEM-Device
und SAT>IP-Gerät; Netzwerksuche und manuelle Adresse stehen nur bei SAT>IP bereit.
Enigma2-Auswahl und -Speicherung bleiben bestehen.
Ein weiterer isolierter Baustein setzt MPEG-TS-Sektionen zusammen und prüft
PAT, PMT, SDT und NIT einschließlich CRC. Zum damaligen Stand verwirft er verschlüsselte Sender (durch #409 ersetzt) und
bestätigt eine Satellitenposition nur anhand passender Transport- und
Netzwerkkennungen. Nicht ausdrücklich als UTF-8 gekennzeichnete Nicht-ASCII-
Sendernamen werden noch nicht übernommen. Der Baustein ist mit synthetischen
Daten getestet. Ein separater, im BlockingCall-Worker vorgesehener RTSP/RTP-
Baustein prüft SETUP, PLAY und TEARDOWN sowie die empfangenen SI-Daten; ein
simulierter SAT>IP-Server bestätigt den Ablauf einschließlich Tunerfreigabe.
NIT-Deskriptoren liefern getestete Transponderparameter. Ein echter Suchlauf auf
der FHEM-Instanz scheiterte vor dem RTSP-Verbindungsaufbau an der Reservierung
des UDP-Portpaars. Der Suchlauf akzeptiert nun auch ungerade automatisch
vergebene Ports als RTCP-Port und reserviert den direkt vorhergehenden geraden
Port für RTP. Der erneute Gerätetest zeigte denselben Fehler: Die Perl-Laufzeit auf dem
FHEM-Server erzeugte den UDP-Socket zunächst ungebunden mit Port 0. Daher
bindet der Suchlauf einen solchen Socket nun ausdrücklich vor der Paarbildung.
Der EyeTV beantwortete seine
Gerätebeschreibung, setzte aber RTSP-Verbindungen an Port 554 bei SETUP und
OPTIONS zurück. Die Ursache ist nicht geklärt; ein echter Suchlauf wurde nicht
bestätigt.
Eine Rohsocket-Probe vom Entwicklungsrechner auf Port 80 bestätigte für den
EyeTV ein HTTP-200 mit `Content-Length: 0`, gefolgt von tatsächlichen MPEG-TS-
Daten. Mit den PIDs 0, 16 und 17 konnte der vorhandene Parser PAT, NIT und SDT
auswerten. Der Suchlauf verwendet nun zunächst einen nicht blockierenden
HTTP-Rohsocket in der FHEM-Selectliste und fordert anschließend zusätzlich die
ermittelten PMT-PIDs an. Er ignoriert `Content-Length: 0`, begrenzt die
empfangenen Daten, beendet den Transponderscan bei vollständigen Tabellen
vorzeitig und schließt bei Abbruch den Socket. Bei HTTP-Fehlern wird
der bisherige RTSP-Weg versucht. Der FEC-Wert wird aus der NIT übernommen;
Transponder ohne unterstützten FEC-Wert verwenden den RTSP-Rückfall. Roll-off
und Pilottöne sind für HTTP zunächst fest auf `0.35` beziehungsweise `off`
gesetzt und nicht für alle Transponder bestätigt. Ein isolierter Eventloop-Test
am EyeTV fand nach drei erfolgreichen Transpondern zwölf Sender und bestätigte
die Socketfreigabe beim Abbruch. Der zweite Quelleneingang lieferte eine NIT
für 28,2° Ost und wurde deshalb nicht als Astra bestätigt; der RTSP-Rückfall
wurde in diesem Test nur simuliert. Die Integration auf der FHEM-Instanz und
ein vollständiger Suchlauf sind noch nicht geprüft.
Der anschließende Suchlauf auf Stefans FHEM-Instanz fand 177 TV- und
97 Radiosender; die Suchlaufreferenz wurde im Widget gespeichert.
Der HTTP-Wiedergabepfad und die TV-/Radio-Auswahl sind lokal implementiert,
aber noch nicht auf der FHEM-Instanz mit Bild und Ton geprüft.
Die isolierte Suchlaufplanung verwendet als Referenzen Astra 11494 H,
DVB-S2/8PSK, 22000 und Hotbird 11054 H, DVB-S/QPSK, 27500; sie ergänzt aus
bestätigter NIT gelesene Transponder und vermeidet Duplikate. Quellen für die
Referenzparameter: [Astra](https://en.satexpat.com/tp/19.2e/11494H) und
[Hotbird](https://en.satexpat.com/tp/13.0e/11054H), abgerufen am 24.12.2026.
Die BlockingCall-Steuerung startet jeweils nur einen
Transponder-Worker, sammelt Teilfehler und unterstützt kooperativen Abbruch:
Der Worker erkennt das Abbruchsignal und schließt eine bestehende RTSP-Sitzung
mit TEARDOWN. Wartende BlockingCalls benötigen keine Tunerfreigabe. Der Endpunkt
`/fhemcms-sat-scan` prüft CMS-Berechtigungen und bei Änderungen den CSRF-Token.
Das Netzwerkziel stammt ausschließlich aus der gespeicherten Widgetquelle.
Nach dem Speichern des Receivers kann im erneut geöffneten Dialog ein
DVB-S/S2-Suchlauf für Astra und/oder Hotbird gestartet und abgebrochen werden.
Der Dialog zeigt Fortschritt, Fehler und Anzahl der gefundenen Sender (ab #409 auch Pay-TV); zum
Übernehmen der Ergebnisreferenz ist anschließend Speichern erforderlich.

Abweichend vom ursprünglichen öffentlichen Dateipfad legt der aktuelle
Teststand unveränderliche Senderstände privat unter
`fhem-cms-data/<CMS-Device>/sat-channels-<widgetId>-<scanRef>.json` ab.
Stefan hat diese private, versionierte Speicherung für den Teststand freigegeben.
Dies verhindert, dass ein Scan im Entwurf bereits veröffentlichte Senderlisten
überschreibt; `satipScan` verweist auf den gewünschten Stand. Nicht übernommene
und ältere Stände werden derzeit nicht automatisch bereinigt, insbesondere
weil Live-, Entwurfs-, Backup- und Wizard-Rollback-Referenzen berücksichtigt
werden müssen. Bereinigung beim Widget-Löschen ist noch offen. Der komplette
Ablauf einschließlich Abbruch ist bislang nur mit simulierten Servern und
Browser-Fixtures geprüft; ein FHEM-Gerätetest steht aus. Die Wiedergabe und
die separate automatische Satellitenprobe sind noch nicht implementiert.

## Network-Map: erster Testscan (Refs #365, #367, #371)

### Leerer Inventarzustand und FRITZ!Box-Hinweis (lokal, Refs #383)

Vor dem ersten Scan liefert FHEM `status: idle` mit leerem `scanToken`; auch
ältere abgeschlossene Inventare können keinen Token besitzen. Der Browser
akzeptiert diesen Zustand, weist aber ungültige Token und leere Token während
laufender oder fehlgeschlagener Jobs weiterhin zurück. Das konfigurierte CIDR
ist davon unabhängig. Die reale Antwort wurde lesend mit dem lokalen Frontend
geprüft, ohne einen Scan oder eine Geräteaktion auszulösen.

Ein gefundenes FritzSmart-Device erscheint über ein Info-Symbol oben rechts in
der Kartenfläche statt als breiter Hinweis. Das Modal fragt nach der
Verknüpfung; im Bearbeitungsmodus öffnet die Bestätigung den regulären
Widgeteditor mit geprüfter Vorauswahl. Erst dessen Speichern ändert den
Entwurf. Im Lesemodus bleibt der Hinweis informativ und bietet keine
schreibende Aktion; mehrere Kandidaten erfordern eine Auswahl.

Die FritzSmart-Mesh-Antwort wird auch für inventarisierte Geräte mit bestätigter
Mesh-UID genutzt. Das gezielte `lanDeviceInfo` wird erst beim Öffnen der
Gerätedetails für diese UID gelesen; bestätigte LAN-/WLAN-/Powerline-Typen
erscheinen dann als Routerinformation. Ein Mesh-Parent ohne MAC kann nicht als
manuelle MAC-Verbindung gespeichert werden; die Detailansicht erklärt diese
Grenze und zeigt den vom Router gemeldeten Typ. Die Web-UI-Erkennung zeigt
während der nutzerinitiierten Probe einen zentrierten Spinner im Gerätedialog.
Leere oder fehlgeschlagene Mesh-Antworten bei einem FHEM-Neustart lösen bis zu
drei kurze, begrenzte Wiederholungen aus; ein gespeicherter Widgetentwurf ist
dafür nicht erforderlich.
Bestätigte Diensteinträge auf einer Kachel sind direkte Links und verwenden den
konfigurierten sicheren Startmodus. Ein lokales Logo wird bevorzugt; ohne Asset
erscheint ein lokales App-Typ-Symbol, für reine Web-URLs ein Absprungsymbol.
Externe Logos werden nur über die bestehende ausdrückliche Freigabe geladen.
Statuswort und Statuspunkt stehen oben rechts, lange Namen werden gekürzt und
die Karten sind höher, damit Inhalte in ihrer Fläche bleiben.

Die Netzwerkkarte ist ein FCUI-Widget ohne FHEM-Geraetebefehle. Sie nimmt das versionierte
`network.json`-Geräteobjekt an; die Vorschau markiert ihre Beispieldaten, echte
Livekarten zeigen ohne Inventardaten einen Leerzustand. Karte, Zoom und Status
bleiben in einer Ansicht; eine separate Vergrößerungsansicht gibt es nicht.
Bestätigte Verbindungen stehen als kompakter, eingerückter Baum in einzelnen
Gerätezeilen; nicht zugeordnete Geräte folgen in einem getrennten Abschnitt.
Die Gerätezeilen sind höchstens 300 px breit, mit 40 px Zeilenabstand und
mindestens 70 px langen Verbindungsästen. Tiefere Bäume benötigen gegebenenfalls
zusätzliche Breite, um lesbare Gerätezeilen und Bedienflächen zu erhalten.
Geschwister und gleichrangige Wurzeln werden nach Namen und ID stabil sortiert;
bestätigte Beziehungen und die priorisierte Hauptbox bleiben unverändert.
Verbindungslinien und Legende bleiben auch sichtbar, wenn Widgetrahmen
ausgeschaltet sind; sie verwenden daher nicht die Rahmenfarbe `--cms-frame`.
Eine Hauptbox für den Internetzugang kann in den Widgeteinstellungen manuell
ausgewählt werden. Ohne manuelle Auswahl gilt die eindeutig anhand der IP
identifizierte FritzSmart-Datenquelle automatisch als Hauptbox. Dies ist eine
Annahme: Die Datenquelle kann in anderen Installationen auch ein Repeater sein.
Die Auswahl ist als manuelle Angabe beziehungsweise FritzSmart-Datenquelle
gekennzeichnet und erzeugt keine Verbindungen. Ein alleinstehendes ausgewähltes Gerät erscheint
vor den übrigen Gruppen; bestätigte Parent-Beziehungen bleiben unverändert.
Die Auswahl ist durchsuchbar. Alternativ bezeichnet „Wie FritzSmart-Datenquelle“
das Gerät, dessen IPv4-Adresse im aktuellen Snapshot eindeutig der FritzSmart-
Adresse entspricht. Bei fehlender oder mehrdeutiger Zuordnung wird keine
Hauptbox geraten. Bestehende manuelle Einstellungen bleiben erhalten und haben
auch dann Vorrang, wenn ihre gespeicherte Zuordnung nicht verfügbar ist.
IPv4-Adressen aus dem Snapshot ergänzen fehlende Inventar- und Detailadressen.
Die vollstaendige FRITZ!Box-Geraeteliste wird snapshotweise ausgewertet:
Verbundene Uplinks bestimmen Eltern nur bei eindeutigem Besitzer der Mesh-UID.
Mehrere oder fehlende Gegenstellen, widerspruechliche Rueckverbindungen und
Zyklen erzeugen keine geratenen Kanten. Manuelle Parents behalten Vorrang.
Die Reihenfolge der vom Router gemeldeten Links spielt keine Rolle. Mesh-UIDs
werden nicht snapshotuebergreifend als Identitaet gespeichert; beim Quellen-
oder Snapshotwechsel werden geladene Details verworfen und spaet eintreffende
Detailantworten ignoriert. Fuer den Verbindungstyp wird aus dem Snapshot nur
`ethernet` als LAN uebernommen; unbekannte Medientypen bleiben unbekannt.
Eine von FRITZ!OS als leere Zeichenkette gelieferte Verbindungsliste gilt als
fehlende Liste; andere ungueltige Strukturen werden weiterhin abgewiesen.
Mesh-Referenzen sind an die gewählte FritzSmart-Datenquelle gebunden. Ist die
Auswahl nicht verfügbar oder mehrdeutig, bleibt sie gespeichert, aber es wird
kein anderes Gerät als Hauptbox dargestellt.
Ein Gateway ohne bestätigte Kinder wird nicht allein wegen seiner Rolle als
Baumwurzel dargestellt. Die Karte scrollt vertikal und bei tiefen Bäumen oder
schmalen Ansichten bei Bedarf horizontal, damit die Bedienziele lesbar bleiben. Zoomknöpfe,
Strg/Cmd+Mausrad, Ziehen mit gehaltener Leertaste oder Shift und
Tastaturnavigation ändern nur den sichtbaren Ausschnitt, nicht gespeicherte
Gerätedaten.

Mausrad und Verschieben: Das Mausrad allein zoomt nicht. `#wheel` verschiebt
einen vergrößerten Ausschnitt (Shift+Rad seitlich) nur bis zum Kartenrand und
ruft nur dann `preventDefault()` auf; sonst scrollt der Browser `.map-preview`
und danach die umgebende Seite bzw. das Modal. `.map-preview` trägt deshalb
bewusst kein `overscroll-behavior:contain` (es blockiert in Chrome auch dann,
wenn die Karte gar nicht überläuft). Strg/Cmd+Rad zoomt um den Mauszeiger.
Leertaste+Ziehen nutzt `createSpacebarPan` aus `js/pan-gesture.js` wie die
Diagramme (Klassen `pan-ready`/`panning`); Shift+Ziehen bleibt erhalten. Ein
Klick nach einem Ziehvorgang oder bei gehaltener Leertaste öffnet keine
Details, und die Leertaste auf einem fokussierten Geräteknoten löst wie bei
Schaltflächen erst beim Loslassen aus.

Touch (Tablet/Smartphone, Refs #371): `createTwoFingerGesture(surface,
{start, move, end})` in `js/pan-gesture.js` meldet Fingermitte und
Fingerabstand relativ zum Start. Die Karte hält damit den Kartenpunkt unter
der Fingermitte fest (Verschieben) und teilt die Ausschnittbreite durch das
Abstandsverhältnis (Zoom, gleiche Grenzen wie die Zoomknöpfe). Ein Finger
bleibt dem Browser überlassen und scrollt nativ (`touch-action:pan-y`). Die
Geste beginnt nur, wenn genau zwei Finger auf der Karte liegen und das
Ereignis abbrechbar ist; läuft bereits ein natives Scrollen, entsteht keine
konkurrierende Geste. Ein dritter Finger oder das Abheben beendet sie, und
das Abheben öffnet 300 ms lang keine Gerätedetails. Geprüft mit
synthetischen Touch-Ereignissen in `t/166_network_map.html` und einmal mit
emuliertem Multi-Touch über das Chromium-DevTools-Protokoll (ein Finger
scrollt, zwei Finger verschieben und zoomen, Seite zoomt nicht mit). Nicht
geprüft: echtes Tablet und Safari/iPadOS.

Der erste manuelle Testscan ist absichtlich enger als das Epic-Zielbild:
Das Widget speichert sein Scan-CIDR in `subnet`; es muss ein ausgerichtetes
RFC1918-IPv4-Netz von `/24` bis `/30` sein. `set <CMS> scanNetwork live|draft
<widget-id>` liest dieses Feld serverseitig aus genau der benannten
Live-/Entwurfskonfiguration und startet genau einen
`BlockingCall`-Worker; pro Host wird eine leere UDP-Nachbarprobe gesendet und
anschliessend `/proc/net/arp` gelesen. Der Scan enthaelt keine TCP-/Port-/Dienstsuche,
keine automatische Wiederholung und keinen Scan beliebiger Routen. Fehlende
ARP-Eintraege werden nicht als offline interpretiert; Rollen und Verbindungen
bleiben unbekannt, bis sie belegbar oder manuell gepflegt sind. Die Resultate
werden atomar unter `fhem-cms-data/<Device>/network.json` gespeichert. Das ist
die einzige Inventarliste pro CMS-Device: Live und Edit lesen und bearbeiten
dieselbe Datei; Live-/Entwurfskonfigurationen liefern nur den jeweiligen CIDR.
Manuelle Anzeigenamen, Rollen, Parent-MACs und Verbindungstypen ueberstehen
Folgescans. Bestaetigte Parent-Beziehungen bilden eingerueckte Baumgruppen mit
orthogonalen Zweigen. FRITZ!Mesh-Eltern werden nur bei eindeutigen UID-, MAC- oder
IP-Belegen verbunden; direkte Mesh-UID-Beziehungen haben Vorrang und Zyklen werden
nicht gerendert. Ein FritzSmart-Name der exakten Form `PC-<MAC>` kann mit
einem Scan-Eintrag derselben MAC zusammengeführt werden, sofern die Zuordnung
auf beiden Seiten eindeutig ist und keine abweichende Router-MAC vorliegt.
Mehrdeutige oder nur teilweise passende Namen bleiben getrennt. Geraete ohne bestaetigten Parent bleiben in einem separaten
Abschnitt und erhalten keine erfundenen Kanten. Die Legende zeigt die
Muster fuer LAN, WLAN, Powerline und unbekannte Verbindungstypen sichtbar.
Dienstlogos erscheinen auf den Kacheln, wenn ein lokales Asset vorhanden ist;
ohne Asset bleibt ein lokaler Typmarker aus bestätigtem App-Typ oder Dienstname
sichtbar, ohne externe Abrufe. Kartenlinks reservieren eine 48-px-Touchflaeche
mit einem 40-px-Sichtsymbol. OpenWB, Apple-Geräte und Raspberry-Pi erhalten lokale
Hersteller-/Geraeteglyphen; externe App-Logos werden weiterhin nur bei freigegebenen
Abrufen geladen.
DNS oder eine IP-Endung werden nicht als Mesh-Beweis behandelt. Der Browser
fragt beim Laden nur diesen lokalen Status ab; aktive Probes erfolgen nach
manuellem Klick in Live oder Edit. Preview und Demo bleiben gesperrt.

Geräte-Metadaten aktualisiert `updateNetworkDevice` ausschliesslich in der
gemeinsamen `network.json`; die Backendvalidierung verlangt existierende MACs,
Parents und einen zyklenfreien Graphen. Ein Klick auf eine Karten-SVG-Gruppe
oeffnet den Detaildialog. Rolle, Hersteller, Status und bestätigte Zuordnung
stehen dort auch als Text; die Karte verwendet dazu passende Rollensymbole.
Der Dialog `[data-device-dialog]` folgt dem gemeinsamen Detaildialog (Volvo,
Wetter): `.detail-header` mit Titel, Zusatzzeile (Hersteller, IP, DNS-Name)
und dem gemeinsamen Schließen-X, scrollender `[data-detail-body]` mit Karten
aus `detailCardCss` und fester `.detail-footer` mit Schließen/Speichern. Der
Kopf wird in jedem Zweig gerendert, damit `installCloseButton` kein zweites X
ergänzt; während Speichern oder Web-UI-Erkennung bleibt der Dialog offen.
Auswahllisten mit dynamischen Optionen setzen `.selected` an den Optionen,
weil `.value` am `<select>` beim ersten Rendern vor den Optionen gesetzt wird
und sonst die erste Option (Rolle „Gateway“) angezeigt würde. Dasselbe gilt
für die FritzSmart-Auswahl im Konfigurationsdialog: Dort ersetzt das Laden
der Kandidaten die Option „(nicht verfügbar)“, wodurch ohne `.selected`
„Keine FRITZ!Box verknüpft“ erschien, obwohl die Verknüpfung bestand
(gespeichert wurde stets der Zustand, nicht die Anzeige).

Safari (Befund Stefan, 2026-12-14, Refs #371): Der Gerätedialog erschien
nur als Strich. Ursache: Der Dialog ist inhaltsabhängig hoch
(`height:fit-content`), Formular und `[data-detail-body]` hatten aber
`flex:1` (Basis 0) mit `min-height:0`. Chromium behandelt die Basis bei
unbestimmter Containerhöhe als Inhaltshöhe, WebKit nimmt 0, der Dialog
schrumpft auf seinen Rahmen. Beide verwenden jetzt `flex:0 1 auto`: Die
Höhe folgt dem Inhalt und schrumpft erst an `max-height`, dann scrollt der
Detailbereich. Im Dienstdialog überdeckte in WebKit zusätzlich das Iframe
(`height:100%` in einer Grid-Zeile) den Tab-Link; `.service-content` ist
jetzt eine Flex-Spalte. Regel für neue Dialoge: `flex:1` nur in Containern
mit fester Höhe. Geprüft mit Playwright-WebKit 1.47.2 (WebKit 18, in einem
temporären Ordner außerhalb des Repos, nicht Teil der CI): Vorher
Dialoghöhe 2 px, danach in WebKit und Chrome identische Maße; die ganze
Fixture `t/166_network_map.html` läuft in WebKit bei 1440, 820 und 390 px
durch (der synthetische Touch-Abschnitt entfällt dort, weil Desktop-WebKit
`Touch` nicht konstruieren kann). Echtes Safari bleibt Stefans Abnahme.

Alle drei Dialoge des Widgets teilen Rahmen und Feldform der übrigen
CMS-Dialoge (`--cms-border`, Radius 1rem, Felder .5rem, Ziele 48 px). Der
Dienstdialog `[data-service-dialog]` nutzt denselben `.detail-header`; der
Kopf steht immer im DOM, auch ohne aktiven Dienst, damit
`installCloseButton` kein zweites, überlagerndes X anhängt.
Während des Workers zeigt die Inlinekarte einen zentrierten Spinner.

Stand des Inventars (Refs #370): Online-/Offlineangaben stammen aus dem
letzten Scan. Die Zusammenfassung nennt deshalb unter der Gerätezahl
`meta.lastScan` als „Letzter Scan: TT.MM.JJJJ HH:MM“ und ab einem vollen Tag
das Alter („vor 3 Tagen“, `data-stale`); ohne gespeicherten Zeitpunkt steht
dort „unbekannt“. `scanAgeText()` ist exportiert und rein. FHEM liefert
Serverzeit ohne Zone, deshalb wird das Alter nur in ganzen Tagen genannt.
Beispieldaten zeigen keinen Scanzeitpunkt.

Geprueft sind Scopevalidierung, ARP-Fixtures, Workerstart/Timeoutstatus,
Persistenz sowie Browserbedienung auf Desktop und bei 390 px. Es wurde kein
echter FHEM-Netzwerkscan aus der automatisierten Testumgebung gestartet.

Reverse-DNS-Namen werden fuer ARP-Treffer innerhalb des expliziten CIDR im
BlockingCall-Worker ueber den konfigurierten Systemresolver ermittelt. Ein
Lookup ist auf 0,4 s, die DNS-Phase insgesamt auf 20 s begrenzt; erfolglose,
ungueltige oder ueberschrittene Lookups bleiben unbekannt und verwerfen nicht
den Scan. Erfolgreiche Namen speichern Quelle und Aufloesungszeit. Manuelle
`customName`-Werte haben in der Anzeige Vorrang vor DNS-Namen; die IP bleibt
als Sekundaerinformation sichtbar. Der Systemresolver kann DNS-Anfragen an
seinen konfigurierten Upstream weiterleiten.

FritzSmart ist als explizit verknuepfbare, read-only Mesh-Quelle integriert.
Die Quelle wird nur nach Auswahl im Widgetdialog abgefragt; die Aktualisierung
startet keinen Netzwerk- oder CIDR-Scan. Ein begrenzter `BlockingCall`-Worker
liest mit dem bestehenden FritzSmart-Zugang die vollstaendige `landevice`-Liste
(vor FRITZ!OS 8.10 `generic?ui=landevice`, ab 8.10 `generic/landevice`). Der
FHEM-Hauptprozess wird nicht durch diese Abfrage blockiert. Der Snapshot
enthaelt ausschliesslich die fuer Identitaet und Verbindungen benoetigten
Felder; die Ausgabe ist auf 512 KiB, 2048 Geraete und 8192 Verbindungen
begrenzt. FHEMWEB prueft bei jedem Abruf die Rechte fuer CMS und FritzSmart.
Ergebnisse bleiben 60 Sekunden, Fehler 300 Sekunden im Arbeitsspeicher;
dies begrenzt auch erneute Anmeldeversuche. Sitzungsupdates im Kindprozess
gelangen nicht zum FritzSmart-Hauptprozess. Der Worker unterdrueckt dessen
Rohdaten- und Sitzungsprotokolle und meldet stattdessen begrenzte Fehlercodes.
Unter Windows ist dieser Worker nicht verfuegbar. Nur bei einem aelteren
FHEMCMS ohne den Snapshot-Befehl wird die bisherige `meshInfo`-Tabelle mit
sichtbarem Hinweis auf moeglicherweise unvollstaendige Daten verwendet; andere
Fehler loesen keinen stillen Fallback aus. Der alte HTML-Parser begrenzt die
Antwort auf 128 KiB und 256 Eintraege. Mesh-Clients werden nur bei eindeutigem
normalisiertem Host-/Anzeigenamen einer Inventaradresse zugeordnet. Parent-Links
entstehen nur ueber eindeutige Mesh-UID-Zuordnung. Ein FRITZ!Box-Host wird anhand
der Routerquelle markiert; die AP-Rolle benoetigt FritzSmart-Server- und
Herstellerbeleg. Router-only Mesh-Eintraege bleiben im gemeinsamen Baum sichtbar,
auch wenn kein ARP-/FHEM-IP-Match existiert. Erst beim Öffnen eines solchen
Knotens fragt `lanDeviceInfo` genau dessen bereits bekannte UID ab; MAC, IPv4,
Name, Status und `DEVTYPE` werden begrenzt validiert und nur im Browser gehalten.
`DEVTYPE=lan|wlan|plc` unterscheidet LAN, WLAN und Powerline im Baum. Unbekannte
oder mehrdeutige Zuordnungen bleiben offen. Es gibt weiterhin keine
automatische Port-/Dienstsuche, kein mDNS und keine automatische Hostsuche.

Bestehende FHEM-Devices werden im Gerätedetail zusätzlich read-only über eine
Allowlist validierter MAC-, IPv4- und Hostnamefelder zugeordnet. Verglichen
wird nur normalisiert und exakt; Teilstrings oder dynamische Reading-Namen wie
`mac_...` sind keine Identität. Mehrere FHEM-Treffer oder ein Identitätswert,
der mehreren Inventargeräten gehört, werden als mehrdeutig gezeigt. Die Liste
wird erst beim Öffnen eines Gerätedetails geladen und nicht in `network.json`
gespeichert. `type` und Zustand erscheinen nur, wenn FHEM sie liefert.

Der Button „Netzwerkdokumentation herunterladen“ rendert `network.json`,
bestätigte Topologiekanten, FritzSmart-Details und bereits geladene FHEM-Matches
als Markdowndatei. Tabellenzellen maskieren Markdown-/HTML-Sonderzeichen;
Unbekanntes und Mehrdeutiges bleiben sichtbar. Der Export ist lokal, read-only
und führt keine Dienstsuche aus.
Gerätenamen sind fremde Daten (Reverse-DNS, Router, Nutzereingabe). Damit
eine in eine Tabellenkalkulation übernommene Tabelle keine Formel ausführt,
maskiert `markdownCell` zusätzlich ein führendes `=`, `-` oder `@` (ein `+`
ist bereits maskiert); in Markdown bleibt die Darstellung gleich. Die
Dienstspalte nennt je Dienst Startmodus und Herkunft („automatisch erkannt“
oder „manuell eingetragen“). Refs #375.

Dienste eines Inventargeräts haben das Schema `id`, `name`, `url`, `openMode`
(`tab|modal|smart`) und `confirmed: true`, optional ergänzt um die
Erkennungsmetadaten `appType`, `serverSoftware`, `embeddable` und `faviconUrl`.
Andere Felder weist `FHEMCMS_NetworkServicesValidate` ab; ein `customUrl` gibt
es nicht, `url` ist die vom Nutzer gepflegte Adresse. `smart` öffnet den
Dialog nur bei `embeddable: true`, sonst einen neuen Tab. Wird die URL eines
Eintrags geändert, verwirft der Dialog dessen Metadaten und die Bestätigung.
`faviconUrl` wird nur gespeichert, nicht geladen: ohne Klick ruft der Browser
weiterhin keine Geräteadresse auf.
Mixed Content (Refs #372): `serviceLaunchMode(service, pageProtocol)`
bestimmt den tatsächlichen Start. Läuft das CMS über HTTPS und ist die
Dienst-URL `http:`, würde der Browser das Iframe blockieren; der Dienst
öffnet dann unabhängig vom Startmodus in einem neuen Tab, und der Eintrag
kündigt das an. `pageProtocol` ist eine Komponenten-Eigenschaft (Standard
`location.protocol`), damit der Fall ohne HTTPS-Testserver prüfbar ist.

Einbettungsbeleg (Refs #372, umgesetzt nach Empfehlung, 2026-12-14):
`serviceTabReason()` nennt den Grund, aus dem ein Dienst trotz „Dialog“
oder „Smart“ in einem neuen Tab öffnet, und der Eintrag zeigt ihn als
`[data-service-tab-hint="mixed|blocked|unknown"]`:
- `mixed`: HTTP-Dienst in HTTPS-Ansicht (siehe oben).
- `blocked`: `embeddable: false`, die Seite lehnt das Einbetten ab; gilt
  auch für „Dialog“, weil der Dialog leer bliebe.
- `unknown`: „Smart“ ohne Beleg. Unbekannte Einbettbarkeit gilt als nicht
  einbettbar; `smart` öffnet den Dialog nur noch bei `embeddable: true`.
„Dialog“ bleibt bei unbekannter Einbettbarkeit die ausdrückliche Wahl des
Nutzers und öffnet den Dialog mit Tab-Fallback.

Die Herkunft ist je Dienst sichtbar (Refs #368): Einträge mit
Erkennungsmetadaten tragen „Automatisch erkannt“ (`[data-service-meta]`),
alle übrigen „Manuell eingetragen“ (`[data-service-origin]`). Das gilt auch
für einen erkannten Dienst, dessen URL der Nutzer geändert hat.

„Web-UI automatisch erkennen“ ist eine ausschließlich nutzerinitiierte
Ausnahme vom Grundsatz „keine Dienstsuche“ (Entscheidung Stefan, 2026-12-13):
`set <CMS> probeNetworkServices <base64-JSON>` nimmt nur `mac`, optional
`ports` (1 bis 12 verschiedene Ports) und optional `url` an. Der Befehl läuft
wie alle Editorbefehle über FHEMWEB und damit über dessen `fwcsrf`-Prüfung.
Die Zieladresse kommt nie vom Aufrufer, sondern aus `network.json`; sie muss
eine RFC1918-IPv4 sein, und eine `url` muss genau diese Adresse als Host
tragen (keine Hostnamen, Zugangsdaten, Query, Fragmente oder Steuerzeichen).
Ohne `ports` und `url` gelten zwölf Standardports. Pro CMS-Device läuft
höchstens ein `BlockingCall`-Worker (Limit 90 s); er ruft je Port
`FHEMCMS::NetworkHttpProbe::probe_http_services($ip, [$port], 1.5)` bzw.
`probe_single_url($url, 1.5)` unter einem eigenen 6-s-Alarm auf, damit ein
hängender Port die übrigen Treffer nicht verwirft. Titel und Server-Header
sind fremde Daten: Sie werden als UTF-8 (sonst Latin-1) dekodiert, von
Steuer- und Formatzeichen befreit und gekürzt; Favicon-Adressen außerhalb
des geprüften Ursprungs entfallen. Der Abschluss prüft erneut, dass Gerät,
IP und jede Dienst-URL zusammenpassen, und schreibt atomar. Treffer gelten
durch den Klick als bestätigt und starten mit `smart`. Passt ein Treffer
(Schema, Host bzw. bekannter DNS-Name, Port, Pfad) zu einem vorhandenen
Eintrag, bleiben `id`, `name`, `url` und `openMode` unverändert und nur die
Metadaten werden aktualisiert; nicht gefundene Einträge bleiben erhalten.
`get <CMS> networkmap` liefert den Stand unter `probe`
(`status`, `token`, `mac`, `found`, `added`, `error`). Der Dialog sperrt die
Erkennung, solange er ungespeicherte Dienständerungen enthält. Preview und
Demo erhalten den Dienst nicht. Das Hilfsmodul nutzt `JSON::PP` statt `JSON`,
damit `01_FHEMCMS.pm` keine zusätzliche CPAN-Abhängigkeit lädt.

Geprüft: `prove t/167_network_scan.t` (Validierung, Worker mit gestubbtem und
echtem Hilfsmodul gegen einen Loopback-Fixture, Zeitlimit je Port, Merge,
Fehler-/Abbruchpfade), `node --test t/168_network_scan_client.test.js` und
`t/166_network_map.html` in Chrome Headless mit Echtzeit-Timern bei
1440x1000, 820x1180 und 390x844. Der Gerätedialog scrollt jetzt selbst
(`overflow:auto`), weil sein Inhalt mit Diensten höher als die Dialogfläche ist.
Zusätzlich lief der echte Ablauf einmal lokal gegen einen eigenen Testserver
auf der privaten Adresse des Entwicklungsrechners. Nicht geprüft sind der
Ablauf in einer echten FHEM-Instanz (BlockingCall, FHEMWEB) und fremde Geräte
im Netz. Zwei ältere Prüfungen in `t/166_network_map.html` sind
umgebungsabhängig: die Höhenprüfung des Konfigurationsdialogs scheitert bei
Fensterhöhen bis etwa 900 px, und „closing the modal removes its iframe“
war vom Zeitpunkt des `close`-Ereignisses abhängig und wartet seit der
Icon-Erweiterung ausdrücklich auf das Entfernen des Iframes. Bei echten 390 px
ohne Mobil-Emulation scheitert weiterhin „reset restores the full responsive
inline canvas“.

### Herstellererkennung (OUI)

`FHEM/lib/FHEMCMS/NetworkOui.pm` löst die ersten drei MAC-Bytes zweistufig
auf. Stufe 1 ist `oui_vendors.json` (Hersteller plus Rollenvorschlag); sie
wird einmalig pro FHEM-Prozess geladen, auf Präfixform, Text und bekannte
Rollen geprüft und gilt immer. Stufe 2 ist `fhem-cms-data/<Device>/
oui_cache.txt` mit Zeilen `XX:XX:XX=Hersteller` aus der Wireshark-Liste; sie
liefert nur Hersteller. Die Datei wird nicht dauerhaft im Speicher gehalten:
`FHEMCMS_NetworkOuiCacheLookup` liest sie zeilenweise nur für die offenen
Präfixe, die Eintragszahl wird je Dateistand (Größe, mtime) gemerkt.

`FHEMCMS_NetworkOuiApply` setzt `vendor` nur, wenn er leer ist. Eine Rolle
wird nur übernommen, wenn sie fehlt, `unknown`, `client` oder selbst ein
früherer Vorschlag ist. Abweichend von der ersten Vorgabe schützt
`roleSource: "manual"` eine bewusst gewählte Rolle: `updateNetworkDevice`
setzt das Feld, sobald die gespeicherte Rolle vom aktuellen Vorschlag
abweicht. Ohne diesen Schutz ließe sich für ein Gerät mit Rollenvorschlag
weder „Client“ noch „Unbekannt“ speichern.

Ein Vorschlag ist keine bestätigte Rolle und trägt `roleSource: "oui"`; das
gilt auch für eine gespeicherte Rolle, die dem Vorschlag entspricht und nicht
als manuell markiert ist. Anlass war die Testinstanz (2026-12-14): Vier
eQ-3-Geräte erhielten den Tabellenvorschlag `gateway` und standen dadurch als
Wurzeln unter „Bestätigte Verbindungen“. Die Karte behandelt ein Gateway
deshalb nur noch dann als Wurzel ohne Kinder, wenn die Rolle nicht bloß
vorgeschlagen ist; Details und Markdownexport kennzeichnen Vorschläge.
Zusätzlich schlägt die Basisliste `gateway` nur noch für Router (AVM) vor:
Smart-Home-Zentralen wie eQ-3/Homematic und Philips Hue sind `iot`, weil
`gateway` in der Karte das Netzwerk-Gateway meint. Frühere Vorschläge
(`roleSource: "oui"`) folgen der geänderten Liste beim nächsten Abgleich;
manuell gewählte Rollen bleiben. Die
Gerätekachel zeigt den Hersteller neben dem Status, gekürzt auf die
Kachelbreite und den Platz neben Dienst-Logos; der volle Name steht im
`aria-label` und in den Details. Einen von FritzSmart als `""` gemeldeten
leeren Hersteller zeigt die Karte nicht mehr als Namen an. Angewendet wird die
Auflösung beim Scanabschluss (beide Stufen, gespeichert), nach
`updateOuiDb` (beide Stufen, gespeichert), beim manuellen Speichern eines
Geräts und bei `get networkmap` (nur Stufe 1, nur in der Antwort, kein
Schreibzugriff). Die neue Rolle `media` („Medien“) ist in Backend, Client und
Karte zugelassen.

`set <CMS> updateOuiDb` lädt
`https://www.wireshark.org/download/automated/data/manuf` per
`HttpUtils_NonblockingGet` (30 s, Zertifikatsprüfung). Die im Auftrag
genannte Zeilenform `XX:XX:XX<Tab>` trifft die echte Datei nicht: Wireshark
füllt das Präfix mit Leerzeichen auf, der Parser erlaubt deshalb Leerraum vor
dem Tab. Längere Blöcke (`/28`, `/36`) entfallen. Angezeigt wird der
vollständige Herstellername, auf 64 Zeichen begrenzt und von Steuerzeichen
befreit, nicht das zwölfstellige Wireshark-Kürzel. Geparst und geschrieben
wird in einem `BlockingCall`-Worker (60 s), weil rund 40.000 Zeilen den
FHEM-Hauptprozess sonst spürbar anhalten; der Kindprozess erbt die Antwort
beim Fork. Antworten unter 1000 Einträgen, über 16 MiB oder ohne HTTP 200
werden verworfen, Symlinks abgelehnt. Wireshark bittet darum, die Liste
höchstens wöchentlich zu laden: ein jüngerer Cache wird nicht erneut geladen,
ergänzt aber fehlende Hersteller. Der Stand steht im Reading `ouiDbStatus`
und in `get networkmap` unter `oui` (`status`, `entries`, `curated`,
`updated`, `error`); einen eigenen Statusbefehl gibt es nicht. Statt der im
Auftrag skizzierten `action=`-Endpunkte laufen Start und Status wie alle
Editoraufrufe über FHEMWEB-`set`/`get` und damit über `fwcsrf`.

### SVG im Assetmanager (Entscheidung Stefan, 2026-12-14)

SVG ist ein regulärer Bildtyp des Assetmanagers und standardmäßig erlaubt;
`svgz` bleibt fest gesperrt. Ein Katalog ohne `svg`-Eintrag in
`policy.types` (alle Kataloge vor dieser Änderung, weil SVG nie wählbar war)
gilt beim Laden als `svg: true`; ein ausdrückliches `false` aus der globalen
Administration bleibt erhalten. SVG ist aktiver Inhalt, deshalb gelten zwei
voneinander unabhängige Schutzschichten:

1. **Ablage außerhalb von `www/`.** `FHEMCMS_AssetFileDir` legt
   `<md5>.svg` in `fhem-cms-data/<Device>/assets/` ab (wie Dokumente), nie in
   `www/fhem-cms/<Device>/media/`. Die Referenz bleibt `media/<md5>.svg`,
   damit alle Bildverträge gleich bleiben; ausgeliefert wird ausschließlich
   über `/fhemcms-images/<Device>/<id>` mit `Content-Security-Policy:
   sandbox`, `nosniff` und festem Typ. `assetImageUrl` leitet deshalb `.svg`
   wie `.webp` auf diese Route (`ASSET_ROUTED`); Richtext und freies HTML
   nutzen dieselbe Prüfung, auch für `url(media/….svg)` in CSS.
2. **Inhaltsprüfung `FHEMCMS_AssetSvgSafe`** beim Abschluss des Uploads und
   beim serverseitigen Import: gültiges UTF-8, höchstens 1 MiB, Wurzel
   `<svg>`, XML-Deklaration nur ohne fremde Kodierung, `DOCTYPE` nur ohne
   interne Teilmenge, Elemente nur aus einer Positivliste (Formen, Verläufe,
   Masken, Filter, Text, `style`, `use`, `image`, `metadata` sowie
   Inkscape-/RDF-Metadaten mit festen Präfixen). Abgewiesen werden Skripte,
   `foreignObject`, Links, Animationen, Ereignisattribute, numerische
   Zeichenreferenzen, Backslashes, `@import`, `xml:base`, Verweise außer
   `#id` und eingebetteten Rasterbildern (`data:image/png|jpeg|gif|webp`)
   sowie Metadaten-Präfixe, die an den XHTML-, SVG- oder MathML-Namensraum
   gebunden sind. Die Prüfung weist ab und schreibt nichts um.

SVG hat keine Bildvarianten und keinen Rastereditor. Der Freeform-Snapshot
verlinkt `.svg` aus dem Assetspeicher mit. Seitenhintergrund, LinkWidget und
`src` in freiem HTML akzeptieren `media/<id>.svg` (Backend und Frontend).
Dateien, die jemand von Hand nach `media/` legt, werden als SVG weiterhin
nicht in den Katalog übernommen. Die statische Verwaltungsseite nutzt die
neue Cache-Kennung `admin-20261214-1`, damit ihr Richtlinieneditor die
geänderte Sperrliste lädt.

`FHEMCMS_AssetImport` trägt ein serverseitig geladenes PNG oder SVG in einen
benannten Ordner direkt unter dem Stammordner ein (Inhaltsprüfung, Richtlinie,
Speicher- und Mengenlimits, Abbild-ID = MD5 wie beim Upload). Solange für das
Device ein Browser-Upload läuft, wird nicht importiert, weil dessen Abschluss
den unveränderten Katalog erwartet. Ändert der Server den Katalog, während
der Assetmanager offen ist, lädt dieser bei der nächsten Aktion den Stand neu
und zeigt einen Hinweis statt des Tokenkonflikts.

Geprüft: `prove t/07_asset_manager.t` (24 Angriffsmuster, Ablageort,
Auslieferung, Import, Richtlinie), `t/143_asset_image_url.test.js`,
`143_webp_integration.html?format=svg` (Text, Editor, freies HTML samt CSS,
LinkWidget, Freeform-Hintergrund und Slideshow über eine Route mit
Sandbox-Kopf), `51_asset_manager.html` und `69_cms_admin.html`. 40 von 40
echten Dashboard-Icons bestehen die Inhaltsprüfung.

### Dienst-Icons und App-Katalog

`FHEM/lib/FHEMCMS/ServiceIcons.pm`. Logos sind normale Bild-Assets im
Assetmanager-Ordner `device-icons` (direkt unter dem Stammordner, Name ohne
Groß-/Kleinschreibung). Zugeordnet wird über den Dateinamen
`<app-typ>.svg|png|webp|jpg|gif`; bei mehreren Dateien gewinnt SVG vor PNG.
Dadurch gelten eigene Uploads ohne jede externe Freigabe als Logo, und die
Bilder stehen in allen Bildauswahlen des CMS bereit. Der frühere eigene Cache
`service-icons/` und die Route `/fhemcms-icons` sind entfallen (nur auf `dev`
vorhanden gewesen, keine Migration). Dienste verweisen über den App-Typ,
nicht über eine Asset-ID; ein gelöschtes Logo fällt auf das Standardsymbol
zurück, einen Löschschutz gibt es dafür nicht. Wird der Ordner umbenannt,
legt der nächste Abruf einen neuen an.

`attr <CMS> allowExternalLookups 1` (Standard aus) ist die einzige Freigabe
für externe Abrufe. `set <CMS> cacheServiceIcons a,b` (1 bis 8 Kennungen
`[a-z0-9-]`, höchstens 32 Zeichen) lädt je App `svg/<icon>.svg` von
`https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons`; `icon` in
`service_signatures.json` nennt einen vom `appType` abweichenden Dateinamen
(z. B. `omv` → `openmediavault`). Besteht das SVG die Inhaltsprüfung nicht
oder ist SVG in der Assetrichtlinie abgeschaltet, wird das PNG derselben App
geladen (höchstens 512 KiB). Höchstens 8 Abrufe laufen gleichzeitig, der
Ordner nimmt auf diesem Weg höchstens 200 Logos auf. Ein HTTP-Fehler merkt
das Icon bis zum FHEM-Neustart als fehlend vor; ein Netzfehler oder ein
laufender Browser-Upload nicht.

`get <CMS> serviceicons` liefert `external`, `folder`, `icons` (App-Typ →
`media/<id>.<endung>`), `pending`, `missing` und `catalog` (App-Liste aus
`service_signatures.json`). Die Karte lädt diesen Stand erst, wenn ein Gerät
Dienste hat oder ein Gerätedialog geöffnet wird, und fordert bei Freigabe
jedes fehlende Icon gespeicherter Dienste genau einmal je Seitenaufruf an.
`serviceIconUrl` bildet aus der Referenz die Adresse; SVG und WebP laufen
über die Bildroute. Logos erscheinen an Dienstzeilen und bis zu drei auf dem
Geräteknoten; ohne Logo steht ein Standardsymbol. `faviconUrl` dient
weiterhin nicht als Ersatz, damit der Browser ohne Klick keine
Geräteadresse aufruft. `appType` ist ein editierbares Dienstfeld mit
Vorschlägen im Dialog (kein `datalist`); „Automatisch erkannt“ hängt deshalb
an `embeddable`. Eine unspezifische Erkennung (`web`) überschreibt einen vom
Nutzer gewählten App-Typ nicht. Bei Freigabe lädt der Browser beim ersten
Fokus des Feldes `tree.json` des Icon-Projekts von
`raw.githubusercontent.com` (ohne Zugangsdaten und Referrer, 8 s Limit,
7 Tage in `localStorage`, ohne Hell-/Dunkel-Varianten) und zeigt
Logo-Vorschauen direkt von jsDelivr; sonst gilt die lokale App-Liste.

Geprüft: `prove t/169_network_oui.t` (auch gegen Mutationen der
Schutzregeln), `node --test t/168_network_scan_client.test.js` und
`t/166_network_map.html` (102 Checks, ohne externe Anfragen). Die echte
Wireshark-Liste (40.418 Präfixe) lief lokal durch Parser, Worker und
Anreicherung; Online-Katalog und Logo-Vorschau liefen einmal real im Browser.
Nicht geprüft sind `HttpUtils`/`BlockingCall` und der SVG-Upload samt
Auslieferung in einer echten FHEM-Instanz.

## Führendes Zielbild und bisheriger Stand

### Batterieübersicht (lokal, Refs #349)

Die Batterieübersicht erkennt bekannte Batterie-Readings automatisch. Explizite
Prozentwerte nutzen Rot bis 20 %, Gelb bis 50 % und sonst Grün; `ok`, `low`
und `nicht ok` bleiben lesbare Statuswerte. Einheitenlose Spannungen und
nicht eindeutig als Prozent benannte numerische Readings bleiben unbekannt.
`batterySOC` und `battery_remain_capacity` werden als explizite Prozentwerte
erkannt; identische Geräte-IDs in einer Geräteliste erzeugen keine Duplikate.
Kacheln zeigen den Alias als kleine erste Zeile und den Status darunter, damit
ein niedriger Ladestand dem jeweiligen Device zugeordnet bleibt. Das Widget
hat keine Nachkommastelleneinstellung.

### Reading Group (lokal, Refs #350)

Reading Groups erkennen Klima- und Solarmesswerte, bestätigte Schalter und über
`fm_type=lamp`/`genericDeviceType=light` markierte Lampen. Die generische
FHEM-`group`-Auswahl ist aus dem Editor entfernt; alte Konfigurationen bleiben
lesbar und verlangen eine neue Themenwahl. Quellen zeigen Device-ID und jedes
Reading offen im Dialog; Readings sind standardmäßig sichtbar und können explizit
abgewählt werden. Gerätealias, ersatzweise Device-Name, ist der Haupttitel;
Räume sind global ein-/ausblendbar. Eine globale Präzision startet bei einer
Nachkommastelle für Reading Groups. Reading-Namen in Kacheln und Listen sind
optional (Default aus) und stehen im Dialog neben der Raumoption. Die Liste ist
zeilenweise aufgebaut, Wert und Einheit stehen inline. Lange Aliase werden in
Kacheln ellipsiert.
Ein temporärer Kachel-/Listenumschalter steht auch im Editmodus als einzelnes
Icon am Widget. Schaltknöpfe
sind separat konfigurierbar; Liveaktionen verlangen einen bekannten Zustand und
bestätigte Set-Angebote und laufen nur mit `actionsAllowed`. Stecker und Lampen
zeigen unterschiedliche farbige Zustandsicons. Editor und Vorschau bleiben
schreibgeschützt. `hiddenItems` blendet Geräte oder einzelne Readings aus und
wird in Perl validiert. Solax-Readings enthalten bestätigte Einheiten aus der
Moduldefinition. `virtualSolar` liefert Gesamt-PV-Leistung und Zählerstände für
Dach/Garage, jedoch keine separate aktuelle Leistung je Teilanlage; das UI zeigt
diese fehlende Quelle ausdrücklich statt Werte zu erfinden. Das Verlaufsicon
erscheint nur bei numerischen Messwerten. Es öffnet `cms-graph` in einem großen
Modal mit Zeitraum, Granularität und Hover-Tooltip; Daten werden erst beim Öffnen
geladen und Graph/Timer beim Schließen freigegeben. Batterie-Devices bleiben
einzeln über `hiddenItems` ausblendbar; lange Namen werden abgeschnitten, nicht
umgebrochen. Geräte werden alle 60 Sekunden über den vorhandenen berechtigten
Dienst aktualisiert; Fehler markieren alte Werte als veraltet.
Die Demo zeigt beide Widgets sowie überarbeitete Startseite, Grundriss und
Widget-Schau. Schema 5 bis 7 validieren und speichern die neuen Typen.

Regression: `prove t/159_gauge_validation.t`, `node --test t/05_fhem_client.test.js t/163_reading_groups.test.js t/161_demo_premium.test.js` und
`node --test --test-name-pattern='battery overview and reading groups load graph data on demand|All widget configuration dialogs show previews' t/35_schema5_scaling.test.js`.
Browserprüfung mit simulierten Geräten auf Desktop und bei 390 px; reale
FHEM-Readings wurden für SolaxDirect, SolaxModbus, virtualSolar und MAX geprüft.
Geräteaktionen wurden ausschließlich im Mock getestet; Safari und reale
Touchgeräte stehen zur Abnahme aus.

### Demo und Graphsteuerung (lokal)

Die Demo wechselt zwischen Editor und Live-Ansicht und begrüßt ohne Startdialog.
Raumkarten, Gartenlicht, Grundrissfühler, Speicher-Gauge und PV-Verläufe nutzen
simulierte Daten. Ein eigener Hausbild-Link, geladene Demo-Icons und eine
grafische HTML-Anzeige ergänzen die Widget-Schau. Das Raster-Symbol im Graphen
ist zentriert; bei Torten entfallen Rasterknopf und Rasteroption. Ein Vergleich
mit der erwähnten HTML-Vorlage steht aus, da sie nicht übermittelt wurde.
Regression: `node --test t/161_demo_premium.test.js` sowie
`node --test --test-name-pattern='icon URLs remain same-origin|history' t/05_fhem_client.test.js`
und `node --test --test-name-pattern='graph supports multiple log series' t/35_schema5_scaling.test.js`.
Browserprüfung der Demo mit simulierten Daten auf Desktop und bei 390 px;
Safari und reale Touchgeräte sind nicht geprüft.

### Responsive Widgettitel (lokal)

Widgettitel skalieren mit der Kachelbreite und dürfen umbrechen. Graphen und
Diagramme zeigen die Zeitraumsteuerung unterhalb des Titels; auch Slideshow,
Gauge und Container berücksichtigen lange Titel. Die Demo verwendet kurze
Widgetnamen. Die Regel für künftige Widgets und Vorschauen steht im Styleguide.
Regression: `node --test --test-name-pattern='long titles fit every widget preview|graph supports multiple log series' t/35_schema5_scaling.test.js`
und `node --test t/161_demo_premium.test.js`. Die Browsertests verwenden
Vorschau-Fixtures; Safari und reale Touchgeräte sind nicht geprüft.

### Navigationsicons (lokal, Refs #344)

Navigationseinträge speichern optional `icon` und `display` (`text`, `icon`,
`both`); ohne diese Felder bleibt die bisherige Textdarstellung erhalten.
Icon und Text können unabhängig gewählt werden; reine Iconlinks behalten
Seitennamen und Kiosk-Hinweise für Screenreader. Iconauswahl und Änderungen
bleiben bis zum Speichern lokal; Duplikate übernehmen die Darstellung.
Der Navigationsdialog erhält seine Icondienste vom Editor; jedes Feld besitzt
eine lesbare Beschriftung in einem responsiven Raster. Die Iconsuche öffnet
sich unter dem jeweiligen Feld, markiert die Auswahl und schließt bei Escape,
Abbruch oder Ende des Editors. Eine scrollbare Trefferliste hält die Aktionen
auch bei vielen Icons sichtbar. Automatisierte Browserprüfungen decken den
echten Editor und Dialogbreiten auf Desktop, Tablet und Smartphone ab.
Die Eingabefelder jeder Rasterzeile sind gleich hoch und ausgerichtet. Für
den Verschiebegriff gilt dieselbe Ausrichtung; eine feste Vorschaufläche zeigt
das gewählte Icon neben dem Auswahlbutton oder einen Platzhalter ohne Icon. Für
aktivierte Kioskseiten zeigt die Navigationseinstellung die direkte Live-URL
mit Kopierfunktion; Dateinamenänderungen aktualisieren den Pfad unmittelbar.
Die URL-Bildung teilt sich der Dialog mit den Seiteneinstellungen. Ungültige
Dateinamen verhindern das Kopieren. Der Hinweis auf die Veröffentlichung
gilt insbesondere für neue oder umbenannte Seiten und Kioskeinstellungen.
Schema 4 bis 7 validieren Iconnamen und verlangen für `icon`/`both` ein Icon.

### Modusanzeige (lokal, Refs #345)

Thermostatmodus und geeignete Wert-, Tabellen-, Status-, Auswahl- und Pin-
Anzeigen zeigen erkennbare ausstehende Modi ohne technisches `set_`-Präfix;
ausstehende Bestätigung bleibt zugänglich markiert. Rohwerte und frei
gestaltete Platzhalter werden nicht verändert.

Regression: `prove t/01_fhemcms.t t/91_schema6_validation.t`,
`node --test t/14_schema5_view.test.js t/23_schema5_navigation.test.js t/105_pin_readings.test.js` und
`node --test --test-name-pattern='thermostat picker and target commands|Navigation deletes populated pages' t/35_schema5_scaling.test.js`.
Geprüft mit lokalen Fixtures auf Desktop und bei 390 px; Safari und reale
Touchgeräte stehen zur Abnahme aus.

### Seitenweite Meldungen für Gerätebefehle (lokal, Refs #345)

Alle schreibenden Widgetdienste zeigen nach erfolgreicher Übergabe eines
Set-Befehls vier Sekunden lang einen roten Hinweis links unten im sichtbaren
Browserbereich. Der gemeinsame Dienst deckt Sollwerte, Modi, Schalter, Taster,
Slider, Auswahl, Licht, Fahrzeugaktionen, freies HTML und direkte Floorplan-Pins
ab. Der Hinweis nennt Device, Befehl und Wert und kennzeichnet die ausstehende
Gerätebestätigung; sensible Befehlsargumente werden verdeckt. Gleichzeitige
Meldungen ersetzen einander. Das VisualViewport berücksichtigt Scrollen und
Bildschirmtastatur; Popover zeigt den Hinweis auch über modalen Dialogen.
Sendehinweise entfallen in den Widgets, Fehler und veraltete Zustände bleiben
sichtbar. Konfigurationsvorschauen senden keine Gerätebefehle.

Regression: `node --test t/27_widget_services.test.js` und
`node --test --test-name-pattern='thermostat picker and target commands|Discrete set lists|Combined light widget|VolvoConnect renders|Free HTML|Pin interactions use safe tap' t/35_schema5_scaling.test.js`.
Geprüft mit simulierten Befehlen auf Desktop und bei 390 px, einschließlich
Scrollen, Modal, Fehlermeldung und Vorschau. Echte Geräte, Safari und mobile
Bildschirmtastaturen sind noch nicht geprüft.

### Schieberegler für freie numerische Set-Befehle (lokal)

Die Device-Auswahl filtert nicht nach Slider-Metadaten. Freie Set-Befehle
(ohne Werteliste oder `textField`) erfordern einen ausdrücklich konfigurierten
numerischen Bereich mit Schrittweite. Bei FHEM-Sliderbereichen mit mehr als
10.000 Schritten ist ein Teilbereich innerhalb der gemeldeten Grenzen und
Schrittweite konfigurierbar. Andere Slider übernehmen weiterhin den FHEM-Bereich.
Readings mit Einheit wie `4300 W` sind als aktuelle Werte nutzbar. Fehlende
Befehle, ungültige Bereiche und veraltete Daten sperren die Bedienung.
Das CMS kann bei freien Befehlen nicht erkennen, ob sie Zahlen akzeptieren;
Device-Befehl und Grenzen müssen anhand der Gerätedokumentation gewählt werden.

Regression: `node --test t/70_device_first.test.js` und
`node --test --test-name-pattern='Device-Widgetdialoge schlagen passende|Gauge displays readings' t/35_schema5_scaling.test.js`,
`prove t/01_fhemcms.t t/159_gauge_validation.t`. Die Browser-Fixture verwendet
simulierte Befehle; ein Schreibtest am realen Wechselrichter steht aus.

### Einheitliche direkte Quellenauswahl (Refs #342)

In Widget-Konfigurationen öffnen Device- und Readingfelder ihre Auswahl
direkt; bisherige separate Auswahlbuttons sind ausgeblendet. Bereits gewählte
Readings bleiben in der Suche markiert. Die Reading-Suche erscheint direkt
unter dem jeweiligen Feld innerhalb des Widgetdialogs, damit feste
Feldbezeichnungen und eigene Zeilennamen sichtbar bleiben. Escape schließt
die Suche ohne Änderung; der Widgetdialog bleibt geöffnet.
Wert-Anzeige, Anzeigeinstrument,
Statussymbol, Slider, Auswahlliste, Schalter, Licht-/Schalter-Karte,
Wettersensor und Tabellenzeilen mit eigenem Device verwenden bei der
Devicewahl den kombinierten Device-/Readingdialog. Eine Einheit wird nur
angeboten, wenn das Zielfeld sie unterstützt; nicht unterstützte Filter
werden nicht angeboten. Bei Tabellen mit gemeinsamem Device und anderen
mehrfachen Readingzuordnungen bleibt die Reading-Suche auf dieses Device
beschränkt. Diagramm und Graph verwenden vorerst separate Device- und
Reading-Suchen, damit ihre Logquellen- und Capabilityprüfungen erhalten
bleiben; die kombinierte Auswahl für diese Fälle ist noch offen.
Regression: `node --test --test-name-pattern='All widget configuration dialogs show previews|Device-first flow filters|condition wizard validates|DWD weather renders|Table labels follow|graph supports multiple log series|call list displays and configures' t/35_schema5_scaling.test.js`.
Erwartet: direkte Feldbedienung auf Desktop und bei 390 px, bestehende
kombinierte Quellwahl und Abbruch bleiben funktionsfähig; Tabellenzeilen
übernehmen Device und Reading aus dem gemeinsamen Auswahldialog.

### Reading-Suche und kompakter Gauge-Dialog (lokal, Refs #342)

Widgetdialoge bieten eine gemeinsame Teilstringsuche für Reading-Auswahlen,
auch für dynamische Zuordnungen im Systemmonitor. Vorhandene Filter und
optionale leere Werte bleiben erhalten. Das Anzeigeinstrument verwendet die
gemeinsamen Einheitenvorschläge; Minimum/Maximum und die Verlaufsfarben stehen
jeweils nebeneinander. Die verbindlichen Regeln für künftige Widgets stehen
im Entwickler-Styleguide.

Regression: `node --test --test-name-pattern='Gauge displays readings|All widget configuration dialogs show previews' t/35_schema5_scaling.test.js`.
Erwartet: Reading-Felder öffnen die Suche auf Desktop und bei 390 px,
Teilstringsuche, Abbruch, dynamische Systemmonitor-Zeilen und Gauge-Layout
funktionieren ohne Gerätebefehle. Safari und reale Touchgeräte sind offen.

### Einheitliche Farbauswahl (lokal, Refs #341)

Frei wählbare Farben öffnen direkt den nativen Farbwähler, auch bei der
Slideshow. Transparenz bleibt eine separate Option; Öffnen und Abbrechen des
Farbwählers verändert sie nicht. Texteditor, Graph, Status-Symbol,
Lichtsteuerung und Anzeigeinstrument verwenden denselben nativen Eingabetyp.
Die Vorgabe für künftige Widgets steht im Entwickler-Styleguide.
Im Texteditor öffnen die getrennten Aktionen Farbe und Hervorheben den
Farbwähler unmittelbar; Escape schließt dabei nicht den Widgetdialog. Die
Slideshow-Bilder und das GIF zeigen die Auswahl anhand neutraler Beispiele.

Regression: `node --test --test-name-pattern='Slideshow widget renders|Richtext native colors|graph supports multiple' t/35_schema5_scaling.test.js`.
Erwartet: Farbauswahl und Transparenz bleiben im Entwurf und nach dem Speichern
erhalten, Textmarkierungen überstehen die Farbauswahl. Safari und reale
Touchgeräte sind noch nicht geprüft.

### Anzeigeinstrument (lokal, 1.57.4-dev, Refs #28)

`fhem-gauge` zeigt ein numerisches Reading als Balken oder Halbkreis mit zwei
konfigurierbaren Verlaufsfarben und endlichem, aufsteigendem Bereich. Der
tatsächliche Wert bleibt erhalten, nur die Füllung wird auf 0–100 % begrenzt.
Fehlende oder nichtnumerische Werte sowie Offline-/Stale-Daten werden kenntlich
gemacht. Die Anzeige und ihre Vorschauen senden keine Gerätebefehle; der
schreibende Rundregler ist Folgeumfang. Pin-Ansichten verwenden dieselbe
numerische Prüfung. Die stabile SemVer-Erhöhung wird beim freigegebenen Release
gemäß den Release-Regeln bestimmt.

Regression: `prove -v t/159_gauge_validation.t` und
`node --test --test-name-pattern='Gauge displays readings|All widget configuration dialogs show previews' t/35_schema5_scaling.test.js`.
Erwartet: valide Schema-5/6/7-Konfigurationen werden akzeptiert, ungültige
Bereiche/Farben abgelehnt; Anzeige, Livewerte, Vorschau, Speicherung und
Offline-Hinweise funktionieren ohne Gerätebefehle. Reale Touchgeräte und
Safari wurden nicht geprüft.
Das neutrale Beispielbild stammt aus einer lokalen Browser-Fixture; im
Floorplan bleibt das Gauge eine vollständige Karte.

### Container-Scrollen an sichtbaren Bildschirmkanten (lokal, 1.57.4-dev, Refs #191)

Die Dokumentation enthält eine neutrale Aufnahme aus einer lokalen
Browser-Fixture. Die Teststubs für GridStack-Stopereignisse und DOM-Listener
prüfen `node --test t/13_schema5_live.test.js t/26_schema5_editor_transport.test.js`.
Freie Seitenwidgets lassen sich an ihren Größenänderungsgriffen bearbeiten.

Beim Ziehen eines Containerkindes orientiert sich das automatische Scrollen
an der sichtbaren Containerkante, auch wenn der Container über den oberen
oder unteren Bildschirmrand hinausragt. Der Container scrollt zuerst; wenn
er sein Ende erreicht hat, kann die Seitenfläche weiter scrollen.
Beim direkten Herausziehen eines Kindes rücken sichtbare Geschwister unter
dem entfernten Widget in der betroffenen Spalte nach oben; ebenso verborgene
Kinder mit bekannter gespeicherter Position. Fehlt bei verborgenen Kindern
die Geometrie, wird ein Transfer mit Fehlermeldung abgelehnt. Die Änderungen
werden zusammen mit dem Transfer gespeichert. Auch Strukturgriff und dessen
separater Platzierungsdialog übergeben den Lückenschluss atomar.

Kinder derselben Inhaltsfläche können gemeinsam ausgewählt und verschoben
werden. Ein Transfer einer Mehrfachauswahl wird abgelehnt, statt einzelne
Kinder unbeabsichtigt zu übertragen. Die Einfügeaktionen verwenden einen
ausgewählten Container als Ziel und legen neue Inhalte unter vorhandenen
sichtbaren Inhalten ab. Position und Größe vorhandener Kinder bleiben beim
Bearbeiten im Widgetdialog erhalten; dortige Platzierungsfelder entfallen.

Regression: `node --test --test-name-pattern='Nested galleries remain scrollable' t/35_schema5_scaling.test.js`.
Erwartet: Ein gefüllter Container scrollt während einer laufenden Mausgeste
nach oben, wenn sein oberer Rand bereits außerhalb des Bildschirms liegt.
`node --test --test-name-pattern='Direct widget dragging crosses' t/35_schema5_scaling.test.js`
prüft zusätzlich den Lückenschluss beim direkten Transfer mit Maus und
simuliertem Touch.

### Direkte Rückkehr und Raster-Zielcontainer (lokal, 1.57.4-dev, Refs #191)

Beim Herausziehen auf freie Seiten gelten dieselben Überlappungs- und
Fangregeln wie beim normalen Verschieben; angrenzende Widgets verhindern die
Rückkehr zur ursprünglichen Position nicht. Beim Herausziehen auf Rasterseiten
werden Größe und Griffposition aus der sichtbaren Kindgeometrie auf das Raster
umgerechnet, statt die möglicherweise seitenbreite frühere Widgetgröße zu
übernehmen. Begrenzung auf Rasterränder und bestehende Kollisionsprüfung
bleiben wirksam. Raster-Zielcontainer bleiben während direkter Ziehgesten an
ihrem Platz. Beim Ablegen außerhalb eines
Containers wird die normale Rasterbewegung mit Ausweichen wiederhergestellt;
Escape verwirft die Geste ohne Speicherung.

Regression: `node --test t/154_widget_tree_placement.test.js` und
`node --test --test-name-pattern='Direct widget dragging crosses|Grid container with system status' t/35_schema5_scaling.test.js`.
Erwartet: Rückkehr neben ein angrenzendes Widget mit Maus und simuliertem
Touch, unverrücktes Containerziel während des Ziehens, persistierter Transfer
im Editor, unveränderte Rasterkollisionen und Abbruch ohne Speicherung.

### Rastercontainer und Editormenüs (lokal, 1.57.4-dev)

Beim Speichern und beim Reflow nach Änderungen der globalen Navigation werden
auf Rasterseiten nur Wurzelwidgets positioniert. Die Rastergeometrie und
Platzierung von Containerkindern bleiben erhalten. So lassen sich auch
gefüllte Container verschieben und verkleinern. Bei ausgewählten schmalen
Containern wird der Eckstift zugunsten der Größenpunkte ausgeblendet; die
Aktionsleiste bleibt erreichbar. Das Menü Einfügen enthält Container, Widget
und Gerät in dieser Reihenfolge; der Assetmanager steht zuletzt unter Bearbeiten.

Regression: `node --test t/10_schema5_layout.test.js t/19_schema5_editor.test.js`
und `node --test --test-name-pattern='Grid container with system status' t/35_schema5_scaling.test.js`.
Erwartet: Kinder bleiben unverändert, auch bei Navigations-Reflow über mehrere
Seiten; Mausverschieben und Verkleinern eines gefüllten Rastercontainers werden
im Entwurf gespeichert und beim erneuten Öffnen wiederhergestellt. Alle acht
Größenpunkte bleiben auch bei schmalem Container erreichbar.

### Direktes Ziehen über Containergrenzen (lokal, 1.57.4-dev, Refs #191)

Eine vorhandene freie Widget-Gruppe verhindert die Positionsänderung eines
Containerkindes innerhalb seiner Inhaltsfläche nicht mehr. Die Gruppenzuordnung
bleibt dabei unverändert. Ausgewählte Widgets können mit derselben Geste über
Containergrenzen auf die Seitenfläche oder in andere, auch leere Container
gezogen werden. Seitenwidgets lassen sich auf Freeform- und Rasterseiten
direkt in Container ziehen. Zielposition, Größe und Ausweichen im Ziel werden
atomar gespeichert. Eine Mehrfachauswahl auf der Seitenfläche wird nicht
teilweise übertragen. Belegte Rasterziele und ungültige Zuordnungen bleiben
ausdrücklich gesperrt.

Regression: `node --test t/154_widget_tree_placement.test.js` und
`node --test --test-name-pattern='Widget tree movement persists|Direct widget dragging crosses|Nested galleries remain scrollable' t/35_schema5_scaling.test.js`.
Erwartet: Position oberhalb des Diagramms und unterhalb des Textes nach Scrollen
und erneutem Laden; Maus- und simulierte Touchgesten für beide Layouttypen,
einschließlich leerem Zielcontainer. Reale Touchgeräte und Safari sind offen.

### Diagramm-Bedienung und Container-Ausweichen (lokal, 1.57.3-dev, Refs #191)

Das im linken Container verwendete Widget ist `cms-chart`, nicht `cms-graph`.
Seine Zeitraum- und Granularitätsfelder verwenden kompakte Schrift und
inhaltsspezifische Breite statt der geerbten Widgetschrift und 100 % Breite.
Beim freien Verschieben weichen kollidierende Geschwister zum nächsten freien
vertikalen Platz aus, nach oben oder unten. Falls kein Platz innerhalb des
zulässigen Koordinatenbereichs besteht, wird die Bewegung mit Fehlermeldung
verworfen. Größe und Position aller betroffenen Kinder werden atomar gespeichert.

Regression: `node --test t/154_widget_tree_placement.test.js` und
`node --test --test-name-pattern='Nested galleries remain scrollable|Widget tree movement persists|Chart configuration distinguishes absent logging' t/35_schema5_scaling.test.js`.
Erwartet: kompakte Diagrammauswahl, freies Ausweichen in beide Richtungen und
dauerhafte Positionen bei vier Kindern mit den Größenverhältnissen der
betroffenen Seite. Echte Touchgeräte und Safari sind noch offen.

### Container-Rahmen und Graphsteuerung (lokal, 1.57.2-dev, Refs #191)

Widgets im Container lassen sich nach Auswahl auf ihrer Grifffläche mit Maus
oder Finger verschieben, wie auf der Seitenfläche. Andere Widgets derselben
Inhaltsfläche weichen bei Überlappung nach unten aus; ihre Positionen werden
zusammen mit der Position des bewegten Widgets im Entwurf gespeichert. Alternativ ist das
Ziehen am blauen Auswahlrahmen möglich; die äußere Hand entfällt. Der obere Rahmen ist per Tastatur
erreichbar und öffnet den Dialog für Koordinaten und automatische Anordnung.
Der sichtbare Eckstift schaltet die Containerauswahl bei erneutem Klick aus.
Graph-Auswahlfelder für Zeitraum und Granularität sind in ihrer Breite
begrenzt; ihre Mindesthöhe für Touch bleibt erhalten.

Regression: `node --test --test-name-pattern='Nested galleries remain scrollable|Widget tree movement persists|graph supports multiple log series' t/35_schema5_scaling.test.js`.
Erwartet: Mausgeste auf der ausgewählten Widgetfläche und simulierte Touchgeste
am Rahmen, atomare Speicherung und Ausweichen benachbarter Widgets,
Abbruch und Tastaturdialog, Stift-Auswahlwechsel sowie kompakte Graphfelder.
Echte Touchgeräte und Safari sind noch offen.

### Containerstift, Handgriff und Ziehpunkte (lokal, 1.57.1-dev, Refs #191)

Der kleine randlose Eckstift wählt den Container aus; erst der Stift in der
Aktionsleiste öffnet seine Einstellungen. Die freie Positionierung von
Containerkindern erfolgt über die Hand in ihrer Aktionsleiste. Maus- und
Touchgesten speichern Position und Größe zusammen im Entwurf; per Tastatur
öffnet die Hand den Positionsdialog.
Bei ausgewählten verschachtelten Containern liegt der Eckstift neben
dem Ziehpunkt rechts oben statt auf ihm. Ist die sichtbare Containerbreite
unter 248 CSS-Pixeln, übernimmt der Stift in der Aktionsleiste die Bearbeitung,
damit der Eckstift keine Ziehpunkte verdeckt. Während struktureller
Ziehgesten werden Größenrahmen und Containerstifte vorübergehend ausgeblendet,
damit sie gültige Ziele nicht überdecken.

Regression: `node --test --test-name-pattern='Nested galleries remain scrollable|Widget tree movement persists' t/35_schema5_scaling.test.js`.
Erwartet: Auswahl ohne Einstellungsdialog, Einstellungen über die Aktionsleiste,
Position und Größe im Entwurf gespeichert, Stift und alle Ziehpunkte erreichbar,
schmale Container über die Aktionsleiste editierbar und Dropziele erreichbar.
Echte Touchgeräte und Safari sind noch offen.

### Container-Bearbeitung vereinheitlichen (lokal, 1.57.0-dev, Refs #191)

Container besitzen im Editor oben rechts einen eigenen Einstellungsstift.
Die Aktionsleiste eines ausgewählten Kindes liegt außerhalb der scrollenden
Containerbeschneidung und verwendet dieselbe Positionierungsregel wie äußere
Widgets; bei schmalen Ansichten werden Aktionen statt Scrollen umgebrochen.
Auswahlwechsel, Scrollen, Escape und Ziehgesten synchronisieren die Leiste.
Der blaue Größenrahmen mit acht Ziehpunkten ersetzt den einzelnen Pfeil.
Nördliche und westliche Ziehpunkte speichern bei Bedarf Größe und freie
Position atomar, damit die gegenüberliegende Kante stehen bleibt.
Abbruch und Smartphone-Hochformat behalten ihre bisherigen Regeln.

Regression: `node --test --test-name-pattern='Nested galleries remain scrollable|Widget tree movement persists' t/35_schema5_scaling.test.js`.
Erwartet: alle Aktionen sichtbar und anklickbar, Leistenüberstand über den
Containerrand, acht Anker, atomare Speicherung sowie Maus- und simulierte
Touchgesten. Echte Touchgeräte und Safari sind noch offen.

### Containerfläche und Einfügen (lokal, 1.57.0-dev, Refs #191)

Der Containerhintergrund und die letzte belegte Inhaltsfläche nutzen die
gesamte verfügbare Containerhöhe. Diagramme/Graphen ohne explizite Kindgröße
starten mit mindestens 320 CSS-Pixeln, Textbausteine mit mindestens 240;
eine größere ursprüngliche Freeform-Höhe wird bis 2000 Pixel übernommen. Gespeicherte Kindgrößen
bleiben unverändert. Lange Inhalte bleiben scrollbar. Der Dialog blendet
Kindgröße und Reihenfolge aus, solange das Widget auf der Seitenfläche liegt;
bei Zuordnung zu einem Container bleiben sie verfügbar. Die bisherige
Reihenfolge bleibt für automatisches Layout und Smartphone-Leserichtung nötig.

**Bearbeiten → Container hinzufügen** öffnet den Containerdialog unmittelbar;
**Widget hinzufügen** folgt direkt darunter und enthält keine Container.
Die neue Aktion ist nur bei verfügbarer Widget-Verbund-Capability aktiv.
Regressionen: `node --test t/19_schema5_editor.test.js t/22_schema5_widget_panel.test.js`
und `node --test --test-name-pattern='Regular widget editor creates and persists|Nested galleries remain scrollable|Widget tree movement persists' t/35_schema5_scaling.test.js`.
Erwartet: voller Containerhintergrund, größere Kind-Standardhöhen, kontextabhängige
Dialogfelder, separater Menüweg, Abbruch ohne Speicherung.

### Widget-Verbund: freie Position im Container (lokal, 1.57.0-dev, Refs #191)

Kinder können zusätzlich zum bisherigen Flusslayout am Rahmen per Maus oder
Touch innerhalb ihres Slots pixelgenau positioniert werden. Der Knopf öffnet
per Tastatur oder Antippen einen Dialog mit X/Y und Rückkehr zur automatischen
Anordnung. Der sichtbare Slot begrenzt die horizontale Eingabe; bei später
schmalerer Darstellung werden Kinder am Rand begrenzt, ohne gespeicherte
Koordinaten zu ändern. Während des Ziehens scrollt der Container am Rand.
Escape und Pointer-Abbruch verwerfen die Vorschau. Die Position und die
erforderliche Größe werden atomar im Entwurf gespeichert. Freie Kinder können
andere überlagern; ein Ebenenregler ist nicht Bestandteil dieser Änderung.
Im Smartphone-Hochformat bleibt die automatische Leserichtung wirksam.
Slotwechsel entfernen die slotbezogene Position; Größenänderungen und
Bearbeitung im selben Slot erhalten sie. Kopien freier Kinder werden versetzt.

Regression: `node --test t/154_widget_tree_placement.test.js` und
`node --test --test-name-pattern='Nested galleries remain scrollable|Widget tree movement persists' t/35_schema5_scaling.test.js`;
`prove t/147_widget_tree_boundary.t`. Erwartet: atomare Speicherung,
Grenzprüfung in JS/Perl, Darstellung und Vorschau, Abbruch, Maus-/Touchgesten
und automatisches Phone-Layout. Echte Touchgeräte und Safari sind noch offen.

### Widget-Verbund: sichtbare Inhalte und Größendialog (lokal, 1.56.1-dev, Refs #191)

Diagramm-, Graph- und Textwidgets ohne gespeicherte Slotgröße erhalten eine
Standardhöhe von 160 CSS-Pixeln, damit ihre größenabhängigen Inhalte sichtbar
und bearbeitbar sind. Vorschau und Seite nutzen dieselbe Regel; explizite
Desktopgrößen bleiben erhalten. Im Smartphone-Hochformat gilt für diese
Widgets eine Mindesthöhe von 160 Pixeln. Andere Widgettypen behalten ihre
bisherige automatische Höhe.

Ausgewählte Containerkinder bieten wie äußere Widgets den Knopf **↔**:
Er öffnet einen Dialog für Slotbreite und Höhe. Position und Ebene werden
nicht vorgetäuscht, da das Slotlayout weiterhin nach Reihenfolge arbeitet.
Nur gültige Werte werden mit dem aktuellen Entwurf gespeichert. Der Ziehgriff
**↘** bleibt verfügbar.
Bei schmalen Kindern ist die Aktionsleiste horizontal scrollbar; ihre
Schaltflächen bleiben auch per Tastatur fokussierbar, ohne die vorgesehenen
Touchflächen zu verkleinern.

Regression: `node --test --test-name-pattern='Nested galleries remain scrollable|Widget tree movement persists' t/35_schema5_scaling.test.js`.
Erwartet: sichtbare und editierbare Diagramm- und Textwidgets, identische
Vorschauhöhe, gültige und ungültige Dialogeingaben sowie unveränderte Live-Daten.

### Widget-Verbund: gültige Ziehziele (lokal, 1.56.1-dev, Refs #191)

Beim Ziehen eines Containers werden weder seine eigenen Inhaltsflächen noch
die seiner Untercontainer als Ablageziele angezeigt. Ein direktes Ablegen
auf ein eigenes Unterwidget wird ebenfalls mit einer Fehlermeldung
abgelehnt; es erfolgt keine Speicherung. Der Tastaturdialog und die
Pointer-Geste nutzen dieselbe Teilbaumprüfung. Bestehende zulässige Ziele
und das Abbrechen der Geste bleiben unverändert.

Regression: `node --test --test-name-pattern='Nested galleries remain scrollable' t/35_schema5_scaling.test.js`.
Erwartet: gültige äußere Ziele sichtbar, eigene und verschachtelte Ziele
ausgeblendet, Fehlermeldung ohne Verschiebung beim Ablegen auf Nachkommen.

### Widget-Verbund: seitenuebergreifender Transfer (lokal, 1.56.0-dev, Refs #191)

Der reguläre Editor verschiebt Container und einzelne verschachtelte Widgets
einschließlich aller Unterwidgets atomar auf eine andere Seite. Das gewählte
Widget wird dabei auf der Zielseitenfläche abgelegt und seine bisherige
Slotgröße entfernt. Rasterseiten sind untereinander
kompatibel; Freeform-Seiten benötigen dieselben Canvas-Abmessungen und
behalten die Geometrie. Grundrissseiten, gemischte Layouts, Widgetgruppen
im Teilbaum, ID-Konflikte und Überschreitung der Seitengrenze werden
abgelehnt. Zielraster und vollständiger Widgetbaum werden vor dem Speichern
validiert; Live bleibt unverändert. Bei Freeform kann die zuletzt gespeicherte
Seitenposition andere Widgets überdecken und muss gegebenenfalls angepasst
werden. Ein direkter Transfer in einen Zielcontainer oder zwischen
unterschiedlichen Layouttypen ist noch nicht verfügbar.

Regression: `node --test t/149_widget_tree_operations.test.js t/32_schema5_move_panel.test.js`
und `node --test --test-name-pattern='Widget tree movement persists|Nested freeform container moves' t/35_schema5_scaling.test.js`.
Erwartet: vollständiger Teilbaum und unveränderter Livebestand nach erneutem
Laden; ungültige Ziele verursachen keine Speicherung.

### Widget-Verbund: direkte Kindgroesse (lokal, 1.55.0-dev, Refs #191)

Ausgewaehlte Kinder erhalten unten rechts einen Groessengriff fuer Maus und
Touch. Die Breite rastet auf 1 bis 12 Slotspalten, die Hoehe auf 40 bis 2000
Pixel. Waehrend des Ziehens ist eine Vorschau sichtbar; Pointer-Abbruch oder
Escape stellen die bisherige Darstellung wieder her. Beim Loslassen wird
die validierte Groesse mit dem aktuellen Token als Entwurf gespeichert. Der
Tastaturgriff oeffnet den bestehenden Widgetdialog. Im Smartphone-Hochformat
verhindert die automatische Anordnung das direkte Aendern; eine sichtbare
Meldung verweist auf eine breitere Ansicht. Die bestehende Verschiebung nutzt
Einfuegestellen und Reihenfolge, keine freie Pixelpositionierung. Alternativ
kann ein Kind direkt auf eine Haelfte eines Geschwisterwidgets gezogen werden,
um es davor oder dahinter einzufuegen.

Kopf, Inhalt und Fuss sind gleich gestaltete Slotgruppen in dieser
Reihenfolge, ohne Fixierung an den Containerrand; leere Slots entfallen.
Der Wechsel eines einzelnen Kindes zwischen leeren Slots muss deshalb keine
sichtbare Positionsaenderung erzeugen. Die bestehenden Slotzuordnungen bleiben
aus Kompatibilitaetsgruenden erhalten.

Der reguläre Editor kann Container und Kinder einschließlich ihres gesamten
Teilbaums duplizieren. Neue IDs sind seitenübergreifend eindeutig,
Elternverweise innerhalb der Kopie werden umgeschrieben, und Teilgruppen
werden vom Original gelöst. Ein Kind wird direkt nach dem Original in
derselben Fläche eingeordnet; ein äußerer Rastercontainer erhält einen freien
Rasterplatz. Freeform-Kopien werden wie bestehende Widgetkopien leicht
versetzt und können überlappen. Das 200-Widget-Limit und der gesamte
Baumvertrag gelten vor der Entwurfsspeicherung. Live bleibt unverändert.

Regression: `node --test t/149_widget_tree_operations.test.js t/154_widget_tree_placement.test.js` und
`node --test --test-name-pattern='Nested galleries remain scrollable|Widget tree movement persists' t/35_schema5_scaling.test.js`.
Erwartet: validierte Entwurfsspeicherung, unveraenderter Livebestand,
Abbruch ohne Speicherung, echte Maus-/Touchgesten und vollstaendige
Teilbaumkopien nach erneutem Laden; bei Ueberschreiten des Limits keine
Speicherung. Eine Abnahme auf einem echten Touchgeraet und im FHEM-System
steht aus.

### Widget-Verbund: Scrollen, Kindgroessen und Verschieben (lokal, 1.54.9-dev, Refs #191)

Der Fehler wurde im vorhandenen Freeform-Container mit zwei Galerien
nachvollzogen: Der Inhalt ist hoeher als der Container und wurde abgeschnitten.
Container auf Raster- und Freeformseiten sind jetzt scrollbar und per Tastatur
fokussierbar. Ein ausgewaehltes Kind hebt seinen aeusseren Container ueber
ueberlappende Widgets; seine eigenen Aktionen erhalten keine irrefuehrende
Geometrieaktion des Wurzelwidgets. Die Kind-Auswahl entfernt zuvor aktive
Freeform-Groessenhandles. Groessenbegrenzte verschachtelte Container scrollen
ebenfalls; ausgeblendete Kinder belegen keinen Platz. Im Widgetdialog laesst sich optional eine
Slotgroesse aus 1 bis 12 Spalten und einer Hoehe von 40 bis 2000 CSS-Pixeln
festlegen. Kinder mit passenden Breiten koennen im selben Slot nebeneinander
stehen; bisherige Widgets ohne Groessenangabe bleiben volle Breite. Im
Smartphone-Hochformat werden sie unveraendert in Leserichtung untereinander
mit automatischer Hoehe dargestellt. Die Groesse ist an die Slotzuordnung
gebunden und wird bei der Rueckkehr auf die Seitenflaeche entfernt. Frontend
und Perl validieren dieselben Grenzen; der Entwurf speichert sie zusammen
mit der Elternzuordnung.

Der zusaetzliche Ziehgriff `↕` verschiebt Widgets per Maus oder Touch in eine
markierte Inhaltsflaeche, zwischen Flaechen und zurueck auf die Seite.
Zwischen markierten Einfuegepositionen wird die Geschwisterreihenfolge atomar
gesetzt. Tippen oder Tastaturaktivierung des Ziehgriffs oeffnet alternativ
einen Dialog fuer Ziel und Reihenfolge beziehungsweise Seitenkoordinaten.
Verschachtelte Unterbaeume bleiben erhalten; Zyklen, unbekannte Ziele und
Kollisionen beim Ablegen auf der Seite werden vor dem Speichern gemeldet.
Widgetgruppen muessen vorher aufgeloest werden. Grundrissseiten bieten die
Aktion noch nicht an. Beim Ziehen an den Rand einer scrollbaren Inhaltsflaeche
scrollt diese automatisch.

Die Position innerhalb einer Inhaltsflaeche wird durch Reihenfolge und Breite
im umbrochenen Slotlayout bestimmt. Eine frei ueberlappende pixelgenaue
Positionierung war in diesem Stand noch nicht implementiert; die Groesse
wurde im Widgetdialog eingegeben. Der Regressionstest
umfasst zwei Galerien, Ueberlauf, Scrollposition, Auswahl, ueberlappende
Widgets, Bearbeitung, Vorschau, Desktop/Hochformat sowie echte Maus- und
Touchgesten. Ein weiterer Test prueft Speicherung und Kollisionsfehler im
regulaeren Editor:

```sh
node --test --test-name-pattern='Nested galleries remain scrollable' t/35_schema5_scaling.test.js
node --test --test-name-pattern='Widget tree movement persists' t/35_schema5_scaling.test.js
node --test t/148_widget_tree_parity.test.js t/154_widget_tree_placement.test.js
prove t/92_schema6_persistence.t
```

### Widget-Verbund: Schema-7-Editorpilot (lokal, 1.54.8-dev, Refs #191)

Der reguläre Widgetdialog kann auf FHEM-Versionen mit `widgetTree`-Capability
Container anlegen und bestehende/neue Widgets einer benannten Inhaltsfläche
zuordnen. Schema 5/6 bleiben flach; beim ersten Container oder einer
Hierarchie-/Hochformatregel wird der Entwurf ausdrücklich auf Schema 7
angehoben. Bestehende Seitengeometrien werden dabei nicht automatisch
umgebaut. Der Backendpfad verwendet weiterhin `version6state`/`version6draft`,
validiert Schema 7 aber mit dem gemeinsamen Widgetbaumvertrag und verhindert
ein Zurücksetzen von Entwurf oder Livebestand auf ein älteres Schema.

Der produktive Seitenrenderer mountet nur Wurzelwidgets in GridStack bzw.
Freeform und setzt Kind-Widgets rekursiv in Container-Slots ein. Widgetdialoge
speichern Elternfläche, Geschwisterreihenfolge und optionale Phone-
Hochformatreihenfolge/-sichtbarkeit im selben Entwurf wie die normalen
Widgetparameter. Bedingungs- und Phone-Sichtbarkeit sowie Live-Snapshots
werden auch auf Kinder angewendet. Das Löschen eines Widgets entfernt seinen
Teilbaum. Seitenübergreifendes Verschieben verschachtelter Teilbäume,
Undo/Redo und Teilbaum-Vorlagen sind weiterhin nicht im Editor verfügbar;
bei Containern bleibt die entsprechende Verschiebeaktion deshalb
ausgeblendet. In diesem Pilotstand ist Slotgeometrie noch nicht separat konfigurierbar; Kind-
Widgets behalten die bisher erforderlichen Raster-/Freeformgeometriefelder,
die für die äußere Kollision nur bei Wurzelwidgets zählen.

Der echte Editorbrowserlauf legt zwei Container an, ordnet einen dem anderen
zu, speichert Phone-Regeln und prüft anschließend den produktiven Renderer
auf Desktop und im Smartphone-Hochformat. Er verwendet für FHEM- und
CMS-Dienste ausschließlich In-Memory-Testdoubles:

```sh
node --test --test-name-pattern='Regular widget editor creates|Widget tree preview' t/35_schema5_scaling.test.js
node --test t/22_schema5_widget_panel.test.js t/146_widget_tree.test.js
prove t/92_schema6_persistence.t t/147_widget_tree_boundary.t
perl -c FHEM/01_FHEMCMS.pm
npm run build:check
git diff --check
```

Diese Browser- und Backendregressionen bestehen lokal. Eine Prüfung gegen
eine laufende FHEM-Instanz steht zur Entwicklerabnahme noch aus; die Story
#191 bleibt bis dahin offen und benötigt den Marker `needs-test`.

### Interaktive Widget-Verbund-Testwerkstatt (lokaler Prototyp, Refs #191)

Die browserbasierte Werkstatt unter
`t/151_widget_tree_workbench.html` macht die Teilbaumbasis manuell testbar.
Sie zeigt drei Ebenen echter verschachtelter Container mit Text-, Messwert-
und Galerie-Widgets. Teilbaeume lassen sich kopieren, verschieben, loeschen
und ergaenzen; einzelne Widgets koennen fuer die Phone-Hochformatvorschau
ausgeblendet werden. Das Widgetregister kann lokal als JSON geladen oder
heruntergeladen werden.

Die Werkstatt arbeitet ausschliesslich mit Beispieldaten im Browsergedaechtnis.
Ihre Dienste lehnen FHEM-Befehle und CMS-Speicherung ab; sie ist weder eine
persistente CMS-Konfiguration noch eine Integration in den regulaeren Editor.
Zum manuellen Ausprobieren im Repository-Verzeichnis den eng auf Loopback
gebundenen Testserver starten und die Werkstatt im Browser oeffnen:

```sh
node scripts/serve-widget-tree-workbench.mjs
```

`http://127.0.0.1:8766/t/151_widget_tree_workbench.html`

Der Browserlauf prueft die Interaktionen und echte Vorschau mit:

```sh
node --test --test-name-pattern='Widget tree workbench' t/35_schema5_scaling.test.js
```

### Widget-Verbund: strukturelle Vorlagenuebernahme (lokal, 1.54.7-dev, Refs #191)

Die bestehende Teilbaumbasis kann jetzt einen eigenstaendigen Transferwert
erzeugen und in ein anderes Seitenregister einsetzen:

- `extractWidgetSubtree(widgets,id)` entnimmt ausschliesslich den gewaehlten
  Kopf samt saemtlichen Nachfahren ueber alle Slots. Die bisherige
  Kopfplatzierung wird entfernt; interne Elternverweise bleiben bestehen.
  Einzelmitglieder von Gruppen werden geloest; interne Mehrfachgruppen
  bleiben fuer die spaetere Neuvergabe erhalten. Quelldaten bleiben unveraendert.
- Der Transferwert ist ein normales Widgetregister, **kein neues
  persistentes Vorlagenformat**. JSON-Roundtrip und die bestehenden
  `blueprintDevices`-/`remapBlueprintDevice`-Helfer funktionieren ueber
  das gesamte Register inklusive Sichtbarkeitsregeln, kodierter
  Markupbedingungen, HTML-Deviceattributen und Platzhaltern.
- `insertWidgetSubtree(target,source,id,placement,reservedIds)` fuegt einen
  gewaehlten Quellteilbaum als Kopie mit neuen IDs in ein Zielregister ein.
  Nur explizite Elternreferenzen werden auf die neuen IDs abgebildet.
  Ziel-/Quell-IDs und optional reservierte IDs weiterer Seiten werden
  beruecksichtigt; interne kopierte Gruppen verbinden sich nicht mit
  vorhandenen Zielgruppen. Keine Quellgeschwister werden mitkopiert.
- Die bestehende `duplicateWidgetSubtree`-Funktion verwendet denselben
  Einfuegepfad. Gruppenbereinigung bei Entnahme/Loeschung wird geteilt;
  keine zweite unabhaengige ID- oder Deviceersetzungslogik.
- Vor Rueckgabe wird das komplette Zielregister neu geprueft. Es zaehlt
  dessen endgueltiges Knoten-/Byte-/Bedingungsbudget, nicht die Summe aus
  Quellregister und Zielregister. Ungueltige Quellen/Ziele oder
  Tiefenueberschreitung scheitern ohne Teilaenderungen.

Medien-/Ordnerreferenzen werden beibehalten, nicht kopiert oder hochgeladen.
Die Uebernahme setzt weiterhin denselben CMS-Assetbestand voraus;
kein Versprechen eines CMS-uebergreifenden Medienexports.
Page-/Popup-Linkziele werden ebenfalls nicht umgeschrieben. Ein kuenftiger
Controller muss sie im vollstaendigen Zielkontext pruefen, ebenso
typspezifische Blattdaten und Wurzel-/Slotgeometrie. Gespeicherte Geometrie
wird vom Strukturhelfer nicht geraten oder still angepasst.

Der Browserpilot zeigt Entnahme, JSON-Roundtrip, Deviceersetzung und
Einfuegen mit echten verschachtelten Galerien und Messwerten. Snapshots
des neuen Devices aktualisieren den Messwert, ohne den Player zu ersetzen;
Phone-Regeln, intrinsische Bildhoehe und Dispose bleiben wirksam.
Die Kandidaten werden bewusst in einer inaktiven Vorschau neu aufgebaut;
noch keine Live-Reparenting-/Editor-/Undo-/Transportintegration.

```sh
node --test t/116_condition.test.js t/149_widget_tree_operations.test.js t/150_widget_subtree_transfer.test.js t/74_widget_ids.test.js t/17_schema5_draft.test.js t/122_freeform_groups.test.js
prove t/08_schema5_blueprints.t t/147_widget_tree_boundary.t
node --test --test-name-pattern='Widget tree preview|Widget-Vorlagen|page and widget duplication|direct widget deletion' t/35_schema5_scaling.test.js
npm run build:check
perl -c FHEM/01_FHEMCMS.pm
python3 scripts/generate_changed.py --validate
git diff --check
```

Ausgefuehrt: 59 gezielte Node-Tests einschliesslich realer isolierter
Perl-Entwurfstransaktionen und 28 Perl-Vorlagen-/Formatgrenztests bestanden.
Die Browserlaeufe bestanden mit 94 Teilbaum-, 21 Kopier-, 16 Vorlagen-
und 17 Loeschpruefungen (zusammen 148). Buildcheck, Perl-Syntax,
Releasevalidierung und Diffcheck bestanden.

Die Backendregression prueft ausserdem, dass abgelehnte Teilbaumregister,
Container und Platzierungsfelder weder gespeicherte Vorlagen noch deren
Zustandskennung veraendern. Bestehende flache Vorlagen funktionieren weiter.
Keine neue Schema-/Vorlagenversion, keine automatische Migration und kein
neues Einfuegemenue aktiviert. Gesamtstory weiter In Progress; kein Push.

### Widget-Verbund: atomare Teilbaumoperationen (lokal, 1.54.6-dev, Refs #191)

`widget-tree-operations.js` liefert die naechste gemeinsame Bearbeitungsbasis:

- `removeWidgetSubtree(widgets,id)` entfernt den ganzen Teilbaum ueber alle
  Slots, unabhaengig von der Reihenfolge im flachen Register. Betroffene
  Einzelrestgruppen werden wie bei der bisherigen Loeschung aufgeloest.
- `moveWidgetSubtree(widgets,id,placement)` aendert ausschliesslich die
  explizite Eltern-/Slot-/Reihenfolgezuteilung des Teilbaumkopfs.
  Nachfahren behalten IDs, Inhalte, Bindungen und mobile Overrides.
  `{}` bedeutet Wurzel ohne explizite Reihenfolge, nicht geratenes Ziel.
  Selbst-/Nachfahrenzuordnung, unbekannte Eltern oder Slots und
  Tiefenueberschreitung werden vor Rueckgabe abgelehnt.
- `duplicateWidgetSubtree(widgets,id,placement,reservedIds)` gibt
  `{widgets,rootId,idMap}` zurueck. Alle Nachfahren erhalten frische IDs;
  explizite interne Elternverweise werden ueber die IDabbildung angepasst.
  Andere Seiten koennen ihre belegten IDs ueber das optionale Set reservieren.
  Dieses Set bleibt unveraendert. Kein Ersetzen gleichlautender Texte,
  Devicenamen, Medienreferenzen oder Bedingungswerte.
- Kopierte interne Mehrfachgruppen bekommen gemeinsame neue Gruppen-IDs.
  Teilkopien mit nur einem Gruppenmitglied verlieren die Gruppenzuordnung,
  statt sich unbeabsichtigt mit den Originalen zu verbinden.
- Eingaben werden geklont; das vollstaendige Ergebnisregister muss erneut
  den gemeinsamen Struktur-/Knoten-/Byte-/Bedingungsgrenzen entsprechen.
  Fehler liefern keinen teilweise geaenderten Kandidaten. Vorherige
  Snapshots und kopierte Kindkonfigurationen teilen keine mutierbaren Werte.

Die vorhandene IDbildung fuer Widgetkopien ist unveraendert nach
`uniqueWidgetCopyId` ausgelagert und wird in beiden Pfaden wiederverwendet.
Die produktive flache `deleteWidget`-Entwurfsaktion nutzt bereits denselben
Loeschhelfer; Tokenpruefung, ein atomarer Entwurfsschreibvorgang,
Gruppenbereinigung und unveraenderter Livebestand bleiben erhalten.
Schema 5/6 lehnen Containerdaten weiterhin ab.

**Integrationsgrenze:** Kopieren/Verschieben verschachtelter Daten ist noch
nicht im regulaeren Editor verfuegbar. Die Helfer bearbeiten genau ein
Seitenregister und keine Seitenwechsel oder Raster-/Freeformgeometrie.
Neue Wurzel-/Slotgeometrie muss der spaetere Controller explizit bestimmen
und zusammen mit dem Gesamtformat validieren. Die Vorschau prueft die
Ergebnisdarstellung nach bewusstem Abbau/Neuaufbau; dies ist keine
Live-Reparenting-/Lifecyclegarantie fuer einen laufenden Editor.
Ein allgemeines Widget-Undo/Redo existiert im aktuellen Editor noch nicht:
Vorhanden ist nur die getrennte Wizard-Ruecknahme. Keine zweite,
isolierte Verlaufshaltung oder implizite Speicherung einfuehren.

```sh
node --test t/149_widget_tree_operations.test.js t/17_schema5_draft.test.js t/122_freeform_groups.test.js t/93_freeform.test.js
node --test t/74_widget_ids.test.js t/146_widget_tree.test.js t/148_widget_tree_parity.test.js
node --test --test-name-pattern='Widget tree preview|page and widget duplication|direct widget deletion|Freeform groups support' t/35_schema5_scaling.test.js
npm run build:check
perl -c FHEM/01_FHEMCMS.pm
python3 scripts/generate_changed.py --validate
git diff --check
```

Ausgefuehrt: 39 Teilbaum-/Entwurfs-/Freeform-/Gruppentests sowie 103
ID-/Struktur-/Paritaetstests bestanden (142 Node-Tests). Die bestehenden
Entwurfstests nutzen dabei auch reale isolierte Perltransaktionen.
Die Browserlaeufe bestanden mit 81 Pilot-, 21 Kopier-, 17 Loesch- und
77/77 Desktop-/Phone-Gruppenpruefungen (zusammen 273).
Der Pilot zeigt kopierte und verschobene Galerieteilbaeume mit echten
Playern, neu zugeordneten Eltern, mobilen Regeln und sauberem Dispose.
Buildcheck, Perl-Syntax, Releasevalidierung und Diffcheck bestanden.
Kein Push/Deployment; Gesamtstory weiterhin In Progress.

### Widget-Verbund: gemeinsamer Strukturvertrag (lokal, 1.54.5-dev, Refs #191)

Slotfaehigkeiten und Strukturgrenzen stehen jetzt einmalig in
`FHEM/lib/FHEMCMS/widget-tree-contract.json`. `npm run build` erzeugt daraus
das tief eingefrorene Browsermodul `widget-tree-contract.js`;
`npm run build:check` verweigert veraltete Ausgaben.
Das Backend liest dieselbe kleine statische Datei einmal beim Laden.
Die normale Controls-Erzeugung erfasst beide deploybaren Dateien.

`FHEMCMS_ValidateWidgetTree` prueft intern dieselben Eltern-/Slotregeln,
Zyklen, IDs, 16 Elternkanten, 200 Knoten, Reihenfolgewerttypen,
Phone-Hochformatfelder und gemeinsamen Bedingungsbudgets wie der JS-Index.
Beide Pruefungen erhalten die Eingaben unveraendert. Gueltige Blatt-Typnamen
sind dabei keine Freigabe ihrer Konfiguration: Die bestehenden
typspezifischen Validatoren bleiben fuer spaetere Persistenz verbindlich.
Noch kein neuer Set-/Import-/Speicherpfad ruft die Strukturpruefung auf.
Schema 5/6 bleiben strikt flach und lehnen Containerdaten weiterhin ab.

Die Markup-Bedingungsermittlung nutzt einen gemeinsamen Perl-Helfer mit
der bestehenden Seitenvalidierung. Ungueltige kodierte Bedingungen werden
explizit abgelehnt. Der JS-IDabgleich wurde am absoluten Stringende
verankert; ein abschliessender Zeilenumbruch ist auch im Pilot ungueltig.

Die UTF-8-Groessenpruefung im isolierten Index bzw. Validator begrenzt
jeweils die laufzeiteigene JSON-Serialisierung. Exakte Grenzen fuer
ASCII-/Umlaut-/Emoji-Inhalte sind getestet. **Das ist noch kein
kanonisches Transportformat:** JavaScript und JSON::PP stellen manche
Gleitkommazahlen unterschiedlich dar. Vor einer produktiven Formataktivierung
muss die 1-MiB-Grenze auf den tatsaechlichen Transportbytes der gesamten
Konfiguration geprueft werden; keine Gleichheit neu serialisierter
Zahlen annehmen. Ein eigener Test haelt diese Grenze ausdruecklich fest.

```sh
npm run build
node --test t/116_condition.test.js t/146_widget_tree.test.js t/148_widget_tree_parity.test.js
prove t/*.t
node --test --test-name-pattern='Widget tree preview|Slideshow widget renders' t/35_schema5_scaling.test.js
npm run build:check
perl -c FHEM/01_FHEMCMS.pm
python3 scripts/generate_changed.py --validate
git diff --check
```

Ausgefuehrt: 111 gezielte Node-Tests (darunter 93 Vertrags-/Paritaetstests),
alle 2130 Perltests in 29 Dateien und 540 Browserpruefungen
(69 verschachtelter Pilot sowie 159/159/153 Galerie Desktop/Phone/Reduced Motion)
bestanden. Build/Buildcheck, beide Perl-Syntaxchecks, Releasevalidierung
und Diffcheck bestanden.

Kein Push/Deployment. Die Gesamtstory bleibt In Progress. Noch offen:
vollstaendiger Format-/Entwurfs-/Live-/Vorlagenvertrag, explizite
Formataktivierung, Editor/Teilbaumoperationen und portable Browser-Lifecycle-
Unterstuetzung. Die gemeinsame Strukturpruefung ist kein Ersatz dafuer.

### Widget-Verbund: isolierter Darstellungspilot (lokal, 1.54.4-dev, Refs #191)

Nach dem Hoehenfix ist die gemeinsame Darstellungsbasis implementiert,
aber **noch kein bedienbarer/persistierbarer Container in CMS-Seiten**.
Die Story bleibt In Progress; kein Push/Deployment.

- `widget-tree.js`: zentrale Typfaehigkeit fuer benannte Inhaltsflaechen
  (zunaechst `fhem-container` mit header/content/footer), flaches Register
  mit `placement:{parent,slot,order}` und optional
  `responsive:{phonePortrait:{hidden,order}}`. Alle bestehenden
  Widgettypen bleiben ueber die gemeinsame Factory als Kinder verwendbar;
  weitere geeignete Elternwidgets koennen denselben Slotvertrag nutzen.
- Validierung prueft alle IDs/Eltern/Slots, Zyklen, Tiefe 16/17,
  200 Knoten, 1 MiB und gemeinsame Bedingungsbudgets. Keine zusaetzlichen
  `children`-Listen oder stilles Abschneiden. Der Index besitzt eine Kopie
  der Eingabedaten; Aenderungen am Aufruferobjekt umgehen die Pruefung nicht.
- `cms-widget-container.js` ist eine native Lit-Komponente mit Shadow-DOM
  und benannten Slots. Verborgene Kinder lassen leere Inhaltsflaechen
  verschwinden; `part` und bestehende Theme-/Autohoehen-Tokens bleiben nutzbar.
- `widget-tree-preview.js` setzt die echten Bestandswidgets zusammen.
  Sie ist bewusst nur in der isolierten Testfixture verdrahtet, nicht im
  Seitenrenderer oder Einfuegemenue. Gesamte Vorschau inert; Schreibdienste
  laufen durch `readOnlyWidgetServices`, nicht durch neue Sonderstubs.
  Snapshots und Stalezustand erreichen auch tief verschachtelte Widgets.
- Desktop- und Phone-Hochformatreihenfolge gelten getrennt pro
  Geschwistermenge, einschliesslich Wurzeln. Sichtbarkeit kollabiert ganze
  Teilbaeume. Darstellungsaenderungen ersetzen keine Komponenteninstanzen.
- Fuer Umsortierung nutzt der Pilot `Element.moveBefore` mit
  `connectedMoveCallback` bei Container/Slideshow. Ein Browser ohne
  benoetigte Move-Unterstuetzung wird **vor jeder DOM-/Sichtbarkeitsaenderung**
  explizit abgewiesen. Kein unbemerkter Disconnect-/Reconnect-Fallback.
  Portable Loesung und Lifecycle-Abnahme weiterer Eltern-/Kindtypen bleiben
  vor Produktivaktivierung notwendig; keine Safari-Unterstuetzung behaupten.
- Frontend und Perl akzeptieren Pilotfelder nicht in Schema 5/6.
  Eine bestehende Seite darf diese Daten nicht still zu Geschwistern abflachen.
  Die Backend-Whitelist war bereits strikt; sie wird durch einen eigenen
  Grenztest abgesichert. Noch keine neue Schema-/Speicherversion aktivieren.

Der Pilot prueft drei Container-Ebenen plus zweite Wurzel, Textbausteine,
Einzelbild/laufende Slideshow und einen Messwert mit Snapshotwechsel,
375/390/430/900px, Light-/Dark-Theme, getrennte Wurzel-/Innenreihenfolge, Sichtbarkeitsvererbung,
Aktionssperren, fehlende Move-Unterstuetzung ohne Teilaenderung und Dispose.
JSON-Roundtrip im Node-Test prueft nur das Eigentumsmodell, **keine
produktive FHEM-Persistenz**.

```sh
node --test t/146_widget_tree.test.js
prove t/147_widget_tree_boundary.t
node --test --test-name-pattern='Widget tree preview|Slideshow widget renders' t/35_schema5_scaling.test.js
```

Erwartet: 7 Node-Tests, 10 Perl-Grenztests, 69 Pilot-Browserpruefungen
zuzueglich 471 bestehende Slideshow-Pruefungen.
Ausgefuehrt: alle 461 Node-Tests ausserhalb des Browserrunners und alle
2130 Perltests bestanden. Die gezielten Browserlaeufe bestanden mit
69 Pilot- sowie 2363 bestehenden Galerie-/Seiten-/Dialog-/Widgetauswahl-
Pruefungen (zusammen 2432). Build/Buildcheck, Releasevalidierung,
Perl-Syntax und Diffcheck bestanden. Dies ersetzt weder einen vollstaendigen
Browser-Gesamtlauf noch die noch offene Safari-/Endgeraeteabnahme.
Naechster Integrationsschritt bleibt eine ausdrueckliche neue Formatversion
mit JS-/Perl-Paritaet und vollstaendigem Entwurfs-/Live-/Vorlagenvertrag,
bevor Auswahl/Editor/Seitenrenderer den Container anbieten duerfen.

### Widget-Verbund: erstes Arbeitspaket (lokal, 1.54.3-dev, Refs #191)

Die Story ist auf ausdruecklichen Auftrag In Progress; keine Push- oder
Releasefreigabe. Unterwidgets sollen bei allen fachlich geeigneten bestehenden
und kuenftigen Widgets einsetzbar sein, nicht nur bei Text und Galerien.
Der allgemeine Inhaltsflaechen-/Eigentums-/Laufzeitvertrag steht als
**noch nicht implementierter Architekturentwurf** im
[Styleguide](entwicklerdoku_und_styleguides.md#widget-verbund-allgemeiner-inhaltsflaechenvertrag-refs-191).
Noch keine neue Speicherformatversion, Containerdaten oder Editorfunktion.

Der vorgezogene Bestandsfix behebt eine unabhaengige Hoehenregression:
Freeform-Stack setzt Wrapper und Komponentenhost auf `height:auto`;
die Slideshow hatte nur absolut positionierten Inhalt und brach deshalb auf
Hoehe 0 zusammen. Der Artikel nutzt jetzt den bestehenden
`--cms-widget-height`-Vertrag und ein intrinsisches 4:3-Verhaeltnis.
Bei definierten Kachelhoehen bleibt deren Groesse vorrangig.
Es gibt keine gespeicherte Geometrieaenderung, Remounts oder neue Dienste.

Die vorhandene Browserfixture prueft den echten Stack-CSS-Pfad mit Text und
zwei Galerien (Einzel-/Mehrbild, contain/cover), Breiten
375/390/430/844/390, nicht ueberlappenden Bildflaechen, explizitem
Desktop-Rueckwechsel, unveraenderten Playern und sauberem Dispose.
Der neue Test wurde vor dem Fix reproduzierbar rot und danach gruen.
Die vollstaendige Containerstory bleibt In Progress; das ist nur ihr
unabhaengig testbarer Hoehenfix samt Vertragsentwurf.

```sh
node --test --test-name-pattern='Slideshow widget renders' t/35_schema5_scaling.test.js
```

Erwartet: 159/159/153 Browserpruefungen fuer Desktop, 390px und Reduced Motion.
Ausgefuehrt: diese 471 sowie 55 weitere Galerie-/WebP-/Netzwerk-/Touch-
Browserpruefungen bestanden (insgesamt 526), ausserdem 19 Node- und
28 Perlpruefungen. Build, Buildcheck, Releasevalidierung, Perl-Syntax und
Diffcheck bestanden. Echte Safari-/iPad-Abnahme steht aus.

### Release 1.18.0: abgegrenzter Umfang und Bilddokumentation

Freigabe am 02.12.2026 fuer dev und main einschliesslich Dokumentation,
Wiki-Bildern und GIFs. Die Release-Warteschlange enthielt #255, #293 sowie
#318 bis #340. Releasebranch: `release/1.18.0-20261202`, Basis
`ca878568` (main 1.17.0), Release-Metadaten `c9e5a91b`.

Die Uebernahme erfolgte als issuebezogene Patches, nicht als dev-Merge oder
Dateikopie. Dev-Versionshunks wurden durch stabile Metadaten ersetzt;
das generierte Preview-Bundle wurde aus den Releasequellen neu gebaut.
KI-Instructions/Skills bleiben auf dev. Der nicht freigegebene Commit
`cafa2ca5` (#290, Gestenbasis) und sonstiger unfreigegebener Entwicklungsstand
sind ausdruecklich nicht enthalten.

| Umfang | Urspruengliche Dev-Commits |
|---|---|
| #293 Energie | `7a38ae33`, `76f5696d`, `ce7625ad`, `b41292dd`, `98179925` |
| #325 Katalog / #327 Discovery | `ed1077f4`, `2bc2623d` |
| #329 Layout / #326 Cockpit / #328 Quellen | `9a9df841`, `47d77bde`, `9ad5c037` |
| #330 Magic und Folgekorrekturen | `5debb637`, `d4df687e`, `43da6ea5`, `2f94124a` |
| #331 Guided / #332 Rollback | `b3b1ac9b`, `f6372d5f` |
| #324 Integration / Tests | `db686a82`, `7b43438b`, `3c4f2d72`, `9da119e9` |
| #318 und Teilaufgaben #319 bis #323 | `f813495a`, `6f29347c`, `6a3e88da`, `3e9bfedd`, `b1766ede`, `c7bb260e` |
| #333 Administration / #334 UI-Vertraege / #335 CI | `e776d0b7`, `757ca80e`, `ce52ed3f` |
| #336 Navigation / #337 Wizarddialog | `9b931c90`, `d86e9111` |
| #338 Ordnernamen / #339 Widgetwahl | `3a0125a6`, `6ec255e2`, `4d351f35`, `c3339fba` |
| #340 Galerie und Dialog | `f5c364e6`, `0aed7464`, `717732af` |

#255 ist die vom Entwickler bestaetigte Geraete-/Safari-Abnahme ohne neuen
eindeutig nachgewiesenen Absturzfix. Die urspruenglichen Dev-Versionsdateien
und internen KI-Vorgaben sind keine auszuliefernden Funktionsaenderungen.

Die neuen Anwenderanleitungen `docs/EINRICHTUNG.md` und
`docs/BILDERGALERIE.md` verwenden echte Komponenten mit neutralen Beispieldaten.
15 Screenshots wurden in einem isolierten lokalen Headless-Chrome-Aufbau
aufgenommen; keine produktiven Geraete-/CMS-Schreibaktionen. Die beiden GIFs
haben 9 beziehungsweise 6 Frames, Endlosschleife und nachweislich exakt
2500 ms pro Frame. Ihre Einzelbilder bleiben als bewegungsfreie Alternative
verfuegbar. Das Wiki aktualisiert ausserdem Start, Navigation, Widgets,
Administration, Assets und Versionshinweise; alle 25 publizierten Dateien
wurden bytegenau ueber die oeffentliche Raw-Quelle geprueft.

Lokale Releasepruefung: 2046 Perltests, 435 Node-Tests ausserhalb des
Browserrunners, Build/Buildcheck, Releasevalidierung und Diffcheck.
Der umfassende Browserlauf bestand bis auf einen haengenden lokalen
Chrome-Zoomprozess; die isolierte Wiederholung aller fuenf Zoom-/Breitenfaelle
bestand anschliessend. Dev-CI `46975043339` und Controls `46975043325`
bestanden vollstaendig; geaenderte Dev-Updatedateien, Controls und CHANGED
wurden bytegenau geprueft. Main-CI wird nach dem Releasepush gesondert geprueft.

### Bild anzeigen / Slideshow (lokal, 1.54.2-dev, Refs #340)

Widgetauswahl und Konfiguration heissen jetzt „Bild anzeigen / Slideshow“.
Typ, gespeicherte IDs und Konfigurationsschema bleiben unveraendert.
Im damaligen Stand verwendete die Hintergrundfarbe eine aufklappbare Farbauswahl mit einem
durchgestrichenen Transparent-Farbfeld und nativer Farbeingabe. Keine separate
Transparent-Checkbox. Der eingebettete Browser unterstuetzt `input[type=color]`
mit `alpha` nicht (Probe: `#12345600` wird auf `#123456` gekuerzt);
deshalb ist das transparente Feld innerhalb der Farbauswahl implementiert,
statt einen nicht uebermittelten nativen Leerwert vorauszusetzen.
Die zuletzt gewaehlte Farbe bleibt beim Umschalten im offenen Dialog erhalten.
Gespeichert wird weiterhin ausschliesslich `transparent` oder `#RRGGBB`.
Diese Darstellung wurde lokal mit #341 durch die direkte native Farbauswahl
und eine separate Transparenzoption ersetzt.

Pfeile und Punkte stehen als Checkboxen in einer gemeinsamen Zeile.
Das Intervall steht nur bei aktivem Autoplay neben dessen Checkboxtext.
Bei ausgeschaltetem Autoplay ist die Eingabe versteckt und deaktiviert;
eine ungueltige versteckte Eingabe blockiert das Speichern nicht.
Aus-/Einschalten erhaelt den eingegebenen Wert; erneutes Oeffnen verwirft
ungespeicherte Eingaben und stellt die konfigurierte Dauer wieder her.

Am Ende einer Ordner-Bildliste darf ein ausstehender Katalogabruf den
Bildwechsel nicht blockieren. Der Abruf laeuft im Hintergrund; solange er
aussteht, startet ein weiterer Durchlauf keinen neuen Schleifenabruf.
Vorhandene Bilder laufen weiter, eine aktualisierte Auswahl erhaelt nach
Moeglichkeit das gerade sichtbare Bild. Player und Timer bleiben pro Widget
unabhaengig; ein Einzelbild benoetigt keinen Autoplay-Timer.

Der Mehrfachbild-Picker zeigt eine hoehenbegrenzte, scrollbare
Auswahl mit lazy geladenen 64px-Vorschaubildern, Wiedergabenummer, Dateiname
und Ordnerpfad. Die Anzahl ist unmittelbar sichtbar. Sortieren und Entfernen
stehen als eigene Aktionsgruppe daneben, auf Phone darunter. Entfernen
loescht weiterhin nur den Auswahlverweis. Fehlende Assets bleiben erkennbar
und verhindern unveraendert das Bestaetigen einer ungueltigen Auswahl.

Regression: `node --test --test-name-pattern='Slideshow|Assetmanager selects multiple|shared Assetmanager handles|All widget configuration dialogs show previews without writes' t/35_schema5_scaling.test.js`
prueft 7 Browserfaelle mit insgesamt 922 Checks. Darin enthalten sind echte
parallele Einzelbild-/Mehrbild-Widgets, ein ueber mehrere Durchlaeufe
zurueckgehaltener Katalogabruf, Color-/Transparenzserialisierung, die integrierte
Transparent-Auswahl, bedingtes Intervall, einzeilige Optionen, Tastaturfokus,
Reihenfolge und die Auswahl auf Desktop/390px. Dazu kommen 19 Node-Checks
aus `t/137_slideshow_playback.test.js` und `t/138_slideshow_sources.test.js`
sowie 28 Perl-Checks aus `t/141_slideshow_validation.t`.
Auf dem lokalen Testserver wurden zwei vorhandene Widgets (7 Bilder und
1 Bild) ohne CMS-/Geraeteschreibzugriff geprueft. Das echte Auswahlbild laedt,
bei 390px gibt es keinen horizontalen Ueberlauf und die Aktionen bleiben
mindestens 48px gross. Kein Nachweis fuer das Verhalten auf physischem Safari.

### Gefuehrte Geraete-Widgetwahl (lokal, 1.54.0-dev, Refs #339)

Der Freeform-Ablauf beginnt mit Darstellung, Zielgeraet, Farbschema und
Einsatzzweck im Cockpit. Danach folgen Raeume, Geraete mit Widgetwahl
(einschliesslich Highlights-Pruefung), einmalige Layoutdichte an der echten
Seitenvorschau und Zusammenfassung. Es gibt keinen zweiten Zweckdialog und
keine Dichteabfrage im Cockpit. Im Raster entfallen die Freeform-Dichteschritte.
Alle/Keine stehen unmittelbar ueber der kompakten, weiterhin sortierbaren
Raumliste; die 48-Pixel-Ziele bleiben erhalten.

Jedes Geraet besitzt einen passenden automatischen Vorschlag und explizite
Alternativen: erkannte Spezialwidgets, Tabelle, einzelne Messwerte sowie
Diagramm oder Graph fuer numerische Readings. Die automatische Auswahl kann
nach der Logpruefung um einen Verlauf ergaenzt werden; eine explizite Auswahl
bleibt dagegen erhalten und wird auch nicht durch Raumklima-Gruppierung ersetzt.
Auswahlen gelten pro Raum und Geraet, ueberstehen Zurueck/Weiter und werden
bei laufenden Logpruefungen gegen spaete Antworten abgesichert. Explizite
Verlaeufe erfordern eine bestaetigte DbLog-/FileLog-Readingzuordnung; fehlendes
Logging blockiert die Uebernahme mit Korrekturhinweis statt stiller Ersatzkarte.

Die Vorschauen neben den Geraeten verwenden echte Widgetkomponenten mit
derselben Adapterkonfiguration und den eingelesenen Geraetesnapshots.
Sichtbare Karten werden bei Bedarf eingehaengt; nicht sichtbare Vorschauen
starten keine Historyabfragen. Ein gemeinsamer lesender Servicefilter sperrt
Geraetebefehle, Konfigurations-/Assetaenderungen und Popups; inert/view-only
verhindern Interaktion. Wechsel, Abwahl, Ruecknavigation, Suspend und Schliessen
entfernen Komponenten und Observer. Auf schmalen Displays steht die Vorschau
unter der Auswahl statt daneben.

Eine Kontaktkarte ist eine lesende Offen/Geschlossen-Anzeige, kein Shutter.
Bei mehreren erkannten Kontaktreadings nennt jede Kontaktkartenalternative
ihr Reading direkt. Es gibt keine allgemeine Kontakt-Reading-Pflicht fuer
Geraete mit anderer Darstellung. Magic behaelt seine strengere automatische
Mehrdeutigkeitspruefung.

Nachweis: `node --test t/52_schema5_setup_wizard.test.js
t/136_wizard_bento.test.js t/19_schema5_editor.test.js` prueft Alternativen,
Zuordnung, Stale-Antworten, Previewlebenszyklus und echte isolierte
Perl-Persistenz fuer Raster/Freeform inklusive Graph. Chrome:
`node --test --test-name-pattern='Einrichtungsassistent zeigt echten Fortschritt|All widget configuration dialogs show previews without writes' t/35_schema5_scaling.test.js`
prueft Desktop/390px, reale Graph-/Chartkomponenten, Ruecknavigation,
Sammelaktionen und programmgesteuert blockierte Schreibservices.
Zusaetzlich lokaler Testserver mit echtem lesendem Geraetekatalog:
Widgetalternativen, inaktive Graphvorschau, keine Kontaktpflicht und kein
horizontales Ueberlaufen; Speichern im isolierten Pruefaufbau gesperrt.

### Assetrichtlinien in der globalen Administration (Refs #333, lokal)

Der Assetmanager enthaelt keine Richtlinieneditoren mehr. Uploadaccept und
Quotenanzeige nutzen weiterhin den geladenen Katalog; Neu laden bleibt erhalten.
Die globale Administration bietet je aktivem CMS **Assetmanager verwalten**.
Verwaiste Verzeichnisse bieten die Aktion nicht an, gesperrte CMS keine
schreibbare Aktion. Das Popup laedt den Katalog fuer genau dieses CMS ohne
Schema-/Konfigurationsimport, bearbeitet Endungen und Bytegrenzen lokal und
speichert erst nach explizitem Speichern. Abbruch/X/Escape pruefen Dirty/Busy.

Der bestehende FhemClient-Assetpfad bleibt massgeblich: FHEMWEB-Rechte und CSRF,
Katalogtoken, serverseitige Typ-/Groessenvalidierung und feste Sperre aktiver
Web-/Skriptformate bleiben unveraendert (SVG ist seit 2026-12-14 ein geprueftes
Bildformat, siehe „SVG im Assetmanager“). Es wird keine neue Adminrolle behauptet.
Speichern ist erst bestaetigt, wenn response.state den angefragten Richtlinien
entspricht. Fehler bleiben sichtbar; Neu laden aktualisiert Konflikttoken und
Katalog, ohne automatischen Schreibretry. Tests: t/51_asset_manager.html,
t/69_cms_admin.html, bestehende Asset-Perl-/Clienttests; Chrome auch bei 390px.

Für neue CMS-Entwicklungen und das Refactoring ist die
[Entwicklerdoku und der Styleguide](./entwicklerdoku_und_styleguides.md) führend.
Für neue visuelle Gestaltungsentscheidungen ist zusätzlich der
[fhem-cms-ui-Skill](../.github/skills/fhem-cms-ui/SKILL.md) führend. Er ersetzt
keine bestehenden Architektur-, Sicherheits-, Barrierefreiheits- oder
Kompatibilitätsverträge.
Bei abweichenden Architektur- und Gestaltungsvorgaben in dieser Datei gilt das
neue Dokument als Ziel. Die nachfolgenden Beschreibungen dokumentieren teilweise
den bisherigen oder einen früher geplanten Stand; sie sind kein Nachweis, dass das
neue Ziel bereits umgesetzt ist. Übergang, Datenmigration und abweichendes Verhalten
werden vor der jeweiligen Umsetzung geklärt und in den Issues festgehalten.

## Wizard: Erstinstallation, Wiederholung und Standardbild (lokale Nachbesserung)

Der Einfuegen-Eintrag und der manuelle Editoraufruf sind nur fuer eine
unveraenderte initiale Live-Konfiguration freigegeben. Ein vorhandener
Entwurf verhindert die Wiederholung nicht: Neue Vorschlaege werden aus der
leeren Live-Konfiguration statt aus dem alten Entwurf erstellt. Beim Oeffnen
und vor dem Speichern wird gewarnt, dass alle Entwurfsseiten geloescht und
neu angelegt werden. Erst die ausdrueckliche Ersetzungsbestaetigung speichert;
Abbruch und Vorschau veraendern nichts. Die vorhandene Tokenpruefung und
Wizard-Ruecknahme bleiben erhalten. Nach Veroeffentlichung sowie fuer alte
aktive CMS-Geraete ist der Menueeintrag verborgen und ein veralteter
manueller Aufruf wird sichtbar abgewiesen.

Beim erneuten Wizardlauf werden auch Raster, Seitenformat, Navigation und
Freeform-Geometrie aus der leeren Live-Basis statt dem bisherigen Entwurf
neu aufgebaut. Ein Raster-Neuaufbau nach einem Schema-6-Entwurf behaelt
Schema 6 als Speicherformat, ohne Canvas-/Rect-/Shared-Frame-Werte des
alten Entwurfs zu uebernehmen. Der serverseitige Downgradeschutz bleibt
unveraendert. Kein vorzeitiges Verwerfen/Purge: Erst die bestaetigte atomare
Wizard-Speicherung ersetzt den Entwurf; Wizard-Undo stellt den vorherigen
Entwurf bytegenau wieder her. Live und Assets bleiben erhalten.
Regression: t/52_schema5_setup_wizard.test.js prueft Guided/Magic fuer alte
Schema-5-Raster-, Schema-6-Freeform- und Schema-6-Rasterentwuerfe gegen echte
Perl-Persistenz inklusive Undo; t/53_schema5_setup_wizard.html prueft den
Editor-Remount vom alten Freeform zum neuen Raster.

Magic zeigt auch in Freeform das mitgelieferte Strandfoto. Die aktionsfreie
Vorschau bekommt dafuer ausschliesslich einen booleschen Hinweis und verwendet
die feste mitgelieferte Bildadresse, niemals frei uebergebene URLs.
Erst die Uebernahme laedt das Bild ueber den vorhandenen validierten
Magic-Medienpfad mit Bereinigungs-Lease hoch und setzt den Medienpfad auf
allen neuen Seiten. Schema-/Pfadvalidierung bleiben unveraendert.
Uploadfehler verhindern das Speichern; Speicherfehler nutzen die vorhandene
referenzgeschuetzte Bereinigung. Volvo-/Thermostat-Spezialwidgets erzeugen
keinen zusaetzlichen Kontakt-Mehrdeutigkeitsfehler. Die MAX-Einstellungen
`windowOpenDuration` und `windowOpenTemperature` sind keine Kontaktkandidaten;
echte uneindeutige Kontakt-Readings werden weiterhin gemeldet.

Regressionen: `node --test t/19_schema5_editor.test.js
t/52_schema5_setup_wizard.test.js t/105_pin_readings.test.js
t/132_automatic_widget_icon.test.js t/70_device_first.test.js`
sowie die Chrome-Faelle `Einrichtungsassistent` und `page settings preview`
in `t/35_schema5_scaling.test.js`: Entwurf erneut ersetzen ohne doppelte
Seiten, Abbruch, Konflikttoken, aktive Altgeraete, veroeffentlichter
Wizardstand und sichtbares Standardbild ohne Vorschau-Upload.

## Wizard: inhaltsgerechte Navigation und Karten (lokale Nachbesserung)

Der Editor misst neue Freeform-Wizardnavigationen mit dem echten Renderer
in der Zielbreite. Ueberschaubare Umbrueche erhalten ihre tatsaechliche Hoehe;
bei mehr als einem Drittel der Geraetehoehe wird stattdessen eine kompakte
Zeile reserviert. Der Desktop-Fit prueft auch mehrzeilige Linkrechtecke.
Gespeicherte Formate und Navigationsrechtecke bleiben unveraendert.
Im kompakten Menue gibt es im Editor einen eigenen, unskalierten
48-Pixel-Knopf zum Bearbeiten der Navigation; er wird beim Beenden entfernt.

Ein reiner Statusvorschlag fuer ein komplexes Geraet wird bei mehreren
geeigneten Readings durch eine lesende Tabelle mit hoechstens 20 ausgewaehlten
Readingreferenzen ersetzt. Bekannte Messwerte haben Vorrang, weitere numerische
Readings folgen vor Texten. Technische Geheimnisfelder, Kontrollzeichen,
URL-/JSON-Nutzlasten und lange Texte werden nicht automatisch vorgeschlagen.
Spezialwidgets und bewusst ausgeschlossene oder mehrdeutige Zuordnungen bleiben
erhalten. Tabellenhoehen beruecksichtigen die Zeilenzahl; Diagramme und Slider
reservieren ausreichend Platz fuer Header, Plot bzw. Touch-Steuerung.
Das Drehsymbol steht direkt an den Freeform-Vorschauen nur fuer Smartphone
und Tablets ohne vorgegebenes Bestandsformat zur Verfuegung.

Regressionen: `node --test t/52_schema5_setup_wizard.test.js
t/136_wizard_bento.test.js t/93_freeform.test.js t/19_schema5_editor.test.js`
und `node --test --test-name-pattern='page settings preview|Einrichtungsassistent|editor tools require activation'
t/35_schema5_scaling.test.js`.
Chrome prueft reale Karten einzeln und kombiniert auf Phone, Tablet und Desktop
mit `scrollHeight <= clientHeight + 1` und `scrollWidth <= clientWidth + 1`,
die gemessene mehrzeilige Navigation, Vorschau-/Speicherparitaet,
den erreichbaren Bearbeitenknopf und das ausgeblendete Desktop-Drehsymbol.

## Wizard-Navigationshoehe (dev, 1.52.1-dev, Refs #330)

Neue Freeform-Wizardseiten reservieren fuer die horizontale, adaptive
Navigation genau eine Zeile, unabhaengig von der Zahl der Raumseiten.
Bei Platzmangel nutzt die Navigation ihr kompaktes Menue, auch auf dem
Desktop, damit lange Seitentitel keine Widgets ueberdecken.
Bestehende Seitenformate und Navigationsrechtecke bleiben unveraendert.
Bereits mit uebergrosser Navigation gespeicherte Entwuerfe werden nicht
automatisch umgebaut; fuer den korrigierten Vorschlag den Wizard erneut
auf einem leeren Teststand ausfuehren.

Regression: `node --test t/52_schema5_setup_wizard.test.js` prueft 20 Raeume
mit und ohne Magic-Startuebersicht auf allen Zielgeraeten und in beiden
Ausrichtungen. Navigationshoehe hoechstens 100 Pixel, erste Widgets in der
oberen Geraetehaelfte und kein Ueberlappen der Navigation sind Pflicht.

## Wizard-Discovery: erster Teilstand (dev, Refs #327)

Magic beschränkt Geräte nicht mehr auf eine feste Typ-Positivliste, sondern
verwendet die vorhandenen konservativen Widgetvorschläge. Explizite Systemtypen
und technische Räume bleiben ausgeschlossen. Ein Schaltervorschlag benötigt
zusätzlich einen bestätigten `on`-/`off`-Zustand; unbekannte Zustände können
weiterhin als lesender Wert vorgeschlagen werden. Magic schneidet geeignete
Räume und Widgets nicht mehr bei acht Einträgen ab; bei Überschreiten der
CMS-Grenzen von 50 Seiten oder 200 Widgets pro Seite wird ausdrücklich auf
die geführte Auswahl verwiesen. Bereits vorhandene Seiten zählen beim
anschließenden Speichern zum Seitenlimit. Bei Raster-Magic werden Navigation
und Layout vor dem Hintergrundupload vorbereitet; ein Vorbereitungsfehler
verursacht deshalb keinen Upload. Ein neu angelegtes Hintergrundbild erhält
anschließend pro Upload eine zufällige, auf zehn Minuten begrenzte und nur für
Magic gültige Bereinigungs-Lease. Parallele Wizards teilen dieselbe Bilddatei,
aber jede Lease muss einzeln freigegeben sein. Nach erfolgreichem Speichern wird
die Lease ohne Löschen des Bildes freigegeben. Bei abgebrochenem oder
fehlgeschlagenem Speichern prüft der Server Dateiintegrität und Verwendungen
in Live, Entwurf und gültigem Rollback-Snapshot erneut; verwendete, vorhandene
oder normale Medien werden nicht entfernt. Die Prüfung schlägt geschlossen
fehl. Kann die Bereinigung nicht bestätigt werden oder läuft die Lease ab,
bleibt die Datei erhalten.
`prove t/94_wizard_media_cleanup.t t/93_wizard_rollback.t t/07_asset_manager.t`
prüft Uploadberechtigung, Integrität sowie Live-, Entwurfs- und
Rollbackverwendungen; `node --test t/05_fhem_client.test.js
t/52_schema5_setup_wizard.test.js` deckt Transport, Abbruch und
Speicherfehler ab.
Ist für alle neu befüllten Rasterseiten bereits ein Hintergrund vorhanden,
unterbleibt der Upload vollständig; bei gemischten Seiten wird ein einziges
Bild nur den Seiten ohne bisherigen Hintergrund zugeordnet.
Magic und die geführte Auswahl kombinieren genau einen eindeutig erkannten
Temperatur- und einen separaten Luftfeuchtigkeitssensor desselben Raums zu
einer gemeinsamen, lesenden Raumklimatabelle. Bei mehrdeutiger Zuordnung
werden keine Geräte willkürlich kombiniert; ein vorhandener Temperaturverlauf
bleibt als zusätzliches Diagramm erhalten. Die geführte Zusammenfassung nennt
beide Geräte und erklärt mehrdeutige Klimaquellen samt Rückweg zur
Geräteauswahl. Ungültige Luftfeuchte wird weiterhin ausgeschlossen.
Bei mehreren Kontakt-Readings kann in der geführten Geräteauswahl eine
Kontaktkartenalternative mit ihrem Reading ausdrücklich gewählt werden.
Nur beim Einlesen als offen oder geschlossen erkennbare Werte werden als
Kontaktkarte angeboten. Andere Darstellungen erzwingen keine Kontaktzuordnung.
Die Auswahl bleibt bei Rücknavigation erhalten und
Änderungen während der Logprüfung erfordern eine erneute Zusammenfassung.
`node --test t/52_schema5_setup_wizard.test.js` und
`node --test --test-name-pattern='Einrichtungsassistent zeigt echten Fortschritt' t/35_schema5_scaling.test.js`
prüfen Auswahl, Konflikte, Desktop und 390 px ohne Gerätebefehle.
Hat ein Gerät mehrere als Thermostat geeignete Kanäle, ordnet Magic keinen
davon automatisch zu. Die Freeform-Vorschau nennt Gerät und Kandidaten; der
Rastermodus stoppt vor Hintergrundupload und Speicherung und verweist auf
die geführte Auswahl. Ein einziger geeigneter Kanal wird weiterhin übernommen.
Das gilt auch, wenn die mehrdeutigen Kanäle selbst demselben Raum zugeordnet
sind: Ihre Thermostatvorschläge werden nicht über den direkten Raumscan
übernommen. Die geführte Auswahl erlaubt weiterhin die explizite Auswahl.
Kanäle mit expliziter Zuordnung zu einem anderen nichttechnischen Raum werden
nicht dem Raum des übergeordneten Geräts zugewiesen. Auch diese Abweichung
wird in der Vorschau erklärt; im Rastermodus wird die Erstellung gestoppt.
In der geführten Raumauswahl steht je Raum nur ein 48-Pixel-Rastergriff ganz
links. Er erlaubt Drag-and-drop, Touch-/Stiftziehen und nach Fokussieren die
Tasten Hoch/Runter sowie Pos1/Ende. Separate Pfeilbuttons entfallen.
Abgebrochene Touch-Gesten aendern die Reihenfolge nicht. Die Auswahl bleibt dabei erhalten,
und der erste ausgewählte Raum wird zunächst als Startseite vorgeschlagen.
Die generierten Raumseiten behalten ihre gewählte Reihenfolge. Der bestehende
Schutz einer vorhandenen Freeform-Startseite gilt unverändert.
Bekannte technische Räume und Räume ausschließlich mit Systemgeräten werden
anfangs abgewählt; Systemgeräte sind in gewählten Räumen ebenfalls abgewählt.
Alle erkannten Räume und Geräte bleiben ausdrücklich manuell auswählbar.
Geräte ohne gültigen Raum erscheinen in einer zunächst abgewählten Gruppe
„Ohne Raum“ mit kollisionsfreiem Namen; Magic zeigt sie in der Freeform-Vorschau
an, ohne sie automatisch zu übernehmen. Systemgeräte bleiben auch dabei
standardmäßig abgewählt.
Kann Magic mangels unterstützter Geräte keine Seite erzeugen, nennt die
Fehlermeldung die nicht automatisch übernommenen Geräte nach Räumen und
verweist auf die geführte Auswahl.
Der FHEM-Client stellt gültige `group`- und `genericDeviceType`-Attribute
zusätzlich als Hinweise bereit; fehlerhafte Attribute werden als
Metadatenwarnungen gekennzeichnet und in der geführten Geräteauswahl angezeigt.
Weder diese Hinweise noch `webCmd` begründen einen Steuerbefehl. Die Tests
`node --test t/05_fhem_client.test.js t/52_schema5_setup_wizard.test.js`
prüfen Grenzfälle und die weiterhin erforderlichen `PossibleSets`.
Während einer Assistentensitzung teilen sich beide Modi eine erfolgreiche
Geräteabfrage. Fehler werden angezeigt und beim nächsten Versuch erneut
abgefragt; beim erneuten Öffnen des Assistenten wird erneut gelesen. Beim
Zurücknavigieren bleiben die Raumauswahl und -reihenfolge sowie Titel,
Seitenauswahl, Startseite und die Auswahl unveränderter Widgetvorschläge der
geführten Zusammenfassung erhalten. Neue oder geänderte Vorschläge werden
nicht aufgrund einer früheren Auswahl automatisch abgewählt. Die
Zusammenfassung zeigt die Anzahl gewählter Seiten und bei Freeform das
Zielgerät, die Ausrichtung, die Maße und das tatsächlich gewählte Farbschema.
Dieser Teilstand erfüllt noch nicht die vollständige Discovery-Story oder den
neuen Magic-/Guided-Wizard.

Freeform-Magic ergänzt bei einer unveränderten initialen Konfiguration eine
eigene Startübersicht und behält für jeden geeigneten Raum eine separate
Navigationsseite. Die Übersicht übernimmt höchstens zwölf bereits nachgewiesene
Widgetvorschläge reihum aus den Räumen; sie erfindet keine Geräte oder
Funktionen. Alle Vorschläge bleiben auf ihren Raumseiten erhalten. Die
Startübersicht zählt zum Seitenlimit und bestehende Konfigurationen werden
nicht automatisch umgestellt. Die tatsächliche Vorschau ist der anschließend
gespeicherte Entwurf; sie sendet keine Gerätebefehle.
`node --test t/52_schema5_setup_wizard.test.js t/136_wizard_bento.test.js`
und `node --test --test-name-pattern='Einrichtungsassistent zeigt echten Fortschritt' t/35_schema5_scaling.test.js`
prüfen Raumverteilung, Titelkollisionen, Schema-6-Validierung, Navigation und
Vorschau/Speicherung bei Desktop und 390 px. Die tatsächliche aktionsfreie
Iframe-Vorschau der Startübersicht und einer Raumseite wird zusätzlich mit
`node --test --test-name-pattern='page settings preview shows the real phone page' t/35_schema5_scaling.test.js`
geprüft.

Beim Ergänzen eines bereits vorhandenen Entwurfs verlangen Magic und die
geführte Auswahl vor Hintergrundupload und Speicherung eine ausdrückliche
Bestätigung. Der Dialog erklärt die verfügbare Rücknahme nach dem Speichern;
Zurück erhält die Auswahl und stellt die Vorschau wieder her. Die
Zustandskennung wird nach Bestätigung erneut geprüft. Regressionen:
`node --test t/52_schema5_setup_wizard.test.js` und der obige Iframe-Test.
Dies ersetzt weder den geforderten atomaren Snapshot noch den Undo-Vertrag.

Für die geführte Auswahl ist ein Einsatzzweck wählbar. Bei „Ein Raum“ wird
beim ersten Scan nur der erste nichttechnische Raum mit einem Nicht-Systemgerät
vorausgewählt. „Energie“
wählt nur Geräte mit eindeutig erkanntem PV-Reading, „Sicherheit“ nur
nachweisbare Tür-/Fensterkontakte und jeweils deren nichttechnische Räume vor.
Andere Geräte bleiben manuell auswählbar; ohne Treffer erklärt ein Hinweis
die erforderliche manuelle Auswahl. Bestehende Entscheidungen werden beim Zurückgehen oder Zweckwechsel
nicht überschrieben; die Zusammenfassung nennt den zuletzt gewählten Zweck.
Ungültige Werte werden mit einem sichtbaren Fehler abgewiesen. Die Auswahlfelder
im Assistenten besitzen mindestens 48 × 48 CSS-Pixel. Dies ist ein Teil des
Guided Mode; Zweck und Darstellung werden nur im Cockpit abgefragt.
Im geführten Freeform-Ablauf folgen auf die Geräteauswahl getrennte Ansichten
für Widgetvorschläge, Layoutdichte und Zusammenfassung. Jede zeigt die echte
aktionsfreie Vorschau. Vorschaufehler nennen den betroffenen Raum als lesbaren
Inline-Text statt nur als Statussymbol. Die Vorschauseiten bleiben auch bei
einem ungueltigen Layout auswaehlbar. Von den Highlights ist der Wechsel zur
Dichtekorrektur weiterhin erlaubt; der Wechsel zur Zusammenfassung und das
Speichern bleiben dagegen bis zur erfolgreichen Vorschau gesperrt.
Ein zu grosses Layout muss durch kompakte Dichte, ein breiteres Zielgeraet
oder weniger Highlights korrigiert werden; keine Widgets werden still verworfen.
Seitenauswahl und Dichte bleiben bei Zurück und erneutem Weiter erhalten.
Die vier Cockpit-Aktionen teilen am Desktop eine gleich hohe Zeile; kleinere
Ansichten nutzen ein ausgerichtetes Zwei- bzw. Einspaltenraster.
Regression: `node --test t/52_schema5_setup_wizard.test.js` und Browserfall
`Einrichtungsassistent zeigt echten Fortschritt` in `t/35_schema5_scaling.test.js`.
Dieser prueft auch einen echten Hoehenueberlauf mit 48 Schaltern und die
Korrektur ueber kompakte Dichte bis zur Zusammenfassung, ohne zu speichern.
Für Freeform folgt auf das Cockpit ein eigener Zweckschritt mit der bestehenden
Startseite als Orientierung. Raum- und Geräteauswahl zeigen einen vorläufigen
Vorschlag ohne historische Daten; bei Auswahländerungen wird er aktualisiert.
Alle fünf Abschnitte nennen ihren Fortschritt. Der vollständige Guided Mode
bleibt wegen offener Highlighttypen und Mehrdeutigkeiten offen.
Während der asynchronen Prüfung geloggter Temperatur-Readings darf eine
verspätete Antwort weder eine Zurücknavigation noch einen Abbruch überschreiben.
Auch die Geräteabfrage und die Scanübersicht verwerfen nach Navigation
verspätete Oberflächen- und Statusänderungen; ein erfolgreiches Ergebnis darf
bei einem späteren ausdrücklichen Versuch weiterhin verwendet werden.
Wird die Geräteauswahl währenddessen geändert, erklärt der Assistent die
Änderung und verlangt eine erneute Erstellung der Zusammenfassung; es wird
kein Entwurf gespeichert.
Während einer begonnenen Entwurfsspeicherung sind die Vorschlagsbedienung
und die Navigation gesperrt. Verspätete Vorschau-Rückmeldungen dürfen die
Speichertaste nicht erneut freigeben. Nach einem Vorschauseitenwechsel dürfen
Statusmeldungen der geschlossenen Vorschau auch während des Ladens oder bei
Fehlern ihrer Nachfolgerin die Übernahme nicht freigeben; das gilt für Magic
und Guided. Bei nicht bestätigter Speicherung ist
weiterhin nur der Abbruch mit anschließendem Neuladen möglich.

Prüfung: `node --test t/52_schema5_setup_wizard.test.js t/70_device_first.test.js`
und `node --test --test-name-pattern='Einrichtungsassistent zeigt echten Fortschritt' t/35_schema5_scaling.test.js`
prüfen unter anderem die Erhaltung manueller Auswahl, die Zweckangabe in der
Zusammenfassung sowie Fokus und Trefferfläche der Zweckauswahl in Desktop und
390-px-Ansicht. `node --test --test-name-pattern='page settings preview shows the real phone page' t/35_schema5_scaling.test.js`
prüft die echten, inaktiven Iframe-Vorschauen der Auswahl und deren Aktualisierung
ohne Entwurfsspeicherung jeweils auf Desktop und bei 390 px.
Das 1024-×-768-Tablet verwendet im Querformat acht und im gedrehten
Hochformat sechs Planungsspalten. Die Zielgeräteprüfung testet Maße und
Spalten beider Ausrichtungen; vorhandene gespeicherte Layouts werden nicht
nachträglich verändert.

Magic und Guided schlagen für eindeutig erkannte Kontakte dieselbe lesende
Smart Card vor; ein generisches `state: open` ohne Kontaktbezug wird nicht als
Kontakt klassifiziert. Die gemeinsame Geräteerkennung nutzt dieselbe Funktion
wie der Device-First-Dialog. Für beide Modi prüfen die obigen Node-Tests
Schema 5 und 6, unbekannte Zustände und das Ausbleiben erfundener Zuordnungen;
die Iframe-Regression prüft die tatsächliche, inaktive Kontaktkarte.
Mehrere mögliche Kontakt-Readings werden nicht automatisch ausgewählt.
Magic nennt Gerät und Kandidaten; im Raster-Magic wird vor Upload und
Speicherung gestoppt. Die geführte Auswahl bietet passende Kontaktkarten mit
explizitem Reading an, ohne andere Darstellungen zu blockieren.

Magic und Guided schlagen außerdem das vorhandene Wetter-Widget für
`DWD_OpenData` vor, wenn ein datiertes Prognose-Reading mit gültiger Uhrzeit
und numerischer Temperatur nachgewiesen ist. Es wird das bestehende FHEM-Gerät
verwendet, kein Ort oder anderer Wetterdienst erfunden. Andere
Wetterdatenformate werden durch diese konservative Erkennung nicht automatisch
zugeordnet. Die vorhandene Wetterkomponente zeigt fehlende oder veraltete
Daten selbst an. `node --test t/52_schema5_setup_wizard.test.js t/95_weather.test.js`
und `prove t/95_weather.t` prüfen Erkennung, Backend und beide Schemas; der
echte Draft-Roundtrip erhält dabei die Live-Konfiguration unverändert. Der
Iframe-Test oben prüft das echte Widget in beiden Wizard-Modi und bei 390 px.

Der Freeform-Einstieg zeigt als Orientierung die tatsächliche, aktionsfreie
Startseite des aktuellen Entwurfs beziehungsweise der Live-Konfiguration.
Zielgerät, Ausrichtung und Farbschema aktualisieren diese Ansicht; vorhandene
Freeform-Maße und das bestehende Theme bleiben geschützt. Sie ist ausdrücklich
kein generierter Wizard-Vorschlag. Beim Wechsel zum Raster oder Verlassen des
Einstiegs wird die Vorschau geschlossen. Der echte Iframe wird mit
`node --test --test-name-pattern='page settings preview shows the real phone page' t/35_schema5_scaling.test.js`
auf Desktop und bei 390 px auf Maße, Theme, Drehung, Inaktivität und Cleanup
geprüft. Damit ist das vollständige gemeinsame Cockpit noch nicht abgeschlossen.
Eine lesende Scanübersicht im Einstieg zeigt die verfügbaren Raumnamen, gültige
Gerätenamen und Geräte ohne gültige Raumzuordnung. Ein erfolgreicher Scan wird
für beide Modi wiederverwendet; Fehler werden angezeigt und beim nächsten
Versuch erneut abgefragt. Es werden weder Entwürfe gespeichert noch
Gerätebefehle gesendet. Node- und Browserregressionen prüfen die Anzeige,
Wiederholung nach Fehlern und Wiederverwendung des Scans.
Erwartet: Typen außerhalb der alten Liste sowie steuerbare dummy-Geräte werden
bei passenden Fähigkeiten berücksichtigt; Systemtypen, versteckte Räume und
ungeprüfte Schalter bleiben ausgeschlossen. Der Browsertest verwendet Stubs.
Slider-Vorschläge für `pct`, `position`, `dim` und `level` erfordern einen
gültigen Slider-Befehl und ein numerisches Reading innerhalb seines Bereichs.
`dim` mit `pct`-Reading wird nur bei übereinstimmender 0–100-Skala verwendet;
Wartungsbefehle und unbekannte Skalen werden nicht automatisch vorgeschlagen.
Die Abfrage geloggter Temperaturen verwendet dieselbe Raum- und
Thermostatkanal-Auflösung wie Magic; nicht verwendete Kinder und rein
technische Räume lösen keine zusätzlichen Logabfragen aus.

## Wizard-Widgetregistry: erster Teilstand (dev, Refs #325)

Die interne Registry bündelt die Wizard-spezifische Discovery, Priorisierung,
Konfigurationsfelder und Geometrie. Magic und Guided verwenden dieselbe
Registry; sie kann über den `registry`-Parameter von `Schema5SetupWizard`
ersetzt werden. Jeder Adapter muss `version: 1`, einen eindeutigen CMS-`type`,
`priority` von 0 bis 10, `gridHeight(suggestion)`, `bento(suggestion)` und
`fields(suggestion)` bereitstellen. Niedrigere Prioritäten werden zuerst
angeordnet. `bento` liefert `columns`, `minWidth`, `minHeight`, `height` und
`stretchable`; `compactHeight` ist optional und muss zwischen Mindest- und
Normalhöhe liegen. `fullWidth`, `titleField` und `suggest(device, logInfo)`
sind optionale Adapterfelder.

Einzelgeräteadapter müssen in `suggest` nur Vorschläge für nachgewiesene
Capabilities zurückgeben: jedes verwendete Reading muss im Device vorhanden
und eindeutig sein; jeder Set-Befehl muss in dessen angebotenen Sets stehen.
Fehlende, widersprüchliche oder mehrdeutige Metadaten dürfen nicht geraten
werden. Ohne `suggest` nimmt ein Adapter an der Geräte-Discovery nicht teil.
Die Registry prüft Vorschlagsform, Typ, Gerätename, Titel und Label, kann aber
nicht die Semantik der Geräte-Readings oder Sets beweisen; diese Prüfung ist
Pflicht des jeweiligen Adapters.

`fields(suggestion)` erzeugt ausschließlich JSON-serialisierbare
Widget-Konfiguration. Layout-, Identitäts- und Prototypfelder sind reserviert;
bei Einzelgeräte-Discovery müssen alle verschachtelten `device`-Referenzen
zum bestätigten Device gehören. Fehler stoppen die Planung sichtbar. Die
Adapterversion ist unabhängig von der gespeicherten CMS-Schemaversion 5 oder 6.
Ein Adapter kann mit `titleField: false` angeben, dass sein Backend-Schema
keinen Widget-Titel erlaubt; ein benötigter Titel muss dann in einem
schema-gültigen Feld gespeichert werden.

Die Wizard-Registry installiert keinen neuen CMS-Widgettyp. Ein neuer `type`
muss zusätzlich im CMS-Backend-Schema, Editor und Laufzeitrenderer registriert
sein. Die Preview muss diesen Renderer ohne Aktionen ausführen können; eine
Wizard-Registrierung allein ist weder eine Sandbox für Adaptercode noch ein
Ersatz für Backend-Validierung oder die aktionsfreie Vorschau. Ein nicht
registrierter oder nicht verfügbarer Typ darf nicht stillschweigend durch
einen anderen Typ ersetzt werden.

`node --test t/52_schema5_setup_wizard.test.js` prüft Versionierung,
Metadaten, sichere Felder, einen zusätzlichen Testadapter durch Discovery,
beide Planungswege, Preview-Übergabe und Speicherung sowie beide Layouts.
Der Lichtadapter verwendet dieselbe Prüfung wie die Device-First-Auswahl und
schlägt `fhem-light` nur bei bekanntem Schaltzustand, passenden An-/Aus-Befehlen
und nachgewiesenem RGB- oder Farbtemperatur-Reading mit passendem Befehl vor.
Bloße Schalter und Dimmer werden nicht als Lichter klassifiziert. Ein
gleichwertiger Schalter oder bereits abgedeckter Helligkeitsregler entfällt;
andere Messwerte bleiben erhalten. Die Prüfungen
`node --test t/52_schema5_setup_wizard.test.js t/135_light_widget.test.js`
und `node --test --test-name-pattern='page settings preview shows the real phone page without saving' t/35_schema5_scaling.test.js`
decken beide Modi, Schema 5/6 und die aktionsfreie Vorschau ab.
Für das experimentelle Freeform-Layout kann ein Adapter zusätzlich eine
`compactHeight` zwischen `minHeight` und `height` deklarieren. Nur für diese
explizit geeigneten Kacheln reduziert die Auswahl „Kompakt“ die Höhe; Widgets
ohne diese Angabe behalten ihre reguläre Größe. Das 20-Pixel-Raster und
Mindestmaße gelten weiterhin. Magic und Guided verwenden denselben Solver;
die Guided-Vorschau zeigt den tatsächlich zu speichernden Entwurf.
Der Zeilenausgleich prüft nach jeder Spaltenerweiterung alle Widgetbreiten:
Durch Rundung verschmälerte Nachbarn dürfen ihre Mindestbreite nicht
unterschreiten. Wenn kein sicheres Auffüllen möglich ist, bleibt die Lücke
bestehen. `node --test t/136_wizard_bento.test.js t/52_schema5_setup_wizard.test.js`
prüft Mindestmaße, beide Dichten und beide Planungswege.
Ein zusätzlicher Testadapter für den bereits vorhandenen Typ `fhem-select`
weist die Integration ohne Änderung der Wizard-Kernlogik nach: Magic und Guided
planen ihn in Schema 5 und 6, das Perl-Backend validiert die erzeugten
Konfigurationen, und die echte inaktive Vorschau zeigt seine Auswahlwerte auf
Desktop und bei 390 Pixeln. Der Adapter akzeptiert nur ein passendes,
nachgewiesenes `mode`-Reading und einen gültigen diskreten `mode`-Befehl.
Der Wizard nimmt optional eine Registry entgegen und verwendet sie in Scan,
geführter Auswahl, vorläufiger und endgültiger Vorschau sowie beim Speichern.
Ohne diese Option bleibt die bestehende Standardregistry aktiv. Der Test
durchläuft beide Wizard-Oberflächen mit Raster und Freeform bis zur
Entwurfsspeicherung; bei Freeform entspricht der Entwurf der Vorschau.
Prüfungen: `node --test t/52_schema5_setup_wizard.test.js` und
`node --test --test-name-pattern='page settings preview shows the real phone page without saving' t/35_schema5_scaling.test.js`.

Wizard-Speicherungen laufen über eine eigene versionierte Aktion. Vor dem
atomaren Austausch des Entwurfs werden dessen vorherige Rohbytes in einer
geschützten Generationssicherung und die Zustandskennung vor/nach der Änderung
in einem Journal abgelegt. Das Journal wird bei einem späteren Lesen anhand
des Rohbyte-Tokens eindeutig auf Abschluss oder Nichtausführung abgeglichen;
abweichende konkurrierende Zustände werden sichtbar abgewiesen. Die Rücknahme
stellt die vorherigen Entwurfsbytes oder die vorherige Abwesenheit des Entwurfs
wieder her, verändert niemals Live und ist ihrerseits absturzfest journalisiert.
Solange die Sicherung gültig ist, berücksichtigt die Asset-Verwendungsprüfung
auch Medienreferenzen im vorherigen Entwurf. Eine nachfolgende normale
Entwurfsänderung entwertet die Rücknahme. Regressionen:
```sh
prove t/93_wizard_rollback.t t/07_asset_manager.t t/92_schema6_persistence.t
node --test t/17_schema5_draft.test.js t/25_schema5_transport.test.js t/52_schema5_setup_wizard.test.js
```

Dies ist noch kein vollständiger Erweiterungsvertrag: Die vorhandene
Geräteerkennung liegt weiterhin teilweise im Wizard; Vorschau,
allgemeine Verfügbarkeits- und Sicherheitsnachweise für beliebige Widgettypen
fehlen. Ein Testadapter allein macht keinen
Widgettyp im Editor oder Backend verfügbar. #325 bleibt in Arbeit.

## Slideshow: interne Quellen und Wiedergabe (dev, Teilstand Refs #320, #321 und #323)

Nach der Rueckmeldung zu kaum erkennbarem Fade (#321) dauert Ueberblenden
600 statt 250 ms und haelt seinen Anfangszustand bereits vor dem ersten
Animationsframe. Slide und harter Schnitt bleiben unveraendert.
`t/142_slideshow_widget.html` prueft drei aufeinanderfolgende Wechsel,
laufende Animationen, die echte Zwischen-Deckkraft nach 300 ms und
unterschiedliche alte/neue Bildquellen; Reduced Motion bleibt animationsfrei.
Desktop und 390px haben aktuell je 98, Reduced Motion 92 Browserchecks.
Die bisherige reine Animationsnamen-Pruefung war kein Nachweis fuer einen
wahrnehmbaren Verlauf. Die konkrete Safari-Rueckmeldung ist durch lokale
Chrome-Tests allein nicht abschliessend als behoben nachgewiesen.

Die Slideshow-Konfiguration loest Ordner-IDs ueber den validierten
Assetkatalog in den aktuellen Assetmanager-Namen auf (#338).
Das gilt nach der Auswahl, nach Umbenennen und beim erneuten Oeffnen;
`root` heisst wie im Assetmanager „Stammordner“. Fehlende Ordner und
Katalogfehler werden ausdruecklich benannt. Namen werden als Text gerendert,
nicht als HTML. Verspaetete Katalogantworten duerfen neuere Namen nicht
ueberschreiben. Der gespeicherte `source`-Vertrag bleibt unveraendert
ID-basiert; Ordnernamen werden nicht im Widget dupliziert.
Regression: Browserfall `Slideshow widget renders` sowie
`node --test t/137_slideshow_playback.test.js t/138_slideshow_sources.test.js`.

Die Standardtimer in `slideshow-playback.js` rufen `globalThis.setTimeout`
und `globalThis.clearTimeout` mit dem globalen Browserkontext auf. Native
Timer duerfen nicht als Methoden des Players aufgerufen werden: WebKit
weist den falschen Receiver zurueck. Injizierte Testtimer bleiben moeglich.
`t/137_slideshow_playback.test.js` prueft einen strikten globalen Receiver,
Autoplay und Dispose; `t/139_slideshow_playback.html` prueft native Timer,
Bildwechsel und Pausieren im Browser.

Neue Assetmanager-Uploads speichern den serverseitigen Abschlusszeitpunkt
`uploadedAt` als ganzzahlige Unix-Sekunden. Deduplizierung, Umbenennen und
Verschieben erhalten den ursprünglichen Zeitpunkt. Ältere Katalogeinträge und
über den alten Medien-Upload angelegte Bilder bleiben ohne Datum; es wird kein
Dateisystemdatum als Uploadzeitpunkt ausgegeben. Ein Katalog mit `uploadedAt`
ist mit älteren Modulversionen nicht lesbar: Vor einem Downgrade muss der
passende alte Katalog samt zugehörigen Assetdateien aus einer Sicherung
wiederhergestellt werden. Das spätere Release muss diesen Kompatibilitätspunkt
im Releasehinweis nennen und prüfen.

Der interne Endpunkt `fhemcms-images/<Device>/<Asset-ID>` liefert vorhandene
PNG-, JPEG-, GIF- und WebP-Bilder nach denselben Berechtigungsprüfungen wie der
Dokumentdownload mit korrektem MIME-Typ, `nosniff` und begrenztem Streaming.
Die gespeicherten Bildpfade bleiben `media/<ID>.<Endung>`; WebP wird an
der Darstellungsgrenze auf diesen Endpunkt abgebildet. Neue Kataloge erlauben
WebP standardmäßig; bestehende Richtlinien bleiben unverändert und können
WebP ausdrücklich ergänzen. WebP-Bilddateien und ihre Verweise sind mit
älteren CMS-Versionen nicht kompatibel; vor einem Downgrade passende
Konfiguration, Katalog und Assetdateien gemeinsam wiederherstellen.
`prove -I FHEM t/07_asset_manager.t` prüft zusätzlich einen JSON-Roundtrip
des WebP-Hintergrundverweises durch den Entwurfsspeicher, unveränderte
Live-Daten und den Löschschutz. Der JSON-Export enthält weder Bilddateien
noch den Assetkatalog.
Die Bildeditor-Formatprüfung kann bereits statische WebP-Container (VP8, VP8L
und VP8X) mit begrenzten Abmessungen erkennen. Animierte oder beschädigte
Container werden ausdrücklich abgewiesen. `node --test t/61_asset_image.test.js`
und `node --test --test-name-pattern='image variants crop, resize and select without changing original' t/35_schema5_scaling.test.js`
prüfen Formatgrenzen und ein vom Browser erzeugtes WebP. Die Ausgabe des
Bildeditors bleibt wie bisher PNG beziehungsweise JPEG.
Die EXIF-Auswertung erkennt außerdem Metadaten einschließlich GPS in
WebP-Containern; beschädigte oder doppelte EXIF-Blöcke werden nicht als
metadatenfrei ausgegeben. `node --test t/52_asset_exif.test.js` prüft beide
TIFF-Byteordnungen, mögliche EXIF-Präfixe und beschädigte Container.

`slideshow-sources.js` löst aus dem validierten Assetkatalog ausgewählte
Bild-IDs oder die direkten Bilder eines vorhandenen Ordners auf. Dateiauswahl
behält ihre manuelle Reihenfolge; alphabetische und zufällige Sortierung
und aufsteigende Upload-Datumsortierung sind für beide Quellen möglich.
Bilder ohne bekanntes Datum stehen bei Datumssortierung nach den datierten
Bildern alphabetisch; ihre IDs werden für einen sichtbaren Hinweis gesondert
zurückgegeben. Fehlende oder nicht als Bild verfügbare
ausgewählte Assets werden getrennt zurückgegeben. Ein fehlender Ordner
erzeugt einen Fehler. Die erneute Auflösung eines Ordners berücksichtigt
den dann aktuellen Katalog; Unterordner werden nicht automatisch einbezogen.
Der gemeinsame Assetmanager bietet für künftige Aufrufer `mode: 'images'`
für eine geordnete Mehrfachauswahl über mehrere Ordner und `mode: 'folder'`
für den gerade geöffneten Ordner einschließlich Stammordner. Die Rückgabe
ist bei Mehrfachauswahl eine Liste der vollständigen Asseteinträge, bei
Ordnerauswahl `{ folder: <id> }`, beim Abbruch jeweils `null`. Die Auswahl
ändert keine Widgetkonfiguration. Ausgewählte Bilder lassen sich ordnen und
entfernen. Wurde ein ausgewähltes Bild inzwischen gelöscht, verhindert ein
sichtbarer Fehler die Übernahme bis es aus der Auswahl entfernt wurde.

`slideshow-playback.js` verwaltet eine begrenzte Liste gültiger lokaler
Bildpfade, Autoplay, Vor-/Zurück und direkte Auswahl. Es lädt zuerst das
aktuelle und anschließend das nächste nutzbare Bild, überspringt Fehler
begrenzt und meldet einen Fehler, wenn kein Bild geladen werden kann.
Konfigurationswechsel und Entfernen brechen laufende Ladevorgänge ab und
verhindern verspätete Updates; ein manuelles Weiterblättern setzt den Timer
sofort zurück, auch wenn eine Ordneraktualisierung am Ende der Liste noch
läuft. Spätere Bedienung verwirft deren überholtes Navigationsergebnis.
Leere Listen, Einzelbilder und deaktiviertes Autoplay benötigen
keinen Timer. Das Widget verwendet den abbrechbaren Browser-Bildlader und den
Status-Callback. Das Vorladen blockiert den Wechseltimer nicht.
Schlägt die Auflösung einer Bildadresse oder das Setzen der Bildquelle fehl,
werden Abort-Listener und Bild-Handler ebenfalls freigegeben; der Fehler wird
an die Wiedergabe weitergereicht.

Der Löschschutz erkennt Slideshow-Datei-IDs sowie Ordner-IDs
in Live und Entwurf; beschädigte Slideshow-Quellen verhindern Löschungen.
Ein dynamisch ausgewählter Ordner schützt nicht jedes enthaltene Bild,
damit Änderungen am Ordner weiterhin möglich bleiben. Die genaue Quellform
wird auf Client und Server geprüft und ist in die Widget-Schemavalidierung
für Schema 5 und 6 eingebunden.

Das Lit-Widget ist in Widgetauswahl, Konfigurationsdialog, Liveansicht und
aktionsfreie Dialogvorschau integriert. Es bietet Cover/Contain, Hintergrund,
Autoplay, Übergänge, Pfeile, Punkte, Tastatur und Swipe. Für Ordner wird der
Katalog am Durchlaufende im Hintergrund und zusätzlich alle 30 Sekunden gelesen.
Bei schmalen Kacheln bleibt der Anfang der horizontal scrollbaren Punktleiste
erreichbar; die 48-Pixel-Ziele bleiben erhalten. Ein Touch-Browsertest
(`node --test --test-name-pattern='Slideshow indicators scroll by touch' t/35_schema5_scaling.test.js`)
prüft das Scrollen bis zum letzten Punkt ohne ungewollten Bildwechsel.
Auch vertikales Seitenscrollen ausgehend von der Punktleiste wird geprüft.
Bei turnusmäßigen Änderungen desselben Ordners bleibt das aktuelle Bild
erhalten, sofern es noch enthalten ist; dies gilt auch fuer die asynchrone
Aktualisierung am Durchlaufende. Ein expliziter Quellenwechsel beginnt
von vorn. `node --test t/137_slideshow_playback.test.js` sowie
`node --test --test-name-pattern='Slideshow widget renders' t/35_schema5_scaling.test.js`
prüfen Bildauswahl, Timer und echte Browserdarstellung.
Der Browsertest prüft außerdem das native Widget in beiden Editormodi:
Tastaturverschiebung, GridStack-Größenänderung mit speicherbarer Geometrie,
Freeform-Geometriedialog sowie Wiedergabe- und Ressourcenlebensdauer.
Dies ist kein Nachweis für physische Drag-/Resize-Gesten auf realen Geräten.
Gleichzeitige Slideshow-Abfragen teilen sich einen laufenden Lesezugriff;
ein Ergebnis wird höchstens eine Sekunde wiederverwendet. Assetänderungen über
dieselben Widget-Dienste invalidieren den Zwischenspeicher vor und nach dem
Schreibvorgang; sonstige Änderungen werden beim nächsten Abruf nach Ablauf der
Frist berücksichtigt. Lesefehler werden nicht zwischengespeichert.
Konfigurationsvorschauen dürfen nur den
Katalog lesen. Bilder ohne bekannten
Uploadzeitpunkt und fehlende Auswahlen werden gemeldet. Die integrierte
Auswahl stellt bereits ausgewählte Bild-IDs in ihrer Reihenfolge wieder her.
WebP wird über den autorisierten Bildendpunkt ausgeliefert; die Prüfung auf
einer echten FHEM-Installation steht noch aus. Echte Mobil- und Kiosk-Geräteprüfungen stehen noch aus.
Der JSON-Roundtrip prüft über `t/69_cms_admin.html` den
Administrationsdialog und über `t/92_schema6_persistence.t` den realen
Entwurfsspeicher für Datei- und Ordnerquellen. Der JSON-Export enthält
lediglich Konfigurationsreferenzen, weder Assetkatalog noch Bilddateien;
die Tests behaupten daher keine Übertragung dieser Medien.
Autoplay/Übergänge (#321), Navigation (#322), Bildquellen (#320) und
Leistung (#323) sind lokal geprüft und stehen zur Geräteabnahme in „In Review“;
der Grundstand ist seit 1.53.0-dev auf `dev` veröffentlicht.
`prove t/141_slideshow_validation.t
t/07_asset_manager.t` prüft Schema und Referenzschutz. `node --test t/137_slideshow_playback.test.js
t/138_slideshow_sources.test.js` prüft unter anderem große Bildlisten,
defekte Bilder, Timer, Abbruch, ausstehende Vorladungen und Quellauswahl.
`node --test --test-name-pattern='Slideshow playback loads local images'
t/35_schema5_scaling.test.js` prüft zusätzlich echte Bildanfragen und einen
fehlenden Bildpfad im lokalen Chrome-Headless-Testserver. Die Mehrfach- und
Ordnerauswahl und das Widget werden mit `node --test --test-name-pattern='Slideshow widget renders|Assetmanager selects
multiple images and folders|shared Assetmanager handles folders'
t/35_schema5_scaling.test.js` geprüft.
`node --test --test-name-pattern='Slideshow bounds real image network'
t/35_schema5_scaling.test.js` misst reale HTTP-Anfragen für einen Ordner mit
1000 Bildern und einem defekten Bild: zunächst drei Downloads (aktuelles,
defektes und nächstes nutzbares Bild), danach nur das folgende Bild und
höchstens zwei gleichzeitig laufende Downloads. Beim Entfernen während eines
Downloads folgen keine weiteren Anfragen. Der lokale Testserver liefert
cachefähige 1-Pixel-Bilder und verzögert Antworten künstlich; dies ersetzt
keine Laufzeit- oder Speichermessung mit hochauflösenden Bildern auf einem
schwachen Gerät.
Bei drei ausschließlich defekten Bildern prüft derselbe Test den sichtbaren
Fehler und dass Autoplay keine erneuten Downloads auslöst.
Bei manueller Auswahl eines Bildpunkts bleibt der Tastaturfokus auf dem
gewählten Bild, auch wenn sich das Fenster der fünf sichtbaren Punkte
verschiebt. Wechselt der Benutzer den Fokus während des Bildladens, wird er
nicht zurückgeholt. Beide Fälle prüft der Netzwerk-Browsertest.
Der Widget-Browsertest prüft Fade, Slide und harten Schnitt mit und ohne
Reduced Motion sowie Maus-/Touch-Pointer, Abbruch, Tastatur, 48-Pixel-Ziele
und den Editorzustand. Die Pointerereignisse sind synthetisch; echte
Touch-/Scrollgesten sind auf den Zielgeräten abzunehmen.

Der öffentlich einsehbare FHEM-Core ordnet `.webp` derzeit in
`HttpUtils.pm` keinem Bild-MIME-Typ zu; `FHEMWEB` verwendet diese Zuordnung
für statische Dateien. Die bloße Erweiterung der Dateinamenprüfung reicht
deshalb nicht aus. Der eigene Bildendpunkt liefert `image/webp`; die
Integration muss auf der vorgesehenen FHEM-Version getestet werden.

## Wizard-Bento: interne Layoutgrundlage (dev, Teilstand Refs #329)

`wizard-bento-layout.js` berechnet aus expliziten Widget-Metadaten
deterministisch Freeform-Rechtecke. Priorität und Eingabereihenfolge bestimmen
die Reihenfolge; Mindestmaße, Zielraster, Rand, Abstand und reservierter
oberer Bereich werden geprüft. Verbleibende Spalten gehen nur an streckbare
Widgets; nicht streckbare Widgets behalten ihre Höhe. Der Canvas wächst bei
Bedarf bis zur bestehenden Grenze von 7680 Pixeln. Der gemessene Leerraum und
das Erreichen des 25–30-Prozent-Ziels werden zurückgegeben, nicht behauptet.
Ungültige Eingaben und Platzmangel erzeugen Fehler.

Im bisherigen Raster-Wizard behalten Magic und die geführte Auswahl bei
vorhandenen Freeform-Seiten die bestehende Startseite und deren gemeinsames
Seitenformat bei. Die geführte Auswahl weist darauf hin. Neue Seiten werden
angehängt; bestehende Freeform-Geometrie wird dabei nicht synchronisiert oder
umskaliert. Ein direkter Versuch, die Startseite in diesem Fall zu ersetzen,
wird abgewiesen. `node --test t/52_schema5_setup_wizard.test.js` prüft beide
Bedienwege und den unveränderten Bestand.

`buildWizardFreeformConfig` verbindet die Registry-Metadaten mit dem Planer
und erzeugt daraus für neue Seiten schema-6-validierte Freeform-Rechtecke.
Alle erzeugten Seiten erhalten dieselbe Canvas-Höhe, da die Seitendarstellung
das gemeinsame Startseitenformat verwendet. Bei vorhandenen Freeform-Seiten
oder einem bereits explizit gesetzten gemeinsamen Seitenformat
fügen Magic und Guided neue Freeform-Seiten im bisherigen gemeinsamen
Seitenformat hinzu; Startseite, vorhandene Seitengeometrie, Theme und
Seiteneinstellungen bleiben erhalten. Die tatsächliche gemeinsame
Navigationsposition wird berücksichtigt. Reicht die Höhe des Bestandsformats
nicht aus, wird die Erstellung mit einer Fehlermeldung abgebrochen, statt
das gemeinsame Format zu vergrößern und Bestandsseiten umzuskalieren. Für
bereits belegte reine Rasterkonfigurationen ohne gemeinsames Format bleibt die Freeform-Erstellung
gesperrt, weil das Einführen eines gemeinsamen Formats deren Darstellung
ändern würde. Die geführte Vorschau zeigt eine neue Seite und entspricht dem
zu speichernden Entwurf. Für eine unveränderte Ersteinrichtung mit
Schema-6-Unterstützung ist das Layout im Magic- und im geführten Ablauf
**experimentell und ausdrücklich auswählbar**. Smartphone,
Tablet, großes Tablet (1280 × 800) und Desktop bieten feste Zielmaße; Smartphone und Tablets können
gedreht werden. Das Smartphone verwendet zwei Spalten im Hoch- und vier im
Querformat; das Tablet sechs im Quer- und acht im Hochformat, das große Tablet
acht im Quer- und sechs im Hochformat. Desktop bleibt
bei zwölf Spalten im Querformat. Die horizontale Navigation reserviert vorsorglich Platz für
umgebrochene Seitenlinks; dadurch kann bei vielen Seiten erheblicher Leerraum
entstehen. Auf mobilen Geräten bleibt die vorhandene adaptive Navigation
erhalten. Der experimentelle Wizard richtet Navigation und Widgetrechtecke
auf ein 20-Pixel-Grundraster aus; Abstände und Mindestgrößen werden nach oben
aufgerundet. Das Fangraster 20 ist auch in den Seiteneinstellungen verfügbar
und wird client- und serverseitig validiert. Ältere Versionen akzeptieren
`snapGrid: 20` nicht; vor einem Downgrade ist eine passende Konfigurations-
und Mediensicherung wiederherzustellen. Ein späterer Releasehinweis muss
dieses Kompatibilitätsrisiko nennen. Die Auswahl der vorhandenen CMS-Farbschemata verwendet
denselben Katalog wie die Seiteneinstellungen; sie ändert nur den erzeugten
Entwurf. Ohne Layoutauswahl bleibt das bisherige
Raster aktiv. Die Übernahme speichert nur einen Entwurf; Schema 6 legt wie
üblich vor dem ersten Upgrade eine Rollback-Sicherung an. Für das experimentelle
Freeform-Layout zeigt Magic den mitgelieferten Standardhintergrund bereits
in der aktionsfreien Vorschau. Erst bei der Uebernahme wird er wie im
Rasterablauf als Medium gespeichert; Vorschau und Abbruch erzeugen keine
zusaetzlichen Medien. Die geführte
Zusammenfassung zeigt für Freeform eine echte, aktionsfreie Seitenvorschau
im gewählten Geräteformat. Die Layoutdichte kann dort direkt geändert und
anhand der tatsächlichen Widgetgeometrie verglichen werden; Seiten- und
Widgetauswahl bleiben erhalten. Auswahländerungen aktualisieren sie; ungültige
Eingaben verbergen die veraltete Vorschau und melden den Fehler. Zwischen den
erzeugten Seiten kann umgeschaltet werden. Der gemessene
Leerraum wird einschließlich Zielkonflikt angezeigt; der vollständig für die
Navigation reservierte Bereich zählt dabei vorsichtshalber nicht als Freiraum.
Auch Magic zeigt bei experimentellem Freeform eine echte aktionsfreie Vorschau
des erzeugten Entwurfs mit wechselbaren Seiten und Hinweisen auf nicht
übernommene Geräte und mehrdeutige Klimaquellen. Die Dichte lässt sich auch
hier direkt ändern; die gewählte Vorschauseite bleibt dabei erhalten. Die Übernahme ist erst nach erfolgreichem Rendern und
Bestätigung möglich. Bei fehlendem Vorschaudienst, asynchronem Vorschaufehler
oder unzulässigem Layout wird das Speichern dort gesperrt und der Fehler
angezeigt; der bisherige Raster-Magic speichert weiterhin direkt.
Auch die geführte Freeform-Zusammenfassung sperrt die Übernahme, bis die
aktuelle Vorschau erfolgreich gerendert wurde. Vorschauantworten tragen eine
Revisionsnummer, damit verspätete Antworten ältere Entwürfe nicht freigeben.
Die Freeform-Erzeugung für reine Raster-Bestandskonfigurationen ohne
gemeinsames Format fehlt weiterhin.
Zonierung, erweiterte Zielgeräte-Matrix, Navigation und
der vollständige Abgleich des Whitespace-Ziels bleiben offen; #329 bleibt
deshalb in Arbeit. `node --test t/136_wizard_bento.test.js` prüft deterministische
Geometrie, Rundung, Größen und Grenzen für Phone, Tablet und Desktop.
`prove t/91_schema6_validation.t` und `node --test t/93_freeform.test.js`
prüfen den Speichervertrag und die Drag-Bedienung des 20-Pixel-Fangrasters.
`node --test t/52_schema5_setup_wizard.test.js` prüft die beiden Bedienwege,
eine gedrehte Zielgröße und die serverseitige Schema-6-Validierung. Der
Chrome-Headless-Test `node --test --test-name-pattern='Einrichtungsassistent zeigt echten Fortschritt' t/35_schema5_scaling.test.js`
prüft zusätzlich die Erstellung und Anzeige im Freeform-Editor.
`node --test --test-name-pattern='page settings preview shows' t/35_schema5_scaling.test.js`
prüft die tatsächliche, aktionsfreie Wizard-Vorschau, Auswahländerungen und
den Abbruch ohne Speichern sowie lange Seitentitel in Desktop-, Tablet- und
Smartphone-Vorschau. Der Node-Test prüft die reservierte Geometrie für bis zu
50 Seiten. Änderungen an anderen Seitentiteln und der Navigation werden in
der Vorschau ebenfalls übernommen, auch wenn die Startseite selbst unverändert
bleibt.

Die hier dokumentierten Sicherheits-, Test-, Branch- und Freigabeverfahren bleiben
verbindlich. Insbesondere bleiben bestehende Daten und die beiden
[Platzhalter-Schreibweisen](../docs/PLATZHALTER.md) erhalten; Codebeispiele des
Styleguides ersetzen keine Validierung, Berechtigungsprüfung oder CSRF-Sicherung.

## Energiequellen: Einheiten und Vorzeichen (dev, Refs #293)

Beide bestehenden Energiewidgets akzeptieren optional `powerUnits` mit `pv`,
`home`, `grid` und `battery` und den Werten `W` oder `kW`. Ohne Eintrag gilt
die bisherige gemeinsame Einheit `powerUnit` beziehungsweise `unit`; ältere
SolarFlow-Konfigurationen mit gemeinsamem Device und Reading-Text bleiben
gültig. `gridSign` und `batterySign` steuern ausdrücklich die Richtung; fehlen
sie, bleiben die bisherigen Konventionen erhalten. Die alten SolarFlow-Felder
`invertGrid` und `invertBattery` bleiben wie bisher wirkungslos.

Kachel und Pin normalisieren dieselben Quellen intern in Watt und zeigen
Leistungen unter 1.000 W mit höchstens einer Nachkommastelle in W und ab
1.000 W mit höchstens zwei Nachkommastellen in kW an. Unter „Messwerte und
Quellen“ sind Device, Reading, Rohwert und eingestellte Eingabeeinheit
zugänglich. Der Rohwert wird als Text und ohne Steuerzeichen angezeigt.

Flussanimationen laufen nur bei vollständig bekannten PV-, Haus-, Netz- und
Speicherleistungen und exakt ausgeglichener Bilanz. Nicht zugeordnete Quellen
gelten dabei ebenfalls als unbekannt, nicht als Null. Schon eine Abweichung
unterdrückt die Animation; die Messwerte und ein Hinweis bleiben sichtbar.
Zeitversetzte Readings können deshalb häufig zu einem Hinweis führen. Negative
PV- oder Hauswerte gelten als unbekannt statt zuvor auf Null geklemmt zu werden.
Die verbleibende Verteilung der Flüsse bei ausgeglichener Bilanz ist eine
schematische Priorisierung, keine Messung der einzelnen Verbindungen.

Das gemeinsame Info-Symbol öffnet in beiden Kacheln einen Dialog mit
„Messwerte und Quellen“. Im Konfigurator stehen die Quellendetails direkt vor
der Vorschau und folgen den ungespeicherten Zuordnungen, Einheiten und
Vorzeichen. Die angezeigten Rohwerte sind eine lesende Momentaufnahme; weder
Konfigurationsvorschau noch Info-Dialog senden Gerätebefehle.

SolarFlow akzeptiert
Zahlen mit optionalem zur gewählten Einheit passendem Anhang und beim Ladestand
`%`; andere Anhänge und nicht endliche Werte sind unbekannt. Das ist eine
bewusste Korrektur des früheren `parseFloat`-Verhaltens, das auch ungültige
Zahlenpräfixe als gültig übernahm. Readings werden nie zurückgeschrieben, und
Hausverbrauch wird nicht hergeleitet.

Regression: `node --test t/85_solar_energy.test.js t/105_pin_readings.test.js`,
`prove t/01_fhemcms.t t/85_solar_energy.t` und
`node --test --test-name-pattern='SolarFlow design preserves live flows|Solar und Energiefluss configures cross-device|All widget configuration dialogs show previews without writes' t/35_schema5_scaling.test.js`.
Erwartet: gemischte Einheiten, beide Vorzeichen, ältere Konfigurationen,
ungültige und fehlende Werte, Pins sowie Speichern und Vorschau funktionieren
ohne Gerätebefehle. Die optionalen getrennten Netzreadings und ein Vertrag
für die damit verbundenen asynchronen Werte bleiben offen.

## Livebetrieb: Ereignisbündelung und Wiederaufnahme (dev, Refs #284)

Bei Rückkehr zu einer sichtbaren Schema-5- oder Schema-6-Seite werden bereits
angezeigte Werte bis zum erfolgreichen Aktualisieren als veraltet markiert.
Eine vor der Rückkehr gestartete Antwort wird nicht als aktueller Stand
übernommen. Bei einem Netzwerkfehler bleiben die letzten Werte und der
Fehlerhinweis erhalten; nach erfolgreicher Wiederverbindung werden sie erneut
abgefragt.

Auch beim Übergang vom Polling zur wiederhergestellten WebSocket-Verbindung
werden vorhandene Snapshots sofort als veraltet markiert. Vor dem Übergang
gestartete Antworten werden verworfen; wiederholte Verbindungswechsel teilen
sich einen sofortigen Folgeabruf ohne parallele Anfragen oder zusätzliche
Abonnements. Der einfache Schalter sperrt unbekannte und veraltete Zustände;
ein unbekanntes Reading hebt auch einen erwarteten Zwischenzustand auf.
Die Browser-Fixture `t/39_action_presentation.html` prüft den vollständigen
Ablauf mit simuliertem Schalter und ohne echte Gerätebefehle.

Der Offline-Test `node --test t/13_schema5_live.test.js t/14_schema5_view.test.js t/05_fhem_client.test.js`
prüft Wiederaufnahme, laufende Abfragen, Fehler und Wiederverbindung sowie die
bestehende Bündelung: 100 aufeinanderfolgende Ereignisse vor Ablauf des
300-ms-Debounce erzeugen genau einen ausstehenden Timer und eine Werteabfrage.
Die Tests simulieren Geräte und Ereignisse. Eine Last- oder Latenzmessung auf
einer echten FHEM-Installation sowie die Geräteabnahme von Standby und
WLAN-Wechsel bleiben offen.

## Entwurfsstatus bei unklaren Antworten (dev, Refs #161)

Die Editorleiste zeigt den bestätigten Stand als „Live“ oder „Entwurf“ und
meldet ihn als barrierefreien Status. Sobald der Entwurfscontroller vor einer
Aktion oder einem erneuten Laden seinen bestätigten Stand verwirft, zeigt die
Leiste „Status ungeklärt“. Das gilt auch bei fehlgeschlagenem Speichern in
einem geöffneten Dialog sowie bei unklarer Veröffentlichung oder Verwerfung.
Erst nach erfolgreicher Zustandsprüfung wird wieder „Live“ oder „Entwurf“
angezeigt. Fehler und die Aufforderung zum erneuten Laden bleiben sichtbar.

Regression: `node --test t/17_schema5_draft.test.js t/19_schema5_editor.test.js t/26_schema5_editor_transport.test.js`
und `node --test --test-name-pattern='real editor pointer drag and resize preserve appearance' t/35_schema5_scaling.test.js`.
Erwartet: keine Erfolgsmeldung bei verlorener Antwort, korrekter Zustand nach
erneutem Laden, Statussemantik und mindestens 4,5:1 Kontrast in Hell und
Dunkel. Eine manuelle Screenreader- und Geräteabnahme steht aus.

## Formatvorschau für Platzhalter (dev, Refs #160)

Der gemeinsame Platzhalterdialog für Textbaustein und freies HTML zeigt direkt
bei den Filtern Rohwert und Ergebnis der gemeinsamen `formatValue`-Funktion.
Die Geräteliste ist eine lesende Momentaufnahme und kann aus dem Cache stammen;
ein vorhandener Reading-Zeitpunkt wird mit Veraltungshinweis angezeigt, ohne
aus einem alten Zeitstempel allein eine Offline-Schwelle abzuleiten. Fehlende
Daten und Lesefehler zeigen einen Verfügbarkeitsstatus statt eines Livewerts;
leere und nicht numerische Rohwerte werden erläutert. Werte und Zeitstempel
werden ausschließlich als Text eingesetzt. Vorschau und Abbrechen speichern
nichts und senden keine Gerätebefehle. Beide Platzhalter-Schreibweisen und die
bestehende Filterreihenfolge bleiben unverändert.
Regression: `node --test --test-name-pattern='widget titles inherit alignment' t/35_schema5_scaling.test.js`
und `node --test t/08_html_bindings.test.js t/90_widget_dates.test.js`.
Erwartet: Filteränderungen aktualisieren die Vorschau sofort; fehlende,
leere, nicht numerische und potentiell veraltete Werte sind kenntlich, ohne
Konfiguration oder FHEM zu verändern.

## Thermostat-Erkennung und Schnellstart (dev, Refs #211 und #280)

### Generischer Thermostatdialog (lokal, Refs #379)

Der Thermostatdialog bietet Standard und Erweitert. Standard verwendet die
erkannten Readings und Set-Angebote; beim Wechsel zu Erweitert bleibt ein
nicht gespeicherter Expertenentwurf erhalten. Bestehende abweichende
Zuordnungen öffnen Erweitert. Über die gemeinsame kombinierte Device-/Reading-
Suche lassen sich Ist-, Soll-, Feuchte-, bis zu 20 Ventil-, Betriebsart- und
Batteriequellen unabhängig zuordnen. Sollwert und Betriebsart können jeweils
ein eigenes Set-Device und einen angebotenen Befehl erhalten. Standard und
Abbrechen überschreiben keine gespeicherte Konfiguration ohne Speichern.

Der rückwärtskompatible Vertrag behält `device` und `readings` als bisherige
Zeichenketten; optional ergänzt `readingDevices` explizite Quellen je Reading,
`targetDevice`/`targetCommand` die Sollwertsteuerung und
`modeDevice`/`modeCommand` die Betriebsartsteuerung. `humidity`, `valve` bis
`valve20` ergänzen optionale Readings; `valveLabels` enthält optionale eigene
Beschriftungen und `valveOrder` die optionale Reihenfolge. Ohne eigene Beschriftung wird der Alias des Reading-Devices,
ersatzweise dessen Name angezeigt. Die Ventilliste ist auf 20 begrenzt; alte
`valve`-/`valve2`-/`valve3`-Einträge bleiben kompatibel. Ohne explizite Quelle gelten die bisherigen
Gruppenregeln. Quellen und Set-Devices werden separat live abonniert, in Pins
und Vorlagen berücksichtigt und nicht durch ähnlich benannte Fremdgeräte
ersetzt. Fehlende explizite Quellen bleiben unbekannt. Das Backend validiert
alle Felder und die Namen in Schema 5–7 und Blueprints.

`targetRange` enthält optional `min`, `max`, `step` als einstellige Dezimalwerte.
Der Bereich wird nur bei freien oder `textField`-Set-Angeboten verwendet;
angegebene numerische Gerätelisten und Bereiche haben Vorrang. Ein separates
Sollwert-Device ohne angebotenen numerischen Bereich benötigt eine gültige
manuelle Bereichsangabe. Kein `noArg`-Befehl wird für Sollwerte verwendet.
Bekannte Betriebsarten werden automatisch erkannt; ein ausdrücklich gewählter
Betriebsartbefehl bietet darüber hinaus nur sichere, tatsächlich angebotene
Werte unverändert an. Kein Konfigurations- oder Vorschaupfad sendet Befehle.

Der Thermostatpilot zeigt rechts neben dem Formular die größere echte, inaktive
Vorschau, darunter ausführliche Hilfe und den Link zum bestehenden GitHub-Wiki.
Das Schließen-X bleibt frei. Bei schmalen Dialogen folgen Vorschau und Hilfe
unter dem Formular. Zusätzliche Ventilreihen sowie neu aktivierte Feuchte- oder
Statusanzeigen vergrößern die Dialogvorschau;
Widget und Vorschau verwenden keine internen Scrollleisten. Feuchtigkeit steht
unter der Isttemperatur als beschrifteter, gut lesbarer Zusatzwert. Die
Temperaturfelder strecken sich nicht mehr über freien Kachelplatz; Ventile
stehen direkt darunter und vor Modus und Batterie. Temperaturwerte bleiben bei
ausreichendem Platz hervorgehoben und passen sich der Kachelhöhe an.
Browserprüfungen kontrollieren den Zuschnitt in mehreren Kachelformaten.
Ventile können
mit Pfeiltasten-Schaltflächen sortiert werden; `valveOrder` erhält diese
Reihenfolge ohne Umnummerierung der Reading- oder Pin-Schlüssel. Der Button
zum Hinzufügen steht unter den Ventilzeilen. Die früheren Griffe für Dialoggröße
und -position wurden auf Wunsch entfernt und werden nicht weiterverfolgt (#382).
Die schrittweise Übernahme der Vorschau/Hilfe (#380) und einer weniger
restriktiven manuellen Geräteauswahl (#381) für andere Widgets ist vorgemerkt.

Alle Thermostatquellen verwenden den gemeinsamen tabellarischen Gerätesucher
mit Spaltenfiltern; die Dialogüberschrift nennt das Zielfeld. Sollwert- und
Betriebsartsteuerung wählen Device und angebotenen Set-Befehl gemeinsam und
zeigen beide in einem Feld. Auswahl und Abbruch speichern nicht und senden
keine Befehle. Die Titelcheckbox steht widgetübergreifend vor dem Untertitel
(#384); die Beschreibungen aller Widgetvorschauen wurden konkretisiert (#385).
Der Sat-Receiver rendert seinen optionalen Untertitel im Lit-Template und
übernimmt ihn validiert aus dem eigenen Dialog. Das gilt auch bei ausgeblendetem
Titel und für die aktionsfreie Vorschau (#386).

Die manuelle Thermostatauswahl zeigt alle für FHEMWEB sichtbaren Devices. Für
noch nicht vorhandene, gültig benannte Readings eines vorhandenen Devices ist
die Übernahme mit Warnung möglich; sie bleiben bis zum Eintreffen unbekannt.
Befehlsangebote, Wertebereiche und Berechtigungen bleiben geprüft. Das X an
optionalem Feuchte-, Batterie- oder Modus-Reading entfernt die Widgetzuordnung,
das X an einem Ventil entfernt dessen Widgetzeile samt Beschriftung. Beide
ändern niemals das FHEM-Device oder dessen Readings.

Lokal geprüft: Browserregression für Desktop/Mobil,
Perl-Schema einschließlich fehlerhafter Eingaben, Livequellen, Pins und
Blueprints. Externer Temperatur-/Feuchtefühler und Dummy wurden mit echten
Daten nur lesend geprüft; Speichern und Geräteaktionen auf echtem FHEM bleiben
die Geräteabnahme.

Nach dem ersten Push meldete die CI zwei Kompatibilitätsfehler: Ein älterer
Factory-Aufruf übergab einen einzelnen Snapshot statt einer Gruppe; außerdem
erwartete die Freeform-Skalierung die bisherigen Selektoren der ersten
Ventilanzeige. Der lokale Folgefix erhält beide Verträge wieder. Der gezielte
Factorytest und `t/98_freeform_widget_scaling.html` bestehen lokal. Vor der
Veröffentlichung des Folgefixes war die erneute GitHub-Prüfung noch offen.

Für ein als Thermostat gewähltes Kanal-Device bietet der Dialog zusätzlich
Batterie-Readings des über `device` zugeordneten Hauptgeräts und eindeutig
zuordenbarer Geschwisterkanäle an. Das gewählte Device hat Vorrang, danach
das Hauptgerät; mehrfach vorkommende Readings auf Geschwisterkanälen ohne
Hauptgerätetreffer bleiben unberücksichtigt. Nur Batterie-Readings werden
übernommen, keine Temperaturwerte oder Set-Befehle. Bei konfigurierter
Batterie laden Live-Ansicht und Pin die zugehörigen Quellen zusätzlich und
abonnieren sie; die Dialogvorschau nutzt dieselbe Zuordnung. Ohne bestätigte
Elternbeziehung gibt es keine geratene Verknüpfung. Bestehende Widgets ohne
Batterie können die vorgeschlagene Auswahl im Dialog übernehmen.
Geprüft mit `node --test t/13_schema5_live.test.js t/105_pin_readings.test.js`
und `t/34_thermostat_device.html`; echte Gerätewerte wurden lesend verglichen,
ein produktiver Gerätetest mit gespeicherter Widgetkonfiguration steht aus.

Die Thermostatauswahl lädt alle verfügbaren Devices; bestehende manuelle
Reading-Zuordnungen bleiben erhalten. Die Erkennung nutzt bekannte Ist- und
Sollreadings sowie nachgewiesene Set-Möglichkeiten. Für HMCCUCHN/HMCCUDEV
mit `SET_TEMPERATURE` und angebotenem `desired-temp` wird beim Setzen
ausdrücklich dieser Befehl genutzt; fehlt er, wird kein Befehl gesendet.
Weitere Geräte mit `measuredTemperature` oder `actualTemperature` werden bei
vorhandenem geeignetem Sollreading und Set-Befehl ebenfalls vorgeschlagen.
Die Gerät-zuerst-Auswahl kann auf alle Widgettypen umgeschaltet werden; das
ausgewählte Gerät wird für manuelle Thermostate übernommen. Ein expliziter,
validierter `targetCommand` kann den automatischen Befehl überschreiben und
bleibt in Schema 5/6 und Blueprints erhalten. Ein einzelnes numerisches
DOIF-Reading `e_*_temperature` und `desired` mit passendem numerischem
Set-Angebot werden erkannt; bei mehreren Kandidaten ist die Auswahl manuell.
Numerische Set-Wertelisten werden als diskrete Reglerpositionen verwendet,
Slider-Minimum/Schritt/Maximum geprüft; nicht unterstützte Angebote blockieren
die Aktion mit sichtbarem Fehler. CUL_HM-Angebote wie
`desired-temp (on|off|5.0..30.0;0.5)` verwenden den numerischen Bereich samt
Schrittweite; `on` und `off` werden nicht als Temperaturwerte behandelt.
MAX-Angebote für `desiredTemperature` können Betriebsarten wie `eco`,
`comfort`, `boost` und `auto` neben numerischen Sollwerten enthalten; bekannte
Modi werden nicht als Temperaturwerte interpretiert, unbekannte Optionen
blockieren die Steuerung weiterhin.
Befehle werden in Tests ausschließlich gestubbt.
Im Konfigurationsdialog ist das Soll-Reading ausdrücklich als Anzeigequelle und
der FHEM-Set-Befehl als Steuerung beschriftet. Zusätzliche Set-Angebotsformate
werden anhand konkreter Geräteangebote ergänzt. Die reale Geräteabnahme steht
aus.

Der Einrichtungsassistent kann bei einer unveränderten leeren
Live-Erstinstallation über `Einfügen → Einrichtungsassistent` geöffnet und
mit Bestätigung eines vollständigen Entwurfsersatzes wiederholt werden.
Nach Veröffentlichung oder bei alten aktiven CMS ist er nicht verfügbar.
Öffnen und Abbrechen speichern nichts; die Auswahl und Magic erstellen nur
nach Aktion einen Entwurf und veröffentlichen nicht automatisch. Die Dauer bis zur ersten Seite
und weitergehende Einstiegshilfen aus #280 sind damit nicht abgenommen.

Regressionsprüfungen: `node --test t/19_schema5_editor.test.js t/27_widget_services.test.js t/52_schema5_setup_wizard.test.js t/70_device_first.test.js`
und `node --test --test-name-pattern='thermostat picker and target commands|Table labels follow actual|themes use and restore page backgrounds' t/35_schema5_scaling.test.js`.

Widgetdialoge übernehmen bei Liquid Glass die aktuelle Seitentransparenz.
Während der Widgetkonfiguration bleibt die Seite sichtbar, aber gesperrt;
beim Schliessen wird sie wieder aufgebaut. Ein umgebender Editor-Dialog fügt
keinen zweiten abdunkelnden Hintergrund hinzu. Themewechsel bleiben wirksam.
Escape und das gemeinsame Schliessen-X verwenden denselben Cancel-Pfad;
verschachtelte Dialoge schliessen nur die oberste Ebene. Die Widgetauswahl
wertet Escape in Shadow-DOM-Dialogen nicht als Auswahlabbruch.
Regression: `node --test t/19_schema5_editor.test.js t/22_schema5_widget_panel.test.js`
und `node --test --test-name-pattern='Freeform groups support|shared close buttons|DWD weather renders|themes use and restore page backgrounds' t/35_schema5_scaling.test.js`.
Erwartet: sichtbarer Seitenhintergrund, transparente Dialogfläche entsprechend
der Einstellung, rechtsbündiges Wetter-X sowie Escape ohne Speichern.

## Liquid Glass im freien Layout (dev)

Widget-Karten im freien Layout übernehmen wie Raster-Karten Transparenz,
Unschärfe und Glanz aus den aktuellen Liquid-Glass-Einstellungen. Das gilt
auch in der Seitenvorschau und für Karten auf Grundrissseiten; Pins bleiben
ausgenommen. Dialoge übernehmen die eingestellte Transparenz separat.
Regression: `node --test --test-name-pattern='page settings preview shows|themes use and restore page backgrounds|Widget design follows page themes|Freeform groups support|Floorplan groups support' t/35_schema5_scaling.test.js`.
Erwartet: sichtbare Änderungen bei 0, 60 und 100 Prozent Transparenz, passende
Effekte in der Vorschau sowie unveränderte Auswahlmarkierungen und Pins.

## Widgets: Vorschau, Symbole und Karten (dev)

Widgettypen unterstützen einen optionalen Untertitel (höchstens 64 Zeichen,
keine Steuerzeichen), auch ohne sichtbaren Titel. Der gemeinsame Widgetdialog
übernimmt ihn beim Speichern und bei der Layoutvorschau; Smart Cards und
Schalter verwenden ihre native Anzeige. Schema 5, Schema 6 und Blueprints
prüfen denselben Vertrag. Pins bewahren ihre sichtbare Wertauswahl und
übernehmen den Untertitel in Hinweistext und barrierefreie Beschriftung; die
geöffnete Kachel zeigt ihn ebenfalls. Refs #309.
Konfigurationsdialoge zeigen eine kleine, inaktive Vorschau der echten
Widgetkomponente. Sie nutzt dieselbe Konfigurationssammlung wie das Speichern,
aktualisiert gültige Formulareingaben verzögert und sperrt schreibende Dienste.
Bei ungültigen Eingaben bleibt die letzte gültige Vorschau mit Fehlermeldung
stehen; verfügbare Gerätedaten werden lesend übernommen. Smart- und Lichtkarten
behalten ihre eigenen Vorschauen. Neue Widgettypen benötigen eine nebenwirkungsfreie
`collectWidget()`-Methode und passende Dialogvorschau-Regressionen.
Regression: `node --test t/22_schema5_widget_panel.test.js` und
`node --test --test-name-pattern='All widget configuration dialogs show previews|Device-first flow' t/35_schema5_scaling.test.js`.
Erwartet: alle 28 Dialoge zeigen eine Vorschau; Formulareingaben und
Geräteauswahl aktualisieren sie ohne Speichern oder Gerätebefehle.

## GitHub-Pages-Live-Demo (dev, Ref #348)
Die Public-Demo verwendet Freeform-Schema 7, echte Widgetkomponenten, Container, Liquid-Glass-Tokens und den Strand als gemeinsamen Hintergrund. Bilder werden über einen statischen Assetkatalog mit 32-Zeichen-IDs eingebunden; die Slideshow läuft ohne reale CMS-Assets. Die Demo enthält eine vollständige Solar-Energieansicht mit Dach-, Garage- und Garten-Ertragskarten sowie Wetter für Oldenburg mit Drei-Tage-Prognose. Jedes neue Widget benötigt eine Demo-Konfiguration, Demo-Daten und eine Browser-Regression. Gerätebefehle werden ausschließlich in der Browser-Simulation ausgeführt; Vorschau und Konfiguration senden keine echten FHEM-Befehle.

## Kombiniertes Lampen-Widget (dev, Ref #310)

`fhem-light` bildet Schalten und optionale Lichtfunktionen in einer Lit-Kachel
ab. Die Konfiguration speichert ein explizit gewähltes Status-Reading,
parameterlose Ein-/Aus-Befehle und die zugehörigen Readingwerte (`onValue`,
`offValue`). Optionale Funktionen liegen als `controls`-Einträge mit je einem
`reading` und `command` vor: `brightness`, `rgb`, `colorTemp` und `preset`.
Unzugeordnete Funktionen werden nicht angezeigt. Der UI-Vorschlag verwendet
nur passende FHEM-Angebote und bekannte `on`/`off`-Statuswerte; unbekannte
Statuswerte bleiben neutral und werden nicht als bestätigt dargestellt.

Schreibaktionen müssen weiterhin exakt im aktuellen `sets`-Angebot vorhanden
sein. Neben `:noArg` sind ausschließlich die gebräuchlichen unannotierten
Angebote `on` und `off` zulässig (z. B. Shelly 1); andere unannotierte oder
argumentbehaftete Befehle gelten nicht als parameterlos. Fehlende aktuelle
Angebote werden nicht durch die Geräteauswahl ersetzt. Bei unbekanntem oder
veraltetem Status ist Schalten gesperrt. Die Kachelhöhe umfasst Rahmen und
Padding; bei tatsächlichem Platzmangel bleibt der Inhalt scrollbar (Refs #316).
Helligkeit akzeptiert numerische Slider- oder BRI-Angebote, Farbtemperatur
numerische CT-Angebote, RGB ausschließlich `colorpicker,RGB`, Presets
`select`- bzw. begrenzte `selectnumbers`-Wertelisten.
Benutzerdefinierte Lichtpresets sind getrennt davon als optionales `presets`-
Array am `fhem-light`-Widget gespeichert. Jedes Preset enthält eine eindeutige
ID, einen gültigen Namen und optional Ein-/Aus-Zustand, Helligkeit, RGB und
Farbtemperatur. Höchstens 32 Presets sind erlaubt; unbekannte Felder, doppelte
IDs und ungültige Farben/Werte werden abgewiesen. Beim Anwenden werden alle
verfügbaren Werte nochmals gegen das aktuelle Gerät-Angebot geprüft. Manuelle
Steuerung löscht die aktive Preset-Markierung. Vorschau und Dialog senden keine
Gerätebefehle. Werte werden vor dem
Set-Befehl nochmals gegen das Angebot geprüft; RGB wird als sechsstelliger
Hexwert ohne `#` gesendet. In Schema 5/6 sind nur die bekannten Konfigurations-
und Funktionsfelder erlaubt. Pins zeigen den explizit zugeordneten Status,
öffnen aber die normale Widgetkarte statt unvollständige Aktionen auszuführen.

Die Tile-Vorschau und die Widgetdialog-Vorschau verwenden dieselbe Komponente;
Dialogvorschau und Auswahlvorschau bleiben ohne Schreibzugriff.
Die Beschattungskarte verwendet `variant: cover` als eigene `smart-card`-Variante.
Sie verlangt `device`, `reading`, `positionCommand`, `upCommand`, `stopCommand` und
`downCommand` sowie vier paarweise verschiedene gültige Befehlsnamen. Fahrbefehle
werden nur für bestätigte `noArg`- beziehungsweise bekannte Auf-/Ab-/Stoppangebote
zugelassen; Positionsbefehle nur für numerisch passende `slider,min,step,max`-Sets.
Vor jedem Schreibzugriff werden Live-Gerätedaten, Erreichbarkeit und Angebote erneut
geprüft. Stopp hat Vorrang vor laufenden Fahraktionen, Vorschau und Dialog bleiben
schreibfrei. Freiform, Raster und Grundriss-Pin verwenden denselben Konfigurationsvertrag. Live-Updates
aktualisieren die bestehende Instanz. Regressionen:
`node --test t/135_light_widget.test.js` und `prove t/135_light_widget_validation.t`;
Browserprüfung:
`node --test --test-name-pattern='Combined light widget' t/35_schema5_scaling.test.js`.
Zusätzlich müssen Auswahl und Dialogvorschau bestehen:
`node --test t/22_schema5_widget_panel.test.js` und
`node --test --test-name-pattern='All widget configuration dialogs show previews|Device-first flow' t/35_schema5_scaling.test.js`.
Sensor-, Kontakt-, Batterie-, Gerätestatus-, Raumklima- und beschriftete
Schalterkarten sowie Wert-, Statussymbol- und beschriftete Tasterwidgets
verwenden eine gemeinsame, an die Kachelgröße gebundene Symbolgröße. Bei
240 × 140 px messen die Symbole 35–41 px; Titel, Untertitel und Werte bleiben
ohne internen Scrollbalken sichtbar. Schalter und Taster ohne Beschriftung behalten
ihre flächenfüllende Skalierung; Spezialwidgets wie Graphen ihre eigene Gestaltung.
Die Inhaltsanpassung misst zwei Schriftgrößen, damit feste Symbolgrößen und
skalierende Texte gemeinsam den Platz nutzen können.
Leere Untertitel bleiben ohne Datenquellen-Fallback unsichtbar. Karteninhalte
sind zentriert. Im mobilen Hochformat
stehen einfache Karten ab 360 px Seitenbreite paarweise nebeneinander;
große Spezialwidgets behalten ihre volle Breite. Gespeicherte Geometrie und
explizites mobiles Skalieren bleiben unverändert.
Regression: `node --test t/22_schema5_widget_panel.test.js` und
`node --test --test-name-pattern='widget selection sorts' t/35_schema5_scaling.test.js`
sowie `prove t/131_sensor_card.t`. Erwartet: Untertitel bei allen Widgettypen,
auch ohne Titel und nach erneutem Einfügen; Speichern, Wiederöffnen und
Entfernen funktionieren, ungültige Werte werden abgewiesen.

Seiten- und Geräteansicht der Entwurfsvorschau erlauben Geräteaktionen wie
Live; Widgetauswahl und Seiteneinstellungsvorschau bleiben aktionsfrei.
Browserprüfungen verwenden ausschließlich Test-Stubs. Refs #308.
Regression: `node --test t/19_schema5_editor.test.js`.

Neue Freeform-Widgets starten mittig, Rasterwidgets möglichst mittig auf freiem
Platz, ohne andere Widgets zu verschieben. Refs #308.
Regression: `node --test t/133_widget_placement.test.js`.

Automatische Zustands-Symbole (Refs #307) verwenden die gemeinsamen
konservativen Status-Helfer: Kontakt, Batterie, Erreichbarkeit, Schalter,
Temperatur und Luftfeuchtigkeit. Bestehende eigene Icons haben Vorrang. Die
Thermostat-Batterie verwendet denselben Batterie-Symbolvertrag. Für Kontakt-,
Batterie- und Gerätestatuskarten ist `showStatusText` ein optionales Boolean;
Prozentmesswerte und unbekannte Zustände bleiben sichtbar, ausgeblendete
Statusinformationen sind zugänglich. Pins akzeptieren automatisch erzeugte
SVG-URLs ausschließlich aus der internen Allowlist. Regressionsprüfungen:
`node --test t/132_automatic_widget_icon.test.js t/105_pin_readings.test.js t/70_device_first.test.js`,
`prove t/131_sensor_card.t` sowie
`node --test --test-name-pattern='widget selection sorts|Pin interactions|thermostat picker and target commands' t/35_schema5_scaling.test.js`.
Erwartet: unterschiedliche Symbole für Zustandswechsel, gleiche Widgetvorschau
und Karte, lesbarer unbekannter Zustand und keine Gerätebefehle durch
Widgetauswahl- oder Konfigurationsvorschauen.
Kontaktkarten und Pins verwenden für bestätigte Zustände die FHEM-Icons
`fts_window_1w_open` (offen, Warnfarbe) und `fts_window_1w` (geschlossen,
blau). Unbekannte Zustände erhalten keine bestätigte
Kontaktfarbe; Konfigurationsvorschau und Live-Karte bleiben synchron.
Statussymbole skalieren bei ausgeblendetem Text. Benutzerdefinierte
Schalter-Icons verwenden bei Aus die Theme-Akzentfarbe und bei An Orange, auch
im Pin. Test: `node --test t/132_automatic_widget_icon.test.js`.

Die rein lesende `smart-card`-Variante `battery` zeigt bekannte Batterie-
Statuswerte und eindeutig erkennbare Prozentangaben; mehrdeutige Zahlen
werden nicht als Prozent interpretiert. Bis 20 % wird ein niedriger Stand
zusätzlich textlich markiert. Fehlende und unbekannte Werte sowie veraltete
Daten sind sichtbar; Pin und echte Konfigurationsvorschau verwenden dieselbe
Übersetzung. Tests: `node --test t/70_device_first.test.js
t/105_pin_readings.test.js`, `prove t/131_sensor_card.t` und
`node --test --test-name-pattern='widget selection sorts' t/35_schema5_scaling.test.js`.
Die Variante `device-status` übersetzt eindeutige Erreichbarkeits- und
Offen/Geschlossen-Werte eines gewählten Readings und überprüft das Gerät nicht
selbst. Pins und Vorschau verwenden dieselbe Übersetzung. Refs #304.
`opened`/`closed` werden als Offen/Geschlossen und nicht als Erreichbarkeit
interpretiert.

Die `fhem-switch`-Variante `light` nutzt das bestehende Schaltermodell.
Ihre Konfigurationsvorschau ist eine inaktive echte Karte. Vor einem
Schaltbefehl wird die Geräteliste frisch geladen und der aktuelle Readingwert
und verfügbare Befehl geprüft; bei unbekanntem/veraltetem Zustand oder
ausstehender Bestätigung wird nicht geschaltet. Browsertests verwenden
ausschließlich Stubs und schalten keine realen Geräte. Der Pin öffnet diese
Karte statt den allgemeinen direkten Schalter-Pinpfad zu verwenden, damit die
Prüfung auch dort nicht umgangen wird. Refs #306.
Schalter vermeiden doppelte Zustandsbeschriftungen und unterstützen einen
validierten Untertitel.

Die `smart-card`-Variante `climate` zeigt Temperatur in °C und optional
relative Luftfeuchtigkeit in Prozent aus zwei Readings desselben Devices.
Nichtnumerische Werte und Luftfeuchtigkeit außerhalb 0–100 bleiben unbekannt.
Die echte Vorschau und Pins verwenden dieselbe Validierung; der zusätzliche
Pinwert ist separat auswählbar. Refs #305.
Raumklimawerte und Untertitel passen ohne Scrollen in die Standardkachel.

`fhem-solar-energy` akzeptiert optional `gridSign` (`export-positive` oder
`import-positive`) und `batterySign` (`charge-positive` oder
`discharge-positive`). Ohne diese Felder gilt der bisherige Vertrag:
Netz-Einspeisung und Speicher-Laden positiv. Die Umrechnung erfolgt vor
Flussberechnung und Anzeige einschliesslich Pins; fehlende Werte bleiben
unbekannt. `fhem-solarflow` bleibt unveraendert.
Tests: `node --test t/85_solar_energy.test.js`, `prove t/85_solar_energy.t`
und `node --test --test-name-pattern='Solar und Energiefluss configures' t/35_schema5_scaling.test.js`.
Erwartet: kompatible Vorzeichen und keine erfundenen Daten.

`smart-card` unterstuetzt `sensor`, `contact`, `battery`, `device-status` und `climate` mit einem
Device und mindestens einem Reading. Diese Varianten sind rein lesend;
Schnellaktionen sind nicht Teil dieses Umfangs. Die Sensor-Variante erlaubt
optional Titel, Untertitel, Einheit und Icon.
Fehlende Werte und veraltete Daten werden erkennbar dargestellt. Schema 5/6,
Pins und Vorlagen verwenden denselben explizit validierten Vertrag.
Der Konfigurationsdialog zeigt eine inaktive echte Sensor-Karte mit den
ungespeicherten Formulareingaben. Falls kein aktueller Live-Snapshot vorliegt,
stammt der Wert aus der geladenen Geraeteliste. Beim Bearbeiten einer sichtbaren
Karte verwendet die Vorschau deren logische Abmessungen und Titel-Ausrichtung;
sie skaliert die echte Komponente proportional. Die Vorschau wird beim
Schliessen entfernt und speichert nicht.
Sie steht als kleine Karte unter den Einstellungen und bleibt beim Scrollen
des Konfigurationsdialogs sichtbar, ohne dessen Aktionen zu verdecken; ihre
Hoehe passt sich der Bildschirmhoehe an.
Tests: `node --test t/105_pin_readings.test.js`, `prove t/131_sensor_card.t`
und `node --test --test-name-pattern='widget selection sorts' t/35_schema5_scaling.test.js`.
Erwartet: keine erfundenen Daten oder Schreibaktionen, Speicherung und
Wiederherstellung sowie funktionsfaehige Dialoge und Vorschauen.

## DWD-Wetterwidget (Refs #220)

Das Warnfeld öffnet in der Liveansicht einen eigenen Warnungsdialog, unabhängig
von der Einstellung für das allgemeine Detailfenster (Refs #343). Die vorhandene
Warntextdarstellung und der Verfügbarkeitshinweis werden wiederverwendet; im
Editor bleibt das Feld inaktiv. Regression: `node --test --test-name-pattern='DWD weather renders responsive tiles' t/35_schema5_scaling.test.js`
prüft Desktop, Tablet, Smartphonebreite, Enter, Escape, Fokus und den Fall
ohne Info-Symbol. Echte Touchgeräte und Safari sind noch nicht geprüft.

`weather` speichert die Quellenauswahl und Anzeigeoptionen in `widget.config`.
Der FHEMCMS-Get-Pfad erlaubt ausschließlich validierte Abfragen; Online-Daten
kommen über `HttpUtils_NonblockingGet` von festen HTTPS-Zielen (Open-Meteo und
Bright Sky). `DWD_OpenData` wird aus lokalen Readings gelesen. Der auf 15
Minuten ausgelegte Cache fasst parallele Anfragen zusammen; bei einem Ausfall
bleibt der vorige Stand gekennzeichnet sichtbar. Warnungen haben einen eigenen
Verfügbarkeitsstatus. Externe Texte werden ausschließlich als Text eingefügt.

## Freeform-Mehrfachauswahl und Gruppen (dev, Refs #227)

Schema 6 erlaubt auf Freeform-Widgets optional `groupId` als String mit
`[A-Za-z0-9_-]{1,64}`. Die Kennung gilt nur innerhalb ihrer Seite und ist
keine Widget-ID oder Device-Referenz. Alte Daten ohne Kennung bleiben identisch.
Client und Perl validieren das Feld; Rasterwidgets erlauben es nicht.
Gruppenwahl expandiert auf alle Mitglieder. Eine gemeinsame Translation wird
an der Gesamt-Boundingbox begrenzt und in einer einzigen versionierten
Entwurfstransaktion gespeichert. `rect.z`, Größen, Widget-IDs und Inhalte
bleiben erhalten. Escape/Pointercancel speichern nicht.

Die Freeform-Auswahlleiste wird ueber `groupToolbarHost` in die gemeinsame
`cms-editor-toolbar-row` neben der normalen Menuebox eingehaengt. Sie nutzt
`cms-toolbar`/`cms-button`, mit Theme-basierter dezenter Farbabweichung.
Der Freeform-Editor entfernt sie beim Unmount; Raster/Vorschau zeigen sie
nicht. Floorplan-Seiten nutzen dieselbe Auswahlverwaltung fuer Pins/Karten.
Schmale Ansichten umbrechen die Boxen ohne horizontalen Overflow.
Menuebutton-Groesse folgt der normalen Menueleiste ohne eigene Mindesthoehe.
Mehrfachauswahl/Auswahl aufheben und Gruppieren/Gruppe aufheben sind jeweils
ein dynamischer Button; Tastaturhinweise stehen nur in der Anwenderdoku.
Mehrfachauswahl markiert ausschliesslich jedes Mitglied mit einer Theme-Akzentkontur,
ohne gemeinsamen Aussenrahmen oder Canvas-Label. Gruppen verwenden
durchgezogene, fluechtige Mehrfachauswahlen gestrichelte Konturen.
Konturen behalten ihre sichtbare Groesse beim Canvas-Skalieren; Pin-Mitglieder
werden in physischen Pixeln markiert. Die Markierung folgt dem jeweiligen
Wrapper beim Drag/Resize und wird beim Unmount entfernt. Daten bleiben unveraendert.

Die Auswahl ist flüchtig; nur Gruppierungen sind persistent. Gruppen können
zusammengeführt/aufgelöst werden. Kopieren/Vorlagen-Einfügen entfernt die
Gruppenzuordnung, Widget-Konfigurationsänderungen behalten sie. Beim Löschen
eines vorletzten Mitglieds wird die verbleibende Einzelzuordnung entfernt.
Beim Wechsel ins Raster wird `groupId` entfernt. Transfer erfolgt nur zwischen
Freeform-Seiten ohne Pin-Modus; zu kleine Ziel-Canvas und Widgetlimits werden
vor dem Schreiben abgelehnt. Zielseitige Kennungskollisionen werden für die
gesamte Gruppe gemeinsam umbenannt, ohne fremde Zielgruppen zu verbinden.
Floorplan-Gesten uebersetzen den gemeinsamen Canvas-Versatz in prozentuale
Bildpositionen fuer Pins (bestehende 0.01-Prozent-Praezision) und Pixelpositionen
fuer Karten. Gemeinsame Grenzen beruecksichtigen Bildrahmen und Kartengroessen.
Der Editor speichert `position` und `rect` fuer alle Mitglieder atomar.
Floorplan-Gruppierung ist erlaubt, Floorplan-Seitentransfer bleibt deaktiviert.
Der bisherige Pin-Editor bleibt fuer Aufrufer ohne Batch-Speicherdienst erhalten.
Navigation, Gruppen-Resize und separate Phone-Geometrie sind nicht Teil
dieses Umfangs.

Regressionen: `node --test t/122_freeform_groups.test.js`,
`node --test --test-name-pattern='Freeform groups|Floorplan groups' t/35_schema5_scaling.test.js`
und `prove t/91_schema6_validation.t t/92_schema6_persistence.t`.
Erwartet: gemeinsame unverzerrte Translation, unveränderte Live-Daten,
persistente Gruppen und explizite Ablehnung ungültiger Transfers.

## FHEM- und Systemstatus (dev)

`system-monitor` wird in Schema 5/6 und Widget-Vorlagen validiert.
`systemDevice` bezeichnet ein bewusst ausgewaehltes SYSMON-Device; keine Quelle
wird automatisch als lokaler Rechner angenommen. Status und Readings von DbLog
und FileLog kommen aus `jsonlist2`, einschliesslich vorhandener Reading-Zeiten.
Fehlt ein zugreifbares SYSMON-Device, zeigt Dashboard/Konfiguration einen
Backend-Einrichtungshinweis statt leerer Metriken. Die Discovery ist rein
lesend und legt niemals Devices an; bestehende Zuordnungen bleiben erhalten.
Nach Backend-Einrichtung wird der normale Zustand bei Quellenrefresh bzw.
erneutem Oeffnen der Konfiguration wiederhergestellt.
Die sichtbare Komponente fragt alle 60 Sekunden ab und beendet den Timer beim
Entfernen. Fehler kennzeichnen alte Werte; Erreichbarkeit bedeutet nicht
Gesundheit oder Aktualitaet der Readings.

Optionales `hiddenMetrics` enthaelt eindeutige feste Boxschluessel
(`fhemuptime_text`, `uptime_text`, `loadavg`, `stat_cpu_text`, `cpu_temp`,
`ram`, `swap`, `root`, `network`), keine Device-Referenzen. Abwesend/leeres Array zeigt
alle Boxen. `fs_root` wird fuer die Box stabil auf `root` normalisiert.
Der Konfigurationsdialog zeigt aktuelle Werte/Verfuegbarkeit und Checkboxen;
Quellenwechsel erhaelt die Auswahl. Details bleiben vollstaendig.
Die Box-Mindestbreite und Inline-Graphhoehe kompensieren den bestehenden
`--cms-freeform-scale`; damit fuehrt Bildschirmverkleinerung zu Umbruch
statt ausschliesslich zum Verkleinern der Boxen.
CPU verwendet bevorzugt das validierte Prozent-Reading `cpu_usage`.
RAM/Swap zeigen numerische `_used`-Readings in MB; Kapazitaet kommt aus
`_total` oder dem expliziten `Total: ... MB`-Praefix des SYSMON-Textreadings.
Fortschritt wird nur bei positiver Kapazitaet und Belegung innerhalb der
Kapazitaet gezeichnet. Root nutzt `root_used_percent`/`fs_root_used_percent`
zwischen 0 und 100. Rohtexte bleiben in den Details erhalten.
Die Netzwerkbox kombiniert `net_rx_kbs` und `net_tx_kbs` (KiB/s) in einem
kompakten `cms-graph` mit gemeinsamer Achse und getrennten Farben/Legenden.
Fehlende Richtungen bleiben unbekannt; verfuegbare Logcache-Reihen werden
einzeln hinzugefuegt/entfernt. Unveraenderte Reihen erhalten ihre DOM-Instanz,
ihren verschobenen Zeitraum und den Fuenf-Minuten-Timer.
Optionales `metricMappings` speichert nur manuell ueberschriebene Zuordnungen
und weitere Boxen (maximal zwoelf, Schluessel `custom-...`). Bekannte Boxen
bleiben ohne Zuordnung dynamisch automatisch erkannt. Jede Zuordnung enthaelt
`key`, `label`, `reading`, `unit`; optional `totalReading` und `additionalReadings`
(Liste aus `{reading, unit}`, eindeutige nichtleere Reading-Namen).
Legacy-`secondaryReading`/`secondaryUnit` werden weiterhin gelesen und beim
Bearbeiten in die Liste uebernommen; neue Liste und Legacy-Reading gleichzeitig
sind ungueltig. Alle Readings beziehen sich auf die explizite Systemquelle.
Weitere Reihen sind dynamisch hinzufuegbar/entfernbar, ohne feste Anzahl.
Pro Graph bleiben maximal 20 Reihen; groessere Listen oder mehr als zwei
Einheiten werden in Teilgraphen aufgeteilt. Konfigurierte Reihen werden nicht
durch die Grenze fuer automatisch erkannte Verlaeufe abgeschnitten.
Einheiten stammen aus einer festen Auswahlliste und werden nicht umgerechnet;
Gesamtwerte verwenden dieselbe Einheit. Ein leeres Reading deaktiviert die
Zuordnung ausdruecklich. Zusätzliche Boxschluessel sind in `hiddenMetrics`
nur erlaubt, wenn die zugehoerige Zuordnung existiert. Schema 5/6, Vorlagen
und echte Entwurfsspeicherung validieren diese Felder.
Der Dialog belegt erkannte Readings/Einheiten vor, erhaelt explizite Zuordnungen
beim Quellenwechsel und bietet Zuruecksetzen/Entfernen.
Sichtbarkeit wird direkt je Zuordnungsbereich eingestellt; ausgeschaltete
Boxen verstecken und deaktivieren ihre Eingaben, behalten aber die Zuordnung.
Titelcheckbox und Text stehen nebeneinander; Eingaben sind gleich hoch.
Graphen nutzen die zugeordneten Readings/Einheiten im Logcache; anders benannte Readings werden
nicht allein aufgrund ihres Namens oder Werts als bekannte Metrik geraten.

`get <CMS> systemlogs` misst ausschliesslich aktuelle `currentlogfile`-Pfade
von FileLog und global, ohne Dateiinhalte oder Archivverzeichnisse zu lesen.
Device-Berechtigungen werden vor der Auftragserstellung geprueft. Die bestehende
Hintergrundwarteschlange begrenzt Laufzeit, Parallelitaet und Cache; maximal
100 Quellen, keine Benutzerpfade, Symlinks oder Elternverweise. Pro Datei stehen
Bytes und Zeitstempel oder ein ausdruecklicher Fehler im Ergebnis. Es werden
bei der Groessenmessung weder Readings geschrieben noch DbLog-Datenbankabfragen ausgeloest. Vorhandene
Groessen-Readings werden ohne Einheitenannahme angezeigt. Remote-Rechner werden
vorerst nur ueber separat eingerichtete SYSMON-Devices dargestellt.

Verlaeufe nutzen die vorhandene `cms-chart`-Komponente und `logReadings`/
`history`-Dienste. Alle 60 Sekunden wird die Schnittmenge numerischer aktueller
Readings mit dem Logcache ermittelt; Text-/Mehrfachwerte werden nicht geparst.
Discovery-Anfragen je Device werden waehrend ihres Laufes zusammengefasst.
Kompakte Systemcharts stehen in den passenden Werteboxen: feste 24 Stunden,
keine Auswahlfelder, bestehender 300000ms-Charttimer. Die minuetliche
Werteaktualisierung erhaelt ihre DOM-Instanzen und loest keine Historyabfrage aus.
Zusaetzliche Detailcharts existieren nur im offenen Dialog; Schliessen stoppt
deren Timer.
Graph-Widget und `cms-chart` verwenden dieselbe Zeit-Pan-Geste:
Zwei Finger oder Leertaste plus linke Maustaste verschieben das Zeitfenster
bei unveraenderter Breite bis maximal jetzt. Nur die Daten bewegen sich
waehrend der Geste; Achsen bleiben stehen. Beim Loslassen wird der neue
Zeitraum geladen, ohne die gespeicherte Widgetkonfiguration zu veraendern.
Auch leere historische Zeitfenster bleiben zurueck verschiebbar.
Pan normalisiert fractional `from`/`to` aus echten History-Ergebnissen auf
ganze Sekunden, da die API nur `INTEGER_INTEGER` akzeptiert. Nach Commit
bleibt die alte Kurve verschoben sichtbar, bis die neue History gezeichnet
wird; Abbruch oder eine geklemmte Nullbewegung stellen die Kurve zurueck.
`cms-graph` unterdrueckt ResizeObserver-Redraws waehrend Pan und laufender
Historyanfrage. Sonst kann eine Groessenaenderung den alten unverschobenen
Draw-State zeichnen und die wartende Kurve zurueckspringen lassen.
Ausgeblendete Chart-Statusflaechen duerfen Pointer-Ereignisse nicht abfangen.
`createValueProbe` verbindet Graphen (inklusive Vorschau/Torte) und Charts:
Desktop-Klick aktiviert/deaktiviert Mausverfolgung; Touch zeigt Werte nur
waehrend der Beruehrung. Bewegungen ab 6px werden nicht als Klick umgedeutet.
Pan-Start, Abbruch, Blur, Redraw und Entfernen loeschen Popup/Crosshair und
geben Listener frei. Die Einfinger-Zeitraumauswahl bleibt beim Graph erhalten.
Escape beendet aktive Werteproben im Capture-Pfad, bevor ein umgebender
Dialog die Taste verarbeitet. Ohne aktive Probe bleibt Dialog-Escape wirksam.
Systemmonitor-Details verwenden formatierten Kennzahlen-/Progressstatus;
Rohtexte bleiben als eingeklappte Originalwerte erhalten. `system-detail`
am Chart aktiviert kompakte 36px-Auswahlfelder und lesbare Titel.
Generationspruefungen verwerfen verspaetete Ergebnisse nach Quellenwechsel,
neuer Abfrage oder Entfernen. Cachefehler entfernen nicht mehr verifizierte
Graphen. Maximal 12 Devices und 24 Graphen; keine neuen Logging-Regeln,
UserReadings oder Datenbank-Vollscans.

Regression: `node --test t/120_system_monitor.test.js t/05_fhem_client.test.js
t/22_schema5_widget_panel.test.js t/27_widget_services.test.js`,
`prove t/120_system_monitor.t t/91_schema6_validation.t t/92_schema6_persistence.t`,
`node --test --test-name-pattern='FHEM system monitor|widget selection sorts|Widget-Vorlagen speichern'
t/35_schema5_scaling.test.js`, Perl-Syntax und `npm run build:check`.
Die isolierten Perl-Tests pruefen echte Entwurfsspeicherung ohne Aenderung von
Live, exakte Dateigroessen, Fehler, Berechtigungen und zusammengefasste Auftraege.
Pan-Regression: `node --test --test-name-pattern='graph touch taps'
t/35_schema5_scaling.test.js` prueft echte Desktop-Mauseingabe ohne Touch-Emulation,
sequentiell aufgesetzte Finger, skalierte Graph-/Chart-Einbettung, Datenbewegung,
feste 24-Stunden-Fenster und Rueckkehr bis jetzt.

## Zentrale Administration und Kioskseiten (Refs #237, #238)

Die bestehende `admin.html` ist der zentrale Einstieg fuer administrative
Aufgaben. Ihre Startansicht bleibt die Bestandsliste der CMS-Devices und
verwaisten Dateien. Der globale Umfang ist Bestand, Purgen/Loeschen und
JSON-Import/Export. Es gibt keine globale CMS-Auswahl und keine Seiten-,
Darstellungs- oder Konfigurationsdialoge und keinen eingebetteten Editor.
JSON-Aktionen werden direkt in der Bestandszeile des jeweiligen CMS angeboten.
JSON-Import verwendet den bestehenden Entwurfspfad; Live wird dadurch
nicht ueberschrieben. Die lokalen CMS-Bearbeitungsmenues bleiben erhalten,
enthalten aber keine JSON-Import-/Exportpunkte mehr.
X und Escape versuchen das Fenster zu schliessen; Browserbeschraenkungen
muessen sichtbar gemeldet werden. Offene Dialoge haben bei Escape Vorrang.

`page.kiosk` ist in Schema 5 und 6 ein optionaler echter JSON-Boolean.
Ohne Flag bleibt das bisherige Navigationsverhalten erhalten. Mit `true`
wird die Seite live ohne CMS-Navigation dargestellt, unabhaengig davon,
wie ihre URL geoeffnet wurde. Im Editor bleibt der Navigationspunkt
sichtbar und wird gesondert markiert. Die Seiteneinstellungen zeigen
die Live-URL der aktuellen Seite und erlauben das Kopieren; fehlender
Clipboard-Zugriff wird explizit gemeldet. Das Flag wird wie andere
Seiteneinstellungen zuerst im Entwurf gespeichert.
Navigationseinstellungen sind auf jeder CMS-Seite erreichbar;
gemeinsame Canvas-Einstellungen bleiben der Startseite zugeordnet.

## Hintergrund-Ausnahmen pro Seite (dev, Refs #251)

`page.overrideBackground` ist in Schema 5/6 ein optionaler echter Boolean.
Bei `true` verwendet die Seite ihr eigenes `background`, auch wenn
`settings.sharedBackground` aktiv ist. Ohne eigenes Bild bleibt der Hintergrund
bewusst leer. Abwesend/`false` erbt unverändert das Bild der aktuellen Startseite.
Eigene Bilder und Ausnahmen bleiben beim Abschalten der globalen Vererbung
erhalten; Laden fügt keine Felder hinzu. Der Seitendialog bietet die Ausnahme
auf jeder Nicht-Startseite an und aktualisiert seine echte Vorschau sofort.
Live, Editor, Seitenpopup und Pin-Bildfläche verwenden denselben Resolver
`schema5PageBackground`. Entwurf, Publish und Backups erhalten den Boolean.
Regression: `node --test t/18_schema5_page_panel.test.js t/54_liquid_glass.test.js`,
`prove t/92_schema6_persistence.t` und der Browserfall „page settings preview“
in `t/35_schema5_scaling.test.js`. Die Theme-/Bildregression „themes use and
restore page backgrounds“ prüft zusätzlich Umbruch und Bildbeschreibungszeile
im eigenen Aktionscontainer einer Nicht-Startseite.

## Bedienbare Widget-Werkzeuge (Refs #244, #312)

Alle Widgettypen teilen `.cms-widget-tools` in Raster und Freeform:
Einstellen, Duplizieren, Seitenwechsel, Löschen und Freeform-Geometrie haben
mindestens 48×48 sichtbare CSS-Pixel und mindestens 20px Symbolschrift.
Die Größen kompensieren den wirksamen Canvas-Maßstab, auch im Raster auf
gemeinsamem Canvas. Die Aktionen bleiben nebeneinander und schrumpfen nicht.
Die Auswahl bleibt der Auslöser; Hover zeigt keine Werkzeuge. Live/Vorschau
bleiben ohne Editorleisten. Widget-Geometrie, Drag-/Resize- und Speicherpfade
werden dadurch nicht verändert.
Die [verbindliche Gestaltungsregel](./entwicklerdoku_und_styleguides.md#widget-bearbeitungsknöpfe-verbindlich-refs-244)
gilt ebenso für künftige Widgets. Gemeinsame Styles statt Sonderlösungen pflegen.
`fitWidgetTools` hält die Aktionen stets in einer horizontalen Reihe und
positioniert sie oberhalb des Widgets, bei fehlendem Platz darunter. Die Leiste
wird horizontal und vertikal innerhalb des sichtbaren Viewports gehalten; in
extrem schmalen Ansichtsbereichen bleibt sie einzeilig und wird horizontal
scrollbar. Wenn ober- und unterhalb des Widgets nicht genug Platz ist, wird
die Leiste auf der Seite mit mehr verfügbarem Platz innerhalb der sichtbaren
Grenzen angeordnet. Bei Scrollen, Skalieren, Verschieben und Vergrößern wird sie neu
angepasst. Sie liegt vor der Verschiebefläche, ohne die Größenanfasser zu
verdecken.

Lokale Regression: `node --test --test-name-pattern='widget editor actions|editor tools require activation' t/35_schema5_scaling.test.js`
prüft alle 18 Widgettypen in drei Themes, Raster, gemeinsamem Raster-Canvas und
Freeform, Skalierungen `0.25/0.5/1/1.5`, schmale/10px-flache Randwidgets,
alle vier Viewport-Ecken und Größenwechsel. Fixture
`t/102_widget_editor_tools.html` erreicht je 20441 Assertions in
Desktop-Chromium sowie Tablet- und Phone-Touch-Emulation. Die bestehende
Editorregression ergänzt echte Pointer-/Touch-Ereignisse und Tastaturauswahl,
Tab-Fokus und Escape. Dazu Lifecycle-/Entwurfstests
`node --test t/11_schema5_widgets.test.js t/13_schema5_live.test.js t/19_schema5_editor.test.js t/93_freeform.test.js`,
Perl-Syntax und Build-Check. Echte Safari-/Touch-Geräteabnahme steht aus.

## Geräteauswahl und Titeloption (dev, Refs #314 und #315)

Der gemeinsame Device-Picker verwendet wie Thermostat und Wertanzeige die
Spalten Device, Alias, Typ, Raum und Kanal von, eine globale Suche und
kombinierbare Spaltenfilter. Gerätespezifische Filter und Logprüfungen bleiben
wirksam; Fehlermeldungen, Abbruch und Tastaturauswahl bleiben erhalten.
Auch die eingeschränkten Quellen im Systemmonitor und im DWD-Wetter nutzen
den Picker. Bei der Lichtsteuerung öffnen Gerätefeld und Auswahlbutton
denselben Dialog. Die Auswahl bewahrt ungespeicherte Titel und Untertitel und
sendet keine Gerätebefehle.

Die vorhandene gemeinsame Ausrichtung für „Titel anzeigen“ gilt jetzt auch
für die Lichtsteuerung. Die Browserfixture für alle Widgetdialoge prüft
Checkbox und Beschriftung in Desktop- und Mobilansicht. Die verbindliche
Vorgabe für bestehende und künftige Widgets steht im Styleguide.

Regression: `node --test --test-name-pattern='Device-first flow|Combined light widget|All widget configuration dialogs show previews|DWD weather renders|FHEM system monitor|graph supports multiple log|Solar und Energiefluss configures|Table labels|shared close buttons' t/35_schema5_scaling.test.js`.
Erwartet: gemeinsame Spalten und Filter, ausschließlich geeignete Geräte,
ausgerichtete Titeloption sowie unveränderte Entwürfe beim Abbrechen. Eine
Geräte- und Safari-Abnahme steht aus.

## Widget-Auswahl mit Vorschauen (dev, Refs #258)

Die normale und geraetebasierte Widget-Auswahl sind alphabetisch sortiert.
Neben dem Auswahlknopf oeffnet ein eigener Vorschauknopf ein Dialogfenster mit
groesserer echter Komponente und Funktionsbeschreibung. Alle 18 Widgettypen
verwenden isolierte Dummy-Daten und -Dienste, keine realen Devicezugriffe oder
Schreibaktionen. Der [verbindliche Entwicklervertrag](./entwicklerdoku_und_styleguides.md#widget-auswahl-und-vorschauen)
gilt auch fuer neue Typen. Browserregression:
`node --test --test-name-pattern='widget selection sorts|Device-first flow|DWD weather renders|LinkWidget configures|call list displays' t/35_schema5_scaling.test.js`
und `node --test t/22_schema5_widget_panel.test.js`. Fixture
`t/114_widget_previews.html` prueft alle Typen, Suche, Detaildialoge, Dummy-Dienste,
Beschriftungen und Zielgroessen auf Desktop und bei 390px Breite.

## Navigationsstile (dev, Refs #260)

Schema 5/6 erlaubt optional `navigation.style` mit `classic`, `tabs`,
`underline` oder `cards`. Fehlt das Feld, bleibt die bisherige Darstellung
unveraendert; Validierung und Laden schreiben keinen Standardwert. Der Stil
gilt fuer alle Seiten und wird im Seitendialog mit sofortiger Vorschau
ausgewaehlt und als Entwurf gespeichert. Ansicht, Editor, Seitenpopup und
mobile Navigation verwenden denselben Renderer. Die bestehenden Ausrichtungs-,
Geometrie-, Burger- und Kioskregeln bleiben erhalten.
Regression: `node --test t/18_schema5_page_panel.test.js t/10_schema5_layout.test.js t/23_schema5_navigation.test.js`,
`prove t/91_schema6_validation.t t/92_schema6_persistence.t` und der
Browserfall „page settings preview“ in `t/35_schema5_scaling.test.js`.
Abnahme auf echten Safari-Geraeten steht aus.

## Graph-Widget (dev, Refs #259)

Die History-Antwort enthaelt `summary.last` und `summary.average` aus den
gelesenen Rohwerten, unabhaengig von der Granularitaet; ohne Werte ist
`summary` null. Bei gekuerzten Daten beziehen sich diese Angaben nur auf
die gelesenen Werte. Die Graph-Tortenauswertung verweigert solche Daten
und gemischte positive und negative Werte; ausschliesslich nichtpositive Werte
ergeben einen leeren Kreis. Automatische Quellenwahl faellt bei leerem DbLog-Verlauf
auf ein passendes FileLog zurueck; eine explizite Quellenwahl bleibt erhalten.
`graph-data.js` haelt fuer Stapel den letzten Wert bis zur naechsten Messung;
vor der ersten Messung bleibt die Reihe leer. Negative und positive Werte
werden getrennt gestapelt.
`fhem-graph` ist ein eigener Typ und laesst bestehende `fhem-chart`-Widgets
unveraendert. Der Dialog verwaltet bis zu 20 Reihen mit eigener Logquelle,
Legende und Farbe, zeigt echte Daten im Liniendiagramm, Stapel oder Torte
und speichert ausschliesslich einen Entwurf. Die Geraeteauswahl zeigt nur
Devices mit nachgewiesenen DbLog-/FileLog-Readings in der gewaehlten Quelle.
Zwei parallele Logpruefungen begrenzen die Last; ausstehende Pruefungen und
Fehler werden sichtbar gemeldet, beim Schliessen starten keine weiteren.
Die Reading-Auswahl enthaelt nur geloggte Readings; nicht mehr verfuegbare
gespeicherte Readings werden als Hinweis gemeldet, nicht als Option angeboten.
Die Einheitenvorschlaege stehen neben dem Eingabefeld; Linienart, -staerke,
Achsseite und Fuellung werden bei Stapel und Torte nicht angeboten, bestehende
Reiheneinstellungen aber beim Wechsel erhalten. Tooltip-Summen erscheinen als
∑ und verwenden die groesste Nachkommazahl der sichtbaren beteiligten Reihen.
Logreadings durchsucht nach Auswahl bis zu zehn Jahre FileLog-Daten, neuere
Dateien zuerst. Ein erreichtes Zeilenlimit wird explizit als moeglicherweise
unvollstaendige Reading-Liste angezeigt.
Graphen unterstuetzen frei waehlbare Zeitbereiche bis zehn Jahre,
Kalenderwochen/-monate/-jahre, unabhaengige automatische Y-Achsen,
Linienstile, -staerken und Fuellungen, Tooltip, Bereichsauswahl und ein
in der Ansicht umschaltbares Raster. Das Backend validiert freie Zeitbereiche
und berechnet Kalender-Buckets in der lokalen Zeitzone des FHEM-Servers.
Das optionale Reihenformat `round(0)` bis `round(6)` oder `int` betrifft
nur die Anzeige von Messwerten und der zugehoerigen Y-Achse, nicht die
Berechnung oder Skalierung. Die erste sichtbare Reihe jeder Achse bestimmt
deren Format; ohne Format bleibt die automatische Achsenbeschriftung erhalten.
Der Dialog bietet ausschliesslich die unterstuetzten Formate zur Auswahl.
Live-Tooltips kompensieren die Freeform-Canvas-Skalierung; Linienpunkte und
Tortensegmente erzeugen keinen zusaetzlichen nativen Browser-Tooltip.
Nachbesserung 1.34.4-dev: Tooltips verwenden kompakte 0.8rem Schrift und
0.4rem/0.6rem Innenabstand. Die Zeitraum-/Granularitaets-Steuerungsgruppe
bleibt auch bei ausgeblendetem oder fehlendem Titel rechts oben sichtbar.
X-Achse und Tooltip verwenden Europe/Berlin: bei hoechstens 24 Stunden
zeigt die Achse HH:mm; bis sieben Tage zeigt sie Datum und Uhrzeit, darueber
das Datum. Das Mouseover zeigt einmal Datum mit Jahr und Uhrzeit des neuesten
angezeigten Messwerts. Jahresuebergreifende Auswahl
enthaelt das Jahr. Massgeblich ist der gewaehlte
Zeitraum, nicht die Dichte der Messpunkte. Y-Achsentitel stehen senkrecht
ausserhalb der Teilstrichbeschriftungen, links -90 und rechts +90 Grad,
mit der Schriftunterseite zur jeweiligen Achse. Ihr Platz wird bei der
Berechnung der Plotraender beruecksichtigt.
Nachtrag 1.35.0-dev: Optionaler Boolean `showPieLabels` (abwesend/true =
einblenden) steuert zweizeilige Beschriftungen mit Reihenbezeichner und formatiertem
Rohwert in den Tortensegmenten. Eine einbeschriebene Kreisflaeche begrenzt
Textposition und Skalierung; kleine Segmente ergeben entsprechend kleine
Schrift. Legende und Tooltip bleiben unabhaengig verfuegbar. Der Dialog
zeigt die Option nur fuer Torten; Vorschau und Live verwenden denselben Pfad.
Alle Graph-Typen laden alle fuenf Minuten neu. Relative Bereiche laufen
mit der Serverzeit weiter; absolute Von-/Bis-Bereiche bleiben fest, werden
aber ebenfalls erneut abgefragt. Es handelt sich nicht um Push-Liveupdates.
Nachtrag 1.36.0-dev: Tortensegmente verwenden denselben konfigurierten
Reihenbezeichner wie Legende und Tooltip (ohne Bezeichner Device:Reading).
Pro Reihe ist `unit` optional (1-16 Zeichen, keine Steuerzeichen); leere
Dialogfelder entfernen das Feld. Das gemeinsame Einheitenfeld mit kompakten
Vorschlaegen wird wiederverwendet. Einheit erscheint bei Messwerten in
Tooltip, barrierefreien Messpunkttexten und Tortenbeschriftung sowie in
Klammern in der Legende; Rohwerte, Achsenskalierung und Berechnung bleiben
unveraendert. Unterschiedliche Einheiten werden nicht automatisch umgerechnet.
Unter allen Graph-Typen und in der Vorschau steht separat der Zeitpunkt
des letzten erfolgreichen Abrufs: `Letzte Aktualisierung: DD.MM.YYYY - HH:mm:ss`
(Europe/Berlin), nicht der Zeitpunkt des letzten Messpunkts. Ohne erfolgreichen
Abruf steht dort ein Strich; Fehler und reine Neuzeichnungen aktualisieren
den Zeitstempel nicht. Die Tortenaggregation erlaubt letzter Wert, Durchschnitt,
Minimum und Maximum aus Rohwerten und ist am Widget umschaltbar;
eine ungewichtete Summe ist kein Ersatz fuer Integration bzw. Zaehlerdifferenz.
Nachtrag 1.37.0-dev: Die optionale Einstellung `stackLinear` verbindet
gestapelte Werte linear statt stufenweise; fehlende Anfangswerte bleiben leer,
der letzte Wert bleibt erhalten. Bei unterschiedlichen Messzeitpunkten werden
Zwischenwerte vor dem Stapeln interpoliert. Vorschau und Live verwenden den
gleichen Pfad; bestehende Graphen bleiben ohne die Option stufenweise.
Hover-Summen addieren unformatierte jeweils naechstgelegene angezeigte
Messwerte ausschliesslich sichtbarer, nichtleerer Reihen, getrennt nach Achse
und Einheit. Die angezeigten Messzeitpunkte koennen voneinander abweichen;
Einheiten werden nicht umgerechnet und fehlende Einheiten bilden eine Gruppe.
Nachtrag 1.40.1-dev (Refs #265): Ein Touch-Tap zeigt die naechstgelegenen
Linien-/Stapelwerte beziehungsweise das beruehrte Tortensegment nach dem
Loslassen weiter an. Ansicht und Vorschau verwenden denselben Tooltip.
Horizontales Ziehen waehlt in der Ansicht weiterhin einen Zeitraum, vertikales
Wischen bleibt Scrollen; Abbruch entfernt die Anzeige. Touch-Toleranz:
weniger als 6 sichtbare CSS-Pixel horizontal gelten als Tap.
Regression: `node --test --test-name-pattern='graph touch taps|graph supports multiple log series' t/35_schema5_scaling.test.js`.
Chrome emuliert Phone, Tablet, Canvas-Skalierung und echte Touch-Gesten;
die Abnahme auf echten iPhone-/iPad-Safari-Geraeten steht aus.
Nachtrag 1.41.0-dev (Refs #266): Linien- und Stapeldiagramme lassen sich
zeitlich verschieben: auf Touch mit zwei Fingern, am Desktop mit gehaltener
Leertaste plus linker Maustaste (Hand-Cursor grab/grabbing ueber die
wiederverwendbare Hilfe `js/pan-gesture.js`, die Leertaste wirkt nur ueber
der Flaeche und nie in Formularfeldern). Waehrend der Geste verschiebt eine
CSS-Translation die Ansicht; beim Loslassen wird das um die Pixeldistanz
verschobene Konfigurationsfenster als eigener Zeitraum geladen. Die
Verschiebung ist am aktuellen Zeitpunkt geklemmt; geklemmte oder winzige
Verschiebungen (unter 2 Sekunden) laden nicht neu. Ein-Finger-Gesten bleiben
unveraendert (Tap = Werte, horizontales Ziehen = Auswahl, vertikal = Scrollen).
Waehrend `load()` und der Dialogvorschau dreht mittig ein Spinner-Overlay
(`[data-spinner]`/`[data-preview-spinner]`), das nur die jeweils juengste
Anfrage wieder ausblendet. Das Tooltip steht in der linken Plot-Haelfte
rechts der Cursorlinie, ab der Mitte links davon. Die Zeitraum-/
Granularitaets-Selects im Widgetkopf verwenden 0.85rem.
Regression: `node --test --test-name-pattern='graph touch taps' t/35_schema5_scaling.test.js`
prueft Zwei-Finger-Pan, Klemmung, Space-Pan samt Cursorklassen, Spinner
und Tooltip-Seitenwechsel; Abnahme auf echten Touch-Geraeten steht aus.
Regressionen: `prove t/01_fhemcms.t t/91_schema6_validation.t t/92_schema6_persistence.t`,
`node --test t/115_graph_data.test.js` sowie der Browserfall
`graph supports multiple log series` in `t/35_schema5_scaling.test.js`.
Abnahme mit echten DbLog-/FileLog-Quellen und Safari steht aus.

## Gemeinsame Reading-Bedingungen (dev, Refs #144)

Schema 5/6 speichert optional `visibility: {condition, mode}` am Widget;
`condition` enthaelt `join` (`and`/`or`) und bis zu 20 `rules` mit `device`,
`reading`, `operator`, `value`. `mode` ist `collapse` oder `keep-space`.
Optional beschreibt `expression` einen explizit geklammerten Baum: Gruppen
`{op: "and"|"or"|"xor", children: [...], not?: boolean}` und Blaetter
`{rule: index}`. Jeder Index verweist genau einmal auf eine gespeicherte Regel;
die Wurzel ist eine Gruppe. Hoechstens 60 Knoten und 8 Ebenen einschliesslich
Wurzel und Blaettern. Ohne `expression` bleibt die urspruengliche `join`-Logik
unveraendert; bei vorhandenem Ausdruck wird `join` nicht ausgewertet.
Text und freies HTML verwenden validierte, UTF-8-JSON-hexkodierte Bedingungen
auf `data-cms-if` beziehungsweise `data-cms-unless`; im Text sind die Marker
`span`, im freien HTML `span` oder `div`. Diese Markierungen werden nie als
ausfuehrbarer Code interpretiert. JS und Perl pruefen die gleichen Felder;
Blueprint-Ersetzung und Live-Abonnements beruecksichtigen beide Formen.

Gleichheit ist exakter Textvergleich, Ordnungsvergleiche erfordern endliche
Dezimalzahlen. AND/OR verwenden dreiwertige Logik; XOR ist bei ungerader Anzahl
wahrer Kinder wahr und bei unbekannten Kindern unbekannt; NOT belaesst
unbekannt. Negierte Gruppen ergeben NAND/NOR/XNOR. Unbekannt zeigt weder Wenn
noch Sonst. Der Regex-Teilumfang ist backtrackingfrei und begrenzt auf 128
Muster- und 1024 Eingabezeichen. Er erlaubt Literale, `.`, `^`, `$`, `*`, `+`,
`?` und Escapes dieser Zeichen, keine Gruppen, Alternation, Klassen oder Zaehler.
Pro Seite sind hoechstens 200 Regeln und insgesamt 4096 Regex-Musterzeichen
erlaubt; jeder gespeicherte Zweig zaehlt. Im fliessenden Layout gibt `collapse`
den Platz frei; feste Raster-/Freeformpositionen bleiben unveraendert. Ein
unsichtbarer Pin schliesst sein Popup, im Editor bleiben Widgets bedienbar.

Regressionen: `node --test t/116_condition.test.js t/11_schema5_widgets.test.js
t/13_schema5_live.test.js t/21_schema5_widget_session.test.js
t/22_schema5_widget_panel.test.js t/93_freeform.test.js`,
`prove t/116_condition.t t/92_schema6_persistence.t` und
`node --test --test-name-pattern='condition wizard|conditions integrate' t/35_schema5_scaling.test.js`.
`node --test t/27_widget_services.test.js` prueft die auf ausgewaehlte
Devices und Kanaele begrenzte Vorschauabfrage. Chrome prueft Regeln, Auswahl,
Einfuegen, Live-Wechsel, Raster und Pins auch in Touch-Emulation; eine
Abnahme auf echten Safari-/Touchgeraeten bleibt zusaetzlich erforderlich.

## Schalter und Pin-Darstellung (dev, Refs #261)

Der Schalterdialog bietet eine Icon-Auswahl; vorhandene getrennte Icons bleiben
beim Oeffnen und unveraenderten Speichern erhalten. Bei einer neuen Auswahl
werden vorhandene eindeutige `*_on`/`*_off`- oder `*-on`/`*-off`-Paare
automatisch verwendet. Ohne eindeutiges Paar gilt das gewaehlte Icon fuer
beide Zustaende: An hellorange, Aus grau, in Kachel und Pin. Die Anzeige
„Nur Symbol“ blendet den State auch im Pin aus; explizite Pin-Reading-Auswahlen
bleiben gespeichert und werden bei „Symbol + Beschriftung“ wieder wirksam.
Die Checkbox fuer die normale Kachel ist in allen Widgetdialogen vertikal mit
ihrem Text ausgerichtet. Browserregression:
`node --test --test-name-pattern='widget titles inherit|Pin reading choices|Pin badges preserve' t/35_schema5_scaling.test.js`;
`t/39_action_presentation.html` prueft Gallery-Paare, Farben und Pin-Projektion,
`t/106_pin_readings.html` die verborgene und wiederhergestellte Pin-Auswahl.
Safari- und Geraeteabnahme stehen aus.

## Grundriss- und Pin-Modus (geplant, Refs #243)

Der importierte Entwurf „Interaktiver Grundriss- & Pin-Modus für
Freeform-Seiten“ ist vollständig im [Epic #243](https://github.com/stapetz/fhem-cms/issues/243)
erhalten. Epic und erste Story sind in Arbeit; die weiteren Stories folgen:
[Seitenoption/Bildbezug #245](https://github.com/stapetz/fhem-cms/issues/245),
[Pin-Wrapper #246](https://github.com/stapetz/fhem-cms/issues/246),
[Reading-Auswahl #247](https://github.com/stapetz/fhem-cms/issues/247),
[Interaktion/Popup #248](https://github.com/stapetz/fhem-cms/issues/248) und
[Editor #249](https://github.com/stapetz/fhem-cms/issues/249).
Dies ist weiterhin das Zielbild des Epics, noch kein fertiger Pin-Modus.

**Erstes Grundlageninkrement (Refs #245):** Schema 6 akzeptiert die optionalen
Seitenfelder `renderAsPins` (echter Boolean) und `backgroundDim` (JSON-Zahl
`0..0.5`) ausschließlich auf Freeform-Seiten. Abwesende Felder werden beim
Lesen nicht ergänzt; der Wechsel zurück ins Raster entfernt beide. Entwurf,
Publish und Backups erhalten gesetzte Werte unverändert. Im Seitendialog
ist bereits die Abdunklung mit unmittelbarer echter Vorschau bedienbar,
auch bei geerbtem Bild individuell pro Seite. Sie legt einen passiven
CSS-Hintergrundverlauf vor das Bild, nicht über die Widgets; ohne Bild
wird keine dunkle Ersatzfläche erzeugt. Normale Seiten behalten ihre bisherige
Bildskalierung. Mit dem unten beschriebenen Wrapper ist inzwischen auch
der Pin-Schalter im Seitendialog verfügbar.

`pin-layout.js` bündelt die strikte Seitenvalidierung, die zentrierte
`contain`-Bildfläche und Projektionen zwischen Canvaspunkt und bildbezogenen
Prozentwerten. Nur explizit fehlende Bildmaße verwenden die Canvasfläche;
fehlerhafte Maße werden nicht still ersetzt. Diese Geometrie ist vorbereitet,
im ersten Inkrement noch nicht an die Bildlade-/Pin-Darstellung angeschlossen. Der vorhandene
`rect` bleibt in diesem Inkrement alleinige gespeicherte Widgetposition,
es werden keine zweiten Koordinaten oder automatischen Migrationen erzeugt.

**Pin-Wrapper (Refs #246):** `cms-pin-badge` stellt den gemeinsamen visuellen
Vertrag dar: Kreis ohne Werte, Pille mit einem Wert, Multi-Pille mit mehreren
Werten; neutrale, aktive, Alarm- und Stale-Zustände über gemeinsame Theme-Tokens.
Werte und Zustände werden als typisiertes Präsentationsobjekt übergeben, niemals
als HTML. `pin-presentation.js` erfasst alle 18 tatsächlichen Widgettypen.
Die Readingprojektion aus Geräten ist mit #247 angeschlossen (siehe unten).
Typen ohne feste Live-Readingquellen bleiben Pins ohne Werte. Keine vermeintlich
aktuellen Ersatzwerte oder geratenen Gerätezustände anzeigen.

Freeform kann den Wrapper ohne vorab erzeugte Vollwidgets darstellen.
Aktivierung mit Maus, Touch oder Tastatur öffnet erst dann das reguläre Widget
über die bestehende Factory und den gemeinsamen Modalpfad. Die geöffnete Karte
erhält denselben aktuellen Snapshot-/Stale-Stand; Schließen, Orientierungswechsel
und Seitenabbau entfernen sie vollständig. Die direkte 400ms-Interaktion
ist mit #248 angeschlossen (siehe unten). Vorschau aktiviert keine interaktive Karte.
Seit #249 zeigt auch der Editor kompakte Pins mit den gemeinsamen Werkzeugen;
Vorschau und Live zeigen dieselbe kompakte Darstellung.

`forceCard` ist ein optionaler echter Boolean ausschließlich auf Freeform-
Widgets. Ohne Feld bleiben Uhr, Text und LinkWidget (Navigation) normale Karten;
explizites `false` erlaubt auch dort einen Pin. Der gemeinsame Widgetdialog
bietet auf Pin-Seiten die Ausnahme für alle Typen. Die Sitzung erhält das Feld
auch dann, wenn ein älterer typspezifischer Dialog es nicht zurückliefert.
Beim Wechsel oder Verschieben ins Raster wird es entfernt; vorhandene Raster-
Vorlagen erhalten keine neuen Felder.

Die Bildladeanbindung ermittelt natürliche Maße und verwendet die vorbereitete
`contain`-Fläche, ohne den gemeinsamen Canvas zu verändern. Fehlende/defekte
Bilder melden sichtbar den Canvasbezug. Die gespeicherten `rect`-Mittelpunkte
bleiben zunächst autoritativ; Bild-Prozentwerte und Rand-Clamping werden nur
für die Darstellung berechnet, niemals beim Laden zurückgeschrieben.
Bestätigte Randregel: Pins dürfen bis an den Bildrand, normale Karten dürfen
beim Rückwechsel zur Einhaltung der Canvasgrenzen eingepasst werden. Dies
ersetzt am Rand die ursprüngliche Forderung nach identischen Mittelpunkten.
Seit #249 können explizite Prozentpositionen gespeichert werden (siehe unten).
Im mobilen Hochformat werden stets vollständige Karten gestapelt, auch wenn
die normale Freeform-Einstellung „Layout behalten“ lautet. Orientierungswechsel
ersetzen die Darstellung, statt beide Widgetinstanzen parallel zu halten.

**Seitendialog-Opt-in (Refs #245):** „Widgets als Pins darstellen“ wird nur im
Freeform-Modus angeboten und speichert über den vorhandenen Entwurfspfad.
Die echte Seitendialogvorschau aktualisiert Bildbezug und Darstellung sofort,
ohne eine Konfiguration zu schreiben. Abbrechen verwirft den Schalterzustand,
Speichern erhält alle normalen Kachelrechtecke unverändert. Ohne Änderung
bleibt das optionale Feld abwesend; ein explizites Ausschalten speichert `false`.
Rasterseiten zeigen den Schalter nicht und erhalten keine Pin-Felder.
Der Dialog benennt die vorläufige Kartenbearbeitung, die Tap-/Hold-Bedienung
und die gesperrten Geräteaktionen der Vorschau ausdrücklich.

**Reading-Auswahl und Livewerte (Refs #247):** `pin-readings.js` normalisiert
die tatsächlichen Datenmodelle, ohne ein universelles `readings`-Array
anzunehmen. Unterstützt sind Wert, Thermostat, Schalter, Status-Symbol,
Slider, Select, Tabelle, SolarFlow (altes gemeinsames Device und einzelne
Quellen) sowie Solar/Energie einschließlich Ertragskarten.
Das optionale Widgetobjekt `showOnPin` ordnet jedem konfigurierten Wert
einen echten Boolean zu: `reading` beim Einzelwert,
`readings.actual`/`readings.target` usw. bei benannten Quellen,
`rows.0` usw. bei Tabellen und `sections.0.day` usw. bei Ertragskarten.
Diese stabile Normalisierung erhält vorhandene String-/Quellenmodelle;
keine Änderung ihrer Typen und keine Lade-Migration. JS und Perl erlauben
ausschließlich vorhandene Quellen und echte Booleans. Das Feld ist auch
in Schema 5 gültig, damit Seitenwechsel ins Raster und Blueprints die
inaktive Auswahl erhalten; Schema 4 erhält keine neuen Felder.

Ohne explizite Auswahl zeigen Wert-Anzeigen ihr Reading, Thermostate
die Isttemperatur; übrige Quellen bleiben aus. Dies gilt ebenso für
unveränderten Bestand, ohne ihn beim Laden zurückzuschreiben. Die gemeinsame
Dialoganbindung `pin-reading-options.js` ergänzt auf Pin-Seiten die Checkbox
neben jeder festen Readingquelle und eine sofortige Formvorschau mit
Readingnamen, ausdrücklich ohne vorgetäuschte Livewerte. Die Geräte-Vorschau
verwendet aktuelle Snapshots. Dynamisch hinzugefügte/entfernte Tabellenzeilen
und Solar-Ertragskarten behalten ihre Auswahl am jeweiligen Control.
Speichern/Preview nutzen die vorhandene Sitzung; Abbrechen schreibt nichts.
Ohne Pin-Modus fehlen die Controls, gespeicherte Auswahl bleibt erhalten.

Die zentrale Projektion aktualisiert Inline-Pins und geöffnete echte Karten
aus derselben Snapshot-Map; keine unsichtbaren Vollwidgets, zusätzlichen
Abonnements oder Netzwerkabrufe. Datumsformat, benannte Einheiten, numerische
Thermostat-/Slider- und Solarformate folgen der normalen Karte. Fehlende Werte
werden als „–“ ohne Einheit gezeigt, Null bleibt sichtbar, Stale ist markiert.
Keine Einheit aus Readingnamen ableiten. Schalter nutzen nur ihren exakt
konfigurierten bestätigten On-Wert als aktiven Zustand; keine geratenen Alarme.
Freies HTML/Text, Uhr/Link, historische Diagramme, Wetter, Anruflisten und
automatisch aufgebaute Volvo-Karten haben keine feste einzelne
Live-Readingauswahl in diesem Vertrag und bleiben Pins ohne Werte bzw. normale
Karten nach `forceCard`. Ihre Inhalte sind weiter in der vollständigen Karte
verfügbar; keine beliebigen internen oder historischen Werte zu Livewerten
umdeuten.

**Pin-Editor (Refs #249):** `position: {centerX, centerY}` ist eine optionale,
streng validierte Freeform-Widgetposition mit JSON-Zahlen von 0 bis 100 und
höchstens zwei Nachkommastellen. Ohne Position bleibt der bisherige
`rect`-Mittelpunkt maßgeblich; Laden migriert nichts. Nach dem Verschieben
bleibt die bildbezogene Prozentposition maßgeblich für Pins. Die normale
Kartengröße bleibt im `rect` erhalten, ihr Mittelpunkt wird beim Speichern
passend versetzt und bei Bedarf in den Canvas eingepasst. Neue Widgets auf
Pin-Seiten starten bei 50/50, Duplikate leicht versetzt. Beim Wechsel ins Raster
wird die Pinposition entfernt. Widgetdialoge erhalten vorhandene Positionen.
`pin-editor.js` ergänzt ausschließlich Pins; der vorhandene Freeform-Editor
bleibt für Navigation und `forceCard`-Karten zuständig. Anklicken/Tastatur wählt
aus, gemeinsame 48px-Werkzeuge schweben außerhalb des Pins und bleiben am
sichtbaren Canvasrand erreichbar. Pointer-Drag zeigt X/Y mit zwei Dezimalstellen,
verrechnet den Canvasmaßstab und begrenzt auf die tatsächliche `contain`-Bildfläche.
Pfeile bewegen um 1, Shift+Pfeile um 10 Canvaspixel. Escape, Pointercancel,
Captureverlust und Fokusverlust verwerfen eine laufende Geste ohne Schreiben.
Speichern verwendet den vorhandenen tokengebundenen Entwurfspfad; keine
Live-Gerätebefehle und keine Konfigurationsmutation bei Auswahl/Rendern.
Seit #252 verwenden explizit konfigurierte Pin-Icons den validierten
`services.iconUrl`-Pfad als einfarbige Theme-Maske. #307 ergänzt automatische
Symbole nur für bekannte, validierte Reading-Semantik und bestätigte Werte,
darunter Kontakt, Batterie, Erreichbarkeit, Klima und Schalter. Unbekannte
Werte bleiben neutral; für nicht unterstützte Readings gibt es kein Ersatz-
oder geratenes Typsymbol. Konfigurierte An-/Aus-Icons und Status-Zuordnungen
folgen dem aktuellen Reading. Live, Editor und gemeinsame Dialogvorschau
verwenden denselben Präsentationspfad.
Einheiten bleiben explizite Widgetkonfiguration; `temperature` allein erzeugt
kein `°C`. Laden/Rendern migriert weder Icons noch Einheiten.
Regressionen: `t/109_pin_editor.test.js`, `t/110_pin_editor.html` im vorhandenen
Chrome-Läufer sowie `t/92_schema6_persistence.t`.

**Tap/Hold und Popup (Refs #248):** `PIN_BEHAVIOR` in `pin-behavior.js`
leitet die vollständige Registry aus den tatsächlichen `PIN_TYPES` ab:
binärer Schalter `toggle`, Taster `trigger`, alle übrigen Typen `open`.
Keine geratene Toggle-Funktion: Schalter senden nur den bereits konfigurierten
On-/Off-Befehl, abgeleitet vom exakt bestätigten aktuellen Reading. Bei
unbekanntem Zustand oder Stale wird nur die normale Karte geöffnet.
Taster senden ihren konfigurierten Befehl. Device/Befehl werden validiert;
gesendet wird ausschließlich über die vorhandenen `services.setCommand`
und `FhemClient.setCommand`, einschließlich FHEMWEB-Rechten, CSRF und Fehlern.
Während einer laufenden Anfrage keine zweite Pin-Sendung. Kein optimistischer
Gerätezustand: erst echte Snapshotupdates ändern die Pin-Statusdarstellung.
Fehler öffnen die normale Karte mit sichtbarer Fehlermeldung. Nach Abbau oder
Darstellungswechsel dürfen verspätete Antworten kein Popup erneut öffnen.

`bindPinGesture` aus `pin-gesture.js` bündelt Pointer Events und die einzige
Zeitgrenze: Tap `<400 ms`, Hold `>=400 ms`, auch bei verzögertem Timer.
Bewegung `>6` sichtbare CSS-Pixel (inklusive Loslassposition), `pointercancel`,
Captureverlust, Fokusverlust, Escape und Disconnect brechen ab und räumen
Timer/Capture auf. Nach Hold oder Abbruch wird kein kompatibler Klick
zusätzlich ausgeführt. Scrollen bleibt möglich; kein pauschales `touch-action:
none`. Native/assistive Klicks per Tastatur öffnen immer die normale Karte;
ihre bestehenden Bedienelemente sind die zeitunabhängige Alternative zum Hold.
Der Pin benennt diese Bedienung zugänglich. Editor/Vorschau senden keine
Pin-Befehle und Vorschau öffnet weiterhin keine interaktive Karte.

Der Popupkopf verwendet denselben Header-/48px-X-Stilvertrag wie Seitenpopups:
nur „×“ oben rechts, `aria-label`/Tooltip „Popup schließen“, kein sichtbarer
Schließen-Text. Escape bleibt erhalten. Hintergrundschließen erfordert,
dass bereits das Drücken auf dem Dialoghintergrund begann. Ein auf dem Pin
begonnener Touch-Hold darf beim Loslassen nicht das neue Popup schließen.
Diese reale Touch-Ereignisfolge ist als Browserregression enthalten.

- **Umfang:** Kein neuer Floorplan-Seitentyp. Freeform-Seiten erhalten optional
  `renderAsPins` (Boolean, Standard `false`) und `backgroundDim` (`0` bis `0.5`,
  Regler 0–50 %). Ein zentraler `cms-pin-badge` stellt bestehende Widgets kompakt
  dar; das reguläre Widget wird erst beim Öffnen im vorhandenen Popup erzeugt.
  Keine doppelte Fachlogik und keine neue Laufzeitabhängigkeit.
- **Positionen:** Bildbezogene Mittelpunkte `centerX`/`centerY` in Prozent,
  auf zwei Nachkommastellen gerundet und auf `[0,100]` begrenzt. Umschalten
  zwischen Kachel und Pin erhält im Bildinneren Mittelpunkt und reguläre
  Kachelgröße; am Rand dürfen normale Karten ins Canvas eingepasst werden.
  Bildbezugsfläche proportional aus natürlichen Bildmaßen, zentriert und
  unverzerrt (`contain`); dieselbe Verankerung auf Desktop, Tablet und Phone.
- **Werte und Ausnahmen:** Optionales boolesches `showOnPin` pro Reading/Value;
  dessen Checkbox „Auf Pin anzeigen“ erscheint nur auf Pin-Seiten. Bei neuen
  Thermostaten Isttemperatur an, Solltemperatur aus; bei Wert/Klima erstes
  Reading an, weitere aus; bei Schalter/Taster/Status-Symbol alle aus.
  Null/ein/mehrere ausgewählte Werte ergeben Kreis/Pille/Multi-Pille.
  `forceCard` behält eine normale Kachel; Uhr, Navigation und Text haben dies
  standardmäßig aktiv. „Nicht als Pin darstellen (normale Kachel behalten)“
  steht im jeweiligen Konfigurationsdialog.
- **Interaktion:** Zentrale `PIN_BEHAVIOR`-Registry. Binäre Schalter/Taster
  schalten bei kurzem Tippen `<400 ms` über ihren vorhandenen konfigurierten
  Befehl; ab `400 ms` öffnet das reguläre Widget. Komplexe Widgets und Sensoren
  öffnen es schon beim Tippen. Einheitliche Pointer Events; Bewegung `>6 px`
  bricht Long-Press ab. Nach ausgelöstem Hold niemals zusätzlich schalten.
  `pointercancel`, Captureverlust, Seitenwechsel und Disconnect räumen Timer
  auf. Tastatur-/Screenreader-Alternative anbieten. Editor und Vorschau senden
  keine Gerätebefehle; Berechtigungen, CSRF, Bestätigungen und Fehlerpfade
  bleiben erhalten. Popup-Schließen trennt Widget, Live-Abos, Timer und Karten.
- **Editor:** Neue Pins in Seitenmitte oder explizit per Klick platzieren.
  Live-Drag ohne Browser-Ghost, Tooltip `X: 42.5% | Y: 61.0%`; Drag-Deltas
  berücksichtigen Canvas-Skalierung und Bildbezug. Auswahl zeigt eine Toolbar
  oberhalb des Pins, ohne ihn zu verdecken: Bearbeiten, Seite wechseln,
  Löschen. Klick/Tap und Tastatur sind Pflicht, Hover höchstens ergänzend.
  Escape und Abbruch verwerfen die laufende Geste; bestehende Entwurfs-,
  Undo- und Publish-Pfade verwenden.

**Bestätigte Darstellungsentscheidungen:** Im Pin-Modus wird das Bild proportional
im vorhandenen gemeinsamen Canvas eingepasst, ohne dessen Größe automatisch
zu ändern. Freie Ränder gehören nicht zu den Bildkoordinaten. Ein fehlendes
oder defektes Bild verwendet den Canvasbezug mit sichtbarem Hinweis. Im mobilen
Hochformat werden normale vollständige Widgetkarten als Liste dargestellt,
nicht die Grundriss-Pins. Die einzige Zeitgrenze ist 400 ms: darunter Tap,
ab dann Hold; Bewegung über 6px bricht ab.

**Bei der weiteren Implementierung beachten:** Der Anhang nimmt Schema 5,
`backgroundImage`, ein einheitliches `readings`-Array und beispielhafte
Theme-/Widgetnamen an. Im Bestand verwendet Freeform Schema 6, `background`
mit Asset-Auflösung, `rect` und unterschiedliche Readingmodelle. Den
Koordinaten-/Speichervertrag zwischen Prozent-Mittelpunkten, Pixelrechtecken,
Bildfläche und gemeinsamem Canvas einschließlich fehlender Bilder zuerst
festlegen; keine parallelen widersprüchlichen Positionen speichern und keine
stille Migration beim Laden. Alle neuen Felder optional und server-/clientseitig
typ- und grenzgeprüft, einschließlich Entwurf, Publish, Import/Export, Backup
und bestehender Blueprints. Die Registry muss tatsächliche Typen einschließlich
Select, Link, Anrufliste, Solar/Energie, Volvo und Wetter abdecken.
Die Zeitlücke des ursprünglichen Entwurfs ist durch die bestätigte
400ms-Grenze geschlossen. CSS-Beispiele sind Muster, keine Freigabe harter Farben.
Die bestehende Mindestzielgröße von **48×48 sichtbaren CSS-Pixeln** hat Vorrang
vor den 44px des Anhangs.

Reihenfolge: #245 legt den Daten-/Bildvertrag fest; #246 und #247 werden
aufeinander abgestimmt; darauf folgen #248 und #249. Abnahme umfasst alle
Widgettypen, Themes, Skalierungen, Bildränder, Zustände, Maus/Touch/Tastatur,
Liveupdates und Popup-Lifecycle sowie unveränderte Schema-5-Rasterdaten.
Chromium-Mocks ersetzen keine Safari-/WebKit- oder echte Touch-Geräteprüfung.
Gestaltungsdetails stehen im [Pin-Stylevertrag](./entwicklerdoku_und_styleguides.md#grundriss--und-pin-modus-geplant-refs-243).

## Freeform-Seiten (Schema 6, geplant)

Freies HTML erlaubt `animate` fuer passive SVG-Geometrie-, Farb- und
Opazitaetsanimationen mit Zeitangaben, Wiederholung und Interpolation.
Zielattribute wie `href`, `style` und Ereignisse sind nicht freigegeben (Refs #236).
Fuer SVG-Geometrieanimationen empfiehlt sich `attributeType="XML"`, damit
der Browser sie nicht als CSS-Geometrieeigenschaft behandelt.

Vollstaendige HTML-Blockkommentare innerhalb von CSS werden wie serverseitig
auch clientseitig akzeptiert und vor der CSS-Auswertung entfernt (Refs #241).
Der gespeicherte HTML-Quelltext bleibt unveraendert. Freehtml-Diagnosen zeigen
Zeile/Spalte und einen begrenzten, als Text gerenderten Codeausschnitt mit
markierter Problemstelle. Offsets muessen sich auf den Originalquelltext
beziehen, nicht auf DOM-Serialisierung oder kommentarbereinigtes CSS.

Die Modulversion in FHEM ist kein Nachweis fuer den Browserstand (Refs #242).
Generierte CMS-Startseiten revalidieren ihr eigenes HTML mit `cache: no-store`
vor dem Laden des Modulgraphen. Bei geaendertem Assettoken wird mit neuer URL
geladen; Seitenhash und Bearbeitungsmodus bleiben erhalten. FHEMWEB-Startlinks
tragen ebenfalls das Assettoken. Die Importmap versieht Einstieg und alle
transitiven Komponenten mit demselben inhaltsabhaengigen Token.
Der HTML-Dialog zeigt mit "Geladene Codepruefung" seine eigene Browserversion.
`t/101_frontend_cache.test.js` prueft ein warm gecachtes Lesezeichen vor/nach
Assetaenderung in echtem Chrome, einschliesslich transitiver Imports.

Freies HTML unterstützt numerische Readings in SVG-Geometrie, lokale SVG-`use`-Ziele
innerhalb desselben SVG sowie Clip-Pfade und Masken. CSS erlaubt zusätzlich
Motion-Path-Eigenschaften. Eigene und importierte Styles bleiben aus
Kompatibilitätsgründen im gleichen Shadow-DOM wie der Widget-Rahmen und können
diesen beeinflussen. `t/79_freehtml_policy.test.js` und `t/78_freehtml.html`
prüfen Policy, Live-Updates und die Ablehnung externer SVG-Referenzen.

Widgetdialoge übernehmen die ursprüngliche Freeform-Geometrie und ein vorhandenes
Raster aus der Bearbeitungssitzung, auch wenn der Dialog nur Widget-Inhalte
zurückgibt. `t/21_schema5_widget_session.test.js` und `t/78_freehtml.html`
prüfen Anlegen und Bearbeiten; die HTML-Policy-Fixture prüft SVG-Rechteckmaße
in Browser und Perl einschließlich ungültiger Werte.

Smartphone-Rasterquerformat (dev, Refs #254): Rasterseiten mit gemeinsamem
Canvas wechseln auf Phones bei kurzer Queransicht in denselben unskalierten,
inhaltshohen Rasterfluss wie die mobile Vorschau. Die Navigation erscheint
dabei als unskaliertes Burger-Menue. Die Regel betrifft Smartphone-Vorschau
und grobe Zeiger bei hoechstens 1100x500 CSS-Pixeln, nicht Freeform-Seiten,
Editor oder groessere Tabletansichten. Gespeicherte Positionen bleiben erhalten.
`node --test --test-name-pattern='phone landscape shared grid' t/35_schema5_scaling.test.js`
prueft den echten Rasterrenderer mit Solarkacheln bei wiederholter Rotation,
Touch und Vorschau sowie die Rueckkehr zum Tablet-/Desktopcanvas. Erwartet:
keine Ueberlappung, kein interner Kachelueberlauf und unveraenderte Daten.
Die Safari-/iPhone-Abnahme (Refs #255) wurde am 01.12.2026 abgeschlossen; laut
Abnahme bestehen keine offenen Fehler. Für die generische Safari-Meldung wurde
keine konkrete Codeursache oder ein zugehöriger Fix-Commit festgestellt.

Abnahmenachtrag (Refs #216): Die Seitennavigation gehört im Freeform-Modus
zum Canvas. Im mobilen Hochformat erscheint das unskalierte Burger-Menü.
Im Querformat bleiben die Links im Canvas, sofern sie ohne Umbruch passen
und nach Skalierung mindestens 24 CSS-Pixel groß und mit mindestens 12
CSS-Pixel Schrift lesbar sind. Andernfalls erscheint das unskalierte Menü.
Die automatische Skalierung füllt am Desktop die verfügbare Breite;
im mobilen Querformat gilt das unabhängig von der Desktop-Skalierung.
Der gemeinsame Rahmen reicht dort bis zu den sicheren Displayrändern; das
Seitenbild füllt auch Platz unter dem Canvas. Im Hochformat wird es in Raster
und Freeform mittig und proportional auf die Fläche zugeschnitten, ohne
Wiederholung. Freeform-Stapel lesen vertikal überlappende Reihen von
links nach rechts, ohne die Pixelpositionen zu ändern.
Layouts oberhalb der Fensterhöhe scrollen vertikal. Bis 1100 CSS-Pixel Fensterbreite
greift auch ohne Geräte-Vorschau das Mobilverhalten. Beim Wechsel vom Raster
zu Freeform bleibt keine GridStack-Höhe zurück. In beiden Modi sitzen
Widget-Aktionen und Verschiebegriff am Widget; GridStack übernimmt im Raster
die acht Größenanfasser. Pixel-Eigenschaften werden am Widget geöffnet.
Menü und Dialog zeigen den Namen der aktuellen Seite. Browserregression:
`t/93_freeform.html` prüft wiederholte Raster-/Freeform-Wechsel mit einem hohen
Raster, die Navigationsposition und acht tatsächliche GridStack-Griffe.

`settings.pageCanvas` speichert Maße, Skalierung, Fangraster und Mobilverhalten
für Raster und Freeform. Nur die Startseite bietet diese Eingaben an.
`settings.pageNavigationRect` speichert das gemeinsame Navigationsrechteck;
ohne Rechteck dient das Navigationsraster als Ausgangspunkt. Bestehende
Freeform-Konfigurationen nutzen zunächst die Maße und Navigation der Startseite;
reine Alt-Raster-Konfigurationen behalten ohne Größenwahl ihre automatische
Browserbreite. Änderungen am Canvas skalieren Pixelrechtecke proportional,
ohne Rasterpositionen umzuschreiben. Überlange Rasterinhalte scrollen im
gemeinsamen Rahmen, ohne die Navigation mitzubewegen. Die frühere Option
`sharedFreeformSize` bleibt lesbar, ist aber nicht mehr im Editor verfügbar.

Implementierung auf `dev` (Phase 1): Der Editor aktiviert Freeform pro Seite
unter „Seiteneinstellungen“. `layoutformat` meldet die Unterstützung; der
Browser verwendet dann `version6state` und `version6draft`, welche auch
Schema 5 bedienen. Alte `version5`-Befehle bleiben unverändert. Die globale
Administration bietet je CMS JSON-Import als Entwurf und Export des aktuellen
Entwurfs bzw. Live-Stands, jeweils ohne Mediendateien. Der Editor bietet keine
Widget-Vorlagen an; vorhandene Widgets lassen sich direkt duplizieren.
Bestehende Vorlagendaten werden nicht gelöscht. Prüfungen: `prove -l t/91_schema6_validation.t
t/92_schema6_persistence.t` und `node --test t/93_freeform.test.js`.

Freeform ist eine optionale Seitenalternative für Grundrisse und Wandtablets,
kein Ersatz für GridStack. Bestehende Entwürfe und Live-Seiten in Schema 5
bleiben les- und bearbeitbar; ohne `layoutMode` gilt `grid`. Lesen und Vorschau
schreiben keine Konfiguration um. Grid- und Freeform-Seiten können in Schema 6
nebeneinander bestehen. Der Wechsel betrifft nur die gewählte Entwurfsseite;
live wird er erst über den bestehenden Veröffentlichungsablauf wirksam.

- **Datenvertrag:** Seite `layoutMode: "grid" | "freeform"`; Freeform zusätzlich
  `canvas` mit ganzzahliger Breite/Höhe (`200–7680` CSS-Pixel), `scaling`
  (`fit`/`width`/`none`, Standard `fit`), `snapGrid` (`1`/`5`/`10`/`20`, Standard `5`)
  und `mobileBehavior` (`stack`/`scale`, Standard `stack`). Widget-Geometrie in
  `rect: {x,y,w,h,z}` (Ganzzahlen, Mindestgröße `10×10`, `z` optional mit
  Standard `1`); `hideOnMobile` ist ein optionaler JSON-Boolean mit Standard
  `false`. Layoutdaten sind von Widget-Konfiguration und -IDs getrennt.
  Rechtecke liegen vollständig im Canvas (`x,y ≥ 0`, `x+w ≤ width`,
  `y+h ≤ height`); Überlappungen zwischen Widgets sind erlaubt. `z` liegt
  zwischen `0` und `9999`. Bestehende Rasterpositionen bleiben in `grid`
  erhalten; für neu in Freeform angelegte Widgets ist `grid` optional.
- **Speicherpfade:** Typen, erlaubte Schlüssel, Wertebereiche und tatsächliche
  Schema-Grenzen in `01_FHEMCMS.pm` und clientseitig konsistent prüfen.
  Bestehende Autorisierung, CSRF, HTML-Sanitizing und Asset-Prüfungen beibehalten;
  vorhandenes Seitenfeld `background` (`media/...`) samt Asset-Auflösung
  wiederverwenden, nicht `backgroundImage` aus dem Beispiel einführen.
  Beim Lesen, Entwurfsspeichern, Publish, Import/Export und Wiederherstellen
  dürfen keine Konfiguration oder Medienreferenzen verloren gehen. Auch
  Blueprint-Pfade auf das richtige Schema und den Erhalt der Daten prüfen.
  Der erste gespeicherte Entwurf mit Freeform wechselt zu Schema 6;
  die Live-Konfiguration erst bei Veröffentlichung. Reine Schema-5-Rasterentwürfe
  bleiben Schema 5. Alte Schreiber dürfen Schema 6 nicht überschreiben.
  Ungültige Eingaben mit verständlicher Fehlermeldung abweisen, ohne einen
  gültigen Stand zu ändern.
- **Moduswechsel:** Grid-Rechtecke aus einer stabilen, nicht gestapelten
  Rasteransicht relativ zur Layoutfläche ableiten, inklusive Scroll-, Zoom- und
  Größenbezug; fehlende Messwerte deterministisch behandeln. „Größe aus
  Hintergrundbild übernehmen“ liest die natürlichen Bildmaße des vorhandenen
  Assets; fehlende/ungültige Bilder und Maße verändern den Entwurf nicht.
  Rückwechsel nur nach Warnung und Bestätigung. Gemerkte Rasterpositionen
  zuerst wiederherstellen, sofern sie im aktuellen Raster gültig und frei
  sind; neue bzw. nicht mehr passend platzierbare Widgets auf freie Plätze setzen.
- **Integration und Abnahme:** Bestehenden Renderer, Widget-Lifecycle,
  Assetmanager, Entwurfsablauf und tatsächliche iframe-Gerätevorschau
  wiederverwenden. Vorlagen-APIs sind keine vorhandenen Schnittstellen.
  Listener, Observer und ausstehende Gesten bei Modus-/Seitenwechsel abbauen.
  Regressionen: unverändertes Schema 5, gültige/ungültige Schema-6-Daten,
  Speichern/Publish/Backup-Roundtrip, Grid↔Freeform, Chrome und Safari/WebKit
  in Live-Ansicht und Vorschau, Tastatur/Touch sowie FHEM-Geräteabnahme.
  `mobileRect` und `mobileBehavior: "custom"` gehören nur zur optionalen Phase 2.
- **Rücksprung:** Code-Ausgangsstand auf GitHub:
  [`v1.19.6-dev-before-freeform`](https://github.com/stapetz/fhem-cms/tree/v1.19.6-dev-before-freeform)
  (`85be974`). Der Tag sichert keinen Datenbestand. Der interne Upgrade-Pfad
  sichert zuerst Live-Konfiguration, den vorhandenen Entwurf, den Medienkatalog
  und die unveränderlichen Medien in `freeform-rollback-*` im nicht öffentlichen
  CMS-Datenverzeichnis. Beim Rücksprung zum alten Code nötigenfalls auch die
  Schema-5-Daten wiederherstellen und den Ablauf auf einer Testinstanz
  verifizieren. Zusätzlich ein separates Backup außerhalb des CMS-Datenpfads
  vorhalten; die interne Sicherung schützt nicht vor Geräte-Purge oder
  Dateisystemverlust.

Gestaltung und Interaktion regelt der
[Freeform-Styleguide](./entwicklerdoku_und_styleguides.md#freeform-seitenlayout).
Akzeptanzkriterien und Abhängigkeiten stehen im
[Freeform-Epic](https://github.com/stapetz/fhem-cms/issues/212) und seinen Sub-Issues.

## Escape und verschachtelte Dialoge (dev, 1.13.1-dev, Refs #208)

Korrektur 1.19.5-dev (Refs #210): Die Kopfmenue-Vorschau zeigt nie
cms-grid-guides, auch nicht beim Umschalten der Rasterpraeferenz waehrend
der Vorschau. Die lokale Praeferenz bleibt erhalten und wird bei Rueckkehr
zur Bearbeitung wieder angewendet. Widget-Bearbeitungsraster unveraendert.
Regression: t/19_schema5_editor.test.js betaetigt die echten Menuehandler
und prueft Vorschau, Toggle, Praeferenzerhalt und Rueckkehr zur Bearbeitung.

Der Editor faengt Escape nicht mehr global im Capture-Handler ab.
Native modale Widgetdialoge erhalten dadurch ihr regulaeres `cancel`-Ereignis.
Menues und Vorschau behandeln bereits konsumierte Ereignisse nicht erneut;
bei verschachtelten Pickern schliesst nur die oberste Ebene.
Abbrechen, Fokus-Rueckgabe und vorhandener Dirty-/Busy-Schutz bleiben erhalten.
Audit: Widgetdialoge, Device-/Icon-/Platzhalter-Picker, Assetmanager, Bildeditor,
Editor-Panels, Seitenmodal, Admin und Legacy. Die responsive Navigation ist
kein Dialog und behaelt ihr eigenes Verhalten.

Regressionen: `node --test t/19_schema5_editor.test.js` und optional
`python scripts/check_dialog_escape.py` (Playwright mit Chrome und WebKit).
Fixture 87 prueft echte Escape-Tastendruecke fuer alle 17 Widgettypen,
verschachtelte Picker, Fokus, Dirty-/Busy-Schutz und iframe-Vorschau.
Asset-/Admin-/Legacy-Dialoge wurden im Code auditiert, nicht einzeln im Browser.

## Unbekannter Hausverbrauch und SolarFlow-Bildausschnitt (dev, 1.12.1-dev, Refs #206)

Nachbesserung 1.12.2-dev: Ohne Hausverbrauchsreading bleibt auch der
Hinweisbereich leer; kein Text "Kein Reading zugeordnet". Fixture 85 prueft
die leere Anzeige fuer fehlende und alte Berechnungseinstellungen.

Beide Solarwidgets verwenden ausschliesslich zugeordnete Messwerte fuer den
Hausverbrauch. Ohne Reading bleibt der Wert `null` und seine Wertanzeige
ausgeblendet; bei zugeordnetem, aber fehlendem/ungueltigem Messwert bleibt
die Unbekannt-Markierung. Ein echter Messwert 0 bleibt sichtbar.
Die bisherige Hausverbrauchsberechnung ist entfernt, auch bei gespeicherten
Konfigurationen mit `deriveHome: true` oder ohne Flag. Das veraltete Feld
bleibt fuer bestehende Konfigurationen server-/clientseitig lesbar; Dialoge
bieten keine Berechnung mehr an und speichern `deriveHome: false`.
Keine automatische Aenderung gespeicherter Seiten. Vorhandene explizite
Hausverbrauchsreadings und Einheitenumrechnungen bleiben erhalten.
Unbekannte Leistungsbilanzen erzeugen keine animierten Ersatz-Stromfluesse.

SolarFlow berechnet den SVG-Bildausschnitt aus sichtbaren Stationsringen
und Verbindungsgeometrien mit 8 SVG-Einheiten Sicherheitsabstand.
Die Grafik bleibt proportional; bei reinen PV-/Hausstationen entfaellt die
leere untere Haelfte des bisherigen festen 400x375-Bildausschnitts.
Keine Aenderung der gespeicherten Kachelmasse oder der Pfadgeometrien.
Gleiche Topologie behaelt SVG-Knoten und Animationen bei Liveupdates.

Regressionen: beide Modelle mit alten/neuen Device-Zuordnungen und
`deriveHome` fehlt/false/true, unbekannter/echter Null-Hausverbrauch,
Fixtures 45/82/85 und alle 16 mobilen Widgettypen in Fixture 86.
Der 405x357px-Abnahmefall mit zwei Stationen nutzt mindestens 90 Prozent
der verfuegbaren Diagrammhoehe, ohne Stations-/Titelueberlauf.
Chrome-Runner und `python scripts/check_webkit_widgets.py` pruefen auch
das Oeffnen/Speichern ohne Berechnungsoption.

## VolvoConnect-Nachtrag (dev, 1.16.0-dev, Refs #209)

Korrektur 1.51.1-dev: Die Kartenanordnung übernimmt die tatsächliche
GridStack-Zeilenhöhe der Seite. Ohne GridStack bleibt die bisherige
Breitenberechnung erhalten. `node --test --test-name-pattern='VolvoConnect popup reorders'
t/35_schema5_scaling.test.js` prüft alle Rastervarianten und zusätzlich eine
abweichende GridStack-Zeilenhöhe. Beim erneuten Öffnen bleiben die gespeicherten
Koordinaten unverändert; die sichtbare Platzierung wird bei anderer Rasterbreite
entsprechend skaliert und kollisionsfrei angeordnet. Die Browserprüfung deckt
beide Breiten sowie Maus- und Touch-Drag ab.

Korrektur 1.19.4-dev: In der eingebetteten Vollansicht stehen Fahrzeugname,
Verbindungsstatus und Aktionssymbol in einer gemeinsamen Identity-Kopfzeile.
Die separate Launcherzeile und der doppelte API-Badge entfallen. Kompaktkachel
und echte Detail-/Bearbeitungspopups bleiben unveraendert. Launcher-Delegation
erfolgt am Widgetartikel; Fokus-Rueckgabe und Anordnung bearbeiten bleiben erhalten.
Fixture 88 prueft Symbolmittelpunkte bei 343/768/1100px sowie fehlende
zusaetzliche Kopfzeile und doppelten Status. Chrome und WebKit pruefen
Aktionen, Inline-Anordnung, Abbrechen und Rueckfokus weiterhin real.

Korrektur 1.19.3-dev: Auch die normale Kartenansicht verwendet die freie
Float-Platzierung mit placeVolvoCards statt starrer CSS-Grid-Zeilen.
Absolute Rasterboxen und derselbe 8px-Innenrahmen entsprechen den sichtbaren
Karten im GridStack-Bearbeitungsmodus; kurze Karten blockieren keine ganze Zeile.
Gespeicherte x/y/w/h bleiben pixelgleich, einschliesslich freier Luecken.
Die normale Ansicht deaktiviert nachlaufende GridStack-CSS-Transitions,
damit Safari beim Moduswechsel sofort die gespeicherte Geometrie verwendet.
Ohne gespeicherte Masse werden sichtbare Inhalte gemessen und im geerbten
Raster angeordnet, ohne die Konfiguration zu aendern. ResizeObserver reagiert
nur auf Breitenwechsel; unter 601px bleibt die volle einspaltige Inhaltsansicht.
Die Layoutphase erfolgt nach DOM-Abgleich, aber vor Initialisierung/Update der
Standortkarte, damit Leaflet keine transienten Zwischenmasse uebernimmt.
Regression: Fixture 89 prueft echte DOM-Rechtecke gegen GridStack-Geometrie,
Float-Fuellung ohne gespeicherte Masse und Ueberlappungsfreiheit; Fixture 88
prueft responsive Breitenwechsel, Karteninstanz, Pan und Zoom bei Liveupdates.

Korrektur 1.19.2-dev: Kartenbewegung verwendet nun dieselbe gebuendelte
GridStack-Klasse wie die Hauptwidgets, uebergeben vom Rasteradapter als
Widgetdienst (Float-Engine, margin:0, echter
Kartenhelper/Platzhalter, Kollisionen und internes Autoscrolling).
Die eigene Pointer-Treffer-/Einfuegeheuristik und das schwebende Textlabel
sind entfernt. Optionales cardPositions:{kartenkey:{x,y}} speichert exakte
nullbasierte Rasterpositionen zusammen mit cardGrid und cardSizes.
Client und Backend validieren bekannte Keys, Integergrenzen, Abmessungen und
Ueberlappungsfreiheit, auch bei Blueprints. Alte Konfigurationen bleiben
unveraendert lesbar. Rasterwechsel rechnen Positionen nur im Entwurf um.
Mobile Karten bleiben einspaltig mit voller Inhaltshoehe; eine mobile
Verschiebung aendert die Reihenfolge, nicht die gemerkten Desktopmasse.
Escape/Touchcancel beendet die native Geste vor dem Neuaufbau und restauriert
alle verdraengten Positionen. Resize-Abbruch restauriert auch die Reihenfolge.
Stabile card-frame-Wrapper in Ansicht und Bearbeitung erhalten Karteninstanz
und Zoom. Speichern bleibt ein tokengepruefter Entwurfsaufruf ohne Remount.
Der reproduzierbare Build patcht zwei GridStack-14.1-Shadow-Touch-Probleme:
dd-touch verwendet beim verzoegerten mousedown den registrierten Griff statt
des inzwischen retargeteten Touch.target; simulierte MouseEvents verwenden
relatedTarget:null, damit Mousemove die Shadowgrenze zum document passiert.
Der Build bricht ab, wenn die erwartete Originalstelle nicht eindeutig ist;
bei Dependency-Updates diese Patches explizit pruefen. Keine node_modules-Edits.
Regressionen: Fixtures 88/89 mit realem Maus-/Touchdrag, Langdruck,
Fullwidth-Rueckkehr, freien x/y-Luecken, Escape/Touchcancel, Resize-Abbruch,
Apply/Wiederoeffnen, Konfigurationsdialog und Readonly-Remount.
Chrome prueft auch das unveraenderte Hauptwidget-Raster; WebKit alle
Popup-/Inlinevarianten mit 12/96/192 Spalten.

Korrektur 1.19.1-dev: Bei showDetails:false verwendet der Anordnungsdialog
die vor dem Oeffnen gemessene Inline-Inhaltsbreite statt des 1100px-Limits.
Dialograhmen, Padding und die echte vertikale Scrollbar werden ausgeglichen.
Die Inline-Karten bleiben unveraendert im Hintergrund und werden verborgen;
Abbrechen/Schliessen rendert wieder die gespeicherte Inline-Ansicht.
Das Kartenraster erbt settings.gridColumns (12/24/48/96/192) und die reale
quadratische Zeilenhoehe des Seitenrasters vom Schema5-Widgetdienst.
Optionales cardGrid:{columns,rowHeight} dokumentiert die Einheiten der
gespeicherten ganzzahligen cardSizes (w 1..columns, h 1..1000).
Ohne Metadaten gelten unveraendert die alten 12 Spalten/32px; erst im
Bearbeitungsentwurf erfolgt die Umrechnung von Breitenanteil und Pixelhoehe.
Auch ein spaeterer Rasterwechsel behaelt Breitenanteil und physische Hoehe
bis auf eine neue Rastereinheit bei; kein automatisches Speichern/Migrieren.
Feine Raster brauchen 0px Trackgap und 8px Kartenrand statt 16px Trackgap,
sonst passen z.B. 192 Rasterspalten nicht in den Viewport.
placeVolvoCards setzt Startpositionen plus unveraenderte Spannen explizit,
ohne CSS-dense-Rueckfuellung vor vorherigen Karten. Automatisches Anordnen
sortiert erst sichtbar/ausgeblendet, dann nach Groesse; die ausgeblendete
Endgruppe beginnt unter der Unterkante aller sichtbaren Karten.
So bleiben vollbreite Karten nach dem Zurueckziehen auch optisch am Anfang.
Pointertreffer in Rasterluecken verwenden die naechste Karte; eine obere
Einfuegezone bei scrollTop=0 erlaubt das Einfuegen vor der ersten Karte,
auch wenn die gezogene vollbreite Karte den normalen Treffer ueberdeckt.
Liveupdates, Escape/Touchcancel, Drafttoken- und Fehlerverhalten unveraendert.
Regressionen: reale Fullwidth-Draggesten in Chrome (Maus/Touch) und WebKit,
96-Spalten-Inlinebreite, 192-Spalten-Popup, alle fuenf Rasterschemata und
Blueprints, Altkonfiguration/Einheitenwechsel, visuelles Ende ausgeblendeter
Karten und Erhalt der Rastermetadaten im Konfigurationsdialog.
Diese Korrektur ersetzt das eigene grobe Popupraster aus 1.19.0-dev.

Erweiterung 1.19.0-dev: Popup-Kacheln erhalten denselben 18px-Eckwinkel wie
Hauptwidgets innerhalb einer unsichtbaren 48px Touchflaeche. Maus/Pointer,
Touch und Pfeiltasten aendern Breite/Hoehe; Escape bzw. pointercancel verwirft
zuerst die laufende Geste, danach die Anordnung. Liveupdates remounten keine
aktive Resizegeste. Anordnung und Groessen werden gemeinsam nur als Entwurf
gespeichert, Abbrechen verwirft beides. Haupt-Konfigurationsdialog und
Blueprints erhalten cardSizes ebenfalls.
cardSizes ist eine optionale Map aus den 15 Kartenkeys auf exakt {w,h}.
Breite: Integer 3..12 in einem eigenen 12-Spalten-Popupraster;
Hoehe: Integer 6..64 in 32px-Schritten einschliesslich Abstand
(CSS grid-auto-rows 16px, gap 16px; Kartenhoehe h*32-16).
Begrenzte Desktopkacheln scrollen intern, damit alle Werte erreichbar bleiben.
Unter 601px Containerbreite zeigt das Popup nach ausdruecklicher Freigabe
alle Karten einspaltig mit vollstaendigem Inhalt ohne feste Kartenhoehe.
Die gespeicherten Desktopmasse bleiben dabei erhalten; mobile Resizegesten
aendern die fuer groessere Displays gemerkten Masse.
Ohne cardSizes bleibt das bisherige responsive Inhaltsraster unveraendert.
Automatisch anordnen behaelt Masse/Sichtbarkeit bei, sortiert stabil nach
absteigender Hoehe/Breite und fuellt Rasterluecken per CSS dense placement.
Die globale lokale Ansichtspraeferenz Raster anzeigen wird durch Editor,
Schema5View und Widgetdienste bis in den offenen Anordnungsmodus gereicht;
keine Rasterlinien in der normalen Popupansicht und keine extra Persistenz.
Technische Endpoint-Zeilen mit key code werden auf ausdruecklichen Wunsch
vor der Darstellung entfernt; Modulreadings und Loginstatus bleiben unberuehrt.
Geprueft: state_code = AUTHORIZATION_ERROR bei gleichzeitig authenticated.
Regressionen: 88 Modell/Perl, 88/89 Browser, echte Pointer-/Touch-/Escape-
Resizegesten in Chrome und Pointer in WebKit, Speicherung mit stale token.

Korrektur 1.18.2-dev: Auch der Verbindungsstatus state ist fix sichtbar.
Kein Auge im Popup; readingVisible ignoriert alte Ausblendungen in Popup
und Hauptwidget, toggleReading kann state nicht ausblenden.
Fehlendes Statusreading bleibt ohne erfundene Statusanzeige.
Fixture 88/89 sichern Alt-Konfiguration, feste Anzeige und fehlendes Auge ab.
Dies ersetzt die separate Schaltbarkeit des API-Status aus 1.18.1-dev.

Korrektur 1.18.1-dev: Reading-Augen stehen am Anfang von dt vor Icon/Label.
Editierbare Zeilen verwenden ein festes Zweispaltenraster, damit wechselnde
Wertlaengen keine versetzten Augen erzeugen. Kartenwerkzeuge rechtsbuendig.
Alle Readings der normalisierten Energiegruppe state sind fix sichtbar:
keine Einzelaugen in Energie & Akku, auch nicht bei SOC/Reichweite.
readingVisible ignoriert vorhandene hiddenReadings-Eintraege mit state_-Praefix,
toggleReading kann sie nicht veraendern. Alte Konfigurationen bleiben lesbar;
kein stilles Umschreiben gespeicherter Daten. API-Status state ohne Unterstrich
bleibt separat schaltbar. Kartenweise Sichtbarkeit bleibt unveraendert.
Fixture 89 prueft Augenposition, rechte Werkzeugkante, feste Energiewerte
und weiterhin Speichern/Abbrechen/konkurrierende Aenderungen;
Fixture 88 sichert die Sichtbarkeit trotz alter Energie-Ausblendungen.
Diese Festlegung ersetzt die Einzelaugen fuer Energiewerte aus 1.17.0-dev.

Nachtrag 1.18.0-dev: Gemeinsame rahmenlose SVG-Launcher fuer Info/Aktionen
aus widget-design.js (28px Symbol, gleiche Kreis-/Konturgeometrie,
unsichtbare 48px Touchflaeche, aria-label und focus-visible).
Verbindlicher Standard fuer kuenftige Widgets im fuehrenden Styleguide.
Popupueberschriften verwenden title || device || VolvoConnect plus
" - Fahrzeugdetails"/" - Fahrzeugaktionen", unabhaengig von showTitle.
Alle Volvo-Karten einschliesslich Galerie und Aktionsbuttons verwenden
dieselbe Verlauf-/Rahmen-/Radiusdarstellung wie Energie & Akku.
Not authorized to access this resource. wird vor Einheiten/Gruppierung als
nicht darstellbarer Wert entfernt. Auch der Ladetyp erhaelt in diesem Fall
keinen synthetischen Ersatzstrich.
Der Modulhinweis im Widgetdialog oeffnet ein rein informatives natives Modal:
stabile controls_volvo.txt auf main, update add/all, Neustart, define,
Verweis auf vollstaendige Modul-/OAuth-Dokumentation und Geheimnisschutz.
Keine Installation/API-Aufrufe durch die Hilfe. Escape schliesst nur die Hilfe,
behaelt ungespeicherte Eingaben und stellt Fokus auf den Info-Launcher zurueck.
Tabnavigation wird explizit innerhalb des aktiven Modals weitergeschaltet,
weil Safari je nach Einstellung Links beim nativen Tab-Durchlauf ueberspringt.
Regressionen: Fixture 88, Modelltest 88, check_dialog_escape.py in Chrome/WebKit.

Nachtrag 1.17.0-dev: Info/Aktion stehen in einer rechts ausgerichteten
gemeinsamen Werkzeugleiste; die kompakte Ansicht zeigt bei authenticated
ein kleines gruenes API-Haekchen. Energie-Fallbacks validieren numerische Werte
und echte Null vor der Auswahl: state_batteryChargeLevel, fuel_batteryChargeLevel;
state_electricRange, fuel_distanceToEmptyBattery, statistics_distanceToEmptyBattery.
Die Einheit gehoert immer zum ausgewaehlten Reichweitenreading.
Standortreihenfolge nach Zusammenfuehren von Strasse/Hausnummer und Ort/PLZ:
road, city, state, country, latitude, longitude, timestamp.

Optionales hiddenReadings (Default [], max. 1000 eindeutige Readingnamen)
wird in Konfiguration, Entwurf und Blueprints validiert. Namen sind aus
normalisierter Anzeigegruppe + Originalschluessel aufgebaut (fuel -> state,
odometer -> statistics); state und lastUpdate sind separat erlaubt.
Akkustand/Reichweite in den Summen verwenden state_batteryChargeLevel bzw.
state_electricRange unabhaengig von der vom Modul gelieferten Variante.
Reading-Augen bleiben in der Anordnungsansicht erreichbar, auch wenn der
Wert ausgeblendet ist. Cancel verwirft alle ausstehenden Aenderungen,
Apply speichert gemeinsam mit Kartenreihenfolge/-sichtbarkeit.
Ausgeblendete Koordinaten entfernen auch die Karte. Fehlende Readings
loeschen die gespeicherten Sichtbarkeitseinstellungen nicht.

Apply darf weder Widget noch Editorview neu mounten. onPopupSettings schreibt
mit dem Token des angezeigten Zustands, aktualisiert erst nach Erfolg die
vorhandene Widgetkonfiguration und uebernimmt das Ergebnis-Token fuer
Folgespeicherungen. Kein Nachladen frischer Tokens zum Ueberschreiben
paralleler Aenderungen. Das offene Popup bleibt bestehen; Bearbeitungsgriffe
und Augen verschwinden, Fokus geht auf Anordnung bearbeiten. Die Scrollposition
bleibt bis zur durch die neue Inhaltshoehe gesetzten Grenze erhalten.

### Verbindliche Datumsdarstellung aller Widgets

Bestehende und kuenftige Datumsanzeigen verwenden den gemeinsamen
Helfer formatDateDisplay aus www/fhem-cms/js/date-display.js.
Kalenderdatum TT.MM.JJJJ, Zeitstempel TT.MM.JJJJ HH:mm:ss.
ISO-Daten YYYY-MM-DD duerfen durch Date-Parsing keinen Tagesversatz erhalten.
Zeitstempel mit Z/UTC-Offset werden inklusive Sommerzeit nach Europe/Berlin
umgerechnet; FHEM-Zeiten ohne Zeitzone behalten lokale Felder.
Vierstellige deutsche Kalenderdaten werden ebenfalls validiert/normalisiert.
Nur vollstaendige, gueltige Kalenderdaten erkennen; Modelljahr, Zahlen,
Dauern und unbekannte/ungueltige Werte nicht erraten oder korrigieren.
Formatierung ausschliesslich an der Praesentationsgrenze: niemals Rohreadings,
Filtereingaben, Bedingungen, Wertvergleiche, Befehle oder gespeicherte
Konfigurationswerte veraendern. Statischer nutzerdefinierter Text bleibt unangetastet.
Wert, Tabelle, Text-/HTML-Platzhalter, Anrufliste, Statussymbol,
Auswahlbeschriftungen, Thermostat-Zusatzwerte und Volvo verwenden denselben Helfer.
Uhr und Diagramm zeigen Berliner Kalenderdaten; reine Zeitachsen bleiben Uhrzeit.
Regressionen: t/90_widget_dates.test.js und t/90_widget_dates.html
(Chrome/WebKit), einschliesslich Sommerzeit und ungueltiger Daten.

### Bisheriger Nachtrag 1.16

Nach erneuter Abstimmung bleibt die Kartenbearbeitung direkt im Detailpopup.
Keine interaktive Vorschau und keine doppelte Gruppenliste im Konfigurationsdialog.
Sichtbare Hoch-/Runter-Pfeile entfallen; der fokussierte Griff verarbeitet
Pfeiltasten. Auge-Schalter bearbeiten hiddenGroups/showGallery zusammen mit
groupOrder als ausstehende Einstellungen. Auch ausgeblendete/leere Karten
bleiben in der Bearbeitungsansicht erreichbar; ausserhalb bleiben sie verborgen.
savePopupSettings schreibt diese drei Felder gemeinsam mit dem Token des
angezeigten Editorzustands ausschliesslich in den Entwurf.

Optionales boolesches showDetails (Default true, auch in Blueprints):
false zeigt die vollen Karten inline ohne Informationssymbol.
Auch dann wird ausschliesslich im Popup umgeordnet; die Inline-DOM bleibt
waehrend der Vorschau unveraendert. Inline-IDs erhalten einen eigenen Praefix.
Device-Auswahl direkt unter Titel, gemeinsame Dialogfusszeile:
Loeschen links, Abbrechen/Speichern rechts. Gemeinsame Styles in dialog-groups.js
sichern diese Anordnung fuer alle 17 Widgettypen, auch fuer Anrufliste,
Solar/Energie und LinkWidget.
Auch die Anrufliste verwendet die einheitliche Beschriftung Widget loeschen.

Statuswerte werden nur symbolisch angezeigt, Text bleibt aria-label/Tooltip.
VIN, Ø-Beschriftungen und bekannte technische Spezifikationen werden deutsch
und kurz ausgegeben. Ein leerer/nicht verfuegbarer Ladetyp bei vorhandenen Energiedaten
bekommt als ausdrueckliche Ausnahme den Strich statt einer Ersatzbezeichnung.
Fahrzeugaktionen stehen in einem separaten Modal hinter dem A-Symbol.
Nur angebotene Allowlistbefehle, keine zweite Bestaetigung, Busy-Schutz und
sichtbare Fehler. Editor/Anordnungsmodus kann keine Fahrzeugbefehle senden.
Fixture 88 prueft beide Anzeigevarianten, Symboltexte, Footer, Fehler und
Map-/DOM-Erhalt; Fixture 89 den echten Entwurfspfad fuer Augen und Reihenfolge.
check_dialog_escape.py prueft Footerreihenfolge/-ausrichtung aller 17 Widgets.
Nachbesserung 1.16.1-dev: Tab-Umlauf in Detail- und Aktionsmodal bleibt auch
nach Entfernen der bisherigen Aktionsbuttons im Dokument, einschliesslich
Fahrzeugkarten-Shadow-DOM. Dragtests verwenden explizite Viewportmasse
und nach Scrollen neu gemessene, nachweislich sichtbare Zielpunkte.
Zusaetzlicher Fall mit nur 600px Fensterhoehe gegen verdeckte Zielkarten.
Die obere/untere Zielhaelfte bestimmt bei Pointerbewegungen vor/nach der
Zielkarte; bereits passende Einfuegepositionen bleiben unveraendert.
So fuehren Randscrollen und wiederholte RAF-Treffer nicht zu Umsortierspruengen.

## VolvoConnect-Popupanordnung (dev, 1.15.0-dev, Refs #209)

Historischer Ausgangsstand; fuer 1.16.0-dev gelten die Aenderungen des Nachtrags oben.

Standard: state, statistics, vehicle, gallery, location, warnings, doors,
windows, engineDiagnostics, capabilities, brakes, workshopDiagnostics,
commandAccessibility, commands, tyres. Gespeicherte Teil-/Vollreihenfolgen
bleiben erhalten; ohne gallery wird diese hinter vehicle einsortiert.
`groupOrder` akzeptiert jetzt 15 eindeutige Kartenschluessel einschliesslich
gallery, `hiddenGroups` weiterhin nur die 14 Modulgruppen.
Die Galeriesichtbarkeit bleibt in `showGallery`, auch im Konfigurationsdialog.
PROPERTY_NOT_FOUND/PROPERTY_NOT_SUPPORTED werden vor Einheitenformatierung
zentral ausgefiltert. Energiezeilen filtern den Akkustand anhand des
normalisierten Schluessels, auch fuer fuel_batteryChargeLevel.

Gleich breite responsive Spalten mit align-items:start statt gestreckter
Karten; Galerieframes sind exakt eine Scrollportbreite, Bilder contain.
Popup-Anordnung nur ueber den expliziten Editor-Service savePopupOrder;
Ansicht, Vorschau und normale Widgetfactory geben keinen Schreibzugriff.
Schema5Editor schreibt ueber saveWidget mit dem Token des angezeigten
Zustands ausschliesslich den Entwurf und baut nach Erfolg die Ansicht neu auf.
Fehler lassen die Anordnung sichtbar und bieten erneutes Laden im Editor an.
Kein direkter Konfigurations- oder Fahrzeugbefehl aus den Verschiebegriffen.

Drag via Pointer Events mit Capture auf dem stabilen Inhaltscontainer,
nicht auf der verschobenen Karte; sonst verliert Chrome Capture beim
DOM-Verschieben. Liveupdates werden waehrend eines aktiven Drags verzögert
und nach Drop mit den letzten Daten gerendert. Platzhalter, Dragvorschau,
Randscrollen und Tastaturpfeile; Abbrechen/Escape ohne Schreibzugriff.
Escape wird lokal im Detaildialog konsumiert: erst Drag, dann Anordnung,
dann Popup abbrechen. Dies verhindert native Doppelbehandlung nach Captureverlust.
Kein neues Paket und keine frei gespeicherten Rasterkoordinaten.
Fixture 89 prueft die echte Editor-/Entwurfsanbindung, Fehler, Abbruch,
Liveupdates, Maus-/Touchdrag und Tastatur; Fixture 88 prueft Geometrie,
Galerie und die bestehenden Popup-/Kartenfunktionen.

## VolvoConnect-Fahrzeugwidget (dev, 1.14.0-dev, Refs #207)

Schema 5: `fhem-volvoconnect` / `cms-volvoconnect` mit `device` und optionalem
booleschem `showGallery` (Default true), neben den gemeinsamen Widgetfeldern.
Seit 1.14.0-dev zusaetzlich optionale `groupOrder` und `hiddenGroups`:
Listen mit hoechstens 14 eindeutigen, erlaubten Gruppenschluesseln.
Fehlende Einstellungen bedeuten alle Gruppen in Modulreihenfolge;
bei Teilreihenfolgen werden fehlende Gruppen in Modulreihenfolge angehaengt.
Frontend und Server pruefen denselben Vertrag, auch fuer Blueprints.
Eine Device-Auswahl ersetzt manuelles Readingmapping. Widgetauswahl,
Device-first, Einrichtungsassistent, Live-Snapshots und Blueprints sind verdrahtet.
Keine Aenderung oder Ersetzung vorhandener HTML-Widgets oder gespeicherter Seiten.

Quelle fuer Namen, Gruppen und Einheiten ist `FHEM/50_VolvoConnect.pm` im
Repository stapetz/fhem-modules, insbesondere BuildDashboard/PrettyLabel/PrettyValue.
Die 14 Scope-Gruppen bleiben erhalten: state/fuel, capabilities, warnings,
brakes, doors, windows, engineDiagnostics/engine, workshopDiagnostics,
commandAccessibility, commands, statistics/odometer, tyres, vehicle, location.
Bremsfluessigkeit und Wischwasser stehen wie im Modul unter Diagnose.
Adressbestandteile werden zusammengefasst, Bild- und Unitreadings nicht als
eigene Zeilen dupliziert. Neue Schluessel in vorhandenen Gruppen erscheinen
mit lesbaren Fallbacklabels. Nur vorhandene skalare Werte, keine Ersatznullen;
Leer-/Unavailable-Properties entfallen, echte Nullwerte bleiben sichtbar.

Gestaltung: kompakte Batterie-/Reichweitenkachel mit Informationssymbol.
Die vollstaendige Ansicht erscheint erst im nativen modalen Detaildialog:
Hero fuer Akkustand, Ziel und Reichweite sowie wischbare Galerie,
angelehnt an das freie HTML-Widget auf Auto und gemeinsame Theme-/Detailkarten.
Reading- und Zustandssymbole folgen den Modulsemantiken; Textwerte bleiben
lesbar erhalten, normale numerische Null ist kein negativer Status.
Alle 14 Modulgruppen lassen sich im Widgetdialog an-/abschalten und mit
Touch-/Tastatur-tauglichen Pfeiltasten sortieren. Aenderungen erst mit Speichern;
einzelne Reading-Schalter sind ausdruecklich zurueckgestellt.
Die Energiegruppe betrifft nur das Popup, nicht die kompakte Kachel.
Neue Widgets: 4x4 Standardrasterzellen, vorhandene Raster bleiben unveraendert.
Erster Widget-Popup-Prototyp ohne neue allgemeine Popup-Abstraktion.
Native Top-Layer-Darstellung, viewportbegrenzt und innen scrollbar;
Themeflaeche und 12px-Backdrop-Blur halten darunter
liegende Texte auch bei transparenter Flaeche unlesbar und das Popup lesbar.
Escape, Schliessen-Schaltflaeche und Backdrop schliessen nur dieses Popup.
Fokus geht ohne Seitenscroll zum Informationssymbol zurueck.
Nur HTTP(S)-Bildadressen ohne eingebettete Zugangsdaten, Fehler sichtbar.
Galerie im Dialog an-/abschaltbar, standardmaessig an. Standort nutzt den
vorhandenen lokalen Kartenrenderer; Initialhoehe inline stabilisiert, damit
WebKit nicht vor geladenem Karten-CSS eine falsche Groesse/Panposition merkt.
Galerie/Karte werden nur bei geoeffnetem Popup aufgebaut; Schliessen und
Disconnect geben Karten und Detail-DOM frei. Liveupdates erhalten das
offene Popup, Galerie, Scroll und Karteninstanz/Zoom.
Nur vom Device angebotene feste Dashboard-Aktionen erscheinen, nur in der
Ansicht ausfuehrbar und erst nach ausdruecklicher Bestaetigung. Keine freie
Befehlseingabe, kein Versand beim Konfigurieren, Fehler als Statusmeldung.

Tests: `node --test t/88_volvoconnect.test.js`, `prove t/88_volvoconnect.t`,
Fixture 88 im vorhandenen Chrome-Runner sowie WebKit-Runner. Fixture 86
umfasst jetzt alle 17 Widgettypen. Modelle/Schema/Blueprints, reale Null,
fehlende/ungueltige Werte, Galerieoption/Fehler/Liveupdates, Kartenlebenszyklus,
Aktionsbestaetigung/Fehler und mobile Darstellung in drei Themes sind abgedeckt.
Zusaetzlich Gruppenvalidierung/-reihenfolge/-sichtbarkeit, kompakte Darstellung
und Popupgrenzen in Desktop-/iPhone-/iPad-WebKit. Der Chrome-Runner prueft
echtes Enter/Tab/Escape, Fokuseinschluss, Backdrop und erhaltene Seitenscrollposition.

## Solarwidgets fuer Leistungsmesser (dev, 1.12.0-dev, Refs #205)

Die geraetebasierte Widgetauswahl bietet SolarFlow und Solar und Energiefluss
auch fuer Shelly-/MQTT-Geraete und Messsteckdosen beliebigen Typs an.
Gemeinsam erkannte Leistungsnamen: `power`, `powerActual`, `currentPower`,
`activePower`, `active_power`, `apower`, `act_power`, `ENERGY_Power`,
`power0`/`power_0` (auch andere Kanalnummern), `channel_N_power`,
`relay_N_power`, `emeter_N_power` und `switch_N_apower`.
Hauptgeraete beruecksichtigen vorhandene Kanaele. Bei mehreren Leistungsreadings
bleibt die PV-Zuordnung leer, bis der Benutzer das Reading selbst auswaehlt.
SolarFlow verwendet keine alphabetisch erste Ersatzzuordnung mehr.
Explizite PV-Readings haben Vorrang, auch ausserhalb von SolaxModbus.

Allgemeine Verbrauchsmessungen sind nicht automatisch Solaranlagen:
Nur die ausdrueckliche Device-/Solarwidgetauswahl macht ein solches Reading
zum PV-Vorschlag. Unbeaufsichtigte Solarerkennung und Einrichtungsassistent
verwenden weiterhin ausschliesslich eindeutige PV-spezifische Namen.
Energiezaehler, Stromstaerke, Spannung und Leistungsfaktor allein reichen nicht;
das mehrdeutige `consumption` wird nicht als Leistung geraten.
Bei Messsteckdosen bleibt die Hausverbrauchsberechnung standardmaessig aus.
Keine Einheitenumrechnung oder Vorzeichenumkehr aus dem Geraetetyp ableiten;
Einheit und Zuordnung im Standarddialog pruefen. Bestehende Konfigurationen
werden nicht migriert oder automatisch geaendert.

Tests: `node --test t/70_device_first.test.js t/85_solar_energy_suggestions.test.js
t/52_schema5_setup_wizard.test.js t/85_solar_energy.test.js` sowie Fixture
`t/71_device_first.html` im Chrome- und WebKit-Runner.
Erwartet: beide Solarwidgets speichern das bestaetigte Leistungsreading,
mehrdeutige Kanaele erzwingen eine Auswahl, ohne Bestaetigung kein Schreiben.

## Mobile Widgethoehen und Liveupdates (dev, 1.11.1-dev, Refs #203)

Touchgeraete und die mobile Geraetevorschau verwenden fuer alle 16 Widgettypen
inhaltshohe Kacheln statt aus dem Desktop-Seitenverhaeltnis abgeleiteter fester
Hoehen. Die gemeinsame Huelle verwendet dort nur Breitencontainment:
Titel, Werte und mehrteilige Inhalte bleiben lesbar und vergroessern die
Kachel, statt eine interne Scrollbar zu erzeugen. SolarFlow behaelt ein
passendes Diagrammverhaeltnis; Linkziele bleiben mindestens 48px hoch.
Bewusst scrollbare selbst verfasste HTML-Bereiche bleiben unveraendert.
Desktop und Editor verwenden weiter das gespeicherte Raster. Keine Migration,
kein Schreiben von Seiten oder Konfigurationen durch die Groessenanpassung.

HTML, Text, Solar-Ertragskarten/Summen, Tabellen, Anruflisten und Wertauswahl
gleichen ihre Inhalte ueber `js/widget-dom.js` im bestehenden DOM ab.
Unveraenderte Attribute werden nicht neu gesetzt; Textwerte werden gezielt
aktualisiert. HTML-Frames, Bilder, CSS-Animationen, Karteninstanzen, Fokus,
Scrollbereiche und aufgeklappte Details bleiben bei reinen Readingupdates
erhalten. Eine geaenderte HTML-Konfiguration darf weiterhin Struktur und
anfaenglichen Details-Zustand aendern. Sanitizer, Binding-Aufloesung und
Polling-/Inform-Zyklen bleiben unveraendert.

Regression: `t/86_mobile_widgets.html` im vorhandenen Chrome-Runner
`node --test t/35_schema5_scaling.test.js`: alle 16 Typen bei 280 bis 1366px,
keine Ueberlaeufe/Ueberlappungen, Mindest-Touchhoehen, Desktop-Rueckkehr und
unveraenderte Konfiguration. Wiederholte echte Live-Controller-Refreshs und
ein Inform-Ereignis pruefen Dokument-/HTML-Scrollposition, DOM-Identitaet,
Fokus, Animation, Frame-Dokument, Details und aktualisierte Werte.
Die echte Safari-/iPhone-/Homescreen-Abnahme bleibt erforderlich; ein
Chrome-Ergebnis beweist nicht die Ursache jedes gemeldeten Safari-Sprungs.

Nachbesserung der iPhone-Abnahme (1.11.2-dev, weiterhin #203):
Im nativen Solar-und-Energiefluss-Widget fehlte zwischen den drei unteren
Stationen ein Mindestabstand; zentrierte, unterschiedlich hohe Stationen
erzeugten versetzte Rahmen. Bis 600px Inhaltsbreite trennen nun 8px die
Stationen, alle drei Rahmen fuellen dieselbe Rasterzeile. Gemeinsame
Beschriftungshoehen fuer drei Textzeilen richten die Leistungswerte auch bei
unterschiedlichen System-/Emoji-Schriften aus. Der Batteriebalken besitzt einen eigenen reservierten
Bereich, ohne die Rahmenhoehe allein zu vergroessern.
`text-size-adjust: 100%` einschliesslich WebKit-Praefix stabilisiert nur in
diesem Widget die automatische Textanpassung; Pinch-Zoom bleibt moeglich.
Die automatische iOS-Textvergroesserung ist damit vorsorglich begrenzt, aber
nicht als alleinige Ursache des gemeldeten Geraeteunterschieds nachgewiesen.
Die Fixtures 85 und 86 messen jetzt Stationsabstaende, gemeinsame Ober-/
Unterkanten, Leistungszeilen und Balkenfreiheit, auch mit den Werten des
Abnahmescreenshots. Desktop-Proportionen und Liveupdate-Verhalten bleiben
unveraendert. Erneute echte iPhone-Abnahme erforderlich.

Weitere Safari-Abnahme (1.11.3-dev, Refs #203):
iPhone im Browser und als Startbildschirm-Element wurde bestaetigt.
Desktop-Safari benoetigt ebenfalls gemeinsame Stationshoehen und
Beschriftungsbereiche. WebKit gab dem nativen `progress` trotz `height: 5px`
eine tatsaechliche Hoehe von 21px; explizite Progress-Darstellung beseitigt
die Abweichung und die mobile Ueberlappung. Stationsabstaende gelten jetzt
auch auf dem Desktop. SVG-Verbindungen werden per ResizeObserver aus den
tatsaechlichen Stationsraendern bestimmt, mit 2px Freiraum fuer Linienkappen.
Netz-Speicher verlaeuft unterhalb der unteren Stationen statt durch Boxen.
Werteupdates erhalten dieselben SVG-Knoten und Animationen.
Die Stationshoehen ersetzen bewusst die bisherigen 89/99px-Referenzhoehen;
gespeicherte Raster bleiben unveraendert.

Die WebKit-Pruefung aller 16 Widgettypen fand ausserdem einen
SVG-Prozenthoehen-Ueberlauf im Diagramm und zu knappe Zeilenhoehen der
Wertanzeige. Das Diagramm bindet sein SVG absolut an die Plotflaeche;
Wertezeilen reservieren auch fuer WebKit-Systemschrift genuegend Hoehe.
Keine Aenderung eigener HTML-Inhalte oder gespeicherter Zuordnungen.

Reproduzierbare Safari-Engine-Pruefung:
`python -m pip install playwright==1.48.0` und
`PLAYWRIGHT_SKIP_BROWSER_GC=1 python -m playwright install webkit`
in einer separaten Test-venv (WebKit 18.0, kompatibel mit macOS 13).
Dann `python scripts/check_webkit_widgets.py`: Fixtures 85/86 in Desktop-,
Phone-, Tablet-, Querformat-/Touch-Kontexten. Erwartet: jeder Lauf `pass`,
keine internen mobilen Scrollbars, alle Linienpunkte ausserhalb der Stationen,
Endpunkte 1 bis 3px vor dem zugehoerigen Rahmen. Neuere macOS-Systeme koennen
einen passenden aktuellen Playwright/WebKit-Stand in ihrer Test-venv verwenden.
Der direkte Zugriff auf die laufende Safari-App war nicht autorisiert;
die automatisierte WebKit-Pruefung ersetzt nicht die abschliessende Abnahme
im tatsaechlichen Safari-Fenster.

## Widget-Design: Tabellenpilot (dev, 1.11.0-dev, Refs #196)

Als damaliger Gestaltungsstand wurden die Vorgaben aus
`google_prompt_fuer_widgets.md` fuer den Tabellenpiloten uebernommen. Neue
visuelle Gestaltungsentscheidungen richten sich inzwischen nach dem
[fhem-cms-ui-Skill](../.github/skills/fhem-cms-ui/SKILL.md);
Sicherheits-, Bedienungs- und Barrierefreiheitsregeln bleiben bestehen.
Zunaechst wurde nur `cms-table` umgestellt. Bestehende Titel-/Spaltenoptionen,
Summen, Einheiten und Liveupdates blieben unveraendert. Es erfolgte keine
Migration von Konfigurationen; andere Widgets folgten in eigenen Umstellungen.

Pruefung: `t/81_table_design.html` im Chrome-Runner, dazu Tabellenlabels,
Einheiten, Dialoge, Titel-Ausrichtung und Einrichtungsassistent.

## SolarFlow im neuen Widget-Design (dev, 1.11.0-dev, Refs #197)

Nach dem Tabellenpilot folgt SolarFlow mit Systemschrift, klarer Kopfzeile,
der aeusseren Themeflaeche und themefaehigen SVG-Stationen statt weisser Kreise.
PV, Haus, Netz und Batterie verwenden die neue Farbpalette. Nach der Abnahme-
korrektur zeigt das Widget nur das animierte Diagramm; keine Hero-Zusatzflaeche
und keine Wertekacheln darunter. Die Stationen enthalten Leistung und Ladestand.
Optionale Stationen bleiben optional, fehlende Werte
bleiben unbekannt. Berechnungen, Schwellwerte, Richtungen und Animationen
bleiben unveraendert; reine Wertupdates erhalten die SVG-Struktur.

Kleine Kacheln scrollen nun vertikal, statt Titel und Diagramm bis zur
Unlesbarkeit zu schrumpfen. Keine Aenderung gespeicherter Raster oder Werte.
Lokale visuelle Abnahme im VS-Code-Browser auf 127.0.0.1 verwendet Liquid Glass.
`t/82_solarflow_design.html` prueft zusaetzlich Hell/Dunkel, echte Glass-Raster,
Updates, Schwellen, Ladestand, optionale Stationen und reduzierte Bewegung;
`t/45_solarflow_sizing.html` prueft Titel und scrollbare Diagrammgeometrie.

## Themevertrag, Uhr und Linkwidget (dev, 1.11.0-dev, Refs #198)

Google-Styles gelten nur zusammen mit dem Themevertrag des fuehrenden
Styleguides: aeussere Themeflaeche, geerbte Textfarbe und aktuelle Glass-Werte
erhalten; innere Flaechen bleiben dezente transparente Ueberlagerungen.
Keine Farben bei Initialisierung einfrieren. Vorbild sind die bestehenden
HTML-Entwuerfe Solaranlage Uebersicht und Volvo EX40. Lokale visuelle Tests
auf 127.0.0.1 verwenden Liquid Glass. Dynamische Theme-, Transparenz-,
Intensitaets- und Hintergrundwechsel werden mit einem HTML-Referenzwidget im
echten Raster verglichen (`t/83_widget_theme_design.html`).

Uhr und Linkwidget verwenden die neue Kopfzeile/Systemschrift und dezente
Teilflaechen. Digitale/analoge Uhr, Datum, Sekunden, Timer-Cleanup, Bilder,
Linkziele und internes Linkraster bleiben erhalten. Keine automatische
Migration oder Aenderung produktiver Konfigurationen.

## Vollstaendige Widget-Designmigration (dev, 1.11.0-dev, Refs #199)

Nach den vier Piloten sind auch Thermostat, Wert, Schalter, Taster, Status-Symbol,
Schieberegler, Wertauswahl, Diagramm, Anrufliste sowie die Huelle von Text/Freiem
HTML umgestellt. `js/widget-design.js` stellt gemeinsame Huelle und Kopfzeile
bereit. Selbst verfasste Inhalte und Benutzerfarben bleiben erhalten.
Fachlich mehrteilige Widgets erhalten neutrale transparente Detailflaechen.
Kleine Kacheln scrollen, statt Titel oder Text unlesbar zu verkleinern; Steuerungen
behalten mindestens 48px Touchflaeche. Bestehende Raster bleiben unveraendert,
nur neue Anruflisten reservieren mehr Anfangshoehe. Siehe Styleguide und
`t/84_widget_design.html` sowie bestehende Groessen-/Funktionsregressionen.

## Solar und Energiefluss (dev, 1.11.0-dev, Refs #200)

Neuer Schema-5-Typ `fhem-solar-energy`, zusaetzlich zum unveraenderten SolarFlow.
Der HTML-Entwurf wird nicht automatisch ersetzt. Die native Umsetzung zeigt
das rechteckige Energieflussbild, bis zu acht frei benannte Ertragskarten
und optionale Gesamtertraege. Alle Quellen liegen als `{device, reading}` in
`readings` bzw. `sections[].readings`; hoechstens 20 unterschiedliche Devices.
Ein gemeinsames Device kann im Dialog als Eingabehilfe gewaehlt werden.
Keine fest verdrahteten Nutzerdaten oder Readingnamen.

`js/solar-energy.js` prueft Quellen/Einheiten und bildet den numerischen Zustand;
die Flussverteilung verwendet den bestehenden SolarFlow-Kern. Fehlende oder
ungueltige Werte bleiben unbekannt und erzeugen keine erfundene Flussanimation.
Hausverbrauch wird nur ohne explizite Hausquelle und mit vollstaendigen
konfigurierten Leistungsquellen berechnet. Netz: + Einspeisung / - Bezug;
Speicher: + Laden / - Entladen. Leistungsquellen W oder kW, Ertragsquellen
Wh/kWh/MWh (gemeinsame Quelleneinheit), Ladestand in Prozent. Anzeigeleistung
wird nach Watt umgerechnet; Ertraege werden in ihrer gewaehlten Einheit gezeigt.

Factory, Live-Abos, Widgetauswahl, Device-first-Angebot und strikte
Backendvalidierung sind angebunden. Duplizieren und Vorlagen verwenden die
vorhandenen generischen Mechanismen inklusive verschachtelter Device-Ersetzung.
Abhaengigkeit: gemeinsamer Designkern aus #199, deshalb zusammen abnehmen.
Nachbesserung der Abnahme: `js/solar-energy-suggestions.js` ist die gemeinsame
konservative Readingerkennung fuer normales Neuanlegen, Device-first und
Device-Auswahl im Dialog. Keine Beschraenkung auf Solax-Typen. Eindeutige
PV-Quelle als Anker, lokale bekannte Namen bevorzugen, externe Leistungsquelle
nur bei eindeutiger Zuordnung; mehrere PV-Devices erfordern eine Auswahl.
Energy-/statistics-Familien erzeugen Summen und bis zu acht benannte Karten.
Keine Einheiten aus Momentanwerten erraten. Vorschlaege bleiben im Dialogentwurf,
vorhandene/manuell geleerte Felder werden beim Ergaenzen nicht ueberschrieben
(`createManualFieldTracker`); expliziter gemeinsamer Device-Wechsel bleibt eine
Neuzuordnung. Bestehende Widgets beim Oeffnen unveraendert lassen.
Visuelle Abnahmekorrektur: kompakte Proportionen des freigegebenen HTML-Originals
erhalten: Stationen maximal 180px, 80px Flusszwischenraum, drei Ertragskarten
bereits bei 761px Kachelbreite, 12px Kartenpadding und 2px Zeilenpadding.
Ertragseinheit in der Kartenueberschrift statt an jedem Wert, urspruengliche
feste Nachkommastellen ohne Tausendertrennzeichen und semantisch farbige Werte.
Summen als kompakte zentrierte Leiste. Auf Phone umbrechen die Karten weiterhin;
Themeflaechen, Readingerkennung und gespeicherte Raster bleiben unveraendert.
Erneuter Direktabgleich mit dem ausgelesenen HTML: 16px Gesamtinnenabstand
(aeussere HTML-Huelle plus 8px Entwurfsabstand), Zeilenhoehe 1.3 und blockweise
Stationslabels erhalten die Originalhoehen und beseitigen den zusaetzlichen
Leerraum. Ein gemeinsames SVG mit viewBox 900x320 verwendet die Originalpfade:
PV-Kurven laufen zuerst seitwaerts und dann nach unten. Stationslabels enthalten
den Ladestand wie die Vorlage; Dach/Garage/Gartenhaus bekommen ihre Emojis.
Im responsiven Seitenlayout hat ausschliesslich dieses Widget intrinsische
Hoehe statt der allgemeinen Seitenverhaeltnis-Reserve: keine interne Scrollbar,
keine abgeschnittenen Ertragskarten, kein leerer Hoehenrest. Die Seite selbst
scrollt bei langen mobilen Inhalten normal. Desktop-Rasterdaten bleiben erhalten.
Pruefung: `t/85_solar_energy.t`, `t/85_solar_energy.test.js` und Browserfixture
`t/85_solar_energy.html` (Desktop/Phone/Tablet, reduzierte Bewegung, alle Themes,
Dialogroundtrip, mehrere Devices, fehlende Werte und Liveupdates).

Nachbesserung fuer grosse Kacheln (dev, Refs #257): Energiefluss und vorhandene
Ertragskarten teilen sich freie Hoehe; die Ertragszeilen verteilen sich in den
Karten, Summen liegen nahe am Kachelende. Bei Canvas-Verkleinerung vergroessern
sich Ertrags- und Summenschrift sowie Stationsrahmen innerhalb ihrer verfuegbaren
Breite. Nicht konfigurierte Karten reservieren keinen Platz; kleine Kacheln
bleiben scrollbar, mobile Stapelkacheln inhaltshoch. Gespeicherte Geometrie und
Livewerte werden nicht geaendert. Browserregression:
`node --test --test-name-pattern='Solar und Energiefluss|phone landscape shared grid|standard widget typography|All mobile widget types' t/35_schema5_scaling.test.js`.
Fixture `t/113_solar_fill.html` prueft Editor und Live auf gemeinsamem Canvas
bei Skalierung 0.375/0.5, 0/1/3/8 Ertragskarten, fehlenden Summen, Leitungen,
kurzen Kacheln und Groessenaenderungen. Bei vielen Karten und grossen
Schriftmassen bleibt die Kachel vertikal scrollbar; alle Summen sind erreichbar.
`t/85_solar_energy.html` prueft auch Phone und Tablet.
Safari-/iPhone-Abnahme bleibt erforderlich.

Geraetenachbesserung (Refs #257): Der Gesamtertrag jeder Ertragskarte steht
als letzte Zeile nach Jahr, statt im Titel, mit weiterhin null Nachkommastellen.
Mehrzeilige Kartenueberschriften duerfen ihre natuerliche Hoehe einnehmen.
Browserregression: `t/85_solar_energy.html` und `t/113_solar_fill.html` pruefen
Reihenfolge, grosse Zahlen, Ueberschriften und Scroll-Erreichbarkeit; die
Abnahme mit Safari auf iPhone und iPad bleibt erforderlich.

## Zentrale CMS-Verwaltung (dev, 1.10.0-dev, Refs #177)

`www/fhem-cms/admin.html` ist eine gemeinsame, deviceunabhaengige Seite.
Beide Editor-Versionen verlinken sie ausschliesslich nach expliziter Freigabe
mit `attr <CMS> adminMenu 1` im Bearbeiten-Menue mit
`Globale FHEM-CMS Administration` (auch Seitentitel). Der Menue-Link nutzt dieselbe
Buttonformatierung wie die anderen Eintraege; `CMS oeffnen` erscheint auf der
Verwaltungsseite rechtsbuendig neben Checkbox und Device-Namen als Button-Link
mit sichtbarem Rahmen, Hintergrund und mindestens 48px Hoehe.
Die statische Verwaltungsseite versioniert ihre CSS-Dateien und ihr
Einstiegsmodul mit `?v=admin-20261113-5`. Bei Aenderungen dieser Assets
die gemeinsame Kennung erhoehen, damit bestehende Browsercaches nicht
die alte Textlink-Darstellung beibehalten.
Der Menueaufruf uebernimmt beim Anklicken das aktuelle Theme, den aktiven
Seitenhintergrund und die Liquid-Glass-Werte in das URL-Fragment der Administration.
Dies bleibt bei Reload erhalten und ist zwischen Tabs unabhaengig. Akzeptiert
werden nur bekannte Themes, begrenzte numerische Werte und lokale CMS-Medienpfade.
Direkter Aufruf ohne Fragment bleibt im bisherigen Dark-Standard (Refs #184).
`FHEM/lib/FHEMCMS/Admin.pm` registriert
`/fhemcms-admin` als FHEMWEB-Erweiterung; private Verzeichnisse werden nicht
statisch ausgeliefert. Das Modul muss geladen sein, auch wenn kein CMS mehr existiert.
Ohne `adminMenu` oder bei `0` erscheint kein Menueeintrag. `layoutformat`
liefert die Freigabe als boolesches `adminMenuEnabled`, beide Editoren
werten ausschliesslich `true` aus. Die Einstellung wird beim Seitenladen
abgefragt; nach Attributaenderung die CMS-Seite neu laden. Das Attribut
ist eine Menuefreigabe, keine Zugriffssperre fuer die direkt aufrufbare
Administration; deren FHEMWEB-Berechtigungen gelten unveraendert.

Die lesende Bestandsaufnahme prueft `get`- und Device-Berechtigungen, zeigt
aktive Devices und separat erkannte verwaiste Verzeichnisse sowie begrenzte
Dateibaeume (10000 Eintraege, maximal 24 Pfadebenen). Symlinks, fremde
Webdateien, gemeinsame Assetverzeichnisse und nicht zuordenbare Daten bleiben
gesperrt. Orphan-Zuordnung verlangt eine generierte Startseite oder eine
validierte CMS-Konfiguration. Der vorhandene Purge wird auch als Vorpruefung
verwendet; er validiert den Namen nun direkt an seiner Funktionsgrenze.

Schreibzugriffe verlangen POST und beachten die FHEMWEB-CSRF-Einstellung:
Bei explizitem `csrfToken=none` am verwendeten FHEMWEB-Device entfaellt
die CSRF-Pruefung. Andernfalls bleibt ein gueltiger Token erforderlich;
ein lediglich fehlender Token schaltet die Pruefung nicht ab. Diese
Kompatibilitaet ist kein eigener Ersatzschutz gegen fremde Webseiten.
Die WEB-Konfiguration wird nicht veraendert. `set`-/`delete`- und
Device-Berechtigungen bleiben erhalten. Ein Snapshot-Token bindet die
Auswahl an Bestand, Device-NR und Dateimetadaten. Vor einer Batchaktion
werden alle maximal 20 Eintraege geprueft. Purge und Delete laufen pro
Device in dieser Reihenfolge; bei Purge-Fehler kein Delete.
`CommandDelete` kann Erfolg als leere
Zeichenkette oder `undef` liefern; beides gilt als Erfolg und ermoeglicht
den automatischen Seitenreload. Nichtleere Fehlermeldungen bleiben Fehler.
Teilerfolge werden nicht als atomare Transaktion ausgegeben. Kein automatischer Retry,
kein globales `save`, keine automatische Sicherung.
Nach vollstaendig bestaetigter erfolgreicher Loeschung wird die Seite automatisch
neu geladen (auch bei Orphan-Bereinigung). Bei Fehlern oder Teilerfolgen bleibt
die Ergebnisliste sichtbar; nur der Bestand wird neu abgefragt.

Pruefung: `prove t/09_cms_admin.t`, `node --test t/68_cms_admin.test.js`
und Browserfixture `t/69_cms_admin.html` ueber den bestehenden Chrome-Runner.
Produktive CMS werden bei Tests nicht geloescht.

## Gerätebasierte Widgetauswahl (dev, 1.11.0-dev, Refs #185)

Menues (Refs #189): Datei behaelt Entwurfsaktionen, Sicherungen und Assets;
Bearbeiten enthaelt Seiteneinstellungen und die unveraendert attributgesteuerte
globale Administration. Einfuegen enthaelt Widget-/Geraeteauswahl und Vorlagen;
Ansicht enthaelt Vorschau, Rasteranzeige und automatische Widgetanordnung.
`grid-preference.js` speichert beide Rasterzustaende in localStorage mit
FHEMWEB-Pfad und CMS-Device als Schluessel. Beide Editorwege verwenden den Helper;
eine alte globale Rasterwahl wird nur bei fehlender CMS-spezifischer Wahl gelesen.
Speicherfehler werden sichtbar gemeldet, keine serverseitige Konfigurationsaenderung.
Pruefung: `t/77_grid_preference.test.js`, `t/19_schema5_editor.test.js` und
Browserfixture `t/43_auto_arrange.html`.

Der Schema-5-Editor ergänzt **Einfügen → Gerät hinzufügen**, ohne den
geräteunabhängigen Bibliotheksweg zu ersetzen. `Schema5WidgetPanel` verwendet
im Modus `deviceFirst` die gemeinsame Gerätesuche und die reine Funktion
`deviceWidgetSuggestions`. Sie liefert je tatsächlich passendem Widgettyp
änderbare Vorgaben; Thermostat-/PV-Erkennung wird aus dem Einrichtungsassistenten
wiederverwendet, die Slidererkennung aus `slider-commands.js`.
Direkte Gerätekanäle werden für Thermostate berücksichtigt.
Text und HTML bleiben verfügbar; Diagramme verlangen geloggte numerische
Readings aus `logReadings`, niemals eine historische Serienabfrage.
Fehler der Logprüfung bleiben sichtbar und sperren keine anderen Typen.
Ein nackter Set-Eintrag beweist keine Parameterfreiheit: etwa
`replaceBatteryForSec` ist kein Taster. Automatische Tastervorschläge beschränken
sich auf angebotene Alltagsaktionen (`on`, `off`, `toggle`, `up`, `down`, `stop`,
`open`, `close`); Wartung und Reset bleiben außen vor. Schalter verlangen
zusätzlich einen `on`-/`off`-Status. Slider benötigen ein passendes vorhandenes
Statusreading, Auswahllisten ein Reading mit dem Namen des Set-Befehls.
Unklare Geräte lassen sich weiterhin über die vollständige Bibliothek einrichten.

Neue Widgets laufen ausschließlich durch die vorhandene tokengebundene
`Schema5WidgetSession` und deren Standarddialog. Geräteauswahl und Abbruch
verursachen keine Entwurfsänderung und keinen Set-Befehl. Beim Suspend/Close
bricht ein `AbortSignal` den vorgeschalteten Picker ab; späte Metadaten dürfen
keinen Dialog wieder öffnen. Auch Abbruch während der asynchronen
Standarddialog-Vorbereitung bleibt ein Abbruch, kein Reload-Fehler.
Prüfung: `node --test t/70_device_first.test.js t/19_schema5_editor.test.js`
und `t/71_device_first.html` über den bestehenden Chrome-Runner.

## Diskrete Set-Wertelisten (dev, 1.11.0-dev, Refs #145)

`fhem-select` verwendet `select-commands.js` für sichere diskrete Set-Angebote,
nicht für Slider, freie Texte oder andere FHEM-Eingabetypen.
Dropdown und Buttonleiste senden nur angebotene Werte; optionale Anzeigenamen
ändern den technischen Wert nicht. Ein optionales Reading zeigt den Istzustand.
Backendvalidierung, Factory, Live-Abonnements, Vorlagen und beide Editoren
kennen den Widgettyp. Der gerätebasierte Weg aus #185 bietet ihn bei
diskreten Set-Listen ebenfalls an. Im Editor bleiben Set-Befehle gesperrt;
ausstehende Anforderungen und Fehler werden sichtbar behandelt.
`t/72_selection.test.js` prüft Parser und isolierten Browserablauf,
`t/72_selection_backend.t` die echte Perl-Persistenz.
`t/72_selection.html` läuft zusätzlich im gemeinsamen Chrome-Runner;
die Titelprüfung enthält das Auswahlwidget.

## Tabellenbezeichner (dev, 1.11.0-dev, Teilumfang Refs #152)

`cms-table`
leitet unbeschriftete Zeilen aus den tatsächlichen Quellen ab: ein Device
verwendet den Readingnamen, mehrere verwenden `Gerätename: Readingname`.
Automatische Bezeichner werden nicht als `label` materialisiert; so passen
Quellenwechsel/-entfernung und Readingänderungen auch nach Neuladen.
Im Dialog ist der aktuelle Standard der Platzhalter, ein eingegebener oder
bereits gespeicherter Bezeichner bleibt unverändert. Leeren stellt den
automatischen Modus wieder her. Keine Schemaänderung und keine Migration
vorhandener Labels. `t/73_table_labels.html` prüft Anzeige, Quellenwechsel,
Moduswechsel, Entfernen, Speichern/Neuladen und Abbruch im Chrome-Runner.
Die weiteren Layout-/Schriftgrößenanforderungen aus #152 sind nicht enthalten.
Bei der Tabellen-Geräteauswahl wird `listAllDevices({ refresh: true })`
verwendet. Beide Editor-Servicewege umgehen dabei den Cache und ersetzen ihn
nur nach erfolgreicher Abfrage; Lesefehler bleiben im Picker sichtbar.
Der ausgewählte aktuelle Device-Eintrag ersetzt auch den lokalen Tabellen-Cache.
Gemeinsamer und zeilenweiser Devicewechsel belegen das Reading neu vor,
unabhängig von früheren manuellen Readingänderungen. Gespeicherte fehlende
Readings bleiben beim bloßen Öffnen weiterhin sichtbar; ein Moduswechsel
erhält gültige Readings unveränderter Quellen. Eigene Labels bleiben erhalten.
Schließen oder Entfernen der Tabelle bricht den Picker ab; späte Antworten
dürfen den Dialog nicht ändern. Service-Refresh wird in
`t/27_widget_services.test.js`, der Ablauf in `t/73_table_labels.html` geprüft.

## CMS-weite Widget-IDs (dev, Refs #186)

Der bisherige Schema-5-Vertrag prüft IDs je Seite,
weshalb bestehende Konfigurationen seitenübergreifende Duplikate enthalten können.
`widget-ids.js` reserviert alle vorhandenen IDs; Bibliothek, Vorlagen und Kopien
vergeben CMS-weit freie IDs. Seitenkopien erhalten unabhängige Widget-IDs.
Beim Schreiben eines Entwurfs normalisieren Frontend und Perl übereinstimmend
nur weitere Vorkommen einer ID mit freien numerischen Suffixen (max. 64 Zeichen).
Das erste Vorkommen und schon belegte Suffixe bleiben erhalten. Der Lesevertrag
bleibt kompatibel, liest ohne Schreiben; erst Entwurf/Veröffentlichung persistiert
die Reparatur. Auch alte Entwürfe werden beim Publish normalisiert, mit bestehendem
Backup-/Tokenvertrag. Verschieben reserviert eine freie ID, bevor ein vorhandenes
Duplikat auf derselben Zielseite landen kann. Keine Inhalts-/Rasteränderung;
interne Seitenlinks referenzieren Seiten und bleiben unverändert.
`t/74_widget_ids.test.js`, `t/74_widget_ids.t` sowie die bestehenden echten
Entwurfstransaktions- und Seitenkopietests prüfen diesen Vertrag.

## Widgetdialog-Layout (dev, Refs #187)

Die gemeinsame Regel in
`titleVisibilityStyles` gilt nur für `dialog[data-dialog]` (alle 15 Widgettypen),
nicht für verschachtelte Geräte-, Icon- oder Medienauswahlen.
`box-sizing: border-box`, `width: min(94vw, 1100px)`, `max-height: 94vh`,
inhaltabhängige Höhe und Scrollen sichern identische Desktopbreiten ohne
Viewportüberlauf. Die Tabellen-Gridzeile enthält zunächst Device/Bezeichner/
Reading/Entfernen; die Einheitengruppe folgt über alle Spalten.
`t/75_dialog_layout.html` prüft tatsächliche Geometrie aller Widgetdialoge
sowie Tabellen-Einheiten bei 1440, 390 und 852 Pixeln.
Der LinkWidget-Drag-/Resize-Test verwendet für die vertikale Bewegung die
tatsächliche GridStack-Zellenhöhe statt einer angenommenen quadratischen Zelle.

## Diagramm-Leerzustand (dev, Teilumfang Refs #170)

Leere erfolgreiche
`logReadings`-Antworten ergeben sichtbar „Keine Daten zum Device vorhanden“,
sowohl im Widgetdialog als auch in der gerätebasierten Vorschlagsliste.
Während der Readingprüfung und bei Leer-/Fehlerantworten werden frühere
Auswahlwerte entfernt. Gerätewechsel übernimmt keine alte Readingauswahl.
Eine Requestkennung verhindert Überschreiben durch verspätete Ergebnisse;
Close/Disconnect invalidiert laufende Prüfungen. Fehler der Datenquelle
bleiben Fehler; leere historische Serien bleiben „Keine Werte im gewählten Zeitraum“.
`t/76_chart_empty.html` und `t/71_device_first.html` prüfen diese Unterscheidung.
Weitere Diagrammfeatures aus #170 sind nicht enthalten.

## Free-HTML-Vorbereitung (dev, Teilumfang Refs #188)

`freehtml.js` und
`FHEMCMS_ValidateFreeHtml` erlauben Kommentare, passive HTML-Struktur,
Links/Bilder sowie SVG mit lokalen Definitionen und Referenzen. SVG-Namespace
und gemischte Tag-/Attributschreibweisen bleiben beim Sanitizing erhalten;
`foreignObject`, Skripte, Animationselemente und Eventhandler bleiben gesperrt.
`use` ist nur mit einem Fragmentziel innerhalb desselben SVG erlaubt.
Bild-/Linkquellen erlauben lokale Pfade oder HTTP/HTTPS sowie genau einen
ungefilterten Reading-Platzhalter als gesamten Attributwert. Unaufgeloeste
URLs werden nur als Template-Metadaten gehalten; erst nach Substitution
und erneuter URL-Pruefung wird `src`/`href` gesetzt. Ungueltige Livewerte
erzeugen einen sichtbaren Hinweis. Platzhalter in Text bleiben Text.
Bildquellen setzen `referrerpolicy=no-referrer`, Links `rel=noopener noreferrer`.
CSS-Ressourcen in `url()` und `@import` erlauben lokale/HTTP-/HTTPS-URLs; Kommentare
werden vor der Pruefung entfernt, CSS-Escapes und ausfuehrbare Angaben
bleiben gesperrt. Relative/absolute/fixed/sticky und `@keyframes` sind erlaubt.
Die HTML-Kachel erhaelt inline `contain: layout paint !important`, damit
feste Elemente nicht auf den gesamten CMS-Viewport ausgreifen.
Iframes erlauben beliebige HTTP-/HTTPS-Ziele und relative Pfade, auch als
einzelne URL-Readings; keine Anbieter-/Hostliste. Der Sanitizer setzt `sandbox=allow-scripts`,
`referrerpolicy=no-referrer`, standardmaessig lazy loading; keine
srcdoc-/Sandbox-/Berechtigungsattribute aus dem Quelltext.
Numerische Reading-Platzhalter in Inline-Styles und im Querystring von OSM-URLs
werden mit `int`, `round(0..6)` und numerischem `default(Zahl)` fuer fehlende
oder leere Werte unterstuetzt. SVG-Geometrieattribute akzeptieren ebenfalls
gepruefte numerische Readings. Templates setzen vor Aufloesung kein
Style-/Quellattribut; rohe Readingwerte muessen endliche Dezimalzahlen sein,
Koordinaten innerhalb -90..90 (Latitude) bzw. -180..180 liegen.
Fehler werden sichtbar gemeldet, alte Werte nicht wiederverwendet.
Stylesheet-Platzhalter bleiben gesperrt. `scroll-behavior` darf nicht durch
eine Teilstringpruefung auf das alte `behavior:` abgelehnt werden.
`map` unterstuetzt sowohl `key=value` als auch `key:value`.
Externe CSS-Inhalte werden nicht nachgeladen oder rekursiv validiert.
SVG-Paintattribute erlauben lokale
`url(#id)`-Referenzen. Die erlaubte Attributmenge wird beim Pruefen und
Sanitizing durch denselben Helper bestimmt. Backendpruefung in
`t/01_fhemcms.t` und Browserchecks in `t/78_freehtml.html` ueber den
vorhandenen Runner. Keine KI-Integration aus #188 implementiert.
SVG-`pattern` unterstuetzt dieselben geprueften SVG-Attribute im Client und
Backend. CSS erlaubt weitere passive Typografie-, Spalten-, Rahmen- und
Transformations-Eigenschaften sowie mathematische Funktionen; die bestehenden
URL-, z-index- und Aktivinhaltsbeschraenkungen bleiben bestehen.
Die CSS-Eigenschaft `content` erlaubt auch Text in Pseudoelementen; sie wird
wie andere CSS-Werte auf erlaubte Funktionen und URLs geprueft.
`t/fixtures/volvo_dashboard.html` enthaelt das vollstaendige gemeldete
Volvo-Dashboard; ausschliesslich die unvollstaendige Karten-URL wurde zu
einer Einbettungs-URL mit numerischen Koordinaten korrigiert.
Die CSS-Struktur wird durch `freehtml-css.js` und das Perl-Pendant tokenisiert:
`font-variant-numeric` bleibt fuer bestehende Tabellen mit `tabular-nums`
erlaubt. Ein gemeinsamer Regressionstest liest Live und Entwurf mit dieser
Formatierung durch den echten Schema-5-Lesevertrag und prueft unveraenderte Bytes.
Quoting/Klammern/Regelkontexte, Eigenschaften, Funktionen und At-Regeln haben
Positivlisten. Unbekannte Konstrukte werden abgelehnt; z-index erlaubt auto
oder ganze Zahlen bis 100, keine var()/calc()-Umgehung.
`t/79_freehtml_policy.test.js` prueft gleiche Eigenschafts-/Funktionsmengen
und gemeinsame CSS-/URL-/HTML-Testfaelle aus `t/fixtures/freehtml_policy.json`.
Livewerte in data-*/ARIA/alt werden als Attributtext auf dem geklonten Template
eingesetzt, interne data-cms-* gesperrt ausser data-cms-class.
Widgetlokale Links #id markieren interne Fragmentziele; :target wird fuer den
Shadow-DOM-Vertrag umgeschrieben, ohne den CMS-Router zu navigieren.
Importierte CSS-Dateien sind eine ausdruecklich freigegebene Ausnahme:
deren Inhalt wird nicht durch Positivliste/z-index-Pruefung validiert.

Lokale Fahrzeugkarten im HTML: `div[id][data-map="vehicle"]` mit live
substituierten data-latitude/data-longitude und data-zoom (2-19, Default 16).
`vehicle-map.js` verwaltet Leaflet-Instanzen pro Widget/id; Re-Rendering
verwendet die vorhandenen Karten-DOM-Knoten. Nur geaenderte Koordinaten
zentrieren neu, mit bestehendem Zoom; Aenderung der konfigurierten Zoomstufe
setzt den neuen Wert. Entfernen/Disconnect loest Instanz und ResizeObserver.
Jede Karte hat einen eigenen Shadow-DOM-Stilbereich mit lokal gebautem CSS,
weissem SVG-Automarker und sichtbarer OSM-Attribution. Ungueltige Daten entfernen
Marker/Tiles mit Statusmeldung; Tile-/CSS-Ladefehler bleiben sichtbar.
Leaflet 1.9.4 (BSD-2-Clause) wird ueber den bestehenden Build lokal ausgeliefert,
inklusive Lizenz in FCUI-LICENSES.txt. Historische IE-VML-behavior-Regel wird
beim CSS-Build entfernt; PNG-Ressourcen sind im CSS eingebettet.
Tests: `t/80_vehicle_map.html` im Chrome-Runner (Livedaten, Zoom/Pan,
Marker, Attribution, Fehler/Recovery, Resize, Cleanup/Reconnect).
Nur Kartendaten werden von tile.openstreetmap.org geladen, kein Remote-JS.

## Dokumentationen synchron halten

Der FHEM-Wiki-Onepager wird als MediaWiki-Quelltext in
[`docs/fhem-cms-fhem-wiki.mediawiki`](../docs/fhem-cms-fhem-wiki.mediawiki)
versioniert. Diese Datei ist die maßgebliche Kopiervorlage für den Artikel im
FHEM-Wiki; eine Datei in einem lokalen KI-Sitzungsordner ist kein dauerhafter
Pflegeort.

- Bei sämtlichen Anpassungen am GitHub-Wiki und an internen Dokumentationen
  den Onepager im selben Arbeitsgang prüfen und entsprechend aktualisieren.
  Anwenderrelevante Erkenntnisse, Befehle, Grenzen und geänderte Bedienabläufe
  müssen in allen betroffenen Dokumentationen übereinstimmen.
- Bei jedem `dev`- und `main`-Deployment die im geänderten Widget verlinkten
  GitHub-Wiki-Seiten gegen den tatsächlich auszuliefernden Funktionsstand
  prüfen. Betroffene Anleitungen im Rahmen des freigegebenen Deployments
  aktualisieren und ihre Erreichbarkeit sowie den Inhalt anschließend prüfen;
  der Thermostatlink zeigt auf `Thermostat-und-Steuerung#thermostat`. Nur in
  `dev` verfügbare Funktionen ausdrücklich als Entwicklungsstand kennzeichnen
  und stabile Anleitungen nicht als bereits veröffentlicht überschreiben.
  Falls der Wiki-Abgleich oder die Aktualisierung nicht möglich ist, den
  offenen Punkt beim Deployment ausdrücklich nennen; ein Repository-Push
  aktualisiert das separate Wiki nicht automatisch.
- Interne Entwicklungsdetails und noch nicht veröffentlichte Funktionen nicht
  ungekennzeichnet als verfügbares Anwenderverhalten darstellen. Vertrauliche
  Daten gehören nicht in die öffentliche Kopiervorlage.
- MediaWiki-Syntax beibehalten, insbesondere Tabellen und Links sowie
  `<nowiki>` um CMS-Platzhalter gegen deren Auswertung durch das FHEM-Wiki.
  Die Infobox verlinkt unter **Dokumentation** direkt auf das GitHub-Wiki.
- Änderungen am Onepager versionieren. Die Veröffentlichung bzw. Übernahme im
  externen FHEM-Wiki getrennt benennen; eine Repositoryänderung aktualisiert
  den dortigen Artikel nicht automatisch.
- Entwicklung und Dokumentationspflege erfolgen auf `dev`. Diese Pflegepflicht
  ist keine Freigabe zur Veröffentlichung von Änderungen auf `main`.

## Ausgangsbasis für das FCUI-Refactoring

Der Git-Tag `before-fcui-refactoring` bezeichnet den vollständigen
CMS-Repository-Stand auf `dev` vor dem Umbau (Commit `0253d7d`). Die folgende
Bestandsaufnahme beschreibt diesen Stand und ist keine Zusicherung einer
abgeschlossenen Geräteabnahme. Historische Testergebnisse und offene Prüfungen
stehen in [ABNAHME.md](./ABNAHME.md).

| Bereich | Bestand vor dem Refactoring |
|---|---|
| Einstieg und Assets | `FHEM/01_FHEMCMS.pm` erzeugt je Device `www/fhem-cms/<Device>/index.html`; gemeinsame CSS- und ES-Module werden über FHEMWEB ausgeliefert, einschließlich Cache-Busting. |
| Seiten und Navigation | JSON-Seiten, Hash-Routing und ein globales, im Raster platzierbares Navigations-Widget; Seitenverwaltung im Bearbeitungsmodus. |
| Widgets | Thermostat, `fhem-value`, `fhem-clock`, `fhem-icon`, `fhem-table`, `fhem-slider`, `fhem-switch`, `fhem-button`, `fhem-html`, `text`, `fhem-chart` und `fhem-solarflow`. Diagramme nutzen historische Daten; SolarFlow liest mehrere Werte. |
| Bearbeitung | Texteditor und Medien, Widget-Dialoge, eigenes Raster mit Ziehen und Größenänderung; Entwurf, Vorschau, Veröffentlichen und Verwerfen sind getrennt. |
| Darstellung | Dark-/Light-Theme, responsives Layout und 48-spaltiges Raster; auf schmalen Ansichten einspaltig. |
| Daten und Aktionen | `FhemClient` nutzt FHEMWEB-Sitzung und CSRF für Abfragen und erlaubte Schreibbefehle; WebSocket-Inform löst Refreshes aus, Polling dient als Rückfall. |
| Speicherung | Je Device `fhem-cms-data/<Device>/config.json`, optional `draft.json` und konfigurierte Backups; Medien unter `www/fhem-cms/<Device>/media/`. Schema 4; ältere Schema-Versionen 1–3 werden beim Lesen migriert. |
| Platzhalter | `{{Device:reading|filter}}` in Text und freiem HTML; die `device`-/`reading`-Elementvariante zusätzlich im freien HTML. Details und Grenzen: [PLATZHALTER.md](../docs/PLATZHALTER.md). |

### Abweichungen und Abhängigkeiten

- Der Styleguide gibt Lit/TypeScript bzw. ESM und ein Bundle vor; der Bestand
  verwendet native Web Components und einzelne JavaScript-Module.
- Gridstack mit 12 Spalten ersetzt nicht automatisch das bisherige 48-Spalten-Raster:
  Eine verlustfreie Behandlung nicht passend ausgerichteter Positionen muss erst
  entschieden und getestet werden.
- Die vorgesehenen App-Shell-Modi und das Navigations-Widget unterscheiden sich
  von der bestehenden Raster-Navigation. Das bestehende Seitenrouting und
  gespeicherte Layouts sind beim Übergang zu berücksichtigen.
- Der zentrale Pub/Sub-Controller ist Zielbild; bisher liefert FHEMWEB Inform-Hinweise,
  woraufhin der Client Zustände erneut liest. Sicherheits-, Reconnect- und
  Fallback-Verhalten dürfen nicht stillschweigend entfallen.
- Light DOM und freies HTML dürfen die bestehenden serverseitigen und clientseitigen
  Prüfungen nicht umgehen. Die Styleguide-Beispiele für Befehle und externe Assets
  sind keine Freigabe ungeprüfter Befehle oder einer CDN-Pflicht.
- #58 beschreibt den Dokumentationsabgleich. Für Transport, Sicherheit, Persistenz,
  Widget-Vertrag, SPA und Abnahme sind auch die bestehenden Issues #2, #3, #4, #5,
  #7 und #8 zu berücksichtigen; der Übergang wird in #59 und #65 geklärt.

### FCUI-Übergangsarchitektur

**Aktueller Entwicklungsstand:** Der Device-Einstieg unterstützt Schema 5, 6
und 7. Schema 4 startet keinen Legacy-Renderer mehr; die Schema-4-zu-5-
Konvertierungsseite, der `layoutupgrade`-Befehl und der Rasterplaner wurden
entfernt. Die Sicherungsseite bleibt für geprüfte Wiederherstellungen der
aktiven Schemas 5 bis 7 verfügbar. Historische Sicherungen können serverseitig
noch gelesen und geprüft werden, aber der aktuelle Client lehnt sie als
Live-Wiederherstellung ab. Vor einem Rollback gehören Code, Assets und Daten
zusammen auf eine isolierte Testinstanz.

Die folgenden Abschnitte mit „Migration“ dokumentieren teilweise den früheren
Schema-4-Übergang und sind keine Beschreibung aktuell verfügbarer Funktionen.

Neue Datenverzeichnisse erhalten eine validierte Schema-5-Startkonfiguration.
Eine fehlende Live-Datei in einem bereits vorhandenen Datenverzeichnis wird
nicht automatisch ersetzt.

Der Schema-5-Editor verwendet wieder die gemeinsamen `cms-toolbar`-/`cms-menu`-
Klassen und modale Einstellungsdialoge. Nur seine Widgetansicht aktiviert
Gridstack-Drag/Resize; die Homepage bleibt statisch. Punktgriff und Eckgriff
bearbeiten die echten Widgets, das Stiftsymbol öffnet deren Konfiguration.
Refs #113 blendet `.cms-widget-tools` ausschließlich im editierbaren Raster und
bei `(hover: hover) and (pointer: fine)` mit `opacity: 0`/`pointer-events: none`
aus. Hover, `:focus-within` und aktive Gridstack-Drag-/Resize-Klassen zeigen
die Werkzeuge wieder. Die Buttons bleiben in der Tab-Reihenfolge; ohne Hover
bleiben sie dauerhaft sichtbar. Ein nicht interaktives absolutes `::after`
markiert das jeweilige Widget mit Akzentumrandung und leichter Tönung innerhalb
der Contentgrenzen, ohne Rastermaße oder gespeicherte Daten zu verändern.
Der Resize-Griff bleibt separat erreichbar. `t/41_editor_hover.html` prüft
Navigation und Inhaltswidget mit echten Maus- und Tab-Ereignissen sowie
Touch-Emulation, Werkzeug-Trefferverhalten, Hervorhebung, unveränderte
Layoutkoordinaten und fehlende Entwurfsschreibzugriffe. Der bestehende
Chrome-Runner `t/35_schema5_scaling.test.js` führt die Prüfung und weiterhin
echte Drag-/Resize-Aktionen durch.
Nach `dragstop`/`resizestop` wird das Raster synchron `inert` gesetzt, weitere
Editoraktionen werden gesperrt und die DD-Deaktivierung/Speicherung erst nach
Gridstacks Pointer-Cleanup ausgeführt. Das vollständige Raster wird über
`saveLayout` zustandsgebunden als Entwurf gespeichert und zurückgelesen.
Vor dem Schreiben werden alle Seiten einschließlich globaler Navigation geprüft.
Seit Refs #111 löst eine geänderte Navigationsgeometrie vor dieser Gesamtprüfung
ihre Kollisionen auf allen Seiten nach unten auf, einschließlich Folgekollisionen.
`applySchema5GridItems` prüft zunächst die Widgetgeometrien untereinander,
ordnet dann je Seite in Zeilen-/Spaltenreihenfolge unterhalb kollidierender
Elemente ein und validiert das gesamte Ergebnis erneut. Dabei wird dieselbe
Platzierungsfunktion wie beim Rasterwechsel verwendet. Nur Zeilen betroffener
Widgets ändern sich; IDs, Arrayreihenfolge, Spalten, Größen und Inhalte bleiben
erhalten. Verkleinern zieht keine Widgets hoch. Unabhängige Widgetkollisionen
und ein Überlauf hinter Zeile 1000 bleiben Fehler vor jedem Schreibzugriff.
Der Controller überträgt Navigation und alle betroffenen Seiten in einer
zustandsgebundenen Entwurfstransaktion; der Perl-Validator bleibt unverändert.
Refs #112 korrigiert die richtungsabhängige Navigationsmessung: vertikal maximale
Linkbreite und Summe der Linkhöhen plus Zeilenabstände, horizontal summierte
Breiten plus Spaltenabstände und maximale Höhe, jeweils einschließlich Padding.
Der Messmodus behält die vertikale Richtung bei und misst auch versteckte Links.
Nur im präzisen Editor begrenzt zusätzlich die gespeicherte Höhe; Vorschau und
Homepage behalten ihre inhaltsabhängige Höhe und responsive volle Breite.
Beim Speichern einer geänderten Ausrichtung misst der Editor die neu
konfigurierten Punkte in einem unsichtbaren Container mit denselben Raster-CSS-
und Schriftbedingungen. Die erforderlichen Maße plus Rasterlücke werden auf
quadratische Zellen aufgerundet, die Breite auf die Spaltenzahl begrenzt und
die Spalte nötigenfalls nach links korrigiert. Zeile und individuelle Punktmaße
bleiben erhalten; das gemeinsame `applySchema5GridItems` übernimmt Reflow und
Grenzprüfung vor dem einen Entwurfsschreibzugriff. Unveränderte Ausrichtung
löst keine automatische Größenänderung aus. Reicht selbst die volle Seitenbreite
nicht, bleibt die Burger-Darstellung erhalten; Zeilenüberlauf wird abgewiesen.
`t/33_schema5_navigation_fit.test.js` prüft die Achsen und Rückkehr vom Burger.
`t/40_navigation_orientation.html` prüft reale CSS-Maße und beide
Ausrichtungswechsel bei 12/48/192 Spalten, Reflow auf einer anderen Seite,
Entwurfspersistenz sowie unveränderte Live-Daten; der bestehende Chrome-Runner
`t/35_schema5_scaling.test.js` führt die Regression aus.
Bekannte Layoutfehler setzen das Raster mit sichtbarer Meldung zurück;
unklare Schreibantworten erfordern explizites Neuladen. `pagehide` verhindert
noch nicht gestartete Pointer-Schreibaktionen und unterdrückt späte Antworten.
Die Seiteneinstellungen enthalten ausschließlich Look & Feel (Theme, Rahmen
und Rasterdichte sowie Widget-Titelausrichtung), keine Widgetauswahl, Rastervorschau oder Positions-/Größenmaske.
Widgets werden nur direkt im Editiermodus verschoben und skaliert.
`settings.titleAlign` ist optional und akzeptiert ausschließlich `left`, `center`
oder `right`; ohne Feld gilt `left`. Seiteneinstellungen (auch im alten Editor),
Homepage, Vorschau und Editor vererben `--cms-widget-title-align` an die zwölf
Shadow-DOM-Komponenten. Nur `[data-title]` verwendet diese Ausrichtung, nicht
Dialogüberschriften oder benutzerformatierte Inhalte. Die Tests
`t/10_schema5_layout.test.js` und `t/18_schema5_page_panel.test.js` prüfen
Frontend-/Perl-Validierung, Entwurfspersistenz und unveränderte Positionen;
`t/36_widget_titles.html`, automatisch über `t/35_schema5_scaling.test.js`
ausgeführt, prüft alle Widgettypen im echten Chrome.
Unter **Bearbeiten → Seiteneinstellungen** sind 12, 24, 48, 96 oder 192 Spalten wählbar.
Die Auswahl gilt deviceweit, bleibt in Schema 5 und skaliert alle Seiten samt
Navigation in beiden Achsen. Beim Vergröbern werden Koordinaten und Größen
gerundet; Kollisionen werden in visueller Reihenfolge nach unten aufgelöst.
Grenzüberschreitungen werden sichtbar abgewiesen. Die Auswahl wird beim Speichern
aus der unveränderten Ausgangskonfiguration umgerechnet und als Entwurf
gespeichert und zurückgelesen; Zwischenwahlen verändern keine Positionen.
Darstellung, Validierung, Hilfsraster und neue Widgetgrößen
verwenden durchgängig die gewählte Spaltenzahl.
Ein stabil reservierter Scrollbalkenplatz am Dokument verhindert eine
Resize-Schleife durch wechselnde Fensterbreiten und automatische Zellhöhen.
Die Geräte-Vorschau ist auch in diesem Editor verfügbar: Sie öffnet die aktuelle
Seite mit `?mode=preview` in einem maßgerechten Iframe, bietet Geräte- und
Desktopauflösungen an und vertauscht beim Drehen Breite und Höhe.
Touchgeräte und die mobile Geräte-Vorschau verwenden unabhängig von der
Ausrichtung den responsiven Inhaltsfluss. Eine vertikale Navigation wird darin
unabhängig von Rasterbreite und Viewporthöhe zum Burger-Menü, liegt über den
Widgets und reserviert keinen Platz im Fluss. Horizontale Navigation wird bei
höchstens 600 Pixel Rasterbreite zum Burger-Menü. Widgets nutzen
bei höchstens 600 Pixel Rasterbreite die volle Rasterbreite; in kurzen mobilen
Queransichten mindestens 40 Prozent und wachsen zum Füllen der verbleibenden
Zeilenbreite. Bei Größenänderungen werden Viewport und
verfügbare Rasterbreite erneut ausgewertet.
Auch im Bearbeitungsmodus liegt eine kompakte Navigation über dem Raster und
bleibt bedienbar oberhalb der GridStack-Werkzeuge; die gespeicherten Positionen
der Widgets ändern sich dadurch nicht.
Homepage, Vorschau und Editor verwenden dasselbe präzise Raster (Refs #119,
#155). Der Canvas ist 100 Prozent des verfügbaren `cms-page`-Inhaltscontainers
breit. `--cms-view-width: calc(100cqi / 1.01)` berücksichtigt gemeinsam mit der
einprozentigen `--cms-view-gap` die bisherige Content-Geometrie. Breite Fenster
lassen keine künstliche rechte Leerfläche mehr; kleine Außenabstände und
Safe-Area-Ränder bleiben erhalten.
Die alte Canvasformel `25rem + 66.666667cqi` ist abgelöst. Nur umgebrochene
Desktopansichten bis 80 rem verwenden sie weiterhin als Mindest-Bezugsbreite
für die enthaltenen Widgets (`max` mit der eingepassten Bezugsbreite); mobile
Ansichten und das feste Raster bleiben immer eingepasst. Es gibt keine
Zoom-Erkennung über Bildschirmdaten und keine kompensierenden Resize-Schreibzugriffe.
Oberhalb von 80 rem Inhaltsbreite behalten alle drei Ansichten die exakten
gespeicherten Gridstack-Koordinaten bei, einschließlich kleiner Widgets,
Leerstellen und Navigation. Die gemeinsame Rasterbreite umfasst die zusätzliche
letzte Rasterlücke; Gridstack arbeitet immer ohne eigene Margins, der Content
erhält `--cms-view-gap` rechts/unten. Damit stimmen Positionen und beide
Abmessungen auch unterhalb eines Viertelrasters überein. Das quadratische
Koordinatenraster bleibt erhalten. Das feste Editorraster passt alle Spalten
in die verfügbare Breite; es verlangt keinen seitlichen Scrollbereich mehr.
Damit ändert sich bewusst die alte Zoomsemantik: Editor-Kacheln behalten ihren
relativen Rasteranteil, statt mit Zoom einen breiteren Canvas zu erzeugen.
Homepage und Vorschau brechen bei schmaler Inhaltsbreite weiterhin mit lesbaren
Mindestgrößen um. Der Editor stellt
die Scrollposition nach dem Neurendern einer gespeicherten Rasteränderung wieder
her. Die feste Navigationshöhe wird auf dem Desktop in allen Ansichten geprüft;
auf schmalen Ansichten prüft der bestehende Observer nur die verfügbare Breite.
Innerhalb `@container cms-page (width <= 80rem)` verwenden Homepage und
Vorschau den Flex-Umbruch: Navigation zuerst mit automatischer Höhe, Widgets
nach gespeicherter Zeile/Spalte, mindestens ein Viertel der Bezugsbreite und
6 rem Höhe. Gespeicherte Positionen und Größen bleiben unverändert. Der Editor
bricht auch dort nicht um. Es werden weder CSS-Transforms noch Zoom-Kompensation
eingesetzt, sodass Gridstack echte Pointerkoordinaten nutzt.
`t/47_view_editor_layout.html` vergleicht Navigation sowie Thermostat, Text,
Wert und HTML sowie kompakte Links in allen fünf Rasterdichten bei 2560/1920/1400 Pixeln
in beiden Ansichten pixelgenau (Toleranz kleiner 1 Pixel) und verlangt über alle
getesteten Breiten die volle Canvasbreite (Abweichung kleiner 1 Pixel) ohne
horizontalen Überlauf. Das 96er-Raster reproduziert
die gemeldeten 14-/15-Spalten-Widgets; bei 1280/1000/800/700/601/600/393 Pixeln werden überlappungsfreier
Umbruch, Rückkehr zum Desktop und unveränderte Rasterdaten geprüft. Die mobile
Browserregression prüft zusätzlich 852×393 im Querformat, Burger-Overlay und
Mindestbreiten der Widgets ohne Änderungen gespeicherter Rasterdaten.

Nachkorrektur #141 (veröffentlicht mit 1.9.0):
Der Umbruch bis 80 rem gilt auch für Desktop-Zeiger. Damit bleibt die
lesbare Mindest-Bezugsbreite der Kacheln erhalten, ohne den GridStack-
Canvas in schmalen Ansichtsfenstern seitlich abschneiden zu müssen. Der
Editor bleibt ausdrücklich vom Umbruch ausgenommen. Im kurzen mobilen
Querformat ergänzt `flex-grow: 1` die bisherigen Mindestbreiten, sodass
Restfläche einer Zeile nicht leer bleibt. Touch-Tablet-Regeln außerhalb
dieses kurzen Querformats und die einspaltige Phone-Hochformatansicht bleiben
unverändert.
Die generierte Startseite verwendet `viewport-fit=cover`. Body-Padding nimmt
das Maximum aus gewohntem Abstand und `env(safe-area-inset-*)`, statt beide
zu addieren. Auch der kleinere obere Editorabstand respektiert die Safe Area.
Bei Rückkehr ins feste Raster wird ein zuvor gesetztes Navigations-Overlay
vor der Messung entfernt, damit nicht die Burgerhöhe als Rasterhöhe gilt.
Offene Menüs werden im Messmodus ausdrücklich horizontal ausgemessen;
andernfalls konnte der Menü-Observer den geöffneten Burger wieder schließen.
`t/63_responsive_edges.html` prüft mit echten CDP-Viewportänderungen und
`Emulation.setSafeAreaInsetsOverride` Desktopbreiten, Phone-Rotation mit
symmetrischen/asymmetrischen Notch-Rändern sowie Tablet-Hoch-/Querformat.
Erwartet: kein horizontaler Scrollbereich, volle sichere Zeilenbreite im
kurzen Phone-Querformat, erhaltene Hochformatregeln und unveränderte Daten.
Die echten Safari-/Homescreen-Sicherheitsränder bleiben eine Geräteabnahme;
eine normale Vorschau ohne Hardware-Aussparung ist dafür kein Nachweis.
`t/35_schema5_scaling.test.js` vergleicht Editor-/Ansichtsbreiten und prüft
Editor-Zoom bei 80/100/125/200 Prozent, volle Inhaltsbreite ohne horizontalen
Überlauf und unveränderte Rasterkoordinaten beim Resize.
`t/38_editor_scaling.html` prüft im echten Editor Titelzentrierung,
Light-Theme, ausgeblendete Rahmen, Hin-/Rückwechsel zur Vorschau und echte
Pointer-Drag-/Resize-Aktionen auf dem eingepassten Canvas bei 125 Prozent Zoom,
einschließlich eines erfolglosen horizontalen Scrollversuchs:
genau ein Entwurfsschreibzugriff pro Aktion, keine Gerätebefehle und keine
Änderung an Live oder Darstellungseinstellungen.
Refs #111 ergänzt eine flache Navigation aus 117×10 Zellen im 192-Spalten-Raster,
ohne feste Navigationspunktbreite/-höhe. Werkzeuge stehen horizontal außerhalb
der Resize-Zone (7px Rand + 18px Griff + 4px Abstand); die Resize-Ecke ist nicht
abgerundet, damit ihr äußerster sichtbarer Bereich auch Pointertreffer erhält.
Hit-Tests prüfen Überlappungsfreiheit und Ecke vor/nach dem Vorschauwechsel.
Echte Mausaktionen vergrößern die Navigation auf 125×12 Zellen und bearbeiten
danach das Wertwidget: genau drei Entwurfsschreibzugriffe, keine Änderungen
an Live oder Navigationspunktmaßen.
Die Folgeprüfung für Refs #111 enthält auf einer nicht angezeigten Seite
eine direkte Navigationskollision, eine Folgekollision und ein unbetroffenes
Widget. Fünf echte Mausaktionen prüfen Vergrößern, Verkleinern und erneutes
Vergrößern der Navigation sowie Drag/Resize des Wertwidgets mit je genau einem
Entwurfsschreibzugriff. Nach Pointer-Resize bleiben die verschobenen Zeilen und die
Navigationsgröße auch nach erneutem Start des Editors erhalten. Ergänzend
prüfen `t/10_schema5_layout.test.js` unveränderte Inhalte/Größen, Verkleinern
ohne Hochziehen und Grenzfehler; `t/17_schema5_draft.test.js` prüft das gemeinsame
Speichern und erneute Lesen über echte isolierte Perl-Dateitransaktionen.
Bei Überlauf bleiben Entwurf und Live bytegenau erhalten.
Die responsive Nicht-Touch-Ansicht verwendet das gespeicherte Seitenverhältnis mit 6 rem Mindesthöhe;
ein inneres Pseudoelement mit prozentualem Padding reserviert die vollständige
Höhe im Flex-Fluss. Das vermeidet den bekannten iPhone-Homescreen-Fehler
mit überlappenden Zeilen bei einem direkten `aspect-ratio` am Rasterelement.
Touchansicht und mobile Vorschau verwenden seit #203 stattdessen den normalen
Inhaltsfluss mit automatisch wachsender Hoehe fuer alle Widgettypen. Diese
Regel bleibt auch nach Rotation aktiv; weder Hoehencontainment noch absolute
Inhaltspositionierung duerfen die tatsaechliche Inhaltshoehe unterdruecken.
`data-responsive` und die abgeleiteten CSS-Variablen sind reine Darstellung,
kein Konfigurationsformat. Größenänderungen und Vorschau-Rotation benötigen
keinen Remount, keine neuen Live-Abfragen und keine Konfigurationsschreibaufrufe.
Navigationsschrift, Abstände und konfigurierte Buttonmaße verwenden dieselbe
Bezugsbreite; bestehende Pixelangaben sind Referenzmaße bei 1200 Pixeln.
Die Schema-5-Navigation misst ihre sichtbaren Linkbreiten
einschließlich Spaltenabständen im eigenen Container und schaltet nur bei
Platzmangel auf den Burger. ResizeObserver, Inhalts-/Attributänderungen und
Schriftladeereignisse lösen die Prüfung erneut aus, ohne Zustandsänderung.
Der Aufrufer entfernt alle Beobachter beim Seitenwechsel und beim Verlassen.
Feste Navigationsbreiten bleiben berücksichtigt, Messungen erfolgen ohne
Flex-Schrumpfung oder Abschneiden natürlicher Textbreiten. Beim Aufklappen
wird die ursprüngliche Breite für die Platzmessung beibehalten.
Die rein lesende FCUI-Prüfseite zeigt zusätzlich eine sichtbare responsive
Beispielansicht samt automatisch aktualisierter Layoutdiagnose: Layout- und
Visual-Viewport, Inhaltsbreite, CSS-Spalten und tatsächlicher Widgetumbruch.
Dies dient der Safari-Geräteprüfung; feste synthetische Breiten allein weisen
keine korrekte Viewportbreite auf dem echten Gerät nach.
`node --test t/35_schema5_scaling.test.js` startet ein isoliertes Chrome-Profil
mit echtem Seitenzoom (80/100/125/200 Prozent) und prüft physische Breiten/Höhen,
Umbruch, Navigation, Überlappungen, Wiederverkleinern und unveränderte Daten.
Ein zusätzliches schmales Fenster mit 200 Prozent Zoom prüft 300 CSS-Pixel
ohne horizontalen Seitenüberlauf; nur responsive Ansichten dürfen deshalb die
bisherige 320-Pixel-Mindestbreite des Dokuments unterschreiten.
`devicePixelRatio` und CSS-Viewport werden dabei gegen den eingestellten Zoom
geprüft, nicht durch CSS-`zoom` oder reine Bildschirmemulation ersetzt.
Die Prüfung erfolgt über Chromes lokales Debugging-Protokoll nach echten
Browserframes, damit ResizeObserver und Animationen vollständig ablaufen.
Chrome wird lokal bzw. über `CHROME_BIN` gefunden; ohne Chrome wird der Browsertest
explizit übersprungen. Die synthetische Testseite verwendet den echten Renderer
mit simulierten Gerätedaten; sie ersetzt keine FHEM-/Safari-Abnahme.
Für die isolierte Homescreen-Prüfung wird die Prüfseite selbst als eigenes
Homescreen-Icon gestartet. Ihre Beispielansicht verwendet den echten
Schema-5-Renderer mit vier Menübeschriftungen und Widgets im Seitenverhältnis
4:3. Die Diagnose erfasst Standalone-/Fullscreen-Modus, Navigation, Rasterzeilen
sowie getrennte Rechtecke von Wrapper, Inhalt und Widget. Eine begrenzte
Ereignishistorie hält Rotation und nachgelagerte Messungen fest; der Messstand
kann zum Kopieren eingefroren werden. Es werden keine CMS-Daten oder
FHEM-Kommandos verwendet. Die Revision `standalone-rotation-2` prüft die
paddingbasierte Höhenreservierung; die echte Homescreen-Abnahme bleibt nötig.

Am 08.11.2026 wurde für den Rasterübergang festgelegt: **Bestehende Layouts
bleiben im 48-Spalten-Format erhalten und bearbeitbar; neue FCUI-Layouts nutzen
12 Spalten.** Nach späterer ausdrücklicher Entscheidung des Entwicklers werden
bei der bestätigten Umstellung automatisch gerundete und kollisionsfrei
angeordnete Layoutvorschläge akzeptiert; das Erscheinungsbild darf sich ändern.
Inhalte, Seiten, Medien und Widget-Konfigurationen bleiben erhalten. Ein
gespeichertes `settings.gridColumns` von 12 oder 24 ändert daran nichts: Im
Bestand sind alle gespeicherten Koordinaten trotzdem 48-Spalten-Einheiten.

Die Formatentscheidung gilt **pro CMS-Device**, nicht pro Seite: Alle Seiten
und die Navigation einer Instanz gehören derselben Layout-Engine an. Eine
Mischung alter und neuer Layoutformate innerhalb einer Instanz ist nicht
vorgesehen. Bestehende Instanzen bleiben zunächst im alten Format bearbeitbar;
neue FCUI-Instanzen sollen das neue Format verwenden. Auch bestehende Instanzen
können ausdrücklich auf das neue Format umgestellt werden.

Für den Übergang gelten folgende Anforderungen, nicht bereits implementierte
Funktionen:

1. **Daten und Kompatibilität:** Schema 1–3 bleibt über die bestehende Migration
   auf Schema 4 lesbar; Schema 4 behält seine bestehende 48-Spalten-Semantik.
   Für neue 12-Spalten-Layouts muss ein ausdrücklich versioniertes,
   serverseitig validiertes Format die Auswahl der richtigen Layout-Engine
   ermöglichen. Unbekannte Formate sind sichtbar abzulehnen. Der konkrete
   Formatvertrag und seine Implementierung gehören zu #65 und #67; allein
   `settings.gridColumns` darf nicht als Unterscheidungsmerkmal dienen.
2. **Live, Entwurf und Backup:** Live-Konfiguration, Entwurf, Medien und alte
   Backups bleiben getrennt erhalten. Laden oder Anzeigen eines Altbestands darf
   ihn nicht umschreiben. Änderungen an alten Layouts dürfen nicht implizit auf
   12 Spalten runden. Die explizite Umstellung benötigt nur einen Button;
   Validierung und geprüfte Konfigurationssicherungen laufen serverseitig.
   Navigation und alle Seiten werden einbezogen; Widgets werden deterministisch
   neu angeordnet. Live und Entwurf bleiben getrennt mit ihren jeweiligen Inhalten
   erhalten. Die Umstellung darf keinen Entwurf veröffentlichen oder verwerfen.
   Wiederherstellung muss
   das Format des Backups respektieren; ein älterer Programmstand kann ein neues
   Format möglicherweise nicht lesen, deshalb beim Rollback die dazu passende
   vollständige Datensicherung verwenden.
3. **Runtime und Auslieferung:** Lit-Komponenten und ESM-Bundle werden
   schrittweise neben den Bestandskomponenten eingeführt; Bootstrap und Assets
   bleiben über FHEMWEB installierbar. Versionierte Abhängigkeiten sollen beim
   Build bereitgestellt und mit den Assets ausgeliefert werden, statt zur
   Laufzeit ungeprüft aus einem CDN geladen zu werden. Build, Lizenzprüfung,
   Paketierung und Cache-Busting sind in #62 umzusetzen.
4. **Daten und Aktionen:** Ein zentraler Controller verwaltet Snapshots und
   Abonnements; bis zur geprüften Ablösung bleibt der FHEMWEB-Inform-Weg mit
   Snapshot-Refresh, Reconnect, Fehlerzuständen und Polling-Fallback erhalten.
   Widgets melden sich beim Entfernen ab. Aktionen nutzen weiterhin die geprüften
   FHEMWEB-Clientwege mit Session, Rechten und CSRF; das Beispiel mit
   interpoliertem `sendCmd` ist kein freigegebener Befehlsvertrag. Der Nachweis
   von Rechten und Transport bleibt in #2, #3 und #66 offen.
5. **Shell und Widgets:** Die drei FCUI-Shell-Modi werden in #63 und die
   Gridstack-Bearbeitung in #67 umgesetzt. Bestehende Navigation, Routing,
   Widgets und Platzhalter bleiben bis zu ihrem kompatiblen Ersatz nutzbar.
   Der Widget-/Binding-Vertrag und Fehlerzustände werden mit #5, #64 und #69
   abgestimmt. Bei freiem HTML bleiben serverseitige Validierung und
   clientseitige Bereinigung auch im Light DOM bestehen.
6. **Reihenfolge und Freigabe:** Architektur und Datenvertrag vor Runtime,
   Shell und Layout-Editor klären; danach Widgets und Design schrittweise
   umstellen und die Gesamtregression (#61) durchführen. Jeder Schritt erhält
   eigene Tests und eine Geräteabnahme. Abhängige Commits nur gemeinsam
   freigeben, wenn eine unabhängige Übernahme nicht sicher möglich ist;
   `main` bleibt bis zum ausdrücklichen Release-Go unverändert.

#### Sicherheitsgrenzen des künftigen Formatvertrags

- Die Konfiguration trägt ihre Formatkennung eindeutig auf oberster Ebene;
  Schema 1–3 werden wie bisher beim Lesen nach Schema 4 migriert und behalten
  dessen 48-Spalten-Semantik. Ein neues Schema für 12 Spalten ist noch nicht
  implementiert und wird derzeit abgewiesen. Koordinatenkonvention, genaue
  Schema-Version und Widget-Vertrag müssen vor der Implementierung zwischen
  #65 und #67 abgestimmt und serverseitig strikt validiert werden.
- Live und Entwurf derselben Instanz dürfen nicht unbemerkt unterschiedliche
  Layoutformate annehmen. Ein Formatwechsel ist bei vorhandenem Entwurf
  abzulehnen. Die Wiederherstellung eines Backups in einem anderen Format und
  der dabei bestehende Entwurf benötigen einen ausdrücklich geregelten,
  getesteten Ablauf; insbesondere dürfen Daten dabei nicht automatisch
  konvertiert oder verworfen werden.
- Neue Daten dürfen erst angenommen oder ausgeliefert werden, wenn die passende
  Engine einsatzbereit ist und auch veraltete oder zwischengespeicherte Clients
  sicher behandelt werden. Ein alleiniger Schema-Check im neuen Frontend reicht
  nicht: Alte Clients und alte Schreibbefehle müssen serverseitig daran
  gehindert werden, neue Daten falsch zu interpretieren oder zu überschreiben.
  Dazu ist ein getrennt versionierter Zugriffspfad oder ein gleichwertiger,
  nachweisbar sicherer Vertrag erforderlich; bei fehlender Kompatibilität
  müssen Lesen und betroffene Schreiboperationen sichtbar fehlschlagen.
- Alte und neue Assets, Device-Startseite und Backend müssen gemeinsam
  kompatibel sein; Cache, parallele Browser-Tabs und unvollständige Updates sind
  in den Tests zu berücksichtigen. Bei Rollback auf älteren Code können diese
  Schutzmaßnahmen nicht vorausgesetzt werden: Nur zusammengehörige Code-,
  Asset- und Datensicherungen auf einer isolierten Instanz wiederherstellen.

**Archiviert: Schema-4-Konverter (entfernt).** Die folgenden Details halten
nur die frühere Implementierungshistorie fest. Die genannten Planer, Vorschau-
und Schreibfunktionen sind im aktuellen Quellstand nicht verfügbar.

Die interne Rasteranalyse
`fcui/layout-migration.js` ermittelt für Schema 4 die exakt umrechenbaren
gespeicherten Koordinaten und markiert die übrigen Positionen und Breiten.
Sie meldet außerdem Überlappungen der gespeicherten Raster pro Seite. Sie
verändert und speichert keine Daten und ersetzt weder die serverseitige
Validierung noch die Migrationsvorschau. Ohne gespeicherte Navigation meldet sie
ausdrücklich, dass die vom Bestandsfrontend ergänzte Navigation und die
verschobenen Zeilen separat zu berücksichtigen sind. Auch abweichende effektive
Layoutmodi sind vor einer tatsächlichen Vorschau zu behandeln. Zusätzlich
berechnet `inspectEffectiveLegacyLayout` die angezeigten Positionen pro Seite
mit der bestehenden Layoutlogik, einschließlich Standardnavigation und
Zeilenverschiebung. Bei mehrdeutiger reservierter Widget-ID `__nav` wird
abgebrochen. Die berechnete Navigation kann je Seite verschieden sein und
wird nicht automatisch in die globale Navigation des Zielformats übernommen.
Die interne
Planungsfunktion akzeptiert geprüfte manuelle 12-Spalten-Positionen, meldet
noch ungelöste Positionen und Überschneidungen und speichert nichts; fehlende
Navigation und die effektive Darstellung der Modi `flow` und `masonry` werden
als offene Voraussetzungen ausgewiesen. Dies ist weder ein Formatvertrag noch
eine Freigabe zur Speicherung.

Die separate Funktion `planEffectiveLegacyLayout` plant aus den effektiv
angezeigten Positionen. Bei seitenabhängig unterschiedlichen Positionen der
Navigation verlangt sie eine explizite gemeinsame Zielposition. Nicht exakt
darstellbare Kacheln bleiben ohne manuelle Anpassung ungelöst; Zielkollisionen
werden pro Seite gemeldet. Ihre Ergebnisse ersetzen keine serverseitigen
Prüfungen und ermöglichen keine Speicherung oder Umstellung.

`suggestEffectiveLegacyLayout` erzeugt auf dieser Grundlage beim Laden einer
Vorschau automatisch vollständige Vorschläge für Navigation und alle Widgets.
Die Vorschläge werden auf 12 Spalten gerundet und kollisionsfrei platziert;
bei Platzmangel wird ein kompakter Vorschlag mit einer Zeile Höhe verwendet.
Die ursprünglichen Daten bleiben unverändert. Einzelne Positionen können in
der Vorschau angepasst oder auf den automatischen Vorschlag zurückgesetzt werden.
Die Serverprüfung und die ausdrückliche Bestätigung bleiben obligatorisch.

Die separate Seite `fhem-cms/examples/migration-preview.html` ermöglicht eine
schreibfreie geometrische Vorschau einer ausgewählten Schema-4-JSON-Datei oder
der Live-Daten eines angegebenen CMS-Devices. Sie zeigt die Navigation und
Widget-IDs; gespeicherte Konfigurationen lassen sich als reiner Text aufklappen,
die anfängliche Rastervorschau führt keine Widgets aus. Nur beim Laden eines
CMS-Devices kann der vollständige Positionsplan über
`get <CMS> migrationpreview <Base64-JSON>`
serverseitig geprüft werden; der dabei erneut gelesene Live-Stand muss mit dem
angezeigten Stand übereinstimmen. Bei vorhandenem Entwurf wird die Prüfung
abgelehnt. Eine lokale JSON-Datei wird weiterhin nur geometrisch analysiert.
Für das Laden nutzt sie `get <CMS> migrationstate`: Der Befehl liest die
validierte Live-Konfiguration nur bei fehlendem Entwurf und erzeugt kein
Datenverzeichnis. Auch `migrationpreview` erzeugt kein Datenverzeichnis.
Ein vorhandener oder als Symlink angelegter Entwurf sperrt beide Befehle.
Nach erfolgreicher Serverprüfung kann das geprüfte Zielraster zusätzlich mit
Gridstack angezeigt werden. Es enthält nur Navigation und Widget-Bezeichnungen,
keine ausgeführten Widgets oder Live-Werte. Bei Positionsänderungen oder einem
erneuten Prüflauf wird diese Anzeige verworfen; ein Seitenwechsel zeigt dieselbe
geprüfte Konfiguration für die gewählte Seite. Fehler beim Laden von Gridstack
oder Änderungen der Positionen durch Gridstack werden angezeigt.
Zusätzlich kann nach der Serverprüfung eine schreibfreie Widget-Ansicht des
Kandidaten geöffnet werden. Sie liest einmalig Snapshots der verwendeten
Devices; Diagramme dürfen Verlauf lesen und Medien/Icons werden vom Server
geladen. Die Vorschau stellt nur eine Annäherung dar und aktualisiert Readings
nicht automatisch. Steueraktionen und Bearbeitung sind deaktiviert: Der
Widget-Bereich ist inert und die eigens begrenzten Dienste lehnen Schreibaktionen
ausdrücklich ab. Seiten- oder Devicewechsel, Positionsänderungen und erneute
Prüfung räumen Widgets und Timer auf und verwerfen verspätete Ergebnisse.
Die Ansicht belegt weder eine Freigabe zur Migration noch die fertige Oberfläche.
Vorschläge und manuelle Positionen bleiben nur bis zum Schließen der Seite im
Browser. Eine Umstellung erfolgt erst nach Serverprüfung und ausdrücklicher
Bestätigung; der Schreibpfad setzt alle Sicherungen und Prüfungen erneut durch.

Die Backup-Verwaltungsseite kann über `get <CMS> restorebackups` vorhandene
Backup-Namen laden und mit `get <CMS> restorereview <Backup>` den
validierten Live-Stand und das Backup anzeigen. Die aktuelle Oberfläche
akzeptiert zur Wiederherstellung nur Schemas 5–7. Die
Befehle legen kein Datenverzeichnis an und ändern keine Konfiguration. Ein
vorhandener Entwurf, ungültige Daten oder Symlinks sperren die Backup-Prüfung.
Die Zustandskennung bindet beide Dateiinhalte, ist aber keine Benutzerbestätigung
oder Autorisierung. Der versionierte Restore-Schreibpfad prüft den Zustand erneut; die Anzeige
allein ersetzt keine externe vollständige Sicherung.
Der Integrationstest `t/09_restore_client_integration.test.js` verbindet den
JavaScript-Client mit dem echten Perl-Get auf isolierten Testdateien. Er prüft
auch den Schema-5-Lesevertrag mit Live und Entwurf,
geänderter Zustandskennung und gemischten Formaten ebenfalls gegen echtes Perl
geprüft. FHEMWEB, Authentifizierung und ein echter Restore werden dabei nicht
geprüft.

Die interne Perl-Funktion `FHEMCMS_PrepareLayoutMigration` erstellt aus einer
vollständig validierten Schema-4-Konfiguration und einem vollständig angegebenen
12-Spalten-Positionsplan einen Schema-5-Kandidaten im Speicher. Sie erhält
Widget-Inhalte und Reihenfolge, ergänzt bei Bedarf die bisherige Standardnavigation
und stellt den Ziel-Layoutmodus auf `grid`. Sie weist unbekannte, doppelte,
fehlende oder kollidierende Positionen und die mehrdeutige Widget-ID `__nav` ab.
Die Vorschau selbst speichert den Kandidaten nicht. Der getrennte Schreibpfad
bindet den bestätigten Kandidaten an die Live-Bytes und prüft ihn erneut.
Der Schema-5-Validierungsvertrag prüft zusätzlich die vollständigen
Widget-Daten, Navigations- und 12-Spalten-Grenzen sowie Kollisionen. Die
bisherigen Lese- und Schreibwege akzeptieren weiterhin ausschließlich Schema 4;
die neue explizite Vorschau gibt einen Kandidaten zurück, speichert ihn aber nicht.
Eine ebenfalls interne Vorschaufunktion lehnt vorhandene Entwürfe ab und bindet
die gelesenen Live-Bytes und den vollständigen geprüften Zielkandidaten an einen
SHA-256-Wert. Der Wert allein ist keine Autorisierung oder Bestätigung und
beweist keine Vorschau im Browser. Ein späterer Schreibpfad muss den aktuellen
Entwurf und beide Inhalte unmittelbar vor der Transaktion erneut prüfen.
Die über versionierte FHEM-Befehle aufgerufenen Transaktionsbausteine prüfen diese
Bindung erneut, erstellen vor dem atomaren Austausch eine exklusive,
byteweise überprüfte Sicherung und prüfen Live-Datei und Entwurf unmittelbar
vor dem Austausch nochmals. Ein vorbereiteter Restore akzeptiert validierte
Backups der Schemata 1–5, sichert den aktuellen Stand und stellt Backup-Bytes
unverändert wieder her; ein vorhandener Entwurf sperrt ihn. Die Tests verwenden
ausschließlich isolierte temporäre Verzeichnisse. Die Dateisynchronisierung und
das atomare Umbenennen ersetzen keine vollständige externe Sicherung von
Konfiguration, Medien, Modul und Assets; insbesondere sind Stromausfall und
unkoordinierte externe Dateischreiber damit nicht vollständig abgesichert.
Der interne `FHEMCMS_RestoreCommand` und der Backup-/Restore-Transport verbinden
Restore-Vorschauen mit diesen Transaktionen. Der `BackupRestoreController`
vergleicht die angezeigte Migrationsquelle mit der Serverantwort, hält den
geprüften Plan unveränderlich und verlangt eine ausdrückliche Bestätigung.
Nach jedem Schreibversuch, auch bei verlorener Antwort oder Fehler, ist eine
neue Vorschau erforderlich. Veraltete oder während des Ladens verworfene
Vorschauen und parallele Aktionen werden abgelehnt. Die Tests
`t/28_migration_transport.test.js` und `t/29_migration_controller.test.js`
prüfen den Vertrag mit isolierten Daten und simuliertem FHEMWEB-Transport.
Der Schreibvorgang wird anhand des anschließend erneut gelesenen Live-Stands
verifiziert; bei widersprüchlicher oder fehlgeschlagener Prüfung wird keine
Erfolgsmeldung ausgegeben. Die Bestätigung einer externen Sicherung und eine
tatsächliche FHEMWEB- und Geräteabnahme bleiben Aufgabe des Entwicklers.
Der getrennte, schreibfreie Befehl `get <CMS> version5state` validiert Live
und einen vorhandenen Entwurf als Schema 5 und liefert beide zusammen mit einer
Zustandskennung. Er weist Schema 4, gemischte Formate und beschädigte Daten ab;
die bisherigen Lesewege bleiben unverändert. Die Kennung ist keine Autorisierung.
`get <CMS> layoutformat` liefert für eine validierte Live-Konfiguration die
Layoutkennung 4 (auch für beim Lesen nach Schema 4 migrierte historische
Schemata) oder 5. Der Befehl legt keine Datenverzeichnisse an und verändert
weder Live noch Entwurf; beschädigte, unbekannte oder symbolisch verlinkte
Live-Dateien werden abgewiesen. Er prüft keinen Entwurf und ist nur eine
Momentaufnahme: Die nachfolgende formatspezifische Lese- und Schreib-API muss
den Zustand erneut prüfen und bei zwischenzeitlichem Formatwechsel scheitern.
Der Device-Einstieg fragt diesen Vertrag vor dem Start der Bestandsoberfläche ab.
Format 4 startet wie bisher, Format 5 startet die versionierte Ansicht bzw.
den Editor. Fehlgeschlagene oder unverständliche Antworten werden sichtbar
abgewiesen. Ein altes Backend ohne `layoutformat` benötigt ein
gemeinsames Update von Modul und Assets. Der Legacy-Entwurfsleser prüft bei
vorhandenem Entwurf den Live-Stand erneut und lehnt ungültige oder andere Formate
ab; damit kann ein Formatwechsel nach der ersten Abfrage keinen alten Entwurf
als aktuellen Zustand ausliefern. Für die Wiederherstellung eines beschädigten
Live-Stands bleibt der explizite Restore-Weg erhalten. Wird der Browser-Tab
während des Starts verlassen, wird der angefangene Einstieg nicht fortgesetzt.
Nach einer Rückkehr aus dem Browser-Cache lädt auch die Bestandsoberfläche die
Seite vollständig neu und prüft das Format erneut.
Das vorbereitete Modul `www/fhem-cms/js/fcui-schema5-layout.js` übersetzt
Schema-5-Positionen zwischen den einbasierten Daten und Gridstacks nullbasierten
Koordinaten. Es erhält Inhalte und Seitenreihenfolge, prüft Grenzen sowie
Kollisionen einschließlich der globalen Navigation auf allen Seiten und weist
beim Initialisieren durch Gridstack veränderte Positionen ab. Die Prüfung umfasst
nur den Rastervertrag und ersetzt nicht die vollständige serverseitige
Validierung. Der Device-Einstieg verwendet das Modul für Schema 5.
Inhalte werden erst erzeugt und verbunden, nachdem Gridstack alle Positionen
übernommen hat; ein fehlerhaftes Raster startet keine Widget-Lebenszyklen.
Die bestehende Oberfläche verwendet zur Erzeugung ihrer Widget-Elemente die
gemeinsame `www/fhem-cms/js/widget-factory.js`. Sie erhält die bisherigen
Widget-Typen und Datenzuordnungen und wird auch in der optionalen Widget-Vorschau
genutzt. Sie stellt selbst keine Vorschau-Sicherheitsgrenze dar: Komponenten
können beim Verbinden Timer starten oder Dienste aufrufen; eine spätere Vorschau
muss diese Lebenszyklen und verfügbare Dienste ausdrücklich absichern.
Der vorbereitete Adapter `www/fhem-cms/js/fcui-schema5-widgets.js` verbindet
eine validierte Gridstack-Seite mit diesen Widgets und übernimmt Snapshot-Updates
und das Entfernen des Rasters. Navigation, Dienste und Snapshots werden vom
Aufrufer bereitgestellt; der Adapter führt selbst keine FHEM-Anfragen aus, aber
Widgets dürfen die übergebenen Dienste nutzen. `view-only` ist keine Schreib-
oder Netzwerk-Sperre. Der Adapter wird in der gesondert abgesicherten
Widget-Vorschau und im Schema-5-Device-Einstieg verwendet.
Beim Entfernen einer Diagrammkomponente werden laufende Verlaufsergebnisse
verworfen; beim erneuten Verbinden wird der Verlauf neu angefordert. Das
verhindert die Übernahme verspäteter Antworten nach einem Seitenwechsel.
DbLog- und FileLog-Verläufe werden in begrenzten `BlockingCall`-Workern
abgefragt. Identische laufende Anfragen werden zusammengefasst, erfolgreiche
und fehlgeschlagene Ergebnisse 30 Sekunden zwischengespeichert, und höchstens
vier Worker sowie 32 offene Anfragen gleichzeitig zugelassen. Ein Worker hat
ein Zeitlimit von 20 Sekunden; das Frontend fragt ausstehende Ergebnisse alle
500 ms für maximal 25 Sekunden ab. Die Erkennung protokollierter Readings für
DbLog und FileLog läuft ebenfalls im Worker. Worker erhalten nur validierte
Abfrageparameter und Device-Namen, keine Zugangsdaten.
Widget-Ladezustände verwenden den wiederverwendbaren Statushelfer
`www/fhem-cms/js/widget-status.js`; er stellt Spinner, `aria-busy` und
`prefers-reduced-motion` gemeinsam bereit.
Die Erststart-Erkennung des Einrichtungsassistenten akzeptiert die unveraenderte
Startkonfiguration mit `liquid-glass` sowie den frueheren Standard `dark`.
Ein vorhandener Entwurf oder eine gespeicherte Abschlusskennung verhindert
weiterhin den automatischen Start. `t/15_migration_chain.test.js` prueft die
Erkennung gegen die vom Perl-Backend neu erzeugte Konfiguration;
`t/53_schema5_setup_wizard.html` prueft den Browserablauf mit Liquid Glass (Refs #176).

Der Einrichtungsassistent ergänzt ein Temperaturdiagramm nur, wenn ein
numerischer Istwert vorhanden ist und `logreadings` gespeicherte Daten fuer
das Temperatur-Reading nachweist. Seit Refs #178 entfaellt der zusaetzliche
365-Tage-Serienabruf: DbLog ermittelt mit `getreadings` bereits die tatsaechlich
in der Historientabelle vorhandenen Readings. Der Nachweis ist damit nicht mehr
auf die letzten 365 Tage begrenzt. FileLog nutzt weiterhin den begrenzten
Scan der vorhandenen Erkennung. Pro eindeutigem Temperaturdevice wird nur
die Reading-Erkennung aufgerufen; Geraete ohne numerische Temperatur werden
nicht abgefragt und erhalten keine Temperaturanzeige. Bei `auto` wird DbLog
bevorzugt und andernfalls FileLog verwendet; die ermittelte Quelle wird im
Diagramm festgehalten. Ein nicht geloggtes Reading oder ein Reading ohne
Verlaufsdaten erzeugt kein Diagramm. Fehler bei der Prüfung werden in der
Zusammenfassung sichtbar; Magic zeigt während Vorbereitung und Speichern
„Erstelle die Oberfläche“ mit Spinner und speichert bei fehlgeschlagener
Prüfung keinen Entwurf. Direkt darunter fuellt eine Linie aus 25 Punkten
die bestaetigten Schritte Geraete laden, Temperaturdaten pruefen (mit
Teilfortschritt je Batch), Seiten planen, Layout anordnen und Entwurf speichern.
Erst die Speicherbestaetigung fuellt die letzten Punkte. Die Anzeige besitzt
ARIA-Fortschrittswerte und beachtet reduzierte Bewegung.
Magic laedt das mitgelieferte Strandfoto `www/fhem-cms/images/sunnybeach.jpg` ueber den
validierten Medienupload genau einmal pro Einrichtung in das jeweilige CMS.
Der relative `media/<md5>.jpg`-Pfad wird auf allen Magic-Seiten einschliesslich
Start gespeichert. Die bestehende Medien-Deduplizierung vermeidet doppelte
Bilddateien bei Wiederholung. Leere und gefuehrt erstellte Seiten erhalten kein
Standardhintergrundbild; bestehende CMS werden nicht nachtraeglich umgestellt.
Download-/Uploadfehler verhindern das Speichern des Magic-Entwurfs und werden
sichtbar gemeldet. Scheitert erst das Speichern, bleibt das bereits hochgeladene
Bild als verwaltbares Medium erhalten (Refs #182).
Beim Verlassen der bestehenden Oberfläche werden ausstehende Snapshots und
Ereignisse geschlossener WebSockets verworfen; sie dürfen keine Abonnements
erneut starten. Eine vollständige Umstellung auf den zentralen FCUI-Controller
ist damit noch nicht implementiert.
Ein interner Schema-5-Entwurfsvertrag validiert Live und Entwurf gemeinsam und
verknüpft ihre tatsächlichen Bytes mit einer Zustandskennung. Ein Entwurf wird
nur gegen den unveränderten Stand atomar gespeichert; andere Schemata, ungültige
Entwürfe und veraltete Tabs werden abgelehnt. Dieser Baustein ist nicht als
FHEM-Befehl erreichbar. Interne Publish- und Discard-Bausteine verlangen dieselbe
aktuelle Zustandskennung; Publish sichert den Live-Stand vor der Übernahme.
Wird Live gespeichert, aber der Entwurf kann nicht entfernt werden, wird der
Teilzustand ausdrücklich als Fehler gemeldet. Dies ist noch kein Schutz gegenüber
unkoordinierten externen Dateischreibern und keine öffentliche API.
Der vorbereitete Browserbaustein `www/fhem-cms/js/fcui-schema5-draft.js`
führt jeweils höchstens eine Entwurfsaktion aus und verwendet die Kennung des
zuletzt gelesenen Zustands. Jede Aktion verlangt ausdrücklich die Kennung, auf
deren Stand die Bearbeitung oder Bestätigung beruht; veraltete Dialoge dürfen
auch nach einem lokalen Neuladen keine neueren Änderungen überschreiben.
Nach jedem Schreibversuch sperrt er weitere Aktionen
bis zum bestätigten erneuten Lesen; bei Fehlern, widersprüchlichem Ergebnis oder
verlorener Antwort muss ausdrücklich neu geladen werden. Er vergleicht dabei
Live und Entwurf mit dem erwarteten Ergebnis und gibt nur Kopien aus. Die
Transportfunktionen müssen vom späteren Aufrufer bereitgestellt werden; sie
sind noch nicht öffentlich angebunden. Ein Integrationstest verwendet die echten
internen Perl-Transaktionen auf isolierten Dateien, aber keinen FHEMWEB-Transport.
Ein Raster-Roundtrip wendet Gridstack-Positionen auf den aktuellen Entwurf oder
bei fehlendem Entwurf auf Live an, prüft auch seitenübergreifende Kollisionen der
globalen Navigation und speichert ausschließlich über diesen Entwurfsvertrag.
Bei geänderter Navigationsgeometrie werden deren seitenübergreifende Kollisionen
vorher wie oben beschrieben nach unten aufgelöst.
Widget-Änderungen und explizites Löschen werden ebenfalls auf einer Kopie des
aktuellen Entwurfs vorbereitet und über dieselbe Zustandssperre gespeichert;
unbekannte Seiten oder Widget-IDs beim Löschen werden abgewiesen.
Das Anlegen und Ändern eines Widgets sind ausdrücklich getrennte Aktionen:
Vorhandene IDs dürfen nicht versehentlich überschrieben werden.
Auch die deviceweite Navigation wird nur gegen die beim Öffnen verwendete
Zustandskennung und nach Rasterprüfung aller Seiten als Entwurf übernommen.
Der Controller unterstützt zudem das Anlegen, Umbenennen und Umsortieren von
Seiten sowie das Verschieben von Widgets mit expliziter Zielposition. Dabei
werden Kollisionen und doppelte Widget-IDs abgewiesen. Nur leere Seiten dürfen
gelöscht werden; vorhandene Navigationseinträge für diese Seite werden entfernt.
Dies ist weiterhin nur ein interner Baustein ohne öffentliche Oberfläche.
Der separate Rasterbearbeitungsbaustein `www/fhem-cms/js/fcui-schema5-grid-edit.js`
öffnet ausschließlich gegen die ausdrücklich angegebene aktuelle Zustandskennung
ein Gridstack-Raster mit Textbezeichnungen statt aktiver Widgets. Er prüft beim
Aktivieren, ob alle Positionen unverändert übernommen wurden, und akzeptiert
Speichern nur in der zur Konfiguration passenden 12-/24-/48-/96-/192-Spalten-Ansicht. Der explizite Speicherversuch friert
das Raster ein und nutzt die zustandsgebundene Entwurfsprüfung einschließlich
seitenübergreifender Kollisionen. Nach jedem Versuch bleibt das Raster bis zum
Schließen gesperrt; bei unklarem Fehler ist der Entwurfszustand neu zu laden.
Abbrechen entfernt nur das Raster und speichert nichts. Dieser Baustein ist
nicht an den Device-Einstieg oder eine öffentliche Schreib-API angebunden.
Zusätzlich kann ein Aufrufer eine Position mit ganzzahligen Koordinaten setzen:
Kollisionen werden vorab über alle Seiten geprüft. Verändert Gridstack dabei
weitere Positionen, wird die Bearbeitung gesperrt statt gespeichert.
Der vorbereitete Oberflächenbaustein `www/fhem-cms/js/fcui-schema5-grid-panel.js`
bietet Ziehen und numerische Eingabe sowie ausdrückliches Speichern oder
Abbrechen. Nicht übernommene Eingaben verhindern Speichern und Elementwechsel;
zwischenzeitlich veränderte Positionen müssen erneut geladen werden. Nach einem
fehlgeschlagenen Speicherversuch wird die weitere Bearbeitung gesperrt, und der
Aufrufer erhält beim Schließen einen Hinweis auf das notwendige Neuladen.
Der Baustein benötigt einen vom Aufrufer geladenen Entwurfscontroller und ist
noch nicht an die Device-Oberfläche oder einen öffentlichen Transport angebunden.
Ein automatisierter Test verbindet die Bedienoberfläche über den Controller mit
internen Perl-Entwurfstransaktionen auf temporären Dateien; das DOM und Gridstack
sind dabei Test-Stubs. Ein separater lokaler Browsertest verwendet echtes
Gridstack und einen simulierten Transport. Beide sind kein FHEMWEB- oder
Geräte-Abnahmetest.
Der vorbereitete `Schema5Editor` verbindet die Live-/Entwurfsansicht mit dem
Rasterpanel. Er zeigt an, ob Live oder Entwurf dargestellt wird, beendet vor
der Bearbeitung die bisherigen Live-Abos und lädt nach unklaren Speicherfehlern
den Zustand erneut. Beim Verlassen des Tabs wird die Ansicht beendet; ein
bereits laufender Speichervorgang kann noch abgeschlossen werden, aber kein
verspätetes Ergebnis darf die Oberfläche wieder starten. Bei Rückkehr aus dem
Browser-Cache wird die Seite vollständig neu geladen. Der Editor benötigt
weiterhin einen vom Aufrufer bereitgestellten versionierten Schreibtransport;
er ist nicht im Device-Einstieg registriert und ersetzt weder Migration noch
Restore. Die vorbereitete Seitenverwaltung kann Seiten
anlegen, umbenennen, sortieren und leere Seiten nach Bestätigung löschen.
Widgets lassen sich mit ausdrücklich angegebenem Zielraster auf eine andere
Seite verschieben; Inhalte bleiben erhalten, Kollisionen werden abgewiesen.
Jede Änderung wird getrennt mit Zustandskennung als Entwurf gespeichert;
andere noch nicht gespeicherte Eingaben blockieren die Aktion. Beim Schließen
solcher Eingaben wird nachgefragt. Fehlerhafte oder veraltete Schreibvorgänge
sperren weitere Änderungen bis zum Neuladen. Ein Integrationstest verwendet
echte interne Perl-Transaktionen auf temporären Dateien, während ein lokaler
Browsertest die Oberfläche mit simuliertem Transport prüft.
Der vorbereitete Widget-Dialogvertrag `Schema5WidgetSession` bindet eine
einzelne Aktion an Seite, Widget-ID, Typ, Raster und die beim Öffnen angezeigte
Zustandskennung. Er ersetzt nur die Widget-Speicher- und Löschdienste; die
übrigen vom Aufrufer übergebenen Dienste bleiben unverändert und stellen keine
Sicherheitssperre dar. Mehrfachaktionen und veränderte Identität oder
Rasterposition werden abgewiesen. Beim Schließen wird die Bearbeitung
ungültig; ein bereits begonnener Schreibvorgang darf noch abgeschlossen werden,
sein Ergebnis darf aber die geschlossene Oberfläche nicht erneut öffnen.
Aufrufer müssen dafür auch nach Erhalt des Ergebnisses ihren eigenen
Oberflächen-Lebenszyklus prüfen; ein bereits aufgelöstes Ergebnis lässt sich
durch nachträgliches Schließen nicht zurückziehen.
Fehler und veraltete Dialoge erfordern einen neuen Zustand und eine neue
Dialogsession. Das vorbereitete Widgetpanel verbindet diesen Vertrag mit den
Bestandsdialogen: Widgets der angezeigten Seite können angelegt, bearbeitet und
nach der jeweiligen Dialogbestätigung gelöscht werden. Neue Widgets erhalten
eine auf der Seite eindeutige Widget-ID und eine freie Startposition unterhalb des bestehenden
Rasters; wenn dort kein Platz bleibt, wird das Anlegen sichtbar abgewiesen.
Der Rastereditor kann die Position später ändern. Während des Dialogs werden
die Widget-Kachel und Geräteaktionen über `setCommand` und `setTarget` gesperrt;
andere übergebene Dienste bleiben verfügbar und sind keine allgemeine
Sicherheitsgrenze. Laufende Schreibvorgänge sperren den Dialog und dürfen bei
Tabende zwar abgeschlossen werden, aber die Ansicht nicht wieder öffnen.
Die Tests verwenden auch interne Perl-Transaktionen auf temporären Dateien.
`t/34_thermostat_device.html` prüft den Gerätewechsel im echten Thermostat-Dialog
mit synthetischen Geräten (Refs #105): exakte Kanalwahl per Klick und Tastatur,
neue Readings und Setter, Speichern/Wiederöffnen, Abbruch und Hauptgeräte samt
Kanälen. Reproduzierbar aus dem Repository-Root mit
`python3 -m http.server 8765 --bind 127.0.0.1` und Chrome
`--headless=new --virtual-time-budget=4000 --dump-dom http://127.0.0.1:8765/t/34_thermostat_device.html`.
Erwartet wird `data-result="pass"` mit `{"checks":46}`; der Test schreibt
nicht nach FHEM und ersetzt keine Geräteabnahme.
Ein lokaler Browsertest öffnete alle zwölf Bestandsdialoge und prüfte Anlegen,
Abbrechen und HTML-Speichern mit simuliertem Transport. Das Panel ist noch nicht
mit dem Device-Einstieg oder einem öffentlichen Schreibtransport verbunden.
Das vorbereitete Navigationspanel bearbeitet Ausrichtung sowie optionale
Beschriftungen und Pixelgrößen der Seiteneinträge. Die Rasterposition bleibt
unverändert; sie wird getrennt im Rastereditor bearbeitet. Nicht gespeicherte
Eingaben erfordern beim Schließen eine Bestätigung. Gespeichert wird über die
angezeigte Zustandskennung; ein Fehler sperrt die Bearbeitung bis zum Neuladen.
Ein Test nutzt echte interne Perl-Entwurfstransaktionen auf temporären Dateien.
Das vorbereitete Darstellungspanel speichert Theme und Rahmenanzeige über den
zustandsgebundenen Entwurfsvertrag. Nicht geänderte optionale Werte bleiben
unverändert, und nicht gespeicherte Eingaben erfordern eine Bestätigung beim
Schließen. Der Editor zeigt die Einstellungen des angezeigten Live- oder
Entwurfsstandes an und stellt vorherige Darstellungsattribute beim Stoppen oder
Verlassen wieder her. Auch hier sperren unklare Fehler bis zum Neuladen;
isolierte Tests prüfen echte Perl-Transaktionen und das Verwerfen des Entwurfs.
Der vorbereitete Editor bietet
das ausdrückliche Veröffentlichen und Verwerfen eines angezeigten Entwurfs
nach einer Bestätigung und gegen dessen Zustandskennung. Verlorene Antworten
und veraltete Zustände sperren beide Aktionen bis zum ausdrücklichen Neuladen.
Ein Integrationstest prüft diese Abläufe mit echten internen Perl-Transaktionen
und bytegenauem Live-Backup in einem temporären Verzeichnis; FHEMWEB und DOM
werden dabei simuliert.
Ein lokaler Browsertest mit echtem Gridstack hat Ziehen und Speichern gegen
einen simulierten Transport geprüft; der automatisierte Integrationstest nutzt
isolierte Perl-Transaktionen und Gridstack-Stubs. Beides ersetzt keinen
FHEMWEB- oder Geräte-Abnahmetest.
Der Entwurfscontroller selbst bietet weder eine Oberfläche noch einen
öffentlichen Schreibweg.
Der vorbereitete Transport `fcui-schema5-transport.js` und der interne
Perl-Vertrag `FHEMCMS_Version5DraftCommand` vereinbaren eine getrennte
`version5draft`-Aktion mit Zustandskennung und Base64-JSON für Speichern sowie
zustandsgebundenes Veröffentlichen und Verwerfen. Der interne Vertrag prüft
Parameter, Größe, kanonisches Base64 und JSON und verwendet die bestehenden
Transaktionen. Ein Test verbindet den echten FHEM-Client über einen simulierten
FHEMWEB-Transport mit diesen internen Perl-Funktionen auf isolierten Dateien,
einschließlich veralteter Zustände, verlorener Antworten und Live-Backup.
Die vorbereitete Factory `createSchema5Editor` verbindet den Editor mit diesem
Transport und verlangt getrennte Clients für Entwurf und Live-Abonnements.
Beide müssen auf denselben FHEMWEB-Endpunkt und dasselbe CMS-Device zeigen.
Die gemeinsamen Widgetdienste werden für Altbestand und vorbereiteten
Schema-5-Editor über `widget-services.js` zusammengestellt. Die Factory stellt
ohne eigene Dienstauswahl Geräte-, Icon-, Medien-, Verlaufs- und Aktionsdienste
bereit; direkte Widget-Speicheraufrufe außerhalb der Dialogsession werden
abgewiesen. Geräte- und Iconlisten werden wie im Bestand zwischengespeichert;
fehlgeschlagene Leseversuche können wiederholt werden.
Ein weiterer Integrationstest verbindet die Editorbedienung mit FHEM-Client,
simuliertem FHEMWEB und internen Perl-Transaktionen auf isolierten Dateien;
er prüft unter anderem veraltete Tabs, Bestätigungsabbruch, Antwortverlust
nach Veröffentlichung und ein bytegenaues Backup. DOM und Gridstack sind
dabei Stubs, keine vollständige Browser- oder FHEMWEB-Abnahme.
Der Set-Befehl `version5draft` ist registriert; die Tests ersetzen keine
Prüfung mit echtem FHEMWEB und vollständiger Oberfläche.
Der vorbereitete `Schema5LivePage`-Baustein verwaltet für eine Seite Snapshots
über den bestehenden FHEMWEB-Client: Inform-Hinweise und Wiederverbindung lösen
einen gebündelten Refresh aus, alle 30 Sekunden wird zusätzlich abgefragt.
Kanalnamen werden nach einem Snapshot neu abonniert; fehlgeschlagene Abfragen
zeigen den Fehler und behalten bekannte Werte mit Veraltungszeitpunkt.
Nach dem Stop werden Timer, Abos und verspätete Ergebnisse verworfen.
Der Baustein benötigt einen eigenen Client, da dessen Subscription beim Wechsel
und Stop ersetzt beziehungsweise abgemeldet wird.
Der Live-Baustein wird von der vorbereiteten `Schema5View` mit Raster, Widgets
und bestehendem Hash-Seitenrouting verbunden. Beim Seitenwechsel beendet sie
zuerst das alte Abo und Raster; verspätete Ergebnisse dürfen die neue Seite
nicht verändern. Fehler und veraltete Werte werden sichtbar angezeigt. Die
Ansicht beendet beim `pagehide` auch Widget-Lebenszyklen und Abos. Nach einer
Wiederherstellung aus dem Browser-Cache veranlasst sie ein vollständiges
Neuladen, damit keine möglicherweise veraltete Formatkonfiguration weiterläuft.
Dieser Mechanismus ist bisher nur mit synthetischen Browserereignissen getestet.
Die Ansicht erhält einen exklusiven Client und Widget-Dienste vom Aufrufer; sie ist
keine Schreibsperre. Beide Bausteine werden nur im synthetischen Bibliothekstest
verwendet, nicht im Device-Einstieg oder in der schreibfreien Migrationsvorschau.
Sie sind weder eine vollständige Oberfläche noch der angestrebte zentrale
Pub/Sub-Controller.
Ein Integrationstest verbindet den echten Perl-Lesevertrag über den
FHEM-Client mit dieser Ansicht und prüft auf isolierten Dateien getrennte
Live- und Entwurfsdaten sowie unveränderte Quelldateien. Gridstack, DOM und
Gerätesnapshots sind dabei Test-Stubs; ein echter FHEMWEB- oder Browsertest
ist dies nicht.
Ein weiterer Integrationstest führt auf isolierten Testdateien Vorschau,
interne Migration und Neustart, versioniertes Lesen und Anzeigen, Entwurf,
Publish und formatübergreifenden internen Restore als zusammenhängende Kette
aus. Er prüft alte Schreibbefehle und veraltete Zustandskennungen, beide
Platzhaltervarianten, Medienbytes und Backup-Inhalte. Die internen
Schreibfunktionen werden dabei nur vom Test direkt aufgerufen; sie sind nicht
als FHEM-Befehle freigeschaltet. DOM, Gridstack, Gerätesnapshots und Transport
bleiben Test-Stubs; dies ersetzt weder eine vollständige Oberfläche noch
die Abnahme auf einer gesicherten FHEM-Testinstanz.
Die bisherigen Schreibbefehle prüfen vor Änderungen die Schema-Version von
Live- und gegebenenfalls Entwurfsdatei. Bei einem unbekannten Format lehnen sie
auch Verwerfen und Restore ab, statt Daten mit einem älteren Client zu ersetzen.
Bei beschädigtem JSON bleiben explizites Verwerfen und Restore möglich; der
Vorgang wird protokolliert. Diese Sperre ersetzt weder eine versionierte API
noch den Schutz bei einem Rollback auf älteren Backend-Code.

Das ist kein Nachweis einer vollständigen FHEMWEB-Autorisierung, Migration oder
Geräteabnahme. Insbesondere Testinstanz-Rechte, CSRF, externer Ressourcenzugriff,
Verlustfreiheit und Rollback sind vor Einsatz auf der Referenzumgebung zu prüfen.

#### FCUI-Build-Grundlage

Für die Entwicklung werden Node.js 24–26 und npm benötigt, auf dem FHEM-Server
und im Browser dagegen nicht. Nach `npm ci --ignore-scripts` erzeugt `npm run
build` aus den durch `package-lock.json` festgelegten Abhängigkeiten das lokale
ESM-Bundle `www/fhem-cms/js/fcui-runtime.js`, das Gridstack-CSS und die
Lizenzhinweise `www/fhem-cms/FCUI-LICENSES.txt`. `npm run build:check` prüft,
ob die eingecheckten Dateien genau diesem Build entsprechen. Externe Importe
werden beim Build abgewiesen; eingebettete Data-URLs sind erlaubt.
Die Controls-Generierung nimmt die Dateien auf, und das bestehende Cache-Token
berücksichtigt JavaScript und CSS. Bibliotheks-Updates erfolgen bewusst durch
Versionsänderung, erneuten Build und Prüfung; sie werden nicht zur Laufzeit
aus einem CDN geladen. Für das generierte JavaScript deaktiviert
`.gitattributes` die Prüfung auf Zeilenend-Leerraum: Das Bundle enthält
Leerraum innerhalb von Template-Literalen, der nicht entfernt werden darf.

Dies ist lediglich die Build-Grundlage: Der bisherige Einstieg lädt die neuen
Dateien noch nicht. FCUI-Oberfläche, Versionsvertrag und browserseitige
Integration werden in den Folgeaufgaben umgesetzt und geprüft.
Die separat aufrufbare Seite `fhem-cms/examples/fcui-check.html` prüft das
Laden der lokalen Bibliotheken mit Lit und einem 12-Spalten-Gridstack-Raster
und zeigt Ladefehler an. Zusätzlich prüft sie alle zwölf Widgettypen mit
künstlichen Snapshots, beide Platzhalterformen, die Aktualisierung und eine
explizit gesperrte Testaktion im Schema-5-Widget-Adapter. Der Live-Seitenbaustein
aktualisiert die Widgets dabei mit einem künstlichen Client; die vorbereitete
Ansicht prüft einen Seitenwechsel mit synthetischen Daten. Die verwendeten
Dienste sind Test-Stubs. Sie sendet keine FHEM-Befehle und verändert keine
CMS-Daten. Sie ersetzt nicht die Prüfung der später integrierten Oberfläche.

### Sicherung und Regression vor Umbauten

Vor Tests mit Änderungen an einer ausdrücklich freigegebenen **Testinstanz**
den vollständigen Device-Datenordner einschließlich Live-Konfiguration,
Entwurf und Backups sowie den Device-Medienordner extern und geschützt sichern.
Zusätzlich installierte Modul- und gemeinsame Frontend-Dateien samt Version sichern;
auch FHEM-Konfiguration und weitere benötigte Daten müssen nach dem Backup-Verfahren
des Betreibers gesichert werden. Ein Git-Tag enthält keine dieser Nutzerdaten.
Sicherung auf Vollständigkeit und Lesbarkeit prüfen und eine Wiederherstellung
zuerst auf einer isolierten Testkopie erproben. Kein `purge` auf Nutzerdaten.

Für einen Rollback das gesicherte Modul und die passenden gemeinsamen Assets
gemeinsam mit der **zu diesem Stand passenden** Daten- und Mediensicherung auf
einer isolierten Testinstanz wiederherstellen, FHEM neu starten und das Ergebnis
prüfen. Neuere Daten nicht ungeprüft mit altem Code öffnen oder überschreiben;
aktuellere Änderungen vorher separat sichern. Der Tag ermöglicht den Abruf des
Quellstands, ersetzt aber weder installierte Dateien noch eine Datensicherung.
Die konkrete Durchführung auf einem FHEM-System und die Freigabe erfolgen mit dem
Betreiber; die Wiederherstellung ist hier noch nicht praktisch nachgewiesen.

Für die Regression werden künstliche, nicht personenbezogene Testdaten benötigt:

1. **Live-Konfiguration:** Schema 4 mit mindestens zwei Seiten und Navigation,
   sämtlichen zwölf obigen Widgettypen und 48-Spalten-Randpositionen, darunter
   eine nicht durch vier teilbare Spalte und Breite. Ein Textbaustein enthält
   `{{TestThermostat:temperature|round(1)}}` im formatierten Text; freies HTML
   enthält diesen Textplatzhalter und ein Element mit `device` und `reading`.
   Ein weiteres Reading stammt aus einem Testkanal; Medienreferenzen zeigen auf
   künstlich erzeugte Testbilder. Testgeräte und Kommandos müssen auf der
   isolierten Testinstanz existieren.
2. **Entwurf und Backup:** Ein Entwurf mit einer gegenüber Live sichtbar
   geänderten Seite und ein Backup des ursprünglichen Live-Stands. Live und
   Entwurf müssen nach erneutem Laden unterscheidbar bleiben.
3. **Grenzfälle:** Gültige Schema-1-, -2- und -3-Beispiele sowie ungültiges JSON,
   unbekannte Felder und ein zu großes Dokument. Keine produktiven Daten oder
   echten personenbezogenen Inhalte ins Repository übernehmen.

Für spätere automatisierte Regressionstests ist folgender Umfang festgelegt:

| Prüfung | Vorgehen und erwartetes Ergebnis |
|---|---|
| Schema und Layout | Aktive Ansichten verwenden Schema 5–7; Schema 4 startet keinen Editor. Ungültige oder gemischte aktive Formate werden erkennbar abgewiesen. |
| Entwurf und Veröffentlichung | Live und abweichenden Entwurf lesen; Vorschau zeigt Entwurf, Ansicht Live. Veröffentlichen übernimmt den Entwurf und erzeugt ein Live-Backup. Fehlgeschlagenes Speichern oder Publish darf Live nicht überschreiben. |
| Backup und Restore | Auf isolierter Testkopie einen bekannten Live-Stand sichern, verändern und per Restore zurückholen; Werte und Medienreferenzen stimmen wieder, ein bestehender Entwurf bleibt unverändert. |
| Browser und Bindings | Beide Seiten und alle Widgets rendern; beide Platzhaltervarianten inklusive Filter zeigen dieselben erwarteten Testwerte, Änderungen aktualisieren sich. Seitenwechsel und Entfernen räumen Abos auf; Offline/Fehler und Wiederverbindung sind sichtbar. |
| Sicherheit | Unzulässiges HTML und Schemafelder werden serverseitig abgelehnt; Daten erscheinen nur als Text. Session-/CSRF- und Rechtefehler sowie unerlaubte Befehle werden erkennbar behandelt. |

Repräsentative synthetische Backend-Testbeispiele sind in
`t/01_fhemcms.t`, `t/03_refactoring_migration.t` und `t/92_schema6_persistence.t` enthalten.
Automatisierte Browserprüfungen sind noch nicht erstellt; der Plan ist kein
Nachweis einer erfolgreichen Geräteprüfung.

Basisprüfung für das Backend: `prove t/01_fhemcms.t` aus dem Repository-Root.
Am 08.11.2026 lokal bestanden: 363 Tests; dabei wird ein temporäres FHEM-Umfeld
mit Stubs verwendet, keine echte FHEM-Instanz. Die Tests decken unter anderem
Schema-Validierung, Entwurf/Publish und Restore ab; sie ersetzen keine
Browser-, Berechtigungs-, Geräte- oder vollständigen Migrationsprüfungen.

Manuelle Abnahme auf einer freigegebenen isolierten Testinstanz mit zuvor
geprüfter Sicherung:

1. Live-Seiten und alle Widgets öffnen; Navigation, Randpositionen, Medien und
   beide Platzhaltervarianten mit den erwarteten Werten vergleichen.
2. Entwurf ändern und speichern: Live bleibt unverändert, Vorschau zeigt den
   Entwurf. Nach Veröffentlichen und Neuladen ist der Entwurf Live; nach Restore
   entspricht Live wieder dem gesicherten Stand.
3. Test-Reading ändern, Netzwerkverbindung unterbrechen und wiederherstellen:
   Aktualisierung, sichtbarer Offline-/Fehlerzustand und erneuter Datenstand
   müssen erkennbar sein. Schreibaktionen nur an freigegebenen Testgeräten prüfen.
4. Touch, Tastatur und Fokus sowie die Performanceziele mit 20 Widgets prüfen:
   höchstens 2 Sekunden bis bedienbar und höchstens 500 ms bis zur sichtbaren
   Reading-Änderung. Bedingungen, Messwerte und Abweichungen protokollieren.

**Referenzumgebung:** Schwerpunkt sind aktuelle Apple-iPhones und iPads mit ihren
jeweiligen aktuellen Betriebssystemen sowie Firefox, Safari, Edge und Chrome auf
macOS. Die genaue Geräteauswahl und Browser-/Betriebssystemversionen werden beim
Test dokumentiert; konkrete Modelle sind noch offen. FHEM ist in der aktuellen
stabilen Version zu prüfen; verwendete FHEM-Version und Plattform werden beim
Test festgehalten. Die unten beschriebene breitere Browsermatrix bleibt bestehen.
Ohne dokumentierte Durchführung und Messwerte ist keine Geräteabnahme erfolgt.

## Widget- und Seitenduplizierung sowie Vorlagen (Refs #143)

Die Seitenverwaltung dupliziert Seiten als Entwurf mit neuer Seiten-ID und
unverändertem Widgetinhalt/Layout. Im Bearbeitungsmodus dupliziert jedes Widget
als Entwurf mit neuer ID und einer kollisionsfreien Rasterposition. Die
gemeinsame `insertWidget`-Transaktion verwendet dieselbe ID-/Rasterlogik auch
für Vorlagen; Live-Konfiguration wird dabei nicht verändert.

Vorlagen liegen dauerhaft und getrennt je CMS-Device in
`fhem-cms-data/<Device>/blueprints.json`. `get/set
<CMS> version5blueprints` verwenden eine SHA-256-Zustandskennung gegen
überschriebene Änderungen. Die FHEM-Seite begrenzt die Datei auf 1 MiB und
100 Vorlagen, validiert jedes Widget gegen das Schema-5-Widgetformat und
schreibt atomar. Vorlagen enthalten nur den Widgetinhalt; beim Einfügen werden
ID und Rasterposition neu vergeben und der Eintrag zunächst als Entwurf
gespeichert.

Bei Vorlagen mit Device-Bezug kann ein Quell-Device auf ein Ziel-Device
abgebildet werden. Unterstützt werden Schemafelder `device`/`devices`,
`{{Device:reading}}`, Freies-HTML-Attribut `device="Device"` und
`data-cms-class`-Bedingungen. Bei mehreren Quell-Devices muss eines zum Ersetzen
gewählt werden; andere Gerätebezüge bleiben bestehen. Die Umstellung arbeitet
auf einer Kopie der Vorlage.

Offline-/Browserregressionen: `perl t/08_schema5_blueprints.t`,
`t/59_page_duplicate.html` und `t/67_blueprints.html`; der gemeinsame
Browserläufer ist `node --test t/35_schema5_scaling.test.js`.

## Widgets automatisch anordnen (Refs #115)

Der Schema-5-Editor ergänzt unter Bearbeiten den Punkt
`Widgets automatisch anordnen`. Die explizite Aktion arbeitet ausschließlich auf
der aktuellen Seite und verwendet den vorhandenen Entwurf, sonst Live als
Vorlage. `arrangeSchema5Widgets` im gemeinsamen Layoutmodul validiert zunächst
die gesamte Konfiguration. Leicht versetzte Widgets werden zu Lesezeilen
gruppiert: Ausgehend vom obersten Widget wird ein Nachbar aufgenommen, wenn
sich sein Höhenbereich und das gemeinsame vertikale Schnittintervall der
Gruppe mindestens zur Hälfte des kleineren Bereichs überdecken. Das Intervall
wird nach jeder Aufnahme auf den gemeinsamen Schnitt begrenzt; ein hohes
Widget verbindet daher keine getrennten Zeilen transitiv. Innerhalb einer
Lesezeile gilt links nach rechts, danach folgt die nächste Gruppe.
Widgets werden ohne Größenänderung am ersten freien Rasterplatz von oben
nach unten und links nach rechts platziert. Die globale Navigation bleibt ein unveränderliches
Hindernis. Ein monotoner Zeilen-/Spalten-Cursor verhindert, dass spätere Widgets
vor frühere rutschen; dadurch sind einzelne Lücken zugunsten der Leserichtung
beabsichtigt. Bei einem Umbruch beginnt die nächste Ergebniszeile frühestens
unter sämtlichen bereits platzierten Widgets. So bleiben auch gemischte Höhen
visuell zeilenweise und ein erneuter Aufruf idempotent.
Kandidatenzeilen sind die Cursorzeile, diese Umbruchzeile und Hindernisunterkanten;
bei Kollisionen wird zur rechten Hinderniskante gesprungen statt jede Rasterzelle
einzeln zu prüfen. Die Grenze bleibt 1000 Zeilen; fehlender Platz wird sichtbar
abgewiesen, nie durch Größenänderung oder Weglassen von Widgets kaschiert.

Die Arrayreihenfolge und sämtliche Inhalte bleiben erhalten. Die Funktion
mutiert keine Eingabe und validiert das Ergebnis mit `applySchema5GridItems`.
Da die Navigation unverändert bleibt, wird kein seitenübergreifender Reflow
ausgelöst. Die Speicherung nutzt unverändert `#saveLayout`, Controller und
zustandsgebundene Entwurfstransaktion einschließlich Schreibsperre, Rücklesen und
Neuladepflicht bei unklaren Schreibfehlern. Leere/kompakte Seiten sind No-ops.
Es gibt keine automatische Anordnung beim Laden, bei Browsergrößenänderungen
oder beim Veröffentlichen.

Prüfung: `node --test t/10_schema5_layout.test.js t/19_schema5_editor.test.js
t/26_schema5_editor_transport.test.js t/35_schema5_scaling.test.js` sowie
`node scripts/build-fcui.mjs --check` und `perl -c FHEM/01_FHEMCMS.pm`.
Die Layouttests prüfen alle fünf Rasterdichten, Navigation als Hindernis,
gemischte Größen, leicht versetzte Lesezeilen und hohe Widgets ohne transitive
Zeilenverknüpfung, Leserichtung statt Arrayreihenfolge, 200 Widgets,
Idempotenz, Leerseiten, Zeilengrenzen und Perl-Validierung.
Der Editor-Lebenszyklustest speichert die Anordnung mit echten Perl-Routinen
auf isolierten temporären Dateien und prüft unveränderte Live-Daten.
`t/43_auto_arrange.html` prüft mit echtem Gridstack bei 12/48/192 Spalten
Menü, aktuelle Seite, Atomarität, Doppelklicksperre, gerenderte Positionen,
unveränderte Größen/Inhalte und andere Seiten, erneutes Anordnen, Neustart
und sichtbare Schreibfehler. Keine produktiven CMS-Daten werden verändert.

## SolarFlow-Titelbereich (Refs #117)

`cms-solarflow` legt Titel und SVG im normalen vertikalen Flexfluss an.
Der Titel ist nicht mehr absolut über dem Diagramm positioniert, sondern
belegt seine tatsächliche Höhe einschließlich Abstand. Das SVG erhält mit
`flex: 1 1 0`, `height: 0` und `min-height: 0` ausschließlich die Resthöhe.
`preserveAspectRatio="xMidYMid meet"` bleibt erhalten, sodass keine
Leistungsstationen verzerrt werden. Der versteckte Titel belegt keinen Platz,
Konfigurationsknopf und Screenreadertext bleiben unabhängig positioniert.

`t/45_solarflow_sizing.html` prüft 868 Browserassertionen für sieben breite,
hohe, quadratische und kleine Maße, alle drei Titelausrichtungen,
ein-/ausgeblendeten Titel sowie mit/ohne `view-only`. Geprüft werden
tatsächliche Titel-/SVG-Rechtecke und transformierte Stationskoordinaten,
Inhaltsgrenzen, Leistungstext und unveränderte Konfiguration. Zusätzlich
werden echte Gridstack-Widgets in Bearbeitung und responsiver Ansicht bei
12/48/192 Spalten eingebettet; der Titel darf das Diagramm in keiner
Variante überlagern. Der vorhandene Chrome-Runner führt die Fixture aus.

## Einheitenauswahl für Platzhalter (Refs #116)

Der gemeinsame `placeholder-picker.js` bietet ein freies Einheitenfeld mit
Vorschlagsbuttons für
Textbaustein und freies HTML, einschließlich Attribut-Schreibweise.
Sie erzeugt ausschließlich den bestehenden letzten Filter `suffix( Einheit)`;
kein neues Schemafeld, keine Migration und keine Umrechnung.
Ein abschließender Suffix mit führendem Leerzeichen wird beim Öffnen, manuellen
Filterändern oder Preset-Klick erkannt und beim Einheitenwechsel ersetzt.
Andere Filter bleiben erhalten; Suffixe ohne führendes Leerzeichen und nicht
abschließende Suffixe werden nicht umgeschrieben. Leeren des Einheitenfelds
entfernt nur den erkannten letzten Einheitensuffix. Auch eigene Einheiten
werden erkannt; maximal 16 Zeichen ohne Steuerzeichen und Filter-/HTML-Syntax.
Filter-Presets werden vor dem abschließenden Einheitensuffix eingefügt, damit
nachträgliches Runden die Einheit nicht wieder entfernt. Ein Einheitenpreset
ersetzt eine bereits ausgewählte Einheit.
Filter leeren setzt auch die Einheit zurück. Vorschau, Validierung und
Ergebnis verwenden denselben Filtertext und die vorhandene Filter-Allowlist.
Vorschlagsbuttons werden über DOM-Elemente ohne HTML-Interpolation erzeugt.
Vorhandene Richtextchips und deren Formatierung/Safari-Auswahlpfad bleiben
unverändert; sie transportieren den Filter schon beim Öffnen/Bearbeiten.

`t/44_placeholder_units.html` prüft 384 Browserassertionen für alle angebotenen
Einheiten, Vorschau, Wechsel ohne Duplikate, Entfernen, Rundungsfilter, eigene
Suffixe, manuelle Filter/Preset-Synchronisierung, Leeren, Validierungsfehler,
Abbrechen und Wiederöffnen. Beide Schreibweisen werden nach Bereinigung mit
dem echten Template-Renderer auf den erwarteten Text geprüft. Ein echter
Shadow-DOM-Texteditor fügt einen Readingchip mit Einheit ein, serialisiert
ihn, rendert seinen Wert und ändert die Einheit beim Wiederöffnen.
Der bestehende Chrome-Runner `t/35_schema5_scaling.test.js` führt die Fixture aus.

### Verbindliche Einheitenfelder aller Widgets (Refs #118)

Die führende Vorgabe für bestehende und neue Widgets steht in
[Styleguide §5.3](./entwicklerdoku_und_styleguides.md#53-einheiteneingaben-freitext-mit-vorschlagsbuttons-verbindlich):
freies Textfeld plus umbrechende Vorschlagsbuttons wie beim Wert-Widget.
`js/unit-input.js` teilt Liste, DOM-Buttons und CSS zwischen Wert, Diagramm,
Tabellenzeilen, Tabellensumme und Platzhalterdialog. Keine parallelen
Vorschlagslisten hinzufügen. Der Hilfsbaustein ändert nur den Feldwert und
sendet `input`/`change`, niemals `submit`; Beschriftung und Validierung
verbleiben beim jeweiligen Formular.

Die Tabelle verwendet nun ebenfalls direkt das freie Einheitenfeld. Die
Checkbox `sumUnitAuto` ist ausschließlich UI-Zustand:
aktiv = kein `sumUnit` im bestehenden Schema, inaktiv = Feldwert in
`sumUnit`, einschließlich explizit leerem String. Dadurch bleiben automatische
Übernahme, eigene und ausdrücklich fehlende Summeneinheit unterscheidbar.
Zeileneinheiten bleiben optional; leere Eingabe lässt das Feld weg.
Keine Schemaänderung und keine Migration.

`t/46_unit_inputs.html` prüft 998 Browserassertionen: gemeinsame Vorschläge,
korrekte Zielzuordnung und Ereignisse ohne Formularübermittlung, CSS-Maße,
Light/Dark, eigene Einheit, Leeren, Speichern/Wiederöffnen und sichtbare
Validierungsfehler in Wert, Diagramm und Tabelle. Summenautomatik, explizit
leere Summeneinheit und eigene Zeileneinheit werden getrennt geprüft.
Auch dynamisch hinzugefügte Zeilen haben unabhängige Vorschlagsbuttons und
behalten ihre Einheiten bei einem Wechsel des Device-Modus.
Die bestehende Browserregression führt beide Einheiten-Fixtures aus.
SolarFlows W/kW-Auswahl bleibt bewusst begrenzt, weil sie eine Umrechnung
steuert und keine frei wählbare Beschriftung ist.

## Richtext-Auswahl in Safari (Refs #114)

Der Texteditor liegt im Shadow-DOM. Safari/WebKit unterstützt dort kein
`shadowRoot.getSelection()`; die bestehende `getComposedRanges`-Behandlung
liest deshalb die tatsächlichen Endpunkte. Zum Wiederherstellen vor
Formatierung und nach Einfügungen wird `Selection.setBaseAndExtent` verwendet.
`removeAllRanges` gefolgt von `addRange` verliert in WebKit die Shadow-Auswahl
vollständig, obwohl der zuvor gespeicherte Range gültig ist. Der Fehler wurde
mit echtem WebKit und einem Maus-Klick auf Fett reproduziert.

`t/42_richtext_selection.html` prüft im modalen Shadow-DOM vorwärts/rückwärts
markierten Text, Fett/Kursiv/Unterstreichen, aufeinanderfolgende Befehle,
Formatierung entfernen, Text-/Hintergrundfarbe nach Input-Fokus, Links nach
URL-Fokus, Einfügen am kollabierten Cursor sowie Platzhaltereinfügung und
Cursorposition nach dem überlagerten Suchdialog. Es prüft sowohl die native
Shadow-Auswahl (wo verfügbar) als auch ausdrücklich den Composed-Range-Pfad.
Der Chrome-Runner `t/35_schema5_scaling.test.js` führt die 85 Prüfungen aus.
Für die WebKit-Gegenprüfung dieselbe Fixture mit einem vorhandenen
Playwright-WebKit öffnen und `#result[data-result="pass"]` erwarten; keine
echte FHEM-Instanz erforderlich. Lokaler Rot/Grün-Nachweis: Die alte
Range-Wiederherstellung scheitert bereits an der ersten Fett-Prüfung,
die korrigierte Variante besteht alle 85 Prüfungen.

## LinkWidget: Gesamtfläche und Rasterbilder (Refs #148, #70)

Veröffentlicht mit Version 1.9.0:
Beim Speichern des LinkWidget-Dialogs bestimmt der Draft-Controller die Außenmaße
aus dem belegten Rechteck aller inneren Linkkacheln. Neue Widgets verwenden
`gridColumns / 12`; ein sichtbarer Widgettitel ergänzt eine innere Höheneinheit.
Bei Updates liefert ausschließlich der aktuelle Controller-Snapshot das
Referenzwidget. Breite und Höhe werden getrennt mit
`alte Außenbreite / alte belegte Innenbreite` bzw.
`alte Außenhöhe / (alte belegte Innenhöhe + alte Titelzeile)` skaliert.
Die neuen Außenmaße werden auf ganze Rasterfelder gerundet (mindestens eins).
Unveränderte belegte Flächen behalten dadurch manuell gewählte Außenmaße,
auch bei 96 Seitenspalten und einem vollen inneren 12-Spalten-Raster.
Eine Titeländerung berücksichtigt den alten und neuen Sichtbarkeitszustand.
Außenposition und innere Anordnung bleiben unverändert.
Leere Randspalten/-zeilen entfallen nur in der Darstellung. Bestehende
Konfigurationen bleiben lesbar. Änderungen der belegten Linkfläche passen die
Außenmaße erst beim Dialogspeichern an. Layoutänderungen allein lösen keine
Größenanpassung aus und bilden danach den neuen Referenzmaßstab.
Bei Platzbedarf öffnet der Linkdialog vor dem Schreiben eine Vorher-/Nachher-
Vorschau der Seite und benennt/markiert die betroffenen Widgets.
`Schema5DraftController.previewWidget` berechnet den Plan auf einer Kopie:
LinkWidget und Navigation bleiben fest; andere Widgets derselben Seite werden
mit dem vorhandenen `moveBelowCollisions` in alter Zeilen-/Spaltenreihenfolge
nur bei Bedarf nach unten verschoben. Kaskaden werden vollständig angezeigt.
Inhalte, Breite/Höhe und horizontale Position bleiben erhalten; andere Seiten
werden nicht angefasst. Ohne nötige Nachbarverschiebung speichert der Dialog direkt.
Erst **Platz schaffen und speichern** übergibt den bestätigten Plan.
`saveWidget` berechnet ihn gegen den aktuellen Token erneut und verlangt exakte
Übereinstimmung einschließlich Widgetdaten, Außenmaßen und Vorher-/Nachher-
Geometrie. Geänderte Daten verlangen eine neue Vorschau. Die Übernahme erfolgt
zusammen in einer atomaren Entwurfstransaktion, niemals direkt nach Live.
Zurück zur Linkbearbeitung erhält Eingaben/Bilder; Abbrechen schreibt nichts.
Ohne Bestätigung verhindern Kollisionen weiterhin das Schreiben.
Seiten-/Höhengrenzen und eine Kollision mit der festen Navigation bleiben Fehler.
Vor Schreibbeginn erkannte Link-Layoutfehler werden
als `WidgetLayoutError` gemeldet. Die Session bleibt nur für diesen Fehlertyp
aktiv; Linkdialog, Eingaben und GridStack bleiben zum Korrigieren, erneuten
Speichern oder Abbrechen bestehen. Der Controller behält Zustand und Token,
weil kein Transport gestartet wurde. Tatsächliche Schreibfehler, veraltete
Tokens und Identitätsfehler beenden die Session weiterhin wie bisher.
Abbrechen schreibt keine Änderungen.

Das Bearbeitungsraster zeigt ausgewählte lokale Bilder unmittelbar als
Kachelhintergrund. Entfernen und Wiederöffnen führen diese Vorschau nach;
Griff und Kachelauswahl behalten einen kontrastierenden Hintergrund.

Prüfungen: `t/48_link_widget.test.js` deckt Grenzen, Titel, alle fünf Dichten,
Hinzufügen/Entfernen/Skalieren und abgewiesene Kollisionen ab. Die Regression
mit 96 Spalten, drei 4×4-Links, Außenmaß 40×23 und seitlichem/unterem Nachbarn
prüft unverändertes Speichern und einen vierten Link: echte vertikale Kollision
behält Eingaben, vier manuell auf 3×4 verkleinerte Links lassen sich in derselben
Zeile und Session ohne Nachbaränderung speichern. Zusätzliche Tests prüfen
bestätigtes Wachstum mit Kaskaden, Vorschau ohne Schreibzugriff, Zurück/Abbrechen,
veränderte Bestätigungen, veraltete Tokens, Grenzen und feste Navigation.
Die echte Dialogbedienung inklusive Vorher/Nachher, Eingabeerhalt, expliziter
Bestätigung und vollständiger Widget-Panel-Anbindung wird in
`t/49_link_widget.html` geprüft.
`t/17_schema5_draft.test.js` prüft die tatsächliche Perl-Persistenz einschließlich
Neuladen und Veröffentlichung in isolierten Dateien, auch für das bestätigte
Wachstum mit Nachbarverschiebungen. Der Chrome-Runner
`t/35_schema5_scaling.test.js` führt die Rasterbild-/Drag-/Resize-Prüfung
`t/49_link_widget.html` und den Geometrievergleich `t/47_view_editor_layout.html`
aus. Letzterer enthält kompakte Einzel- und Mehrfachlinks in allen Seitendichten
und vergleicht Kachelpositionen/-maße zwischen Editor und Ansicht.

## Repositorystruktur

### FTUI-Importer: assistierte Migration (#272–#278)

**Zurückgestellt (#297):** Der Menüeinstieg ist vorerst ausgeblendet (#298).
Der folgende Abschnitt beschreibt den erhaltenen Implementierungsstand, nicht
eine aktuell im Editor verfügbare Funktion.

Epic #272; Parser-Grundlage zu #273: `ftui-import-parser.js`
analysiert FTUI-2-Gridster-HTML lokal in einem nicht eingebundenen
Template. Quellskripte, Bilder und Custom Elements werden nicht aktiviert.
Der Parser erzeugt nur ein Zwischenformat mit deklarierter Geometrie,
getrennten Lese-/Schreibfeldern und Warncodes. Fehlende Readings werden nicht
als `STATE` und fehlende Schreibbefehle nicht aus Readings abgeleitet.
Unbekannte Attribute werden nicht als Rohdaten in den Bericht kopiert.
Der Bericht nennt Quelltypanzahlen, deklarierte Rasterausdehnung, lokale
HTML-Seitenreferenzen und Elternindizes verschachtelter Widgets.
FUIP, Skripte und inaktive Templates erzeugen den ausdrücklichen Warncode
`RUNTIME_CONTENT_NOT_ANALYZED`: Laufzeitgenerierte Inhalte werden nicht analysiert.

Grenzen: 1 MiB UTF-8, 5000 HTML-Elemente, 200 Kacheln und 200 Widgets.
Der FTUI-2-Parser weist gemischte/FTUI-3-Dokumente ab; `ftui3-import-parser.js`
analysiert FTUI 3 separat mit expliziten Ein-/Ausgabebindings und deklarativen
Transformationen. Der Dialog erkennt die Version je Datei. Alle Quelltexte
zusammen bleiben auf 1 MiB begrenzt.

`ftui-import-mapping.js` erzeugt nur geprüfte CMS-Felder. Nicht zugeordnete
Elemente werden zu sicheren Textplatzhaltern. Schreibaktionen benötigen eine
einzelne Freigabe; implizite Readings und Parameterbefehle werden nicht erfunden.
Lokale Seitenlinks werden im zweiten Pass mit den neuen eindeutigen Seiten-IDs
aufgelöst. Zusammengesetzte Kacheln werden im vorhandenen Grid-Schema ohne neue
Containersemantik abgelegt. Bilder benötigen eine explizite Assetzuordnung;
Quell-URLs werden niemals kopiert oder geladen.

`ftui-import-panel.js` öffnet unter **Datei → FTUI importieren …** einen lokalen
Datei-/Paste-Assistenten mit korrigierbaren Zuordnungen, JSON-Bericht und
ressourcen-/aktionsfreier Vorschau. Jede Zuordnungsänderung sperrt die Übernahme
bis zur aktualisierten Vorschau. Übernahme hängt die neuen Seiten an den
bestehenden Entwurf an und verwendet genau einen tokengeprüften
`Schema5DraftController.saveDraft`-Aufruf. Kein Publish, keine FHEM-Gerätebefehle.
Bei unbestätigtem Speichern ist ein erneutes Laden erforderlich.

Ergänzung #294: `get <CMS> ftuisources` listet lesend HTML-Kandidaten unter
`www/tablet` und `www/ftui`, optional unter einem benannten direkten
Unterverzeichnis von `www`. Die Suche ist auf 3000 Verzeichniseinträge,
500 HTML-Dateien pro Wurzel und drei Unterverzeichnisebenen begrenzt; Ressourcen-
verzeichnisse und symbolische Links werden ausgelassen. Grenzüberschreitungen
und unlesbare Verzeichnisse werden gemeldet statt unvollständig ausgegeben.
Nur vom Benutzer ausgewählte Seiten lädt der Browser über FHEMWEB mit dessen
Berechtigungen, ohne Redirects und mit höchstens 1 MiB UTF-8. Die vorhandene
Gesamtgrenze und der unveränderte Prüf-/Entwurfsprozess gelten weiterhin.
Die Suche ist keine FTUI-Versionserkennung; nicht gefundene oder anders
installierte Seiten bleiben über Datei/Paste zugänglich.

Ergänzung #295: `get <CMS> ftuidevices` listet bis zu 100 zugreifbare
HTTPSRV-/FUIP-Devices. HTTPSRV verwendet die geladenen `fhem.directory`- und
`fhem.infix`-Felder und den registrierten FWEXT-Device-Namen. Nur vorhandene
Verzeichnisse innerhalb von `www`, ohne symbolische Links, mit validierten
Pfadsegmenten und einteiligem URL-Praefix werden freigegeben. Sichere
Unterverzeichnisse sind auf vier Pfadsegmente begrenzt. Ungueltige Quellen
erscheinen ohne Rohpfade mit `UNSAFE_DEVICE_SOURCE`; FUIP verwendet seit #296
den separaten Konfigurationsimport statt einer HTML-Importaktion.
`get <CMS> ftuisources device <name>` prueft Berechtigung und Zuordnung erneut,
scannt nur das zugeordnete Verzeichnis und liefert `device`, `root`, `route`
sowie relative `pages`. Der Browser laedt ueber `route`, nicht ueber den
Dateiverzeichnisnamen. Es werden keine Devices angelegt, Readings geschrieben
oder Quellskripte ausgefuehrt. Die bisherige Datei-/Verzeichnisauswahl bleibt.
Die Offline-Pruefungen decken URL-Aliase, sichere Unterverzeichnisse, FUIP,
Berechtigungen, inaktive Routen und Fehler ab. Die Dialogfixture erwartet
mindestens 82 Browserpruefungen pro Desktop-/Mobilfall.

Ergänzung #296: `get <CMS> fuipmigration <device>` liest ausschließlich die
geladenen FUIP-Objekte unter `defs.<device>.pages`. Es werden weder CFG-Dateien
ausgewertet noch FUIP-Methoden (Rendering, Default-Auflösung, Template-Auflösung)
aufgerufen. Dadurch sind Dateispeicherung und configDB gleichermaßen abgedeckt,
einschließlich noch nicht gespeicherter, bereits geladener Änderungen.
Whitelist-Projektion entfernt Eltern-/FUIP-Referenzen und fremde
Felder; Berechtigungen werden vor Zugriff geprüft. Höchstens 50 Seiten,
200 Kacheln und 200 Views je Seite sowie 1 MiB Ausgabe; Fehler sind explizit.
`FUIPImport.pm` erzeugt begrenztes JSON, `fuip-import-parser.js` validiert es
und übersetzt explizite Bindings in denselben Intermediate-/Append-Vertrag wie
FTUI. Unbekannte Views, Remote-Systeme, Popups und komplexe Readinganzeigen
benötigen manuelle Zuordnung oder ausdrückliches Auslassen; fehlende Defaults bleiben unaufgelöst. Parameterisierte
Taster/Schalter benötigen manuelle Befehlszuordnung; nichts wird automatisch
veröffentlicht. Layout und FUIP-Zusatzverhalten müssen nachgeprüft werden.
Quellenauswahl zeigt Aliase, IDs, Kachel-/Viewzahlen und HTML-Dateimetadaten.
Seit 1.50.0-dev nutzt der Dialog `buildFtuiImport` mit `requireComplete: true`:
offene Elemente erzeugen keine generischen Textwidgets und sperren Import
und Prüfcheckbox. Native Readingtabellen übernehmen explizite Mehrfachbindungen
bis zur CMS-Grenze von 40 eindeutigen Zeilen. Batterieanzeigen ermitteln nur
existierende lokale Readingnamen (ohne Werte), beachten Berechtigungen, ignore
und exclude; höchstens 3000 Devices und 200 Zeilen werden untersucht.
Geladene Vorlagen werden strukturell und ohne Mutation expandiert: höchstens
zehn Verschachtelungen, Zyklusprüfung und einfache explizite Variablenpfade
`views-<index>-<field>[-device|-reading]`. Unaufgelöste/komplexe Variablen und
Remote-Systeme bleiben manuell zu prüfen; keine Default-/Renderingmethoden.
FUIP-HTML wird auf 50000 Zeichen begrenzt exportiert. `ftui-html-mapping.js`
übersetzt passive Inhalte und einfache FTUI-Labels/Taster in den bestehenden
Freies-HTML-Vertrag. Quellskripte, komplexe Aktionen und nicht übersetzbares
Verhalten werden entfernt und als Nacharbeit gemeldet, nicht ausgeführt.
Manuelles HTML wird strikt mit `checkSource` geprüft; Set-Aktionen brauchen
weiterhin einzelne Freigabe. Tabellen-JSON, HTML, Zielseiten und einfache
Reading-/Set-Bindings sind editierbar. Ein gezielter `jsonlist2`-Abruf liefert
Reading-/Set-Auswahlwerte, ohne Zuordnungen automatisch zu überschreiben.
Die Dialogfixture prüft mindestens 96 Fälle je Desktop-/Mobilansicht; Backend-
Vorlagen/Arrays/Batterien, native Tabellenlimits und echte Perl-Speicherung
von Tabellen und Freiem HTML werden offline geprüft.
Seit 1.51.0-dev blendet der Konfigurator den Quelltext aus und erstellt
Eingabefelder erst beim Öffnen eines Berichtseintrags. Passende Felder hängen
vom gewählten Zielwidget ab; Tabellenzeilen werden einzeln konfiguriert.
Die Layoutkästen öffnen ihre Zuordnung, ohne Geräteaktionen auszuführen.
Nicht übersetzte FUIP-Spezialviews/Vorlagen dürfen nicht allein aufgrund
eines Titels als Freies HTML erfolgreich gelten. FUIP-Fenster mit explizitem
Reading werden als Wertanzeige vorgeschlagen. Bei einfachen FUIP-Schaltern
prüft der Dialog lesend höchstens 40 lokale Geräte in Vierergruppen; nur
`state` plus `on:noArg` und `off:noArg` ermöglichen eine sichere automatische
Vorbelegung. Fehler werden gemeldet und der betreffende Eintrag bleibt offen;
Schreibfreigaben sind weiterhin einzeln erforderlich. Keine Annahme über
Remote-Systeme. Browserregression: mindestens 108 Prüfungen je Desktop/Mobil.
HTML wird für Details nur auf Klick abgerufen und inert geparst. Device-/Seiten-
Tabellen stellen Quellen und Aktionen nebeneinander dar. Details und Vorschau
sind getrennte Aktionen; Originalseitenlinks sind als Buttons gestaltet und
verwenden validierte registrierte Routen sowie eine Warnbestätigung.
Die sichere Vorschau liest die tatsächliche Originalseite (bei FUIP deren
HTML-Renderroute) und bis zu zwölf lokale Stylesheets derselben registrierten
Route, ohne Query, Redirects oder fremde Hosts. HTML/CSS-Abruf ist jeweils auf
1 MiB begrenzt, Styles zusammen auf 2 MiB. Die Projektion in
`ftui-source-preview.js` behält nur passive HTML-/SVG-Elemente und ausgewählte
Darstellungsattribute. Skripte, Eventhandler, Links/Formulare, eingebettete
Medien und aktive Custom Elements werden nicht instanziiert.
Das Popup nutzt `iframe srcdoc` mit leerem Sandbox-Attribut (keine Scripts,
Forms, Same-Origin oder Top-Navigation) und CSP `default-src 'none'`,
`script-src 'none'`, `connect-src 'none'`; nur Inline-Styles sind erlaubt.
CSS-Imports und Bild-/Fontanfragen bleiben gesperrt. Gridster-Geometrie wird
aus geprüften Rasterattributen statisch angenähert. Dynamische Inhalte können
fehlen; dies ist sichtbar erklärt. Fehler liefern keine Erfolgsvorschau.
Eine reale iPad-Abnahme zeigte ARRAY-Felder in `FUIP::View::ReadingsList`.
Die Projektion exportiert solche Bindings nicht als Einzelwerte, sondern
markiert die Feldnamen in `complexFields` (maximal 200 Einträge je Binding);
`FUIP_MULTI_BINDING` weist auf manuelle Zuordnung hin. Einzelwertfehler nennen
das Feld, niemals dessen Inhalt. `content` wird unabhängig vom Bindingtyp
als `value`/`timestamp`/`both` markiert, damit komplexe Anzeigen erkennbar bleiben.
Offline: `prove t/128_ftui_sources.t t/129_fuip_import.t`,
`node --test t/129_fuip_import.test.js` und die FTUI-Browserfixtures
`127_ftui_import_panel.html` (82 Prüfungen je Desktop/Mobil) sowie
`130_ftui_source_preview.html` (20 Prüfungen: Originalmarkup, SVG/Raster,
Sandbox, CSP, verbotene Aktionen/Ressourcen, Quellstylesheetpfade und Grenzen).
Eine echte FUIP-Installation muss nach freigegebenem Deployment abgenommen werden.

Prüfung: `node --test --test-name-pattern='FTUI import parser' t/35_schema5_scaling.test.js`.
Erwartet wird `124_ftui_import_parser.html: 44 browser checks` oder mehr.
Die Fixture prüft unter anderem unabhängige Schreibbefehle, geerbte Devices,
qualifizierte Readings, verschachtelte Widgets, Größenlimits sowie
ausbleibende Skriptausführung und Ressourcenanfragen.
Reale FTUI-Dateien werden nur lokal geprüft und nicht in öffentliche Issues
oder Fixtures kopiert. Eine erfolgreiche Analyse ist keine Geräteabnahme.

Zusätzliche Prüfungen:

```sh
node --test t/ftui_import.test.js t/19_schema5_editor.test.js t/26_schema5_editor_transport.test.js
prove t/128_ftui_sources.t
node --test t/128_ftui_sources.test.js
node --test --test-name-pattern='FTUI' t/35_schema5_scaling.test.js
npm run build:check
```

Der Node-Test prüft das Append-Verhalten mit vorhandenem Entwurf, Widgetverträge,
relative Links, Grenzen und echte isolierte Perl-Persistenz. Die Browserfixtures
prüfen FTUI-3-Bindings, Datei-/Paste-Eingabe, Editormenü, Freigaben, passive
Vorschau, Abbruch und Konflikte. Die Anwenderanleitung steht in `docs/ANWENDER.md`.

### Bestätigtes Löschen belegter Seiten (#256)

Die Schema-5/6-Seitenverwaltung entfernt belegte Seiten erst nach einem Hinweis
auf Widgetverlust und die Möglichkeit, Widgets vorher zu verschieben.
Löschung und Navigationseinträge werden zusammen als Entwurf gespeichert.
Abbrechen, letzte Seite, Livebestand und serverseitige Linkvalidierung bleiben
geschützt; Medien werden nicht gelöscht.

```sh
node --test t/23_schema5_navigation.test.js t/17_schema5_draft.test.js
node --test --test-name-pattern='Navigation deletes populated' t/35_schema5_scaling.test.js
```

Erwartet: 18 Browserprüfungen je Desktop-/Mobilfall, einschließlich sichtbarer
Speicherfehler und Neuladesperre; der Node-Test prüft
zusätzlich die tatsächliche Perl-Persistenz ohne verwaiste Widgets und ohne
Änderung der Live-Datei.

| Pfad | Zweck |
|---|---|
| `FHEM/` | FHEM-Modul und Integration |
| `docs/` | Anwenderdokumentation |
| `dev-docs/` | Interne Entwicklungsdokumentation |
| `.github/` | GitHub-Konfiguration und Copilot-Anweisungen |
| `controls_fhem-cms.txt` | Vom Workflow erzeugte FHEM-Update-Liste des gesamten installierbaren Repositories |
| `CHANGED` | FHEM-Änderungsprotokoll im Repository-Root |
| `scripts/generate_controls.py` | Erzeugt `controls_fhem-cms.txt` aus `FHEM/` und `www/fhem-cms/` |

## Branches und Freigaben

- `dev` ist der Arbeits- und Testbranch. Änderungen werden zuerst hier entwickelt und geprüft.
- `main` enthält freigegebene Stände und ist der Veröffentlichungsbranch.
- Der CMS-Branch `main` existiert bereits und enthält den Release `0.1.0`. Einen weiteren Branch gleichen Namens nicht anlegen.
- Vor einer Veröffentlichung nach `main` ist eine ausdrückliche Freigabe des Entwicklers erforderlich. Ein Auftrag für Änderungen oder Pushes nach `dev` ist keine Freigabe für `main`. Die ausdrückliche Freigabe „Go“ für einen neuen `main`-Release gilt für den zu diesem Zeitpunkt in `Ready to publish` aufgelisteten Umfang; sie ist keine pauschale Freigabe für spätere Releases.
- Nach diesem Go einen Release-Branch vom aktuellen `main` erstellen und ausschliesslich die geprüften, issuebezogenen Commits der freigegebenen `Ready to publish`-Issues darauf übernehmen. Nicht den gesamten `dev`-Branch mergen und keine Dateien als Ganzes aus `dev` kopieren. Niemals den bestehenden Branch löschen oder per Force-Push überschreiben. Ist eine unabhängige Übernahme der freigegebenen Änderungen nicht möglich, vor Änderungen an `main` anhalten und die Abhängigkeiten mit dem Entwickler klären.
- **Forumsbeitrag nach jedem `main`-Release:** Nach jedem `main`-Deploy genau einen Text mit der Beschreibung der neuen Features erstellen und dem Entwickler im Chat übergeben. Er ist die Antwort in dem fortlaufenden Forumsthread, in dem Modul und Installation bereits beschrieben sind. Deshalb nur die Neuerungen (aus dem `CHANGED`-Eintrag des Releases) mit Versionsnummer, ohne Installationsanleitung und Modulvorstellung, auf Deutsch und kompakt. Der Text ist ein Chat-Ergebnis und wird nicht im Repository abgelegt.
- Nach einer freigegebenen Veröffentlichung werden die Branches wieder synchronisiert, damit die Weiterentwicklung auf `dev` auf dem freigegebenen Stand aufsetzt.
- Die Repository-Standardeinstellung bleibt `main`, damit veröffentlichte Inhalte für Nutzer der stabile Bezugspunkt sind.

## Gemeinsame Gestenbasis (lokaler Teilumfang #290)

`bindCardGesture` in `pin-gesture.js` ist dieselbe Implementierung wie der
kompatible Export `bindPinGesture`, keine zweite Long-Press-Pipeline.
400 ms Halten und 6 px Bewegungsschwelle bleiben erhalten.
Scrollen, Fenster-Blur, Pagehide, Hash-/Historynavigation, verstecktes Dokument,
Freeze, Escape und ein zweiter Pointer auch ausserhalb des Ziels brechen
laufende Gesten ab. Eingebettete Controls werden nicht als Card-Aktion
interpretiert; Abbruch und Dispose entfernen Timer, Capture und Listener.
Keine Scroll-/Zoomsperre. Die neue Smart-Card-Anbindung und Detailansicht
bleiben Folgeumfang von #290/#291; dieser Teilumfang fuehrt keine zusaetzliche
Geraeteaktion ein. `node --test t/107_pin_gestures.test.js t/109_pin_editor.test.js`
prueft Grenzen, Abbruch, native Controls und Listenerfreigabe. Der Browserfall
`Pin interactions use` prueft bestehende Pins einschliesslich echter
Maus-/Touch-Eingabe und aktionsfreier Seiteneinstellungsvorschau.

## Änderungen, Tests und Pushes

- `dev` ist der lokale Arbeits- und Testbranch, kein automatisch freigegebener
  Deployment-Zielbranch. Vor einem möglichen Push nach `dev` zuerst passende
  automatisierte Tests lokal ausführen und Änderungen an UI/Funktionalität am
  etablierten lokalen Testserver prüfen. Ein Implementierungs- oder Testauftrag
  ist keine Push-Freigabe. Nach erfolgreicher lokaler Prüfung Ergebnis und
  Umfang mitteilen und ausdrücklich Ja/Nein für den vorgesehenen Push erfragen;
  ohne konkretes Ja nicht pushen oder deployen.
- Ist ein Deployment für eine Prüfung technisch erforderlich, etwa wegen einer
  Build-/Paketierungsänderung oder eines nur auf dem Zielsystem prüfbaren
  Verhaltens, vorher Grund, betroffene Commits und Zielbranch nennen und die
  ausdrückliche Freigabe abwarten. Ist der lokale Testserver nicht verfügbar
  oder sein Zugriff unklar, keine entfernte `dev`-Instanz als Ersatz deployen;
  Einschränkung benennen und den Entwickler fragen.
- Vor jedem Push die aktuelle Branch-Version mit `git pull --rebase --autostash` aktualisieren. Bei einem neuen Branch ohne Remote-Tracking-Branch zuerst den passenden Remote-Branch festlegen bzw. abrufen.
- Falls GitHub einen Push-Workflow nicht ausloest, koennen die unveraenderten
  Pruefungen gezielt mit `gh workflow run fcui-build.yml --ref dev` sowie
  die Controls-Erzeugung mit `gh workflow run update.yml --ref dev`
  nachgestartet werden. Beide Laeufe am tatsaechlichen `head_sha` pruefen;
  ein erfolgreicher Lauf fuer einen alten Commit ersetzt keine neue Pruefung.
- FHEM-Update-Link und -Befehl erst nach abgeschlossener, erfolgreicher
  Ueberwachung aller Build-/Test- und Controls-Workflows zum betreffenden Commit
  ausgeben. Anschliessend die ueber die Update-URL ausgelieferte Controls-Datei
  und betroffene Dateien auf passenden Stand, Dateigroessen und Verfuegbarkeit
  pruefen. Bei laufenden/fehlgeschlagenen Workflows oder veralteter Update-Quelle
  keinen Updatebefehl ausgeben, sondern die ausstehende Pruefung benennen.
- Für KI-unterstützte Commits den Trailer `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>` ergänzen.
- **Issue- und Commit-Zuordnung:** Jeder inhaltliche Commit gehört genau zu einem Issue und enthält dessen Referenz `Refs #<Nr>` im Commit-Text. GitHub verknüpft damit Commit und Issue. Bei mehreren Issues in derselben Datei die Änderungen in getrennte, möglichst unabhängige Commits aufteilen (bei Bedarf gezielt hunks stagen); keine Änderung eines noch nicht freigegebenen Issues in einen Commit für ein freigegebenes Issue mischen. Änderungen ohne Issue-Zuordnung werden nicht stillschweigend einem Release zugeschlagen. Ein Issue ist nur releasefähig, wenn alle zu seinem vereinbarten Umfang gehörenden Commits bekannt und bereit sind. Sind Änderungen vermischt oder voneinander abhängig, dürfen sie nicht selektiv veröffentlicht werden: erst Commits/Umfang sauber trennen oder abhängige Issues gemeinsam abnehmen und freigeben. Kann eine sichere Trennung nicht nachgewiesen werden, Release anhalten und mit dem Entwickler klären.
- Zu Änderungen passende Tests und Syntaxprüfungen ausführen. Für Perl-Module ist mindestens `perl -c` auszuführen; gegebenenfalls benötigte FHEM-Core-Funktionen müssen in Tests geeignet bereitgestellt werden.
- `controls_fhem-cms.txt` wird vom Workflow aus allen installierbaren Dateien unter `FHEM/` und `www/fhem-cms/` erzeugt. Der repositorybezogene Name verhindert Kollisionen mit den lokal auf dem FHEM-Server abgelegten Controls-Dateien anderer Update-Quellen. Es gibt eine gemeinsame Update-Quelle für das ganze Repository, keine Controls-Dateien je Modul oder Komponente. Die Datei nicht von Hand ändern.
- Die `CHANGED`-Datei im Repository-Root wird vom Workflow aus den datierten
  JSON-Dateien unter `release-notes/` und dem unveränderten Archiv erzeugt.
  Neue Einträge in ASCII als `YYYY-MM-DD-<kennung>.json` mit `date`, `version`,
  `title` und `changes` anlegen; ein zusätzliches `summary`-Feld ist nicht
  zulässig. Vor jedem Push prüft `python3 scripts/generate_changed.py --validate`
  alle Einträge, ohne `CHANGED` zu schreiben; Erfolg bedeutet Exitcode 0.
  Die erzeugten Zeilen müssen ASCII sein und dürfen nach automatischem Umbruch
  höchstens 79 Spalten umfassen. `python3 scripts/generate_changed.py` erzeugt
  die Datei und `--check` prüft sie. `python3 -m unittest discover -s t -p
  'test_generate_changed.py'` testet das Format und die Historie.
  FHEM liest bei jedem Update die entfernte `CHANGED` bis zur ersten Leerzeile
  (Kommentarzeilen ausgenommen) und begrenzt die Ausgabe. Deshalb steht
  die neueste Zusammenfassung ohne Leerzeilen und mit höchstens 25 Zeilen am
  Anfang. Sie wird mit der ersten Nicht-Kommentarzeile der gemeinsamen lokalen
  FHEM-`CHANGED` verglichen; externe Quellen besitzen keinen getrennten
  Lesemarker. `CHANGED` gehört nicht in `controls_fhem-cms.txt`, damit die
  zentrale FHEM-Historie nicht überschrieben wird.
- **Stories und Aufgaben als GitHub-Issues:** Status und Aufgaben stehen in den [Issues](https://github.com/stapetz/fhem-cms/issues); `dev-docs/STORIES.md` ist Archiv und Hintergrund (Zuordnung dort am Anfang). Neue Stories, Bugs und Ideen werden als Issue angelegt (`gh issue create`), Labels: `story`, `bug`, `enhancement`, `widget`, `navigation`, `layout`, `editor`, `security`, `safari`, `concept`, `draft`, `needs-test`, `later`. Commits und Pull Requests während der Entwicklung verweisen mit `Refs #<Nr>` auf das Issue. `Closes #<Nr>` wird nur für die Veröffentlichung nach `main` verwendet, damit ein Issue nicht vor dem Release automatisch geschlossen wird. `needs-test` bleibt bis zur erfolgreichen Prüfung auf dem Gerät. Issues sind öffentlich, keine Zugangsdaten oder Adressen eintragen.
- **Kanban-Ablauf:** Mit der Umsetzung eines auf `Ready` gesetzten Issues wird es auf `In Progress` verschoben. Sind der vereinbarte und abgrenzbare Lieferumfang implementiert, passende lokale Prüfungen erfolgreich und nötige Dokumentation fertig, wird es auf `In Review` gesetzt, damit der Entwickler die Geräte-/FHEM-Tests durchführen kann. `In Review` bedeutet „bereit zur Abnahme“, nicht „Abnahme abgeschlossen“: Eine noch ausstehende Geräteprüfung ist kein Grund, das Issue auf `In Progress` zu lassen. Falls nur ein ausdrücklich vereinbarter Teilumfang umgesetzt wird, dokumentiere den Prüfumfang und klar ausgeschlossene bzw. zurückgestellte Anforderungen im Issue; verschiebe den testbaren Teilumfang ebenfalls nach `In Review`, statt ihn wegen nicht enthaltener Folgearbeit in `In Progress` zu belassen. Anforderungen, die den vereinbarten Prüfumfang noch unklar machen, fehlende Freigaben oder fehlende Implementierung halten die Arbeit dagegen in `In Progress` bzw. `Backlog`. `needs-test` kennzeichnet die ausstehende Geräte-/FHEM-Prüfung. Ergibt die Abnahme einen reproduzierbaren Mangel oder ein nicht erfülltes vereinbartes Kriterium, wird das Issue mit dokumentiertem Befund zurück auf `In Progress` gesetzt; nach Behebung und erneuter lokaler Prüfung geht es wieder nach `In Review`. Nach bestätigter Abnahme wird `needs-test` entfernt und das offene Issue auf `Ready to publish` gesetzt. Diese Spalte ist die freigegebene Warteschlange für das nächste `main`-Release; sie bedeutet getestet und releasebereit, aber noch nicht veröffentlicht. Nicht vollständig getestete oder nicht für das Release freigegebene Arbeit bleibt ausserhalb dieser Spalte.
- **Release und Done:** Vor einem Release werden die Issues in `Ready to publish` als Releaseumfang verwendet. Erstelle zuerst eine nachvollziehbare Zuordnung Issue → Commit-Hashes und prüfe pro Issue, dass alle benötigten Commits referenziert, getestet und freigegeben sind. Erstelle dann einen Release-Branch vom aktuellen `main` und übernimm ausschliesslich diese Commits (z. B. per `cherry-pick`), nicht den gesamten `dev`-Branch. Prüfe den vollständigen Diff des Release-Branches gegen `main`: Jeder Code-/Dokumentationsdiff muss zu einem ausgewählten freigegebenen Issue oder zur nötigen Release-Metadatenänderung (Version, README, Releaseeintrag) gehören. Sobald ein Commit zu einem Issue ausserhalb von `Ready to publish` enthalten ist, ein benötigter Commit fehlt oder ein Patch nicht unabhängig anwendbar ist, Release stoppen und die Änderung isolieren oder die betroffenen Issues gemeinsam freigeben lassen. Für jede Story im tatsächlichen Releaseumfang kommt eine Zeile `S<Nr> - <Issue-Titel>` in den Releaseeintrag; zugehörige Fehlerbehebungen oder Nicht-Story-Issues werden in der Releasebeschreibung passend zusammengefasst. Nach erfolgreicher Veröffentlichung dieses Umfangs auf `main` werden nur die tatsächlich enthaltenen Issues geschlossen. Die Projektworkflows setzen geschlossene Issues auf `Done` und schliessen ein Issue ebenfalls, wenn es auf `Done` gesetzt wird; Wiederöffnen setzt es auf `Backlog`. Deshalb Issues nicht vor der Veröffentlichung schliessen oder manuell auf `Done` setzen. `Done` bedeutet ausschliesslich: getestet, auf `main` veröffentlicht und geschlossen. Falls ein für das Release vorgesehenes Issue nicht mit veröffentlicht wurde, bleibt es offen in `Ready to publish` oder wird bei zurückgestellter Arbeit nach Abstimmung zurück in `In Progress` gesetzt.
- Releases werden auf Story-Ebene beschrieben: Vor jedem Release in `dev-docs/STORIES.md` prüfen, ob Issue-Titel und Story-Zuordnung stimmen. Die Stories in `Ready to publish` liefern die `S<Nr> - <Titel der Story>`-Zeilen für den Releaseeintrag. Betrifft keine fertige Story das Release, entfällt die Zeile.
- **Versionsnummern und Release-Dateien:** Bei jedem freigegebenen `main`-Release automatisch eine neue stabile SemVer-Version `MAJOR.MINOR.PATCH` bestimmen, ausgehend von der zuletzt veröffentlichten Version (`FHEMCMS_VERSION` auf `main` bzw. dem letzten CMS-Release-Tag). Rückwärtsinkompatible Änderungen erhöhen `MAJOR`, neue rückwärtskompatible Funktionen `MINOR`, reine Fehlerkorrekturen und Dokumentationsänderungen `PATCH`; bei gemischtem Umfang gilt die höchste nötige Stufe. Die Release-Version ohne `-dev` in `FHEM/01_FHEMCMS.pm` setzen und die stabile Versionsangabe in `README.md` aktualisieren. Den Releaseeintrag mit Versionsnummer, Datum, Zusammenfassung und den Story-Zeilen aus dem tatsächlichen Release-Commitumfang unter `release-notes/` anlegen. `CHANGED` und `controls_fhem-cms.txt` nicht von Hand ändern: Der GitHub-Actions-Workflow erzeugt und committet beide Dateien nach dem Push auf `main`. Vor dem Push prüfen, ob README, Releaseeintrag, Modulversion und die ausgewählten Issue-Commits zusammenpassen; nach erfolgreichem Push nur die enthaltenen Issues schliessen und dadurch nach `Done` überführen. Die dev-Version behält den Suffix `-dev`.

## FHEM-Module

- Moduldateien liegen unter `FHEM/`; Anwenderdokumentation gehört unter `docs/`.
- Dateiname, registrierter FHEM-Gerätetyp und Perl-Paket müssen zusammenpassen.
- Für CMS-Releases gelten die Versions- und Veröffentlichungsregeln aus „Versionsnummern und Release-Dateien“.

## Projektanforderungen

# fhem-cms

> Eine moderne Smart-Home-Visualisierung und Content-Management-Plattform für FHEM.

**fhem-cms** ist eine erweiterbare Open-Source-Plattform zur Visualisierung und Steuerung von Smart-Home-Systemen auf Basis von FHEM. Das Projekt verschmilzt die strikte Architektur-Trennung moderner Web-Apps (Single-Page-Applications) mit der Flexibilität eines klassischen Content-Management-Systems (CMS).

---

## 1. Vision & Abgrenzung

* **Das Problem aktueller Lösungen:** Reine Steuerungs-UIs bieten oft zu wenig Raum für freien Text, Dokumentationen, Notizen oder statische Medien (Bilder/Videos). Klassische CMS wiederum besitzen keine native Echtzeit-Anbindung an Hausautomations-Backends.
* **Die Vision von fhem-cms:** Anwender können Dashboards erstellen, die *sowohl* reaktive Smart-Home-Widgets (Buttons, Charts) *als auch* redaktionelle Inhalte (freie Textblöcke, Kalendereinträge, eingebettete Medien, Anleitungen für Haushaltsmitglieder) nahtlos in einem attraktiven, responsiven Design vereinen.

---

## 2. Systemarchitektur (High-Level)

Das System ist als **Client-Server-Anwendung mit einer SPA im Browser** geplant. Die konkrete Transport- und Servertechnik ist noch zu validieren; Aussagen in der folgenden Übersicht sind Zielbild, keine vollständige Implementierungsspezifikation.

```text
+-------------------------------------------------------------------------+

|                          FRONTEND (Browser / SPA)                       |
|                                                                         |
|  +--------------------------- CMS Core ------------------------------+  |
|  |  - Layout Engine (Grid/Flex)     - State Management (Signals/Store)|  |
|  |  - Routing (Seitenverwaltung)     - Binding Engine (Echtzeit-Data)  |  |
|  +--------------------------------------------------------------------+  |
|                                     |                                   |
|  +-- CMS-Komponenten (Core) --+     +---- Smart-Home-Widgets (FHEM) ----+  |
|  |  - RichText / Markdown     |     |     - [fhem-button]               |  |
|  |  - ImageGallery            |     |     - [fhem-thermostat]           |  |
|  |  - Info-Cards              |     |     - [fhem-chart]                |  |
|  +----------------------------+     +-----------------------------------+  |
+-------------------------------------|-----------------------------------+
                                      | JSON API & Event-Transport (Technik offen)
                                      v
+-------------------------------------------------------------------------+

|                          BACKEND (FHEM / Perl)                          |
|                                                                         |
|  +-------------------------- 01_FHEMCMS.pm --------------------------+  |
|  |  - Device-Lifecycle und CMS-Konfiguration                           |  |
|  |  - Ereignis-/Zustandstransport (konkrete Technik offen)              |  |
|  |  - API für FHEM-Daten und CMS-Konfigurationen                        |  |
|  +--------------------------------------------------------------------+  |
+-------------------------------------------------------------------------+
```

Frontend-Dateien liegen unabhängig davon im FHEM-`www`-Kontext unter `www/fhem-cms/`
und werden über FHEMs normale statische Dateiauslieferung bereitgestellt.
Die Struktur orientiert sich funktional an FTUI3 (Komponenten, Module, Styles, Themes
und Icons), ergänzt um klassische Verzeichnisse für JavaScript und Bilder sowie eigene
einen Einstiegspunkt pro Device.

---

## 3. Funktionale Anforderungen (Features)

### 3.1. Backend-Ebene (FHEM / Perl)
* **Modul `01_FHEMCMS.pm`:** Ein natives FHEM-Perl-Modul, das via `define myCms FHEMCMS` instanziiert wird; der Gerätetyp wird ohne Beachtung der Groß-/Kleinschreibung erkannt.
* **Frontend im FHEM-`www`-Kontext:** Die statischen Frontend-Dateien liegen in einer eigenen Verzeichnisstruktur unter `www/fhem-cms/` und werden über FHEMs normale `www`-Auslieferung bereitgestellt. Das Steuerungsmodul stellt keinen eigenen Web-Endpunkt für die HTML-Seiten oder Assets bereit.
  * Die gemeinsame Ressourcenstruktur ist nach Funktionen gegliedert und an FTUI3 angelehnt. Vorgesehene Verzeichnisse sind `components/`, `examples/`, `icons/`, `images/`, `js/`, `modules/`, `css/` und `themes/`. Das FTUI3-Verzeichnis `styles/` wird im CMS zunächst als `css/` geführt; neue Verzeichnisse kommen nur bei konkretem Bedarf hinzu.
  * Für jedes CMS-Device wird genau ein Einstiegspunkt unter `www/fhem-cms/<device>/index.html` geführt. Der Device-Ordner verwendet den FHEM-Devicenamen direkt.
  * Die gerätespezifische HTML-Datei ist nur Bootstrap und lädt gemeinsame Ressourcen aus `www/fhem-cms/`. Die vollständige Inhaltsstruktur des CMS-Devices besteht aus einer Startseite mit Navigation zu weiteren Inhaltsseiten wie `urlaub.html`; Konfiguration und Inhalte bleiben in validiertem JSON und werden über die API geladen.
  * Neue CMS-Devices erhalten standardmäßig das FHEM-Room-Attribut `FHEM CMS`. Eine `FW_summaryFn` stellt in der FHEM-Raumansicht den direkten Link zur Startseite bereit und berücksichtigt den aktuellen FHEMWEB-Pfad.
  * Die `index.html` wird exklusiv angelegt. Eine vorhandene Datei wird nur als eigene Moduldatei akzeptiert, wenn sie den Modul-Marker enthält; fremde Dateien werden nicht überschrieben. Eine Datei mit Marker wird bei jedem Define/FHEM-Start neu geschrieben, sobald sich die Frontend-Dateien geändert haben (Cache-Busting, siehe unten). `undef` löscht die HTML-Datei vorerst nicht, damit keine Nutzerdaten oder fremden Dateien unbeabsichtigt entfernt werden.
* **Ereignis-/Zustandstransport (Technik offen):**
  * Liefert Zustandsänderungen über den ausgewählten Transport zeitnah an den Browser. Eine dauerhafte Vollduplex-Verbindung ist zu prüfen, nicht vorausgesetzt.
  * Filtert FHEM-Events (Readings) und pusht sie *nur dann* an den Client, wenn dieser das entsprechende Device abonniert hat (Ressourcenschonung).
* **Persistenz-API:** Bietet über die noch festzulegende API-Konvention Funktionen, um validierte JSON-Konfigurationen im FHEM-Dateisystem sicher zu speichern und zu laden.

### 3.2. Frontend-Ebene (Web-Kontext)
* **Reaktives Daten-Binding:** Implementierung einer deklarativen Syntax im HTML (z. B. via Custom Elements / Web Components), um FHEM-Zustände ohne manuelles JavaScript an das UI zu binden.
* **CMS-Kernfunktionen:**
  * **Seiten- & Menüverwaltung:** Dynamisches Routing im Frontend (z. B. Wechsel zwischen "Wohnzimmer", "Energieübersicht", "Haus-Handbuch").
  * **Inhalts-Komponenten:** Native Elemente für freien Text (Markdown-Unterstützung), Bild-Uploads/Anzeige, Wetter-Widgets und RSS-Feeds.
* **Community-Erweiterbarkeit (Plugin-System):** Eine klar definierte Schnittstelle (Base Widget Class), die es Drittentwicklern erlaubt, eigene Widgets per JS/CSS hinzuzufügen, ohne den Kern von `fhem-cms` anzufassen zu müssen.

---

## 4. Nicht-funktionale Anforderungen

* **Attraktive Bedienung & Design (UX/UI):** Moderne, cleane Ästhetik. Unterstützung von Dark/Light-Mode ab Werk. Große, touch-freundliche Bedienflächen, optimiert für Wandtablets.
* **Performance:** Sofortiges Laden (SPA). Flüssige Animationen (60 FPS) bei Zustandsänderungen. Minimale CPU-Last auf dem FHEM-Server (wichtig für Setups auf älteren Raspberry Pis).
* **Robustheit:** Automatische Wiederverbindung nach Netzwerkabriss mit dem gewählten Ereignistransport. Die Anwendung lädt danach aktuelle Zustände erneut, ohne UI-Freeze.

---

## 5. Technische Spezifikation (Tech Stack)

Um das Projekt zukunftssicher und für die Community hochgradig attraktiv zu gestalten, wird folgender Stack definiert:

* **Backend:** Perl (FHEM API) und JSON-Kommunikation; der konkrete Transport ist noch offen.
* **Frontend-Basis:** Reine **Standard Web Components** (Custom Elements, Shadow DOM, HTML Templates). *Vorteil:* Keine Abhängigkeit von schweren Frameworks wie Angular oder React. Höchste native Browser-Performance und langfristige Wartbarkeit.
* **CSS / Layout:** CSS Grid und Flexbox für ein vollständig responsives Design (Mobile-First-Ansatz). Verwendung von CSS Custom Properties (Variables) für einfaches Theme-Management.
* **Konfigurationsformat:** Speicherung von Seitenstrukturen und Layouts als **JSON**. Das macht die Verwaltung im Hintergrund flexibler als pures HTML.

### Unterstützte FHEM-Umgebung

fhem-cms integriert sich direkt in eine laufende FHEM-/FHEMWEB-Umgebung. Keine feste Mindestversion wird aus der Oberfläche oder Dokumentation abgeleitet; die Kompatibilität wird gegen die tatsächlich verwendete stabile FHEM-/FHEMWEB-Version geprüft. Entwicklungs-/Nightly-Stände sind optional und separat zu dokumentieren.

Quelle: [Offizielle FHEM-Seite und Downloadbereich](https://fhem.de/).

---

## 6. Daten-Binding & Syntax-Design (Beispiel)

Für die Verknüpfung von FHEM und dem CMS-Frontend wird ein deklaratives Prinzip angestrebt. Das folgende Beispiel ist ein früher Entwurf, keine verbindliche Schnittstelle. Die Schreibweise mit `[state]` und `(click)` ist Angular-ähnlich und keine native Web-Components-Syntax.

### Beispiel für ein Smart-Home-Widget:
```html
<!-- Inbound: Button spiegelt den Zustand des FHEM-Lichts wider -->
<!-- Outbound: Klick triggert den FHEM-Befehl "set WohnzimmerLicht toggle" -->
<fhem-button
    [state]="WohnzimmerLicht:state"
    (click)="set WohnzimmerLicht toggle"
    icon="lightbulb">
    Wohnzimmer Licht
</fhem-button>
```

### Beispiel für eine CMS-Komponente (Redaktioneller Inhalt):
```html
<!-- Freier Textblock für Haushaltsregeln oder Notizen -->
<cms-text-block title="Müllabfuhr Hinweis">
    Bitte denkt daran, **dienstags** die grüne Tonne an die Straße zu stellen!
</cms-text-block>
```

---

## 7. Roadmap & Nächste Schritte (MVP)

1. **Phase 1: Das Fundament (Backend & Core)**
   * Validierung des FHEM-Integrations- und Kommunikationswegs sowie Aufbau eines passenden Backend- und Frontend-Grundgerüsts.
   * Aufbau der Frontend-Ordnerstruktur und Implementierung des Basis-Verbindungs-Skripts (`cms-core.js`).
2. **Phase 2: Die CMS-Basis**
   * Entwicklung der Layout-Engine (Grid-System) und eines ersten Text- sowie Bild-Moduls.
   * Speichern und Laden eines Layouts als JSON-Datei über das FHEM-Modul.
3. **Phase 3: Die FHEM-Widgets (Smart Home)**
   * Entwicklung der ersten Kern-Widgets: `fhem-label` (Zustände anzeigen) und `fhem-button` (Schalten).
4. **Phase 4: Community-Opening**
   * Veröffentlichung der Widget-API-Dokumentation, damit andere Entwickler eigene Module beisteuern können.

## Konkretisierung und Status der Anforderungen

Dieser Abschnitt konkretisiert den bisherigen Stand und frühere Anforderungen. Für
das neue Zielbild hat der FCUI-Styleguide Vorrang; Statusangaben beschreiben den
Bestand und ändern sich erst mit der Umsetzung. Offene Entscheidungen werden in
Issues bearbeitet und nach Beschluss hier festgehalten.

### Architektur und Verantwortlichkeiten

- **Frontend:** rendert Seiten, Layouts und Widgets. Es ist nicht vertrauenswürdig und ersetzt keine Validierung oder Berechtigungsprüfung im Backend.
- **FHEM-Modul:** ist die Vertrauensgrenze für den Zugriff auf FHEM-Daten, das Speichern von Konfigurationen, das Erzeugen der gerätebezogenen HTML-Startdatei beim `define` und später gegebenenfalls das Ausführen von Steuerbefehlen. Es liefert die CMS-Seiten und Frontend-Assets nicht über einen eigenen Webserver aus.
- **Frontend-Dateien:** liegen im FHEM-`www`-Kontext unter `www/fhem-cms/`, getrennt vom Web-Endpunkt des Steuerungsmoduls. Die gemeinsame, FTUI3-inspirierte Struktur enthält `components/`, `examples/`, `icons/`, `images/`, `js/`, `modules/`, `css/` und `themes/`. Der Einstieg je Gerät liegt unter `www/fhem-cms/<device>/index.html`.
- **Beispielstruktur:**

  ```text
  www/fhem-cms/
  ├── components/
  ├── examples/
  ├── icons/
  ├── images/
  ├── js/
  ├── modules/
  ├── css/
  ├── themes/
  └── <fhem-device-name>/
      └── index.html
  ```

  Die gemeinsamen Ressourcen werden nicht pro Device dupliziert. Das Device-Verzeichnis verwendet exakt den FHEM-Devicenamen und enthält einen Bootstrap-Einstiegspunkt `index.html`. Unterschiedliche CMS-Inhalte werden innerhalb des Devices als Seiten modelliert und über die Navigation verknüpft; ein weiteres CMS-Device erhält einen eigenen Ordner und Einstiegspunkt. `get <device> url` gibt die URL zu dieser `index.html` zurück. Das Löschen der Device-Definition entfernt keine Dateien; Datenbereinigung darf nur über eine separate, ausdrücklich ausgelöste Funktion erfolgen.
- **Datenzugriff:** der Browser erhält nur Daten, für die die jeweilige FHEM-Sitzung berechtigt ist. Abonnements sollen auf benötigte Geräte/Readings begrenzt und bei Seitenwechsel oder Verbindungsende aufgeräumt werden.
- **Noch offen:** die abschliessende Wahl des Ereignistransports, die JSON-API, Berechtigungsprüfung, sichere Slug-/Kollisionsstrategie und der Lebenszyklus der gerätebezogenen HTML-Einstiegsdatei sowie der CMS-Inhaltsseiten. Die Integrationsprüfung erfolgt gegen die tatsächlich verwendete laufende FHEM-/FHEMWEB-Umgebung.
- Ein eigener WebSocket-Server und ein zusätzlicher REST-Endpunkt sind nicht als verbindliche Architektur beschlossen. Vor einer Entscheidung ist ein Machbarkeitsnachweis zu erstellen und hinsichtlich Abhängigkeiten, Berechtigungen und Serverlast zu bewerten.
- Backend und Frontend kommunizieren mit JSON. Die bereits gesetzten Leitplanken sind Perl/FHEM, Standard Web Components, CSS Grid/Flexbox, CSS Custom Properties und JSON-Konfigurationen.

#### Vorläufige FHEMWEB-Transportprüfung (S02)

Die aktuelle FHEMWEB-Implementierung kennt für `longpoll` die Werte `0`, `1` und `websocket`. Der Browser der FHEM-Oberfläche nutzt für Statusmeldungen den FHEMWEB-`inform`-Pfad; bei `longpoll=websocket` wird derselbe Inform-Datenstrom über WebSocket übertragen. Die eingehenden Statusnachrichten sind zeilenweise JSON. FHEMWEB kann den Stream alternativ als HTTP-Langpoll bereitstellen. Für den WebSocket-Pfad prüft FHEMWEB das optionale Perl-Modul `Digest::SHA`.

Ohne numerischen `since`-Wert verwendet FHEMWEB standardmässig `time()-5` und liefert initial nur Statuswerte mit einem neueren Änderungszeitpunkt. Ein Client kann mit `since=0` ältere Statuswerte anfordern; ob das für alle benötigten Readings und den Reconnect des CMS genügt, muss der Machbarkeitstest zeigen.

**Arbeitskandidat, noch keine Architekturentscheidung:** FHEMWEB-`inform` als Ereigniskanal, WebSocket bevorzugt und HTTP-Langpoll als Fallback; ein eigener Ereignisserver wäre dafür zunächst nicht erforderlich. Snapshot und CMS-Konfiguration benötigen einen separat zu prüfenden JSON-Zugriff. Authentifizierung, CSRF und Geräte-/Reading-Berechtigungen in der tatsächlich verwendeten FHEM-/FHEMWEB-Umgebung sind vor Freigabe mit einem Machbarkeitsnachweis zu validieren (S02/S03). Bis dahin werden keine produktive API und kein eigener Ereignisserver implementiert.

Ein temporärer Read-only-Prototyp hat in der FHEM-Instanz des Entwicklers eine WebSocket-Verbindung aus FHEMWEB sowie die Statusänderungen `on` und `off` eines Dummy-Devices bestätigt. Die Testseite wurde nach dem Versuch aus dem Repository entfernt und wird nicht als Produktdatei ausgeliefert. Temporäre Dummy-Devices sind nach einem Test wieder zu löschen. Die genaue FHEM-Version, ein vollständiger Initial-Snapshot und die Abgrenzung von Geräte-/Reading-Berechtigungen sind noch zu prüfen. Das erfolgreiche Öffnen aus einer angemeldeten Oberfläche allein belegt noch keine Autorisierungstests.

Für weitere UI- und Funktionstests darf der integrierte Browser auf eine vom Entwickler ausdrücklich benannte Testinstanz zugreifen, sofern diese aus der Browserumgebung erreichbar ist. Tests sind standardmässig lesend; Änderungen an FHEM-Geräten oder CMS-Inhalten brauchen eine ausdrückliche Freigabe. Die konkreten Zugriffsregeln stehen in [copilot-instructions.md](../.github/copilot-instructions.md).

Quellen zur Vorprüfung: [FHEMWEB-Modul](https://github.com/fhem/fhem-mirror/blob/main/fhem/FHEM/01_FHEMWEB.pm) und [FHEM-Webfrontend](https://github.com/fhem/fhem-mirror/blob/main/fhem/www/pgm2/fhemweb.js). Die Prüfung des aktuellen Quellstands ersetzt keinen Laufzeittest gegen die tatsächlich verwendete laufende FHEM-/FHEMWEB-Umgebung.

### Binding, Widgets und Konfigurationsdaten

Gespeicherte Seiten und Layouts sind JSON-Daten und kein ausführbares HTML. Die beim `define` erzeugte HTML-Datei ist nur der gerätebezogene Einstiegspunkt (Bootstrap); sie enthält weder die CMS-Seitenkonfiguration noch ausführbare, aus Benutzerdaten generierte Inhalte. Das Frontend lädt die validierte JSON-Konfiguration über die API. Das folgende Format ist ein Beispiel zur Diskussion; Schema-Version, Feldnamen und Widget-Vertrag müssen noch festgelegt werden:

```json
{
  "schemaVersion": 1,
  "pages": [
    {
      "id": "wohnzimmer",
      "title": "Wohnzimmer",
      "widgets": [
        {
          "id": "licht-status",
          "type": "fhem-value",
          "device": "WohnzimmerLicht",
          "reading": "state"
        }
      ]
    }
  ]
}
```

- Die erste Binding-Schnittstelle soll mindestens ein lesendes Widget, Initialwerte, Live-Änderungen sowie Lade-, Fehler-, Offline- und Berechtigungszustände beschreiben.
- Das Frontend darf keine beliebigen Code-Ausdrücke aus einer Konfiguration ausführen.
- Lesende Bindings und schreibende Aktionen sind getrennte Funktionen. Buttons oder andere Steuerungen werden erst nach Definition und Prüfung des Sicherheitsmodells umgesetzt.
- Die Persistenz prüft Konfigurationen gegen ein versioniertes Schema. Schema-Migrationen, unbekannte Felder und Speicherlimits müssen definiert werden.
- Daten werden nur in einem festgelegten CMS-Verzeichnis gespeichert. IDs und Dateinamen werden validiert; Pfad-Traversal ist zu verhindern. Schreibvorgänge sollen vor Teil- oder Überschreibungsfehlern schützen.
- Markdown und Nutzereingaben werden bei der Darstellung gegen XSS abgesichert. Ungeprüftes Roh-HTML gehört nicht in das Konfigurationsformat; das `html`-Feld des Textbausteins ist ein streng validierter Allowlist-Teilsatz (siehe „WYSIWYG-Editor und Medien“).

### Sicherheit

- **Identität und Transport:** Es gibt keine separate CMS-Anmeldung. Jede API muss dieselbe FHEM-Websitzung und deren Rechte nutzen; anonyme Zugriffe werden abgewiesen. Browserzugriffe bleiben gleich-originig zu FHEMWEB. Es werden weder CORS-Freigaben für fremde Origins noch Zugangsdaten im CMS gespeichert.
- **Schreibschutz und CSRF:** Der MVP bietet keine schreibenden FHEM-Steuerbefehle. Konfigurationsänderungen sind davon getrennte Schreibvorgänge und müssen FHEMWEB-Authentifizierung und dessen CSRF-Schutz einhalten. Vor der Implementierung ist zu prüfen, wie die gewählte FHEM-Version CSRF-Token für den konkreten Request bereitstellt und validiert.
- **Geräte und Readings:** Der Client darf keine FHEM-Kommandos, Devspec-/Regex-Filter oder Dateipfade übermitteln. Backend-Aufrufe akzeptieren nur explizite, syntaktisch validierte Device- und Reading-Namen; das Backend prüft Existenz und Lesbarkeit bei jeder Anfrage gegen den autorisierten FHEM-Kontext. Abonnements bleiben auf die konfigurierte Auswahl begrenzt und werden beim Verbindungsende entfernt.
- **FHEMWEB-Inform:** Inform-Nachrichten gelten als nicht vertrauenswürdige Daten. Es wird nur der benötigte Statuswert ausgewertet und als Text dargestellt; von FHEMWEB geliefertes HTML/SVG wird nicht ausgeführt oder in das DOM eingefügt. `since=0` und Filter dürfen keinen ungeprüften, globalen Gerätezugriff erzeugen.
- **Persistenz und Eingaben:** Konfigurationen werden gegen ein versioniertes Schema geprüft und ausschliesslich in einem festgelegten Datenverzeichnis ausserhalb der öffentlich statischen `www`-Auslieferung gespeichert. Typ-, Schema-, Grössen- und Pfadprüfungen erfolgen serverseitig. Unbekannte Felder und nicht unterstützte Schema-Versionen werden abgewiesen statt stillschweigend entfernt oder überschrieben.
- **Fehler und Protokolle:** Ungültige oder nicht autorisierte Anfragen erhalten erkennbare Fehler. Logs enthalten weder Sitzungs-/CSRF-Token noch Konfigurationsinhalte oder andere Secrets; Eingaben werden vor einer Protokollierung begrenzt und bereinigt.
- **Noch zu verifizieren:** FHEM-Version und konkrete Authentifizierungs-/CSRF-Konfiguration der Referenzinstanz, Verhalten bei fehlender Sitzung, eingeschränkten Berechtigungen und unzulässigen Devices/Readings sowie die Einbindung des CMS-Datenverzeichnisses in FHEM-Backup und Restore.
- Externe Medien, RSS-Quellen und Plugins bilden zusätzliche Vertrauensgrenzen und bleiben außerhalb des MVP, bis deren Sicherheitsregeln festgelegt sind.

### Nicht-funktionale Anforderungen und Messbarkeit

- **Referenzumgebung:** eine laufende, ausdrücklich benannte FHEM-/FHEMWEB-Installation. Phone- und Tablet-Referenzmodelle werden vor der MVP-Abnahme in S10 festgehalten; sie blockieren nicht die Architekturprüfung.
- **Browsermatrix:** jeweils aktuelle und vorherige stabile Hauptversion, bestimmt zum Zeitpunkt des Tests. Zu prüfen sind Edge, Chrome und Firefox auf Windows, macOS, Linux, Android und iOS sowie Safari auf macOS und iOS, soweit die jeweilige Browser-App auf der Plattform verfügbar ist.
- **Mobile First:** Layout und Interaktionen werden zuerst für kleine Smartphone-Bildschirme entworfen und anschliessend für Tablets und Desktop erweitert. Phone-, Tablet- und Desktop-Ansichten sind Teil der Abnahme. Auf Phone-Breite darf kein horizontales Seiten-Scrolling erforderlich sein; Kernaktionen müssen mit Touch und Tastatur erreichbar sein und sichtbaren Tastaturfokus bieten. Touch-Ziele sind mindestens 48 × 48 CSS-Pixel gross (siehe Styleguide).
- **Bedienung:** responsive Darstellung für Wandtablet, Phone, Tablet und Desktop. Kernabläufe müssen auf den festgelegten Browser-/Betriebssystemkombinationen geprüft werden.
- **Robustheit:** bei Verbindungsabbruch zeigt die UI einen erkennbaren Offline-/Wiederverbindungsstatus. Nach Wiederverbindung werden aktuelle Zustände erneut geladen und erforderliche Abonnements wiederhergestellt; veraltete Nachrichten dürfen keinen neueren Zustand überschreiben.
- **Performance-Abnahme:** Für ein Dashboard mit 20 Widgets gelten im lokalen Netz die bestätigten Ziele: erste bedienbare Ansicht innerhalb von 2 Sekunden und Anzeige einer Reading-Änderung innerhalb von 500 ms. Die erste Zeit wird ab Navigation bis zur bedienbaren CMS-Ansicht gemessen; die zweite ab der ausgelösten FHEM-Änderung bis zur sichtbaren Aktualisierung im Widget. S10 protokolliert die Messungen auf dem FHEM-Referenzsystem und den dort getesteten Browser-/Gerätekombinationen.
- **Serverlast:** Ereignisse sollen nur an interessierte Clients gehen. CPU- und Speicherverbrauch werden auf der festgelegten FHEM-Referenzhardware mit dokumentierter Anzahl von Geräten, Widgets und Ereignissen gemessen. Grenzwerte werden vor dem MVP-Abnahmetest festgelegt.
- „60 FPS“ ist kein pauschales Abnahmekriterium für alle Zielgeräte. Animationen dürfen die Bedienung nicht blockieren; die Leistung wird auf der vereinbarten Referenzhardware geprüft.

### Usability und Barrierefreiheit

Für neue und geänderte Oberflächen gelten der
[führende Styleguide](./entwicklerdoku_und_styleguides.md) und der
[Usability-Leitfaden](./USABILITY.md). Vor der Umsetzung sind betroffene
Nutzeraufgaben, Ansichts-/Bearbeitungs-/Entwurfszustände und vorhandene
Bedienmuster zu prüfen. Abweichungen, neue Interaktionsverträge und
Kompatibilitätsfolgen werden im jeweiligen Issue festgehalten; offene
Roadmap-Beispiele sind keine stillschweigende Funktionsfreigabe.

Die Abnahme umfasst die passenden Zustände für Laden, Erfolg, Fehler, leere
Daten, Offline und veraltete Readings. Für Änderungen an der Oberfläche sind
responsive Darstellung, Tastaturfokus, Touch-Bedienung, Kontrast und sichtbare
Rückmeldungen zu prüfen. Geräte-/FHEM-Prüfungen werden mit Browser und Gerät
dokumentiert; sie ersetzen keine automatisierten Regressionstests. Bestehende
Sicherheits-, FHEMWEB-Berechtigungs-, CSRF-, Sanitizer- und
Draft-/Live-Verträge bleiben unabhängig von der Darstellung verbindlich.

### Bestätigter MVP-Umfang und Abnahmekriterien

Der MVP-Umfang und die Nicht-Ziele wurden am 31.10.2026 bestätigt. Er umfasst:

1. Statische CMS-Dateien liegen unter `www/fhem-cms/` und werden von FHEMs normaler `www`-Auslieferung bereitgestellt; das Steuerungsmodul bedient keine HTML- oder Asset-Seiten selbst.
2. Beim Anlegen eines CMS-Devices wird genau eine HTML-Bootstrap-Datei unter `www/fhem-cms/<device>/index.html` erzeugt. Sie lädt die gemeinsamen Assets und startet dieses Device. Inhaltsseiten wie `urlaub.html` gehören zur Inhaltsstruktur des Devices und werden von der Startseite aus navigiert.
3. Die HTML-Datei lädt und speichert eine validierte JSON-Konfiguration, die nach einem FHEM-Neustart erhalten bleibt.
4. Eine SPA mit mindestens einer Seite, Navigation und responsivem Layout.
5. Einen einfachen Text-/Markdown-Baustein.
6. Ein lesendes FHEM-Widget, das ein Reading initial und bei Änderungen darstellt.
7. Begrenzte Datenabonnements sowie erkennbare Lade-, Offline-, Fehler- und Berechtigungszustände.
8. Geprüfte Sicherheits-, Performance- und Serverlastkriterien auf der vereinbarten Testumgebung.

**Vorgeschlagene Nicht-Ziele des MVP:** schreibende FHEM-Steuerung, Bild-Uploads, Kalender, Wetter, RSS, externe Medien und Community-Plugins. Diese Funktionen können nach dem MVP als eigene Stories aufgenommen werden.

Die konkreten Phone-/Tablet-Modelle werden vor der Abnahme in S10 ergänzt. Eine Roadmap-Phase gilt erst als abgeschlossen, wenn ihre Akzeptanzkriterien erfüllt sind, passende Tests vorliegen und die Entwicklerdokumentation aktualisiert ist.

### Langfristige Reihenfolge

1. MVP, Referenzsystem und messbare Abnahmekriterien festlegen.
2. FHEM-Integrationsweg, Kommunikation und Sicherheitsmodell durch Entscheidungen und Machbarkeitsnachweise klären.
3. JSON-Schema, Persistenz und Widget-/Binding-Vertrag definieren.
4. Backend-Grundlage und SPA implementieren.
5. Textkomponente und lesende FHEM-Widgets umsetzen und den MVP abnehmen.
6. Schreibende Widgets und weitere Integrationen nur nach separater Sicherheits- und Umfangsentscheidung ergänzen.
7. Ein Plugin-System erst spezifizieren, wenn die interne Widget-Schnittstelle stabil ist.

Die konkreten, abhängigen Stories und ihre Akzeptanzkriterien stehen in der [Story- und Aufgabenliste](./STORIES.md). Offene Architekturentscheidungen gelten nicht als erledigt, bevor Entscheidung und Begründung hier dokumentiert sind.

### Lokaler Test mit einem FHEM-Device

Für den ersten manuellen Test eine laufende FHEM-/FHEMWEB-Umgebung verwenden:

1. Entwicklungsquelle einmalig registrieren: `update add https://raw.githubusercontent.com/stapetz/fhem-cms/dev/controls_fhem-cms.txt`.
2. Repository-Dateien gemeinsam aktualisieren: `update all https://raw.githubusercontent.com/stapetz/fhem-cms/dev/controls_fhem-cms.txt`.
3. FHEM neu starten.
4. `define cmsTest FHEMCMS` ausführen und mit `get cmsTest url` den URL-Pfad abrufen.

Das Testfrontend bestätigt die Anlage und zeigt den Device-Namen. Eine JSON-API, Persistenz und Live-FHEM-Datenanbindung sind in diesem ersten Gerüst noch nicht enthalten.

## Konfigurationsspeicher (S04)

- Pfad: `<modpath>/fhem-cms-data/<Device>/config.json`, ausserhalb von `www`. Der Ordner wird beim `define` und bei jedem FHEM-Start nachgerüstet, falls er fehlt; eine vorhandene Konfiguration wird nie überschrieben.
- Format: `{"schemaVersion":4,"theme":"dark|light","navigation":{"orientation":"horizontal|vertical","grid":{…}},"pages":[{"id","title","widgets":[{"type":"fhem-value","device","reading","grid":{"col","row","w","h"}}]}]}`. Unbekannte Felder, fehlende Pflichtfelder und nicht unterstützte Versionen werden abgewiesen. `theme` ist die globale Farbpalette des Devices (Standard `dark`); `navigation` bleibt optional (S18).
- Eine neu angelegte CMS-Instanz startet mit Schema 5 und dem Theme `liquid-glass`. Vorhandene Konfigurationen und Migrationen behalten ihr gespeichertes Theme; das historische Schema-4-Standardtheme bleibt `dark`.
- Limits: 1 MiB, höchstens 50 Seiten, 200 Widgets je Seite, Raster 48 Spalten. Schema-Version 2 wird beim Lesen migriert: `col` wird als `(col - 1) * 4 + 1`, `w` als `w * 4` umgesetzt; `row` und `h` bleiben unverändert. Damit behalten bestehende Layouts ihre Position und Grösse.
- Schema-Version 3 wird auf Version 4 migriert und erhält standardmässig das dunkle Theme. Die Ansichts- und Bearbeitungsmodi verwenden dieselbe deviceweite Auswahl `dark` oder `light`; CSS Custom Properties werden auch von Web Components im Shadow DOM geerbt. Freie Farben und weitere Themes sind nicht Teil dieser Ausbaustufe.
- Schreiben: temporäre Datei, dann atomares `rename`; die Vorgängerversion bleibt als `config.json.<JJJJMMTT-hhmmss>.bak` erhalten (die letzten 20).
- Wiederherstellen: `FHEMCMS_RestoreBackup` akzeptiert nur Backup-Namen dieses Musters und validiert die Datei vor dem Zurückschreiben. Ein UI-Dialog folgt später.
- `delete <Device>` löscht den Datenordner nicht; die bestätigte Löschfunktion ist offen.
- Entwurf (S13): `draft.json` im selben Ordner, gleiches Schema und gleiche Validierung. `FHEMCMS_WriteConfig($name,$dir,$config,$target)` schreibt wahlweise `config.json` (mit Backup und Rotation) oder `draft.json` (ohne Backup). `set publish` liest und validiert den Entwurf, schreibt ihn live (Backup des alten Stands) und löscht ihn. `restore` wirkt nur auf `config.json`. `FHEMCMS_ListBackups` erfasst nur `config.json.*.bak`. `purge` entfernt den ganzen Ordner inklusive Entwurf. Das Frontend liest im Bearbeitungsmodus den Entwurf (`get draft`), im Ansichtsmodus den Live-Stand. Es gibt keine Sperre gegen paralleles Bearbeiten (S14).

## Erstes Widget: Thermostat-Kachel (Test)

- Widgets werden deklarativ in `config.json` beschrieben und von der Seite in Web Components übersetzt (`type: "thermostat"` → `<cms-thermostat>`). Es gibt keine ausführbaren Ausdrücke; freie Markup-Erweiterungen sind eine spätere Entscheidung.
- Schema Version 2: Widgets haben eine `id`. Version-1-Konfigurationen werden beim Lesen automatisch migriert. Thermostat-Felder: `device`, optional `title`, `readings` (`actual`, `target` Pflicht; `valve`, `mode`, `battery` optional) und `grid`.
- Lesen: Die Seite liest Gerätedaten über FHEMWEB (`jsonlist2`) und lädt bei WebSocket-Inform-Ereignissen nach. Fällt der WebSocket aus, aktualisiert sie alle 30 s.
- Schreiben: Der Sollwert wird mit `set <Device> <target-Reading> <Wert>` über FHEMWEB (POST mit CSRF-Token) gesendet. Anmeldung, Rechte und `allowed` verantwortet FHEMWEB. Der Regler läuft von 5 bis 25 °C in 0,5-Schritten, nach 1,5 s Ruhe wird gesendet.
- Konfiguration: `get <CMS> config|backups` und `set <CMS> config <Base64-JSON>|restore <Backup>` des Moduls. Der Dialog der Kachel wählt das Device über ein Popup mit Name, Alias, Typ, Raum und „Kanal von“ aus der Geräteliste (`TYPE=MAX` und `TYPE=CUL_HM`). Die Suche läuft über alle Spalten, zusätzlich hat jede Spalte ein eigenes Filterfeld. Wird ein Kanal gewählt, übernimmt der Dialog sein Hauptdevice (Internal `device`). Gespeichert wird immer das Hauptdevice.

  Readings werden über das Hauptdevice und seine Kanäle gesucht (z. B. `th_kueche`, `th_kueche_Weather`, `th_kueche_Climate`). Die Kachel lädt dafür `jsonlist2 <device>,device=<device>`, abonniert auch die Kanäle per WebSocket und nimmt je Reading-Name den ersten Treffer (zuerst Hauptdevice, dann Kanäle alphabetisch). Der Dialog zeigt bei Readings aus einem Kanal dessen Namen an. Den Set-Befehl für den Sollwert erhält das Device, aus dem das Soll-Reading stammt. Die Konfiguration bleibt unverändert (`readings` enthält nur Reading-Namen).
- Noch offen: Verhalten bei fehlenden Rechten, mehrere Seiten, eigene Widget-Pakete mit Konfigurationsschema.

### Cache-Busting der Startseite

FHEMWEB und vorgeschaltete Proxys (z. B. nginx) halten statische Dateien lange im Cache. Deshalb enthält die erzeugte `index.html` ein Token (10 Hex-Zeichen, MD5 über Pfade und Inhalt aller `css/*.css`, `js/*.js` und `components/*.js`). Es hängt als `?v=<Token>` am Stylesheet und am Einstiegsskript. Eine Import-Map bildet alle weiteren Module auf versionierte URLs ab, sodass auch Komponenten nach einem Update neu geladen werden. Nach `update` und `shutdown restart` schreibt `FHEMCMS_Define` die Startseite bei geändertem Token atomar neu. Ohne Neustart genügt `set <CMS> rebuild`; außerdem prüft das Anzeigen des Startlinks in FHEMWEB (`FHEMCMS_Summary`, höchstens alle 10 s) das Token und erneuert die Seite bei Bedarf. Die `index.html` selbst muss vom Cache revalidiert werden. Hinter einem Proxy mit langer Cache-Dauer kann sie daher noch einmal hart neu geladen werden müssen.

## Seiten, Navigation und Textbaustein (S07/S08)

- **Seiten:** `pages[]` der Konfiguration wird als Navigation (Links `#/<seiten-id>`) angezeigt. Der Hash bestimmt die aktuelle Seite, unbekannte Hashes führen zur ersten Seite. Seiten anlegen, umbenennen, löschen und umsortieren erledigt der Dialog des Navigations-Widgets (S18) über die validierte API; die letzte Seite kann nicht gelöscht werden. Die Reihenfolge von `pages[]` ist die Menüreihenfolge. Eingabe des Titels über einen eigenen `<dialog>` (kein `prompt()`).
- **Navigations-Dialog (S18):** arbeitet auf `structuredClone(this.config)`; Umsortieren per Pointer-Events am ☰-Griff (Listener am `document`, da DOM-Verschieben das Pointer-Capture beendet); `Speichern` ruft `arrangeAround()` und `persist()`, `Abbrechen` verwirft.
- **Navigations-Widget (S18):** `navigation` (`orientation`, `grid`) steht global in der Konfiguration. Im Frontend ist es als Pseudo-Widget `__nav` Teil der Layout-Logik (`layoutItems()`); Verschieben und Größe laufen wie bei Kacheln. `arrangeAround()` schiebt beim Speichern überlappende Kacheln der übrigen Seiten nach unten. Fehlt `navigation` (ältere Konfiguration), setzt `loadConfig()` im Speicher eine Standardnavigation (horizontal, Zeile 1, volle Breite) und rückt alle Kacheln um eine Zeile nach unten; gespeichert wird beim nächsten Schreiben.
- **Schlanke Seite (S17):** Die erzeugte `index.html` enthält nur `<main class="cms-shell">` mit einer Statuszeile (`.cms-status`). Die Komponente `cms-device-card` entfiel. Im Ansichtsmodus ist die Statuszeile nur bei einem Fehler sichtbar.
- **Live-Abos:** Daten und WebSocket-Abos gelten nur für die aktuelle Seite und werden beim Seitenwechsel neu aufgebaut.
- **Menü „Einfügen“:** Thermostat-Kachel, Wert-Anzeige, Uhr/Datum, Status-Symbol, Tabelle, Schieberegler, Schalter, Taster, Freies HTML und Textbaustein.
- **Taster (`type: "fhem-button"`, S33):** Felder `id`, `type`, `device`, `command` (ein Set-Befehl ohne Parameter, `[A-Za-z0-9_.-]+`), `grid`, optional `title`, `label` (1–32 Zeichen ohne Steuerzeichen; leer = Befehl), `icon`. Server validiert alle Felder, es gibt keine freien Befehle oder Werte. `cms-button` sendet beim Klick `set <Device> <command>` über `services.setCommand`; Rückmeldung: Knopf kurz hell nach Erfolg, Fehlermeldung in der Kachel. Doppelklicks während des Sendens werden ignoriert. Geschaltet wird nur in der Ansicht. Er hat keine Live-Daten.
- **Schieberegler (`type: "fhem-slider"`, S34):** Felder `id`, `type`, `device`, `command`, `reading`, `grid`, optional `title` und `range` mit `min`, `max`, `step`. FHEM-Slidergrenzen werden übernommen; freie Set-Befehle und sehr große Sliderbereiche benötigen einen validierten, expliziten Bereich. Der aktuelle Wert kommt aus dem gewählten Reading. Die Ansicht sendet den Wert nach 1,5 Sekunden Ruhe über den FHEMWEB-Set-Befehl; veraltete oder nicht numerische Werte sperren den Regler.
- **Schalter (`type: "fhem-switch"`, S32):** Felder `id`, `type`, `device`, `reading` (Zustand, Standard `state`), `on`, `off` (Set-Befehle ohne Parameter, Namen `[A-Za-z0-9_.-]+`, voneinander verschieden), `grid`, optional `title`, `icon` (bei „an“), `iconOff`. Der Server validiert alle Felder; es werden nie freie Befehle gespeichert. `cms-switch` sendet beim Klick `set <Device> <on|off>` über `services.setCommand(device, command)` (Wert optional, `FhemClient.setCommand` prüft Namen). Zustand: Reading gleich `on` bzw. `off`, sonst unbekannt (gestrichelter Rand); nach dem Klick gilt 4 s der erwartete Zustand, bei Fehlern erscheint die Meldung in der Kachel. Geschaltet wird nur in der Ansicht (`view-only`), nie im Bearbeitungsmodus. Die Befehlsauswahl im Dialog stammt aus `PossibleSets` (nur Befehle ohne Argument). Gemeinsame Dialoge: `js/device-picker.js` (Device suchen) und `js/icon-picker.js` (Icon wählen) für alle neuen Widgets.
- **Freies HTML (`type: "fhem-html"`, S31):** Felder `id`, `type`, `html` (höchstens 50000 Unicode-Zeichen), `devices` (Liste, höchstens 20 eindeutige Device-Namen; der Editor leitet sie aus den Platzhaltern ab), `grid`, optional `title`. Strenge Allowlist für Elemente und Attribute, serverseitig in `FHEMCMS_ValidateFreeHtml`, clientseitig in `js/freehtml.js` (bereinigt beim Rendern in einen neuen DOM). Zusätzlich zu `{{Device:reading|filter}}` ersetzt ein Element mit den Attributen `device`, `reading` und optional `filter` seinen Inhalt durch den Wert (FTUI-Stil; Server und Client prüfen Namen und Filter mit festen Regexen, `device` und `reading` nur zusammen). Werte werden nur als Text eingesetzt; Platzhalter-Syntax in `docs/PLATZHALTER.md`. Die Kachel erhält `data` als `Map` Device → [Hauptdevice, Kanäle …]. Schaltaktionen sind (noch) nicht vorgesehen.

Die Shell verwendet die gespeicherte `devices`-Liste auch für den Snapshot-Abruf
und das Abonnement, einschließlich gefundener Kanäle. Der Regressionstest
`t/08_html_bindings.test.js` prüft Abruf, Aktualisierung und Fehlerzustand mit
synthetischen Daten; eine Prüfung auf einer FHEM-Testinstanz steht noch aus.
- **Wert-Anzeige (`type: "fhem-value"`, S25):** Felder `id`, `type`, `device`, `reading`, `grid`, optional `unit` (1–16 Zeichen ohne Steuerzeichen) und `icon` (logischer FHEMWEB-Icon-Name wie `temp_temperature` oder `weather/sunny`, ohne `..`, höchstens 80 Zeichen). Komponente `components/cms-value.js`; Wert aus `snapshots` des Devices (Hauptdevice, dann Kanäle), Aktualisierung wie die Thermostat-Kachel (`isLiveWidget`). Device-Auswahl wie bei der Thermostat-Kachel (Suchdialog, siehe „Konfigurationsdialog für Widgets“). Die Auswahllisten nutzen `jsonlist2 .*` (`listAllDevices`, einmal je Seite zwischengespeichert) und `get <CMS> icons`: `FHEMCMS_ListIcons` liest `www/images/<Stil>/` (Tiefe ≤ 4, keine Symlinks, höchstens 5000 Namen, ohne Endung). Das Icon lädt der Browser über FHEMWEB unter `<FHEMWEB>/icons/<Name>`. Angezeigt wird Text (`textContent`), kein HTML.
- **Uhr/Datum (`type: "fhem-clock"`, S38):** speichert nur `style` (`digital`, `date` oder `analog`) sowie die booleschen Optionen `showSeconds`, `showDate` und `showWeekday`; keine FHEM-Devices oder Netzwerkzugriffe. Der Browser liefert den Zeitpunkt; Zeiger, Digitalanzeige und Kalenderdaten verwenden `Europe/Berlin` (mit Sommerzeit). Wird das Widget beim Layoutwechsel verschoben, stoppt sein Timer beim Aushängen und startet beim erneuten Einhängen. Das Layout wird im Dialog über Vorschaukarten gewählt.
- **Status-Symbol (`type: "fhem-icon"`, S36):** Felder `id`, `type`, `device`, `reading`, `states` (1–20 eindeutige Reading-Werte mit logischem Icon-Namen und Hex-Farbe), `grid`, optional `title`. Readings kommen aus dem Live-Snapshot; es gibt keine Schreibaktion. Nicht zugeordnete Werte werden als Text ausgegeben.
- **Tabelle (`type: "fhem-table"`, S41):** Felder `id`, `type`, `rows` (1–40 eindeutige Device/Reading-Paare, optional `unit`), `grid`, optional `title` und `deviceLabel` (Überschrift der Geräte-/Bezeichnungsspalte). Die Reading-Spalte bleibt intern und wird nicht angezeigt. Fünf häufige Einheiten (`°C`, `%`, `W`, `kW`, `kWh`) stehen direkt zur Auswahl, weitere Vorschläge sind eingeklappt erreichbar; eigene Einheiten sind auf 16 Zeichen ohne Steuerzeichen begrenzt. `devicesOf()` abonniert die verwendeten Devices; die Komponente erhält eine Map der Snapshots und rendert Werte und Einheiten ausschließlich als Text.
- **Textbaustein (`type: "text"`):** Felder `id`, `type`, genau eines von `html` (WYSIWYG, siehe unten) oder `markdown` (Altbestand; höchstens 20000 Zeichen, keine Steuerzeichen außer Tab/Zeilenumbruch), optional `title` (höchstens 64 Zeichen), `grid`. Der Renderer `js/markdown.js` ist eigenständig und baut nur DOM-Knoten per `createElement`/`textContent`. Unterstützt: `#`–`###`, Absätze, `-`/`1.`-Listen, `**fett**`, `*kursiv*`, `` `code` ``, `[Text](URL)`. HTML bleibt Text; Links nur mit `http(s)` oder relativ (`/`, `./`, `../`, `#`), mit `rel="noopener noreferrer"`.

## Konfigurationsdialog für Widgets (verbindlich für alle Widgets)

Jedes Widget mit Device-Bezug folgt dem Muster der Thermostat-Kachel:

1. Das Feld „FHEM-Device“ ist schreibgeschützt. „Auswählen …“ (oder Klick ins Feld) öffnet einen Suchdialog: ein Suchfeld über alle Spalten, Filter je Spalte (Device, Alias, Typ, Raum, Kanal von), höchstens 200 angezeigte Treffer, Auswahl per Klick oder Enter.
2. Nach der Auswahl wird das Device im Konfigurationsdialog des Widgets eingetragen; abhängige Felder (z. B. Readings) werden aus den Daten dieses Devices befüllt.
3. Der Dialog hat immer Speichern, Abbrechen und – bei bestehenden Widgets – Löschen. Ein neues, abgebrochenes Widget wird entfernt (`cms-widget-cancel`).
4. Geräte kommen über `services.listDevices()` (typbegrenzt) bzw. `services.listAllDevices()` (alle Geräte), Icons über `services.listIcons()`; keine eigenen FHEM-Aufrufe in der Komponente.

5. Keine nativen Browser-Popups in Dialogen: `<datalist>` (und ähnliche Auswahlfenster) werden vom Browser außerhalb des modalen `<dialog>`/Shadow-DOM positioniert und springen aus dem Fenster. Vorschläge werden stattdessen im Dialog selbst gezeigt (z. B. Schaltflächen unter dem Textfeld, die den Wert eintragen; freier Text bleibt möglich). Für Listen sind `<select>` oder der Suchdialog zu verwenden.

6. Größe: Kacheln müssen bis 1×1 Rasterfeld verkleinerbar sein. Rasterzeilen haben nur 2,75 rem Mindesthöhe; Widgets mit festem Inhalt skalieren Schrift und Icons über Container-Einheiten (`container-type: size`, `cqh`/`cqw`) statt feste Mindestmaße zu setzen.
7. Icons: FHEM-Icons sind meist schwarz und auf dem dunklen Design unlesbar. Sie werden deshalb nicht als `<img>`, sondern als CSS-Maske (`mask-image: var(--icon-url)`) mit `background-color: var(--cms-icon-color)` (Standard `#8fd0a8`) gezeichnet; die Farbe kommt aus dem CSS. Nachteil: mehrfarbige Icons werden einfarbig. Der FHEMWEB-Farbsuffix (`@farbe`) wird nicht verwendet.

8. Icon-Liste: `get <CMS> icons` listet alle Stile unter `www/images/`; eine Filterung nach `iconPath` hat die Liste leer gemacht und ist daher nicht vorgesehen. Namen, die FHEMWEB nicht ausliefert (Fehler 404), entfernt der Icon-Picker nach dem Laden selbst wieder, damit keine leeren Kacheln bleiben.
9. Container-Einheiten (`cqh`/`cqw`) im Shadow-DOM: Der Container (`container-type: size`) muss ein Element innerhalb des Shadow-DOMs sein (z. B. die Kachel), nicht der Host.
10. Optionaler Titel: Jedes Widget hat im Dialog das Feld „Titel (optional)“ (`title`, höchstens 64 Zeichen, keine Steuerzeichen; im Schema als optionales Feld, in `FHEMCMS_ValidateConfig` für alle Widget-Typen geprüft). Die Checkbox „Titel anzeigen“ verwendet `titleVisibilityField` und `titleVisibilityStyles` aus `js/dialog-groups.js`, damit Text und Checkbox direkt nebeneinanderstehen. Ohne Titel verwendet das Widget einen sinnvollen Ersatz (Alias, Device-Name). Neue Widgets müssen `title` im Schema erlauben und in der Kachel (ausblendbar bei kleiner Größe) anzeigen.
11. Alias anzeigen: Unter dem Feld „FHEM-Device“ steht, falls vorhanden und vom Namen verschieden, „Alias: …“ (Element `data-device-alias`, gefüllt beim Öffnen des Dialogs und nach der Auswahl aus der Geräteliste). Im Widget wird weiterhin der technische Name gespeichert. Auch der Suchdialog zeigt Name und Alias.
12. Schriftgrößen: Inhalte in Kacheln sind klein und fließend skalierend (`clamp(min, <n>cqh/cqw, max)` mit kleinen Obergrenzen, z. B. Wert höchstens 1,5 rem, Icon höchstens 1,5 rem, Thermostat-Zahlen höchstens 1,9 rem). Die Thermostat-Kachel folgt der Darstellung des ThermostatDashboard (Titelzeile, Box Ist/Soll, Zeile mit Modus, Ventil, Batterie); Neue Thermostat-ähnliche Widgets übernehmen sie. Raster: Abstand (`--cms-gap`) und Zeilenhöhe (`--cms-row-h`) sind ab 40 rem in `cqw` der Seitenbreite angegeben (`.cms-shell` ist Container); neue Layout-Logik darf keine festen px/rem für Rasterzellen annehmen, sondern muss die Variablen verwenden. Widgets mit mehreren Bereichen passen ihr Layout der Kachelform an (Container-Query auf `aspect-ratio`) und skalieren die Schrift so, dass der Inhalt die Kachel in beiden Richtungen ausnutzt; den Platzbedarf in `em` vorher ausmessen. Der Inhalt von Widgets mit mehreren Bereichen (Thermostat) ist oben ausgerichtet; einfache Anzeigen mit einem einzigen Wert (Wert-Anzeige) stehen mittig in der Kachel, das Titel-Label bleibt in beiden Fällen oben links und kompakt gesetzt; bleibt Platz übrig, bleibt er unten frei. Titel aller Widgets: kleines Label (gedämpftes Grün) oben links, ohne Kopfzeile und Trennlinie; Zahnrad klein absolut oben rechts, nur im Bearbeitungsmodus (`view-only` blendet es aus). Rahmen: dünn, Radius ca. 1,4 rem (FTUI-Stil: klein, kompakt, einfach). Schriftgrößen werden ohne feste Ober- und Untergrenzen (höchstens ein kleiner Mindestwert wie `max(4px, …)`) aus `cqh`/`cqw` berechnet, damit das Skalieren nahtlos ist. Kacheln mit mehreren Bereichen skalieren den gesamten Inhalt über eine Basisschrift (`font-size` aus `cqh`/`cqw`, Inhalt in `em`) und verteilen Restplatz mit `justify-content: space-evenly`; Bereiche werden nicht auf die Kachelhöhe gestreckt (sonst entstehen Leerflächen), und Texte dürfen nicht abgeschnitten werden.
13. Verschieben und Größe ändern: Jedes Widget lässt sich im Bearbeitungsmodus gleich verschieben (Griff oben, Pfeiltasten) und in der Größe ändern (Griff unten rechts). Das leistet allein die App-Shell über `syncOverlays()` und das Raster `grid`; ein Widget implementiert dafür nichts selbst, darf aber den oberen Streifen (1,6 rem) und die untere rechte Ecke nicht mit eigenen, höher liegenden Elementen belegen. Die Overlays werden nach jeder Änderung der Widget-Liste neu aufgebaut: nach dem ersten Speichern eines neuen Widgets (`saveWidget`), nach dem Löschen (`deleteWidget`) und in `renderWidgets`. Wer einen neuen Widget-Typ ergänzt, prüft im Test: hinzufügen, speichern, sofort verschieben und in der Größe ändern, ohne die Seite neu zu laden.
14. Kachel-Symbole und Tooltips: Oben rechts stehen nebeneinander ⇄ (Widget auf andere Seite verschieben), ⠿ (Widget auf dieser Seite verschieben) und ⚙ (Bearbeiten). ⇄ und ⠿ liefert die App-Shell. Das ⚙ liegt in der Komponente: Button mit `data-open-config`, `title="Widget konfigurieren"` und einem typspezifischen `aria-label` (z. B. „Tabelle konfigurieren“), oben rechts (`top: 0.2rem; right: 0.3rem`), damit die Shell-Symbole links daneben Platz haben.

Neue Widgets übernehmen diesen Ablauf; Abweichungen werden vorher in `STORIES.md` abgestimmt.

## Live-Zustände und Verbindungsverhalten (S09)

### Inhaltsgröße kompakter Widgets (Refs #108)

Wert, Schalter, Taster und Statussymbol verwenden `widget-content-fit.js`.
Ein ungeschrumpftes `data-fit-content`-Element wird mit Referenzschrift gemessen
und proportional in den verfügbaren `.main`-Bereich eingepasst. Drei Prozent
Innenabstand sowie die tatsächlichen Titel-/Fehlerhöhen bleiben frei; die
knappere Achse bestimmt die Schrift- und Icongröße, ohne feste Maximalgröße.
Schieberegler haben ebenfalls drei Prozent horizontalen Innenabstand.
ResizeObserver, gezielt gefilterter MutationObserver und Schriftladeereignisse
planen höchstens einen Messdurchlauf pro Animationsframe. Beim Entfernen werden
Observer und Listener abgemeldet, ausstehende Frames abgebrochen; Wiederanfügen
registriert sie erneut. Es werden weder Konfigurationen noch Geräte verändert.

Regression: `node --test t/35_schema5_scaling.test.js` führt zusätzlich
`t/37_widget_content.html` in isoliertem Chrome aus. Erwartet: mindestens
90 Prozent Ausnutzung in einer der verfügbaren Achsen, kein Überlauf oder
Titel-/Fehlerüberlappung bei 320×180, 180×320, 500×90, 96×96, 120×40 und
640×360 Pixeln; Varianten mit/ohne Titel und Icon, lange Live-Werte/-Labels,
Fehlermeldungen, Wiederanfügen und vollständiges Observer-Cleanup. Der Slider
nutzt mehr als 92 Prozent der Kachelbreite. Der bestehende reale Browser-Zoomtest
prüft weiterhin 80, 100, 125 und 200 Prozent ohne gespeicherte Layoutänderung.

### Gemeinsame Präsentation von Aktionswidgets (Refs #110)

Taster und Schalter speichern optional `showLabel` (echter JSON-Boolean,
Standard `false`) und `label` (1–32 Zeichen ohne Steuerzeichen, auch für
Schalter). Bestehende Daten bleiben gültig; ohne explizites `showLabel: true`
wird absichtlich nur das Symbol angezeigt, gespeicherte Labels bleiben erhalten.
Der Widgettitel und seine globale Ausrichtung sind davon unabhängig.

`action-presentation.js` liefert feste lokale SVG-Standardsymbole als Daten-URL
(Toggle, An, Aus, unbekannt, Taster), die gemeinsame Darstellungsauswahl und ihre
strikte Erfassung. Keine Abfrage der Iconliste für Standardsymbole. Eigene
`icon`-/`iconOff`-Namen verwenden weiterhin den FHEMWEB-Iconservice. Beim Schalter
erbt Aus ein eigenes An-Icon, sonst gilt das zustandsabhängige Standardsymbol.
Zurücksetzen im gemeinsamen Icon-Picker liefert weiterhin `''`; dessen
optionales `clearLabel` erklärt für diese Aufrufer die Standard-/Vererbungsregel.
Andere Icon-Picker-Aufrufer behalten ihre bisherige Beschriftung und Bedeutung.

Der Schalter ist ein natives Button-Element mit `role="switch"` und
`aria-checked`; Symbol und optionale Beschriftung liegen innerhalb derselben
Schaltfläche. Bekannte Zustände unterscheiden sich per Symbol und Hintergrund,
unbekannt zusätzlich durch gestrichelten Rand, Tooltip und zugänglichen Namen.
Taster haben auch ohne sichtbares Label einen zugänglichen Namen und Tooltip.
Befehle, Erfolg-/Fehlerrückmeldung und Bearbeitungssperren bleiben unverändert.

Für kommende Widgets mit vergleichbarer diskreter Schalt-/Tastfunktion gilt
derselbe Vertrag: thematisch passendes Standardsymbol, eigener Icon-Override,
optionale Beschriftung über `showLabel`, davon unabhängiger Titel, bedienbarer
und zugänglicher Zustand, gemeinsamer Helper statt eigener Symbol-/Dialoglogik.
Thermostat- und Slider-Steuerungen sind nicht Teil dieser Umstellung.

Prüfung: `node --test t/39_action_presentation.test.js` validiert die Defaults,
ungültige Beschriftungen/Booleans und echte isolierte Perl-Entwurf-/Publish-
Transaktionen mit unveränderter Geometrie. `t/39_action_presentation.html` läuft
über `t/35_schema5_scaling.test.js`: reale Widgetdialoge und Icon-Picker,
Abbruch, Speichern, Reset, Zustandswechsel, Beschriftungen, Originalbefehle und
sichtbare Fehler. `t/37_widget_content.html` misst beide Darstellungsvarianten
weiterhin bei sechs Größen ohne Überlauf oder Titel-/Fehlerüberlappung.

- **Abrufe:** Ein Refresh ist genau ein `jsonlist2`-Aufruf je Seite (Hauptdevices plus Kanäle über `device=<name>`), unabhängig von der Widget-Zahl. Das Polling läuft alle 30 s, nur bei sichtbarem Tab. Beim Sichtbarwerden und bei `online` wird sofort neu gelesen.
- **Live-Hinweise:** Eine WebSocket-Verbindung (`inform`) je geöffneter Seite, gefiltert auf die Namen der aktuellen Seite. Ereignisse lösen ein entprelltes (300 ms) Neulesen aus, die Werte kommen nie aus dem Ereignis-HTML. Der WebSocket wird bei Seitenwechsel neu aufgebaut und bei `pagehide` beendet; Reconnect mit Backoff (1 s bis 30 s).
- **Reconnect:** Nach dem Wiederverbinden wird sofort der aktuelle Zustand neu gelesen. Aus dem Back-Forward-Cache zurückkehrende Seiten starten Polling und Refresh neu (`pageshow`).
- **Fehler und veraltete Zustände:** Schlägt ein Abruf fehl, bleiben die letzten Werte sichtbar, die Kachel wird gedämpft und gestrichelt dargestellt, trägt „Veraltet seit hh:mm:ss“ und der Sollwert-Slider ist gesperrt. Die Statuszeile nennt die Ursache. Beim nächsten erfolgreichen Abruf verschwindet die Markierung.
- **Autorisierung:** Das CMS besitzt keine eigene Rechteprüfung für Readings. FHEMWEB (`allowed`, Device-Rechte) entscheidet; ohne Berechtigung schlagen die Abrufe fehl und werden als Fehler angezeigt.
- **Nicht gemessen:** Serverlast und Latenz auf der Referenzumgebung (Messung gehört zu S10).

## Daten eines Devices löschen (purge)

`delete <CMS>` entfernt nur die FHEM-Definition; Datenordner und Startseite bleiben bewusst erhalten, damit ein versehentliches Löschen keine Konfiguration vernichtet. Zum endgültigen Entfernen:

```
set <CMS> purge <CMS>
delete <CMS>
```

`Datei → Daten löschen …` zeigt vor der Aktion die beiden betroffenen Device-Ordner und bietet `Daten endgültig löschen`, `Behalten` und `Abbrechen`. Vor dem Löschen wartet das Frontend ausstehende Layout- und Entwurfsschreibvorgänge ab. `purge` löscht `<modpath>/fhem-cms-data/<Device>/` (inklusive Backups) und `<modpath>/www/fhem-cms/<Device>/`. Es verweigert die Aktion bei Symlinks, bei Dateien im Startseitenordner, die nicht vom Modul stammen, und bei einer Startseite ohne Modul-Marker. Die gemeinsamen Assets unter `www/fhem-cms/` bleiben unangetastet. Danach sind `get`, `set` und der Startlink gesperrt (Status `purged`), bis das Device gelöscht oder FHEM neu gestartet wird; ein Neustart oder erneutes `define` legt leere Standarddaten wieder an.

## Backups wiederherstellen (Frontend)

Die Schaltfläche „Backups“ in der Werkzeugleiste öffnet einen Dialog mit allen Sicherungen (neueste zuerst, Anzeige als Datum und Uhrzeit). Ein Klick fragt nach und führt dann `set <CMS> restore <Name>` aus. Vor der Wiederherstellung sichert das Modul den aktuellen Stand als eigenes Backup, sodass der Schritt umkehrbar ist. Restore ändert nur den Live-Stand; ein vorhandener Entwurf bleibt unverändert und wird nicht automatisch aus dem wiederhergestellten Stand neu erzeugt. Der Client zeigt danach einen entsprechenden Statushinweis und behält den Entwurf zur weiteren Bearbeitung. Ohne offenen Entwurf wird die wiederhergestellte Konfiguration neu geladen und die aktuelle Seite angezeigt (oder die erste, falls sie im Backup nicht existiert). Der Client akzeptiert nur Namen im Format `config.json.<JJJJMMTT-HHMMSS>[-n].bak`.

## Ansichts- und Bearbeitungsmodus (`?mode=edit`)

Die Device-Zeile in FHEMWEB zeigt „CMS starten“ (`index.html?mode=edit`) und „Zeige Homepage“ (`index.html` ohne Parameter), beide mit `target="_blank" rel="noopener"`. Ohne Parameter gilt der Ansichtsmodus; nur `mode=edit` aktiviert die Bearbeitung, damit die öffentliche Adresse keinen Modus-Parameter nennt. `js/fhem-cms.js` liest den Parameter beim Start, setzt im Ansichtsmodus die Klasse `cms-view` am `html`-Element und das Attribut `view-only` an den Kacheln. Das CSS blendet Kopf, Werkzeugleiste und Device-Karte aus (Fehlermeldungen bleiben sichtbar), die Kacheln blenden ihr Zahnrad aus. Es ist eine reine Darstellung ohne Sicherheitswirkung: Schreibzugriffe laufen weiter über FHEMWEB und `allowed`.

Vorschau: Der Button „Vorschau“ öffnet `index.html?mode=preview` in einem neuen Fenster. Der Modus verhält sich wie der Ansichtsmodus, liest aber den Entwurf (`get draft`) statt des Live-Stands und blendet den Entwurfshinweis aus.

Entwurfsänderungen werden im Frontend der Reihe nach gespeichert. Vor `publish` und `discard` müssen sowohl ausstehende Layoutänderungen als auch alle laufenden Entwurfsspeicherungen abgeschlossen sein; ein fehlgeschlagener Speichervorgang verhindert die Aktion und wird angezeigt. So kann eine schnelle Veröffentlichung nicht vor dem Speichern der Theme-Änderung den vorherigen Stand übernehmen.

## WYSIWYG-Editor und Medien

**Farben (S21):** Der Editor setzt Farben per `foreColor`/`hiliteColor` (mit `styleWithCSS`). Der Cleaner wandelt sie in `<span style="color:#rrggbb;background-color:#rrggbb">` um (auch `font`, `mark` und Stile an anderen Tags). Das Modul akzeptiert `style` nur an `span` und nur genau in dieser Form; Namen, Kurzformen, weitere Eigenschaften und `url()` werden abgewiesen.

**Navigationseinträge (S20):** `navigation.items` ist optional: `[{"page","label","width","height"}]` (`label` 1–64 Zeichen, `width` 40–600, `height` 24–200, je Seite höchstens ein Eintrag, `page` muss existieren). `sizeNav()` setzt für Einträge ohne eigene Maße die Größe des größten Eintrags.

Platzhalter im Textbaustein (S45): Der Text enthält `{{Device:reading|filter}}` als normalen Text; `FHEMCMS_ValidateHtml` lässt ihn zu, weil die Zeichen im Textbereich erlaubt sind. Zusätzlich lehnt der Server mehr als 20 verschiedene Devices je Text ab. Die Shell leitet die Devices zur Laufzeit aus dem Text ab (`devicesOf` in `fhem-cms.js`, `extractDevices` aus `js/freehtml.js`), abonniert sie wie beim freien HTML und gibt `cms-text` per `data` eine Map Device → [Hauptdevice, Kanäle]. `cms-text` ersetzt die Platzhalter nach der Bereinigung in den Textknoten (`substituteIn`, nur Text, nie HTML). Im Editor sind Platzhalter unteilbare Bausteine (`.cms-ph`, `contenteditable=false`); `chipify` wandelt beim Öffnen, `serializeArea` beim Speichern um. `document.execCommand` überspringt `contenteditable=false`-Bausteine; deshalb zieht `formatChips` in `richtext.js` Fett, Kursiv, Unterstrichen, Durchgestrichen, Textfarbe, Hervorhebung und `removeFormat` auf Platzhalter in der Auswahl nach (Flags `data-b/i/u/s/color/bg`), und `serializeArea` schreibt sie als `<b>`, `<i>`, `<u>`, `<s>`, `<span style>` um den `{{…}}`-Text. `insertNode` legt einen Platzhalter nie direkt in die Editor-Fläche, sondern in einen Absatz (sonst Zeilenumbruch). Der gemeinsame Suchdialog liegt in `js/placeholder-picker.js` und wird auch vom freien HTML benutzt; jedes neue Widget mit Texteingaben nutzt ihn ebenfalls, statt eigene Device-Suchen zu bauen.

Der Textbaustein nutzt einen eigenen, schlanken Editor auf `contenteditable` (`js/richtext.js`, keine Fremdbibliothek). Funktionen: fett, kursiv, unterstrichen, durchgestrichen, Überschriften 1–3, Absatz, Zitat, Listen, Ausrichtung, Links, Tabellen (Zeilen/Spalten einfügen und löschen), Bilder, Rückgängig/Wiederholen. Alte Markdown-Bausteine werden beim Öffnen des Editors nach HTML überführt und beim Speichern als `html` abgelegt.

**Sicherheitsmodell (zwei unabhängige Prüfungen mit gleicher Allowlist):**

- Frontend: `cleanHtml`/`renderHtml` parsen mit `DOMParser` (inert) und bauen ein neues DOM nur aus erlaubten Elementen. Die Funktion wird für Einfügen, Speichern und Anzeige benutzt; es gibt kein `innerHTML` auf Live-Daten.
- Modul: `FHEMCMS_ValidateHtml` lehnt alles Unerlaubte ab, statt es umzuschreiben. Erlaubt sind `p`, `h1`–`h3`, `blockquote`, `ul`, `ol`, `li`, `table`, `thead`, `tbody`, `tr`, `th`, `td`, `strong`, `em`, `u`, `s`, `code`, `br`, `hr`, `a` (nur `href`: `http(s)://`, `mailto:` oder `#/<seite>`) und `img` (nur `media/<32 Hex>.png|jpg|gif`). Klassen nur aus `cms-align-*`, `cms-img-*` und `cms-w-1` bis `cms-w-100` (1-%-Schritte). Keine Event-, Style- oder sonstigen Attribute. Grenzen: 50000 Zeichen, 3000 Elemente, Tiefe 30.
- Links werden mit `target="_blank"` und `rel="noopener noreferrer"` gerendert.

**Bildgröße:** Ein Ziehpunkt (`.rt-handle`, außerhalb der editierbaren Fläche und deshalb nie Teil des gespeicherten HTML) sitzt an der unteren rechten Ecke des gewählten Bildes. Zeigerbewegung oder Pfeiltasten setzen die Klasse `cms-w-<1..100>` (Anteil an der Textbreite, Höhe folgt über `height:auto`); die feinste Auflösung beträgt einen Prozentpunkt. Ältere Klassen `cms-w-25|50|75|100` bleiben gültig.

**Bilder:** Upload per `set <CMS> media <base64>` (nur PNG, JPEG, GIF, höchstens 3 MiB, Prüfung der Magic-Bytes, kein SVG/WebP). Ablage unter `www/fhem-cms/<Device>/media/<md5>.<ext>` (Deduplizierung per MD5, atomares Schreiben, höchstens 200 Dateien). Der Rückgabewert ist der relative Pfad. `get <CMS> media` listet die Dateien. FHEMWEB liefert nur `png`, `jpg` und `gif` mit Bild-MIME-Typ aus, deshalb sind andere Formate ausgeschlossen. Bilder werden noch nicht automatisch gelöscht (Folge-Story); `purge` entfernt den Medienordner.

## Semantische Smart-Home-Statusfarben (Refs #167)

Die Farbzustands-Inventur umfasst folgende vorhandene Anzeigen:

- `cms-switch` kennt nur generisches An/Aus und keine Geräte-Rolle; ein grüner
  Aktivzustand wäre daher irreführend. An/Aus/Unbekannt werden farbunabhängig
  symbolisiert; der unbekannte Zustand erhält keinen `aria-checked=false`-Wert.
- `cms-icon` ordnet explizite Benutzerwerte Icons und frei gewählten Farben zu.
  Diese Farben bleiben unverändert; nicht zugeordnete Rohwerte erscheinen
  ausdrücklich als unbekannt und ohne Statusfarbe. Ein neuer Farbeintrag schlägt
  den aktuellen Theme-Akzent vor. Im Zuordnungsdialog stehen zusätzlich
  ausdrücklich auswählbare semantische Farbpaletten für Licht, Heizen, Kühlen,
  sicher/geschlossen und offen/Alarm bereit. Die Palette ist ein manueller
  Vorschlag je Statuswert, keine Geräteklassifikation; das gespeicherte Schema
  bleibt beim vorhandenen Hex-Farbwert. Die Presets berücksichtigen beim Wählen
  das aktive helle bzw. dunkle Theme.
- `cms-thermostat` zeigte jeden Batteriewert grün, auch ohne Klassifikation.
  Der Wert bleibt Text und verwendet nun die normale Textfarbe. Die
  Ventil-Leiste bleibt eine Prozent-Grafik; Betriebsarten werden als Text
  angezeigt und nicht automatisch als Heizen/Kühlen klassifiziert.
- `cms-calllist` kennzeichnet Anrufzustände mit Symbolen und zugänglichen
  Beschriftungen, nicht mit Farben.

Die Regression liegt in `t/64_status_colors.html`; der gemeinsame
Browserläufer `node --test t/35_schema5_scaling.test.js` prüft den realen
Widget-Renderer in mehreren Themes.

## Kacheln verschieben (Bearbeitungsmodus)

Im Bearbeitungsmodus (`layoutMode = !VIEW_MODE`, kein Umschalter mehr) liegt über jeder Kachel eine durchklickbare Ebene `.cms-drag-layer` mit dem Zuggriff `.cms-drag-handle` (Kachelkopf, rechts 3 rem für das ⚙ frei; bei der Navigation am unteren Rand) und dem Größengriff. Die Werkzeugleiste (`.cms-toolbar`, `role=toolbar`) ist eine schwebende (`position: fixed`, nicht im Raster enthaltene) Menüleiste aus vier `details`-Dropdowns (`makeMenu`: Datei, Bearbeiten, Einfügen, Ansicht; `closeMenus()` hält immer nur eines offen und schließt bei Klick außerhalb). Gitternetz (S23): `syncGuides()` legt als erstes Kind des Rasters `.cms-guides` (Subgrid, `pointer-events: none`) mit einer leeren Zelle je Rasterfeld an; Zustand in `localStorage` (`fhem-cms-show-grid`). Meldungen: `setStatus`/`updateIndicator` schreiben Status und Entwurfshinweis in die Box `.cms-status-box` (im `body`, Klick auf die `.cms-status`-Zeile schaltet sie um); die Zeile erscheint im Bearbeitungsmodus per CSS als rotes „!“ oben rechts. Die Werkzeugleiste sitzt oben links in Blau. Der Griff wird für jede Kachel angelegt. Die Kachel lässt sich per Maus oder Touch ziehen oder mit dem fokussierten Griff per Pfeiltasten um eine Zelle verschieben. Die Zelle unter dem Zeiger wird aus der tatsächlichen Spurbreite und den berechneten Zeilenhöhen des CSS-Rasters ermittelt (`js/layout.js`). Überlappende Kacheln rutschen nach unten (`moveWidget`), das Ergebnis wird beim Loslassen (bei Pfeiltasten nach 700 ms Ruhe oder beim Verlassen des Griffs) über die normale Konfigurationsspeicherung geschrieben. Schlägt das Speichern fehl, springt das Layout auf den gespeicherten Stand zurück. Die Größe ändert ein Griff unten rechts (`attachResize`, `resizeWidget` in `js/layout.js`; ziehen per Zeiger oder Umschalt+Pfeiltasten am Kachel-Griff). `w` wird auf die freien Spalten rechts von `col` begrenzt, `h` auf höchstens 1000; überlappende Kacheln rutschen wie beim Verschieben nach unten. Die Konfigurationsdialoge enthalten keine Rasterfelder mehr: `collectWidget` übernimmt `grid` unverändert, neue Kacheln erhalten Spalte 1, die erste freie Zeile und eine Standardgröße (`addWidget`). Auf schmalen Bildschirmen (einspaltig) sind die Griffe ausgeblendet.
