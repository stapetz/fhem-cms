import { isValidName } from './fhem-client.js';
import { arrangeSchema5Widgets } from './fcui-schema5-layout.js';
import { syncSharedFreeformSize } from './fcui-freeform-layout.js';
import { READING_PRESETS, suggestedReading, thermostatTargetCommand } from './device-suggestions.js';
import { solarPowerReadings, suggestedSolarSource } from './solar-energy-suggestions.js';
const MAGIC_DEVICE_TYPES = new Set(['CUL_HM', 'MAX', 'HMCCUCHN', 'HMCCUDEV', 'LaCrosse', 'Shelly', 'IT', 'MQTT2_DEVICE', 'MQTT_DEVICE', 'SolaxModbus', 'VolvoConnect']);
const MAGIC_MAX_ROOMS = 8;
const MAGIC_MAX_WIDGETS = 8;
const MAGIC_TECHNICAL_ROOMS = new Set([
  ...[...MAGIC_DEVICE_TYPES].map((type) => type.toLowerCase()),
  'at', 'dblog', 'filelog', 'fhem cms', 'fhem-cms', 'hidden', 'notify', 'unsorted',
]);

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

function schema5BaseWidgetSuggestions(device) {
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
    return [{ type: 'fhem-solarflow', device: device.name, title: alias.slice(0, 64),
      label: 'SolarFlow', readings: fields, deriveHome: false }];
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
  const base = schema5BaseWidgetSuggestions(device);
  const extra = registry.extraSuggestions(device, logInfo);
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
  registry = defaultWizardWidgetRegistry, contactChoices = new Map()) {
  const selected = devices.filter(({ name }) => selectedNames.has(name));
  const suggestions = selected.flatMap((device) =>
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
  const widgets = combineClimateSensors(suggestions)
    .map((suggestion) => ({ ...suggestion, included: true }));
  const supportedDevices = new Set(widgets.flatMap(({ device, rows }) =>
    [device, ...(rows || []).map(row => row.device)]));
  return {
    room,
    title: room,
    included: true,
    widgets,
    ambiguousClimate: ambiguousClimateSources(suggestions),
    ambiguousContacts: ambiguousContacts(selected).filter(({device}) => !contactChoices.has(device)),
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
  const navHeight = alignUp(config.pages.length * navRowHeight + Math.max(0, config.pages.length - 1) * 8);
  const grid = source.navigation.grid;
  const cell = canvas.width / Number(source.settings.gridColumns);
  const existingNavigation = existingCanvas && (cmsPageNavigationRect(source)
    ?? fitFreeformRect({x:(grid.col - 1) * cell, y:(grid.row - 1) * cell,
      w:grid.w * cell, h:grid.h * cell}, canvas));
  const safeLayout = {...layout, step, top: existingCanvas
    ? Math.max(layout.top, alignUp(existingNavigation.y + existingNavigation.h + layout.gap))
    : Math.max(layout.top, navHeight + alignUp(layout.gap))};
  const initialPage = source.pages.find(page => page.id === 'start');
  const reuseStart = Boolean(startRoom && initialPage && initialPage.title === 'Start'
    && initialPage.layoutMode !== 'freeform' && initialPage.widgets.length === 0);
  const results = [];
  for (const plan of plans.filter(entry => entry.included)) {
    const page = reuseStart && plan.room === startRoom
      ? config.pages.find(entry => entry.id === 'start')
      : config.pages.find(entry => entry.title === plan.title.trim());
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
    const result = planWizardBento(items, canvas, safeLayout);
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
  #selectedRooms = new Set();
  #selectedDevices = new Map();
  #roomNames = [];
  #roomIndex = 0;
  #pages = [];
  #startRoom = '';
  #loggedReadings = new Map();
  #temperatureWarnings = [];
  #temperatureFailures = [];
  #busy = false;
  #saving = false;
  #closed = false;
  #suspended = false;
  #requiresReload = false;

  constructor({ root, controller, client, onClose, onComplete, onDismiss, fitNavigation }) {
    if (!root || root.children.length || !controller || typeof controller.snapshot !== 'function'
      || !client || typeof client.jsonlist !== 'function' || typeof onClose !== 'function') {
      throw new Error('Dienste und leerer Container für den Einrichtungsassistenten erforderlich');
    }
    this.#root = root;
    this.#controller = controller;
    this.#client = client;
    this.#state = controller.snapshot();
    this.#onClose = onClose;
    this.#onComplete = onComplete;
    this.#onDismiss = onDismiss;
    this.#fitNavigation = fitNavigation;
    this.#status = element('p');
    this.#status.className = 'cms-status cms-setup-wizard-status';
    this.#status.setAttribute('role', 'status');
    this.#status.setAttribute('aria-busy', 'false');
    this.#renderWelcome();
  }

  #render(title, description, content, actions) {
    if (this.#closed || this.#suspended) return;
    this.#status.removeAttribute('data-error');
    this.#status.removeAttribute('data-loading');
    this.#status.setAttribute('aria-busy', 'false');
    this.#status.textContent = '';
    const heading = element('h2', title);
    const intro = element('p', description);
    const footer = element('div');
    footer.className = 'cms-panel-footer';
    footer.append(...actions);
    this.#root.replaceChildren(heading, intro, this.#status, content, footer);
  }

  #renderWelcome() {
    const content = element('div');
    content.className = 'cms-setup-wizard-content';
    const config = this.#state.draft || this.#state.live;
    content.append(
      element('p', 'Der Assistent erstellt eine erste Oberfläche aus FHEM-Räumen und ausgewählten Geräten. Vorhandene Seiten und Widgets bleiben erhalten.'),
      element('p', 'Für unterstützte Geräte werden passende Widgets vorgeschlagen. Schalter und Thermostate können Geräte steuern. Magic erstellt nach einem Klick automatisch einen Entwurf; eine Veröffentlichung erfolgt nicht.'),
      element('p', 'Magic berücksichtigt höchstens acht Räume mit je acht Widgets und nur ausgewählte Gerätetypen. Weitere Räume und Geräte können später manuell hinzugefügt werden.'),
    );
    if (this.#freeformSupported && (isSchema5InitialSetup(config) || existingFreeform)) {
      const layoutLabel = element('label', 'Layout für neue Seiten ');
      const layout = element('select');
      for (const [value, text] of [['grid', 'Bestehendes Raster'], ['freeform', 'Freeform (Bento, experimentell)']]) {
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
      const rotate = checkbox('Smartphone oder Tablet drehen', this.#rotateTarget,
        checked => { this.#rotateTarget = checked; updateCockpitPreview(); });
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
      const {label: densityLabel, select: density} = densityChoice(this.#density,
        value => { this.#density = value; }, 'Layoutdichte für Freeform ');
      const updateTargetControls = () => {
        target.disabled = this.#layoutMode !== 'freeform' || existingFreeform;
        density.disabled = this.#layoutMode !== 'freeform';
        rotate.children[0].disabled = target.disabled || this.#target === 'desktop';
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
      content.append(layoutLabel, targetLabel, rotate, themeLabel, densityLabel,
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
        section.append(message, previewContainer, error);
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
    this.#render('Einrichtungsassistent', 'FHEM-Räume und Geräte auswählen', content, [
      button(isSchema5InitialSetup(config) ? 'Mit leerer Startseite fortfahren' : 'Ohne Änderungen fortfahren', () => {
        this.#onComplete?.();
        this.#finish({ saved: false });
      }),
      button('Räume und Geräte prüfen', scan),
      button('Räume und Geräte auswählen', () => this.#layoutMode === 'freeform'
        ? this.#renderGuidedPurpose() : this.#loadDevices()),
      button('Magic - auf gut Glück', () => this.#magic()),
    ]);
    updateCockpitPreview();
  }

  #renderGuidedPurpose() {
    const content = element('div');
    content.className = 'cms-setup-wizard-content';
    const label = element('label', 'Einsatzzweck ');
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
      this.#guidedPurpose = purpose.value;
      this.#status.removeAttribute('data-error');
      this.#status.textContent = '';
    });
    label.append(purpose);
    const previewContainer = element('div');
    const message = element('p', 'Die bestehende Startseite dient als Orientierung. Der Vorschlag entsteht nach der Geräteauswahl.');
    const error = element('p');
    error.className = 'cms-status';
    error.setAttribute('role', 'status');
    content.append(label, message, previewContainer, error);
    this.#render('Einsatzzweck wählen', 'Schritt 1 von 5: Wofür möchten Sie das Dashboard nutzen?', content, [
      button('Zurück', () => this.#renderWelcome()),
      button('Weiter zur Raumauswahl', () => this.#loadDevices(), 'cms-button cms-panel-save'),
      button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'),
    ]);
    try {
      if (typeof this.#createSettingsPreview !== 'function') throw new Error('Der Vorschau-Dienst ist nicht verfügbar.');
      const source = this.#state.draft || this.#state.live;
      const existing = hasExistingCanvas(source);
      const canvas = existing ? cmsPageCanvas(source) : wizardTargetLayout(this.#target, this.#rotateTarget).canvas;
      const config = structuredClone(source);
      if (!existing) config.theme = this.#theme;
      const type = existing ? (canvas.width < 600 ? 'mobile' : canvas.width < 1200 ? 'tablet' : 'desktop')
        : this.#target === 'phone' ? 'mobile' : this.#target === 'tablet-large' ? 'tablet' : this.#target;
      this.#preview = this.#createSettingsPreview({pageId:'start'});
      previewContainer.append(this.#preview.element);
      this.#preview.update(config, null, {width:canvas.width, height:canvas.height, type});
    } catch (failure) {
      this.#preview?.close();
      this.#preview = null;
      previewContainer.replaceChildren();
      error.textContent = `Vorschau nicht verfügbar: ${failure.message || String(failure)}`;
      error.setAttribute('data-error', '');
    }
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
      const source = this.#state.draft || this.#state.live;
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

  #renderMagicPreview(selectedPage = '') {
    const content = element('div');
    content.className = 'cms-setup-wizard-preview';
    const info = element('p');
    const error = element('p');
    error.className = 'cms-status';
    error.setAttribute('role', 'status');
    const source = this.#state.draft || this.#state.live;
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
      content.append(label, previewContainer);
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
          this.#preview.update(config, null, {width:canvas.width, height:canvas.height, type});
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

  async #loadTemperatureReadings(devices, { preserveStatus = false, generation = this.#renderGeneration } = {}) {
    this.#status.setAttribute('data-loading', '');
    this.#status.setAttribute('aria-busy', 'true');
    const candidates = [...new Map(devices.flatMap((device) => {
      if (!device || !isValidName(device.name) || !device.readings
        || typeof device.readings !== 'object' || Array.isArray(device.readings)) return [];
      const reading = suggestedReading(temperatureReadings(device.readings), 'fhem-chart');
      return reading ? [[device.name, { device, reading }]] : [];
    })).values()];
    const readings = new Map();
    const warnings = [];
    const failures = [];
    this.#progress(1, 'Geloggte Temperatur-Readings prüfen');
    if (!candidates.length) {
      this.#progress(2, 'Keine Temperaturdaten zu prüfen');
      return { readings, warnings, failures };
    }
    if (typeof this.#client.logReadings !== 'function') {
      failures.push('Die geloggten Temperatur-Readings konnten mit diesem FHEM-Client nicht geprüft werden.');
      return { readings, warnings, failures };
    }

    for (let offset = 0; offset < candidates.length; offset += 4) {
      const batch = candidates.slice(offset, offset + 4);
      if (!preserveStatus) {
        this.#status.textContent = `Temperaturverläufe werden geprüft (${Math.min(offset + batch.length, candidates.length)}/${candidates.length}) …`;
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
      if (this.#suspended || this.#closed) return { readings, warnings, failures };
      this.#progress(1 + Math.min(offset + batch.length, candidates.length) / candidates.length,
        `Temperaturdaten geprüft: ${Math.min(offset + batch.length, candidates.length)}/${candidates.length}`);
      for (const { device, reading, result, error } of results) {
        if (error) {
          const message = error.message || String(error);
          const detail = /Kein DbLog-Device|Kein DbLog- oder FileLog-Device/.test(message)
            ? `${device.name}: keine DbLog-/FileLog-Quelle vorhanden; kein Temperaturverlauf ergänzt.`
            : `${device.name}: Temperaturverlauf konnte nicht geprüft werden (${message}).`;
          (detail.includes('keine DbLog-') ? warnings : failures).push(detail);
          continue;
        }
        readings.set(device.name, result);
        if (result.warnings?.length) warnings.push(`${device.name}: ${result.warnings.join(' ')}`);
        if (!result.readings.includes(reading)) {
          warnings.push(result.warnings?.length
            ? `${device.name}: ${reading} konnte nicht vollständig geprüft werden; kein Temperaturverlauf ergänzt.`
            : `${device.name}: ${reading} ist nicht geloggt; kein Temperaturverlauf ergänzt.`);
        }
      }
    }
    return { readings, warnings, failures };
  }

  async #loadDevices() {
    if (this.#busy || this.#closed) return;
    this.#busy = true;
    this.#status.textContent = 'FHEM-Geräte werden geladen …';
    this.#status.setAttribute('data-loading', '');
    this.#status.setAttribute('aria-busy', 'true');
    this.#progress(0, 'FHEM-Geräte laden');
    try {
      const devices = await this.#client.jsonlist('.*');
      if (this.#suspended || this.#closed) return;
      this.#rooms = groupSchema5DevicesByRoom(devices);
      this.#selectedRooms = new Set(this.#rooms.keys());
      this.#selectedDevices = new Map([...this.#rooms].map(([room, entries]) =>
        [room, new Set(entries.map(({ name }) => name))]));
      this.#renderRooms();
    } catch (error) {
      if (this.#suspended || this.#closed) return;
      this.#status.removeAttribute('data-loading');
      this.#status.setAttribute('aria-busy', 'false');
      this.#status.setAttribute('data-error', '');
      this.#status.textContent = `Geräte konnten nicht geladen werden: ${error.message || String(error)}`;
    } finally {
      this.#busy = false;
    }
  }

  #renderRooms() {
    const content = element('div');
    content.className = 'cms-setup-wizard-list';
    if (!this.#rooms.size) {
      content.append(element('p', 'Es wurden keine Geräte mit einem gültigen FHEM-Raum gefunden. Du kannst abbrechen oder mit der leeren Startseite fortfahren.'));
    } else {
      for (const [room, devices] of this.#rooms) {
        content.append(checkbox(`${room} (${devices.length} Geräte)`, this.#selectedRooms.has(room), (checked) => {
          if (checked) this.#selectedRooms.add(room);
          else this.#selectedRooms.delete(room);
        }));
      }
    }
    this.#render('Räume auswählen', 'Für jeden ausgewählten Raum wird eine eigene Seite vorbereitet.', content, [
      button('Alle auswählen', () => {
        this.#selectedRooms = new Set(this.#rooms.keys());
        this.#renderRooms();
      }),
      button('Keine auswählen', () => {
        this.#selectedRooms.clear();
        this.#renderRooms();
      }),
      button('Zurück', () => this.#renderWelcome()),
      this.#rooms.size
        ? button('Weiter', () => this.#continueRooms(), 'cms-button cms-panel-save')
        : button('Mit leerer Startseite fortfahren', () => {
          this.#onComplete?.();
          this.#finish({ saved: false });
        }, 'cms-button cms-panel-save'),
      button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'),
    ]);
  }

  #continueRooms() {
    this.#roomNames = [...this.#selectedRooms].sort((left, right) => left.localeCompare(right, 'de'));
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
    const content = element('div');
    content.className = 'cms-setup-wizard-list';
    content.append(element('p', `Raum ${this.#roomIndex + 1} von ${this.#roomNames.length}`));
    if (!devices.length) content.append(element('p', 'In diesem Raum wurden keine Geräte gefunden.'));
    for (const device of devices) {
      const name = device.alias && device.alias !== device.name
        ? `${device.alias} (${device.name})`
        : device.name;
      const details = [device.type, device.parent ? `Kanal von ${device.parent}` : ''].filter(Boolean).join(' · ');
      content.append(checkbox(details ? `${name} — ${details}` : name, selected.has(device.name), (checked) => {
        if (checked) selected.add(device.name);
        else selected.delete(device.name);
      }));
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
    actions.push(button(this.#roomIndex + 1 < this.#roomNames.length ? 'Nächster Raum' : 'Zusammenfassung',
      () => {
        if (this.#roomIndex + 1 < this.#roomNames.length) {
          this.#roomIndex += 1;
          this.#renderDevices();
        } else {
          return this.#createPreview();
        }
      }, 'cms-button cms-panel-save'));
    actions.push(button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'));
    this.#render(`Geräte in „${room}“ auswählen`, 'Nicht ausgewählte Geräte werden nicht in die Zusammenfassung aufgenommen.', content, actions);
  }

  async #createPreview() {
    if (this.#busy || this.#closed) return;
    this.#busy = true;
    try {
      const selectedNames = new Set(this.#roomNames.flatMap((room) =>
        [...(this.#selectedDevices.get(room) || [])]));
      const selectedDevices = [...new Map([...this.#rooms.values()].flat()
        .filter(({ name }) => selectedNames.has(name)).map((device) => [device.name, device])).values()];
      const logs = await this.#loadTemperatureReadings(selectedDevices);
      if (this.#suspended || this.#closed) return;
      this.#loggedReadings = logs.readings;
      this.#temperatureWarnings = logs.warnings;
      this.#temperatureFailures = logs.failures;
      this.#pages = this.#roomNames.map((room) =>
        createSchema5RoomPlan(room, this.#rooms.get(room) || [], this.#selectedDevices.get(room), this.#loggedReadings));
      this.#startRoom = this.#pages[0]?.room || '';
      this.#renderPreview();
    } finally {
      this.#busy = false;
    }
  }

  #titleConflict(page) {
    if (!page.title.trim()) return 'Bitte einen Seitentitel eingeben.';
    if (page.title.length > 128 || /[\x00-\x1f\x7f]/.test(page.title)) return 'Ungültiger Seitentitel.';
    const config = this.#state.draft || this.#state.live;
    const reusableStart = config.pages.some((entry) => entry.id === 'start'
      && entry.title === 'Start' && !entry.widgets.length);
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

  #renderPreview() {
    const content = element('div');
    content.className = 'cms-setup-wizard-preview';
    const updateConflicts = [];
    const startLabel = element('label', 'Raum für die Startseite ');
    const startSelect = element('select');
    const updateStartOptions = () => {
      const selected = this.#pages.filter((page) => page.included);
      if (!selected.some((page) => page.room === this.#startRoom)) {
        this.#startRoom = selected[0]?.room || '';
      }
      startSelect.replaceChildren();
      for (const page of selected) {
        const option = element('option', page.title || page.room);
        option.value = page.room;
        startSelect.append(option);
      }
      startSelect.value = this.#startRoom;
    };
    startSelect.addEventListener('change', () => {
      this.#startRoom = startSelect.value;
      updateConflicts.forEach((update) => update());
    });
    startLabel.append(startSelect);
    content.append(startLabel, element('p', 'Die Navigation wird vertikal angeordnet. Widgets auf allen Seiten werden automatisch angeordnet; dabei können sich auch vorhandene Widgetpositionen ändern.'));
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
      });
      titleLabel.append(title);
      const conflict = element('p');
      conflict.className = 'cms-status';
      const updateConflict = () => {
        const config = this.#state.draft || this.#state.live;
        const usesStart = page.room === this.#startRoom
          && config.pages.some((entry) => entry.id === 'start' && entry.title === 'Start' && !entry.widgets.length);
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
        const detail = widget.type === 'thermostat' ? 'Thermostat'
          : widget.type === 'fhem-switch' ? 'Schalter'
            : widget.type === 'fhem-table' ? 'Messwerte'
                : widget.type === 'fhem-volvoconnect' ? 'VolvoConnect'
                  : widget.type === 'fhem-solarflow' ? 'SolarFlow'
                  : widget.type === 'fhem-chart' ? 'Temperaturverlauf' : `Wert: ${widget.reading}`;
        suggestions.append(checkbox(`${widget.title} (${widget.device} · ${detail})`, widget.included, (checked) => {
          widget.included = checked;
        }));
      }
      section.append(suggestions);
      content.append(section);
    }
    updateStartOptions();
    updateConflicts.forEach((update) => update());
    this.#render('Zusammenfassung', 'Seiten und Widget-Vorschläge prüfen. Bestehende Inhalte bleiben erhalten.', content, [
      button('Zurück', () => {
        this.#roomIndex = this.#roomNames.length - 1;
        this.#renderDevices();
      }),
      button('Als Entwurf übernehmen', () => this.#apply(), 'cms-button cms-panel-save'),
      button('Abbrechen', () => this.#cancel(), 'cms-button cms-panel-close'),
    ]);
  }

  async #apply(isMagic = false) {
    if (this.#busy || this.#closed) return;
    let saveStarted = false;
    try {
      const state = this.#controller.snapshot();
      if (state.token !== this.#state.token) throw new Error('Der Konfigurationsstand hat sich geändert. Bitte die Seite neu laden.');
      const source = state.draft || state.live;
      this.#busy = true;
      this.#progress(3, 'Seiten und Widgets vorbereiten');
      let config = buildSchema5SetupConfig(source, this.#pages, this.#startRoom);
      if (isMagic) {
        this.#progress(3, 'Standardhintergrund laden');
        const background = await this.#client.uploadMagicBackground();
        if (this.#suspended || this.#closed) return;
        for (const page of config.pages) page.background = background;
      }
      if (typeof this.#fitNavigation === 'function') config = this.#fitNavigation(config);
      config = arrangeSchema5SetupPages(config);
      this.#saving = true;
      saveStarted = true;
      this.#status.removeAttribute('data-error');
      this.#status.textContent = isMagic ? 'Erstelle die Oberfläche …' : 'Entwurf wird gespeichert …';
      if (isMagic) this.#status.setAttribute('data-loading', '');
      else this.#status.removeAttribute('data-loading');
      this.#status.setAttribute('aria-busy', String(isMagic));
      this.#progress(4, 'Layout angeordnet; Entwurf speichern');
      const result = await this.#controller.saveDraft(config, state.token);
      if (this.#suspended || this.#closed) return;
      this.#progress(5, 'Entwurf gespeichert');
      this.#onComplete?.();
      this.#finish({ saved: true, state: result });
    } catch (error) {
      if (this.#suspended || this.#closed) return;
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
    if (this.#closed) return;
    this.#closed = true;
    if (typeof this.#root.close === 'function' && this.#root.open) this.#root.close();
    this.#root.remove();
    this.#onClose(outcome);
  }

  suspend() {
    if (this.#closed || this.#suspended) return;
    this.#suspended = true;
    this.#root.hidden = true;
    if (!this.#busy) this.close();
  }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    if (typeof this.#root.close === 'function' && this.#root.open) this.#root.close();
    this.#root.replaceChildren();
  }
}
