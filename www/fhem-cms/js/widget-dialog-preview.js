import { createWidgetElement, dataFor, groupSnapshots, isLiveWidget } from './widget-factory.js';
import { attachThermostatBatterySources } from './condition-snapshots.js';

export function mountWidgetDialogPreview(item, widget, services, subtitleInput) {
  const dialog = item.shadowRoot.querySelector('[data-dialog]');
  const form = dialog.querySelector('form');
  const doc = dialog.ownerDocument;
  const section = doc.createElement('section');
  section.className = 'cms-dialog-widget-preview';
  section.setAttribute('aria-label', 'Widget-Vorschau');
  const title = doc.createElement('strong');
  title.textContent = 'Vorschau';
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  const stage = doc.createElement('div');
  stage.className = 'cms-dialog-widget-preview-stage';
  section.append(title, status, stage);
  const style = doc.createElement('style');
  style.textContent = `
    .cms-dialog-widget-preview { position: sticky; bottom: 0; z-index: 3; display: grid; gap: .2rem;
      padding: .35rem 0 .5rem; background: var(--cms-bg, #17211d); }
    dialog[data-dialog] { scroll-padding-bottom: calc(110px + 5rem); }
    .cms-dialog-widget-preview p { margin: 0; font-size: .75rem; }
    .cms-dialog-widget-preview-stage { width: min(100%, 220px); height: 110px; overflow: hidden; }
    .cms-dialog-widget-preview-stage > * { display: block; transform-origin: top left; }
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
  const resize = new ResizeObserver(entries => {
    const scale = Math.min(1, entries[0].contentRect.width / width, 110 / height);
    stage.style.height = `${height * scale}px`;
    preview.style.transform = `scale(${scale})`;
  });
  resize.observe(stage);
  dialog.append(style, section);
  const update = () => {
    let config;
    try {
      if (typeof item.collectWidget === 'function') config = item.collectWidget();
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
      preview.config = config;
      if ('data' in preview) preview.data = dataFor(config, snapshotsForItem());
    } catch (error) {
      status.textContent = `Vorschau: ${error.message || String(error)}`;
    }
  };
  let pending;
  const scheduleUpdate = () => {
    clearTimeout(pending);
    pending = setTimeout(update, 150);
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
    section.remove();
    style.remove();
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
