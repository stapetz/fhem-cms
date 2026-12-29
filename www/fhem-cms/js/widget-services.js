import { openAssetManager } from './asset-manager.js';
import { showWidgetCommandToast } from './widget-command-toast.js';

export function createWidgetServices({ client, listDevices, listAllDevices, listIcons, saveWidget, deleteWidget, notifyCommand = showWidgetCommandToast }) {
  if (!client || [listDevices, listAllDevices, listIcons, saveWidget, deleteWidget]
    .some((service) => typeof service !== 'function')) {
    throw new Error('Vollständige Widget-Dienste erforderlich');
  }
  let assetRevision = 0;
  let cachedAssets;
  let pendingAssets;
  const invalidateAssets = () => { assetRevision++; cachedAssets = undefined; };
  const listSlideshowAssets = () => {
    if (cachedAssets && Date.now() - cachedAssets.at < 1000) return Promise.resolve(cachedAssets.value);
    if (pendingAssets?.revision === assetRevision) return pendingAssets.promise;
    const revision = assetRevision;
    const promise = Promise.resolve().then(() => client.assetAction({op: 'list'})).then(value => {
      if (revision !== assetRevision) return listSlideshowAssets();
      cachedAssets = {value, at: Date.now()};
      return value;
    }).finally(() => {
      if (pendingAssets?.promise === promise) pendingAssets = undefined;
    });
    pendingAssets = {revision, promise};
    return promise;
  };
  const assets = {
    assetAction: async request => {
      if (request?.op === 'list' || request?.op === 'usage') return client.assetAction(request);
      invalidateAssets();
      try { return await client.assetAction(request); }
      finally { invalidateAssets(); }
    },
    uploadAsset: async (file, folder, token, options) => {
      invalidateAssets();
      try { return await client.uploadAsset(file, folder, token, options); }
      finally { invalidateAssets(); }
    },
  };
  return {
    listDevices,
    listAllDevices,
    systemMonitorDevices: () => client.jsonlist('TYPE=SYSMON,TYPE=DbLog,TYPE=FileLog'),
    systemLogSizes: () => client.systemLogSizes(),
    conditionSnapshots: (names) => {
      if (!Array.isArray(names) || names.length > 20
        || names.some(name => typeof name !== 'string' || !/^[A-Za-z0-9_.-]{1,64}$/.test(name))) {
        throw new Error('Ungültige Geräte für Bedingungsvorschau');
      }
      return names.length ? client.jsonlist(names.flatMap(name => [name, `device=${name}`]).join(',')) : Promise.resolve([]);
    },
    listIcons,
    iconUrl: (name) => client.iconUrl(name),
    satStreamUrl: (widgetId, channel) => client.satStreamUrl(widgetId, channel),
    satEnigmaChannels: (widgetId, signal) => client.satEnigmaChannels(widgetId, signal),
    satDiscoveryAction: (op, host, signal) => client.satDiscoveryAction(op, host, signal),
    satScanAction: (op, widgetId, positions, signal, job, selection) =>
      client.satScanAction(op, widgetId, positions, signal, job, selection),
    setCommand: async (device, command, value) => {
      const result = await client.setCommand(device, command, value);
      try { notifyCommand(device, command, value); } catch {}
      return result;
    },
    setTarget: async (widget, value, device, command = widget.readings.target) => {
      const target = device || widget.device;
      const result = await client.setReading(target, command, value);
      try { notifyCommand(target, command, value); } catch {}
      return result;
    },
    listMedia: () => client.listMedia(),
    logReadings: (device, source) => client.logReadings(device, source),
    logDevices: (source, signal) => client.logDevices(source, signal),
    history: (device, reading, range, granularity, source) => client.history(device, reading, range, granularity, source),
    weather: (config) => client.weather(config),
    weatherGeocode: (query) => client.weatherGeocode(query),
    weatherDevices: () => client.weatherDevices(),
    weatherStations: location => client.weatherStations(location),
    weatherTemperature: source => client.weatherTemperature(source),
    uploadMedia: (bytes) => client.uploadMedia(bytes),
    ...assets,
    listSlideshowAssets,
    pickAsset: options => openAssetManager(assets, options),
    saveWidget,
    deleteWidget,
  };
}

export function createSchema5WidgetServices(client) {
  if (!client) throw new Error('FHEM-Client erforderlich');
  let devices;
  let allDevices;
  let icons;
  const unavailable = async () => { throw new Error('Widgetänderungen sind nur im Widgetdialog möglich'); };
  return createWidgetServices({
    client,
    listDevices: async () => {
      if (!devices) devices = await client.jsonlist('TYPE=MAX,TYPE=CUL_HM');
      return devices;
    },
    listAllDevices: async ({ refresh = false } = {}) => {
      if (refresh || !allDevices) allDevices = await client.jsonlist('.*');
      return allDevices;
    },
    listIcons: async () => {
      if (!icons) icons = await client.listIcons();
      return icons;
    },
    saveWidget: unavailable,
    deleteWidget: unavailable,
  });
}
