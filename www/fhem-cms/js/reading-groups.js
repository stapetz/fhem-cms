import { isValidName } from './fhem-client.js';
import { climateReadings, climateValue } from './climate-values.js';

const batteryNames = ['batteryPercent', 'batteryChargeLevel', 'battery_percent', 'batteryLevel',
  'batterySOC', 'battery_soc', 'battery_remain_capacity', 'battery', 'batteryState', 'battery_status',
  'batteryVoltage', 'battery_voltage'];
const percentNames = new Set(['batteryPercent', 'batteryChargeLevel', 'battery_percent', 'batterySOC', 'battery_soc',
  'battery_remain_capacity']);
const solarReadings = [
  {names:['pv_total_power', 'power_pv', 'pv_power', 'pvPower', 'PVPower', 'powerPV'], label:'PV gesamt', kind:'power'},
  {names:['pv_pv1_power', 'pv1Power', 'pv1_power'], label:'PV 1', kind:'power'},
  {names:['pv_pv2_power', 'pv2Power', 'pv2_power'], label:'PV 2', kind:'power'},
  {names:['energy_pv', 'pv_energy', 'pvEnergy', 'pv_energy_total'], label:'Solarertrag', kind:'energy'},
  {names:['acPower', 'ac_power'], label:'AC-Leistung', kind:'power'},
  {names:['batteryPower', 'battery_power'], label:'Batterieleistung', kind:'power'},
  {names:['grid_feed_in_power', 'gridMeterPower', 'gridPower', 'grid_power'], label:'Netzleistung', kind:'power'},
  {names:['home_power', 'homePower', 'house_power', 'housePower'], label:'Hausleistung', kind:'power'},
  {names:['batterySOC', 'battery_soc', 'battery_soc_percent', 'battery_remain_capacity', 'stateOfCharge', 'soc'],
    label:'Ladestand', kind:'percent'},
  {names:['energyToday', 'energy_today', 'inverter_yield_today'], label:'Solar heute', kind:'energy'},
  {names:['inverter_yield_month'], label:'Solar im Monat', kind:'energy'},
  {names:['energyTotal', 'energy_total'], label:'Energie gesamt', kind:'energy'},
  {names:['Solar_Energy_total', 'solarEnergyTotal', 'solar_energy_total'], label:'Solarenergie gesamt', kind:'energy'},
  {names:['energyConsumedTotal', 'energy_consumed_total'], label:'Verbrauch gesamt', kind:'energy'},
  {names:['grid_imported'], label:'Netzbezug gesamt', kind:'energy'},
  {names:['energyFeedInTotal', 'energy_feed_in_total', 'grid_exported'], label:'Netzeinspeisung gesamt', kind:'energy'},
  {names:['battery_yield_total'], label:'Batterieenergie gesamt', kind:'energy'},
  {names:['inputEnergyCharge', 'input_energy_charge'], label:'Energiebezug Laden', kind:'energy'},
  {names:['outputEnergyCharge', 'output_energy_charge'], label:'Energieabgabe Laden', kind:'energy'},
];

function nameOf(device) {
  const alias = typeof device.alias === 'string' ? device.alias.trim() : '';
  return alias && alias.length <= 64 && !/[\x00-\x1f\x7f]/.test(alias) ? alias : device.name.slice(0, 64);
}

function roomOf(device) {
  return typeof device.room === 'string' && device.room.length <= 128 && !/[\x00-\x1f\x7f]/.test(device.room)
    ? device.room : '';
}

