import { createWidgetElement, dataFor, groupSnapshots, isLiveWidget } from './widget-factory.js';
import { attachThermostatBatterySources } from './condition-snapshots.js';
import { WIDGET_PREVIEWS } from './widget-preview.js';

export function mountWidgetDialogPreview(item, widget, services, subtitleInput) {
  const dialog = item.shadowRoot.querySelector('[data-dialog]');
  const form = dialog.querySelector('form');
  const doc = dialog.ownerDocument;
  const section = doc.createElement('section');
  section.className = 'cms-dialog-widget-preview';
  section.setAttribute('aria-label', 'Widget-Vorschau');
  dialog.setAttribute('data-has-widget-preview','');
  const title = doc.createElement('strong');
  title.textContent = 'Vorschau';
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  const stage = doc.createElement('div');
  stage.className = 'cms-dialog-widget-preview-stage';
  section.append(title, status, stage);
  const previewType = widget.type === 'smart-card'
    ? ({contact:'contact-card',battery:'battery-card','device-status':'device-status-card',
      climate:'climate-card',cover:'cover-card'}[widget.variant] || 'smart-card')
    : widget.type === 'fhem-switch' && widget.variant === 'light' ? 'light-card' : widget.type;
  const variantPreview = widget.type === 'smart-card'
    ? Object.values(WIDGET_PREVIEWS).find(([,config]) => config?.variant === widget.variant) : null;
  const description = WIDGET_PREVIEWS[previewType]?.[0] || variantPreview?.[0] || WIDGET_PREVIEWS[widget.type]?.[0];
  if (description) {
    const help = doc.createElement('div');
    help.className = widget.type === 'thermostat'
      ? 'cms-widget-dialog-help cms-thermostat-preview-help' : 'cms-widget-dialog-help';
    const heading = doc.createElement('strong');
    heading.textContent = widget.type === 'thermostat' ? 'Thermostat' : 'Hinweise';
    const descriptionText = doc.createElement('p');
    descriptionText.textContent = description;
    help.append(heading,descriptionText);
    if (widget.type === 'fhem-solar-energy') {
      const sources = doc.createElement('p');
      sources.textContent = 'Unter Erzeugung jede Anlage mit ihrem Leistungs-Reading und optionaler Nennleistung in kWp anlegen. Die Anlagen werden zur PV-Gesamtleistung addiert; ein zusätzliches Gesamt-Reading würde doppelt zählen.';
      const consumers = doc.createElement('p');
      consumers.textContent = 'Hausverbrauch als Gesamtwert zuordnen oder aus der Bilanz berechnen. Einzelverbraucher können gemessen oder über Schaltzustand und feste Leistung erfasst werden. Die Zuordnung zum Hauptzähler verhindert Doppelzählungen.';
      const interaction = doc.createElement('p');
      interaction.textContent = 'Ein Klick auf die PV- oder Hausverbrauchsanzeige klappt die zugehörigen Einzelanlagen beziehungsweise Verbraucher auf. Darstellung, Ertragskarten und optionale Historie lassen sich unabhängig konfigurieren.';
      help.append(sources, consumers, interaction);
    }
    if (widget.type === 'thermostat') {
      const sources = doc.createElement('p');
      sources.textContent = 'Standard verwendet erkannte Quellen. Unter Erweitert können Sensoren, Ventile und Set-Befehle getrennten Devices zugeordnet und Ventile sortiert werden. Nur angebotene, passende Befehle werden zur Steuerung verwendet.';
      const documentation = doc.createElement('a');
      documentation.href = 'https://github.com/stapetz/fhem-cms/wiki/Thermostat-und-Steuerung#thermostat';
      documentation.target = '_blank';
      documentation.rel = 'noopener noreferrer';
      documentation.textContent = 'Dokumentation zum Thermostat';
      help.append(sources,documentation);
    }
    section.append(help);
  }
  const solarSources = widget.type === 'fhem-solar-energy'
    ? dialog.querySelector('[data-config-source-info]') : null;
  if (solarSources) section.append(solarSources);
  const style = doc.createElement('style');
  style.textContent = `
    dialog[data-has-widget-preview][open] { display:grid; grid-template-columns:minmax(0,1fr) minmax(18rem,.85fr);
      grid-template-rows:minmax(0,1fr); align-items:stretch; gap:1rem; width:min(96vw,1100px); max-width:none;
      height:min(90dvh,820px); max-height:90dvh; overflow:hidden; padding:1rem; }
    dialog[data-has-widget-preview] > form { grid-column:1; grid-row:1; min-width:0; min-height:0;
      max-height:100%; overflow-y:auto; overscroll-behavior:contain; }
    .cms-dialog-widget-preview { position:sticky; grid-column:2; grid-row:1; top:0; bottom:auto; z-index:3;
      display:grid; align-content:start; gap:.5rem; min-width:0; margin-top:3.75rem;
      max-height:calc(100% - 3.75rem); overflow:auto; padding:.5rem; background:var(--cms-bg,#17211d); }
    .cms-dialog-widget-preview p { margin: 0; font-size: .82rem; }
    .cms-dialog-widget-preview-stage { width:min(100%,440px); max-width:100%; height:340px; max-height:40dvh; overflow:hidden; }
    .cms-dialog-widget-preview-stage > * { display: block; transform-origin: top left; }
    dialog[data-thermostat-layout][open] { grid-template-columns:minmax(0,1fr) minmax(0,.9fr); }
    dialog[data-thermostat-layout] .cms-dialog-widget-preview { margin-top:3.75rem; padding:.5rem; }
    .cms-widget-dialog-help { min-width:0; display:grid; gap:.5rem; }
    .cms-widget-dialog-help p { margin:0; line-height:1.4; }
    .cms-widget-dialog-help a { color:var(--cms-accent, #8fd0a8); overflow-wrap:anywhere; }
    .cms-dialog-widget-preview [data-config-source-info] summary { cursor:pointer; min-height:48px;
      display:flex; align-items:center; gap:.5rem; font-weight:600; }
    .cms-dialog-widget-preview [data-config-source-info] summary::before { content:'▸'; }
    .cms-dialog-widget-preview [data-config-source-info][open] summary::before { content:'▾'; }
    @media (max-width: 800px) {
      dialog[data-has-widget-preview][open] { grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) auto;
        gap:.5rem; padding:.75rem; }
      dialog[data-has-widget-preview] > form { grid-column:1; grid-row:1; }
      .cms-dialog-widget-preview { position:static; grid-column:1; grid-row:2; margin-top:0; max-height:34dvh; overflow:auto; padding:.25rem; }
      .cms-dialog-widget-preview-stage { height:220px; max-height:24dvh; }
      dialog[data-thermostat-layout][open] { grid-template-columns:minmax(0,1fr); }
      dialog[data-thermostat-layout] .cms-dialog-widget-preview { margin-top:0; padding:.25rem; }
    }
  `;
  const previewServices = readOnlyWidgetServices(services);
  const source = [...doc.querySelectorAll('.cms-freeform-widget > *, .grid-stack-item-content > *')]
    .find(element => element.config?.id === widget.id && element.offsetWidth && element.offsetHeight);
  let loadedDevices = [];
  let dataError = '';
  let disposed = false;
  const snapshotsForItem = () => {
    const devices = [
      ...loadedDevices,
      ...(Array.isArray(item.devices) ? item.devices : []),
      ...(item.device?.name ? [item.device] : []),
    ];
    const sourceGroups = source?.groups || source?.snapshots || source?.snapshot;
    const snapshots = new Map();
    for (const device of devices) {
      if (device?.name) snapshots.set(device.name, [
        device, ...devices.filter(child => child.parent === device.name),
      ]);
    }
    if (sourceGroups instanceof Map) for (const [name, group] of sourceGroups) snapshots.set(name, group);
    if (Array.isArray(sourceGroups) && widget.device) snapshots.set(widget.device, sourceGroups);
    if (item.snapshot instanceof Map) for (const [name, group] of item.snapshot) snapshots.set(name, group);
    if (Array.isArray(item.snapshot) && item.snapshot.length && widget.device) snapshots.set(widget.device, item.snapshot);
    if (widget.type === 'thermostat') attachThermostatBatterySources(snapshots, [...snapshots.keys()], devices);
    return snapshots;
  };
  const snapshots = snapshotsForItem();
  const preview = createWidgetElement(widget, previewServices, snapshots, true);
  preview.inert = true;
  preview.setAttribute('aria-hidden', 'true');
  const width = source?.offsetWidth || 400;
  const height = source?.offsetHeight || 200;
  const valveCount = config => Object.keys(config?.readings || {}).filter(key => /^valve(?:[2-9]|1\d|20)?$/.test(key)).length;
  const valveColumns = Math.max(1, Math.floor(width / 224));
  const initialValveRows = Math.ceil(valveCount(widget) / valveColumns);
  const initialHumidity = Boolean(widget.readings?.humidity);
  const initialMode = Boolean(widget.readings?.mode);
  const initialBattery = Boolean(widget.readings?.battery);
  let previewHeight = height;
  let extraContentRows = 0;
  preview.style.width = `${width}px`;
  preview.style.height = `${height}px`;
  if (source) {
    const sourceStyle = doc.defaultView.getComputedStyle(source);
    for (let index = 0; index < sourceStyle.length; index++) {
      const name = sourceStyle[index];
      if (name.startsWith('--cms-')) preview.style.setProperty(name, sourceStyle.getPropertyValue(name));
    }
  }
  stage.append(preview);
  const resizePreview = stageWidth => {
    const scale = widget.type === 'thermostat'
      ? Math.min(stageWidth / width, Math.min(700, 340 + extraContentRows * 35) / previewHeight)
      : Math.min(1, stageWidth / width, 320 / previewHeight);
    stage.style.height = `${previewHeight * scale}px`;
    preview.style.transform = `scale(${scale})`;
  };
  const resize = new ResizeObserver(() => resizePreview(stage.clientWidth));
  resize.observe(dialog);
  dialog.append(style, section);
  const update = () => {
    let config;
    try {
      if (typeof item.collectWidgetForPreview === 'function') config = item.collectWidgetForPreview();
      else if (typeof item.collectWidget === 'function') config = item.collectWidget();
      else if (typeof item.collect === 'function') config = item.collect();
      else {
        config = widget;
        status.textContent = 'Vorschau des gespeicherten Standes; Änderungen werden nach dem Speichern sichtbar.';
      }
      if (config !== widget) status.textContent = dataError;
      config = {...config};
      if (subtitleInput) {
        const subtitle = subtitleInput.value.trim();
        if (subtitle) config.subtitle = subtitle;
        else delete config.subtitle;
      }
      if (widget.type === 'thermostat') {
        extraContentRows = Math.max(0, Math.ceil(valveCount(config) / valveColumns) - initialValveRows)
          + Number(!initialHumidity && Boolean(config.readings?.humidity))
          + Number(!initialMode && Boolean(config.readings?.mode))
          + Number(!initialBattery && Boolean(config.readings?.battery));
        previewHeight = height + extraContentRows * 50;
        preview.style.height = `${previewHeight}px`;
        resizePreview(stage.clientWidth);
      }
      preview.config = config;
      if ('data' in preview) preview.data = dataFor(config, snapshotsForItem());
    } catch (error) {
      status.textContent = `Vorschau: ${error.message || String(error)}`;
    }
  };
  let pending;
  const scheduleUpdate = event => {
    clearTimeout(pending);
    if (widget.type === 'fhem-solar-energy' && event?.target?.name === 'layoutVariant') update();
    else pending = setTimeout(update, 150);
  };
  const pickerChange = event => {
    const path = event.composedPath();
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    if (path.some(node => node?.tagName === 'DIALOG' && node !== dialog)) scheduleUpdate();
  };
  form.addEventListener('input', scheduleUpdate);
  form.addEventListener('change', scheduleUpdate);
  form.addEventListener('click', scheduleUpdate);
  form.addEventListener('cms-widget-preview-change', scheduleUpdate);
  doc.addEventListener('click', pickerChange, true);
  doc.addEventListener('keydown', pickerChange, true);
  update();
  let sourceSnapshot = source?.groups || source?.snapshots || source?.snapshot;
  const liveTimer = source && isLiveWidget(widget) ? setInterval(() => {
    const current = source.groups || source.snapshots || source.snapshot;
    if (current === sourceSnapshot) return;
    sourceSnapshot = current;
    try {
      if ('data' in preview) preview.data = dataFor(preview.config, snapshotsForItem());
    } catch (error) {
      status.textContent = `Vorschau: ${error.message || String(error)}`;
    }
  }, 1000) : null;
  if ((isLiveWidget(widget) || widget.type === 'text') && typeof services.listAllDevices === 'function') {
    Promise.resolve().then(() => services.listAllDevices()).then(devices => {
      if (disposed) return;
      if (!Array.isArray(devices)) throw new Error('Ungültige Geräteliste');
      loadedDevices = devices;
      dataError = '';
      update();
    }).catch(error => {
      if (disposed) return;
      dataError = `Gerätedaten für Vorschau nicht verfügbar: ${error.message || String(error)}`;
      update();
    });
  }
  return () => {
    disposed = true;
    clearTimeout(pending);
    clearInterval(liveTimer);
    resize.disconnect();
    form.removeEventListener('input', scheduleUpdate);
    form.removeEventListener('change', scheduleUpdate);
    form.removeEventListener('click', scheduleUpdate);
    form.removeEventListener('cms-widget-preview-change', scheduleUpdate);
    doc.removeEventListener('click', pickerChange, true);
    doc.removeEventListener('keydown', pickerChange, true);
    if (solarSources) dialog.append(solarSources);
    section.remove();
    style.remove();
    dialog.removeAttribute('data-has-widget-preview');
  };
}

