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

export function deviceContactCandidates(device) {
  const readings = device?.readings;
  if (!readings || typeof readings !== 'object' || Array.isArray(readings)) return [];
  return Object.keys(readings).filter(name => isValidName(name)
    && !/^windowOpen(?:Duration|Temperature)$/i.test(name)
    && /contact|window|door|fenster|tuer|tür/i.test(name));
}

export function deviceContactReading(device, { requireUnique = false } = {}) {
  const readings = device?.readings;
  if (!readings || typeof readings !== 'object' || Array.isArray(readings)) return '';
  const valid = Object.fromEntries(Object.entries(readings).filter(([name]) => isValidName(name)));
  const explicit = Object.fromEntries(deviceContactCandidates(device).map(name => [name, valid[name]]));
  if (requireUnique) {
    const matches = Object.entries(explicit);
    if (matches.length) return matches.length === 1 && contactStatus(matches[0][1]) !== 'unknown'
      ? matches[0][0] : '';
    return /contact|window|door|fenster|tuer|tür/i.test(device.type || '')
      && Object.hasOwn(valid, 'state') && contactStatus(valid.state) !== 'unknown' ? 'state' : '';
  }
  return contactReading(explicit)
    || (/contact|window|door|fenster|tuer|tür/i.test(device.type || '') ? contactReading(valid) : '');
}
import { isValidName } from './fhem-client.js';
