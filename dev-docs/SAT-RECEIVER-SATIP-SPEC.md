# SAT-Receiver: SAT>IP-Spezifikation

## Klarstellung zur Bedienung und Architektur

Die SAT>IP-Gerätesuche und der Sendersuchlauf werden im Widgetdialog als Modal
gestartet und angezeigt. Die SAT>IP-Suche erfolgt direkt im Widget; alternativ
ist die manuelle IPv4-Eingabe möglich. Ein separates FHEM-Device für den
SAT>IP-Server ist nicht erforderlich. Das bestehende FHEMCMS-Backend auf dem
FHEM-Server übernimmt die technische Kommunikation und den Streaming-Proxy;
ein zusätzlicher eigenständiger Dienst ist nicht vorgesehen.
Enigma2 bleibt über das bestehende FHEM-Device angebunden.

Die Tonwahl für direkte SAT>IP-Wiedergabe erfolgt im Live-Player, nicht im
Konfigurationsdialog. Das Backend ermittelt MPEG-/AAC-/AC-3-/E-AC-3-Spuren
und vorhandene Sprachangaben aus der aktuellen PMT, ohne erneuten Suchlauf
oder Umwandlung. `audio=tracks` am Streamendpunkt liefert die Metadaten,
`audio=<pid>` wählt eine erneut validierte Spur und reduziert die ausgegebene
PMT auf diese Auswahl. Der Player bevorzugt vom Browser unterstützte Codecs,
kennzeichnet nicht unterstützte Spuren und merkt Sprache/Codec nur je Widget
in der Sitzung. Eine MIME-Freigabe garantiert nicht jede Codecprofilvariante.
Vorhandenes `satipAudio` bleibt als nachrangige Startpräferenz kompatibel;
fehlende explizit ausgewählte PIDs werden ohne Rückfall gemeldet.
### Ergänzung: SDT-Klassifizierung, Export und Filter (Refs #409)

SDT `0x42`: Bit 12 (`free_CA_mode`) als `encrypted`-Boolean; zusätzliche
PMT-CA-Kennzeichnung verhindert falsches FTA. Descriptor `0x48`:
`0x01/0x16` TV/SD, `0x19` TV/HD, `0x1f` TV/UHD, `0x02/0x0a` Radio/Audio,
`0x0c` Daten; andere Typen und ungültige/leere DVB-Namen verwerfen.
Verschlüsselte Dienste jetzt sichtbar speichern statt verwerfen, aber
Stream- und Tonspurzugriff vor Receiverkontakt im Front- und Backend sperren.
`satipIncludeData` ist eine gespeicherte Widget-/Receiverprofiloption
(Standard false), kein CMS-Attribut; Dateneinträge sind nicht abspielbar.
Export ergänzt `service_id`, `type`, `quality`, Boolean `encrypted` und
die Receiver-URL mit PIDs 0, 17, PMT und vorhandenen Video-/Audio-PIDs.
Altlisten nicht verändern, fehlende Metadaten unbekannt lassen.
Korrektur #410: In der Receiversteuerung direkt über Suchfeld und Optionsliste
(nicht im Widgetkopf): Alle/TV/Radio, Alle/HD & UHD, Nur freie Sender (FTA),
kombinierbar mit Satellit und Suche ohne Umschaltaktion.
HD-/UHD-Badges und zugängliches Schloss; Pay-TV-Hinweis nennt fehlende
Entschlüsselung am EyeTV Netstream 4Sat. Gewähltes Radio an echtes
Audioelement im kompakten Feld anhängen, unabhängig vom Listenfilter.
Bestätigte Senderauswahl startet unmittelbar die Wiedergabe, auch aus
gestopptem Zustand. Kein Doppelstream beim bereits laufenden gleichen Sender;
Pay-TV-/Datensperren und nebenwirkungsfreie Suche/Filter bleiben erhalten.
LR startet erst nach erfolgreichem Senderbefehl.

Ergänzung #407, korrigiert durch #408: Scanquellen werden als `satipSources`
im Widget gespeichert (Standard `1,2`, explizite Auswahl oder `auto` für 1–4),
nicht als CMS-Attribut. `satipSatellites` speichert die Satellitenauswahl.
Gemeinsame receivergebundene Profile bieten Einstellungen mit oder ohne
Senderliste allen CMS desselben FHEM-Servers an. Neue Versionen werden
je Widget ausdrücklich übernommen; Speichern und Veröffentlichen bleiben
erforderlich, andere Widgets wechseln nicht automatisch.
Zwei Sekunden ohne TS überspringen nur
die Probe, nicht alle Referenzen dieser Quelle; Anschlussstatus bleibt unbekannt.
NIT `0x41` ergänzt vollständige Transponderkandidaten getrennt von `0x40`.
Nur die aktuelle, mit PAT/SDT passende NIT bestätigt den Satelliten.
Senderexport ergänzt `satellite` und `src`, ein Satellitenfilter schaltet
nicht um. `eyetv_channels.json` ist ein expliziter Download je veröffentlichtem
Widget mit Receiver-HTTP-Stream-URLs, keine globale Ersatzdatei.
Der externe XML-Fallback wird separat spezifiziert; Geräteabnahme bleibt offen.

