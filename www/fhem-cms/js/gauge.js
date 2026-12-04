import { sliderReadingNumber } from './slider-commands.js';

export function gaugeReading(raw, min, max) {
  const value = sliderReadingNumber(typeof raw === 'number' ? String(raw) : raw);
  if (value === null || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
  return {value, fraction:Math.max(0, Math.min(1, (value - min) / (max - min)))};
}

export function validateGauge(config) {
  if (!['bar', 'semicircle'].includes(config.style)) throw new Error('Ungültige Darstellung');
  if (![config.min, config.max].every(value => Number.isFinite(value) && Math.abs(value) <= 1000000000)
    || config.min >= config.max) throw new Error('Minimum und Maximum müssen endlich und aufsteigend sein.');
  if (![config.colorStart, config.colorEnd].every(value => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)))
    throw new Error('Ungültiger Farbverlauf');
}
