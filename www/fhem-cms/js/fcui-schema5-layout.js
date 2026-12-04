import { validateLinkItems } from './link-widget.js';
import { validatePinPage, validatePinPosition } from './pin-layout.js';
import { validatePinReadings } from './pin-readings.js';
import { freeformStartRect, isFreeform, resizeFreeformPage, syncSharedFreeformSize, validateFreeformCanvas, validateFreeformWidget } from './fcui-freeform-layout.js';
import { navigationStyle } from './fcui-schema5-appearance.js';
import { conditionCost, validateVisibility } from './condition.js';
import { markupConditionCost } from './condition-markup.js';
import { createWidgetTree } from './widget-tree.js';

const NAVIGATION = '__nav';
const ID = /^[A-Za-z0-9_-]{1,64}$/;
export const SCHEMA5_GRID_COLUMNS = [12, 24, 48, 96, 192];

function integer(value, min, max) {
  if ((typeof value !== 'number' && typeof value !== 'string')
    || !/^[0-9]{1,6}$/.test(String(value))) return null;
  const parsed = Number(value);
  return parsed >= min && parsed <= max ? parsed : null;
}

function geometry(grid, columns) {
  if (!grid || typeof grid !== 'object' || Array.isArray(grid)
    || Object.keys(grid).sort().join(',') !== 'col,h,row,w') {
    throw new Error('Ungültiges Schema-5-Raster');
  }
  const col = integer(grid.col, 1, columns);
  const row = integer(grid.row, 1, 1000);
  const w = integer(grid.w, 1, columns);
  const h = integer(grid.h, 1, 1000);
  if (col === null || row === null || w === null || h === null || col + w > columns + 1 || row + h > 1001) {
    throw new Error('Schema-5-Raster liegt außerhalb der Grenzen');
  }
  return { col, row, w, h };
}

function overlaps(a, b) {
  return a.col < b.col + b.w && b.col < a.col + a.w
    && a.row < b.row + b.h && b.row < a.row + a.h;
}

