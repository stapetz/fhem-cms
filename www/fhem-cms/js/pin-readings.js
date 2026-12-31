import { formatDateDisplay } from './date-display.js';
import { contactStatus } from './contact-status.js';
import { batteryStatus } from './battery-status.js';
import { climateValue } from './climate-values.js';
import { deviceStatus } from './device-status.js';
import { formatSolarPower, normalizeSolarPower, parseSolarAutoPower, parseSolarFlowNumber, solarPowerUnit } from './solar-power.js';
import { solarEnergyModel } from './solar-energy.js';
import { gaugeReading } from './gauge.js';
import { pendingModeReading, thermostatMode } from './thermostat-mode.js';
import { THERMOSTAT_VALVE_KEYS, thermostatReadingDevice, thermostatValveOrder } from './device-suggestions.js';

export const PIN_READING_FIELDS = Object.freeze({
  thermostat: ['actual', 'target', ...THERMOSTAT_VALVE_KEYS, 'mode', 'battery', 'humidity'],
  'fhem-solarflow': ['pv', 'home', 'grid', 'battery', 'soc'],
  'fhem-solar-energy': ['pv', 'home', 'grid', 'gridImport', 'gridExport', 'battery', 'batteryCharge',
    'batteryDischarge', 'soc', 'status', 'hour', 'day', 'month', 'year', 'total'],
});
export const PIN_YIELD_FIELDS = ['total', 'hour', 'day', 'month', 'previousMonth', 'year'];
const SINGLE = new Set(['fhem-value', 'smart-card', 'fhem-switch', 'fhem-light', 'fhem-icon', 'fhem-slider', 'fhem-gauge', 'fhem-select']);

export function pinReadingFields(widget) {
  const {type} = widget;
  if (SINGLE.has(type)) {
    const fields = widget.reading ? [{key: 'reading', device: widget.device,
      reading: widget.reading, unit: widget.unit || '', selected: ['fhem-value', 'smart-card', 'fhem-gauge'].includes(type)}] : [];
    if (type === 'smart-card' && widget.variant === 'climate' && widget.humidityReading) {
      fields.push({key:'humidityReading', device:widget.device, reading:widget.humidityReading, unit:'', selected:true});
    }
    return fields;
  }
  if (type === 'fhem-table') return (widget.rows || []).map((row, index) =>
    ({...row, key: `rows.${index}`, selected: false}));
  const fields = type === 'thermostat'
    ? ['actual', 'target', ...thermostatValveOrder(widget), 'mode', 'battery', 'humidity'] : PIN_READING_FIELDS[type];
  if (!fields) return [];
  const source = (key, entry, prefix = 'readings') => typeof entry === 'string'
    ? {key: `${prefix}.${key}`, device: type === 'thermostat' ? thermostatReadingDevice(widget, key) : widget.device, reading: entry}
    : {key: `${prefix}.${key}`, ...entry};
  const result = fields.filter(key => widget.readings?.[key]).map(key =>
    ({...source(key, widget.readings[key]), selected: type === 'thermostat' && key === 'actual'}));
  if (type === 'fhem-solar-energy') (widget.sections || []).forEach((section, index) => {
    for (const key of PIN_YIELD_FIELDS) {
      if (section.readings?.[key]) result.push({...source(key, section.readings[key], `sections.${index}`),
        label: section.label, selected: false});
    }
  });
  return result;
}

export function validatePinReadings(widget) {
  if (!Object.hasOwn(widget, 'showOnPin')) return;
  const choices = widget.showOnPin;
  const fields = new Set(pinReadingFields(widget).map(field => field.key));
  if (!choices || typeof choices !== 'object' || Array.isArray(choices)
    || Object.entries(choices).some(([key, value]) => !fields.has(key) || typeof value !== 'boolean')) {
    throw new Error('showOnPin muss konfigurierte Werte auf echte Booleans abbilden');
  }
}

