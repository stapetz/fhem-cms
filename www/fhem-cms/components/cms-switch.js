import { showCmsModal } from '../js/modal-dialog.js';
import { openPlaceholderPicker } from '../js/placeholder-picker.js';
import { formatDateDisplay } from '../js/date-display.js';
import { pendingModeReading } from '../js/thermostat-mode.js';
import { openIconPicker } from '../js/icon-picker.js';
import { fittedContentCss, fitWidgetContent } from '../js/widget-content-fit.js';
import { actionIconUrl, actionPresentationFields, collectActionPresentation } from '../js/action-presentation.js';
import { automaticWidgetIcon } from '../js/automatic-widget-icon.js';
import { dialogGroupStyles, titleVisibilityField } from '../js/dialog-groups.js';
import { createManualFieldTracker, suggestedReading } from '../js/device-suggestions.js';
import { widgetInteractionCss } from '../js/widget-design.js';

const NAME_PATTERN = /^[A-Za-z0-9_.-]+$/;
const PENDING_MS = 4000;

// Befehle ohne Parameter aus PossibleSets, z. B. "on:noArg off toggle:noArg dim:slider,0,10,100" -> on, off, toggle.
export const switchCommands = (sets) => String(sets || '').split(/\s+/).filter(Boolean)
  .map((token) => token.split(':'))
  .filter(([name, argument]) => NAME_PATTERN.test(name) && (argument === undefined || argument === 'noArg'))
  .map(([name]) => name);

export function switchIconPair(name, icons) {
  const available = new Set(icons);
  const match = /^(.*?)([_-])(on|off)(\.[A-Za-z0-9]+)?$/i.exec(name);
  if (match) {
    const [, base, separator, , extension = ''] = match;
    const on = `${base}${separator}on${extension}`;
    const off = `${base}${separator}off${extension}`;
    if (available.has(on) && available.has(off)) return {on, off};
  } else {
    const extension = /(\.[A-Za-z0-9]+)$/.exec(name)?.[1] || '';
    const base = extension ? name.slice(0, -extension.length) : name;
    const pairs = [];
    for (const separator of ['_', '-']) {
      const on = `${base}${separator}on${extension}`, off = `${base}${separator}off${extension}`;
      if (available.has(on) && available.has(off)) pairs.push({on, off});
    }
    if (pairs.length === 1) return pairs[0];
  }
  return {on:name, off:''};
}

