const NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const text = value => typeof value === 'string' && value.length <= 256 && !/[\x00-\x1f\x7f]/.test(value);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const bindings = new Set(['reading', 'temperature', 'humidity', 'desiredTemp', 'measuredTemp']);
const fields = new Set(['title', 'label', 'text', 'device', ...bindings, 'set', 'option', 'desiredSet',
  'unit', 'content', 'pageid', 'linkType', 'posX', 'posY', 'width', 'height', 'sysid', 'hasPopup', 'complexFields', 'devices', 'readings', 'html', 'rows', 'tableReview']);
function validFields(value) {
  return object(value) && Object.entries(value).every(([key, entry]) => fields.has(key)
    && (key === 'tableReview' ? typeof entry === 'boolean'
      : key === 'rows' ? Array.isArray(entry) && entry.length <= 200 && entry.every(row => object(row) && text(row.device) && NAME.test(row.device) && text(row.reading) && NAME.test(row.reading))
      : key === 'html' ? typeof entry === 'string' && entry.length <= 50000 && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(entry)
      : ['devices', 'readings'].includes(key) ? Array.isArray(entry) && entry.length <= 200 && entry.every(value => text(value) && NAME.test(value))
      : key === 'complexFields' ? Array.isArray(entry) && entry.length <= 6
      && entry.every(part => ['device', ...bindings].includes(part))
      : key === 'hasPopup' ? typeof entry === 'boolean'
      : bindings.has(key) && object(entry)
        ? Object.keys(entry).every(part => ['device', 'reading'].includes(part) && text(entry[part]))
        : text(entry)));
}

export function validateFuipMigration(value, device = value?.device) {
  if (!object(value) || value.format !== 'FUIP' || value.version !== 1 || value.source !== 'loaded'
    || !text(device) || !NAME.test(device) || ['.', '..'].includes(device) || value.device !== device
    || (value.route !== undefined && (!text(value.route) || !/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}$/.test(value.route)))
    || !Array.isArray(value.pages) || value.pages.length > 50
    || new TextEncoder().encode(JSON.stringify(value)).length > 1048576) {
    throw new Error('Ungültige oder zu große FUIP-Konfiguration');
  }
  const ids = new Set();
  for (const page of value.pages) {
    if (!object(page) || !text(page.id) || !page.id || ids.has(page.id) || !text(page.title)
      || !Array.isArray(page.cells) || page.cells.length > 200) throw new Error('Ungültige FUIP-Seite');
    ids.add(page.id);
    let count = 0;
    for (const cell of page.cells) {
      if (!object(cell) || !validFields(cell.fields) || !Array.isArray(cell.views)
        || cell.views.length > 200) throw new Error('Ungültige FUIP-Kachel');
      for (const view of cell.views) {
        if (++count > 200 || !object(view) || typeof view.class !== 'string'
          || !/^FUIP::(?:View::)?[A-Za-z0-9_]{1,64}$/.test(view.class)
          || !validFields(view.fields)) throw new Error('Ungültige FUIP-View');
      }
    }
    if (page.viewCount !== count) throw new Error('Ungültige FUIP-Viewanzahl');
  }
  return value;
}

export function parseFuipMigration(value) {
  validateFuipMigration(value);
  const path = index => `page-${index + 1}.html`;
  const targets = new Map(value.pages.map((page, index) => [page.id, path(index)]));
  const number = (value, fallback, max = 100) => Number.isFinite(Number(value))
    && Number(value) >= 0 && Number(value) <= max ? Number(value) : fallback;
  return value.pages.map((page, index) => {
    const warnings = [{ code: 'FUIP_BEHAVIOR_REVIEW' }];
    const tiles = page.cells.map((cell, tile) => ({
      col: number(cell.fields.posX, 0) + 1, row: number(cell.fields.posY, tile) + 1,
      width: Math.max(1, number(cell.fields.width, 1)), height: Math.max(1, number(cell.fields.height, 1)),
      title: cell.fields.title || page.title,
      widgets: cell.views.map((view, widget) => {
        const f = view.fields, kind = view.class.split('::').at(-1);
        const binding = object(f.reading) ? f.reading
          : object(f.temperature) ? f.temperature : { device: f.device, reading: f.reading };
        let rawType = new Map([
          ['Reading', 'label'], ['LabelReading', 'label'], ['LabelTemperature', 'label'], ['Window', 'label'],
          ['LabelHumidity', 'label'], ['Title', 'label'], ['SimpleSwitch', 'switch'],
          ['Push', 'push'], ['MenuItem', 'link'], ['Clock', 'clock'], ['7SegmentClock', 'clock'],
          ['Thermostat', 'thermostat'], ['ThermostatFuip', 'thermostat'],
          ['Html', 'html'], ['ReadingsList', 'table'],
          ['Batteries', 'table'],
        ]).get(kind) || view.class;
        let read = { device: binding.device || f.device, reading: binding.reading, implicit: !binding.reading };
        const write = { device: f.device, command: f.set, on: f.option };
        const targetFields = { unit: f.unit };
        if (kind === 'Title') read = { implicit: true };
        if (kind === 'LabelHumidity') {
          read = { device: f.humidity?.device, reading: f.humidity?.reading, implicit: !f.humidity?.reading };
        }
        if (rawType === 'thermostat') {
          read = { device: f.desiredTemp?.device, reading: f.desiredTemp?.reading, implicit: !f.desiredTemp?.reading };
          targetFields.temp = f.measuredTemp?.reading;
          targetFields['desired-temp'] = f.desiredTemp?.reading;
          write.command = f.desiredSet;
          if (f.measuredTemp?.device !== f.desiredTemp?.device) rawType = view.class;
        }
        if (f.sysid || f.hasPopup || (f.content && f.content !== 'value')) {
          rawType = view.class;
          warnings.push({ tile, widget, code: 'FUIP_COMPLEX_VIEW' });
        }
        if (f.complexFields?.length && kind !== 'ReadingsList') {
          rawType = view.class;
          warnings.push({ tile, widget, code: 'FUIP_MULTI_BINDING' });
        }
        const rows = kind === 'Batteries' ? f.rows : kind === 'ReadingsList'
          ? (f.devices || (f.device ? [f.device] : [])).flatMap(device =>
            (f.readings || (typeof f.reading === 'string' ? [f.reading] : [])).map(reading => ({ device, reading })))
          : undefined;
        const displayName = [f.title, f.label, f.text].find(value =>
          typeof value === 'string' && value.trim() && !/[<>]/.test(value));
        return { rawType, sourceType: view.class, displayName, device: read.device, read, write, fields: targetFields,
          htmlSource: f.html, rows, tableReview: f.tableReview, requiresManual: !!(f.sysid || f.hasPopup),
          text: f.text || f.label || f.title || '', pageReference: targets.get(f.pageid) };
      }),
    }));
    return { sourceFile: `fuip/${value.device}/${path(index)}`, version: 'FUIP',
      pageName: page.title || page.id, widgetCount: page.viewCount,
      grid: { columns: Math.max(1, ...tiles.map(tile => tile.col + tile.width - 1)), rows: 0 },
      warnings, tiles };
  });
}
