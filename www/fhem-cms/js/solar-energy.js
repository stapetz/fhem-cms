import { isValidName } from './fhem-client.js';
import { computeFlows, normalizeSolarPower, parseSolarAutoPower, parseSolarFlowNumber, solarBalance, solarPowerUnit,
  validateSolarPowerUnits } from './solar-power.js';

export const solarEnergyFields = [
  ['pv', 'PV-Leistung'], ['home', 'Hausverbrauch'],
  ['grid', 'Netzleistung'],
  ['gridImport', 'Netzbezug (getrennt)'], ['gridExport', 'Netzeinspeisung (getrennt)'],
  ['battery', 'Speicherleistung'], ['batteryCharge', 'Speicher laden (getrennt)'],
  ['batteryDischarge', 'Speicher entladen (getrennt)'], ['soc', 'Ladestand (%)'],
  ['status', 'Systemstatus'], ['hour', 'PV-Ertrag Stunde'], ['day', 'Ertrag heute gesamt'],
  ['month', 'Ertrag Monat gesamt'], ['year', 'Ertrag Jahr gesamt'], ['total', 'Ertrag seit Start'],
];
export const solarYieldFields = [
  ['total', 'Gesamt seit Start'], ['hour', 'Stunde'], ['day', 'Heute'],
  ['month', 'Monat'], ['previousMonth', 'Vormonat'], ['year', 'Jahr'],
];
export const MAX_SOLAR_SECTIONS = 8;
export const MAX_EXTRA_PV_SOURCES = 19;
export const MAX_SOLAR_CONSUMERS = 20;
export const solarEnergyVariants = ['classic', 'solarflow', 'luminous_core', 'cockpit_gauges',
  'classic_hub', 'busbar_inverter'];
export const solarSplitKeys = ['gridImport', 'gridExport', 'batteryCharge', 'batteryDischarge'];

export function solarEnergyAssigned(config, key) {
  if (key === 'grid' && config.gridMode === 'split') return Boolean(config.readings?.gridImport || config.readings?.gridExport);
  if (key === 'battery' && config.batteryMode === 'split') return Boolean(config.readings?.batteryCharge || config.readings?.batteryDischarge);
  return Boolean(config.readings?.[key]);
}

export function solarEnergyDevices(config) {
  const historySources = Object.values(config.history?.kpis || {})
    .concat((config.history?.series || []).map(entry => entry.source));
  return [...new Set([config.readings, ...(config.sections || []).map(section => section.readings)]
    .flatMap(readings => Object.values(readings || {}).map(source => source.device))
    .concat((config.pvSources || []).map(entry => entry.source.device),
      (config.consumers || []).map(entry => entry.source.device),
      historySources.filter(Boolean).map(source => source.device)))];
}

