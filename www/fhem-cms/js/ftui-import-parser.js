const MAX_BYTES = 1048576;
const NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const CORE_TYPES = new Set(['label', 'switch', 'push', 'slider', 'dimmer', 'thermostat', 'symbol', 'clock', 'link', 'pagetab', 'image']);
const FIELDS = ['get', 'set', 'get-on', 'get-off', 'set-on', 'set-off', 'min', 'max', 'step', 'unit',
  'icon', 'icons', 'states', 'colors', 'temp', 'desired-temp'];
const KNOWN_ATTRIBUTES = new Set(['data-type', 'data-device', 'data-url', ...FIELDS.map(field => `data-${field}`)]);

export function validFtuiPath(value) {
  return typeof value === 'string' && value.length <= 256
    && /^(?:[A-Za-z0-9_. -]+\/)*[A-Za-z0-9_. -]+\.html?$/i.test(value)
    && value.split('/').every(part => part !== '.' && part !== '..');
}

function staticText(element) {
  if (!element) return '';
  const copy = element.cloneNode(true);
  for (const active of copy.querySelectorAll('script, style, template, iframe, object, embed')) active.remove();
  return text(copy.textContent);
}

function text(value, limit = 256) {
  return String(value ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, limit);
}

function integer(value) {
  if (!/^[1-9]\d{0,3}$/.test(value ?? '')) return null;
  const number = Number(value);
  return number <= 1000 ? number : null;
}

function simpleName(value) {
  return NAME.test(value ?? '') && value !== '.' && value !== '..';
}

export function detectFtuiVersion(root) {
  const two = Boolean(root.querySelector('.gridster, [data-type]'));
  const three = Boolean(root.querySelector('ftui-grid, ftui-grid-tile')
    || [...root.querySelectorAll('*')].some(element => element.localName.startsWith('ftui-')));
  return two && three ? 'MIXED' : three ? 'FTUI3' : two ? 'FTUI2' : 'UNKNOWN';
}

