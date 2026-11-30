import { parseFtui2Html, detectFtuiVersion, validFtuiPath } from './ftui-import-parser.js';
import { parseFtui3Html } from './ftui3-import-parser.js';
import { buildFtuiImport, ftuiDisplayName, FTUI_TARGETS } from './ftui-import-mapping.js';
import { parseFuipMigration } from './fuip-import-parser.js';
import { installCloseStyles, styleCloseButton } from './close-button.js';
import { formatDateDisplay } from './date-display.js';
import { buildSourcePreview } from './ftui-source-preview.js';

const STATUS = { mapped: 'Bereit', review: 'Prüfung erforderlich', unsupported: 'Nicht unterstützt', skipped: 'Ausgelassen' };
const REASONS = {
  HTML_REQUIRES_EDIT: 'Dieses Element konnte nicht automatisch übersetzt werden. Anderes Widget auswählen und zuordnen oder Element auslassen.',
  HTML_RUNTIME_REQUIRES_REVIEW: 'Quellskripte oder Spezialfunktionen sind nicht übersetzt. HTML-Inhalt und fehlende Funktionen prüfen und freigeben.',
  TABLE_REQUIRES_MAPPING: 'Readingtabelle benötigt 1–40 eindeutige Zeilen mit Device und Reading. Zeilenmapping bearbeiten.',
  TABLE_SOURCE_REQUIRES_REVIEW: 'Quellfilter oder Zeitstempel können von der nativen Tabelle abweichen. Zeilen oder HTML nacharbeiten und Tabellenprüfung bestätigen.',
  FUIP_MULTI_BINDING: 'Mehrere Devices/Readings benötigen eine passende Tabellen- oder HTML-Zuordnung. Einzelfelder werden nicht geraten.',
  FUIP_BEHAVIOR_REVIEW: 'FUIP-Styles, Defaults, Vorlagen und Zusatzfunktionen werden nicht ausgeführt. Bindings, Layout und Verhalten nach dem Import prüfen.',
  FUIP_COMPLEX_VIEW: 'Remote-System, Popup oder Zeitstempelanzeige: keine vollständige automatische Übersetzung. Passendes Zielwidget ausdrücklich auswählen und zuordnen.',
  LAYOUT_APPROXIMATION: 'Das Raster wird angenähert; zusammengesetzte Kacheln werden in einzelne CMS-Widgets aufgeteilt.',
  RUNTIME_CONTENT_NOT_ANALYZED: 'Laufzeitgenerierte Inhalte, FUIP und inaktive Templates müssen separat nachgebaut werden.',
  ACTIVE_OR_EXTERNAL_CONTENT_NOT_IMPORTED: 'Skripte, CSS und externe Inhalte werden nicht geladen oder übernommen.',
  UNSUPPORTED_WIDGET: 'Für dieses Spezialwidget ist keine automatische Zuordnung vorhanden.',
  UNMAPPED_ATTRIBUTES: 'Weitere Quellattribute werden nicht übernommen. Darstellung und Verhalten prüfen.',
  COMPLEX_DEVICE_BINDING: 'Mehrfachgerätebindung: einzelne Geräte manuell zuordnen.',
  COMPLEX_READING_BINDING: 'Readingbindung oder Transformation ist nicht eindeutig unterstützt.',
  COMPLEX_WRITE_BINDING: 'Ausgabebinding ist mehrdeutig oder verwendet nicht unterstützte Ausdrücke.',
  INVALID_GEOMETRY: 'Unvollständige Rasterangaben werden durch ein kollisionsfreies CMS-Raster ersetzt.',
  WIDGETS_OUTSIDE_TILES: 'Elemente außerhalb der Quellkacheln sind nicht im Import enthalten.',
  WRITE_ACTION_REQUIRES_APPROVAL: 'Gerät, Reading und Befehle prüfen; Schreibaktion einzeln freigeben.',
  WRITE_ACTION_REQUIRES_REVIEW: 'Schreibaktion separat prüfen.',
  MISSING_DEVICE: 'FHEM-Gerät zuordnen.',
  MISSING_READING: 'Reading ausdrücklich zuordnen; es wird kein Standardreading erfunden.',
  IMPLICIT_READING_REQUIRES_REVIEW: 'Das Quellreading ist implizit und muss angegeben werden.',
  INVALID_WRITE_COMMAND: 'Nur ein eindeutiger Befehl ohne zusätzliche Parameter kann als Taster übernommen werden.',
  PARAMETERIZED_SWITCH_COMMAND: 'Dieser Schalter verwendet Parameter; passende native CMS-Befehle manuell festlegen.',
  STATE_COMMAND_MISMATCH: 'Statuswerte und Schaltbefehle passen nicht zum CMS-Schaltervertrag.',
  INVALID_SWITCH_ACTIONS: 'Zwei verschiedene, eindeutige Schaltbefehle angeben.',
  MISSING_THERMOSTAT_READINGS: 'Ist- und Solltemperaturreading ausdrücklich zuordnen.',
  THERMOSTAT_COMMAND_MISMATCH: 'Der Thermostat benötigt das Sollreading als Set-Befehl.',
  SEPARATE_WRITE_DEVICE: 'Lese- und Schreibgerät unterscheiden sich. Zuordnung manuell prüfen.',
  MEDIA_REQUIRES_ASSIGNMENT: 'Bild separat im Assetmanager auswählen; Quell-URLs bleiben unberührt.',
  MISSING_LINK_TARGET: 'Zielseite fehlt. Zugehörige HTML-Datei mit passendem relativem Pfad ergänzen.',
  UNRESOLVED_PAGE_REFERENCE: 'Externer oder nicht eindeutiger Seitenlink wird nicht übernommen.',
  STATUS_MAPPING_REQUIRES_REVIEW: 'Statussymbol benötigt eindeutige Werte, Icons und Hexfarben.',
  UNSUPPORTED_TRANSFORMATION: 'Transformation kann nicht unverändert in CMS übersetzt werden.',
  TRANSFORMATION_AS_TEXT: 'Zahlenformatierung wird als CMS-Text mit Readingfilter übernommen.',
  CLOCK_STYLE_REQUIRES_REVIEW: 'Uhr wird digital angelegt; gewünschte Darstellung anschließend einstellen.',
  SLIDER_RANGE_FROM_FHEM: 'Reglergrenzen kommen aus FHEM PossibleSets, nicht aus dem Quell-CSS.',
  CHART_SOURCE_REQUIRES_REVIEW: 'Diagrammquelle und Reading ausdrücklich auswählen und anschließend prüfen.',
  INVALID_UNIT: 'Einheit ist ungültig oder länger als 16 Zeichen.',
  SKIPPED_BY_USER: 'Dieses Element wird auf Wunsch nicht übernommen.',
  SOURCE_ATTRIBUTES_REQUIRE_REVIEW: 'Quellattribute beeinflussen möglicherweise das Verhalten. Zielwidget ausdrücklich auswählen und Zuordnung prüfen.',
};
const element = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
function button(text, callback, className = 'cms-button') {
  const node = element('button', text);
  node.type = 'button'; node.className = className; node.addEventListener('click', callback);
  return node;
}
function field(label, node) {
  const wrapper = element('label', label);
  wrapper.append(node); return wrapper;
}
function discoveryTable(headers) {
  const table = element('table'); table.className = 'cms-ftui-discovery-table';
  const head = element('thead'), row = element('tr');
  for (const title of headers) { const cell = element('th', title); cell.scope = 'col'; row.append(cell); }
  head.append(row);
  const body = element('tbody'); table.append(head, body);
  return { table, body };
}
const safeName = value => typeof value === 'string' && /^[A-Za-z0-9_.-]{1,128}$/.test(value) ? value : '';

