import { isValidName } from './fhem-client.js';
import { schema5WidgetSuggestions } from './fcui-schema5-setup-wizard.js';
import { suggestedReading } from './device-suggestions.js';
import { sliderCommands } from './slider-commands.js';
import { parseDiscreteSetCommands } from './select-commands.js';
import { solarEnergySuggestions, solarPowerReadings } from './solar-energy-suggestions.js';
import { contactReading } from './contact-status.js';
import { batteryReading } from './battery-status.js';
import { climateReadings } from './climate-values.js';
import { deviceStatusReading } from './device-status.js';
import { suggestedLightWidget } from './light-widget.js';

export function deviceWidgetSuggestions(device, devices = [], logInfo = null) {
  if (!device || !isValidName(device.name) || !Array.isArray(devices)) {
    throw new Error('Ungültiges Device oder Geräteliste');
  }
  const readings = device.readings && typeof device.readings === 'object'
    && !Array.isArray(device.readings) ? device.readings : {};
  const names = Object.keys(readings).filter(isValidName);
  const title = (typeof device.alias === 'string' && !/[\x00-\x1f\x7f]/.test(device.alias)
    && device.alias.trim() ? device.alias.trim() : device.name).slice(0, 64);
  const result = new Map();
  const add = (type, fields) => result.set(type, { title, ...fields });
  const reading = suggestedReading(names, 'fhem-value') || names[0];
  const contactReadings = Object.fromEntries(Object.entries(readings)
    .filter(([name]) => /contact|window|door|fenster|tuer|tür/i.test(name)));
  const contact = contactReading(contactReadings)
    || (/contact|window|door|fenster|tuer|tür/i.test(device.type || '') ? contactReading(readings) : '');
  if (contact) add('contact-card', { device: device.name, reading: contact, variant: 'contact' });
  const battery = batteryReading(readings);
  if (battery) add('battery-card', {device: device.name, reading: battery, variant: 'battery'});
  const status = deviceStatusReading(readings);
  if (status) add('device-status-card', {device:device.name, reading:status, variant:'device-status'});
  const climate = climateReadings(readings);
  if (climate.temperature && climate.humidity) add('climate-card', {device:device.name,
    reading:climate.temperature, humidityReading:climate.humidity, variant:'climate'});
  if (reading) {
    add('fhem-value', { device: device.name, reading });
    add('fhem-icon', { device: device.name, reading: names.includes('state') ? 'state' : reading });
    add('fhem-table', { rows: names.slice(0, 20).map((name) => ({ device: device.name, reading: name })) });
  }
  const candidates = [device, ...devices.filter((entry) => entry.parent === device.name && isValidName(entry.name))];
  for (const candidate of candidates) {
    for (const suggestion of schema5WidgetSuggestions(candidate)) {
      if (['thermostat', 'fhem-solarflow'].includes(suggestion.type) && !result.has(suggestion.type)) {
        const { type, label, ...fields } = suggestion;
        add(type, fields);
      }
    }
    if (solarPowerReadings(candidate, true).length) {
      const solar = solarEnergySuggestions([candidate, ...devices.filter(entry => entry.name !== candidate.name)], candidate.name);
      if (!result.has('fhem-solarflow')) {
        const readings = Object.fromEntries(['pv', 'home', 'grid', 'battery', 'soc']
          .filter(key => solar.readings[key]).map(key => [key, solar.readings[key]]));
        add('fhem-solarflow', { device: candidate.name, readings, deriveHome: false });
      }
      if (!result.has('fhem-solar-energy')) {
        add('fhem-solar-energy', { readings: solar.readings, sections: solar.sections,
          ...(!solarPowerReadings(candidate).length ? { deriveHome: false } : {}) });
      }
    }
  }
  const sets = typeof device.sets === 'string' ? device.sets : '';
  // Bare FHEM set entries do not prove that a command takes no argument.
  // Offer everyday actuator actions, not sensor maintenance or reset commands.
  const noArgs = sets.split(/\s+/).filter((entry) =>
    /^(?:on|off|toggle|up|down|stop|open|close)(?::noArg)?$/.test(entry)).map((entry) => entry.split(':')[0]);
  if (noArgs.length) {
    add('fhem-button', { device: device.name, command: noArgs.includes('toggle') ? 'toggle' : noArgs[0] });
  }
  if (noArgs.includes('on') && noArgs.includes('off') && names.includes('state')
    && /^(?:on|off)$/.test(readings.state)) {
    add('fhem-switch', { device: device.name, reading: 'state', on: 'on', off: 'off' });
    add('light-card', { device: device.name, reading: 'state', on: 'on', off: 'off', variant: 'light', showLabel: true });
  }
  const light = suggestedLightWidget(device);
  if (light) add('fhem-light', light);
  const sliderReading = (command) => names.includes(command) ? command
    : command === 'dim' && names.includes('pct') ? 'pct' : '';
  const slider = sliderCommands(sets).find(({ command }) => sliderReading(command));
  if (slider) {
    add('fhem-slider', { device: device.name, command: slider.command,
      reading: sliderReading(slider.command) });
  }
  const selection = parseDiscreteSetCommands(sets).find(({ command }) => names.includes(command));
  if (selection) {
    add('fhem-select', { device: device.name, command: selection.command,
      reading: names.includes(selection.command) ? selection.command : '',
      mode: 'dropdown' });
  }
  if (device.type === 'FB_CALLLIST') add('fhem-calllist', { device: device.name });
  if (device.type === 'VolvoConnect') add('fhem-volvoconnect', { device: device.name, showGallery: true });
  if (logInfo && /^(?:dblog|filelog)$/.test(logInfo.source) && Array.isArray(logInfo.readings)) {
    const logged = logInfo.readings.filter((name) => names.includes(name)
      && String(readings[name]).trim() !== '' && Number.isFinite(Number(readings[name])));
    const historyReading = suggestedReading(logged, 'fhem-chart') || logged[0];
    if (historyReading) add('fhem-chart', { device: device.name, reading: historyReading, source: logInfo.source });
  }
  const placeholder = reading ? `{{${device.name}:${reading}}}` : '';
  add('text', { html: placeholder ? `<p>${placeholder}</p>` : '' });
  add('fhem-html', { html: placeholder ? `<p>${placeholder}</p>` : '', devices: placeholder ? [device.name] : [] });
  return result;
}
