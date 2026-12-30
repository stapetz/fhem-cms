import { showCmsModal } from '../js/modal-dialog.js';
import './cms-solarflow.js';
import { openDevicePicker } from '../js/device-picker.js';
import { formatDateDisplay } from '../js/date-display.js';
import { dialogGroupStyles, titleVisibilityField } from '../js/dialog-groups.js';
import { createWidgetIconButton, widgetDesignCss, detailCardCss, widgetIconButtonCss } from '../js/widget-design.js';
import { updateWidgetDom } from '../js/widget-dom.js';
import { createManualFieldTracker } from '../js/device-suggestions.js';
import { solarEnergySuggestions, suggestedSolarSource } from '../js/solar-energy-suggestions.js';
import { formatSolarPower, solarPowerKeys, solarSourceDetails, solarSourceSnapshots } from '../js/solar-power.js';
import { createSolarEnergyTheme } from '../js/solar-energy-themes.js';
import {
  solarEnergyFields, solarYieldFields, solarEnergyVariants, MAX_SOLAR_SECTIONS, validateSolarEnergy,
  solarEnergyModel, solarNumber,
} from '../js/solar-energy.js';

const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
};
const EDGES = [
  ['pv', 'home'], ['pv', 'bat'], ['pv', 'grid'],
  ['bat', 'home'], ['home', 'grid'], ['grid', 'bat'],
];
const format = (value, digits = 1) => value === null ? '–'
  : value.toLocaleString('de-DE', { maximumFractionDigits: digits });
const compact = (value, digits) => value === null ? '–'
  : value.toLocaleString('en-US', { useGrouping: false, minimumFractionDigits: digits, maximumFractionDigits: digits });

