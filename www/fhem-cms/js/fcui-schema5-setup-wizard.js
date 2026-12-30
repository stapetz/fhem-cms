import { isValidName } from './fhem-client.js';
import { arrangeSchema5Widgets, schema5GridItems } from './fcui-schema5-layout.js';
import { READING_PRESETS, suggestedReading, thermostatTargetCommand } from './device-suggestions.js';
import { solarPowerReadings, suggestedSolarSource } from './solar-energy-suggestions.js';
import { defaultWizardWidgetRegistry } from './wizard-widget-registry.js';
import { planWizardBento } from './wizard-bento-layout.js';
import { CMS_THEMES } from './fcui-schema5-appearance.js';
import { cmsPageCanvas, cmsPageNavigationRect, fitFreeformRect } from './fcui-freeform-layout.js';
import { sliderCommandReading, sliderCommands, sliderReadingNumber } from './slider-commands.js';
import { deviceContactCandidates } from './contact-status.js';
const MAGIC_DEVICE_TYPES = new Set(['CUL_HM', 'MAX', 'HMCCUCHN', 'HMCCUDEV', 'LaCrosse', 'Shelly', 'IT', 'MQTT2_DEVICE', 'MQTT_DEVICE', 'SolaxModbus', 'VolvoConnect']);
const MAGIC_SYSTEM_TYPES = new Set([
  'fhemweb', 'filelog', 'dblog', 'autocreate', 'notify', 'at', 'doif',
  'telnet', 'eventtypes', 'svg', 'allowed',
]);
const MAGIC_MAX_ROOMS = 50;
const MAGIC_MAX_WIDGETS = 200;
const GUIDED_PURPOSES = Object.freeze([
  ['house', 'Ganzes Haus'], ['room', 'Ein Raum'], ['energy', 'Energie'], ['security', 'Sicherheit'],
]);
const WIZARD_TARGETS = Object.freeze({
  phone: {width: 390, height: 844, columns: 2, rotatedColumns: 4, margin: 16, gap: 12},
  tablet: {width: 1024, height: 768, columns: 8, rotatedColumns: 6, margin: 24, gap: 16},
  'tablet-large': {width: 1280, height: 800, columns: 8, rotatedColumns: 6, margin: 24, gap: 16},
  desktop: {width: 1920, height: 1080, columns: 12, margin: 24, gap: 16},
});
const MAGIC_TECHNICAL_ROOMS = new Set([
  ...[...MAGIC_DEVICE_TYPES].map((type) => type.toLowerCase()),
  'at', 'dblog', 'filelog', 'fhem cms', 'fhem-cms', 'hidden', 'notify', 'unsorted',
]);

function magicSystemDevice(device) {
  return MAGIC_SYSTEM_TYPES.has(typeof device?.type === 'string' ? device.type.toLowerCase() : '');
}

function magicBackgroundUpload(result) {
  if (typeof result === 'string') return {path:result, cleanupToken:undefined};
  if (!result || typeof result !== 'object'
    || typeof result.path !== 'string' || !/^media\/[0-9a-f]{32}\.(?:png|jpg|gif)$/.test(result.path)
    || typeof result.cleanupToken !== 'string' || !/^[0-9a-f]{32}$/.test(result.cleanupToken)) {
    throw new Error('Ungültige Antwort auf Magic-Hintergrundupload');
  }
  return result;
}

export function wizardTargetLayout(name, rotate) {
  if (typeof name !== 'string' || !Object.hasOwn(WIZARD_TARGETS, name) || typeof rotate !== 'boolean') {
    throw new Error('Ungültiges Wizard-Zielgerät.');
  }
  const target = WIZARD_TARGETS[name];
  const rotated = rotate && name !== 'desktop';
  return {
    canvas: {width:rotated ? target.height : target.width, height:rotated ? target.width : target.height,
      scaling:'fit', snapGrid:20, mobileBehavior:'stack'},
    layout: {columns:rotated ? target.rotatedColumns : target.columns,
      margin:target.margin, gap:target.gap, top:48 + target.gap},
  };
}

function element(tag, text) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  return result;
}

function button(text, onClick, className = 'cms-button') {
  const result = element('button', text);
  result.type = 'button';
  result.className = className;
  result.addEventListener('click', onClick);
  return result;
}

