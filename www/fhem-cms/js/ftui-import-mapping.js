import { schema5GridItems } from './fcui-schema5-layout.js';
import { uniqueWidgetId, widgetIds } from './widget-ids.js';
import { ASSET_IMAGE } from './asset-contract.js';
import { validFtuiPath, parseFtui2Html } from './ftui-import-parser.js';
import { translateFtuiHtml, FtuiHtmlMappingError } from './ftui-html-mapping.js';
import { checkSource, extractDevices } from './freehtml.js';
import { isValidSetCommand } from './set-command.js';

const NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const ICON = /^[A-Za-z0-9_.\/-]{1,128}$/;
const ACTIONS = new Set(['fhem-switch', 'fhem-button', 'fhem-slider', 'thermostat']);
export const FTUI_TARGETS = [
  ['auto', 'Automatische Zuordnung'], ['text', 'Text'], ['fhem-value', 'Wert'],
  ['fhem-switch', 'Schalter'], ['fhem-button', 'Taster'], ['fhem-slider', 'Regler'],
  ['thermostat', 'Thermostat'], ['fhem-icon', 'Statussymbol'], ['fhem-clock', 'Uhr'],
  ['fhem-chart', 'Diagramm'], ['skip', 'Nicht übernehmen'],
  ['fhem-table', 'Readingtabelle'], ['fhem-html', 'Freies HTML'],
  ['fhem-select', 'Auswahl'], ['fhem-link', 'Seitennavigation'],
];
const TYPES = new Map([
  ['label', 'fhem-value'], ['switch', 'fhem-switch'], ['push', 'fhem-button'],
  ['button', 'fhem-button'], ['slider', 'fhem-slider'], ['dimmer', 'fhem-slider'],
  ['knob', 'fhem-slider'], ['thermostat', 'thermostat'], ['symbol', 'fhem-icon'],
  ['icon', 'fhem-icon'], ['clock', 'fhem-clock'], ['chart', 'fhem-chart'],
  ['link', 'fhem-link'], ['pagetab', 'fhem-link'], ['image', 'text'],
  ['table', 'fhem-table'], ['html', 'fhem-html'], ['select', 'fhem-select'],
]);
const name = value => typeof value === 'string' && NAME.test(value) && !['.', '..'].includes(value);
const plain = (value, limit = 64) => String(value ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, limit);
export function ftuiDisplayName(source, tileTitle, fallback = 'Element') {
  const value = [source.displayName, source.text, tileTitle, source.read?.device, source.device]
    .find(item => typeof item === 'string' && item.trim() && !/[<>]/.test(item));
  return plain((value || fallback).replace(/&nbsp;|&#160;|&#x0*a0;/gi, ' ').replace(/\s+/g, ' '));
}
const escape = value => plain(value, 256).replace(/\{\{/g, '{ {')
  .replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

export function ftuiWidgetKey(file, tile, widget) {
  return `${file}::${tile}:${widget}`;
}

function list(value) {
  if (typeof value !== 'string') return null;
  try {
    const result = JSON.parse(value);
    return Array.isArray(result) && result.length > 0 && result.length <= 20
      && result.every(item => typeof item === 'string') ? result : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}

function mappedWidget(source, override, pageIds, file, tileTitle) {
  const codes = [];
  const choice = override.type || 'auto';
  if (!FTUI_TARGETS.some(([type]) => type === choice)) throw new Error('Ungültiger Import-Widgettyp');
  let type = choice === 'auto' ? TYPES.get(source.rawType) : choice;
  if (choice === 'skip') return { type: null, codes: ['SKIPPED_BY_USER'], status: 'skipped' };
  if (choice === 'auto' && source.rawType === 'label' && source.read.implicit && !source.device) type = 'text';
  const fields = source.fields || {};
  const device = override.device ?? (type === 'fhem-button' ? source.write.device : null)
    ?? source.read.device ?? source.device;
  const reading = override.reading ?? source.read.reading;
  const command = override.command ?? source.write.command;
  const title = plain(override.title || ftuiDisplayName(source, tileTitle, type || 'Element'));
  const base = { type, title };
  const fail = code => { codes.push(code); return { type, codes, status: type ? 'review' : 'unsupported' }; };
  if (!type) return fail('UNSUPPORTED_WIDGET');
  if (source.requiresManual && (!override.type || override.type === 'auto')) return fail('FUIP_COMPLEX_VIEW');
  if (type === 'fhem-html') {
    if (override.html === undefined && (!override.type || override.type === 'auto') && typeof source.htmlSource === 'string') {
      const template = document.createElement('template'); template.innerHTML = source.htmlSource;
      const root = template.content.firstElementChild;
      if (template.content.childElementCount === 1 && TYPES.has(root?.getAttribute('data-type'))
        && root.getAttribute('data-type') !== 'html'
        && template.content.querySelectorAll('[data-type]').length === 1
        && !template.content.querySelector('script,iframe,object,embed,form')
        && ![...template.content.querySelectorAll('*')].some(node => [...node.attributes].some(attr => /^on/i.test(attr.name)))
        && ![...template.content.childNodes].some(node => node.nodeType === 3 && node.textContent.trim())) {
        const parsed = parseFtui2Html('<div class="gridster"><ul><li data-col="1" data-row="1" data-sizex="4" data-sizey="3">'
          + `${root.outerHTML}</li></ul></div>`, file);
        const embedded = parsed.tiles[0]?.widgets[0];
        if (embedded && embedded.rawType !== 'html' && TYPES.has(embedded.rawType) && !parsed.warnings.length) {
          return mappedWidget(embedded, override, pageIds, file, tileTitle);
        }
      }
    }
    let translated;
    try {
      translated = override.html !== undefined
        ? { html: override.html, devices: extractDevices(override.html), warnings: [] }
        : translateFtuiHtml(source.htmlSource);
      const error = checkSource(translated.html);
      if (error || !translated.html.trim() || translated.devices.length > 20) return fail('HTML_REQUIRES_EDIT');
    } catch (error) {
      if (!(error instanceof FtuiHtmlMappingError)) throw error;
      return fail('HTML_REQUIRES_EDIT');
    }
    if (translated.warnings.length && override.approveHtml !== true) return fail('HTML_RUNTIME_REQUIRES_REVIEW');
    if (/\bset-(?:device|cmd)\s*=/.test(translated.html) && override.approveWrite !== true) return fail('WRITE_ACTION_REQUIRES_APPROVAL');
    return { widget: { ...base, html: translated.html, devices: translated.devices }, codes: translated.warnings, status: 'mapped' };
  }
  if (type === 'fhem-table') {
    const rows = override.rows ?? source.rows;
    if (source.tableReview && override.approveTable !== true) return fail('TABLE_SOURCE_REQUIRES_REVIEW');
    const seen = new Set();
    if (!Array.isArray(rows) || !rows.length || rows.length > 40
      || rows.some(row => !row || !name(row.device) || !name(row.reading)
        || (seen.has(`${row.device}:${row.reading}`) || !seen.add(`${row.device}:${row.reading}`))
        || (row.label !== undefined && (typeof row.label !== 'string' || !row.label.length || row.label.length > 32 || /[\x00-\x1f\x7f]/.test(row.label)))
        || Object.keys(row).some(key => !['device', 'reading', 'label', 'unit'].includes(key))
        || (row.unit !== undefined && (typeof row.unit !== 'string' || !row.unit.length || row.unit.length > 16 || /[\x00-\x1f\x7f]/.test(row.unit))))) return fail('TABLE_REQUIRES_MAPPING');
    return { widget: { ...base, rows: structuredClone(rows) }, codes, status: 'mapped' };
  }
  if (source.rawType === 'image' && choice === 'auto') {
    if (!ASSET_IMAGE.test(override.asset || '')) return fail('MEDIA_REQUIRES_ASSIGNMENT');
    return { widget: { ...base, html: `<p><img src="${override.asset}"></p>` }, codes, status: 'mapped' };
  }
  if (type === 'text') {
    if (source.read.transforms?.length) {
      if (!name(device) || !name(reading)) return fail('MISSING_READING');
      const filters = source.read.transforms.map(transform => {
        if (!['round', 'fix'].includes(transform.name) || !/^[0-6]$/.test(String(transform.argument))) return null;
        return `round(${transform.argument})`;
      });
      if (filters.some(filter => filter === null)) return fail('UNSUPPORTED_TRANSFORMATION');
      const unit = override.unit ?? fields.unit ?? '';
      if (typeof unit !== 'string' || unit.length > 16 || /[\x00-\x1f\x7f]/.test(unit)) return fail('INVALID_UNIT');
      return { widget: { ...base, html: `<p>{{${device}:${reading}|${filters.join('|')}}}${unit ? ` ${escape(unit)}` : ''}</p>` },
        codes: ['TRANSFORMATION_AS_TEXT'], status: 'mapped' };
    }
    return { widget: { ...base, html: `<p>${escape(override.text ?? source.text)}</p>` }, codes, status: 'mapped' };
  }
  if (type === 'fhem-clock') {
    return { widget: { ...base, style: 'digital', showSeconds: false, showDate: true, showWeekday: true },
      codes: ['CLOCK_STYLE_REQUIRES_REVIEW'], status: 'mapped' };
  }
  if (type === 'fhem-link') {
    const reference = source.pageReference;
    const directory = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '';
    const target = override.pagePath !== undefined ? pageIds.get(override.pagePath) : reference && pageIds.get(`${directory}${reference}`);
    if (!target) return fail('MISSING_LINK_TARGET');
    return { widget: { ...base, links: [{ id: 'destination', kind: 'internal', page: target, text: title || 'Seite',
      target: 'self', showText: true, textPosition: 'above', grid: { col: 1, row: 1, w: 4, h: 3 } }] },
    codes, status: 'mapped' };
  }
  if (!name(device)) return fail('MISSING_DEVICE');
  if (source.read.transforms?.length) {
    if (type !== 'fhem-value') return fail('UNSUPPORTED_TRANSFORMATION');
    return mappedWidget(source, { ...override, type: 'text' }, pageIds, file, tileTitle);
  }
  if (type !== 'fhem-button' && type !== 'thermostat' && !name(reading)) return fail('MISSING_READING');
  if (ACTIONS.has(type) || type === 'fhem-select') {
    if (override.approveWrite !== true) return fail('WRITE_ACTION_REQUIRES_APPROVAL');
    if (source.write.device && source.write.device !== device && override.device === undefined) {
      return fail('SEPARATE_WRITE_DEVICE');
    }
  }
  const widget = { ...base, device };
  if (type === 'fhem-value') {
    widget.reading = reading;
    const unit = override.unit ?? fields.unit;
    if (unit !== undefined && unit !== '') {
      if (typeof unit !== 'string' || unit.length > 16 || /[\x00-\x1f\x7f]/.test(unit)) return fail('INVALID_UNIT');
      widget.unit = unit;
    }
  } else if (type === 'fhem-switch') {
    const on = override.on ?? source.write.on;
    const off = override.off ?? source.write.off;
    if (!isValidSetCommand(on) || !isValidSetCommand(off) || on === off) return fail('INVALID_SWITCH_ACTIONS');
    if (command && override.on === undefined && override.off === undefined) return fail('PARAMETERIZED_SWITCH_COMMAND');
    if ((fields['get-on'] && fields['get-on'] !== on) || (fields['get-off'] && fields['get-off'] !== off)) {
      return fail('STATE_COMMAND_MISMATCH');
    }
    Object.assign(widget, { reading, on, off });
  } else if (type === 'fhem-button' || type === 'fhem-slider' || type === 'fhem-select') {
    if (!(type === 'fhem-button' ? isValidSetCommand(command) : name(command))
      || (source.write.on && override.command === undefined)) return fail('INVALID_WRITE_COMMAND');
    widget.command = command;
    if (type === 'fhem-select') Object.assign(widget, { reading, mode: 'dropdown' });
    if (type === 'fhem-slider') {
      widget.reading = reading;
      codes.push('SLIDER_RANGE_FROM_FHEM');
    }
  } else if (type === 'thermostat') {
    const actual = override.actual ?? fields.temp;
    const target = override.target ?? fields['desired-temp'] ?? reading;
    if (!name(actual) || !name(target)) return fail('MISSING_THERMOSTAT_READINGS');
    if (command !== target) return fail('THERMOSTAT_COMMAND_MISMATCH');
    widget.readings = { actual, target };
  } else if (type === 'fhem-icon') {
    const states = override.states !== undefined ? list(override.states)
      : list(fields.states) || list(fields['get-on']);
    const icons = list(override.icons ?? fields.icons);
    const colors = list(override.colors ?? fields.colors);
    if (!states || !icons || !colors || states.length !== icons.length || states.length !== colors.length
      || new Set(states).size !== states.length || states.some(value => !value || value.length > 64 || /[\x00-\x1f\x7f]/.test(value))
      || icons.some(icon => !ICON.test(icon) || icon.includes('..'))
      || colors.some(color => !/^#[0-9a-fA-F]{6}$/.test(color))) return fail('STATUS_MAPPING_REQUIRES_REVIEW');
    widget.reading = reading;
    widget.states = states.map((value, index) => ({ value, icon: icons[index], color: colors[index] }));
  } else if (type === 'fhem-chart') {
    if (choice === 'auto') return fail('CHART_SOURCE_REQUIRES_REVIEW');
    widget.reading = reading;
    widget.source = 'auto';
    widget.range = '24h';
    codes.push('CHART_SOURCE_REQUIRES_REVIEW');
  }
  return { widget, codes, status: 'mapped' };
}

function overlaps(left, right) {
  return left.col < right.col + right.w && right.col < left.col + left.w
    && left.row < right.row + right.h && right.row < left.row + left.h;
}

export function buildFtuiImport(config, documents, overrides = {}, { requireComplete = false } = {}) {
  schema5GridItems(config, config?.pages?.[0]?.id);
  if (!Array.isArray(documents) || !documents.length || documents.length + config.pages.length > 50) {
    throw new Error('Import benötigt HTML-Seiten; maximal 50 CMS-Seiten insgesamt');
  }
  const candidate = structuredClone(config);
  const usedPages = new Set(candidate.pages.map(page => page.id));
  const usedWidgets = widgetIds(candidate);
  const pageIds = new Map();
  for (const document of documents) {
    if (!validFtuiPath(document.sourceFile) || pageIds.has(document.sourceFile)) throw new Error('Ungültiger oder doppelter FTUI-Seitenpfad');
    const base = `ftui-${document.sourceFile.replace(/\.html?$/i, '').replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 50)}`;
    pageIds.set(document.sourceFile, uniqueWidgetId(base, usedPages));
  }
  const rows = [], warnings = [];
  const columns = Number(candidate.settings.gridColumns);
  for (const document of documents) {
    const page = { id: pageIds.get(document.sourceFile), title: plain(document.pageName, 128) || 'FTUI', widgets: [] };
    const occupied = [candidate.navigation.grid];
    const sourceColumns = document.grid.columns || columns;
    warnings.push({ file: document.sourceFile, code: 'LAYOUT_APPROXIMATION' },
      ...document.warnings.map(warning => ({ file: document.sourceFile, ...warning })));
    for (const [tileIndex, tile] of document.tiles.entries()) {
      for (const [widgetIndex, source] of tile.widgets.entries()) {
        const key = ftuiWidgetKey(document.sourceFile, tileIndex, widgetIndex);
        const override = overrides[key] || {};
        const unsafeAttributes = document.warnings.some(warning => warning.tile === tileIndex
          && warning.widget === widgetIndex && ['UNMAPPED_ATTRIBUTES', 'INVALID_ATTRIBUTE_VALUE'].includes(warning.code));
        const needsHtml = !TYPES.has(source.rawType) || (source.rawType === 'label' && source.read.implicit && !source.device);
        const effectiveSource = requireComplete && needsHtml && (!override.type || override.type === 'auto')
          ? { ...source, rawType: 'html', htmlSource: source.htmlSource
            || (source.rawType === 'label' && source.text ? `<p>${escape(source.text)}</p>` : undefined) } : source;
        let result = mappedWidget(effectiveSource, override, pageIds, document.sourceFile, tile.title);
        if (requireComplete && result.widget?.type === 'text') {
          result.widget = { ...result.widget, type: 'fhem-html', devices: extractDevices(result.widget.html) };
        }
        if (unsafeAttributes && result.widget && (!override.type || override.type === 'auto')) {
          result = { type: result.widget.type, status: 'review', codes: ['SOURCE_ATTRIBUTES_REQUIRE_REVIEW'] };
        }
        rows.push({ key, file: document.sourceFile, tile: tileIndex, widget: widgetIndex,
          sourceType: source.sourceType || source.rawType, targetType: result.widget?.type || result.type || null,
          status: result.status, codes: result.codes, resolved: !!result.widget || result.status === 'skipped' });
        if (result.status === 'skipped') continue;
        if (requireComplete && !result.widget) continue;
        const widget = result.widget || { type: 'text', title: plain(tile.title || source.rawType),
          html: '<p>FTUI-Element: Zuordnung im Importbericht prüfen und anschließend bearbeiten.</p>' };
        widget.id = uniqueWidgetId(`ftui-widget-${tileIndex + 1}-${widgetIndex + 1}`, usedWidgets);
        rows[rows.length - 1].widgetId = widget.id;
        const w = Math.max(1, Math.min(columns, Math.round((tile.width || 4) / sourceColumns * columns)));
        const col = Math.min(columns - w + 1, Math.max(1, Math.floor(((tile.col || 1) - 1) / sourceColumns * columns) + 1));
        const h = Math.max(3, Math.round(columns / 12 * 3));
        const grid = { col, w, h, row: candidate.navigation.grid.row + candidate.navigation.grid.h
          + ((tile.row || 1) - 1) * h + widgetIndex * h };
        let collisions;
        while ((collisions = occupied.filter(other => overlaps(grid, other))).length) {
          grid.row = Math.max(...collisions.map(other => other.row + other.h));
        }
        if (grid.row + grid.h > 1001) throw new Error('Import überschreitet die Rasterhöhe (1000 Zeilen)');
        widget.grid = grid;
        occupied.push(grid);
        page.widgets.push(widget);
        if (page.widgets.length > 200) throw new Error('Maximal 200 importierte Widgets pro Seite');
      }
    }
    candidate.pages.push(page);
  }
  schema5GridItems(candidate, candidate.pages[0].id);
  if (new TextEncoder().encode(JSON.stringify(candidate)).length > 1048576) throw new Error('CMS-Entwurf ist zu groß (maximal 1 MiB)');
  return { candidate, rows, warnings, pages: [...pageIds.values()], unresolved: rows.filter(row => !row.resolved).length,
    counts: Object.fromEntries(['mapped', 'review', 'unsupported', 'skipped']
      .map(status => [status, rows.filter(row => row.status === status).length])) };
}