function validateLayout(config, includeNavigation = true) {
  if (!config || integer(config.schemaVersion, 5, 7) === null
    || config.settings?.layoutMode !== 'grid'
    || !SCHEMA5_GRID_COLUMNS.includes(integer(config.settings?.gridColumns, 12, 192))
    || !Array.isArray(config.pages) || config.pages.length < 1 || config.pages.length > 50) {
    throw new Error('Gültiges Schema 5 mit 12, 24, 48, 96 oder 192 Rasterspalten erwartet');
  }
  const columns = Number(config.settings.gridColumns);
  navigationStyle(config.navigation);
  if (config.settings.titleAlign !== undefined && !['left', 'center', 'right'].includes(config.settings.titleAlign)) {
    throw new Error('Ungültige Titelausrichtung');
  }
  const nav = geometry(config.navigation?.grid, columns);
  const {pageCanvas, pageNavigationRect} = config.settings;
  if (Object.hasOwn(config.settings, 'pageCanvas')) validateFreeformCanvas(pageCanvas);
  if (Object.hasOwn(config.settings, 'pageNavigationRect')) {
    if (!pageCanvas) throw new Error('Ungültige gemeinsame Navigation');
    validateFreeformWidget({id: 'Navigation', rect: pageNavigationRect}, pageCanvas);
    if (Object.hasOwn(pageNavigationRect, 'z')) throw new Error('Ungültige gemeinsame Navigation');
  }
  const sharedSize = config.settings.sharedFreeformSize;
  const start = config.pages[0];
  if (Object.hasOwn(config.settings, 'sharedFreeformSize')
    && (Number(config.schemaVersion) < 6 || typeof sharedSize !== 'boolean'
      || (sharedSize && !isFreeform(start)))) throw new Error('Ungültige gemeinsame Freeform-Größe');
  const pages = new Set();
  for (const page of config.pages) {
    if (!page || typeof page.id !== 'string' || !ID.test(page.id) || pages.has(page.id)
      || !Array.isArray(page.widgets) || page.widgets.length > 200) {
      throw new Error('Ungültige oder doppelte Seite');
    }
    pages.add(page.id);
    if (Object.hasOwn(page, 'overrideBackground') && typeof page.overrideBackground !== 'boolean') {
      throw new Error('Ungültige Hintergrundvererbung');
    }
    validatePinPage(page, config.schemaVersion);
    if (Object.hasOwn(page, 'kiosk') && typeof page.kiosk !== 'boolean') {
      throw new Error('Ungültiger Kioskmodus der Seite');
    }
    if (page.layoutMode !== undefined && (Number(config.schemaVersion) < 6
      || !['grid', 'freeform'].includes(page.layoutMode))) throw new Error('Ungültiger Seiten-Layoutmodus');
    const freeform = isFreeform(page);
    if (freeform) {
      validateFreeformCanvas(page.canvas);
      if (sharedSize && (page.canvas.width !== start.canvas.width || page.canvas.height !== start.canvas.height)) {
        throw new Error('Freeform-Größe muss der Startseite entsprechen');
      }
      if (page.navigationRect !== undefined) {
        validateFreeformWidget({id: 'Navigation', rect: page.navigationRect}, page.canvas);
        if (Object.hasOwn(page.navigationRect, 'z')) throw new Error('Die Navigation hat keine einstellbare Ebene.');
      }
    } else if (page.canvas !== undefined || page.navigationRect !== undefined) {
      throw new Error('Canvas und Navigationsgeometrie sind nur auf Freeform-Seiten erlaubt');
    }
    const ids = new Set();
    const tree = Number(config.schemaVersion) === 7 ? createWidgetTree(page.widgets) : null;
    const budget = {rules:0, regex:0};
    const grids = includeNavigation ? [nav] : [];
    for (const widget of page.widgets) {
      if (!widget || typeof widget.id !== 'string' || !ID.test(widget.id)
        || widget.id === NAVIGATION || ids.has(widget.id)) {
        throw new Error(`Ungültige oder doppelte Widget-ID auf Seite ${page.id}`);
      }
      ids.add(widget.id);
      if ((widget.type === 'fhem-container'
          || ['placement','responsive'].some(key => Object.hasOwn(widget, key)))
        && Number(config.schemaVersion) !== 7) {
        throw new Error('Widget-Verbunddaten werden erst in Schema 7 unterstützt');
      }
      if (Object.hasOwn(widget, 'visibility')) {
        validateVisibility(widget.visibility);
        const cost = conditionCost(widget.visibility.condition);
        budget.rules += cost.rules;
        budget.regex += cost.regex;
      }
      if (['text', 'fhem-html'].includes(widget.type) && typeof widget.html === 'string') {
        const cost = markupConditionCost(widget.html);
        budget.rules += cost.rules;
        budget.regex += cost.regex;
      }
      if (budget.rules > 200 || budget.regex > 4096) {
        throw new Error('Zu viele Bedingungsregeln oder zu aufwendige reguläre Ausdrücke auf einer Seite');
      }
      if (Object.hasOwn(widget, 'position')) {
        if (!freeform) throw new Error('Pin-Positionen sind nur auf Freeform-Seiten erlaubt');
        validatePinPosition(widget.position);
      }
      validatePinReadings(widget);
      if (Object.hasOwn(widget, 'forceCard')
        && (!freeform || typeof widget.forceCard !== 'boolean')) {
        throw new Error('forceCard ist nur als Boolean auf Freeform-Seiten erlaubt');
      }
      if (widget.type === 'fhem-link') validateLinkItems(widget.links, config.pages);
      if (freeform) {
        validateFreeformWidget(widget, page.canvas);
        if (widget.grid !== undefined) geometry(widget.grid, columns);
        continue;
      }
      if (widget.rect !== undefined || widget.hideOnMobile !== undefined || Object.hasOwn(widget, 'groupId')) throw new Error('Freeform-Daten auf einer Rasterseite');
      const current = geometry(widget.grid, columns);
      if (tree?.nodes.get(widget.id).widget.placement?.parent !== undefined) continue;
      if (grids.some((other) => overlaps(current, other))) {
        throw new Error(`Rasterüberschneidung auf Seite ${page.id}`);
      }
      grids.push(current);
    }
  }
}

