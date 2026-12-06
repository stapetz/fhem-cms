import { lightSetOffers, lightValueOnStep } from './light-widget.js';
import { sliderCommands, sliderReadingNumber } from './slider-commands.js';

const BARE_ACTIONS = new Set(['up', 'down', 'stop', 'open', 'close']);

export function coverActionCommands(sets) {
  return lightSetOffers(sets)
    .filter(offer => offer.offer === 'noArg' || (offer.bare && BARE_ACTIONS.has(offer.command)))
    .map(offer => offer.command);
}

export function coverPositionCommands(sets) {
  const offers = lightSetOffers(sets);
  return sliderCommands(sets).filter(range => offers.some(offer => {
    const values = /^slider,([^,]+),([^,]+),([^,]+)$/.exec(offer.offer)?.slice(1).map(Number);
    return offer.command === range.command && values
      && values[0] === range.min && values[1] === range.step && values[2] === range.max;
  }));
}

export function coverPosition(device, reading, command) {
  const range = coverPositionCommands(device?.sets).find(item => item.command === command);
  const raw = device?.readings?.[reading];
  const value = sliderReadingNumber(typeof raw === 'number' ? String(raw) : raw);
  return range && value !== null && value >= range.min && value <= range.max
    ? {range, value} : null;
}

export function coverValueAllowed(value, range) {
  return typeof value === 'number' && Number.isFinite(value) && range
    && value >= range.min && value <= range.max && lightValueOnStep(value, range);
}

export function coverOffline(device) {
  return String(device?.readings?.reachable ?? '').toLowerCase() === '0'
    || String(device?.readings?.Activity ?? '').toLowerCase() === 'dead';
}