export class FtuiImportPanel {
  #root; #controller; #browser; #services; #onClose; #token; #config;
  #sources; #results; #status; #apply; #close; #analyse; #ack; #fhemList; #fhemRoot; #deviceList;
  #documents = []; #overrides = {}; #plan = null; #busy = false; #closed = false; #requiresReload = false;
  #revision = 0;
  #mappingDirty = false;
  #skippedTypes = {};

  constructor({ root, controller, token, browser = window, services = {}, onClose }) {
    if (!root || root.children.length || !controller || typeof controller.saveDraft !== 'function'
      || typeof controller.snapshot !== 'function' || typeof browser.confirm !== 'function' || typeof onClose !== 'function') {
      throw new Error('Import benötigt einen leeren Dialog und versionierte Entwurfsdienste');
    }
    const state = controller.snapshot();
    if (token !== state.token) throw new Error('Zustand ist veraltet; bitte erneut laden');
    this.#root = root; this.#controller = controller; this.#browser = browser; this.#services = services;
    this.#onClose = onClose; this.#token = token; this.#config = state.draft || state.live;
    root.classList.add('cms-ftui-import');
    this.#status = element('p'); this.#status.setAttribute('role', 'status');
    this.#sources = element('div'); this.#sources.dataset.ftuiSources = '';
    this.#results = element('div'); this.#results.dataset.ftuiResults = '';
    const files = element('input'); files.type = 'file'; files.multiple = true; files.accept = '.html,.htm';
    files.dataset.ftuiFiles = '';
    files.addEventListener('change', () => this.#load(files.files));
    this.#analyse = button('Analysieren', () => this.#analyseSources());
    this.#analyse.dataset.ftuiAnalyse = '';
    const controls = element('div'); controls.className = 'cms-ftui-controls';
    controls.append(field('HTML-Dateien ', files), this.#analyse);
    this.#fhemRoot = element('input');
    this.#fhemRoot.placeholder = 'z. B. tablet oder ftui';
    this.#fhemRoot.dataset.ftuiRoot = '';
    this.#fhemList = element('div'); this.#fhemList.dataset.ftuiFound = '';
    this.#deviceList = element('div'); this.#deviceList.dataset.ftuiDevices = '';
    const discovery = element('div');
    discovery.append(element('h3', 'FTUI-Seiten in FHEM auswählen'),
      element('p', 'Vorhandene HTTPSRV-Einstiege auswählen: URL und Dateiverzeichnis können unterschiedlich heißen. '
        + 'FUIP-Seiten werden aus der geladenen Konfiguration gelesen, nicht aus HTML-Dateien. '
        + 'HTTPSRV liefert HTML-Kandidaten, nicht zwingend FTUI-Seiten.'),
      button('FTUI-Devices suchen', () => this.#discoverDevices()), this.#deviceList,
      element('p', 'Suche unter www/tablet und www/ftui oder gib ein anderes Verzeichnis direkt unter www an. '
        + 'Ressourcenverzeichnisse und symbolische Links werden nicht durchsucht; maximal drei Unterverzeichnisebenen. '
        + 'Gefundene HTML-Dateien sind Seitenkandidaten; ihre FTUI-Version wird erst bei der Analyse geprüft.'),
      field('Anderes Verzeichnis unter www (optional)', this.#fhemRoot),
      button('In FHEM suchen', () => this.#discover()),
      this.#fhemList);
    this.#ack = element('input'); this.#ack.type = 'checkbox'; this.#ack.dataset.ftuiAcknowledge = '';
    this.#ack.addEventListener('change', () => this.#updateApply());
    this.#apply = button('Als neue Seiten zum Entwurf hinzufügen', () => this.#save(), 'cms-button cms-panel-save');
    this.#apply.disabled = true;
    this.#close = button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close');
    const footer = element('div'); footer.className = 'cms-panel-footer';
    footer.append(this.#close, this.#apply);
    root.append(element('h2', 'FTUI nach fhem-cms migrieren'),
      element('p', 'FUIP- oder FTUI-Seiten in FHEM auswählen oder HTML-Dateien lokal auswählen. FTUI bleibt unverändert. '
        + 'Vorher CMS und FTUI sichern. Bestehende CMS-Seiten und ein vorhandener Entwurf bleiben erhalten. '
        + 'Der Import fügt nur neue Seiten hinzu, veröffentlicht nichts und führt keine Gerätebefehle aus.'),
      this.#status, discovery, controls, this.#sources, this.#results,
      field(' Ich habe Zuordnungen, Schreibaktionen, HTML-Bindings und Layout geprüft.', this.#ack), footer);
  }

  #message(message, error = false) {
    this.#status.textContent = message;
    this.#status.toggleAttribute('data-error', error);
  }
  #updateApply() {
    this.#ack.disabled = this.#mappingDirty || !this.#plan || this.#requiresReload || this.#plan.unresolved > 0;
    this.#apply.disabled = this.#busy || this.#closed || this.#requiresReload || this.#mappingDirty || !this.#plan || this.#plan.unresolved > 0 || !this.#ack.checked;
  }
  #invalidate() {
    ++this.#revision;
    this.#plan = null; this.#documents = []; this.#overrides = {}; this.#skippedTypes = {}; this.#ack.checked = false;
    this.#results.replaceChildren(); this.#updateApply();
  }
  #addSource(html, path) {
    const box = element('div'); box.className = 'cms-ftui-source';
    const name = element('input'); name.value = path; name.dataset.ftuiPath = '';
    const source = element('textarea'); source.value = html; source.hidden = true; source.dataset.ftuiHtml = '';
    for (const node of [name, source]) node.addEventListener('input', () => this.#invalidate());
    box.append(field('Seite / relativer Pfad', name), source,
      button('Quelle entfernen', () => { if (this.#busy || this.#requiresReload) return; box.remove(); this.#invalidate(); }));
    this.#sources.append(box);
  }
  async #discoverDevices() {
    if (this.#busy || this.#closed || this.#requiresReload) return;
    this.#busy = true;
    this.#root.querySelectorAll('input,textarea,select,button').forEach(node => { node.disabled = true; });
    this.#message('FTUI-Einstiege werden in FHEM gesucht …');
    try {
      if (typeof this.#services.ftuiDevices !== 'function') throw new Error('FTUI-Device-Suche ist nicht verfügbar');
      const devices = await this.#services.ftuiDevices();
      if (this.#closed) return;
      this.#deviceList.replaceChildren();
      const { table, body } = discoveryTable(['Device', 'Pfad / Quelle', 'Aktion']);
      for (const device of devices) {
        const entry = element('tr'); entry.dataset.ftuiDevice = device.name;
        const name = element('td', `${device.alias ? `${device.alias} · ` : ''}${device.name} · ${device.type}`);
        const path = element('td'), actions = element('td');
        entry.append(name, path, actions);
        if (device.type === 'FUIP' && device.status === 'available') {
          path.textContent = 'Geladene FUIP-Konfiguration (auch configDB), keine HTML-Dateien';
          actions.append(button('FUIP-Seiten dieses Devices anzeigen', () => this.#discoverFuip(device.name)));
        } else if (device.status === 'available') {
          path.textContent = `/${device.route}/ → www/${device.root}`;
          actions.append(button('Seiten dieses Devices anzeigen', () => this.#discover(device.name)));
        } else {
          path.textContent = device.reason === 'FUIP_NOT_SUPPORTED'
            ? 'FUIP erzeugt seine Oberfläche dynamisch. FUIP-Migration wird noch nicht unterstützt; kein HTML-Verzeichnisimport.'
            : 'Kein unterstütztes, sicheres Verzeichnis unter www oder URL-Präfix. Verzeichnis/Paste separat prüfen.';
        }
        body.append(entry);
      }
      this.#deviceList.append(table);
      this.#message(devices.length ? `${devices.length} Einstiege gefunden. Device auswählen.`
        : 'Keine zugreifbaren HTTPSRV- oder FUIP-Devices gefunden. Verzeichnissuche bleibt verfügbar.');
    } catch (error) {
      if (!this.#closed) { this.#deviceList.replaceChildren(); this.#message(error.message, true); }
    } finally {
      this.#busy = false;
      if (!this.#closed) {
        this.#root.querySelectorAll('input,textarea,select,button').forEach(node => { node.disabled = false; });
        this.#updateApply();
      }
    }
  }
  async #discover(device = '') {
    if (this.#busy || this.#closed || this.#requiresReload) return;
    this.#busy = true;
    this.#root.querySelectorAll('input,textarea,select,button').forEach(node => { node.disabled = true; });
    this.#message('FTUI-Seiten werden in FHEM gesucht …');
    try {
      if (typeof this.#services.ftuiSources !== 'function') throw new Error('FTUI-Suche ist nicht verfügbar');
      const installations = await this.#services.ftuiSources(device ? '' : this.#fhemRoot.value.trim(), device);
      if (this.#closed) return;
      this.#fhemList.replaceChildren();
      let count = 0;
      for (const installation of installations) {
        const group = element('fieldset');
        group.append(element('legend', installation.device
          ? `${installation.device} · /${installation.route}/ → www/${installation.root}` : `www/${installation.root}`));
        if (!installation.pages.length) group.append(element('p', 'Keine HTML-Seiten gefunden.'));
        const { table, body } = discoveryTable(['Seite / Datei', 'Aktionen']);
        for (const path of installation.pages) {
          const checkbox = element('input'); checkbox.type = 'checkbox';
          checkbox.dataset.ftuiFoundRoot = installation.root; checkbox.dataset.ftuiFoundPath = path;
          checkbox.dataset.ftuiFoundRoute = installation.route || installation.root;
          const entry = element('tr'), info = element('td'), actions = element('td');
          entry.append(info, actions);
          info.append(field(path, checkbox));
          const metadata = installation.details?.[path];
          if (metadata) info.append(element('p', `${metadata.bytes} Bytes · geändert ${formatDateDisplay(new Date(metadata.modified * 1000).toISOString())}`));
          actions.append(button('Seitendetails', async () => {
            if (this.#busy || this.#closed) return;
            this.#busy = true; this.#updateApply();
            try {
              const html = await this.#services.ftuiPage(installation.root, path, installation.route || installation.root);
              if (this.#closed) return;
              const probe = document.createElement('template'); probe.innerHTML = html;
              const doc = detectFtuiVersion(probe.content) === 'FTUI3' ? parseFtui3Html(html, path) : parseFtui2Html(html, path);
              this.#sourcePreview(doc);
            } catch (error) { if (!this.#closed) this.#message(error.message, true); }
            finally { this.#busy = false; this.#updateApply(); }
          }));
          actions.append(button('Sichere Vorschau', () => this.#pagePreview(
            () => this.#services.ftuiPagePreview(installation.root, path, installation.route || installation.root), path)));
          this.#originalLink(actions, this.#services.ftuiSourceUrl?.(installation.route || installation.root, path));
          body.append(entry);
          count++;
        }
        group.append(table);
        this.#fhemList.append(group);
      }
      if (count) this.#fhemList.append(button('Ausgewählte Seiten laden', () => this.#loadFromFhem()));
      this.#message(count ? `${count} HTML-Seiten gefunden. Gewünschte Seiten auswählen und laden.`
        : 'Keine HTML-Seiten gefunden. Anderes Verzeichnis angeben oder Dateien auswählen.');
    } catch (error) {
      if (!this.#closed) { this.#fhemList.replaceChildren(); this.#message(error.message, true); }
    } finally {
      this.#busy = false;
      if (!this.#closed) {
        this.#root.querySelectorAll('input,textarea,select,button').forEach(node => { node.disabled = false; });
        this.#updateApply();
      }
    }
  }
  #originalLink(entry, url) {
    if (!url) return;
    const link = element('a', 'Originalseite öffnen (reale Geräteaktionen möglich)');
    link.className = 'cms-button';
    link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.addEventListener('click', event => {
      if (this.#busy || !this.#browser.confirm('Die Originalseite ist aktiv und kann echte Geräte schalten. Trotzdem öffnen?')) event.preventDefault();
    });
    entry.append(link);
  }
  #sourcePreview(doc) {
    const popup = element('dialog');
    popup.className = 'cms-editor-panel';
    popup.setAttribute('aria-label', doc.pageName || doc.sourceFile);
    popup.append(element('h2', doc.pageName || doc.sourceFile),
      element('p', `${doc.version} · ${doc.sourceFile} · ${doc.tiles.length} Kacheln · ${doc.widgetCount} Views/Widgets`),
      element('p', 'Seitendetails: Bindings, Kacheln und Prüfhinweise. Die Seitenansicht öffnet der separate Button Sichere Vorschau.'));
    const content = element('div');
    content.style.maxHeight = '65vh'; content.style.overflow = 'auto';
    for (const tile of doc.tiles) {
      const group = element('fieldset');
      group.append(element('legend', `${tile.title || 'Kachel'} · Raster ${tile.col}/${tile.row} · ${tile.width} × ${tile.height}`));
      for (const view of tile.widgets) {
        group.append(element('p', `${view.sourceType || view.rawType} · ${view.read.device || 'kein Device'} / ${view.read.reading || 'kein explizites Reading'}`));
      }
      content.append(group);
    }
    for (const warning of doc.warnings) content.append(element('p', REASONS[warning.code] || `Prüfhinweis: ${warning.code}`));
    popup.append(content);
    this.#root.append(popup);
    popup.addEventListener('close', () => popup.remove(), { once: true });
    installCloseStyles(popup);
    popup.append(styleCloseButton(button('Schließen', () => popup.close())));
    popup.showModal();
  }
  async #pagePreview(load, title) {
    if (this.#busy || this.#closed || this.#requiresReload) return;
    this.#busy = true; this.#updateApply();
    this.#message('Quellseite und lokale Styles werden für die sichere Vorschau gelesen …');
    try {
      const { html, styles } = await load();
      const srcdoc = buildSourcePreview(html, styles);
      if (this.#closed) return;
      const popup = element('dialog'); popup.className = 'cms-editor-panel cms-ftui-page-preview';
      popup.setAttribute('aria-label', `Seitenvorschau: ${title}`);
      popup.append(element('h2', title), element('p', 'Statische Originalseiten-Vorschau: Skripte, Geräteaktionen, Live-Verbindungen, Bilder und Fonts sind gesperrt. Dynamische Widgets können fehlen; Rasterpositionen werden ohne Quellskripte angenähert.'));
      const frame = element('iframe');
      frame.title = `Sichere Vorschau: ${title}`; frame.setAttribute('sandbox', '');
      frame.referrerPolicy = 'no-referrer'; frame.srcdoc = srcdoc;
      frame.dataset.ftuiSourcePreview = '';
      popup.append(frame);
      installCloseStyles(popup);
      popup.append(styleCloseButton(button('Schließen', () => popup.close())));
      popup.addEventListener('close', () => { frame.srcdoc = ''; popup.remove(); }, { once: true });
      this.#root.append(popup); popup.showModal();
      this.#message('Sichere Seitenvorschau geöffnet.');
    } catch (error) { if (!this.#closed) this.#message(`Vorschau nicht verfügbar: ${error.message}`, true); }
    finally { this.#busy = false; this.#updateApply(); }
  }
  async #discoverFuip(device) {
    if (this.#busy || this.#closed || this.#requiresReload) return;
    this.#busy = true; this.#updateApply();
    this.#message('Geladene FUIP-Konfiguration wird lesend abgefragt …');
    try {
      if (typeof this.#services.fuipMigration !== 'function') throw new Error('FUIP-Zugriff ist nicht verfügbar');
      const data = await this.#services.fuipMigration(device);
      const docs = parseFuipMigration(data);
      if (this.#closed) return;
      this.#fhemList.replaceChildren();
      this.#fhemList.append(element('h3', `${device} · ${docs.length} geladene FUIP-Seiten`));
      const { table, body } = discoveryTable(['FUIP-Seite', 'Aktionen']);
      for (const [index, doc] of docs.entries()) {
        const page = data.pages[index], entry = element('tr'), info = element('td'), actions = element('td');
        entry.append(info, actions);
        const select = element('input'); select.type = 'checkbox'; select.dataset.fuipPage = String(index);
        info.append(field(`${page.title} · Seiten-ID: ${page.id} · ${page.cells.length} Kacheln · ${page.viewCount} Views`, select));
        actions.append(button('Seitendetails', () => this.#sourcePreview(doc)));
        if (data.route && typeof this.#services.fuipSourceUrl === 'function') {
          const safe = page.id.split('/').every(part => part && part !== '.' && part !== '..');
          if (safe) {
            actions.append(button('Sichere Vorschau', () => this.#pagePreview(
              () => this.#services.fuipPagePreview(data.route, page.id), page.title || page.id)));
            this.#originalLink(actions, this.#services.fuipSourceUrl(data.route, page.id));
          }
        }
        body.append(entry);
      }
      this.#fhemList.append(table);
      this.#fhemList.append(button('Ausgewählte FUIP-Seiten laden', () => {
        if (this.#busy || this.#closed || this.#requiresReload) return;
        const selected = [...this.#fhemList.querySelectorAll('[data-fuip-page]:checked')];
        if (!selected.length || this.#sources.children.length + selected.length > 50) {
          this.#message('Mindestens eine und insgesamt höchstens 50 Seiten auswählen.', true); return;
        }
        const selectedDocs = selected.map(node => docs[Number(node.dataset.fuipPage)]);
        const existing = new Set([...this.#sources.querySelectorAll('[data-ftui-path]')].map(node => node.value));
        if (selectedDocs.some(doc => existing.has(doc.sourceFile))) {
          this.#message('Diese FUIP-Seite wurde bereits geladen.', true); return;
        }
        const bytes = [...this.#sources.querySelectorAll('[data-ftui-html]')].map(node => node.value)
          .concat(selectedDocs.map(doc => JSON.stringify(doc)))
          .reduce((sum, source) => sum + new TextEncoder().encode(source).length, 0);
        if (bytes > 1048576) { this.#message('Alle Quelltexte zusammen dürfen maximal 1 MiB umfassen', true); return; }
        this.#invalidate();
        for (const doc of selectedDocs) {
          this.#addSource(JSON.stringify(doc), doc.sourceFile);
          const box = this.#sources.lastElementChild;
          const page = data.pages[docs.indexOf(doc)];
          if (data.route && page.id.split('/').every(part => part && part !== '.' && part !== '..')) {
            box.dataset.fuipRoute = data.route; box.dataset.fuipPageId = page.id;
          }
          box.dataset.fuipDocument = JSON.stringify(doc);
          box.querySelector('[data-ftui-html]').readOnly = true;
          box.querySelector('[data-ftui-path]').readOnly = true;
        }
        this.#message('FUIP-Seiten geladen. Analysieren und Zuordnungen prüfen.');
      }));
      this.#message(`${docs.length} FUIP-Seiten gefunden. Gewünschte Seiten auswählen; Navigation benötigt auch ihre Zielseiten.`);
    } catch (error) {
      if (!this.#closed) { this.#fhemList.replaceChildren(); this.#message(error.message, true); }
    } finally { this.#busy = false; this.#updateApply(); }
  }
  async #loadFromFhem() {
    if (this.#busy || this.#closed || this.#requiresReload) return;
    const selected = [...this.#fhemList.querySelectorAll('[data-ftui-found-path]:checked')];
    if (!selected.length || selected.length + this.#sources.children.length > 50) {
      this.#message('Mindestens eine und insgesamt höchstens 50 Seiten auswählen.', true); return;
    }
    const names = new Set([...this.#sources.querySelectorAll('[data-ftui-path]')].map(node => node.value));
    if (selected.some(node => {
      const path = node.dataset.ftuiFoundPath;
      if (names.has(path)) return true;
      names.add(path); return false;
    })) {
      this.#message('Seitenpfade müssen eindeutig sein. Seiten aus verschiedenen Verzeichnissen getrennt laden.', true); return;
    }
    this.#busy = true;
    this.#root.querySelectorAll('input,textarea,select,button').forEach(node => { node.disabled = true; });
    this.#message('Ausgewählte Seiten werden über FHEMWEB gelesen …');
    try {
      if (typeof this.#services.ftuiPage !== 'function') throw new Error('FTUI-Seitenzugriff ist nicht verfügbar');
      let bytes = [...this.#sources.querySelectorAll('[data-ftui-html]')]
        .reduce((sum, node) => sum + new TextEncoder().encode(node.value).length, 0);
      const sources = [];
      for (const node of selected) {
        const path = node.dataset.ftuiFoundPath;
        const html = await this.#services.ftuiPage(node.dataset.ftuiFoundRoot, path, node.dataset.ftuiFoundRoute);
        bytes += new TextEncoder().encode(html).length;
        if (bytes > 1048576) throw new Error('Alle Quelltexte zusammen dürfen maximal 1 MiB umfassen');
        sources.push({ path, html, root: node.dataset.ftuiFoundRoot, route: node.dataset.ftuiFoundRoute });
      }
      if (this.#closed) return;
      this.#invalidate();
      for (const source of sources) {
        this.#addSource(source.html, source.path);
        this.#sources.lastElementChild.dataset.ftuiSourceRoot = source.root;
        this.#sources.lastElementChild.dataset.ftuiSourceRoute = source.route;
        this.#sources.lastElementChild.dataset.ftuiOriginalPath = source.path;
      }
      this.#message('Seiten gelesen. Relative Pfade prüfen und Analysieren wählen.');
    } catch (error) {
      if (!this.#closed) this.#message(error.message, true);
    } finally {
      this.#busy = false;
      if (!this.#closed) {
        this.#root.querySelectorAll('input,textarea,select,button').forEach(node => { node.disabled = false; });
        this.#updateApply();
      }
    }
  }
  async #load(files) {
    if (this.#busy || this.#closed || this.#requiresReload) return;
    this.#invalidate();
    this.#busy = true;
    this.#root.querySelectorAll('input,textarea,select,button').forEach(node => { node.disabled = true; });
    this.#message('HTML-Dateien werden lokal eingelesen …');
    this.#updateApply();
    const revision = this.#revision;
    try {
      const selected = [...files];
      if (!selected.length || selected.length + this.#sources.children.length > 50
        || selected.reduce((bytes, file) => bytes + file.size, 0) > 1048576) {
        throw new Error('Maximal 50 HTML-Dateien und 1 MiB pro Dateiauswahl');
      }
      const sources = [];
      for (const file of selected) {
        if (!validFtuiPath(file.name) || file.size > 1048576) throw new Error('Ungültige HTML-Datei oder Größenlimit überschritten');
        sources.push({ path: file.name, html: await file.text() });
      }
      if (this.#closed || revision !== this.#revision) return;
      for (const source of sources) this.#addSource(source.html, source.path);
      this.#message('Dateien lokal eingelesen. Relative Pfade prüfen und Analysieren wählen.');
    } catch (error) { if (!this.#closed) this.#message(error.message, true); }
    finally {
      this.#busy = false;
      if (!this.#closed) {
        this.#root.querySelectorAll('input,textarea,select,button').forEach(node => { node.disabled = false; });
        this.#updateApply();
      }
    }
  }
  async #analyseSources() {
    if (this.#busy || this.#closed || this.#requiresReload) return;
    this.#invalidate();
    try {
      const boxes = [...this.#sources.children];
      if (!boxes.length || boxes.length > 50) throw new Error('FUIP-/FTUI-Seiten oder HTML-Dateien auswählen');
      let total = 0;
      this.#documents = boxes.map(box => {
        const source = box.querySelector('[data-ftui-html]').value;
        total += new TextEncoder().encode(source).length;
        if (total > 1048576) throw new Error('Alle Quelltexte zusammen dürfen maximal 1 MiB umfassen');
        if (box.dataset.fuipDocument) {
          const doc = JSON.parse(box.dataset.fuipDocument);
          doc.previewOrigin = { kind: 'fuip', route: box.dataset.fuipRoute, page: box.dataset.fuipPageId };
          return doc;
        }
        const path = box.querySelector('[data-ftui-path]').value;
        const probe = document.createElement('template'); probe.innerHTML = source;
        const version = detectFtuiVersion(probe.content);
        const doc = version === 'FTUI3' ? parseFtui3Html(source, path) : parseFtui2Html(source, path);
        doc.previewOrigin = box.dataset.ftuiSourceRoot
          ? { kind: 'ftui', root: box.dataset.ftuiSourceRoot, route: box.dataset.ftuiSourceRoute, page: box.dataset.ftuiOriginalPath }
          : { kind: 'file', html: source };
        return doc;
      });
      const missing = this.#documents.flatMap(doc => doc.tiles.flatMap(tile => tile.widgets))
        .filter(widget => widget.sourceType === 'FUIP::View::SimpleSwitch'
          && !widget.requiresManual && widget.rawType === 'switch'
          && !widget.read.reading && !widget.write.command && safeName(widget.device));
      const devices = [...new Set(missing.map(widget => widget.device))];
      let metadataFailures = Math.max(0, devices.length - 40);
      if (devices.length && typeof this.#services.importDeviceMetadata === 'function') {
        this.#busy = true; this.#updateApply();
        const revision = this.#revision;
        this.#message('Readings und Schaltmöglichkeiten der ausgewählten Geräte werden geprüft …');
        const metadata = new Map();
        for (let index = 0; index < Math.min(devices.length, 40); index += 4) {
          const batch = devices.slice(index, index + 4);
          const results = await Promise.allSettled(batch.map(device => this.#services.importDeviceMetadata(device)));
          if (this.#closed || revision !== this.#revision) return;
          batch.forEach((device, offset) => {
            const result = results[offset];
            if (result.status === 'fulfilled' && Array.isArray(result.value)) {
              const found = result.value.find(entry => entry.name === device);
              if (found) metadata.set(device, found); else metadataFailures++;
            } else metadataFailures++;
          });
        }
        for (const widget of missing) {
          const device = metadata.get(widget.device);
          const commands = new Set(String(device?.sets || '').split(/\s+/));
          if (device?.readings && Object.hasOwn(device.readings, 'state')
            && commands.has('on:noArg') && commands.has('off:noArg')) {
            widget.read = { ...widget.read, device: widget.device, reading: 'state', implicit: false };
            widget.write = { ...widget.write, on: 'on', off: 'off' };
          }
        }
      }
      this.#rebuild();
      if (metadataFailures && this.#plan) {
        this.#message(`${this.#status.textContent} Geräteinformationen für ${metadataFailures} Gerät(e) nicht verfügbar; bitte Zuordnung manuell prüfen.`, true);
      }
    } catch (error) { this.#documents = []; this.#plan = null; this.#message(error.message, true); this.#updateApply(); }
    finally { this.#busy = false; if (!this.#closed) this.#updateApply(); }
  }
  #rebuild() {
    if (this.#closed || this.#requiresReload) return;
    const open = [...this.#root.querySelectorAll('[data-ftui-row][open]')].map(node => node.dataset.ftuiRow);
    this.#mappingDirty = false;
    this.#ack.checked = false;
    try {
      this.#plan = buildFtuiImport(this.#config, this.#documents, this.#overrides, { requireComplete: true });
      this.#renderResults();
      for (const node of this.#results.querySelectorAll('[data-ftui-row]')) {
        if (open.includes(node.dataset.ftuiRow)) node.open = true;
      }
      const counts = this.#plan.counts;
      this.#message(`${this.#plan.pages.length} neue Seiten: ${counts.mapped} bereit, `
        + `${counts.review} zu prüfen, ${counts.unsupported} nicht unterstützt, ${counts.skipped} ausgelassen.`
        + (this.#plan.unresolved ? ` ${this.#plan.unresolved} Elemente benötigen Zuordnung oder ausdrückliches Auslassen; Import noch gesperrt.` : ' Alle Elemente sind zugeordnet; Prüfung bestätigen.'));
    } catch (error) {
      this.#plan = null; this.#results.replaceChildren(); this.#message(error.message, true);
    }
    this.#updateApply();
  }
  #renderResults() {
    const report = element('div'); report.className = 'cms-ftui-report';
    report.append(element('h3', 'Gefundene Elemente'));
    report.append(element('p', 'Prüfe die Vorschläge. Öffne „Zuordnung bearbeiten“, um Einstellungen zu ändern. Elemente, die du nicht übernehmen möchtest, kannst du einzeln ausschließen.'));
    report.append(button('Alle Zuordnungen und Vorschau aktualisieren', () => this.#rebuild()));
    let currentFile;
    let pageGroup;
    for (const row of this.#plan.rows) {
      const doc = this.#documents.find(item => item.sourceFile === row.file);
      if (currentFile !== row.file) {
        currentFile = row.file;
        pageGroup = element('section'); pageGroup.className = 'cms-ftui-page-results';
        pageGroup.append(element('h4', `Seite: ${doc.pageName || doc.sourceFile}`));
        const origin = doc.previewOrigin;
        if (origin?.kind === 'fuip' && origin.route && typeof this.#services.fuipPagePreview === 'function') {
          pageGroup.append(button('Originalseite sicher ansehen', () => this.#pagePreview(
            () => this.#services.fuipPagePreview(origin.route, origin.page), doc.pageName)));
          this.#originalLink(pageGroup, this.#services.fuipSourceUrl?.(origin.route, origin.page));
        } else if (origin?.kind === 'ftui' && typeof this.#services.ftuiPagePreview === 'function') {
          pageGroup.append(button('Originalseite sicher ansehen', () => this.#pagePreview(
            () => this.#services.ftuiPagePreview(origin.root, origin.page, origin.route), doc.pageName)));
          this.#originalLink(pageGroup, this.#services.ftuiSourceUrl?.(origin.route, origin.page));
        } else if (origin?.kind === 'file') {
          pageGroup.append(button('Originalseite sicher ansehen', () => this.#pagePreview(
            async () => ({ html: origin.html, styles: [] }), doc.pageName)));
        }
        pageGroup.append(element('p', origin?.kind === 'fuip' && !origin.route
          ? 'Originalansicht nicht verfügbar: Für dieses FUIP-Device wurde kein sicher zugeordneter Seitenpfad gefunden.'
          : 'Die sichere Originalansicht zeigt die ganze Seite ohne Livefunktionen; ein einzelnes dynamisches Widget lässt sich nicht zuverlässig isolieren.'));
        report.append(pageGroup);
      }
      const tile = doc.tiles[row.tile];
      const source = tile.widgets[row.widget];
      const name = ftuiDisplayName(source, tile.title, `Element ${row.widget + 1}`);
      const item = element('div'); item.className = 'cms-ftui-result';
      const details = element('details'); details.dataset.ftuiRow = row.key;
      details.dataset.ftuiSourceType = row.sourceType;
      const targetLabel = row.codes.includes('HTML_REQUIRES_EDIT') ? 'noch nicht zugeordnet'
        : FTUI_TARGETS.find(([value]) => value === row.targetType)?.[1] || 'noch nicht erkannt';
      details.append(element('summary', `${name} · ${targetLabel} · ${STATUS[row.status]} — Zuordnung bearbeiten`));
      for (const code of row.codes) details.append(element('p', REASONS[code] || `Prüfhinweis: ${code}`));
      if (row.sourceType === 'FUIP::View::Window') {
        details.append(element('p', 'Die Wertanzeige übernimmt das Reading; FUIP-Zustandsicons und Darstellung können abweichen.'));
      }
      details.dataset.ftuiStatus = row.status;
      details.addEventListener('toggle', () => {
        if (!details.open || details.dataset.ftuiEditorReady) return;
        details.dataset.ftuiEditorReady = '1';
      const edit = element('div'); edit.className = 'cms-ftui-fields';
      const override = this.#overrides[row.key] || {};
      const type = element('select');
      for (const [value, label] of FTUI_TARGETS) {
        const option = element('option', label); option.value = value; type.append(option);
      }
      type.value = override.type || 'auto';
      const update = (key, value) => {
        this.#overrides[row.key] = { ...this.#overrides[row.key], [key]: value };
        this.#mappingDirty = true; this.#ack.checked = false; this.#updateApply();
      };
      const refreshFields = () => {
        const selected = type.value === 'auto'
          ? (row.codes.includes('HTML_REQUIRES_EDIT') ? '' : row.targetType) : type.value;
        for (const node of details.querySelectorAll('[data-ftui-for]')) {
          node.hidden = !node.dataset.ftuiFor.split(' ').includes(selected);
        }
      };
      type.addEventListener('change', () => { update('type', type.value); refreshFields(); });
      edit.append(field('CMS-Widget', type));
      const sourceKind = source.sourceType || source.rawType;
      const suggestion = /(?:Window|Reading)/i.test(sourceKind) ? 'Wert'
        : /Thermostat/i.test(sourceKind) ? 'Thermostat'
          : /Switch/i.test(sourceKind) ? 'Schalter' : null;
      const explanation = element('p', targetLabel === 'noch nicht zugeordnet' && suggestion
        ? `Möglicher Widgettyp: ${suggestion}. Bitte auswählen und Angaben prüfen.`
        : `Vorschlag: ${targetLabel}. Wähle bei Bedarf einen anderen Widgettyp und ergänze die fehlenden Angaben.`);
      edit.append(explanation);
      const metadata = element('p');
      const defaults = {
        device: source.read.device || source.device || source.write.device, reading: source.read.reading,
        command: source.write.command, on: source.write.on, off: source.write.off,
        actual: source.fields?.temp, target: source.fields?.['desired-temp'],
      };
      for (const [key, label] of [['device', 'Device'], ['reading', 'Reading'], ['command', 'Set-Befehl (Taster: auch mit Parametern)'],
        ['pagePath', 'Zielseite (vollständiger Quellpfad)', ''],
        ['on', 'Einschaltbefehl'], ['off', 'Ausschaltbefehl'], ['actual', 'Isttemperaturreading'], ['target', 'Solltemperaturreading']]) {
        const input = element('input'); input.value = override[key] ?? safeName(defaults[key]); input.dataset.ftuiField = key;
        input.addEventListener('input', () => update(key, input.value));
        const wrapper = field(label, input);
        const targets = {
          device: 'fhem-value fhem-switch fhem-button fhem-slider fhem-select thermostat fhem-icon fhem-chart',
          reading: 'fhem-value fhem-switch fhem-slider fhem-select fhem-icon fhem-chart',
          command: 'fhem-button fhem-slider fhem-select thermostat',
          pagePath: 'fhem-link', on: 'fhem-switch', off: 'fhem-switch',
          actual: 'thermostat', target: 'thermostat',
        };
        wrapper.dataset.ftuiFor = targets[key]; edit.append(wrapper);
      }
      if (typeof this.#services.importDeviceMetadata === 'function') {
        const metadataButton = button('Readings und Set-Methoden dieses Devices ermitteln', async () => {
          const device = edit.querySelector('[data-ftui-field="device"]').value;
          if (!safeName(device) || ['.', '..'].includes(device)) { metadata.textContent = 'Zuerst ein gültiges Device eintragen.'; return; }
          metadata.textContent = 'Lese verfügbare Readings und Set-Methoden …';
          try {
            const devices = await this.#services.importDeviceMetadata(device);
            if (this.#closed || !edit.isConnected) return;
            if (edit.querySelector('[data-ftui-field="device"]').value !== device) {
              metadata.textContent = 'Device wurde inzwischen geändert. Optionen für das neue Device erneut ermitteln.'; return;
            }
            const found = devices.find(entry => entry.name === device);
            if (!found) throw new Error('Device fehlt oder Zugriff ist nicht erlaubt');
            const readings = Object.keys(found.readings || {}).filter(safeName);
            const commands = String(found.sets || '').split(/\s+/).map(value => value.split(':')[0]).filter(safeName);
            for (const key of ['reading', 'actual', 'target', 'command', 'on', 'off']) {
              const list = element('datalist'); list.id = `ftui-options-${this.#plan.rows.indexOf(row)}-${key}`;
              for (const value of key === 'reading' || key === 'actual' || key === 'target' ? readings : commands) {
                const option = element('option'); option.value = value; list.append(option);
              }
              const input = edit.querySelector(`[data-ftui-field="${key}"]`);
              edit.querySelector(`#${list.id}`)?.remove(); edit.append(list); input.setAttribute('list', list.id);
            }
            metadata.textContent = `${readings.length} Readings und ${commands.length} Set-Methoden gefunden. Felder bleiben frei bearbeitbar; vorhandene Zuordnungen wurden nicht überschrieben.`;
          } catch (error) { if (!this.#closed) metadata.textContent = `Ermittlung fehlgeschlagen: ${error.message}`; }
        });
        const metadataBox = element('div'); metadataBox.dataset.ftuiFor = 'fhem-value fhem-switch fhem-button fhem-slider fhem-select thermostat fhem-icon fhem-chart';
        metadataBox.append(metadataButton, metadata); edit.append(metadataBox);
      }
      for (const [key, label, fallback] of [
        ['title', 'Titel', name], ['unit', 'Einheit', source.fields?.unit || ''],
        ['text', 'Statischer Text', source.text || ''],
        ['states', 'Statuswerte (durch Komma getrennt)', source.fields?.states || ''],
        ['icons', 'Statusicons (durch Komma getrennt)', source.fields?.icons || ''],
        ['colors', 'Statusfarben (durch Komma getrennt)', source.fields?.colors || ''],
      ]) {
        const input = element('input'); input.dataset.ftuiField = key;
        const value = override[key] ?? fallback;
        if (['states', 'icons', 'colors'].includes(key)) {
          try { input.value = value ? JSON.parse(value).join(', ') : ''; } catch (error) { input.value = ''; }
          input.addEventListener('input', () => update(key, JSON.stringify(input.value.split(',').map(part => part.trim()).filter(Boolean))));
        } else {
          input.value = value;
          input.addEventListener('input', () => update(key, input.value));
        }
        const wrapper = field(label, input);
        wrapper.dataset.ftuiFor = key === 'title' ? FTUI_TARGETS.map(([value]) => value).join(' ')
          : key === 'unit' ? 'fhem-value fhem-chart' : key === 'text' ? 'text' : 'fhem-icon';
        edit.append(wrapper);
      }
      const approved = element('input'); approved.type = 'checkbox'; approved.checked = override.approveWrite === true;
      approved.dataset.ftuiApproveWrite = '';
      approved.addEventListener('change', () => update('approveWrite', approved.checked));
      const htmlApproved = element('input'); htmlApproved.type = 'checkbox'; htmlApproved.checked = override.approveHtml === true;
      htmlApproved.dataset.ftuiApproveHtml = '';
      htmlApproved.addEventListener('change', () => update('approveHtml', htmlApproved.checked));
      const htmlFields = field(' Abweichungen und fehlende Funktionen der automatischen HTML-Übersetzung geprüft', htmlApproved);
      htmlFields.dataset.ftuiFor = 'fhem-html';
      const tableFields = element('div'); tableFields.dataset.ftuiFor = 'fhem-table';
      tableFields.append(element('h4', 'Readings der Tabelle'));
      const tableRows = element('div'); tableFields.append(tableRows);
      const rowValues = structuredClone(override.rows ?? source.rows ?? []);
      const renderTableRows = () => {
        tableRows.replaceChildren();
        rowValues.forEach((value, index) => {
          const line = element('div'); line.className = 'cms-ftui-fields';
          for (const [key, label] of [['device', 'Device'], ['reading', 'Reading'], ['label', 'Bezeichnung'], ['unit', 'Einheit']]) {
            const input = element('input'); input.value = value[key] || '';
            input.addEventListener('input', () => {
              if (input.value) value[key] = input.value; else delete value[key];
              update('rows', structuredClone(rowValues));
            });
            line.append(field(label, input));
          }
          line.append(button('Zeile entfernen', () => { rowValues.splice(index, 1); update('rows', structuredClone(rowValues)); renderTableRows(); }));
          tableRows.append(line);
        });
      };
      renderTableRows();
      tableFields.append(button('Reading hinzufügen', () => {
        if (rowValues.length >= 40) { this.#message('Eine Tabelle unterstützt höchstens 40 Readings.', true); return; }
        rowValues.push({ device: '', reading: '' }); update('rows', structuredClone(rowValues)); renderTableRows();
      }));
      const tableApproved = element('input'); tableApproved.type = 'checkbox'; tableApproved.checked = override.approveTable === true;
      tableApproved.addEventListener('change', () => update('approveTable', tableApproved.checked));
      tableFields.append(field(' Quellfilter und abweichende Tabellendarstellung geprüft / manuell nachgearbeitet', tableApproved));
      const writeField = field(' Schreibaktion geprüft und freigegeben', approved);
      writeField.dataset.ftuiFor = 'fhem-switch fhem-button fhem-slider fhem-select thermostat fhem-html';
      details.append(edit, writeField,
        htmlFields, tableFields,
        button('Zuordnung und Vorschau aktualisieren', () => this.#rebuild()));
      refreshFields();
      if (source.rawType === 'image' && typeof this.#services.pickAsset === 'function') {
        details.append(button('Bild separat im Assetmanager zuordnen', async () => {
          if (this.#busy || this.#requiresReload) return;
          this.#busy = true; this.#updateApply();
          try {
            const asset = await this.#services.pickAsset({ mode: 'image', owner: this.#root });
            if (this.#closed) return;
            if (asset) { update('asset', asset.href); this.#rebuild(); }
          } catch (error) { if (!this.#closed) this.#message(error.message, true); }
          finally { this.#busy = false; if (!this.#closed) this.#updateApply(); }
        }));
      }
      });
      const editButton = button('Bearbeiten', () => {
        details.open = true; details.querySelector('summary').focus();
      });
      editButton.setAttribute('aria-label', `Zuordnung bearbeiten: ${name}`);
      const exclude = button(row.status === 'skipped' ? 'Wieder aufnehmen' : 'Nicht importieren', () => {
        const previous = this.#overrides[row.key] || {};
        if (row.status === 'skipped') {
          this.#overrides[row.key] = { ...previous, type: this.#skippedTypes[row.key] || 'auto' };
          delete this.#skippedTypes[row.key];
        } else {
          this.#skippedTypes[row.key] = previous.type || 'auto';
          this.#overrides[row.key] = { ...previous, type: 'skip' };
        }
        this.#rebuild();
        [...this.#results.querySelectorAll('[data-ftui-exclude]')]
          .find(node => node.dataset.ftuiExclude === row.key)?.focus();
      });
      exclude.dataset.ftuiExclude = row.key;
      exclude.setAttribute('aria-label', `${row.status === 'skipped' ? 'Wieder aufnehmen' : 'Nicht importieren'}: ${name}`);
      item.append(details, editButton, exclude); pageGroup.append(item);
    }
    const warnings = element('details');
    warnings.append(element('summary', 'Quellhinweise und Grenzen'));
    for (const warning of this.#plan.warnings) {
      warnings.append(element('p', `${warning.file}: ${REASONS[warning.code] || warning.code}`));
    }
    const reportSnapshot = this.#plan;
    report.append(warnings, button('Migrationsbericht herunterladen', () => {
      const { rows, warnings, counts } = reportSnapshot;
      const blob = new Blob([JSON.stringify({ rows, warnings, counts }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = element('a'); link.href = url; link.download = 'ftui-migrationsbericht.json';
      link.click(); URL.revokeObjectURL(url);
    }));
    const preview = element('div'); preview.dataset.ftuiPreview = '';
    preview.append(element('h3', 'Aktionsfreie CMS-Layoutskizze'),
      element('p', 'Dies ist keine Originalansicht: Die Kästen zeigen nur die ungefähre Anordnung der CMS-Widgets. Anklicken öffnet die Zuordnung.'));
    for (const pageId of this.#plan.pages) {
      const page = this.#plan.candidate.pages.find(page => page.id === pageId);
      preview.append(element('h4', page.title));
      const grid = element('div'); grid.className = 'cms-ftui-preview-grid';
      grid.style.gridTemplateColumns = `repeat(${this.#plan.candidate.settings.gridColumns}, minmax(0, 1fr))`;
      for (const widget of page.widgets) {
        const mappedRow = this.#plan.rows.find(row => row.widgetId === widget.id);
        const card = button(`${widget.title || widget.type} · ${FTUI_TARGETS.find(([type]) => type === widget.type)?.[1] || widget.type}`, () => {
          const target = [...report.querySelectorAll('[data-ftui-row]')].find(node => node.dataset.ftuiRow === mappedRow?.key);
          if (target) { target.open = true; target.scrollIntoView({ block: 'center', behavior: 'smooth' }); target.querySelector('summary').focus(); }
        });
        card.className = 'cms-ftui-preview-card';
        card.style.gridColumn = `${widget.grid.col} / span ${widget.grid.w}`;
        card.style.gridRow = `${widget.grid.row} / span ${widget.grid.h}`;
        grid.append(card);
      }
      preview.append(grid);
    }
    this.#results.replaceChildren(report, preview);
  }
  async #save() {
    if (this.#apply.disabled || this.#busy || this.#closed || this.#requiresReload || !this.#plan) return;
    if (!this.#browser.confirm(`${this.#plan.pages.length} neue Seiten als Entwurf hinzufügen? `
      + 'Bestehende Seiten bleiben erhalten. Alle Elemente sind zugeordnet oder ausdrücklich ausgelassen. Es wird nichts veröffentlicht.')) return;
    this.#busy = true; this.#close.disabled = true; this.#root.querySelectorAll('input,textarea,select,button')
      .forEach(node => { node.disabled = true; });
    try {
      await this.#controller.saveDraft(this.#plan.candidate, this.#token);
      if (this.#closed) return;
      this.close(); this.#onClose({ requiresReload: false });
    } catch (error) {
      if (this.#closed) return;
      this.#requiresReload = true;
      this.#message(`Import nicht bestätigt: ${error.message}. Bitte Zustand erneut laden.`, true);
    } finally {
      this.#busy = false;
      if (!this.#closed) { this.#close.disabled = false; this.#updateApply(); }
    }
  }
  #cancel() {
    if (this.#busy || this.#closed) return;
    if (!this.#requiresReload && this.#sources.children.length
      && !this.#browser.confirm('FTUI-Import ohne Übernahme abbrechen?')) return;
    const outcome = { requiresReload: this.#requiresReload };
    this.close(); this.#onClose(outcome);
  }
  suspend() { this.close(); }
  close() {
    if (this.#closed) return;
    this.#closed = true; ++this.#revision;
    this.#root.querySelectorAll('dialog').forEach(popup => {
      popup.remove();
    });
    this.#root.replaceChildren();
  }
}
