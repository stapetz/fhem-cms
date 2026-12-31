import { validateSolarEnergy } from './solar-energy.js';

const sourceFields = ['pv', 'home', 'grid', 'battery', 'soc'];
const solarFields = new Set([
  'id', 'type', 'device', 'readings', 'unit', 'powerUnits', 'gridSign', 'batterySign',
  'threshold', 'deriveHome', 'title', 'showTitle', 'grid', 'rect', 'position', 'groupId',
  'hideOnMobile', 'forceCard', 'placement', 'responsive', 'showOnPin', 'visibility', 'subtitle',
]);

export function migrateSolarFlow(original, edited = original) {
  if (original?.type !== 'fhem-solarflow' || edited?.type !== 'fhem-solarflow'
    || original.id !== edited.id) throw new Error('Ungültiges SolarFlow-Widget für die Übertragung.');
  const unsupported = [...new Set([...Object.keys(original), ...Object.keys(edited)])]
    .filter(key => !solarFields.has(key));
  if (unsupported.length) {
    throw new Error(`Übertragung nicht möglich: Einstellungen ohne Entsprechung: ${unsupported.join(', ')}.`);
  }
  const readings = {};
  for (const [key, value] of Object.entries(edited.readings || {})) {
    if (!sourceFields.includes(key)) throw new Error(`Übertragung nicht möglich: unbekannte Quelle ${key}.`);
    const source = typeof value === 'string' ? { device: edited.device, reading: value } : value;
    readings[key] = structuredClone(source);
  }
  for (const key of Object.keys(original.readings || {})) {
    if (!sourceFields.includes(key)) throw new Error(`Übertragung nicht möglich: unbekannte Quelle ${key}.`);
  }
  const result = {
    id: original.id, type: 'fhem-solar-energy', readings, sections: [],
    powerUnit: edited.unit || 'W', layoutVariant: 'solarflow', readingFormat: 'solarflow',
  };
  for (const key of ['grid', 'rect', 'position', 'groupId', 'hideOnMobile', 'forceCard']) {
    const value = Object.hasOwn(edited, key) ? edited[key] : original[key];
    if (value !== undefined) result[key] = structuredClone(value);
  }
  for (const key of ['placement', 'responsive', 'showOnPin', 'visibility', 'subtitle']) {
    const value = Object.hasOwn(edited, key) ? edited[key] : original[key];
    if (value !== undefined) result[key] = structuredClone(value);
  }
  for (const key of ['powerUnits', 'gridSign', 'batterySign', 'threshold', 'title']) {
    if (edited[key] !== undefined) result[key] = structuredClone(edited[key]);
  }
  if (original.deriveHome !== undefined) result.deriveHome = original.deriveHome;
  if (edited.showTitle === false || !edited.title) result.showTitle = false;
  validateSolarEnergy(result);
  return result;
}