function moveBelowCollisions(grid, placed, columns) {
  let collisions = placed.filter((other) => overlaps(grid, other));
  while (collisions.length) {
    grid.row = Math.max(...collisions.map((other) => other.row + other.h));
    collisions = placed.filter((other) => overlaps(grid, other));
  }
  return geometry(grid, columns);
}

export function schema5GridItems(config, pageId) {
  validateLayout(config);
  const columns = Number(config.settings.gridColumns);
  const page = config.pages.find((entry) => entry.id === pageId);
  if (!page) throw new Error('Unbekannte Seite');
  return [{ id: NAVIGATION, grid: geometry(config.navigation.grid, columns) },
    ...(isFreeform(page) ? [] : page.widgets
      .filter(widget => widget.placement?.parent === undefined)
      .map((widget) => ({ id: widget.id, grid: geometry(widget.grid, columns) })))]
    .map(({ id, grid }) => ({ id, x: grid.col - 1, y: grid.row - 1, w: grid.w, h: grid.h }));
}

export function reflowSchema5Widget(config, pageId, widgetId) {
  const result = structuredClone(config);
  const columns = Number(result.settings.gridColumns);
  const page = result.pages.find(entry => entry.id === pageId);
  const anchor = page?.widgets.find(widget => widget.id === widgetId);
  if (!anchor || anchor.type !== 'fhem-link') throw new Error('LinkWidget für Platzvorschau erforderlich');
  const fixed = geometry(anchor.grid, columns);
  const navigation = geometry(result.navigation.grid, columns);
  if (overlaps(fixed, navigation)) {
    throw new Error('Das LinkWidget würde die Navigation verdecken. Bitte das LinkWidget auf der Seite verschieben.');
  }
  const placed = [navigation, fixed];
  const ordered = page.widgets.filter(widget => widget.id !== widgetId)
    .sort((a, b) => Number(a.grid.row) - Number(b.grid.row) || Number(a.grid.col) - Number(b.grid.col));
  for (const widget of ordered) {
    const current = geometry(widget.grid, columns);
    const position = moveBelowCollisions({ ...current }, placed, columns);
    if (position.row !== current.row) widget.grid = { ...widget.grid, row: position.row };
    placed.push(position);
  }
  validateLayout(result);
  return result;
}

export function changePageLayout(config, pageId, mode, canvas, measurements) {
    const page = config.pages.find(entry => entry.id === pageId);
    const columns = Number(config.settings.gridColumns);
    if (mode === 'freeform') {
      const start = config.pages[0];
      if (page !== start && config.settings.sharedFreeformSize === true) {
        canvas = {...canvas, width: start.canvas.width, height: start.canvas.height};
      }
      validateFreeformCanvas(canvas);
      if (!isFreeform(page)) {
        page.widgets.forEach((widget, index) => {
          widget.rect = freeformStartRect(widget, index, canvas, columns, measurements?.get(widget.id));
        });
      } else {
        resizeFreeformPage(page, canvas.width, canvas.height);
      }
      if (Number(config.schemaVersion) < 6) config.schemaVersion = 6;
      page.layoutMode = mode;
      page.canvas = canvas;
    } else if (isFreeform(page)) {
      const placed = [geometry(config.navigation.grid, columns)];
      const pending = [];
      for (const widget of page.widgets) {
        if (widget.grid && !placed.some(grid => overlaps(widget.grid, grid))) placed.push(widget.grid);
        else pending.push(widget);
        delete widget.rect;
        delete widget.hideOnMobile;
        delete widget.position;
        delete widget.groupId;
      }
      for (const widget of pending) {
        const { w, h } = widget.grid || { w: Math.max(1, columns / 3), h: 3 };
        widget.grid = moveBelowCollisions({col: 1, row: 1, w: Number(w), h: Number(h)}, placed, columns);
        placed.push(widget.grid);
      }
      delete page.layoutMode;
      delete page.canvas;
      delete page.navigationRect;
      delete page.renderAsPins;
      delete page.backgroundDim;
      for (const widget of page.widgets) delete widget.forceCard;
    }
    syncSharedFreeformSize(config);
    validateLayout(config);
    return config;
}

