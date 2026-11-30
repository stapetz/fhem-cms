export function deviceStatus(value) {
  if (typeof value !== 'string') return 'Unbekannt';
  const text = value.trim().toLowerCase();
  if (['alive', 'online', 'reachable', 'connected'].includes(text)) return 'Erreichbar';
  if (['dead', 'offline', 'unreachable', 'disconnected'].includes(text)) return 'Nicht erreichbar';
  if (['open', 'opened'].includes(text)) return 'Offen';
  if (['closed', 'close'].includes(text)) return 'Geschlossen';
  return 'Unbekannt';
}

export function deviceStatusReading(readings) {
  if (!readings || typeof readings !== 'object' || Array.isArray(readings)) return '';
  return ['Activity', 'activity', 'connection', 'connectionState', 'deviceStatus', 'availability']
    .find(name => Object.hasOwn(readings, name) && deviceStatus(readings[name]) !== 'Unbekannt') || '';
}
