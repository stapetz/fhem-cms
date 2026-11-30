const MAX_BYTES = 1048576;
const MAX_NODES = 5000;
const MAX_WIDGETS = 200;
const NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const TYPES = new Set(['label', 'button', 'switch', 'slider', 'knob', 'thermostat', 'icon', 'clock', 'link']);
const INPUT_BINDINGS = ['[value]', '[text]'];
const READ_ALIASES = ['get-value', 'get-text'];
const WRITE_ALIASES = ['set-value'];
const BIDIRECTIONAL_ALIASES = ['getset-value'];
const FIELDS = ['min', 'max', 'step', 'unit', 'icon'];
const SAFE_SOURCE_PATH = /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+){0,256}\.html?$/i;
const NUMERIC = /^-?(?:0|[1-9]\d{0,5})(?:\.\d{1,6})?$/;
const WRITE_EXPR = /^([A-Za-z0-9_.-]{1,128}):([A-Za-z_][A-Za-z0-9_-]{0,63})(?:\(\s*(['"])(on|off)\3\s*\))?$/i;

function cleanText(value, limit = 256) {
  return String(value ?? '')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\b(?:https?:\/\/|ftp:\/\/|\/\/)[^\s"'<>]+/gi, '')
    .trim()
    .slice(0, limit);
}

function simpleName(value) {
  return NAME.test(value ?? '') && value !== '.' && value !== '..';
}

function safeSourcePath(value) {
  return typeof value === 'string'
    && value.length <= 4096
    && SAFE_SOURCE_PATH.test(value)
    && value.split('/').every(segment => segment !== '.' && segment !== '..');
}

function positiveInteger(value) {
  if (!/^[1-9]\d{0,2}$/.test(value ?? '')) return null;
  const parsed = Number(value);
  return parsed <= 1000 ? parsed : null;
}

function countNodes(root) {
  const stack = [...root.childNodes];
  let count = 0;
  while (stack.length) {
    const node = stack.pop();
    if (++count > MAX_NODES) throw new Error('Zu viele HTML-Knoten (maximal 5000)');
    if (node.childNodes?.length) stack.push(...node.childNodes);
    if (node.nodeType === Node.ELEMENT_NODE && node.localName === 'template') {
      stack.push(...node.content.childNodes);
    }
  }
}

function parseTransforms(parts) {
  const transforms = [];
  for (const rawPart of parts) {
    const part = rawPart.trim();
    let match = /^(multiply|divide|add|subtract)\(\s*(-?(?:0|[1-9]\d{0,5})(?:\.\d{1,6})?)\s*\)$/.exec(part);
    if (match) {
      const value = Number(match[2]);
      if (!Number.isFinite(value) || Math.abs(value) > 1000000
        || (match[1] === 'divide' && value === 0)) return null;
      transforms.push({ name: match[1], argument: value });
      continue;
    }
    match = /^round(?:\(\s*(\d{1,2})\s*\))?$/.exec(part);
    if (match) {
      const digits = match[1] === undefined ? 0 : Number(match[1]);
      if (digits > 6) return null;
      transforms.push({ name: 'round', argument: digits });
      continue;
    }
    match = /^fix\(\s*(\d{1,2})\s*\)$/.exec(part);
    if (match) {
      const digits = Number(match[1]);
      if (digits > 6) return null;
      transforms.push({ name: 'fix', argument: digits });
      continue;
    }
    return null;
  }
  return transforms;
}

function parseReadBinding(expression, inheritedDevice) {
  const parts = expression.split('|');
  const address = parts.shift().trim();
  const transforms = parseTransforms(parts);
  if (transforms === null) return null;
  const addressParts = address.split(':');
  if (addressParts.length === 2 && /^(?:local|ha)$/i.test(addressParts[0])) return null;
  let device = inheritedDevice;
  let reading;
  if (addressParts.length === 1 && simpleName(addressParts[0])) {
    reading = addressParts[0];
  } else if (addressParts.length === 2 && addressParts.every(simpleName)) {
    [device, reading] = addressParts;
  } else {
    return null;
  }
  return { device, reading, transforms };
}

function parseWriteBinding(expression, allowArgument = false) {
  const match = WRITE_EXPR.exec(expression.trim());
  if (!match || (!allowArgument && match[4] !== undefined)
    || !simpleName(match[1]) || /^(?:local|ha)$/i.test(match[1])) return null;
  return {
    device: match[1],
    command: match[2],
    argument: match[4]?.toLowerCase() ?? null,
  };
}

function elementType(element) {
  return element.localName.startsWith('ftui-') ? element.localName.slice(5) : null;
}

function isFtuiElement(element) {
  return element.localName.startsWith('ftui-')
    && element.localName !== 'ftui-grid'
    && element.localName !== 'ftui-grid-tile';
}

function parentWidgetIndex(element, widgetElements) {
  let parent = element.parentElement;
  while (parent) {
    const index = widgetElements.indexOf(parent);
    if (index !== -1) return index;
    parent = parent.parentElement;
  }
  return -1;
}

function staticText(element) {
  const parts = [];
  const collect = node => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        parts.push(child.nodeValue);
      } else if (child.nodeType === Node.ELEMENT_NODE
        && !['script', 'style', 'template'].includes(child.localName)
        && !isFtuiElement(child)) {
        collect(child);
      }
    }
  };
  collect(element);
  return cleanText(parts.join(' '));
}

function validatedField(element, field, warn) {
  const value = element.getAttribute(field);
  if (value === null) return undefined;
  if (value.length > 256 || /[\x00-\x1f\x7f]/.test(value)) {
    warn('INVALID_ATTRIBUTE_VALUE');
    return undefined;
  }
  if (['min', 'max', 'step'].includes(field)) {
    if (!NUMERIC.test(value) || !Number.isFinite(Number(value))) {
      warn('INVALID_ATTRIBUTE_VALUE');
      return undefined;
    }
    return value;
  }
  if (field === 'icon' && !/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
    warn('INVALID_ATTRIBUTE_VALUE');
    return undefined;
  }
  if (field === 'unit' && /(?:https?:|ftp:|\/\/)/i.test(value)) {
    warn('INVALID_ATTRIBUTE_VALUE');
    return undefined;
  }
  return value;
}

export function parseFtui3Html(html, sourceFile = 'pasted-page.html') {
  if (typeof html !== 'string' || !html.trim()) throw new Error('FTUI-HTML fehlt');
  if (new TextEncoder().encode(html).length > MAX_BYTES) {
    throw new Error('FTUI-HTML ist zu gross (maximal 1 MiB)');
  }
  if (!safeSourcePath(sourceFile)) throw new Error('Ungueltiger FTUI-Dateiname');

  const template = document.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  countNodes(root);

  const hasFtui3 = Boolean(root.querySelector('ftui-grid, ftui-grid-tile')
    || [...root.querySelectorAll('*')].some(element => element.localName.startsWith('ftui-')));
  const hasFtui2 = Boolean(root.querySelector('.gridster, [data-type]'));
  if (hasFtui2 && hasFtui3) {
    throw new Error('Gemischte FTUI-Versionen bitte getrennt importieren');
  }
  if (!hasFtui3) throw new Error('Keine FTUI-3-Struktur erkannt');

  const warnings = [];
  const warn = (code, tile = null, widget = null) => warnings.push({ code, tile, widget });
  if (root.querySelector('script, template')) warn('RUNTIME_CONTENT_NOT_ANALYZED');
  if (root.querySelector('script, style, link, iframe, object, embed, img, video, audio, source')
    || [...root.querySelectorAll('*')].some(element =>
      [...element.attributes].some(attribute => /^on/i.test(attribute.name))
      || element.hasAttribute('class') || element.hasAttribute('style'))) {
    warn('ACTIVE_OR_EXTERNAL_CONTENT_NOT_IMPORTED');
  }

  const tileElements = [...root.querySelectorAll('ftui-grid-tile')];
  if (!tileElements.length) throw new Error('Keine FTUI-3-Grid-Tiles gefunden');
  if (tileElements.length > MAX_WIDGETS) throw new Error('Zu viele FTUI-Kacheln (maximal 200)');

  const owned = new Set();
  const types = Object.create(null);
  const linkedPages = new Set();
  const gridElements = [...root.querySelectorAll('ftui-grid')];
  for (const gridElement of gridElements) {
    if ([...gridElement.attributes].some(attribute =>
      !['class', 'style'].includes(attribute.name))) {
      warn('UNMAPPED_ATTRIBUTES');
    }
  }
  let widgetCount = 0;
  const tiles = tileElements.map((tile, tileIndex) => {
    if ([...tile.attributes].some(attribute =>
      !['col', 'row', 'width', 'height', 'title', 'class', 'style'].includes(attribute.name))) {
      warn('UNMAPPED_ATTRIBUTES', tileIndex);
    }
    const geometry = Object.fromEntries(['col', 'row', 'width', 'height'].map(field =>
      [field, positiveInteger(tile.getAttribute(field))]));
    if (Object.values(geometry).some(value => value === null)) warn('INVALID_GEOMETRY', tileIndex);

    const widgetElements = [...tile.querySelectorAll('*')].filter(element =>
      isFtuiElement(element) && element.closest('ftui-grid-tile') === tile);
    const widgets = widgetElements.map((element, widgetIndex) => {
      owned.add(element);
      if (++widgetCount > MAX_WIDGETS) {
        throw new Error('Zu viele FTUI-Widgets (maximal 200 pro Seite)');
      }

      const rawType = cleanText(elementType(element), 64);
      types[rawType] = (types[rawType] || 0) + 1;
      if (!TYPES.has(rawType)) warn('UNSUPPORTED_WIDGET', tileIndex, widgetIndex);

      const deviceSource = element.getAttribute('device');
      const device = deviceSource === null ? null : simpleName(deviceSource) ? deviceSource : null;
      if (deviceSource !== null && !device) warn('COMPLEX_DEVICE_BINDING', tileIndex, widgetIndex);

      const bindingAttributes = [...INPUT_BINDINGS, ...READ_ALIASES]
        .filter(name => element.hasAttribute(name));
      const outputAttributes = ['(value)', ...WRITE_ALIASES]
        .filter(name => element.hasAttribute(name));
      const twoWayAttributes = ['[(value)]', ...BIDIRECTIONAL_ALIASES]
        .filter(name => element.hasAttribute(name));
      const clickExpression = element.getAttribute('(click)');
      const hasClickBinding = clickExpression !== null;
      let readBinding = null;
      let readWasSpecified = false;
      if (bindingAttributes.length > 1 || twoWayAttributes.length > 0) {
        warn('COMPLEX_READING_BINDING', tileIndex, widgetIndex);
        readWasSpecified = bindingAttributes.length > 0 || twoWayAttributes.length > 0;
      } else if (bindingAttributes.length === 1) {
        const bindingName = bindingAttributes[0];
        const expression = element.getAttribute(bindingName);
        readWasSpecified = true;
        if (expression.length > 4096 || /[\x00-\x1f\x7f]/.test(expression)) {
          warn('INVALID_ATTRIBUTE_VALUE', tileIndex, widgetIndex);
        } else {
          readBinding = parseReadBinding(expression, device);
          if (!readBinding) warn('COMPLEX_READING_BINDING', tileIndex, widgetIndex);
        }
      }

      let write = { device: null, command: null, on: null, off: null };
      const writeBindings = [...outputAttributes, ...(hasClickBinding ? ['(click)'] : [])];
      if (writeBindings.length > 1) {
        warn('COMPLEX_WRITE_BINDING', tileIndex, widgetIndex);
      } else if (twoWayAttributes.length > 0) {
        warn('WRITE_ACTION_REQUIRES_REVIEW', tileIndex, widgetIndex);
      } else if (writeBindings.length === 1) {
        const expression = element.getAttribute(writeBindings[0]);
        const parsedWrite = expression.length <= 4096
          && !/[\x00-\x1f\x7f]/.test(expression)
          ? parseWriteBinding(expression, writeBindings[0] === '(click)') : null;
        if (!parsedWrite) {
          warn('WRITE_ACTION_REQUIRES_REVIEW', tileIndex, widgetIndex);
        } else if (writeBindings[0] === '(click)') {
          write.device = parsedWrite.device;
          write.command = parsedWrite.command;
          if (parsedWrite.argument === 'on') write.on = parsedWrite.argument;
          if (parsedWrite.argument === 'off') write.off = parsedWrite.argument;
        } else {
          write.device = parsedWrite.device;
          write.command = parsedWrite.command;
        }
      }

      let pageReference = null;
      if (rawType === 'link') {
        const href = element.getAttribute('href');
        if (safeSourcePath(href)) {
          pageReference = href;
          linkedPages.add(href);
        } else {
          warn('UNRESOLVED_PAGE_REFERENCE', tileIndex, widgetIndex);
        }
      }

      const fields = {};
      for (const field of FIELDS) {
        const value = validatedField(element, field, code => warn(code, tileIndex, widgetIndex));
        if (value !== undefined) fields[field] = value;
      }
      const recognized = new Set([
        'class', 'style', 'device', 'title', 'aria-label', ...FIELDS,
        ...INPUT_BINDINGS, ...READ_ALIASES, ...WRITE_ALIASES, ...BIDIRECTIONAL_ALIASES,
        '(value)', '(click)', '[(value)]',
      ]);
      if (rawType === 'link') recognized.add('href');
      if ([...element.attributes].some(attribute => !recognized.has(attribute.name))) {
        warn('UNMAPPED_ATTRIBUTES', tileIndex, widgetIndex);
      }

      if (readWasSpecified && !readBinding) {
        readBinding = { device, reading: null, transforms: [] };
      }
      if (readWasSpecified && readBinding?.reading && !readBinding.device) {
        warn('MISSING_DEVICE', tileIndex, widgetIndex);
      }
      return {
        rawType,
        displayName: cleanText(element.getAttribute('title') || element.getAttribute('aria-label')),
        htmlSource: captureFtuiHtml(element),
        device,
        pageReference,
        parentWidget: parentWidgetIndex(element, widgetElements),
        read: {
          device: readBinding?.device ?? device,
          reading: readBinding?.reading ?? null,
          implicit: !readWasSpecified,
          transforms: readBinding?.transforms ?? [],
        },
        write,
        fields,
        text: rawType === 'label' && !readWasSpecified ? staticText(element) : '',
      };
    });

    const title = tile.querySelector(':scope > header')?.textContent ?? tile.getAttribute('title');
    return {
      col: geometry.col,
      row: geometry.row,
      width: geometry.width,
      height: geometry.height,
      title: cleanText(title),
      widgets,
    };
  });

  if ([...root.querySelectorAll('*')].some(element => isFtuiElement(element) && !owned.has(element))) {
    warn('WIDGETS_OUTSIDE_TILES');
  }
  const grid = {
    columns: tiles.every(tile => tile.col !== null && tile.width !== null)
      ? Math.max(...tiles.map(tile => tile.col + tile.width - 1)) : null,
    rows: tiles.every(tile => tile.row !== null && tile.height !== null)
      ? Math.max(...tiles.map(tile => tile.row + tile.height - 1)) : null,
  };
  const title = cleanText(root.querySelector('title')?.textContent)
    || sourceFile.split('/').at(-1).replace(/\.html?$/i, '');
  return {
    sourceFile,
    version: 'FTUI3',
    pageName: title,
    tiles,
    widgetCount,
    linkedPages: [...linkedPages],
    grid,
    types,
    warnings,
  };
}
import { captureFtuiHtml } from './ftui-html-mapping.js';