Ergänzung #405: Astra 28,2° verwendet zusätzliche Europa-/UK-
Starttransponder, wenn die erste Referenz nicht empfangen wird. Nur ausgewählte
Satelliten bleiben im Suchlauf; Empfang muss weiterhin per SI bestätigt sein.
Details und offene Geräteabnahme stehen in der Entwicklungsdokumentation.

Ergänzung #406: Der letzte gestartete SAT>IP-Sender wird zentral je CMS/Widget
mit stabiler Senderidentität gespeichert. Ein neuer Live-Aufruf stellt ihn
einschließlich TV-/Radio-Modus wieder her und versucht die Wiedergabe;
Browserblockaden lassen den Play-Button verfügbar. Vorschauen bleiben
nebenwirkungsfrei. Ein ausdrücklicher Stop bleibt bei späteren Updates erhalten.

### Ergänzung: EPG im laufenden SAT>IP-Stream (Refs #404)

PID 18 liefert EIT present/following für den gewählten Service. Auswertung
und autorisierte Metadatenabfrage verwenden ausschließlich den bestehenden
Streamzustand; keine zusätzliche Tunersitzung oder Serverinstallation.
Jetzt-/Danach-Titel stehen im Player, Beginn, Dauer und Kurzbeschreibung
in der Receiversteuerung. Fehlende Daten und Parser-/Textfehler werden getrennt
angezeigt, die Wiedergabe bleibt davon unabhängig. Stoppen und Senderwechsel
entfernen alte Daten und beenden die Abfragen. Unterstützte Textkodierungen
und offene Decoder-/Geräteabnahme stehen in der Entwicklungsdokumentation.
Vollständiger Programmführer und erweiterte Beschreibungen bleiben außerhalb
dieses Ausbaus.

Die Senderauswahl bietet eine Teilstringsuche im einzigen Auswahlfeld mit
gefilterter Trefferliste, Tastaturbedienung und Touch-Auswahl; Suchen allein
schaltet nicht um. Dies gilt auch für LR/Enigma2: Erst Bestätigen sendet den
validierten FHEM-Senderbefehl. Satellitencheckboxen stehen neben der Bezeichnung.
Der Suchlauf prüft nur ausgewählte Satelliten (Astra 19,2°, Hotbird 13,0°,
Astra 28,2° Ost) auf Quellpositionen 1 bis 4; die Vorauswahl bestätigt keinen
Anschluss. Astra 28,2° beginnt auf 11778 MHz V, DVB-S/QPSK, SR 27500, FEC 2/3
und verfolgt passende NIT-Transponder; echte Empfangsprüfung bleibt offen.
Der Fortschritt zeigt Zielsatellit, Quelle und Transponderdaten getrennt von
Empfangshinweisen. Der Balken zählt abgeschlossene Proben relativ zur bisher
bekannten, durch NIT erweiterbaren Gesamtzahl. RTSP-Verbindungsabbrüche beim
SETUP sind fehlgeschlagene Einzelproben, keine normalen Abschlussmeldungen;
die Suche läuft weiter. Technische Details bleiben aufklappbar, ein kompletter
Suchlauffehler wird weiterhin als Fehler angezeigt.
Stefan bestätigte die Live-Tonwahl nach Videostart auch in
Safari und auf dem iPad.
Vollbildrückkehr soll laufende Wiedergabe ohne erneuten Start fortsetzen und
ausdrückliche Pause erhalten. Stefan bestätigte die bisherige AC-3-Wiedergabe
von „Das Erste“ auf dem iPad; die neue Live-Tonwahl und Vollbildkorrektur bleiben
geräteabhängig abzunehmen. LR-Wiedergabe und -Ton bleiben unverändert.

Für den HTTP-Abruf von Gerätebeschreibungen hat Stefan abweichend von der
unten wiedergegebenen ursprünglichen Vorgabe `HttpUtils_Connect` mit begrenzten
nicht blockierenden Lesevorgängen freigegeben. Grund ist das fehlende harte
Empfangslimit von `HttpUtils_NonblockingGet`.

## 1. VERBINDLICHE CODE- & ARCHITEKTURVORSCHRIFTEN

