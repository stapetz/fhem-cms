import { isValidName } from './fhem-client.js';

const batteryNames = ['batteryPercent', 'batteryChargeLevel', 'battery_percent', 'batteryLevel',
  'battery', 'batteryState', 'battery_status', 'batteryVoltage', 'battery_voltage'];
const percentNames = new Set(['batteryPercent', 'batteryChargeLevel', 'battery_percent']);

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
  return devices.filter(device => device && isValidName(device.name) && device.readings
    && typeof device.readings === 'object' && !Array.isArray(device.readings)).flatMap(device => {
    const candidates = batteryNames.filter(name => Object.hasOwn(device.readings, name));
    if (!candidates.length) return [];
    const reading = candidates.find(name => batteryValue(device.readings[name], name).level !== 'unknown') || candidates[0];
    return [{device:device.name, label:nameOf(device), room:roomOf(device), reading,
      ...batteryValue(device.readings[reading], reading)}];
  }).sort((left, right) => left.label.localeCompare(right.label, 'de') || left.device.localeCompare(right.device));
}
