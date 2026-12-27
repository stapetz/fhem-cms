import { showCmsModal } from '../js/modal-dialog.js';
import { openPlaceholderPicker } from '../js/placeholder-picker.js';
import './cms-sparkline.js';

import { fittedContentCss, fitWidgetContent } from '../js/widget-content-fit.js';
import { formatDateDisplay } from '../js/date-display.js';
import { pendingModeReading } from '../js/thermostat-mode.js';

import { unitInputCss, unitSuggestions } from '../js/unit-input.js';
import { dialogGroupStyles, titleVisibilityField } from '../js/dialog-groups.js';
import { createManualFieldTracker, suggestedReading } from '../js/device-suggestions.js';
import { contactReading, contactStatus } from '../js/contact-status.js';
import { batteryReading, batteryStatus } from '../js/battery-status.js';
import { climateReadings, climateValue } from '../js/climate-values.js';
import { deviceStatus, deviceStatusReading } from '../js/device-status.js';
import { automaticWidgetIcon } from '../js/automatic-widget-icon.js';
const ICON_PAGE = 120;
const PICKER_MAX_ROWS = 200;
const PICKER_COLUMNS = [
  { key: 'name', label: 'Device' },
  { key: 'alias', label: 'Alias' },
  { key: 'type', label: 'Typ' },
  { key: 'room', label: 'Raum' },
  { key: 'parent', label: 'Kanal von' }
];
const NAME_PATTERN = /^[A-Za-z0-9_.-]+$/;