- Ansprache: Entwickler ist Stefan, Kommunikation immer auf Deutsch, präzise, ohne Fülltext.
- Kein Bundler vorhanden: NIEMALS import ... from 'lit' schreiben. LitElement, html, css, unsafeCSS ausschließlich aus ../js/fcui-runtime.js (bzw. ./fcui-runtime.js) importieren.
- Shadow DOM & Styles: In LitElement-Klassen im constructor() KEIN this.attachShadow() aufrufen. Externe CSS-Variablen in static styles = css`...` (wie widgetDesignCss, dialogGroupStyles) zwingend in unsafeCSS(...) wrappen. customElements.define(...) mit if (!customElements.get(...)) absichern.
- Surgical Changes: Keine Sammel-Edits an unbeteiligten Widgets (cms-value.js, cms-gauge.js etc.), keine .bak-Dateien im Repo. Große Dateien (FHEM/01_FHEMCMS.pm, fcui-runtime.js) niemals komplett einlesen (immer search_files + read_file mit max. 120 Zeilen).
- Perl- & Security-Regeln: use strict; use warnings; SSRF-Schutz auf private IPv4-Netze (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16); URL-Pfade vor Regex-Prüfung mit split(/\?/, $path, 2) trennen; HTTP-Abfragen nicht-blockierend (HttpUtils_NonblockingGet); ffmpeg-Prozesse ausschließlich mit Argument-Array (ohne Shell-Interpolation) starten und bei Verbindungsabbruch sofort sauber beenden (Tuner-Freigabe).
- Pflicht-Preflight vor jedem Commit: find www -name "*.js" -exec node --check {} +, kein bare 'lit'-Import, perl -Ilib -c FHEM/01_FHEMCMS.pm, npm run build:check && node --test t/35_schema5_scaling.test.js, sowie Browser-Konsolenprüfung (0 Fehler). Kein git push ohne ausdrückliche Ja/Nein-Freigabe von Stefan.

## 2. TECHNISCHES ZIEL & KOMPATIBILITÄT

Erweiterung des sat-receiver-Widgets (www/fhem-cms/components/cms-sat-receiver.js, www/fhem-cms/js/sat-receiver.js, FHEM/lib/FHEMCMS/SatStream.pm, FHEM/01_FHEMCMS.pm), sodass neben bestehenden Enigma2-FHEM-Devices auch alle standardkonformen SAT>IP-Server (EN 50585 / urn:ses-com:device:SatIPServer:1, z. B. Elgato EyeTV Netstream 4Sat, Kathrein EXIP, Digital Devices Octopus NET, Telestar Digibit, Triax TSS, FRITZ!Box Cable, TVHeadend/minisatip) ohne separates FHEM-Device direkt per IP eingebunden werden können.

## 3. USER STORIES & AKZEPTANZKRITERIEN

### Story 1: Gemeinsames Auto-Discovery für Enigma2 und SAT>IP im Netzwerk

