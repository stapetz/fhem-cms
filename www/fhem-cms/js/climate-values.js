export function climateValue(value, kind) {
  if (typeof value !== 'string' && typeof value !== 'number') return '–';
  const text = String(value).trim();
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(text)) return '–';
  const number = Number(text.replace(',', '.'));
  if (!Number.isFinite(number) || (kind === 'humidity' && (number < 0 || number > 100))) return '–';
  return text;
}

export function climateReadings(readings) {
  if (!readings || typeof readings !== 'object' || Array.isArray(readings)) return {};
  const find = names => names.find(name => Object.hasOwn(readings, name));
  return {
    temperature: find(['temperature', 'measured-temp', 'measuredTemperature', 'temp', 'actualTemperature', 'ACTUAL_TEMPERATURE']),
    humidity: find(['humidity', 'relativeHumidity', 'HUMIDITY']),
  };
}
