export const solarPowerKeys = ['pv', 'home', 'grid', 'battery'];

// PV versorgt zuerst Haus, Speicher und Netz; danach folgen Speicher und Netz.
export function computeFlows(values) {
  const supply = { pv: values.pv || 0, bat: values.bat < 0 ? -values.bat : 0, grid: values.grid < 0 ? -values.grid : 0 };
  const demand = { home: values.home || 0, bat: values.bat > 0 ? values.bat : 0, grid: values.grid > 0 ? values.grid : 0 };
  const order = { pv: ['home', 'bat', 'grid'], bat: ['home', 'grid'], grid: ['home', 'bat'] };
  const flows = {};
  for (const source of ['pv', 'bat', 'grid']) {
    for (const target of order[source]) {
      const amount = Math.min(supply[source], demand[target]);
      if (amount > 0) {
        flows[`${source}>${target}`] = amount;
        supply[source] -= amount;
        demand[target] -= amount;
      }
    }
  }
  return flows;
}

export function formatSolarPower(watts) {
  if (watts === null || !Number.isFinite(watts)) return { value: '–', unit: '' };
  const kw = Math.abs(watts) >= 1000;
  const value = kw ? watts / 1000 : watts;
  return { value: value.toLocaleString('de-DE', { maximumFractionDigits: kw ? 2 : 1 }), unit: kw ? 'kW' : 'W' };
}

export function solarBalance(values, missingSource) {
  if (values.pv === null || values.home === null || missingSource) return 'unknown';
  const input = values.pv + Math.max(0, -(values.grid ?? 0)) + Math.max(0, -(values.bat ?? 0));
  const output = values.home + Math.max(0, values.grid ?? 0) + Math.max(0, values.bat ?? 0);
  return Number.isFinite(input) && Number.isFinite(output) && input === output ? 'balanced' : 'unbalanced';
}

export function solarSourceDetails(config, snapshots, sources) {
  const labels = { pv: 'PV', home: 'Haus', grid: 'Netz', battery: 'Speicher',
    gridImport: 'Netzbezug', gridExport: 'Netzeinspeisung',
    batteryCharge: 'Speicher laden', batteryDischarge: 'Speicher entladen' };
  return Object.keys(labels).filter(key => sources[key]).map(key => {
    const source = sources[key];
    const raw = snapshots?.get(source.device)?.find(item => item.readings?.[source.reading] !== undefined)
      ?.readings[source.reading];
    const value = raw === undefined || raw === null ? 'nicht verfügbar'
      : String(raw).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 256) || 'leer';
    const sign = key === 'grid' && config.gridMode !== 'split'
      ? `; positiv bedeutet ${config.gridSign === 'import-positive' ? 'Bezug' : 'Einspeisung'}`
      : key === 'battery' && config.batteryMode !== 'split'
        ? `; positiv bedeutet ${config.batterySign === 'discharge-positive' ? 'Entladen' : 'Laden'}`
        : key === 'grid' && config.gridMode === 'split' || key === 'battery' && config.batteryMode === 'split'
          ? '; im getrennten Modus nicht verwendet' : '';
    return `${labels[key]}: ${source.device} / ${source.reading}; Rohwert: ${value}; eingestellte Einheit: ${solarPowerUnit(config, key)}${sign}`;
  }).join('\n');
}

export function solarComponentSourceDetails(config, snapshots) {
  return [
    ...(config.pvSources || []).map(entry => ({...entry, key: 'pv'})),
    ...(config.consumers || []).map(entry => ({...entry, key: 'home'})),
  ].filter(entry => entry.source?.device && entry.source?.reading)
    .map(entry => {
      if (entry.sourceType === 'switch') {
        const raw = snapshots?.get(entry.source.device)?.find(item => item.readings?.[entry.source.reading] !== undefined)
          ?.readings[entry.source.reading];
        const value = raw === undefined || raw === null ? 'nicht verfügbar'
          : String(raw).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 256) || 'leer';
        return `${entry.label}: ${entry.source.device} / ${entry.source.reading}; Schaltwert: ${value}; feste Leistung: ${entry.ratedPower} W`;
      }
      return `${entry.label}: ${solarSourceDetails({powerUnit: entry.unit}, snapshots, {[entry.key]: entry.source})}`;
    })
    .join('\n');
}

export function solarSourceSnapshots(snapshots, devices) {
  const result = new Map(snapshots instanceof Map ? snapshots : []);
  for (const device of devices || []) {
    if (device?.name) result.set(device.name, [...(result.get(device.name) || []), device]);
  }
  return result;
}

export function solarPowerUnit(config, key) {
  return config.powerUnits?.[key] ?? (config.type === 'fhem-solarflow' ? config.unit : config.powerUnit) ?? 'W';
}

export function parseSolarFlowNumber(value, unit) {
  if (value === undefined || value === null) return null;
  const match = /^([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?)\s*(kW|W|%)?$/i.exec(String(value).trim());
  if (!match || (match[2] && match[2] !== unit)) return null;
  const number = Number(match[1].replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

export function parseSolarAutoPower(value) {
  if (value === undefined || value === null) return null;
  const match = /^([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?)\s*(kW|W)?$/i.exec(String(value).trim());
  if (!match) return null;
  const watts = Number(match[1].replace(',', '.')) * (match[2]?.toLowerCase() === 'kw' ? 1000 : 1);
  return Number.isFinite(watts) ? watts : null;
}

export function validateSolarPowerUnits(units, { allowAuto = false, extraKeys = [] } = {}) {
  if (units === undefined) return;
  if (!units || typeof units !== 'object' || Array.isArray(units)
    || Object.entries(units).some(([key, unit]) => !solarPowerKeys.includes(key) && !extraKeys.includes(key)
      || !['W', 'kW', ...(allowAuto ? ['auto'] : [])].includes(unit))) {
    throw new Error('Ungültige quellspezifische Leistungseinheit.');
  }
}

export function normalizeSolarPower(config, key, value, unitOverride) {
  if (value === null) return null;
  const unit = unitOverride ?? solarPowerUnit(config, key);
  const power = value * (unit === 'kW' ? 1000 : 1);
  if (!Number.isFinite(power)) return null;
  if (['pv', 'home', 'gridImport', 'gridExport', 'batteryCharge', 'batteryDischarge'].includes(key) && power < 0) return null;
  if (key === 'grid' && config.gridSign === 'import-positive'
    || key === 'battery' && config.batterySign === 'discharge-positive') return -power || 0;
  return power;
}
