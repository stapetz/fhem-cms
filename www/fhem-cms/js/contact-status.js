const OPEN = new Set(['open', 'opened', 'auf', 'offen', 'geöffnet', 'geoeffnet']);
const CLOSED = new Set(['closed', 'close', 'zu', 'geschlossen']);

export function contactStatus(value, openValue = '', closedValue = '') {
  if (typeof value !== 'string' && typeof value !== 'number') return 'unknown';
  const normal = input => String(input).trim().toLocaleLowerCase('de');
  const current = normal(value);
  if (!current) return 'unknown';
  const open = openValue ? current === normal(openValue) : OPEN.has(current);
  const closed = closedValue ? current === normal(closedValue) : CLOSED.has(current);
  return open === closed ? 'unknown' : open ? 'open' : 'closed';
}

export function contactReading(readings) {
  if (!readings || typeof readings !== 'object' || Array.isArray(readings)) return '';
  const names = ['contact', 'window', 'door', 'state', ...Object.keys(readings)];
  return names.find(name => /^[A-Za-z0-9_.-]+$/.test(name)
    && Object.hasOwn(readings, name) && contactStatus(readings[name]) !== 'unknown') || '';
}
