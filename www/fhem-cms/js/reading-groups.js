import { isValidName } from './fhem-client.js';
import { climateReadings, climateValue } from './climate-values.js';

const batteryNames = ['batteryPercent', 'batteryChargeLevel', 'battery_percent', 'batteryLevel',
  'batterySOC', 'battery_soc', 'battery_remain_capacity', 'battery', 'batteryState', 'battery_status',
  'batteryVoltage', 'battery_voltage'];
const percentNames = new Set(['batteryPercent', 'batteryChargeLevel', 'battery_percent', 'batterySOC', 'battery_soc',
  'battery_remain_capacity']);
const solarNames = {
  power: ['power_pv', 'pv_power', 'pvPower', 'pv_total_power'],
  energy: ['energy_pv', 'pv_energy', 'pvEnergy', 'pv_energy_total'],
};

function nameOf(device) {
  const alias = typeof device.alias === 'string' ? device.alias.trim() : '';
  return alias && alias.length <= 64 && !/[\x00-\x1f\x7f]/.test(alias) ? alias : device.name.slice(0, 64);
}

function roomOf(device) {
  return typeof device.room === 'string' && device.room.length <= 128 && !/[\x00-\x1f\x7f]/.test(device.room)
    ? device.room : '';
}

export function batteryValue(value, reading) {
  if (typeof value !== 'string' && typeof value !== 'number') return {text:'Unbekannt', level:'unknown'};
  const text = String(value).trim();
  const match = /^(\d+(?:[.,]\d+)?)\s*(%)?$/.exec(text);
  if (match && (match[2] || percentNames.has(reading))) {
    const value = Number(match[1].replace(',', '.'));
    if (value >= 0 && value <= 100) return {text:`${match[1]} %`,
      level:value <= 20 ? 'low' : value <= 50 ? 'medium' : 'good'};
  }
  if (/^(?:ok|normal|good)$/i.test(text)) return {text:'OK', level:'good'};
  if (/^(?:not[ _-]?ok|nicht[ _-]?ok|nok)$/i.test(text)) return {text:'Batterie nicht OK', level:'low'};
  if (/^(?:low|critical|empty|replace)$/i.test(text)) {
    return {text:'Batterie niedrig', level:'low'};
  }
  return {text:'Unbekannt', level:'unknown'};
}

export function discoverBatteries(devices) {
  if (!Array.isArray(devices)) throw new Error('Ungültige Geräteliste');
  const seen = new Set();
  return devices.filter(device => device && isValidName(device.name) && device.readings
    && typeof device.readings === 'object' && !Array.isArray(device.readings)).flatMap(device => {
    if (seen.has(device.name)) return [];
    seen.add(device.name);
    const candidates = batteryNames.filter(name => Object.hasOwn(device.readings, name));
    if (!candidates.length) return [];
    const reading = candidates.find(name => batteryValue(device.readings[name], name).level !== 'unknown') || candidates[0];
    return [{device:device.name, label:nameOf(device), room:roomOf(device), reading,
      ...batteryValue(device.readings[reading], reading)}];
  }).sort((left, right) => left.label.localeCompare(right.label, 'de') || left.device.localeCompare(right.device));
}

export function discoverReadingGroups(devices, topic) {
  if (!Array.isArray(devices) || !['temperature', 'solar'].includes(topic)) throw new Error('Ungültige Gruppenauswahl');
  return devices.filter(device => device && isValidName(device.name) && device.readings
    && typeof device.readings === 'object' && !Array.isArray(device.readings)).flatMap(device => {
    const readings = device.readings;
    const matched = topic === 'temperature' ? climateReadings(readings) : Object.fromEntries(
      Object.entries(solarNames).map(([key, names]) => [key, names.find(name => Object.hasOwn(readings, name))]));
    const definitions = topic === 'temperature'
      ? [['temperature', 'Temperatur', '°C'], ['humidity', 'Luftfeuchte', '%']]
      : [['power', 'PV-Leistung', ''], ['energy', 'PV-Ertrag', '']];
    const values = definitions.filter(([key]) => matched[key]).map(([key, label, unit]) => {
      const reading = matched[key];
      const raw = String(readings[reading] ?? '').trim();
      const match = /^([+-]?\d+(?:[.,]\d+)?)\s*(°C|C|%|W|kW|Wh|kWh)?$/.exec(raw);
      const allowed = topic === 'temperature' ? (key === 'temperature' ? ['°C','C'] : ['%'])
        : key === 'power' ? ['W','kW'] : ['Wh','kWh'];
      const valid = match && (!match[2] || allowed.includes(match[2]));
      const value = valid ? (topic === 'temperature' ? climateValue(match[1], key) : match[1]) : '–';
      return {reading, label, unit:topic === 'solar' ? (valid ? (match[2] || '') : '') : unit, value};
    });
    return values.length ? [{device:device.name, label:nameOf(device), room:roomOf(device), values}] : [];
  }).sort((left, right) => left.label.localeCompare(right.label, 'de') || left.device.localeCompare(right.device));
}