- Im Konfigurationsdialog von cms-sat-receiver werden alle verfügbaren Receiver in einer gemeinsamen Auswahlliste angezeigt, gruppiert in "Enigma2 (FHEM)" (alle FHEM-Devices vom TYPE eq 'ENIGMA2') und "SAT>IP (Netzwerk)".
- Neuer Backend-Endpunkt /fhemcms-sat-discover: Sendet SSDP M-SEARCH Multicast an 239.255.255.250:1900 (ST: urn:ses-com:device:SatIPServer:1, Timeout 2s), ruft die LOCATION-XML ab (z. B. http://192.168.178.23:81/description.xml) und liefert JSON mit friendlyName, modelName, modelNumber, serialNumber, host, port und satipCap (<satip:X_SATIPCAP>, z. B. DVBS2-4).
- Zusätzlich manuelle IPv4-Eingabe mit Sofort-Prüfung der description.xml (falls Multicast im Subnetz blockiert ist).

### Story 2: Tuner-, Empfangsart- und Satelliten-/DiSEqC-Erkennung vor dem Suchlauf

- Aus <satip:X_SATIPCAP> automatisch Empfangsart (DVBS/DVBS2, DVBC, DVBT/DVBT2) und Tuner-Anzahl ableiten.
- Neuer Backend-Endpunkt /fhemcms-sat-probe: Prüft bei DVB-S/S2 vor dem Scan in max. 2 Sekunden per kurzem RTSP/ffmpeg-Probe auf src=1 (Astra 19.2E, Referenz-Transponder 11494 H) und optional src=2 (Hotbird 13.0E, 11054 H), welche Satelliten-Positionen ein Signal liefern, und zeigt erkannte Positionen vorausgewählt im Dialog an.

### Story 3: Komfortabler Sendersuchlauf, Speicherung & erneuter Scan

- Speicherung getrennt von config.json: Gefundene Sender werden unter www/fhem-cms/<CMS-Device>/sat-channels-<widgetId>.json gespeichert (inkl. scannedAt, source, satellites, tvCount, radioCount). Beim Löschen des Widgets wird diese Datei mit entfernt. In config.json stehen nur schlanke Verweise (sourceType: 'enigma2' | 'satip', device bzw. satipHost, satipName, satipCap, mediaMode: 'tv' | 'radio').
- Neuer Backend-Endpunkt /fhemcms-sat-scan: Scannt die Transponder schrittweise, liest PAT/SDT aus und speichert Sendername, Service-ID, Tuningdaten, vorhandene Video-/Audio-PIDs, DiSEqC-Quelle, Satellit und Typ (kind: 'tv' | 'radio' | 'data') sowie Qualität und Verschlüsselungsflag. Ab #409 Pay-TV sichtbar erhalten, Datendienste nur mit Widgetoption aufnehmen.
- UI im Dialog: Fortschrittsanzeige während des Scans (Transponder X/Y, gefundene TV-/Radiosender) + Abbrechen-Button. Nach Abschluss Anzeige von Datum und Senderanzahl sowie Button "Erneuten Suchlauf starten".

### Story 4: Einheitliche TV- & Radio-Umschaltung (Enigma2 & SAT>IP)

- Enigma2: `/fhemcms-sat-enigma-channels` liest per nicht-blockierendem OpenWebif-Aufruf TV- und Radio-Bouquets (`getallservices` und `getallservices?type=radio`), cached sie fünf Minuten pro Device und fällt bei Fehlern auf `helper.bouquet` zurück. Die Streamauswahl verwendet eine validierte `servicereference` direkt.
- Enigma2-Senderwechsel bleibt lokal im Widget: `channel`, `channelUp` und `channelDown` senden keine FHEM-Befehle. Der Stream nutzt den freien Receiver-Tuner; das laufende Fernsehbild wird nicht umgeschaltet.
- Senderbezogenes EPG fragt `epgservice?sRef=...` nicht-blockierend ab, cached je Service-Referenz 30 Sekunden und fällt ohne verfügbare OpenWebif-Daten auf die FHEM-EPG-Readings zurück. Zeiten, Laufzeitbalken und Beschreibungen beziehen sich auf den gewählten Streamsender.
- Widget-UI: Alle/TV/Radio- und Bouquet-Filter stehen für Enigma2 direkt bei der Senderliste; SAT>IP behält Satelliten-, Qualitäts- und FTA-Filter. Im Radiomodus verwendet das Widget ein Audioelement und zeigt eine Audio-Ansicht; das Info-Panel kann Enigma2-Signalstärke und Bitfehlerrate anzeigen.

### Story 5: Live-Streaming-Proxy für SAT>IP (FHEMCMS::SatStream)

- SatStream.pm erkennt sourceType eq 'satip', lädt den gewählten Sender aus sat-channels-<widgetId>.json und baut die RTSP-URL: rtsp://<satipHost>:554/?src=<src>&freq=<freq>&pol=<pol>&msys=<msys>&sr=<sr>&pids=0,<pmt>,<vpid>,<apid>.
- Startet ffmpeg im Passthrough/AAC-Modus: für TV (-rtsp_transport tcp -i <rtspUrl> -c:v copy -c:a aac -b:a 192k -f mpegts pipe:1) und für Radio (-rtsp_transport tcp -i <rtspUrl> -vn -c:a aac -b:a 192k -f mpegts pipe:1).
- Beendet ffmpeg sofort beim Schließen des Streams oder Senderwechsel (gibt den SAT>IP-Tuner frei).

## 4. UMSETZUNGSSCHRITTE

- Schritt 1: Datei dev-docs/SAT-RECEIVER-SATIP-SPEC.md anlegen und Backend (SatStream.pm & 01_FHEMCMS.pm: Discovery, Probe, Scan, Kanal-JSON-Speicher, SAT>IP-RTSP-Proxy) umsetzen. Danach stoppen und Stefan zur Prüfung melden.
- Schritt 2: Enigma2 Radio-Bouquets in sat-receiver.js und SatStream.pm ergänzen.
- Schritt 3: Konfigurationsdialog in cms-sat-receiver.js (kombiniertes Discovery, manuelle IP, Satelliten-Anzeige, Suchlauf mit Fortschritt & Re-Scan) umsetzen.
- Schritt 4: TV/Radio-Umschalter und Radio-Ansicht in cms-sat-receiver.js integrieren.
- Schritt 5: Tests (t/*sat*.test.js, t/*sat*.t) und Pflicht-Preflight ausführen.
