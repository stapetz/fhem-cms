import { showCmsModal } from '../js/modal-dialog.js';
import { isValidName } from '../js/fhem-client.js';
import { MODE_LABELS, thermostatMode } from '../js/thermostat-mode.js';
import { widgetDesignCss, detailCardCss } from '../js/widget-design.js';
import { dialogGroupStyles, titleVisibilityField } from '../js/dialog-groups.js';
import { createManualFieldTracker, suggestedReading, THERMOSTAT_VALVE_KEYS, thermostatBatterySources, thermostatReadingDevice, thermostatTargetCommand, thermostatValveOrder } from '../js/device-suggestions.js';
import { automaticWidgetIcon } from '../js/automatic-widget-icon.js';
import { batteryStatus } from '../js/battery-status.js';
import { climateValue } from '../js/climate-values.js';
import { openDevicePicker } from '../js/device-picker.js';
import { sliderManualCommands, validSliderRange } from '../js/slider-commands.js';

const TARGET_MIN = 5;
const TARGET_MAX = 30;
const TARGET_STEP = 0.5;
const SEND_DELAY_MS = 1500;
const CONFIRM_WAIT_MS = 120000;
const PICKER_MAX_ROWS = 200;
const PICKER_COLUMNS = [
  { key: 'name', label: 'Device' },
  { key: 'alias', label: 'Alias' },
  { key: 'type', label: 'Typ' },
  { key: 'room', label: 'Raum' },
  { key: 'parent', label: 'Kanal von' }
];

// Das erste Device der Gruppe (Hauptdevice, dann Kanäle) mit diesem Reading liefert den Wert.
function lookupReading(group, name) {
  if (!Array.isArray(group) || !name) {
    return null;
  }
  for (const device of group) {
    if (device.readings[name] !== undefined) {
      return { device: device.name, value: device.readings[name] };
    }
  }
  return null;
}

function readingGroup(group, config, field) {
  const device = thermostatReadingDevice(config, field);
  return device === config.device ? group : group?.sourceGroups?.get(device);
}

const FIELDS = [
  { key: 'actual', label: 'Isttemperatur', required: true },
  { key: 'target', label: 'Reading für Solltemperatur (Anzeige)', required: true },
  ...THERMOSTAT_VALVE_KEYS.map((key, index) => ({key, label:index ? `Ventilstellung ${index + 1}` : 'Ventilstellung', required:false})),
  { key: 'mode', label: 'Betriebsart', required: false },
  { key: 'battery', label: 'Batterie', required: false },
  { key: 'humidity', label: 'Luftfeuchtigkeit', required: false }
];

function toNumber(value) {
  if (typeof value !== 'string' || !/^-?[0-9]+(\.[0-9]+)?$/.test(value.trim())) {
    return null;
  }
  return Number.parseFloat(value);
}

const MAX_MODES = ['auto', 'eco', 'comfort', 'boost', 'manual'];

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

function hasCommand(usage, command) {
  return typeof usage === 'string'
    && new RegExp(`(?:^|\\s)${escapeRegExp(command)}(?:\\s|\\(|:|$)`).test(usage);
}

function validThermostatRange(range) {
  return validSliderRange(range) && ['min', 'max', 'step'].every(field => Math.abs(range[field]) <= 999
    && Math.abs(range[field] * 10 - Math.round(range[field] * 10)) < 1e-8);
}

// Wie im Thermostat-Dashboard: Befehle und Wertebereich ergeben sich aus den möglichen Set-Befehlen des Geräts.
function thermostatControl(group, targetReading, selectedCommand, targetDevice, targetRange, requireKnownRange = false) {
  const device = (Array.isArray(group) ? group : []).find((item) => targetDevice
    ? item.name === targetDevice : item.readings[targetReading] !== undefined) || null;
  const usage = device ? device.sets : '';
  const isMax = Boolean(device) && device.type === 'MAX';
  const result = { device: device ? device.name : '', command: '', min: TARGET_MIN, max: TARGET_MAX, step: TARGET_STEP,
    values: [], targetError: '', modes: [], modeCommand: '', modeDevice: '' };
  if (!device) {
    return result;
  }
  const command = selectedCommand || thermostatTargetCommand(device, targetReading);
  result.command = command;
  if (!command || !hasCommand(usage, command) || (usage || '').split(/\s+/).includes(`${command}:noArg`)) {
    result.targetError = 'Kein passender Solltemperatur-Befehl verfügbar';
  }
  {
    const list = command
      ? new RegExp(`(?:^|\\s)${escapeRegExp(command)}(?::([^\\s]+)|\\s*\\(([^)]*)\\))`).exec(usage)
      : null;
    const offeredValues = list ? (list[1] ?? list[2]) : '';
    const range = new RegExp(`\\b${escapeRegExp(targetReading)}\\s+\\([^)]*?([-+]?\\d+(?:\\.\\d+)?)\\.\\.([-+]?\\d+(?:\\.\\d+)?)`).exec(usage);
    const values = list ? offeredValues.split(/[|,]/).map(value => value.trim()) : [];
    const numbers = values.map(toNumber).filter((n) => n !== null);
    const isModeOption = value => /^(?:on|off)$/i.test(value)
      || (isMax && MAX_MODES.includes(value.toLowerCase()));
    const manual = sliderManualCommands(usage).includes(command) && (!list || offeredValues === 'textField');
    if (manual && targetRange) {
      if (validThermostatRange(targetRange)) Object.assign(result, targetRange);
      else result.targetError = 'Der eingetragene Sollwertbereich ist ungültig';
    } else if (manual && requireKnownRange) {
      result.targetError = 'Bitte einen Sollwertbereich eintragen';
    } else if (list && offeredValues.startsWith('slider,')) {
      const parts = offeredValues.split(',');
      const [min, step, max] = parts.slice(1).map(toNumber);
      if (parts.length !== 4 || [min, step, max].some(value => value === null
        || value < -999 || value > 999 || Math.abs(value * 10 - Math.round(value * 10)) > 1e-8)
        || step <= 0 || max < min) {
        result.targetError = 'Der angebotene Sollwertbereich wird nicht unterstützt';
      } else {
        Object.assign(result, {min, max, step});
      }
    } else if (list) {
      const ranges = values.map(value => ({
        value,
        match: /^([-+]?\d+(?:\.\d+)?)\.\.([-+]?\d+(?:\.\d+)?)(?:;(\d+(?:\.\d+)?))?$/.exec(value),
      })).filter(item => item.match);
      if (ranges.length) {
        const [rangeOffer] = ranges;
        const [, minText, maxText, stepText] = rangeOffer.match;
        const min = Number(minText);
        const max = Number(maxText);
        const step = stepText === undefined ? TARGET_STEP : Number(stepText);
        if (ranges.length !== 1 || values.some(value => value !== rangeOffer.value && !isModeOption(value))
          || [min, max, step].some(value => value < -999 || value > 999
            || Math.abs(value * 10 - Math.round(value * 10)) > 1e-8)
          || step <= 0 || max < min) {
          result.targetError = 'Der angebotene Sollwertbereich wird nicht unterstützt';
        } else {
          Object.assign(result, {min, max, step});
        }
      } else if (!numbers.length || values.some(value => toNumber(value) === null && !isModeOption(value))
        || numbers.some(n => n < -999 || n > 999 || Math.abs(n * 10 - Math.round(n * 10)) > 1e-8)) {
        result.targetError = 'Die angebotenen Sollwerte werden nicht unterstützt';
      } else {
        result.values = [...new Set(numbers)].sort((a, b) => a - b);
      }
    }
    if (result.values.length) {
      result.min = Math.min(...numbers);
      result.max = Math.max(...numbers);
    } else if (!isMax && !list && range) {
      result.min = Number.parseFloat(range[1]);
      result.max = Number.parseFloat(range[2]);
    }
  }
  if (isMax) {
    if (hasCommand(usage, 'desiredTemperature')) {
      result.modeCommand = 'desiredTemperature';
      result.modeDevice = device.name;
      result.modes = MAX_MODES;
    }
  } else {
    // controlMode kann am Hauptdevice oder am Kanal liegen.
    for (const item of [device, ...(Array.isArray(group) ? group : [])]) {
      const match = /\bcontrolMode(?:\s+\(([^)]*)\)|:([A-Za-z0-9_|,-]+))/.exec(item.sets || '');
      if (match) {
        result.modeCommand = 'controlMode';
        result.modeDevice = item.name;
        result.modes = (match[1] || match[2]).split(/[|,]/).filter((mode) => Object.hasOwn(MODE_LABELS, mode));
        break;
      }
    }
  }
  return result;
}

function explicitModeControl(group, deviceName, command, targetReading) {
  const device = group?.find(item => item.name === deviceName);
  if (!device) return {modes:[], modeCommand:'', modeDevice:''};
  if (!command) return thermostatControl([device], targetReading, '', device.name);
  const match = new RegExp(`(?:^|\\s)${escapeRegExp(command)}(?:\\s+\\(([^)]*)\\)|:([^\\s]+))`).exec(device.sets || '');
  const modes = match ? (match[1] || match[2]).split(/[|,]/)
    .filter(mode => /^[A-Za-z][A-Za-z0-9_.+-]{0,31}$/.test(mode) && !/^(?:noArg|slider)$/i.test(mode)) : [];
  return {modes, modeCommand:modes.length ? command : '', modeDevice:modes.length ? device.name : ''};
}

