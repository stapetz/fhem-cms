import { LitElement, css, html, svg, unsafeCSS } from '../js/fcui-runtime.js';
import { showCmsModal } from '../js/modal-dialog.js';
import { createSpacebarPan, createTwoFingerGesture } from '../js/pan-gesture.js';
import { detailCardCss } from '../js/widget-design.js';
import { openDevicePicker } from '../js/device-picker.js';

const BASE_VIEW = {x:0, y:0, width:800, height:500};
const ROLE_LABELS = {
  gateway:'Gateway', switch:'Switch', ap:'Access Point', server:'Server', nas:'NAS',
  iot:'Smart Home', media:'Medien', camera:'Kamera', printer:'Drucker', client:'Client', unknown:'Unbekannt',
};
const STATE_LABELS = {online:'Online', offline:'Offline', unknown:'Unbekannt'};

function validIPv4(value) {
  if (typeof value !== 'string' || !/^[0-9.]{7,15}$/.test(value)) return false;
  const octets = value.split('.');
  return octets.length === 4 && octets.every(octet => /^(0|[1-9][0-9]{0,2})$/.test(octet)
    && Number(octet) <= 255);
}

function validPrivateSubnet(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{1,3}(?:\.\d{1,3}){3})\/(2[4-9]|30)$/.exec(value);
  if (!match || !validIPv4(match[1])) return false;
  const octets = match[1].split('.').map(Number);
  if (octets[0] !== 10 && !(octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    && !(octets[0] === 192 && octets[1] === 168)) return false;
  const address = ((octets[0] * 256 + octets[1]) * 256 + octets[2]) * 256 + octets[3];
  return address % (2 ** (32 - Number(match[2]))) === 0;
}

