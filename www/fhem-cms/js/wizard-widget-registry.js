import { isValidName } from './fhem-client.js';
import { deviceContactReading } from './contact-status.js';
import { suggestedLightWidget } from './light-widget.js';

function valueFields(suggestion) {
  return {
    device: suggestion.device,
    reading: suggestion.reading,
    ...(suggestion.unit ? { unit: suggestion.unit } : {}),
  };
}

function hasDwdForecast(device) {
  const readings = device?.readings;
  if (device?.type !== 'DWD_OpenData' || !readings || typeof readings !== 'object'
    || Array.isArray(readings)) return false;
  return Object.keys(readings).some(key => {
    const match = /^fc([0-9])_([0-9]|1[0-9]|2[0-3])_TTT$/.exec(key);
    if (!match) return false;
    const temperature = readings[key];
    if ((typeof temperature !== 'string' && typeof temperature !== 'number')
      || !/^-?[0-9]{1,9}(?:\.[0-9]{1,30})?$/.test(String(temperature))) return false;
    const dateKey = `fc${match[1]}_date`;
    const timeKey = `fc${match[1]}_${match[2]}_time`;
    if (!Object.hasOwn(readings, dateKey) || !Object.hasOwn(readings, timeKey)) return false;
    const date = readings[dateKey];
    const time = readings[timeKey];
    if (typeof date !== 'string' || typeof time !== 'string') return false;
    const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!parts || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)) return false;
    const [year, month, day] = parts.slice(1).map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1
      && parsed.getUTCDate() === day;
  });
}

function validateFields(fields, type, device) {
  const error = `Ungültige Wizard-Konfigurationsfelder für „${type}“`;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)
    || Object.getPrototypeOf(fields) !== Object.prototype
    || ['id', 'type', 'title', 'grid', 'rect'].some(key => Object.hasOwn(fields, key))) {
    throw new Error(error);
  }
  const ancestors = new Set();
  let count = 0;
  const visit = (value, depth) => {
    if (++count > 10000 || depth > 32) throw new Error(error);
    if (value === null || typeof value === 'string' || typeof value === 'boolean'
      || (typeof value === 'number' && Number.isFinite(value))) return;
    if (!value || typeof value !== 'object'
      || (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype)
      || ancestors.has(value)) throw new Error(error);
    ancestors.add(value);
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)
        || (device !== undefined && key === 'device' && child !== device)) throw new Error(error);
      visit(child, depth + 1);
    }
    ancestors.delete(value);
  };
  visit(fields, 0);
  return fields;
}

export const WIZARD_ADAPTER_VERSION = 1;

const definitions = [
  { version: 1, type: 'fhem-solar-energy', priority: 0, gridHeight: () => 4,
    bento: () => ({columns: 6, minWidth: 260, minHeight: 200, height: 260, stretchable: true}),
    fields: suggestion => ({ readings: structuredClone(suggestion.readings), sections: [],
      layoutVariant: 'solarflow', readingFormat: 'solarflow', deriveHome: false }) },
  { version: 1, type: 'weather', priority: 1, gridHeight: () => 4, titleField: false,
    bento: () => ({columns: 6, minWidth: 260, minHeight: 200, height: 260, stretchable: true}),
    suggest: device => {
      if (!hasDwdForecast(device)) return [];
      const title = typeof device.alias === 'string' && device.alias.trim()
        && !/[\x00-\x1f\x7f]/.test(device.alias) ? device.alias.trim() : device.name;
      return [{type:'weather', device:device.name, title:title.slice(0, 64), label:'DWD-Wetter'}];
    },
    fields: suggestion => ({config:{dataSource:'fhem_dwd',device:suggestion.device,
      customTitle:suggestion.title}}) },
  { version: 1, type: 'thermostat', priority: 1, gridHeight: () => 2,
    bento: () => ({columns: 4, minWidth: 180, minHeight: 140, height: 180, compactHeight: 160, stretchable: true}),
    fields: suggestion => ({ device: suggestion.device, readings: { ...suggestion.readings } }) },
  { version: 1, type: 'fhem-switch', priority: 2, gridHeight: () => 2,
    bento: () => ({columns: 3, minWidth: 140, minHeight: 100, height: 140, compactHeight: 120, stretchable: true}),
    fields: suggestion => ({ device: suggestion.device, reading: suggestion.reading, on: suggestion.on, off: suggestion.off }) },
  { version: 1, type: 'fhem-light', priority: 2, gridHeight: () => 4,
    bento: () => ({columns: 4, minWidth: 180, minHeight: 200, height: 260, stretchable: true}),
    suggest: device => {
      const light = suggestedLightWidget(device);
      if (!light || (!light.controls.rgb && !light.controls.colorTemp)) return [];
      const title = typeof device.alias === 'string' && device.alias.trim()
        && !/[\x00-\x1f\x7f]/.test(device.alias) ? device.alias.trim() : device.name;
      return [{...light, title:title.slice(0, 64), label:'Lichtsteuerung'}];
    },
    fields: suggestion => ({device:suggestion.device, reading:suggestion.reading, on:suggestion.on,
      off:suggestion.off, onValue:suggestion.onValue, offValue:suggestion.offValue,
      controls:structuredClone(suggestion.controls)}) },
  { version: 1, type: 'fhem-slider', priority: 2, gridHeight: () => 2,
    bento: () => ({columns: 3, minWidth: 180, minHeight: 320, height: 320, stretchable: true}),
    fields: suggestion => ({ device: suggestion.device, reading: suggestion.reading, command: suggestion.command }) },
  { version: 1, type: 'fhem-chart', priority: 3, gridHeight: () => 6, fullWidth: true,
    bento: () => ({columns: 6, minWidth: 260, minHeight: 360, height: 380, stretchable: true}),
    fields: suggestion => ({ ...valueFields(suggestion), source: suggestion.source }) },
  { version: 1, type: 'fhem-graph', priority: 3, gridHeight: () => 10, fullWidth: true,
    bento: () => ({columns: 6, minWidth: 260, minHeight: 360, height: 400, stretchable: true}),
    fields: suggestion => ({series:structuredClone(suggestion.series),chartType:'line',
      aggregation:'last',range:'24h',granularity:'auto'}) },
  { version: 1, type: 'fhem-table', priority: 4, gridHeight: suggestion => Math.max(2, Math.ceil((suggestion.rows.length + 2) / 2)),
    bento: suggestion => ({columns: 6, minWidth: 240, minHeight: 140,
      height: Math.max(200, 160 + suggestion.rows.length * 56), stretchable: true}),
    fields: suggestion => ({ rows: structuredClone(suggestion.rows) }) },
  { version: 1, type: 'fhem-value', priority: 5, gridHeight: () => 2,
    bento: () => ({columns: 3, minWidth: 140, minHeight: 100, height: 140, compactHeight: 120, stretchable: true}), fields: valueFields },
  { version: 1, type: 'fhem-volvoconnect', priority: 5, gridHeight: () => 4,
    bento: () => ({columns: 6, minWidth: 260, minHeight: 200, height: 260, stretchable: true}),
    fields: suggestion => ({ device: suggestion.device, showGallery: true }) },
  { version: 1, type: 'smart-card', priority: 4, gridHeight: () => 3,
    bento: () => ({columns: 3, minWidth: 140, minHeight: 100, height: 140, compactHeight: 120, stretchable: true}),
    suggest: device => {
      const reading = deviceContactReading(device, {requireUnique:true});
      if (!reading) return [];
      const title = typeof device.alias === 'string' && device.alias.trim()
        && !/[\x00-\x1f\x7f]/.test(device.alias) ? device.alias.trim() : device.name;
      return [{type:'smart-card', device:device.name, reading, title:title.slice(0, 64),
        label:'Tür-/Fensterkontakt', variant:'contact'}];
    },
    fields: suggestion => ({device:suggestion.device, reading:suggestion.reading, variant:'contact'}) },
];

