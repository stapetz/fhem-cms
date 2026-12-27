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
import '../components/cms-gauge.js';
import '../components/cms-light-control.js';
import '../components/cms-cover-card.js';
import '../components/cms-slideshow.js';
import '../components/cms-select.js';
import '../components/cms-link.js';
import '../components/cms-chart.js';
import '../components/cms-graph.js';
import '../components/cms-network-map.js';
import '../components/cms-calllist.js';
import '../components/cms-weather.js';
import '../components/cms-system-monitor.js';
import '../components/cms-sat-receiver.js';
import '../components/cms-reading-groups.js';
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
import { bindReadingSearch } from './reading-picker.js';
import { thermostatDevices } from './device-suggestions.js';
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
  ['network-map', 'cms-network-map'],
  ['fhem-calllist', 'cms-calllist'],
  ['weather', 'cms-weather'],
  ['system-monitor', 'cms-system-monitor'],
  ['sat-receiver', 'cms-sat-receiver'],
  ['battery-overview', 'cms-battery-overview'],
  ['reading-group', 'cms-reading-group'],
  ['fhem-slider', 'cms-slider'],
  ['fhem-gauge', 'cms-gauge'],
  ['fhem-light', 'cms-light-control'],
  ['fhem-slideshow', 'cms-slideshow'],
  ['fhem-select', 'cms-select'],
  ['fhem-html', 'cms-html'],
  ['text', 'cms-text'],
  ['fhem-link', 'cms-link'],
  ['fhem-container', 'cms-widget-container'],
]);
const withoutSnapshots = new Set(['fhem-button', 'fhem-clock', 'fhem-chart', 'fhem-graph', 'network-map', 'fhem-link', 'fhem-slideshow', 'fhem-container', 'weather', 'system-monitor', 'battery-overview', 'reading-group']);
const groupedSnapshots = new Set(['fhem-html', 'text', 'fhem-table', 'fhem-solarflow', 'fhem-solar-energy']);
const readingSelectors = {
  thermostat:'select[name^="reading-"]',
  'fhem-value':'select[name="reading"]',
  'smart-card':'select[name="reading"],select[name="humidityReading"]',
  'fhem-switch':'select[name="reading"]',
  'fhem-light':'select[name="reading"],select[name$="Reading"]',
  'fhem-icon':'select[name="reading"]',
  'fhem-table':'select[data-reading]',
  'fhem-slider':'select[name="reading"]',
  'fhem-gauge':'select[name="reading"]',
  'fhem-select':'select[name="reading"]',
  'fhem-chart':'select[name="reading"]',
  'fhem-graph':'select[data-reading]',
  'fhem-solarflow':'select[name^="reading-"]',
  'fhem-solar-energy':'select[data-reading]',
  'system-monitor':'select[data-field="reading"],select[data-field="totalReading"],select[data-series-field="reading"]',
  weather:'select[name="temperatureReading"]',
};
const devicePickerTypes = new Set([
  'thermostat', 'fhem-value', 'smart-card', 'fhem-switch', 'fhem-button', 'fhem-light',
  'fhem-icon', 'fhem-table', 'fhem-slider', 'fhem-gauge', 'fhem-select', 'fhem-chart',
  'fhem-graph', 'fhem-solarflow', 'fhem-solar-energy', 'system-monitor', 'weather',
  'fhem-calllist', 'fhem-volvoconnect', 'sat-receiver',
]);
const deviceFields = 'input[readonly][name="device"],input[readonly][name="deviceSingle"],'
  + 'input[readonly][name^="device-"],input[readonly][name="systemDevice"],'
  + 'input[readonly][name="temperatureDevice"],input[readonly][data-device],input[readonly][data-device-picker]';

function bindDeviceFields(dialog) {
  for (const field of dialog.querySelectorAll(deviceFields)) {
    const container = field.parentElement;
    const adjacent = container.querySelector(':scope > button')
      || container.parentElement?.querySelector(':scope > button');
    if (!adjacent || !/auswählen|wählen|device|gerät/i.test(adjacent.textContent)) continue;
    adjacent.dataset.cmsDevicePickHidden = '';
    if (getComputedStyle(container).display === 'grid') container.style.gridTemplateColumns = 'minmax(0, 1fr)';
    field.setAttribute('aria-haspopup', 'dialog');
    if (field.dataset.cmsDeviceField !== undefined) continue;
    field.dataset.cmsDeviceField = '';
    field.addEventListener('keydown', event => {
      if (!event.defaultPrevented && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        if (!field.matches(':disabled')) field.click();
      }
    });
  }
}

