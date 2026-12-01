import { isValidName } from './fhem-client.js';

const PRESET_VALUE_PATTERN = /^[A-Za-z0-9_.+-]{1,32}$/;
const FEATURE_OFFERS = {
  brightness: /^colorpicker,BRI,/,
  colorTemp: /^colorpicker,CT,/,
  rgb: /^colorpicker,RGB$/,
};

export const LIGHT_FEATURES = Object.freeze([
  {key: 'brightness', label: 'Helligkeit', kind: 'brightness'},
  {key: 'rgb', label: 'RGB-Farbe', kind: 'rgb'},
  {key: 'colorTemp', label: 'Farbtemperatur', kind: 'colorTemp'},
  {key: 'preset', label: 'Preset', kind: 'preset'},
]);

export function lightSetOffers(sets) {
  if (typeof sets !== 'string') return [];
  const result = [];
  const seen = new Set();
  const pattern = /(?:^|\s)([A-Za-z0-9_.-]{1,64})(?::([^\s]*))?(?=\s|$)/g;
  for (const match of sets.matchAll(pattern)) {
    const command = match[1];
    if (!isValidName(command) || seen.has(command)) continue;
    seen.add(command);
    result.push({command, offer: match[2] || '', bare: match[2] === undefined});
    if (result.length >= 100) break;
  }
  return result;
}

export function lightPowerOffer(item) {
  return item.offer === 'noArg' || (item.bare && (item.command === 'on' || item.command === 'off'));
}

export function lightNumericRange(offers, command, kind) {
  const offer = offers.find(item => item.command === command)?.offer || '';
  const slider = /^slider,([^,]+),([^,]+),([^,]+)$/.exec(offer);
  const colorpicker = /^colorpicker,(BRI|CT),([^,]+),([^,]+),([^,]+)$/.exec(offer);
  const match = kind === 'brightness' && slider
    ? slider : (colorpicker && colorpicker[1] === (kind === 'brightness' ? 'BRI' : 'CT')
    ? colorpicker : null);
  if (!match) return null;
  const values = (slider ? match.slice(1) : match.slice(2)).map(Number);
  const [min, step, max] = values;
  const count = (max - min) / step;
  if (!values.every(Number.isFinite) || min < 0 || step <= 0 || max <= min
    || max > 100000 || !Number.isFinite(count) || count > 1000) return null;
  return {min, step, max};
}

export function lightValueOnStep(value, range) {
  const number = Number(value);
  if (!range || !Number.isFinite(number)) return false;
  const steps = (number - range.min) / range.step;
  return Math.abs(steps - Math.round(steps)) <= 1e-8;
}

export function lightPresetOptions(offers, command) {
  const offer = offers.find(item => item.command === command)?.offer || '';
  const numeric = /^selectnumbers,([^,]+),([^,]+),([^,]+)(?:,[A-Za-z0-9_.+-]+)*$/.exec(offer);
  if (numeric) {
    const [min, step, max] = numeric.slice(1).map(Number);
    const count = (max - min) / step;
    if (![min, step, max].every(Number.isFinite) || min < 0 || step <= 0 || max <= min
      || !Number.isFinite(count) || count > 31) return [];
    return Array.from({length: Math.floor(count + 1e-9) + 1}, (_, index) => {
      const value = Number((min + index * step).toFixed(8)).toString();
      return isValidName(value) ? value : '';
    }).filter(Boolean);
  }
  const choices = /^select,([A-Za-z0-9_.+-]+(?:,[A-Za-z0-9_.+-]+)*)$/.exec(offer)?.[1] || offer;
  const values = choices.split(',');
  if (values.length < 2 || values.length > 32
    || values.some(value => !PRESET_VALUE_PATTERN.test(value) || value === '.' || value === '..')
    || new Set(values).size !== values.length) return [];
  return [...new Set(values)];
}

export function lightCommandSupports(offers, command, feature) {
  const offer = offers.find(item => item.command === command)?.offer || '';
  if (feature === 'brightness' || feature === 'colorTemp') {
    return lightNumericRange(offers, command, feature) !== null;
  }
  if (feature === 'rgb') return FEATURE_OFFERS.rgb.test(offer);
  if (feature === 'preset') return lightPresetOptions(offers, command).length > 0;
  return false;
}

function suggestedControl(offers, readings, feature, names) {
  const reading = names.find(name => Object.hasOwn(readings, name));
  if (!reading) return null;
  const candidates = offers.filter(item => lightCommandSupports(offers, item.command, feature));
  const command = candidates.find(item => item.command === reading)?.command
    || candidates.find(item => item.command === feature)?.command
    || (candidates.length === 1 ? candidates[0].command : '');
  return command ? {reading, command} : null;
}

export function suggestedLightWidget(device) {
  const readings = device?.readings && typeof device.readings === 'object' && !Array.isArray(device.readings)
    ? device.readings : {};
  const offers = lightSetOffers(device?.sets);
  const on = offers.find(item => item.command === 'on' && lightPowerOffer(item));
  const off = offers.find(item => item.command === 'off' && lightPowerOffer(item));
  if (!isValidName(device?.name) || !Object.hasOwn(readings, 'state') || !on || !off
    || !['on', 'off'].includes(String(readings.state))) return null;

  const controls = {};
  const candidates = {
    brightness: ['brightness', 'pct', 'dim'],
    rgb: ['rgb'],
    colorTemp: ['color_temp', 'colorTemp'],
    preset: ['preset'],
  };
  for (const [feature, names] of Object.entries(candidates)) {
    const control = suggestedControl(offers, readings, feature, names);
    if (control) controls[feature] = control;
  }
  return {
    type: 'fhem-light',
    device: device.name,
    reading: 'state',
    on: on.command,
    off: off.command,
    onValue: 'on',
    offValue: 'off',
    controls,
  };
}

export function isConfigurableLightDevice(device) {
  const readings = device?.readings && typeof device.readings === 'object' && !Array.isArray(device.readings)
    ? Object.keys(device.readings).filter(isValidName) : [];
  const powerCommands = lightSetOffers(device?.sets)
    .filter(lightPowerOffer).map(item => item.command);
  return isValidName(device?.name) && readings.length > 0 && new Set(powerCommands).size >= 2;
}

export function lightConfigDefaults(device) {
  if (!isConfigurableLightDevice(device)) return null;
  const suggestion = suggestedLightWidget(device);
  if (suggestion) return suggestion;
  const readings = Object.keys(device.readings).filter(isValidName).sort();
  const offers = lightSetOffers(device.sets);
  const commands = offers.filter(lightPowerOffer).map(item => item.command);
  const reading = readings.includes('state') ? 'state'
    : readings.find(name => /(?:^|_)(?:state|status)(?:_|$)/i.test(name)) || readings[0];
  const on = commands.includes('on') ? 'on' : commands[0];
  const off = commands.includes('off') ? 'off' : commands.find(command => command !== on);
  return {
    type: 'fhem-light',
    device: device.name,
    reading,
    on,
    off,
    onValue: 'on',
    offValue: 'off',
    controls: {},
  };
}
