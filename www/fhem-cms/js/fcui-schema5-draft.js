import { applySchema5GridItems, reflowSchema5Widget, schema5GridItems } from './fcui-schema5-layout.js';
import { fitLinkWidget } from './link-widget.js';
import { normalizeWidgetIds, uniqueWidgetId, uniqueWidgetCopyId, widgetIds } from './widget-ids.js';
import { duplicateWidgetSubtree, extractWidgetSubtree, removeWidgetSubtree } from './widget-tree-operations.js';
import { assertWidgetCreationAllowed } from './deprecated-widgets.js';
import { createWidgetTree, widgetSlots } from './widget-tree.js';
import { fitFreeformRect, freeformStartRect, isFreeform, syncSharedFreeformSize, freeformSelection, translateFreeformWidgets } from './fcui-freeform-layout.js';
import { centerNewPin } from './pin-layout.js';

export class WidgetLayoutError extends Error {}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

function sameConfig(left, right) {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

function validateConfig(config) {
  schema5GridItems(config, config?.pages?.[0]?.id);
}

function validateState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)
    || typeof state.token !== 'string' || !/^[0-9a-f]{64}$/.test(state.token)
    || !Object.prototype.hasOwnProperty.call(state, 'draft')
    || (Object.hasOwn(state, 'wizardRollback') && typeof state.wizardRollback !== 'boolean')) {
    throw new Error('Ungültiger Schema-5-Zustand');
  }
  validateConfig(state.live);
  if (state.draft !== null) validateConfig(state.draft);
}

function requireToken(state, token) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) {
    throw new Error('Zustandskennung erforderlich');
  }
  if (state.token !== token) throw new Error('Zustand ist veraltet; bitte erneut laden');
}

function freeGridPosition(widget, occupied, columns) {
  const { col, row, w, h } = widget.grid || {};
  if (![col, row, w, h, columns].every(Number.isInteger)
    || col < 1 || row < 1 || w < 1 || h < 1 || w > columns || col + w > columns + 1) {
    throw new Error('Ungültige Rastergröße für die Widget-Kopie');
  }
  const maxColumn = columns - w + 1;
  const nearby = [
    ...Array.from({ length: Math.max(0, maxColumn - (col + w) + 1) },
      (_, index) => col + w + index),
    ...Array.from({ length: Math.max(0, Math.min(col - 1, maxColumn)) },
      (_, index) => index + 1),
  ];
  for (let targetRow = row; targetRow + h <= 1001; targetRow += 1) {
    const targetColumns = targetRow === row
      ? nearby : [...nearby, col, ...Array.from({ length: maxColumn }, (_, index) => index + 1)
        .filter((targetCol) => targetCol !== col && !nearby.includes(targetCol))];
    for (const targetCol of targetColumns) {
      const proposed = { col: targetCol, row: targetRow, w, h };
      const overlaps = occupied.some((other) => proposed.col < other.col + other.w
        && other.col < proposed.col + proposed.w
        && proposed.row < other.row + other.h
        && other.row < proposed.row + proposed.h);
      if (!overlaps) return proposed;
    }
  }
  throw new Error('Auf der Seite ist kein freier Platz für die Widget-Kopie');
}

export class Schema5DraftController {
  #transport;
  #state = null;
  #busy = false;
  #invalidationListeners = new Set();

  constructor(transport) {
    if (!transport || ['read', 'save', 'publish', 'discard'].some((name) =>
      typeof transport[name] !== 'function')) {
      throw new Error('Versionierte Entwurfsdienste erforderlich');
    }
    this.#transport = transport;
  }

