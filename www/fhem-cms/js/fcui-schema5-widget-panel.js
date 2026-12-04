import { Schema5WidgetSession } from './fcui-schema5-widget-session.js';
import { schema5GridItems } from './fcui-schema5-layout.js';
import { freeformStartRect, isFreeform } from './fcui-freeform-layout.js';
import { centerNewPin } from './pin-layout.js';
import { centeredFreeformRect, centeredGridPlacement } from './widget-placement.js';
import { usesNativeSubtitle } from './widget-subtitle.js';
import { createWidgetElement } from './widget-factory.js';
import { openDevicePicker } from './device-picker.js';
import { deviceWidgetSuggestions } from './device-widget-suggestions.js';
import { isValidName } from './fhem-client.js';
import { widgetIds } from './widget-ids.js';
import { pinKeepsCard } from './pin-presentation.js';
import { mountPinReadingOptions } from './pin-reading-options.js';
import { createWidgetPreview } from './widget-preview.js';
import { showCmsModal } from './modal-dialog.js';
import { openConditionWizard } from './condition-wizard.js';
import { mountWidgetDialogPreview } from './widget-dialog-preview.js';
import { createWidgetTree, widgetSlots } from './widget-tree.js';

const WIDGET_TYPES = [
  ['thermostat', 'Thermostat', 't', 4, 2, { device: '', readings: { actual: '', target: '' } }],
  ['fhem-value', 'Wert-Anzeige', 'v', 3, 2, { device: '', reading: '' }],
  ['smart-card', 'Sensor-Karte', 'sensor', 4, 3, { variant: 'sensor', device: '', reading: '' }],
  ['contact-card', 'Fenster-/Türkontakt-Karte', 'contact', 4, 3, { variant: 'contact', device: '', reading: '' }],
  ['battery-card', 'Batterie-Karte', 'battery', 4, 3, { variant: 'battery', device: '', reading: '' }],
  ['device-status-card', 'Gerätestatus-Karte', 'status', 4, 3, { variant: 'device-status', device: '', reading: '' }],
  ['climate-card', 'Raumklima-Karte', 'climate', 4, 3, { variant: 'climate', device: '', reading: '' }],
  ['fhem-switch', 'Schalter', 's', 3, 2, { device: '', reading: 'state', on: 'on', off: 'off' }],
  ['light-card', 'Licht-/Schalter-Karte', 'light', 4, 3,
    { variant: 'light', device: '', reading: 'state', on: 'on', off: 'off', showLabel: true }],
  ['fhem-button', 'Taster', 'b', 3, 2, { device: '', command: '' }],
  ['fhem-html', 'Freies HTML', 'h', 4, 3, { html: '', devices: [] }],
  ['fhem-clock', 'Uhr / Datum', 'c', 3, 4, { style: 'digital', showSeconds: false, showDate: false, showWeekday: false }],
  ['fhem-slideshow', 'Bild anzeigen / Slideshow', 'slideshow', 6, 8, {
    source: {mode:'files', ids:[], order:'manual'}, fit:'cover', background:'transparent',
    autoplay:true, interval:10, transition:'fade', arrows:true, dots:false,
  }],
  ['fhem-icon', 'Status-Symbol', 'i', 2, 4, { device: '', reading: '', states: [] }],
  ['fhem-table', 'Tabelle', 'r', 6, 8, { rows: [] }],
  ['fhem-slider', 'Schieberegler', 'l', 4, 6, { device: '', command: '', reading: '' }],
  ['fhem-light', 'Lichtsteuerung', 'lamp', 5, 6,
    { device: '', reading: '', on: '', off: '', onValue: 'on', offValue: 'off', controls: {} }],
  ['fhem-select', 'Wert auswählen', 'q', 4, 4, { device: '', command: '', reading: '', mode: 'dropdown' }],
  ['fhem-chart', 'Diagramm', 'g', 6, 10, { device: '', reading: '' }],
  ['fhem-graph', 'Graph', 'graph', 6, 10, {series: [], chartType:'line', aggregation:'last', range:'24h', granularity:'auto'}],
  ['fhem-calllist', 'Anrufliste', 'a', 6, 6, { device: '', limit: 5, columns: ['state', 'party', 'timestamp', 'duration'] }],
  ['fhem-container', 'Widget-Container', 'container', 6, 6, { title: '', showTitle: true }],
  ['fhem-solarflow', 'SolarFlow', 'f', 5, 14, { readings: {} }],
  ['fhem-solar-energy', 'Solar und Energiefluss', 'e', 12, 12, { readings: {}, sections: [] }],
  ['fhem-volvoconnect', 'VolvoConnect', 'o', 4, 4, { device: '', showGallery: true }],
  ['weather', 'DWD-Wetter', 'w', 6, 8, { config: {
    dataSource: 'brightsky', location: null, device: '', customTitle: '', forecastDays: 3,
    showAlertsBanner: true, showCurrentDetails: true, enableDetailPopup: true,
  } }],
  ['system-monitor', 'FHEM- und Systemstatus', 'system', 6, 8, { systemDevice: '' }],
  ['text', 'Textbaustein', 'x', 6, 2, { html: '' }],
  ['fhem-link', 'LinkWidget', 'k', 4, 3, { links: [] }],
];

