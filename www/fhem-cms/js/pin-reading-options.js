import { PIN_READING_FIELDS, pinReadingFields } from './pin-readings.js';
import { pinPresentation } from './pin-presentation.js';
import '../components/cms-pin-badge.js';

function readingControls(dialog, type) {
  if (type === 'thermostat') return [...dialog.querySelectorAll('select[name^="reading-"]')]
    .filter(control => !control.closest('[data-valve-field]')?.hidden)
    .map(control => ({control, key:`readings.${control.name.slice('reading-'.length)}`,
      selected:control.name === 'reading-actual'}));
  if (type === 'fhem-table') return [...dialog.querySelectorAll('.row')].map((row, index) =>
    ({control: row.querySelector('select'), key: `rows.${index}`}));
  if (type === 'fhem-solar-energy') return [...dialog.querySelectorAll('.source:not([data-extra-pv-source]):not([data-consumer-source])')].map(row => {
    const section = row.closest('[data-section]');
    const index = section ? [...dialog.querySelectorAll('[data-section]')].indexOf(section) : -1;
    return {control: row.querySelector('[data-reading]'),
      key: `${section ? `sections.${index}` : 'readings'}.${row.dataset.sourceKey}`};
  });
  if (PIN_READING_FIELDS[type]) return PIN_READING_FIELDS[type].map(key =>
    ({control: dialog.querySelector(`[name="reading-${key}"]`), key: `readings.${key}`,
      selected: type === 'thermostat' && key === 'actual'}));
  if (['fhem-value', 'smart-card', 'fhem-switch', 'fhem-light', 'fhem-icon', 'fhem-slider', 'fhem-gauge', 'fhem-select'].includes(type)) {
    const fields = [{control: dialog.querySelector('[name="reading"]'), key: 'reading', selected: ['fhem-value', 'smart-card', 'fhem-gauge'].includes(type)}];
    if (type === 'smart-card' && dialog.querySelector('[name="humidityReading"]')?.closest('label')?.hidden === false) {
      fields.push({control:dialog.querySelector('[name="humidityReading"]'), key:'humidityReading', selected:true});
    }
    return fields;
  }
  return [];
}

export function mountPinReadingOptions(dialog, widget, services = {}) {
  const choices = new WeakMap();
  let initialized = false;
  const preview = dialog.ownerDocument.createElement('fieldset');
  const legend = dialog.ownerDocument.createElement('legend');
  legend.textContent = 'Pin-Vorschau (Readingnamen, keine Livewerte)';
  const badge = dialog.ownerDocument.createElement('cms-pin-badge');
  badge.inert = true;
  preview.append(legend, badge);
  if (readingControls(dialog, widget.type).some(({control}) => control)) {
    const form = dialog.querySelector('form');
    form.insertBefore(preview, form.querySelector('.actions'));
  }
  const sync = () => {
    const iconOnly = widget.type === 'fhem-switch'
      && dialog.querySelector('[name="showLabel"]')?.value !== 'true';
    const controls = readingControls(dialog, widget.type);
    const activeKeys = new Set(controls.map(({key}) => key));
    if (widget.type === 'thermostat') {
      for (const input of preview.querySelectorAll('[data-show-on-pin]')) {
        const label = input.closest('label');
        const hidden = !activeKeys.has(input.dataset.showOnPin);
        if (label.hidden !== hidden) label.hidden = hidden;
      }
    }
    for (const {control, key, selected = false} of controls) {
      if (!control) continue;
      if (choices.has(control)) {
        const checkbox = choices.get(control);
        if (checkbox.closest('label').hidden) checkbox.closest('label').hidden = false;
        checkbox.disabled = iconOnly;
        checkbox.title = iconOnly ? 'Nur bei „Symbol + Beschriftung“ sichtbar' : '';
        continue;
      }
      const label = dialog.ownerDocument.createElement('label');
      label.className = 'cms-pin-reading-choice';
      const checkbox = dialog.ownerDocument.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.disabled = iconOnly;
      checkbox.title = iconOnly ? 'Nur bei „Symbol + Beschriftung“ sichtbar' : '';
      checkbox.checked = (!initialized ? widget.showOnPin?.[key] : undefined) ?? selected;
      checkbox.dataset.showOnPin = key;
      const name = control.closest('label');
      const fieldName = control.getAttribute('aria-label') || name?.childNodes[0]?.textContent?.trim() || key;
      label.append(checkbox, widget.type === 'thermostat' ? ` ${fieldName}: Auf Pin anzeigen` : ' Auf Pin anzeigen');
      checkbox.setAttribute('aria-label',
        `Auf Pin anzeigen: ${fieldName}`);
      if (widget.type === 'thermostat') preview.append(label);
      else (name || control).after(label);
      choices.set(control, checkbox);
    }
    badge.presentation = {...pinPresentation({...widget, showOnPin: {}}, false, new Map(), services),
      values: readingControls(dialog, widget.type).flatMap(({control}) =>
        !iconOnly && control?.value && choices.get(control)?.checked ? [{value: control.value, unit: ''}] : [])};
  };
  sync();
  initialized = true;
  const observer = new MutationObserver(sync);
  observer.observe(dialog, {childList: true, subtree: true, attributes:true, attributeFilter:['hidden']});
  dialog.addEventListener('change', sync);
  return {
    apply(candidate) {
      sync();
      const fields = new Set(pinReadingFields(candidate).map(field => field.key));
      const entries = readingControls(dialog, widget.type).flatMap(({control, key, selected = false}) => {
        const checkbox = choices.get(control);
        return checkbox && fields.has(key)
          && (checkbox.checked !== selected || Object.hasOwn(widget.showOnPin || {}, key))
          ? [[key, checkbox.checked]] : [];
      });
      if (entries.length || Object.hasOwn(widget, 'showOnPin')) {
        candidate = {...candidate, showOnPin: Object.fromEntries(entries)};
      }
      return candidate;
    },
    destroy() {
      observer.disconnect();
      dialog.removeEventListener('change', sync);
    },
  };
}