function checkbox(text, checked, onChange) {
  const label = element('label');
  label.className = 'cms-setup-wizard-choice';
  const input = element('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  label.append(input, element('span', text));
  return label;
}

function densityChoice(value, onChange, text = 'Layoutdichte ') {
  const label = element('label', text);
  const select = element('select');
  for (const [optionValue, optionText] of [['comfortable', 'Komfortabel und luftig'], ['compact', 'Kompakt']]) {
    const option = element('option', optionText);
    option.value = optionValue;
    select.append(option);
  }
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  label.append(select);
  return {label, select};
}

function safeRoomName(value) {
  return typeof value === 'string' && value.trim().length > 0
    && value.trim().length <= 128 && !/[\x00-\x1f\x7f]/.test(value)
    ? value.trim()
    : '';
}

function temperatureReadings(readings) {
  return Object.fromEntries(Object.entries(readings).filter(([, value]) =>
    (typeof value === 'string' || typeof value === 'number')
    && String(value).trim() !== '' && Number.isFinite(Number(value))));
}

export function groupSchema5DevicesByRoom(devices) {
  if (!Array.isArray(devices)) throw new Error('Ungültige Geräteliste');
  const rooms = new Map();
  for (const device of devices) {
    if (!device || !isValidName(device.name)) continue;
    const sourceRooms = Array.isArray(device.rooms) ? device.rooms : [device.room];
    for (const room of new Set(sourceRooms.map(safeRoomName).filter(Boolean))) {
      if (!rooms.has(room)) rooms.set(room, new Map());
      rooms.get(room).set(device.name, device);
    }
  }
  return new Map([...rooms.entries()]
    .sort(([left], [right]) => left.localeCompare(right, 'de'))
    .map(([room, entries]) => [room, [...entries.values()].sort((left, right) =>
      left.name.localeCompare(right.name, 'de'))]));
}

function unassignedWizardDevices(devices) {
  return [...new Map(devices.filter(device => device && isValidName(device.name)
    && !(Array.isArray(device.rooms) ? device.rooms : [device.room]).some(safeRoomName))
    .map(device => [device.name, device])).values()]
    .sort((left, right) => left.name.localeCompare(right.name, 'de'));
}

export function schema5ReadingSuggestions(device) {
  if (!device || !isValidName(device.name)
    || !device.readings || typeof device.readings !== 'object' || Array.isArray(device.readings)) return [];
  return READING_PRESETS.flatMap(({ names, label, unit }) => {
    const available = label === 'Temperatur' ? temperatureReadings(device.readings) : device.readings;
    const reading = names.find((name) => Object.hasOwn(available, name));
    if (!reading) return [];
    if (label === 'Luftfeuchtigkeit') {
      const value = String(device.readings[reading]).trim();
      if (!/^\d+(?:\.\d+)?$/.test(value) || Number(value) > 100) return [];
    }
    const alias = typeof device.alias === 'string' && device.alias.trim()
      && !/[\x00-\x1f\x7f]/.test(device.alias)
      ? device.alias.trim()
      : device.name;
    const title = `${alias} — ${label}`;
    return [{ device: device.name, reading, label, title: title.slice(0, 64), unit }];
  });
}

export function wizardDeviceTableRows(device) {
  if (!device || !isValidName(device.name) || !device.readings
    || typeof device.readings !== 'object' || Array.isArray(device.readings)) return [];
  const known = schema5ReadingSuggestions(device);
  const names = new Set(known.map(row => row.reading));
  const additional = Object.entries(device.readings).filter(([name, value]) =>
    isValidName(name) && !names.has(name)
    && !/(?:password|passwd|secret|token|credential|(?:api|private|access|wpa).?key|auth|session|subscription|associatedWith|IODev|attrTemplate|(?:^|[_-])(?:key|pin)(?:$|[_-]))/i.test(name)
    && (typeof value === 'string' || typeof value === 'number')
    && String(value).trim() !== '' && String(value).length <= 128
    && !/[\x00-\x1f\x7f]/.test(String(value))
    && !/^(?:https?:|[{\[])/i.test(String(value).trim()))
    .sort(([left, a], [right, b]) =>
      Number(!Number.isFinite(Number(a))) - Number(!Number.isFinite(Number(b)))
      || left.localeCompare(right, 'de'))
    .map(([reading]) => ({device:device.name, reading,
      label:reading.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').slice(0, 32)}));
  return [...known, ...additional].slice(0, 20).map(({device:name, reading, label, unit}) =>
    ({device:name, reading, label, ...(unit ? {unit} : {})}));
}

function schema5BaseWidgetSuggestions(device, withReadingTable) {
  if (!device || !isValidName(device.name) || !device.readings
    || typeof device.readings !== 'object' || Array.isArray(device.readings)) return [];
  const readings = device.readings;
  if (device.type === 'VolvoConnect') {
    const alias = typeof device.alias === 'string' && device.alias.trim()
      && !/[\x00-\x1f\x7f]/.test(device.alias) ? device.alias.trim() : device.name;
    return [{ type: 'fhem-volvoconnect', device: device.name, title: alias.slice(0, 64),
      label: 'VolvoConnect', showGallery: true }];
  }
  if (solarPowerReadings(device).length === 1) {
    const alias = typeof device.alias === 'string' && device.alias.trim()
      && !/[\x00-\x1f\x7f]/.test(device.alias) ? device.alias.trim() : device.name;
    const fields = { pv: suggestedSolarSource(device, 'pv') };
    for (const field of ['battery', 'soc']) {
      const source = suggestedSolarSource(device, field);
      if (source) fields[field] = source;
    }
    return [{ type: 'fhem-solar-energy', device: device.name, title: alias.slice(0, 64),
      label: 'Solar und Energiefluss', readings: fields, deriveHome: false }];
  }
  const commands = typeof device.sets === 'string' ? device.sets.split(/\s+/) : [];
  const hasTemperatureCommand = (name) => commands.some((entry) => {
    if (!name || !entry.startsWith(`${name}:`)) return false;
    const options = entry.slice(name.length + 1).split(',');
    const numeric = (value) => /^-?\d{1,3}(?:\.\d)?$/.test(value);
    if (options[0] === 'slider') {
      return options.length === 4 && options.slice(1).every(numeric)
        && Number(options[2]) > 0 && Number(options[1]) <= Number(options[3]);
    }
    return options.some(numeric) && options.every(value => numeric(value) || /^(?:on|off)$/i.test(value));
  });
  const hasNoArg = (name) => commands.some((entry) => entry === name || entry === `${name}:noArg`);
  const alias = typeof device.alias === 'string' && device.alias.trim()
    && !/[\x00-\x1f\x7f]/.test(device.alias) ? device.alias.trim() : device.name;
  const title = alias.slice(0, 64);
  const actual = suggestedReading(temperatureReadings(readings), 'thermostat.actual');
  const target = suggestedReading(readings, 'thermostat.target');
  const targetCommand = thermostatTargetCommand(device, target);
  const knownHmccuCommand = targetCommand === 'desired-temp' && target === 'SET_TEMPERATURE';
  if (actual && target && (hasTemperatureCommand(targetCommand) || (knownHmccuCommand
    && commands.includes(targetCommand)))) {
    const fields = { actual, target };
    for (const field of ['valve', 'mode', 'battery']) {
      const name = suggestedReading(readings, `thermostat.${field}`);
      if (name) fields[field] = name;
    }
    return [{ type: 'thermostat', device: device.name, title, readings: fields, label: 'Thermostat' }];
  }
  const slider = sliderCommands(device.sets).find(({command, min, max}) => {
    if (!['pct', 'position', 'dim', 'level'].includes(command)) return false;
    const reading = sliderCommandReading(command, Object.keys(readings));
    if (!reading || (reading !== command && (min !== 0 || max !== 100))) return false;
    const number = sliderReadingNumber(readings[reading]);
    return number !== null && number >= min && number <= max;
  });
  const sliderSuggestion = slider ? [{
    type: 'fhem-slider', device: device.name, title, command: slider.command,
    reading: sliderCommandReading(slider.command, Object.keys(readings)), label: 'Schieberegler',
  }] : [];
  if ((readings.state === 'on' || readings.state === 'off') && hasNoArg('on') && hasNoArg('off')) {
    const values = schema5ReadingSuggestions(device).filter(({ reading }) => reading !== 'state');
    const extra = values.length > 1
      ? [{ type: 'fhem-table', device: device.name, title, label: 'Messwerte',
        rows: values.map(({ device: name, reading, label, unit }) => ({
          device: name, reading, label, ...(unit ? { unit } : {}),
        })) }]
      : values.map((suggestion) => ({ ...suggestion, type: 'fhem-value' }));
    return [{ type: 'fhem-switch', device: device.name, title, reading: 'state',
      on: 'on', off: 'off', label: 'Schalter' }, ...sliderSuggestion, ...extra];
  }
  if (actual && target) return [];
  const values = schema5ReadingSuggestions(device).filter(({ reading }) =>
    reading !== 'state' && reading !== sliderSuggestion[0]?.reading);
  if (values.length > 1) {
    return [...sliderSuggestion, { type: 'fhem-table', device: device.name, title, label: 'Messwerte',
      rows: values.map(({ device: name, reading, label, unit }) => ({
        device: name, reading, label, ...(unit ? { unit } : {}),
      })) }];
  }
  if (withReadingTable && !sliderSuggestion.length && !values.length && !deviceContactCandidates(device).length) {
    const rows = wizardDeviceTableRows(device);
    if (rows.length > 1) {
      return [{type:'fhem-table', device:device.name, title, label:'Messwerte (Auswahl)', rows}];
    }
  }
  const selected = values.length ? values : sliderSuggestion.length ? [] : schema5ReadingSuggestions(device).slice(0, 1);
  return [...sliderSuggestion, ...selected.map((suggestion) => ({ ...suggestion, type: 'fhem-value' }))];
}

export function schema5TemperatureChartSuggestion(device, logInfo) {
  if (!device || !isValidName(device.name) || !device.readings
    || typeof device.readings !== 'object' || Array.isArray(device.readings)
    || !logInfo || !Array.isArray(logInfo.readings)
    || !/^(?:dblog|filelog|mixed)$/.test(logInfo.source)) return [];
  const reading = suggestedReading(
    logInfo.readings.filter((name) => Object.hasOwn(temperatureReadings(device.readings), name)),
    'fhem-chart'
  );
  if (!reading) return [];
  const alias = typeof device.alias === 'string' && device.alias.trim()
    && !/[\x00-\x1f\x7f]/.test(device.alias) ? device.alias.trim() : device.name;
  return [{
    type: 'fhem-chart', device: device.name, reading, source: logInfo.source === 'mixed' ? 'auto' : logInfo.source,
    title: `${alias} — Temperaturverlauf`.slice(0, 64), label: 'Temperaturverlauf', unit: '°C',
  }];
}

export function schema5WidgetSuggestions(device, logInfo, registry = defaultWizardWidgetRegistry) {
  const extra = registry.extraSuggestions(device, logInfo);
  const base = schema5BaseWidgetSuggestions(device, !extra.length);
  const charts = schema5TemperatureChartSuggestion(device, logInfo);
  const matchingValue = (widget, chart) => widget.type === 'fhem-value'
    && widget.device === chart.device && widget.reading === chart.reading;
  const suggestions = base.flatMap((widget) => {
    const chart = charts.find((entry) => matchingValue(widget, entry));
    return chart ? [chart] : [widget];
  });
  const light = extra.find(widget => widget.type === 'fhem-light' && widget.device === device.name);
  return [
    ...suggestions.filter(widget => !extra.some(contact => contact.type === 'smart-card'
      && contact.variant === 'contact' && widget.type === 'fhem-value'
      && widget.device === contact.device && widget.reading === contact.reading)
      && !(light && widget.device === light.device
        && (widget.type === 'fhem-switch' || (widget.type === 'fhem-slider'
          && widget.command === light.controls.brightness?.command
          && widget.reading === light.controls.brightness?.reading)))),
    ...charts.filter((chart) => !base.some((widget) => matchingValue(widget, chart))),
    ...extra,
  ];
}

export function wizardDeviceChoices(device, logInfo, registry = defaultWizardWidgetRegistry) {
  if (!device || !isValidName(device.name) || !device.readings
    || typeof device.readings !== 'object' || Array.isArray(device.readings)) return [];
  const automatic = schema5WidgetSuggestions(device, logInfo, registry);
  const names = {'fhem-value':'Messwert', 'fhem-table':'Tabelle', 'fhem-chart':'Einfaches Diagramm',
    'fhem-graph':'Graph', 'smart-card':'Kontaktkarte', 'fhem-switch':'Schalter',
    'fhem-light':'Lichtsteuerung', 'fhem-slider':'Slider', thermostat:'Thermostat',
    'fhem-solar-energy':'Energiefluss', 'fhem-volvoconnect':'VolvoConnect', weather:'Wetter'};
  const choices = [{key:'auto', label:`Vorschlag: ${automatic.map(widget => names[widget.type] || widget.type).join(', ') || 'Keine passende Vorlage'}`,
    widgets:automatic}];
  const add = widget => {
    registry.require(widget.type);
    const key = JSON.stringify([widget.type, widget.reading || '', widget.command || '']);
    if (choices.some(choice => choice.key === key)) return;
    choices.push({key, label:`${names[widget.type] || widget.type}${widget.reading ? ` · ${widget.reading}` : ''}`,
      widgets:[widget]});
  };
  automatic.forEach(add);
  const rows = wizardDeviceTableRows(device);
  const alias = typeof device.alias === 'string' && device.alias.trim()
    && !/[\x00-\x1f\x7f]/.test(device.alias) ? device.alias.trim() : device.name;
  const title = alias.slice(0, 64);
  if (rows.length) add({type:'fhem-table', device:device.name, title, rows, label:'Messwerte'});
  for (const row of rows) {
    const value = {type:'fhem-value', ...row, title:`${title || device.name} — ${row.label}`.slice(0, 64)};
    add(value);
    if (!Number.isFinite(Number(device.readings[row.reading])) || String(device.readings[row.reading]).trim() === '') continue;
    const source = logInfo?.source && ['dblog','filelog'].includes(logInfo.source) ? logInfo.source : 'auto';
    add({...value,type:'fhem-chart',source});
    add({...value,type:'fhem-graph',series:[{device:device.name,reading:row.reading,source,
      label:row.label,color:'#0A84FF',...(row.unit ? {unit:row.unit} : {})}]});
  }
  for (const reading of deviceContactCandidates(device)) {
    const contact = registry.extraSuggestions({...device,readings:{[reading]:device.readings[reading]}},
      logInfo, {type:'smart-card'}).find(widget => widget.variant === 'contact' && widget.reading === reading);
    if (contact) add(contact);
  }
  return choices;
}

function combineClimateSensors(suggestions) {
  const climateInTable = suggestions.some(widget => widget.type === 'fhem-table' && Array.isArray(widget.rows)
    && widget.rows.some(row => row.label === 'Temperatur' || row.label === 'Luftfeuchtigkeit'));
  if (climateInTable) return suggestions;
  const temperature = suggestions.filter(widget =>
    (widget.type === 'fhem-value' && widget.label === 'Temperatur')
    || (widget.type === 'fhem-chart' && widget.label === 'Temperaturverlauf'));
  const humidity = suggestions.filter(widget => widget.type === 'fhem-value' && widget.label === 'Luftfeuchtigkeit');
  if (temperature.length !== 1 || humidity.length !== 1 || temperature[0].device === humidity[0].device) {
    return suggestions;
  }
  const selected = [temperature[0], humidity[0]];
  const combined = {type:'fhem-table', device:selected[0].device, title:'Raumklima', label:'Raumklima',
    rows:selected.map(({device, reading, label, unit}) => ({
      device, reading, label:label === 'Temperaturverlauf' ? 'Temperatur' : label, ...(unit ? {unit} : {}),
    }))};
  const index = Math.min(...selected.map(widget => suggestions.indexOf(widget)));
  return suggestions.flatMap((widget, position) => [
    ...(position === index ? [combined] : []),
    ...(!selected.includes(widget) || widget.type === 'fhem-chart' ? [widget] : []),
  ]);
}

function ambiguousClimateSources(suggestions) {
  const temperature = new Set();
  const humidity = new Set();
  for (const widget of suggestions) {
    const readings = widget.type === 'fhem-table' ? widget.rows
      : ['fhem-value', 'fhem-chart'].includes(widget.type) ? [widget] : [];
    for (const reading of readings || []) {
      const target = ['Temperatur', 'Temperaturverlauf'].includes(reading.label) ? temperature
        : reading.label === 'Luftfeuchtigkeit' ? humidity : null;
      if (target) target.add(JSON.stringify([reading.device, reading.reading]));
    }

  }
  return temperature.size > 0 && humidity.size > 0 && (temperature.size > 1 || humidity.size > 1);
}

function ambiguousContacts(devices) {
  return devices.flatMap(device => {
    if (schema5WidgetSuggestions(device).some(widget =>
      ['thermostat', 'fhem-volvoconnect'].includes(widget.type))) return [];
    const readings = deviceContactCandidates(device);
    return readings.length > 1 ? [{device:device.name, readings}] : [];
  });
}

function magicRoomDevices(devices, registry = defaultWizardWidgetRegistry) {
  const grouped = groupSchema5DevicesByRoom(devices);
  const childrenByParent = new Map();
  for (const device of devices) {
    if (!device?.parent) continue;
    if (!childrenByParent.has(device.parent)) childrenByParent.set(device.parent, []);
    childrenByParent.get(device.parent).push(device);
  }
  return [...grouped].filter(([room]) => !MAGIC_TECHNICAL_ROOMS.has(room.toLowerCase()))
    .map(([room, entries]) => {
    const resolved = new Map();
    const ambiguousThermostats = [];
    const otherRoomThermostats = [];
    const ambiguousChannels = new Set();
    for (const device of entries.filter((entry) => !magicSystemDevice(entry))) {
      const candidates = [...new Map((childrenByParent.get(device.name) || []).filter((entry) =>
        !magicSystemDevice(entry)
        && schema5WidgetSuggestions(entry, undefined, registry).some(({ type }) => type === 'thermostat'))
        .map(entry => [entry.name, entry])).values()];
      const otherRoom = candidates.filter(child => {
        const rooms = (Array.isArray(child.rooms) ? child.rooms : [child.room])
          .map(safeRoomName).filter(name => name && !MAGIC_TECHNICAL_ROOMS.has(name.toLowerCase()));
        return rooms.length && !rooms.includes(room);
      });
      if (otherRoom.length) {
        otherRoomThermostats.push({device: device.name,
          channels: otherRoom.map(child => child.name).sort((a, b) => a.localeCompare(b, 'de'))});
      }
      const children = candidates.filter(child => !otherRoom.includes(child));
      if (children.length > 1) {
        ambiguousThermostats.push({device: device.name,
          channels: children.map(child => child.name).sort((a, b) => a.localeCompare(b, 'de'))});
        ambiguousChannels.add(device.name);
        for (const child of children) ambiguousChannels.add(child.name);
      }
      const selected = children.length === 1 ? children[0] : device;
      resolved.set(selected.name, selected);
    }
    return [room, [...resolved.values()], ambiguousThermostats, otherRoomThermostats, ambiguousChannels];
  });
}

export function createSchema5MagicPlan(devices, loggedReadingsByDevice = new Map(), registry = defaultWizardWidgetRegistry) {
  const roomPriority = (room) => /^(wohnzimmer|living(?:room)?)$/i.test(room) ? 0
    : /^(küche|kueche|kitchen)$/i.test(room) ? 1 : 2;
  const discovered = magicRoomDevices(devices, registry).map(([room, entries, ambiguousThermostats, otherRoomThermostats, ambiguousChannels]) => {
    const rawSuggestions = entries.flatMap((device) =>
      schema5WidgetSuggestions(device, loggedReadingsByDevice.get(device.name), registry)
        .filter(widget => widget.type !== 'thermostat' || !ambiguousChannels.has(widget.device)));
    const ambiguousClimate = ambiguousClimateSources(rawSuggestions);
    const supportedDevices = new Set(rawSuggestions.flatMap(({ device, rows }) =>
      [device, ...(rows || []).map(row => row.device)]));
    const suggestions = combineClimateSensors(rawSuggestions);
    const temperatures = suggestions.filter((widget) =>
      widget.type === 'fhem-value' && widget.label === 'Temperatur');
    if (temperatures.length > 1) {
      for (let index = 0; index < temperatures.length; index += 8) {
        const group = temperatures.slice(index, index + 8);
        if (group.length === 1) continue;
        suggestions.push({
          type: 'fhem-table', device: group[0].device, title: 'Temperaturen', label: 'Messwerte',
          rows: group.map(({ device, reading, title, unit }) => ({
            device, reading, label: title.replace(/ — Temperatur$/, '').slice(0, 32), unit,
          })),
        });
        for (const widget of group) suggestions.splice(suggestions.indexOf(widget), 1);
      }
    }
    const widgets = suggestions
      .sort((a, b) => {
        const rank = (widget) => registry.require(widget.type).priority;
        return rank(a) - rank(b) || a.device.localeCompare(b.device, 'de');
      }).map((widget) => ({ ...widget, included: true }));
    if (widgets.length > MAGIC_MAX_WIDGETS) {
      throw new Error(`Der Raum „${room}“ überschreitet das Limit von ${MAGIC_MAX_WIDGETS} Widgets. Bitte die geführte Auswahl verwenden.`);
    }
    return { room, title: room, included: true, widgets, ambiguousClimate, ambiguousThermostats, otherRoomThermostats,
      ambiguousContacts:ambiguousContacts(entries),
      unsupported: entries.filter(({name}) => !supportedDevices.has(name)).map(({name}) => name) };
  });
  const omittedRooms = discovered.filter(page => !page.widgets.length
    && (page.unsupported.length || page.ambiguousThermostats.length || page.otherRoomThermostats.length
      || page.ambiguousContacts.length));
  const candidates = discovered.filter((page) => page.widgets.length)
    .sort((a, b) => roomPriority(a.room) - roomPriority(b.room) || a.room.localeCompare(b.room, 'de'));
  if (candidates.length > MAGIC_MAX_ROOMS) {
    throw new Error(`Magic unterstützt höchstens ${MAGIC_MAX_ROOMS} Seiten. Bitte die geführte Auswahl verwenden.`);
  }
  const unassigned = unassignedWizardDevices(devices).filter(device => !magicSystemDevice(device)).map(({name}) => name);
  if (!candidates.length) {
    const ambiguous = discovered.flatMap(page => page.ambiguousThermostats.map(({device, channels}) =>
      `${page.room}: ${device} (${channels.join(', ')})`));
    const otherRoom = discovered.flatMap(page => page.otherRoomThermostats.map(({device, channels}) =>
      `${page.room}: ${device} (${channels.join(', ')})`));
    const contacts = discovered.flatMap(page => page.ambiguousContacts.map(({device, readings}) =>
      `${page.room}: ${device} (${readings.join(', ')})`));
    const unsupported = discovered.filter(page => page.unsupported.length)
      .map(page => `${page.room}: ${page.unsupported.join(', ')}`);
    throw new Error('Keine geeigneten Räume und unterstützten Geräte für Magic gefunden.'
      + (ambiguous.length ? ` Mehrdeutige Thermostatkanäle: ${ambiguous.join('; ')}.` : '')
      + (otherRoom.length ? ` Thermostatkanäle mit anderer Raumzuordnung: ${otherRoom.join('; ')}.` : '')
      + (contacts.length ? ` Mehrdeutige Kontakt-Readings: ${contacts.join('; ')}.` : '')
      + (unsupported.length ? ` Nicht automatisch übernommene Geräte: ${unsupported.join('; ')}.` : '')
      + (unassigned.length ? ` Geräte ohne gültigen Raum: ${unassigned.join(', ')}.` : '')
      + (ambiguous.length || otherRoom.length || contacts.length || unsupported.length || unassigned.length
        ? ' Bitte die geführte Auswahl verwenden.' : ''));
  }
  const titles = new Set(['start']);
  for (const page of candidates.slice(1)) {
    let title = page.title;
    let suffix = 2;
    while (titles.has(title.toLocaleLowerCase())) {
      const ending = ` (${suffix++})`;
      title = `${page.room.slice(0, 128 - ending.length)}${ending}`;
    }
    page.title = title;
    titles.add(title.toLocaleLowerCase());
  }
  return { pages: candidates, startRoom: candidates[0].room, omittedRooms, unassigned };
}

export function createSchema5RoomPlan(room, devices, selectedNames, loggedReadingsByDevice = new Map(),
  registry = defaultWizardWidgetRegistry, contactChoices = new Map(), widgetChoices = null) {
  const selected = devices.filter(({ name }) => selectedNames.has(name));
  const automaticDevices = selected.filter(device => !widgetChoices?.has(device.name)
    || widgetChoices.get(device.name) === 'auto');
  const suggestions = automaticDevices.flatMap((device) =>
    schema5WidgetSuggestions(device, loggedReadingsByDevice.get(device.name), registry));
  for (const device of selected) {
    const reading = contactChoices.get(device.name);
    if (!reading) continue;
    const candidates = deviceContactCandidates(device);
    if (candidates.length < 2 || !candidates.includes(reading)) {
      throw new Error(`Die Kontaktauswahl für „${device.name}“ ist nicht mehr gültig.`);
    }
    const selectedDevice = {...device, readings:{[reading]:device.readings[reading]}};
    const contacts = registry.extraSuggestions(selectedDevice, loggedReadingsByDevice.get(device.name),
      {type:'smart-card'})
      .filter(widget => widget.type === 'smart-card' && widget.variant === 'contact' && widget.reading === reading);
    if (!contacts.length) {
      throw new Error(`Das Kontakt-Reading „${reading}“ von „${device.name}“ hat keinen erkannten Kontaktzustand.`);
    }
    suggestions.push(...contacts);
  }
  const explicit = selected.filter(device => !automaticDevices.includes(device)).flatMap(device => {
    const choice = wizardDeviceChoices(device, loggedReadingsByDevice.get(device.name), registry)
      .find(entry => entry.key === widgetChoices.get(device.name));
    if (!choice) throw new Error(`Die Widget-Auswahl für „${device.name}“ ist nicht mehr verfügbar.`);
    return choice.widgets;
  });
  const widgets = [...combineClimateSensors(suggestions), ...explicit]
    .map((suggestion) => ({ ...suggestion, included: true }));
  const supportedDevices = new Set(widgets.flatMap(({ device, rows }) =>
    [device, ...(rows || []).map(row => row.device)]));
  return {
    room,
    title: room,
    included: true,
    widgets,
    ambiguousClimate: ambiguousClimateSources(suggestions),
    ambiguousContacts: widgetChoices ? [] : ambiguousContacts(automaticDevices).filter(({device}) => !contactChoices.has(device)),
    unsupported: selected.filter(({ name }) => !supportedDevices.has(name)).map(({ name }) => name),
  };
}

export function magicHomePlans(plans) {
  if (!Array.isArray(plans) || !plans.length) throw new Error('Magic benötigt mindestens einen Raum.');
  const pages = structuredClone(plans);
  const names = new Set(pages.map(page => page.room));
  let homeRoom = '__magic_home__';
  while (names.has(homeRoom)) homeRoom += '_';
  const titles = new Set(['start']);
  for (const page of pages) {
    let title = page.title;
    let suffix = 2;
    while (titles.has(title.toLocaleLowerCase())) {
      const ending = ` (${suffix++})`;
      title = `${page.title.slice(0, 128 - ending.length)}${ending}`;
    }
    page.title = title;
    titles.add(title.toLocaleLowerCase());
  }
  const widgets = [];
  for (let index = 0; widgets.length < 12; index++) {
    let found = false;
    for (const page of pages) {
      const widget = page.widgets.filter(entry => entry.included)[index];
      if (!widget) continue;
      found = true;
      widgets.push(structuredClone(widget));
      if (widgets.length === 12) break;
    }
    if (!found) break;
  }
  return {
    startRoom: homeRoom,
    pages: [{room: homeRoom, title: 'Start', included: true, widgets}, ...pages],
  };
}

export function isSchema5InitialSetup(config) {
  if (!config || config.schemaVersion !== 5 || !['dark', 'liquid-glass'].includes(config.theme)
    || config.settings?.layoutMode !== 'grid' || config.settings.gridColumns !== 12
    || config.navigation?.orientation !== 'horizontal'
    || config.navigation.grid?.col !== 1 || config.navigation.grid?.row !== 1
    || config.navigation.grid?.w !== 12 || config.navigation.grid?.h !== 1
    || (config.navigation.items && config.navigation.items.length)
    || !Array.isArray(config.pages) || config.pages.length !== 1) return false;
  const [page] = config.pages;
  return page?.id === 'start' && page.title === 'Start'
    && Array.isArray(page.widgets) && page.widgets.length === 0;
}

function uniqueId(prefix, used) {
  let suffix = 1;
  let id = prefix;
  while (used.has(id)) id = `${prefix}-${suffix++}`;
  used.add(id);
  return id;
}

function hasExistingFreeform(config) {
  return Boolean(config.settings?.sharedFreeformSize
    || config.pages.some(page => page.layoutMode === 'freeform'));
}

function hasExistingCanvas(config) {
  return Boolean(config.settings?.pageCanvas || config.pages.some(page => page.layoutMode === 'freeform'));
}

function firstFreeRow(config, page) {
  return Math.max(
    Number(config.navigation.grid.row) + Number(config.navigation.grid.h),
    ...page.widgets.map(({ grid }) => Number(grid.row) + Number(grid.h)),
  );
}

export function arrangeSchema5SetupPages(config, pageIds = null) {
  let result = config;
  for (const page of config.pages) {
    if (!pageIds || pageIds.has(page.id)) result = arrangeSchema5Widgets(result, page.id);
  }
  return result;
}

export function buildSchema5SetupConfig(source, plans, startRoom = '', registry = defaultWizardWidgetRegistry) {
  const pages = Array.isArray(plans) ? plans.filter(({ included }) => included) : [];
  if (!source || !Array.isArray(source.pages) || !Array.isArray(pages) || !pages.length) {
    throw new Error('Bitte mindestens eine Seite auswählen.');
  }
  const startPlan = startRoom ? pages.find(({ room }) => room === startRoom) : null;
  if (startRoom && !startPlan) throw new Error('Bitte einen ausgewählten Raum als Startseite wählen.');
  const initialPage = source.pages.find(({ id }) => id === 'start');
  const reuseStart = Boolean(startPlan && initialPage && initialPage.title === 'Start'
    && initialPage.layoutMode !== 'freeform' && initialPage.widgets.length === 0);
  if (startPlan && (!reuseStart || source.pages[0] !== initialPage) && hasExistingFreeform(source)) {
    throw new Error('Die bestehende Startseite kann bei vorhandenen Freeform-Seiten nicht automatisch ersetzt werden. Bitte die Startseite beibehalten.');
  }
  if (source.pages.length + pages.length - (reuseStart ? 1 : 0) > 50) {
    throw new Error('Die Konfiguration darf höchstens 50 Seiten enthalten.');
  }
  const titles = new Set(source.pages.map(({ title }) => title.trim().toLocaleLowerCase()));
  for (const page of pages) {
    if (typeof page.title !== 'string' || !page.title.trim() || page.title.length > 128
      || /[\x00-\x1f\x7f]/.test(page.title)) {
      throw new Error(`Ungültiger Seitentitel für „${page.room}“.`);
    }
    const normalized = (reuseStart && page === startPlan ? 'Start' : page.title.trim()).toLocaleLowerCase();
    if (!(reuseStart && page === startPlan) && titles.has(normalized)) {
      throw new Error(`Der Seitentitel „${page.title}“ ist bereits vergeben. Bitte umbenennen oder Seite abwählen.`);
    }
    titles.add(normalized);
    if (page.widgets.filter(({ included }) => included).length > 200) {
      throw new Error(`Die Seite „${page.title}“ überschreitet das Limit von 200 Widgets.`);
    }
  }

  const config = structuredClone(source);
  if (isSchema5InitialSetup(source)) config.navigation.orientation = 'vertical';
  const pageIds = new Set(config.pages.map(({ id }) => id));
  const widgetIds = new Set(config.pages.flatMap(({ widgets }) => widgets.map(({ id }) => id)));
  const columns = Number(config.settings.gridColumns);
  const scale = columns / 12;
  const widgetWidth = 4 * scale;
  const firstRow = firstFreeRow(config, { widgets: [] });
  pages.forEach((plan, pageIndex) => {
    const page = reuseStart && plan === startPlan
      ? config.pages.find(({ id }) => id === 'start')
      : { id: uniqueId(`setup-${pageIndex + 1}`, pageIds),
        title: plan.title.trim(), widgets: [] };
    const included = plan.widgets.filter(({ included }) => included);
    let row = firstRow;
    let col = 1;
    let rowHeight = 0;
    included.forEach((suggestion, index) => {
      const type = suggestion.type || 'fhem-value';
      const adapter = registry.require(type);
      const width = adapter.fullWidth ? columns : widgetWidth;
      const height = adapter.gridHeight(suggestion) * scale;
      if (!Number.isInteger(height) || height < 1 || height > 1000) {
        throw new Error(`Ungültige Rasterhöhe für „${type}“`);
      }
      if (col > 1 && col + width - 1 > columns) {
        row += rowHeight;
        col = 1;
        rowHeight = 0;
      }
      rowHeight = Math.max(rowHeight, height);
      const widget = {
        ...registry.fields(type, suggestion),
        id: uniqueId(`setup-${pageIndex + 1}-${index + 1}`, widgetIds),
        type,
        ...(adapter.titleField === false ? {} : {title: suggestion.title}),
        grid: {
          col,
          row,
          w: width,
          h: height,
        },
      };
      page.widgets.push(widget);
      col += width;
      if (col > columns) {
        row += rowHeight;
        col = 1;
        rowHeight = 0;
      }
    });
    if (!(reuseStart && plan === startPlan)) {
      config.pages.push(page);
      if (Array.isArray(config.navigation.items)) config.navigation.items.push({ page: page.id });
    }
    if (plan === startPlan) {
      config.pages.splice(config.pages.indexOf(page), 1);
      config.pages.unshift(page);
      if (!reuseStart) {
        config.navigation.items ||= [];
        const oldStart = config.pages.find((entry) => entry !== page && entry.title === 'Start');
        if (oldStart) {
          let oldItem = config.navigation.items.find((item) => item.page === oldStart.id);
          if (!oldItem) {
            oldItem = { page: oldStart.id };
            config.navigation.items.push(oldItem);
          }
          if (!oldItem.label || oldItem.label === 'Start') oldItem.label = 'Start (bisher)';
        }
        let item = config.navigation.items.find((entry) => entry.page === page.id);
        if (!item) {
          item = { page: page.id };
          config.navigation.items.push(item);
        }
        item.label = 'Start';
      }
    }
  });
  return config;
}

function wizardPlanPage(config, source, plan, startRoom) {
  const start = source.pages.find(page => page.id === 'start');
  const reuseStart = start && start.title === 'Start' && start.layoutMode !== 'freeform'
    && start.widgets.length === 0;
  return reuseStart && plan.room === startRoom ? config.pages.find(page => page.id === 'start')
    : config.pages.find(page => page.title === plan.title.trim());
}

export function buildWizardFreeformConfig(source, plans, startRoom, canvas, layout,
  registry = defaultWizardWidgetRegistry) {
  const existingCanvas = source?.pages && hasExistingCanvas(source)
    ? cmsPageCanvas(source) : null;
  if (!existingCanvas && (source?.settings?.pageCanvas || source?.settings?.sharedFreeformSize
    || source?.pages?.some(page => page.layoutMode === 'freeform' || page.widgets?.length))) {
    throw new Error('Das gemeinsame Seitenformat muss vor der Freeform-Erstellung berücksichtigt werden.');
  }
  if (!existingCanvas && !startRoom) throw new Error('Eine Wizard-Startseite ist für das Freeform-Layout erforderlich.');
  if (existingCanvas && startRoom) throw new Error('Die bestehende Startseite muss beibehalten werden.');
  if (!layout || !Number.isInteger(layout.top) || !Number.isInteger(layout.gap)
    || layout.top < 48 + layout.gap) {
    throw new Error('Der Wizard muss ausreichend Platz für die Navigation lassen.');
  }
  const density = layout.density ?? 'comfortable';
  if (!['comfortable', 'compact'].includes(density)) throw new Error('Ungültige Wizard-Layoutdichte.');
  const config = buildSchema5SetupConfig(source, plans, startRoom, registry);
  if (!existingCanvas) config.navigation.orientation = 'horizontal';
  canvas = existingCanvas ? {...existingCanvas} : canvas;
  const step = existingCanvas || canvas.snapGrid === 20 ? 20 : 1;
  const alignUp = value => Math.ceil(value / step) * step;
  const navMargin = alignUp(layout.margin);
  const navRowHeight = Math.max(64, Math.ceil(canvas.width / 75 * 1.05 * 1.6) + 8);
  if (layout.navigationHeight !== undefined
    && (!Number.isInteger(layout.navigationHeight) || layout.navigationHeight < 48
      || layout.navigationHeight > canvas.height / 2)) {
    throw new Error('Ungültige gemessene Navigationshöhe.');
  }
  const navHeight = alignUp(Math.max(navRowHeight, layout.navigationHeight ?? 0));
  const grid = source.navigation.grid;
  const cell = canvas.width / Number(source.settings.gridColumns);
  const existingNavigation = existingCanvas && (cmsPageNavigationRect(source)
    ?? fitFreeformRect({x:(grid.col - 1) * cell, y:(grid.row - 1) * cell,
      w:grid.w * cell, h:grid.h * cell}, canvas));
  const safeLayout = {...layout, step, top: existingCanvas
    ? Math.max(layout.top, alignUp(existingNavigation.y + existingNavigation.h + layout.gap))
    : Math.max(layout.top, navHeight + alignUp(layout.gap))};
  const results = [];
  for (const plan of plans.filter(entry => entry.included)) {
    const page = wizardPlanPage(config, source, plan, startRoom);
    if (!page) throw new Error(`Wizard-Seite „${plan.title}“ wurde nicht erstellt.`);
    const suggestions = plan.widgets.filter(entry => entry.included);
    if (suggestions.length !== page.widgets.length) throw new Error('Wizard-Widgetzuordnung ist unvollständig.');
    const items = page.widgets.map((widget, index) => {
      const adapter = registry.require(widget.type);
      const metadata = adapter.bento(suggestions[index]);
      if (metadata.compactHeight !== undefined && (!Number.isInteger(metadata.compactHeight)
        || metadata.compactHeight < metadata.minHeight || metadata.compactHeight > metadata.height)) {
        throw new Error(`Ungültige kompakte Höhe für „${widget.type}“`);
      }
      return {...metadata, height: density === 'compact' ? metadata.compactHeight ?? metadata.height : metadata.height,
        id: widget.id, priority: adapter.priority + 1};
    });
    let result;
    try {
      result = planWizardBento(items, canvas, safeLayout);
    } catch (error) {
      throw new Error(`Raum „${plan.room}“: ${error.message} Bitte weniger Highlights auswählen oder eine kompakte Dichte bzw. ein breiteres Zielgerät wählen.`);
    }
    if (existingCanvas && result.canvas.height !== canvas.height) {
      throw new Error('Die neuen Widgets passen nicht in das bestehende Seitenformat. Bitte weniger Widgets auswählen.');
    }
    const rectangles = new Map(result.rectangles.map(({id, rect}) => [id, rect]));
    page.layoutMode = 'freeform';
    page.canvas = result.canvas;
    if (!existingCanvas) page.navigationRect = {x: navMargin, y: navMargin,
      w: Math.floor((result.canvas.width - 2 * navMargin) / step) * step, h: navHeight};
    for (const widget of page.widgets) widget.rect = rectangles.get(widget.id);
    const navigation = existingNavigation || page.navigationRect;
    results.push({page: page.id, occupied: navigation.w * navigation.h
      + result.rectangles.reduce((sum, {rect}) => sum + rect.w * rect.h, 0)});
  }
  const height = Math.max(...results.map(({page}) => config.pages.find(entry => entry.id === page).canvas.height));
  for (const result of results) {
    const page = config.pages.find(entry => entry.id === result.page);
    page.canvas.height = height;
    result.whitespace = 1 - result.occupied / (page.canvas.width * height);
    result.whitespaceTargetMet = result.whitespace >= 0.25 && result.whitespace <= 0.30;
    delete result.occupied;
  }
  config.schemaVersion = 6;
  schema5GridItems(config, config.pages[0].id);
  return {config, results};
}

function retainGuidedChoices(page, previous) {
  if (!previous) return page;
  page.title = previous.title;
  page.included = previous.included;
  const choices = new Map();
  for (const widget of previous.widgets) {
    const {included, ...identity} = widget;
    const key = JSON.stringify(identity);
    if (!choices.has(key)) choices.set(key, []);
    choices.get(key).push(included);
  }
  for (const widget of page.widgets) {
    const {included, ...identity} = widget;
    const matches = choices.get(JSON.stringify(identity));
    if (matches?.length) widget.included = matches.shift();
  }
  return page;
}

export class Schema5SetupWizard {
  #root;
  #controller;
  #client;
  #state;
  #onClose;
  #onComplete;
  #onDismiss;
  #fitNavigation;
  #status;
  #rooms = new Map();
  #devices = null;
  #roomsInitialized = false;
  #guidedPages = new Map();
  #guidedStartRoom = null;
  #roomOrder = [];
  #selectedRooms = new Set();
  #selectedDevices = new Map();
  #widgetChoices = new Map();
  #createDevicePreview;
  #devicePreviews = [];
  #roomNames = [];
  #roomIndex = 0;
  #pages = [];
  #startRoom = '';
  #loggedReadings = new Map();
  #temperatureWarnings = [];
  #magicOmittedRooms = [];
  #magicUnassigned = [];
  #temperatureFailures = [];
  #busy = false;
  #saving = false;
  #closed = false;
  #suspended = false;
  #requiresReload = false;
  #freeformSupported = false;
  #layoutMode = 'grid';
  #target = 'tablet';
  #rotateTarget = false;
  #density = 'comfortable';
  #guidedPurpose = 'house';
  #cockpitScanned = false;
  #theme = null;
  #createSettingsPreview;
  #measureNavigation;
  #registry;
  #source;
  #preview = null;
  #renderGeneration = 0;

  constructor({ root, controller, client, onClose, onComplete, onDismiss, fitNavigation, freeformSupported = false,
    createSettingsPreview, createDevicePreview, measureNavigation, registry = defaultWizardWidgetRegistry }) {
    if (!root || root.children.length || !controller || typeof controller.snapshot !== 'function'
      || !client || typeof client.jsonlist !== 'function' || typeof onClose !== 'function'
      || !registry || ['require', 'fields', 'extraSuggestions'].some(name => typeof registry[name] !== 'function')) {
      throw new Error('Dienste und leerer Container für den Einrichtungsassistenten erforderlich');
    }
    this.#root = root;
    this.#controller = controller;
    this.#client = client;
    this.#state = controller.snapshot();
    this.#source = isSchema5InitialSetup(this.#state.live) ? this.#state.live
      : this.#state.draft || this.#state.live;
    this.#onClose = onClose;
    this.#onComplete = onComplete;
    this.#onDismiss = onDismiss;
    this.#fitNavigation = fitNavigation;
    this.#freeformSupported = freeformSupported === true;
    this.#createSettingsPreview = createSettingsPreview;
    this.#createDevicePreview = createDevicePreview;
    this.#measureNavigation = measureNavigation;
    this.#registry = registry;
    this.#status = element('p');
    this.#status.className = 'cms-status cms-setup-wizard-status';
    this.#status.setAttribute('role', 'status');
    this.#status.setAttribute('aria-busy', 'false');
    this.#renderWelcome();
  }

  #render(title, description, content, actions, footerClass = '') {
    if (this.#closed || this.#suspended) return;
    this.#renderGeneration += 1;
    this.#preview?.close();
    this.#preview = null;
    this.#clearDevicePreviews();
    this.#status.removeAttribute('data-error');
    this.#status.removeAttribute('data-loading');
    this.#status.setAttribute('aria-busy', 'false');
    this.#status.textContent = '';
    const heading = element('h2', title);
    const intro = element('p', description);
    const footer = element('div');
    footer.className = `cms-panel-footer ${footerClass}`.trim();
    footer.append(...actions);
    this.#root.replaceChildren(heading, intro, this.#status, content, footer);
  }

  #clearDevicePreviews() {
    for (const dispose of this.#devicePreviews) dispose();
    this.#devicePreviews = [];
  }

  #renderWelcome() {
    const content = element('div');
    content.className = 'cms-setup-wizard-content';
    const config = this.#source;
    const existingFreeform = hasExistingCanvas(config);
    let updateCockpitPreview = () => {};
    content.append(
      element('p', this.#state.draft && isSchema5InitialSetup(this.#state.live)
        ? 'Alle bisher erstellten Seiten im Entwurf werden bei der Übernahme gelöscht und neu angelegt. Auch Raster, Seitenformat und Navigation werden neu aufgebaut. Bis zur Bestätigung bleibt Ihr Entwurf unverändert.'
        : 'Der Assistent erstellt eine erste Oberfläche aus FHEM-Räumen und ausgewählten Geräten.'),
      element('p', 'Für unterstützte Geräte werden passende Widgets vorgeschlagen. Schalter und Thermostate können Geräte steuern. Magic erstellt einen Entwurf; eine Veröffentlichung erfolgt nicht. Bei Freeform wird das Ergebnis vor dem Speichern gezeigt.'),
      element('p', 'Magic berücksichtigt geeignete Räume und Geräte innerhalb der CMS-Grenzen von 50 Seiten und 200 Widgets pro Seite. Geräte werden anhand unterstützter Readings und Befehlen vorgeschlagen; Systemgeräte und technische Räume bleiben ausgeschlossen.'),
    );
    if (this.#freeformSupported && (isSchema5InitialSetup(config) || existingFreeform)) {
      const layoutLabel = element('label', 'Layout für neue Seiten ');
      const layout = element('select');
      for (const [value, text] of [['grid', isSchema5InitialSetup(config) ? 'Neues Raster' : 'Bestehendes Raster'],
        ['freeform', 'Freeform (Bento, experimentell)']]) {
        const option = element('option', text);
        option.value = value;
        layout.append(option);
      }
      layout.value = this.#layoutMode;
      layoutLabel.append(layout);
      const targetLabel = element('label', 'Zielgerät für Freeform ');
      const target = element('select');
      for (const [value, text] of [['phone', 'Smartphone (390 × 844)'],
        ['tablet', 'Tablet (1024 × 768)'], ['tablet-large', 'Tablet groß (1280 × 800)'],
        ['desktop', 'Desktop (1920 × 1080)']]) {
        const option = element('option', text);
        option.value = value;
        target.append(option);
      }
      target.value = this.#target;
      targetLabel.append(target);
      const rotate = this.#rotationButton(() => updateCockpitPreview());
      const themeLabel = element('label', 'Farbschema ');
      const theme = element('select');
      for (const [value, text] of CMS_THEMES) {
        const option = element('option', text);
        option.value = value;
        theme.append(option);
      }
      if (!existingFreeform) this.#theme ??= config.theme ?? 'dark';
      theme.value = this.#theme ?? config.theme ?? 'dark';
      theme.disabled = existingFreeform;
      theme.addEventListener('change', () => { this.#theme = theme.value; updateCockpitPreview(); });
      themeLabel.append(theme);
      const updateTargetControls = () => {
        target.disabled = this.#layoutMode !== 'freeform' || existingFreeform;
        rotate.hidden = target.disabled || this.#target === 'desktop';
      };
      layout.addEventListener('change', () => {
        this.#layoutMode = layout.value;
        updateTargetControls();
        updateCockpitPreview();
      });
      target.addEventListener('change', () => {
        this.#target = target.value;
        updateTargetControls();
        updateCockpitPreview();
      });
      updateTargetControls();
      content.append(layoutLabel, targetLabel, themeLabel,
        element('p', existingFreeform
          ? 'Neue Freeform-Seiten verwenden das vorhandene Seitenformat und Farbschema. Bestehende Seiten und die Startseite bleiben erhalten.'
          : 'Freeform erstellt einen bearbeitbaren Schema-6-Entwurf ohne Standardhintergrund; die Live-Seite bleibt unverändert.'));
      if (typeof this.#createSettingsPreview === 'function') {
        const section = element('section');
        const message = element('p', 'Aktuelle Startseite als Orientierung; der Wizard-Vorschlag wird erst nach dem Gerätescan angezeigt.');
        const previewContainer = element('div');
        const error = element('p');
        error.className = 'cms-status';
        error.setAttribute('role', 'status');
        section.append(message, rotate, previewContainer, error);
        content.append(section);
        updateCockpitPreview = () => {
          section.hidden = this.#layoutMode !== 'freeform';
          if (section.hidden) {
            this.#preview?.close();
            this.#preview = null;
            previewContainer.replaceChildren();
            return;
          }
          try {
            const canvas = existingFreeform ? cmsPageCanvas(config)
              : wizardTargetLayout(this.#target, this.#rotateTarget).canvas;
            if (!CMS_THEMES.some(([value]) => value === (existingFreeform ? (config.theme ?? 'dark') : this.#theme))) {
              throw new Error('Ungültiges Wizard-Farbschema.');
            }
            const current = structuredClone(config);
            if (!existingFreeform) current.theme = this.#theme;
            const type = existingFreeform
              ? (canvas.width < 600 ? 'mobile' : canvas.width < 1200 ? 'tablet' : 'desktop')
              : this.#target === 'phone' ? 'mobile' : this.#target === 'tablet-large' ? 'tablet' : this.#target;
            if (!this.#preview) {
              this.#preview = this.#createSettingsPreview({pageId: 'start'});
              previewContainer.replaceChildren(this.#preview.element);
            }
            this.#preview.update(current, null, {width:canvas.width, height:canvas.height, type});
            error.textContent = '';
            error.removeAttribute('data-error');
          } catch (failure) {
            this.#preview?.close();
            this.#preview = null;
            previewContainer.replaceChildren();
            error.textContent = `Vorschau nicht verfügbar: ${failure.message || String(failure)}`;
            error.setAttribute('data-error', '');
          }
        };
      }
    }
    const purposeLabel = element('label', 'Einsatzzweck für die geführte Auswahl ');
    const purpose = element('select');
    for (const [value, text] of GUIDED_PURPOSES) {
      const option = element('option', text);
      option.value = value;
      purpose.append(option);
    }
    purpose.value = this.#guidedPurpose;
    purpose.addEventListener('change', () => {
      if (!GUIDED_PURPOSES.some(([value]) => value === purpose.value)) {
        this.#status.setAttribute('data-error', '');
        this.#status.textContent = 'Ungültiger Einsatzzweck.';
        purpose.value = this.#guidedPurpose;
        return;
      }
      this.#status.removeAttribute('data-error');
      this.#status.textContent = '';
      this.#guidedPurpose = purpose.value;
    });
    purposeLabel.append(purpose);
    content.append(purposeLabel, element('p', 'Bei „Ein Raum“ wird zunächst nur ein nichttechnischer Raum mit einem Nicht-Systemgerät ausgewählt. '
      + 'Energie wählt zunächst erkannte PV-Geräte, Sicherheit erkannte Tür-/Fensterkontakte. '
      + 'Andere Geräte bleiben manuell auswählbar; spätere Zweckwechsel ändern Ihre Auswahl nicht.'));
    const scanResult = element('div');
    const renderScanResult = devices => {
      const rooms = groupSchema5DevicesByRoom(devices);
      const unassigned = unassignedWizardDevices(devices);
      const details = element('details');
      details.open = true;
      details.append(element('summary', `Gefundene Räume: ${rooms.size} · Geräte ohne Raum: ${unassigned.length}`));
      const list = element('ul');
      for (const [room, entries] of rooms) {
        list.append(element('li', `${room}: ${entries.map(device => device.name).join(', ')}`));
      }
      if (unassigned.length) list.append(element('li', `Ohne Raum: ${unassigned.map(device => device.name).join(', ')}`));
      if (!rooms.size && !unassigned.length) list.append(element('li', 'Keine Geräte mit gültigem Namen gefunden.'));
      details.append(list);
      scanResult.replaceChildren(details);
    };
    if (this.#cockpitScanned && this.#devices) renderScanResult(this.#devices);
    content.append(scanResult);
    const scan = async () => {
      if (this.#busy || this.#closed) return;
      this.#busy = true;
      const generation = this.#renderGeneration;
      this.#status.removeAttribute('data-error');
      this.#status.setAttribute('data-loading', '');
      this.#status.setAttribute('aria-busy', 'true');
      this.#status.textContent = 'FHEM-Geräte werden gelesen …';
      try {
        const devices = await this.#discoverDevices();
        if (this.#suspended || this.#closed || generation !== this.#renderGeneration) return;
        this.#cockpitScanned = true;
        renderScanResult(devices);
        this.#status.textContent = 'Geräteübersicht geladen; es wurden keine Änderungen vorgenommen.';
      } catch (error) {
        if (!this.#suspended && !this.#closed && generation === this.#renderGeneration) {
          this.#status.setAttribute('data-error', '');
          this.#status.textContent = `Geräteübersicht konnte nicht geladen werden: ${error.message || String(error)}`;
        }
      } finally {
        this.#busy = false;
        if (!this.#suspended && !this.#closed && generation === this.#renderGeneration) {
          this.#status.removeAttribute('data-loading');
          this.#status.setAttribute('aria-busy', 'false');
        }
      }
    };
    this.#render('Einrichtungsassistent', 'Darstellung und Einsatzzweck festlegen; danach Räume und Geräte auswählen.', content, [
      button(isSchema5InitialSetup(config) ? 'Mit leerer Startseite fortfahren' : 'Ohne Änderungen fortfahren', () => {
        this.#onComplete?.();
        this.#finish({ saved: false });
      }),
      button('Räume und Geräte prüfen', scan),
      button('Räume und Geräte auswählen', () => this.#loadDevices()),
      button('Magic - auf gut Glück', () => this.#magic()),
    ], 'cms-setup-wizard-welcome-actions');
    updateCockpitPreview();
  }

  #progress(value, label) {
    let progress = [...this.#status.children].find(node => node.className === 'cms-setup-wizard-progress');
    if (!progress) {
      progress = element('span');
      progress.className = 'cms-setup-wizard-progress';
      progress.setAttribute('role', 'progressbar');
      progress.setAttribute('aria-label', 'Einrichtung');
      progress.setAttribute('aria-valuemin', '0');
      progress.setAttribute('aria-valuemax', '5');
      for (let index = 0; index < 25; index++) {
        const dot = element('span');
        dot.setAttribute('aria-hidden', 'true');
        dot.setAttribute('style', `transition-delay: ${index * 20}ms`);
        progress.append(dot);
      }
      this.#status.append(progress);
    }
    progress.setAttribute('aria-valuenow', String(value));
    progress.setAttribute('aria-valuetext', label);
    progress.title = label;
    [...progress.children].forEach((dot, index) => {
      if (index < Math.floor(value * 5)) dot.setAttribute('data-complete', '');
      else dot.removeAttribute('data-complete');
    });
  }

  async #discoverDevices() {
    if (this.#devices !== null) return this.#devices;
    const devices = await this.#client.jsonlist('.*');
    if (!Array.isArray(devices)) throw new Error('Ungültige Geräteliste');
    this.#devices = devices;
    return devices;
  }

  async #magic() {
    if (this.#busy || this.#closed) return;
    this.#busy = true;
    const generation = this.#renderGeneration;
    this.#status.removeAttribute('data-error');
    this.#status.setAttribute('data-loading', '');
    this.#status.setAttribute('aria-busy', 'true');
    this.#status.textContent = 'Erstelle die Oberfläche …';
    this.#progress(0, 'FHEM-Geräte laden');
    try {
      const devices = await this.#discoverDevices();
      if (this.#suspended || this.#closed || generation !== this.#renderGeneration) return;
      const logs = await this.#loadTemperatureReadings(
        magicRoomDevices(devices, this.#registry).flatMap(([, entries]) => entries), { preserveStatus: true });
      if (this.#suspended || this.#closed || generation !== this.#renderGeneration) return;
      if (logs.failures.length) {
        throw new Error(logs.failures.join(' '));
      }
      this.#loggedReadings = logs.readings;
      this.#temperatureWarnings = logs.warnings;
      const plan = createSchema5MagicPlan(devices, this.#loggedReadings, this.#registry);
      if (this.#layoutMode !== 'freeform'
        && [...plan.pages, ...plan.omittedRooms].some(page => page.ambiguousThermostats.length
          || page.otherRoomThermostats.length || page.ambiguousContacts.length)) {
        throw new Error('Mehrdeutige Thermostatkanäle, Kontakt-Readings oder abweichende Raumzuordnungen erkannt. Bitte die geführte Einrichtung verwenden oder Freeform mit Vorschau wählen.');
      }
      const source = this.#source;
      const home = this.#layoutMode === 'freeform' && isSchema5InitialSetup(source)
        ? magicHomePlans(plan.pages) : null;
      this.#pages = home ? home.pages : plan.pages;
      this.#magicOmittedRooms = plan.omittedRooms;
      this.#magicUnassigned = plan.unassigned;
      this.#startRoom = hasExistingFreeform(source) || (this.#layoutMode === 'freeform' && hasExistingCanvas(source))
        ? '' : home?.startRoom ?? plan.startRoom;
      this.#progress(3, 'Seiten und Widgets vorbereitet');
    } catch (error) {
      if (!this.#suspended && !this.#closed && generation === this.#renderGeneration) {
        this.#status.removeAttribute('data-loading');
        this.#status.setAttribute('aria-busy', 'false');
        this.#status.setAttribute('data-error', '');
        this.#status.textContent = `Magic konnte nicht vorbereitet werden: ${error.message || String(error)}`;
      }
      return;
    } finally {
      this.#busy = false;
    }
    if (!this.#suspended && !this.#closed && generation === this.#renderGeneration) {
      if (this.#layoutMode === 'freeform') this.#renderMagicPreview();
      else await this.#apply(true);
    }
  }

  #rotationButton(update) {
    let rotate;
    rotate = button('⟳', () => {
      if (this.#saving || this.#busy) return;
      this.#rotateTarget = !this.#rotateTarget;
      rotate.setAttribute('aria-pressed', String(this.#rotateTarget));
      update();
    });
    rotate.className = 'cms-button cms-wizard-rotate';
    rotate.title = 'Vorschau drehen';
    rotate.setAttribute('aria-label', 'Vorschau drehen');
    rotate.setAttribute('aria-pressed', String(this.#rotateTarget));
    rotate.hidden = this.#layoutMode !== 'freeform' || this.#target === 'desktop'
      || hasExistingCanvas(this.#source);
    return rotate;
  }

  #renderMagicPreview(selectedPage = '') {
    const content = element('div');
    content.className = 'cms-setup-wizard-preview';
    const info = element('p');
    const error = element('p');
    error.className = 'cms-status';
    error.setAttribute('role', 'status');
    const source = this.#source;
    if (isSchema5InitialSetup(source)) {
      const highlights = this.#pages[0].widgets.length;
      const total = this.#pages.slice(1).reduce((sum, page) => sum + page.widgets.length, 0);
      content.append(element('p', `Die Startübersicht zeigt ${highlights} von ${total} erkannten Widgets. `
        + 'Alle Widgets bleiben auf ihren jeweiligen Raumseiten verfügbar.'));
    }
    for (const warning of this.#temperatureWarnings) content.append(element('p', warning));
    if (this.#magicUnassigned.length) {
      content.append(element('p', `Geräte ohne gültige Raumzuordnung wurden nicht automatisch übernommen: ${this.#magicUnassigned.join(', ')}. Sie können in der geführten Einrichtung ausgewählt werden.`));
    }
    for (const page of [...this.#pages, ...this.#magicOmittedRooms]) {
      for (const {device, channels} of page.ambiguousThermostats || []) {
        content.append(element('p', `${page.room}: Für ${device} kommen mehrere Thermostatkanäle in Frage: `
          + `${channels.join(', ')}. Keiner wurde automatisch zugeordnet; bitte in der geführten Einrichtung prüfen.`));
      }
      for (const {device, channels} of page.otherRoomThermostats || []) {
        content.append(element('p', `${page.room}: Für ${device} wurden Thermostatkanäle mit anderer Raumzuordnung `
          + `nicht automatisch übernommen: ${channels.join(', ')}. Bitte die Zuordnung in der geführten Einrichtung prüfen.`));
      }
      for (const {device, readings} of page.ambiguousContacts || []) {
        content.append(element('p', `${page.room}: Für ${device} kommen mehrere Kontakt-Readings in Frage: `
          + `${readings.join(', ')}. Keines wurde automatisch zugeordnet; bitte die Kontaktkarte anschließend manuell konfigurieren.`));
      }
      if (page.ambiguousClimate) {
        content.append(element('p', `${page.room}: Mehrere Temperatur- oder Luftfeuchtequellen sind möglich. `
          + 'Sie wurden nicht automatisch kombiniert; die Geräteauswahl kann in der geführten Einrichtung angepasst werden.'));
      }
      if (page.unsupported?.length) {
        content.append(element('p', `${page.room}: Nicht automatisch übernommen: ${page.unsupported.join(', ')}. Geräte und Readings können in der geführten Auswahl geprüft werden.`));
      }
    }
    let previewSelect;
    const save = button('Als Entwurf übernehmen', () => this.#apply(true, false, previewSelect?.value),
      'cms-button cms-panel-save');
    const {label: densityLabel} = densityChoice(this.#density, value => {
      this.#density = value;
      this.#renderMagicPreview(previewSelect?.value || selectedPage);
    });
    content.append(densityLabel, info, error);
    this.#render('Magic-Vorschau', 'Prüfe den Vorschlag. Es werden keine Gerätebefehle gesendet.', content, [
      button('Zurück', () => this.#renderWelcome()), save,
      button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'),
    ]);
    try {
      if (typeof this.#createSettingsPreview !== 'function') throw new Error('Der Vorschau-Dienst ist nicht verfügbar.');
      const {config, canvas, results} = this.#buildFreeform(source);
      const result = results.find(item => item.page === 'start') || results[0];
      const theme = CMS_THEMES.find(([value]) => value === (config.theme ?? 'dark'))?.[1];
      const label = element('label', 'Vorschauseite ');
      const select = element('select');
      previewSelect = select;
      for (const item of results) {
        const page = config.pages.find(entry => entry.id === item.page);
        const option = element('option', page.title);
        option.value = item.page;
        select.append(option);
      }
      select.value = results.some(item => item.page === selectedPage) ? selectedPage : result.page;
      label.append(select);
      const previewContainer = element('div');
      content.append(label, this.#rotationButton(() => this.#renderMagicPreview(select.value)), previewContainer);
      const type = hasExistingCanvas(source) ? (canvas.width < 600 ? 'mobile' : canvas.width < 1200 ? 'tablet' : 'desktop')
        : this.#target === 'phone' ? 'mobile' : this.#target === 'tablet-large' ? 'tablet' : this.#target;
      const showPage = () => {
        try {
          const selected = results.find(item => item.page === select.value);
          if (!selected) throw new Error('Die Vorschauseite wurde nicht gefunden.');
          this.#preview?.close();
          save.disabled = true;
          let preview;
          preview = this.#createSettingsPreview({pageId:selected.page,
            onStatus: status => {
              if (this.#preview === preview) save.disabled = this.#saving || status !== 'updated';
            }});
          this.#preview = preview;
          previewContainer.replaceChildren(this.#preview.element);
          info.textContent = `${this.#pages.length} Seiten · ${canvas.width} × ${canvas.height} · ${theme} · Freiraum ${Math.round(selected.whitespace * 100)} %`
            + (selected.whitespaceTargetMet ? '' : ' (Ziel 25–30 %; Mindestgrößen und Platzbedarf haben Vorrang)');
          this.#preview.update(config, null, {width:canvas.width, height:canvas.height, type}, true);
          error.textContent = '';
          error.removeAttribute('data-error');
        } catch (failure) {
          save.disabled = true;
          error.textContent = `Vorschau nicht verfügbar: ${failure.message || String(failure)}`;
          error.setAttribute('data-error', '');
        }
      };
      select.addEventListener('change', showPage);
      showPage();
    } catch (failure) {
      save.disabled = true;
      error.textContent = `Vorschau nicht verfügbar: ${failure.message || String(failure)}`;
      error.setAttribute('data-error', '');
    }
  }

  async #loadTemperatureReadings(devices, { preserveStatus = false, generation = this.#renderGeneration,
    widgetChoices = new Map() } = {}) {
    this.#status.setAttribute('data-loading', '');
    this.#status.setAttribute('aria-busy', 'true');
    const candidates = [...new Map(devices.flatMap((device) => {
      if (!device || !isValidName(device.name) || !device.readings
        || typeof device.readings !== 'object' || Array.isArray(device.readings)) return [];
      const chosenHistory = [...widgetChoices.values()].flatMap(choices => {
        const key = choices.get(device.name);
        if (!key || key === 'auto') return [];
        return wizardDeviceChoices(device, undefined, this.#registry).find(choice => choice.key === key)
          ?.widgets.filter(widget => ['fhem-chart','fhem-graph'].includes(widget.type)) || [];
      });
      const reading = suggestedReading(temperatureReadings(device.readings), 'fhem-chart') || chosenHistory[0]?.reading;
      return reading ? [[device.name, { device, reading }]] : [];
    })).values()];
    const readings = new Map();
    const warnings = [];
    const failures = [];
    this.#progress(1, 'Geloggte Verlaufs-Readings prüfen');
    if (!candidates.length) {
      this.#progress(2, 'Keine Verlaufsdaten zu prüfen');
      return { readings, warnings, failures };
    }
    if (typeof this.#client.logReadings !== 'function') {
      failures.push('Die geloggten Verlaufs-Readings konnten mit diesem FHEM-Client nicht geprüft werden.');
      return { readings, warnings, failures };
    }

    for (let offset = 0; offset < candidates.length; offset += 4) {
      const batch = candidates.slice(offset, offset + 4);
      if (!preserveStatus) {
        this.#status.textContent = `Verlaufsdaten werden geprüft (${Math.min(offset + batch.length, candidates.length)}/${candidates.length}) …`;
      }
      const results = await Promise.all(batch.map(async ({ device, reading }) => {
        try {
          const result = await this.#client.logReadings(device.name);
          if (!result || !/^(?:dblog|filelog|mixed)$/.test(result.source)
            || !Array.isArray(result.readings)) {
            throw new Error('FHEM lieferte eine ungültige Reading-Liste.');
          }
          return { device, reading, result };
        } catch (error) {
          return { device, reading, error };
        }
      }));
      if (this.#suspended || this.#closed || generation !== this.#renderGeneration) {
        return { readings, warnings, failures };
      }
      this.#progress(1 + Math.min(offset + batch.length, candidates.length) / candidates.length,
        `Verlaufsdaten geprüft: ${Math.min(offset + batch.length, candidates.length)}/${candidates.length}`);
      for (const { device, reading, result, error } of results) {
        if (error) {
          const message = error.message || String(error);
          const detail = /Kein DbLog-Device|Kein DbLog- oder FileLog-Device/.test(message)
            ? `${device.name}: keine DbLog-/FileLog-Quelle vorhanden; kein Verlauf ergänzt.`
            : `${device.name}: Verlauf konnte nicht geprüft werden (${message}).`;
          (detail.includes('keine DbLog-') ? warnings : failures).push(detail);
          continue;
        }
        readings.set(device.name, result);
        if (result.warnings?.length) warnings.push(`${device.name}: ${result.warnings.join(' ')}`);
        if (!result.readings.includes(reading)) {
          warnings.push(result.warnings?.length
            ? `${device.name}: ${reading} konnte nicht vollständig geprüft werden; kein Verlauf ergänzt.`
            : `${device.name}: ${reading} ist nicht geloggt; kein Verlauf ergänzt.`);
        }
      }
    }
    return { readings, warnings, failures };
  }

  async #loadDevices() {
    if (this.#busy || this.#closed) return;
    this.#busy = true;
    this.#render('Geräte laden', 'FHEM-Räume und Geräte werden gelesen.', element('p', 'Bitte warten …'), [
      button('Zurück', () => this.#renderWelcome()),
      button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'),
    ]);
    const generation = this.#renderGeneration;
    this.#status.textContent = 'FHEM-Geräte werden geladen …';
    this.#status.setAttribute('data-loading', '');
    this.#status.setAttribute('aria-busy', 'true');
    this.#progress(0, 'FHEM-Geräte laden');
    try {
      const devices = await this.#discoverDevices();
      if (this.#suspended || this.#closed || generation !== this.#renderGeneration) return;
      if (!this.#roomsInitialized) {
        this.#rooms = groupSchema5DevicesByRoom(devices);
        const unassigned = unassignedWizardDevices(devices);
        let unassignedRoom = 'Ohne Raum';
        let suffix = 2;
        const roomNames = new Set([...this.#rooms.keys()].map(room => room.toLocaleLowerCase()));
        while (roomNames.has(unassignedRoom.toLocaleLowerCase())) unassignedRoom = `Ohne Raum (${suffix++})`;
        if (unassigned.length) this.#rooms.set(unassignedRoom, unassigned);
        this.#roomOrder = [...this.#rooms.keys()];
        const purposeMatch = device => {
          if (this.#guidedPurpose !== 'energy' && this.#guidedPurpose !== 'security') return true;
          return schema5WidgetSuggestions(device, undefined, this.#registry).some(widget => this.#guidedPurpose === 'energy'
            ? widget.type === 'fhem-solar-energy'
            : widget.type === 'smart-card' && widget.variant === 'contact');
        };
        this.#selectedRooms = new Set([...this.#rooms].filter(([room, entries]) =>
          !(unassigned.length && room === unassignedRoom)
          && !MAGIC_TECHNICAL_ROOMS.has(room.toLowerCase())
          && entries.some(device => !magicSystemDevice(device) && purposeMatch(device)))
          .map(([room]) => room));
        if (this.#guidedPurpose === 'room') {
          this.#selectedRooms = new Set([...this.#selectedRooms].slice(0, 1));
        }
        this.#selectedDevices = new Map([...this.#rooms].map(([room, entries]) =>
          [room, new Set(entries.filter(device => !magicSystemDevice(device) && purposeMatch(device))
            .map(({ name }) => name))]));
        this.#roomsInitialized = true;
      }
      this.#renderRooms();
    } catch (error) {
      if (this.#suspended || this.#closed || generation !== this.#renderGeneration) return;
      this.#renderWelcome();
      this.#status.removeAttribute('data-loading');
      this.#status.setAttribute('aria-busy', 'false');
      this.#status.setAttribute('data-error', '');
      this.#status.textContent = `Geräte konnten nicht geladen werden: ${error.message || String(error)}`;
    } finally {
      this.#busy = false;
    }
  }

  #renderRooms(focusRoom = '') {
    const content = element('div');
    content.className = 'cms-setup-wizard-list cms-setup-wizard-rooms';
    let updateSelectionPreview = () => {};
    let focusTarget;
    let draggedRoom = '';
    const moveRoom = (room, to) => {
      const from = this.#roomOrder.indexOf(room);
      if (from < 0 || to < 0 || to >= this.#roomOrder.length || from === to) return;
      this.#roomOrder.splice(from, 1);
      this.#roomOrder.splice(to, 0, room);
      this.#renderRooms(room);
      this.#status.textContent = `${room}: Position ${to + 1} von ${this.#roomOrder.length}.`;
    };
    if (!this.#rooms.size) {
      content.append(element('p', 'Es wurden keine Geräte mit einem gültigen FHEM-Raum gefunden. Du kannst abbrechen oder mit der leeren Startseite fortfahren.'));
    } else {
      for (const [index, room] of this.#roomOrder.entries()) {
        const devices = this.#rooms.get(room);
        const row = element('div');
        row.className = 'cms-setup-wizard-room';
        const handle = button('⠿', () => {}, 'cms-setup-wizard-drag');
        handle.setAttribute('aria-label', `${room} verschieben`);
        handle.title = 'Ziehen oder mit Pfeil hoch/runter verschieben';
        handle.setAttribute('draggable', 'true');
        handle.setAttribute('data-room-drag', '');
        handle.addEventListener('keydown', event => {
          const to = {ArrowUp:index - 1, ArrowDown:index + 1, Home:0, End:this.#roomOrder.length - 1}[event.key];
          if (to === undefined) return;
          event.preventDefault();
          moveRoom(room, to);
        });
        let touch;
        handle.addEventListener('pointerdown', event => {
          if (!['touch', 'pen'].includes(event.pointerType) || event.button !== 0) return;
          touch = {id:event.pointerId, x:event.clientX, y:event.clientY, to:index, moved:false};
          handle.setPointerCapture(event.pointerId);
        });
        handle.addEventListener('pointermove', event => {
          if (!touch || event.pointerId !== touch.id) return;
          touch.moved ||= Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 6;
          const target = handle.ownerDocument.elementFromPoint(event.clientX, event.clientY)
            ?.closest('.cms-setup-wizard-room');
          const to = [...content.children].indexOf(target);
          if (to >= 0) touch.to = to;
        });
        handle.addEventListener('pointerup', event => {
          if (!touch || event.pointerId !== touch.id) return;
          const current = touch;
          touch = null;
          if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
          if (current.moved) moveRoom(room, current.to);
        });
        for (const name of ['pointercancel', 'lostpointercapture', 'blur']) {
          handle.addEventListener(name, () => { touch = null; });
        }
        handle.addEventListener('dragstart', event => {
          draggedRoom = room;
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', 'fhem-cms-room');
          }
        });
        handle.addEventListener('dragend', () => { draggedRoom = ''; });
        row.addEventListener('dragover', event => {
          if (draggedRoom && draggedRoom !== room) {
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
          }
        });
        row.addEventListener('drop', event => {
          if (!draggedRoom || draggedRoom === room) return;
          const to = this.#roomOrder.indexOf(room);
          event.preventDefault();
          const moved = draggedRoom;
          draggedRoom = '';
          moveRoom(moved, to);
        });
        row.append(handle, checkbox(`${room} (${devices.length} Geräte)`, this.#selectedRooms.has(room), (checked) => {
          if (checked) this.#selectedRooms.add(room);
          else this.#selectedRooms.delete(room);
          this.#status.removeAttribute('data-error');
          this.#status.textContent = '';
          updateSelectionPreview();
        }));
        if (room === focusRoom) focusTarget = handle;
        content.append(row);
      }
    }
    const bulk = element('div');
    bulk.className = 'cms-setup-wizard-bulk';
    bulk.append(
      button('Alle auswählen', () => {
        this.#selectedRooms = new Set(this.#rooms.keys());
        this.#renderRooms();
      }),
      button('Keine auswählen', () => {
        this.#selectedRooms.clear();
        this.#renderRooms();
      }),
    );
    const roomContent = element('div');
    roomContent.append(bulk, content);
    this.#render('Räume auswählen', `${this.#layoutMode === 'freeform' ? 'Schritt 2 von 5: ' : ''}Für jeden ausgewählten Raum wird eine eigene Seite vorbereitet. Zum Sortieren den Rastergriff links ziehen oder fokussieren und die Pfeiltasten verwenden.`, roomContent, [
      button('Zurück', () => this.#renderWelcome()),
      this.#rooms.size
        ? button('Weiter', () => this.#continueRooms(), 'cms-button cms-panel-save')
        : button('Mit leerer Startseite fortfahren', () => {
          this.#onComplete?.();
          this.#finish({ saved: false });
        }, 'cms-button cms-panel-save'),
      button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'),
    ]);
    if (!this.#selectedRooms.size && ['energy', 'security'].includes(this.#guidedPurpose)) {
      this.#status.textContent = 'Kein Raum ist vorausgewählt. Sie können Räume und Geräte manuell auswählen.';
    }
    if (this.#layoutMode === 'freeform') updateSelectionPreview = this.#guidedSelectionPreview(content);
    focusTarget?.focus?.();
  }

  #continueRooms() {
    this.#roomNames = this.#roomOrder.filter(room => this.#selectedRooms.has(room));
    if (!this.#roomNames.length) {
      this.#status.setAttribute('data-error', '');
      this.#status.textContent = 'Bitte mindestens einen Raum auswählen.';
      return;
    }
    this.#roomIndex = 0;
    this.#renderDevices();
  }

  #renderDevices() {
    const room = this.#roomNames[this.#roomIndex];
    const devices = this.#rooms.get(room) || [];
    const selected = this.#selectedDevices.get(room);
    if (!this.#widgetChoices.has(room)) this.#widgetChoices.set(room, new Map());
    const selections = this.#widgetChoices.get(room);
    const content = element('div');
    content.className = 'cms-setup-wizard-list';
    const previews = [];
    content.append(element('p', `Raum ${this.#roomIndex + 1} von ${this.#roomNames.length}`));
    if (!devices.length) content.append(element('p', 'In diesem Raum wurden keine Geräte gefunden.'));
    for (const device of devices) {
      const name = device.alias && device.alias !== device.name
        ? `${device.alias} (${device.name})`
        : device.name;
      const groups = Array.isArray(device.groups) && device.groups.length <= 50
        && device.groups.every(group => typeof group === 'string' && group.length <= 128
          && group.length > 0 && !/[\x00-\x1f\x7f]/.test(group)) ? device.groups : [];
      const hint = typeof device.genericDeviceType === 'string'
        && /^[A-Za-z0-9_-]{1,64}$/.test(device.genericDeviceType) ? device.genericDeviceType : '';
      const warnings = Array.isArray(device.metadataWarnings)
        ? device.metadataWarnings.filter(value => value === 'group' || value === 'genericDeviceType') : [];
      const details = [device.type, device.parent ? `Kanal von ${device.parent}` : '',
        groups.length ? `Gruppe: ${groups.join(', ')}` : '', hint ? `Hinweis: ${hint}` : '',
        warnings.length ? `Ungültige Hinweise: ${warnings.join(', ')}` : ''].filter(Boolean).join(' · ');
      const card = element('div');
      card.className = 'cms-setup-wizard-device';
      const controls = element('div');
      const stage = element('div');
      stage.className = 'cms-setup-wizard-device-preview';
      stage.setAttribute('aria-label', `Widget-Vorschau für ${name}`);
      const choices = wizardDeviceChoices(device, this.#loggedReadings.get(device.name), this.#registry);
      const label = element('label', `Darstellung für ${name} `);
      const select = element('select');
      select.setAttribute('data-widget-choice', device.name);
      for (const choice of choices) {
        const option = element('option', choice.label);
        option.value = choice.key;
        select.append(option);
      }
      select.value = selections.get(device.name) || 'auto';
      select.disabled = !selected.has(device.name);
      let dispose;
      const update = () => {
        dispose?.();
        dispose = null;
        stage.replaceChildren();
        stage.removeAttribute('data-error');
        stage.hidden = !selected.has(device.name);
        if (stage.hidden) return;
        try {
          const choice = choices.find(entry => entry.key === select.value);
          if (!choice) throw new Error('Die gewählte Darstellung ist nicht mehr verfügbar.');
          if (!choice.widgets.length) {
            stage.append(element('p', 'Keine passende Vorlage. Wählen Sie eine andere Darstellung.'));
            return;
          }
          if (typeof this.#createDevicePreview !== 'function') throw new Error('Der Widget-Vorschau-Dienst ist nicht verfügbar.');
          dispose = this.#createDevicePreview({container:stage, widgets:choice.widgets, device,
            devices:this.#devices, registry:this.#registry, theme:this.#theme ?? this.#source.theme});
        } catch (error) {
          stage.append(element('p', `Vorschau nicht verfügbar: ${error.message || String(error)}`));
          stage.setAttribute('data-error', '');
        }
      };
      previews.push(() => {
        this.#devicePreviews.push(() => dispose?.());
        update();
      });
      controls.append(checkbox(details ? `${name} — ${details}` : name, selected.has(device.name), (checked) => {
        if (checked) selected.add(device.name);
        else selected.delete(device.name);
        select.disabled = !checked;
        update();
      }));
      select.addEventListener('change', () => {
        if (!choices.some(choice => choice.key === select.value)) {
          this.#status.textContent = 'Ungültige Widget-Auswahl.';
          this.#status.setAttribute('data-error', '');
          select.value = selections.get(device.name) || 'auto';
          return;
        }
        selections.set(device.name, select.value);
        update();
      });
      label.append(select);
      controls.append(label);
      card.append(controls, stage);
      content.append(card);
    }
    const actions = [
      button('Alle auswählen', () => {
        this.#selectedDevices.set(room, new Set(devices.map(({ name }) => name)));
        this.#renderDevices();
      }),
      button('Keine auswählen', () => {
        this.#selectedDevices.set(room, new Set());
        this.#renderDevices();
      }),
    ];
    if (this.#roomIndex > 0) {
      actions.push(button('Vorheriger Raum', () => {
        this.#roomIndex -= 1;
        this.#renderDevices();
      }));
    } else {
      actions.push(button('Zurück zu den Räumen', () => this.#renderRooms()));
    }
    actions.push(button(this.#roomIndex + 1 < this.#roomNames.length ? 'Nächster Raum'
      : this.#layoutMode === 'freeform' ? 'Vorschläge prüfen' : 'Zusammenfassung',
      () => {
        if (this.#roomIndex + 1 < this.#roomNames.length) {
          this.#roomIndex += 1;
          this.#renderDevices();
        } else {
          return this.#createPreview();
        }
      }, 'cms-button cms-panel-save'));
    actions.push(button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'));
    this.#render(`Geräte in „${room}“ auswählen`, `${this.#layoutMode === 'freeform' ? 'Schritt 3 von 5: ' : ''}Widget-Vorschläge können geändert werden. Vorschauen sind nicht bedienbar. Diagramme und Graphen benötigen geloggte Readings. Kontaktkarten zeigen offen/geschlossen und sind keine Rollladensteuerung.`, content, actions);
    for (const preview of previews) preview();
  }

  #guidedSelectionPreview(content) {
    const section = element('section');
    const info = element('p', 'Vorläufige Vorschau der Auswahl ohne historische Daten. Der endgültige Vorschlag folgt nach der Prüfung.');
    const previewContainer = element('div');
    const error = element('p');
    error.className = 'cms-status';
    error.setAttribute('role', 'status');
    section.append(info, this.#rotationButton(() => update()), previewContainer, error);
    content.append(section);
    let pageId = '';
    const update = () => {
      try {
        if (typeof this.#createSettingsPreview !== 'function') throw new Error('Der Vorschau-Dienst ist nicht verfügbar.');
        const rooms = this.#roomOrder.filter(room => this.#selectedRooms.has(room));
        if (!rooms.length) throw new Error('Wählen Sie mindestens einen Raum für die Vorschau.');
        const pages = rooms.map(room => retainGuidedChoices(createSchema5RoomPlan(room, this.#rooms.get(room) || [],
          this.#selectedDevices.get(room) || new Set(), new Map(), this.#registry, new Map(),
          this.#widgetChoices.get(room) || new Map()),
        this.#guidedPages.get(room)));
        const source = this.#source;
        const existing = hasExistingCanvas(source);
        const included = pages.filter(page => page.included);
        const startRoom = hasExistingFreeform(source) || existing ? ''
          : included.some(page => page.room === this.#guidedStartRoom) ? this.#guidedStartRoom : included[0]?.room || '';
        const {config, canvas, results} = this.#buildFreeform(source, pages, startRoom);
        const result = results.find(item => item.page === 'start') || results[0];
        if (!result) throw new Error('Keine Vorschauseite vorhanden.');
        if (!this.#preview || pageId !== result.page) {
          this.#preview?.close();
          this.#preview = this.#createSettingsPreview({pageId:result.page});
          pageId = result.page;
          previewContainer.replaceChildren(this.#preview.element);
        }
        const type = existing ? (canvas.width < 600 ? 'mobile' : canvas.width < 1200 ? 'tablet' : 'desktop')
          : this.#target === 'phone' ? 'mobile' : this.#target === 'tablet-large' ? 'tablet' : this.#target;
        this.#preview.update(config, null, {width:canvas.width, height:canvas.height, type});
        error.textContent = '';
        error.removeAttribute('data-error');
      } catch (failure) {
        this.#preview?.close();
        this.#preview = null;
        pageId = '';
        previewContainer.replaceChildren();
        error.textContent = `Vorschau nicht verfügbar: ${failure.message || String(failure)}`;
        error.setAttribute('data-error', '');
      }
    };
    update();
    return update;
  }

  async #createPreview() {
    if (this.#busy || this.#closed) return;
    this.#busy = true;
    const generation = this.#renderGeneration;
    try {
      const selectedByRoom = new Map(this.#roomNames.map(room =>
        [room, new Set(this.#selectedDevices.get(room) || [])]));
      const widgetChoices = new Map(this.#roomNames.map(room => [room,
        new Map(this.#widgetChoices.get(room) || [])]));
      const selectedNames = new Set(this.#roomNames.flatMap((room) =>
        [...selectedByRoom.get(room)]));
      const selectedDevices = [...new Map([...this.#rooms.values()].flat()
        .filter(({ name }) => selectedNames.has(name)).map((device) => [device.name, device])).values()];
      const logs = await this.#loadTemperatureReadings(selectedDevices, {widgetChoices});
      if (this.#suspended || this.#closed || generation !== this.#renderGeneration) return;
      if (this.#roomNames.some(room => {
        const selected = this.#selectedDevices.get(room) || new Set();
        const previous = selectedByRoom.get(room);
        return selected.size !== previous.size || [...selected].some(name => !previous.has(name));
      }) || this.#roomNames.some(room => {
        const previous = widgetChoices.get(room);
        const current = this.#widgetChoices.get(room) || new Map();
        return previous.size !== current.size || [...previous].some(([name, key]) => current.get(name) !== key);
      })) {
        throw new Error('Die Geräteauswahl wurde während der Prüfung geändert oder die Widgetauswahl angepasst. Bitte die Zusammenfassung erneut erstellen.');
      }
      this.#loggedReadings = logs.readings;
      this.#temperatureWarnings = logs.warnings;
      this.#temperatureFailures = logs.failures;
      for (const [room, choices] of widgetChoices) {
        for (const device of this.#rooms.get(room) || []) {
          if (!selectedByRoom.get(room).has(device.name) || !choices.has(device.name)) continue;
          const choice = wizardDeviceChoices(device, logs.readings.get(device.name), this.#registry)
            .find(entry => entry.key === choices.get(device.name));
          for (const widget of choice?.widgets || []) {
            if (['fhem-chart','fhem-graph'].includes(widget.type)
              && !logs.readings.get(device.name)?.readings.includes(widget.reading)) {
              throw new Error(`„${device.name} · ${widget.reading}“ ist nicht als geloggtes Reading verfügbar. `
                + 'Bitte Logging prüfen oder eine andere Darstellung wählen.');
            }
          }
        }
      }
      this.#pages = this.#roomNames.map((room) => {
        const page = retainGuidedChoices(createSchema5RoomPlan(room, this.#rooms.get(room) || [],
          this.#selectedDevices.get(room), this.#loggedReadings, this.#registry, new Map(),
          widgetChoices.get(room)),
        this.#guidedPages.get(room));
        this.#guidedPages.set(room, page);
        return page;
      });
      const source = this.#source;
      this.#startRoom = hasExistingFreeform(source) || (this.#layoutMode === 'freeform' && hasExistingCanvas(source)) ? ''
        : this.#guidedStartRoom ?? this.#pages[0]?.room ?? '';
      this.#renderPreview();
    } catch (error) {
      if (!this.#suspended && !this.#closed && generation === this.#renderGeneration) {
        this.#status.removeAttribute('data-loading');
        this.#status.setAttribute('aria-busy', 'false');
        this.#status.setAttribute('data-error', '');
        this.#status.textContent = `Vorschläge konnten nicht vorbereitet werden: ${error.message || String(error)}`;
      }
    } finally {
      this.#busy = false;
    }
  }

  #titleConflict(page) {
    if (!page.title.trim()) return 'Bitte einen Seitentitel eingeben.';
    if (page.title.length > 128 || /[\x00-\x1f\x7f]/.test(page.title)) return 'Ungültiger Seitentitel.';
    const config = this.#source;
    const reusableStart = config.pages.some((entry) => entry.id === 'start'
      && entry.title === 'Start' && entry.layoutMode !== 'freeform' && !entry.widgets.length);
    const effectiveTitle = (entry) => reusableStart && entry.room === this.#startRoom
      ? 'start' : entry.title.trim().toLocaleLowerCase();
    const normalized = effectiveTitle(page);
    if (config.pages.some((entry) => !(reusableStart && page.room === this.#startRoom && entry.id === 'start')
      && entry.title.trim().toLocaleLowerCase() === normalized)) {
      return 'Dieser Seitentitel ist bereits vergeben.';
    }
    if (this.#pages.some((other) => other !== page && other.included
      && effectiveTitle(other) === normalized)) {
      return 'Dieser Seitentitel wird bereits für eine andere ausgewählte Seite verwendet.';
    }
    return '';
  }

  #renderPreview(previousPage = '', phase = 'highlights') {
    const staged = this.#layoutMode === 'freeform';
    const content = element('div');
    content.className = 'cms-setup-wizard-preview';
    const updateConflicts = [];
    let updateLivePreview = () => {};
    const overview = element('p');
    overview.className = 'cms-setup-wizard-overview';
    overview.setAttribute('aria-live', 'polite');
    const updateOverview = () => {
      const count = this.#pages.filter(page => page.included).length;
      const countText = `${count} ${count === 1 ? 'ausgewählte Seite' : 'ausgewählte Seiten'}`;
      const purpose = GUIDED_PURPOSES.find(([value]) => value === this.#guidedPurpose)[1];
      if (this.#layoutMode !== 'freeform') {
        overview.textContent = `${countText} · Rasterlayout · Zweck: ${purpose}`;
        return;
      }
      const source = this.#source;
      const existingCanvas = hasExistingCanvas(source) ? cmsPageCanvas(source) : null;
      if (existingCanvas) {
        overview.textContent = `${countText} · Bestehendes Seitenformat (${existingCanvas.width} × ${existingCanvas.height}) · ${CMS_THEMES.find(([value]) => value === (source.theme ?? 'dark'))?.[1]} · Zweck: ${purpose}`;
        return;
      }
      const {canvas} = wizardTargetLayout(this.#target, this.#rotateTarget);
      const target = {phone:'Smartphone', tablet:'Tablet', 'tablet-large':'Tablet groß', desktop:'Desktop'}[this.#target];
      const orientation = canvas.width > canvas.height ? 'Querformat' : 'Hochformat';
      const theme = CMS_THEMES.find(([value]) => value === this.#theme)?.[1];
      overview.textContent = `${countText} · ${target} · ${orientation} (${canvas.width} × ${canvas.height}) · ${theme} · Zweck: ${purpose}`;
    };
    const startLabel = element('label', 'Raum für die Startseite ');
    const startSelect = element('select');
    const updateStartOptions = () => {
      const selected = this.#pages.filter((page) => page.included);
      const source = this.#source;
      const keepStart = hasExistingFreeform(source) || (this.#layoutMode === 'freeform' && hasExistingCanvas(source));
      if ((!keepStart || this.#startRoom) && !selected.some((page) => page.room === this.#startRoom)) {
        this.#startRoom = keepStart ? '' : selected[0]?.room || '';
      }
      startSelect.replaceChildren();
      if (keepStart) {
        const option = element('option', 'Bestehende Startseite beibehalten');
        option.value = '';
        startSelect.append(option);
      }
      for (const page of keepStart ? [] : selected) {
        const option = element('option', page.title || page.room);
        option.value = page.room;
        startSelect.append(option);
      }
      startSelect.value = this.#startRoom;
      this.#guidedStartRoom = this.#startRoom;
      updateOverview();
    };
    startSelect.addEventListener('change', () => {
      this.#startRoom = startSelect.value;
      this.#guidedStartRoom = this.#startRoom;
      updateConflicts.forEach((update) => update());
      updateLivePreview();
    });
    startLabel.append(startSelect);
    content.append(startLabel, element('p', 'Neue Widgets werden automatisch angeordnet. Bestehende Seiten und ihre Widgetpositionen bleiben erhalten.'));
    if (hasExistingFreeform(this.#source)
      || (this.#layoutMode === 'freeform' && hasExistingCanvas(this.#source))) {
      content.append(element('p', 'Zum Schutz des vorhandenen Seitenformats bleibt die bisherige Startseite erhalten.'));
    }
    for (const message of [...this.#temperatureWarnings, ...this.#temperatureFailures]) {
      const warning = element('p', message);
      warning.className = 'cms-status';
      if (this.#temperatureFailures.includes(message)) warning.setAttribute('data-error', '');
      content.append(warning);
    }
    for (const page of this.#pages) {
      const section = element('section');
      section.className = 'cms-setup-wizard-page';
      section.append(checkbox(`Seite für „${page.room}“ anlegen`, page.included, (checked) => {
        page.included = checked;
        updateStartOptions();
        updateConflicts.forEach((update) => update());
        updateLivePreview();
      }));
      const titleLabel = element('label', 'Seitentitel');
      const title = element('input');
      title.type = 'text';
      title.maxLength = 128;
      title.value = page.title;
      title.addEventListener('input', () => {
        page.title = title.value;
        updateStartOptions();
        updateConflicts.forEach((update) => update());
        updateLivePreview();
      });
      titleLabel.append(title);
      const conflict = element('p');
      conflict.className = 'cms-status';
      const updateConflict = () => {
        const config = this.#source;
        const usesStart = page.room === this.#startRoom
          && config.pages.some((entry) => entry.id === 'start' && entry.title === 'Start'
            && entry.layoutMode !== 'freeform' && !entry.widgets.length);
        title.disabled = usesStart;
        if (usesStart) title.value = 'Start';
        else if (title.value === 'Start' && page.title !== 'Start') title.value = page.title;
        const message = page.included ? this.#titleConflict(page) : '';
        conflict.textContent = message;
        if (message) conflict.setAttribute('data-error', '');
        else conflict.removeAttribute('data-error');
      };
      updateConflicts.push(updateConflict);
      section.append(titleLabel, conflict);
      if (page.ambiguousClimate) {
        section.append(element('p', 'Mehrere Temperatur- oder Luftfeuchtequellen sind möglich. '
          + 'Sie wurden nicht automatisch kombiniert; die Geräteauswahl kann im vorherigen Schritt angepasst werden.'));
      }
      for (const {device, readings} of page.ambiguousContacts || []) {
        section.append(element('p', `${device}: Mehrere Kontakt-Readings sind möglich: ${readings.join(', ')}. `
          + 'Keines wurde automatisch zugeordnet; wählen Sie das Reading in der Geräteauswahl oder konfigurieren Sie die Kontaktkarte später manuell.'));
      }
      for (const device of page.unsupported) {
        section.append(element('p', `${device} — keine passende Vorlage`));
      }
      const suggestions = element('div');
      suggestions.className = 'cms-setup-wizard-list';
      if (!page.widgets.length) {
        suggestions.append(element('p', page.unsupported.length
          ? 'Keine unterstützten Readings gefunden; die Seite bleibt leer.'
          : 'Keine Geräte ausgewählt; die Seite bleibt leer.'));
      }
      for (const widget of page.widgets) {
        const detail = widget.type === 'fhem-value' ? `Wert: ${widget.reading}`
          : widget.label || widget.type;
        const devices = widget.type === 'fhem-table'
          ? [...new Set(widget.rows.map(row => row.device))].join(', ') : widget.device;
        suggestions.append(checkbox(`${widget.title} (${devices} · ${detail})`, widget.included, (checked) => {
          widget.included = checked;
          updateLivePreview();
        }));
      }
      section.append(suggestions);
      content.append(section);
    }
    content.append(overview);
    updateStartOptions();
    updateConflicts.forEach((update) => update());
    if (staged && phase === 'density') content.replaceChildren(overview);
    let previewSelect;
    const highlights = staged && phase === 'highlights';
    const save = button(!staged || phase === 'summary' ? 'Als Entwurf übernehmen'
      : phase === 'highlights' ? 'Layoutdichte wählen' : 'Zur Zusammenfassung',
    () => {
      if (!staged || phase === 'summary') return this.#apply(false, false, previewSelect?.value);
      this.#renderPreview(previewSelect?.value, phase === 'highlights' ? 'density' : 'summary');
    }, 'cms-button cms-panel-save');
    if (this.#layoutMode === 'freeform') save.disabled = !highlights;
    const heading = !staged || phase === 'summary' ? 'Zusammenfassung'
      : phase === 'highlights' ? 'Highlights auswählen' : 'Layoutdichte';
    const description = staged
      ? phase === 'density' ? 'Schritt 4 von 5: Wählen Sie die Dichte und prüfen Sie die aktionsfreie Vorschau.'
        : phase === 'highlights' ? 'Schritt 3 von 5: Seiten und Widget-Vorschläge prüfen. Bestehende Inhalte bleiben erhalten.'
          : 'Schritt 5 von 5: Prüfen Sie die Zusammenfassung vor der Übernahme.'
      : 'Seiten und Widget-Vorschläge prüfen. Bestehende Inhalte bleiben erhalten.';
    this.#render(heading, description, content, [
      button('Zurück', () => {
        if (staged && phase !== 'highlights') {
          this.#renderPreview(previewSelect?.value, phase === 'summary' ? 'density' : 'highlights');
        } else {
          this.#roomIndex = this.#roomNames.length - 1;
          this.#renderDevices();
        }
      }),
      save,
      button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'),
    ]);
    if (this.#layoutMode === 'freeform') {
      const {label: densityLabel} = densityChoice(this.#density, value => {
        this.#density = value;
        updateLivePreview();
      });
      const previewLabel = element('label', 'Vorschauseite ');
      previewSelect = element('select');
      previewLabel.append(previewSelect);
      const previewContainer = element('div');
      const error = element('p');
      error.className = 'cms-status';
      error.setAttribute('role', 'status');
      if (phase === 'density') content.append(densityLabel);
      content.append(error, previewLabel, this.#rotationButton(() => updateLivePreview()), previewContainer);
      let previewPage = null;
      let selectedPage = previousPage;
      updateLivePreview = () => {
        const hasPages = this.#pages.some(page => page.included);
        save.disabled = this.#saving || !highlights || !hasPages;
        try {
          updateOverview();
          const candidate = buildSchema5SetupConfig(this.#source, this.#pages, this.#startRoom, this.#registry);
          const pages = this.#pages.filter(page => page.included)
            .map(plan => wizardPlanPage(candidate, this.#source, plan, this.#startRoom));
          selectedPage = pages.find(page => page.id === selectedPage)?.id || pages[0]?.id;
          previewSelect.replaceChildren(...pages.map(page => {
            const option = element('option', page.title);
            option.value = page.id;
            return option;
          }));
          previewSelect.value = selectedPage ?? '';
          if (typeof this.#createSettingsPreview !== 'function') throw new Error('Der Vorschau-Dienst ist nicht verfügbar.');
          const {config, canvas, results} = this.#buildFreeform(this.#source);
          const result = results.find(item => item.page === selectedPage)
            || results.find(item => item.page === 'start') || results[0];
          if (!result) throw new Error('Keine Vorschauseite vorhanden.');
          selectedPage = result.page;
          previewSelect.value = selectedPage;
          if (previewPage !== result.page) {
            this.#preview?.close();
            let preview;
            preview = this.#createSettingsPreview({pageId: result.page,
              onStatus: status => {
                if (this.#preview === preview) save.disabled = this.#saving || (!highlights && status !== 'updated') || !hasPages;
              }});
            this.#preview = preview;
            previewPage = result.page;
            previewContainer.replaceChildren(this.#preview.element);
          }
          const percent = Math.round(result.whitespace * 100);
          error.textContent = result.whitespaceTargetMet ? `Freiraum: ${percent} %.`
            : `Freiraum: ${percent} % (Ziel 25–30 %; Mindestgrößen und Platzbedarf haben Vorrang).`;
          error.removeAttribute('data-error');
          this.#preview.element.hidden = false;
          const existing = hasExistingCanvas(this.#source);
          const type = existing ? (canvas.width < 600 ? 'mobile' : canvas.width < 1200 ? 'tablet' : 'desktop')
            : this.#target === 'phone' ? 'mobile' : this.#target === 'tablet-large' ? 'tablet' : this.#target;
          this.#preview.update(config, null, {width:canvas.width, height:canvas.height, type});
        } catch (failure) {
          if (this.#preview) {
            this.#preview.element.hidden = true;
            this.#preview.close();
            this.#preview = null;
            previewPage = null;
          }
          error.textContent = `Vorschau nicht verfügbar: ${failure.message || String(failure)}`;
          error.setAttribute('data-error', '');
        }
      };
      previewSelect.addEventListener('change', () => {
        selectedPage = previewSelect.value;
        updateLivePreview();
      });
      updateLivePreview();
    }
  }

  #buildFreeform(source, pages = this.#pages, startRoom = this.#startRoom) {
    const existingCanvas = hasExistingCanvas(source) ? cmsPageCanvas(source) : null;
    if (!this.#freeformSupported || (!isSchema5InitialSetup(source) && !existingCanvas)) {
      throw new Error('Freeform-Erstellung benötigt eine unveränderte initiale Einrichtung oder ein vorhandenes Freeform-Seitenformat.');
    }
    let {canvas, layout} = wizardTargetLayout(this.#target, this.#rotateTarget);
    if (existingCanvas) {
      canvas = {...existingCanvas};
      const columns = canvas.width < 600 ? 2 : canvas.width < 1200 ? 6 : 12;
      layout = {columns, margin:canvas.width < 600 ? 16 : 24,
        gap:canvas.width < 600 ? 12 : 16, top:64};
    }
    layout.density = this.#density;
    let {config, results} = buildWizardFreeformConfig(source, pages, startRoom, canvas, layout, this.#registry);
    if (!existingCanvas && this.#measureNavigation) {
      layout.navigationHeight = this.#measureNavigation(config, canvas, layout);
      ({config, results} = buildWizardFreeformConfig(source, pages, startRoom, canvas, layout, this.#registry));
    }
    if (!existingCanvas) {
      if (!CMS_THEMES.some(([value]) => value === this.#theme)) throw new Error('Ungültiges Wizard-Farbschema.');
      config.theme = this.#theme;
    }
    return {config, results, canvas};
  }

  #confirmExistingDraft(isMagic, previewPage) {
    const content = element('div');
    content.className = 'cms-setup-wizard-content';
    content.append(
      element('p', 'Alle bisher erstellten Seiten im Entwurf werden gelöscht und neu angelegt. '
        + 'Raster, Seitenformat und Navigation werden vollständig neu aufgebaut. '
        + 'Die veröffentlichte Oberfläche und vorhandene Assets bleiben unverändert.'),
      element('p', 'Die Wizard-Erstellung kann anschließend im Datei-Menü rückgängig gemacht werden, '
        + 'solange der Entwurf nicht anderweitig verändert wurde.'),
    );
    this.#render('Vorhandenen Entwurf ersetzen', 'Bitte bestätigen Sie die Neuerstellung Ihres Entwurfs.', content, [
      button('Zurück', () => {
        if (!isMagic) this.#renderPreview(previewPage, 'summary');
        else if (this.#layoutMode === 'freeform') this.#renderMagicPreview(previewPage);
        else this.#renderWelcome();
      }),
      button('Entwurf ersetzen', () => this.#apply(isMagic, true), 'cms-button cms-panel-save'),
      button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'),
    ]);
  }

  async #apply(isMagic = false, confirmedExistingDraft = false, previewPage = '') {
    if (this.#busy || this.#closed) return;
    let saveStarted = false;
    let uploadedBackground;
    let saved = false;
    const generation = this.#renderGeneration;
    try {
      const state = this.#controller.snapshot();
      if (state.token !== this.#state.token) throw new Error('Der Konfigurationsstand hat sich geändert. Bitte die Seite neu laden.');
      if (state.draft && !confirmedExistingDraft) {
        this.#confirmExistingDraft(isMagic, previewPage);
        return;
      }
      const source = this.#source;
      this.#busy = true;
      this.#progress(3, 'Seiten und Widgets vorbereiten');
      let config;
      if (this.#layoutMode === 'freeform') {
        ({config} = this.#buildFreeform(source));
      } else {
        config = buildSchema5SetupConfig(source, this.#pages, this.#startRoom, this.#registry);
        // Schema 6+ also stores grid pages; changing layout must not downgrade its storage format.
        if (Number((state.draft || state.live).schemaVersion) >= 6) {
          config.schemaVersion = Number((state.draft || state.live).schemaVersion);
        }
      }
      if (this.#theme !== null) {
        if (!isSchema5InitialSetup(source)
          || !CMS_THEMES.some(([value]) => value === this.#theme)) {
          throw new Error('Ungültiges Wizard-Farbschema.');
        }
        config.theme = this.#theme;
      }
      const existing = new Map(source.pages.map(page => [page.id, page]));
      const generated = new Set(config.pages.filter(page => {
        const old = existing.get(page.id);
        return !old || (old.widgets.length === 0 && page.widgets.length > 0);
      }).map(page => page.id));
      if (this.#layoutMode === 'grid') {
        if (isSchema5InitialSetup(source) && typeof this.#fitNavigation === 'function') config = this.#fitNavigation(config);
        config = arrangeSchema5SetupPages(config, generated);
      }
      if (isMagic) {
        const needsBackground = config.pages.filter(page => generated.has(page.id)
          && (!existing.has(page.id) || !Object.hasOwn(existing.get(page.id), 'background')));
        if (needsBackground.length) {
          this.#progress(3, 'Standardhintergrund laden');
          uploadedBackground = magicBackgroundUpload(await this.#client.uploadMagicBackground());
          if (this.#suspended || this.#closed || generation !== this.#renderGeneration) {
            await this.#client.cleanupMagicBackground(uploadedBackground.path, uploadedBackground.cleanupToken);
            uploadedBackground = undefined;
            return;
          }
          for (const page of needsBackground) page.background = uploadedBackground.path;
        }
      }
      this.#saving = true;
      saveStarted = true;
      this.#root.children[3].inert = true;
      for (const action of this.#root.children[4].children) action.disabled = true;
      this.#status.removeAttribute('data-error');
      this.#status.textContent = isMagic ? 'Erstelle die Oberfläche …' : 'Entwurf wird gespeichert …';
      if (isMagic) this.#status.setAttribute('data-loading', '');
      else this.#status.removeAttribute('data-loading');
      this.#status.setAttribute('aria-busy', String(isMagic));
      this.#progress(4, 'Layout angeordnet; Entwurf speichern');
      const save = this.#controller.saveWizardDraft || this.#controller.saveDraft;
      const result = await save.call(this.#controller, config, state.token);
      saved = true;
      if (uploadedBackground && typeof this.#client.releaseMagicBackground === 'function') {
        const {path, cleanupToken} = uploadedBackground;
        uploadedBackground = undefined;
        void this.#client.releaseMagicBackground(path, cleanupToken).catch(error => {
          console.error('FHEM CMS: Magic-Hintergrund-Lease konnte nicht freigegeben werden', error);
        });
      }
      uploadedBackground = undefined;
      if (this.#suspended || this.#closed) return;
      this.#progress(5, 'Entwurf gespeichert');
      this.#onComplete?.();
      this.#finish({ saved: true, state: result });
    } catch (error) {
      if (uploadedBackground && !saved) {
        try {
          if (typeof this.#client.cleanupMagicBackground !== 'function') {
            throw new Error('Bereinigungsfunktion ist nicht verfügbar');
          }
          await this.#client.cleanupMagicBackground(uploadedBackground.path, uploadedBackground.cleanupToken);
        } catch (cleanupError) {
          const message = cleanupError?.message || String(cleanupError);
          error = new Error(`${error?.message || String(error)}; Magic-Hintergrund blieb möglicherweise bestehen: ${message}`);
          if (this.#suspended || this.#closed) {
            console.error('FHEM CMS: Magic-Hintergrund konnte nach abgebrochener Erstellung nicht bereinigt werden', cleanupError);
          }
        }
        uploadedBackground = undefined;
      }
      if (this.#suspended || this.#closed || (!saveStarted && generation !== this.#renderGeneration)) return;
      this.#status.removeAttribute('data-loading');
      this.#status.setAttribute('aria-busy', 'false');
      this.#status.setAttribute('data-error', '');
      if (saveStarted) {
        this.#requiresReload = true;
        this.#root.children[4].replaceChildren(button('Abbrechen und Zustand erneut laden', () => this.#cancel()));
        this.#status.textContent = `Speichern nicht bestätigt: ${error.message || String(error)}. Bitte abbrechen und den Zustand erneut laden.`;
      } else {
        this.#status.textContent = `Entwurf konnte nicht vorbereitet werden: ${error.message || String(error)}`;
      }
    } finally {
      this.#busy = false;
      this.#saving = false;
    }
  }

  #cancel() {
    if (this.#saving || this.#closed) return;
    if (!this.#requiresReload) this.#onDismiss?.();
    this.#finish({ saved: false, requiresReload: this.#requiresReload });
  }

  #finish(outcome) {
    this.#clearDevicePreviews();
    if (this.#closed) return;
    this.#closed = true;
    this.#preview?.close();
    this.#preview = null;
    if (typeof this.#root.close === 'function' && this.#root.open) this.#root.close();
    this.#root.remove();
    this.#onClose(outcome);
  }

  suspend() {
    this.#clearDevicePreviews();
    if (this.#closed || this.#suspended) return;
    this.#suspended = true;
    this.#preview?.close();
    this.#preview = null;
    this.#root.hidden = true;
    if (!this.#busy) this.close();
  }

  close() {
    this.#clearDevicePreviews();
    if (this.#closed) return;
    this.#closed = true;
    this.#preview?.close();
    this.#preview = null;
    if (typeof this.#root.close === 'function' && this.#root.open) this.#root.close();
    this.#root.replaceChildren();
  }
}
