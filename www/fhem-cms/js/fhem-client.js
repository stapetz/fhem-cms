import { ASSET_IMAGE, ASSET_ROUTED, validateAssetState } from './asset-contract.js';
import { isValidSetCommand } from './set-command.js';
import { validFtuiPath } from './ftui-import-parser.js';
import { validateFuipMigration } from './fuip-import-parser.js';
import { sourceStylesheetUrls } from './ftui-source-preview.js';

const NAME_PATTERN = /^[A-Za-z0-9_.-]{1,128}(?![\s\S])/;

export const ICON_NAME = /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]{0,79}$/;

export function isValidName(value) {
  return typeof value === 'string' && NAME_PATTERN.test(value) && value !== '.' && value !== '..';
}

function normalizedNetworkIdentity(item) {
  const internals = item.Internals || {};
  const attributes = item.Attributes || {};
  const readings = item.Readings || {};
  const values = {mac:[],ip:[],hostname:[]};
  const add = (kind, value) => {
    if (typeof value !== 'string' || value.length > 253 || /[\x00-\x20\x7f]/.test(value)) return;
    const trimmed = value.trim();
    if (kind === 'mac') {
      const compact = trimmed.replace(/[:-]/g,'').toUpperCase();
      if (/^[0-9A-F]{12}$/.test(compact)) values.mac.push(compact.match(/.{2}/g).join(':'));
    } else if (kind === 'ip') {
      const octets = trimmed.split('.');
      if (octets.length === 4 && octets.every(part => /^(0|[1-9][0-9]{0,2})$/.test(part)
        && Number(part) <= 255)) values.ip.push(trimmed);
    } else if (/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(trimmed)) {
      const octets = trimmed.split('.');
      if (octets.every(part => /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255)) {
        values.ip.push(trimmed);
      }
    } else if (/^[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,251}[A-Za-z0-9])?$/.test(trimmed)
      && !/^\d+(?:\.\d+){3}$/.test(trimmed)) {
      values.hostname.push(trimmed.replace(/\.$/,'').toLowerCase());
    }
  };
  for (const key of ['MAC','MACADDR','MACAddress']) add('mac',internals[key]);
  for (const key of ['IP','IPADDR']) add('ip',internals[key]);
  for (const key of ['HOST','HOSTNAME']) add('hostname',internals[key]);
  for (const key of ['mac','macaddr','macAddress']) add('mac',attributes[key]);
  for (const key of ['ip','ipAddress']) add('ip',attributes[key]);
  for (const key of ['host','hostname']) add('hostname',attributes[key]);
  for (const key of ['mac','MAC','macAddress','params_sys_mac']) add('mac',readings[key]?.Value);
  for (const key of ['ip','IP','ipAddress','INFO2_Info2_IPAddress']) add('ip',readings[key]?.Value);
  for (const key of ['hostname','INFO2_Info2_Hostname']) add('hostname',readings[key]?.Value);
  return Object.fromEntries(Object.entries(values).flatMap(([kind,entries]) => {
    const unique = [...new Set(entries)];
    return unique.length ? [[kind,unique]] : [];
  }));
}

const SERVICE_ICON_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;

function validManualNetworkService(service) {
  if (!service || typeof service !== 'object' || Array.isArray(service)
    || typeof service.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(service.id)
    || typeof service.name !== 'string' || !service.name.trim() || service.name.length > 64
    || /[\x00-\x1f\x7f]/.test(service.name) || typeof service.url !== 'string' || service.url.length > 512
    || service.confirmed !== true || !['tab','modal','smart'].includes(service.openMode)
    || (service.appType !== undefined && (typeof service.appType !== 'string'
      || !/^[a-z0-9_-]{1,32}$/.test(service.appType)))
    || (service.serverSoftware !== undefined && (typeof service.serverSoftware !== 'string'
      || !service.serverSoftware.trim() || service.serverSoftware.length > 40
      || /[\x00-\x1f\x7f]/.test(service.serverSoftware)))
    || (service.embeddable !== undefined && typeof service.embeddable !== 'boolean')
    || (service.faviconUrl !== undefined && (typeof service.faviconUrl !== 'string'
      || service.faviconUrl.length > 512 || /["'<>\\`#]/.test(service.faviconUrl)
      || !/^https?:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?\/[\x21-\x7e]*$/i.test(service.faviconUrl)))) return false;
  try {
    const url = new URL(service.url);
    return ['http:','https:'].includes(url.protocol) && Boolean(url.hostname)
      && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

export function parseFritzSmartLanInfo(source, expectedUid) {
  if (typeof source !== 'string' || source.length > 4096
    || !/^landevice[0-9]{1,10}$/.test(expectedUid || '')) return null;
  const fields = {};
  const allowed = new Set(['MAC','IPv4','UID','NAME','DEVTYPE','STATE','ONLINE']);
  const markers = [...source.matchAll(/(?:^|\s)([A-Za-z][A-Za-z0-9_]*):/g)];
  for (const [index,marker] of markers.entries()) {
    const start = marker.index + marker[0].length;
    const end = markers[index + 1]?.index ?? source.length;
    const key = marker[1].toUpperCase();
    if (allowed.has(key === 'IPV4' ? 'IPv4' : key)) {
      fields[key === 'IPV4' ? 'IPv4' : key] = source.slice(start,end).trim();
    }
  }
  const mac = fields.MAC?.toUpperCase() || '';
  if (fields.UID !== expectedUid || !/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) return null;
  const ip = fields.IPv4 || '';
  if (ip) {
    const octets = ip.split('.');
    if (octets.length !== 4 || !octets.every(part => /^(0|[1-9][0-9]{0,2})$/.test(part)
      && Number(part) <= 255)) return null;
  }
  const name = fields.NAME || '';
  if (name.length > 128 || /[\x00-\x1f\x7f]/.test(name)) return null;
  const deviceType = ['lan','wlan','plc'].includes((fields.DEVTYPE || '').toLowerCase())
    ? fields.DEVTYPE.toLowerCase() : 'unknown';
  const state = [fields.STATE,fields.ONLINE].filter(value => value && /^[A-Za-z0-9_-]{1,32}$/.test(value));
  const onlineState = `${fields.STATE || ''} ${fields.ONLINE || ''}`.toUpperCase();
  const online = /\b(?:CONNECTED|ACTIVE|ONLINE)\b/.test(onlineState) ? true
    : /\b(?:DISCONNECTED|INACTIVE|OFFLINE)\b/.test(onlineState) ? false : null;
  return {uid:expectedUid,mac,ip,name,deviceType,state:[...new Set(state)],online};
}

export function customHistoryRange(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,10})_(\d{1,10})$/.exec(value);
  if (!match) return null;
  const from = Number(match[1]), to = Number(match[2]);
  const limit = new Date(from * 1000);
  const month = limit.getUTCMonth();
  limit.setUTCFullYear(limit.getUTCFullYear() + 10);
  if (limit.getUTCMonth() !== month) limit.setUTCDate(0);
  return to > from && to <= 4102444800 && to * 1000 <= limit.getTime() + 3600000 ? [from, to] : null;
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

// Dünner Client für FHEMWEB. Anmeldung, Rechte und CSRF-Schutz bleiben bei FHEMWEB.
export const BACKUP_NAME = /^config\.json\.\d{8}-\d{6}(?:-\d+)?\.bak(?![\s\S])/;
const STATE_TOKEN = /^[0-9a-f]{64}(?![\s\S])/;
const ftuiRootValid = value => typeof value === 'string' && value.length <= 256
  && /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}(?:\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}){0,3}(?![\s\S])/.test(value)
  && !/^(?:fhem-cms|fhem-cms-data)(?:\/|$)/i.test(value);
const ftuiRouteValid = value => ftuiRootValid(value) && !value.includes('/');

export class FhemClient {
  constructor(cmsDevice, baseUrl = new URL('../../', window.location.href)) {
    if (!isValidName(cmsDevice)) {
      throw new Error('Ungültiger CMS-Device-Name');
    }
    this.cmsDevice = cmsDevice;
    this.endpoint = new URL(baseUrl);
    this.endpoint.pathname = this.endpoint.pathname.replace(/\/+$/, '');
    this.endpoint.search = '';
    this.endpoint.hash = '';
    this.csrfToken = '';
    this.socket = null;
    this.reconnectTimer = null;
    this.subscription = null;
    this.widgetTreeSupported = false;
    const location = globalThis.window?.location;
    this.demoMode = Boolean(location && (new URLSearchParams(location.search).get('demo') === 'true'
      || location.hostname === 'stapetz.github.io'));
    this.demoDataUrl = new URL('../../../demo-data/demo-devices.json', import.meta.url);
    this.demoConfigUrl = new URL('../../../demo-data/demo-config.json', import.meta.url);
    this.demoLogsUrl = new URL('../../../demo-data/demo-logs.json', import.meta.url);
    this.demoStorageKey = 'fhem_cms_demo_state_v1';
    this.demoDevices = null;
    this.demoState = null;
    this.demoSubscriptions = new Set();
  }