class FHEMCMSSwitch extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.widgetConfig = null;
    this.services = null;
    this.snapshot = null;
    this.staleSince = null;
    this.isNew = false;
    this.devices = [];
    this.pendingState = null;
    this.pendingTimer = null;
    this.errorTimer = null;
    this.iconOn = '';
    this.iconOff = '';
  }

  connectedCallback() {
    if (this.shadowRoot.childElementCount > 0) {
      this.stopContentFit = fitWidgetContent(this);
      return;
    }
    this.shadowRoot.innerHTML = `
      <style>
        [data-title] { text-align: var(--cms-widget-title-align, left); width: 100%; min-width: 0; flex: 1; }
        :host { display: block; min-width: 0; min-height: 0; --cms-icon-color: var(--cms-accent, #8fd0a8); }
        * { box-sizing: border-box; }
        .tile { position: relative; height: 100%; overflow: hidden; container-type: size; border: 1px solid var(--cms-frame, #7f8c84); border-radius: 1.4rem;
          background: var(--cms-surface, #202e27); display: flex; flex-direction: column; }
        .tile[data-stale] { opacity: 0.65; border-style: dashed; }
        header { position: absolute; top: 0; left: 0; right: 1.6rem; z-index: 1; padding: 0.4em 0 0 1.1em;
          font-size: max(5px, min(13cqh, 5cqw)); }
        header[hidden] { display: none; }
        h3 { margin: 0; font-size: 1.1em; font-weight: 400; color: var(--cms-muted, #a5c9b2); font-family: inherit;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .gear { position: absolute; top: 0.2rem; right: 0.3rem; z-index: 2; font-size: 0.75rem; padding: 0 0.35em; line-height: 1.4; }
        button { font: inherit; color: inherit; cursor: pointer; border: 1px solid var(--cms-border, #43564a);
          border-radius: 0.5rem; background: var(--cms-surface-raised, #2a3b32); padding: 0.35rem 0.7rem; }
        button:hover { background: var(--cms-surface-hover, #34493e); }
        button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--cms-accent, #8fd0a8); outline-offset: 2px; }
        ${fittedContentCss}
        .tile:has([data-switch-source]:not([hidden])) { padding: .5rem; gap: .25rem; }
        .tile:has([data-switch-source]:not([hidden])) header h3[data-title] {
          font-size: clamp(.75rem, 5cqi, 2rem); line-height: 1.2;
        }
        .tile:has([data-switch-source]:not([hidden])) .main { min-height: var(--cms-widget-main-height, 0px);
          flex: 1 1 var(--cms-widget-main-basis, 0px); }
        .toggle { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 0.14em; padding: 0.15em; flex: none; border-radius: 0.3em;
          background: rgba(128,128,128,.08); border: 1px solid rgba(128,128,128,.18); position: relative; cursor: pointer; }
        .toggle:has(.label[hidden]) { padding: 0; line-height: 1; }
        .toggle[data-unknown] { border-style: dashed; }
        .state-mark { display: inline-block; flex: none; text-align: center; font-size: 0.75em; font-weight: 700; line-height: 1; }
        .state-mark[hidden], .state[hidden] { display: none; }
        .label { white-space: nowrap; line-height: 1.1; }
        .label[hidden] { display: none; }
        .state { color: inherit; font-size: 0.75em; line-height: 1.1; white-space: nowrap; }
        .toggle:not([data-unknown]) :is(.state-mark, .state):not([hidden]) {
          display: var(--cms-switch-known-state-display, inline-block);
        }
        .toggle:focus-visible { outline: 2px solid var(--cms-accent, #8fd0a8); outline-offset: 3px; }
        .toggle:disabled { cursor: default; }
        .glyph { display: inline-block; flex: none; width: 1.1em; height: 1.1em; background-color: var(--cms-icon-color);
          -webkit-mask: var(--icon-url) center / contain no-repeat; mask: var(--icon-url) center / contain no-repeat; }
        .toggle:has(.label:not([hidden])) .glyph {
          width: var(--cms-card-status-icon-size); height: var(--cms-card-status-icon-size);
        }
        .toggle[data-custom-icon][aria-checked="true"] .glyph { background-color: #ffb13b; }
        .toggle[data-custom-icon][aria-checked="false"] .glyph { background-color: var(--cms-accent, #8fd0a8); }
        .glyph[hidden] { display: none; }
        .msg { position: absolute; left: 0; right: 0; bottom: 0.3em; margin: 0; text-align: center; color: var(--cms-danger, #ffb4a8);
          font-size: max(5px, min(9cqh, 3.5cqw)); }
        [data-switch-source] { font-size: .75rem; color: var(--cms-muted, #a5c9b2);
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: none; text-align: center; }
        :host([view-only]) [data-open-config] { display: none; }
        :host(:not([view-only])) .toggle { pointer-events: none; }
        @container (max-width: 6rem) { .gear { display: none; } }
        dialog { border: 1px solid var(--cms-border, #43564a); border-radius: 1rem; background: var(--cms-surface, #202e27); color: var(--cms-text, #edf4ef);
          padding: 1.25rem; width: min(94vw, 34rem); max-height: 94vh; overflow: auto; }
        dialog::backdrop { background: var(--cms-backdrop, rgb(0 0 0 / 0.6)); }
        form { display: grid; gap: 0.75rem; }
        ${dialogGroupStyles}
        label { display: grid; gap: 0.25rem; font-size: 0.9rem; }
        input, select { font: inherit; color: inherit; background: var(--cms-bg, #17211d); border: 1px solid var(--cms-border, #43564a);
          border-radius: 0.5rem; padding: 0.4rem 0.5rem; width: 100%; }
        .device-row { display: grid; grid-template-columns: 1fr auto; gap: 0.5rem; }
        .icon-row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
        .icon-row .glyph { width: 2rem; height: 2rem; }
        .hint { margin: 0; color: var(--cms-muted, #a5c9b2); font-size: 0.8rem; }
        .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: flex-end; }
        .danger { margin-right: auto; border-color: var(--cms-danger-border, #7f3b33); }
        .error { margin: 0; color: var(--cms-danger, #ffb4a8); min-height: 1.2em; }
        /* Einheitliche Auswahllisten: eigener Pfeil statt Systemdarstellung (Safari). */
        select { appearance: none; -webkit-appearance: none;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%238a9a8f' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E");
          background-repeat: no-repeat; background-position: right 0.5em center; background-size: 0.65em;
          padding-right: 1.6em; }
        ${widgetInteractionCss}
      </style>
      <article class="tile" data-tile>
        <header data-header hidden><h3 data-title></h3></header>
        <button type="button" class="gear" data-open-config title="Widget konfigurieren" aria-label="Schalter konfigurieren">⚙</button>
        <div class="main">
          <button type="button" class="toggle" data-toggle data-fit-content aria-label="Schalter">
            <span class="state-mark" data-state-mark aria-hidden="true">?</span>
            <span class="glyph" data-icon aria-hidden="true" hidden></span>
            <span class="label" data-label></span>
            <span class="state" data-state></span>
          </button>
        </div>
        <div data-switch-source hidden></div>
        <p class="msg" role="alert" data-msg></p>
      </article>
      <dialog data-dialog aria-labelledby="switch-dialog-title">
        <form method="dialog" data-form novalidate>
          <h3 id="switch-dialog-title">Schalter konfigurieren</h3>
          <details class="config-group" open><summary>Allgemein</summary>
            <div class="config-group-fields">
              <label>Titel (optional)<input name="title" maxlength="64" autocomplete="off"></label>
              ${titleVisibilityField}
              <label>Untertitel (optional)<input name="subtitle" maxlength="64" autocomplete="off"></label>
            </div>
          </details>
          <details class="config-group" open><summary>Datenquelle und Schaltverhalten</summary>
            <div class="config-group-fields">
              <label>FHEM-Device
                <span class="device-row">
                  <input name="device" maxlength="128" autocomplete="off" readonly required placeholder="Noch kein Device gewählt">
                  <button type="button" data-pick-device>Auswählen …</button>
                </span>
              </label>
              <span class="hint" data-device-alias></span>
              <label>Reading für den Zustand<select name="reading" required></select></label>
              <label>Befehl für „An“ (set &lt;Device&gt; …)<select name="on" required></select></label>
              <label>Befehl für „Aus“<select name="off" required></select></label>
              <p class="hint">Der Schalter gilt als „an“, wenn das Reading den Wert des An-Befehls hat, und als „aus“, wenn es den Wert des Aus-Befehls hat.</p>
            </div>
          </details>
          <details class="config-group"><summary>Beschriftung und Darstellung</summary>
            <div class="config-group-fields">
              <label>Beschriftung (leer = An/Aus/Zustand unbekannt)<input name="label" maxlength="32" autocomplete="off"></label>
              ${actionPresentationFields}
              <div>
                <span class="hint">Icon auswählen (ein passendes An-/Aus-Paar wird automatisch erkannt)</span>
                <div class="icon-row">
                  <span class="glyph" data-icon-preview="on" aria-hidden="true" hidden></span>
                  <span data-icon-name="on">kein Icon</span>
                  <button type="button" data-icon-choose="on">Icon wählen …</button>
                </div>
              </div>
              <div>
                <span class="hint">Automatisches Icon bei „Aus“</span>
                <div class="icon-row">
                  <span class="glyph" data-icon-preview="off" aria-hidden="true" hidden></span>
                  <span data-icon-name="off">kein Icon</span>
                </div>
              </div>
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
    `;

    const $ = (selector) => this.shadowRoot.querySelector(selector);
    const form = $('[data-form]');
    this.suggestionTracker = createManualFieldTracker(form);
    this.shadowRoot.querySelectorAll('[data-open-config]').forEach((button) => button.addEventListener('click', () => this.openConfig()));
    $('[data-toggle]').addEventListener('click', () => this.toggle());
    $('[data-cancel]').addEventListener('click', () => this.closeDialog(true));
    $('[data-delete]').addEventListener('click', () => this.onDelete());
    $('[data-dialog]').addEventListener('cancel', () => this.closeDialog(true));
    $('[data-pick-device]').addEventListener('click', () => this.pickDevice());
    form.elements.device.addEventListener('click', () => this.pickDevice());
    for (const button of this.shadowRoot.querySelectorAll('[data-icon-choose]')) {
      button.addEventListener('click', () => this.chooseIcon(button.dataset.iconChoose));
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
    this.render();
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

  // 'on', 'off' oder null (unbekannt). Nach einem Klick gilt kurz der erwartete Zustand, bis das Device bestätigt.
  currentState() {
    const raw = this.readingValue();
    const confirmed = raw === this.widgetConfig.on ? 'on' : raw === this.widgetConfig.off ? 'off' : null;
    if (confirmed === null) {
      if (this.pendingState !== null) this.clearPending();
      return null;
    }
    if (this.pendingState !== null) {
      if (confirmed === this.pendingState) {
        this.clearPending();
      } else {
        return this.pendingState;
      }
    }
    return confirmed;
  }

  clearPending() {
    this.pendingState = null;
    window.clearTimeout(this.pendingTimer);
    this.pendingTimer = null;
  }

  render() {
    const toggle = this.shadowRoot.querySelector('[data-toggle]');
    if (!toggle || !this.widgetConfig) {
      return;
    }
    const state = this.currentState();
    toggle.disabled = this.hasAttribute('view-only') && (state === null || this.staleSince !== null);
    toggle.setAttribute('role', state === null ? 'button' : 'switch');
    if (state === null) {
      toggle.removeAttribute('aria-checked');
    } else {
      toggle.setAttribute('aria-checked', String(state === 'on'));
    }
    toggle.toggleAttribute('data-unknown', state === null);
    const showLabel = this.widgetConfig.showLabel === true;
    const stateMark = this.shadowRoot.querySelector('[data-state-mark]');
    stateMark.textContent = state === 'on' ? '●' : state === 'off' ? '○' : '?';
    stateMark.hidden = !showLabel;
    const title = this.widgetConfig.title || this.widgetConfig.device || 'Schalter';
    const stateLabel = state === 'on' ? 'An' : state === 'off' ? 'Aus' : 'Zustand unbekannt';
    const label = this.widgetConfig.label || stateLabel;
    toggle.setAttribute('aria-label', `${title}: ${label}${this.widgetConfig.label ? ` (${stateLabel})` : ''}`);
    toggle.title = stateLabel;
    const caption = this.shadowRoot.querySelector('[data-label]');
    caption.textContent = label;
    caption.hidden = !showLabel;
    const stateText = this.shadowRoot.querySelector('[data-state]');
    stateText.textContent = stateLabel;
    stateText.hidden = !showLabel || !this.widgetConfig.label || label === stateLabel;
    const raw = this.readingValue();
    const tile = this.shadowRoot.querySelector('[data-tile]');
    const pendingMode = pendingModeReading(this.widgetConfig.reading, raw);
    tile.title = `${this.widgetConfig.device || ''}:${this.widgetConfig.reading || ''} = ${raw === null ? '–'
      : pendingMode ? `${pendingMode.text} (Bestätigung ausstehend)` : formatDateDisplay(raw)}`;
    const titleShown = this.widgetConfig.showTitle !== false;
    tile.toggleAttribute('data-has-title', titleShown);
    this.shadowRoot.querySelector('[data-title]').textContent = title;
    this.shadowRoot.querySelector('[data-header]').hidden = !titleShown;
    const source = this.shadowRoot.querySelector('[data-switch-source]');
    source.textContent = this.widgetConfig.subtitle || '';
    source.hidden = !source.textContent;
    const name = state === 'off' && this.widgetConfig.iconOff ? this.widgetConfig.iconOff : this.widgetConfig.icon;
    toggle.toggleAttribute('data-custom-icon', Boolean(name));
    const url = name ? actionIconUrl(name, state || 'unknown', this.services)
      : automaticWidgetIcon(this.widgetConfig, state === 'on' ? this.widgetConfig.on : state === 'off' ? this.widgetConfig.off : null);
    const icon = this.shadowRoot.querySelector('[data-icon]');
    icon.hidden = !url;
    this.setIconSrc(icon, url);
  }

  setIconSrc(element, url) {
    if (url) {
      element.style.setProperty('--icon-url', `url("${url}")`);
    } else {
      element.style.removeProperty('--icon-url');
    }
  }

  showMessage(text) {
    const box = this.shadowRoot.querySelector('[data-msg]');
    box.textContent = text;
    window.clearTimeout(this.errorTimer);
    if (text) {
      this.errorTimer = window.setTimeout(() => {
        box.textContent = '';
      }, PENDING_MS);
    }
  }

  // Schalten nur in der Ansicht; im Bearbeitungsmodus würde ein Klick beim Verschieben versehentlich schalten.
  async toggle() {
    if (!this.hasAttribute('view-only') || !this.widgetConfig || !this.services) {
      return;
    }
    const state = this.currentState();
    if (state === null || this.staleSince !== null) return;
    const target = state === 'on' ? 'off' : 'on';
    const command = this.widgetConfig[target];
    this.pendingState = target;
    this.showMessage('');
    window.clearTimeout(this.pendingTimer);
    this.pendingTimer = window.setTimeout(() => {
      this.clearPending();
      this.render();
    }, PENDING_MS);
    this.render();
    try {
      await this.services.setCommand(this.widgetConfig.device, command);
    } catch (error) {
      this.clearPending();
      this.render();
      this.showMessage(error.message || 'Senden fehlgeschlagen');
    }
  }

  setDialogError(message) {
    this.shadowRoot.querySelector('[data-dialog-error]').textContent = message;
  }

  async openConfig(options = {}) {
    this.isNew = Boolean(options.isNew);
    const form = this.shadowRoot.querySelector('[data-form]');
    this.suggestionTracker.reset();
    form.elements.title.value = this.widgetConfig.title || '';
    form.elements.subtitle.value = this.widgetConfig.subtitle || '';
    form.elements.showTitle.checked = this.widgetConfig.showTitle !== false;
    form.elements.device.value = this.widgetConfig.device || '';
    form.elements.label.value = this.widgetConfig.label || '';
    form.elements.showLabel.value = String(this.widgetConfig.showLabel === true);
    this.setIcon('on', this.widgetConfig.icon || '');
    this.setIcon('off', this.widgetConfig.iconOff || '');
    this.shadowRoot.querySelector('[data-delete]').hidden = this.isNew;
    this.setDialogError('');
    showCmsModal(this.shadowRoot.querySelector('[data-dialog]'));
    this.devices = [];
    this.fillChoices(this.widgetConfig);
    try {
      this.devices = await this.services.listAllDevices();
      this.fillChoices(this.widgetConfig);
    } catch (error) {
      this.setDialogError(`Geräteliste nicht verfügbar: ${error.message}`);
    }
  }

  fillChoices(wanted) {
    const form = this.shadowRoot.querySelector('[data-form]');
    const name = form.elements.device.value.trim();
    const device = this.devices.find((item) => item.name === name);
    const readings = new Set(Object.keys(device?.readings || {}));
    const commands = new Set(device ? switchCommands(device.sets) : []);
    for (const [key, field] of [['reading', readings], ['on', commands], ['off', commands]]) {
      if (wanted && wanted[key]) {
        field.add(wanted[key]);
      }
    }
    const fill = (select, names, chosen) => {
      if (chosen) {
        names.add(chosen);
      }
      const options = [new Option('Auswählen …', ''), ...[...names].sort((a, b) => a.localeCompare(b)).map((item) => {
        const option = document.createElement('option');
        option.value = item;
        const value = select.name === 'reading' && device ? device.readings?.[item] : undefined;
        const available = select.name === 'reading'
          ? value !== undefined
          : switchCommands(device?.sets).includes(item);
        option.textContent = !available && device ? `${item} (nicht verfügbar)`
          : value === undefined ? item : `${item} (${value})`;
        return option;
      })];
      select.replaceChildren(...options);
      select.value = chosen && names.has(chosen) ? chosen : '';
    };
    const readingSuggestion = suggestedReading(device?.readings, 'fhem-switch');
    const onSuggestion = commands.has('on') ? 'on' : '';
    const offSuggestion = commands.has('off') ? 'off' : '';
    const choose = (key, suggestion) => {
      if (this.suggestionTracker.isEdited(form.elements[key])) {
        return form.elements[key].value;
      }
      return wanted && wanted[key] || suggestion;
    };
    fill(form.elements.reading, readings, choose('reading', readingSuggestion));
    fill(form.elements.on, commands, choose('on', onSuggestion));
    fill(form.elements.off, commands, choose('off', offSuggestion));
    const alias = device && device.alias && device.alias !== name ? `Alias: ${device.alias}` : '';
    this.shadowRoot.querySelector('[data-device-alias]').textContent = alias;
  }

  acceptSourceDevice(item) {
    return switchCommands(item.sets).length > 0;
  }

  async pickDevice() {
    try {
      this.sourcePicker?.abort();
      this.sourcePicker = new AbortController();
      const form = this.shadowRoot.querySelector('[data-form]');
      const source = await openPlaceholderPicker({services:this.services, signal:this.sourcePicker.signal, ownerDialog:form.closest('dialog'),
        widgetSource:true, sourceUnit:false, accept:item => this.acceptSourceDevice(item),
        initial:{device:form.elements.device.value, reading:form.elements.reading.value}});
      if (!source || !this.isConnected || !this.shadowRoot.querySelector('[data-dialog]').open) return;
      form.elements.device.value = source.device;
      this.devices = [...this.devices.filter(item => item.name !== source.device), source.selectedDevice];
      this.setDialogError('');
      this.fillChoices(null);
      if (![...form.elements.reading.options].some(option => option.value === source.reading)) {
        form.elements.reading.add(new Option(`${source.reading} (nicht verfügbar)`, source.reading));
      }
      form.elements.reading.value = source.reading;
      form.dispatchEvent(new Event('change', {bubbles:true}));
    } catch (error) {
      this.setDialogError(`Device-Auswahl fehlgeschlagen: ${error.message}`);
    }
  }

  setIcon(which, name) {
    if (which === 'on') {
      this.iconOn = name;
    } else {
      this.iconOff = name;
    }
    const preview = this.shadowRoot.querySelector(`[data-icon-preview="${which}"]`);
    const url = actionIconUrl(name || (which === 'off' ? this.iconOn : ''), which, this.services);
    preview.hidden = !url;
    this.setIconSrc(preview, url);
    this.shadowRoot.querySelector(`[data-icon-name="${which}"]`).textContent = name
      || (which === 'off' && this.iconOn ? 'Wie An (Zustandsfarbe)' : 'Standardsymbol');
    if (which === 'on') this.setIcon('off', this.iconOff);
  }

  async chooseIcon(which) {
    const name = await openIconPicker({ services: this.services, title: which === 'on' ? 'Icon bei „An“' : 'Icon bei „Aus“',
      clearLabel: 'Standardsymbol / Vererbung' });
    if (name !== null) {
      if (!name) {
        this.setIcon('on', '');
        this.setIcon('off', '');
        return;
      }
      try {
        const icons = await this.services.listIcons();
        const pair = switchIconPair(name, icons);
        this.setIcon('on', pair.on);
        this.setIcon('off', pair.off);
        this.setDialogError('');
      } catch (error) {
        this.setDialogError(`Icon-Paar konnte nicht ermittelt werden: ${error.message || String(error)}`);
      }
    }
  }

  collectWidget() {
    const form = this.shadowRoot.querySelector('[data-form]');
    const value = (field) => form.elements[field].value.trim();
    for (const [field, label] of [['device', 'ein gültiges Device'], ['reading', 'ein gültiges Reading'],
      ['on', 'einen Befehl für „An“'], ['off', 'einen Befehl für „Aus“']]) {
      if (!NAME_PATTERN.test(value(field))) {
        throw new Error(`Bitte ${label} angeben`);
      }
    }
    const device = this.devices.find((item) => item.name === value('device'));
    if (device && ['on', 'off'].some((field) => !switchCommands(device.sets).includes(value(field)))) {
      throw new Error('Das Device bietet einen ausgewählten An-/Aus-Befehl nicht an.');
    }
    if (value('on') === value('off')) {
      throw new Error('„An“ und „Aus“ brauchen verschiedene Befehle');
    }
    const widget = {
      id: this.widgetConfig.id, type: 'fhem-switch', device: value('device'), reading: value('reading'),
      on: value('on'), off: value('off'), grid: { ...this.widgetConfig.grid }
    };
    widget.showLabel = collectActionPresentation(form);
    if (value('label')) {
      if (value('label').length > 32 || /[\u0000-\u001f\u007f]/.test(value('label'))) {
        throw new Error('Die Beschriftung ist ungültig');
      }
      widget.label = value('label');
    }
    if (value('title')) {
      widget.title = value('title');
    }
    if (value('subtitle')) {
      if (value('subtitle').length > 64 || /[\u0000-\u001f\u007f]/.test(value('subtitle'))) {
        throw new Error('Der Untertitel ist ungültig');
      }
      widget.subtitle = value('subtitle');
    }
    if (!form.elements.showTitle.checked) {
      widget.showTitle = false;
    }
    if (this.iconOn) {
      widget.icon = this.iconOn;
    }
    if (this.iconOff) {
      widget.iconOff = this.iconOff;
    }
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
    if (!window.confirm('Diesen Schalter wirklich löschen?')) {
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
    this.sourcePicker?.abort();
    const dialog = this.shadowRoot.querySelector('[data-dialog]');
    if (dialog.open) {
      dialog.close();
    }
    if (cancelled && this.isNew) {
      this.dispatchEvent(new CustomEvent('cms-widget-cancel', { bubbles: true, composed: true }));
    }
  }
}

if (!customElements.get('cms-switch')) {
  customElements.define('cms-switch', FHEMCMSSwitch);
}

class FHEMCMSLightCard extends FHEMCMSSwitch {
  connectedCallback() {
    super.connectedCallback();
    if (this.shadowRoot.querySelector('[data-light-style]')) return;
    const style = document.createElement('style');
    style.dataset.lightStyle = '';
    style.textContent = `
      .tile { padding: .5rem; gap: .25rem; }
      header { position: static; padding: 0 2.5rem 0 0; font-size: 1rem; }
      h3 { font-weight: 600; color: var(--cms-text, #edf4ef); }
      .tile header h3[data-title] { font-size: clamp(.75rem, 5cqi, 2rem); line-height: 1.2; }
      .tile .main { justify-content: safe center; min-height: var(--cms-widget-main-height, 0px);
        flex: 1 1 var(--cms-widget-main-basis, 0px); }
      .toggle { min-width: 48px; min-height: 48px; justify-content: center; }
      .gear { min-width: 48px; min-height: 48px; }
      dialog[data-dialog] { scroll-padding-bottom: calc(110px + 5rem); }
      .light-preview { position: sticky; bottom: 0; z-index: 3; display: grid; gap: .2rem;
        padding: .35rem 0 .5rem; background: var(--cms-bg, #17211d); }
      .light-preview-stage { width: min(100%, 220px); overflow: hidden; }
      .light-preview-stage cms-light-card { display: block; transform-origin: top left; }
    `;
    this.shadowRoot.append(style);
    this.shadowRoot.querySelector('[data-open-config]').setAttribute('aria-label', 'Licht-/Schalter-Karte konfigurieren');
    this.shadowRoot.querySelector('#switch-dialog-title').textContent = 'Licht-/Schalter-Karte konfigurieren';
    const preview = document.createElement('section');
    preview.className = 'light-preview';
    preview.setAttribute('aria-label', 'Widget-Vorschau');
    preview.innerHTML = '<strong>Vorschau</strong><p class="hint">Werte aus der geladenen Geräteliste, falls keine Live-Daten vorliegen.</p><div class="light-preview-stage" data-light-preview-stage></div>';
    const form = this.shadowRoot.querySelector('[data-form]');
    form.after(preview);
    form.addEventListener('input', () => this.updateLightPreview());
    form.addEventListener('change', () => this.updateLightPreview());
    this.render();
  }

  set data(value) {
    super.data = value;
    this.updateLightPreview();
  }

  set stale(value) {
    super.stale = value;
    this.updateLightPreview();
  }

  fillChoices(wanted) {
    super.fillChoices(wanted);
    for (const field of ['on', 'off']) {
      const select = this.shadowRoot.querySelector(`[name="${field}"]`);
      for (const option of [...select.options]) {
        if (option.value && option.value !== field) option.remove();
      }
    }
    this.updateLightPreview();
  }

  acceptSourceDevice(item) {
    return ['on', 'off'].every(command => switchCommands(item.sets).includes(command));
  }

  setIcon(which, name) {
    super.setIcon(which, name);
    this.updateLightPreview();
  }

  async openConfig(options = {}) {
    const opening = super.openConfig(options);
    const stage = this.shadowRoot.querySelector('[data-light-preview-stage]');
    this.disposeLightPreview();
    const card = document.createElement('cms-light-card');
    card.dataset.lightPreviewCard = '';
    card.setAttribute('view-only', '');
    card.inert = true;
    card.services = {iconUrl: name => this.services.iconUrl(name)};
    const presentation = this.services.sensorPreviewPresentation;
    const width = presentation?.width || 400, height = presentation?.height || 220;
    card.style.width = `${width}px`;
    card.style.height = `${height}px`;
    for (const [name, value] of Object.entries(presentation?.variables || {})) card.style.setProperty(name, value);
    stage.append(card);
    this.previewResize = new ResizeObserver(entries => {
      const scale = Math.min(1, entries[0].contentRect.width / width, 110 / height);
      stage.style.height = `${height * scale}px`;
      card.style.transform = `scale(${scale})`;
    });
    this.previewResize.observe(stage);
    if (presentation?.source?.shadowRoot) {
      this.previewSourceObserver = new MutationObserver(() => this.updateLightPreview());
      this.previewSourceObserver.observe(presentation.source.shadowRoot.querySelector('[data-tile]'), {
        subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-stale', 'hidden'],
      });
    }
    this.updateLightPreview();
    await opening;
    this.updateLightPreview();
  }

  updateLightPreview() {
    const card = this.shadowRoot.querySelector('[data-light-preview-card]');
    if (!card) return;
    const form = this.shadowRoot.querySelector('[data-form]');
    const device = form.elements.device.value.trim();
    card.config = {type:'fhem-switch', variant:'light', device, reading:form.elements.reading.value,
      on:form.elements.on.value, off:form.elements.off.value, title:form.elements.title.value.trim(),
      subtitle:form.elements.subtitle.value.trim(),
      showTitle:form.elements.showTitle.checked, showLabel:form.elements.showLabel.value === 'true',
      label:form.elements.label.value.trim(), icon:this.iconOn, iconOff:this.iconOff};
    const source = this.services.sensorPreviewPresentation?.source;
    const snapshot = Array.isArray(this.snapshot) ? this.snapshot : source?.snapshot;
    const live = device === this.widgetConfig.device && Array.isArray(snapshot);
    card.data = live ? snapshot : (this.devices || []).filter(item => item.name === device);
    card.stale = live ? (Array.isArray(this.snapshot) ? this.staleSince : source.staleSince) : null;
  }

  disposeLightPreview() {
    this.previewResize?.disconnect();
    this.previewSourceObserver?.disconnect();
    this.previewResize = null;
    this.previewSourceObserver = null;
    this.shadowRoot.querySelector('[data-light-preview-card]')?.remove();
  }

  closeDialog(cancelled) {
    this.disposeLightPreview();
    super.closeDialog(cancelled);
  }

  disconnectedCallback() {
    this.disposeLightPreview();
    super.disconnectedCallback();
  }

  collectWidget() {
    const widget = super.collectWidget();
    if (widget.on !== 'on' || widget.off !== 'off') throw new Error('Die Lichtkarte benötigt die Befehle on und off.');
    const device = this.devices.find(item => item.name === widget.device);
    if (!device || !switchCommands(device.sets).includes(widget.on) || !switchCommands(device.sets).includes(widget.off)) {
      throw new Error('Die verfügbaren Schaltbefehle konnten nicht bestätigt werden.');
    }
    widget.variant = 'light';
    return widget;
  }

  async toggle() {
    if (!this.hasAttribute('view-only') || !this.widgetConfig || !this.services || this.checkingCommand) return;
    if (this.pendingState !== null) {
      this.showMessage('Bitte auf die Rückmeldung des Geräts warten.');
      return;
    }
    const state = this.currentState();
    if (state === null || this.staleSince) {
      this.showMessage('Schalten nicht möglich: Zustand unbekannt oder veraltet.');
      return;
    }
    const config = this.widgetConfig;
    if (config.on !== 'on' || config.off !== 'off') {
      this.showMessage('Ungültige Lichtkarten-Befehle.');
      return;
    }
    this.checkingCommand = true;
    try {
      const devices = await this.services.listAllDevices({refresh:true});
      const device = devices.find(item => item.name === this.widgetConfig.device);
      const command = this.widgetConfig[state === 'on' ? 'off' : 'on'];
      if (!device || !switchCommands(device.sets).includes(command)) {
        throw new Error('Der Schaltbefehl ist nicht verfügbar.');
      }
      if (device.readings?.[config.reading] !== config[state] || !this.isConnected
          || !this.hasAttribute('view-only') || this.widgetConfig !== config
          || this.staleSince || this.currentState() !== state) {
        throw new Error('Der Zustand hat sich geändert; bitte erneut prüfen.');
      }
      await super.toggle();
    } catch (error) {
      this.showMessage(error.message || 'Schaltbefehl konnte nicht geprüft werden.');
    } finally {
      this.checkingCommand = false;
    }
  }
}

if (!customElements.get('cms-light-card')) {
  customElements.define('cms-light-card', FHEMCMSLightCard);
}