export function readOnlyWidgetServices(services) {
  const reject = async () => { throw new Error('Geräteaktionen sind in der Vorschau gesperrt'); };
  const readServices = ['pages', 'iconUrl', 'listDevices', 'listAllDevices', 'listIcons',
    'systemMonitorDevices', 'systemLogSizes', 'conditionSnapshots', 'logReadings', 'logDevices',
    'history', 'weather', 'weatherGeocode', 'weatherDevices', 'weatherStations', 'weatherTemperature'];
  const previewServices = Object.fromEntries(readServices
    .filter(name => services[name] !== undefined).map(name => [name, services[name]]));
  Object.assign(previewServices, {setCommand: reject, setTarget: reject, saveWidget: reject,
    deleteWidget: reject, previewWidget: reject, savePopupSettings: reject, openPageModal: reject});
  if (typeof services.assetAction === 'function') {
    previewServices.assetAction = request => {
      if (!request || request.op !== 'list' || Object.keys(request).length !== 1) {
        throw new Error('Assetänderungen sind in der Vorschau gesperrt');
      }
      return services.assetAction(request);
    };
  }
  if (typeof services.listSlideshowAssets === 'function') {
    previewServices.listSlideshowAssets = () => services.listSlideshowAssets();
  }
  return previewServices;
}