  async #loadDemoData() {
    if (!this.demoDevices) {
      const [devicesResponse, configResponse] = await Promise.all([
        fetch(this.demoDataUrl, {cache:'no-store'}),
        fetch(this.demoConfigUrl, {cache:'no-store'}),
      ]);
      if (!devicesResponse.ok || !configResponse.ok) throw new Error('Demo-Daten konnten nicht geladen werden');
      const devices = await devicesResponse.json();
      const config = await configResponse.json();
      if (!Array.isArray(devices.Results)) throw new Error('Ungültige Demo-Geräte');
      this.demoDevices = structuredClone(devices.Results);
      const stored = localStorage.getItem(this.demoStorageKey);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed?.live?.schemaVersion && parsed?.token) this.demoState = parsed;
        } catch {}
      }
      if (!this.demoState) {
        this.demoState = {live:config, draft:null, token:'0123456789abcdef'.repeat(4)};
      }
      this.demoInitLogSimulation();
    }
    return this.demoState;
  }

  #demoJsonlist(devspec) {
    const results = this.demoDevices.filter((item) => {
      if (!devspec || devspec === '.*') return true;
      if (devspec.startsWith('TYPE=')) {
        const types = devspec.split(',').map(value => value.slice(5)).filter(Boolean);
        return types.includes(item.Internals?.TYPE);
      }
      const names = devspec.split(',').map(value => value.trim()).filter(Boolean);
      return names.includes(item.Name);
    });
    return JSON.stringify({Arg:'jsonlist2',Results:structuredClone(results),totalResultsReturned:results.length});
  }

  #demoEmit(deviceName, reading, value) {
    const device = this.demoDevices.find(item => item.Name === deviceName);
    if (!device) return;
    if (!device.Readings) device.Readings = {};
    const timestamp = new Date().toISOString().replace('T',' ').slice(0,19);
    device.Readings[reading] = {Value:String(value),Time:timestamp};
    for (const subscription of this.demoSubscriptions) {
      subscription.onEvent?.({device:deviceName,reading,value:String(value),time:timestamp});
    }
  }

  demoInitLogSimulation() {
    if (this.demoSimulationTimer) return;
    this.demoSimulationTimer = window.setInterval(() => {
      const pv = this.demoDevices.find(item => item.Name === 'PV_Wechselrichter');
      if (!pv?.Readings?.power_pv) return;
      const current = Number(pv.Readings.power_pv.Value) || 4200;
      const nextPv = Math.max(0, Math.min(8500, current + Math.round((Math.random()-.5)*240)));
      const house = 650 + Math.round(Math.random()*180);
      this.#demoEmit('PV_Wechselrichter','power_pv',nextPv);
      this.#demoEmit('PV_Wechselrichter','power_house',house);
      this.#demoEmit('PV_Wechselrichter','power_grid',nextPv-house);
    }, 3000);
  }

  async token() {
    if (this.demoMode) return '';

    if (!this.csrfToken) {
      const url = new URL(this.endpoint);
      url.searchParams.set('XHR', '1');
      const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      this.csrfToken = response.headers.get('X-FHEM-csrfToken') || '';
    }
    return this.csrfToken;
  }

  async command(cmd, allowRetry = true) {
    if (this.demoMode) {
      await this.#loadDemoData();
      const parts = cmd.trim().split(/\s+/);
      if (parts[0] === 'jsonlist2') return this.#demoJsonlist(parts.slice(1).join(' '));
      if (parts[0] === 'get' && parts[1] === this.cmsDevice) {
        const source = parts[2];
        if (source === 'layoutformat') return JSON.stringify({schemaVersion:7,freeform:true,widgetTree:true,adminMenuEnabled:true});
        if (source === 'version7state' || source === 'version6state' || source === 'version5state') return JSON.stringify(this.demoState);
        if (source === 'status') return JSON.stringify({draft:this.demoState.draft !== null});
        if (source === 'config') return JSON.stringify(this.demoState.live);
        if (source === 'draft') return JSON.stringify(this.demoState.draft || this.demoState.live);
        if (source === 'icons') return JSON.stringify([]);
        if (source === 'assets') {
          const response = await fetch(new URL('../../../demo-data/demo-assets.json', import.meta.url), {cache:'no-store'});
          if (!response.ok) throw new Error('Demo-Assetkatalog konnte nicht geladen werden');
          return JSON.stringify(await response.json());
        }
        if (source === 'weather') {
          const now = new Date();
          const day = offset => new Date(now.getTime() + offset * 86400000).toISOString();
          const result = {
            source:'brightsky', stationName:'Oldenburg', updatedAt:now.toISOString(),
            current:{timestamp:now.toISOString(),temp:8.4,humidity:72,windSpeed:14,condition:'cloudy',icon:'cloudy'},
            alerts:[], hourly:[],
            daily:[
              {date:day(0),tempMin:5.2,tempMax:9.8,precipitationSum:1.4,precipitationProbabilityMax:42,icon:'rain'},
              {date:day(1),tempMin:3.8,tempMax:10.6,precipitationSum:0.2,precipitationProbabilityMax:18,icon:'partly-cloudy'},
              {date:day(2),tempMin:4.1,tempMax:12.2,precipitationSum:0,precipitationProbabilityMax:8,icon:'sunny'},
            ],
          };
          return JSON.stringify(result);
        }
        if (source === 'weatherstations') {
          const now = new Date().toISOString();
          return JSON.stringify({stations:[{id:'dwd:10315',name:'Oldenburg-Wersener Weg',distance:2200,temp:8.4,timestamp:now}]});
        }
        if (source === 'history') {
          const device = parts[3];
          const reading = parts[4];
          const now = Date.now() / 1000;
          const profiles = {
            temperature:[19.8,20.1,20.6,20.9,21.2,21.4,21.1,20.8],
            humidity:[58,56,53,49,47,46,48,52],
            power_pv:[0,420,1450,2860,4210,4840,3920,2100],
            power_house:[1180,1120,980,1250,1850,1680,1420,1360],
            battery_soc:[62,64,68,71,74,76,75,73],
            battery_power:[300,420,680,920,1100,980,760,520],
          };
          const yields = {
            PV_Dach:[12.3,15.1,14.4,17.2,16.3,19.1,18.64,17.8],
            PV_Garten:[1.8,2.1,2.4,2.5,2.2,3.0,2.94,2.7],
            PV_Garage:[4.2,4.7,5.1,5.6,5.0,6.4,6.18,5.8],
          };
          const values = (reading === 'day' && yields[device]) || profiles[reading] || profiles.temperature;
          const interval = reading === 'day' && yields[device] ? 86400 : 900;
          const points = values.map((value,index) => [now-(values.length-index-(interval === 86400 ? 1 : 0))*interval,value]);
          return JSON.stringify({status:'done',points,summary:{last:values.at(-1),average:values.reduce((sum,value)=>sum+value,0)/values.length},truncated:false});
        }
      }
      if (parts[0] === 'set' && parts[1] === this.cmsDevice) {
        const action = parts[2];
        if (action === 'publish') {
          if (this.demoState.draft) this.demoState.live = structuredClone(this.demoState.draft);
          this.demoState.draft = null;
        } else if (action === 'discard') {
          this.demoState.draft = null;
        } else if (action === 'version7draft' || action === 'version6draft' || action === 'version5draft') {
          const draftAction = parts[3];
          const token = parts[4];
          if (token !== this.demoState.token) return JSON.stringify({error:'Invalid state token'});
          if (draftAction === 'publish') {
            if (this.demoState.draft) this.demoState.live = structuredClone(this.demoState.draft);
            this.demoState.draft = null;
          } else if (draftAction === 'discard') {
            this.demoState.draft = null;
          } else if (draftAction === 'save' || draftAction === 'wizard-save') {
            const payload = parts[5];
            const config = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload), c => c.charCodeAt(0))));
            this.demoState.draft = config;
          }
        }
        localStorage.setItem(this.demoStorageKey, JSON.stringify(this.demoState));
        return '';
      }
      if (parts[0] === 'set') {
        const deviceName = parts[1]; const command = parts[2]; const value = parts[3];
        const device = this.demoDevices.find(item => item.Name === deviceName);
        if (!device) throw new Error('Demo-Device nicht verfügbar');
        if (command === 'on') {this.#demoEmit(deviceName,'state','on'); if (device.Readings?.pct) this.#demoEmit(deviceName,'pct','100');}
        else if (command === 'off') {this.#demoEmit(deviceName,'state','off'); if (device.Readings?.pct) this.#demoEmit(deviceName,'pct','0');}
        else if (['pct','dim','brightness','power','ct','color_temp'].includes(command) && value !== undefined) {
          const reading = command === 'brightness' ? 'brightness' : command === 'ct' || command === 'color_temp' ? 'color_temp' : command;
          this.#demoEmit(deviceName,reading,value);
          if (reading === 'pct' || reading === 'dim') this.#demoEmit(deviceName,'state',Number(value)>0?'on':'off');
        } else if (command === 'rgb' && value) {this.#demoEmit(deviceName,'rgb',value); this.#demoEmit(deviceName,'state','on');}
        else if (value !== undefined) this.#demoEmit(deviceName,command,value);
        else this.#demoEmit(deviceName,'state',command);
        return '';
      }
      return '';
    }
    const body = new URLSearchParams({ cmd, XHR: '1' });
    const token = await this.token();
    if (token) {
      body.set('fwcsrf', token);
    }

    const response = await fetch(this.endpoint, {
      method: 'POST',
      body,
      credentials: 'same-origin',
      cache: 'no-store'
    });
    const text = await response.text();

    if (allowRetry && /csrf/i.test(text) && !response.ok) {
      this.csrfToken = '';
      return this.command(cmd, false);
    }
    if (!response.ok) {
      throw new Error(`FHEMWEB antwortete mit HTTP ${response.status}`);
    }
    return text.trim();
  }

  async ftuiDevices() {
    const result = await this.parseJsonResult(
      await this.command(`get ${this.cmsDevice} ftuidevices`), 'FTUI-Device-Suche fehlgeschlagen');
    if (!result || !Array.isArray(result.devices) || result.devices.length > 100
      || result.devices.some(item => !item || !isValidName(item.name)
        || !['HTTPSRV', 'FUIP'].includes(item.type)
        || (item.alias !== undefined && (typeof item.alias !== 'string' || item.alias.length > 128 || /[\x00-\x1f\x7f]/.test(item.alias)))
        || !['available', 'unsupported'].includes(item.status)
        || (item.status === 'available'
          ? item.type === 'FUIP' ? item.format !== 'FUIP'
            : !ftuiRootValid(item.root) || !ftuiRouteValid(item.route)
          : item.reason !== (item.type === 'FUIP' ? 'FUIP_NOT_SUPPORTED' : 'UNSAFE_DEVICE_SOURCE')))) {
      throw new Error('FHEM lieferte eine ungültige FTUI-Device-Liste');
    }
    return result.devices;
  }

  async fuipMigration(device) {
    if (!isValidName(device)) throw new Error('Ungültiges FUIP-Device');
    return validateFuipMigration(await this.parseJsonResult(
      await this.command(`get ${this.cmsDevice} fuipmigration ${device}`), 'FUIP-Import fehlgeschlagen'), device);
  }

  ftuiSourceUrl(route, path) {
    if (!ftuiRouteValid(route) || !validFtuiPath(path)) throw new Error('Ungültiger FTUI-Seitenpfad');
    const url = new URL(this.endpoint);
    url.search = ''; url.hash = '';
    url.pathname = `${url.pathname}/${[route, ...path.split('/')].map(encodeURIComponent).join('/')}`;
    return url.href;
  }

  fuipSourceUrl(route, page) {
    if (!ftuiRouteValid(route) || typeof page !== 'string' || !page || page.length > 128
      || /[\x00-\x1f\x7f]/.test(page) || page.split('/').some(part => !part || ['.', '..'].includes(part))) {
      throw new Error('Ungültiger FUIP-Seitenlink');
    }
    const url = new URL(this.endpoint);
    url.search = ''; url.hash = '';
    url.pathname = `${url.pathname}/${encodeURIComponent(route)}/page/${page.split('/').map(encodeURIComponent).join('/')}`;
    return url.href;
  }

  async ftuiSources(root = '', device = '') {
    if (typeof root !== 'string' || (root && !ftuiRouteValid(root))) {
      throw new Error('Ungültiges FTUI-Verzeichnis');
    }
    if (typeof device !== 'string' || (device && (!isValidName(device) || root))) {
      throw new Error('Ungültige FTUI-Device-Auswahl');
    }
    const text = await this.command(`get ${this.cmsDevice} ftuisources${device ? ` device ${device}` : root ? ` ${root}` : ''}`);
    const result = await this.parseJsonResult(text, 'FTUI-Suche fehlgeschlagen');
    if (!result || !Array.isArray(result.installations) || result.installations.length > 2
      || (device && result.installations.length !== 1)
      || result.installations.some(item => !item || typeof item.root !== 'string'
        || !ftuiRootValid(item.root)
        || (device ? item.device !== device || !ftuiRouteValid(item.route)
          : item.root.includes('/') || item.route !== undefined || item.device !== undefined)
        || !Array.isArray(item.pages) || item.pages.length > 500
        || (item.details !== undefined && (!item.details || typeof item.details !== 'object' || Array.isArray(item.details)
          || Object.entries(item.details).some(([path, metadata]) => !item.pages.includes(path)
            || !metadata || !Number.isSafeInteger(metadata.bytes) || metadata.bytes < 0
            || !Number.isSafeInteger(metadata.modified) || metadata.modified < 0 || metadata.modified > 253402300799)))
        || item.pages.some(path => !validFtuiPath(path)))) {
      throw new Error('FHEM lieferte eine ungültige FTUI-Seitenliste');
    }
    return result.installations;
  }

  async ftuiPage(root, path, route = root) {
    if (!ftuiRootValid(root) || !ftuiRouteValid(route) || !validFtuiPath(path)) {
      throw new Error('Ungültiger FTUI-Seitenpfad');
    }
    const url = this.ftuiSourceUrl(route, path);
    return this.#readSourceText(url, 'FTUI-Seite');
  }

  async ftuiPagePreview(root, path, route = root) {
    if (!ftuiRootValid(root)) throw new Error('Ungültiger FTUI-Quellpfad');
    return this.#sourcePagePreview(this.ftuiSourceUrl(route, path), route);
  }

  async fuipPagePreview(route, page) {
    return this.#sourcePagePreview(this.fuipSourceUrl(route, page), route);
  }

  async #sourcePagePreview(url, route) {
    const html = await this.#readSourceText(url, 'Quellseite');
    const prefix = `${new URL(this.endpoint).pathname}/${encodeURIComponent(route)}/`;
    const styles = [];
    let bytes = 0;
    for (const cssUrl of sourceStylesheetUrls(html, url, prefix)) {
      const css = await this.#readSourceText(cssUrl, 'Quellstylesheet');
      bytes += new TextEncoder().encode(css).length;
      if (bytes > 2097152) throw new Error('Quellstyles überschreiten 2 MiB');
      styles.push(css);
    }
    return { html, styles };
  }

  async #readSourceText(url, label) {
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    if (!response.ok) throw new Error(`${label} konnte nicht gelesen werden (HTTP ${response.status})`);
    const size = Number(response.headers.get('content-length'));
    if (size > 1048576) {
      if (response.body) await response.body.cancel();
      throw new Error(`${label} überschreitet 1 MiB`);
    }
    if (!response.body) throw new Error(`${label} konnte nicht gelesen werden`);
    const reader = response.body.getReader();
    const chunks = [];
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 1048576) {
          await reader.cancel();
          throw new Error(`${label} überschreitet 1 MiB`);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const decoder = new TextDecoder('utf-8', { fatal: true });
    try {
      return chunks.map((chunk, index) => decoder.decode(chunk, { stream: index < chunks.length - 1 })).join('');
    } catch (error) {
      throw new Error(`${label} ist nicht gültig UTF-8 kodiert`);
    }
  }

  async jsonlist(devspec) {
    const text = await this.command(`jsonlist2 ${devspec}`);
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new Error('FHEM lieferte keine gültigen Gerätedaten');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.Results)) {
      throw new Error('FHEM lieferte eine ungültige Geräteliste');
    }
    const results = data.Results;
    return results
      .filter((item) => item && isValidName(item.Name))
      .map((item) => {
        const readings = {};
        const readingTimes = {};
        for (const [key, entry] of Object.entries(item.Readings || {})) {
          readings[key] = entry && entry.Value !== undefined ? String(entry.Value) : '';
          if (typeof entry?.Time === 'string') readingTimes[key] = entry.Time;
        }
        const alias = item.Attributes && typeof item.Attributes.alias === 'string'
          ? item.Attributes.alias
          : '';
        const type = item.Internals && typeof item.Internals.TYPE === 'string' ? item.Internals.TYPE : '';
        const attributes = item.Attributes || {};
        const room = typeof attributes.room === 'string' ? attributes.room.split(',')[0].trim() : '';
        const rooms = typeof attributes.room === 'string'
          ? [...new Set(attributes.room.split(',').map((value) => value.trim()).filter(Boolean))]
          : [];
        const owner = item.Internals && typeof item.Internals.device === 'string' ? item.Internals.device : '';
        const parent = isValidName(owner) && owner !== item.Name ? owner : '';
        const sets = typeof item.PossibleSets === 'string' ? item.PossibleSets : '';
        const metadataWarnings = [];
        let groups;
        if (attributes.group !== undefined) {
          if (typeof attributes.group !== 'string' || attributes.group.length > 1024
            || /[\x00-\x1f\x7f]/.test(attributes.group)) {
            metadataWarnings.push('group');
          } else {
            const values = attributes.group.split(',').map(value => value.trim()).filter(Boolean);
            if (values.length > 50 || values.some(value => value.length > 128)) metadataWarnings.push('group');
            else if (values.length) groups = [...new Set(values)];
          }
        }
        let genericDeviceType;
        if (attributes.genericDeviceType !== undefined) {
          if (typeof attributes.genericDeviceType !== 'string'
            || !/^[A-Za-z0-9_-]{1,64}$/.test(attributes.genericDeviceType)) {
            metadataWarnings.push('genericDeviceType');
          } else {
            genericDeviceType = attributes.genericDeviceType;
          }
        }
        let genericDisplayType;
        if (attributes.genericDisplayType !== undefined) {
          if (typeof attributes.genericDisplayType !== 'string'
            || !['switch','outlet','light','blind','speaker','thermostat'].includes(attributes.genericDisplayType)) {
            metadataWarnings.push('genericDisplayType');
          } else {
            genericDisplayType = attributes.genericDisplayType;
          }
        }
        let fmTypes;
        if (attributes.fm_type !== undefined) {
          if (typeof attributes.fm_type !== 'string' || attributes.fm_type.length > 512
            || /[\x00-\x1f\x7f]/.test(attributes.fm_type)) {
            metadataWarnings.push('fm_type');
          } else {
            const values = attributes.fm_type.split(',').map(value => value.trim()).filter(Boolean);
            if (values.length > 20 || values.some(value => !/^[A-Za-z0-9_-]{1,64}$/.test(value))) {
              metadataWarnings.push('fm_type');
            } else if (values.length) {
              fmTypes = [...new Set(values)];
            }
          }
        }
        const networkIdentity = normalizedNetworkIdentity(item);
        const state = [item.Internals?.STATE, readings.state].find(value => typeof value === 'string'
          || value && typeof value.Value === 'string');
        const networkState = typeof state === 'string' ? state : state?.Value;
        return { name: item.Name, alias, type, room, rooms, parent, readings, sets,
          ...(Object.keys(networkIdentity).length ? {networkIdentity} : {}),
          ...(typeof networkState === 'string' && networkState.length <= 128
            && !/[\x00-\x1f\x7f]/.test(networkState) ? {networkState} : {}),
          ...(groups ? { groups } : {}), ...(genericDeviceType ? { genericDeviceType } : {}),
          ...(genericDisplayType ? { genericDisplayType } : {}),
          ...(fmTypes ? { fmTypes } : {}),
          ...(metadataWarnings.length ? { metadataWarnings } : {}),
          ...(Object.keys(readingTimes).length ? { readingTimes } : {}) };
      });
  }

  async getConfig(source = 'config') {
    const text = await this.command(`get ${this.cmsDevice} ${source === 'draft' ? 'draft' : 'config'}`);
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new Error(text || 'Die Konfiguration konnte nicht gelesen werden');
    }
  }

  async getLayoutFormat() {
    const text = await this.command(`get ${this.cmsDevice} layoutformat`);
    const result = await this.parseJsonResult(text, 'Das Layoutformat konnte nicht gelesen werden');
    if (result?.schemaVersion === 4) {
      throw new Error('Layoutformat 4 wird nicht mehr unterstützt');
    }
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || ![5, 6, 7].includes(result.schemaVersion)
      || (result.schemaVersion >= 6 && result.freeform !== true)
      || (result.schemaVersion === 7 && result.widgetTree !== true)
      || (result.widgetTree !== undefined && typeof result.widgetTree !== 'boolean')) {
      throw new Error('Unerwartete Antwort für das Layoutformat');
    }
    this.adminMenuEnabled = result.adminMenuEnabled === true;
    this.freeformSupported = result.freeform === true || result.schemaVersion >= 6;
    this.widgetTreeSupported = result.widgetTree === true;
    return result.schemaVersion;
  }

  async getVersion5State() {
    const text = await this.command(`get ${this.cmsDevice} ${this.freeformSupported ? 'version6state' : 'version5state'}`);
    const state = await this.parseJsonResult(text, 'Der versionierte Zustand konnte nicht gelesen werden');
    const isVersion5 = (config) => config && typeof config === 'object' && !Array.isArray(config)
      && /^0{0,5}[567]$/.test(String(config.schemaVersion))
      && (Number(config.schemaVersion) === 5
        || Number(config.schemaVersion) <= 6 && this.freeformSupported
        || Number(config.schemaVersion) === 7 && this.widgetTreeSupported);
    if (!state || typeof state !== 'object' || Array.isArray(state)
      || !isVersion5(state.live) || (state.draft !== null && !isVersion5(state.draft))
      || typeof state.token !== 'string' || !STATE_TOKEN.test(state.token)
      || (state.setupIdentity !== undefined
        && (typeof state.setupIdentity !== 'string' || !STATE_TOKEN.test(state.setupIdentity)))) {
      throw new Error('Unerwartete Antwort für den versionierten Zustand');
    }
    return state;
  }

  async getNetworkMap() {
    if (this.demoMode) return {
      status:'done',scanConfigured:false,meta:{version:1,lastScan:'2026-12-16 18:20:00',subnet:'192.168.178.0/24',gatewayIp:'192.168.178.1',gatewayMac:'A0:6E:50:12:34:56'},
      devices:{
        'A0:6E:50:12:34:56':{mac:'A0:6E:50:12:34:56',ip:'192.168.178.1',hostname:'fritzbox',customName:'FRITZ!Box 5590',vendor:'AVM',role:'gateway',state:'online',services:[{id:'fritzbox-web',name:'FRITZ!Box',url:'http://192.168.178.1',openMode:'tab',confirmed:true,appType:'fritzbox'}]},
        '5C:49:79:11:22:33':{mac:'5C:49:79:11:22:33',ip:'192.168.178.2',hostname:'switch',customName:'LAN-Switch',vendor:'TP-Link',role:'switch',state:'online',parentMac:'A0:6E:50:12:34:56',connectionType:'lan'},
        'B8:27:EB:22:33:44':{mac:'B8:27:EB:22:33:44',ip:'192.168.178.10',hostname:'pi-tech',customName:'PI-Tech',vendor:'Raspberry Pi',role:'server',state:'online',parentMac:'A0:6E:50:12:34:56',connectionType:'lan',services:[{id:'pi-fhem',name:'FHEM',url:'http://192.168.178.10:8083/fhem',openMode:'tab',confirmed:true,appType:'fhem'}]},
        'DC:A6:32:33:44:55':{mac:'DC:A6:32:33:44:55',ip:'192.168.178.11',hostname:'openwb',customName:'openWB',vendor:'openWB',role:'iot',state:'online',parentMac:'A0:6E:50:12:34:56',connectionType:'lan',services:[{id:'openwb-web',name:'openWB',url:'http://192.168.178.11',openMode:'tab',confirmed:true,appType:'openwb'}]},
        '00:1A:4B:44:55:66':{mac:'00:1A:4B:44:55:66',ip:'192.168.178.20',hostname:'iphone-stefan',customName:'iPhone Stefan',vendor:'Apple',role:'phone',state:'online',parentMac:'A0:6E:50:12:34:56',connectionType:'wlan'},
        'AC:DE:48:55:66:77':{mac:'AC:DE:48:55:66:77',ip:'192.168.178.21',hostname:'ipad-pro',customName:'iPad Stefan',vendor:'Apple',role:'tablet',state:'online',parentMac:'A0:6E:50:12:34:56',connectionType:'wlan'},
        'D8:BB:C1:66:77:88':{mac:'D8:BB:C1:66:77:88',ip:'192.168.178.30',hostname:'repeater-keller',customName:'FRITZ!Repeater Keller',vendor:'AVM',role:'ap',state:'online',parentMac:'A0:6E:50:12:34:56',connectionType:'wlan'},
        '00:18:4D:77:88:99':{mac:'00:18:4D:77:88:99',ip:'192.168.178.31',hostname:'buro',customName:'PC Büro',vendor:'Intel',role:'computer',state:'online',parentMac:'D8:BB:C1:66:77:88',connectionType:'wlan'},
        'F0:2A:61:88:99:AA':{mac:'F0:2A:61:88:99:AA',ip:'192.168.178.40',hostname:'nginxproxymaster',customName:'Nginx Proxy Manager',vendor:'Docker',role:'server',state:'online',parentMac:'B8:27:EB:22:33:44',connectionType:'lan',services:[{id:'npm-web',name:'Nginx Proxy Manager',url:'http://192.168.178.40:81',openMode:'tab',confirmed:true,appType:'npm'}]}
      }
    };
    const result = await this.parseJsonResult(
      await this.command(`get ${this.cmsDevice} networkmap`), 'Die Netzwerkkarte konnte nicht geladen werden');
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || !['idle','running','done','error'].includes(result.status)
      || typeof result.scanConfigured !== 'boolean'
      || !result.meta || typeof result.meta !== 'object' || Array.isArray(result.meta)
      || !result.devices || typeof result.devices !== 'object' || Array.isArray(result.devices)
      || Object.keys(result.devices).length > 1024
      || (result.scanToken !== undefined && (typeof result.scanToken !== 'string'
        || !(result.scanToken === '' && ['idle','done'].includes(result.status))
          && !/^[0-9a-f]{64}$/.test(result.scanToken)))
      || (result.probe !== undefined && (!result.probe || typeof result.probe !== 'object'
        || Array.isArray(result.probe) || !['running','done','error'].includes(result.probe.status)
        || typeof result.probe.token !== 'string' || !/^[0-9a-f]{64}$/.test(result.probe.token)))
      || (result.oui !== undefined && (!result.oui || typeof result.oui !== 'object' || Array.isArray(result.oui)
        || !['idle','updating','ok','error'].includes(result.oui.status)
        || !Number.isInteger(result.oui.entries) || result.oui.entries < 0
        || !Number.isInteger(result.oui.curated) || result.oui.curated < 0
        || (result.oui.updated !== undefined
          && !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(result.oui.updated))))) {
      throw new Error('FHEM lieferte einen ungültigen Netzwerkinventar-Zustand');
    }
    return result;
  }

  async updateNetworkDevice(device) {
    if (this.demoMode) throw new Error('Netzwerkgeräte können in der Demo nicht bearbeitet werden');
    const roles = ['gateway','switch','ap','server','nas','iot','media','camera','printer','client','unknown'];
    if (!device || typeof device !== 'object' || Array.isArray(device)
      || typeof device.mac !== 'string' || !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(device.mac)
      || typeof device.customName !== 'string' || device.customName.length > 64
      || /[\x00-\x1f\x7f]/.test(device.customName)
      || !roles.includes(device.role) || !['lan','wlan','unknown'].includes(device.connectionType)
      || (device.parentMac !== '' && (typeof device.parentMac !== 'string'
        || !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(device.parentMac)
        || device.parentMac.toUpperCase() === device.mac.toUpperCase()))
      || (!device.parentMac && device.connectionType !== 'unknown')
      || (device.services !== undefined && (!Array.isArray(device.services) || device.services.length > 32
        || device.services.some(service => !validManualNetworkService(service))))) {
      throw new Error('Ungültige Gerätezuordnung');
    }
    const payload = {
      mac:device.mac.toUpperCase(),customName:device.customName,role:device.role,
      connectionType:device.connectionType,parentMac:device.parentMac?.toUpperCase?.() || '',
      ...(device.services !== undefined ? {services:device.services} : {}),
    };
    const result = await this.command(`set ${this.cmsDevice} updateNetworkDevice ${toBase64(JSON.stringify(payload))}`);
    if (result) throw new Error(result);
    return this.getNetworkMap();
  }

  async scanNetwork(widgetId, source) {
    if (this.demoMode) throw new Error('Netzwerkscans sind in der Demo deaktiviert');
    if (!isValidName(widgetId) || !['live','draft'].includes(source)) throw new Error('Ungueltiges Network-Map-Widget');
    const before = await this.getNetworkMap();
    const startResult = await this.command(`set ${this.cmsDevice} scanNetwork ${source} ${widgetId}`);
    if (startResult) throw new Error(startResult);
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const current = await this.getNetworkMap();
      if (current.status === 'error') throw new Error(current.error || 'Netzwerkscan fehlgeschlagen');
      const newResult = current.status === 'done'
        && (current.status !== before.status || current.scanToken !== before.scanToken);
      if (newResult) return current;
    }
    throw new Error('Zeitüberschreitung beim Netzwerkscan');
  }

  async probeNetworkServices(mac, options = {}) {
    if (this.demoMode) throw new Error('Die Web-UI-Erkennung ist in der Demo deaktiviert');
    const {ports, url} = options || {};
    if (typeof mac !== 'string' || !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)
      || (ports !== undefined && (!Array.isArray(ports) || !ports.length || ports.length > 12
        || new Set(ports).size !== ports.length
        || ports.some(port => !Number.isInteger(port) || port < 1 || port > 65535)))
      || (url !== undefined && (typeof url !== 'string' || url.length > 512
        || !/^https?:\/\/(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?::[1-9][0-9]{0,4})?(?:\/[\x21-\x7e]*)?$/i.test(url)
        || /[?#]/.test(url)))) {
      throw new Error('Ungültige Angaben für die Web-UI-Erkennung');
    }
    const before = await this.getNetworkMap();
    const payload = {mac:mac.toUpperCase(),...(ports ? {ports} : {}),...(url ? {url} : {})};
    const startResult = await this.command(
      `set ${this.cmsDevice} probeNetworkServices ${toBase64(JSON.stringify(payload))}`);
    if (startResult) throw new Error(startResult);
    const deadline = Date.now() + 100000;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const current = await this.getNetworkMap();
      if (!current.probe || current.probe.token === before.probe?.token) continue;
      if (current.probe.status === 'error') throw new Error(current.probe.error || 'Web-UI-Erkennung fehlgeschlagen');
      if (current.probe.status === 'done') return current;
    }
    throw new Error('Zeitüberschreitung bei der Web-UI-Erkennung');
  }

  async updateOuiDb() {
    if (this.demoMode) throw new Error('Die Hersteller-Datenbank kann in der Demo nicht aktualisiert werden');
    const startResult = await this.command(`set ${this.cmsDevice} updateOuiDb`);
    if (startResult) throw new Error(startResult);
    const deadline = Date.now() + 110000;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const current = await this.getNetworkMap();
      if (current.oui?.status === 'updating') continue;
      if (current.oui?.status === 'error') {
        throw new Error(current.oui.error || 'Hersteller-Datenbank konnte nicht aktualisiert werden');
      }
      return current;
    }
    throw new Error('Zeitüberschreitung beim Aktualisieren der Hersteller-Datenbank');
  }

  async getServiceIcons() {
    if (this.demoMode) return {external:false,folder:'device-icons',icons:{},pending:[],missing:[],catalog:[]};
    const result = await this.parseJsonResult(
      await this.command(`get ${this.cmsDevice} serviceicons`), 'Die Dienst-Icons konnten nicht gelesen werden');
    const slugList = list => Array.isArray(list) && list.length <= 500
      && list.every(slug => typeof slug === 'string' && SERVICE_ICON_SLUG.test(slug));
    if (!result || typeof result !== 'object' || Array.isArray(result) || typeof result.external !== 'boolean'
      || typeof result.folder !== 'string' || !result.folder.trim() || result.folder.length > 128
      || !result.icons || typeof result.icons !== 'object' || Array.isArray(result.icons)
      || Object.keys(result.icons).length > 2000
      || Object.entries(result.icons).some(([slug, href]) => !SERVICE_ICON_SLUG.test(slug)
        || typeof href !== 'string' || !ASSET_IMAGE.test(href))
      || !slugList(result.pending) || !slugList(result.missing)
      || !Array.isArray(result.catalog) || result.catalog.length > 500
      || result.catalog.some(entry => !entry || typeof entry !== 'object' || Array.isArray(entry)
        || typeof entry.appType !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(entry.appType)
        || typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 64
        || /[\x00-\x1f\x7f]/.test(entry.name)
        || (entry.icon !== undefined && (typeof entry.icon !== 'string' || !/^[a-z0-9-]{1,48}$/.test(entry.icon))))) {
      throw new Error('FHEM lieferte einen ungültigen Icon-Zustand');
    }
    return result;
  }

  async cacheServiceIcons(slugs) {
    if (this.demoMode) throw new Error('Dienst-Icons werden in der Demo nicht geladen');
    if (!Array.isArray(slugs) || !slugs.length || slugs.length > 8 || new Set(slugs).size !== slugs.length
      || slugs.some(slug => typeof slug !== 'string' || !SERVICE_ICON_SLUG.test(slug))) {
      throw new Error('Ungültige Icon-Kennung');
    }
    const startResult = await this.command(`set ${this.cmsDevice} cacheServiceIcons ${slugs.join(',')}`);
    if (startResult) throw new Error(startResult);
    const deadline = Date.now() + 30000;
    let current = await this.getServiceIcons();
    while (current.pending.some(slug => slugs.includes(slug)) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 500));
      current = await this.getServiceIcons();
    }
    return current;
  }

  // Bildreferenz aus dem Assetkatalog (media/<id>.<endung>) als Adresse; WebP und SVG nur über die Sandbox-Route.
  serviceIconUrl(href) {
    if (typeof href !== 'string' || !ASSET_IMAGE.test(href)) throw new Error('Ungültiger Bildpfad');
    const url = new URL(this.endpoint);
    url.search = ''; url.hash = '';
    const device = encodeURIComponent(this.cmsDevice);
    url.pathname = ASSET_ROUTED.test(href) ? `${url.pathname}/fhemcms-images/${device}/${href.slice(6, 38)}`
      : `${url.pathname}/fhem-cms/${device}/${href}`;
    return url.href;
  }

  satStreamUrl(widgetId, channel = '') {
    if (this.demoMode || typeof widgetId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(widgetId)) {
      throw new Error('Stream nicht verfügbar');
    }
    const url = new URL(this.endpoint);
    url.pathname += `/fhemcms-sat-stream/${encodeURIComponent(this.cmsDevice)}/${widgetId}`;
    if (typeof channel === 'string'
      && (/^[A-Za-z0-9_.+-]{1,32}$/.test(channel) || /^(?:[0-9A-Fa-f]{1,8}:){10}$/.test(channel))) {
      url.searchParams.set('channel', channel);
    }
    return url.href;
  }

  async satEnigmaChannels(widgetId, signal) {
    if (this.demoMode || typeof widgetId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(widgetId)) {
      throw new Error('ENIGMA2-Senderliste ist nicht verfügbar');
    }
    const url = new URL(this.endpoint);
    url.pathname += `/fhemcms-sat-enigma-channels/${encodeURIComponent(this.cmsDevice)}/${widgetId}`;
    const deadline = Date.now() + 15000;
    while (true) {
      const response = await fetch(url, {credentials:'same-origin', cache:'no-store',
        redirect:'error', signal});
      if (!response.ok) throw new Error(`ENIGMA2-Senderliste: HTTP ${response.status}`);
      const result = await this.parseJsonResult(await response.text(), 'Ungültige ENIGMA2-Senderliste');
      if (!result || typeof result !== 'object' || Array.isArray(result)
        || !['done', 'pending'].includes(result.status)) {
        throw new Error('Ungültige ENIGMA2-Senderliste');
      }
      if (result.status === 'done') return result;
      if (Date.now() >= deadline) throw new Error('Zeitüberschreitung beim Laden der ENIGMA2-Senderliste');
      await new Promise((resolve, reject) => {
        const onAbort = () => {
          globalThis.clearTimeout(timer);
          signal.removeEventListener('abort', onAbort);
          reject(new DOMException('Abgebrochen', 'AbortError'));
        };
        const timer = globalThis.setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, 350);
        if (signal?.aborted) onAbort();
        else signal?.addEventListener('abort', onAbort, {once:true});
      });
    }
  }

  async satDiscoveryAction(op, host, signal) {
    if (this.demoMode) throw new Error('SAT>IP-Suche ist in der Demo deaktiviert');
    if (!['start', 'status'].includes(op) || (host !== undefined
      && (op !== 'start' || typeof host !== 'string'
        || !/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(host)
        || host.split('.').some(part => Number(part) > 255)))) {
      throw new Error('Ungültige SAT>IP-Suchanfrage');
    }
    const url = new URL(this.endpoint);
    url.pathname += '/fhemcms-sat-discover';
    const params = new URLSearchParams({cms:this.cmsDevice, op});
    if (host !== undefined) params.set('host', host);
    let options = {credentials:'same-origin', cache:'no-store', redirect:'error', signal};
    if (op === 'start') {
      const token = await this.token();
      if (token) params.set('fwcsrf', token);
      url.searchParams.set('cms', this.cmsDevice);
      params.delete('cms');
      options = {...options, method:'POST', body:params};
    } else {
      url.search = params.toString();
    }
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`SAT>IP-Suche: HTTP ${response.status}`);
    const result = await this.parseJsonResult(await response.text(), 'Ungültige Antwort der SAT>IP-Suche');
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Ungültige Antwort der SAT>IP-Suche');
    if (result.error) throw new Error(String(result.error));
    if (!['running', 'done', 'idle'].includes(result.status)
      || (result.devices !== undefined && (!Array.isArray(result.devices) || result.devices.length > 64))
      || (result.warnings !== undefined && (!Array.isArray(result.warnings)
        || result.warnings.some(warning => typeof warning !== 'string')))) {
      throw new Error('Ungültiger Status der SAT>IP-Suche');
    }
    return result;
  }

  async satScanAction(op, widgetId, positions, signal, job, selection) {
    if (this.demoMode) throw new Error('SAT>IP-Suchlauf ist in der Demo deaktiviert');
    if (!['start', 'status', 'summary', 'channels', 'export', 'cancel', 'remember', 'profiles', 'share', 'adopt', 'settings'].includes(op) || typeof widgetId !== 'string'
      || !/^[A-Za-z0-9_-]{1,64}$/.test(widgetId)
      || (['status', 'cancel'].includes(op) && (typeof job !== 'string' || !/^[0-9a-f]{64}$/.test(job)))
      || (op === 'remember' && (!selection || typeof selection.channel !== 'string'
        || !/^(?:0|[1-9][0-9]{0,4})$/.test(selection.channel)
        || typeof selection.scanRef !== 'string' || !/^[0-9a-f]{64}$/.test(selection.scanRef)))
      || (op === 'adopt' && (!selection || typeof selection.scanRef !== 'string'
        || !/^[0-9a-f]{64}$/.test(selection.scanRef)))
      || (op === 'start' && (!Array.isArray(positions) || !positions.length || positions.length > 3
        || new Set(positions).size !== positions.length || positions.some(value => ![192, 130, 282].includes(value))))) {
      throw new Error('Ungültige SAT>IP-Suchlaufanfrage');
    }
    const url = new URL(this.endpoint);
    url.pathname += '/fhemcms-sat-scan';
    const params = new URLSearchParams({cms:this.cmsDevice, widget:widgetId, op});
    if (job !== undefined) params.set('job', job);
    let options = {credentials:'same-origin', cache:'no-store', redirect:'error', signal};
    if (['start', 'cancel', 'remember', 'share', 'adopt', 'settings'].includes(op)) {
      const token = await this.token();
      if (token) params.set('fwcsrf', token);
      if (op === 'start') params.set('positions', positions.join(','));
      if (op === 'remember') {
        params.set('channel', selection.channel);
        params.set('scanRef', selection.scanRef);
      }
      if (op === 'adopt') params.set('scanRef', selection.scanRef);
      url.searchParams.set('cms', this.cmsDevice);
      params.delete('cms');
      options = {...options, method:'POST', body:params};
    } else {
      url.search = params.toString();
    }
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`SAT>IP-Suchlauf: HTTP ${response.status}`);
    const result = await this.parseJsonResult(await response.text(), 'Ungültige Antwort des SAT>IP-Suchlaufs');
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Ungültige Antwort des SAT>IP-Suchlaufs');
    if (result.error) throw new Error(String(result.error));
    if (op === 'profiles' && (!Array.isArray(result.items) || result.items.length > 256
      || result.items.some(item => !item || !/^[0-9a-f]{64}$/.test(item.scanRef)
        || typeof item.scannedAt !== 'string' || !Number.isSafeInteger(item.tvCount) || item.tvCount < 0
        || !Number.isSafeInteger(item.radioCount) || item.radioCount < 0
        || (item.sources !== undefined && (typeof item.sources !== 'string'
          || !/^(?:auto|[1-4](?:,[1-4]){0,3})$/.test(item.sources)
          || (item.sources !== 'auto' && new Set(item.sources.split(',')).size !== item.sources.split(',').length)))
        || !Array.isArray(item.satellites) || !item.satellites.length
        || item.satellites.length > 3 || new Set(item.satellites).size !== item.satellites.length
        || ![0, 1].includes(item.settingsOnly)
        || (item.includeData !== undefined && typeof item.includeData !== 'boolean')
        || item.satellites.some(value => ![192, 130, 282].includes(value))))) {
      throw new Error('Ungültiger SAT>IP-Receiverkatalog');
    }
    if (op === 'channels' && (!Array.isArray(result.channels) || result.channels.length > 10000
      || result.channels.some((channel, index) => !channel || channel.id !== String(index)
        || typeof channel.name !== 'string' || !channel.name.trim() || channel.name.length > 256
        || /[\x00-\x1f\x7f]/.test(channel.name) || !['tv', 'radio', 'data'].includes(channel.kind)
        || (channel.type !== undefined && channel.type !== channel.kind)
        || (channel.encrypted !== undefined && typeof channel.encrypted !== 'boolean')
        || (channel.quality !== undefined && !(channel.kind === 'tv' ? ['sd', 'hd', 'uhd'].includes(channel.quality)
          : channel.kind === 'radio' && channel.quality === 'audio'))
        || (channel.satellite !== undefined && (!['19.2E', '13.0E', '28.2E'].includes(channel.satellite)
          || ![1, 2, 3, 4].includes(channel.src)))))) {
      throw new Error('Ungültige SAT>IP-Senderliste');
    }
    if (op === 'channels' && result.lastChannel !== undefined
      && !result.channels.some(channel => channel.id === result.lastChannel)) {
      throw new Error('Ungültiger zuletzt gespielter SAT>IP-Sender');
    }
    if (!['idle', 'running', 'cancelling', 'cancelled', 'done'].includes(result.status)) {
      throw new Error('Ungültiger Status des SAT>IP-Suchlaufs');
    }
    if (['completed', 'total', 'failedCount', 'warningCount', 'tvCount', 'radioCount'].some(key =>
      result[key] !== undefined && (!Number.isSafeInteger(result[key]) || result[key] < 0))
      || (result.completed !== undefined && result.total !== undefined && result.completed > result.total)
      || (result.failedCount !== undefined && result.completed !== undefined && result.failedCount > result.completed)
      || (result.warnings !== undefined && (!Array.isArray(result.warnings) || result.warnings.length > 5
        || result.warnings.some(warning => typeof warning !== 'string' || warning.length > 1024)))
      || (result.active !== undefined && (!result.active || typeof result.active !== 'object'
        || ![192, 130, 282].includes(result.active.position) || ![1, 2, 3, 4].includes(result.active.src)
        || !/^(?:1[0-2][0-9]{3})(?:\.[0-9]{1,3})?$/.test(String(result.active.freq))
        || !['h', 'v'].includes(result.active.pol)))) {
      throw new Error('Ungültiger Fortschritt des SAT>IP-Suchlaufs');
    }
    if (op === 'start' && (typeof result.job !== 'string' || !/^[0-9a-f]{64}$/.test(result.job))) {
      throw new Error('Ungültige Kennung des SAT>IP-Suchlaufs');
    }
    if (result.result !== undefined && (!result.result || typeof result.result !== 'object'
      || !/^[0-9a-f]{64}$/.test(result.result.scanRef)
      || typeof result.result.scannedAt !== 'string'
      || !Number.isSafeInteger(result.result.tvCount) || result.result.tvCount < 0
      || !Number.isSafeInteger(result.result.radioCount) || result.result.radioCount < 0)) {
      throw new Error('Ungültiges Ergebnis des SAT>IP-Suchlaufs');
    }
    if (op === 'adopt' && (!result.result || ![0, 1].includes(result.result.settingsOnly)
      || (result.result.includeData !== undefined && typeof result.result.includeData !== 'boolean')
      || typeof result.result.sources !== 'string'
      || !/^(?:auto|[1-4](?:,[1-4]){0,3})$/.test(result.result.sources)
      || (result.result.sources !== 'auto'
        && new Set(result.result.sources.split(',')).size !== result.result.sources.split(',').length)
      || !Array.isArray(result.result.satellites) || !result.result.satellites.length
      || result.result.satellites.length > 3
      || new Set(result.result.satellites).size !== result.result.satellites.length
      || result.result.satellites.some(value => ![192, 130, 282].includes(value)))) {
      throw new Error('Ungültige übernommene SAT>IP-Receiverkonfiguration');
    }
    return result;
  }

  async getBlueprints() {
    const text = await this.command(`get ${this.cmsDevice} version5blueprints`);
    const result = await this.parseJsonResult(text, 'Die Widget-Vorlagen konnten nicht gelesen werden');
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || !Array.isArray(result.items) || result.items.length > 100
      || typeof result.token !== 'string' || !STATE_TOKEN.test(result.token)
      || result.items.some((item) => !item || typeof item !== 'object' || Array.isArray(item)
        || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 64
        || !item.widget || typeof item.widget !== 'object' || Array.isArray(item.widget))) {
      throw new Error('FHEM lieferte eine ungültige Vorlagenliste');
    }
    return result;
  }

  async saveBlueprints(items, token) {
    if (!Array.isArray(items) || items.length > 100 || typeof token !== 'string' || !STATE_TOKEN.test(token)) {
      throw new Error('Ungültige Vorlagenänderung');
    }
    const result = await this.parseJsonResult(
      await this.command(`set ${this.cmsDevice} version5blueprints ${token} ${toBase64(JSON.stringify(items))}`),
      'Die Widget-Vorlagen konnten nicht gespeichert werden',
    );
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || typeof result.token !== 'string' || !STATE_TOKEN.test(result.token)) {
      throw new Error('FHEM bestätigte die Vorlagenänderung nicht');
    }
    return result;
  }

  async saveDraft(config) {
    const result = await this.command(`set ${this.cmsDevice} draft ${toBase64(JSON.stringify(config))}`);
    if (result) {
      throw new Error(result);
    }
  }

  async hasDraft() {
    const text = await this.command(`get ${this.cmsDevice} status`);
    const result = await this.parseJsonResult(text, 'Der Entwurfsstatus konnte nicht gelesen werden');
    if (!result || typeof result !== 'object' || Array.isArray(result) || typeof result.draft !== 'boolean') {
      throw new Error('Unerwartete Antwort für den Entwurfsstatus');
    }
    return result.draft;
  }

  async publishDraft() {
    const result = await this.command(`set ${this.cmsDevice} publish`);
    if (result) {
      throw new Error(result);
    }
  }

  async discardDraft() {
    const result = await this.command(`set ${this.cmsDevice} discard`);
    if (result) {
      throw new Error(result);
    }
  }

  async purgeData() {
    const result = await this.command(`set ${this.cmsDevice} purge ${this.cmsDevice}`);
    if (result) {
      throw new Error(result);
    }
  }

  async getBackups() {
    const text = await this.command(`get ${this.cmsDevice} backups`);
    let list;
    try {
      list = JSON.parse(text);
    } catch (error) {
      throw new Error(text || 'Die Backups konnten nicht gelesen werden');
    }
    if (!Array.isArray(list)) {
      throw new Error('Unerwartete Antwort für die Backup-Liste');
    }
    return list.filter((name) => typeof name === 'string' && BACKUP_NAME.test(name));
  }

  async previewBackupRestore(name) {
    if (typeof name !== 'string' || !BACKUP_NAME.test(name)) {
      throw new Error('Ungültiger Backup-Name');
    }
    const text = await this.command(`get ${this.cmsDevice} restorereview ${name}`);
    const result = await this.parseJsonResult(text, 'Die Wiederherstellungsvorschau konnte nicht gelesen werden');
    if (Number(result?.backup?.schemaVersion) < 5) {
      throw new Error('Dieses Backup verwendet ein nicht mehr unterstütztes Layoutformat');
    }
    const isSupported = (config) => config && typeof config === 'object' && !Array.isArray(config)
      && /^[0-9]{1,6}$/.test(String(config.schemaVersion))
      && Number(config.schemaVersion) >= 5
      && Number(config.schemaVersion) <= (this.widgetTreeSupported ? 7 : this.freeformSupported ? 6 : 5);
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || !isSupported(result.live) || !isSupported(result.backup)
      || typeof result.token !== 'string' || !STATE_TOKEN.test(result.token)) {
      throw new Error('Unerwartete Antwort für die Wiederherstellungsvorschau');
    }
    return result;
  }

  async getRestoreBackups() {
    const text = await this.command(`get ${this.cmsDevice} restorebackups`);
    const list = await this.parseJsonResult(text, 'Die Backup-Liste konnte nicht gelesen werden');
    if (!Array.isArray(list) || list.some((name) => typeof name !== 'string' || !BACKUP_NAME.test(name))) {
      throw new Error('Unerwartete Antwort für die Backup-Liste');
    }
    return list;
  }

  async restoreBackup(name) {
    if (!BACKUP_NAME.test(name)) {
      throw new Error('Ungültiger Backup-Name');
    }
    const result = await this.command(`set ${this.cmsDevice} restore ${name}`);
    if (result) {
      throw new Error(result);
    }
  }

  async listIcons() {
    if (this.demoMode) return [];
    const text = await this.command(`get ${this.cmsDevice} icons`);
    let list;
    try {
      list = JSON.parse(text);
    } catch (error) {
      throw new Error(text || 'Die Icons konnten nicht gelesen werden');
    }
    return Array.isArray(list) ? list.filter((name) => ICON_NAME.test(name)) : [];
  }

  async weather(config) {
    let command;
    if (config?.dataSource === 'fhem_dwd') {
      if (!isValidName(config.device)) throw new Error('Ungültiges DWD_OpenData-Device');
      command = `get ${this.cmsDevice} weather device ${config.device}`;
    } else {
      const { lat, lon } = config?.location || {};
      if (typeof lat !== 'number' || !Number.isFinite(lat) || typeof lon !== 'number' || !Number.isFinite(lon)
        || Number(lat) < -90 || Number(lat) > 90 || Number(lon) < -180 || Number(lon) > 180) {
        throw new Error('Bitte einen gültigen Ort auswählen');
      }
      command = `get ${this.cmsDevice} weather ${Number(lat)} ${Number(lon)}`;
    }
    const result = await this.parseJsonResult(await this.command(command),
      'Die Wetterdaten konnten nicht gelesen werden');
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('Ungültige Wetterantwort');
    }
    if (typeof result.error === 'string' && result.error) {
      throw new Error(result.error);
    }
    if (result.loading !== true && result.status === 'error') {
      throw new Error(typeof result?.message === 'string' ? result.message : 'Ungültige Wetterantwort');
    }
    return result;
  }

  async weatherStations({ lat, lon }) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      throw new Error('Ungültiger Wetterort');
    }
    return this.parseJsonResult(await this.command(`get ${this.cmsDevice} weatherstations ${lat.toFixed(5)} ${lon.toFixed(5)}`),
      'Messstationen konnten nicht geladen werden');
  }

  async weatherTemperature({ device, reading }) {
    if (!isValidName(device) || typeof reading !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(reading)) {
      throw new Error('Ungültiges Temperatur-Reading');
    }
    return this.parseJsonResult(await this.command(`get ${this.cmsDevice} weathertemperature ${device} ${reading}`),
      'Temperatur-Reading konnte nicht geladen werden');
  }

  async weatherGeocode(query) {
    const normalizedQuery = typeof query === 'string' ? query.trim() : '';
    if (typeof query !== 'string' || normalizedQuery.length < 2 || normalizedQuery.length > 80
      || encodeURIComponent(normalizedQuery).length > 240 || /[\u0000-\u001f\u007f]/.test(query)) {
      throw new Error('Bitte einen gültigen Suchbegriff eingeben');
    }
    const result = await this.parseJsonResult(
      await this.command(`get ${this.cmsDevice} weathergeocode ${encodeURIComponent(normalizedQuery)}`),
      'Die Ortssuche konnte nicht gelesen werden');
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('Ungültige Antwort der Ortssuche');
    }
    if (result.loading === true) return { loading: true };
    if (typeof result.error === 'string' && result.error) throw new Error(result.error);
    if (!Array.isArray(result.results)) throw new Error('Ungültige Antwort der Ortssuche');
    return {
      results: result.results.filter((item) => item && typeof item === 'object' && !Array.isArray(item)
        && typeof item.name === 'string' && item.name.length <= 120
        && Number.isFinite(Number(item.lat)) && Number(item.lat) >= -90 && Number(item.lat) <= 90
        && Number.isFinite(Number(item.lon)) && Number(item.lon) >= -180 && Number(item.lon) <= 180
        && typeof item.country === 'string' && /^[A-Z]{2}$/.test(item.country))
        .slice(0, 8)
        .map((item) => ({
          name: item.name.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120),
          lat: Number(item.lat),
          lon: Number(item.lon),
          admin1: typeof item.admin1 === 'string' ? item.admin1.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120) : '',
          country: typeof item.country === 'string' ? item.country.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80) : '',
        })),
    };
  }

  async weatherDevices() {
    const result = await this.parseJsonResult(
      await this.command(`get ${this.cmsDevice} weatherdevices`),
      'Die DWD_OpenData-Devices konnten nicht gelesen werden');
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('Ungültige DWD_OpenData-Geräteliste');
    }
    if (typeof result.error === 'string' && result.error) throw new Error(result.error);
    if (!Array.isArray(result.devices)) throw new Error('Ungültige DWD_OpenData-Geräteliste');
    return { devices: [...new Set(result.devices.filter(isValidName))] };
  }

  async parseJsonResult(text, fallback) {
    let result;
    try {
      result = JSON.parse(text);
    } catch (error) {
      throw new Error(text || fallback);
    }
    return result;
  }

  async systemLogSizes() {
    const deadline = Date.now() + 25000;
    while (true) {
      const result = await this.parseJsonResult(
        await this.command(`get ${this.cmsDevice} systemlogs`), 'Loggrößen konnten nicht gelesen werden');
      if (result?.status === 'pending') {
        if (Date.now() >= deadline) throw new Error('Zeitüberschreitung beim Lesen der Loggrößen');
        await new Promise(resolve => setTimeout(resolve, 500));
        continue;
      }
      if (!Number.isSafeInteger(result?.checkedAt) || result.checkedAt < 0
        || !Array.isArray(result.items) || result.items.length > 100
        || result.items.some(item => !isValidName(item?.name) || !/^(?:FileLog|FHEM)$/.test(item.type)
          || (typeof item.error === 'string' ? !item.error.length
            : !Number.isSafeInteger(item.bytes) || item.bytes < 0
              || !Number.isSafeInteger(item.modifiedAt) || item.modifiedAt < 0))) {
        throw new Error('FHEM lieferte ungültige Loggrößen');
      }
      return result;
    }
  }

  async getFritzSmartDevices() {
      const text = await this.command('jsonlist2 TYPE=FritzSmart');
      let result;
      try { result = JSON.parse(text); } catch { throw new Error('FHEM lieferte keine gültige FritzSmart-Geräteliste'); }
      if (!result || typeof result !== 'object' || !Array.isArray(result.Results) || result.Results.length > 32) {
        throw new Error('FHEM lieferte eine ungültige FritzSmart-Geräteliste');
      }
      return result.Results.flatMap(item => {
        if (!item || !isValidName(item.Name) || item.Internals?.TYPE !== 'FritzSmart') return [];
        const def = typeof item.Internals.DEF === 'string' ? item.Internals.DEF : '';
        const host = typeof item.Internals.HOST === 'string' ? item.Internals.HOST
          : /^[A-Za-z0-9.-]{1,253}$/.test(def) ? def : '';
        const model = typeof item.Internals.MODEL === 'string' && item.Internals.MODEL.length <= 128
          ? item.Internals.MODEL : '';
        return [{name:item.Name,host,model}];
      });
    }

  async getFritzSmartMesh(deviceName) {
      if (!isValidName(deviceName)) throw new Error('Ungültiges FritzSmart-Device');
      if (this.demoMode) throw new Error('FRITZ!Box-Meshdaten sind in der Demo nicht verfügbar');
      const devices = await this.getFritzSmartDevices();
      if (!devices.some(device => device.name === deviceName)) throw new Error('FritzSmart-Device nicht gefunden');
      const sourceHost = devices.find(device => device.name === deviceName)?.host || '';
      const command = `get ${this.cmsDevice} fritzmeshsnapshot ${deviceName}`;
      const deadline = Date.now() + 55000;
      const errors = {
        invalid_arguments:'Ungültige FRITZ!Box-Meshabfrage',
        forbidden:'Keine Berechtigung für die FRITZ!Box-Meshdaten',
        invalid_source:'FritzSmart-Device nicht verfügbar',
        unsupported_version:'FritzSmart oder FRITZ!OS unterstützt den vollständigen Mesh-Snapshot nicht',
        authentication_failed:'FRITZ!Box-Anmeldung fehlgeschlagen; FritzSmart-Zugang prüfen',
        request_failed:'FRITZ!Box-Meshdaten konnten nicht abgerufen werden',
        invalid_data:'FRITZ!Box lieferte ungültige Meshdaten',
        limit_exceeded:'FRITZ!Box-Meshdaten überschreiten die erlaubte Größe',
        unavailable:'Asynchroner FRITZ!Box-Meshabruf ist nicht verfügbar',
        start_failed:'FRITZ!Box-Meshabruf konnte nicht gestartet werden',
        worker_failed:'FRITZ!Box-Meshabruf ist fehlgeschlagen',
        timeout:'Zeitüberschreitung beim FRITZ!Box-Meshabruf',
        rate_limited:'FRITZ!Box-Meshabruf ist vorübergehend gesperrt',
      };
      while (true) {
        const text = await this.command(command);
        if (typeof text !== 'string' || text.length > 524288) throw new Error('Ungültige FRITZ!Box-Meshantwort');
        if (/^Unknown argument fritzmeshsnapshot(?:,|$)/.test(text)) {
          const html = await this.command(`get ${deviceName} meshInfo`);
          if (typeof html !== 'string' || html.length > 131072 || !/<table\b/i.test(html)) {
            throw new Error('FRITZ!Box lieferte keine gültige Mesh-Übersicht');
          }
          return {sourceDevice:deviceName,sourceHost,html,
            warning:'Älteres FHEMCMS: Mesh-Verbindungen sind möglicherweise unvollständig.'};
        }
        let result;
        try { result = JSON.parse(text); } catch { throw new Error('Ungültige FRITZ!Box-Meshantwort'); }
        if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Ungültige FRITZ!Box-Meshantwort');
        if (result.status === 'pending') {
          if (Date.now() >= deadline) throw new Error('Zeitüberschreitung beim FRITZ!Box-Meshabruf');
          await new Promise(resolve => setTimeout(resolve,500));
          continue;
        }
        if (result.status === 'error') {
          throw new Error(typeof result.error === 'string' && Object.hasOwn(errors,result.error)
            ? errors[result.error] : 'FRITZ!Box-Meshabruf ist fehlgeschlagen');
        }
        if (result.status !== 'done' || !Array.isArray(result.devices) || result.devices.length > 2048) {
          throw new Error('Ungültige FRITZ!Box-Meshantwort');
        }
        return {sourceDevice:deviceName,sourceHost,devices:result.devices};
      }
  }

  async getFritzSmartLanDeviceInfo(deviceName, uid) {
    if (!isValidName(deviceName) || !/^landevice[0-9]{1,10}$/.test(uid || '')) {
      throw new Error('Ungültiges FritzSmart-Device oder Mesh-UID');
    }
    const devices = await this.getFritzSmartDevices();
    if (!devices.some(device => device.name === deviceName)) throw new Error('FritzSmart-Device nicht gefunden');
    const response = await this.command(`get ${deviceName} lanDeviceInfo ${uid}`);
    const info = parseFritzSmartLanInfo(response,uid);
    if (!info) throw new Error('FritzSmart lieferte keine gültigen LAN-Gerätedaten');
    return info;
  }

  async logReadings(device, source = 'auto') {
    if (!isValidName(device) || !/^(?:auto|dblog|filelog)$/.test(source)) {
      throw new Error('Ungültiges Device');
    }
    const command = `get ${this.cmsDevice} logreadings ${device} ${source}`;
    const deadline = Date.now() + 1810000;
    let result;
    while (true) {
      result = await this.parseJsonResult(await this.command(command),
        'Die geloggten Readings konnten nicht gelesen werden');
      if (result?.status !== 'pending') break;
      if (Date.now() >= deadline) {
        throw new Error('Zeitüberschreitung beim Ermitteln der geloggten Readings');
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (result?.status === 'error') {
      throw new Error(result.message || 'Die geloggten Readings konnten nicht gelesen werden');
    }
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || !/^(?:dblog|filelog|mixed)$/.test(result.source) || !Array.isArray(result.readings)) {
      throw new Error('FHEM lieferte eine ungültige Reading-Liste');
    }
    return {
      source: result.source,
      readings: result.readings.filter(isValidName),
      ...(Array.isArray(result.warnings) ? {warnings: result.warnings.filter(value => typeof value === 'string')} : {}),
      ...(result.truncated === true ? {truncated:true} : {})
    };
  }

  async logDevices(source = 'auto', signal) {
    if (!/^(?:auto|dblog|filelog)$/.test(source)) throw new Error('Ungültige Quelle');
    const deadline = Date.now() + 1810000;
    while (true) {
      if (signal?.aborted) throw new DOMException('Device-Auswahl abgebrochen', 'AbortError');
      const result = await this.parseJsonResult(
        await this.command(`get ${this.cmsDevice} logdevices ${source}`), 'Log-Cache nicht verfügbar');
      if (result?.status === 'pending') {
        if (Date.now() >= deadline) throw new Error('Zeitüberschreitung beim Aufbau des Log-Caches');
        await new Promise(resolve => setTimeout(resolve, 500));
        continue;
      }
      if (result?.status === 'error') throw new Error(result.message || 'Log-Cache nicht verfügbar');
      if (!Array.isArray(result?.devices) || !Array.isArray(result?.warnings))
        throw new Error('FHEM lieferte eine ungültige Device-Liste');
      return {devices: result.devices.filter(isValidName),
        warnings: result.warnings.filter(value => typeof value === 'string')};
    }
  }

  async history(device, reading, range = '24h', granularity = 'auto', source = 'auto') {
    const validRange = /^(?:24h|7d|30d|365d)$/.test(range) || customHistoryRange(range);
    if (!isValidName(device) || !isValidName(reading) || !validRange
      || !/^(?:auto|raw|15m|1h|1d|1w|1mo|1y)$/.test(granularity) || !/^(?:auto|dblog|filelog)$/.test(source)) {
      throw new Error('Ungültige Verlaufsabfrage');
    }
    const command = `get ${this.cmsDevice} history ${device} ${reading} ${range} ${granularity} ${source}`;
    const deadline = Date.now() + 25000;
    while (true) {
      const result = await this.parseJsonResult(await this.command(command), 'Der Verlauf konnte nicht gelesen werden');
      if (result?.status !== 'pending') {
        if (result?.status === 'error') {
          throw new Error(result.message || 'Der Verlauf konnte nicht geladen werden');
        }
        const points = Array.isArray(result?.points)
          ? result.points.filter((p) => Array.isArray(p) && p.length >= 2
            && p.slice(0, 4).every((n) => typeof n === 'number' && Number.isFinite(n)))
          : [];
        return { ...result, points };
      }
      if (Date.now() >= deadline) {
        throw new Error('Zeitüberschreitung beim Laden des Verlaufs');
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  iconUrl(name) {
    if (!ICON_NAME.test(name)) return '';
    const path = name.split('/').map(encodeURIComponent).join('/');
    return this.demoMode ? new URL(`./icons/${path.endsWith('.svg') ? path : `${path}.svg`}`, window.location.href).pathname
      : `${this.endpoint.pathname.replace(/\/+$/, '')}/icons/${path}`;
  }

  async listMedia() {
    const text = await this.command(`get ${this.cmsDevice} media`);
    let list;
    try {
      list = JSON.parse(text);
    } catch (error) {
      throw new Error(text || 'Die Bilder konnten nicht gelesen werden');
    }
    return Array.isArray(list)
      ? list.filter((name) => typeof name === 'string' && /^[0-9a-f]{32}\.(png|jpg|gif|webp)$/.test(name)).map((name) => `media/${name}`)
      : [];
  }

  async assetAction(request) {
    const text = request.op === 'list'
      ? await this.command(`get ${this.cmsDevice} assets`)
      : await this.command(`set ${this.cmsDevice} assets ${toBase64(JSON.stringify(request))}`);
    const result = await this.parseJsonResult(text, 'Asset-Aktion lieferte keine gültige Antwort');
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Ungültige Assetantwort');
    if (result.error) {
      const error = new Error(result.error);
      error.usage = result.usage;
      throw error;
    }
    if (request.op === 'list') validateAssetState(result);
    if (result.state) validateAssetState(result.state);
    return result;
  }

  async uploadAsset(file, folder, token, { signal, onProgress = () => {}, variantOf } = {}) {
    const started = await this.assetAction({ op: 'begin', token, folder, name: file.name, size: file.size,
      ...(variantOf === undefined ? {} : { variantOf }) });
    if (!/^[0-9a-f]{32}$/.test(started.upload) || started.chunkBytes !== 65536) throw new Error('Ungültige Uploadantwort');
    let finished = false;
    try {
      for (let offset = 0; offset < file.size; offset += started.chunkBytes) {
        if (signal?.aborted) throw new Error('Upload abgebrochen');
        const bytes = new Uint8Array(await file.slice(offset, offset + started.chunkBytes).arrayBuffer());
        let binary = '';
        for (let index = 0; index < bytes.length; index += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
        }
        const reply = await this.assetAction({ op: 'chunk', upload: started.upload, offset, data: btoa(binary) });
        if (reply.received !== offset + bytes.length) throw new Error('Uploadblock wurde nicht bestätigt');
        onProgress(reply.received, file.size);
      }
      if (signal?.aborted) throw new Error('Upload abgebrochen');
      const reply = await this.assetAction({ op: 'finish', token, upload: started.upload });
      if (!reply.state || typeof reply.selected !== 'string') throw new Error('Upload wurde nicht bestätigt');
      finished = true;
      return reply;
    } catch (error) {
      if (!finished) {
        try { await this.assetAction({ op: 'cancel', upload: started.upload }); }
        catch (cleanupError) { throw new Error(`${error.message}; Uploadbereinigung: ${cleanupError.message}`); }
      }
      throw error;
    }
  }

  async uploadMagicBackground() {
    const response = await fetch(new URL('../images/sunnybeach.jpg', import.meta.url),
      { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`Magic-Hintergrund: HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 3 * 1024 * 1024) throw new Error('Ungültige Größe des Magic-Hintergrundbilds');
    if (typeof globalThis.crypto?.getRandomValues !== 'function') {
      throw new Error('Sichere Bereinigungskennung ist nicht verfügbar');
    }
    const tokenBytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const cleanupToken = Array.from(tokenBytes, byte => byte.toString(16).padStart(2, '0')).join('');
    const path = await this.#uploadMedia(bytes, 'magicmedia', cleanupToken);
    return {path, cleanupToken};
  }

  async uploadMedia(bytes) {
    return this.#uploadMedia(bytes, 'media');
  }

  async #uploadMedia(bytes, commandName, cleanupToken) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const tokenArgument = cleanupToken === undefined ? '' : ` ${cleanupToken}`;
    const result = await this.command(`set ${this.cmsDevice} ${commandName} ${btoa(binary)}${tokenArgument}`);
    if (!/^media\/[0-9a-f]{32}\.(png|jpg|gif)$/.test(result)) {
      throw new Error(result || 'Der Bild-Upload ist fehlgeschlagen');
    }
    return result;
  }

  async cleanupMagicBackground(path, cleanupToken) {
    if (typeof path !== 'string' || !/^media\/[0-9a-f]{32}\.(png|jpg|gif)$/.test(path)) {
      throw new Error('Ungültiger Magic-Hintergrundpfad');
    }
    if (typeof cleanupToken !== 'string' || !/^[0-9a-f]{32}$/.test(cleanupToken)) {
      throw new Error('Ungültige Magic-Bereinigungskennung');
    }
    const result = await this.command(`set ${this.cmsDevice} magicmediacleanup ${path} ${cleanupToken}`);
    if (result) throw new Error(result);
  }

  async releaseMagicBackground(path, cleanupToken) {
    if (typeof path !== 'string' || !/^media\/[0-9a-f]{32}\.(png|jpg|gif)$/.test(path)) {
      throw new Error('Ungültiger Magic-Hintergrundpfad');
    }
    if (typeof cleanupToken !== 'string' || !/^[0-9a-f]{32}$/.test(cleanupToken)) {
      throw new Error('Ungültige Magic-Bereinigungskennung');
    }
    const result = await this.command(`set ${this.cmsDevice} magicmediarelease ${path} ${cleanupToken}`);
    if (result) throw new Error(result);
  }

  async setReading(device, command, value) {
    if (!isValidName(device) || !isValidName(command) || !/^-?[0-9]{1,3}(\.[0-9])?$/.test(value)) {
      throw new Error('Ungültiger Sollwert');
    }
    const result = await this.command(`set ${device} ${command} ${value}`);
    if (result) {
      throw new Error(result);
    }
  }

  // Setzt einen Wert oder eine Betriebsart (z. B. controlMode auto) oder sendet einen Befehl ohne Wert (z. B. on), analog zum Thermostat-Dashboard.
  async setCommand(device, command, value) {
    const hasValue = value !== undefined && value !== null && value !== '';
    if (!isValidName(device) || (hasValue ? !isValidName(command) : !isValidSetCommand(command))
      || (hasValue && !/^[A-Za-z0-9_.+-]{1,32}$/.test(value))) {
      throw new Error('Ungültiger Befehl');
    }
    const result = await this.command(hasValue ? `set ${device} ${command} ${value}` : `set ${device} ${command}`);
    if (result) {
      throw new Error(result);
    }
  }

  // Live-Hinweise per WebSocket; die Werte selbst werden anschließend neu gelesen.
  subscribe(devices, onEvent, onState) {
    if (this.demoMode) {
      const subscription = {names:new Set(devices),onEvent,onState};
      this.demoSubscriptions.add(subscription);
      onState('connected');
      this.subscription = subscription;
      return;
    }
    this.unsubscribe();
    const names = new Set(devices.filter(isValidName));
    if (names.size === 0 || !('WebSocket' in window)) {
      onState('polling');
      return;
    }

    this.subscription = { names, onEvent, onState, attempt: 0 };
    this.connect();
  }

  subscribeAll(onEvent, onState) {
    if (this.demoMode) {
      const subscription = {all:true,onEvent,onState};
      this.demoSubscriptions.add(subscription);
      onState('connected');
      this.subscription = subscription;
      return;
    }
    this.unsubscribe();
    if (!('WebSocket' in window)) {
      onState('unavailable');
      return;
    }

    this.subscription = { all: true, onEvent, onState, attempt: 0 };
    onState('connecting');
    this.connect();
  }

  connect() {
    const subscription = this.subscription;
    if (!subscription) {
      return;
    }

    const url = new URL(this.endpoint);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = new URLSearchParams({
      XHR: '1',
      inform: subscription.all
        ? 'type=status;filter=room=all;fmt=JSON'
        : `type=status;filter=NAME=${[...subscription.names].join('|')};fmt=JSON`,
      fw_id: `cms-${Math.random().toString(36).slice(2, 10)}`,
      timestamp: String(Date.now())
    }).toString();

    let socket;
    try {
      socket = new WebSocket(url);
    } catch (error) {
      subscription.onState(subscription.all ? 'unavailable' : 'polling');
      return;
    }
    this.socket = socket;

    socket.addEventListener('open', () => {
      if (this.subscription !== subscription || this.socket !== socket) return;
      subscription.attempt = 0;
      subscription.onState('live');
    });

    socket.addEventListener('message', (event) => {
      if (this.subscription !== subscription || this.socket !== socket) return;
      for (const line of String(event.data).split('\n')) {
        if (!line) {
          continue;
        }
        let data;
        try {
          data = JSON.parse(line);
        } catch (error) {
          continue;
        }
        if (Array.isArray(data) && typeof data[0] === 'string'
          && (subscription.all || subscription.names.has(data[0]))) {
          if (subscription.all) {
            subscription.onEvent(data);
            continue;
          }
          subscription.onEvent(data[0]);
        }
      }
    });

    socket.addEventListener('close', () => {
      if (this.subscription !== subscription || this.socket !== socket) {
        return;
      }
      this.socket = null;
      subscription.onState(subscription.all ? 'reconnecting' : 'polling');
      if (this.subscription !== subscription) return;
      const delay = Math.min(30000, 1000 * 2 ** subscription.attempt);
      subscription.attempt += 1;
      this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
    });
  }

  unsubscribe() {
    this.subscription = null;
    window.clearTimeout(this.reconnectTimer);
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }
}
