import { isValidName } from './fhem-client.js';
import { thermostatBatterySources } from './device-suggestions.js';

export function groupSnapshots(mains, devices) {
  const byName = new Map(devices.map(item => [item.name, item]));
  const groups = new Map();
  for (const name of mains) {
    const device = byName.get(name);
    if (!device) continue;
    groups.set(name, [device, ...devices.filter(item => item.parent === name)
      .sort((a, b) => a.name.localeCompare(b.name))]);
  }
  return groups;
}

export function attachThermostatBatterySources(groups, names, devices) {
  for (const name of names) {
    const group = groups.get(name);
    if (group?.length) group.batterySources = thermostatBatterySources(group[0], devices);
  }
  return groups;
}

export async function loadThermostatBatterySources(client, groups, names) {
  const parents = [...new Set(names.map(name => groups.get(name)?.[0]?.parent).filter(isValidName))];
  if (!parents.length) return groups;
  const devices = await client.jsonlist(parents.flatMap(name => [name, `device=${name}`]).join(','));
  return attachThermostatBatterySources(groups, names, devices);
}