export function applySchema5GridItems(config, pageId, items) {
  const expected = schema5GridItems(config, pageId);
  if (!Array.isArray(items) || items.length !== expected.length) {
    throw new Error('Raster enthält fehlende oder zusätzliche Elemente');
  }
  const expectedIds = new Set(expected.map((item) => item.id));
  const positions = new Map();
  for (const item of items) {
    const x = item?.x === undefined ? 0 : item.x;
    const y = item?.y === undefined ? 0 : item.y;
    const w = item?.w === undefined ? 1 : item.w;
    const h = item?.h === undefined ? 1 : item.h;
    if (!item || typeof item.id !== 'string' || !expectedIds.has(item.id) || positions.has(item.id)
      || !Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(w) || !Number.isInteger(h)) {
      throw new Error('Ungültige oder doppelte Rasterposition');
    }
    positions.set(item.id, geometry({ col: x + 1, row: y + 1, w, h }, Number(config.settings.gridColumns)));
  }
  const result = structuredClone(config);
  result.navigation.grid = positions.get(NAVIGATION);
  const page = result.pages.find((entry) => entry.id === pageId);
  if (!isFreeform(page)) for (const widget of page.widgets) {
    if (widget.placement?.parent === undefined) widget.grid = positions.get(widget.id);
  }
  if (['col', 'row', 'w', 'h'].some((key) => result.navigation.grid[key] !== Number(config.navigation.grid[key]))) {
    // Only navigation collisions may trigger reflow; unrelated widget overlaps remain invalid.
    validateLayout(result, false);
    for (const entry of result.pages) {
      if (isFreeform(entry)) continue;
      const placed = [result.navigation.grid];
      const ordered = entry.widgets.filter(widget => widget.placement?.parent === undefined)
        .sort((a, b) => a.grid.row - b.grid.row || a.grid.col - b.grid.col);
      for (const widget of ordered) {
        widget.grid = moveBelowCollisions(widget.grid, placed, Number(result.settings.gridColumns));
        placed.push(widget.grid);
      }
    }
  }
  validateLayout(result);
  return result;
}

export function arrangeSchema5Widgets(config, pageId) {
  const items = schema5GridItems(config, pageId);
  const columns = Number(config.settings.gridColumns);
  const [navigation, ...widgets] = items;
  const placed = [{ col: navigation.x + 1, row: navigation.y + 1, w: navigation.w, h: navigation.h }];
  const positions = new Map();
  const pending = widgets.sort((a, b) => a.y - b.y || a.x - b.x);
  const ordered = [];
  while (pending.length) {
    const first = pending.shift();
    const band = [first];
    let top = first.y;
    let bottom = first.y + first.h;
    for (let i = 0; i < pending.length;) {
      const widget = pending[i];
      const overlap = Math.min(bottom, widget.y + widget.h) - Math.max(top, widget.y);
      if (overlap >= Math.min(bottom - top, widget.h) / 2) {
        band.push(...pending.splice(i, 1));
        top = Math.max(top, widget.y);
        bottom = Math.min(bottom, widget.y + widget.h);
      } else {
        i += 1;
      }
    }
    ordered.push(...band.sort((a, b) => a.x - b.x || a.y - b.y));
  }
  let cursor = { col: 1, row: 1 };
  for (const widget of ordered) {
    let position;
    // A first free rectangle starts at the cursor row or at an obstacle's bottom edge.
    // Wrapped rows start below all earlier widgets, so tall tiles cannot mix reading rows.
    const nextRow = Math.max(cursor.row + 1, ...[...positions.values()].map((grid) => grid.row + grid.h));
    const rows = [...new Set([cursor.row, nextRow, ...placed.map((grid) => grid.row + grid.h)])]
      .filter((row) => row === cursor.row || row >= nextRow)
      .filter((row) => row >= cursor.row && row + widget.h <= 1001).sort((a, b) => a - b);
    for (const row of rows) {
      let col = row === cursor.row ? cursor.col : 1;
      while (col + widget.w <= columns + 1) {
        const grid = { col, row, w: widget.w, h: widget.h };
        const collisions = placed.filter((other) => overlaps(grid, other));
        if (!collisions.length) {
          position = grid;
          break;
        }
        col = Math.max(...collisions.map((other) => other.col + other.w));
      }
      if (position) break;
    }
    if (!position) throw new Error('Widgets passen in dieser Reihenfolge nicht in die 1000 Rasterzeilen');
    positions.set(widget.id, position);
    placed.push(position);
    cursor = position;
  }
  return applySchema5GridItems(config, pageId, items.map((item) => {
    const grid = positions.get(item.id);
    return grid ? { ...item, x: grid.col - 1, y: grid.row - 1 } : item;
  }));
}