export function supportsWidgetType(type) {
  return tags.has(type);
}

function contentDevicesOf(widget) {
  if (widget.type === 'sat-receiver' && widget.sourceType === 'satip') return [];
  if (widget.type === 'thermostat') return thermostatDevices(widget);
  if (widget.type === 'fhem-table') {
    return [...new Set((widget.rows || []).map((row) => row.device).filter(isValidName))];
  }
  if (widget.type === 'fhem-chart' || widget.type === 'fhem-graph' || widget.type === 'fhem-link' || widget.type === 'weather'
    || widget.type === 'system-monitor' || widget.type === 'fhem-slideshow'
    || widget.type === 'battery-overview' || widget.type === 'reading-group' || widget.type === 'network-map') return [];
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
  const group = snapshots.get(widget.device);
  if (widget.type === 'thermostat' && Array.isArray(group)) {
    const result = [...group, ...(group.batterySources || [])];
    result.sourceGroups = new Map(thermostatDevices(widget).filter(name => Array.isArray(snapshots.get(name)))
      .map(name => {
        const source = snapshots.get(name);
        return [name, [...source, ...(source.batterySources || [])]];
      }));
    return result;
  }
  return groupedSnapshots.has(widget.type)
    ? new Map(contentDevicesOf(widget).filter((name) => snapshots.has(name)).map((name) => [name, snapshots.get(name)]))
    : snapshots.get(widget.device) || null;
}

export function isLiveWidget(widget) {
  return ['thermostat', 'fhem-value', 'smart-card', 'fhem-switch', 'fhem-light', 'fhem-html', 'fhem-icon', 'fhem-table', 'fhem-slider', 'fhem-gauge', 'fhem-select', 'fhem-solarflow', 'fhem-solar-energy', 'fhem-calllist', 'fhem-volvoconnect', 'sat-receiver'].includes(widget.type)
    || (widget.type === 'text' && devicesOf(widget).length > 0);
}

export function createWidgetElement(widget, services, snapshots, viewOnly) {
  const tag = widget.type === 'fhem-switch' && widget.variant === 'light' ? 'cms-light-card'
    : widget.type === 'smart-card' && widget.variant === 'cover' ? 'cms-cover-card' : tags.get(widget.type);
  const element = document.createElement(tag || 'p');
  if (tag) {
    element.services = services;
    element.config = widget;
    mountWidgetSubtitle(element, widget);
    if ((readingSelectors[widget.type] || devicePickerTypes.has(widget.type)) && typeof element.openConfig === 'function') {
      const openConfig = element.openConfig.bind(element);
      element.openConfig = async (...args) => {
        await openConfig(...args);
        const dialog = element.shadowRoot?.querySelector('[data-dialog]');
        if (!dialog?.open) return;
        const scan = () => {
          if (readingSelectors[widget.type]) dialog.querySelectorAll(readingSelectors[widget.type]).forEach(bindReadingSearch);
          if (devicePickerTypes.has(widget.type)) bindDeviceFields(dialog);
        };
        if (!element.shadowRoot.querySelector('style[data-device-field-style]')) {
          const style = document.createElement('style');
          style.dataset.deviceFieldStyle = '';
          style.textContent = '[data-cms-device-pick-hidden] { display:none !important; }';
          element.shadowRoot.append(style);
        }
        scan();
        const observer = new MutationObserver(scan);
        observer.observe(dialog, {childList:true, subtree:true, attributes:true, attributeFilter:['disabled']});
        dialog.addEventListener('close', () => observer.disconnect(), {once:true});
      };
    }
    if (widget.type === 'network-map') element.data = services?.networkMapData || null;
    else if (!withoutSnapshots.has(widget.type)) element.data = dataFor(widget, snapshots);
  } else {
    element.className = 'cms-unsupported';
    element.textContent = `Widget-Typ „${widget.type}“ wird noch nicht angezeigt.`;
  }
  if (viewOnly) element.setAttribute('view-only', '');
  return element;
}
