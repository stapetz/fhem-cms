import { formatDateDisplay } from './date-display.js';

export const MODE_LABELS = {
  auto: 'Auto', manual: 'Manuell', boost: 'Boost', day: 'Tag', night: 'Nacht',
  eco: 'Eco', comfort: 'Komfort'
};

export function thermostatMode(value) {
  if (typeof value !== 'string' || !value) return { text: '', pending: false };
  const pending = /^set_/i.test(value);
  const mode = pending ? value.slice(4) : value;
  const key = mode.toLowerCase();
  return { text: Object.hasOwn(MODE_LABELS, key) ? MODE_LABELS[key]
    : key === 'manuel' ? 'Manuell' : formatDateDisplay(mode), pending };
}

export function pendingModeReading(reading, value) {
  if (typeof value !== 'string' || !/^set_/i.test(value)) return null;
  if (!/^(?:mode|controlmode|r-controlmode|control_mode)$/i.test(reading || '')
    && !/^set_(?:auto|manual|manuel|boost|day|night|eco|comfort)$/i.test(value)) return null;
  const mode = thermostatMode(value);
  return mode.text ? mode : null;
}