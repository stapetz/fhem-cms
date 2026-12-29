---
applyTo: "FHEM/**/*.pm"
---

# Backend- & Perl-Vorgaben (FHEM)

## 1. Perl-Standards & Abhängigkeiten
- Jedes Modul beginnt mit `use strict;` und `use warnings;`.
- Keine zusätzlichen CPAN-Abhängigkeiten einführen: Ausschließlich FHEM-Core-Funktionen und Perl-Standardmodule (z. B. `JSON::PP` statt `JSON`) verwenden.
- Externe Prozesse (z. B. `ffmpeg`) ausschließlich mit Argument-Array starten (niemals über Shell-Interpolation) und bei Verbindungsabbruch sofort beenden.

## 2. Sicherheit & Netzwerk
- **SSRF-Schutz:** Netzwerk-Probes und Streams sind strikt auf private RFC1918-IPv4-Netze (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) begrenzt. URL-Pfade vor Regex-Prüfungen mit `split(/\?/, $path, 2)` trennen.
- **Non-Blocking I/O:** FHEM-Hauptprozess niemals blockieren. Für HTTP-Abfragen `HttpUtils_NonblockingGet` (bzw. `HttpUtils_Connect` bei harten Byte-Limits) und für CPU-/Netzwerk-Tasks `BlockingCall`-Worker mit festen Zeit- und Parallelitätslimits nutzen.
- **Pfadsicherheit:** Keine Symlinks folgen, kein Path-Traversal (`..`) zulassen. Nicht-öffentliche Dateien (`assets/`, `config.json`, `draft.json`) liegen unter `fhem-cms-data/<Device>/` außerhalb von `www/`.
- **Logging:** Niemals Sitzungs-/CSRF-Token, Zugangsdaten oder vollständige Konfigurations-/Upload-Inhalte loggen.

## 3. Konfigurations- & Schema-Vertrag
- **Schemata:** Unterstützt werden Schema 5 (Grid), Schema 6 (Freeform & Pins) und Schema 7 (Widget-Container-Baum). Bestehende Daten beim Laden niemals stillschweigend migrieren oder umschreiben. Downgrades verhindern.
- **Grenzwerte:** Max. 1 MiB Konfigurationsgröße, max. 50 Seiten, max. 200 Widgets pro Seite (inkl. Container-Kindern, max. Verschachtelungstiefe 16), max. 200 Bedingungsregeln.
- **Atomares Schreiben:** Immer über temporäre Datei + `rename` schreiben. Zustandsänderungen (Entwurf, Publish, Assets, Blueprints) prüfen den SHA-256-Zustandstoken und weisen veraltete Stände ab.
- **JS/Perl-Parität:** Validierungsregeln (z. B. `widget-tree-contract.json`, `freehtml`, `schema6`) müssen exakt den Regeln im Frontend entsprechen.
