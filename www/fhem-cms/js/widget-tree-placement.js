import { createWidgetTree } from './widget-tree.js';
import { moveWidgetSubtree } from './widget-tree-operations.js';
import { applyCmsPageCanvas, cmsPageCanvas, cmsPageNavigationRect, fitFreeformRect, isFreeform } from './fcui-freeform-layout.js';
import { schema5GridItems } from './fcui-schema5-layout.js';

export function resizeWidgetTree(config, pageId, id, size) {
  const candidate = structuredClone(config);
  const page = candidate.pages.find(entry => entry.id === pageId);
  if (!page || candidate.schemaVersion !== 7) throw new Error('Widget-Verbundseite erforderlich');
  if (page.renderAsPins === true) throw new Error('Größenänderung im Grundriss ist nicht verfügbar');
  const widget = page.widgets.find(entry => entry.id === id);
  if (!widget?.placement?.parent) throw new Error('Widget liegt nicht in einer Inhaltsfläche');
  widget.placement.size = structuredClone(size);
  createWidgetTree(page.widgets);
  schema5GridItems(candidate, pageId);
  return candidate;
}

export function placeWidgetTree(config, pageId, id, target) {
  const candidate = structuredClone(config);
  const page = candidate.pages.find(entry => entry.id === pageId);
  if (!page || candidate.schemaVersion !== 7) throw new Error('Widget-Verbundseite erforderlich');
  if (page.renderAsPins === true) throw new Error('Verschieben im Grundriss ist nicht verfügbar');
  if (target?.parent === undefined && isFreeform(page)) {
    const canvas = cmsPageCanvas(candidate);
    if (page.canvas.width !== canvas.width || page.canvas.height !== canvas.height) {
      applyCmsPageCanvas(candidate, canvas);
    }
  }
  const tree = createWidgetTree(page.widgets);
  const source = tree.nodes.get(id)?.widget;
  if (!source) throw new Error('Unbekanntes Widget');
  if (source.groupId) throw new Error('Bitte zuerst die Widget-Gruppe aufheben');
  if (target && Object.hasOwn(target, 'position')) {
    if (!source.placement?.parent) throw new Error('Widget liegt nicht in einer Inhaltsfläche');
    const widget = page.widgets.find(entry => entry.id === id);
    if (target.position === null) delete widget.placement.position;
    else {
      widget.placement.position = structuredClone(target.position);
      widget.placement.size = structuredClone(target.size);
      if (target.siblings !== undefined) {
        if (!Array.isArray(target.siblings)) throw new Error('Ungültige benachbarte Widgetpositionen');
        const seen = new Set([id]);
        for (const entry of target.siblings) {
          const sibling = page.widgets.find(item => item.id === entry?.id);
          if (!sibling || seen.has(entry.id) || sibling.placement?.parent !== source.placement.parent
            || sibling.placement?.slot !== source.placement.slot) {
            throw new Error('Ungültiges benachbartes Widget');
          }
          seen.add(entry.id);
          sibling.placement.position = structuredClone(entry.position);
          sibling.placement.size = structuredClone(entry.size);
        }
      }
    }
    createWidgetTree(page.widgets);
    schema5GridItems(candidate, pageId);
    return candidate;
  }
  if (target?.parent !== undefined) {
    const siblings = tree.children(target.parent, target.slot).filter(node => node.widget.id !== id);
    if (!Number.isInteger(target.index) || target.index < 0 || target.index > siblings.length) {
      throw new Error('Ungültige Einfügeposition');
    }
    const placement = {parent:target.parent, slot:target.slot, order:target.index};
    if (source.placement?.size) placement.size = source.placement.size;
    if (source.placement?.position && source.placement.parent === target.parent
      && source.placement.slot === target.slot) placement.position = source.placement.position;
    page.widgets = moveWidgetSubtree(page.widgets, id, placement);
    const order = siblings.map(node => node.widget.id);
    order.splice(target.index, 0, id);
    for (const [index, siblingId] of order.entries()) {
      page.widgets.find(widget => widget.id === siblingId).placement.order = index;
    }
  } else {
    if (source.placement?.parent === undefined) throw new Error('Widget liegt bereits auf der Seite');
    page.widgets = moveWidgetSubtree(page.widgets, id, {});
    const moved = page.widgets.find(widget => widget.id === id);
    if (isFreeform(page)) {
      if (!target?.rect) throw new Error('Zielposition auf der Seite fehlt');
      moved.rect = structuredClone(target.rect);
      const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w
        && a.y < b.y + b.h && b.y < a.y + a.h;
      const cell = page.canvas.width / Number(candidate.settings.gridColumns);
      const nav = cmsPageNavigationRect(candidate) ?? page.navigationRect ?? fitFreeformRect({
        x:(candidate.navigation.grid.col - 1) * cell, y:(candidate.navigation.grid.row - 1) * cell,
        w:candidate.navigation.grid.w * cell, h:candidate.navigation.grid.h * cell,
      }, page.canvas);
      if (page.widgets.some(widget => widget.id !== id && widget.placement?.parent === undefined
        && overlap(moved.rect, widget.rect))
        || overlap(moved.rect, nav)) {
        throw new Error('Am Ziel überlappt das Widget die Navigation oder ein anderes Widget');
      }
    } else {
      if (!target?.grid) throw new Error('Zielposition auf dem Raster fehlt');
      moved.grid = structuredClone(target.grid);
    }
  }
  schema5GridItems(candidate, pageId);
  return candidate;
}