  snapshot() {
    if (!this.#state) throw new Error('Zustand ist nicht geladen; bitte erneut laden');
    return structuredClone(this.#state);
  }

  onInvalidated(listener) {
    if (typeof listener !== 'function') throw new Error('Statusbeobachter erforderlich');
    this.#invalidationListeners.add(listener);
    return () => this.#invalidationListeners.delete(listener);
  }

  #invalidate() {
    this.#state = null;
    for (const listener of this.#invalidationListeners) listener();
  }

  async #run(operation) {
    if (this.#busy) throw new Error('Eine Entwurfsaktion läuft bereits');
    this.#busy = true;
    try {
      return await operation();
    } finally {
      this.#busy = false;
    }
  }

  async #read() {
    const state = await this.#transport.read();
    validateState(state);
    if (this.#transport.widgetTreeSupported !== true
      && [state.live, state.draft].some(config => config?.schemaVersion === 7)) {
      throw new Error('FHEM unterstützt keine Widget-Verbund-Konfigurationen');
    }
    return structuredClone(state);
  }

  reload() {
    return this.#run(async () => {
      this.#invalidate();
      this.#state = await this.#read();
      return this.snapshot();
    });
  }

  saveDraft(config, expectedToken) {
    validateConfig(config);
    if (config.schemaVersion === 7 && this.#transport.widgetTreeSupported !== true) {
      throw new Error('FHEM unterstützt keine Widget-Verbund-Konfigurationen');
    }
    const candidate = normalizeWidgetIds(config);
    return this.#change('save', candidate, expectedToken);
  }

  saveWizardDraft(config, expectedToken) {
    validateConfig(config);
    const candidate = normalizeWidgetIds(config);
    if (typeof this.#transport.wizardSave !== 'function') {
      return this.saveDraft(candidate, expectedToken);
    }
    return this.#change('wizard-save', candidate, expectedToken);
  }

  undoWizard(expectedToken) {
    return this.#run(async () => {
      const before = this.snapshot();
      requireToken(before, expectedToken);
      if (before.wizardRollback !== true || typeof this.#transport.wizardUndo !== 'function') {
        throw new Error('Es gibt keine rueckgaengig zu machende Wizard-Erstellung');
      }
      this.#invalidate();
      await this.#transport.wizardUndo(before.token);
      const after = await this.#read();
      if (!sameConfig(after.live, before.live) || after.token === before.token
        || after.wizardRollback === true) {
        throw new Error('Wizard-Erstellung konnte nicht sicher zurückgenommen werden; bitte erneut laden');
      }
      this.#state = after;
      return this.snapshot();
    });
  }

  saveLayout(pageId, items, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    const candidate = applySchema5GridItems(state.draft || state.live, pageId, items);
    return this.saveDraft(candidate, expectedToken);
  }

  saveNavigation(navigation, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    if (!navigation || typeof navigation !== 'object' || Array.isArray(navigation)) {
      throw new Error('Ungültige Navigation');
    }
    const candidate = state.draft || state.live;
    candidate.navigation = structuredClone(navigation);
    return this.saveDraft(candidate, expectedToken);
  }

  #prepareWidget(pageId, widget, expectedToken, action, reflow) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    let candidate = state.draft || state.live;
    const page = candidate.pages.find((entry) => entry.id === pageId);
    if (!page) throw new Error('Unbekannte Seite');
    if (!widget || typeof widget !== 'object' || Array.isArray(widget)
      || typeof widget.id !== 'string') throw new Error('Ungültiges Widget');
    if (action !== 'create' && action !== 'update') throw new Error('Widget-Aktion erforderlich');
    if (action === 'create') assertWidgetCreationAllowed(widget);
    const index = page.widgets.findIndex((entry) => entry.id === widget.id);
    if (action === 'create' && index >= 0) throw new Error('Widget-ID ist bereits vorhanden');
    if (action === 'update' && index < 0) throw new Error('Unbekanntes Widget');
    const before = [{ id: '__nav', type: 'navigation', title: 'Navigation', grid: candidate.navigation.grid },
      ...page.widgets.map(({ id, type, title, grid }) => ({ id, type, title: title || '', grid }))];
    let copy = structuredClone(widget);
    if (copy.type === 'fhem-container' || copy.placement !== undefined || copy.responsive !== undefined) {
      if (this.#transport.widgetTreeSupported !== true) {
        throw new Error('FHEM unterstützt keine Widget-Verbund-Konfigurationen');
      }
      candidate.schemaVersion = 7;
    }
    if (action === 'create' && widgetIds(candidate).has(copy.id)) {
      copy.id = uniqueWidgetId(copy.id, widgetIds(candidate));
    }
    if (isFreeform(page)) {
      const original = page.widgets[index];
      copy.rect = action === 'update' ? original.rect : copy.rect
        ?? freeformStartRect(copy, page.widgets.length, page.canvas, Number(candidate.settings.gridColumns));
      if (action === 'update' && original.hideOnMobile !== undefined) copy.hideOnMobile = original.hideOnMobile;
      if (action === 'update' && original.groupId !== undefined) copy.groupId = original.groupId;
      if (action === 'create') delete copy.groupId;
      if (action === 'update' && original.position !== undefined) copy.position = structuredClone(original.position);
      if (action === 'create' && page.renderAsPins === true && copy.position === undefined) {
        centerNewPin(copy, page.canvas);
      }
    }
    if (widget.type === 'fhem-link' && !isFreeform(page)) {
      try {
        copy = fitLinkWidget(copy, Number(candidate.settings.gridColumns), candidate.pages,
          action === 'update' ? page.widgets[index] : null);
      } catch (error) {
        throw new WidgetLayoutError(error.message, { cause: error });
      }
    }
    if (action === 'create') page.widgets.push(copy);
    else page.widgets[index] = copy;
    if (copy.type === 'fhem-link' && !isFreeform(page)) {
      try {
        if (reflow) candidate = reflowSchema5Widget(candidate, pageId, copy.id);
        validateConfig(candidate);
      } catch (error) {
        throw new WidgetLayoutError(reflow
          ? `Für diese Anordnung lässt sich kein Platz schaffen. Es wurde nichts gespeichert. ${error.message}`
          : `Das LinkWidget benötigt mehr Platz. Bitte zuerst die Platzvorschau öffnen. Es wurde nichts gespeichert. (${error.message})`,
        { cause: error });
      }
    }
    const after = [{ id: '__nav', type: 'navigation', title: 'Navigation', grid: candidate.navigation.grid },
      ...candidate.pages.find(entry => entry.id === pageId).widgets
        .map(({ id, type, title, grid }) => ({ id, type, title: title || '', grid }))];
    const moved = after.filter(entry => entry.id !== copy.id && before.some(original =>
      original.id === entry.id && !sameConfig(original.grid, entry.grid))).map(entry => entry.id);
    return { candidate, preview: { pageId, token: expectedToken, columns: Number(candidate.settings.gridColumns),
      widget: copy, before, after, moved } };
  }

  previewWidget(pageId, widget, expectedToken, action) {
    if (widget?.type !== 'fhem-link') throw new Error('Platzvorschau ist nur für LinkWidgets verfügbar');
    return this.#prepareWidget(pageId, widget, expectedToken, action, true).preview;
  }

  saveWidget(pageId, widget, expectedToken, action, approvedLayout = null) {
    if (approvedLayout && widget?.type !== 'fhem-link') throw new Error('Ungültige Layoutbestätigung');
    const { candidate, preview } = this.#prepareWidget(pageId, widget, expectedToken, action, Boolean(approvedLayout));
    if (approvedLayout && !sameConfig(preview, approvedLayout)) {
      throw new WidgetLayoutError('Die Platzvorschau passt nicht mehr zu den Änderungen. Bitte erneut prüfen und bestätigen.');
    }
    return this.saveDraft(candidate, expectedToken);
  }

  deleteWidget(pageId, widgetId, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    const candidate = state.draft || state.live;
    const page = candidate.pages.find((entry) => entry.id === pageId);
    if (!page) throw new Error('Unbekannte Seite');
    page.widgets = removeWidgetSubtree(page.widgets, widgetId);
    return this.saveDraft(candidate, expectedToken);
  }

  duplicateWidget(pageId, widgetId, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    const config = state.draft || state.live;
    const page = config.pages.find((entry) => entry.id === pageId);
    if (!page) throw new Error('Unbekannte Seite');
    if (page.widgets.length >= 200) throw new Error('Die Seite enthält bereits 200 Widgets');
    const source = page.widgets.find((entry) => entry.id === widgetId);
    if (!source) throw new Error('Unbekanntes Widget');
    if (config.schemaVersion === 7 && (source.placement?.parent || widgetSlots(source.type).length)) {
      const tree = createWidgetTree(page.widgets);
      let placement = {};
      if (source.placement?.parent) {
        const siblings = tree.children(source.placement.parent, source.placement.slot);
        const index = siblings.findIndex(node => node.widget.id === widgetId) + 1;
        placement = {...structuredClone(source.placement), order:index};
        if (placement.position) {
          placement.position.x = Math.min(2000, placement.position.x + 15);
          placement.position.y = Math.min(2000, placement.position.y + 15);
        }
        for (const [order, node] of siblings.entries()) {
          page.widgets.find(widget => widget.id === node.widget.id).placement.order = order < index ? order : order + 1;
        }
      }
      const result = duplicateWidgetSubtree(page.widgets, widgetId, placement, widgetIds(config));
      page.widgets = result.widgets;
      const copy = page.widgets.find(widget => widget.id === result.rootId);
      if (!source.placement?.parent) {
        if (isFreeform(page)) {
          copy.rect = fitFreeformRect({...copy.rect, x:copy.rect.x + 15, y:copy.rect.y + 15}, page.canvas);
          if (copy.position) copy.position = {
            centerX:Math.min(100, Math.round((copy.position.centerX + 2) * 100) / 100),
            centerY:Math.min(100, Math.round((copy.position.centerY + 2) * 100) / 100),
          };
        } else {
          const roots = page.widgets.filter(widget => widget.id !== copy.id && !widget.placement?.parent);
          copy.grid = freeGridPosition(copy, [config.navigation.grid, ...roots.map(widget => widget.grid)],
            Number(config.settings.gridColumns));
        }
      }
      return this.saveDraft(config, expectedToken);
    }
    return this.insertWidget(pageId, source, expectedToken, widgetId);
  }

  insertWidget(pageId, widget, expectedToken, afterWidgetId = null) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    const candidate = structuredClone(state.draft || state.live);
    const page = candidate.pages.find((entry) => entry.id === pageId);
    if (!page) throw new Error('Unbekannte Seite');
    if (page.widgets.length >= 200) throw new Error('Die Seite enthält bereits 200 Widgets');
    if (!widget || typeof widget !== 'object' || Array.isArray(widget)
      || typeof widget.id !== 'string' || (!widget.grid && !widget.rect)) throw new Error('Ungültige Widget-Vorlage');
    assertWidgetCreationAllowed(widget);
    const ids = widgetIds(candidate);
    let copy = structuredClone(widget);
    copy.id = uniqueWidgetCopyId(copy.id, ids);
    delete copy.groupId;
    const columns = Number(candidate.settings.gridColumns);
    if (copy.type === 'fhem-link' && !isFreeform(page)) {
      copy = fitLinkWidget(copy, columns, candidate.pages, null);
    }
    if (isFreeform(page)) {
      if (copy.rect) copy.rect = fitFreeformRect({...copy.rect, x: copy.rect.x + 15, y: copy.rect.y + 15}, page.canvas);
      if (copy.position) copy.position = {
        centerX: Math.min(100, Math.round((copy.position.centerX + 2) * 100) / 100),
        centerY: Math.min(100, Math.round((copy.position.centerY + 2) * 100) / 100),
      };
      delete copy.grid;
    } else {
      copy.grid = freeGridPosition(copy, [candidate.navigation.grid, ...page.widgets.map((entry) => entry.grid)], columns);
    }
    const prepared = this.#prepareWidget(pageId, copy, expectedToken, 'create', false);
    if (afterWidgetId !== null) {
      const preparedPage = prepared.candidate.pages.find((entry) => entry.id === pageId);
      const copyIndex = preparedPage.widgets.findIndex((entry) => entry.id === copy.id);
      const sourceIndex = preparedPage.widgets.findIndex((entry) => entry.id === afterWidgetId);
      if (sourceIndex < 0) throw new Error('Unbekanntes Widget für die Kopie');
      const [inserted] = preparedPage.widgets.splice(copyIndex, 1);
      preparedPage.widgets.splice(sourceIndex + 1, 0, inserted);
    }
    return this.saveDraft(prepared.candidate, expectedToken);
  }

  addPage(id, title, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('Ungültige Seiten-ID');
    this.#validateTitle(title);
    const candidate = state.draft || state.live;
    if (candidate.pages.some((page) => page.id === id)) throw new Error('Seiten-ID ist bereits vorhanden');
    candidate.pages.push({ id, title, widgets: [] });
    return this.saveDraft(candidate, expectedToken);
  }

  renamePage(pageId, title, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    this.#validateTitle(title);
    const candidate = state.draft || state.live;
    const page = candidate.pages.find((entry) => entry.id === pageId);
    if (!page) throw new Error('Unbekannte Seite');
    page.title = title;
    return this.saveDraft(candidate, expectedToken);
  }

  reorderPages(ids, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    const candidate = state.draft || state.live;
    if (!Array.isArray(ids) || ids.length !== candidate.pages.length) throw new Error('Unvollständige Seitenreihenfolge');
    const pages = new Map(candidate.pages.map((page) => [page.id, page]));
    if (new Set(ids).size !== ids.length || ids.some((id) => !pages.has(id))) {
      throw new Error('Ungültige Seitenreihenfolge');
    }
    candidate.pages = ids.map((id) => pages.get(id));
    syncSharedFreeformSize(candidate);
    return this.saveDraft(candidate, expectedToken);
  }

  deleteEmptyPage(pageId, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    const candidate = state.draft || state.live;
    const index = candidate.pages.findIndex((page) => page.id === pageId);
    if (index < 0) throw new Error('Unbekannte Seite');
    if (candidate.pages.length === 1) throw new Error('Die letzte Seite darf nicht gelöscht werden');
    if (candidate.pages[index].widgets.length) throw new Error('Seite enthält Widgets');
    candidate.pages.splice(index, 1);
    syncSharedFreeformSize(candidate);
    if (candidate.navigation.items) {
      candidate.navigation.items = candidate.navigation.items.filter((item) => item.page !== pageId);
      if (!candidate.navigation.items.length) delete candidate.navigation.items;
    }
    return this.saveDraft(candidate, expectedToken);
  }

  moveWidget(sourceId, targetId, widgetId, grid, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    const candidate = state.draft || state.live;
    const source = candidate.pages.find((page) => page.id === sourceId);
    const target = candidate.pages.find((page) => page.id === targetId);
    if (!source || !target) throw new Error('Unbekannte Seite');
    if (sourceId === targetId) throw new Error('Zielseite muss verschieden sein');
    const index = source.widgets.findIndex((widget) => widget.id === widgetId);
    if (index < 0) throw new Error('Unbekanntes Widget');
    if (candidate.schemaVersion === 7
      && (source.widgets[index].placement?.parent || widgetSlots(source.widgets[index].type).length)) {
      if (source.renderAsPins === true || target.renderAsPins === true
        || isFreeform(source) !== isFreeform(target)) {
        throw new Error('Widget-Verbünde können nur zwischen gleichartigen Seiten ohne Grundriss verschoben werden');
      }
      if (isFreeform(source) && (source.canvas.width !== target.canvas.width || source.canvas.height !== target.canvas.height)) {
        throw new Error('Freeform-Seiten benötigen dieselben Canvas-Abmessungen');
      }
      const transferred = extractWidgetSubtree(source.widgets, widgetId);
      const transferredIds = new Set(transferred.map(widget => widget.id));
      const originalTree = source.widgets.filter(widget => transferredIds.has(widget.id));
      if (originalTree.some(widget => widget.groupId)) {
        throw new Error('Bitte zuerst die Widget-Gruppen im Container aufheben');
      }
      if (target.widgets.length + transferred.length > 200) throw new Error('Die Zielseite enthält danach mehr als 200 Widgets');
      const used = new Set(candidate.pages.flatMap(page => page === source
        ? page.widgets.filter(widget => !transferredIds.has(widget.id)).map(widget => widget.id)
        : page.widgets.map(widget => widget.id)));
      if (transferred.some(widget => used.has(widget.id))) throw new Error('Widget-ID auf einer anderen Seite bereits vorhanden');
      const allIds = candidate.pages.flatMap(page => page.widgets.map(widget => widget.id));
      if (new Set(allIds).size !== allIds.length) {
        throw new Error('Doppelte Widget-IDs auf verschiedenen Seiten müssen vor dem Transfer behoben werden');
      }
      source.widgets = removeWidgetSubtree(source.widgets, widgetId);
      const root = transferred.find(widget => widget.id === widgetId);
      if (!isFreeform(target)) root.grid = structuredClone(grid);
      target.widgets.push(...transferred);
      return this.saveDraft(candidate, expectedToken);
    }
    if (source.widgets[index].groupId) return this.moveWidgets(sourceId, targetId, [widgetId], expectedToken);
    const widget = source.widgets.splice(index, 1)[0];
    if (widgetIds(candidate).has(widget.id)) widget.id = uniqueWidgetId(widget.id, widgetIds(candidate));
    if (isFreeform(target)) {
      widget.rect = widget.rect ? fitFreeformRect(widget.rect, target.canvas)
        : freeformStartRect(widget, target.widgets.length, target.canvas, Number(candidate.settings.gridColumns));
      if (!isFreeform(source)) delete widget.grid;
    } else {
      widget.grid = structuredClone(grid);
      delete widget.rect;
      delete widget.hideOnMobile;
      delete widget.forceCard;
      delete widget.position;
    }
    target.widgets.push(widget);
    return this.saveDraft(candidate, expectedToken);
  }

  moveWidgets(sourceId, targetId, ids, expectedToken) {
    const state = this.snapshot();
    requireToken(state, expectedToken);
    const candidate = state.draft || state.live;
    const source = candidate.pages.find(page => page.id === sourceId);
    const target = candidate.pages.find(page => page.id === targetId);
    if (sourceId === targetId || !isFreeform(source) || !isFreeform(target)) {
      throw new Error('Auswahl kann nur auf eine andere Freeform-Seite verschoben werden');
    }
    if (source.renderAsPins === true || target.renderAsPins === true) throw new Error('Gruppentransfer ist auf Pin-Seiten nicht verfügbar');
    const widgets = freeformSelection(source, ids);
    if (candidate.schemaVersion === 7 && widgets.some(widget => widgetSlots(widget.type).length || widget.placement?.parent)) {
      throw new Error('Widget-Verbund kann nicht als Teil einer Gruppenauswahl verschoben werden');
    }
    if (target.widgets.length + widgets.length > 200) throw new Error('Die Zielseite enthält danach mehr als 200 Widgets');
    const changes = translateFreeformWidgets(widgets, 0, 0, target.canvas);
    const groups = new Set(target.widgets.map(widget => widget.groupId).filter(Boolean));
    const remapped = new Map();
    for (const widget of widgets) {
      if (widget.groupId && groups.has(widget.groupId) && !remapped.has(widget.groupId)) {
        remapped.set(widget.groupId, uniqueWidgetId(widget.groupId, new Set([...groups, ...remapped.values()])));
      }
    }
    source.widgets = source.widgets.filter(widget => !widgets.includes(widget));
    const usedIds = widgetIds(candidate);
    for (const [index, widget] of widgets.entries()) {
      widget.rect = changes[index].rect;
      if (usedIds.has(widget.id)) widget.id = uniqueWidgetId(widget.id, usedIds);
      usedIds.add(widget.id);
      if (remapped.has(widget.groupId)) widget.groupId = remapped.get(widget.groupId);
      target.widgets.push(widget);
    }
    return this.saveDraft(candidate, expectedToken);
  }

  #validateTitle(title) {
    if (typeof title !== 'string' || !title.length || title.length > 128 || /[\x00-\x1f\x7f]/.test(title)) {
      throw new Error('Ungültiger Seitentitel');
    }
  }

  publishDraft(expectedToken) {
    return this.#change('publish', undefined, expectedToken);
  }

  discardDraft(expectedToken) {
    return this.#change('discard', undefined, expectedToken);
  }

  #change(action, candidate, expectedToken) {
    return this.#run(async () => {
      const before = this.snapshot();
      requireToken(before, expectedToken);
      const savesDraft = action === 'save' || action === 'wizard-save';
      if (!savesDraft && before.draft === null) {
        throw new Error('Es gibt keinen Entwurf');
      }
      this.#invalidate();
      if (action === 'save') await this.#transport.save(structuredClone(candidate), before.token);
      else if (action === 'wizard-save') await this.#transport.wizardSave(structuredClone(candidate), before.token);
      else await this.#transport[action](before.token);
      const after = await this.#read();
      const expectedLive = action === 'publish' ? normalizeWidgetIds(before.draft) : before.live;
      const expectedDraft = savesDraft ? candidate : null;
      if (!sameConfig(after.live, expectedLive) || !sameConfig(after.draft, expectedDraft)) {
        throw new Error('Zustand nach der Entwurfsaktion geändert; bitte erneut laden');
      }
      this.#state = after;
      return this.snapshot();
    });
  }
}