export function createWizardWidgetRegistry(adapters) {
  if (!Array.isArray(adapters)) throw new Error('Wizard-Widgetadapter müssen eine Liste sein');
  const entries = new Map();
  for (const adapter of adapters) {
    if (!adapter || adapter.version !== WIZARD_ADAPTER_VERSION
      || typeof adapter.type !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(adapter.type)
      || !Number.isInteger(adapter.priority) || adapter.priority < 0 || adapter.priority > 10
      || typeof adapter.gridHeight !== 'function' || typeof adapter.fields !== 'function'
      || typeof adapter.bento !== 'function'
      || (adapter.fullWidth !== undefined && typeof adapter.fullWidth !== 'boolean')
      || (adapter.titleField !== undefined && typeof adapter.titleField !== 'boolean')
      || (adapter.suggest !== undefined && typeof adapter.suggest !== 'function')
      || entries.has(adapter.type)) {
      throw new Error('Ungültiger oder doppelter Wizard-Widgetadapter');
    }
    entries.set(adapter.type, Object.freeze({ ...adapter }));
  }
  return Object.freeze({
    require(type) {
      const entry = entries.get(type);
      if (!entry) throw new Error(`Kein Wizard-Widgetadapter für „${type}“`);
      return entry;
    },
    fields(type, suggestion) {
      const entry = entries.get(type);
      if (!entry) throw new Error(`Kein Wizard-Widgetadapter für „${type}“`);
      if (entry.suggest && !isValidName(suggestion?.device)) {
        throw new Error(`Ungültige Wizard-Vorschläge für „${type}“`);
      }
      return validateFields(entry.fields(suggestion), type, entry.suggest ? suggestion.device : undefined);
    },
    extraSuggestions(device, logInfo, {type} = {}) {
      if (type !== undefined && !entries.has(type)) {
        throw new Error(`Kein Wizard-Widgetadapter für „${type}“`);
      }
      return [...entries.values()].flatMap(entry => {
        if (!entry.suggest || (type !== undefined && entry.type !== type)) return [];
        const suggestions = entry.suggest(device, logInfo);
        if (!Array.isArray(suggestions) || suggestions.some(suggestion =>
          !suggestion || suggestion.type !== entry.type || !isValidName(device?.name)
          || suggestion.device !== device.name
          || typeof suggestion.title !== 'string' || !suggestion.title.trim()
          || suggestion.title.length > 64 || /[\x00-\x1f\x7f]/.test(suggestion.title)
          || (suggestion.label !== undefined && (typeof suggestion.label !== 'string'
            || suggestion.label.length > 128 || /[\x00-\x1f\x7f]/.test(suggestion.label))))) {
          throw new Error(`Ungültige Wizard-Vorschläge für „${entry.type}“`);
        }
        return suggestions;
      });
    },
  });
}

export const wizardWidgetAdapters = Object.freeze(definitions.map(entry => Object.freeze(entry)));
export const defaultWizardWidgetRegistry = createWizardWidgetRegistry(wizardWidgetAdapters);