class FHEMCMSValue extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.widgetConfig = null;
    this.services = null;
    this.snapshot = null;
    this.staleSince = null;
    this.isNew = false;
    this.icon = '';
    this.icons = null;
  }

  connectedCallback() {
    if (this.shadowRoot.childElementCount > 0) {
      this.stopContentFit = fitWidgetContent(this);
      return;
    }
    this.shadowRoot.innerHTML = `
      <style>
        [data-title] { text-align: var(--cms-widget-title-align, left); width: 100%; min-width: 0; flex: 1; }
        :host { display: block; min-width: 0; min-height: 0; }
        * { box-sizing: border-box; }
        .tile { position: relative; height: 100%; overflow: hidden; container-type: size; border: 1px solid var(--cms-frame, #7f8c84); border-radius: 1.4rem;
          background: var(--cms-surface, #202e27); display: flex; flex-direction: column; }
        header { position: absolute; top: 0; left: 0; right: 1.6rem; z-index: 1; display: flex; align-items: center; gap: 0.4rem;
          padding: 0.4em 0 0 1.1em; font-size: max(5px, min(13cqh, 5cqw)); }
        header[hidden] { display: none; }
        h3 { margin: 0; font-size: 1.1em; font-weight: 400; color: var(--cms-muted, #a5c9b2); font-family: inherit;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        ${fittedContentCss}
        .gear.solo { position: absolute; top: 0.2rem; right: 0.3rem; font-size: 0.75rem; }
        .tile[data-stale] { opacity: 0.65; border-style: dashed; }
        .tile[data-contact-status="open"] { --cms-icon-color: var(--cms-danger, #ff453a); }
        .tile[data-contact-status="open"] .value { color: var(--cms-danger, #ff453a); }
        .tile[data-contact-status="closed"] { --cms-icon-color: var(--cms-contact-closed-color, #0a84ff); }
        .tile[data-contact-status="closed"] .value { color: var(--cms-contact-closed-color, #0a84ff); }
        :host { --cms-icon-color: var(--cms-accent, #8fd0a8); }
        .glyph { display: inline-block; background-color: var(--cms-icon-color);
          -webkit-mask: var(--icon-url) center / contain no-repeat; mask: var(--icon-url) center / contain no-repeat; }
        .glyph[hidden] { display: none; }
        .icon { height: 1.1em; width: 1.1em; flex: none; }
        .tile .icon { width: var(--cms-card-status-icon-size); height: var(--cms-card-status-icon-size); }
        .tile[data-has-sparkline] .main { flex: 1 1 auto; }
        .sparkline-slot { flex: none; width: 100%; height: clamp(32px, 30cqh, 52px); padding: 0.1rem 0.75rem 0.45rem; }
        .sparkline-slot[hidden] { display: none; }
        .sparkline-slot cms-sparkline { display: block; width: 100%; height: 100%; }
        .icon-row .icon { width: 2rem; height: 2rem; }
        .value { font-size: inherit; line-height: 1.1; font-weight: 500; color: var(--cms-muted, #a5c9b2); white-space: nowrap; }
        .unit { margin-left: 0.12em; font-size: 0.6em; font-weight: 400; color: var(--cms-muted, #a5c9b2); }
        .unit:empty { display: none; }
        button { font: inherit; color: inherit; cursor: pointer; border: 1px solid var(--cms-border, #43564a);
          border-radius: 0.5rem; background: var(--cms-surface-raised, #2a3b32); padding: 0.35rem 0.7rem; }
        button:hover { background: var(--cms-surface-hover, #34493e); }
        button:focus-visible, input:focus-visible { outline: 2px solid var(--cms-accent, #8fd0a8); outline-offset: 2px; }
        .gear { padding: 0 0.35em; font-size: 1em; line-height: 1.4; flex: none; }
        @container (max-width: 6rem) { .gear { display: none; } }
        :host([view-only]) [data-open-config] { display: none; }
        dialog { border: 1px solid var(--cms-border, #43564a); border-radius: 1rem; background: var(--cms-surface, #202e27); color: var(--cms-text, #edf4ef);
          padding: 1.25rem; width: min(94vw, 34rem); max-height: 94vh; overflow: auto; }
        dialog::backdrop { background: var(--cms-backdrop, rgb(0 0 0 / 0.6)); }
        form, .picker-body { display: grid; gap: 0.75rem; }
        .device-row { display: grid; grid-template-columns: 1fr auto; gap: 0.5rem; }
        dialog.picker { width: min(94vw, 44rem); }
        .picker-list { max-height: 50vh; overflow: auto; border: 1px solid var(--cms-border, #43564a); border-radius: 0.5rem; }
        .picker-list table { width: 100%; border-collapse: collapse; font-size: 0.9rem; table-layout: fixed; }
        .picker-list th:nth-child(1) { width: 26%; }
        .picker-list th:nth-child(2) { width: 22%; }
        .picker-list th:nth-child(3) { width: 14%; }
        .picker-list th:nth-child(4) { width: 20%; }
        .picker-list td { overflow-wrap: anywhere; }
        .picker-list th { position: sticky; top: 0; background: var(--cms-bg, #17211d); text-align: left; color: var(--cms-muted, #a5c9b2); }
        .picker-list tr.filters th { top: 2.1rem; padding-top: 0; font-weight: normal; }
        .picker-list tr.filters input { padding: 0.25rem 0.4rem; font-size: 0.8rem; }
        .picker-list td.dim { color: var(--cms-muted, #a5c9b2); }
        .picker-list th, .picker-list td { padding: 0.4rem 0.6rem; }
        .picker-list tbody tr { cursor: pointer; border-top: 1px solid var(--cms-border-subtle, #3a4d42); }
        .picker-list tbody tr:hover, .picker-list tbody tr:focus { background: var(--cms-surface-hover, #34493e); outline: none; }
        select { font: inherit; color: inherit; background: var(--cms-bg, #17211d); border: 1px solid var(--cms-border, #43564a);
          border-radius: 0.5rem; padding: 0.4rem 0.5rem; width: 100%; }
        ${dialogGroupStyles}
        label { display: grid; gap: 0.25rem; font-size: 0.9rem; }
        input { font: inherit; color: inherit; background: var(--cms-bg, #17211d); border: 1px solid var(--cms-border, #43564a);
          border-radius: 0.5rem; padding: 0.4rem 0.5rem; width: 100%; }
        input[type="checkbox"] { width: auto; }
        .chips { display: flex; flex-wrap: wrap; gap: 0.3rem; }
        .chips button { padding: 0.15rem 0.55rem; font-size: 0.85rem; }
        .hint { margin: 0; color: var(--cms-muted, #a5c9b2); font-size: 0.8rem; }
        .icon-row { display: flex; align-items: center; gap: 0.5rem; }
        .icon-picker { display: grid; gap: 0.5rem; padding: 0.6rem; border: 1px solid var(--cms-border, #43564a);
          border-radius: 0.75rem; }
        .icon-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(3.2rem, 1fr)); gap: 0.35rem;
          max-height: 14rem; overflow: auto; }
        .icon-grid button { padding: 0.3rem; display: grid; place-items: center; }
        .icon-grid .glyph { width: 1.8rem; height: 1.8rem; }
        .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: flex-end; }
        .danger { margin-right: auto; border-color: var(--cms-danger-border, #7f3b33); }
        .error { margin: 0; color: var(--cms-danger, #ffb4a8); min-height: 1.2em; }
        /* Einheitliche Auswahllisten: eigener Pfeil statt Systemdarstellung (Safari). */
        select { appearance: none; -webkit-appearance: none;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%238a9a8f' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E");
          background-repeat: no-repeat; background-position: right 0.5em center; background-size: 0.65em;
          padding-right: 1.6em; }
        ${unitInputCss}
        .tile .value { color: inherit; font-weight: 800; line-height: 1.25; }
        .tile .unit { color: inherit; opacity: .72; }
      </style>
      <article class="tile" data-tile>
        <header data-header hidden>
          <h3 data-title></h3>
        </header>
        <button type="button" class="gear solo" data-open-config title="Widget konfigurieren" aria-label="Wert-Anzeige konfigurieren">⚙</button>
        <div class="main">
          <div class="fit-row" data-fit-content>
            <span class="glyph icon" data-icon aria-hidden="true" hidden></span>
            <div class="value"><span data-value>–</span><span class="unit" data-unit></span></div>
          </div>
        </div>
        <div class="sparkline-slot" data-sparkline-slot hidden></div>
      </article>
      <dialog data-dialog aria-labelledby="value-dialog-title">
        <form method="dialog" data-form novalidate>
          <h3 id="value-dialog-title">Wert-Anzeige konfigurieren</h3>
          <details class="config-group" open><summary>Allgemein</summary>
            <div class="config-group-fields">
              <label>Titel (optional)<input name="title" maxlength="64" autocomplete="off"></label>
              ${titleVisibilityField}
            </div>
          </details>
          <details class="config-group" open><summary>Datenquelle</summary>
            <div class="config-group-fields">
              <label>FHEM-Device
                <span class="device-row">
                  <input name="device" maxlength="128" autocomplete="off" readonly required placeholder="Noch kein Device gewählt">
                  <button type="button" data-pick-device>Auswählen …</button>
                </span>
              </label>
              <span class="hint" data-device-alias></span>
              <label>Reading<select name="reading" required></select></label>
            </div>
          </details>
          <details class="config-group"><summary>Darstellung</summary>
            <div class="config-group-fields">
              <label>Einheit (optional, Vorschlag wählen oder frei eintragen)
                <input name="unit" autocomplete="off" maxlength="16">
              </label>
              <div data-unit-choices></div>
              <div>
                <span class="hint">Icon (optional)</span>
                <div class="icon-row">
                  <span class="glyph icon" data-icon-preview aria-hidden="true" hidden></span>
                  <span data-icon-name>kein Icon</span>
                  <button type="button" data-icon-toggle>Icon wählen …</button>
                  <button type="button" data-icon-clear>Entfernen</button>
                </div>
              </div>
              <div class="icon-picker" data-icon-picker hidden>
                <input type="search" data-icon-filter placeholder="Icons filtern (z. B. temp, light, door)" autocomplete="off">
                <div class="icon-grid" data-icon-grid role="listbox" aria-label="Icons"></div>
                <p class="hint" data-icon-hint></p>
              </div>
            </div>
          </details>
          <details class="config-group" data-history-settings><summary>Verlauf</summary>
            <div class="config-group-fields">
              <label><input type="checkbox" name="showSparkline">Verlauf anzeigen</label>
              <label>Zeitraum
                <select name="range">
                  <option value="24h">24 Stunden</option>
                  <option value="7d">7 Tage</option>
                  <option value="30d">30 Tage</option>
                  <option value="365d">365 Tage</option>
                </select>
              </label>
              <p class="hint">Benötigt ein in FHEM geloggtes Reading.</p>
            </div>
          </details>
          <p class="error" role="alert" data-dialog-error></p>
          <div class="actions">
            <button type="button" class="danger" data-delete>Widget löschen</button>
            <button type="button" data-cancel>Abbrechen</button>
            <button type="submit" data-save>Speichern</button>
          </div>
        </form>
      </dialog>
      <dialog data-picker aria-labelledby="value-picker-title" class="picker">
        <div class="picker-body">
          <h3 id="value-picker-title">Device auswählen</h3>
          <input type="search" data-picker-search placeholder="In allen Spalten suchen" autocomplete="off" aria-label="Devices durchsuchen">
          <div class="picker-list">
            <table>
              <thead>
                <tr>${PICKER_COLUMNS.map((column) => `<th>${column.label}</th>`).join('')}</tr>
                <tr class="filters">${PICKER_COLUMNS.map((column) => `<th><input type="search" data-picker-filter="${column.key}" placeholder="Filter" autocomplete="off" aria-label="${column.label} filtern"></th>`).join('')}</tr>
              </thead>
              <tbody data-picker-rows></tbody>
            </table>
          </div>
          <p class="hint" data-picker-info></p>
          <div class="actions"><button type="button" data-picker-cancel>Abbrechen</button></div>
        </div>
      </dialog>
    `;

    const $ = (selector) => this.shadowRoot.querySelector(selector);
    this.shadowRoot.querySelectorAll('[data-open-config]').forEach((button) => button.addEventListener('click', () => this.openConfig()));
    $('[data-cancel]').addEventListener('click', () => this.closeDialog(true));
    $('[data-delete]').addEventListener('click', () => this.onDelete());
    $('[data-dialog]').addEventListener('cancel', () => this.closeDialog(true));
    $('[data-icon-toggle]').addEventListener('click', () => this.toggleIconPicker());
    $('[data-icon-clear]').addEventListener('click', () => this.setIcon(''));
    $('[data-icon-filter]').addEventListener('input', () => this.renderIcons());
    const form = $('[data-form]');
    this.suggestionTracker = createManualFieldTracker(form);
    $('[data-unit-choices]').append(unitSuggestions(form.elements.unit));
    $('[data-pick-device]').addEventListener('click', () => this.openPicker());
    form.elements.device.addEventListener('click', () => this.openPicker());
    $('[data-picker-cancel]').addEventListener('click', () => this.closePicker());
    $('[data-picker-search]').addEventListener('input', () => this.renderPickerRows());
    for (const filter of this.shadowRoot.querySelectorAll('[data-picker-filter]')) {
      filter.addEventListener('input', () => this.renderPickerRows());
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.onSave();
    });
    this.stopContentFit = fitWidgetContent(this);
    this.render();
  }

  disconnectedCallback() {
    this.sourcePicker?.abort();
    this.stopContentFit?.();
    this.stopContentFit = null;
  }

  set config(value) {
    this.widgetConfig = value;
    this.render();
  }

  get config() {
    return this.widgetConfig;
  }

  set data(value) {
    this.snapshot = value;
    this.render();
  }

  set stale(since) {
    this.staleSince = since || null;
    const tile = this.shadowRoot.querySelector('[data-tile]');
    if (tile) {
      tile.toggleAttribute('data-stale', this.staleSince !== null);
    }
  }

  readingValue() {
    if (!this.widgetConfig || !Array.isArray(this.snapshot)) {
      return null;
    }
    for (const item of this.snapshot) {
      if (item.readings && Object.prototype.hasOwnProperty.call(item.readings, this.widgetConfig.reading)) {
        return item.readings[this.widgetConfig.reading];
      }
    }
    return null;
  }

  render() {
    const value = this.shadowRoot.querySelector('[data-value]');
    if (!value || !this.widgetConfig) {
      return;
    }
    const raw = this.readingValue();
    const pendingMode = this.widgetConfig.type === 'fhem-value' ? pendingModeReading(this.widgetConfig.reading, raw) : null;
    value.textContent = raw === null || raw === '' ? '–' : pendingMode?.text || formatDateDisplay(raw);
    if (pendingMode) value.setAttribute('aria-label', `${pendingMode.text}, Bestätigung ausstehend`);
    else value.removeAttribute('aria-label');
    this.shadowRoot.querySelector('[data-unit]').textContent =
      raw !== null && raw !== '' && this.widgetConfig.unit ? this.widgetConfig.unit : '';
    const tile = this.shadowRoot.querySelector('[data-tile]');
    tile.title = `${this.widgetConfig.device || ''}:${this.widgetConfig.reading || ''}`;
    const title = this.shadowRoot.querySelector('[data-title]');
    title.textContent = this.widgetConfig.title || this.widgetConfig.device || 'Wert';
    const titleShown = this.widgetConfig.showTitle !== false;
    this.shadowRoot.querySelector('[data-header]').hidden = !titleShown;
    tile.toggleAttribute('data-has-title', titleShown);
    const icon = this.shadowRoot.querySelector('[data-icon]');
    const url = this.widgetConfig.icon && this.services ? this.services.iconUrl(this.widgetConfig.icon)
      : automaticWidgetIcon(this.widgetConfig, raw,
        name => this.services?.iconUrl?.(name) || '');
    icon.hidden = !url;
    this.setIconSrc(icon, url);
    const sparklineSlot = tile.querySelector('[data-sparkline-slot]');
    const showSparkline = this.widgetConfig.type === 'fhem-value' ? this.widgetConfig.showSparkline !== false
      : this.widgetConfig.type === 'smart-card' && this.widgetConfig.variant === 'climate'
        && this.widgetConfig.showSparkline === true;
    sparklineSlot.hidden = !showSparkline;
    tile.toggleAttribute('data-has-sparkline', showSparkline);
    if (showSparkline) {
      let sparkline = sparklineSlot.querySelector('cms-sparkline');
      if (!sparkline) {
        sparkline = document.createElement('cms-sparkline');
        sparkline.services = this.services;
        sparkline.device = this.widgetConfig.device || '';
        sparkline.reading = this.widgetConfig.reading || '';
        sparkline.range = this.widgetConfig.range || '24h';
        sparklineSlot.append(sparkline);
      } else {
        sparkline.services = this.services;
        sparkline.device = this.widgetConfig.device || '';
        sparkline.reading = this.widgetConfig.reading || '';
        sparkline.range = this.widgetConfig.range || '24h';
      }
    } else {
      sparklineSlot.replaceChildren();
    }
  }

  // Das Icon dient als Maske und erbt die Farbe (--cms-icon-color) aus dem CSS; so sind auch schwarze Icons lesbar.
  setIconSrc(element, url, onMissing) {
    if (!url) {
      element.style.removeProperty('--icon-url');
      delete element.dataset.src;
      return;
    }
    if (element.dataset.src === url) {
      return;
    }
    element.dataset.src = url;
    element.style.setProperty('--icon-url', `url("${url}")`);
    if (onMissing) {
      const probe = new Image();
      probe.onerror = onMissing;
      probe.src = url;
    }
  }

  async openConfig(options = {}) {
    this.isNew = Boolean(options.isNew);
    const form = this.shadowRoot.querySelector('[data-form]');
    this.suggestionTracker.reset();
    form.elements.device.value = this.widgetConfig.device || '';
    form.elements.title.value = this.widgetConfig.title || '';
    form.elements.showTitle.checked = this.widgetConfig.showTitle !== false;
    this.showAlias();
    form.elements.unit.value = this.widgetConfig.unit || '';
    form.elements.showSparkline.checked = this.widgetConfig.type === 'fhem-value'
      ? this.widgetConfig.showSparkline !== false : this.widgetConfig.showSparkline === true;
    form.elements.range.value = this.widgetConfig.range || '24h';
    this.setIcon(this.widgetConfig.icon || '');
    this.shadowRoot.querySelector('[data-icon-picker]').hidden = true;
    this.shadowRoot.querySelector('[data-delete]').hidden = this.isNew;
    this.setDialogError('');
    showCmsModal(this.shadowRoot.querySelector('[data-dialog]'));
    this.devices = [];
    this.fillReadings(this.widgetConfig.reading || undefined);
    try {
      this.devices = await this.services.listAllDevices();
      this.showAlias();
      this.fillReadings(this.widgetConfig.reading || undefined);
    } catch (error) {
      this.setDialogError(`Geräteliste nicht verfügbar: ${error.message}`);
    }
  }

  fillReadings(wanted) {
    const form = this.shadowRoot.querySelector('[data-form]');
    const device = (this.devices || []).find((item) => item.name === form.elements.device.value.trim());
    const names = new Set(Object.keys(device?.readings || {}));
    const proposed = wanted === undefined
      ? this.widgetConfig?.variant === 'contact' ? contactReading(device?.readings)
        : this.widgetConfig?.variant === 'battery' ? batteryReading(device?.readings)
          : this.widgetConfig?.variant === 'device-status' ? deviceStatusReading(device?.readings)
          : this.widgetConfig?.variant === 'climate' ? climateReadings(device?.readings).temperature : suggestedReading(device?.readings, 'fhem-value')
      : wanted;
    if (proposed) {
      names.add(proposed);
    }
    const options = [new Option('Reading wählen …', ''), ...[...names].sort((a, b) => a.localeCompare(b)).map((name) => {
      const option = document.createElement('option');
      option.value = name;
      const value = device?.readings?.[name];
      option.textContent = value === undefined && device ? `${name} (nicht verfügbar)`
        : value === undefined ? name : `${name} (${value})`;
      return option;
    })];
    form.elements.reading.replaceChildren(...options);
    form.elements.reading.value = proposed && names.has(proposed) ? proposed : '';
  }

  async openPicker() {
    if (this.widgetConfig?.type === 'fhem-value') {
      this.sourcePicker?.abort();
      this.sourcePicker = new AbortController();
      const form = this.shadowRoot.querySelector('[data-form]');
      const source = await openPlaceholderPicker({services:this.services, signal:this.sourcePicker.signal, ownerDialog:form.closest('dialog'),
        widgetSource:true, initial:{device:form.elements.device.value, reading:form.elements.reading.value,
          unit:form.elements.unit.value}});
      if (!source || !this.isConnected || !this.shadowRoot.querySelector('[data-dialog]').open) return;
      if (!source.selectedDevice) {
        this.setDialogError('Das ausgewählte Device ist nicht verfügbar.');
        return;
      }
      if (!Object.hasOwn(source.selectedDevice.readings || {}, source.reading)
        && !(source.device === this.widgetConfig.device && source.reading === this.widgetConfig.reading)) {
        this.setDialogError('Das ausgewählte Reading ist für dieses Device nicht verfügbar.');
        return;
      }
      this.devices = [...(this.devices || []).filter(device => device.name !== source.device), source.selectedDevice];
      form.elements.device.value = source.device;
      this.showAlias(source.selectedDevice);
      this.fillReadings(source.reading);
      form.elements.unit.value = source.unit;
      this.setDialogError('');
      form.dispatchEvent(new Event('change', {bubbles:true}));
      return;
    }
    const $ = (selector) => this.shadowRoot.querySelector(selector);
    $('[data-picker-search]').value = '';
    for (const filter of this.shadowRoot.querySelectorAll('[data-picker-filter]')) {
      filter.value = '';
    }
    if (!$('[data-picker]').open) {
      showCmsModal($('[data-picker]'));
    }
    $('[data-picker-search]').focus();
    if (!this.devices || this.devices.length === 0) {
      $('[data-picker-info]').textContent = 'Geräteliste wird geladen …';
      try {
        this.devices = await this.services.listAllDevices();
      } catch (error) {
        $('[data-picker-info]').textContent = error.message || 'Geräteliste konnte nicht geladen werden';
        return;
      }
    }
    this.renderPickerRows();
  }

  renderPickerRows() {
    const $ = (selector) => this.shadowRoot.querySelector(selector);
    const split = (text) => text.toLowerCase().split(/\s+/).filter(Boolean);
    const terms = split($('[data-picker-search]').value);
    const filters = PICKER_COLUMNS.map((column) => ({
      key: column.key,
      terms: split($(`[data-picker-filter="${column.key}"]`).value)
    })).filter((filter) => filter.terms.length > 0);
    const text = (device, key) => String(device[key] ?? '');
    const matches = this.devices.filter((device) => {
      const haystack = PICKER_COLUMNS.map((column) => text(device, column.key)).join(' ').toLowerCase();
      return terms.every((term) => haystack.includes(term))
        && filters.every((filter) => filter.terms.every((term) => text(device, filter.key).toLowerCase().includes(term)));
    });
    const shown = matches.slice(0, PICKER_MAX_ROWS);
    $('[data-picker-rows]').replaceChildren(...shown.map((device) => {
      const row = document.createElement('tr');
      row.tabIndex = 0;
      for (const column of PICKER_COLUMNS) {
        const cell = document.createElement('td');
        cell.textContent = text(device, column.key);
        if (column.key === 'parent') {
          cell.className = 'dim';
        }
        row.append(cell);
      }
      const choose = () => this.pickDevice(device);
      row.addEventListener('click', choose);
      row.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          choose();
        }
      });
      return row;
    }));
    $('[data-picker-info]').textContent = matches.length === 0
      ? 'Keine passenden Devices gefunden'
      : matches.length > shown.length
        ? `${shown.length} von ${matches.length} Treffern angezeigt, Suche weiter einschränken`
        : `${matches.length} Devices`;
  }

  showAlias(device) {
    const form = this.shadowRoot.querySelector('[data-form]');
    const name = form.elements.device.value.trim();
    const found = device || (this.devices || []).find((item) => item.name === name);
    this.shadowRoot.querySelector('[data-device-alias]').textContent =
      found && found.alias && found.alias !== name ? `Alias: ${found.alias}` : '';
  }

  pickDevice(device) {
    const form = this.shadowRoot.querySelector('[data-form]');
    const reading = this.suggestionTracker.value(
      form.elements.reading,
      this.widgetConfig?.variant === 'contact' ? contactReading(device.readings)
        : this.widgetConfig?.variant === 'battery' ? batteryReading(device.readings)
          : this.widgetConfig?.variant === 'device-status' ? deviceStatusReading(device.readings)
          : this.widgetConfig?.variant === 'climate' ? climateReadings(device.readings).temperature : suggestedReading(device.readings, 'fhem-value')
    );
    form.elements.device.value = device.name;
    this.showAlias(device);
    this.closePicker();
    this.setDialogError('');
    this.fillReadings(reading);
  }

  closePicker() {
    const picker = this.shadowRoot.querySelector('[data-picker]');
    if (picker.open) {
      picker.close();
    }
  }

  setIcon(name) {
    this.icon = name;
    const preview = this.shadowRoot.querySelector('[data-icon-preview]');
    const url = name && this.services ? this.services.iconUrl(name) : '';
    preview.hidden = !url;
    this.setIconSrc(preview, url);
    this.shadowRoot.querySelector('[data-icon-name]').textContent = name || 'kein Icon';
  }

  async toggleIconPicker() {
    const picker = this.shadowRoot.querySelector('[data-icon-picker]');
    picker.hidden = !picker.hidden;
    if (picker.hidden) {
      return;
    }
    if (!this.icons) {
      try {
        this.icons = await this.services.listIcons();
      } catch (error) {
        this.setDialogError(`Icons nicht verfügbar: ${error.message}`);
        this.icons = [];
      }
    }
    this.renderIcons();
    this.shadowRoot.querySelector('[data-icon-filter]').focus();
  }

  renderIcons() {
    const filter = this.shadowRoot.querySelector('[data-icon-filter]').value.trim().toLowerCase();
    const matches = (this.icons || []).filter((name) => name.toLowerCase().includes(filter));
    const grid = this.shadowRoot.querySelector('[data-icon-grid]');
    grid.replaceChildren(...matches.slice(0, ICON_PAGE).map((name) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.title = name;
      button.setAttribute('aria-label', name);
      const image = document.createElement('span');
      image.className = 'glyph';
      image.setAttribute('aria-hidden', 'true');
      this.setIconSrc(image, this.services.iconUrl(name), () => button.remove());
      button.append(image);
      button.addEventListener('click', () => {
        this.setIcon(name);
        this.shadowRoot.querySelector('[data-icon-picker]').hidden = true;
      });
      return button;
    }));
    this.shadowRoot.querySelector('[data-icon-hint]').textContent = (this.icons || []).length === 0
      ? 'Keine Icons gefunden.'
      : `${matches.length} Treffer${matches.length > ICON_PAGE ? `, die ersten ${ICON_PAGE} werden angezeigt – Filter verfeinern` : ''}`;
  }

  setDialogError(message) {
    this.shadowRoot.querySelector('[data-dialog-error]').textContent = message;
  }

  collectWidget() {
    const form = this.shadowRoot.querySelector('[data-form]');
    const device = form.elements.device.value.trim();
    const reading = form.elements.reading.value.trim();
    const unit = form.elements.unit.value.trim();
    if (!NAME_PATTERN.test(device)) {
      throw new Error('Bitte ein gültiges Device angeben');
    }
    if (!NAME_PATTERN.test(reading)) {
      throw new Error('Bitte ein gültiges Reading angeben');
    }
    if (unit.length > 16 || /[\u0000-\u001f\u007f]/.test(unit)) {
      throw new Error('Die Einheit ist ungültig (max. 16 Zeichen, keine Steuerzeichen)');
    }
    const widget = { id: this.widgetConfig.id, type: 'fhem-value', device, reading, grid: { ...this.widgetConfig.grid } };
    const title = form.elements.title.value.trim();
    if (title) {
      widget.title = title;
    }
    if (!form.elements.showTitle.checked) {
      widget.showTitle = false;
    }
    if (unit) {
      widget.unit = unit;
    }
    if (this.icon) {
      widget.icon = this.icon;
    }
    widget.showSparkline = form.elements.showSparkline.checked;
    widget.range = form.elements.range.value;
    return widget;
  }

  async onSave() {
    const save = this.shadowRoot.querySelector('[data-save]');
    try {
      const widget = this.collectWidget();
      save.disabled = true;
      await this.services.saveWidget(widget);
      this.isNew = false;
      this.closeDialog(false);
    } catch (error) {
      this.setDialogError(error.message || 'Speichern fehlgeschlagen');
    } finally {
      save.disabled = false;
    }
  }

  async onDelete() {
    if (!window.confirm('Diese Wert-Anzeige wirklich löschen?')) {
      return;
    }
    try {
      await this.services.deleteWidget(this.widgetConfig.id);
      this.closeDialog(false);
    } catch (error) {
      this.setDialogError(error.message || 'Löschen fehlgeschlagen');
    }
  }

  closeDialog(cancelled) {
    const dialog = this.shadowRoot.querySelector('[data-dialog]');
    if (dialog.open) {
      dialog.close();
    }
    if (cancelled && this.isNew) {
      this.dispatchEvent(new CustomEvent('cms-widget-cancel', { bubbles: true, composed: true }));
    }
  }
}