function normalizedManualService(service) {
  if (!service || typeof service !== 'object' || Array.isArray(service)
    || typeof service.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(service.id)
    || typeof service.name !== 'string' || !service.name.trim() || service.name.length > 64
    || /[\x00-\x1f\x7f]/.test(service.name) || typeof service.url !== 'string' || service.url.length > 512
    || service.confirmed !== true || !['tab','modal','smart'].includes(service.openMode)) return null;
  try {
    const url = new URL(service.url);
    if (!['http:','https:'].includes(url.protocol) || !url.hostname || url.username || url.password
      || url.search || url.hash) return null;
    return {id:service.id,name:service.name.trim(),url:url.href,openMode:service.openMode,confirmed:true,
      ...(typeof service.appType === 'string' && /^[a-z0-9_-]{1,32}$/.test(service.appType)
        ? {appType:service.appType} : {}),
      ...(typeof service.serverSoftware === 'string' && service.serverSoftware.trim()
        && service.serverSoftware.length <= 40 && !/[\x00-\x1f\x7f]/.test(service.serverSoftware)
        ? {serverSoftware:service.serverSoftware} : {}),
      ...(typeof service.embeddable === 'boolean' ? {embeddable:service.embeddable} : {}),
      ...(typeof service.faviconUrl === 'string' && service.faviconUrl.length <= 512
        && !/["'<>\\`#]/.test(service.faviconUrl)
        && /^https?:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?\/[\x21-\x7e]*$/i.test(service.faviconUrl)
        ? {faviconUrl:service.faviconUrl} : {})};
  } catch { return null; }
}

// Eine HTTP-Oberfläche lässt sich in der HTTPS-Ansicht des CMS nicht einbetten (Mixed Content).
const mixedContent = (service, pageProtocol) => pageProtocol === 'https:' && /^http:/i.test(service?.url || '');

// Warum ein Dienst trotz Startmodus „Dialog“ oder „Smart“ in einem neuen Tab öffnet ('' = Dialog möglich).
// Unbekannte Einbettbarkeit gilt für „Smart“ als nicht einbettbar; „Dialog“ bleibt die ausdrückliche Wahl.
export function serviceTabReason(service, pageProtocol = globalThis.location?.protocol) {
  if (service.openMode === 'tab') return '';
  if (mixedContent(service,pageProtocol)) return 'mixed';
  if (service.embeddable === false) return 'blocked';
  return service.openMode === 'smart' && service.embeddable !== true ? 'unknown' : '';
}

// Tatsächlicher Start eines bestätigten Dienstes: 'tab' oder 'modal'.
export function serviceLaunchMode(service, pageProtocol = globalThis.location?.protocol) {
  return service.openMode === 'tab' || serviceTabReason(service,pageProtocol) ? 'tab' : 'modal';
}

const TAB_REASONS = {
  mixed:'Öffnet in einem neuen Tab: Eine HTTP-Seite lässt sich in der HTTPS-Ansicht des CMS nicht einbetten.',
  blocked:'Öffnet in einem neuen Tab: Die Seite lehnt das Einbetten ab.',
  unknown:'Öffnet in einem neuen Tab: Einbettbarkeit nicht geprüft. Dafür die Web-UI-Erkennung ausführen oder den Startmodus „Dialog“ wählen.',
};

const APP_CATALOG_URL = 'https://raw.githubusercontent.com/homarr-labs/dashboard-icons/main/tree.json';
const APP_ICON_CDN = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/';
const APP_CATALOG_KEY = 'fhem-cms:service-app-catalog:v1';
const APP_CATALOG_TTL = 7 * 86400000;
const APP_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
const APP_TYPE = /^[a-z0-9_-]{1,32}$/;

// Nur bei allowExternalLookups: Dashboard-Icons-Liste aus dem Browser laden und 7 Tage lokal vorhalten.
export async function loadRemoteAppCatalog(storage = globalThis.localStorage, now = Date.now()) {
  try {
    const cached = JSON.parse(storage?.getItem(APP_CATALOG_KEY) || 'null');
    if (cached && Number.isFinite(cached.time) && now >= cached.time && now - cached.time < APP_CATALOG_TTL
      && Array.isArray(cached.slugs) && cached.slugs.length) {
      return cached.slugs.filter(slug => typeof slug === 'string' && APP_SLUG.test(slug)).slice(0,6000);
    }
  } catch { /* unlesbarer Cache wird neu geladen */ }
  const response = await fetch(APP_CATALOG_URL,{credentials:'omit',referrerPolicy:'no-referrer',
    signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error('App-Liste nicht erreichbar');
  const text = await response.text();
  if (text.length > 4194304) throw new Error('App-Liste ist zu groß');
  const tree = JSON.parse(text);
  const slugs = [...new Set((Array.isArray(tree?.svg) ? tree.svg : []).flatMap(file => {
    const slug = typeof file === 'string' && file.endsWith('.svg') ? file.slice(0,-4) : '';
    return APP_SLUG.test(slug) && !/-(?:light|dark)$/.test(slug) ? [slug] : [];
  }))].slice(0,6000);
  if (!slugs.length) throw new Error('App-Liste ist leer');
  try { storage?.setItem(APP_CATALOG_KEY,JSON.stringify({time:now,slugs})); } catch { /* Speicher voll oder gesperrt */ }
  return slugs;
}

export function appSuggestions(query, local = [], remote = [], limit = 8) {
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!needle) return [];
  const known = new Set(local.flatMap(entry => [entry.appType,entry.icon || entry.appType]));
  const entries = [...local,...remote.filter(slug => !known.has(slug)).map(slug => ({appType:slug,icon:slug,
    name:slug.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')}))];
  return entries.flatMap(entry => {
    const type = entry.appType, name = entry.name.toLowerCase();
    const rank = type === needle || name === needle ? 0 : type.startsWith(needle) || name.startsWith(needle) ? 1
      : type.includes(needle) || name.includes(needle) ? 2 : -1;
    return rank < 0 ? [] : [{entry,rank,remote:!local.includes(entry)}];
  }).sort((left,right) => left.rank - right.rank || left.remote - right.remote
    || left.entry.name.localeCompare(right.entry.name,'de'))
    .slice(0,limit).map(item => item.entry);
}

// Alter des Inventars: Online-/Offlineangaben stammen aus dem letzten Scan und können veraltet sein.
// FHEM liefert Serverzeit ohne Zone; das Alter wird deshalb nur in ganzen Tagen genannt.
export function scanAgeText(lastScan, now = Date.now()) {
  const match = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)(?::\d\d)?$/.exec(typeof lastScan === 'string' ? lastScan : '');
  if (!match) return 'Letzter Scan: unbekannt';
  const [,year,month,day,hour,minute] = match;
  const time = new Date(Number(year),Number(month) - 1,Number(day),Number(hour),Number(minute)).getTime();
  const days = Number.isFinite(time) ? Math.floor((now - time) / 86400000) : 0;
  return `Letzter Scan: ${day}.${month}.${year} ${hour}:${minute}${
    days >= 1 ? ` · vor ${days === 1 ? '1 Tag' : `${days} Tagen`}` : ''}`;
}

function ouiStatusText(oui) {
  if (!oui || typeof oui !== 'object') return '';
  if (oui.status === 'updating') return 'Hersteller-DB wird aktualisiert …';
  const date = /^(\d{4})-(\d\d)-(\d\d) /.exec(oui.updated || '');
  return oui.entries > 0 && date
    ? `Hersteller-DB: ${Number(oui.entries).toLocaleString('de-DE')} Hersteller (Stand: ${date[3]}.${date[2]}.${date[1]})`
    : 'Hersteller-DB: nur Basis-Liste aktiv';
}

function parseProbePorts(text) {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (!parts.length) return undefined;
  const ports = parts.map(part => /^[1-9][0-9]{0,4}$/.test(part) ? Number(part) : 0);
  return ports.length <= 12 && new Set(ports).size === ports.length
    && ports.every(port => port >= 1 && port <= 65535) ? ports : null;
}

export function parseFritzSmartMesh(source) {
  if (typeof DOMParser !== 'function' || typeof source !== 'string' || source.length > 131072) return [];
  const document = new DOMParser().parseFromString(source, 'text/html');
  const devices = [];
  for (const table of document.querySelectorAll('table')) {
    let section = '';
    let columns = [];
    for (const row of table.rows) {
      const cells = [...row.cells].map(cell => cell.textContent.trim());
      if (cells.length === 1 && ['Mesh Server','Mesh Clients'].includes(cells[0])) {
        section = cells[0] === 'Mesh Clients' ? 'client' : 'server';
        columns = [];
        continue;
      }
      if (cells[0] === 'UID' && cells.includes('remote_dev_mesh_uid')) {
        columns = cells;
        continue;
      }
      if (!section || !columns.length || cells.length !== columns.length) continue;
      const rowData = Object.fromEntries(columns.map((column,index) => [column,cells[index]]));
      if (!/^landevice[0-9]{1,10}$/.test(rowData.UID || '')) continue;
      const name = [rowData.friendly_name,rowData.name].find(value => value && value.length <= 128
        && !/[\x00-\x1f\x7f]/.test(value));
      if (!name) continue;
      const meshUids = [...new Set((rowData.mesh_UIDs || '').split(',').map(value => value.trim())
        .filter(value => /^[0-9]{1,12}$/.test(value)))];
      devices.push({uid:rowData.UID,name,vendor:typeof rowData.vendorname === 'string'
        && rowData.vendorname.length <= 128 ? rowData.vendorname.replace(/^["'\s]+|["'\s]+$/g,'') : '',section,meshUids,
      remoteUid:/^[0-9]{1,12}$/.test(rowData.remote_dev_mesh_uid || '') ? rowData.remote_dev_mesh_uid : '',
      online:rowData.online === '1' ? true : rowData.online === '0' ? false : null});
      if (devices.length >= 256) return devices;
    }
  }
  return devices;
}

export function parseFritzSmartSnapshot(source) {
  if (!Array.isArray(source) || source.length > 2048) throw new Error('Ungültiger FRITZ!Box-Mesh-Snapshot');
  const flag = value => value === '1' || value === 1 || value === true;
  const clearFlag = value => value === '0' || value === 0 || value === false;
  const uid = value => {
    const text = typeof value === 'string' ? value.trim()
      : Number.isSafeInteger(value) && value >= 0 ? String(value) : '';
    return /^[0-9]{1,12}$/.test(text) ? text : '';
  };
  const clean = value => typeof value === 'string' && value.length <= 128 && !/[\x00-\x1f\x7f]/.test(value)
    ? value.trim() : '';
  const uidCounts = new Map();
  for (const item of source) {
    if (item && typeof item.UID === 'string' && /^landevice[0-9]{1,10}$/.test(item.UID)) {
      uidCounts.set(item.UID,(uidCounts.get(item.UID) || 0) + 1);
    }
  }
  let linkCount = 0;
  const entries = source.flatMap(item => {
    if (!item || uidCounts.get(item.UID) !== 1 || (!flag(item.online) && !flag(item.active))) return [];
    const name = clean(item.name) || clean(item.friendly_name);
    if (!name) return [];
    const linkLists = item.link_list === undefined ? [] : item.link_list;
    if (!Array.isArray(linkLists) || linkLists.length > 64) throw new Error('Ungültige FRITZ!Box-Mesh-Verbindungsliste');
    const links = [];
    for (const list of linkLists) {
      if (!list || !Array.isArray(list.entry) || list.entry.length > 128) {
        throw new Error('Ungültige FRITZ!Box-Mesh-Verbindungsliste');
      }
      links.push(...list.entry);
      linkCount += list.entry.length;
      if (linkCount > 8192) throw new Error('Zu viele FRITZ!Box-Mesh-Verbindungen');
    }
    const meshUids = Array.isArray(item.mesh_UIDs) ? item.mesh_UIDs
      : typeof item.mesh_UIDs === 'string' ? item.mesh_UIDs.split(',') : [item.mesh_UIDs];
    if (meshUids.length > 64) throw new Error('Ungültige FRITZ!Box-Mesh-UIDs');
    return [{uid:item.UID,name,friendlyName:clean(item.friendly_name),vendor:clean(item.vendorname),
      ip:validIPv4(item.ip) ? item.ip : '',
      meshUids:[...new Set(meshUids.map(uid).filter(Boolean))],
      online:flag(item.online) ? true : clearFlag(item.online) ? false : null,
      section:'client',links}];
  });
  const owners = new Map();
  for (const entry of entries) for (const meshUid of entry.meshUids) {
    if (!owners.has(meshUid)) owners.set(meshUid,[]);
    owners.get(meshUid).push(entry);
  }
  for (const entry of entries) {
    const candidates = new Map();
    let ambiguous = false;
    for (const link of entry.links) {
      if (!link || !flag(link.is_connected) || !flag(link.is_uplink)) continue;
      const matches = owners.get(uid(link.remote_dev_mesh_uid)) || [];
      if (matches.length !== 1 || matches[0] === entry) {
        ambiguous = true;
        continue;
      }
      const parent = matches[0];
      const reverse = parent.links.filter(other => other && entry.meshUids.includes(uid(other.remote_dev_mesh_uid)));
      if (reverse.some(other => !flag(other.is_connected) || !clearFlag(other.is_uplink))) {
        ambiguous = true;
        continue;
      }
      const media = link.media_type === 'ethernet' ? 'lan' : 'unknown';
      if (!candidates.has(parent.uid)) candidates.set(parent.uid,new Set());
      candidates.get(parent.uid).add(media);
    }
    if (!ambiguous && candidates.size === 1) {
      const [parentUid,types] = candidates.entries().next().value;
      entry.parentUid = parentUid;
      entry.linkType = types.size === 1 ? [...types][0] : 'unknown';
    }
  }
  const parents = new Set(entries.map(entry => entry.parentUid).filter(Boolean));
  return entries.map(({links,...entry}) => ({...entry,section:parents.has(entry.uid) ? 'server' : 'client'}));
}

function normalizedMeshName(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase().replace(/\.$/,'').replace(/\.fritz\.box$/,'');
}

function vendorGlyph(vendor, name) {
  const text = `${vendor || ''} ${name || ''}`.toLowerCase();
  if (/openwb/.test(text)) return svg`<path d="M12 3 6.5 12h4L9 21l8.5-11h-4.5z"/>`;
  if (/iphone|ipad|apple/.test(text)) return /ipad/.test(text)
    ? svg`<rect x="6" y="3" width="12" height="18" rx="1.5"/><circle cx="12" cy="18.5" r=".6"/><path d="M9 5h6"/>`
    : svg`<rect x="8" y="2.5" width="8" height="19" rx="1.5"/><circle cx="12" cy="18.5" r=".6"/><path d="M10.5 4.5h3"/>`;
  if (/raspberry|rpi/.test(text)) return svg`<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1"/><path d="M7 5V2M12 5V2M17 5V2M7 19v3M12 19v3M17 19v3M5 7H2M5 12H2M5 17H2M19 7h3M19 12h3M19 17h3"/>`;
  return null;
}

function roleGlyph(role) {
  if (role === 'gateway') return svg`<path d="M-9 -2 0 -9l9 7v9h-5V2h-8v5h-5z"/><path d="M-12 8h24"/>`;
  if (role === 'switch') return svg`<rect x="-10" y="-6" width="20" height="12" rx="2"/><circle cx="-6" cy="0" r="1"/><circle cx="-2" cy="0" r="1"/><circle cx="2" cy="0" r="1"/><circle cx="6" cy="0" r="1"/>`;
  if (role === 'ap') return svg`<path d="M-9 -1a13 13 0 0 1 18 0M-6 3a9 9 0 0 1 12 0M-3 7a4 4 0 0 1 6 0"/><circle cx="0" cy="10" r="1"/>`;
  if (role === 'camera') return svg`<path d="M-10 -5h5l2-3h6l2 3h5v13h-20z"/><circle cx="0" cy="1" r="4"/>`;
  if (role === 'server' || role === 'nas') return svg`<rect x="-8" y="-10" width="16" height="8" rx="1"/><rect x="-8" y="2" width="16" height="8" rx="1"/><path d="M-5 -6h2M-5 6h2"/>`;
  if (role === 'media') return svg`<rect x="-10" y="-7" width="20" height="14" rx="2"/><path d="M-3 -3v6l5-3z"/>`;
  if (role === 'printer') return svg`<path d="M-7 -8h14v5h3v11H-10V-3h3z"/><path d="M-6 3h12v5H-6zM6-1h1"/>`;
  return svg`<rect x="-8" y="-8" width="16" height="16" rx="4"/><path d="M-4 0h8M0-4v8"/>`;
}

function addFritzSmartMesh(devices, mesh, sourceHost, detailsByUid = {}) {
  if (!Array.isArray(mesh) || !mesh.length) return devices;
  const aliases = new Map();
  const macOwners = new Map(), ipOwners = new Map();
  for (const device of devices) {
    for (const value of [device.hostname,device.customName,device.name,device.ip]) {
      const key = normalizedMeshName(value);
      if (!key) continue;
      if (!aliases.has(key)) aliases.set(key,[]);
      aliases.get(key).push(device.id);
    }
    for (const [kind,value,map] of [['mac',device.mac,macOwners],['ip',device.ip,ipOwners]]) {
      const key = normalizedMatchValue(kind,value);
      if (!key) continue;
      if (!map.has(key)) map.set(key,[]);
      map.get(key).push(device.id);
    }
  }
  const meshToDevice = new Map();
  const meshCandidates = new Map();
  const claims = new Map();
  const conflictingMacs = new Set();
  for (const entry of mesh) {
    const info = detailsByUid[entry.uid];
    const ids = new Set([entry.name,entry.friendlyName].flatMap(value => aliases.get(normalizedMeshName(value)) || []));
    const encodedMac = /^PC-((?:[0-9a-f]{2}-){5}[0-9a-f]{2})$/i.exec(entry.name || '')?.[1];
    const encodedMacKey = normalizedMatchValue('mac',encodedMac);
    const detailMacKey = normalizedMatchValue('mac',info?.mac);
    if (encodedMacKey && detailMacKey && encodedMacKey !== detailMacKey) conflictingMacs.add(entry.uid);
    for (const [kind,value,map] of [['mac',info?.mac,macOwners],['mac',encodedMac,macOwners],['ip',info?.ip,ipOwners]]) {
      const key = normalizedMatchValue(kind,value);
      if (key) (map.get(key) || []).forEach(id => ids.add(id));
    }
    meshCandidates.set(entry.uid,ids);
    for (const id of ids) claims.set(id,(claims.get(id) || 0) + 1);
  }
  for (const entry of mesh) {
    const ids = meshCandidates.get(entry.uid);
    if (ids.size === 1 && !conflictingMacs.has(entry.uid)) {
      const id = [...ids][0];
      if (claims.get(id) === 1) meshToDevice.set(entry.uid,id);
    }
  }
  const meshUidOwners = new Map();
  for (const entry of mesh) {
    for (const uid of entry.meshUids || []) {
      if (!meshUidOwners.has(uid)) meshUidOwners.set(uid,[]);
      meshUidOwners.get(uid).push(entry);
    }
  }
  const graphParents = new Map(devices.map(device => [device.id,device.parentId || '']));
  const meshParents = new Map();
  const proposedParents = new Map();
  for (const entry of mesh) {
    const childId = meshToDevice.get(entry.uid) || `fritz:${entry.uid}`;
    const child = devices.find(device => device.id === childId);
    if (child?.parentId) continue;
    const directCandidates = entry.parentUid
      ? mesh.filter(parent => parent.uid === entry.parentUid && parent.uid !== entry.uid)
      : entry.remoteUid
      ? mesh.filter(parent => parent.uid === entry.remoteUid && parent.uid !== entry.uid && parent.section === 'server') : [];
    const candidates = [...new Map([...directCandidates,...(meshUidOwners.get(entry.remoteUid) || [])
      .filter(parent => parent.uid !== entry.uid && parent.section === 'server')]
      .map(parent => [parent.uid,parent])).values()];
    if (candidates.length !== 1) continue;
    const parentId = meshToDevice.get(candidates[0].uid) || `fritz:${candidates[0].uid}`;
    proposedParents.set(entry.uid,{childId,parentId});
    graphParents.set(childId,parentId);
  }
  for (const [entryUid,{childId,parentId}] of proposedParents) {
    const visited = new Set([childId]);
    let cursor = parentId, cyclic = false;
    while (cursor) {
      if (visited.has(cursor)) { cyclic = true; break; }
      visited.add(cursor);
      cursor = graphParents.get(cursor) || '';
    }
    if (!cyclic) meshParents.set(entryUid,parentId);
  }
  const enrichment = new Map();
  const routerOnlyDevices = [];
  for (const entry of mesh) {
    const id = meshToDevice.get(entry.uid) || `fritz:${entry.uid}`;
    const device = devices.find(item => item.id === id);
    const info = detailsByUid[entry.uid];
    const parentId = meshParents.get(entry.uid) || '';
    const role = sourceHost && (device?.ip || info?.ip) === sourceHost ? 'gateway'
      : entry.section === 'server' && /FRITZ!Box/i.test(entry.vendor) ? 'ap' : device?.role || 'unknown';
    const enriched = {...device,
      id,
      name:device?.name || entry.friendlyName || entry.name,
      mac:device?.mac || info?.mac || '',
      ip:device?.ip || info?.ip || entry.ip || '',
      hostname:device?.hostname || entry.name,
      vendor:device?.vendor || entry.vendor,
      state:device?.state || (info?.online === true || entry.online === true ? 'online'
        : info?.online === false ? 'offline' : 'unknown'),
      connectionType:device?.connectionType || 'unknown',
      parentId:device?.parentId || '',
      meshOnly:!device,
      meshDeviceType:info?.deviceType || '',
      meshConnectionType:info?.deviceType === 'lan' || info?.deviceType === 'wlan'
        || info?.deviceType === 'plc' ? info.deviceType : entry.linkType || device?.meshConnectionType || 'unknown',
      ...(info?.state?.length ? {routerState:info.state.join(' · ')} : {}),
      role,
      roleSuggested:Boolean(device?.roleSuggested) && role === device.role,
      meshUid:entry.uid,meshPresence:entry.online === true ? 'present' : 'unknown',
      meshParentId:parentId};
    enrichment.set(id,enriched);
    if (!device) routerOnlyDevices.push(enriched);
  }
  return [...devices.map(device => enrichment.get(device.id) || device),...routerOnlyDevices];
}

function normalizedDevices(data) {
  const source = data?.devices;
  const entries = Array.isArray(source) ? source.map((device, index) => [String(index),device])
    : source && typeof source === 'object' ? Object.entries(source) : [];
  const seen = new Set();
  const records = entries.slice(0,100).flatMap(([key,device]) => {
    if (!device || typeof device !== 'object' || device.ignored === true) return [];
    const id = [device.id,device.mac,key].find(value => typeof value === 'string'
      && /^[A-Za-z0-9._:-]{1,64}$/.test(value));
    if (!id || seen.has(id)) return [];
    const name = [device.customName,device.hostname,device.name,device.ip,id].find(value =>
      typeof value === 'string' && value.length > 0 && value.length <= 64 && !/[\u0000-\u001f\u007f]/.test(value));
    if (!name) return [];
    seen.add(id);
    const mac = typeof device.mac === 'string' && /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(device.mac)
      ? device.mac.toUpperCase() : /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(key) ? key.toUpperCase() : '';
    return [{source:device,id,name,mac}];
  });
  const ids = new Set(records.map(record => record.id));
  return records.map(({source:device,id,name,mac}) => ({
    id,
    mac,
    name,
    customName:typeof device.customName === 'string' ? device.customName : '',
    hostname:typeof device.hostname === 'string' ? device.hostname : '',
    vendor:typeof device.vendor === 'string' ? device.vendor : '',
    firstSeen:typeof device.firstSeen === 'string' ? device.firstSeen : '',
    lastSeen:typeof device.lastSeen === 'string' ? device.lastSeen : '',
    notes:typeof device.notes === 'string' ? device.notes : '',
    ip:validIPv4(device.ip) ? device.ip : '',
    role:Object.hasOwn(ROLE_LABELS, device.role) ? device.role : 'unknown',
    // Rollenvorschlag aus der Herstellerliste: sichtbar, aber nicht bestätigt.
    roleSuggested:device.roleSource === 'oui' && Object.hasOwn(ROLE_LABELS, device.role),
    state:Object.hasOwn(STATE_LABELS, device.state) ? device.state
      : typeof device.online === 'boolean' ? device.online ? 'online' : 'offline' : 'unknown',
    connectionType:['lan','wlan'].includes(device.connectionType) ? device.connectionType : 'unknown',
    parentId:[device.parentId,device.parentMac].find(parent => typeof parent === 'string'
      && ids.has(parent) && parent !== id) || '',
    services:Array.isArray(device.services) ? device.services.map(normalizedManualService).filter(Boolean).slice(0,32) : [],
  }));
}

function normalizedMatchValue(kind, value) {
  if (typeof value !== 'string' || value.length > 253 || /[\x00-\x20\x7f]/.test(value)) return '';
  const trimmed = value.trim();
  if (kind === 'mac') {
    const compact = trimmed.replace(/[:-]/g,'').toUpperCase();
    return /^[0-9A-F]{12}$/.test(compact) ? compact : '';
  }
  if (kind === 'ip') return validIPv4(trimmed) ? trimmed : '';
  const hostname = trimmed.replace(/\.$/,'').toLowerCase();
  return /^[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,251}[A-Za-z0-9])?$/.test(hostname)
    && !validIPv4(hostname) ? hostname : '';
}

export function matchFhemNetworkDevices(devices, fhemDevices) {
  const byIdentity = new Map();
  for (const device of Array.isArray(devices) ? devices : []) {
    const identities = {mac:[device.mac],ip:[device.ip],hostname:[device.hostname]};
    for (const [kind,values] of Object.entries(identities)) {
      for (const value of values) {
        const normalized = normalizedMatchValue(kind,value);
        if (!normalized) continue;
        const key = `${kind}:${normalized}`;
        if (!byIdentity.has(key)) byIdentity.set(key,new Set());
        byIdentity.get(key).add(device.id);
      }
    }
  }

  const matches = new Map();
  for (const fhemDevice of Array.isArray(fhemDevices) ? fhemDevices : []) {
    if (typeof fhemDevice?.name !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(fhemDevice.name)) continue;
    const linkedIds = new Set();
    const ambiguousIds = new Set();
    for (const kind of ['mac','ip','hostname']) {
      const values = fhemDevice.networkIdentity?.[kind];
      if (!Array.isArray(values)) continue;
      for (const value of values) {
        const normalized = normalizedMatchValue(kind,value);
        const ids = normalized ? byIdentity.get(`${kind}:${normalized}`) : undefined;
        if (!ids?.size) continue;
        if (ids.size > 1) ids.forEach(id => ambiguousIds.add(id));
        else linkedIds.add([...ids][0]);
      }
    }
    if (linkedIds.size > 1) linkedIds.forEach(id => ambiguousIds.add(id));
    for (const id of new Set([...linkedIds,...ambiguousIds])) {
      if (!matches.has(id)) matches.set(id,{devices:new Map(),ambiguous:false});
      const entry = matches.get(id);
      entry.devices.set(fhemDevice.name,{
        name:fhemDevice.name,
        alias:typeof fhemDevice.alias === 'string' ? fhemDevice.alias : '',
        type:typeof fhemDevice.type === 'string' ? fhemDevice.type : '',
        state:typeof fhemDevice.networkState === 'string' ? fhemDevice.networkState : '',
      });
      if (ambiguousIds.has(id)) entry.ambiguous = true;
    }
  }

  return Object.fromEntries((Array.isArray(devices) ? devices : []).map(device => {
    const entry = matches.get(device.id);
    const linked = entry ? [...entry.devices.values()] : [];
    const status = !linked.length ? 'none' : entry.ambiguous || linked.length > 1 ? 'ambiguous' : 'matched';
    return [device.id,{status,devices:linked}];
  }));
}

function primaryDeviceKey(device, routerDevice) {
  if (device.meshOnly && device.meshUid && routerDevice) return `mesh:${routerDevice}:${device.meshUid}`;
  return `id:${device.id}`;
}

function matchesPrimaryDevice(device, key, routerDevice) {
  if (!key) return false;
  return key === `id:${device.id}` || (device.mac && key === `mac:${device.mac}`)
    || (device.meshUid && routerDevice && key === `mesh:${routerDevice}:${device.meshUid}`);
}

function findPrimaryDevice(devices, key, routerDevice, mesh = [], sourceHost = '') {
  if (!key && routerDevice) key = 'source';
  if (key === 'source') {
    if (!routerDevice || !validIPv4(sourceHost)) return undefined;
    const sources = mesh.filter(entry => entry.ip === sourceHost);
    if (sources.length !== 1) return undefined;
    const matches = devices.filter(device => device.meshUid === sources[0].uid);
    return matches.length === 1 ? matches[0] : undefined;
  }
  const matches = devices.filter(device => matchesPrimaryDevice(device,key,routerDevice));
  return matches.length === 1 ? matches[0] : undefined;
}

function nodePositions(devices, availableWidth = BASE_VIEW.width, primaryId = '') {
  const width = Math.max(320, Math.round(availableWidth));
  const minCardWidth = 280, maxCardWidth = 300;
  const cardHeight = 64;
  const rowPitch = 104, indent = 80;
  const compareDevices = (left,right) => left.name.localeCompare(right.name,'de')
    || left.id.localeCompare(right.id,'de');
  const byId = new Map(devices.map(device => [device.id,device]));
  const children = new Map();
  for (const device of devices) {
    const parentId = device.parentId || device.meshParentId;
    if (!byId.has(parentId) || parentId === device.id) continue;
    if (!children.has(parentId)) children.set(parentId,[]);
    children.get(parentId).push(device);
  }
  for (const siblings of children.values()) siblings.sort(compareDevices);
  const roots = devices.filter(device => !byId.has(device.parentId || device.meshParentId)
    && children.get(device.id)?.length)
    .sort((left,right) => Number(right.id === primaryId) - Number(left.id === primaryId)
      || Number(right.role === 'gateway') - Number(left.role === 'gateway') || compareDevices(left,right));
  const visited = new Set();
  const clusters = roots.map(root => {
    const items = [];
    const visit = (device,depth,parentId = '') => {
      if (visited.has(device.id)) return;
      visited.add(device.id);
      items.push({device,depth,parentId});
      for (const child of children.get(device.id) || []) visit(child,depth + 1,device.id);
    };
    visit(root,0);
    return {root,items};
  });
  const standalonePrimary = devices.find(device => device.id === primaryId && !visited.has(device.id));
  const unassigned = devices.filter(device => !visited.has(device.id) && device !== standalonePrimary).sort(compareDevices);
  const maxDepth = Math.max(0,...clusters.flatMap(cluster => cluster.items.map(item => item.depth)));
  const minColumnWidth = minCardWidth + maxDepth * indent;
  const layoutWidth = Math.max(width, minColumnWidth + 48);
  const cardWidth = Math.min(maxCardWidth,layoutWidth - 48 - maxDepth * indent);
  const positions = new Map();
  const sections = [], trunks = [], branches = [];
  let treeEnd = 24;
  if (standalonePrimary) {
    sections.push({x:24,y:32,label:'Hauptbox / Internetzugang'});
    positions.set(standalonePrimary.id,{x:24,y:96,width:cardWidth,height:cardHeight,depth:0});
    treeEnd = 160;
  }
  if (clusters.length) {
    sections.push({x:24,y:treeEnd + 8,label:'Bestätigte Verbindungen'});
    treeEnd += 40;
  }
  clusters.forEach(cluster => {
    const clusterTop = treeEnd;
    cluster.items.forEach((item,itemIndex) => {
      const x = 24 + item.depth * indent;
      const y = clusterTop + itemIndex * rowPitch + cardHeight / 2;
      positions.set(item.device.id,{x,y,width:cardWidth,height:cardHeight,depth:item.depth});
    });
    const childrenByParent = new Map();
    for (const item of cluster.items) {
      if (!item.parentId) continue;
      if (!childrenByParent.has(item.parentId)) childrenByParent.set(item.parentId,[]);
      childrenByParent.get(item.parentId).push(item);
    }
    for (const [parentId,items] of childrenByParent) {
      const parent = positions.get(parentId);
      if (!parent || !items.length) continue;
      const railX = parent.x + 10;
      const childY = Math.max(...items.map(item => positions.get(item.device.id).y));
      trunks.push({x:railX,y1:parent.y + cardHeight / 2,y2:childY});
      for (const item of items) {
        const child = positions.get(item.device.id);
        const device = item.device;
        const connectionType = device.parentId ? device.connectionType : device.meshConnectionType;
        branches.push({x1:railX,x2:child.x,y:child.y,connectionType});
      }
    }
    treeEnd += cluster.items.length * rowPitch + 24;
  });

  let height = treeEnd;
  if (unassigned.length) {
    const labelY = height + 24;
    sections.push({x:24,y:labelY,label:`Weitere Geräte ohne bestätigten Parent (${unassigned.length})`});
    const startY = labelY + 46 + cardHeight / 2;
    unassigned.forEach((device,index) => {
      positions.set(device.id,{x:24,y:startY + index * rowPitch,width:cardWidth,height:cardHeight,depth:0});
    });
    height = startY + Math.max(0,unassigned.length - 1) * rowPitch + cardHeight / 2 + 24;
  }
  return {positions,width:layoutWidth,height:Math.max(BASE_VIEW.height,height),trunks,branches,sections};
}

const formatView = view => `${view.x} ${view.y} ${view.width} ${view.height}`;

// Gerätenamen sind fremde Daten: Markdown-, Tabellen- und HTML-Zeichen werden maskiert. Ein führendes
// =, - oder @ (ein + ist bereits maskiert) bekäme in einer Tabellenkalkulation Formelbedeutung.
const markdownCell = value => String(value ?? 'Unbekannt').replace(/\\/g,'\\\\')
  .replace(/([`*_{}\[\]()#+!|])/g,'\\$1')
  .replace(/[\r\n\x00-\x1f\x7f]+/g,' ').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  .replace(/^(\s*)([=@-])/,'$1\\$2');

export function buildNetworkDocumentation({devices = [], fhemMatches = {}, subnet = '', lastScan = '',
  fhemStatus = 'unavailable', fhemError = '', createdAt = new Date().toISOString()} = {}) {
  const rows = [...devices].sort((left,right) => left.name.localeCompare(right.name,'de')).map(device => {
    const parent = devices.find(item => item.id === (device.parentId || device.meshParentId));
    const match = fhemMatches[device.id];
    const fhem = match?.status === 'matched' ? match.devices.map(item =>
      `${item.name}${item.type ? ` (${item.type})` : ''}`).join(', ')
      : match?.status === 'ambiguous' ? `Mehrdeutig: ${match.devices.map(item => item.name).join(', ')}` : 'Kein Treffer';
    const linkType = device.parentId ? device.connectionType : device.meshConnectionType;
    const meshType = device.meshDeviceType === 'plc' ? 'Powerline'
      : device.meshDeviceType === 'lan' ? 'LAN' : device.meshDeviceType === 'wlan' ? 'WLAN' : '';
    return [device.name,device.ip || 'Keine IPv4',device.mac || 'Keine MAC',device.vendor || 'Unbekannt',
      `${ROLE_LABELS[device.role] || ROLE_LABELS.unknown}${device.roleSuggested ? ' (Vorschlag)' : ''}`,
      STATE_LABELS[device.state] || STATE_LABELS.unknown,
      parent?.name || 'Kein bestätigter Parent',
      parent ? linkType === 'lan' ? 'LAN' : linkType === 'wlan' ? 'WLAN'
        : linkType === 'plc' ? 'Powerline' : 'Unbekannt' : 'Unbekannt',
      fhem,meshType,device.meshUid || '',
      (device.services || []).map(service => normalizedManualService(service))
        .filter(Boolean).map(service => `${service.name}: ${service.url} (${service.openMode}, ${
          service.embeddable !== undefined ? 'automatisch erkannt' : 'manuell eingetragen'})`).join('; ')
        || 'Keine bestätigten Dienste'];
  });
  const header = ['Gerät','IPv4','MAC','Hersteller','Rolle','Status','Verbunden mit','Verbindung','FHEM-Device','Routertyp','Mesh-UID','Bestätigte Dienste'];
  const table = [header,...rows].map(row => `| ${row.map(markdownCell).join(' | ')} |`);
  return [
    '# Netzwerkdokumentation',
    '',
    `Erstellt: ${markdownCell(createdAt)}`,
    `Scanbereich: ${markdownCell(subnet || 'Nicht festgelegt')}`,
    `Letzter Inventarscan: ${markdownCell(lastScan || 'Unbekannt')}`,
    `FHEM-Abgleich: ${markdownCell(fhemStatus === 'loaded' ? 'read-only, exakte Identitätsfelder' : fhemError || 'Nicht verfügbar')}`,
    '',
    'Die Inventarliste ist CMS-weit gemeinsam. Nur bestätigte Parents und Router-UIDs bilden Verbindungen ab; unbekannte Werte werden nicht geraten.',
    'Die Router- und FHEM-Informationen sind read-only. Der Export selbst prüft keine Ports oder Dienste.',
    '',
    table.join('\n'),
    '',
  ].join('\n');
}

export class FHEMCMSNetworkMap extends LitElement {
  static properties = {
    config:{attribute:false}, data:{attribute:false}, services:{attribute:false},
    routerCandidates:{state:true}, routerMesh:{state:true}, routerLoading:{state:true}, routerError:{state:true},
    routerDeviceInfo:{state:true},
    fhemLookupStatus:{state:true}, fhemLookupError:{state:true}, fhemMatches:{state:true},
    exportingDocumentation:{state:true}, exportStatus:{state:true}, exportError:{state:true},
    editRouterDevice:{state:true}, editRouterRefreshMinutes:{state:true}, editPrimaryDevice:{state:true},
    infoRouterDevice:{state:true},
    viewOnly:{type:Boolean,attribute:'view-only'}, view:{state:true}, mapWidth:{state:true},
    selectedDeviceId:{state:true}, editCustomName:{state:true}, editRole:{state:true},
    editServices:{state:true}, newServiceName:{state:true}, newServiceUrl:{state:true}, newServiceConfirmed:{state:true},
    newServiceMode:{state:true}, serviceError:{state:true}, activeService:{state:true},
    probePorts:{state:true}, probeUrl:{state:true}, probing:{state:true}, probeStatus:{state:true},
    newServiceAppType:{state:true}, serviceIcons:{state:true}, brokenIcons:{state:true}, ouiUpdating:{state:true},
    appSearchTarget:{state:true}, appCatalog:{state:true}, appCatalogStatus:{state:true},
    editConnectionType:{state:true}, editParentMac:{state:true}, deviceError:{state:true}, deviceSaving:{state:true},
    editTitle:{state:true}, editShowTitle:{state:true}, editSubnet:{state:true}, error:{state:true},
    scanning:{state:true}, scanMessage:{state:true}, scanError:{state:true}, pageProtocol:{state:true},
  };

  #resizeObserver;
  #routerRefreshTimer;
  #routerRetryTimer;
  #routerRetryCount = 0;
  #routerRefreshKey = '';
  #routerSource = '';
  #routerSnapshot = 0;
  #primaryPicker;
  #fhemLookupPromise;
  #panController;
  #panClickGuard = false;
  #touchGesture;
  #touchView = null;
  #spaceNode = '';
  #iconRequests = new Set();
  #iconsLoading = false;
  #iconsCaching = false;

  static styles = css`
    :host { display:block; min-width:0; min-height:0; container-type:inline-size; color:var(--cms-text,inherit); }
    * { box-sizing:border-box; }
    .tile { display:flex; flex-direction:column; gap:8px; min-width:0; min-height:0; height:100%; padding:12px;
      overflow:hidden; border:1px solid var(--cms-frame,#7f8c84); border-radius:20px;
      background:var(--cms-surface,#202e27); }
    header { display:flex; align-items:center; gap:8px; min-width:0; }
    h3,h2 { margin:0; min-width:0; overflow-wrap:anywhere; font-size:clamp(.85rem,5cqi,1.3rem);
      line-height:1.2; text-align:var(--cms-widget-title-align,left); }
    header h3 { flex:1; }
    .main { display:flex; flex:1; flex-direction:column; min-height:0; gap:8px; }
    .subtitle { flex:none; min-width:0; overflow:hidden; color:var(--cms-muted,#a5c9b2);
      font-size:.75rem; line-height:1.2; text-overflow:ellipsis; white-space:nowrap; }
    /* Kein overscroll-behavior:contain: am Kartenende scrollt das Mausrad die umgebende Seite bzw. das Modal weiter. */
    .map-preview { position:relative; display:block; flex:1; min-height:80px; width:100%; overflow:auto;
      scrollbar-gutter:stable; border-radius:12px; background:var(--cms-bg,#17231e); }
    .map-preview svg { display:block; width:100%; height:auto; min-height:100%; touch-action:pan-y; }
    .map-tools { position:sticky; top:8px; z-index:2; display:flex; justify-content:flex-end; gap:4px;
      height:48px; margin-bottom:-48px; padding:0 8px; pointer-events:none; }
    .map-tools button { pointer-events:auto; }
    .map-tools button:disabled { opacity:.55; }
    .map-preview .example { position:absolute; top:6px; right:6px; z-index:1; background:var(--cms-surface,#202e27); }
    .scan-overlay { position:absolute; inset:0; z-index:3; display:grid; place-content:center; justify-items:center;
      gap:10px; background:var(--cms-backdrop,rgb(0 0 0 / .48)); color:var(--cms-text,#edf4ef); text-align:center; }
    .spinner { width:36px; height:36px; border:3px solid currentColor; border-right-color:transparent;
      border-radius:50%; animation:network-spin .8s linear infinite; }
    .probe-overlay { position:absolute; inset:0; z-index:20; display:grid; place-content:center; justify-items:center;
      gap:12px; padding:24px; background:var(--cms-backdrop,rgb(0 0 0 / .58)); color:var(--cms-text,#edf4ef);
      text-align:center; }
    .probe-overlay[hidden] { display:none; }
    .probe-overlay p { max-width:32rem; margin:0; color:var(--cms-muted,#a5c9b2); }
    @keyframes network-spin { to { transform:rotate(360deg); } }
    @media (prefers-reduced-motion:reduce) { .spinner { animation-duration:2.4s; } }
    .empty { display:grid; flex:1; min-height:80px; place-content:center; gap:8px; padding:16px;
      text-align:center; color:var(--cms-muted,#a5c9b2); }
    .empty strong { color:var(--cms-text,inherit); }
    .summary { display:flex; align-items:center; justify-content:space-between; gap:8px; min-width:0;
      color:var(--cms-muted,#a5c9b2); font-size:.8rem; }
    .summary span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .summary-text { display:grid; gap:2px; min-width:0; }
    button { display:inline-flex; align-items:center; justify-content:center; flex:none; min-width:48px; min-height:48px;
      padding:8px 12px;
      border:1px solid var(--cms-frame,#7f8c84); border-radius:14px; color:inherit;
      background:var(--cms-surface-raised,#2a3b32); cursor:pointer; }
    .tile button, .map-tools button { display:inline-grid; place-items:center; width:48px; height:48px; padding:8px; }
    button svg { width:22px; height:22px; fill:none; stroke:currentColor; stroke-width:1.8;
      stroke-linecap:round; stroke-linejoin:round; }
    button:focus-visible { outline:2px solid var(--cms-accent,#64d2ff); outline-offset:3px; }
    button:disabled { opacity:.55; cursor:default; }
    :host([view-only]) [data-open-config] { display:none; }
    .example { padding:4px 8px; border:1px solid var(--cms-border,#43564a); border-radius:999px;
      color:var(--cms-muted,#a5c9b2); font-size:.75rem; white-space:nowrap; }
    .router-info { width:48px; height:48px; }
    dialog[data-router-info-dialog] { width:min(94vw,32rem); height:fit-content; max-height:90vh;
      overflow:auto; padding:1.25rem; }
    dialog[data-router-info-dialog] form { display:grid; gap:12px; }
    dialog[data-config-dialog] { width:min(94vw,38rem); height:fit-content; min-height:0;
      max-height:min(94dvh,52rem); overflow:auto; padding:1.25rem; }
    dialog { width:min(96vw,1100px); height:min(92dvh,820px); max-width:none; max-height:92dvh;
      padding:0; overflow:hidden; border:1px solid var(--cms-border,#43564a); border-radius:1rem;
        color:var(--cms-text,#edf4ef); background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); font:inherit; }
    dialog button:not(.cms-close-button) { padding:.35rem .9rem; border:1px solid var(--cms-border,#43564a);
      border-radius:.5rem; }
    dialog button:not(.cms-close-button):hover:not(:disabled) { background:var(--cms-surface-hover,#34493e); }
    /* Gerätedetails folgen dem gemeinsamen Detaildialog: Kopf, scrollender Inhalt mit Karten, fester Fuß. */
    dialog[data-device-dialog] { width:min(94vw,1100px); max-width:calc(100vw - 24px); height:fit-content;
      max-height:calc(100vh - 24px); max-height:calc(100dvh - 24px); padding:0; overflow:hidden; }
    dialog[data-device-dialog], dialog[data-service-dialog] {
      -webkit-backdrop-filter:blur(12px); backdrop-filter:blur(12px); }
    dialog[data-device-dialog][open], dialog[data-service-dialog][open] { display:flex; flex-direction:column; }
    /* Kein flex:1 (Basis 0): In Safari fällt ein Dialog mit inhaltsabhängiger Höhe sonst auf null Höhe zusammen. */
    dialog[data-device-dialog] form { display:flex; flex:0 1 auto; flex-direction:column; gap:0; min-height:0; }
    .detail-header { display:flex; flex:none; align-items:center; justify-content:space-between; gap:12px;
      padding:12px 16px; border-bottom:1px solid rgba(128,128,128,.25); }
    .detail-heading { display:grid; gap:2px; min-width:0; }
    .detail-header h3 { margin:0; font-size:1.25rem; line-height:1.2; text-align:left; overflow-wrap:anywhere; }
    .detail-subtitle { margin:0; color:var(--cms-muted,#a5c9b2); font-size:.9rem; overflow-wrap:anywhere; }
    .detail-body { display:grid; flex:0 1 auto; align-content:start; gap:16px; min-height:0; padding:16px; overflow:auto;
      overscroll-behavior:contain; container-type:inline-size; }
    .detail-card { display:grid; gap:.75rem; min-width:0; ${unsafeCSS(detailCardCss)} }
    .detail-card > h4 { margin:0; font-size:1rem; }
    .detail-fields { grid-template-columns:repeat(2,minmax(0,1fr)); }
    .detail-fields > h4 { grid-column:1/-1; }
    .detail-body > .status:empty { display:none; }
    .detail-footer { flex:none; padding:12px 16px; border-top:1px solid rgba(128,128,128,.25); }
    @container (width < 560px) {
      .detail-fields, .detail-body .service-editor, .detail-body .service-probe { grid-template-columns:minmax(0,1fr); }
      .detail-body .service-editor .check { grid-column:auto; }
    }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .62)); }
    .map-preview.pan-ready svg { cursor:grab; }
    .map-preview[data-panning] svg, .map-preview.panning svg { cursor:grabbing; }
    .legend { display:flex; flex-wrap:wrap; gap:8px 16px; color:var(--cms-muted,#a5c9b2); font-size:.8rem; }
    .legend span { display:inline-flex; align-items:center; gap:6px; }
    .legend i { width:10px; height:10px; border-radius:50%; background:var(--cms-muted,#a5c9b2); }
    .legend .link-sample { width:28px; height:2px; border-radius:0; background:var(--cms-muted,#a5c9b2); }
    .legend [data-connection="wlan"] { background:repeating-linear-gradient(90deg,var(--cms-muted,#a5c9b2) 0 6px,transparent 6px 10px); }
    .legend [data-connection="plc"] { background:repeating-linear-gradient(90deg,var(--cms-muted,#a5c9b2) 0 6px,transparent 6px 9px,var(--cms-muted,#a5c9b2) 9px 11px,transparent 11px 15px); }
    .legend [data-connection="unknown"] { background:radial-gradient(circle,var(--cms-muted,#a5c9b2) 1px,transparent 1.5px) left center / 5px 2px repeat-x; }
    .legend .legend-note { width:100%; color:var(--cms-muted,#a5c9b2); }
    .legend [data-online] { background:var(--cms-success,#30d158); }
    .legend [data-offline] { background:var(--cms-danger,#ff453a); }
    .node-card { fill:var(--cms-surface,#202e27); stroke:var(--cms-border-subtle,#43564a); stroke-width:1; }
    .role-icon { fill:none; stroke:var(--cms-muted,#a5c9b2); stroke-width:1.6; stroke-linecap:round; stroke-linejoin:round; }
    .device-node { cursor:pointer; }
    .device-node:focus-visible { outline:2px solid var(--cms-accent,#64d2ff); outline-offset:4px; }
    .state-online { stroke:var(--cms-success,#30d158); }
    .state-offline { stroke:var(--cms-danger,#ff453a); }
    .node-dot { fill:var(--cms-muted,#a5c9b2); }
    .node-dot.state-online { fill:var(--cms-success,#30d158); }
    .node-dot.state-offline { fill:var(--cms-danger,#ff453a); }
    .node-state { fill:var(--cms-muted,#a5c9b2); font-size:12px; text-anchor:end; }
    .device-node rect[role=button]:focus-visible { stroke:var(--cms-accent,#64d2ff); stroke-width:4; }
    .edge { fill:none; stroke:var(--cms-muted,#a5c9b2); stroke-width:2.5; stroke-linecap:round; stroke-linejoin:round; }
    .edge[data-trunk] { opacity:.55; }
    .edge[data-wlan] { stroke-dasharray:8 7; }
    .edge[data-plc] { stroke-dasharray:10 4 2 4; }
    .edge[data-unknown] { stroke-dasharray:2 7; opacity:.65; }
    .section-label { fill:var(--cms-muted,#a5c9b2); font-size:14px; font-weight:600; }
    .node-name { fill:var(--cms-text,#edf4ef); font-size:16px; font-weight:600; }
    .node-meta { fill:var(--cms-muted,#a5c9b2); font-size:13px; }
    .node-service-icon { pointer-events:none; }
    .node-service-link { pointer-events:auto; cursor:pointer; }
    .node-service-link:focus-visible > g > rect { stroke:var(--cms-accent,#64d2ff); stroke-width:2; }
    .node-service-link:hover [data-service-fallback] rect { stroke:var(--cms-accent,#64d2ff); }
    .node-service-fallback-text { fill:var(--cms-text,#edf4ef); font-size:9px; font-weight:700; text-anchor:middle; }
    .node-manufacturer-glyph { fill:none; stroke:var(--cms-muted,#a5c9b2); stroke-width:1.4; stroke-linecap:round; stroke-linejoin:round; }
    .status { min-height:1.2em; margin:0; color:var(--cms-danger,#ff6961); }
    form { display:grid; gap:12px; }
    form label { display:grid; gap:.25rem; min-width:0; font-size:.9rem; }
    form input:not([type=checkbox]) { box-sizing:border-box; width:100%; min-width:0; min-height:48px; padding:.4rem .5rem;
      border:1px solid var(--cms-border,#43564a); border-radius:.5rem; color:inherit; background:var(--cms-bg,#17231e);
      font:inherit; }
    form small { color:var(--cms-muted,#a5c9b2); line-height:1.4; }
    form input[type=checkbox] { width:24px; height:24px; accent-color:var(--cms-accent,#64d2ff); }
    form select { width:100%; min-width:0; min-height:48px; padding:.4rem .5rem; border:1px solid var(--cms-border,#43564a);
      border-radius:.5rem; color:inherit; background:var(--cms-bg,#17231e); font:inherit; }
    /* Einheitliche Auswahllisten: eigener Pfeil statt Systemdarstellung (Safari). */
    form select { appearance:none; -webkit-appearance:none;
      background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%238a9a8f' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E");
      background-repeat:no-repeat; background-position:right .5em center; background-size:.65em; padding-right:1.6em; }
    .device-details { display:grid; grid-template-columns:repeat(auto-fit,minmax(13rem,1fr)); gap:12px 16px; margin:0; }
    .device-details div { min-width:0; }
    .device-details dt { color:var(--cms-muted,#a5c9b2); font-size:.8rem; }
    .device-details dd { margin:2px 0 0; overflow-wrap:anywhere; }
    .service-list { display:grid; gap:10px; min-width:0; }
    .service-item { display:grid; gap:8px; min-width:0; padding:10px; border:1px solid var(--cms-frame,#7f8c84);
      border-radius:8px; background:var(--cms-surface-raised,#2a3b32); }
    .service-heading { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; }
    .service-url { overflow-wrap:anywhere; color:var(--cms-muted,#a5c9b2); }
    .service-editor { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
    .service-editor .check { grid-column:1/-1; }
    .service-probe { grid-template-columns:repeat(2,minmax(0,1fr)); }
    .service-probe > :not(label) { grid-column:1/-1; }
    .service-probe button { justify-self:start; }
    .service-note { margin:0; color:var(--cms-muted,#a5c9b2); line-height:1.4; }
    .service-title { display:flex; align-items:center; gap:8px; min-width:0; overflow-wrap:anywhere; }
    .service-logo { display:inline-grid; place-items:center; flex:none; width:28px; height:28px; }
    .service-logo img { display:block; width:28px; height:28px; object-fit:contain; }
    .service-logo svg { width:22px; height:22px; fill:none; stroke:var(--cms-muted,#a5c9b2); stroke-width:1.6;
      stroke-linecap:round; stroke-linejoin:round; }
    .app-field { display:grid; gap:6px; min-width:0; grid-column:1/-1; }
    .app-suggestions { display:flex; flex-wrap:wrap; gap:8px; min-width:0; }
    .app-suggestions button { justify-content:flex-start; gap:8px; max-width:100%; text-align:left; }
    .app-suggestions small { color:var(--cms-muted,#a5c9b2); }
    .summary-actions { display:flex; flex:none; gap:4px; }
    .node-logo { pointer-events:none; }
    dialog[data-service-dialog] { width:min(96vw,1100px); height:min(92dvh,820px); padding:0; }
    /* Flex statt Grid mit height:100%: Safari löst die Prozenthöhe des Iframes sonst gegen den ganzen Bereich auf
       und schiebt es über den Tab-Link. Der Dienstdialog hat eine feste Höhe, daher ist die Basis 0 hier sicher. */
    .service-content { display:flex; flex:1 1 0; flex-direction:column; gap:12px; min-height:0; padding:16px; }
    .service-content iframe { display:block; flex:1 1 0; box-sizing:border-box; width:100%; min-height:0;
      border:1px solid var(--cms-frame,#7f8c84); border-radius:8px; background:var(--cms-bg,#17231e); }
    .service-fallback { flex:none; overflow-wrap:anywhere; }
    .check { display:flex; align-items:center; gap:8px; }
    .actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
    .actions button { min-width:96px; }
    @container (width < 300px) { .summary { font-size:.72rem; } .tile { padding:8px; } }
    @media (max-width:560px) {
      dialog[data-config-dialog] { width:min(94vw,38rem); max-height:90dvh; padding:16px; }
      .map-tools { top:4px; height:44px; margin-bottom:-44px; padding:0 4px; }
      .map-tools { height:48px; margin-bottom:-48px; }
      .map-tools button { width:48px; height:48px; min-width:48px; min-height:48px; }
      .legend { font-size:.72rem; }
      .device-details { grid-template-columns:minmax(0,1fr); }
      .service-editor { grid-template-columns:minmax(0,1fr); }
      .service-editor .check { grid-column:auto; }
      .service-probe { grid-template-columns:minmax(0,1fr); }
    }
  `;

  constructor() {
    super();
    this.config = {};
    this.data = null;
    this.services = {};
    this.routerCandidates = [];
    this.routerMesh = [];
    this.routerSourceHost = '';
    this.routerLoading = false;
    this.routerError = '';
    this.routerDeviceInfo = {};
    this.fhemLookupStatus = 'idle';
    this.fhemLookupError = '';
    this.fhemMatches = {};
    this.fhemDevices = [];
    this.exportingDocumentation = false;
    this.exportStatus = '';
    this.exportError = '';
    this.editRouterDevice = '';
    this.editRouterRefreshMinutes = 15;
    this.editPrimaryDevice = '';
    this.viewOnly = false;
    this.view = null;
    this.mapWidth = BASE_VIEW.width;
    this.editTitle = '';
    this.editShowTitle = true;
    this.editSubnet = '';
    this.error = '';
    this.scanning = false;
    this.pageProtocol = globalThis.location?.protocol || '';
    this.scanMessage = '';
    this.scanError = '';
    this.panGesture = null;
    this.selectedDeviceId = '';
    this.editCustomName = '';
    this.editServices = [];
    this.newServiceName = '';
    this.newServiceUrl = '';
    this.newServiceMode = 'tab';
    this.newServiceConfirmed = false;
    this.serviceError = '';
    this.activeService = null;
    this.probePorts = '';
    this.probeUrl = '';
    this.probing = false;
    this.probeStatus = '';
    this.newServiceAppType = '';
    this.serviceIcons = null;
    this.brokenIcons = new Set();
    this.ouiUpdating = false;
    this.appSearchTarget = '';
    this.appCatalog = [];
    this.appCatalogStatus = 'idle';
    this.editRole = 'unknown';
    this.editConnectionType = 'unknown';
    this.editParentMac = '';
    this.deviceError = '';
    this.deviceSaving = false;
  }

  get devices() {
    const source = this.routerCandidates.find(item => item.name === this.config.routerDevice);
    return addFritzSmartMesh(normalizedDevices(this.data),this.routerMesh,
      this.routerSourceHost || source?.host || '',this.routerDeviceInfo);
  }

  updated(changed) {
    this.#setMapWidth(this.clientWidth);
    // Wie bei den Diagrammen: Leertaste über der Karte schaltet das Verschieben mit der Maus frei.
    if (!this.#panController) {
      const stage = this.renderRoot.querySelector('[data-map-stage]');
      if (stage) this.#panController = createSpacebarPan(stage);
    }
    // Touch: zwei Finger verschieben und zoomen den Ausschnitt, ein Finger scrollt weiterhin nativ.
    if (!this.#touchGesture) {
      const stage = this.renderRoot.querySelector('[data-map-stage]');
      if (stage) {
        this.#touchGesture = createTwoFingerGesture(stage,{
          start:origin => this.#startTouchView(stage,origin),
          move:state => this.#moveTouchView(state),
          end:() => this.#endTouchView(),
        });
      }
    }
    if (changed.has('config')) this.#configureRouterRefresh();
    if (this.fhemLookupStatus === 'loaded'
      && (changed.has('data') || changed.has('routerMesh') || changed.has('routerDeviceInfo'))) {
      this.fhemMatches = matchFhemNetworkDevices(this.devices,this.fhemDevices);
    }
    if (changed.has('data') || changed.has('serviceIcons')) {
      if (!this.serviceIcons && Object.values(this.data?.devices || {}).some(device => device?.services?.length)) {
        void this.#loadServiceIcons();
      }
      void this.#cacheMissingIcons();
    }
  }

  connectedCallback() {
    super.connectedCallback();
    if (typeof ResizeObserver === 'function') {
      this.#resizeObserver = new ResizeObserver(entries => {
        this.#setMapWidth(entries[0].contentRect.width);
      });
      this.#resizeObserver.observe(this);
    }
    void this.#loadNetworkMap();
    if (!this.config.routerDevice && this.services?.getFritzSmartDevices) {
      void this.#loadRouterCandidates().then(candidates => {this.routerCandidates = candidates;});
    }
    this.#configureRouterRefresh();
  }

  #setMapWidth(hostWidth) {
    const stage = this.renderRoot?.querySelector('[data-map-stage]');
    const width = Math.max(320, Math.floor(stage?.clientWidth ? stage.clientWidth - 1 : hostWidth - 24));
    if (width !== this.mapWidth) {
      this.mapWidth = width;
      this.view = null;
    }
  }

  #configureRouterRefresh() {
    const source = this.config.routerDevice || '';
    const interval = [5,15,30,60].includes(Number(this.config.routerRefreshMinutes))
      ? Number(this.config.routerRefreshMinutes) : 15;
    const key = `${source}:${interval}`;
    if (key === this.#routerRefreshKey) return;
    this.#routerRefreshKey = key;
    if (source !== this.#routerSource) {
      this.#routerSource = source;
      this.#routerSnapshot++;
      this.routerMesh = [];
      this.routerDeviceInfo = {};
      this.routerSourceHost = '';
      this.routerError = '';
    }
    clearInterval(this.#routerRefreshTimer);
    clearTimeout(this.#routerRetryTimer);
    this.#routerRefreshTimer = undefined;
    this.#routerRetryTimer = undefined;
    this.#routerRetryCount = 0;
    if (!source || typeof this.services?.getFritzSmartMesh !== 'function') {
      this.routerMesh = [];
      return;
    }
    void this.#refreshRouterMesh();
    this.#routerRefreshTimer = setInterval(() => {
      if (document.visibilityState !== 'hidden' && !this.scanning) void this.#refreshRouterMesh();
    }, interval * 60 * 1000);
  }

  async #refreshRouterMesh() {
    const source = this.config.routerDevice;
    if (!source || this.routerLoading || typeof this.services?.getFritzSmartMesh !== 'function') return;
    const snapshot = this.#routerSnapshot;
    let stale = false;
    this.routerLoading = true;
    this.routerError = '';
    try {
      const result = await this.services.getFritzSmartMesh(source);
      if (!this.isConnected || this.config.routerDevice !== source || this.#routerSnapshot !== snapshot) {
        stale = true;
        return;
      }
      if (result.sourceDevice && result.sourceDevice !== source) throw new Error('Falsche FRITZ!Box-Datenquelle');
      const mesh = Array.isArray(result.devices) ? parseFritzSmartSnapshot(result.devices)
        : parseFritzSmartMesh(result.html);
      this.routerSourceHost = result.sourceHost || '';
      this.#routerSnapshot++;
      this.routerDeviceInfo = {};
      this.routerMesh = mesh;
      this.routerError = result.warning || '';
      if (this.routerMesh.length) {
        this.#routerRetryCount = 0;
        clearTimeout(this.#routerRetryTimer);
        this.#routerRetryTimer = undefined;
      } else {
        this.routerError = result.warning || 'FRITZ!Box lieferte keine auswertbaren Meshgeräte.';
        this.#scheduleRouterRetry(source);
      }
    } catch (error) {
      if (this.isConnected && this.config.routerDevice === source && this.#routerSnapshot === snapshot) {
        this.routerError = error?.message || 'FRITZ!Box-Meshdaten konnten nicht geladen werden.';
        this.#scheduleRouterRetry(source);
      } else {
        stale = true;
      }
    } finally {
      this.routerLoading = false;
      if (stale && this.isConnected && this.config.routerDevice) {
        void this.#refreshRouterMesh();
      }
    }
  }

  #scheduleRouterRetry(source) {
    if (!this.isConnected || this.config.routerDevice !== source || this.#routerRetryTimer
      || this.#routerRetryCount >= 3) return;
    const delays = [1000,3000,8000];
    const delay = delays[this.#routerRetryCount++];
    this.#routerRetryTimer = setTimeout(() => {
      this.#routerRetryTimer = undefined;
      if (this.isConnected && this.config.routerDevice === source) void this.#refreshRouterMesh();
    },delay);
  }

  disconnectedCallback() {
    this.#primaryPicker?.abort();
    this.#routerSnapshot++;
    this.#routerRefreshKey = '';
    this.#resizeObserver?.disconnect();
    clearInterval(this.#routerRefreshTimer);
    clearTimeout(this.#routerRetryTimer);
    this.#panController?.dispose();
    this.#panController = undefined;
    this.#touchGesture?.dispose();
    this.#touchGesture = undefined;
    super.disconnectedCallback();
  }

  async #loadNetworkMap() {
    if (this.data !== null || this.loadingNetworkMap || typeof this.services?.getNetworkMap !== 'function') return;
    this.loadingNetworkMap = true;
    try {
      this.data = await this.services.getNetworkMap();
    } catch (error) {
      this.data = {status:'error',error:error?.message || 'Netzwerkinventar konnte nicht geladen werden',devices:{}};
    } finally {
      this.loadingNetworkMap = false;
    }
  }

  async openConfig(options = {}) {
    this.editTitle = this.config.title || '';
    this.editShowTitle = this.config.showTitle !== false;
    this.editSubnet = this.config.subnet || '';
    this.editPrimaryDevice = this.config.primaryDevice || '';
    this.error = '';
    this.routerCandidates = await this.#loadRouterCandidates();
    this.editRouterDevice = this.routerCandidates.some(device => device.name === options.routerDevice)
      ? options.routerDevice : this.config.routerDevice || '';
    this.editRouterRefreshMinutes = [5,15,30,60].includes(Number(this.config.routerRefreshMinutes))
      ? Number(this.config.routerRefreshMinutes) : 15;
    await this.updateComplete;
    showCmsModal(this.renderRoot.querySelector('[data-config-dialog]'));
  }

  async #openRouterInfo() {
    if (!this.routerCandidates.length && typeof this.services?.getFritzSmartDevices === 'function') {
      this.routerCandidates = await this.#loadRouterCandidates();
      if (!this.isConnected) return;
    }
    this.infoRouterDevice = this.config.routerDevice || (this.routerCandidates.length === 1 ? this.routerCandidates[0].name : '');
    await this.updateComplete;
    showCmsModal(this.renderRoot.querySelector('[data-router-info-dialog]'));
  }

  async #configureRouterFromInfo() {
    const device = this.infoRouterDevice;
    if (!device || !this.routerCandidates.some(item => item.name === device)) return;
    this.renderRoot.querySelector('[data-router-info-dialog]').close();
    if (typeof this.services?.openNetworkSettings === 'function') this.services.openNetworkSettings(device);
    else if (!this.viewOnly) await this.openConfig({routerDevice:device});
  }

  async #loadRouterCandidates() {
    if (typeof this.services?.getFritzSmartDevices !== 'function') return [];
    try {
      const devices = await this.services.getFritzSmartDevices();
      this.routerError = '';
      return Array.isArray(devices) ? devices : [];
    } catch (error) {
      this.routerError = error?.message || 'FRITZ!Box-Geräte konnten nicht geladen werden.';
      return [];
    }
  }

  async #saveConfig(event) {
    event.preventDefault();
    const title = this.editTitle.trim();
    if (title.length > 64 || /[\u0000-\u001f\u007f]/.test(title)) {
      this.error = 'Der Titel ist ungültig (max. 64 Zeichen, keine Steuerzeichen).';
      return;
    }

    const subnet = this.editSubnet.trim();
    if (subnet && !validPrivateSubnet(subnet)) {
      this.error = 'Privates, ausgerichtetes IPv4-Netz von /24 bis /30 eingeben.';
      return;
    }
    const next = structuredClone(this.config || {});
    if (title) next.title = title;
    else delete next.title;
    next.showTitle = this.editShowTitle;
    if (subnet) next.subnet = subnet;
    else delete next.subnet;
    if (this.editRouterDevice) {
      next.routerDevice = this.editRouterDevice;
      next.routerRefreshMinutes = Number(this.editRouterRefreshMinutes);
    } else {
      delete next.routerDevice;
      delete next.routerRefreshMinutes;
    }
    if (this.editPrimaryDevice) next.primaryDevice = this.editPrimaryDevice;
    else delete next.primaryDevice;
    try {
      if (typeof this.services?.saveWidget !== 'function') throw new Error('Speicherdienst fehlt.');
      await this.services.saveWidget(next);
      this.config = next;
      this.renderRoot.querySelector('[data-config-dialog]').close();
    } catch (error) {
      this.error = error?.message || 'Speichern fehlgeschlagen.';
    }
  }

  async #pickPrimaryDevice() {
    this.#primaryPicker?.abort();
    const picker = new AbortController();
    this.#primaryPicker = picker;
    const candidates = [
      {name:this.editRouterDevice ? 'Automatisch (FritzSmart-Datenquelle)' : 'Nicht festgelegt',key:''},
      ...(this.editRouterDevice ? [{name:'Wie FritzSmart-Datenquelle',key:'source'}] : []),
      ...this.devices.filter(device => !device.meshOnly || (this.config.routerDevice
        && this.editRouterDevice === this.config.routerDevice))
        .map(device => ({name:device.name,alias:device.ip || device.mac || '',
          key:primaryDeviceKey(device,this.config.routerDevice)})),
    ];
    const selected = await openDevicePicker({title:'Hauptbox / Internetzugang auswählen',
      services:{listAllDevices:async () => candidates},signal:picker.signal});
    if (this.#primaryPicker === picker) this.#primaryPicker = undefined;
    if (selected && this.isConnected && this.renderRoot.querySelector('[data-config-dialog]')?.open) {
      this.editPrimaryDevice = selected.key;
    }
  }

  async #scanNetwork() {
    if (this.scanning || this.services?.networkMapScanAllowed !== true
      || typeof this.services?.scanNetwork !== 'function') return;
    this.scanMessage = '';
    this.scanError = '';
    if (!validPrivateSubnet(this.config.subnet)) {
      this.scanError = 'In den Widgeteinstellungen zuerst ein privates, ausgerichtetes IPv4-Netz von /24 bis /30 setzen.';
      return;
    }
    this.scanning = true;
    try {
      this.data = await this.services.scanNetwork(this.config.id);
      const count = Object.keys(this.data?.devices || {}).length;
      this.scanMessage = count ? `Scan abgeschlossen: ${count} Geräte gefunden.`
        : 'Scan abgeschlossen; keine Geräte im ARP-Cache gefunden.';
    } catch (error) {
      this.scanError = error?.message || 'Netzwerkscan fehlgeschlagen.';
    } finally {
      this.scanning = false;
    }
  }

  async openDevice(deviceId) {
    const device = this.devices.find(item => item.id === deviceId);
    if (!device) return;
    this.selectedDeviceId = device.id;
    this.editCustomName = device.customName;
    this.editRole = device.role;
    this.editConnectionType = device.connectionType;
    this.editParentMac = this.devices.find(item => item.id === (device.parentId || device.meshParentId))?.mac || '';
    this.editServices = structuredClone(device.services || []);
    this.newServiceName = '';
    this.newServiceUrl = '';
    this.newServiceMode = 'tab';
    this.newServiceConfirmed = false;
    this.serviceError = '';
    this.probePorts = '';
    this.probeUrl = '';
    this.probeStatus = '';
    this.newServiceAppType = '';
    this.appSearchTarget = '';
    this.deviceError = '';
    void this.#loadServiceIcons();
    if (device.meshUid) void this.#loadRouterDeviceInfo(device.meshUid);
    void this.#loadFhemDevices();
    await this.updateComplete;
    const dialog = this.renderRoot.querySelector('[data-device-dialog]');
    showCmsModal(dialog);
    // Jedes Gerät beginnt oben, auch wenn zuvor in einem anderen Gerät gescrollt wurde.
    const body = dialog.querySelector('[data-detail-body]');
    if (body) body.scrollTop = 0;
  }

  async #loadFhemDevices() {
    if (this.fhemLookupStatus === 'loading') return this.#fhemLookupPromise;
    if (this.fhemLookupStatus !== 'idle') return;
    if (this.services?.networkMapEditAllowed !== true || typeof this.services?.listAllDevices !== 'function') {
      this.fhemLookupStatus = 'unavailable';
      return;
    }
    this.fhemLookupStatus = 'loading';
    this.fhemLookupError = '';
    const promise = (async () => { try {
      const devices = await this.services.listAllDevices();
      if (!Array.isArray(devices) || devices.length > 2000) throw new Error('FHEM-Geräteliste ist ungültig.');
      this.fhemDevices = devices;
      this.fhemMatches = matchFhemNetworkDevices(this.devices,devices);
      this.fhemLookupStatus = 'loaded';
    } catch (error) {
      this.fhemLookupError = error?.message || 'FHEM-Devices konnten nicht gelesen werden.';
      this.fhemLookupStatus = 'error';
    } })();
    this.#fhemLookupPromise = promise;
    try { await promise; } finally { this.#fhemLookupPromise = undefined; }
  }

  async #exportDocumentation() {
    if (this.exportingDocumentation || this.services?.networkMapEditAllowed !== true) return;
    this.exportingDocumentation = true;
    this.exportStatus = '';
    this.exportError = '';
    try {
      await this.#loadFhemDevices();
      const markdown = buildNetworkDocumentation({
        devices:this.devices,
        fhemMatches:this.fhemMatches,
        subnet:this.config.subnet,
        lastScan:this.data?.meta?.lastScan,
        fhemStatus:this.fhemLookupStatus,
        fhemError:this.fhemLookupError,
      });
      const blob = new Blob([markdown],{type:'text/markdown;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `netzwerkdokumentation-${String(this.config.id || 'netzwerk').replace(/[^A-Za-z0-9_-]/g,'_')}.md`;
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url),0);
      this.exportStatus = 'Netzwerkdokumentation heruntergeladen.';
    } catch (error) {
      this.exportError = error?.message || 'Netzwerkdokumentation konnte nicht erstellt werden.';
    } finally {
      this.exportingDocumentation = false;
    }
  }

  async #loadRouterDeviceInfo(uid) {
    if (!/^landevice[0-9]{1,10}$/.test(uid || '') || this.routerDeviceInfo[uid]
      || !this.config.routerDevice || typeof this.services?.getFritzSmartLanDeviceInfo !== 'function') return;
    const source = this.config.routerDevice, snapshot = this.#routerSnapshot;
    this.routerDeviceInfo = {...this.routerDeviceInfo,[uid]:{pending:true}};
    try {
      const info = await this.services.getFritzSmartLanDeviceInfo(source,uid);
      if (!this.isConnected || this.config.routerDevice !== source || this.#routerSnapshot !== snapshot) return;
      this.routerDeviceInfo = {...this.routerDeviceInfo,[uid]:info};
      const inventoryMatch = normalizedDevices(this.data).find(device => device.mac === info.mac
        || Boolean(info.ip && device.ip === info.ip));
      if (inventoryMatch) this.selectedDeviceId = inventoryMatch.id;
      if (this.fhemLookupStatus === 'loaded') this.fhemMatches = matchFhemNetworkDevices(this.devices,this.fhemDevices);
    } catch (error) {
      if (!this.isConnected || this.config.routerDevice !== source || this.#routerSnapshot !== snapshot) return;
      this.routerDeviceInfo = {...this.routerDeviceInfo,[uid]:{error:error?.message || 'Routerdetails nicht verfügbar'}};
    }
  }

  #addManualService() {
    const name = this.newServiceName.trim();
    const url = this.newServiceUrl.trim();
    const id = `manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
    if (this.editServices.length >= 32) {
      this.serviceError = 'Es sind höchstens 32 bestätigte Dienste pro Gerät erlaubt.';
      return;
    }
    if (!this.newServiceConfirmed) {
      this.serviceError = 'Bitte bestätigen, dass Name und URL manuell geprüft wurden.';
      return;
    }
    if (this.newServiceAppType && !APP_TYPE.test(this.newServiceAppType)) {
      this.serviceError = 'App-Typ: nur Kleinbuchstaben, Ziffern und Bindestriche, z. B. home-assistant.';
      return;
    }
    const service = normalizedManualService({id,name,url,openMode:this.newServiceMode,confirmed:true,
      ...(this.newServiceAppType ? {appType:this.newServiceAppType} : {})});
    if (!service) {
      this.serviceError = 'Name und absolute HTTP(S)-URL ohne Zugangsdaten, Query oder Fragment eingeben.';
      return;
    }
    this.editServices = [...this.editServices,service];
    this.newServiceName = '';
    this.newServiceUrl = '';
    this.newServiceAppType = '';
    this.appSearchTarget = '';
    this.newServiceMode = 'tab';
    this.newServiceConfirmed = false;
    this.serviceError = '';
  }

  #updateManualService(id, field, value) {
    this.editServices = this.editServices.map(service => {
      if (service.id !== id) return service;
      if (field === 'appType' && !value) {
        const {appType, ...rest} = service;
        return rest;
      }
      if (field !== 'url') return {...service,[field]:value};
      const {serverSoftware, embeddable, faviconUrl, ...manual} = service;
      return {...manual,url:value,confirmed:false};
    });
    this.serviceError = '';
  }

  #closeDevice() {
    if (this.deviceSaving || this.probing) return;
    this.renderRoot.querySelector('[data-device-dialog]')?.close();
  }

  // Kopf wie in den übrigen Detaildialogen: Titel, Zusatzzeile und das gemeinsame Schließen-X.
  #deviceHeader(title, subtitle) {
    return html`<header class="detail-header">
      <div class="detail-heading">
        <h3 id="network-device-title" data-device-title>${title}</h3>
        ${subtitle ? html`<p class="detail-subtitle" data-device-subtitle>${subtitle}</p>` : ''}
      </div>
      <button type="button" class="cms-close-button" data-close-device aria-label="Gerätedetails schließen"
        title="Gerätedetails schließen" @click=${() => this.#closeDevice()}>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 4l16 16M20 4L4 20"/></svg></button>
    </header>`;
  }

  async #loadServiceIcons() {
    if (this.serviceIcons || this.#iconsLoading || typeof this.services?.getServiceIcons !== 'function') return;
    this.#iconsLoading = true;
    try {
      this.serviceIcons = await this.services.getServiceIcons();
    } catch {
      this.serviceIcons = {external:false,folder:'device-icons',icons:{},pending:[],missing:[],catalog:[]};
    } finally {
      this.#iconsLoading = false;
    }
  }

  // Nur gespeicherte Dienste lösen (bei freigegebenen externen Abrufen) genau einen Cache-Auftrag je Icon aus.
  async #cacheMissingIcons() {
    const state = this.serviceIcons;
    if (!state?.external || this.#iconsCaching || this.services?.networkMapEditAllowed !== true
      || typeof this.services?.cacheServiceIcons !== 'function') return;
    const known = new Set([...Object.keys(state.icons),...state.missing]);
    const wanted = [...new Set(normalizedDevices(this.data).flatMap(device => device.services)
      .map(service => service.appType).filter(slug => typeof slug === 'string' && slug !== 'web'
        && APP_SLUG.test(slug) && !known.has(slug) && !this.#iconRequests.has(slug)))].slice(0,8);
    if (!wanted.length) return;
    wanted.forEach(slug => this.#iconRequests.add(slug));
    this.#iconsCaching = true;
    try {
      this.serviceIcons = await this.services.cacheServiceIcons(wanted);
    } catch { /* fehlende Icons bleiben beim Standardsymbol */ } finally {
      this.#iconsCaching = false;
    }
  }

  #iconUrl(appType) {
    const icons = this.serviceIcons?.icons;
    if (typeof appType !== 'string' || !icons || !Object.hasOwn(icons,appType)
      || typeof this.services?.serviceIconUrl !== 'function') return '';
    try {
      const url = this.services.serviceIconUrl(icons[appType]);
      return this.brokenIcons.has(url) ? '' : url;
    } catch { return ''; }
  }

  #logo(url) {
    return html`<span class="service-logo" aria-hidden="true">${url && !this.brokenIcons.has(url)
      ? html`<img src=${url} alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer"
        @error=${() => {this.brokenIcons = new Set([...this.brokenIcons,url]);}}>`
      : html`<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`}</span>`;
  }

  async #openAppSearch(target) {
    this.appSearchTarget = target;
    await this.#loadServiceIcons();
    if (!this.serviceIcons?.external || this.appCatalogStatus !== 'idle') return;
    this.appCatalogStatus = 'loading';
    try {
      this.appCatalog = await loadRemoteAppCatalog();
      this.appCatalogStatus = 'loaded';
    } catch {
      this.appCatalogStatus = 'error';
    }
  }

  #renderAppField(target, value, name, change) {
    const active = this.appSearchTarget === target;
    const suggestions = active ? appSuggestions(value,this.serviceIcons?.catalog || [],this.appCatalog) : [];
    const external = this.serviceIcons?.external === true;
    return html`<div class="app-field" data-app-field=${target}>
      <label>App-Typ (optional)<input name=${name} maxlength="32" autocomplete="off" autocapitalize="none"
        spellcheck="false" placeholder="z. B. home-assistant" .value=${value}
        @focus=${() => this.#openAppSearch(target)}
        @input=${event => {this.appSearchTarget = target; change(event.currentTarget.value.trim().toLowerCase());}}></label>
      ${suggestions.length ? html`<div class="app-suggestions" role="group" aria-label="App-Vorschläge">
        ${suggestions.map(entry => html`<button type="button" data-app-suggestion=${entry.appType}
          @click=${() => {change(entry.appType,entry.name); this.appSearchTarget = '';}}>
          ${this.#logo(this.#iconUrl(entry.appType) || (external ? `${APP_ICON_CDN}${entry.icon || entry.appType}.svg` : ''))}
          <span>${entry.name} <small>${entry.appType}</small></span></button>`)}</div>` : ''}
      ${active ? html`<small data-app-catalog-status>${this.appCatalogStatus === 'loaded'
        ? 'Vorschläge aus der lokalen App-Liste und dem Dashboard-Icons-Katalog.'
        : this.appCatalogStatus === 'loading' ? 'Dashboard-Icons-Katalog wird geladen …'
          : this.appCatalogStatus === 'error' ? 'Dashboard-Icons-Katalog nicht erreichbar; Vorschläge aus der lokalen App-Liste.'
            : 'Vorschläge aus der lokalen App-Liste.'}</small>
        <small>Eigenes Logo: Bild „&lt;app-typ&gt;.svg“ oder „.png“ im Assetmanager-Ordner „${this.serviceIcons?.folder || 'device-icons'}“ ablegen.</small>` : ''}
    </div>`;
  }

  async #updateOuiDb() {
    if (this.ouiUpdating || this.services?.networkMapEditAllowed !== true
      || typeof this.services?.updateOuiDb !== 'function') return;
    this.ouiUpdating = true;
    this.scanMessage = '';
    this.scanError = '';
    try {
      const result = await this.services.updateOuiDb();
      if (!result || typeof result !== 'object' || !result.devices) throw new Error('Das Inventar wurde nicht bestätigt.');
      this.data = result;
      this.scanMessage = result.oui?.entries > 0
        ? `Hersteller-Datenbank bereit: ${Number(result.oui.entries).toLocaleString('de-DE')} Hersteller.`
        : 'Hersteller-Datenbank geprüft.';
    } catch (error) {
      this.scanError = error?.message || 'Hersteller-Datenbank konnte nicht aktualisiert werden.';
    } finally {
      this.ouiUpdating = false;
    }
  }

  async #probeServices() {
    const device = this.devices.find(item => item.id === this.selectedDeviceId);
    if (this.probing || this.deviceSaving || !device?.mac || !device.ip
      || this.services?.networkMapEditAllowed !== true
      || typeof this.services?.probeNetworkServices !== 'function') return;
    this.serviceError = '';
    this.probeStatus = '';
    const ports = parseProbePorts(this.probePorts);
    if (ports === null) {
      this.serviceError = 'Ports als bis zu 12 verschiedene Zahlen von 1 bis 65535 angeben, getrennt durch Komma.';
      return;
    }
    const url = this.probeUrl.trim();
    if (url) {
      let parsed;
      try { parsed = new URL(url); } catch { parsed = null; }
      if (!parsed || !['http:','https:'].includes(parsed.protocol) || parsed.hostname !== device.ip
        || parsed.username || parsed.password || parsed.search || parsed.hash) {
        this.serviceError = `Die URL muss mit http://${device.ip} oder https://${device.ip} beginnen und darf weder Zugangsdaten, Query noch Fragment enthalten.`;
        return;
      }
    }
    this.probing = true;
    try {
      const result = await this.services.probeNetworkServices(device.mac,
        {...(ports ? {ports} : {}),...(url ? {url} : {})});
      if (!result || typeof result !== 'object' || !result.devices) throw new Error('Das Inventar wurde nicht bestätigt.');
      this.data = result;
      this.editServices = structuredClone(this.devices.find(item => item.id === this.selectedDeviceId)?.services || []);
      const found = Number(result.probe?.found) || 0, added = Number(result.probe?.added) || 0;
      this.probeStatus = found
        ? `${found} Web-Oberfläche${found === 1 ? '' : 'n'} erkannt, davon ${added} neu gespeichert.`
        : 'Keine Web-Oberfläche auf den geprüften Ports gefunden.';
    } catch (error) {
      this.serviceError = error?.message || 'Web-UI-Erkennung fehlgeschlagen.';
    } finally {
      this.probing = false;
    }
  }

  #removeManualService(id) {
    this.editServices = this.editServices.filter(service => service.id !== id);
    this.serviceError = '';
  }

  #openServiceTab(service) {
    const valid = normalizedManualService(service);
    if (!valid) {
      this.serviceError = 'Die gespeicherte Dienst-URL ist ungültig.';
      return;
    }
    window.open(valid.url,'_blank','noopener,noreferrer');
  }

  async #launchManualService(service) {
    const valid = normalizedManualService(service);
    if (!valid || service.confirmed !== true) {
      this.serviceError = 'Nur ausdrücklich bestätigte HTTP(S)-URLs können geöffnet werden.';
      return;
    }
    if (serviceLaunchMode(valid,this.pageProtocol) === 'tab') {
      this.#openServiceTab(valid);
      return;
    }
    this.activeService = valid;
    await this.updateComplete;
    showCmsModal(this.renderRoot.querySelector('[data-service-dialog]'));
  }

  async #saveDevice(event) {
    event.preventDefault();
    if (this.deviceSaving || this.services?.networkMapEditAllowed !== true) return;
    const device = this.devices.find(item => item.id === this.selectedDeviceId);
    if (!device?.mac) {
      this.deviceError = 'Die Gerätekennung ist ungültig.';
      return;
    }
    if (this.editServices.some(service => service.appType !== undefined && !APP_TYPE.test(service.appType))) {
      this.serviceError = 'App-Typ: nur Kleinbuchstaben, Ziffern und Bindestriche, z. B. home-assistant.';
      return;
    }
    const services = this.editServices.map(normalizedManualService);
    if (services.some(service => !service) || services.length > 32) {
      this.serviceError = 'Mindestens ein Dienst ist ungültig. HTTP(S)-URL, Name und Startmodus prüfen.';
      return;
    }
    this.deviceSaving = true;
    this.deviceError = '';
    try {
      const result = await this.services.updateNetworkDevice({
        mac:device.mac,
        customName:this.editCustomName.trim(),
        role:this.editRole,
        connectionType:this.editConnectionType,
        parentMac:this.editParentMac,
        services,
      });
      if (!result || typeof result !== 'object' || !result.devices) throw new Error('Das Inventar wurde nicht bestätigt.');
      this.data = result;
      this.renderRoot.querySelector('[data-device-dialog]').close();
    } catch (error) {
      this.deviceError = error?.message || 'Gerätedaten konnten nicht gespeichert werden.';
    } finally {
      this.deviceSaving = false;
    }
  }

  #svgPoint(event) {
    const svg = event.currentTarget;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(svg.getScreenCTM().inverse());
  }

  #zoom(event, multiplier) {
    const view = this.view || this.#fitView();
    if (event) {
      event.preventDefault();
      multiplier = event.deltaY < 0 ? .85 : 1.18;
    }
    const point = event ? this.#svgPoint(event) : {x:view.x + view.width / 2,
      y:view.y + view.height / 2};
    const width = Math.max(240, Math.min(this.mapWidth * 2, view.width * multiplier));
    const height = width * view.height / view.width;
    const ratioX = (point.x - view.x) / view.width;
    const ratioY = (point.y - view.y) / view.height;
    this.view = {x:point.x - ratioX * width, y:point.y - ratioY * height, width, height};
  }

  // Mausrad allein scrollt: zuerst den vergrößerten Kartenausschnitt, an dessen Rand die Karte bzw. Seite.
  // Strg/Cmd + Mausrad (auch die Pinch-Geste des Trackpads) vergrößert und verkleinert.
  #wheel(event) {
    if (event.ctrlKey || event.metaKey) {
      this.#zoom(event);
      return;
    }
    const view = this.view;
    if (!view) return;
    const layout = this.#fitView();
    const bounds = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(bounds.width / view.width,bounds.height / view.height);
    if (!(scale > 0)) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1;
    const horizontal = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
    const vertical = event.shiftKey && !event.deltaX ? 0 : event.deltaY;
    // Nur in Scrollrichtung bis zum Kartenrand; ein per Ziehen darüber hinaus verschobener Ausschnitt springt nicht.
    const shift = (position,delta,size,total) => {
      if (!delta) return position;
      const next = position + delta * unit / scale;
      return delta > 0 ? Math.min(next,Math.max(position,Math.max(0,total - size)))
        : Math.max(next,Math.min(position,Math.min(0,total - size)));
    };
    const x = shift(view.x,horizontal,view.width,layout.width);
    const y = shift(view.y,vertical,view.height,layout.height);
    if (Math.abs(x - view.x) < .5 && Math.abs(y - view.y) < .5) return;
    event.preventDefault();
    this.view = {...view,x,y};
  }

  // Zwei-Finger-Geste: Der Kartenpunkt unter der Fingermitte bleibt unter den Fingern; der Fingerabstand zoomt.
  #startTouchView(stage, origin) {
    const svg = stage.querySelector('[data-map-svg]');
    if (!svg) return false;
    const view = this.view || this.#fitView();
    const bounds = svg.getBoundingClientRect();
    const scale = Math.min(bounds.width / view.width,bounds.height / view.height);
    if (!(scale > 0)) return false;
    // preserveAspectRatio xMidYMin: waagerecht zentriert, oben bündig.
    const left = bounds.left + (bounds.width - view.width * scale) / 2;
    this.view = view;
    this.#touchView = {view:{...view},scale,left,top:bounds.top,
      x:view.x + (origin.x - left) / scale,y:view.y + (origin.y - bounds.top) / scale};
    return true;
  }

  #moveTouchView({x, y, scale}) {
    const gesture = this.#touchView;
    if (!gesture || !(scale > 0)) return;
    const width = Math.max(240,Math.min(this.mapWidth * 2,gesture.view.width / scale));
    const height = width * gesture.view.height / gesture.view.width;
    const pixels = gesture.scale * gesture.view.width / width;
    this.view = {x:gesture.x - (x - gesture.left) / pixels,y:gesture.y - (y - gesture.top) / pixels,width,height};
  }

  #endTouchView() {
    if (!this.#touchView) return;
    this.#touchView = null;
    // Das Abheben der Finger darf kein Gerät öffnen.
    this.#panClickGuard = true;
    setTimeout(() => {this.#panClickGuard = false;},300);
  }

  #startPan(event) {
    if (event.button !== 0 || event.pointerType !== 'mouse'
      || !(event.shiftKey || this.#panController?.active)) return;
    event.preventDefault();
    const view = this.view || this.#fitView();
    this.view = view;
    const bounds = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(bounds.width / view.width,bounds.height / view.height);
    this.panGesture = {id:event.pointerId, clientX:event.clientX, clientY:event.clientY, scale, view:{...view}};
    event.currentTarget.parentElement.dataset.panning = '';
    this.#panController?.start();
    this.#spaceNode = '';
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
  }

  #movePan(event) {
    if (!this.panGesture || this.panGesture.id !== event.pointerId) return;
    if (event.pointerType !== 'touch' && !(event.buttons & 1)) return;
    const gesture = this.panGesture;
    if (Math.abs(event.clientX - gesture.clientX) + Math.abs(event.clientY - gesture.clientY) > 3) gesture.moved = true;
    this.view = {...gesture.view, x:gesture.view.x - (event.clientX - gesture.clientX) / gesture.scale,
      y:gesture.view.y - (event.clientY - gesture.clientY) / gesture.scale};
  }

  #endPan(event) {
    if (!this.panGesture || this.panGesture.id !== event.pointerId) return;
    // Das Loslassen nach dem Verschieben darf nicht als Klick auf ein Gerät gelten.
    if (this.panGesture.moved) {
      this.#panClickGuard = true;
      setTimeout(() => {this.#panClickGuard = false;},0);
    }
    this.panGesture = null;
    delete event.currentTarget.parentElement.dataset.panning;
    this.#panController?.stop();
  }

  #navigateKey(event) {
    const view = this.view || this.#fitView();
    const distance = view.width * .06;
    const offsets = {ArrowLeft:[-distance,0],ArrowRight:[distance,0],ArrowUp:[0,-distance],ArrowDown:[0,distance]};
    if (offsets[event.key]) {
      const [x,y] = offsets[event.key];
      this.view = {...view,x:view.x + x,y:view.y + y};
    } else if (event.key === '+' || event.key === '=') this.#zoom(null,.85);
    else if (event.key === '-' || event.key === '_') this.#zoom(null,1.18);
    else if (event.key === '0' || event.key === 'Home') this.view = this.#fitView();
    else return;
    event.preventDefault();
  }

  #fitView(devices = this.devices) {
    const primary = findPrimaryDevice(devices,this.config.primaryDevice,this.config.routerDevice,this.routerMesh,this.routerSourceHost);
    const layout = nodePositions(devices,this.mapWidth,primary?.id);
    return {x:0,y:0,width:layout.width,height:layout.height};
  }

  #renderSvg(devices, view) {
    const primary = findPrimaryDevice(devices,this.config.primaryDevice,this.config.routerDevice,this.routerMesh,this.routerSourceHost);
    const layout = nodePositions(devices,this.mapWidth,primary?.id);
    const positions = layout.positions;
    return html`<svg data-map-svg viewBox=${formatView(view)} style=${`min-width:${layout.width}px`} role="img" aria-label="Netzwerkkarte"
      tabindex="0" preserveAspectRatio="xMidYMin meet" @wheel=${event => this.#wheel(event)}
      @keydown=${event => this.#navigateKey(event)} @pointerdown=${event => this.#startPan(event)}
      @pointermove=${event => this.#movePan(event)} @pointerup=${event => this.#endPan(event)}
      @pointercancel=${event => this.#endPan(event)}>
      <rect x="0" y="0" width=${layout.width} height=${layout.height} rx="18" fill="var(--cms-bg,#17231e)"></rect>
      ${layout.sections.map(section => svg`<text class="section-label" x=${section.x} y=${section.y}>${section.label}</text>`)}
      ${layout.trunks.map(trunk => svg`<path class="edge" data-trunk d=${`M ${trunk.x} ${trunk.y1} V ${trunk.y2}`}></path>`)}
      ${layout.branches.map(branch => svg`<path class="edge" ?data-wlan=${branch.connectionType === 'wlan'}
        ?data-plc=${branch.connectionType === 'plc'}
        ?data-unknown=${branch.connectionType === 'unknown'}
        d=${`M ${branch.x1} ${branch.y} H ${branch.x2}`}></path>`)}
      ${devices.map((device,index) => {
        const point = positions.get(device.id);
        const role = ROLE_LABELS[device.role];
        const typeLabel = device.meshDeviceType === 'plc' ? 'Powerline'
          : device.meshDeviceType === 'lan' ? 'LAN' : device.meshDeviceType === 'wlan' ? 'WLAN' : '';
        const detail = device.id === primary?.id ? `${device.ip ? `${device.ip} · ` : ''}Hauptbox`
          : device.name === device.ip ? role : device.ip
          || (device.mac ? `${typeLabel ? `${typeLabel} · ` : ''}MAC …${device.mac.slice(-8)}`
            : typeLabel || 'IP unbekannt');
        const serviceIcons = [...new Map((device.services || []).map(service => [service.appType || service.id || service.name,service])).values()]
          .slice(0,Math.max(1,Math.min(3,Math.floor((point.width - 180) / 48))))
          .map(service => ({service,url:this.#iconUrl(service.appType)}));
        const stateLabel = STATE_LABELS[device.state];
        const trailingWidth = serviceIcons.length ? serviceIcons.length * 48 : vendorGlyph(device.vendor,device.name) ? 40 : 0;
        const textWidth = Math.max(48,point.width - 42 - trailingWidth - 80);
        const nameLength = Math.max(4,Math.floor(textWidth / 9));
        const nodeName = device.name.length > nameLength ? `${device.name.slice(0,nameLength - 1)}…` : device.name;
        const detailLength = Math.max(4,Math.floor((point.width - 50 - trailingWidth) / 7));
        const shownDetail = detail.length > detailLength ? `${detail.slice(0,detailLength - 1)}…` : detail;
        const vendorX = point.x + 42 + Math.min(shownDetail.length * 7 + 12,point.width - 42 - trailingWidth);
        const vendorRoom = Math.floor((point.x + point.width - trailingWidth - 8 - vendorX) / 7.2);
        const vendor = device.vendor && vendorRoom >= 4 ? device.vendor.length > vendorRoom
          ? `${device.vendor.slice(0,vendorRoom - 1).trimEnd()}…` : device.vendor : '';
        const clipId = `network-node-text-${index}`;
        const detailClipId = `network-node-detail-${index}`;
        const vendorClipId = `network-node-vendor-${index}`;
        return svg`<clipPath id=${clipId}><rect x=${point.x + 42} y=${point.y - 28}
          width=${textWidth} height="24"></rect></clipPath>
        <clipPath id=${detailClipId}><rect x=${point.x + 42} y=${point.y}
          width=${Math.max(0,vendorX - point.x - 50)} height="24"></rect></clipPath>
        <clipPath id=${vendorClipId}><rect x=${vendorX} y=${point.y}
          width=${Math.max(0,point.x + point.width - trailingWidth - 8 - vendorX)} height="24"></rect></clipPath>
        <g class="device-node" data-device-id=${device.id} role="button" tabindex="0"
          aria-label="Details für ${device.name}${device.id === primary?.id ? `, Hauptbox / Internetzugang, ${!this.config.primaryDevice || this.config.primaryDevice === 'source' ? 'FritzSmart-Datenquelle' : 'manuell festgelegt'}` : ''}${device.ip ? `, IP ${device.ip}` : ''}, ${STATE_LABELS[device.state]}${device.vendor ? `, Hersteller ${device.vendor}` : ''} öffnen"
          @click=${() => { if (!this.#panClickGuard && !this.#panController?.active) this.openDevice(device.id); }}
          @keydown=${event => {
            if (event.key === 'Enter') {event.preventDefault(); this.openDevice(device.id);}
            // Leertaste öffnet wie bei Schaltflächen erst beim Loslassen, damit Leertaste + Ziehen verschieben kann.
            else if (event.key === ' ') {event.preventDefault(); if (!event.repeat) this.#spaceNode = device.id;}
          }}
          @keyup=${event => {
            if (event.key !== ' ') return;
            const pending = this.#spaceNode === device.id;
            this.#spaceNode = '';
            if (pending) this.openDevice(device.id);
          }}
          @blur=${() => {this.#spaceNode = '';}}>
          <rect class="node-card state-${device.state}" x=${point.x} y=${point.y - point.height / 2}
            width=${point.width} height=${point.height} rx="10"></rect>
          <g class="role-icon" transform=${`translate(${point.x + 24} ${point.y - 13})`} aria-hidden="true">${roleGlyph(device.role)}</g>
          ${device.name.length > nameLength
            ? svg`<text class="node-name" x=${point.x + 42} y=${point.y - 10} clip-path=${`url(#${clipId})`}
                textLength=${textWidth} lengthAdjust="spacingAndGlyphs">${nodeName}</text>`
            : svg`<text class="node-name" x=${point.x + 42} y=${point.y - 10} clip-path=${`url(#${clipId})`}>${nodeName}</text>`}
          <text class="node-meta" x=${point.x + 42} y=${point.y + 16} clip-path=${`url(#${detailClipId})`}>${shownDetail}</text>
          <text class="node-meta" data-node-vendor x=${vendorX} y=${point.y + 16} clip-path=${`url(#${vendorClipId})`}>${vendor}</text>
          <text class="node-state" data-node-state x=${point.x + point.width - trailingWidth - 24} y=${point.y - 10}>${stateLabel}</text>
          <circle class="node-dot state-${device.state}" cx=${point.x + point.width - trailingWidth - 12} cy=${point.y - 14} r="5"></circle>
        </g>
          ${!device.services?.length ? (vendorGlyph(device.vendor,device.name)
            ? svg`<g class="node-manufacturer-glyph" transform=${`translate(${point.x + point.width - 36} ${point.y - 16})`} aria-hidden="true">
              <rect x="0" y="0" width="32" height="32" rx="8" fill="var(--cms-surface-raised,#2a3b32)" stroke="var(--cms-frame,#43564a)"/>
              <g transform="translate(4 4)">${vendorGlyph(device.vendor,device.name)}</g>
            </g>` : '') : ''}
          ${serviceIcons.map(({service,url},index) => {
            const x = point.x + point.width - 48 * (index + 1);
            const y = point.y - 24;
            const abbreviation = (service.appType || service.name).replace(/[^A-Za-z0-9]/g,'').slice(0,2).toUpperCase() || '·';
            const externalOnly = !service.appType || service.appType === 'web';
            return svg`<g class="node-service-icon node-service-link" data-node-service-icon data-device-id=${device.id}
              role="link" tabindex="0"
              aria-label="${service.name} öffnen" @pointerdown=${event => event.stopPropagation()}
              @click=${event => {event.stopPropagation(); void this.#launchManualService(service);}}
              @keydown=${event => {if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault(); event.stopPropagation(); void this.#launchManualService(service);
              }}}>
              <title>${service.name} öffnen</title>
              <rect x=${x} y=${y} width="48" height="48" rx="10" fill="transparent" stroke="transparent" data-service-target=""></rect>
              ${url ? svg`<image class="node-logo" data-node-logo href=${url} aria-hidden="true"
                x=${x + 4} y=${y + 4} width="40" height="40"
                @error=${() => {this.brokenIcons = new Set([...this.brokenIcons,url]);}}></image>`
                : svg`<g data-service-fallback transform=${`translate(${x + 4} ${y + 4})`}>
                  <rect x="0.5" y="0.5" width="39" height="39" rx="9" fill="var(--cms-surface-raised,#2a3b32)"
                    stroke="var(--cms-frame,#43564a)"/>
                  ${service.appType === 'omv' || service.appType === 'openmediavault' ? svg`<g class="node-service-fallback-glyph"
                    fill="none" stroke="var(--cms-text,#edf4ef)" stroke-width="1.5" stroke-linecap="round">
                    <rect x="7" y="7" width="18" height="7" rx="1"/><rect x="7" y="18" width="18" height="7" rx="1"/>
                    <path d="M8 7.5h.1M8 16.5h.1M11 7.5h5M11 16.5h5"/></g>`
                    : externalOnly ? svg`<path class="node-service-arrow" d="M14 26 26 14M17 14h9v9" fill="none"
                    stroke="var(--cms-text,#edf4ef)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`
                    : service.appType === 'openwb' ? svg`<path d="M15 5 8 17h7l-2 10 11-14h-8z" fill="none"
                      stroke="var(--cms-text,#edf4ef)" stroke-width="2" stroke-linejoin="round"/>`
                    : svg`<text class="node-service-fallback-text" x="16" y="20">${abbreviation}</text>`}
                </g>`}
            </g>`;
          })}
        `;
      })}
    </svg>`;
  }

  render() {
    const devices = this.devices;
    const title = this.config.title || 'Netzwerkkarte';
    const online = devices.filter(device => device.state === 'online').length;
    const scanError = this.scanError || this.routerError || this.exportError
      || (this.data?.status === 'error' ? this.data.error : '');
    const statusText = scanError || this.scanMessage || this.exportStatus;
    const ouiText = ouiStatusText(this.data?.oui);
    const scanAge = scanAgeText(this.data?.meta?.lastScan);
    return html`
      <article class="tile">
        ${this.config.showTitle !== false ? html`<header><h3>${title}</h3>
          <button type="button" data-open-config aria-label="Netzwerkkarte konfigurieren" title="Konfigurieren"
            @click=${() => this.openConfig()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m19 13 2 1-2 4-2-1a8 8 0 0 1-2 1l-.5 2h-5L9 18a8 8 0 0 1-2-1l-2 1-2-4 2-1a8 8 0 0 1 0-2l-2-1 2-4 2 1a8 8 0 0 1 2-1l.5-2h5l.5 2a8 8 0 0 1 2 1l2-1 2 4-2 1a8 8 0 0 1 0 2Z"/></svg></button>
        </header>` : ''}
        <div class="subtitle" data-common-subtitle ?hidden=${!this.config.subtitle}>${this.config.subtitle || ''}</div>
        <div class="main">
          <div class="map-preview" data-map-stage ?data-panning=${Boolean(this.panGesture)}>
            ${devices.length || this.routerCandidates.length || this.config.routerDevice ? html`
              <div class="map-tools" role="group" aria-label="Netzwerkkarte steuern">
                ${devices.length ? html`
                ${this.services?.networkMapEditAllowed === true ? html`<button type="button" data-export
                  aria-label="Netzwerkdokumentation herunterladen" title="Netzwerkdokumentation herunterladen"
                  ?disabled=${this.exportingDocumentation} @click=${() => this.#exportDocumentation()}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 5-5m-5 5-5-5"/><path d="M5 17v4h14v-4"/></svg></button>` : ''}
                ${this.config.routerDevice ? html`<button type="button" data-refresh-router aria-label="FRITZ!Box-Meshdaten aktualisieren"
                  title="FRITZ!Box-Meshdaten aktualisieren" ?disabled=${this.routerLoading}
                  @click=${() => this.#refreshRouterMesh()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2"/></svg></button>` : ''}
                <button type="button" data-zoom-out aria-label="Verkleinern" title="Verkleinern"
                  @click=${() => this.#zoom(null,1.18)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button>
                <button type="button" data-zoom-in aria-label="Vergrößern" title="Vergrößern"
                  @click=${() => this.#zoom(null,.85)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
                <button type="button" data-reset aria-label="Gesamtansicht" title="Gesamtansicht"
                  @click=${() => {this.view = this.#fitView();}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 2 7M4 4v6h6"/></svg></button>
                ` : ''}
                ${this.routerCandidates.length || this.config.routerDevice ? html`<button type="button" class="router-info" data-router-info
                  aria-label="FRITZ!Box-Informationen" title="FRITZ!Box-Informationen"
                  @click=${event => {event.stopPropagation(); void this.#openRouterInfo();}}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.1"/></svg></button>` : ''}
              </div>` : ''}
            ${devices.length ? html`
              ${this.#renderSvg(devices,this.view || this.#fitView(devices))}
              ${this.data?.example ? html`<span class="example">Beispiel</span>` : ''}`
              : html`<div class="empty"><strong>Noch keine Netzwerkgeräte</strong><span>Die Karte bleibt leer, bis Inventardaten verfügbar sind.</span></div>`}
            ${this.scanning || this.routerLoading || this.ouiUpdating ? html`<div class="scan-overlay" role="status" aria-live="polite">
              <span class="spinner" aria-hidden="true"></span><span>${this.scanning ? 'Geräte werden gesucht …'
                : this.ouiUpdating ? 'Hersteller-Datenbank wird aktualisiert …' : 'FRITZ!Box-Meshdaten werden aktualisiert …'}</span></div>` : ''}
          </div>
          <div class="summary"><div class="summary-text"><span>${devices.length} Geräte · ${online} online</span>
            ${devices.length && this.data && !this.data.example ? html`<span data-scan-age
              ?data-stale=${scanAge.includes(' · vor ')} title=${scanAge}>${scanAge}</span>` : ''}
            ${this.config.primaryDevice && this.data !== null && !this.routerLoading
              && !findPrimaryDevice(devices,this.config.primaryDevice,this.config.routerDevice,this.routerMesh,this.routerSourceHost)
              ? html`<span data-primary-warning role="status" title="Hauptbox nicht eindeutig verfügbar; Einstellung prüfen">
                Hauptbox nicht eindeutig verfügbar</span>` : ''}</div>
            <div class="summary-actions">
            ${this.services?.networkMapEditAllowed === true && typeof this.services?.updateOuiDb === 'function'
              ? html`<button type="button" data-update-oui aria-label="Hersteller-DB aktualisieren"
                title=${`Hersteller-DB aktualisieren: lädt die aktuelle Wireshark-MAC-Herstellerliste herunter und ergänzt fehlende Herstellernamen.${ouiText ? ` ${ouiText}` : ''}`}
                ?disabled=${this.ouiUpdating} aria-busy=${this.ouiUpdating ? 'true' : 'false'}
                @click=${() => this.#updateOuiDb()}><svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg></button>` : ''}
            <button type="button" data-scan aria-label="Einmaligen Netzwerkscan starten"
              title=${validPrivateSubnet(this.config.subnet) ? 'Einmaligen Netzwerkscan starten' : 'CIDR-Bereich in den Widgeteinstellungen festlegen'}
              ?disabled=${this.scanning || this.services?.networkMapScanAllowed !== true
                || typeof this.services?.scanNetwork !== 'function' || !validPrivateSubnet(this.config.subnet)}
              aria-busy=${this.scanning ? 'true' : 'false'} @click=${() => this.#scanNetwork()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2"/><path d="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8"/></svg></button>
            </div>
          </div>
          ${devices.length ? html`<div class="legend"><span><i data-online></i>Online</span>
            <span><i data-offline></i>Offline</span><span><i></i>Unbekannt</span>
            <span><i class="link-sample" data-connection="lan" aria-hidden="true"></i>LAN</span>
            <span><i class="link-sample" data-connection="wlan" aria-hidden="true"></i>WLAN</span>
            <span><i class="link-sample" data-connection="plc" aria-hidden="true"></i>Powerline</span>
            <span><i class="link-sample" data-connection="unknown" aria-hidden="true"></i>Unbekannt</span>
            <span class="legend-note">Kanten zeigen nur bestätigte Gerätebeziehungen.</span></div>` : ''}
          ${ouiText && this.services?.networkMapEditAllowed === true
            ? html`<div class="legend" data-oui-status>${ouiText}</div>` : ''}
          ${statusText ? html`<p class="status" role="status" ?data-error=${Boolean(scanError)}>${statusText}</p>` : ''}
        </div>
      </article>
      <dialog data-router-info-dialog aria-labelledby="network-router-info-title">
        <form @submit=${event => {event.preventDefault(); void this.#configureRouterFromInfo();}}>
          <h3 id="network-router-info-title">FRITZ!Box-Informationen</h3>
          <p>${this.config.routerDevice ? `Verknüpft: ${this.config.routerDevice}` : 'FritzSmart-Gerät gefunden. Mesh-Daten verknüpfen?'}</p>
          ${this.routerCandidates.length > 1 ? html`<label>FRITZ!Box
            <select data-router-info-choice .value=${this.infoRouterDevice || ''}
              @change=${event => {this.infoRouterDevice = event.currentTarget.value;}}>
              <option value="" .selected=${!this.infoRouterDevice}>Gerät auswählen</option>
              ${this.routerCandidates.map(device => html`<option value=${device.name}
                .selected=${device.name === this.infoRouterDevice}>${device.name}${device.model ? ` · ${device.model}` : ''}</option>`)}
            </select></label>` : ''}
          ${this.viewOnly && typeof this.services?.openNetworkSettings !== 'function'
            ? html`<p>Zum Verknüpfen den Bearbeitungsmodus öffnen.</p>` : ''}
          <div class="actions"><button type="button" data-router-info-cancel
            @click=${() => this.renderRoot.querySelector('[data-router-info-dialog]').close()}>Abbrechen</button>
            ${!this.viewOnly || typeof this.services?.openNetworkSettings === 'function' ? html`<button type="submit" data-link-router
              ?disabled=${!this.routerCandidates.some(device => device.name === this.infoRouterDevice)}>${this.config.routerDevice ? 'Ändern …' : 'Verknüpfen …'}</button>` : ''}</div>
        </form>
      </dialog>
      <dialog data-device-dialog aria-labelledby="network-device-title"
        @cancel=${event => { if (this.deviceSaving || this.probing) event.preventDefault(); }}>
        ${this.devices.find(device => device.id === this.selectedDeviceId) ? (() => {
          const device = this.devices.find(item => item.id === this.selectedDeviceId);
          const parent = this.devices.find(item => item.id === (device.parentId || device.meshParentId));
          const fhemMatch = this.fhemMatches[device.id];
          const canEdit = !device.meshOnly && this.services?.networkMapEditAllowed === true
            && typeof this.services?.updateNetworkDevice === 'function';
          const routerDetails = device.meshUid ? this.routerDeviceInfo[device.meshUid] : undefined;
          const connectionType = device.parentId ? device.connectionType
            : routerDetails?.deviceType || device.meshConnectionType;
          const connectionLabel = connectionType === 'lan' ? 'LAN' : connectionType === 'wlan' ? 'WLAN'
            : connectionType === 'plc' ? 'Powerline' : 'Verbindungstyp unbekannt';
          const canProbe = canEdit && Boolean(device.ip) && typeof this.services?.probeNetworkServices === 'function';
          const servicesDirty = JSON.stringify(this.editServices) !== JSON.stringify(device.services || []);
          const subtitle = [device.vendor,device.ip && device.ip !== device.name ? device.ip : '',
            device.hostname && device.hostname !== device.name ? device.hostname : ''].filter(Boolean).join(' · ');
          return html`<form @submit=${event => this.#saveDevice(event)}>
            ${this.#deviceHeader(device.name,subtitle)}
            <div class="detail-body" data-detail-body>
            <section class="detail-card" aria-label="Geräteinformationen">
            <dl class="device-details">
              <div><dt>IP-Adresse</dt><dd>${device.ip || 'Unbekannt'}</dd></div>
              <div><dt>MAC-Adresse</dt><dd>${device.mac || 'Unbekannt'}</dd></div>
              <div><dt>DNS-Name</dt><dd>${device.hostname || 'Nicht aufgelöst'}</dd></div>
              <div><dt>Hersteller</dt><dd>${device.vendor || 'Unbekannt'}</dd></div>
              <div><dt>Geräterolle</dt><dd data-role-detail>${ROLE_LABELS[device.role]}${device.roleSuggested
                ? ' (Vorschlag aus der Herstellerliste, nicht bestätigt)' : ''}</dd></div>
              <div><dt>Status</dt><dd>${STATE_LABELS[device.state]}</dd></div>
              <div><dt>Zuordnung</dt><dd>${parent ? `${parent.name} · ${connectionLabel}` : 'Keine bestätigte Verbindung'}</dd></div>
              ${device.meshUid ? html`<div><dt>Routergerät</dt><dd>${routerDetails?.pending ? 'Routerdetails werden geladen …'
                : routerDetails?.error || (device.meshDeviceType === 'plc' ? 'Powerline'
                  : device.meshDeviceType === 'lan' ? 'LAN-Gerät'
                    : device.meshDeviceType === 'wlan' ? 'WLAN-Gerät' : 'Mesh-Gerät')}
                ${routerDetails?.state?.length ? ` · ${routerDetails.state.join(' · ')}` : ''}</dd></div>` : ''}
              ${this.services?.networkMapEditAllowed === true ? html`<div data-fhem-device-match=${fhemMatch?.status || this.fhemLookupStatus}>
                <dt>FHEM-Device (read-only)</dt><dd>${this.fhemLookupStatus === 'loading' ? 'Wird gesucht …'
                  : this.fhemLookupStatus === 'error' ? this.fhemLookupError
                    : this.fhemLookupStatus === 'unavailable' ? 'Nicht verfügbar'
                      : fhemMatch?.status === 'matched' ? fhemMatch.devices.map(match =>
                        `${match.name}${match.type ? ` · ${match.type}` : ''}${match.state ? ` · ${match.state}` : ''}`).join('')
                        : fhemMatch?.status === 'ambiguous' ? `Mehrdeutige Treffer: ${fhemMatch.devices.map(match => match.name).join(', ')}`
                          : 'Kein eindeutiger Treffer'}</dd>
              </div>` : ''}
              ${device.meshUid ? html`<div><dt>FRITZ!Box Mesh</dt><dd>${device.meshPresence === 'present' ? 'Online laut Router' : device.meshPresence === 'not-reported' ? 'Nicht als online gemeldet' : 'Status unbekannt'} · UID ${device.meshUid}</dd></div>` : ''}
              <div><dt>Zuletzt gesehen</dt><dd>${device.lastSeen || 'Unbekannt'}</dd></div>
              <div><dt>Notizen</dt><dd>${device.notes || 'Keine'}</dd></div>
            </dl>
            </section>
            ${canEdit ? html`
              <section class="detail-card detail-fields" aria-labelledby="network-device-assignment">
              <h4 id="network-device-assignment">Name und Zuordnung</h4>
              <label>Anzeigename (manuell)<input name="customName" maxlength="64" .value=${this.editCustomName}
                @input=${event => {this.editCustomName = event.currentTarget.value;}}></label>
              <label>Geräterolle<select name="role" .value=${this.editRole}
                @change=${event => {this.editRole = event.currentTarget.value;}}>
                ${Object.entries(ROLE_LABELS).map(([value,label]) =>
                  html`<option value=${value} .selected=${value === this.editRole}>${label}</option>`)}</select></label>
              <label>Verbunden mit<select name="parentMac" data-parent-mac .value=${this.editParentMac}
                @change=${event => {this.editParentMac = event.currentTarget.value;
                  if (!this.editParentMac) this.editConnectionType = 'unknown';}}>
                <option value="">Keine bestätigte Zuordnung</option>
                ${this.devices.filter(item => item.mac && item.mac !== device.mac).map(item =>
                  html`<option value=${item.mac} .selected=${item.mac === this.editParentMac}>${
                    item.customName || item.hostname || item.ip || item.mac}</option>`)}</select></label>
              <label>Verbindungstyp<select name="connectionType" .value=${this.editConnectionType}
                ?disabled=${!this.editParentMac}
                @change=${event => {this.editConnectionType = event.currentTarget.value;}}>
                <option value="unknown">Unbekannt</option><option value="lan">LAN</option><option value="wlan">WLAN</option></select></label>
              ${!this.editParentMac ? html`<p class="hint" data-connection-hint>${device.meshParentId
                ? routerDetails?.pending ? 'FritzSmart-Mesh-Verbindung wird geladen …'
                  : routerDetails?.deviceType ? `FritzSmart meldet ${routerDetails.deviceType.toUpperCase()} für diese Verbindung; die Routerzuordnung ist nicht manuell änderbar.`
                    : routerDetails?.error || 'FritzSmart bestätigt den Parent, aber liefert keinen manuell auswählbaren Parent mit MAC.'
                : 'Zuerst ein Gerät unter „Verbunden mit“ auswählen.'}</p>` : ''}
              ${!this.editParentMac ? html`<p class="hint" data-connection-hint>${device.meshParentId
                ? routerDetails?.pending ? 'FritzSmart-Mesh-Verbindung wird geladen …'
                  : routerDetails?.deviceType ? `FritzSmart meldet ${routerDetails.deviceType.toUpperCase()} für diese Verbindung; die Routerzuordnung ist nicht manuell änderbar.`
                    : routerDetails?.error || 'FritzSmart bestätigt den Parent, aber liefert keinen manuell auswählbaren Parent mit MAC.'
                : 'Zuerst ein Gerät unter „Verbunden mit“ auswählen.'}</p>` : ''}
              </section>
              <section class="detail-card service-list" aria-labelledby="network-device-services">
                <h4 id="network-device-services">Bestätigte Dienste</h4>
                ${this.editServices.length ? this.editServices.map(service => html`<div class="service-item">
                  <div class="service-heading"><span class="service-title">${this.#logo(this.#iconUrl(service.appType))}<strong>${service.name}</strong></span>
                    <button type="button" ?disabled=${!normalizedManualService(service)}
                      @click=${() => this.#launchManualService(service)}>Öffnen</button></div>
                  <div class="service-url">${service.url}</div>
                  ${service.embeddable !== undefined ? html`<div class="service-note" data-service-meta>${
                    ['Automatisch erkannt',service.serverSoftware,
                      service.embeddable === false ? 'Einbettung laut Antwortkopf blockiert' : '']
                      .filter(Boolean).join(' · ')}</div>`
                    : html`<div class="service-note" data-service-origin>Manuell eingetragen</div>`}
                  ${serviceTabReason(service,this.pageProtocol) ? html`<div class="service-note"
                    data-service-tab-hint=${serviceTabReason(service,this.pageProtocol)}>${
                    TAB_REASONS[serviceTabReason(service,this.pageProtocol)]}</div>` : ''}
                  ${canEdit ? html`<div class="service-editor">
                    <label>Dienstname<input name="serviceName" maxlength="64" .value=${service.name}
                      @input=${event => this.#updateManualService(service.id,'name',event.currentTarget.value)}></label>
                    <label>Explizite URL<input name="serviceUrl" type="url" maxlength="512" .value=${service.url}
                      @input=${event => this.#updateManualService(service.id,'url',event.currentTarget.value)}></label>
                    <label>Startmodus<select name="serviceMode" .value=${service.openMode}
                      @change=${event => this.#updateManualService(service.id,'openMode',event.currentTarget.value)}>
                      <option value="tab">Neuer Tab</option><option value="modal">Dialog</option>
                      <option value="smart">Smart (Dialog, sonst Tab)</option></select></label>
                    ${this.#renderAppField(service.id,service.appType || '','serviceAppType',
                      value => this.#updateManualService(service.id,'appType',value))}
                    <label class="check"><input type="checkbox" .checked=${service.confirmed === true}
                      @change=${event => this.#updateManualService(service.id,'confirmed',event.currentTarget.checked)}>
                      URL manuell geprüft und bestätigt</label>
                    <button type="button" data-remove-service @click=${() => this.#removeManualService(service.id)}>Dienst entfernen</button>
                  </div>` : ''}
                </div>`) : html`<p>Keine bestätigten Dienste eingetragen.</p>`}
                ${canProbe ? html`<div class="service-item service-probe" data-probe-services>
                  <label>Ports (optional)<input name="probePorts" inputmode="numeric" autocomplete="off" maxlength="80"
                    placeholder="z. B. 80, 443, 8080" .value=${this.probePorts} ?disabled=${this.probing}
                    @input=${event => {this.probePorts = event.currentTarget.value;}}></label>
                  <label>URL auf diesem Gerät (optional)<input name="probeUrl" type="url" autocomplete="off" maxlength="512"
                    placeholder=${`http://${device.ip}:8080/admin`} .value=${this.probeUrl} ?disabled=${this.probing}
                    @input=${event => {this.probeUrl = event.currentTarget.value;}}></label>
                  <button type="button" data-probe-button aria-busy=${this.probing ? 'true' : 'false'}
                    ?disabled=${this.probing || this.deviceSaving || servicesDirty}
                    @click=${() => this.#probeServices()}>${this.probing ? 'Erkennung läuft …' : 'Web-UI automatisch erkennen'}</button>
                  <p class="service-note">${servicesDirty
                    ? 'Geänderte Dienste zuerst speichern; die Erkennung ergänzt den gespeicherten Stand.'
                    : `Fragt erst nach diesem Klick HTTP(S)-Ports von ${device.ip} ab (ohne Angabe 12 übliche Ports) und speichert gefundene Oberflächen sofort als bestätigte Dienste. Bestehende Namen, URLs und Startmodi bleiben erhalten.`}</p>
                  <p class="service-note" role="status" data-probe-status>${this.probeStatus}</p>
                </div>` : ''}
                ${canEdit ? html`<div class="service-item" data-new-service>
                  <label>Dienstname<input name="newServiceName" maxlength="64" .value=${this.newServiceName}
                    @input=${event => {this.newServiceName = event.currentTarget.value;}}></label>
                  <label>Explizite URL<input name="newServiceUrl" type="url" maxlength="512" placeholder="https://…"
                    .value=${this.newServiceUrl} @input=${event => {this.newServiceUrl = event.currentTarget.value;}}></label>
                  <label>Startmodus<select name="newServiceMode" .value=${this.newServiceMode}
                    @change=${event => {this.newServiceMode = event.currentTarget.value;}}>
                    <option value="tab">Neuer Tab</option><option value="modal">Dialog</option>
                    <option value="smart">Smart (Dialog, sonst Tab)</option></select></label>
                  ${this.#renderAppField('new',this.newServiceAppType,'newServiceAppType',(value,name) => {
                    this.newServiceAppType = value;
                    if (name && !this.newServiceName.trim()) this.newServiceName = name;
                  })}
                  <label class="check"><input name="newServiceConfirmed" type="checkbox" .checked=${this.newServiceConfirmed}
                    @change=${event => {this.newServiceConfirmed = event.currentTarget.checked;}}>
                    Ich habe Name und URL manuell geprüft und bestätige diesen Dienst.</label>
                  <button type="button" data-add-service @click=${() => this.#addManualService()}>Dienst hinzufügen</button>
                </div>` : ''}
                <p class="status" role="alert">${this.serviceError}</p>
              </section>` : ''}
              <p class="status" role="alert">${this.deviceError}</p>
            </div>
            <footer class="detail-footer actions">
              <button type="button" data-close-device-footer @click=${() => this.#closeDevice()}>Schließen</button>
              ${canEdit ? html`<button type="submit" ?disabled=${this.deviceSaving}>${this.deviceSaving ? 'Speichert …' : 'Speichern'}</button>` : ''}
            </footer>
          </form>
          <div class="probe-overlay" data-probe-overlay ?hidden=${!this.probing} role="status" aria-live="polite">
            <span class="spinner" aria-hidden="true"></span>
            <strong>Erkennung läuft …</strong>
            <p>Die ausgewählten Web-UI-Adressen werden geprüft. Der Dialog bleibt offen.</p>
          </div>`;
        })() : html`${this.#deviceHeader('Gerätedetails','')}
          <div class="detail-body"><p>Gerätedaten nicht verfügbar.</p></div>`}
      </dialog>
      <dialog data-service-dialog aria-labelledby="network-service-title"
        @close=${() => {this.activeService = null;}}>
        <header class="detail-header">
          <div class="detail-heading">
            <h3 id="network-service-title" data-service-title>${this.activeService?.name || 'Dienst'}</h3>
            ${this.activeService ? html`<p class="detail-subtitle">${this.activeService.url}</p>` : ''}
          </div>
          <button type="button" class="cms-close-button" data-service-close aria-label="Dienstdialog schließen"
            title="Dienstdialog schließen" @click=${() => this.renderRoot.querySelector('[data-service-dialog]').close()}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 4l16 16M20 4L4 20"/></svg></button>
        </header>
        ${this.activeService ? html`<div class="service-content">
          <iframe title=${this.activeService.name} src=${this.activeService.url}
            sandbox="allow-forms allow-scripts" referrerpolicy="no-referrer"></iframe>
          <a class="service-fallback" href=${this.activeService.url} target="_blank" rel="noopener noreferrer">
            Falls die Seite das Einbetten blockiert: in neuem Tab öffnen</a>
        </div>` : ''}
      </dialog>
      <dialog data-dialog data-config-dialog aria-label="Netzwerkkarte konfigurieren">
        <form @submit=${event => this.#saveConfig(event)}>
          <h2>Netzwerkkarte konfigurieren</h2>
          <label>Titel<input name="title" maxlength="64" .value=${this.editTitle}
            @input=${event => {this.editTitle = event.currentTarget.value;}}></label>
          <label>Privater IPv4-Bereich (CIDR)
            <input name="subnet" inputmode="numeric" autocomplete="off" placeholder="192.168.1.0/24"
              .value=${this.editSubnet} @input=${event => {this.editSubnet = event.currentTarget.value;}}>
            <small>Beispiel: 192.168.1.0/24 (Netzadresse/Prefixlänge).</small>
            <small>Nur ausgerichtete RFC1918-Netze von /24 bis /30. Der Testscan prüft keine Ports oder Dienste.</small>
          </label>
          <label>FritzSmart-Datenquelle
            <select name="routerDevice" .value=${this.editRouterDevice}
              @change=${event => {this.editRouterDevice = event.currentTarget.value;}}>
              <option value="" .selected=${!this.editRouterDevice}>Keine FRITZ!Box verknüpft</option>
              ${this.config.routerDevice && !this.routerCandidates.some(device => device.name === this.config.routerDevice)
                ? html`<option value=${this.config.routerDevice} .selected=${this.config.routerDevice === this.editRouterDevice}>${
                  this.config.routerDevice} (nicht verfügbar)</option>` : ''}
              ${this.routerCandidates.map(device => html`<option value=${device.name}
                .selected=${device.name === this.editRouterDevice}>${device.name}${device.model ? ` · ${device.model}` : ''}</option>`)}
            </select>
            <small>${this.routerError || (this.routerCandidates.length
              ? 'FritzSmart gefunden. Für Mesh-Datenquelle verknüpfen; die Geräteliste bleibt CMS-weit gemeinsam.'
              : 'Kein FritzSmart-Gerät gefunden; ARP- und Reverse-DNS-Daten bleiben verfügbar.')}</small>
          </label>
          <label>Meshdaten aktualisieren
            <select name="routerRefreshMinutes" .value=${String(this.editRouterRefreshMinutes)}
              ?disabled=${!this.editRouterDevice}
              @change=${event => {this.editRouterRefreshMinutes = Number(event.currentTarget.value);}}>
              <option value="5">Alle 5 Minuten</option><option value="15">Alle 15 Minuten</option>
              <option value="30">Alle 30 Minuten</option><option value="60">Alle 60 Minuten</option>
            </select>
            <small>Aktualisiert nur die verknüpfte Mesh-Liste. Der aktive CIDR-Scan bleibt manuell.</small>
          </label>
          <label>Hauptbox / Internetzugang
            <input name="primaryDevice" readonly data-cms-device-field
              .value=${!this.editPrimaryDevice ? (this.editRouterDevice ? 'Automatisch (FritzSmart-Datenquelle)' : 'Nicht festgelegt') : this.editPrimaryDevice === 'source'
                ? 'Wie FritzSmart-Datenquelle' : findPrimaryDevice(this.devices,this.editPrimaryDevice,
                  this.editRouterDevice === this.config.routerDevice ? this.editRouterDevice : '')?.name
                    || 'Gespeicherte Auswahl nicht verfügbar'}
              @click=${() => this.#pickPrimaryDevice()}
              @keydown=${event => { if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault(); void this.#pickPrimaryDevice();
              } }}>
            <small>Ohne manuelle Auswahl gilt die eindeutig erkannte FritzSmart-Datenquelle als Hauptbox. Die Auswahl erzeugt keine Verbindungen.</small>
          </label>
          <label class="check"><input type="checkbox" .checked=${this.editShowTitle}
            @change=${event => {this.editShowTitle = event.currentTarget.checked;}}> Titel anzeigen</label>
          <p class="status" role="alert">${this.error}</p>
          <div class="actions"><button type="button" @click=${() => this.renderRoot.querySelector('[data-config-dialog]').close()}>Abbrechen</button>
            <button type="submit">Speichern</button></div>
        </form>
      </dialog>`;
  }
}

customElements.define('cms-network-map', FHEMCMSNetworkMap);