export function parseFtui2Html(html, sourceFile = 'pasted-page.html') {
  if (typeof html !== 'string' || !html.trim()) throw new Error('FTUI-HTML fehlt');
  if (new TextEncoder().encode(html).length > MAX_BYTES) throw new Error('FTUI-HTML ist zu gross (maximal 1 MiB)');
  if (!validFtuiPath(sourceFile)) throw new Error('Ungueltiger FTUI-Dateiname');

  // Template contents remain inert: source scripts, images and custom elements are not activated.
  const template = document.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  let nodes = 0;
  const fragments = [root];
  while (fragments.length) {
    const fragment = fragments.pop();
    nodes += fragment.querySelectorAll('*').length;
    if (nodes > 5000) throw new Error('Zu viele HTML-Elemente (maximal 5000)');
    fragments.push(...[...fragment.querySelectorAll('template')].map(item => item.content));
  }
  const version = detectFtuiVersion(root);
  if (version !== 'FTUI2') throw new Error(version === 'FTUI3'
    ? 'FTUI 3 wird in dieser Parser-Stufe noch nicht unterstuetzt'
    : version === 'MIXED' ? 'Gemischte FTUI-Versionen bitte getrennt importieren'
      : 'Keine FTUI-2-Struktur erkannt');
  const elements = [...root.querySelectorAll('.gridster > ul > li')];
  if (!elements.length) throw new Error('Keine FTUI-2-Gridster-Kacheln gefunden');
  if (elements.length > 200) throw new Error('Zu viele FTUI-Kacheln (maximal 200)');
  const warnings = [];
  const warn = (code, tile = null, widget = null) => warnings.push({ code, tile, widget });
  if (root.querySelector('script, template, [data-type^="fuip_"]')) {
    warn('RUNTIME_CONTENT_NOT_ANALYZED');
  }
  if (root.querySelector('script, style, link, iframe, object, embed, img, video, audio, source')
    || [...root.querySelectorAll('*')].some(element =>
      [...element.attributes].some(attribute => /^on/i.test(attribute.name)))) {
    warn('ACTIVE_OR_EXTERNAL_CONTENT_NOT_IMPORTED');
  }
  const owned = new Set();
  const linkedPages = new Set();
  const types = new Map();
  let count = 0;
  const tiles = elements.map((tile, tileIndex) => {
    const geometry = Object.fromEntries(['col', 'row', 'sizex', 'sizey'].map(field =>
      [field, integer(tile.getAttribute(`data-${field}`))]));
    if (Object.values(geometry).some(value => value === null)) warn('INVALID_GEOMETRY', tileIndex);
    const widgetElements = [...tile.querySelectorAll('[data-type]')].filter(element =>
      element.closest('.gridster > ul > li') === tile);
    const widgets = widgetElements.map((element, widgetIndex) => {
      owned.add(element);
      if (++count > 200) throw new Error('Zu viele FTUI-Widgets (maximal 200 pro Seite)');
      const rawType = text(element.getAttribute('data-type'), 64);
      types.set(rawType, (types.get(rawType) || 0) + 1);
      if (!CORE_TYPES.has(rawType)) warn('UNSUPPORTED_WIDGET', tileIndex, widgetIndex);
      const deviceSource = element.closest('[data-device]')?.getAttribute('data-device');
      const device = simpleName(deviceSource) ? deviceSource : null;
      if (deviceSource && !device) warn('COMPLEX_DEVICE_BINDING', tileIndex, widgetIndex);
      let pageReference = null;
      if (rawType === 'link' || rawType === 'pagetab') {
        const target = element.getAttribute('data-url');
        if (validFtuiPath(target)) {
          linkedPages.add(target);
          pageReference = target;
        } else warn('UNRESOLVED_PAGE_REFERENCE', tileIndex, widgetIndex);
      }
      const fields = {};
      for (const field of FIELDS) {
        const value = element.getAttribute(`data-${field}`);
        if (value === null) continue;
        if (value.length > 4096 || /[\x00-\x1f\x7f]/.test(value)) {
          warn('INVALID_ATTRIBUTE_VALUE', tileIndex, widgetIndex);
          continue;
        }
        fields[field] = value;
      }
      const get = fields.get;
      let reading = null;
      let readingDevice = device;
      if (get !== undefined) {
        const parts = get.split(':');
        if (parts.length === 1 && simpleName(parts[0])) reading = parts[0];
        else if (parts.length === 2 && parts.every(simpleName)) [readingDevice, reading] = parts;
        else warn('COMPLEX_READING_BINDING', tileIndex, widgetIndex);
      } else if (device) warn('IMPLICIT_READING_REQUIRES_REVIEW', tileIndex, widgetIndex);
      if (get !== undefined && reading && !readingDevice) warn('MISSING_DEVICE', tileIndex, widgetIndex);
      if (['switch', 'push', 'slider', 'dimmer', 'thermostat'].includes(rawType)) {
        warn('WRITE_ACTION_REQUIRES_REVIEW', tileIndex, widgetIndex);
      }
      if ([...element.attributes].some(attribute => !KNOWN_ATTRIBUTES.has(attribute.name)
        && attribute.name.startsWith('data-'))) warn('UNMAPPED_ATTRIBUTES', tileIndex, widgetIndex);
      return {
        rawType, device, pageReference, htmlSource: captureFtuiHtml(element),
        displayName: text(element.getAttribute('title') || element.getAttribute('aria-label'), 128),
        parentWidget: widgetElements.indexOf(element.parentElement?.closest('[data-type]')),
        read: { device: readingDevice, reading, implicit: get === undefined },
        write: { command: fields.set ?? null, on: fields['set-on'] ?? null, off: fields['set-off'] ?? null },
        fields,
        text: ['label', 'link', 'pagetab', 'push'].includes(rawType) && get === undefined ? staticText(element) : '',
      };
    });
    return { col: geometry.col, row: geometry.row, width: geometry.sizex, height: geometry.sizey,
      title: staticText(tile.querySelector('header')), widgets };
  });
  if ([...root.querySelectorAll('[data-type]')].some(element => !owned.has(element))) {
    warn('WIDGETS_OUTSIDE_TILES');
  }
  return { sourceFile, version, pageName: text(root.querySelector('title')?.textContent)
      || sourceFile.replace(/\.html?$/i, ''),
    tiles, widgetCount: count, linkedPages: [...linkedPages],
    grid: {
      columns: tiles.every(tile => tile.col !== null && tile.width !== null)
        ? Math.max(...tiles.map(tile => tile.col + tile.width - 1)) : null,
      rows: tiles.every(tile => tile.row !== null && tile.height !== null)
        ? Math.max(...tiles.map(tile => tile.row + tile.height - 1)) : null,
    },
    types: Object.fromEntries(types), warnings };
}
import { captureFtuiHtml } from './ftui-html-mapping.js';