class FHEMCMSSolarEnergy extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.widgetConfig = null;
    this.snapshot = null;
    this.services = null;
    this.devices = [];
    this.isNew = false;
    this.dialogRevision = 0;
  }

  connectedCallback() {
    if (!this.flowObserver) {
      this.flowObserver = new ResizeObserver(() => this.layoutFlows());
    }
    this.flowObserver.observe(this);
    if (this.shadowRoot.childElementCount) {
      for (const element of this.shadowRoot.querySelectorAll('.flow, .node')) this.flowObserver.observe(element);
      this.layoutFlows();
      return;
    }
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; min-width: 0; min-height: 0;
          -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
        * { box-sizing: border-box; }
        h3, p { margin: 0; }
        [hidden] { display: none !important; }
        ${widgetDesignCss}
        .tile { container-type: inline-size; padding: 16px; line-height: 1.35; }
        .tile > * { flex-shrink: 0; }
        .tile header h3[data-title] { line-height: 1.3; }
        .tile[data-stale] { opacity: .65; border-style: dashed; }
        cms-solarflow { display: block; min-height: 240px; flex: 2 0 auto; }
        .theme-stage { min-width: 0; min-height: 240px; flex: 2 0 auto;
          display: flex; flex-direction: column; justify-content: center; align-items: center; }
        .energy-theme { display: block; width: 100%; max-height: 520px; overflow: visible;
          color: inherit; font-variant-numeric: tabular-nums; }
        .theme-node, .theme-core { fill: var(--cms-surface, transparent);
          stroke: currentColor; stroke-opacity: .45; stroke-width: 2; }
        .theme-core { fill: var(--cms-accent, currentColor); fill-opacity: .16; stroke-width: 4; }
        .theme-track { fill: none; stroke: currentColor; stroke-opacity: .18; stroke-width: 3; }
        .theme-busbar { fill: none; stroke: currentColor; stroke-opacity: .7; stroke-width: 8;
          stroke-linecap: round; }
        .theme-flow { fill: none; stroke: var(--cms-accent, currentColor); stroke-opacity: .85;
          stroke-linecap: round; stroke-dasharray: 6 8; }
        .theme-arrow { fill: var(--cms-accent, currentColor); }
        .theme-gauge-track { fill: none; stroke: currentColor; stroke-opacity: .5;
          stroke-width: 4; stroke-linecap: round; }
        .theme-needle { fill: none; stroke: var(--cms-accent, currentColor); stroke-width: 3;
          stroke-linecap: round; }
        .theme-label, .theme-value, .theme-scale { fill: currentColor; text-anchor: middle; }
        .theme-label { font-size: 15px; }
        .theme-value { font-size: 17px; font-weight: 700; }
        .theme-scale { font-size: 12px; opacity: .8; }
        .live-variant { display: grid; gap: 4px; max-width: 100%; }
        .live-variant select { min-height: 48px; }
        .variant-status { font-size: .85em; overflow-wrap: anywhere; }
        .theme-metrics { display: none; }
        @media (prefers-reduced-motion: no-preference) {
          .theme-flow { animation: theme-flow 1.2s linear infinite; }
          .theme-flow[data-incoming] { animation-direction: reverse; }
          @keyframes theme-flow { to { stroke-dashoffset: -28; } }
        }
        header { flex-wrap: wrap; }
        .badge { padding: 3px 10px; border-radius: 20px; font-size: .9em; font-weight: 600;
          color: #10b981; background: rgba(16,185,129,.16); border: 1px solid rgba(16,185,129,.35); }
        .flow { ${detailCardCss} display: grid; grid-template-columns: repeat(3,minmax(0,1fr));
          grid-template-rows: auto minmax(40px, 1fr) auto auto auto; position: relative; flex: 2 0 auto;
          align-items: center; justify-items: center; padding: 10px 10px 22px; column-gap: 8px;
          font-size: max(1rem, .84em, min(8cqi, calc(1rem / var(--cms-freeform-scale, 1)))); line-height: 1.2; }
        .node { min-width: 0; width: 100%;
          max-width: max(180px, min(25cqi, calc(180px / var(--cms-freeform-scale, 1))));
          padding: 10px 4px; border: 1.5px solid var(--station-color);
          border-radius: 12px; text-align: center; position: relative; z-index: 1;
          background: rgba(128,128,128,.08); overflow-wrap: anywhere; }
        .pv { grid-column: 2; grid-row: 1; --station-color: #f59e0b; }
        .bat { grid-column: 1; grid-row: 3 / span 3; --station-color: #10b981; }
        .home { grid-column: 2; grid-row: 3 / span 3; --station-color: #3b82f6; }
        .grid { grid-column: 3; grid-row: 3 / span 3; --station-color: #8b5cf6; }
        .node strong { display: block; font-size: 1.4em; margin: 3px 0; color: var(--station-color); }
        .node small { display: block; font-size: .9em; opacity: .78; }
        .node .label { display: block; font-size: .9em; opacity: .8; }
        .node:not(.pv) { align-self: stretch; display: grid; grid-template-rows: subgrid; padding-bottom: 20px; }
        .node:not(.pv) .label { grid-row: 1; display: flex; align-items: center; justify-content: center; }
        .node:not(.pv) strong { grid-row: 2; }
        .node:not(.pv) small { grid-row: 3; min-height: 2.6em; }
        .paths { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
        .wire { fill: none; stroke: rgba(128,128,128,.22); stroke-width: 3; stroke-linecap: round; }
        .energy { fill: none; stroke: #f59e0b; stroke-width: 3.5; stroke-linecap: round; stroke-dasharray: 8 10;
          animation: energy-flow 1.1s linear infinite; }
        .energy[data-source="bat"] { stroke: #10b981; }
        .energy[data-source="grid"] { stroke: #ef4444; }
        .energy[data-reverse] { animation-direction: reverse; }
        @keyframes energy-flow { to { stroke-dashoffset: -18; } }
        @media (prefers-reduced-motion: reduce) { .energy { animation: none; } }
        progress { appearance: none; -webkit-appearance: none; display: block; height: 5px;
          position: absolute; bottom: 8px; left: 12px; width: calc(100% - 24px); margin: 0;
          border: 0; border-radius: 3px; overflow: hidden; background: rgba(128,128,128,.22); }
        progress::-webkit-progress-bar { background: rgba(128,128,128,.22); border-radius: 3px; }
        progress::-webkit-progress-value { background: #10b981; border-radius: 3px; }
        progress::-moz-progress-bar { background: #10b981; border-radius: 3px; }
        .sections { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,200px),1fr)); gap: 12px;
          flex: 1 0 auto; font-size: max(1em, min(4.5cqi, calc(1rem / var(--cms-freeform-scale, 1)))); }
        .sections:empty { display: none; }
        .yield { ${detailCardCss} min-width: 0; border-radius: 12px; padding: 12px;
          display: grid; grid-row: span 2; grid-template-rows: subgrid; row-gap: 0; }
        .yield h4 { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0;
          align-content: start;
          margin: 0 0 5px; padding-bottom: 5px; border-bottom: 1px solid rgba(128,128,128,.2);
          overflow-wrap: anywhere; }
        .yield dl { margin: 0; display: grid; gap: 1px; align-content: space-evenly; }
        .yield .row { display: flex; justify-content: space-between; gap: 8px; font-size: 1em;
          border-bottom: 1px solid rgba(128,128,128,.1); padding: 0; overflow-wrap: anywhere; }
        .yield .row:last-child { border: 0; }
        dt { opacity: .75; }
        dd { margin: 0; font-weight: 700; text-align: right; }
        .totals { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,140px),1fr)); gap: 10px;
          padding: 10px; border-radius: 12px; border: 1px solid rgba(245,158,11,.3); background: rgba(245,158,11,.1); text-align: center;
          font-size: max(1rem, .75em, min(4.5cqi, calc(1rem / var(--cms-freeform-scale, 1)))); }
        .total { padding: 8px 4px; border-radius: 8px; background: rgba(128,128,128,.08); overflow-wrap: anywhere; }
        .total span { display: block; opacity: .8; font-size: .9em; text-transform: uppercase; }
        .total strong { display: block; font-size: 1.25em; margin-top: 2px; color: #f59e0b; }
        .total:last-child { border: 1px solid rgba(245,158,11,.4); background: rgba(245,158,11,.12); }
        @container (min-width: 601px) {
          .sections { grid-auto-rows: minmax(max(70px, 2.4em), max-content) minmax(128px, 1fr); }
          .yield { min-height: 0; }
          .yield h4 { margin-bottom: 0; padding-bottom: 0; line-height: 1.1; }
          .yield dl { min-height: 0; overflow: auto; }
          .total { padding-block: 2px; line-height: 1.1; }
        }
        @container (max-width: 600px) {
          .energy-theme text { display: none; }
          .theme-metrics { display: grid; width: 100%; gap: 8px;
            grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .theme-metric { min-width: 0; padding: 8px; border-radius: 12px;
            border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
            background: color-mix(in srgb, currentColor 6%, transparent); }
          .theme-metric span, .theme-metric strong { display: block; overflow-wrap: anywhere; }
          .theme-metric span { font-size: .85em; opacity: .8; }
          .theme-metric strong { font-size: 1em; font-variant-numeric: tabular-nums; }
          .flow { padding: 12px 4px 28px; grid-template-rows: auto minmax(60px, 1fr) auto auto auto; }
          .node { padding: 8px 3px; }
          .pv { width: min(180px, 250%); }
          .node strong { font-size: 1.25em; }
          .node .label, .node small { font-size: .9em; }
          .node:not(.pv) { padding-bottom: 18px; }
          progress { position: absolute; bottom: 8px; left: 3px; width: calc(100% - 6px); margin: 0; }
          .tile header { flex-wrap: wrap; }
        }
        button, input, select { font: inherit; color: inherit; border: 1px solid var(--cms-border,#43564a);
          background: var(--cms-surface-raised,#2a3b32); border-radius: .5rem; padding: .4rem .6rem; }
        button { cursor: pointer; min-height: 48px; }
        button:focus-visible, input:focus-visible, select:focus-visible {
          outline: 2px solid var(--cms-accent,#8fd0a8); outline-offset: 2px; }
        :host([view-only]) [data-open-config] { display: none; }
        dialog { width: min(94vw,48rem); max-height: 94vh; overflow: auto; padding: 1.25rem;
          color: var(--cms-text,#edf4ef); background: var(--cms-surface,#202e27);
          border: 1px solid var(--cms-border,#43564a); border-radius: 1rem; }
        dialog::backdrop { background: var(--cms-backdrop,rgb(0 0 0 / .6)); }
        form { display: grid; gap: .75rem; }
        ${dialogGroupStyles}
        label { display: grid; gap: .25rem; min-width: 0; }
        input, select { width: 100%; min-width: 0; }
        input[type="checkbox"] { width: auto; }
        .check { display: flex; align-items: center; gap: .5rem; }
        .device-row { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: .5rem; }
        .source { display: grid; gap: .4rem; padding: .5rem 0; border-top: 1px solid var(--cms-border,#43564a); }
        .hint { margin: 0; font-size: .86rem; color: var(--cms-muted,#a5c9b2); overflow-wrap: anywhere; }
        .source-info p { white-space: pre-wrap; overflow-wrap: anywhere; }
        .source-info h3 { margin: 0 0 .75rem; }
        [data-source-button] { position: absolute; top: 8px; right: 8px; z-index: 1; }
        :host(:not([view-only])) [data-source-button] { right: 64px; }
        :host([view-only]) .tile header { padding-right: 56px; min-height: 48px; }
        :host(:not([view-only])) .tile header { padding-right: 112px; }
        :host([view-only]) .tile:has(header > [data-title][hidden]):not(:has(header .badge:not([hidden]))) { padding-top: 64px; }
        ${widgetIconButtonCss}
        .actions { display: flex; flex-wrap: wrap; gap: .5rem; justify-content: flex-end; }
        .error { min-height: 1em; color: var(--cms-danger,#ffb4a8); overflow-wrap: anywhere; }
      </style>
      <article class="tile">
        <button type="button" data-open-config aria-label="Solar und Energiefluss konfigurieren">⚙</button>
        <header><h3 data-title></h3><span class="badge" data-system hidden></span></header>
        <label class="live-variant" data-live-variant-label hidden>Darstellung
          <select data-live-variant aria-label="Darstellung wechseln">
            <option value="classic">Bisherige Darstellung</option><option value="solarflow">SolarFlow</option>
            <option value="luminous_core">Luminous Core</option><option value="cockpit_gauges">Cockpit Tachos</option>
            <option value="classic_hub">Classic Hub</option><option value="busbar_inverter">Busbar</option>
          </select>
        </label>
        <p class="variant-status" data-variant-status role="status" hidden></p>
        <div class="flow" data-flow>
          <svg class="paths" preserveAspectRatio="none" aria-hidden="true">
            ${EDGES.map(([a, b]) => `<g data-edge="${a}-${b}"><path class="wire"/>
              <path class="energy" hidden/></g>`).join('')}
          </svg>
          ${[['pv', '☀️ PV Erzeugung'], ['bat', '🔋 Speicher'], ['home', '🏠 Haus\u00adverbrauch'], ['grid', '⚡ Stromnetz']]
    .map(([key, label]) => `<div class="node ${key}" data-station="${key}"><span class="label">${label}</span>
              <strong data-power="${key}">–</strong><small data-note="${key}"></small>
              ${key === 'bat' ? '<progress max="100" aria-label="Speicher-Ladestand" hidden></progress>' : ''}</div>`).join('')}
        </div>
        <cms-solarflow data-solarflow view-only embedded hidden></cms-solarflow>
        <div class="theme-stage" data-theme-stage hidden></div>
        <p data-balance role="status" hidden></p>
        <span data-source-button></span>
        <div class="sections" data-sections></div><div class="totals" data-totals hidden></div>
      </article>
      <dialog class="source-info" data-source-dialog aria-labelledby="energy-source-title">
        <h3 id="energy-source-title">Messwerte und Quellen</h3><p data-source-details></p>
      </dialog>
      <dialog data-dialog aria-labelledby="solar-energy-title">
        <form data-form novalidate>
          <h3 id="solar-energy-title">Solar und Energiefluss konfigurieren</h3>
          <details class="config-group" open><summary>Allgemein</summary><div class="config-group-fields">
            <label>Titel<input name="title" maxlength="64" autocomplete="off"></label>${titleVisibilityField}
            <label>Darstellungsvariante<select name="layoutVariant">
              <option value="classic">Solar und Energiefluss (bisherige Darstellung)</option>
              <option value="solarflow">SolarFlow</option>
              <option value="luminous_core">Luminous Core</option>
              <option value="cockpit_gauges">Cockpit Tachos</option>
              <option value="classic_hub">Classic Hub</option>
              <option value="busbar_inverter">Busbar</option>
            </select></label>
            <label class="check"><input type="checkbox" name="liveVariantSwitch">Darstellung im Live-Modus wechseln erlauben</label>
            <label>Einheit der Leistungs-Readings<select name="powerUnit"><option>W</option><option>kW</option></select></label>
            <label>Einheit der Ertrags-Readings<select name="energyUnit"><option>kWh</option><option>Wh</option><option>MWh</option></select></label>
            <label>Schwellwert in Watt<input name="threshold" type="number" min="0" max="1000" step="1"></label>
            <p class="hint">Ohne Hausverbrauchsreading bleibt der Hausverbrauch unbekannt; er wird nicht berechnet.</p>
          </div></details>
          <details class="config-group" open><summary>Datenquellen</summary><div class="config-group-fields">
            <p class="hint">Jede Zuordnung darf ein anderes Device verwenden (höchstens 20).
              Fehlende Werte bleiben unbekannt. Das Widget sendet keine FHEM-Befehle.</p>
            <label>Netz: positiver Readingwert bedeutet
              <select name="gridSign"><option value="export-positive">Einspeisung</option><option value="import-positive">Bezug</option></select>
            </label>
            <label>Speicher: positiver Readingwert bedeutet
              <select name="batterySign"><option value="charge-positive">Laden</option><option value="discharge-positive">Entladen</option></select>
            </label>
            <button type="button" data-shared-device>Gemeinsames Device für alle Felder wählen …</button>
            <button type="button" data-detect>Freie Felder automatisch zuordnen</button>
            <p class="hint" data-detection role="status"></p>
            <div data-sources></div>
          </div></details>
          <details class="config-group"><summary>Ertragskarten je Anlagenteil</summary><div class="config-group-fields">
            <div data-section-fields></div><button type="button" data-add-section>Ertragskarte hinzufügen</button>
          </div></details>
          <p class="error" data-error role="alert"></p>
          <div class="actions"><button type="button" data-delete>Widget löschen</button>
            <button type="button" data-cancel>Abbrechen</button><button type="submit" data-save>Speichern</button></div>
        </form>
        <section class="source-info" aria-label="Messwerte und Quellen">
          <h3>Messwerte und Quellen</h3><p class="hint">Momentaufnahme der ausgewählten Quellen.</p>
          <p data-config-source-details></p>
        </section>
      </dialog>`;
    for (const element of this.shadowRoot.querySelectorAll('.flow, .node')) this.flowObserver.observe(element);
    this.$('[data-live-variant]').addEventListener('change', event => {
      const variant = event.target.value;
      if (!solarEnergyVariants.includes(variant)) return;
      this.liveVariant = variant;
      try {
        this.ownerDocument.defaultView.localStorage.setItem(this.variantStorageKey(), variant);
        this.variantError = '';
      } catch (error) {
        this.variantError = `Darstellung konnte nicht im Browser gespeichert werden: ${error.message}`;
      }
      this.render();
    });
    const info = createWidgetIconButton('info', 'Messwerte und Quellen anzeigen');
    info.addEventListener('click', event => { event.stopPropagation(); showCmsModal(this.$('[data-source-dialog]')); });
    this.$('[data-source-button]').append(info);
    for (const event of ['input', 'change']) this.$('[data-form]').addEventListener(event, () => this.renderConfigSources());
    this.$('[data-open-config]').addEventListener('click', () => this.openConfig());
    this.$('[data-cancel]').addEventListener('click', () => this.closeConfig(false));
    this.$('[data-dialog]').addEventListener('cancel', event => { event.preventDefault(); this.closeConfig(false); });
    this.$('[data-form]').addEventListener('submit', event => { event.preventDefault(); this.saveConfig(); });
    this.$('[data-add-section]').addEventListener('click', () => this.addSection());
    this.$('[data-shared-device]').addEventListener('click', () => this.pickSource(null));
    this.manualFields = createManualFieldTracker(this.$('[data-form]'));
    this.$('[data-detect]').addEventListener('click', () => this.suggestSources());
    this.$('[data-delete]').addEventListener('click', async () => {
      if (!window.confirm('Dieses Widget entfernen?')) return;
      try { await this.services.deleteWidget(this.config.id); this.closeConfig(true); }
      catch (error) { this.error(`Entfernen fehlgeschlagen: ${error.message}`); }
    });
    this.render();
  }

  $(selector) { return this.shadowRoot.querySelector(selector); }
  set config(value) { this.widgetConfig = value; this.render(); }
  get config() { return this.widgetConfig; }
  set data(value) { this.snapshot = value; this.render(); }
  set stale(value) { this.$('.tile')?.toggleAttribute('data-stale', value !== null); }
  disconnectedCallback() { this.dialogRevision++; this.flowObserver?.disconnect(); this.flowObserver = null; }
  error(message) { this.$('[data-error]').textContent = message; }

  variantStorageKey() {
    return `fhem-cms:solar-variant:${this.ownerDocument.location.pathname}:${this.config.id}`;
  }

  layoutFlows() {
    const svg = this.$('.paths');
    if (!svg || !this.isConnected) return;
    const frame = svg.getBoundingClientRect();
    if (!frame.width || !frame.height) return;
    const stations = Object.fromEntries(['pv', 'bat', 'home', 'grid'].map(key => {
      const box = this.$(`[data-station="${key}"]`).getBoundingClientRect();
      return [key, { x: (box.left + box.right) / 2 - frame.left,
        y: (box.top + box.bottom) / 2 - frame.top, left: box.left - frame.left,
        right: box.right - frame.left, top: box.top - frame.top, bottom: box.bottom - frame.top }];
    }));
    svg.setAttribute('viewBox', `0 0 ${frame.width} ${frame.height}`);
    for (const [a, b] of EDGES) {
      const start = stations[a], end = stations[b];
      let path;
      if (a === 'pv') {
        const from = start.bottom + 2, to = end.top - 2, middle = (from + to) / 2;
        path = `M${start.x} ${from}C${start.x} ${middle} ${end.x} ${middle} ${end.x} ${to}`;
      } else if (a === 'grid' && b === 'bat') {
        const bottom = Math.max(start.bottom, end.bottom) + 14;
        path = `M${start.x} ${start.bottom + 2}V${bottom}H${end.x}V${end.bottom + 2}`;
      } else {
        path = `M${start.right + 2} ${start.y}L${end.left - 2} ${end.y}`;
      }
      for (const line of this.$(`[data-edge="${a}-${b}"]`).children) {
        if (line.getAttribute('d') !== path) line.setAttribute('d', path);
      }
    }
  }

  render() {
    if (!this.config || !this.$('[data-flow]')) return;
    const config = this.config;
    const model = solarEnergyModel(config, this.snapshot);
    const liveSwitch = config.liveVariantSwitch === true && !this.inert;
    const storageKey = liveSwitch ? this.variantStorageKey() : null;
    if (storageKey !== this.liveVariantKey) {
      this.liveVariantKey = storageKey;
      this.liveVariant = null;
      this.variantError = '';
      if (storageKey) {
        try {
          const stored = this.ownerDocument.defaultView.localStorage.getItem(storageKey);
          if (stored && !solarEnergyVariants.includes(stored)) {
            this.variantError = 'Die gespeicherte Darstellung ist ungültig.';
          } else this.liveVariant = stored;
        } catch (error) {
          this.variantError = `Darstellung konnte nicht aus dem Browser geladen werden: ${error.message}`;
        }
      }
    }
    const variant = liveSwitch && this.liveVariant ? this.liveVariant : config.layoutVariant || 'classic';
    this.$('[data-live-variant-label]').hidden = !liveSwitch;
    this.$('[data-live-variant]').value = variant;
    const variantStatus = this.$('[data-variant-status]');
    variantStatus.hidden = !this.variantError;
    variantStatus.textContent = this.variantError || '';
    const solarflow = variant === 'solarflow';
    const theme = ['luminous_core', 'cockpit_gauges', 'classic_hub', 'busbar_inverter']
      .includes(variant) ? variant : null;
    const alternate = this.$('[data-solarflow]');
    this.$('[data-flow]').hidden = solarflow || Boolean(theme);
    alternate.hidden = !solarflow;
    const stage = this.$('[data-theme-stage]');
    stage.hidden = !theme;
    if (theme) {
      if (this.themeName !== theme) {
        this.themeRenderer = createSolarEnergyTheme(theme);
        this.themeName = theme;
        stage.replaceChildren(this.themeRenderer.element, this.themeRenderer.metrics);
      }
      this.themeRenderer.update(model, config);
    }
    if (solarflow) {
      const sourceKeys = ['pv', 'home', 'grid', 'battery', 'soc']
        .filter(key => config.readings?.[key]);
      alternate.config = {
        type: 'fhem-solarflow',
        readings: Object.fromEntries(sourceKeys.map(key => [key, { device: 'energy', reading: key }])),
        unit: 'W', threshold: config.threshold,
        showTitle: false,
      };
      alternate.data = new Map([['energy', [{ readings: {
        pv: model.values.pv, home: model.values.home, grid: model.values.grid,
        battery: model.values.bat, soc: model.soc,
      } }]]]);
    }
    this.$('[data-title]').textContent = config.title || 'Solar und Energiefluss';
    this.$('[data-title]').hidden = config.showTitle === false;
    const badge = this.$('[data-system]');
    badge.hidden = !config.readings?.status;
    badge.textContent = `System: ${formatDateDisplay(model.status) || '–'}`;
    const energyUnit = config.energyUnit || 'kWh';
    const energy = (source, digits) => compact(solarNumber(source, this.snapshot), digits);
    for (const [key, value] of Object.entries(model.values)) {
      const sourceKey = key === 'bat' ? 'battery' : key;
      const station = this.$(`[data-station="${key}"]`);
      station.hidden = ['grid', 'bat'].includes(key) && !config.readings?.[sourceKey];
      const formatted = formatSolarPower(value);
      this.$(`[data-power="${key}"]`).textContent = `${formatted.value}${formatted.unit ? ` ${formatted.unit}` : ''}`;
      this.$(`[data-power="${key}"]`).hidden = !config.readings?.[sourceKey];
      station.dataset.state = value !== null && value < 0 ? 'negative' : 'neutral';
      const note = this.$(`[data-note="${key}"]`);
      if (key === 'pv') note.textContent = config.readings?.hour ? `Std: ${energy(config.readings.hour, 2)} ${energyUnit}` : '';
      if (key === 'home') note.textContent = config.readings?.home ? 'Gesamtlast aktuell' : '';
      if (key === 'bat') {
        station.querySelector('.label').textContent = `🔋 Speicher${config.readings?.soc ? ` (${model.soc === null ? '–' : format(model.soc, 0)}%)` : ''}`;
        note.textContent = '− Entladen / + Laden';
      }
      const balance = this.$('[data-balance]');
      balance.hidden = solarflow || model.balance !== 'unknown';
      const balanceMessage = 'Energiebilanz unbekannt – PV, Haus, Netz und Speicher prüfen; keine Flussanimation';
      if (balance.textContent !== balanceMessage) balance.textContent = balanceMessage;
      if (key === 'grid') note.textContent = '+ Einspeisung / − Bezug';
    }
    this.$('[data-source-details]').textContent = solarSourceDetails(config, this.snapshot, config.readings || {}) || 'Keine Quellen ausgewählt.';
    this.renderConfigSources();
    const progress = this.$('progress');
    progress.hidden = model.soc === null;
    if (model.soc === null) progress.removeAttribute('value');
    else progress.value = model.soc;
    for (const [a, b] of EDGES) {
      const group = this.$(`[data-edge="${a}-${b}"]`);
      group.hidden = this.$(`[data-station="${a}"]`).hidden || this.$(`[data-station="${b}"]`).hidden;
      // SVG g does not implement the HTML hidden property.
      group.style.display = group.hidden ? 'none' : '';
      const forward = model.flows[`${a}>${b}`] || 0;
      const reverse = model.flows[`${b}>${a}`] || 0;
      const line = group.querySelector('.energy');
      line.toggleAttribute('hidden', Math.max(forward, reverse) < Math.max(1, config.threshold ?? 10));
      group.querySelector('.wire').toggleAttribute('hidden', a === 'grid' && b === 'bat' && line.hasAttribute('hidden'));
      line.toggleAttribute('data-reverse', reverse > forward);
      line.dataset.source = reverse > forward ? b : a;
    }
    const sections = this.$('[data-sections]');
    const nextSections = node('div');
    nextSections.append(...(config.sections || []).map(section => {
      const card = node('section', undefined, 'yield');
      const emoji = { dach: '🏠', garage: '🚗', gartenhaus: '🏡' }[section.label.toLocaleLowerCase('de-DE')];
      const heading = node('h4');
      heading.append(node('span', `${emoji ? `${emoji} ` : ''}${section.label} (${energyUnit})`));
      card.append(heading);
      const list = node('dl');
      for (const [key, label] of [...solarYieldFields.slice(1), solarYieldFields[0]]) {
        if (!section.readings[key]) continue;
        const row = node('div', undefined, 'row');
        row.append(node('dt', key === 'total' ? 'Gesamt' : label),
          node('dd', energy(section.readings[key], ['year', 'total'].includes(key) ? 0 : ['hour', 'day'].includes(key) ? 2 : 1)));
        list.append(row);
      }
      card.append(list);
      return card;
    }));
    updateWidgetDom(sections, nextSections);
    const totals = this.$('[data-totals]');
    const nextTotals = node('div');
    nextTotals.append(...[['day', 'Heute Gesamt'], ['month', 'Monat Gesamt'], ['year', 'Jahr Gesamt'], ['total', 'Gesamt seit Start']]
      .filter(([key]) => config.readings?.[key]).map(([key, label]) => {
        const box = node('div', undefined, 'total');
        box.append(node('span', label), node('strong', `${energy(config.readings[key], key === 'day' ? 2 : key === 'month' ? 1 : 0)} ${energyUnit}`));
        return box;
      }));
    updateWidgetDom(totals, nextTotals);
    totals.hidden = !totals.children.length;
  }

  sourceField(key, label, source, powerUnit) {
    const row = node('div', undefined, 'source');
    row.dataset.sourceKey = key;
    const deviceLabel = node('label', `${label}: Device`);
    const deviceRow = node('span', undefined, 'device-row');
    const input = node('input');
    input.readOnly = true;
    input.dataset.device = '';
    input.placeholder = 'Kein Device gewählt';
    const pick = node('button', 'Auswählen …');
    pick.type = 'button';
    const choose = () => this.pickSource(row);
    input.addEventListener('click', choose);
    pick.addEventListener('click', choose);
    deviceRow.append(input, pick);
    deviceLabel.append(deviceRow);
    const readingLabel = node('label', `${label}: Reading${key === 'pv' ? ' (Pflicht)' : ' (optional)'}`);
    const select = node('select');
    select.dataset.reading = '';
    readingLabel.append(select);
    row.append(deviceLabel, readingLabel);
    if (powerUnit !== undefined) {
      const unitLabel = node('label', `${label}: Einheit`);
      const unit = node('select');
      unit.dataset.powerUnit = '';
      unit.append(new Option('Gemeinsame Einheit', ''), new Option('W', 'W'), new Option('kW', 'kW'));
      unit.value = powerUnit;
      unitLabel.append(unit);
      row.append(unitLabel);
    }
    this.setSource(row, source?.device || '', source?.reading || '');
    return row;
  }

  setSource(row, device, reading) {
    row.querySelector('[data-device]').value = device;
    const select = row.querySelector('[data-reading]');
    const names = Object.keys(this.devices.find(entry => entry.name === device)?.readings || {}).sort();
    if (reading && !names.includes(reading)) names.unshift(reading);
    select.replaceChildren(new Option('– nicht verwenden –', ''), ...names.map(name => new Option(name, name)));
    select.value = reading;
    select.disabled = !device;
    this.renderConfigSources();
  }

  renderConfigSources() {
    if (!this.$('[data-dialog]')?.open) return;
    const form = this.$('[data-form]');
    const rows = [...this.$('[data-sources]').querySelectorAll('.source')];
    const readings = Object.fromEntries(rows.flatMap(row => {
      const device = row.querySelector('[data-device]').value;
      const reading = row.querySelector('[data-reading]').value;
      return device && reading ? [[row.dataset.sourceKey, { device, reading }]] : [];
    }));
    const powerUnits = Object.fromEntries(rows.flatMap(row => {
      const unit = row.querySelector('[data-power-unit]')?.value;
      return unit ? [[row.dataset.sourceKey, unit]] : [];
    }));
    const config = { powerUnit: form.elements.powerUnit.value, powerUnits,
      gridSign: form.elements.gridSign.value, batterySign: form.elements.batterySign.value };
    this.$('[data-config-source-details]').textContent = solarSourceDetails(
      config, solarSourceSnapshots(this.snapshot, this.devices), readings) || 'Keine Quellen ausgewählt.';
  }

  async pickSource(row) {
    const revision = this.dialogRevision;
    try {
      const device = await openDevicePicker({ services: this.services, owner: this.shadowRoot });
      if (!device || revision !== this.dialogRevision) return;
      const index = this.devices.findIndex(entry => entry.name === device.name);
      if (index < 0) this.devices.push(device);
      else this.devices[index] = device;
      for (const field of row ? [row] : this.shadowRoot.querySelectorAll('.source')) {
        const previous = field.querySelector('[data-reading]').value;
        const label = field.closest('[data-section]')?.querySelector('[data-section-label]').value;
        const reading = Object.hasOwn(device.readings || {}, previous) ? previous
          : suggestedSolarSource(device, field.dataset.sourceKey, label)?.reading || '';
        this.setSource(field, device.name, reading);
      }
      if (!row || (row.parentElement === this.$('[data-sources]') && row.dataset.sourceKey === 'pv')) {
        this.suggestSources(device.name);
      }
    } catch (error) { this.error(`Device-Auswahl fehlgeschlagen: ${error.message}`); }
  }

  suggestSources(preferredDevice) {
    const pv = this.$('[data-sources] [data-source-key="pv"] [data-device]').value;
    const suggestion = solarEnergySuggestions(this.devices, preferredDevice || pv);
    let count = 0;
    for (const row of this.$('[data-sources]').children) {
      const input = row.querySelector('[data-device]');
      const select = row.querySelector('[data-reading]');
      const candidate = suggestion.readings[row.dataset.sourceKey];
      if (!candidate || select.value || this.manualFields.isEdited(select)) continue;
      if (input.value && input.value !== candidate.device) continue;
      this.setSource(row, candidate.device, candidate.reading);
      count++;
    }
    if (!this.$('[data-section-fields]').children.length && !this.manualSections) {
      for (const section of suggestion.sections) { this.addSection(section); count++; }
    }
    const anchor = preferredDevice || pv || suggestion.readings.pv?.device;
    for (const section of this.$('[data-section-fields]').children) {
      const label = section.querySelector('[data-section-label]').value.trim();
      if (!label) continue;
      for (const row of section.querySelectorAll('.source')) {
        const select = row.querySelector('[data-reading]');
        if (select.value || this.manualFields.isEdited(select)) continue;
        const name = row.querySelector('[data-device]').value || anchor;
        const device = this.devices.find(entry => entry.name === name);
        const candidate = suggestedSolarSource(device, row.dataset.sourceKey, label);
        if (!candidate) continue;
        this.setSource(row, candidate.device, candidate.reading);
        count++;
      }
    }
    this.$('[data-detection]').textContent = suggestion.ambiguous
      ? 'Mehrere PV-Devices erkannt. Bitte zuerst das PV-Device oder ein gemeinsames Device wählen.'
      : count ? `${count} Zuordnungen/Ertragskarten vorgeschlagen. Bitte Quellen, Einheiten und Vorzeichen prüfen.`
        : 'Keine weiteren eindeutigen Zuordnungen gefunden. Vorhandene und manuelle Eingaben bleiben erhalten.';
  }

  addSection(section = { label: '', readings: {} }) {
    const box = this.$('[data-section-fields]');
    if (box.children.length >= MAX_SOLAR_SECTIONS) { this.error(`Höchstens ${MAX_SOLAR_SECTIONS} Ertragskarten.`); return; }
    const details = node('details', undefined, 'config-group');
    details.dataset.section = '';
    details.open = true;
    details.append(node('summary', 'Ertragskarte'));
    const fields = node('div', undefined, 'config-group-fields');
    const label = node('label', 'Name des Anlagenteils');
    const input = node('input');
    input.maxLength = 64;
    input.dataset.sectionLabel = '';
    input.value = section.label;
    label.append(input);
    fields.append(label, ...solarYieldFields.map(([key, name]) => this.sourceField(key, name, section.readings[key])));
    const remove = node('button', 'Ertragskarte entfernen');
    remove.type = 'button';
    remove.addEventListener('click', () => { this.manualSections = true; details.remove(); });
    fields.append(remove);
    details.append(fields);
    box.append(details);
  }

  async openConfig({ isNew = false } = {}) {
    this.isNew = isNew;
    const revision = ++this.dialogRevision;
    const config = this.config;
    const form = this.$('[data-form]');
    form.elements.title.value = config.title || '';
    form.elements.showTitle.checked = config.showTitle !== false;
    form.elements.layoutVariant.value = config.layoutVariant || 'classic';
    form.elements.liveVariantSwitch.checked = config.liveVariantSwitch ?? isNew;
    form.elements.powerUnit.value = config.powerUnit || 'W';
    form.elements.energyUnit.value = config.energyUnit || 'kWh';
    form.elements.gridSign.value = config.gridSign || 'export-positive';
    form.elements.batterySign.value = config.batterySign || 'charge-positive';
    form.elements.threshold.value = config.threshold ?? 10;
    this.$('[data-delete]').hidden = isNew;
    this.error('');
    this.$('[data-detection]').textContent = '';
    this.$('[data-save]').disabled = true;
    for (const selector of ['[data-detect]', '[data-shared-device]', '[data-add-section]']) {
      this.$(selector).disabled = true;
    }
    showCmsModal(this.$('[data-dialog]'));
    try {
      this.devices = await this.services.listAllDevices({ refresh: true });
      if (revision !== this.dialogRevision || !this.isConnected) return;
      this.$('[data-sources]').replaceChildren(...solarEnergyFields.map(([key, label]) =>
        this.sourceField(key, label, config.readings?.[key], solarPowerKeys.includes(key) ? config.powerUnits?.[key] || '' : undefined)));
      if (isNew && !config.readings?.pv && this.services.initialSolarDevice) {
        this.setSource(this.$('[data-sources] [data-source-key="pv"]'), this.services.initialSolarDevice, '');
      }
      this.$('[data-section-fields]').replaceChildren();
      for (const section of config.sections || []) this.addSection(section);
      this.renderConfigSources();
      this.manualFields.reset();
      this.manualSections = false;
      if (isNew) this.suggestSources();
      this.$('[data-save]').disabled = false;
      for (const selector of ['[data-detect]', '[data-shared-device]', '[data-add-section]']) {
        this.$(selector).disabled = false;
      }
    } catch (error) { if (revision === this.dialogRevision) this.error(`Devices konnten nicht geladen werden: ${error.message}`); }
  }

  collectWidget({ validate = true } = {}) {
    const form = this.$('[data-form]');
    const collect = box => Object.fromEntries([...box.querySelectorAll('.source')].flatMap(row => {
      const device = row.querySelector('[data-device]').value;
      const reading = row.querySelector('[data-reading]').value;
      return device && reading ? [[row.dataset.sourceKey, { device, reading }]] : [];
    }));
    const next = {
      id: this.config.id, type: 'fhem-solar-energy', grid: { ...this.config.grid },
      readings: collect(this.$('[data-sources]')),
      sections: [...this.$('[data-section-fields]').children].map(section => ({
        label: section.querySelector('[data-section-label]').value.trim(), readings: collect(section),
      })),
      powerUnit: form.elements.powerUnit.value, energyUnit: form.elements.energyUnit.value,
      gridSign: form.elements.gridSign.value, batterySign: form.elements.batterySign.value,
      threshold: Number(form.elements.threshold.value), deriveHome: this.config.deriveHome ?? false,
    };
    const powerUnits = Object.fromEntries([...this.$('[data-sources]').querySelectorAll('[data-power-unit]')]
      .filter(select => select.value).map(select => [select.closest('.source').dataset.sourceKey, select.value]));
    if (Object.keys(powerUnits).length) next.powerUnits = powerUnits;
    if (form.elements.layoutVariant.value !== 'classic') next.layoutVariant = form.elements.layoutVariant.value;
    if (form.elements.liveVariantSwitch.checked) next.liveVariantSwitch = true;
    if (this.config.readingFormat) next.readingFormat = this.config.readingFormat;
    const title = form.elements.title.value.trim();
    if (title) next.title = title;
    if (!form.elements.showTitle.checked) next.showTitle = false;
    if (validate) {
      if (title.length > 64 || /[\u0000-\u001f\u007f]/.test(title)) throw new Error('Ungültiger Titel.');
      if (!form.elements.threshold.value.trim()) throw new Error('Bitte einen Schwellwert eingeben.');
      validateSolarEnergy(next);
    }
    return next;
  }

  collectWidgetForPreview() { return this.collectWidget({ validate: false }); }

  async saveConfig() {
    if (this.$('[data-save]').disabled) return;
    try {
      const next = this.collectWidget();
      this.$('[data-save]').disabled = true;
      await this.services.saveWidget(next);
      this.closeConfig(true);
    } catch (error) { this.error(`Speichern fehlgeschlagen: ${error.message}`); }
    finally { this.$('[data-save]').disabled = false; }
  }

  closeConfig(saved) {
    this.dialogRevision++;
    this.$('[data-dialog]').close();
    if (!saved && this.isNew) this.dispatchEvent(new CustomEvent('cms-widget-cancel', { bubbles: true }));
  }
}

if (!customElements.get('cms-solar-energy')) customElements.define('cms-solar-energy', FHEMCMSSolarEnergy);
