import { showCmsModal } from '../js/modal-dialog.js';
import { openDevicePicker } from '../js/device-picker.js';
import { dialogGroupStyles, titleVisibilityField } from '../js/dialog-groups.js';
import { suggestedSolarSource } from '../js/solar-energy-suggestions.js';
import { createWidgetIconButton, widgetIconButtonCss, widgetInteractionCss, widgetTypographyCss } from '../js/widget-design.js';
import { computeFlows, formatSolarPower, normalizeSolarPower, parseSolarFlowNumber, solarBalance, solarPowerUnit,
  solarSourceDetails, solarSourceSnapshots, validateSolarPowerUnits } from '../js/solar-power.js';

export { computeFlows } from '../js/solar-power.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAX_POWER = 3000;
const DEFAULT_THRESHOLD = 10;
const READING_FIELDS = [
  { key: 'pv', label: 'PV-Leistung', required: true },
  { key: 'home', label: 'Hausverbrauch' },
  { key: 'grid', label: 'Netzleistung' },
  { key: 'battery', label: 'Batterieleistung' },
  { key: 'soc', label: 'Batterie-Ladestand (%)' }
];
// Die Stationen liegen auf einem Kreis um das Haus; die Verbindungen PV, Netz und Batterie sind Bögen dieses Kreises.
const CENTER = { x: 200, y: 205 };
const RADIUS = 150;
const STATION_R = 46;
const GAP = 6;
const ANGLES = { pv: -90, bat: 30, grid: 150 };
const point = (angle, radius = RADIUS) => ({
  x: CENTER.x + radius * Math.cos(angle * Math.PI / 180),
  y: CENTER.y + radius * Math.sin(angle * Math.PI / 180)
});
const STATIONS = { home: { ...CENTER }, pv: point(ANGLES.pv), grid: point(ANGLES.grid), bat: point(ANGLES.bat) };
const fixed = (value) => value.toFixed(1);
const arcPath = (from, to) => {
  const offset = (2 * Math.asin((STATION_R + GAP) / (2 * RADIUS))) * 180 / Math.PI;
  // Kürzester Weg auf dem Kreis (bei 120° Abstand nie der große Bogen).
  const direction = ((ANGLES[to] - ANGLES[from] + 540) % 360) - 180 > 0 ? 1 : -1;
  const start = point(ANGLES[from] + direction * offset);
  const end = point(ANGLES[to] - direction * offset);
  return `M${fixed(start.x)} ${fixed(start.y)} A${RADIUS} ${RADIUS} 0 0 ${direction > 0 ? 1 : 0} ${fixed(end.x)} ${fixed(end.y)}`;
};
const linePath = (from, to) => {
  const a = STATIONS[from];
  const b = STATIONS[to];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  const inset = STATION_R + GAP;
  return `M${fixed(a.x + ux * inset)} ${fixed(a.y + uy * inset)} L${fixed(b.x - ux * inset)} ${fixed(b.y - uy * inset)}`;
};
const EDGES = [
  { a: 'pv', b: 'home', d: linePath('pv', 'home') },
  { a: 'pv', b: 'grid', d: arcPath('pv', 'grid') },
  { a: 'pv', b: 'bat', d: arcPath('pv', 'bat') },
  { a: 'home', b: 'grid', d: linePath('home', 'grid') },
  { a: 'home', b: 'bat', d: linePath('home', 'bat') },
  { a: 'grid', b: 'bat', d: arcPath('grid', 'bat') }
];

const ICONS = {
  pv: `<circle cx="0" cy="-13" r="4.5"/><path d="M0 -23V-20M-10 -20L-8 -18M10 -20L8 -18M-14 -13H-11M14 -13H11"/>
    <path d="M-14 -4L14 -4L18 13L-18 13Z" fill="currentColor" fill-opacity=".15"/><path d="M-5 -4L-6.500 13M5 -4L6.500 13M-16 4.500H16"/>
    <path d="M0 13V19M-8 19H8"/>`,
  home: '<path d="M-22 1L0 -20L22 1M-15 -5V19H15V-5M-5 19V6H5V19"/><circle cx="0" cy="-6" r="2.500"/>',
  grid: '<path d="M0 -22L-8 22M0 -22L8 22M-10 -12H10M-15 0H15M-6 10H6M-8 22H8"/>',
  bat: '<path d="M-4 -24H4V-21H-4Z" fill="currentColor"/><rect x="-11" y="-21" width="22" height="40" rx="3"/>'
};

// Jede Station nennt Device und Reading; ältere Konfigurationen hatten ein gemeinsames Device und Reading-Namen als Text.
export const sourceOf = (config, key) => {
  const entry = config.readings?.[key];
  if (typeof entry === 'string') {
    return entry && config.device ? { device: config.device, reading: entry } : null;
  }
  return entry?.device && entry?.reading ? entry : null;
};

