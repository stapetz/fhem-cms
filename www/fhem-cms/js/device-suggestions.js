export const READING_PRESETS = [
  { names: ['temperature', 'measured-temp', 'measuredTemperature', 'temp', 'ACTUAL_TEMPERATURE', 'actualTemperature'], label: 'Temperatur', unit: '°C' },
  { names: ['humidity', 'relativeHumidity'], label: 'Luftfeuchtigkeit', unit: '%' },
  { names: ['power', 'powerActual'], label: 'Leistung', unit: '' },
  { names: ['energy', 'energyCounter'], label: 'Energie', unit: '' },
  { names: ['batteryPercent', 'batteryLevel'], label: 'Batterie', unit: '%' },
  { names: ['state'], label: 'Status', unit: '' },
];

export const THERMOSTAT_VALVE_KEYS = Object.freeze(Array.from({length:20}, (_, index) =>
  index === 0 ? 'valve' : `valve${index + 1}`));

export function thermostatValveOrder(widget) {
  const configured = THERMOSTAT_VALVE_KEYS.filter(key => widget.readings?.[key]);
  const selected = Array.isArray(widget.valveOrder)
    ? [...new Set(widget.valveOrder.filter(key => configured.includes(key)))] : [];
  return [...selected, ...configured.filter(key => !selected.includes(key))];
}

const READING_PREFERENCES = {
  'fhem-value': READING_PRESETS.flatMap(({ names }) => names),
  'fhem-chart': READING_PRESETS[0].names,
  'fhem-icon': READING_PRESETS[5].names,
  'fhem-switch': READING_PRESETS[5].names,
  'fhem-table': READING_PRESETS.flatMap(({ names }) => names),
  'fhem-slider': ['pct', 'position', 'valveposition', 'level', 'desiredTemperature', 'desired-temp'],
  'thermostat.actual': ['temperature', 'measured-temp', 'measuredTemperature', 'actualTemperature', 'ACTUAL_TEMPERATURE'],
  'thermostat.target': ['desiredTemperature', 'desired-temp', 'SET_TEMPERATURE', 'desired'],
  'thermostat.valve': ['valveposition', 'ValvePosition', 'VALVE_STATE'],
  'thermostat.mode': ['mode', 'R-controlMode', 'controlMode', 'CONTROL_MODE'],
  'thermostat.battery': ['batteryPercent', 'battery', 'batteryState', 'batteryLevel', 'BATTERY_STATE'],
  'thermostat.humidity': ['humidity', 'relativeHumidity', 'HUMIDITY'],
};

export function thermostatTargetCommand(device, target) {
  if (!device || !['HMCCUCHN', 'HMCCUDEV'].includes(device.type) || target !== 'SET_TEMPERATURE') return target;
  const commands = typeof device.sets === 'string' ? device.sets.split(/\s+/) : [];
  return commands.some(entry => {
    if (entry === 'desired-temp') return true;
    if (!entry.startsWith('desired-temp:')) return false;
    const options = entry.slice('desired-temp:'.length).split(',');
    return !options.includes('noArg')
      && options.some(value => /^-?\d+(?:\.\d+)?$/.test(value));
  })
    ? 'desired-temp' : '';
}

export function thermostatReadingDevice(widget, field) {
  return widget.readingDevices?.[field] || widget.device;
}

export function thermostatDevices(widget) {
  return [...new Set([widget.device, ...Object.values(widget.readingDevices || {}), widget.targetDevice, widget.modeDevice]
    .filter(device => typeof device === 'string' && device))];
}

export function suggestedReading(readings, role) {
  if (!readings || typeof readings !== 'object') return '';
  const available = new Set(Array.isArray(readings) ? readings : Object.keys(readings));
  const preferred = READING_PREFERENCES[role]?.find((name) => available.has(name));
  if (preferred) return preferred;
  if (role === 'thermostat.actual') {
    const candidates = [...available].filter(name => /^e_[A-Za-z0-9_.-]+_temperature$/.test(name));
    if (candidates.length === 1) return candidates[0];
  }
  return '';
}

export function thermostatBatterySources(device, devices) {
  if (!device?.parent || !Array.isArray(devices)) return [];
  const parent = devices.find(item => item.name === device.parent);
  if (!parent) return [];
  const siblings = [...new Map(devices.filter(item => item.parent === parent.name && item.name !== device.name)
    .map(item => [item.name, item])).values()];
  const names = READING_PREFERENCES['thermostat.battery'];
  const sources = [parent, ...siblings].map(item => ({...item, sets: '', readings: {}}));
  for (const name of names) {
    if (Object.hasOwn(parent.readings || {}, name)) {
      sources[0].readings[name] = parent.readings[name];
      continue;
    }
    const matches = siblings.filter(item => Object.hasOwn(item.readings || {}, name));
    if (matches.length === 1) {
      sources.find(item => item.name === matches[0].name).readings[name] = matches[0].readings[name];
    }
  }
  return sources.filter(item => Object.keys(item.readings).length);
}

export function suggestedChoice(choices, preferred = []) {
  const available = [...new Set((Array.isArray(choices) ? choices : [])
    .filter((choice) => typeof choice === 'string' && choice))];
  return preferred.find((choice) => available.includes(choice))
    || (available.length === 1 ? available[0] : '');
}

export function createManualFieldTracker(form) {
  let editedFields = new WeakSet();
  const markEdited = (event) => {
    const field = event.target;
    if (field && (field.matches?.('input, select, textarea'))) editedFields.add(field);
  };
  form.addEventListener('input', markEdited);
  form.addEventListener('change', markEdited);
  return {
    reset() {
      editedFields = new WeakSet();
    },
    isEdited(field) {
      return editedFields.has(field);
    },
    value(field, suggestion) {
      return editedFields.has(field) ? field.value : suggestion;
    },
  };
}