export function validateSolarEnergy(config) {
  if (config.layoutVariant !== undefined && !solarEnergyVariants.includes(config.layoutVariant)) {
    throw new Error('Ungültige Darstellungsvariante.');
  }
  if (config.readingFormat !== undefined && config.readingFormat !== 'solarflow') {
    throw new Error('Ungültiges Reading-Format.');
  }
  if (config.liveVariantSwitch !== undefined && typeof config.liveVariantSwitch !== 'boolean') {
    throw new Error('Ungültige Freigabe für den Darstellungswechsel.');
  }
  if (config.homeMode !== undefined && !['reading', 'balance'].includes(config.homeMode)) {
    throw new Error('Ungültige Quelle für den Hausverbrauch.');
  }
  if (config.showAutarky !== undefined && typeof config.showAutarky !== 'boolean') {
    throw new Error('Ungültige Einstellung für die Autarkie.');
  }
  if (config.pvLabel !== undefined && (typeof config.pvLabel !== 'string' || !config.pvLabel.trim()
    || config.pvLabel.length > 64 || /[\u0000-\u001f\u007f]/.test(config.pvLabel))) {
    throw new Error('Ungültiger Name der ersten PV-Anlage.');
  }
  if (config.pvExpanded !== undefined && typeof config.pvExpanded !== 'boolean') {
    throw new Error('Ungültige Einstellung für die PV-Unterknoten.');
  }
  if (config.consumersExpanded !== undefined && typeof config.consumersExpanded !== 'boolean') {
    throw new Error('Ungültige Einstellung für die Verbraucher-Unterknoten.');
  }
  if (config.animationEnabled !== undefined && typeof config.animationEnabled !== 'boolean') {
    throw new Error('Ungültige Einstellung für die Animation.');
  }
  if (config.batteryMaxW !== undefined && (!Number.isInteger(config.batteryMaxW)
    || config.batteryMaxW < 1 || config.batteryMaxW > 999999)) {
    throw new Error('Ungültige maximale Speicherleistung.');
  }
  const validPeak = value => Number.isInteger(value) && value >= 1 && value <= 999999;
  if (config.pvPeakW !== undefined && !validPeak(config.pvPeakW)) {
    throw new Error('Ungültige PV-Nennleistung.');
  }
  const devices = new Set();
  const validateSources = (readings, fields) => {
    if (!readings || typeof readings !== 'object' || Array.isArray(readings)) throw new Error('Readings müssen ein Objekt sein.');
    for (const [key, source] of Object.entries(readings)) {
      if (!fields.some(([name]) => name === key) || !source || typeof source !== 'object'
        || Array.isArray(source) || Object.keys(source).length !== 2
        || !isValidName(source.device) || !isValidName(source.reading)) {
        throw new Error(`Ungültige Device-/Reading-Zuordnung: ${key}`);
      }
      devices.add(source.device);
    }
  };
  validateSources(config.readings, solarEnergyFields);
  if (!config.readings.pv) throw new Error('Device und Reading für die PV-Leistung sind erforderlich.');
  for (const [mode, keys] of [['gridMode', ['gridImport', 'gridExport']],
    ['batteryMode', ['batteryCharge', 'batteryDischarge']]]) {
    if (config[mode] !== undefined && !['signed', 'split'].includes(config[mode])) {
      throw new Error('Ungültiger Messmodus.');
    }
    if (config[mode] === 'split' && keys.some(key => !config.readings[key])) {
      throw new Error('Für getrennte Messwerte sind beide Readings erforderlich.');
    }
  }
  if (!Array.isArray(config.sections) || config.sections.length > MAX_SOLAR_SECTIONS) {
    throw new Error(`Höchstens ${MAX_SOLAR_SECTIONS} Ertragskarten sind erlaubt.`);
  }
  for (const section of config.sections) {
    if (!section || typeof section !== 'object' || Object.keys(section).some(key => !['label', 'readings'].includes(key))
      || typeof section.label !== 'string' || !section.label.trim() || section.label.length > 64
      || /[\u0000-\u001f\u007f]/.test(section.label)) throw new Error('Jede Ertragskarte benötigt einen gültigen Namen (1–64 Zeichen).');
    validateSources(section.readings, solarYieldFields);
    if (!Object.keys(section.readings).length) throw new Error('Jede Ertragskarte benötigt mindestens ein Reading.');
  }
  if (config.pvSources !== undefined) {
    if (!Array.isArray(config.pvSources) || config.pvSources.length > MAX_EXTRA_PV_SOURCES) {
      throw new Error(`Höchstens ${MAX_EXTRA_PV_SOURCES} zusätzliche PV-Quellen sind erlaubt.`);
    }
    for (const entry of config.pvSources) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)
        || Object.keys(entry).some(key => !['label', 'source', 'unit', 'peakW'].includes(key))
        || typeof entry.label !== 'string' || !entry.label.trim() || entry.label.length > 64
        || /[\u0000-\u001f\u007f]/.test(entry.label)
        || !['W', 'kW', 'auto'].includes(entry.unit)
        || (entry.peakW !== undefined && !validPeak(entry.peakW))) {
        throw new Error('Ungültige zusätzliche PV-Quelle.');
      }
      validateSources({pv: entry.source}, [['pv', 'PV']]);
    }
  }
  if (config.consumers !== undefined) {
    if (!Array.isArray(config.consumers) || config.consumers.length > MAX_SOLAR_CONSUMERS) {
      throw new Error(`Höchstens ${MAX_SOLAR_CONSUMERS} Verbraucher sind erlaubt.`);
    }
    for (const entry of config.consumers) {
      const switched = entry?.sourceType === 'switch';
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)
        || Object.keys(entry).some(key => !(switched
          ? ['label', 'source', 'sourceType', 'ratedPower', 'onValue', 'offValue', 'includedInMain']
          : ['label', 'source', 'unit', 'includedInMain']).includes(key))
        || typeof entry.label !== 'string' || !entry.label.trim() || entry.label.length > 64
        || /[\u0000-\u001f\u007f]/.test(entry.label)
        || typeof entry.includedInMain !== 'boolean'
        || (switched ? !Number.isInteger(entry.ratedPower) || entry.ratedPower < 1 || entry.ratedPower > 999999
          || [entry.onValue, entry.offValue].some(value => typeof value !== 'string' || !value.trim()
            || value !== value.trim() || value.length > 64 || /[\u0000-\u001f\u007f]/.test(value))
          || entry.onValue.toLowerCase() === entry.offValue.toLowerCase()
          : !['W', 'kW', 'auto'].includes(entry.unit))) {
        throw new Error('Ungültiger Verbraucher.');
      }
      validateSources({home: entry.source}, [['home', 'Verbraucher']]);
    }
  }
  if (devices.size > 20) throw new Error('Höchstens 20 verschiedene Devices sind erlaubt.');
  validateSolarPowerUnits(config.powerUnits, { allowAuto: true, extraKeys: solarSplitKeys });
  for (const [key, values] of [['powerUnit', ['W', 'kW', 'auto']], ['energyUnit', ['Wh', 'kWh', 'MWh']]]) {
    if (config[key] !== undefined && !values.includes(config[key])) throw new Error('Ungültige Reading-Einheit.');
  }
  for (const [key, values] of [['gridSign', ['export-positive', 'import-positive']],
    ['batterySign', ['charge-positive', 'discharge-positive']]]) {
    if (config[key] !== undefined && !values.includes(config[key])) throw new Error('Ungültige Vorzeichenkonvention.');
  }
  if (config.threshold !== undefined && (!Number.isInteger(config.threshold) || config.threshold < 0 || config.threshold > 1000)) {
    throw new Error('Der Schwellwert muss zwischen 0 und 1000 Watt liegen.');
  }
  if (config.deriveHome !== undefined && typeof config.deriveHome !== 'boolean') throw new Error('Ungültige Hausverbrauchsberechnung.');
  if (config.history !== undefined) {
    if (!config.history || typeof config.history !== 'object' || Array.isArray(config.history)
      || !Object.keys(config.history).every(key => ['enabled', 'kpis', 'series', 'range', 'granularity'].includes(key))
      || typeof config.history.enabled !== 'boolean') throw new Error('Ungültige Historie.');
    if (config.history.range !== undefined && !['24h', '7d', '30d', '365d'].includes(config.history.range)) {
      throw new Error('Ungültiger Historie-Zeitraum.');
    }
    if (config.history.granularity !== undefined && !['auto', 'raw', '15m', '1h', '1d'].includes(config.history.granularity)) {
      throw new Error('Ungültige Historie-Aggregation.');
    }
    if (config.history.kpis !== undefined) {
      if (!config.history.kpis || typeof config.history.kpis !== 'object' || Array.isArray(config.history.kpis)
        || Object.keys(config.history.kpis).some(key => !['pv_day', 'grid_in_day', 'grid_out_day', 'autarky_day'].includes(key))) {
        throw new Error('Ungültige Historie-KPIs.');
      }
      for (const source of Object.values(config.history.kpis)) {
        if (!source || typeof source !== 'object' || Array.isArray(source)
          || Object.keys(source).length !== 2 || !isValidName(source.device) || !isValidName(source.reading)) {
          throw new Error('Ungültige Historie-KPI-Quelle.');
        }
        devices.add(source.device);
        if (devices.size > 20) throw new Error('Höchstens 20 verschiedene Devices sind erlaubt.');
      }
    }
    if (config.history.series !== undefined) {
      if (!Array.isArray(config.history.series) || config.history.series.length > 12) {
        throw new Error('Höchstens 12 Historie-Serien sind erlaubt.');
      }
      for (const entry of config.history.series) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)
          || Object.keys(entry).some(key => !['label', 'source', 'color', 'unit', 'sourceMode'].includes(key))
          || typeof entry.label !== 'string' || !entry.label.trim() || entry.label.length > 64
          || !/^#[0-9a-fA-F]{6}$/.test(entry.color || '')
          || (entry.unit !== undefined && (typeof entry.unit !== 'string' || entry.unit.length > 16))
          || (entry.sourceMode !== undefined && !['auto', 'dblog', 'filelog'].includes(entry.sourceMode))
          || !entry.source || typeof entry.source !== 'object' || Array.isArray(entry.source)
          || Object.keys(entry.source).length !== 2 || !isValidName(entry.source.device) || !isValidName(entry.source.reading)) {
          throw new Error('Ungültige Historie-Serie.');
        }
        devices.add(entry.source.device);
        if (devices.size > 20) throw new Error('Höchstens 20 verschiedene Devices sind erlaubt.');
      }
    }
  }
}