export function preservePinReadings(candidate, original) {
  if (!Object.hasOwn(candidate, 'showOnPin') && Object.hasOwn(original, 'showOnPin')) {
    const keys = new Set(pinReadingFields(candidate).map(field => field.key));
    candidate.showOnPin = Object.fromEntries(Object.entries(original.showOnPin).filter(([key]) => keys.has(key)));
  }
  return candidate;
}

export function pinReadingRaw(field, snapshots, mainOnly = false, includeBatterySources = false) {
  const group = snapshots.get(field.device);
  const item = mainOnly ? group?.find(item => item.name === field.device)
    : [...(group || []), ...(includeBatterySources ? group?.batterySources || [] : [])]
      .find(item => Object.hasOwn(item.readings || {}, field.reading));
  const raw = item?.readings?.[field.reading];
  return typeof raw === 'string' || typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : null;
}

function pinReadingValue(widget, field, snapshots) {
  if (widget.type === 'fhem-solar-energy' && field.key === 'readings.pv' && widget.pvSources?.length) {
    return formatSolarPower(solarEnergyModel(widget, snapshots).values.pv);
  }
  if (widget.type === 'fhem-solar-energy' && field.key === 'readings.home' && widget.homeMode === 'balance') {
    return formatSolarPower(solarEnergyModel(widget, snapshots).values.home);
  }
  if (widget.type === 'fhem-solar-energy' && (field.key === 'readings.grid' && widget.gridMode === 'split'
    || field.key === 'readings.battery' && widget.batteryMode === 'split')) {
    const key = field.key === 'readings.grid' ? 'grid' : 'bat';
    return formatSolarPower(solarEnergyModel(widget, snapshots).values[key]);
  }
  const raw = pinReadingRaw(field, snapshots, widget.type === 'fhem-select',
    widget.type === 'thermostat' && field.key === 'readings.battery');
  if (widget.type === 'fhem-gauge') {
    const reading = gaugeReading(raw, widget.min, widget.max);
    return reading ? {value:String(reading.value), unit:field.unit || ''} : {value:'–', unit:''};
  }
  if (widget.type === 'smart-card' && widget.variant === 'contact') {
    return {value: {open: 'Offen', closed: 'Geschlossen', unknown: 'Unbekannt'}[
      contactStatus(raw, widget.openValue, widget.closedValue)], unit: ''};
  }
  if (widget.type === 'smart-card' && widget.variant === 'battery') {
    return {value: batteryStatus(raw, widget.reading), unit: ''};
  }
  if (widget.type === 'smart-card' && widget.variant === 'device-status') {
    return {value:deviceStatus(raw), unit:''};
  }
  if (widget.type === 'smart-card' && widget.variant === 'climate') {
    const humidity = field.key === 'humidityReading';
    const value = climateValue(raw, humidity ? 'humidity' : 'temperature');
    return {value, unit:value === '–' ? '' : humidity ? '%' : '°C'};
  }
  if (widget.type === 'fhem-light') {
    return {value: raw === widget.onValue ? 'An' : raw === widget.offValue ? 'Aus' : 'Unbekannt', unit: ''};
  }
  if (raw === null || raw === '') return {value: '–', unit: ''};
  const text = raw.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 256);
  if (!text) return {value: '–', unit: ''};
  if (widget.type === 'fhem-select' && Object.hasOwn(widget.labels || {}, text)) {
    return {value: formatDateDisplay(widget.labels[text]), unit: ''};
  }
  const pendingMode = pendingModeReading(field.reading, text);
  if (pendingMode) return {value: pendingMode.text, unit: '', pending: true};
  if (widget.type === 'thermostat' && ['readings.actual', 'readings.target'].includes(field.key)
    && /^-?[0-9]+(\.[0-9]+)?$/.test(text.trim()) && Number.isFinite(Number(text))) {
    return {value: Number(text).toFixed(1), unit: '°C'};
  }
  if (widget.type === 'thermostat' && THERMOSTAT_VALVE_KEYS.some(key => field.key === `readings.${key}`)) {
    const number = text.replace('%', '').trim();
    return /^-?[0-9]+(\.[0-9]+)?$/.test(number) && Number.isFinite(Number(number))
      ? {value: String(Math.max(0, Math.min(100, Number(number)))), unit: '%'} : {value: '–', unit: ''};
  }
  if (widget.type === 'thermostat' && field.key === 'readings.humidity') {
    const humidity = climateValue(raw, 'humidity');
    return {value:humidity, unit:humidity === '–' ? '' : '%'};
  }
  if (widget.type === 'thermostat' && field.key === 'readings.mode') {
    const mode = thermostatMode(text);
    return {value: mode.text || '–', unit: '', ...(mode.pending ? {pending: true} : {})};
  }
  if (widget.type === 'fhem-slider') {
    const match = /^([-+]?(?:\d+(?:[.,]\d*)?|\.\d+))\s*%?$/.exec(text.trim());
    if (match && Number.isFinite(Number(match[1].replace(',', '.')))) {
      return {value: String(Number(match[1].replace(',', '.'))), unit: ''};
    }
  }
  if (widget.type === 'fhem-solarflow' || widget.type === 'fhem-solar-energy') {
    if (field.key === 'readings.status') return {value: formatDateDisplay(text), unit: ''};
    const normalized = text.trim().replace(',', '.');
    const sourceKey = field.key.split('.')[1];
    if (widget.type === 'fhem-solar-energy' && /^readings\.(pv|home|grid|battery|gridImport|gridExport|batteryCharge|batteryDischarge)$/.test(field.key)
      && solarPowerUnit(widget, sourceKey) === 'auto') {
      return formatSolarPower(normalizeSolarPower(widget, sourceKey, parseSolarAutoPower(text), 'W'));
    }
    const number = widget.type === 'fhem-solarflow'
      || widget.readingFormat === 'solarflow' && /^readings\.(pv|home|grid|battery|gridImport|gridExport|batteryCharge|batteryDischarge|soc)$/.test(field.key)
      ? parseSolarFlowNumber(normalized,
      sourceKey === 'soc' ? '%' : solarPowerUnit(widget, sourceKey))
      : /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized) ? Number(normalized) : NaN;
    if (!Number.isFinite(number)) return {value: '–', unit: ''};
    if (field.key === 'readings.soc') return {value: widget.type === 'fhem-solarflow'
      ? String(Math.round(Math.max(0, Math.min(100, number))))
      : Math.max(0, Math.min(100, number)).toLocaleString('de-DE', {maximumFractionDigits: 0}), unit: '%'};
    if (/^readings\.(pv|home|grid|battery|gridImport|gridExport|batteryCharge|batteryDischarge)$/.test(field.key)) {
      const value = normalizeSolarPower(widget, field.key.split('.')[1], number);
      if (value === null) return {value: '–', unit: ''};
      return formatSolarPower(value);
    }
    const key = field.key.split('.').at(-1);
    const digits = field.key.startsWith('sections.') ? ['hour', 'day'].includes(key) ? 2 : key === 'year' || key === 'total' ? 0 : 1
      : key === 'day' || key === 'hour' ? 2 : key === 'month' ? 1 : 0;
    return {value: number.toFixed(digits), unit: widget.energyUnit || 'kWh'};
  }
  return {value: formatDateDisplay(text), unit: field.unit || ''};
}

export function pinReadingValues(widget, snapshots) {
  validatePinReadings(widget);
  if (widget.type === 'fhem-switch' && widget.showLabel !== true) return [];
  return pinReadingFields(widget)
    .filter(field => widget.showOnPin?.[field.key] ?? field.selected ?? false)
    .map(field => pinReadingValue(widget, field, snapshots));
}