function element(tag, text) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  return result;
}

export class Schema5WidgetPanel {
  #root;
  #controller;
  #services;
  #page;
  #state;
  #onClose;
  #list;
  #status;
  #close;
  #host;
  #mode;
  #search;
  #searchLabel;
  #session = null;
  #busy = false;
  #closed = false;
  #requiresReload = false;
  #createElement;
  #deviceFirst;
  #addContainer;
  #deviceChoice;
  #suggestions = new Map();
  #selectedDevice = null;
  #showAllWidgets = false;
  #showAllChoice;
  #pickerAbort = new AbortController();

  constructor({ root, controller, services, pageId, token, onClose, widgetId,
    deviceFirst = false, addContainer = false, createElement = createWidgetElement }) {
    if (!root || root.children.length || !controller || typeof controller.snapshot !== 'function'
      || !services || typeof onClose !== 'function' || typeof createElement !== 'function') {
      throw new Error('Dienste und leerer Container für Widget-Verwaltung erforderlich');
    }
    const state = controller.snapshot();
    if (state.token !== token) throw new Error('Zustand ist veraltet; bitte erneut laden');
    const page = (state.draft || state.live).pages.find((entry) => entry.id === pageId);
    if (!page) throw new Error('Unbekannte Seite');
    this.#root = root;
    this.#controller = controller;
    this.#services = services;
    this.#state = state;
    this.#page = pageId;
    this.#onClose = onClose;
    this.#createElement = createElement;
    this.#deviceFirst = deviceFirst && !widgetId;
    this.#addContainer = addContainer && !widgetId;
    if (this.#addContainer && services.widgetTreeSupported !== true) throw new Error('Widget-Verbund wird nicht unterstützt');
    this.#mode = widgetId ? 'edit' : 'add';
    this.#status = element('p');
    this.#status.setAttribute('role', 'status');
    this.#searchLabel = element('label', 'Suche ');
    this.#search = element('input');
    this.#search.type = 'search';
    this.#search.placeholder = 'Widget-Typ suchen …';
    this.#search.addEventListener('input', () => this.#render());
    this.#searchLabel.append(this.#search);
    this.#searchLabel.className = 'cms-widget-search';
    this.#list = element('div');
    this.#list.className = 'cms-widget-add-list';
    this.#host = element('div');
    this.#host.className = 'cms-widget-dialog-host';
    this.#close = element('button', 'Abbrechen');
    this.#close.className = 'cms-button cms-panel-close';
    this.#close.type = 'button';
    this.#close.addEventListener('click', () => {
      if ((this.#busy && !this.#deviceFirst) || this.#session || this.#closed) return;
      const outcome = { requiresReload: this.#requiresReload };
      this.close();
      this.#onClose(outcome);
    });
    const footer = element('div');
    footer.className = 'cms-panel-footer';
    footer.append(this.#close);
    const heading = this.#addContainer ? 'Container hinzufügen' : this.#deviceFirst ? 'Gerät zur Seite hinzufügen'
      : this.#mode === 'edit' ? 'Widget bearbeiten' : 'Widget hinzufügen';
    const hint = this.#mode === 'edit'
      ? 'Änderungen werden als Entwurf gespeichert.'
      : this.#deviceFirst ? 'Zuerst ein Gerät wählen, danach ein passendes Widget. Gespeichert wird nur im Entwurf.'
        : 'Widget-Typ wählen; das neue Widget wird als Entwurf gespeichert.';
    this.#deviceChoice = element('button', 'Gerät auswählen …');
    this.#deviceChoice.type = 'button';
    this.#deviceChoice.className = 'cms-button cms-device-first-choice';
    this.#deviceChoice.hidden = !this.#deviceFirst;
    this.#deviceChoice.addEventListener('click', () => this.#pickDevice());
    this.#showAllChoice = element('button', 'Alle Widget-Typen anzeigen');
    this.#showAllChoice.type = 'button';
    this.#showAllChoice.className = 'cms-button cms-device-first-all';
    this.#showAllChoice.hidden = !this.#deviceFirst;
    this.#showAllChoice.setAttribute('aria-pressed', 'false');
    this.#showAllChoice.addEventListener('click', () => {
      this.#showAllWidgets = !this.#showAllWidgets;
      this.#showAllChoice.setAttribute('aria-pressed', String(this.#showAllWidgets));
      this.#showAllChoice.textContent = this.#showAllWidgets ? 'Nur passende Widget-Typen anzeigen' : 'Alle Widget-Typen anzeigen';
      this.#render();
    });
    if (this.#mode === 'edit' || this.#addContainer) {
      this.#searchLabel.hidden = true;
      this.#list.hidden = true;
    }
    root.append(element('h2', heading), element('p', hint),
      ...(this.#deviceFirst ? [this.#deviceChoice, this.#showAllChoice] : []),
      this.#status, this.#searchLabel, this.#list, this.#host, footer);
    this.#render();
    if (this.#deviceFirst) this.#pickDevice();
    if (widgetId) {
      const widget = page.widgets.find((entry) => entry.id === widgetId);
      if (!widget) throw new Error('Unbekanntes Widget');
      this.#open(widget);
    }
    if (this.#addContainer) this.#open(this.#newWidget('fhem-container'), 'create');
  }

  #render() {
    this.#list.replaceChildren();
    if (this.#mode === 'edit') return;
    const query = this.#search.value.trim().toLowerCase();
    let matches = 0;
    for (const [type, name] of [...WIDGET_TYPES].sort((a, b) => a[1].localeCompare(b[1], 'de'))) {
      if (type === 'fhem-container') continue;
      if (this.#deviceFirst && (!this.#selectedDevice || (!this.#showAllWidgets && !this.#suggestions.has(type)))) continue;
      if (query && !name.toLowerCase().includes(query)) continue;
      matches += 1;
      const button = element('button', name);
      button.className = 'cms-button cms-widget-choice';
      button.type = 'button';
      button.addEventListener('click', () => {
        if (this.#closed || this.#busy || this.#session || this.#requiresReload) return;
        try {
          this.#open(this.#newWidget(type), 'create');
        } catch (error) {
          this.#status.setAttribute('data-error', '');
          this.#status.textContent = `Widget kann nicht angelegt werden: ${error.message || String(error)}`;
        }
      });
      const card = element('div');
      card.className = 'cms-widget-choice-card';
      const preview = element('button');
      preview.type = 'button';
      preview.className = 'cms-widget-preview-button';
      preview.setAttribute('aria-label', `Vorschau für ${name} vergrößern`);
      const stage = element('span');
      stage.className = 'cms-widget-preview-stage';
      stage.append(createWidgetPreview(type, name).element);
      preview.append(stage);
      preview.addEventListener('click', () => this.#showPreview(type, name));
      card.append(button, preview);
      this.#list.append(card);
    }
    if (!matches) this.#list.append(element('p', this.#deviceFirst && !this.#selectedDevice
      ? 'Bitte zuerst ein Gerät auswählen.' : 'Kein Widget-Typ gefunden.'));
  }

  #showPreview(type, name) {
    if (this.#closed || this.#busy || this.#session) return;
    const dialog = element('dialog');
    dialog.className = 'cms-widget-preview-dialog';
    dialog.setAttribute('aria-label', `Vorschau: ${name}`);
    const title = element('h2', name);
    const {element: widget, description} = createWidgetPreview(type, name);
    const preview = element('div');
    preview.className = 'cms-widget-preview-large';
    const stage = element('div');
    stage.className = 'cms-widget-preview-stage';
    stage.append(widget);
    preview.append(stage);
    const close = element('button', 'Schließen');
    close.type = 'button';
    close.className = 'cms-button';
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    dialog.append(title, preview, element('p', description), close);
    this.#root.append(dialog);
    showCmsModal(dialog);
  }

  async #pickDevice() {
    if (this.#closed || this.#busy || this.#session) return;
    this.#busy = true;
    this.#deviceChoice.disabled = true;
    this.#close.disabled = true;
    this.#list.inert = true;
    this.#search.disabled = true;
    this.#status.removeAttribute('data-error');
    this.#status.textContent = 'Gerät auswählen …';
    try {
      const device = await openDevicePicker({ services: this.#services,
        title: 'Gerät zur Seite hinzufügen', accept: (entry) => isValidName(entry.name),
        signal: this.#pickerAbort.signal });
      if (this.#closed) return;
      if (!device) {
        this.#status.textContent = 'Geräteauswahl abgebrochen.';
        return;
      }
      this.#selectedDevice = device;
      this.#deviceChoice.textContent = `Gerät ändern: ${device.alias || device.name}`;
      const devices = await this.#services.listAllDevices();
      if (this.#closed) return;
      this.#suggestions = deviceWidgetSuggestions(device, devices);
      this.#status.textContent = 'Passende Widgets werden geprüft …';
      this.#close.disabled = false;
      this.#render();
      let logInfo = null;
      let warning = '';
      if (Object.values(device.readings || {}).some((value) =>
        String(value).trim() !== '' && Number.isFinite(Number(value)))) {
        try {
          logInfo = await this.#services.logReadings(device.name, 'auto');
          if (!logInfo.readings.length) {
            warning = 'Keine Daten zum Device vorhanden: keine geloggten Readings. Diagrammvorschlag nicht verfügbar.';
          }
        } catch (error) {
          warning = `Verlaufsprüfung fehlgeschlagen: ${error.message || String(error)}. Diagrammvorschlag nicht verfügbar.`;
        }
      }
      if (this.#closed) return;
      this.#suggestions = deviceWidgetSuggestions(device, devices, logInfo);
      this.#render();
      if (warning) this.#status.setAttribute('data-error', '');
      this.#status.textContent = warning || `Passende Widgets für ${device.name}. Alle Vorgaben bleiben im Widgetdialog änderbar.`;
    } catch (error) {
      if (this.#closed) return;
      this.#suggestions.clear();
      this.#selectedDevice = null;
      this.#render();
      this.#status.setAttribute('data-error', '');
      this.#status.textContent = `Gerät konnte nicht vorbereitet werden: ${error.message || String(error)}`;
    } finally {
      this.#busy = false;
      this.#deviceChoice.disabled = false;
      this.#close.disabled = false;
      this.#list.inert = false;
      this.#search.disabled = false;
    }
  }

  #newWidget(type) {
    const specification = WIDGET_TYPES.find((entry) => entry[0] === type);
    if (!specification) throw new Error('Unbekannter Widget-Typ');
    const config = this.#state.draft || this.#state.live;
    const page = config.pages.find((entry) => entry.id === this.#page);
    if (page.widgets.length >= 200) throw new Error('Die Seite enthält bereits 200 Widgets');
    const [, , prefix, w, h, fields] = specification;
    const ids = widgetIds(config);
    let number = 1;
    while (ids.has(`${prefix}${number}`)) number += 1;
    const row = Math.max(Number(config.navigation.grid.row) + Number(config.navigation.grid.h),
      ...page.widgets.filter(widget => widget.grid).map((widget) => Number(widget.grid.row) + Number(widget.grid.h)));
    const scale = Number(config.settings.gridColumns) / 12;
    const storedType = ['contact-card', 'battery-card', 'device-status-card', 'climate-card'].includes(type)
      ? 'smart-card' : type === 'light-card' ? 'fhem-switch' : type;
    const widget = { id: `${prefix}${number}`, type: storedType, ...structuredClone(fields),
      ...(this.#deviceFirst && this.#selectedDevice && type === 'thermostat'
        ? {device: this.#selectedDevice.name} : {}),
      ...(this.#deviceFirst && this.#suggestions.has(type) ? structuredClone(this.#suggestions.get(type)) : {}),
      grid: { col: 1, row, w: w * scale, h: h * scale } };
    if (type === 'fhem-link') widget.links = [{ id: 'link1', kind: 'internal', page: page.id,
      text: page.title, showText: true, textPosition: 'overlay', target: 'self',
      grid: { col: 1, row: 1, w: 4, h: 3 } }];
    if (isFreeform(page)) {
      widget.rect = freeformStartRect({}, page.widgets.length, page.canvas, Number(config.settings.gridColumns));
      if (page.renderAsPins === true && widget.type !== 'fhem-container') {
        centerNewPin(widget, page.canvas);
      } else {
        widget.rect = centeredFreeformRect(widget.rect, page.canvas);
      }
      delete widget.grid;
    } else {
      widget.grid = centeredGridPlacement(widget.grid, Number(config.settings.gridColumns),
        config.navigation.grid, page.widgets, config.settings.pageCanvas);
    }
    const candidate = structuredClone(config);
    if (storedType === 'fhem-container') candidate.schemaVersion = 7;
    candidate.pages.find((entry) => entry.id === this.#page).widgets.push(widget);
    schema5GridItems(candidate, this.#page);
    return widget;
  }

  async #open(widget, action = 'update') {
    if (this.#closed || this.#busy || this.#session || this.#requiresReload) return;
    let session;
    try {
      session = new Schema5WidgetSession({ controller: this.#controller, pageId: this.#page,
        token: this.#state.token, widget, action });
      this.#session = session;
      this.#list.inert = true;
      this.#deviceChoice.disabled = true;
      this.#close.disabled = true;
      this.#status.textContent = 'Widgetdialog wird geöffnet …';
      const rejectCommand = async () => { throw new Error('Geräteaktionen sind im Widgetdialog gesperrt'); };
      const services = session.services({ ...this.#services, setCommand: rejectCommand, setTarget: rejectCommand });
      if (widget.type === 'smart-card' || widget.type === 'fhem-switch' && widget.variant === 'light') {
        const pageCard = [...this.#root.ownerDocument.querySelectorAll('cms-sensor-card,cms-light-card')]
          .find(element => element.config?.id === widget.id && !element.closest('dialog')
            && element.offsetWidth && element.offsetHeight);
        if (pageCard) {
          const style = getComputedStyle(pageCard);
          const variables = {};
          for (let index = 0; index < style.length; index++) {
            const name = style[index];
            if (name.startsWith('--cms-')) variables[name] = style.getPropertyValue(name);
          }
          services.sensorPreviewPresentation = {
            width: pageCard.offsetWidth, height: pageCard.offsetHeight,
            variables, source: pageCard,
          };
        }
      }
      services.pages = (this.#state.draft || this.#state.live).pages.map(({ id, title }) => ({ id, title }));
      const page = (this.#state.draft || this.#state.live).pages.find(entry => entry.id === this.#page);
      let forceCard;
      let pinReadings;
      let subtitleInput;
      let placementSelect;
      let placementOrder;
      let sizeEnabled;
      let sizeWidth;
      let sizeHeight;
      let phonePortraitHidden;
      let phonePortraitOrder;
      let disposePreview;
      let visibility = widget.visibility ? structuredClone(widget.visibility) : null;
      let conditionPending = false;
      const conditionAbort = new AbortController();
      const invoke = (name) => async (...args) => {
        if (this.#closed || this.#busy || conditionPending) throw new Error('Widget-Bearbeitung ist nicht mehr aktiv');
        if (['previewWidget', 'saveWidget'].includes(name)) {
          args[0] = {...args[0]};
          if (subtitleInput) {
            const subtitle = subtitleInput.value.trim();
            if (subtitle.length > 64 || /[\u0000-\u001f\u007f]/.test(subtitle)) {
              throw new Error('Der Untertitel ist ungültig (max. 64 Zeichen, keine Steuerzeichen)');
            }
            if (subtitle) args[0].subtitle = subtitle;
            else delete args[0].subtitle;
          }
          if (visibility) args[0].visibility = structuredClone(visibility);
          else delete args[0].visibility;
          if (placementSelect) {
            if (placementSelect.value) {
              const [parent, slot] = placementSelect.value.split('|');
              args[0].placement = {parent, slot, order:Number(placementOrder.value)};
              if (sizeEnabled.checked) {
                args[0].placement.size = {width:Number(sizeWidth.value), height:Number(sizeHeight.value)};
                if (widget.placement?.position && widget.placement.parent === parent && widget.placement.slot === slot) {
                  args[0].placement.position = structuredClone(widget.placement.position);
                }
              }
            } else if (widget.placement?.parent) {
              args[0].placement = null;
            }
            const responsive = args[0].responsive && typeof args[0].responsive === 'object'
              ? structuredClone(args[0].responsive) : {};
            const phone = responsive.phonePortrait && typeof responsive.phonePortrait === 'object'
              ? responsive.phonePortrait : {};
            if (phonePortraitHidden.checked) phone.hidden = true;
            else delete phone.hidden;
            if (phonePortraitOrder.value !== '' && (placementSelect.value || !widget.placement?.parent)) {
              phone.order = Number(phonePortraitOrder.value);
            }
            else delete phone.order;
            if (Object.keys(phone).length) responsive.phonePortrait = phone;
            else delete responsive.phonePortrait;
            args[0].responsive = Object.keys(responsive).length ? responsive : null;
          }
        }
        if (pinReadings && ['previewWidget', 'saveWidget'].includes(name)) args[0] = pinReadings.apply(args[0]);
        if (forceCard && ['previewWidget', 'saveWidget'].includes(name)
          && (forceCard.checked !== pinKeepsCard(widget) || Object.hasOwn(widget, 'forceCard'))) {
          args[0] = {...args[0], forceCard: forceCard.checked};
        }
        this.#busy = true;
        const dialog = item.shadowRoot.querySelector('[data-dialog]');
        const form = dialog?.querySelector('form');
        if (form) form.inert = true;
        try {
          return await services[name](...args);
        } finally {
          this.#busy = false;
          if (form) form.inert = false;
        }
      };
      const item = this.#createElement(session.widget, {
        ...services, previewWidget: invoke('previewWidget'),
        saveWidget: invoke('saveWidget'), deleteWidget: invoke('deleteWidget'),
      }, new Map(), false);
      this.#host.append(item);
      if (item.updateComplete) await item.updateComplete;
      const dialog = item.shadowRoot?.querySelector('[data-dialog]');
      const tile = item.shadowRoot?.querySelector('article');
      if (!dialog || !tile || typeof item.openConfig !== 'function') {
        throw new Error('Widget unterstützt keinen Konfigurationsdialog');
      }
      tile.inert = true;
      tile.hidden = true;
      tile.style.display = 'none';
      dialog.addEventListener('cancel', (event) => {
        if (this.#busy) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      }, true);
      dialog.addEventListener('close', () => {
        if (!this.#busy) session.close();
      });
      session.completion.then((outcome) => {
        conditionAbort.abort();
        disposePreview?.();
        pinReadings?.destroy();
        this.#finish(session, outcome);
      });
      const opening = item.openConfig({ isNew: action === 'create' });
      const opened = dialog.open;
      await opening;
      if (this.#closed || this.#session !== session) return;
      if (opened && !dialog.open) {
        session.close();
        return;
      }
      if (!dialog.open) throw new Error('Widgetdialog wurde nicht geöffnet');
      if (!usesNativeSubtitle(widget.type)) {
        const form = dialog.querySelector('form');
        const label = element('label', 'Untertitel (optional)');
        subtitleInput = element('input');
        subtitleInput.name = 'subtitle';
        subtitleInput.maxLength = 64;
        subtitleInput.autocomplete = 'off';
        subtitleInput.value = widget.subtitle || '';
        label.append(subtitleInput);
        const title = form.querySelector('[name="title"]')?.closest('label');
        if (title) title.after(label);
        else (form.querySelector('.config-group-fields') || form).prepend(label);
      }
      if (widget.type !== 'smart-card' && !(widget.type === 'fhem-switch' && widget.variant === 'light')) {
        try {
          disposePreview = mountWidgetDialogPreview(item, widget, services, subtitleInput);
        } catch (error) {
          const warning = element('p', `Vorschau konnte nicht geöffnet werden: ${error.message || String(error)}`);
          warning.setAttribute('role', 'alert');
          dialog.append(warning);
        }
      }
      const conditionRow = element('div');
      conditionRow.style.display = 'flex';
      conditionRow.style.flexWrap = 'wrap';
      conditionRow.style.gap = '.5rem';
      const conditionButton = element('button');
      conditionButton.type = 'button';
      conditionButton.setAttribute('data-widget-condition', '');
      const removeCondition = element('button', 'Bedingung entfernen');
      removeCondition.type = 'button';
      const updateCondition = () => {
        conditionButton.textContent = visibility ? 'Sichtbarkeitsbedingung bearbeiten' : 'Sichtbarkeitsbedingung hinzufügen';
        removeCondition.hidden = !visibility;
      };
      conditionButton.addEventListener('click', async () => {
        if (conditionPending || this.#busy) return;
        conditionPending = true;
        conditionButton.disabled = true;
        try {
          const result = await openConditionWizard({services, initial:visibility, allowMode:true, signal:conditionAbort.signal});
          if (result && !conditionAbort.signal.aborted) visibility = result;
          updateCondition();
        } catch (error) {
          const message = `Bedingung konnte nicht geöffnet werden: ${error.message || String(error)}`;
          const dialogError = dialog.querySelector('[data-dialog-error], [data-error], [role="alert"]');
          if (dialogError) dialogError.textContent = message;
          else {
            this.#status.setAttribute('data-error', '');
            this.#status.textContent = message;
          }
        } finally {
          conditionPending = false;
          conditionButton.disabled = false;
        }
      });
      removeCondition.addEventListener('click', () => { visibility = null; updateCondition(); });
      updateCondition();
      conditionRow.append(conditionButton, removeCondition);
      const widgetForm = dialog.querySelector('form');
      if (this.#services.widgetTreeSupported === true) {
        const tree = createWidgetTree(page.widgets);
        placementSelect = element('select');
        placementSelect.setAttribute('data-widget-parent', '');
        Object.assign(placementSelect.style, {
          width:'100%', minWidth:'0', minHeight:'48px', padding:'.5rem',
          border:'1px solid var(--cms-border, #43564a)', borderRadius:'.5rem',
          color:'var(--cms-text, inherit)', background:'var(--cms-bg, #17211d)', font:'inherit',
        });
        const rootOption = element('option', 'Seitenfläche (Hauptebene)');
        rootOption.value = '';
        placementSelect.append(rootOption);
        for (const parent of page.widgets.filter(entry => entry.type === 'fhem-container')) {
          let ancestor = tree.nodes.get(parent.id);
          let containsWidget = false;
          while (ancestor) {
            if (ancestor.widget.id === widget.id) {
              containsWidget = true;
              break;
            }
            ancestor = tree.nodes.get(ancestor.widget.placement?.parent);
          }
          if (containsWidget) continue;
          for (const slot of widgetSlots(parent.type)) {
            const option = element('option', `${parent.title || parent.id} — ${slot.label}`);
            option.value = `${parent.id}|${slot.id}`;
            placementSelect.append(option);
          }
        }
        if (widget.placement?.parent && widget.placement?.slot) {
          placementSelect.value = `${widget.placement.parent}|${widget.placement.slot}`;
        }
        placementOrder = element('input');
        placementOrder.type = 'number';
        placementOrder.min = '0';
        placementOrder.max = '1000000';
        placementOrder.step = '1';
        placementOrder.value = String(Math.max(0, widget.placement?.order ?? (widget.placement?.parent
          ? tree.children(widget.placement.parent, widget.placement.slot)
            .findIndex(child => child.widget.id === widget.id)
          : 0)));
        placementOrder.disabled = !placementSelect.value;
        placementSelect.addEventListener('change', () => {
          placementOrder.disabled = !placementSelect.value;
          phonePortraitOrder.disabled = !placementSelect.value;
          if (!placementSelect.value) return;
          const [parent, slot] = placementSelect.value.split('|');
          placementOrder.value = String(tree.children(parent, slot).length);
          placementOrder.disabled = false;
        });
        const placementLabel = element('label', 'Inhaltsfläche');
        placementLabel.append(placementSelect);
        const orderLabel = element('label', 'Reihenfolge in der Inhaltsfläche');
        orderLabel.append(placementOrder);
        sizeEnabled = element('input');
        sizeEnabled.type = 'checkbox';
        sizeEnabled.checked = Boolean(widget.placement?.size);
        const sizeLabel = element('label', widget.placement?.position
          ? 'Größe im Container festlegen (beim Deaktivieren entfällt die freie Position)'
          : 'Größe im Container festlegen');
        sizeLabel.prepend(sizeEnabled);
        sizeWidth = element('input');
        sizeWidth.type = 'number';
        sizeWidth.min = '1';
        sizeWidth.max = '12';
        sizeWidth.step = '1';
        sizeWidth.value = String(widget.placement?.size?.width ?? 12);
        const widthLabel = element('label', 'Breite (Spalten von 12)');
        widthLabel.append(sizeWidth);
        sizeHeight = element('input');
        sizeHeight.type = 'number';
        sizeHeight.min = '40';
        sizeHeight.max = '2000';
        sizeHeight.step = '1';
        sizeHeight.value = String(widget.placement?.size?.height ?? 240);
        const heightLabel = element('label', 'Höhe im Container (px)');
        heightLabel.append(sizeHeight);
        const updateSize = () => {
          for (const label of [orderLabel, sizeLabel, widthLabel, heightLabel]) {
            label.hidden = !placementSelect.value;
            label.style.display = label.hidden ? 'none' : '';
          }
          sizeEnabled.disabled = !placementSelect.value;
          sizeWidth.disabled = sizeHeight.disabled = !placementSelect.value || !sizeEnabled.checked;
        };
        sizeEnabled.addEventListener('change', updateSize);
        placementSelect.addEventListener('change', updateSize);
        updateSize();
        phonePortraitHidden = element('input');
        phonePortraitHidden.type = 'checkbox';
        phonePortraitHidden.checked = widget.responsive?.phonePortrait?.hidden === true;
        phonePortraitHidden.setAttribute('data-phone-portrait-hidden', '');
        Object.assign(phonePortraitHidden.style, {width:'22px', height:'22px', flex:'none', margin:'0'});
        phonePortraitOrder = element('input');
        phonePortraitOrder.type = 'number';
        phonePortraitOrder.min = '0';
        phonePortraitOrder.max = '1000000';
        phonePortraitOrder.step = '1';
        phonePortraitOrder.value = widget.responsive?.phonePortrait?.order ?? '';
        phonePortraitOrder.disabled = !placementSelect.value;
        const phoneOrderLabel = element('label', 'Reihenfolge im Smartphone-Hochformat (optional)');
        phoneOrderLabel.append(phonePortraitOrder);
        const updatePhoneOrder = () => {
          phoneOrderLabel.hidden = !placementSelect.value;
          phoneOrderLabel.style.display = phoneOrderLabel.hidden ? 'none' : '';
        };
        placementSelect.addEventListener('change', updatePhoneOrder);
        updatePhoneOrder();
        const responsiveLabel = element('label', 'Im Hochformat auf dem Smartphone ausblenden');
        Object.assign(responsiveLabel.style, {display:'flex', alignItems:'center', gap:'.5rem'});
        responsiveLabel.prepend(phonePortraitHidden);
        widgetForm.insertBefore(placementLabel, widgetForm.querySelector(':scope > .actions'));
        widgetForm.insertBefore(orderLabel, widgetForm.querySelector(':scope > .actions'));
        widgetForm.insertBefore(sizeLabel, widgetForm.querySelector(':scope > .actions'));
        widgetForm.insertBefore(widthLabel, widgetForm.querySelector(':scope > .actions'));
        widgetForm.insertBefore(heightLabel, widgetForm.querySelector(':scope > .actions'));
        widgetForm.insertBefore(responsiveLabel, widgetForm.querySelector(':scope > .actions'));
        widgetForm.insertBefore(phoneOrderLabel, widgetForm.querySelector(':scope > .actions'));
      }
      widgetForm.insertBefore(conditionRow, widgetForm.querySelector(':scope > .actions'));
      if (page.renderAsPins === true && widget.type !== 'fhem-container') {
        pinReadings = mountPinReadingOptions(dialog, widget, services);
        const label = element('label', 'Nicht als Pin darstellen (normale Kachel behalten) ');
        forceCard = element('input');
        forceCard.type = 'checkbox';
        forceCard.checked = pinKeepsCard(widget);
        forceCard.setAttribute('data-force-card', '');
        label.style.display = 'flex';
        label.style.alignItems = 'center';
        label.style.gap = '.5rem';
        forceCard.style.width = '1.2rem';
        forceCard.style.height = '1.2rem';
        forceCard.style.flex = 'none';
        forceCard.style.margin = '0';
        label.append(forceCard);
        const form = dialog.querySelector('form');
        form.insertBefore(label, form.querySelector('.actions'));
      }
      this.#root.setAttribute('data-widget-open', '');
      this.#status.textContent = '';
    } catch (error) {
      if (this.#closed) return;
      if (session) session.close();
      this.#session = null;
      this.#root.removeAttribute('data-widget-open');
      this.#host.replaceChildren();
      this.#list.inert = true;
      this.#requiresReload = true;
      this.#close.disabled = false;
      this.#deviceChoice.disabled = true;
      this.#status.setAttribute('data-error', '');
      this.#status.textContent = `Widgetdialog fehlgeschlagen: ${error.message || String(error)}. Bitte Zustand erneut laden.`;
    }
  }

  #finish(session, outcome) {
    if (this.#closed || this.#session !== session) return;
    this.#session = null;
    this.#root.removeAttribute('data-widget-open');
    this.#host.replaceChildren();
    this.#close.disabled = false;
    this.#deviceChoice.disabled = false;
    if (outcome.error) {
      this.#requiresReload = true;
      this.#list.inert = true;
      this.#status.setAttribute('data-error', '');
      this.#status.textContent = `Änderung nicht bestätigt: ${outcome.error.message || String(outcome.error)}. Bitte Zustand erneut laden.`;
      return;
    }
    if (outcome.state || this.#mode === 'edit' || this.#addContainer) {
      // Gespeichert oder Direktbearbeitung beendet: Dialog schließen, Editor zeigt den Stand.
      const result = { requiresReload: false };
      this.close();
      this.#onClose(result);
      return;
    }
    this.#render();
    this.#list.inert = false;
    this.#status.removeAttribute('data-error');
    this.#status.textContent = 'Widgetdialog abgebrochen.';
  }

  suspend() {
    this.close();
  }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    this.#pickerAbort.abort();
    if (this.#session) this.#session.close();
    this.#session = null;
    this.#root.removeAttribute('data-widget-open');
    this.#root.replaceChildren();
  }
}
