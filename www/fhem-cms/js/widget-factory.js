import '../components/cms-thermostat.js';
import '../components/cms-text.js';
import '../components/cms-value.js';
import '../components/cms-switch.js';
import '../components/cms-button.js';
import '../components/cms-html.js';
import '../components/cms-clock.js';
import '../components/cms-icon.js';
import '../components/cms-table.js';
import '../components/cms-slider.js';
import '../components/cms-light-control.js';
import '../components/cms-slideshow.js';
import '../components/cms-select.js';
import '../components/cms-link.js';
import '../components/cms-chart.js';
import '../components/cms-graph.js';
import '../components/cms-calllist.js';
import '../components/cms-weather.js';
import '../components/cms-system-monitor.js';
import { devicesOfSolarFlow } from '../components/cms-solarflow.js';
import '../components/cms-solar-energy.js';
import '../components/cms-volvoconnect.js';
import '../components/cms-widget-container.js';
import { solarEnergyDevices } from './solar-energy.js';
import { extractDevices } from './freehtml.js';
import { isValidName } from './fhem-client.js';
import { conditionDevices } from './condition.js';
import { markupConditionDevices } from './condition-markup.js';
import { mountWidgetSubtitle } from './widget-subtitle.js';
export { groupSnapshots } from './condition-snapshots.js';

const tags = new Map([
  ['thermostat', 'cms-thermostat'],
  ['fhem-value', 'cms-value'],
  ['smart-card', 'cms-sensor-card'],
  ['fhem-switch', 'cms-switch'],
  ['fhem-button', 'cms-button'],
  ['fhem-clock', 'cms-clock'],
  ['fhem-icon', 'cms-icon'],
  ['fhem-table', 'cms-table'],
  ['fhem-solarflow', 'cms-solarflow'],
  ['fhem-solar-energy', 'cms-solar-energy'],
  ['fhem-volvoconnect', 'cms-volvoconnect'],
  ['fhem-chart', 'cms-chart'],
  ['fhem-graph', 'cms-graph'],
  ['fhem-calllist', 'cms-calllist'],
  ['weather', 'cms-weather'],
  ['system-monitor', 'cms-system-monitor'],
  ['fhem-slider', 'cms-slider'],
  ['fhem-light', 'cms-light-control'],
  ['fhem-slideshow', 'cms-slideshow'],
  ['fhem-select', 'cms-select'],
  ['fhem-html', 'cms-html'],
  ['text', 'cms-text'],
  ['fhem-link', 'cms-link'],
  ['fhem-container', 'cms-widget-container'],
]);
const withoutSnapshots = new Set(['fhem-button', 'fhem-clock', 'fhem-chart', 'fhem-graph', 'fhem-link', 'fhem-slideshow', 'fhem-container', 'weather', 'system-monitor']);
const groupedSnapshots = new Set(['fhem-html', 'text', 'fhem-table', 'fhem-solarflow', 'fhem-solar-energy']);

export function supportsWidgetType(type) {
  return tags.has(type);
}

function contentDevicesOf(widget) {
  if (widget.type === 'fhem-table') {
    return [...new Set((widget.rows || []).map((row) => row.device).filter(isValidName))];
  }
  if (widget.type === 'fhem-chart' || widget.type === 'fhem-graph' || widget.type === 'fhem-link' || widget.type === 'weather'
    || widget.type === 'system-monitor' || widget.type === 'fhem-slideshow') return [];
  if (widget.type === 'fhem-solarflow') return devicesOfSolarFlow(widget);
  if (widget.type === 'fhem-solar-energy') return solarEnergyDevices(widget);
  if (widget.type === 'fhem-html') return [...new Set([...(widget.devices || []), ...markupConditionDevices(widget.html || '')])];
  if (widget.type === 'text') return extractDevices(widget.html || '');
  return [widget.device];
}

export function devicesOf(widget) {
  return [...new Set([...contentDevicesOf(widget),
    ...(widget.visibility ? conditionDevices(widget.visibility.condition) : [])])];
}

export function dataFor(widget, snapshots) {
  return groupedSnapshots.has(widget.type)
    ? new Map(contentDevicesOf(widget).filter((name) => snapshots.has(name)).map((name) => [name, snapshots.get(name)]))
    : snapshots.get(widget.device) || null;
}

export function isLiveWidget(widget) {
  return ['thermostat', 'fhem-value', 'smart-card', 'fhem-switch', 'fhem-light', 'fhem-html', 'fhem-icon', 'fhem-table', 'fhem-slider', 'fhem-select', 'fhem-solarflow', 'fhem-solar-energy', 'fhem-calllist', 'fhem-volvoconnect'].includes(widget.type)
    || (widget.type === 'text' && devicesOf(widget).length > 0);
}

export function createWidgetElement(widget, services, snapshots, viewOnly) {
  const tag = widget.type === 'fhem-switch' && widget.variant === 'light' ? 'cms-light-card' : tags.get(widget.type);
  const element = document.createElement(tag || 'p');
  if (tag) {
    element.services = services;
    element.config = widget;
    mountWidgetSubtitle(element, widget);
    if (!withoutSnapshots.has(widget.type)) element.data = dataFor(widget, snapshots);
  } else {
    element.className = 'cms-unsupported';
    element.textContent = `Widget-Typ „${widget.type}“ wird noch nicht angezeigt.`;
  }
  if (viewOnly) element.setAttribute('view-only', '');
  return element;
}