export function mountWizardDevicePreview({container, widgets, devices, registry, services, theme}) {
  const doc = container.ownerDocument;
  const safeServices = readOnlyWidgetServices(services);
  const snapshots = groupSnapshots(devices.map(device => device.name), devices);
  const observers = [];
  const mounts = [];
  const dispose = () => {
    for (const observer of observers) observer.disconnect();
    for (const stage of mounts) stage.remove();
  };
  container.setAttribute('data-cms-theme', theme || 'dark');
  const entries = widgets.map(suggestion => {
    const adapter = registry.require(suggestion.type);
    const geometry = adapter.bento(suggestion);
    const width = Math.max(400, geometry.minWidth || 0);
    const height = Math.max(200, geometry.height || geometry.minHeight || 0);
    return {suggestion,adapter,width,height,fields:registry.fields(suggestion.type,suggestion)};
  });
  try {
    for (const [index, {suggestion,adapter,width,height,fields}] of entries.entries()) {
      const stage = doc.createElement('div');
      stage.className = 'cms-setup-wizard-device-stage';
      const widget = {...fields,
        id:`wizard-device-preview-${index}`,type:suggestion.type,
        ...(adapter.titleField === false ? {} : {title:suggestion.title}),
        grid:{col:1,row:1,w:6,h:adapter.gridHeight(suggestion)}};
      const preview = createWidgetElement(widget, safeServices, snapshots, true);
      preview.inert = true;
      preview.setAttribute('aria-hidden', 'true');
      preview.style.width = `${width}px`;
      preview.style.height = `${height}px`;
      const resize = new ResizeObserver(entries => {
        const scale = Math.min(1, entries[0].contentRect.width / width);
        stage.style.height = `${height * scale}px`;
        preview.style.transform = `scale(${scale})`;
      });
      const mount = () => {
        stage.replaceChildren(preview);
        resize.observe(stage);
      };
      container.append(stage);
      mounts.push(stage);
      observers.push(resize);
      const visibility = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        visibility.disconnect();
        mount();
      });
      visibility.observe(stage);
      observers.push(visibility);
      stage.style.minHeight = '100px';
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return dispose;
}