if (!customElements.get('cms-value')) {
  customElements.define('cms-value', FHEMCMSValue);
}

class FHEMCMSSensorCard extends FHEMCMSValue {
  disconnectedCallback() {
    this.disposeSensorPreview();
    super.disconnectedCallback();
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.shadowRoot.querySelector('[data-sensor-style]')) return;
    const style = document.createElement('style');
    style.dataset.sensorStyle = '';
    style.textContent = `
      .tile { padding: .5rem; gap: .25rem; }
      header { position: static; padding: 0 2.5rem 0 0; font-size: 1rem; }
      h3 { font-weight: 600; color: var(--cms-text, #edf4ef); }
      .tile header h3[data-title] { font-size: clamp(.75rem, 5cqi, 2rem); line-height: 1.2; }
      .tile .main { justify-content: safe center; min-height: var(--cms-widget-main-height, 0px);
        flex: 1 1 var(--cms-widget-main-basis, 0px); }
      .fit-row { gap: .35em; }
      .sensor-badge { display: inline-flex; align-items: center; justify-content: center;
        width: calc(1.12 * var(--cms-card-status-icon-size)); height: calc(1.12 * var(--cms-card-status-icon-size));
        border-radius: 50%; background: var(--cms-surface-raised, #2a3b32); }
      .sensor-badge[hidden] { display: none; }
      .tile .icon { width: var(--cms-card-status-icon-size); height: var(--cms-card-status-icon-size); }
      .value:has([data-value][hidden]) { display: none; }
      [data-sensor-source], [data-sensor-stale] { font-size: .75rem; color: var(--cms-muted, #a5c9b2);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: none; text-align: center; }
      [data-sensor-source][hidden] { display: none; }
      [data-sensor-stale] { color: var(--cms-warning, #e6ad48); }
      .gear { min-width: 48px; min-height: 48px; }
      dialog[data-dialog] { scroll-padding-bottom: calc(110px + 5rem); }
      dialog[data-dialog] > form { padding-bottom: .5rem; }
      .sensor-preview { position: sticky; bottom: 0; z-index: 3; display: grid; justify-items: start; gap: .2rem;
        min-width: 0; padding: .35rem 0 .5rem; background: var(--cms-bg, #17211d); }
      .sensor-preview-stage { width: min(100%, 220px); overflow: hidden; }
      .sensor-preview-stage cms-sensor-card { display: block; transform-origin: top left; }
      [data-contact-mapping] { display: grid; gap: .5rem; }
      [data-contact-mapping][hidden] { display: none; }
      [data-climate-humidity] { font-size: clamp(.75rem, 3cqi, 1rem); line-height: 1.2; flex: none; text-align: center;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      [data-climate-humidity][hidden] { display: none; }
      [data-history-settings][hidden] { display: none; }
      label[hidden] { display: none; }
      [data-status-option] { display: flex; align-items: center; gap: .5rem; }
      [data-status-option] input { width: auto; }
    `;
    this.shadowRoot.append(style);
    const tile = this.shadowRoot.querySelector('[data-tile]');
    const icon = this.shadowRoot.querySelector('[data-icon]');
    const badge = document.createElement('span');
    badge.className = 'sensor-badge';
    badge.dataset.sensorBadge = '';
    icon.before(badge);
    badge.append(icon);
    const source = document.createElement('div');
    source.dataset.sensorSource = '';
    const stale = document.createElement('div');
    stale.dataset.sensorStale = '';
    stale.textContent = 'Daten möglicherweise veraltet';
    const humidity = document.createElement('div');
    humidity.dataset.climateHumidity = '';
    tile.append(humidity, source, stale, tile.querySelector('[data-sparkline-slot]'));
    const label = document.createElement('label');
    label.textContent = 'Untertitel (optional)';
    const subtitle = document.createElement('input');
    subtitle.name = 'subtitle';
    subtitle.maxLength = 64;
    subtitle.autocomplete = 'off';
    label.append(subtitle);
    this.shadowRoot.querySelector('[name="showTitle"]').closest('label').after(label);
    const form = this.shadowRoot.querySelector('[data-form]');
    const contact = this.widgetConfig?.variant === 'contact';
    const statusOption = document.createElement('label');
    statusOption.dataset.statusOption = '';
    statusOption.hidden = !['contact', 'battery', 'device-status'].includes(this.widgetConfig?.variant);
    const statusCheckbox = document.createElement('input');
    statusCheckbox.type = 'checkbox';
    statusCheckbox.name = 'showStatusText';
    statusOption.append(statusCheckbox, ' Statustext anzeigen');
    form.elements.showTitle.closest('label').after(statusOption);
    const mapping = document.createElement('div');
    mapping.dataset.contactMapping = '';
    mapping.hidden = !contact;
    for (const [name, text] of [['openValue', 'Readingwert für offen (optional)'],
      ['closedValue', 'Readingwert für geschlossen (optional)']]) {
      const field = document.createElement('label');
      field.textContent = text;
      const input = document.createElement('input');
      input.name = name;
      input.maxLength = 64;
      input.autocomplete = 'off';
      field.append(input);
      mapping.append(field);
    }
    const mappingHint = document.createElement('p');
    mappingHint.className = 'hint';
    mappingHint.textContent = 'Leer lassen für automatische Erkennung. Unbekannte Werte werden nicht als geschlossen angezeigt.';
    mapping.append(mappingHint);
    form.elements.reading.closest('label').after(mapping);
    const climate = this.widgetConfig?.variant === 'climate';
    this.shadowRoot.querySelector('[data-history-settings]').hidden = !climate;
    if (climate) {
      form.elements.showSparkline.parentElement.lastChild.textContent = 'Temperaturverlauf anzeigen';
    }
    const humidityField = document.createElement('label');
    humidityField.dataset.climateField = '';
    humidityField.hidden = !climate;
    humidityField.textContent = 'Reading für Luftfeuchtigkeit (optional)';
    const humiditySelect = document.createElement('select');
    humiditySelect.name = 'humidityReading';
    humidityField.append(humiditySelect);
    mapping.after(humidityField);
    if (climate) form.elements.reading.closest('label').firstChild.textContent = 'Reading für Temperatur (°C)';
    if (this.widgetConfig?.variant !== 'sensor') {
      form.elements.unit.closest('label').hidden = true;
      this.shadowRoot.querySelector('[data-unit-choices]').hidden = true;
    }
    const preview = document.createElement('section');
    preview.className = 'sensor-preview';
    preview.dataset.sensorPreview = '';
    preview.setAttribute('aria-label', 'Widget-Vorschau');
    const heading = document.createElement('strong');
    heading.textContent = 'Vorschau';
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = 'Werte aus der geladenen Geräteliste, falls keine Live-Daten vorliegen.';
    const stage = document.createElement('div');
    stage.className = 'sensor-preview-stage';
    stage.dataset.sensorPreviewStage = '';
    preview.append(heading, hint, stage);
    form.after(preview);
    form.addEventListener('input', () => this.updateSensorPreview());
    form.addEventListener('change', () => this.updateSensorPreview());
    const cardName = contact ? 'Fenster-/Türkontakt-Karte'
      : this.widgetConfig?.variant === 'battery' ? 'Batterie-Karte'
        : this.widgetConfig?.variant === 'device-status' ? 'Gerätestatus-Karte'
        : climate ? 'Raumklima-Karte' : 'Sensor-Karte';
    this.shadowRoot.querySelector('#value-dialog-title').textContent = `${cardName} konfigurieren`;
    this.shadowRoot.querySelector('[data-open-config]').setAttribute('aria-label', `${cardName} konfigurieren`);
    this.render();
    this.stale = this.staleSince;
  }

  render() {
    super.render();
    const source = this.shadowRoot.querySelector('[data-sensor-source]');
    if (source && this.widgetConfig) {
      source.textContent = this.widgetConfig.subtitle || '';
      source.hidden = !source.textContent;
      this.shadowRoot.querySelector('[data-sensor-badge]').hidden = this.shadowRoot.querySelector('[data-icon]').hidden;
      const contact = this.widgetConfig.variant === 'contact';
      const climate = this.widgetConfig.variant === 'climate';
      const humidity = this.shadowRoot.querySelector('[data-climate-humidity]');
      humidity.hidden = !climate || !this.widgetConfig.humidityReading;
      if (contact) {
        const status = contactStatus(this.readingValue(), this.widgetConfig.openValue, this.widgetConfig.closedValue);
        this.shadowRoot.querySelector('[data-value]').textContent = {open:'Offen', closed:'Geschlossen', unknown:'Unbekannt'}[status];
        this.shadowRoot.querySelector('[data-unit]').textContent = '';
        this.shadowRoot.querySelector('[data-tile]').dataset.contactStatus = status;
      } else if (this.widgetConfig.variant === 'battery') {
        this.shadowRoot.querySelector('[data-value]').textContent = batteryStatus(this.readingValue(), this.widgetConfig.reading);
        this.shadowRoot.querySelector('[data-unit]').textContent = '';
      } else if (this.widgetConfig.variant === 'device-status') {
        this.shadowRoot.querySelector('[data-value]').textContent = deviceStatus(this.readingValue());
        this.shadowRoot.querySelector('[data-unit]').textContent = '';
      } else if (climate) {
        const temperature = climateValue(this.readingValue(), 'temperature');
        this.shadowRoot.querySelector('[data-value]').textContent = temperature;
        this.shadowRoot.querySelector('[data-unit]').textContent = temperature === '–' ? '' : '°C';
        const entry = Array.isArray(this.snapshot)
          ? this.snapshot.find(item => Object.hasOwn(item.readings || {}, this.widgetConfig.humidityReading)) : null;
        const value = climateValue(entry?.readings?.[this.widgetConfig.humidityReading], 'humidity');
        humidity.textContent = `Luftfeuchtigkeit: ${value}${value === '–' ? '' : ' %'}`;
      }
      const value = this.shadowRoot.querySelector('[data-value]');
      const text = value.textContent;
      const hide = this.widgetConfig.showStatusText === false
        && ['contact', 'battery', 'device-status'].includes(this.widgetConfig.variant)
        && text !== 'Unbekannt' && !/^\d/.test(text);
      if (this.widgetConfig.variant === 'battery' && this.widgetConfig.showStatusText === false) {
        value.textContent = text.replace(/ · Batterie niedrig$/, '');
      }
      value.hidden = hide;
      this.shadowRoot.querySelector('[data-tile]').setAttribute('aria-label',
        [this.widgetConfig.title || this.widgetConfig.device, text, this.staleSince ? 'Daten möglicherweise veraltet' : ''].filter(Boolean).join(': '));
    }
  }

  set stale(since) {
    super.stale = since;
    const indicator = this.shadowRoot.querySelector('[data-sensor-stale]');
    if (indicator) indicator.hidden = !this.staleSince;
    this.render();
    this.updateSensorPreview();
  }

  set data(value) {
    super.data = value;
    this.updateSensorPreview();
  }

  fillReadings(wanted) {
    super.fillReadings(wanted);
    const select = this.shadowRoot.querySelector('[name="humidityReading"]');
    if (select && this.widgetConfig?.variant === 'climate') {
      const form = this.shadowRoot.querySelector('[data-form]');
      const name = form.elements.device.value.trim();
      const device = (this.devices || []).find(item => item.name === name);
      const previous = this.climateDevice === name ? select.value
        : name === this.widgetConfig.device ? this.widgetConfig.humidityReading || '' : climateReadings(device?.readings).humidity || '';
      this.climateDevice = name;
      const names = new Set(Object.keys(device?.readings || {}));
      if (previous) names.add(previous);
      select.replaceChildren(new Option('Keine Luftfeuchtigkeit', ''), ...[...names]
        .sort((a,b) => a.localeCompare(b)).map(reading => new Option(reading, reading)));
      select.value = previous;
    }
    this.updateSensorPreview();
  }

  setIcon(name) {
    super.setIcon(name);
    this.updateSensorPreview();
  }

  async openConfig(options = {}) {
    this.climateDevice = null;
    this.shadowRoot.querySelector('[name="showStatusText"]').checked = this.widgetConfig.showStatusText !== false;
    this.shadowRoot.querySelector('[name="subtitle"]').value = this.widgetConfig.subtitle || '';
    this.shadowRoot.querySelector('[name="openValue"]').value = this.widgetConfig.openValue || '';
    this.shadowRoot.querySelector('[name="closedValue"]').value = this.widgetConfig.closedValue || '';
    const opening = super.openConfig(options);
    const container = this.shadowRoot.querySelector('[data-sensor-preview-stage]');
    container.querySelector('[data-sensor-preview-card]')?.remove();
    this.disposeSensorPreview();
    const preview = document.createElement('cms-sensor-card');
    preview.dataset.sensorPreviewCard = '';
    preview.setAttribute('view-only', '');
    preview.inert = true;
    preview.services = { iconUrl: name => this.services.iconUrl(name),
      ...(this.services.history ? {history: (...args) => this.services.history(...args)} : {}) };
    const presentation = this.services.sensorPreviewPresentation;
    const width = presentation?.width || 400;
    const height = presentation?.height || 220;
    preview.style.width = `${width}px`;
    preview.style.height = `${height}px`;
    for (const [name, value] of Object.entries(presentation?.variables || {})) {
      preview.style.setProperty(name, value);
    }
    container.append(preview);
    let lastWidth = -1;
    this.previewResize = new ResizeObserver(entries => {
      const availableWidth = entries[0].contentRect.width;
      if (availableWidth === lastWidth) return;
      lastWidth = availableWidth;
      cancelAnimationFrame(this.previewFrame);
      this.previewFrame = requestAnimationFrame(() => {
        const scale = Math.min(1, availableWidth / width, 110 / height);
        container.style.height = `${height * scale}px`;
        preview.style.transform = `scale(${scale})`;
      });
    });
    this.previewResize.observe(container);
    if (presentation?.source?.shadowRoot) {
      this.previewSourceObserver = new MutationObserver(() => this.updateSensorPreview());
      this.previewSourceObserver.observe(presentation.source.shadowRoot.querySelector('[data-tile]'), {
        subtree: true, childList: true, characterData: true,
        attributes: true, attributeFilter: ['data-stale', 'hidden'],
      });
    }
    this.updateSensorPreview();
    await opening;
    this.updateSensorPreview();
  }

  updateSensorPreview() {
    const preview = this.shadowRoot.querySelector('[data-sensor-preview-card]');
    if (!preview) return;
    const form = this.shadowRoot.querySelector('[data-form]');
    const device = form.elements.device.value.trim();
    const reading = form.elements.reading.value;
    preview.config = { type: 'smart-card', variant: this.widgetConfig.variant, device, reading,
      title: form.elements.title.value.trim(), subtitle: form.elements.subtitle.value.trim(),
      unit: form.elements.unit.value.trim(), showTitle: form.elements.showTitle.checked, icon: this.icon,
      openValue: form.elements.openValue.value.trim(), closedValue: form.elements.closedValue.value.trim(),
      humidityReading: form.elements.humidityReading.value, showStatusText: form.elements.showStatusText.checked,
      showSparkline: this.widgetConfig.variant === 'climate' && form.elements.showSparkline.checked,
      range: form.elements.range.value };
    const source = this.services.sensorPreviewPresentation?.source;
    const snapshot = Array.isArray(this.snapshot) ? this.snapshot : source?.snapshot;
    const live = device === this.widgetConfig.device && Array.isArray(snapshot);
    preview.data = live ? snapshot : (this.devices || []).filter(item => item.name === device);
    preview.stale = live ? (Array.isArray(this.snapshot) ? this.staleSince : source.staleSince) : null;
  }

  disposeSensorPreview() {
    this.previewResize?.disconnect();
    this.previewResize = null;
    this.previewSourceObserver?.disconnect();
    this.previewSourceObserver = null;
    cancelAnimationFrame(this.previewFrame);
    this.previewFrame = 0;
  }

  closeDialog(cancelled) {
    this.disposeSensorPreview();
    this.shadowRoot.querySelector('[data-sensor-preview-card]')?.remove();
    super.closeDialog(cancelled);
  }

  collectWidget() {
    const widget = super.collectWidget();
    if (this.widgetConfig.variant !== 'climate') {
      delete widget.showSparkline;
      delete widget.range;
    }
    const subtitle = this.shadowRoot.querySelector('[name="subtitle"]').value.trim();
    if (subtitle.length > 64 || /[\u0000-\u001f\u007f]/.test(subtitle)) {
      throw new Error('Der Untertitel ist ungültig (max. 64 Zeichen, keine Steuerzeichen)');
    }
    widget.type = 'smart-card';
    widget.variant = this.widgetConfig.variant;
    if (['contact', 'battery', 'device-status'].includes(widget.variant)
      && !this.shadowRoot.querySelector('[name="showStatusText"]').checked) widget.showStatusText = false;
    if (widget.variant !== 'sensor') delete widget.unit;
    if (widget.variant === 'climate') {
      delete widget.unit;
      const humidity = this.shadowRoot.querySelector('[name="humidityReading"]').value;
      if (humidity) {
        if (!NAME_PATTERN.test(humidity) || humidity === widget.reading) {
          throw new Error('Bitte ein anderes gültiges Luftfeuchtigkeits-Reading wählen');
        }
        widget.humidityReading = humidity;
      }
    }
    if (widget.variant === 'contact') {
      delete widget.unit;
      for (const name of ['openValue', 'closedValue']) {
        const value = this.shadowRoot.querySelector(`[name="${name}"]`).value.trim();
        if (value.length > 64 || /[\u0000-\u001f\u007f]/.test(value)) {
          throw new Error('Die Kontaktzuordnung ist ungültig (max. 64 Zeichen, keine Steuerzeichen)');
        }
        if (value) widget[name] = value;
      }
      if (widget.openValue && widget.closedValue
        && widget.openValue.toLocaleLowerCase('de') === widget.closedValue.toLocaleLowerCase('de')) {
        throw new Error('Die Werte für offen und geschlossen müssen verschieden sein');
      }
    }
    if (subtitle) widget.subtitle = subtitle;
    return widget;
  }
}

if (!customElements.get('cms-sensor-card')) {
  customElements.define('cms-sensor-card', FHEMCMSSensorCard);
}
