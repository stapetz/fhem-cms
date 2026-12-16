import { pinReadingRaw, pinReadingValues } from './pin-readings.js';
import { ICON_NAME } from './fhem-client.js';
import { automaticWidgetIcon } from './automatic-widget-icon.js';
import { contactStatus } from './contact-status.js';

export const PIN_TYPES = Object.freeze({
  thermostat: {},
  'fhem-value': {},
  'smart-card': {},
  'fhem-switch': {},
  'fhem-light': {},
  'fhem-button': {},
  'fhem-clock': {forceCard: true},
  'fhem-icon': {},
  'fhem-table': {},
  'fhem-solarflow': {},
  'fhem-solar-energy': {},
  'fhem-volvoconnect': {},
  'fhem-chart': {},
  'fhem-graph': {forceCard: true},
  'fhem-calllist': {},
  weather: {},
  'system-monitor': {forceCard: true},
  'battery-overview': {forceCard: true},
  'reading-group': {forceCard: true},
  'fhem-slider': {},
  'fhem-gauge': {forceCard: true},
  'fhem-select': {},
  'fhem-html': {},
  text: {forceCard: true},
  'fhem-link': {forceCard: true},
  'fhem-container': {forceCard: true},
});

export function pinKeepsCard(widget) {
  if (!Object.hasOwn(PIN_TYPES, widget.type)) throw new Error('Unbekannter Pin-Widgettyp');
  return widget.forceCard ?? PIN_TYPES[widget.type].forceCard ?? false;
}

export function pinPresentation(widget, stale = false, snapshots = new Map(), services = {}) {
  if (!Object.hasOwn(PIN_TYPES, widget.type)) throw new Error('Unbekannter Pin-Widgettyp');
  const raw = pinReadingRaw({device: widget.device, reading: widget.reading}, snapshots);
  let name = widget.icon;
  if ((widget.type === 'fhem-switch' && raw === widget.off
    || widget.type === 'fhem-light' && raw === widget.offValue) && widget.iconOff) name = widget.iconOff;
  if (widget.type === 'fhem-icon') name = widget.states?.find(state => state.value === raw)?.icon;
  if (name !== undefined && (typeof name !== 'string' || (name && !ICON_NAME.test(name)))) {
    throw new Error('Ungültiges Pin-Icon');
  }
  const isContact = widget.type === 'smart-card' && widget.variant === 'contact';
  const status = isContact ? contactStatus(raw, widget.openValue, widget.closedValue) : '';
  const iconUrl = name ? services.iconUrl?.(name) ?? ''
    : automaticWidgetIcon(widget, raw, iconName => services.iconUrl?.(iconName) ?? '');
  const allValues = pinReadingValues(widget, snapshots);
  const values = widget.type === 'smart-card' && widget.showStatusText === false
    && ['contact', 'battery', 'device-status'].includes(widget.variant)
    ? allValues.filter(item => item.value === 'Unbekannt' || /^\d/.test(item.value))
      .map(item => ({...item, value:item.value.replace(/ · Batterie niedrig$/, '')})) : allValues;
  const accessibleValues = allValues.map(item => item.pending
    ? {...item, value: `${item.value}, Bestätigung ausstehend`} : item);
  return {
    label: widget.title || widget.config?.customTitle || widget.device || widget.id,
    ...(widget.subtitle ? {subtitle: widget.subtitle} : {}),
    icon: '', iconUrl, values,
    ...(widget.type === 'fhem-switch' && !allValues.length
      ? {accessibleValues: [{value: raw !== null && raw === widget.on ? 'An'
        : raw !== null && raw === widget.off ? 'Aus' : 'Zustand unbekannt', unit: ''}]}
      : values.some((item, index) => item.value !== accessibleValues[index]?.value)
        || values.length !== accessibleValues.length ? {accessibleValues} : {}),
    state: widget.type === 'fhem-switch' && raw === widget.on
      || widget.type === 'fhem-light' && raw === widget.onValue ? 'active' : 'normal',
    ...(widget.type === 'fhem-switch' && name
      && (raw === widget.on || raw === widget.off) ? {switchColor: raw === widget.on ? 'on' : 'off'} : {}),
    ...(status === 'open' || status === 'closed' ? {contactStatus: status} : {}),
    stale,
  };
}