export function resizeSchema5Grid(config, columns) {
  validateLayout(config);
  if (!SCHEMA5_GRID_COLUMNS.includes(columns)) throw new Error('Ungültige Rastergröße');
  const result = structuredClone(config);
  const ratio = columns / Number(config.settings.gridColumns);
  if (ratio === 1) return result;
  const resize = (source) => {
    const grid = geometry(source, Number(config.settings.gridColumns));
    const w = Math.max(1, Math.round(grid.w * ratio));
    return geometry({
      col: Math.min(columns - w, Math.round((grid.col - 1) * ratio)) + 1,
      row: Math.round((grid.row - 1) * ratio) + 1,
      w,
      h: Math.max(1, Math.round(grid.h * ratio)),
    }, columns);
  };
  result.settings.gridColumns = columns;
  result.navigation.grid = resize(config.navigation.grid);
  for (const page of result.pages) {
    if (isFreeform(page)) {
      for (const widget of page.widgets) if (widget.grid) widget.grid = resize(widget.grid);
      continue;
    }
    const placed = [result.navigation.grid];
    // Keep visual order when rounding creates collisions, without reordering stored widgets.
    const ordered = [...page.widgets].sort((a, b) => Number(a.grid.row) - Number(b.grid.row)
      || Number(a.grid.col) - Number(b.grid.col));
    for (const widget of ordered) {
      widget.grid = moveBelowCollisions(resize(widget.grid), placed, columns);
      placed.push(widget.grid);
    }
  }
  validateLayout(result);
  return result;
}

export function createSchema5Grid(GridStack, element, config, pageId, renderContent, editable = false) {
  const items = schema5GridItems(config, pageId);
  const columns = Number(config.settings.gridColumns);
  if (!element || element.children.length || element.gridstack || typeof renderContent !== 'function') {
    throw new Error('Leeres Rasterelement und Inhaltsfunktion erforderlich');
  }
  const grid = GridStack.init({ column: columns, maxRow: 1000, minRow: editable ? 8 * columns / 12 : 0, mode: 'float', staticGrid: true,
    margin: 0,
    draggable: { handle: '.cms-grid-widget-drag' }, resizable: { handles: 'n,ne,e,se,s,sw,w,nw' } }, element);
  if (!grid) throw new Error(`${columns}-Spalten-Raster konnte nicht angelegt werden`);
  try {
    if (grid.getColumn() !== columns) throw new Error(`${columns}-Spalten-Raster konnte nicht angelegt werden`);
    const contents = new Map();
    for (const item of items) {
      const wrapper = document.createElement('div');
      wrapper.className = 'grid-stack-item';
      const content = document.createElement('div');
      content.className = 'grid-stack-item-content';
      wrapper.append(content);
      element.append(wrapper);
      grid.makeWidget(wrapper, item);
      contents.set(item.id, { content, wrapper });
    }
    const actual = grid.save(false);
    if (!Array.isArray(actual) || actual.length !== items.length) {
      throw new Error('Gridstack hat Rasterelemente verloren oder ergänzt');
    }
    const actualById = new Map(actual.map((item) => [item.id, item]));
    if (actualById.size !== items.length) throw new Error('Gridstack hat doppelte Rasterelemente erzeugt');
    for (const expected of items) {
      const item = actualById.get(expected.id);
      if (!item || ['x', 'y', 'w', 'h'].some((key) => (item[key] ?? (key === 'w' || key === 'h' ? 1 : 0)) !== expected[key])) {
        throw new Error('Gridstack hat eine gespeicherte Position verändert');
      }
    }
    for (const item of items) {
      const { content, wrapper } = contents.get(item.id);
      content.append(renderContent(item.id, wrapper));
    }
    return grid;
  } catch (error) {
    grid.destroy(false);
    element.replaceChildren();
    throw error;
  }
}