export const devicesOfSolarFlow = (config) => [...new Set(READING_FIELDS.map((field) => sourceOf(config, field.key)?.device).filter(Boolean))];

export const computeModel = (config, snapshots) => {
  const powerConfig = { ...config, type: 'fhem-solarflow' };
  const read = (key) => {
    const source = sourceOf(config, key);
    const item = source ? (snapshots?.get(source.device) || []).find((entry) => entry.readings?.[source.reading] !== undefined) : null;
    const number = item ? parseSolarFlowNumber(item.readings[source.reading],
      key === 'soc' ? '%' : solarPowerUnit(powerConfig, key)) : null;
    return number;
  };
  const power = key => normalizeSolarPower(powerConfig, key, read(key));
  const pv = power('pv');
  const grid = power('grid');
  const bat = power('battery');
  const soc = read('soc');
  const home = power('home');
  const values = { pv, home, grid, bat };
  const threshold = Number.isFinite(config.threshold) ? config.threshold : DEFAULT_THRESHOLD;
  const missingSupply = grid === null || bat === null;
  const balance = solarBalance(values, missingSupply);
  const flows = balance !== 'unknown' ? computeFlows(values) : {};
  const visible = { pv: true, home: true, grid: Boolean(sourceOf(config, 'grid')), bat: Boolean(sourceOf(config, 'battery')) };
  const edges = EDGES.filter((edge) => visible[edge.a] && visible[edge.b]).map((edge) => {
    const forward = flows[`${edge.a}>${edge.b}`] || 0;
    const backward = flows[`${edge.b}>${edge.a}`] || 0;
    const power = Math.max(forward, backward);
    return { ...edge, power: power >= Math.max(threshold, 1) ? power : 0, reverse: backward > forward };
  });
  return { values, balance, soc: soc === null ? null : Math.min(100, Math.max(0, soc)), visible, edges, threshold };
};

// Unter 30 % rot, ab 30 % bis unter 65 % gelb, ab 65 % grün.
export const batteryColor = (soc) => (soc < 30 ? '#ef4444' : soc < 65 ? '#f59e0b' : '#10b981');

const formatPower = (value) => {
  const formatted = formatSolarPower(value);
  return `${formatted.value}${formatted.unit ? ` ${formatted.unit}` : ''}`;
};