function switchControl(device) {
  const state = device.readings?.state;
  if (state !== 'on' && state !== 'off') return null;
  const offers = new Set(typeof device.sets === 'string' ? device.sets.split(/\s+/) : []);
  if (!(offers.has('on') || offers.has('on:noArg')) || !(offers.has('off') || offers.has('off:noArg'))) return null;
  return {state, on:'on', off:'off'};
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

export function discoverReadingGroups(devices, topic, groupName = '') {
  if (!Array.isArray(devices) || !['temperature', 'solar', 'switches', 'lights', 'fhem-group'].includes(topic)) {
    throw new Error('Ungültige Gruppenauswahl');
  }
  if (topic === 'fhem-group') {
    if (typeof groupName !== 'string' || !groupName || groupName.length > 64 || /[\x00-\x1f\x7f]/.test(groupName)) {
      throw new Error('Ungültige FHEM-Gruppe');
    }
    return devices.filter(device => device && isValidName(device.name) && device.groups?.includes(groupName)
      && device.readings && typeof device.readings === 'object' && !Array.isArray(device.readings)).flatMap(device => {
      const values = Object.keys(device.readings).filter(isValidName).sort().slice(0, 100).map(reading => {
        const raw = device.readings[reading];
        const value = typeof raw === 'string' || typeof raw === 'number' ? String(raw).slice(0, 256) : '–';
        return {reading, label:reading, value, unit:''};
      });
      return values.length ? [{device:device.name, label:nameOf(device), room:roomOf(device), values}] : [];
    }).sort((left, right) => left.label.localeCompare(right.label, 'de') || left.device.localeCompare(right.device));
  }
  if (topic === 'switches' || topic === 'lights') {
    return devices.filter(device => device && isValidName(device.name) && device.readings
      && typeof device.readings === 'object' && !Array.isArray(device.readings)).flatMap(device => {
      const control = switchControl(device);
      const isLamp = device.genericDeviceType === 'light' || device.fmTypes?.includes('lamp');
      if (topic === 'switches' && !control || topic === 'lights' && !isLamp) return [];
      const values = control ? [{reading:'state', label:'Status', value:control.state === 'on' ? 'Ein' : 'Aus', unit:''}]
        : Object.keys(device.readings).filter(isValidName).sort().slice(0, 30).map(reading => ({
          reading, label:reading, value:typeof device.readings[reading] === 'string'
            || typeof device.readings[reading] === 'number' ? String(device.readings[reading]).slice(0, 256) : '–', unit:''}));
      if (!values.length) return [];
      return [{device:device.name, label:nameOf(device), room:roomOf(device), control,
        values}];
    }).sort((left, right) => left.label.localeCompare(right.label, 'de') || left.device.localeCompare(right.device));
  }
  return devices.filter(device => device && isValidName(device.name) && device.readings
    && typeof device.readings === 'object' && !Array.isArray(device.readings)).flatMap(device => {
    const readings = device.readings;
    const definitions = topic === 'temperature'
      ? [['temperature', 'Temperatur', 'temperature', climateReadings(readings).temperature],
        ['humidity', 'Luftfeuchte', 'humidity', climateReadings(readings).humidity]]
      : solarReadings.map(definition => [definition.kind, definition.label, definition.kind,
        definition.names.find(name => Object.hasOwn(readings, name))]);
    const knownReadings = new Set(definitions.map(([, , , reading]) => reading).filter(Boolean));
    if (topic === 'solar') {
      for (const reading of Object.keys(readings)) {
        const total = /^Energy([A-Z][A-Za-z0-9_]*)$/.exec(reading);
        const period = /^stat(Energy[A-Z][A-Za-z0-9_]*?)(Hour|Day|Month|Year)(Last)?$/.exec(reading);
        if (total && !knownReadings.has(reading)) {
          definitions.push(['energy', total[1] === 'Total' ? 'Energie gesamt' : `Energie ${total[1]}`,
            'energy', reading]);
          knownReadings.add(reading);
        } else if (period && !knownReadings.has(reading)) {
          const label = period[1] === 'EnergyTotal' ? 'Gesamt' : period[1].slice(6);
          definitions.push(['energy', `Energie ${label} · ${period[2]}${period[3] ? ' (Vorperiode)' : ''}`,
            'energy', reading]);
          knownReadings.add(reading);
        }
      }
    }
    const values = definitions.filter(([, , , reading]) => reading).map(([kind, label, valueKind, reading]) => {
      const raw = String(readings[reading] ?? '').trim();
      const match = /^([+-]?\d+(?:[.,]\d+)?)\s*(°C|C|%|W|kW|Wh|kWh)?$/.exec(raw);
      const allowed = topic === 'temperature' ? (valueKind === 'temperature' ? ['°C','C'] : ['%'])
        : valueKind === 'power' ? ['W','kW'] : valueKind === 'energy' ? ['Wh','kWh'] : ['%'];
      const valid = match && (!match[2] || allowed.includes(match[2]));
      const value = valid ? (topic === 'temperature' ? climateValue(match[1], valueKind) : match[1]) : '–';
      const unit = topic === 'temperature' ? (valueKind === 'temperature' ? '°C' : '%')
        : valid ? (match[2] || '') : '';
      return {reading, label, unit, value};
    });
    return values.length ? [{device:device.name, label:nameOf(device), room:roomOf(device), values}] : [];
  }).sort((left, right) => left.label.localeCompare(right.label, 'de') || left.device.localeCompare(right.device));
}