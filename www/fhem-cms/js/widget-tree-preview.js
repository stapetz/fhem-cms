import '../components/cms-widget-container.js';
import { applyWidgetTreeSize, createWidgetTree } from './widget-tree.js';
import { createWidgetElement, dataFor, isLiveWidget, supportsWidgetType } from './widget-factory.js';
import { readOnlyWidgetServices } from './widget-dialog-preview.js';
import { evaluateCondition } from './condition.js';
import { lookupValue } from './freehtml.js';

export function mountWidgetTreePreview(root, widgets, services, snapshots) {
  if (!root?.ownerDocument || root.childNodes.length || !(snapshots instanceof Map)
    || !services || typeof services !== 'object') {
    throw new Error('Leere Vorschauflaeche, Dienste und Snapshot-Map erforderlich');
  }
  const tree = createWidgetTree(widgets);
  for (const {widget} of tree.nodes.values()) {
    if (widget.type !== 'fhem-container' && !supportsWidgetType(widget.type)) {
      throw new Error('Nicht unterstuetzter Widgettyp im Verbund');
    }
  }
  const safeServices = readOnlyWidgetServices(services);
  const wrappers = new Map();
  const elements = new Map();
  let destroyed = false;
  let portrait = false;
  let currentSnapshots = snapshots;
  const doc = root.ownerDocument;
  const style = doc.createElement('style');
  style.textContent = `
    .cms-widget-tree-preview, .cms-widget-tree-item { display:grid; gap:12px; min-width:0; }
    .cms-widget-tree-item { --cms-widget-height:auto; --cms-widget-overflow:visible;
      --cms-widget-containment:inline-size; --cms-widget-body-min-height:0px; }
    .cms-widget-tree-item[data-widget-sized] { --cms-widget-height:100%; }
    .cms-widget-tree-item[data-widget-sized] > * { height:100%; min-height:0; }
    .cms-widget-tree-item[hidden] { display:none; }
    .cms-widget-tree-item[data-condition-space] { visibility:hidden; }
    .cms-widget-tree-item > * { min-width:0; max-width:100%; }
  `;
  const stage = doc.createElement('section');
  stage.className = 'cms-widget-tree-preview';
  stage.inert = true;
  stage.setAttribute('aria-label', 'Inaktive Widget-Verbundvorschau');
  const append = (node, parent, slot) => {
    const {widget} = node;
    const wrapper = doc.createElement('div');
    wrapper.className = 'cms-widget-tree-item';
    wrapper.dataset.widgetId = widget.id;
    if (slot) {
      wrapper.slot = slot;
      applyWidgetTreeSize(wrapper, widget);
    }
    const element = widget.type === 'fhem-container'
      ? doc.createElement('cms-widget-container')
      : createWidgetElement(widget, safeServices, currentSnapshots, true);
    if (widget.type === 'fhem-container') element.config = widget;
    wrappers.set(widget.id, wrapper);
    elements.set(widget.id, element);
    for (const slot of node.slots.keys()) {
      for (const child of tree.children(widget.id, slot)) append(child, element, slot);
    }
    wrapper.append(element);
    parent.append(wrapper);
  };
  const visibility = () => {
    for (const {widget} of tree.nodes.values()) {
      const wrapper = wrappers.get(widget.id);
      const condition = widget.visibility
        ? evaluateCondition(widget.visibility.condition, (device, reading) => lookupValue(currentSnapshots, device, reading))
        : true;
      wrapper.hidden = (portrait && widget.responsive?.phonePortrait?.hidden === true)
        || (condition !== true && widget.visibility?.mode !== 'keep-space');
      wrapper.toggleAttribute('data-condition-space', condition !== true && widget.visibility?.mode === 'keep-space');
      wrapper.setAttribute('aria-hidden', String(wrapper.hidden || condition !== true));
    }
    for (const node of tree.nodes.values()) if (node.slots.size) {
      elements.get(node.widget.id).phonePortrait = portrait;
      elements.get(node.widget.id).requestUpdate();
    }
  };
  try {
    for (const node of tree.roots(false)) append(node, stage);
    visibility();
    root.append(style, stage);
  } catch (error) {
    stage.remove();
    root.replaceChildren();
    throw error;
  }
  const checkActive = () => { if (destroyed) throw new Error('Widget-Verbundvorschau wurde entfernt'); };
  const reorder = (parent, desired) => {
    const children = [...parent.children];
    if (children.every((child, index) => child === desired[index])) return;
    if (typeof parent.moveBefore !== 'function') {
      throw new Error('Diese Browserengine unterstuetzt noch kein zustandserhaltendes Umsortieren im Containerpilot');
    }
    for (const [index, child] of desired.entries()) {
      if (parent.children[index] !== child) parent.moveBefore(child, parent.children[index] || null);
    }
  };
  return {
    setPhonePortrait(value) {
      checkActive();
      if (typeof value !== 'boolean') throw new Error('Hochformat benoetigt einen Boolean');
      const changes = [[stage, tree.roots(value).map(node => wrappers.get(node.widget.id))]];
      for (const node of tree.nodes.values()) if (node.slots.size) {
        changes.push([elements.get(node.widget.id), [...node.slots.keys()]
          .flatMap(slot => tree.children(node.widget.id, slot, value).map(child => wrappers.get(child.widget.id)))]);
      }
      for (const [parent, desired] of changes) {
        if (typeof parent.moveBefore !== 'function'
          && desired.some((child, index) => child !== parent.children[index])) {
          throw new Error('Diese Browserengine unterstuetzt noch kein zustandserhaltendes Umsortieren im Containerpilot');
        }
      }
      for (const [parent, desired] of changes) reorder(parent, desired);
      portrait = value;
      visibility();
    },
    update(nextSnapshots, staleSince = null) {
      checkActive();
      if (!(nextSnapshots instanceof Map)) throw new Error('Snapshot-Map erforderlich');
      currentSnapshots = nextSnapshots;
      for (const {widget} of tree.nodes.values()) {
        const element = elements.get(widget.id);
        if (isLiveWidget(widget)) {
          element.data = dataFor(widget, nextSnapshots);
          element.stale = staleSince;
        }
      }
      visibility();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.replaceChildren();
      wrappers.clear();
      elements.clear();
    },
  };
}
