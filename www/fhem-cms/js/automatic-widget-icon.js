import { contactStatus } from './contact-status.js';
import { batteryStatus } from './battery-status.js';
import { deviceStatus } from './device-status.js';
import { climateValue } from './climate-values.js';

const paths = {
  temperatureCold: 'M12 3a3 3 0 0 0-3 3v9a5 5 0 1 0 6 0V6a3 3 0 0 0-3-3z M12 15v3',
  temperatureNormal: 'M12 3a3 3 0 0 0-3 3v9a5 5 0 1 0 6 0V6a3 3 0 0 0-3-3z M12 10v8',
  temperatureHot: 'M12 3a3 3 0 0 0-3 3v9a5 5 0 1 0 6 0V6a3 3 0 0 0-3-3z M12 6v12',
  humidityLow: 'M12 3C10 7 6 11 6 15a6 6 0 0 0 12 0c0-4-4-8-6-12z M10 17h4',
  humidityNormal: 'M12 3C10 7 6 11 6 15a6 6 0 0 0 12 0c0-4-4-8-6-12z M9 15h6 M10 18h4',
  humidityHigh: 'M12 3C10 7 6 11 6 15a6 6 0 0 0 12 0c0-4-4-8-6-12z M10 12h4 M9 15h6 M10 18h4',
  contactOpen: 'M4 21h16M6 21V3h12v18M9 19V5l6-2v16z M12 12h.1',
  contactClosed: 'M4 21h16M6 21V3h12v18M9 5h6v14H9z M13 12h.1',
  batteryFull: 'M3 7h16v10H3z M19 10h2v4h-2 M6 10h10v4H6z',
  batteryMedium: 'M3 7h16v10H3z M19 10h2v4h-2 M6 10h6v4H6z',
  batteryLow: 'M3 7h16v10H3z M19 10h2v4h-2 M6 10h2v4H6z',
  batteryUnknown: 'M3 7h16v10H3z M19 10h2v4h-2 M9 10a2 2 0 1 1 3 2c-1 .5-1 1-1 2 M11 16h.1',
  online: 'M4 12l5 5L20 6 M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20',
  offline: 'M8 8l8 8 M16 8l-8 8 M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20',
  unknown: 'M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3 M12 17v.1 M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20',
  on: 'M9 18h6 M10 21h4 M8 15a7 7 0 1 1 8 0l-1 2H9z M12 1V0 M3 4 2 3 M21 4l1-1',
  off: 'M9 18h6 M10 21h4 M8 15a7 7 0 1 1 8 0l-1 2H9z M4 3l16 18',
};

const icons = Object.freeze(Object.fromEntries(Object.entries(paths).map(([key, path]) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  return [key, `data:image/svg+xml,${encodeURIComponent(svg)}`];
})));

export function isAutomaticIconUrl(url) {
  return Object.values(icons).includes(url);
}

export function automaticWidgetIcon(widget, raw, iconUrlForName) {
  if (widget.type === 'fhem-switch' || widget.type === 'fhem-light') {
    const on = widget.type === 'fhem-light' ? widget.onValue : widget.on;
    const off = widget.type === 'fhem-light' ? widget.offValue : widget.off;
    return icons[raw !== null && raw !== undefined && raw === on ? 'on'
      : raw !== null && raw !== undefined && raw === off ? 'off' : 'unknown'];
  }
  if (widget.type !== 'smart-card' && widget.type !== 'fhem-value') return '';
  const reading = widget.reading || '';
  const variant = (widget.variant && widget.variant !== 'sensor' ? widget.variant : '') || (/^(?:contact|window|door)$/i.test(reading) ? 'contact'
    : /^(?:battery|batteryState|batteryPercent|batteryLevel|batteryChargeLevel)$/i.test(reading) ? 'battery'
      : /^(?:Activity|connection|connectionState|deviceStatus|availability)$/i.test(reading) ? 'device-status' : '');
  if (variant === 'contact') {
    const state = contactStatus(raw, widget.openValue, widget.closedValue);
    const name = state === 'open' ? 'fts_window_1w_open' : state === 'closed' ? 'fts_window_1w' : '';
    const iconUrl = name && typeof iconUrlForName === 'function' ? iconUrlForName(name) : '';
    if (iconUrl) return iconUrl;
    return icons[state === 'open' ? 'contactOpen' : state === 'closed' ? 'contactClosed' : 'unknown'];
  }
  if (variant === 'battery') {
    const status = batteryStatus(raw, widget.reading);
    const value = /^(\d+(?:[.,]\d+)?) %/.exec(status);
    if (value) {
      const percent = Number(value[1].replace(',', '.'));
      return icons[percent <= 20 ? 'batteryLow' : percent <= 60 ? 'batteryMedium' : 'batteryFull'];
    }
    return icons[status === 'Batterie niedrig' ? 'batteryLow'
      : status === 'Batterie in Ordnung' ? 'batteryFull' : 'batteryUnknown'];
  }
  if (variant === 'device-status') {
    const status = deviceStatus(raw);
    return icons[status === 'Erreichbar' ? 'online' : status === 'Nicht erreichbar' ? 'offline'
      : status === 'Offen' ? 'contactOpen' : status === 'Geschlossen' ? 'contactClosed' : 'unknown'];
  }
  const temperature = variant === 'climate' || /^(?:temperature|measured-temp|measuredTemperature|temp|ACTUAL_TEMPERATURE|actualTemperature)$/i.test(reading);
  const humidity = /^(?:humidity|relativeHumidity)$/i.test(reading);
  if (temperature || humidity) {
    const value = climateValue(raw, humidity && !temperature ? 'humidity' : 'temperature');
    if (value === '–') return icons.unknown;
    const number = Number(value.replace(',', '.'));
    if (temperature && widget.unit && !['°C', 'C'].includes(widget.unit)) return icons.temperatureNormal;
    return temperature ? icons[number < 15 ? 'temperatureCold' : number < 25 ? 'temperatureNormal' : 'temperatureHot']
      : icons[number < 30 ? 'humidityLow' : number <= 60 ? 'humidityNormal' : 'humidityHigh'];
  }
  return '';
}
