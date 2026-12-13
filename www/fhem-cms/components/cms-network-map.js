import { LitElement, css, html, svg } from '../js/fcui-runtime.js';
import { showCmsModal } from '../js/modal-dialog.js';

const BASE_VIEW = {x:0, y:0, width:800, height:500};
const ROLE_LABELS = {
  gateway:'Gateway', switch:'Switch', ap:'Access Point', server:'Server', nas:'NAS',
  iot:'Smart Home', camera:'Kamera', printer:'Drucker', client:'Client', unknown:'Unbekannt',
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
        && rowData.vendorname.length <= 128 ? rowData.vendorname : '',section,meshUids,
      remoteUid:/^[0-9]{1,12}$/.test(rowData.remote_dev_mesh_uid || '') ? rowData.remote_dev_mesh_uid : '',
      online:rowData.online === '1' ? true : rowData.online === '0' ? false : null});
      if (devices.length >= 256) return devices;
    }
  }
  return devices;
}

function normalizedMeshName(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase().replace(/\.$/,'').replace(/\.fritz\.box$/,'');
}

function roleGlyph(role) {
  if (role === 'gateway') return svg`<path d="M-9 -2 0 -9l9 7v9h-5V2h-8v5h-5z"/><path d="M-12 8h24"/>`;
  if (role === 'switch') return svg`<rect x="-10" y="-6" width="20" height="12" rx="2"/><circle cx="-6" cy="0" r="1"/><circle cx="-2" cy="0" r="1"/><circle cx="2" cy="0" r="1"/><circle cx="6" cy="0" r="1"/>`;
  if (role === 'ap') return svg`<path d="M-9 -1a13 13 0 0 1 18 0M-6 3a9 9 0 0 1 12 0M-3 7a4 4 0 0 1 6 0"/><circle cx="0" cy="10" r="1"/>`;
  if (role === 'camera') return svg`<path d="M-10 -5h5l2-3h6l2 3h5v13h-20z"/><circle cx="0" cy="1" r="4"/>`;
  if (role === 'server' || role === 'nas') return svg`<rect x="-8" y="-10" width="16" height="8" rx="1"/><rect x="-8" y="2" width="16" height="8" rx="1"/><path d="M-5 -6h2M-5 6h2"/>`;
  if (role === 'printer') return svg`<path d="M-7 -8h14v5h3v11H-10V-3h3z"/><path d="M-6 3h12v5H-6zM6-1h1"/>`;
  return svg`<rect x="-8" y="-8" width="16" height="16" rx="4"/><path d="M-4 0h8M0-4v8"/>`;
}

