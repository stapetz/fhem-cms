import { conditionCost, validateVisibility } from './condition.js';
import { markupConditionCost } from './condition-markup.js';
import { widgetTreeContract } from './widget-tree-contract.js';

const limits = widgetTreeContract.limits;
const ID = new RegExp(`^[A-Za-z0-9_-]{1,${limits.idLength}}(?![\\s\\S])`);
export const MAX_WIDGET_DEPTH = limits.depth;

const slotsByType = new Map(Object.entries(widgetTreeContract.slots));
const noSlots = Object.freeze([]);

export function widgetSlots(type) {
  return slotsByType.get(type) || noSlots;
}

export function applyWidgetTreeSize(wrapper, widget) {
  const size = widget.placement?.size;
  if (['fhem-chart', 'fhem-graph', 'text'].includes(widget.type)) wrapper.dataset.widgetDefaultHeight = '';
  if (!size) return;
  wrapper.dataset.widgetSized = '';
  wrapper.style.setProperty('--cms-child-basis', `calc(${size.width / 12 * 100}% - ${12 - size.width}px)`);
  wrapper.style.height = `${size.height}px`;
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function order(value) {
  return Number.isInteger(value) && value >= 0 && value <= limits.order;
}

export function createWidgetTree(widgets) {
  if (!Array.isArray(widgets) || widgets.length > limits.widgets) {
    throw new Error('Widget-Verbund benoetigt eine Liste mit hoechstens 200 Widgets');
  }
  const nodes = new Map();
  const budget = {rules:0, regex:0};
  let bytes = 2;
  for (const [index, original] of widgets.entries()) {
    if (!object(original) || typeof original.id !== 'string' || !ID.test(original.id)
      || original.id === '__nav' || nodes.has(original.id)
      || typeof original.type !== 'string' || !ID.test(original.type)) {
      throw new Error('Ungueltige oder doppelte Widget-ID oder ungueltiger Typ im Verbund');
    }
    const widget = structuredClone(original);
    bytes += new TextEncoder().encode(JSON.stringify(widget)).length + (index ? 1 : 0);
    if (bytes > limits.bytes) throw new Error('Widget-Verbund ist zu gross (maximal 1 MiB)');
    if (Object.hasOwn(widget, 'children') || Object.hasOwn(widget, 'parent')) {
      throw new Error('Elternzuordnung nur ueber placement, keine parallelen Kinderlisten');
    }
    if (widget.visibility !== undefined) {
      validateVisibility(widget.visibility);
      const cost = conditionCost(widget.visibility.condition);
      budget.rules += cost.rules;
      budget.regex += cost.regex;
    }
    if (['text','fhem-html'].includes(widget.type) && typeof widget.html === 'string') {
      const cost = markupConditionCost(widget.html);
      budget.rules += cost.rules;
      budget.regex += cost.regex;
    }
    if (budget.rules > limits.rules || budget.regex > limits.regex) {
      throw new Error('Zu viele Bedingungsregeln oder zu aufwendige regulaere Ausdruecke im Widget-Verbund');
    }
    if (widget.placement !== undefined) {
      const placement = widget.placement;
      if (!object(placement) || Object.keys(placement).some(key => !['parent','slot','order','size'].includes(key))
        || (placement.order !== undefined && !order(placement.order))
        || (Object.hasOwn(placement, 'parent') !== Object.hasOwn(placement, 'slot'))
        || (Object.hasOwn(placement, 'parent') && (typeof placement.parent !== 'string'
          || !ID.test(placement.parent) || typeof placement.slot !== 'string' || !ID.test(placement.slot)))
        || (Object.hasOwn(placement, 'size') && (!Object.hasOwn(placement, 'parent')
          || !object(placement.size) || Object.keys(placement.size).length !== 2
          || !Number.isInteger(placement.size.width) || placement.size.width < 1 || placement.size.width > 12
          || !Number.isInteger(placement.size.height) || placement.size.height < 40 || placement.size.height > 2000))) {
        throw new Error('Ungueltige Inhaltsflaechen-Zuordnung');
      }
    }
    if (widget.responsive !== undefined) {
      const responsive = widget.responsive;
      const portrait = responsive?.phonePortrait;
      if (!object(responsive) || Object.keys(responsive).some(key => key !== 'phonePortrait')
        || !object(portrait) || Object.keys(portrait).some(key => !['hidden','order'].includes(key))
        || (portrait.hidden !== undefined && typeof portrait.hidden !== 'boolean')
        || (portrait.order !== undefined && !order(portrait.order))) {
        throw new Error('Ungueltige Hochformat-Darstellung');
      }
    }
    nodes.set(widget.id, {widget, index, slots:new Map(widgetSlots(widget.type).map(slot => [slot.id, []]))});
  }
  const roots = [];
  for (const node of nodes.values()) {
    const placement = node.widget.placement;
    if (placement?.parent === undefined) {
      roots.push(node);
      continue;
    }
    const parent = nodes.get(placement.parent);
    if (!parent || !parent.slots.has(placement.slot)) {
      throw new Error('Unbekanntes Elternwidget oder nicht unterstuetzte Inhaltsflaeche');
    }
    parent.slots.get(placement.slot).push(node);
  }
  for (const node of nodes.values()) {
    const seen = new Set([node.widget.id]);
    let current = node;
    let depth = 0;
    while (current.widget.placement?.parent !== undefined) {
      const parent = current.widget.placement.parent;
      if (seen.has(parent)) throw new Error('Zyklus im Widget-Verbund');
      seen.add(parent);
      if (++depth > MAX_WIDGET_DEPTH) throw new Error('Widget-Verbund ist tiefer als 16 Ebenen');
      current = nodes.get(parent);
    }
  }
  const siblings = (entries, phonePortrait) => [...entries].sort((a, b) => {
    const value = node => (phonePortrait ? node.widget.responsive?.phonePortrait?.order : undefined)
      ?? node.widget.placement?.order ?? node.index;
    return value(a) - value(b) || a.index - b.index;
  });
  return {
    nodes,
    roots: phonePortrait => siblings(roots, phonePortrait),
    children(id, slot, phonePortrait = false) {
      const children = nodes.get(id)?.slots.get(slot);
      if (!children) throw new Error('Unbekannte Inhaltsflaeche');
      return siblings(children, phonePortrait);
    },
  };
}