export function solarReading(source, snapshots) {
  if (!source) return null;
  const group = snapshots?.get(source.device);
  const value = group?.find(item => item.readings?.[source.reading] !== undefined)?.readings[source.reading];
  return value === undefined || value === null ? null : String(value).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 256);
}

export function solarNumber(source, snapshots) {
  const value = solarReading(source, snapshots)?.trim().replace(',', '.');
  if (!value || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function solarEnergyModel(config, snapshots) {
  const threshold = Number.isInteger(config.threshold) ? config.threshold : 10;
  const deadband = value => value === null || !Number.isFinite(value) ? null
    : Math.abs(value) < threshold ? 0 : value;
  const read = key => {
    const source = config.readings?.[key];
    if (config.readingFormat !== 'solarflow') return solarNumber(source, snapshots);
    if (!source) return null;
    const value = snapshots?.get(source?.device)?.find(item => item.readings?.[source.reading] !== undefined)
      ?.readings[source.reading];
    return parseSolarFlowNumber(value, key === 'soc' ? '%' : solarPowerUnit(config, key));
  };
  const power = key => solarPowerUnit(config, key) === 'auto'
    ? normalizeSolarPower(config, key, parseSolarAutoPower(solarReading(config.readings?.[key], snapshots)), 'W')
    : normalizeSolarPower(config, key, read(key));
  const componentPower = (entry, key) => {
    const raw = solarReading(entry.source, snapshots);
    const number = entry.unit === 'auto' ? parseSolarAutoPower(raw)
      : solarNumber(entry.source, snapshots);
    return normalizeSolarPower({powerUnit: entry.unit}, key, number, entry.unit === 'auto' ? 'W' : undefined);
  };
  const pvParts = (config.pvSources || []).map(entry => ({
    label: entry.label, value: componentPower(entry, 'pv'),
  }));
  const consumers = (config.consumers || []).map(entry => {
    let value;
    if (entry.sourceType === 'switch') {
      const state = solarReading(entry.source, snapshots)?.trim().toLowerCase();
      const valid = Number.isInteger(entry.ratedPower) && entry.ratedPower > 0 && entry.ratedPower <= 999999
        && typeof entry.onValue === 'string' && entry.onValue.trim()
        && typeof entry.offValue === 'string' && entry.offValue.trim()
        && entry.onValue.toLowerCase() !== entry.offValue.toLowerCase();
      value = valid && state && state === entry.onValue.toLowerCase() ? entry.ratedPower
        : valid && state && state === entry.offValue.toLowerCase() ? 0 : null;
    } else value = componentPower(entry, 'home');
    return { label: entry.label, value, includedInMain: entry.includedInMain,
      ...(entry.sourceType === 'switch' ? {fixedPower: true} : {}) };
  });
  const primaryPv = power('pv');
  const pv = primaryPv === null || pvParts.some(part => part.value === null)
    ? null : primaryPv + pvParts.reduce((sum, part) => sum + part.value, 0);
  const splitPower = (positive, negative) => {
    const first = power(positive), second = power(negative);
    if (first === null || second === null || first < 0 || second < 0 || first > 0 && second > 0) return null;
    return deadband(first - second);
  };
  const values = { pv: Number.isFinite(pv) ? pv : null, home: power('home'),
    grid: config.gridMode === 'split' ? splitPower('gridExport', 'gridImport') : power('grid'),
    bat: config.batteryMode === 'split' ? splitPower('batteryCharge', 'batteryDischarge') : power('battery') };
  if (config.gridMode !== 'split') values.grid = deadband(values.grid);
  if (config.batteryMode !== 'split') values.bat = deadband(values.bat);
  const derivedHome = config.homeMode === 'balance';
  if (derivedHome) {
    if ([values.pv, values.grid, values.bat].some(value => value === null)) values.home = null;
    else {
      const total = values.pv - values.grid - values.bat;
      values.home = Number.isFinite(total) ? Math.max(0, total) : null;
    }
  }
  const included = consumers.filter(consumer => consumer.includedInMain);
  const includedTotal = included.reduce((sum, consumer) => sum + consumer.value, 0);
  const remainingHome = values.home === null || included.some(consumer => consumer.value === null)
    || !Number.isFinite(includedTotal) ? null : Math.max(0, values.home - includedTotal);
  const missingSupply = ['grid', 'bat'].some(key => values[key] === null);
  const balance = solarBalance(values, missingSupply);
  const autarky = balance !== 'balanced' || values.home === null ? null
    : values.home === 0 ? 100 : Math.max(0, Math.min(100,
      Math.round((values.home - Math.max(0, -values.grid)) / values.home * 100)));
  const utilization = (value, peak) => value === null || !Number.isInteger(peak) || peak < 1
    ? null : Math.min(100, Math.round(value / peak * 100));
  const peaks = [config.pvPeakW, ...(config.pvSources || []).map(entry => entry.peakW)];
  const totalPeak = peaks.every(peak => Number.isInteger(peak) && peak > 0)
    ? peaks.reduce((sum, peak) => sum + peak, 0) : null;
  const flows = balance !== 'unknown' ? computeFlows(values) : {};
  const soc = read('soc');
  return { values, flows, balance, pvParts, primaryPv, consumers, remainingHome, derivedHome, autarky,
    primaryUtilization: utilization(primaryPv, config.pvPeakW),
    pvUtilizations: pvParts.map((part, index) => utilization(part.value, config.pvSources[index].peakW)),
    pvUtilization: utilization(values.pv, totalPeak),
    batteryUtilization: values.bat === null ? null
      : utilization(Math.abs(values.bat), config.batteryMaxW),
    soc: soc === null ? null : Math.max(0, Math.min(100, soc)),
    status: solarReading(config.readings?.status, snapshots) };
}