function addFritzSmartMesh(devices, mesh, sourceHost) {
  if (!Array.isArray(mesh) || !mesh.length) return devices;
  const aliases = new Map();
  for (const device of devices) {
    for (const value of [device.hostname,device.customName,device.name,device.ip]) {
      const key = normalizedMeshName(value);
      if (!key) continue;
      if (!aliases.has(key)) aliases.set(key,[]);
      aliases.get(key).push(device.id);
    }
  }
  const meshToDevice = new Map();
  for (const entry of mesh) {
    const ids = new Set([entry.name,entry.friendlyName].flatMap(value => aliases.get(normalizedMeshName(value)) || []));
    if (ids.size === 1) meshToDevice.set(entry.uid,[...ids][0]);
  }
  const meshUidOwners = new Map();
  for (const entry of mesh) {
    for (const uid of entry.meshUids || []) {
      if (!meshUidOwners.has(uid)) meshUidOwners.set(uid,[]);
      meshUidOwners.get(uid).push(entry);
    }
  }
  const enrichment = new Map();
  for (const entry of mesh) {
    const id = meshToDevice.get(entry.uid);
    if (!id) continue;
    const device = devices.find(item => item.id === id);
    if (!device) continue;
    const parentRows = (meshUidOwners.get(entry.remoteUid) || []).filter(parent => parent.uid !== entry.uid);
    const parentId = parentRows.length === 1 ? meshToDevice.get(parentRows[0].uid) || '' : '';
    const role = sourceHost && device.ip === sourceHost ? 'gateway'
      : entry.section === 'server' && /FRITZ!Box/i.test(entry.vendor) ? 'ap' : device.role;
    enrichment.set(id,{...device,vendor:device.vendor || entry.vendor,role,
      meshUid:entry.meshUids[0] || '',meshPresence:entry.online === true ? 'present' : 'unknown',
      meshParentId:parentId,meshConnectionType:'unknown'});
  }
  return devices.map(device => enrichment.get(device.id) || device);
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
    state:Object.hasOwn(STATE_LABELS, device.state) ? device.state
      : typeof device.online === 'boolean' ? device.online ? 'online' : 'offline' : 'unknown',
    connectionType:['lan','wlan'].includes(device.connectionType) ? device.connectionType : 'unknown',
    parentId:[device.parentId,device.parentMac].find(parent => typeof parent === 'string'
      && ids.has(parent) && parent !== id) || '',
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

function nodePositions(devices, availableWidth = BASE_VIEW.width) {
  const width = Math.max(320, Math.round(availableWidth));
  const cardWidth = 220;
  const cardHeight = 92;
  const horizontalGap = 24, rowPitch = 112, indent = 28;
  const byId = new Map(devices.map(device => [device.id,device]));
  const children = new Map();
  for (const device of devices) {
    const parentId = device.parentId || device.meshParentId;
    if (!byId.has(parentId) || parentId === device.id) continue;
    if (!children.has(parentId)) children.set(parentId,[]);
    children.get(parentId).push(device);
  }
  const roots = devices.filter(device => !byId.has(device.parentId || device.meshParentId)
    && (children.get(device.id)?.length || device.role === 'gateway'))
    .sort((left,right) => Number(right.role === 'gateway') - Number(left.role === 'gateway'));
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
  const unassigned = devices.filter(device => !visited.has(device.id));
  const maxDepth = Math.max(0,...clusters.flatMap(cluster => cluster.items.map(item => item.depth)));
  const minColumnWidth = cardWidth + maxDepth * indent;
  const columns = clusters.length
    ? Math.max(1,Math.min(4,Math.floor((width - 48 + horizontalGap) / (minColumnWidth + horizontalGap)))) : 0;
  const columnWidth = columns ? Math.max(minColumnWidth,Math.min(420,
    Math.floor((width - 48 - horizontalGap * (columns - 1)) / columns))) : cardWidth;
  const treeContentWidth = columns ? 48 + columns * columnWidth + horizontalGap * (columns - 1) : width;
  const layoutWidth = Math.max(width,treeContentWidth);
  const treeLeft = columns ? Math.max(24,Math.round((layoutWidth - treeContentWidth) / 2)) : 24;
  const positions = new Map();
  const sections = [], trunks = [], branches = [];
  const clusterRows = Math.ceil(clusters.length / (columns || 1));
  const rowHeights = Array.from({length:clusterRows},(_,row) => Math.max(0,
    ...clusters.slice(row * columns,(row + 1) * columns).map(cluster => cluster.items.length * rowPitch)));
  let treeTop = clusters.length ? 64 : 24;
  if (clusters.length) sections.push({x:24,y:32,label:'Bestätigte Verbindungen'});
  const rowOffsets = [];
  let treeEnd = treeTop;
  for (const rowHeight of rowHeights) {
    rowOffsets.push(treeEnd);
    treeEnd += rowHeight + 24;
  }
  clusters.forEach((cluster,index) => {
    const column = index % columns, row = Math.floor(index / columns);
    const columnX = treeLeft + column * (columnWidth + horizontalGap);
    cluster.items.forEach((item,itemIndex) => {
      const x = columnX + item.depth * indent;
      const nodeWidth = columnWidth - item.depth * indent;
      const y = rowOffsets[row] + itemIndex * rowPitch + cardHeight / 2;
      positions.set(item.device.id,{x,y,width:nodeWidth,height:cardHeight,depth:item.depth});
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
        branches.push({x1:railX,x2:child.x,y:child.y,
          connectionType:device.parentId ? device.connectionType : device.meshConnectionType});
      }
    }
  });

  let height = clusters.length ? treeEnd : 24;
  if (unassigned.length) {
    const columnsForUnassigned = Math.max(1,Math.min(9,
      Math.floor((layoutWidth - 48 + horizontalGap) / (cardWidth + horizontalGap))));
    const rows = Math.ceil(unassigned.length / columnsForUnassigned);
    const labelY = height + 24;
    sections.push({x:24,y:labelY,label:`Weitere Geräte ohne bestätigten Parent (${unassigned.length})`});
    const startY = labelY + 46 + cardHeight / 2;
    unassigned.forEach((device,index) => {
      const column = index % columnsForUnassigned, row = Math.floor(index / columnsForUnassigned);
      positions.set(device.id,{x:24 + column * (cardWidth + horizontalGap),
        y:startY + row * rowPitch,width:cardWidth,height:cardHeight,depth:0});
    });
    height = startY + Math.max(0,rows - 1) * rowPitch + cardHeight / 2 + 24;
  }
  return {positions,width:layoutWidth,height:Math.max(BASE_VIEW.height,height),trunks,branches,sections};
}

const formatView = view => `${view.x} ${view.y} ${view.width} ${view.height}`;

export class FHEMCMSNetworkMap extends LitElement {
  static properties = {
    config:{attribute:false}, data:{attribute:false}, services:{attribute:false},
    routerCandidates:{state:true}, routerMesh:{state:true}, routerLoading:{state:true}, routerError:{state:true},
    fhemLookupStatus:{state:true}, fhemLookupError:{state:true}, fhemMatches:{state:true},
    editRouterDevice:{state:true}, editRouterRefreshMinutes:{state:true},
    viewOnly:{type:Boolean,attribute:'view-only'}, view:{state:true}, mapWidth:{state:true},
    selectedDeviceId:{state:true}, editCustomName:{state:true}, editRole:{state:true},
    editConnectionType:{state:true}, editParentMac:{state:true}, deviceError:{state:true}, deviceSaving:{state:true},
    editTitle:{state:true}, editShowTitle:{state:true}, editSubnet:{state:true}, error:{state:true},
    scanning:{state:true}, scanMessage:{state:true}, scanError:{state:true},
  };

  #resizeObserver;
  #routerRefreshTimer;
  #routerRefreshKey = '';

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
    .map-preview { position:relative; display:block; flex:1; min-height:80px; width:100%; overflow:auto;
      overscroll-behavior:contain; scrollbar-gutter:stable; border-radius:12px; background:var(--cms-bg,#17231e); }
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
    @keyframes network-spin { to { transform:rotate(360deg); } }
    @media (prefers-reduced-motion:reduce) { .spinner { animation-duration:2.4s; } }
    .empty { display:grid; flex:1; min-height:80px; place-content:center; gap:8px; padding:16px;
      text-align:center; color:var(--cms-muted,#a5c9b2); }
    .empty strong { color:var(--cms-text,inherit); }
    .summary { display:flex; align-items:center; justify-content:space-between; gap:8px; min-width:0;
      color:var(--cms-muted,#a5c9b2); font-size:.8rem; }
    .summary span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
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
    .router-prompt { display:flex; flex-wrap:wrap; align-items:center; gap:8px; min-width:0;
      padding:8px 10px; border:1px solid var(--cms-frame,#7f8c84); border-radius:12px;
      color:var(--cms-muted,#a5c9b2); background:var(--cms-surface-raised,#2a3b32); font-size:.85rem; }
    .router-prompt span { flex:1 1 12rem; }
    dialog[data-config-dialog] { width:min(94vw,38rem); height:fit-content; min-height:0;
      max-height:min(94dvh,52rem); overflow:auto; padding:20px; }
    dialog { width:min(96vw,1100px); height:min(92dvh,820px); max-width:none; max-height:92dvh;
      padding:0; overflow:hidden; border:1px solid var(--cms-frame,#7f8c84); border-radius:20px;
        color:var(--cms-text,#edf4ef); background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); font:inherit; }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .62)); }
    .map-preview[data-panning] svg { cursor:grabbing; }
    .legend { display:flex; flex-wrap:wrap; gap:8px 16px; color:var(--cms-muted,#a5c9b2); font-size:.8rem; }
    .legend span { display:inline-flex; align-items:center; gap:6px; }
    .legend i { width:10px; height:10px; border-radius:50%; background:var(--cms-muted,#a5c9b2); }
    .legend [data-online] { background:var(--cms-success,#30d158); }
    .legend [data-offline] { background:var(--cms-danger,#ff453a); }
    .node-card { fill:var(--cms-surface-raised,#2a3b32); stroke:var(--cms-frame,#43564a); stroke-width:2; }
    .role-icon { fill:none; stroke:var(--cms-muted,#a5c9b2); stroke-width:1.6; stroke-linecap:round; stroke-linejoin:round; }
    .device-node { cursor:pointer; }
    .device-node:focus-visible { outline:2px solid var(--cms-accent,#64d2ff); outline-offset:4px; }
    .state-online { stroke:var(--cms-success,#30d158); }
    .state-offline { stroke:var(--cms-danger,#ff453a); }
    .node-dot { fill:var(--cms-muted,#a5c9b2); }
    .node-dot.state-online { fill:var(--cms-success,#30d158); }
    .node-dot.state-offline { fill:var(--cms-danger,#ff453a); }
    .edge { fill:none; stroke:var(--cms-frame,#7f8c84); stroke-width:2.5; stroke-linecap:round; stroke-linejoin:round; }
    .edge[data-trunk] { opacity:.55; }
    .edge[data-wlan] { stroke-dasharray:8 7; }
    .edge[data-unknown] { stroke-dasharray:2 7; opacity:.65; }
    .section-label { fill:var(--cms-muted,#a5c9b2); font-size:14px; font-weight:600; }
    .node-name { fill:var(--cms-text,#edf4ef); font-size:18px; font-weight:600; }
    .node-meta { fill:var(--cms-muted,#a5c9b2); font-size:13px; }
    .status { min-height:1.2em; margin:0; color:var(--cms-danger,#ff6961); }
    form { display:grid; gap:12px; }
    form label { display:grid; gap:6px; min-width:0; }
    form input:not([type=checkbox]) { box-sizing:border-box; width:100%; min-width:0; min-height:48px; padding:8px 10px; border:1px solid var(--cms-frame,#43564a);
      border-radius:10px; color:inherit; background:var(--cms-bg,#17231e); font:inherit; }
    form small { color:var(--cms-muted,#a5c9b2); line-height:1.4; }
    form input[type=checkbox] { width:24px; height:24px; accent-color:var(--cms-accent,#64d2ff); }
    form select { width:100%; min-width:0; min-height:48px; padding:8px 10px; border:1px solid var(--cms-frame,#43564a);
      border-radius:10px; color:inherit; background:var(--cms-bg,#17231e); font:inherit; }
    .device-details { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 16px; margin:0; }
    .device-details div { min-width:0; }
    .device-details dt { color:var(--cms-muted,#a5c9b2); font-size:.75rem; }
    .device-details dd { margin:2px 0 0; overflow-wrap:anywhere; }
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
    this.fhemLookupStatus = 'idle';
    this.fhemLookupError = '';
    this.fhemMatches = {};
    this.fhemDevices = [];
    this.editRouterDevice = '';
    this.editRouterRefreshMinutes = 15;
    this.viewOnly = false;
    this.view = null;
    this.mapWidth = BASE_VIEW.width;
    this.editTitle = '';
    this.editShowTitle = true;
    this.editSubnet = '';
    this.error = '';
    this.scanning = false;
    this.scanMessage = '';
    this.scanError = '';
    this.panGesture = null;
    this.selectedDeviceId = '';
    this.editCustomName = '';
    this.editRole = 'unknown';
    this.editConnectionType = 'unknown';
    this.editParentMac = '';
    this.deviceError = '';
    this.deviceSaving = false;
  }

  get devices() {
    const source = this.routerCandidates.find(item => item.name === this.config.routerDevice);
    return addFritzSmartMesh(normalizedDevices(this.data),this.routerMesh,this.routerSourceHost || source?.host || '');
  }

  updated(changed) {
    this.#setMapWidth(this.clientWidth);
    if (changed.has('config')) this.#configureRouterRefresh();
    if (this.fhemLookupStatus === 'loaded' && (changed.has('data') || changed.has('routerMesh'))) {
      this.fhemMatches = matchFhemNetworkDevices(this.devices,this.fhemDevices);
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
    const width = Math.max(320, Math.round(hostWidth - 24));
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
    clearInterval(this.#routerRefreshTimer);
    this.#routerRefreshTimer = undefined;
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
    this.routerLoading = true;
    this.routerError = '';
    try {
      const result = await this.services.getFritzSmartMesh(source);
      this.routerSourceHost = result.sourceHost || '';
      this.routerMesh = parseFritzSmartMesh(result.html);
    } catch (error) {
      this.routerError = error?.message || 'FRITZ!Box-Meshdaten konnten nicht geladen werden.';
    } finally {
      this.routerLoading = false;
    }
  }

  disconnectedCallback() {
    this.#resizeObserver?.disconnect();
    clearInterval(this.#routerRefreshTimer);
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

  async openConfig() {
    this.editTitle = this.config.title || '';
    this.editShowTitle = this.config.showTitle !== false;
    this.editSubnet = this.config.subnet || '';
    this.error = '';
    this.routerCandidates = await this.#loadRouterCandidates();
    this.editRouterDevice = this.config.routerDevice || '';
    this.editRouterRefreshMinutes = [5,15,30,60].includes(Number(this.config.routerRefreshMinutes))
      ? Number(this.config.routerRefreshMinutes) : 15;
    await this.updateComplete;
    showCmsModal(this.renderRoot.querySelector('[data-config-dialog]'));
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
    try {
      if (typeof this.services?.saveWidget !== 'function') throw new Error('Speicherdienst fehlt.');
      await this.services.saveWidget(next);
      this.config = next;
      this.renderRoot.querySelector('[data-config-dialog]').close();
    } catch (error) {
      this.error = error?.message || 'Speichern fehlgeschlagen.';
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
    this.deviceError = '';
    void this.#loadFhemDevices();
    await this.updateComplete;
    showCmsModal(this.renderRoot.querySelector('[data-device-dialog]'));
  }

  async #loadFhemDevices() {
    if (this.fhemLookupStatus !== 'idle') return;
    if (this.services?.networkMapEditAllowed !== true || typeof this.services?.listAllDevices !== 'function') {
      this.fhemLookupStatus = 'unavailable';
      return;
    }
    this.fhemLookupStatus = 'loading';
    this.fhemLookupError = '';
    try {
      const devices = await this.services.listAllDevices();
      if (!Array.isArray(devices) || devices.length > 2000) throw new Error('FHEM-Geräteliste ist ungültig.');
      this.fhemDevices = devices;
      this.fhemMatches = matchFhemNetworkDevices(this.devices,devices);
      this.fhemLookupStatus = 'loaded';
    } catch (error) {
      this.fhemLookupError = error?.message || 'FHEM-Devices konnten nicht gelesen werden.';
      this.fhemLookupStatus = 'error';
    }
  }

  async #saveDevice(event) {
    event.preventDefault();
    if (this.deviceSaving || this.services?.networkMapEditAllowed !== true) return;
    const device = this.devices.find(item => item.id === this.selectedDeviceId);
    if (!device?.mac) {
      this.deviceError = 'Die Gerätekennung ist ungültig.';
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

  #startPan(event) {
    if (event.button !== 0 || event.pointerType !== 'mouse' || !event.shiftKey) return;
    event.preventDefault();
    const view = this.view || this.#fitView();
    this.view = view;
    const bounds = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(bounds.width / view.width,bounds.height / view.height);
    this.panGesture = {id:event.pointerId, clientX:event.clientX, clientY:event.clientY, scale, view:{...view}};
    event.currentTarget.parentElement.dataset.panning = '';
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
  }

  #movePan(event) {
    if (!this.panGesture || this.panGesture.id !== event.pointerId) return;
    if (event.pointerType !== 'touch' && !(event.buttons & 1)) return;
    const gesture = this.panGesture;
    this.view = {...gesture.view, x:gesture.view.x - (event.clientX - gesture.clientX) / gesture.scale,
      y:gesture.view.y - (event.clientY - gesture.clientY) / gesture.scale};
  }

  #endPan(event) {
    if (!this.panGesture || this.panGesture.id !== event.pointerId) return;
    this.panGesture = null;
    delete event.currentTarget.parentElement.dataset.panning;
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
    const layout = nodePositions(devices,this.mapWidth);
    return {x:0,y:0,width:layout.width,height:layout.height};
  }

  #renderSvg(devices, view) {
    const layout = nodePositions(devices,this.mapWidth);
    const positions = layout.positions;
    return html`<svg data-map-svg viewBox=${formatView(view)} role="img" aria-label="Netzwerkkarte"
      tabindex="0" preserveAspectRatio="xMidYMin meet" @wheel=${event => this.#zoom(event)}
      @keydown=${event => this.#navigateKey(event)} @pointerdown=${event => this.#startPan(event)}
      @pointermove=${event => this.#movePan(event)} @pointerup=${event => this.#endPan(event)}
      @pointercancel=${event => this.#endPan(event)}>
      <rect x="0" y="0" width=${layout.width} height=${layout.height} rx="18" fill="var(--cms-bg,#17231e)"></rect>
      ${layout.sections.map(section => svg`<text class="section-label" x=${section.x} y=${section.y}>${section.label}</text>`)}
      ${layout.trunks.map(trunk => svg`<path class="edge" data-trunk d=${`M ${trunk.x} ${trunk.y1} V ${trunk.y2}`}></path>`)}
      ${layout.branches.map(branch => svg`<path class="edge" ?data-wlan=${branch.connectionType === 'wlan'}
        ?data-unknown=${branch.connectionType === 'unknown'}
        d=${`M ${branch.x1} ${branch.y} H ${branch.x2}`}></path>`)}
      ${devices.map(device => {
        const point = positions.get(device.id);
        const role = ROLE_LABELS[device.role];
        const detail = device.name === device.ip ? role : device.ip || 'IP unbekannt';
        const nameLength = Math.max(12,Math.floor((point.width - 58) / 9));
        return svg`<g class="device-node" role="button" tabindex="0"
          aria-label="Details für ${device.name}, ${STATE_LABELS[device.state]} öffnen"
          @click=${() => this.openDevice(device.id)}
          @keydown=${event => { if (event.key === 'Enter' || event.key === ' ') {event.preventDefault(); this.openDevice(device.id);} }}>
          <rect class="node-card state-${device.state}" x=${point.x} y=${point.y - 46} width=${point.width} height="92" rx="16"></rect>
          <g class="role-icon" transform=${`translate(${point.x + 24} ${point.y - 13})`} aria-hidden="true">${roleGlyph(device.role)}</g>
          <text class="node-name" x=${point.x + 42} y=${point.y - 10}>${device.name.slice(0,nameLength)}</text>
          <text class="node-meta" x=${point.x + 42} y=${point.y + 16}>${detail}</text>
          <circle class="node-dot state-${device.state}" cx=${point.x + 24} cy=${point.y + 35} r="5"></circle>
          <text class="node-meta" x=${point.x + 42} y=${point.y + 40}>${STATE_LABELS[device.state]}</text>
        </g>`;
      })}
    </svg>`;
  }

  render() {
    const devices = this.devices;
    const title = this.config.title || 'Netzwerkkarte';
    const online = devices.filter(device => device.state === 'online').length;
    const scanError = this.scanError || this.routerError || (this.data?.status === 'error' ? this.data.error : '');
    return html`
      <article class="tile">
        ${this.config.showTitle !== false ? html`<header><h3>${title}</h3>
          <button type="button" data-open-config aria-label="Netzwerkkarte konfigurieren" title="Konfigurieren"
            @click=${() => this.openConfig()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m19 13 2 1-2 4-2-1a8 8 0 0 1-2 1l-.5 2h-5L9 18a8 8 0 0 1-2-1l-2 1-2-4 2-1a8 8 0 0 1 0-2l-2-1 2-4 2 1a8 8 0 0 1 2-1l.5-2h5l.5 2a8 8 0 0 1 2 1l2-1 2 4-2 1a8 8 0 0 1 0 2Z"/></svg></button>
        </header>` : ''}
        <div class="subtitle" data-common-subtitle ?hidden=${!this.config.subtitle}>${this.config.subtitle || ''}</div>
        <div class="main">
          <div class="map-preview" data-map-stage ?data-panning=${Boolean(this.panGesture)}>
            ${devices.length ? html`
              <div class="map-tools" role="group" aria-label="Netzwerkkarte steuern">
                ${this.config.routerDevice ? html`<button type="button" data-refresh-router aria-label="FRITZ!Box-Meshdaten aktualisieren"
                  title="FRITZ!Box-Meshdaten aktualisieren" ?disabled=${this.routerLoading}
                  @click=${() => this.#refreshRouterMesh()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2"/></svg></button>` : ''}
                <button type="button" data-zoom-out aria-label="Verkleinern" title="Verkleinern"
                  @click=${() => this.#zoom(null,1.18)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button>
                <button type="button" data-zoom-in aria-label="Vergrößern" title="Vergrößern"
                  @click=${() => this.#zoom(null,.85)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
                <button type="button" data-reset aria-label="Gesamtansicht" title="Gesamtansicht"
                  @click=${() => {this.view = this.#fitView();}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 2 7M4 4v6h6"/></svg></button>
              </div>
              ${this.#renderSvg(devices,this.view || this.#fitView(devices))}
              ${this.data?.example ? html`<span class="example">Beispiel</span>` : ''}`
              : html`<div class="empty"><strong>Noch keine Netzwerkgeräte</strong><span>Die Karte bleibt leer, bis Inventardaten verfügbar sind.</span></div>`}
            ${this.scanning || this.routerLoading ? html`<div class="scan-overlay" role="status" aria-live="polite">
              <span class="spinner" aria-hidden="true"></span><span>${this.scanning ? 'Geräte werden gesucht …' : 'FRITZ!Box-Meshdaten werden aktualisiert …'}</span></div>` : ''}
          </div>
          ${!this.config.routerDevice && this.routerCandidates.length ? html`<div class="router-prompt" role="status">
            <span>FritzSmart-Gerät gefunden. Mesh-Daten verknüpfen?</span>
            <button type="button" data-link-router @click=${() => this.openConfig()}>Verknüpfen …</button>
          </div>` : ''}
          <div class="summary"><span>${devices.length} Geräte · ${online} online</span>
            <button type="button" data-scan aria-label="Einmaligen Netzwerkscan starten"
              title=${validPrivateSubnet(this.config.subnet) ? 'Einmaligen Netzwerkscan starten' : 'CIDR-Bereich in den Widgeteinstellungen festlegen'}
              ?disabled=${this.scanning || this.services?.networkMapScanAllowed !== true
                || typeof this.services?.scanNetwork !== 'function' || !validPrivateSubnet(this.config.subnet)}
              aria-busy=${this.scanning ? 'true' : 'false'} @click=${() => this.#scanNetwork()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2"/><path d="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8"/></svg></button>
          </div>
          ${devices.length ? html`<div class="legend"><span><i data-online></i>Online</span>
            <span><i data-offline></i>Offline</span><span><i></i>Unbekannt</span>
            <span>Durchgezogen: LAN</span><span>Gestrichelt: WLAN</span><span>Gepunktet: unbekannt</span></div>` : ''}
          ${scanError || this.scanMessage ? html`<p class="status" role="status" ?data-error=${Boolean(scanError)}>${scanError || this.scanMessage}</p>` : ''}
        </div>
      </article>
      <dialog data-device-dialog aria-label="Gerätedetails">
        ${this.devices.find(device => device.id === this.selectedDeviceId) ? (() => {
          const device = this.devices.find(item => item.id === this.selectedDeviceId);
          const parent = this.devices.find(item => item.id === (device.parentId || device.meshParentId));
          const fhemMatch = this.fhemMatches[device.id];
          const canEdit = this.services?.networkMapEditAllowed === true && typeof this.services?.updateNetworkDevice === 'function';
          return html`<form @submit=${event => this.#saveDevice(event)}>
            <h2>${device.name}</h2>
            <dl class="device-details">
              <div><dt>IP-Adresse</dt><dd>${device.ip || 'Unbekannt'}</dd></div>
              <div><dt>MAC-Adresse</dt><dd>${device.mac || device.id}</dd></div>
              <div><dt>DNS-Name</dt><dd>${device.hostname || 'Nicht aufgelöst'}</dd></div>
              <div><dt>Hersteller</dt><dd>${device.vendor || 'Unbekannt'}</dd></div>
              <div><dt>Geräterolle</dt><dd>${ROLE_LABELS[device.role]}</dd></div>
              <div><dt>Status</dt><dd>${STATE_LABELS[device.state]}</dd></div>
              <div><dt>Zuordnung</dt><dd>${parent ? `${parent.name} · ${device.connectionType === 'lan' ? 'LAN' : device.connectionType === 'wlan' ? 'WLAN' : 'Verbindungstyp unbekannt'}` : 'Keine bestätigte Verbindung'}</dd></div>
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
            ${canEdit ? html`
              <label>Anzeigename (manuell)<input name="customName" maxlength="64" .value=${this.editCustomName}
                @input=${event => {this.editCustomName = event.currentTarget.value;}}></label>
              <label>Geräterolle<select name="role" .value=${this.editRole}
                @change=${event => {this.editRole = event.currentTarget.value;}}>
                ${Object.entries(ROLE_LABELS).map(([value,label]) => html`<option value=${value}>${label}</option>`)}</select></label>
              <label>Verbunden mit<select name="parentMac" data-parent-mac .value=${this.editParentMac}
                @change=${event => {this.editParentMac = event.currentTarget.value;
                  if (!this.editParentMac) this.editConnectionType = 'unknown';}}>
                <option value="">Keine bestätigte Zuordnung</option>
                ${this.devices.filter(item => item.mac && item.mac !== device.mac).map(item =>
                  html`<option value=${item.mac}>${item.customName || item.hostname || item.ip || item.mac}</option>`)}</select></label>
              <label>Verbindungstyp<select name="connectionType" .value=${this.editConnectionType}
                ?disabled=${!this.editParentMac}
                @change=${event => {this.editConnectionType = event.currentTarget.value;}}>
                <option value="unknown">Unbekannt</option><option value="lan">LAN</option><option value="wlan">WLAN</option></select></label>
              <p class="status" role="alert">${this.deviceError}</p>
              <div class="actions"><button type="button" @click=${() => this.renderRoot.querySelector('[data-device-dialog]').close()}>Schließen</button>
                <button type="submit" ?disabled=${this.deviceSaving}>${this.deviceSaving ? 'Speichert …' : 'Speichern'}</button></div>
            ` : html`<p>${this.deviceError}</p><div class="actions"><button type="button" @click=${() => this.renderRoot.querySelector('[data-device-dialog]').close()}>Schließen</button></div>`}
          </form>`;
        })() : html`<p>Gerätedaten nicht verfügbar.</p>`}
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
              <option value="">Keine FRITZ!Box verknüpft</option>
              ${this.config.routerDevice && !this.routerCandidates.some(device => device.name === this.config.routerDevice)
                ? html`<option value=${this.config.routerDevice}>${this.config.routerDevice} (nicht verfügbar)</option>` : ''}
              ${this.routerCandidates.map(device => html`<option value=${device.name}>${device.name}${device.model ? ` · ${device.model}` : ''}</option>`)}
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