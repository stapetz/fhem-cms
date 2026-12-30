import { createWidgetTree } from './widget-tree.js';
import { uniqueWidgetCopyId } from './widget-ids.js';
import { assertWidgetCreationAllowed } from './deprecated-widgets.js';

function subtree(tree, id) {
  const node = tree.nodes.get(id);
  if (!node) throw new Error('Unbekanntes Widget');
  const ids = new Set([id]);
  const visit = node => {
    for (const children of node.slots.values()) for (const child of children) {
      ids.add(child.widget.id);
      visit(child);
    }
  };
  visit(node);
  return ids;
}

function checked(widgets) {
  createWidgetTree(widgets);
  return widgets;
}

function place(widget, placement) {
  if (!placement || typeof placement !== 'object' || Array.isArray(placement)) {
    throw new Error('Explizite Zielzuordnung erforderlich');
  }
  widget.placement = structuredClone(placement);
}

function trimGroups(widgets, groups) {
  for (const group of groups) {
    const members = widgets.filter(widget => widget.groupId === group);
    if (members.length === 1) delete members[0].groupId;
  }
}

export function removeWidgetSubtree(widgets, id) {
  const tree = createWidgetTree(widgets);
  const ids = subtree(tree, id);
  const groups = new Set([...ids].map(id => tree.nodes.get(id).widget.groupId).filter(Boolean));
  const remaining = [...tree.nodes.values()].filter(node => !ids.has(node.widget.id)).map(node => node.widget);
  trimGroups(remaining, groups);
  return checked(remaining);
}

export function extractWidgetSubtree(widgets, id) {
  const tree = createWidgetTree(widgets);
  const ids = subtree(tree, id);
  const extracted = [...tree.nodes.values()].filter(node => ids.has(node.widget.id)).map(node => node.widget);
  delete tree.nodes.get(id).widget.placement;
  trimGroups(extracted, new Set(extracted.map(widget => widget.groupId).filter(Boolean)));
  return checked(extracted);
}

// Structure only: the caller must separately approve root/slot geometry and persist the full candidate.
export function moveWidgetSubtree(widgets, id, placement) {
  const tree = createWidgetTree(widgets);
  const ids = subtree(tree, id);
  if (ids.has(placement?.parent)) throw new Error('Ein Widget kann nicht in seinen eigenen Teilbaum verschoben werden');
  place(tree.nodes.get(id).widget, placement);
  return checked([...tree.nodes.values()].map(node => node.widget));
}

export function duplicateWidgetSubtree(widgets, id, placement, reservedIds = new Set()) {
  return insertWidgetSubtree(widgets, widgets, id, placement, reservedIds);
}

// An extracted register is an internal transfer value, not a supported persisted blueprint format.
export function insertWidgetSubtree(targetWidgets, sourceWidgets, id, placement, reservedIds = new Set()) {
  if (!(reservedIds instanceof Set)) throw new Error('Reservierte Widget-IDs als Set erforderlich');
  const target = createWidgetTree(targetWidgets);
  const tree = targetWidgets === sourceWidgets ? target : createWidgetTree(sourceWidgets);
  const ids = subtree(tree, id);
  for (const source of ids) assertWidgetCreationAllowed(tree.nodes.get(source).widget);
  const used = new Set([...target.nodes.keys(), ...tree.nodes.keys(), ...reservedIds]);
  const idMap = new Map();
  for (const source of ids) {
    const copyId = uniqueWidgetCopyId(source, used);
    used.add(copyId);
    idMap.set(source, copyId);
  }
  const copies = [...tree.nodes.values()].filter(node => ids.has(node.widget.id)).map(node => {
    const copy = structuredClone(node.widget);
    copy.id = idMap.get(node.widget.id);
    if (node.widget.id === id) place(copy, placement);
    else copy.placement.parent = idMap.get(copy.placement.parent);
    return copy;
  });
  const groups = new Map();
  const groupCounts = new Map();
  for (const copy of copies) if (copy.groupId) {
    groupCounts.set(copy.groupId, (groupCounts.get(copy.groupId) || 0) + 1);
  }
  const usedGroups = new Set([...used, ...[...tree.nodes.values(), ...target.nodes.values()]
    .map(node => node.widget.groupId).filter(Boolean)]);
  for (const copy of copies) if (copy.groupId) {
    if (groupCounts.get(copy.groupId) === 1) delete copy.groupId;
    else {
      if (!groups.has(copy.groupId)) {
        const groupId = uniqueWidgetCopyId(copy.groupId, usedGroups);
        usedGroups.add(groupId);
        groups.set(copy.groupId, groupId);
      }
      copy.groupId = groups.get(copy.groupId);
    }
  }
  return {
    widgets:checked([...target.nodes.values()].map(node => node.widget).concat(copies)),
    rootId:idMap.get(id),
    idMap,
  };
}