class FHEMCMSSolarFlow extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.widgetConfig = null;
    this.services = null;
    this.snapshot = null;
    this.device = null;
    this.isNew = false;
    this.structureKey = '';
  }

  connectedCallback() {
    if (this.shadowRoot.childElementCount) {
      return;
    }
    this.shadowRoot.innerHTML = `
      <style>
        [data-title] { text-align: var(--cms-widget-title-align, left); width: 100%; min-width: 0; flex: 1; }
        :host { display: block; min-width: 0; min-height: 0; }
        * { box-sizing: border-box; }
        .tile { position: relative; display: flex; flex-direction: column; gap: 14px;
          height: var(--cms-widget-height, 100%); overflow: var(--cms-widget-overflow, auto);
          container-type: var(--cms-widget-containment, size); padding: 8px;
          font-family: inherit; color: inherit;
          background: var(--cms-surface, #202e27); border: 1px solid var(--cms-frame, #7f8c84);
          border-radius: 1.4rem; }
        header { display: flex; justify-content: space-between; align-items: center;
          flex: 0 0 auto; min-width: 0; padding: 0 48px 8px 0;
          border-bottom: 1px solid rgba(128,128,128,.25); }
        h3 { margin: 0; color: var(--cms-muted, #a5c9b2); font-size: 1.05rem; font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        h3[data-title] { font-size: clamp(1.4rem, 4cqw, 2rem); font-weight: 700; color: inherit;
          white-space: normal; overflow-wrap: anywhere; }
        header[hidden] { display: none; }
        .flow-card { flex: 1 0 160px; min-height: 160px; min-width: 0; position: relative;
          aspect-ratio: var(--cms-widget-flow-ratio, auto); }
        svg { position: absolute; inset: 0; display: block; width: 100%; height: 100%; }
        .link { fill: none; stroke-linecap: round; stroke: rgba(128,128,128,.3); stroke-width: 6; }
        .dot { fill: #f59e0b; stroke: var(--cms-text, #edf4ef); stroke-width: 0.4; }
        [data-station="pv"] { --station-color: #f59e0b; }
        [data-station="home"] { --station-color: #3b82f6; }
        [data-station="grid"] { --station-color: #8b5cf6; }
        [data-station="bat"] { --station-color: #10b981; }
        [data-state="red"] { --station-color: #ef4444; }
        [data-state="green"] { --station-color: #10b981; }
        [data-ring] { fill: rgba(128,128,128,.08); stroke: var(--station-color); stroke-width: 2; }
        .value { fill: currentColor; font-size: 16px; font-weight: 500; text-anchor: middle; }
        .value .unit { font-size: .75em; font-weight: 400; }
        .soc { fill: currentColor; font-size: 11px; text-anchor: middle; }
        .icon { fill: none; color: var(--station-color); stroke: currentColor; stroke-width: 2.4;
          stroke-linecap: round; stroke-linejoin: round; }
        .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
        .tile[data-stale] { opacity: 0.65; }
        .tile[data-stale] { border-style: dashed; }
        .gear, button { font: inherit; color: inherit; cursor: pointer; border: 1px solid var(--cms-border, #43564a);
          border-radius: 0.5rem; background: var(--cms-surface-raised, #2a3b32); padding: 0.35rem 0.7rem; }
        .gear { position: absolute; top: 8px; right: 8px; min-width: 48px; min-height: 48px; }
        .gear:active { transform: scale(.96); }
        :host(:not([view-only])) header { min-height: 56px; }
        :host(:not([view-only])) .tile:has(header[hidden]) { padding-top: 64px; }
        :host([view-only]) header { padding-right: 0; }
        button:hover { background: var(--cms-surface-hover, #34493e); }
        button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--cms-accent, #8fd0a8); outline-offset: 2px; }
        :host([view-only]) [data-open-config] { display: none; }
        :host([embedded]) .tile { height: 100%; padding: 0; border: 0; background: transparent; overflow: visible; }
        :host([embedded]) [data-source-button] { display: none; }
        dialog { width: min(94vw, 38rem); max-height: 94vh; overflow: auto; padding: 1.25rem;
          border: 1px solid var(--cms-border, #43564a); border-radius: 1rem; background: var(--cms-surface, #202e27); color: var(--cms-text, #edf4ef); }
        dialog::backdrop { background: var(--cms-backdrop, rgb(0 0 0 / 0.6)); }
        form { display: grid; gap: 0.75rem; }
        ${dialogGroupStyles}
        label { display: grid; gap: 0.25rem; }
        label.check { display: flex; align-items: center; gap: 0.5rem; }
        input, select { font: inherit; color: inherit; background: var(--cms-bg, #17211d); border: 1px solid var(--cms-border, #43564a); border-radius: 0.5rem; padding: 0.4rem 0.5rem; }
        input[type="text"], input[type="number"], select { width: 100%; }
        .device-row { display: grid; grid-template-columns: 1fr auto; gap: 0.5rem; }
        [hidden] { display: none !important; }
        fieldset { display: grid; gap: 0.4rem; margin: 0; border: 1px solid var(--cms-border-subtle, #3a4d42); border-radius: 0.5rem; }
        .hint { margin: 0; color: var(--cms-muted, #a5c9b2); font-size: 0.8rem; }
        [data-deprecated] { margin: 0; font-size: .8rem; color: var(--cms-muted, currentColor); }
        :host([embedded]) [data-deprecated] { display: none; }
        .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.5rem; }
        .danger { margin-right: auto; border-color: var(--cms-danger-border, #7f3b33); }
        .error { min-height: 1.2em; margin: 0; color: var(--cms-danger, #ffb4a8); }
        /* Einheitliche Auswahllisten: eigener Pfeil statt Systemdarstellung (Safari). */
        select { appearance: none; -webkit-appearance: none;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%238a9a8f' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E");
          background-repeat: no-repeat; background-position: right 0.5em center; background-size: 0.65em;
          padding-right: 1.6em; }
        .source-info { min-width: 0; overflow-wrap: anywhere; }
        .source-info p { white-space: pre-wrap; overflow-wrap: anywhere; }
        .source-info h3 { margin: 0 0 .75rem; }
        [data-source-button] { position: absolute; top: 8px; right: 8px; z-index: 1; }
        :host(:not([view-only])) [data-source-button] { right: 64px; }
        :host([view-only]) header { padding-right: 56px; min-height: 48px; }
        :host(:not([view-only])) header { padding-right: 112px; }
        :host([view-only]) .tile:has(header[hidden]) { padding-top: 64px; }
        :host([view-only][embedded]) .tile:has(header[hidden]) { padding-top: 0; }
        ${widgetInteractionCss}
        ${widgetTypographyCss}
        ${widgetIconButtonCss}
        button.cms-icon-button svg, button.cms-close-button svg { position: static; inset: auto; }
      </style>
      <article class="tile">
        <header data-header hidden><h3 data-title></h3></header>
        <button type="button" class="gear" data-open-config title="Widget konfigurieren" aria-label="SolarFlow konfigurieren">⚙</button>
        <div class="flow-card">
            <svg data-svg viewBox="0 0 400 375" preserveAspectRatio="xMidYMid meet" role="img"></svg>
        </div>
        <p data-balance role="status" hidden></p>
        <p data-deprecated>SolarFlow ist veraltet.</p>
        <span data-source-button></span>
        <span class="sr-only" data-accessible></span>
      </article>
      <dialog class="source-info" data-source-dialog aria-labelledby="solarflow-source-title">
        <h3 id="solarflow-source-title">Messwerte und Quellen</h3><p data-source-details></p>
      </dialog>
      <dialog data-dialog aria-labelledby="solarflow-dialog-title">
        <form method="dialog" data-form novalidate>
          <h3 id="solarflow-dialog-title">SolarFlow konfigurieren</h3>
          <p class="hint" data-migration-help></p>
          <details class="config-group" open><summary>Allgemein</summary>
            <div class="config-group-fields">
              <label>Titel (optional)<input name="title" type="text" maxlength="64" autocomplete="off"></label>
              ${titleVisibilityField}
            </div>
          </details>
          <details class="config-group" open><summary>Datenquelle und Readings</summary>
            <div class="config-group-fields">
              <fieldset class="mode"><legend>Herkunft der Werte</legend>
                <label class="check"><input type="radio" name="mode" value="single" checked>Werte kommen aus einem Device</label>
                <label class="check"><input type="radio" name="mode" value="multi">Werte kommen aus mehreren Devices</label></fieldset>
              <div data-single>
                <span class="device-row"><input name="device-single" readonly placeholder="Device wählen …" aria-label="Device für alle Werte">
                  <button type="button" data-pick="single">Device …</button></span>
                <span class="hint" data-alias></span>
              </div>
              ${READING_FIELDS.map((field) => `<fieldset data-field="${field.key}"><legend>${field.label}${field.required ? '' : ' (optional)'}</legend>
                <span class="device-row" data-multi><input name="device-${field.key}" readonly placeholder="Device wählen …" aria-label="Device für ${field.label}">
                  <button type="button" data-pick="${field.key}">Device …</button></span>
                <select name="reading-${field.key}" aria-label="Reading für ${field.label}"></select>
                ${field.key === 'soc' ? '' : `<label>Einheit für ${field.label}
                  <select name="unit-${field.key}"><option value="">Gemeinsame Einheit</option><option value="W">W</option><option value="kW">kW</option></select></label>`}
              </fieldset>`).join('')}
              <label>Netz: positiver Readingwert bedeutet
                <select name="gridSign"><option value="export-positive">Einspeisung</option><option value="import-positive">Bezug</option></select></label>
              <label>Speicher: positiver Readingwert bedeutet
                <select name="batterySign"><option value="charge-positive">Laden</option><option value="discharge-positive">Entladen</option></select></label>
            </div>
          </details>
          <details class="config-group"><summary>Darstellung und Berechnung</summary>
            <div class="config-group-fields">
              <label>Einheit der Leistungs-Readings
                <select name="unit"><option value="W">Watt (W)</option><option value="kW">Kilowatt (kW)</option></select></label>
              <label>Schwellwert „inaktiv“ in Watt<input name="threshold" type="number" min="0" max="1000" step="1"></label>
              <p class="hint">Ohne Hausverbrauchsreading bleibt der Hausverbrauch unbekannt; er wird nicht berechnet.</p>
              <p class="hint">Ohne Netz- oder Batterie-Reading entfällt die jeweilige Station. Das Widget liest nur und sendet keine FHEM-Befehle.</p>
            </div>
          </details>
          <p class="error" data-error role="alert"></p>
          <div class="actions"><button type="button" class="danger" data-delete>Widget löschen</button>
            <button type="button" data-migrate>Zu Solar und Energiefluss übertragen</button>
            <button type="button" data-cancel>Abbrechen</button><button type="submit">Speichern</button></div>
        </form>
        <section class="source-info" aria-label="Messwerte und Quellen">
          <h3>Messwerte und Quellen</h3><p class="hint">Momentaufnahme der ausgewählten Quellen.</p>
          <p data-config-source-details></p>
        </section>
      </dialog>`;
    const info = createWidgetIconButton('info', 'Messwerte und Quellen anzeigen');
    info.addEventListener('click', event => { event.stopPropagation(); showCmsModal(this.shadowRoot.querySelector('[data-source-dialog]')); });
    this.shadowRoot.querySelector('[data-source-button]').append(info);
    for (const event of ['input', 'change']) this.shadowRoot.querySelector('[data-form]').addEventListener(event, () => this.renderConfigSources());
    this.shadowRoot.querySelector('[data-open-config]').addEventListener('click', () => this.openConfig());
    const single = () => this.pickDevice('single');
    this.shadowRoot.querySelector('[data-pick="single"]').addEventListener('click', single);
    this.shadowRoot.querySelector('[name="device-single"]').addEventListener('click', single);
    for (const radio of this.shadowRoot.querySelectorAll('[name="mode"]')) {
      radio.addEventListener('change', () => this.setMode(radio.value));
    }
    for (const field of READING_FIELDS) {
      const pick = () => this.pickDevice(field.key);
      this.shadowRoot.querySelector(`[data-pick="${field.key}"]`).addEventListener('click', pick);
      this.shadowRoot.querySelector(`[name="device-${field.key}"]`).addEventListener('click', pick);
    }
    this.shadowRoot.querySelector('[data-cancel]').addEventListener('click', () => this.closeConfig(false));
    this.shadowRoot.querySelector('[data-delete]').addEventListener('click', () => this.deleteWidget());
    this.shadowRoot.querySelector('[data-migrate]').addEventListener('click', () => this.migrateConfig());
    this.shadowRoot.querySelector('[data-form]').addEventListener('submit', (event) => {
      event.preventDefault();
      this.saveConfig();
    });
    this.shadowRoot.querySelector('[data-dialog]').addEventListener('cancel', (event) => {
      event.preventDefault();
      this.closeConfig(false);
    });
    this.render();
  }

  set config(value) {
    this.widgetConfig = value;
    if (this.shadowRoot.childElementCount) {
      this.render();
    }
  }

  get config() {
    return this.widgetConfig;
  }

  set data(value) {
    this.snapshot = value;
    this.render();
  }

  set stale(value) {
    this.shadowRoot.querySelector('.tile')?.toggleAttribute('data-stale', value !== null);
  }

  async openConfig({ isNew = false } = {}) {
    this.isNew = isNew;
    const form = this.shadowRoot.querySelector('[data-form]');
    const config = this.widgetConfig;
    form.elements.title.value = config.title || '';
    form.elements.showTitle.checked = config.showTitle !== false;
    form.elements.unit.value = config.unit === 'kW' ? 'kW' : 'W';
    form.elements.gridSign.value = config.gridSign || 'export-positive';
    form.elements.batterySign.value = config.batterySign || 'charge-positive';
    for (const key of ['pv', 'home', 'grid', 'battery']) form.elements[`unit-${key}`].value = config.powerUnits?.[key] || '';
    form.elements.threshold.value = Number.isFinite(config.threshold) ? config.threshold : DEFAULT_THRESHOLD;
    this.shadowRoot.querySelector('[data-delete]').hidden = isNew;
    this.shadowRoot.querySelector('[data-migrate]').hidden = isNew || typeof this.services.migrateSolarFlow !== 'function';
    this.shadowRoot.querySelector('[data-migration-help]').textContent = typeof this.services.migrateSolarFlow === 'function'
      ? 'SolarFlow ist veraltet. Bestehende Widgets können nach „Solar und Energiefluss“ übertragen werden.'
      : 'SolarFlow ist veraltet. Die Übertragung ist in diesem Editor nicht verfügbar.';
    this.shadowRoot.querySelector('[data-error]').textContent = '';
    this.devices = [];
    try {
      this.devices = await this.services.listAllDevices({ refresh: true });
    } catch (error) {
      this.shadowRoot.querySelector('[data-error]').textContent = `Devices konnten nicht geladen werden: ${error.message}`;
    }
    const multi = READING_FIELDS.some((field) => typeof config.readings?.[field.key] === 'object');
    form.elements.mode.value = multi ? 'multi' : 'single';
    this.mode = multi ? 'multi' : 'single';
    form.elements['device-single'].value = multi ? '' : (config.device || '');
    this.showAlias(form.elements['device-single'].value);
    for (const field of READING_FIELDS) {
      const source = sourceOf(config, field.key);
      this.setSource(field.key, multi ? (source?.device || null) : (config.device || null), source?.reading || '');
    }
    this.applyMode();
    showCmsModal(this.shadowRoot.querySelector('[data-dialog]'));
    this.renderConfigSources();
  }

  showAlias(name) {
    this.shadowRoot.querySelector('[data-alias]').textContent = (this.devices || []).find((item) => item.name === name)?.alias || '';
  }

  applyMode() {
    const single = this.mode !== 'multi';
    this.shadowRoot.querySelector('[data-single]').hidden = !single;
    for (const row of this.shadowRoot.querySelectorAll('[data-multi]')) {
      row.hidden = single;
    }
  }

  // Beim Umschalten bleiben die gewählten Readings erhalten, soweit das Device sie kennt.
  setMode(mode) {
    const form = this.shadowRoot.querySelector('[data-form]');
    const previous = this.mode;
    this.mode = mode;
    if (mode === 'single' && previous !== 'single') {
      const name = form.elements['device-pv'].value || READING_FIELDS.map((field) => form.elements[`device-${field.key}`].value).find(Boolean) || '';
      form.elements['device-single'].value = name;
      this.showAlias(name);
      for (const field of READING_FIELDS) {
        this.setSource(field.key, name || null, name ? form.elements[`reading-${field.key}`].value : '');
      }
    } else if (mode === 'multi' && previous !== 'multi') {
      const name = form.elements['device-single'].value;
      for (const field of READING_FIELDS) {
        this.setSource(field.key, name || null, form.elements[`reading-${field.key}`].value);
      }
    }
    this.applyMode();
  }

  setSource(key, deviceName, selected) {
    const form = this.shadowRoot.querySelector('[data-form]');
    form.elements[`device-${key}`].value = deviceName || '';
    const device = (this.devices || []).find((item) => item.name === deviceName);
    const select = form.elements[`reading-${key}`];
    const names = Object.keys(device?.readings || {}).sort();
    const all = selected && !names.includes(selected) ? [selected, ...names] : names;
    const required = READING_FIELDS.find((field) => field.key === key).required;
    select.replaceChildren(new Option(required ? '– PV-Reading wählen –' : '– nicht verwenden –', ''),
      ...all.map((name) => new Option(name, name)));
    select.value = selected || (required ? suggestedSolarSource(device, key)?.reading || '' : '');
    select.disabled = !deviceName;
    this.renderConfigSources();
  }

  renderConfigSources() {
    const root = this.shadowRoot;
    if (!root.querySelector('[data-dialog]')?.open) return;
    const form = root.querySelector('[data-form]');
    const multi = form.elements.mode.value === 'multi';
    const sources = Object.fromEntries(['pv', 'home', 'grid', 'battery'].flatMap(key => {
      const device = multi ? form.elements[`device-${key}`].value : form.elements['device-single'].value;
      const reading = form.elements[`reading-${key}`].value;
      return device && reading ? [[key, { device, reading }]] : [];
    }));
    const powerUnits = Object.fromEntries(['pv', 'home', 'grid', 'battery']
      .filter(key => form.elements[`unit-${key}`].value)
      .map(key => [key, form.elements[`unit-${key}`].value]));
    const config = { type: 'fhem-solarflow', unit: form.elements.unit.value, powerUnits,
      gridSign: form.elements.gridSign.value, batterySign: form.elements.batterySign.value };
    root.querySelector('[data-config-source-details]').textContent = solarSourceDetails(
      config, solarSourceSnapshots(this.snapshot, this.devices), sources) || 'Keine Quellen ausgewählt.';
  }

  async pickDevice(key) {
    const form = this.shadowRoot.querySelector('[data-form]');
    try {
      if (key !== 'single') {
        const field = READING_FIELDS.find(item => item.key === key);
        if (!field) return;
        const source = await openDevicePicker({services:this.services,
          title:`Device und Reading für ${field.label} wählen`,
          source:{kind:'reading',device:form.elements[`device-${key}`].value,value:form.elements[`reading-${key}`].value}});
        if (!source) return;
        const index = (this.devices || []).findIndex(item => item.name === source.device);
        if (index < 0) this.devices = [...(this.devices || []), source.deviceInfo];
        else this.devices[index] = source.deviceInfo;
        this.setSource(key,source.device,source.reading);
        return;
      }
      const device = await openDevicePicker({ services: this.services });
      if (!device) {
        return;
      }
      const index = (this.devices || []).findIndex(item => item.name === device.name);
      if (index < 0) this.devices = [...(this.devices || []), device];
      else this.devices[index] = device;
      if (key === 'single') {
        form.elements['device-single'].value = device.name;
        this.showAlias(device.name);
        for (const field of READING_FIELDS) {
          this.setSource(field.key, device.name, '');
        }
      } else {
        this.setSource(key, device.name, '');
      }
    } catch (error) {
      this.shadowRoot.querySelector('[data-error]').textContent = `Device-Auswahl fehlgeschlagen: ${error.message}`;
    }
  }

  collectWidget() {
    const form = this.shadowRoot.querySelector('[data-form]');
    const title = form.elements.title.value.trim();
    const multi = form.elements.mode.value === 'multi';
    const sharedDevice = form.elements['device-single'].value.trim();
    const readings = {};
    for (const field of READING_FIELDS) {
      const device = multi ? form.elements[`device-${field.key}`].value.trim() : sharedDevice;
      const reading = form.elements[`reading-${field.key}`].value;
      if (device && reading) {
        readings[field.key] = multi ? { device, reading } : reading;
      }
    }
    const threshold = Number.parseInt(form.elements.threshold.value, 10);
    if (!readings.pv) {
      throw new Error(multi ? 'Device und Reading für die PV-Leistung sind erforderlich.' : 'Device und Reading für die PV-Leistung sind erforderlich (Device oben wählen).');
    }
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > 1000) {
      throw new Error('Der Schwellwert muss zwischen 0 und 1000 liegen.');
    }
    const next = {
      id: this.widgetConfig.id,
      type: 'fhem-solarflow',
      ...(multi ? {} : { device: sharedDevice }),
      readings,
      unit: form.elements.unit.value === 'kW' ? 'kW' : 'W',
      gridSign: form.elements.gridSign.value,
      batterySign: form.elements.batterySign.value,
      threshold,
      grid: { ...this.widgetConfig.grid }
    };
    const powerUnits = Object.fromEntries(['pv', 'home', 'grid', 'battery']
      .filter(key => form.elements[`unit-${key}`].value)
      .map(key => [key, form.elements[`unit-${key}`].value]));
    validateSolarPowerUnits(powerUnits);
    if (Object.keys(powerUnits).length) next.powerUnits = powerUnits;
    if (title) {
      next.title = title;
    }
    if (!form.elements.showTitle.checked) {
      next.showTitle = false;
    }
    next.deriveHome = false;
    return next;
  }

  async saveConfig() {
    let next;
    try { next = this.collectWidget(); }
    catch (error) { this.shadowRoot.querySelector('[data-error]').textContent = error.message; return; }
    try {
      await this.services.saveWidget(next);
      this.closeConfig(true);
    } catch (error) {
      this.shadowRoot.querySelector('[data-error]').textContent = `Speichern fehlgeschlagen: ${error.message}`;
    }
  }

  async migrateConfig() {
    try {
      if (typeof this.services.migrateSolarFlow !== 'function') {
        throw new Error('Die Übertragung ist in diesem Editor nicht verfügbar.');
      }
      await this.services.migrateSolarFlow(this.collectWidget());
      this.closeConfig(true);
    } catch (error) {
      this.shadowRoot.querySelector('[data-error]').textContent = `Übertragung fehlgeschlagen: ${error.message}`;
    }
  }

  async deleteWidget() {
    if (!window.confirm('Dieses SolarFlow-Widget entfernen?')) {
      return;
    }
    try {
      await this.services.deleteWidget(this.widgetConfig.id);
      this.closeConfig(true);
    } catch (error) {
      this.shadowRoot.querySelector('[data-error]').textContent = `Entfernen fehlgeschlagen: ${error.message}`;
    }
  }

  closeConfig(saved) {
    const dialog = this.shadowRoot.querySelector('[data-dialog]');
    if (dialog.open) {
      dialog.close();
    }
    if (!saved && this.isNew) {
      this.dispatchEvent(new CustomEvent('cms-widget-cancel', { bubbles: true }));
    }
  }

  // Der SVG-Aufbau wird nur bei geänderter Struktur (Verbindungen, Richtung, Leistungsstufe) neu erzeugt,
  // damit die laufenden Animationen bei reinen Wertänderungen nicht neu starten.
  buildStructure(model) {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const svg = this.shadowRoot.querySelector('[data-svg]');
    // Nur die Punkte zeigen den Fluss, die Verbindungen bleiben neutral.
    const links = model.edges.map((edge) => {
      const path = `<path class="link" d="${edge.d}"/>`;
      if (edge.power === 0) {
        return path;
      }
      const ratio = Math.min(1, edge.power / MAX_POWER);
      const dotRadius = (2 + 1.2 * ratio).toFixed(1);
      const duration = (3.2 - 2.2 * ratio).toFixed(2);
      const count = Math.min(edge.d.includes('L') ? 2 : 3, edge.power < 300 ? 1 : edge.power < 1500 ? 2 : 3);
      const dots = reduced
        ? `<circle class="dot" r="${dotRadius}"><animateMotion dur="1s" repeatCount="1" fill="freeze" keyPoints="0.5;0.5" keyTimes="0;1" calcMode="linear" path="${edge.d}"/></circle>`
        : Array.from({ length: count }, (_, dot) => `<circle class="dot" r="${dotRadius}">
            <animateMotion dur="${duration}s" begin="-${((dot * duration) / count).toFixed(2)}s" repeatCount="indefinite" path="${edge.d}"
              ${edge.reverse ? 'keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : ''}/></circle>`).join('');
      return path + dots;
    }).join('');
    const station = (key) => {
      if (!model.visible[key]) {
        return '';
      }
      const { x, y } = STATIONS[key];
      return `<g transform="translate(${x} ${y})" data-station="${key}">
        <circle r="${STATION_R}" data-ring/>
        <g class="icon" transform="translate(0 -9) scale(0.85)">${ICONS[key]}${key === 'bat' ? [0, 1, 2, 3, 4].map((index) => `<rect data-segment="${index}" x="-8" y="${(10.8 - index * 6.8).toFixed(1)}" width="16" height="5.2" rx="1" fill="none" stroke="none"/>`).join('') : ''}</g>
        <text class="value" y="${key === 'bat' ? 22 : 28}" data-value="${key}"><tspan data-number>–</tspan><tspan class="unit" data-unit></tspan></text>
        ${key === 'bat' ? '<text class="soc" y="34" data-soc>–</text>' : ''}
      </g>`;
    };
    svg.innerHTML = `${links}${['pv', 'home', 'grid', 'bat'].map(station).join('')}`;
  }

  fitDiagram() {
    if (!this.isConnected) return;
    const svg = this.shadowRoot.querySelector('[data-svg]');
    const bounds = [...svg.querySelectorAll('.link, [data-ring]')].map(element => {
      const box = element.getBBox();
      const station = element.closest('[data-station]')?.dataset.station;
      const offset = station ? STATIONS[station] : { x: 0, y: 0 };
      return { x: box.x + offset.x, y: box.y + offset.y, width: box.width, height: box.height };
    });
    const left = Math.min(...bounds.map(box => box.x)) - 8;
    const top = Math.min(...bounds.map(box => box.y)) - 8;
    const right = Math.max(...bounds.map(box => box.x + box.width)) + 8;
    const bottom = Math.max(...bounds.map(box => box.y + box.height)) + 8;
    const viewBox = `${left} ${top} ${right - left} ${bottom - top}`;
    if (svg.getAttribute('viewBox') !== viewBox) svg.setAttribute('viewBox', viewBox);
  }

  render() {
    if (!this.widgetConfig || !this.shadowRoot.querySelector('[data-svg]')) {
      return;
    }
    const title = this.shadowRoot.querySelector('[data-title]');
    title.textContent = this.widgetConfig.title || '';
    title.parentElement.hidden = !this.widgetConfig.title || this.widgetConfig.showTitle === false;
    const model = computeModel(this.widgetConfig, this.snapshot);
    const key = JSON.stringify([model.visible, model.edges.map((edge) => [edge.a, edge.b, edge.reverse, Math.round(edge.power > 0 ? Math.min(1, edge.power / MAX_POWER) * 10 : -1), edge.power < 300 ? 0 : edge.power < 1500 ? 1 : 2])]);
    if (key !== this.structureKey) {
      this.structureKey = key;
      this.buildStructure(model);
    }
    this.fitDiagram();
    const root = this.shadowRoot;
    for (const station of ['pv', 'home', 'grid', 'bat']) {
      const text = root.querySelector(`[data-value="${station}"]`);
      if (text) {
        const formatted = formatSolarPower(model.values[station]);
        text.querySelector('[data-number]').textContent = formatted.value;
        text.querySelector('[data-unit]').textContent = formatted.unit;
        text.toggleAttribute('hidden', !sourceOf(this.widgetConfig, station === 'bat' ? 'battery' : station));
      }
    }
    const { grid, bat } = model.values;
    const balance = root.querySelector('[data-balance]');
    balance.hidden = model.balance !== 'unknown';
    const balanceMessage = 'Energiebilanz unbekannt – PV, Haus, Netz und Speicher prüfen; keine Flussanimation';
    if (balance.textContent !== balanceMessage) balance.textContent = balanceMessage;
    const sources = Object.fromEntries(['pv', 'home', 'grid', 'battery'].map(key => [key, sourceOf(this.widgetConfig, key)]));
    root.querySelector('[data-source-details]').textContent = solarSourceDetails(this.widgetConfig, this.snapshot, sources) || 'Keine Quellen ausgewählt.';
    this.renderConfigSources();
    const active = (value) => value !== null && Math.abs(value) >= Math.max(model.threshold, 1);
    for (const [station, value, positive, negative] of [
      ['grid', grid, 'Einspeisung', 'Bezug'], ['bat', bat, 'Laden', 'Entladen'],
    ]) {
      const state = !active(value) ? 'idle' : value > 0 ? 'green' : 'red';
      for (const element of root.querySelectorAll(`[data-station="${station}"]`)) {
        element.dataset.state = state;
        const label = value === null ? 'Wert nicht verfügbar' : !active(value) ? 'Inaktiv' : value > 0 ? positive : negative;
        element.setAttribute('aria-label', `${station === 'grid' ? 'Netz' : 'Batterie'}: ${label}, ${formatPower(value)}`);
      }
    }
    const soc = root.querySelector('[data-soc]');
    if (soc) {
      soc.textContent = model.soc === null ? '' : `${Math.round(model.soc)}%`;
    }
    const segments = root.querySelectorAll('[data-segment]');
    if (segments.length) {
      const filled = model.soc === null ? 0 : model.soc > 0 ? Math.ceil(model.soc / 20) : 0;
      const color = model.soc === null ? 'none' : batteryColor(model.soc);
      segments.forEach((segment, index) => segment.setAttribute('fill', index < filled ? color : 'none'));
    }
    const parts = [`PV ${formatPower(model.values.pv)}`, `Haus ${formatPower(model.values.home)}`];
    if (model.visible.grid) {
      parts.push(`Netz ${formatPower(grid)}`);
    }
    if (model.visible.bat) {
      parts.push(`Batterie ${formatPower(bat)}${model.soc === null ? '' : `, ${Math.round(model.soc)}%`}`);
    }
    const summary = `${this.widgetConfig.title || 'SolarFlow'}: ${parts.join(', ')}`;
    root.querySelector('[data-svg]').setAttribute('aria-label', summary);
    root.querySelector('[data-accessible]').textContent = summary;
  }
}

if (!customElements.get('cms-solarflow')) {
  customElements.define('cms-solarflow', FHEMCMSSolarFlow);
}
