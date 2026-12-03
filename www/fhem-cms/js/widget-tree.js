import { conditionCost, validateVisibility } from './condition.js';
import { markupConditionCost } from './condition-markup.js';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_WIDGETS = 200;
export const MAX_WIDGET_DEPTH = 16;

const containerSlots = Object.freeze([
  Object.freeze({id:'header', label:'Kopfbereich'}),
  Object.freeze({id:'content', label:'Inhalt'}),
  Object.freeze({id:'footer', label:'Fussbereich'}),
]);
const slotsByType = new Map([['fhem-container', containerSlots]]);
const noSlots = Object.freeze([]);

export function widgetSlots(type) {
  return slotsByType.get(type) || noSlots;
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function order(value) {
  return Number.isInteger(value) && value >= 0 && value <= 1000000;
}

export function createWidgetTree(widgets) {
  if (!Array.isArray(widgets) || widgets.length > MAX_WIDGETS) {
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
    if (bytes > 1048576) throw new Error('Widget-Verbund ist zu gross (maximal 1 MiB)');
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
    if (budget.rules > 200 || budget.regex > 4096) {
      throw new Error('Zu viele Bedingungsregeln oder zu aufwendige regulaere Ausdruecke im Widget-Verbund');
    }
    if (widget.placement !== undefined) {
      const placement = widget.placement;
      if (!object(placement) || Object.keys(placement).some(key => !['parent','slot','order'].includes(key))
        || (placement.order !== undefined && !order(placement.order))
        || (Object.hasOwn(placement, 'parent') !== Object.hasOwn(placement, 'slot'))
        || (Object.hasOwn(placement, 'parent') && (typeof placement.parent !== 'string'
          || !ID.test(placement.parent) || typeof placement.slot !== 'string' || !ID.test(placement.slot)))) {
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
