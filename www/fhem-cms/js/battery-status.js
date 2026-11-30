export function batteryStatus(value, reading) {
  if (typeof value !== 'string' && typeof value !== 'number') return 'Unbekannt';
  const text = String(value).trim();
  if (/^(?:ok|normal|good)$/i.test(text)) return 'Batterie in Ordnung';
  if (/^(?:low|critical|empty|replace)$/i.test(text)) return 'Batterie niedrig';
  const match = /^(\d+(?:[.,]\d+)?)\s*(%)?$/.exec(text);
  if (match && (match[2] || /^(?:batteryPercent|batteryChargeLevel)$/i.test(reading || ''))) {
    const percent = Number(match[1].replace(',', '.'));
    if (percent >= 0 && percent <= 100) {
      return `${match[1]} %${percent <= 20 ? ' · Batterie niedrig' : ''}`;
    }
  }
  return 'Unbekannt';
}

export function batteryReading(readings) {
  if (!readings || typeof readings !== 'object' || Array.isArray(readings)) return '';
  return ['battery', 'batteryState', 'batteryPercent', 'batteryLevel', 'batteryChargeLevel']
    .find(name => Object.hasOwn(readings, name) && batteryStatus(readings[name], name) !== 'Unbekannt') || '';
}