class FHEMCMSThermostat extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.widgetConfig = null;
    this.snapshot = null;
    this.services = null;
    this.devices = [];
    this.readingDevices = {};
    this.visibleValveKeys = new Set(['valve']);
    this.valveOrder = ['valve'];
    this.targetDevice = '';
    this.modeDevice = '';
    this.isNew = false;
    this.sendTimer = null;
    this.pending = false;
    this.sent = null;
    this.modePending = false;
    this.control = null;
    this.staleSince = null;
  }

  connectedCallback() {
    if (this.shadowRoot.childElementCount > 0) {
      return;
    }
    this.shadowRoot.innerHTML = `
      <style>
        [data-title] { text-align: var(--cms-widget-title-align, left); width: 100%; min-width: 0; flex: 1; }
        :host { display: block; min-width: 0; min-height: 0; }
        * { box-sizing: border-box; }
        .tile { position: relative; height: 100%; overflow: hidden; container-type: size; border: 1px solid var(--cms-frame, #7f8c84);
          border-radius: 1.4rem; background: var(--cms-surface, #202e27); }
        /* Der Inhalt ist rund 10,4 em hoch und 26 em breit, oben ausgerichtet; die Schrift richtet sich nach der knapperen Seite. */
        .body { height: 100%; display: flex; flex-direction: column; justify-content: flex-start;
          font-size: max(4px, min(9.2cqh, 3.6cqw)); }
        header { align-self: stretch; display: flex; align-items: center; justify-content: space-between; gap: 0.4rem;
          padding: 0.4em 1.6rem 0 1.3em; flex: none; }
        h3 { margin: 0; font-size: 1.05em; font-weight: 400; color: var(--cms-muted, #a5c9b2);
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        button {
          font: inherit; color: inherit; cursor: pointer;
          border: 1px solid var(--cms-border, #43564a); border-radius: 0.4rem;
          background: var(--cms-surface-raised, #2a3b32); padding: 0.35rem 0.7rem;
        }
        button:hover { background: var(--cms-surface-hover, #34493e); }
        button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--cms-accent, #8fd0a8); outline-offset: 2px; }
        .icon { position: absolute; top: 0.2rem; right: 0.3rem; padding: 0 0.35em; line-height: 1.4; font-size: 0.75rem; z-index: 1; }
        :host([view-only]) [data-open-config] { display: none; }
        .boxes { align-self: stretch; margin: 0.4em 0 0; display: grid; grid-template-columns: 1fr 1fr; gap: 0.6em; padding: 0 1em; }
        .box { border: 1px solid var(--cms-border-subtle, #3a4d42); border-radius: 0.2rem; background: var(--cms-tile-inset, #1a261f); min-width: 0; min-height: 0;
          padding: 0.3em 0.6em 0.4em; display: flex; flex-direction: column; gap: 0.15em; overflow: hidden; }
        .label { color: var(--cms-muted, #a5c9b2); font-size: 0.78em; letter-spacing: 0.05em; text-transform: uppercase; white-space: nowrap;
          overflow: hidden; text-overflow: clip; }
        .num { font-size: 1.9em; font-weight: 700; line-height: 1.05; white-space: nowrap; }
        .unit { font-size: 0.55em; font-weight: 400; color: var(--cms-muted, #a5c9b2); margin-left: 0.2em; }
        input[type="range"] { -webkit-appearance: none; appearance: none; display: block; width: 100%; margin: 0.15em 0 0; padding: 0; height: 1.2em; background: transparent; }
        input[type="range"]::-webkit-slider-runnable-track { height: 0.35em; border-radius: 0.2em; background: linear-gradient(90deg, var(--cms-accent, #8fd0a8) var(--fill, 50%), var(--cms-track, #4a5750) var(--fill, 50%)); }
        input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 1em; height: 1em; margin-top: -0.325em; border: 0; border-radius: 50%; background: var(--cms-accent, #8fd0a8); }
        input[type="range"]::-moz-range-track { height: 0.35em; border-radius: 0.2em; background: var(--cms-track, #4a5750); }
        input[type="range"]::-moz-range-progress { height: 0.35em; border-radius: 0.2em; background: var(--cms-accent, #8fd0a8); }
        input[type="range"]::-moz-range-thumb { width: 1em; height: 1em; border: 0; border-radius: 50%; background: var(--cms-accent, #8fd0a8); }
        .hint { margin: 0; color: var(--cms-muted, #a5c9b2); font-size: 0.8rem; }
        .foot { display: flex; align-self: stretch; align-items: center; gap: 0.6em; flex-wrap: nowrap; padding: 0 1em 0.8em; margin-top: 0.5em; flex: none; }
        .foot select { width: auto; flex: none; max-width: 15em; height: 2.1em; padding: 0.1em 0.75em; border: 1px solid var(--cms-border, #43564a); border-radius: 0.5em; color: inherit; font-size: 0.8em; font-family: inherit; background: var(--cms-surface-raised, #2a3b32); }
        .foot [data-mode]:empty, .foot [data-mode-select][hidden], .valve[hidden], .batt:empty { display: none; }
        .valve { flex: 1; min-width: 3em; position: relative; height: 1.7em; border: 1px solid var(--cms-border-subtle, #3a4d42);
          background: linear-gradient(90deg, #2b7bc0, #2f9b8a 50%, #7a2b3b); display: grid; place-items: center; }
        .valve span.pct { font-weight: 700; font-size: 0.7em; z-index: 1; }
        .marker { position: absolute; top: 0; bottom: 0; width: 0.2em; background: #fff; }
        .valves { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 14em), 1fr));
          grid-auto-rows:minmax(0, 1fr); gap:.25em; max-height:30cqh; min-height:0; overflow:hidden;
          font-size:clamp(4px, calc(30cqh / var(--valve-count, 1)), 1rem); line-height:1.1; }
        .valve-item { display:grid; grid-template-columns:minmax(0, 1fr) minmax(3em, 1fr);
          align-items:center; gap:.3em; min-width:0; min-height:0; overflow:hidden; }
        .valve-name { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2;
          font-size:.8em; line-height:1.1; max-height:2.2em; overflow:hidden; overflow-wrap:anywhere; }
        .valves .valve { height:1.6em; min-width:0; max-height:100%; }
        .batt { display: inline-flex; align-items: center; gap: 0.3em; white-space: nowrap; }
        .batt .battery-icon { width: 1.6em; height: 1.2em; background: currentColor;
          -webkit-mask: var(--icon-url) center / contain no-repeat; mask: var(--icon-url) center / contain no-repeat; }
        .status { margin: 0; padding: 0 0.8em 0.3em; min-height: 0; font-size: 0.8em; color: var(--cms-muted, #a5c9b2); flex: none; }
        .status:empty { display: none; }
        .status[data-error] { color: var(--cms-danger, #ffb4a8); }
        .tile[data-stale] { opacity: 0.65; border-style: dashed; }
        /* Hohe, schmale Kacheln: Boxen untereinander mit gleichmäßig verteiltem Restplatz (untere Zeile am Kachelende), Schrift richtet sich nach dem einspaltigen Inhalt (ca. 15 em hoch, 16 em breit; zweispaltig 10,6 em hoch, 26 em breit). */
        @container (aspect-ratio < 1.7) { .body { font-size: max(4px, min(6.5cqh, 5.8cqw)); } .boxes { grid-template-columns: 1fr; grid-template-rows: auto auto; flex: 0 1 auto; align-content: start; margin-top: 0; } }
        /* Je kleiner die Kachel, desto weniger Inhalt: erst Status, dann Batterie, Ventil und Modus, zuletzt der Schieber. */
        @container (max-width: 13rem) { .batt { display: none; } }
        @container (max-height: 6.5rem) { .foot, .status { display: none; } }
        @container (max-height: 4.8rem) { [data-slider], .box .label { display: none; } }
        @container (max-height: 4.4rem) { header { display: none; } }
        @container (max-width: 9rem) { .boxes { grid-template-columns: 1fr; } .box.ist { display: none; } [data-open-config] { display: none; } }
        dialog { border: 1px solid var(--cms-border, #43564a); border-radius: 1rem; background: var(--cms-surface, #202e27); color: var(--cms-text, #edf4ef);
          padding: 1.25rem; width: min(92vw, 32rem); }
        dialog::backdrop { background: var(--cms-backdrop, rgb(0 0 0 / 0.6)); }
        form, .picker-body { display: grid; gap: 0.75rem; }
        ${dialogGroupStyles}
        .device-row { display: grid; grid-template-columns: 1fr auto; gap: 0.5rem; }
        dialog.picker { width: min(94vw, 44rem); }
        .picker-list { max-height: 50vh; overflow: auto; border: 1px solid var(--cms-border, #43564a); border-radius: 0.5rem; }
        .picker-list table { width: 100%; border-collapse: collapse; font-size: 0.9rem; table-layout: fixed; }
        .picker-list th:nth-child(1) { width: 26%; }
        .picker-list th:nth-child(2) { width: 22%; }
        .picker-list th:nth-child(3) { width: 14%; }
        .picker-list th:nth-child(4) { width: 20%; }
        .picker-list td { overflow-wrap: anywhere; }
        .picker-info { margin: 0; min-height: 1.2em; font-size: 0.85rem; color: var(--cms-muted, #a5c9b2); }
        .picker-list th { position: sticky; top: 0; background: var(--cms-bg, #17211d); text-align: left; color: var(--cms-muted, #a5c9b2); }
        .picker-list tr.filters th { top: 2.1rem; padding-top: 0; font-weight: normal; }
        .picker-list tr.filters input { padding: 0.25rem 0.4rem; font-size: 0.8rem; }
        .picker-list td.dim { color: var(--cms-muted, #a5c9b2); }
        .picker-list th, .picker-list td { padding: 0.4rem 0.6rem; }
        .picker-list tbody tr { cursor: pointer; border-top: 1px solid var(--cms-border-subtle, #3a4d42); }
        .picker-list tbody tr:hover, .picker-list tbody tr:focus { background: var(--cms-surface-hover, #34493e); outline: none; }
        label { display: grid; gap: 0.25rem; font-size: 0.9rem; }
        input, select { font: inherit; color: inherit; background: var(--cms-bg, #17211d);
          border: 1px solid var(--cms-border, #43564a); border-radius: 0.5rem; padding: 0.4rem 0.5rem; width: 100%; }
        fieldset { border: 1px solid var(--cms-border, #43564a); border-radius: 0.75rem; padding: 0.75rem;
          display: grid; gap: 0.75rem; margin: 0; }
        legend { color: var(--cms-muted, #a5c9b2); font-size: 0.8rem; }
        .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: flex-end; }
        .source-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem; }
        .source-row button { min-width: 48px; min-height: 48px; }
        .source-row[data-valve-controls] { grid-template-columns:minmax(0, 1fr) repeat(3, 48px); }
        .valve-fields { display:grid; gap:.75rem; min-width:0; }
        .range-fields { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:0.5rem; }
        .advanced-fields { display: grid; gap: 0.75rem; min-width: 0; }
        .config-mode { display: flex; flex-wrap: wrap; gap: 0.5rem; border: 0; padding: 0; }
        .config-mode label { display: flex; align-items: center; gap: 0.35rem; min-height: 48px; }
        .config-mode input { width: auto; }
        [hidden] { display: none !important; }
        .danger { margin-right: auto; border-color: var(--cms-danger-border, #7f3b33); }
        .error { margin: 0; color: var(--cms-danger, #ffb4a8); min-height: 1.2em; }
        /* Einheitliche Auswahllisten: eigener Pfeil statt Systemdarstellung (Safari). */
        select { appearance: none; -webkit-appearance: none;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%238a9a8f' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E");
          background-repeat: no-repeat; background-position: right 0.5em center; background-size: 0.65em;
          padding-right: 1.6em; }
        ${widgetDesignCss}
        .tile .body { height:100%; min-height:0; max-height:100%; overflow:hidden; flex:1;
          gap:clamp(4px, 1.4cqh, 10px); font-size:1em; }
        .tile .boxes { margin: 0; padding: 0; gap: 14px;
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
          flex:0 1 auto; min-height:0; align-content:start; }
        .tile .box { ${detailCardCss} gap:clamp(2px, 1cqh, 8px); min-height:0; overflow:hidden; }
        .tile .label { font-size:clamp(.65rem, 6cqh, 1.125em); color: inherit; opacity: .85;
          letter-spacing: normal; text-transform: none; white-space: normal; }
        .tile .num { font-size:clamp(1rem, min(9cqh, 22cqw), 3em); font-weight:800; white-space:nowrap; }
        .tile .ist .num { color: #3b82f6; }
        .tile .soll .num { color: #f59e0b; }
        .tile .unit { color: inherit; }
        .tile .foot { padding: 0; margin: 0; flex-wrap: wrap; font-size: 1em; }
        .tile .valve span.pct { font-size: 1em; }
        .tile .foot select { min-height:48px; min-width:0; max-width:100%; font:inherit;
          font-size:clamp(.75rem, 4cqh, 1rem); }
        .tile .humidity { display:inline-flex; align-items:baseline; gap:.4em; width:max-content; max-width:100%;
          padding:.2em .55em; border:1px solid var(--cms-border-subtle, #3a4d42); border-radius:999px;
          background:var(--cms-surface-raised, #2a3b32); color:var(--cms-muted, #a5c9b2);
          font-size:clamp(.9rem, 6cqh, 1.25rem); line-height:1.3; font-variant-numeric:tabular-nums; }
        .tile .humidity-label { font-size:.78em; font-weight:500; }
        .tile .humidity-value { color:var(--cms-text, #edf4ef); font-weight:650; }
        .tile .status { padding: 0; font-size: 1em; }
        .tile input[type="range"] { min-height: 48px; }
      </style>
      <article class="tile" data-tile>
        <div class="body">
          <header>
            <h3 data-title></h3>
            <button type="button" class="icon" data-open-config title="Widget konfigurieren" aria-label="Kachel konfigurieren">⚙</button>
          </header>
          <div class="boxes">
            <div class="box ist">
              <div class="label">Isttemperatur</div>
              <div class="num"><span data-actual>–</span><span class="unit" data-actual-unit></span></div>
              <span class="humidity" data-humidity hidden aria-label="Luftfeuchtigkeit">
                <span class="humidity-label">Luftfeuchte</span><span class="humidity-value" data-humidity-value>–</span>
              </span>
            </div>
            <div class="box soll">
              <div class="label is-soll">Solltemperatur</div>
              <div class="num"><span data-target-out>–</span><span class="unit" data-target-unit></span></div>
              <input id="slider" type="range" data-slider aria-label="Solltemperatur" min="${TARGET_MIN}" max="${TARGET_MAX}" step="${TARGET_STEP}" disabled>
            </div>
          </div>
          <div class="valves" data-valves hidden></div>
          <div class="foot">
            <select data-mode-select aria-label="Betriebsart" hidden></select>
            <span data-mode></span>
            <span class="batt" data-battery></span>
          </div>
          <p class="status" role="status" data-status></p>
        </div>
      </article>
      <dialog data-dialog data-thermostat-layout aria-labelledby="dialog-title">
        <form method="dialog" data-form novalidate>
          <h3 id="dialog-title">Thermostat-Kachel konfigurieren</h3>
          <details class="config-group" open><summary>Allgemein</summary>
            <div class="config-group-fields">
              <label>Titel (optional)<input name="title" maxlength="64" autocomplete="off"></label>
              ${titleVisibilityField}
            </div>
          </details>
          <details class="config-group" open><summary>Datenquelle und Temperaturwerte</summary>
            <div class="config-group-fields">
              <label>FHEM-Device
                <span class="device-row">
                  <input name="device" maxlength="128" autocomplete="off" readonly required placeholder="Noch kein Device gewählt">
                  <button type="button" data-pick-device>Auswählen …</button>
                </span>
              </label>
              <span class="hint" data-device-alias></span>
              <fieldset class="config-mode"><legend>Konfiguration</legend>
                <label><input type="radio" name="configMode" value="standard" checked> Standard</label>
                <label><input type="radio" name="configMode" value="advanced"> Erweitert</label>
              </fieldset>
              <p class="hint" data-standard-summary></p>
              <div class="advanced-fields" data-advanced hidden>
                <fieldset data-readings><legend>Quellen</legend></fieldset>
                <button type="button" data-add-valve>Ventil hinzufügen</button>
                <label>FHEM-Set-Befehl für Solltemperatur (Steuerung)
                  <span class="source-row"><input name="targetControl" readonly placeholder="Automatisch anhand des Soll-Readings">
                    <button type="button" data-clear-target-device aria-label="Set-Device zurücksetzen" title="Set-Device zurücksetzen">×</button></span>
                  <input name="targetDevice" type="hidden">
                  <select name="targetCommand" hidden><option value="">Automatisch passend zum Soll-Reading</option></select>
                </label>
                <fieldset><legend>Manueller Sollwertbereich (optional)</legend>
                  <div class="range-fields">
                    <label>Minimum<input name="targetMin" type="number" min="-999" max="999" step="0.1" placeholder="°C"></label>
                    <label>Maximum<input name="targetMax" type="number" min="-999" max="999" step="0.1" placeholder="°C"></label>
                    <label>Schritt<input name="targetStep" type="number" min="0.1" max="999" step="0.1" placeholder="°C"></label>
                  </div>
                </fieldset>
                <label>FHEM-Set-Befehl für Betriebsart (Steuerung)
                  <span class="source-row"><input name="modeControl" readonly placeholder="Automatisch">
                    <button type="button" data-clear-mode-device aria-label="Betriebsart-Device zurücksetzen" title="Betriebsart-Device zurücksetzen">×</button></span>
                  <input name="modeDevice" type="hidden">
                  <select name="modeCommand" hidden><option value="">Automatisch</option></select>
                </label>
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
      <dialog data-picker aria-labelledby="picker-title" class="picker">
        <div class="picker-body">
          <h3 id="picker-title">Device auswählen</h3>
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
          <p class="picker-info" data-picker-info></p>
          <div class="actions"><button type="button" data-picker-cancel>Abbrechen</button></div>
        </div>
      </dialog>
    `;

    this.buildDialogFields();
    this.buildValveDisplay();
    this.shadowRoot.querySelector('[data-add-valve]').addEventListener('click', () => this.addValve());
    this.shadowRoot.querySelector('[name="reading-target"]').addEventListener('change', () => {
      const selected = this.targetDevice ? this.shadowRoot.querySelector('[name="targetCommand"]').value : '';
      this.fillTargetCommands(selected);
    });
    this.suggestionTracker = createManualFieldTracker(this.shadowRoot.querySelector('[data-form]'));
    for (const radio of this.shadowRoot.querySelectorAll('[name="configMode"]')) {
      radio.addEventListener('change', () => this.switchConfigMode());
    }
    this.shadowRoot.querySelector('[name="targetControl"]').addEventListener('click', () => this.pickControlDevice('target'));
    this.shadowRoot.querySelector('[name="modeControl"]').addEventListener('click', () => this.pickControlDevice('mode'));
    for (const input of this.shadowRoot.querySelectorAll('[name="targetControl"], [name="modeControl"]')) {
      this.bindPickerKeyboard(input);
    }
    this.shadowRoot.querySelector('[data-clear-target-device]').addEventListener('click', () => {
      const modeCommand = this.shadowRoot.querySelector('[name="modeCommand"]').value;
      this.targetDevice = '';
      this.fillTargetCommands();
      this.fillModeCommands(this.modeDevice ? modeCommand : '');
      this.updateSourceFields();
      this.shadowRoot.querySelector('[data-form]').dispatchEvent(new Event('input', {bubbles:true}));
    });
    this.shadowRoot.querySelector('[data-clear-mode-device]').addEventListener('click', () => {
      this.modeDevice = '';
      this.fillModeCommands();
      this.updateSourceFields();
      this.shadowRoot.querySelector('[data-form]').dispatchEvent(new Event('input', {bubbles:true}));
    });
    this.shadowRoot.querySelector('[data-open-config]').addEventListener('click', () => this.openConfig());
    this.shadowRoot.querySelector('[data-slider]').addEventListener('input', () => this.onSliderInput());
    this.shadowRoot.querySelector('[data-mode-select]').addEventListener('change', () => this.onModeChange());
    this.shadowRoot.querySelector('[data-cancel]').addEventListener('click', () => this.closeDialog(true));
    this.shadowRoot.querySelector('[data-delete]').addEventListener('click', () => this.onDelete());
    this.shadowRoot.querySelector('[data-form]').addEventListener('submit', (event) => {
      event.preventDefault();
      this.onSave();
    });
    this.shadowRoot.querySelector('[data-dialog]').addEventListener('cancel', () => this.closeDialog(true));
    this.shadowRoot.querySelector('[data-dialog]').addEventListener('close', () => {
      if (!this.shadowRoot.querySelector('[data-dialog]').open) {
        this.targetPickerAbort?.abort();
      }
    });
    this.shadowRoot.querySelector('[data-pick-device]').addEventListener('click', () => this.openPicker());
    this.shadowRoot.querySelector('input[name="device"]').addEventListener('click', () => this.openPicker());
    this.shadowRoot.querySelector('[data-picker-cancel]').addEventListener('click', () => this.closePicker());
    this.shadowRoot.querySelector('[data-picker-search]').addEventListener('input', () => this.renderPickerRows());
    for (const filter of this.shadowRoot.querySelectorAll('[data-picker-filter]')) {
      filter.addEventListener('input', () => this.renderPickerRows());
    }
    this.render();
  }

  disconnectedCallback() {
    window.clearTimeout(this.sendTimer);
    this.targetPickerAbort?.abort();
    this.readingPickerAbort?.abort();
  }

  set config(value) {
    this.widgetConfig = value;
    this.render();
  }

  get config() {
    return this.widgetConfig;
  }

  set data(value) {
    this.snapshot = value || null;
    this.render();
  }

  // Zeitpunkt des letzten erfolgreichen Abrufs, solange die Anzeige veraltet ist; sonst null.
  set stale(since) {
    this.staleSince = since || null;
    const tile = this.shadowRoot.querySelector('.tile');
    if (!tile) {
      return;
    }
    tile.toggleAttribute('data-stale', this.staleSince !== null);
    this.render();
  }

  buildDialogFields() {
    const readings = this.shadowRoot.querySelector('[data-readings]');
    const valveFields = document.createElement('div');
    valveFields.className = 'valve-fields';
    valveFields.dataset.valveFields = '';
    for (const field of FIELDS) {
      const label = document.createElement('label');
      label.append(field.label);
      const isValve = THERMOSTAT_VALVE_KEYS.includes(field.key);
      if (isValve) label.dataset.valveField = field.key;
      const select = document.createElement('select');
      select.name = `reading-${field.key}`;
      select.required = field.required;
      select.hidden = true;
      const row = document.createElement('span');
      row.className = 'source-row';
      if (isValve) row.dataset.valveControls = '';
      const input = document.createElement('input');
      input.name = `source-${field.key}`;
      input.readOnly = true;
      input.placeholder = field.required ? 'Device und Reading auswählen' : 'Nicht anzeigen';
      input.addEventListener('click', () => this.pickReadingSource(field));
      this.bindPickerKeyboard(input);
      row.append(input);
      if (!field.required) {
        const clear = document.createElement('button');
        clear.type = 'button';
        clear.textContent = '×';
        clear.title = isValve ? `${field.label} aus dem Widget entfernen`
          : `${field.label} aus der Anzeige entfernen`;
        clear.setAttribute('aria-label', clear.title);
        clear.addEventListener('click', () => {
          select.value = '';
          delete this.readingDevices[field.key];
          if (isValve) {
            this.visibleValveKeys.delete(field.key);
            this.valveOrder = this.valveOrder.filter(key => key !== field.key);
            this.shadowRoot.querySelector(`[name="valve-label-${field.key}"]`).value = '';
            this.syncValveFields();
          }
          select.dispatchEvent(new Event('change', {bubbles:true}));
          this.updateSourceFields();
        });
        row.append(clear);
      }
      if (isValve) {
        for (const [direction, symbol, labelText] of [[-1,'↑','nach oben'], [1,'↓','nach unten']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = symbol;
          button.dataset[direction < 0 ? 'valveUp' : 'valveDown'] = field.key;
          button.title = `${field.label} ${labelText} verschieben`;
          button.setAttribute('aria-label', button.title);
          button.addEventListener('click', () => this.moveValve(field.key, direction));
          row.append(button);
        }
      }
      select.addEventListener('change', () => this.updateSourceFields());
      label.append(row, select);
      if (isValve) {
        const valveLabel = document.createElement('input');
        valveLabel.name = `valve-label-${field.key}`;
        valveLabel.maxLength = 64;
        valveLabel.placeholder = 'Beschriftung (optional: Device-Alias)';
        valveLabel.setAttribute('aria-label', `${field.label} beschriften`);
        label.append(valveLabel);
      }
      if (isValve) {
        if (!valveFields.isConnected) readings.append(valveFields);
        valveFields.append(label);
      } else readings.append(label);
    }
    valveFields.append(this.shadowRoot.querySelector('[data-add-valve]'));
  }

  buildValveDisplay() {
    const container = this.shadowRoot.querySelector('[data-valves]');
    for (const key of THERMOSTAT_VALVE_KEYS) {
      const item = document.createElement('div');
      item.className = 'valve-item';
      item.dataset.valveItem = key;
      item.hidden = true;
      const name = document.createElement('span');
      name.className = 'valve-name';
      const bar = document.createElement('div');
      bar.className = 'valve';
      bar.setAttribute(`data-${key}`, '');
      const percent = document.createElement('span');
      percent.className = 'pct';
      const marker = document.createElement('span');
      marker.className = 'marker';
      if (key === 'valve') {
        percent.setAttribute('data-valve-text', '');
        marker.setAttribute('data-valve-marker', '');
      }
      bar.append(percent, marker);
      item.append(name, bar);
      container.append(item);
    }
  }

  syncValveFields() {
    const fields = this.shadowRoot.querySelector('[data-valve-fields]');
    const add = this.shadowRoot.querySelector('[data-add-valve]');
    const order = [...this.valveOrder, ...THERMOSTAT_VALVE_KEYS.filter(key => !this.valveOrder.includes(key))];
    for (const key of order) {
      const field = this.shadowRoot.querySelector(`[data-valve-field="${key}"]`);
      field.hidden = !this.visibleValveKeys.has(key);
      fields.insertBefore(field, add);
      const index = this.valveOrder.indexOf(key);
      field.querySelector('[data-valve-up]').disabled = index <= 0;
      field.querySelector('[data-valve-down]').disabled = index < 0 || index === this.valveOrder.length - 1;
    }
    add.disabled = this.visibleValveKeys.size >= THERMOSTAT_VALVE_KEYS.length;
  }

  addValve() {
    const key = THERMOSTAT_VALVE_KEYS.find(item => !this.visibleValveKeys.has(item));
    if (!key) return;
    this.visibleValveKeys.add(key);
    this.valveOrder.push(key);
    this.syncValveFields();
    const form = this.shadowRoot.querySelector('[data-form]');
    form.elements[`source-${key}`].focus();
    form.dispatchEvent(new Event('input', {bubbles:true}));
  }

  moveValve(key, direction) {
    const index = this.valveOrder.indexOf(key);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= this.valveOrder.length) return;
    [this.valveOrder[index], this.valveOrder[next]] = [this.valveOrder[next], this.valveOrder[index]];
    this.syncValveFields();
    this.shadowRoot.querySelector(`[data-valve-${direction < 0 ? 'up' : 'down'}="${key}"]`)?.focus();
    this.shadowRoot.querySelector('[data-form]').dispatchEvent(new Event('input', {bubbles:true}));
  }

  render() {
    const root = this.shadowRoot;
    if (!root || !root.querySelector('[data-title]') || !this.widgetConfig) {
      return;
    }

    const config = this.widgetConfig;
    const group = this.snapshot;
    const read = (field) => {
      const found = lookupReading(readingGroup(group, config, field), config.readings[field]);
      return found ? found.value : undefined;
    };
    const alias = (group && group[0].alias) || '';
    root.querySelector('[data-title]').textContent = config.showTitle === false ? ''
      : config.title || alias || config.device || 'Thermostat';

    const actualRaw = read('actual');
    const actual = toNumber(actualRaw);
    root.querySelector('[data-actual]').textContent = actual === null
      ? (actualRaw !== undefined && actualRaw !== '' ? actualRaw : '–')
      : actual.toFixed(1);
    root.querySelector('[data-actual-unit]').textContent = actual === null ? '' : '°C';

    const slider = root.querySelector('[data-slider]');
    const output = root.querySelector('[data-target-out]');
    const unit = root.querySelector('[data-target-unit]');
    const targetRaw = read('target');
    const target = toNumber(targetRaw);
    const controlGroup = config.targetDevice ? group?.sourceGroups?.get(config.targetDevice)
      : readingGroup(group, config, 'target');
    const control = thermostatControl(controlGroup, config.readings.target, config.targetCommand, config.targetDevice,
      config.targetRange, Boolean(config.targetDevice || config.readingDevices?.target));
    if (config.modeDevice || config.modeCommand) {
      const name = config.modeDevice || control.modeDevice || config.targetDevice || config.device;
      const modeGroup = name === config.device ? group : group?.sourceGroups?.get(name);
      const modeControl = explicitModeControl(modeGroup, name, config.modeCommand, config.readings.target);
      control.modes = modeControl.modes;
      control.modeCommand = modeControl.modeCommand;
      control.modeDevice = modeControl.modeDevice;
    } else if (config.targetDevice && group && !control.modes.length) {
      const readings = Object.assign({}, ...group.map(device => device.readings));
      const modeTarget = Object.hasOwn(readings, config.readings.target) ? config.readings.target
        : suggestedReading(readings, 'thermostat.target');
      const modeControl = thermostatControl(group, modeTarget, '');
      control.modes = modeControl.modes;
      control.modeCommand = modeControl.modeCommand;
      control.modeDevice = modeControl.modeDevice;
    }
    this.control = control;
    slider.min = String(control.values.length ? 0 : control.min);
    slider.max = String(control.values.length ? control.values.length - 1 : control.max);
    slider.step = String(control.values.length ? 1 : control.step);
    slider.disabled = !this.services || !this.snapshot || !control.device || target === null || Boolean(this.staleSince) || Boolean(control.targetError);
    if (this.sent && (target === this.sent.value || Date.now() > this.sent.until)) {
      this.sent = null;
      this.setStatus('');
    }
    slider.setAttribute('aria-busy', String(this.pending || Boolean(this.sent)));
    if (!this.pending) {
      if (this.sent) {
        slider.value = String(control.values.length ? control.values.indexOf(this.sent.value) : this.sent.value);
        output.textContent = this.sent.value.toFixed(1);
        unit.textContent = '°C';
      } else if (target === null) {
        output.textContent = targetRaw !== undefined && targetRaw !== '' ? targetRaw : '–';
        unit.textContent = '';
      } else {
        slider.value = String(control.values.length
          ? control.values.reduce((best, value, index) =>
            Math.abs(value - target) < Math.abs(control.values[best] - target) ? index : best, 0)
          : Math.min(control.max, Math.max(control.min, target)));
        output.textContent = target.toFixed(1);
        unit.textContent = '°C';
      }
    }
    this.paintSlider(slider);

    const modeValue = read('mode');
    const modeDisplay = thermostatMode(modeValue);
    const select = root.querySelector('[data-mode-select]');
    const modeText = root.querySelector('[data-mode]');
    const canSetMode = Boolean(this.services) && control.modes.length > 0 && !this.staleSince;
    select.hidden = !canSetMode;
    if (canSetMode) {
      if (!this.modePending && this.shadowRoot.activeElement !== select) {
        const options = control.modes.map((mode) => {
          const option = document.createElement('option');
          option.value = mode;
          option.textContent = MODE_LABELS[mode] || mode;
          return option;
        });
        if (!control.modes.includes(modeValue)) {
          const unknown = document.createElement('option');
          unknown.value = '';
          unknown.textContent = modeDisplay.text || 'Betriebsart …';
          unknown.disabled = true;
          options.unshift(unknown);
        }
        select.replaceChildren(...options);
        select.value = control.modes.includes(modeValue) ? modeValue : '';
      }
      select.setAttribute('aria-label', modeDisplay.pending ? 'Betriebsart, Bestätigung ausstehend' : 'Betriebsart');
      modeText.textContent = '';
    } else {
      modeText.textContent = config.readings.mode ? modeDisplay.text : '';
      modeText.setAttribute('aria-label', modeDisplay.pending ? `${modeDisplay.text}, Bestätigung ausstehend` : modeDisplay.text);
    }
    const battery = config.readings.battery ? read('battery') : undefined;
    const batteryBox = root.querySelector('[data-battery]');
    batteryBox.replaceChildren();
    if (config.readings.battery) {
      const icon = document.createElement('span');
      icon.className = 'battery-icon';
      icon.setAttribute('aria-hidden', 'true');
      const url = automaticWidgetIcon({type:'smart-card', variant:'battery', reading:config.readings.battery}, battery);
      icon.style.setProperty('--icon-url', `url("${url}")`);
      const status = batteryStatus(battery, config.readings.battery);
      batteryBox.append(icon, document.createTextNode(battery === undefined || battery === '' ? 'Unbekannt' : String(battery)));
      batteryBox.title = `Batterie: ${status}`;
    }

    const humidityBox = root.querySelector('[data-humidity]');
    const humidity = climateValue(read('humidity'), 'humidity');
    humidityBox.hidden = !config.readings.humidity;
    root.querySelector('[data-humidity-value]').textContent = humidity === '–' ? '–' : `${humidity} %`;
    humidityBox.setAttribute('aria-label', `Luftfeuchtigkeit: ${humidity === '–' ? 'unbekannt' : `${humidity} Prozent`}`);

    let hasValve = false;
    root.querySelector('.tile').style.setProperty('--valve-count', String(Math.max(1, thermostatValveOrder(config).length)));
    const valveContainer = root.querySelector('[data-valves]');
    const orderedValves = thermostatValveOrder(config);
    const allValves = [...orderedValves, ...THERMOSTAT_VALVE_KEYS.filter(key => !orderedValves.includes(key))];
    if ([...valveContainer.children].some((item, index) => item.dataset.valveItem !== allValves[index])) {
      valveContainer.replaceChildren(...allValves.map(key => root.querySelector(`[data-valve-item="${key}"]`)));
    }
    for (const field of THERMOSTAT_VALVE_KEYS) {
      const item = root.querySelector(`[data-valve-item="${field}"]`);
      if (!config.readings[field]) {
        item.hidden = true;
        continue;
      }
      const sourceGroup = readingGroup(group, config, field);
      const found = lookupReading(sourceGroup, config.readings[field]);
      const raw = found?.value;
      const valve = toNumber(raw === undefined ? '' : String(raw).replace('%', '').trim());
      item.hidden = valve === null;
      if (valve !== null) {
        hasValve = true;
        const percent = Math.min(100, Math.max(0, valve));
        const source = sourceGroup?.find(device => device.name === found.device);
        const label = config.valveLabels?.[field] || source?.alias || found.device;
        const name = item.querySelector('.valve-name');
        name.textContent = label;
        name.title = label;
        const box = item.querySelector('.valve');
        box.querySelector('.pct').textContent = `${percent}%`;
        box.querySelector('.marker').style.left = `calc(${percent}% - ${percent / 100 * 0.2}em)`;
        box.setAttribute('aria-label', `${label}: ${percent} %`);
      }
    }
    root.querySelector('[data-valves]').hidden = !hasValve;

    if (control.targetError && !this.pending) {
      this.setStatus(control.targetError, true);
    } else if (this.staleSince && !this.pending) {
      this.setStatus(`Veraltet seit ${new Date(this.staleSince).toLocaleTimeString('de-DE')}`, true);
    } else if (this.snapshot === null && !this.pending) {
      this.setStatus('Keine Daten für dieses Device', true);
    } else if (!this.pending && root.querySelector('[data-status]').hasAttribute('data-error')) {
      this.setStatus('');
    }
  }

  setStatus(message, isError = false) {
    const status = this.shadowRoot.querySelector('[data-status]');
    status.textContent = message;
    status.toggleAttribute('data-error', isError);
  }

  paintSlider(slider) {
    const min = Number.parseFloat(slider.min);
    const max = Number.parseFloat(slider.max);
    const fill = max > min ? ((Number.parseFloat(slider.value) - min) / (max - min)) * 100 : 0;
    slider.style.setProperty('--fill', `${Math.min(100, Math.max(0, fill))}%`);
  }

  onSliderInput() {
    const slider = this.shadowRoot.querySelector('[data-slider]');
    const value = this.control.values.length ? this.control.values[Number(slider.value)] : Number(slider.value);
    this.pendingTarget = {value, device: this.control.device, command: this.control.command};
    this.pending = true;
    slider.setAttribute('aria-busy', 'true');
    this.paintSlider(slider);
    this.shadowRoot.querySelector('[data-target-out]').textContent = value.toFixed(1);
    this.shadowRoot.querySelector('[data-target-unit]').textContent = '°C';
    this.setStatus('');
    window.clearTimeout(this.sendTimer);
    this.sendTimer = window.setTimeout(() => this.sendTarget(), SEND_DELAY_MS);
  }

  async onModeChange() {
    const select = this.shadowRoot.querySelector('[data-mode-select]');
    const control = this.control;
    if (!control || !control.modeCommand || !control.modes.includes(select.value) || this.staleSince || !this.snapshot) {
      return;
    }
    this.modePending = true;
    select.disabled = true;
    select.setAttribute('aria-busy', 'true');
    this.setStatus('');
    try {
      await this.services.setCommand(control.modeDevice, control.modeCommand, select.value);
    } catch (error) {
      this.setStatus(error.message || 'Senden fehlgeschlagen', true);
    } finally {
      select.disabled = false;
      window.setTimeout(() => {
        this.modePending = false;
        select.setAttribute('aria-busy', 'false');
        this.render();
      }, 3000);
    }
  }

  async sendTarget() {
    const slider = this.shadowRoot.querySelector('[data-slider]');
    const pending = this.pendingTarget;
    this.pendingTarget = null;
    const selected = pending ? pending.value
      : this.control.values.length ? this.control.values[Number(slider.value)] : Number(slider.value);
    const value = Number.isFinite(selected) ? selected.toFixed(1) : '';
    try {
      const group = this.widgetConfig.targetDevice
        ? this.snapshot?.sourceGroups?.get(this.widgetConfig.targetDevice)
        : readingGroup(this.snapshot, this.widgetConfig, 'target');
      const found = this.widgetConfig.targetDevice ? null : lookupReading(group, this.widgetConfig.readings.target);
      const source = group?.find(item => item.name === (this.widgetConfig.targetDevice || found?.device));
      const command = this.widgetConfig.targetCommand || thermostatTargetCommand(source, this.widgetConfig.readings.target);
      if (!command) throw new Error('Kein passender Solltemperatur-Befehl verfügbar');
      if (pending && (pending.device !== source?.name || pending.command !== command)) {
        throw new Error('Gerät oder Solltemperatur-Befehl hat sich geändert');
      }
      if (!hasCommand(source?.sets, command) || (source.sets || '').split(/\s+/).includes(`${command}:noArg`)) {
        throw new Error('Kein passender Solltemperatur-Befehl verfügbar');
      }
      if (this.control.targetError || !value || (this.control.values.length && !this.control.values.includes(Number(value)))) {
        throw new Error('Ungültiger Solltemperaturwert');
      }
      if (this.staleSince || !this.snapshot) throw new Error('Keine aktuellen Gerätedaten verfügbar');
      if (!this.control.values.length && (selected < this.control.min || selected > this.control.max
        || Math.abs((selected - this.control.min) / this.control.step
          - Math.round((selected - this.control.min) / this.control.step)) > 1e-7)) {
        throw new Error('Sollwert liegt außerhalb des erlaubten Bereichs');
      }
      await this.services.setTarget(this.widgetConfig, value, source.name, command);
      this.pending = false;
      this.sent = { value: Number.parseFloat(value), until: Date.now() + CONFIRM_WAIT_MS };
    } catch (error) {
      this.pending = false;
      this.render();
      this.setStatus(error.message || 'Senden fehlgeschlagen', true);
      return;
    }
    this.render();
  }

  async openConfig(options = {}) {
    this.isNew = Boolean(options.isNew);
    const dialog = this.shadowRoot.querySelector('[data-dialog]');
    const form = this.shadowRoot.querySelector('[data-form]');
    const config = this.widgetConfig;
    this.suggestionTracker.reset();
    this.readingDevices = {...config.readingDevices};
    this.visibleValveKeys = new Set(THERMOSTAT_VALVE_KEYS.filter(key => config.readings[key]));
    if (!this.visibleValveKeys.size) this.visibleValveKeys.add('valve');
    this.valveOrder = thermostatValveOrder(config);
    if (!this.valveOrder.length) this.valveOrder.push('valve');
    this.syncValveFields();
    for (const key of THERMOSTAT_VALVE_KEYS) {
      form.elements[`valve-label-${key}`].value = config.valveLabels?.[key] || '';
    }
    this.targetDevice = config.targetDevice || '';
    this.modeDevice = config.modeDevice || '';
    this.advancedDraft = null;

    form.elements.title.value = config.title || '';
    form.elements.showTitle.checked = config.showTitle !== false;
    form.elements.device.value = config.device || '';
    for (const [field, name] of [['min','targetMin'], ['max','targetMax'], ['step','targetStep']]) {
      form.elements[name].value = config.targetRange?.[field] ?? '';
    }
    form.elements.configMode.value = Object.keys(this.readingDevices).length || this.targetDevice || this.modeDevice
      || config.targetCommand || config.modeCommand || config.targetRange
      ? 'advanced' : 'standard';
    this.configMode = form.elements.configMode.value;
    this.updateConfigMode();
    this.shadowRoot.querySelector('[data-delete]').hidden = this.isNew;
    this.setDialogError('');
    this.devices = [];
    this.fillReadingOptions(null, config.readings);

    if (!dialog.open) {
      showCmsModal(dialog);
    }

    if (this.services) {
      try {
        this.devices = await (this.services.listAllDevices || this.services.listDevices)();
      } catch (error) {
        this.setDialogError(error.message || 'Geräteliste konnte nicht geladen werden');
      }
    }
    this.showAlias();
    const group = this.groupFor(form.elements.device.value);
    this.fillReadingOptions(group, config.readings);
    this.fillTargetCommands(config.targetCommand || '');
    this.fillModeCommands(config.modeCommand || '');
    const readings = Object.assign({}, ...(group || []).map(device => device.readings));
    const targetSource = group?.find(device => Object.hasOwn(device.readings, config.readings.target));
    const customCommand = config.targetCommand && config.targetCommand !== thermostatTargetCommand(targetSource, config.readings.target);
    if (![...form.querySelectorAll('[name="configMode"]')].some(radio => this.suggestionTracker.isEdited(radio))) {
      const customReading = FIELDS.some(field => config.readings[field.key]
        && config.readings[field.key] !== suggestedReading(readings, `thermostat.${field.key}`));
      form.elements.configMode.value = Object.keys(this.readingDevices).length || this.targetDevice || this.modeDevice
        || config.modeCommand || config.targetRange || customCommand || customReading
        ? 'advanced' : 'standard';
      this.configMode = form.elements.configMode.value;
      this.updateConfigMode();
    }
  }

  showAlias() {
    const name = this.shadowRoot.querySelector('input[name="device"]').value.trim();
    const found = this.findDevice(name);
    this.shadowRoot.querySelector('[data-device-alias]').textContent =
      found && found.alias && found.alias !== name ? `Alias: ${found.alias}` : '';
  }

  bindPickerKeyboard(input) {
    input.setAttribute('aria-haspopup', 'dialog');
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        input.click();
      }
    });
  }

  updateConfigMode() {
    const form = this.shadowRoot.querySelector('[data-form]');
    const advanced = form.elements.configMode.value === 'advanced';
    this.shadowRoot.querySelector('[data-advanced]').hidden = !advanced;
    this.shadowRoot.querySelector('[data-standard-summary]').hidden = advanced;
  }

  switchConfigMode() {
    const form = this.shadowRoot.querySelector('[data-form]');
    const next = form.elements.configMode.value;
    const group = this.groupFor(form.elements.device.value.trim());
    if (next === 'standard' && this.configMode === 'advanced') {
      this.advancedDraft = {readingDevices:{...this.readingDevices}, targetDevice:this.targetDevice,
        modeDevice:this.modeDevice, modeCommand:form.elements.modeCommand.value,
        visibleValveKeys:[...this.visibleValveKeys], valveOrder:[...this.valveOrder],
        valveLabels:Object.fromEntries(THERMOSTAT_VALVE_KEYS.map(key => [key, form.elements[`valve-label-${key}`].value])),
        targetRange:['targetMin', 'targetMax', 'targetStep'].map(name => form.elements[name].value),
        readings:Object.fromEntries(FIELDS.map(field => [field.key, form.elements[`reading-${field.key}`].value])),
        targetCommand:form.elements.targetCommand.value};
      this.readingDevices = {};
      this.visibleValveKeys = new Set(['valve']);
      this.valveOrder = ['valve'];
      this.syncValveFields();
      for (const key of THERMOSTAT_VALVE_KEYS) form.elements[`valve-label-${key}`].value = '';
      this.targetDevice = '';
      this.modeDevice = '';
      for (const name of ['targetMin', 'targetMax', 'targetStep']) form.elements[name].value = '';
      this.suggestionTracker.reset();
      const readings = Object.assign({}, ...(group || []).map(device => device.readings));
      this.fillReadingOptions(group, Object.fromEntries(FIELDS.map(field =>
        [field.key, suggestedReading(readings, `thermostat.${field.key}`)])));
      this.fillTargetCommands();
      this.fillModeCommands();
    } else if (next === 'advanced' && this.advancedDraft) {
      const draft = this.advancedDraft;
      this.readingDevices = {...draft.readingDevices};
      this.visibleValveKeys = new Set(draft.visibleValveKeys);
      this.valveOrder = [...draft.valveOrder];
      this.syncValveFields();
      for (const key of THERMOSTAT_VALVE_KEYS) form.elements[`valve-label-${key}`].value = draft.valveLabels[key] || '';
      this.targetDevice = draft.targetDevice;
      this.modeDevice = draft.modeDevice;
      ['targetMin', 'targetMax', 'targetStep'].forEach((name, index) => { form.elements[name].value = draft.targetRange[index]; });
      this.fillReadingOptions(group, draft.readings);
      for (const field of FIELDS) form.elements[`reading-${field.key}`].dispatchEvent(new Event('change', {bubbles:true}));
      this.fillTargetCommands(draft.targetCommand);
      this.fillModeCommands(draft.modeCommand);
      this.advancedDraft = null;
    }
    this.configMode = next;
    this.updateConfigMode();
    form.dispatchEvent(new Event('input', {bubbles:true}));
  }

  updateSourceFields() {
    const form = this.shadowRoot.querySelector('[data-form]');
    const device = form.elements.device.value.trim();
    for (const field of FIELDS) {
      const reading = form.elements[`reading-${field.key}`].value;
      const source = this.readingDevices[field.key] || device;
      if (THERMOSTAT_VALVE_KEYS.includes(field.key) && !this.visibleValveKeys.has(field.key)) continue;
      const found = lookupReading(this.groupFor(source), reading);
      form.elements[`source-${field.key}`].value = reading ? `${found?.device || source}: ${reading}` : '';
      if (THERMOSTAT_VALVE_KEYS.includes(field.key)) {
        const valveDevice = this.findDevice(found?.device || source);
        const alias = valveDevice?.alias || valveDevice?.name || '';
        form.elements[`valve-label-${field.key}`].placeholder = alias
          ? `Standard: ${alias}` : 'Beschriftung (optional: Device-Alias)';
      }
    }
    form.elements.targetDevice.value = this.targetDevice;
    form.elements.modeDevice.value = this.modeDevice;
    const targetSource = this.targetDevice || this.readingDevices.target || device;
    const targetGroup = this.groupFor(targetSource);
    const targetReading = form.elements['reading-target'].value;
    const targetDevice = this.targetDevice ? this.findDevice(this.targetDevice)
      : targetGroup?.find(item => Object.hasOwn(item.readings, targetReading));
    const targetCommand = form.elements.targetCommand.value || thermostatTargetCommand(targetDevice, targetReading);
    form.elements.targetControl.value = targetCommand ? `${targetDevice?.name || targetSource}: ${targetCommand}` : '';
    const modeSource = this.modeDevice || this.targetDevice || device;
    const modeDevice = this.modeDevice || this.targetDevice ? this.findDevice(modeSource)
      : this.groupFor(modeSource)?.find(item => hasCommand(item.sets, 'controlMode')
        || item.type === 'MAX' && hasCommand(item.sets, 'desiredTemperature'));
    const modeCommand = form.elements.modeCommand.value || (hasCommand(modeDevice?.sets, 'controlMode') ? 'controlMode'
      : modeDevice?.type === 'MAX' && hasCommand(modeDevice.sets, 'desiredTemperature') ? 'desiredTemperature' : '');
    form.elements.modeControl.value = modeCommand ? `${modeDevice?.name || modeSource}: ${modeCommand}` : '';
    const names = ['actual', 'target'].map(field => form.elements[`source-${field}`].value || '–');
    this.shadowRoot.querySelector('[data-standard-summary]').textContent = `Ist: ${names[0]} · Soll: ${names[1]}`;
  }

  async pickReadingSource(field) {
    const form = this.shadowRoot.querySelector('[data-form]');
    const select = form.elements[`reading-${field.key}`];
    const main = form.elements.device.value.trim();
    const device = this.readingDevices[field.key] || main;
    const found = lookupReading(this.groupFor(device), select.value);
    this.readingPickerAbort?.abort();
    const abort = new AbortController();
    this.readingPickerAbort = abort;
    const label = FIELDS.find(item => item.key === field.key)?.label || field.key;
    const result = await openDevicePicker({services:this.services, signal:abort.signal,
      title:`Device und Reading auswählen für ${label}`,
      source:{kind:'reading', device:found?.device || device, value:select.value, allowUnknownReading:true}});
    if (this.readingPickerAbort === abort) this.readingPickerAbort = null;
    if (!result) return;
    if (result.device === main) delete this.readingDevices[field.key];
    else this.readingDevices[field.key] = result.device;
    this.fillReadingOptions(this.groupFor(main), {[field.key]:result.reading,
      ...Object.fromEntries(FIELDS.filter(item => item.key !== field.key)
        .map(item => [item.key, form.elements[`reading-${item.key}`].value]))});
    select.dispatchEvent(new Event('change', {bubbles:true}));
  }

  async pickControlDevice(kind) {
    this.targetPickerAbort?.abort();
    const abort = new AbortController();
    this.targetPickerAbort = abort;
    const form = this.shadowRoot.querySelector('[data-form]');
    const main = form.elements.device.value.trim();
    const targetSource = this.readingDevices.target || main;
    const targetReading = form.elements['reading-target'].value;
    const targetGroup = this.groupFor(targetSource);
    const targetReadingDevice = targetGroup?.find(item => Object.hasOwn(item.readings, targetReading));
    const sourceDevice = kind === 'mode' ? this.modeDevice || this.targetDevice || main
      : this.targetDevice || targetReadingDevice?.name || targetSource;
    const offered = this.findDevice(sourceDevice);
    const explicit = form.elements[kind === 'mode' ? 'modeCommand' : 'targetCommand'].value;
    const command = explicit || (kind === 'target' ? thermostatTargetCommand(offered, targetReading)
      : hasCommand(offered?.sets, 'controlMode') ? 'controlMode'
        : offered?.type === 'MAX' && hasCommand(offered.sets, 'desiredTemperature') ? 'desiredTemperature' : '');
    const result = await openDevicePicker({services:this.services, signal:abort.signal,
      title:`Device und Set-Befehl auswählen für ${kind === 'mode' ? 'Betriebsart' : 'Solltemperatur'}`,
      source:{kind:'command', device:sourceDevice, value:command}});
    if (this.targetPickerAbort === abort) this.targetPickerAbort = null;
    if (!result || !this.shadowRoot.querySelector('[data-dialog]').open) return;
    const modeCommand = this.shadowRoot.querySelector('[name="modeCommand"]').value;
    if (kind === 'mode') this.modeDevice = result.device;
    else this.targetDevice = result.device;
    if (kind === 'target') this.fillTargetCommands(result.command);
    this.fillModeCommands(kind === 'mode' ? result.command : this.modeDevice ? modeCommand : '');
    this.updateSourceFields();
    this.shadowRoot.querySelector('[data-form]').dispatchEvent(new Event('input', {bubbles:true}));
  }

  findDevice(name) {
    return this.devices.find((device) => device.name === name) || null;
  }

  groupFor(name) {
    const main = this.findDevice(name);
    if (!main) {
      return null;
    }
    const channels = this.devices
      .filter((device) => device.parent === name)
      .sort((a, b) => a.name.localeCompare(b.name));
    return [main, ...channels, ...thermostatBatterySources(main, this.devices)];
  }

  async openPicker() {
    const picker = this.shadowRoot.querySelector('[data-picker]');
    const search = this.shadowRoot.querySelector('[data-picker-search]');
    search.value = '';
    for (const filter of this.shadowRoot.querySelectorAll('[data-picker-filter]')) {
      filter.value = '';
    }
    if (!picker.open) {
      showCmsModal(picker);
    }
    search.focus();
    if (this.devices.length === 0 && this.services) {
      this.setPickerInfo('Geräteliste wird geladen …');
      try {
        this.devices = await (this.services.listAllDevices || this.services.listDevices)();
      } catch (error) {
        this.setPickerInfo(error.message || 'Geräteliste konnte nicht geladen werden');
        return;
      }
    }
    this.renderPickerRows();
  }

  renderPickerRows() {
    const split = (text) => text.toLowerCase().split(/\s+/).filter(Boolean);
    const terms = split(this.shadowRoot.querySelector('[data-picker-search]').value);
    const filters = PICKER_COLUMNS.map((column) => ({
      key: column.key,
      terms: split(this.shadowRoot.querySelector(`[data-picker-filter="${column.key}"]`).value)
    })).filter((filter) => filter.terms.length > 0);
    const matches = this.devices.filter((device) => {
      const haystack = PICKER_COLUMNS.map((column) => device[column.key]).join(' ').toLowerCase();
      return terms.every((term) => haystack.includes(term))
        && filters.every((filter) => filter.terms.every((term) =>
          String(device[filter.key] || '').toLowerCase().includes(term)));
    });
    const shown = matches.slice(0, PICKER_MAX_ROWS);
    this.shadowRoot.querySelector('[data-picker-rows]').replaceChildren(...shown.map((device) => {
      const row = document.createElement('tr');
      row.tabIndex = 0;
      for (const column of PICKER_COLUMNS) {
        const cell = document.createElement('td');
        cell.textContent = device[column.key];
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
    this.setPickerInfo(matches.length === 0
      ? 'Keine passenden Devices gefunden'
      : matches.length > shown.length
        ? `${shown.length} von ${matches.length} Treffern angezeigt, Suche weiter einschränken`
        : `${matches.length} Devices`);
  }

  setPickerInfo(message) {
    this.shadowRoot.querySelector('[data-picker-info]').textContent = message;
  }

  pickDevice(device) {
    const form = this.shadowRoot.querySelector('[data-form]');
    form.elements.device.value = device.name;
    this.showAlias();
    this.closePicker();
    this.onDeviceChanged();
  }

  closePicker() {
    const picker = this.shadowRoot.querySelector('[data-picker]');
    if (picker.open) {
      picker.close();
    }
  }

  onDeviceChanged() {
    const form = this.shadowRoot.querySelector('[data-form]');
    const group = this.groupFor(form.elements.device.value.trim());
    const readings = Object.assign({}, ...(group || []).map((device) => device.readings));
    const selected = {};
    for (const field of FIELDS) {
      const select = form.elements[`reading-${field.key}`];
      if (this.suggestionTracker.isEdited(select)) {
        selected[field.key] = select.value;
      } else {
        delete this.readingDevices[field.key];
        selected[field.key] = suggestedReading(readings, `thermostat.${field.key}`);
      }
    }
    const targetCommand = form.elements.targetCommand.value;
    const modeCommand = form.elements.modeCommand.value;
    this.fillReadingOptions(group, selected);
    this.fillTargetCommands(this.targetDevice ? targetCommand : '');
    this.fillModeCommands(this.modeDevice ? modeCommand : '');
    this.setDialogError(group || !form.elements.device.value.trim()
      ? ''
      : 'Dieses Device wurde nicht gefunden');
  }

  fillTargetCommands(selected = '') {
    const form = this.shadowRoot.querySelector('[data-form]');
    const select = form.elements.targetCommand;
    const group = this.groupFor(this.targetDevice || this.readingDevices.target || form.elements.device.value.trim());
    const target = form.elements['reading-target'].value;
    const source = group?.find(device => this.targetDevice ? device.name === this.targetDevice
      : Object.hasOwn(device.readings, target));
    const commands = (source?.sets || '').split(/\s+/).map(entry => entry.split(':')[0])
      .filter(name => isValidName(name));
    const options = [new Option('Automatisch anhand des Soll-Readings', '')];
    for (const command of [...new Set([...commands, ...(selected ? [selected] : [])])].sort()) {
      options.push(new Option(command, command));
    }
    select.replaceChildren(...options);
    select.value = selected;
    this.updateSourceFields();
  }

  fillModeCommands(selected = '') {
    const form = this.shadowRoot.querySelector('[data-form]');
    const name = this.modeDevice || this.targetDevice || form.elements.device.value.trim();
    const source = this.findDevice(name);
    const commands = (source?.sets || '').split(/\s+/).map(entry => entry.split(':')[0])
      .filter(name => isValidName(name));
    const options = [new Option('Automatisch', '')];
    for (const command of [...new Set([...commands, ...(selected ? [selected] : [])])].sort()) {
      options.push(new Option(command, command));
    }
    form.elements.modeCommand.replaceChildren(...options);
    form.elements.modeCommand.value = selected;
    this.updateSourceFields();
  }

  fillReadingOptions(group, selected) {
    const form = this.shadowRoot.querySelector('[data-form]');
    for (const field of FIELDS) {
      const select = form.elements[`reading-${field.key}`];
      if (THERMOSTAT_VALVE_KEYS.includes(field.key) && !this.visibleValveKeys.has(field.key)) {
        select.replaceChildren(new Option('– nicht anzeigen –', ''));
        continue;
      }
      const fieldGroup = this.readingDevices[field.key] ? this.groupFor(this.readingDevices[field.key]) : group;
      const names = new Set();
      for (const device of fieldGroup || []) {
        for (const name of Object.keys(device.readings)) names.add(name);
      }
      const sorted = [...names].sort((a, b) => a.localeCompare(b));
      const availableReadings = Object.fromEntries(sorted.map((name) => [name, true]));
      const wanted = Object.prototype.hasOwnProperty.call(selected, field.key)
        ? selected[field.key]
        : suggestedReading(availableReadings, `thermostat.${field.key}`);
      const entries = new Set(sorted);
      if (wanted) {
        entries.add(wanted);
      }

      const options = [];
      if (!field.required) {
        const none = document.createElement('option');
        none.value = '';
        none.textContent = '– nicht anzeigen –';
        options.push(none);
      }
      for (const name of entries) {
        const found = lookupReading(fieldGroup, name);
        const option = document.createElement('option');
        option.value = name;
        option.textContent = found
          ? `${name} (${found.value})${found.device !== fieldGroup[0].name ? ` · ${found.device}` : ''}`
          : name;
        options.push(option);
      }
      select.replaceChildren(...options);
      select.value = wanted;
    }
    this.updateSourceFields();
  }

  setDialogError(message) {
    this.shadowRoot.querySelector('[data-dialog-error]').textContent = message;
  }

  collectWidget() {
    const form = this.shadowRoot.querySelector('[data-form]');
    const device = form.elements.device.value.trim();
    if (!isValidName(device)) {
      throw new Error('Bitte ein gültiges FHEM-Device angeben');
    }

    const readings = {};
    for (const field of FIELDS) {
      if (THERMOSTAT_VALVE_KEYS.includes(field.key) && !this.visibleValveKeys.has(field.key)) continue;
      const value = form.elements[`reading-${field.key}`].value;
      if (value) {
        if (!isValidName(value)) {
          throw new Error(`Ungültiger Reading-Name für ${field.label}`);
        }
        readings[field.key] = value;
      } else if (field.required) {
        throw new Error(`Bitte ein Reading für ${field.label} wählen`);
      }
    }

    // Position und Größe ändert der Layout-Modus der Seite.
    const grid = { ...this.widgetConfig.grid };

    const title = form.elements.title.value.trim();
    if (/[\u0000-\u001f\u007f]/.test(title)) {
      throw new Error('Der Titel enthält ungültige Zeichen');
    }

    const widget = { id: this.widgetConfig.id, type: 'thermostat', device, readings, grid };
    const orderedValves = this.valveOrder.filter(key => readings[key]);
    const naturalValves = THERMOSTAT_VALVE_KEYS.filter(key => readings[key]);
    if (orderedValves.join('|') !== naturalValves.join('|')) widget.valveOrder = orderedValves;
    const valveLabels = {};
    for (const key of THERMOSTAT_VALVE_KEYS) {
      const label = form.elements[`valve-label-${key}`].value.trim();
      if (!label || !readings[key]) continue;
      if (label.length > 64 || /[\u0000-\u001f\u007f]/.test(label)) throw new Error('Ungültige Ventilbeschriftung');
      valveLabels[key] = label;
    }
    if (Object.keys(valveLabels).length) widget.valveLabels = valveLabels;
    const readingDevices = {};
    for (const [field, source] of Object.entries(this.readingDevices)) {
      if (!readings[field] || source === device) continue;
      if (!isValidName(source)) throw new Error('Ungültiges Reading-Device');
      readingDevices[field] = source;
    }
    if (Object.keys(readingDevices).length) widget.readingDevices = readingDevices;
    if (this.targetDevice) {
      if (!isValidName(this.targetDevice)) throw new Error('Ungültiges Solltemperatur-Device');
      widget.targetDevice = this.targetDevice;
    }
    const rangeValues = ['targetMin', 'targetMax', 'targetStep'].map(name => form.elements[name].value.trim());
    if (rangeValues.some(Boolean)) {
      const [min, max, step] = rangeValues.map(toNumber);
      const range = {min, max, step};
      if (rangeValues.some(value => !value) || !validThermostatRange(range)) {
        throw new Error('Bitte einen gültigen Sollwertbereich mit Minimum, Maximum und Schrittweite angeben');
      }
      widget.targetRange = range;
    }
    if (this.modeDevice) {
      if (!isValidName(this.modeDevice)) throw new Error('Ungültiges Betriebsart-Device');
      widget.modeDevice = this.modeDevice;
    }
    if (form.elements.modeCommand.value) {
      if (!isValidName(form.elements.modeCommand.value)) throw new Error('Ungültiger Betriebsart-Befehl');
      widget.modeCommand = form.elements.modeCommand.value;
    }
    if (form.elements.targetCommand.value) {
      if (!isValidName(form.elements.targetCommand.value)) throw new Error('Ungültiger Solltemperatur-Befehl');
      widget.targetCommand = form.elements.targetCommand.value;
    }
    if (title) {
      widget.title = title;
    }
    if (!form.elements.showTitle.checked) {
      widget.showTitle = false;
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
    if (!window.confirm('Diese Kachel wirklich löschen?')) {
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
    this.targetPickerAbort?.abort();
    this.readingPickerAbort?.abort();
    this.closePicker();
    const dialog = this.shadowRoot.querySelector('[data-dialog]');
    if (dialog.open) {
      dialog.close();
    }
    if (cancelled && this.isNew) {
      this.dispatchEvent(new CustomEvent('cms-widget-cancel', { bubbles: true, composed: true }));
    }
  }
}

customElements.define('cms-thermostat', FHEMCMSThermostat);
