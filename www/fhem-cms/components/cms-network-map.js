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
    return [{source:device,id,name}];
  });
  const ids = new Set(records.map(record => record.id));
  return records.map(({source:device,id,name}) => ({
    id,
    name,
    ip:validIPv4(device.ip) ? device.ip : '',
    role:Object.hasOwn(ROLE_LABELS, device.role) ? device.role : 'unknown',
    state:Object.hasOwn(STATE_LABELS, device.state) ? device.state
      : typeof device.online === 'boolean' ? device.online ? 'online' : 'offline' : 'unknown',
    connectionType:['lan','wlan'].includes(device.connectionType) ? device.connectionType : 'unknown',
    parentId:[device.parentId,device.parentMac].find(parent => typeof parent === 'string'
      && ids.has(parent) && parent !== id) || '',
  }));
}

function nodePositions(devices) {
  const rows = [[],[],[]];
  for (const device of devices) {
    const row = device.role === 'gateway' ? 0 : ['switch','ap'].includes(device.role) ? 1 : 2;
    rows[row].push(device);
  }
  const positions = new Map();
  let y = 80, bottom = 0;
  rows.forEach(row => {
    const chunks = Math.max(1,Math.ceil(row.length / 3));
    for (let chunk = 0; chunk < chunks; chunk++) {
      row.slice(chunk * 3,chunk * 3 + 3).forEach((device,index) => {
        positions.set(device.id,{x:[160,400,640][index],y});
        bottom = Math.max(bottom,y + 42);
      });
      y += 130;
    }
    y += 30;
  });
  return {positions,height:Math.max(BASE_VIEW.height,bottom + 58)};
}

const formatView = view => `${view.x} ${view.y} ${view.width} ${view.height}`;

export class FHEMCMSNetworkMap extends LitElement {
  static properties = {
    config:{attribute:false}, data:{attribute:false}, services:{attribute:false},
    viewOnly:{type:Boolean,attribute:'view-only'}, view:{state:true},
    editTitle:{state:true}, editShowTitle:{state:true}, editSubnet:{state:true}, error:{state:true},
    scanning:{state:true}, scanMessage:{state:true}, scanError:{state:true},
  };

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
    .map-preview { position:relative; display:block; flex:1; min-height:80px; width:100%; overflow:hidden;
      border-radius:12px; background:var(--cms-bg,#17231e); }
    .map-preview svg { display:block; width:100%; height:100%; }
    .map-preview .example { position:absolute; top:6px; right:6px; z-index:1; background:var(--cms-surface,#202e27); }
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
    .tile button, .tools button { display:inline-grid; place-items:center; width:48px; height:48px; padding:8px; }
    button svg { width:22px; height:22px; fill:none; stroke:currentColor; stroke-width:1.8;
      stroke-linecap:round; stroke-linejoin:round; }
    button:focus-visible { outline:2px solid var(--cms-accent,#64d2ff); outline-offset:3px; }
    button:disabled { opacity:.55; cursor:default; }
    :host([view-only]) [data-open-config] { display:none; }
    .example { padding:4px 8px; border:1px solid var(--cms-border,#43564a); border-radius:999px;
      color:var(--cms-muted,#a5c9b2); font-size:.75rem; white-space:nowrap; }
    dialog[data-config-dialog] { width:min(94vw,38rem); height:fit-content; min-height:0;
      max-height:min(94dvh,52rem); overflow:auto; padding:20px; }
    dialog { width:min(96vw,1100px); height:min(92dvh,820px); max-width:none; max-height:92dvh;
      padding:0; overflow:hidden; border:1px solid var(--cms-frame,#7f8c84); border-radius:20px;
        color:var(--cms-text,#edf4ef); background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); font:inherit; }
      dialog[data-map-dialog] { width:min(96vw,1100px); height:min(92dvh,820px); max-width:none;
        max-height:92dvh; padding:0; overflow:hidden; }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .62)); }
    .dialog-shell { display:flex; flex-direction:column; width:100%; height:100%; min-height:0; padding:16px; gap:12px; }
    .dialog-header { display:flex; align-items:center; gap:8px; padding-right:56px; }
    .dialog-header h2 { flex:1; }
    .tools { display:flex; gap:6px; }
    .canvas { position:relative; flex:1; min-height:0; overflow:hidden; border:1px solid var(--cms-frame,#43564a);
      border-radius:14px; background:var(--cms-bg,#17231e); }
    .canvas svg { display:block; width:100%; height:100%; touch-action:none; }
    .canvas[data-pannable] svg { cursor:grab; }
    .canvas[data-panning] svg { cursor:grabbing; }
    .empty-large { position:absolute; inset:0; display:grid; place-content:center; padding:24px;
      color:var(--cms-muted,#a5c9b2); text-align:center; pointer-events:none; }
    .legend { display:flex; flex-wrap:wrap; gap:8px 16px; color:var(--cms-muted,#a5c9b2); font-size:.8rem; }
    .legend span { display:inline-flex; align-items:center; gap:6px; }
    .legend i { width:10px; height:10px; border-radius:50%; background:var(--cms-muted,#a5c9b2); }
    .legend [data-online] { background:var(--cms-success,#30d158); }
    .legend [data-offline] { background:var(--cms-danger,#ff453a); }
    .node-card { fill:var(--cms-surface-raised,#2a3b32); stroke:var(--cms-frame,#43564a); stroke-width:2; }
    .state-online { stroke:var(--cms-success,#30d158); }
    .state-offline { stroke:var(--cms-danger,#ff453a); }
    .node-dot { fill:var(--cms-muted,#a5c9b2); }
    .node-dot.state-online { fill:var(--cms-success,#30d158); }
    .node-dot.state-offline { fill:var(--cms-danger,#ff453a); }
    .edge { stroke:var(--cms-frame,#7f8c84); stroke-width:3; }
    .edge[data-wlan] { stroke-dasharray:8 7; }
    .edge[data-unknown] { stroke-dasharray:2 7; opacity:.65; }
    .node-name { fill:var(--cms-text,#edf4ef); font-size:18px; font-weight:600; }
    .node-meta { fill:var(--cms-muted,#a5c9b2); font-size:13px; }
    .status { min-height:1.2em; margin:0; color:var(--cms-danger,#ff6961); }
    form { display:grid; gap:12px; }
    form label { display:grid; gap:6px; min-width:0; }
    form input:not([type=checkbox]) { box-sizing:border-box; width:100%; min-width:0; min-height:48px; padding:8px 10px; border:1px solid var(--cms-frame,#43564a);
      border-radius:10px; color:inherit; background:var(--cms-bg,#17231e); font:inherit; }
    form small { color:var(--cms-muted,#a5c9b2); line-height:1.4; }
    form input[type=checkbox] { width:24px; height:24px; accent-color:var(--cms-accent,#64d2ff); }
    .check { display:flex; align-items:center; gap:8px; }
    .actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
    .actions button { min-width:96px; }
    @container (width < 300px) { .summary { font-size:.72rem; } .tile { padding:8px; } }
    @media (max-width:560px) { .dialog-shell { padding:10px; gap:8px; } dialog[data-map-dialog] { width:calc(100vw - 16px); height:92dvh; }
      dialog[data-config-dialog] { width:min(94vw,38rem); max-height:90dvh; padding:16px; }
      .dialog-header { flex-wrap:wrap; gap:4px; padding-right:56px; } .dialog-header h2 { flex:1 0 100%; }
      .dialog-header .tools { gap:2px; margin-left:auto; } .legend { font-size:.72rem; } }
  `;

  constructor() {
    super();
    this.config = {};
    this.data = null;
    this.services = {};
    this.viewOnly = false;
    this.view = {...BASE_VIEW};
    this.editTitle = '';
    this.editShowTitle = true;
    this.editSubnet = '';
    this.error = '';
    this.scanning = false;
    this.scanMessage = '';
    this.scanError = '';
    this.panGesture = null;
  }

  get devices() { return normalizedDevices(this.data); }

  connectedCallback() {
    super.connectedCallback();
    void this.#loadNetworkMap();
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

  async openMap() {
    this.view = this.#fitView();
    await this.updateComplete;
    showCmsModal(this.renderRoot.querySelector('[data-map-dialog]'));
  }

  async openConfig() {
    this.editTitle = this.config.title || '';
    this.editShowTitle = this.config.showTitle !== false;
    this.editSubnet = this.config.subnet || '';
    this.error = '';
    await this.updateComplete;
    showCmsModal(this.renderRoot.querySelector('[data-config-dialog]'));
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
    try {
      if (typeof this.services?.saveWidget !== 'function') throw new Error('Speicherdienst fehlt.');
      await this.services.saveWidget(next);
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
      this.scanMessage = count ? `Scan abgeschlossen: ${count} Nachbarn gefunden.`
        : 'Scan abgeschlossen; keine erreichbaren Nachbarn im ARP-Cache gefunden.';
    } catch (error) {
      this.scanError = error?.message || 'Netzwerkscan fehlgeschlagen.';
    } finally {
      this.scanning = false;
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
    if (event) {
      event.preventDefault();
      multiplier = event.deltaY < 0 ? .85 : 1.18;
    }
    const point = event ? this.#svgPoint(event) : {x:this.view.x + this.view.width / 2,
      y:this.view.y + this.view.height / 2};
    const width = Math.max(240, Math.min(1600, this.view.width * multiplier));
    const height = width * this.view.height / this.view.width;
    const ratioX = (point.x - this.view.x) / this.view.width;
    const ratioY = (point.y - this.view.y) / this.view.height;
    this.view = {x:point.x - ratioX * width, y:point.y - ratioY * height, width, height};
  }

  #startPan(event) {
    if (event.button !== 0 || (event.pointerType !== 'touch' && !event.shiftKey)) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(bounds.width / this.view.width,bounds.height / this.view.height);
    this.panGesture = {id:event.pointerId, clientX:event.clientX, clientY:event.clientY, scale, view:{...this.view}};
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
    const distance = this.view.width * .06;
    const offsets = {ArrowLeft:[-distance,0],ArrowRight:[distance,0],ArrowUp:[0,-distance],ArrowDown:[0,distance]};
    if (offsets[event.key]) {
      const [x,y] = offsets[event.key];
      this.view = {...this.view,x:this.view.x + x,y:this.view.y + y};
    } else if (event.key === '+' || event.key === '=') this.#zoom(null,.85);
    else if (event.key === '-' || event.key === '_') this.#zoom(null,1.18);
    else if (event.key === '0' || event.key === 'Home') this.view = this.#fitView();
    else return;
    event.preventDefault();
  }

  #fitView(devices = this.devices) {
    return {x:0,y:0,width:BASE_VIEW.width,height:nodePositions(devices).height};
  }

  #renderSvg(devices, view, modal = false) {
    const layout = nodePositions(devices);
    const positions = layout.positions;
    const byId = new Map(devices.map(device => [device.id,device]));
    return html`<svg data-map-svg ?data-modal-svg=${modal} viewBox=${formatView(view)} role="img"
      aria-label="Netzwerkkarte" tabindex=${modal ? 0 : -1} preserveAspectRatio="xMidYMid meet"
        @wheel=${modal ? event => this.#zoom(event) : undefined}
      @keydown=${modal ? event => this.#navigateKey(event) : undefined}
        @pointerdown=${modal ? event => this.#startPan(event) : undefined}
        @pointermove=${modal ? event => this.#movePan(event) : undefined}
        @pointerup=${modal ? event => this.#endPan(event) : undefined}
        @pointercancel=${modal ? event => this.#endPan(event) : undefined}>
      <rect x="0" y="0" width="800" height=${layout.height} rx="18" fill="var(--cms-bg,#17231e)"></rect>
      ${devices.map(device => {
        const point = positions.get(device.id);
        const parent = byId.get(device.parentId);
        if (!parent) return '';
        const from = positions.get(parent.id);
        return svg`<line class="edge" ?data-wlan=${device.connectionType === 'wlan'}
          ?data-unknown=${device.connectionType === 'unknown'}
          x1=${from.x} y1=${from.y + 44} x2=${point.x} y2=${point.y - 44}></line>`;
      })}
      ${devices.map(device => {
        const point = positions.get(device.id);
        const role = ROLE_LABELS[device.role];
        return svg`<g aria-label="${device.name}, ${STATE_LABELS[device.state]}">
          <rect class="node-card state-${device.state}" x=${point.x - 90} y=${point.y - 42} width="180" height="84" rx="16"></rect>
          <circle class="node-dot state-${device.state}" cx=${point.x - 70} cy=${point.y - 16} r="6"></circle>
          <text class="node-name" x=${point.x - 56} y=${point.y - 10}>${device.name.slice(0,24)}</text>
          <text class="node-meta" x=${point.x - 70} y=${point.y + 17}>${role} · ${device.ip || 'IP unbekannt'}</text>
          <text class="node-meta" x=${point.x - 70} y=${point.y + 34}>${STATE_LABELS[device.state]}</text>
        </g>`;
      })}
    </svg>`;
  }

  render() {
    const devices = this.devices;
    const title = this.config.title || 'Netzwerkkarte';
    const online = devices.filter(device => device.state === 'online').length;
    const scanError = this.scanError || (this.data?.status === 'error' ? this.data.error : '');
    return html`
      <article class="tile">
        ${this.config.showTitle !== false ? html`<header><h3>${title}</h3>
          <button type="button" data-open-config aria-label="Netzwerkkarte konfigurieren" title="Konfigurieren"
            @click=${() => this.openConfig()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m19 13 2 1-2 4-2-1a8 8 0 0 1-2 1l-.5 2h-5L9 18a8 8 0 0 1-2-1l-2 1-2-4 2-1a8 8 0 0 1 0-2l-2-1 2-4 2 1a8 8 0 0 1 2-1l.5-2h5l.5 2a8 8 0 0 1 2 1l2-1 2 4-2 1a8 8 0 0 1 0 2Z"/></svg></button>
        </header>` : ''}
        <div class="subtitle" data-common-subtitle ?hidden=${!this.config.subtitle}>${this.config.subtitle || ''}</div>
        <div class="main">
          ${devices.length ? html`<div class="map-preview">${this.#renderSvg(devices,this.#fitView(devices))}
            ${this.data?.example ? html`<span class="example">Beispiel</span>` : ''}</div>`
            : html`<div class="empty"><strong>Noch keine Netzwerkgeräte</strong><span>Die Karte bleibt leer, bis Inventardaten verfügbar sind.</span></div>`}
          <div class="summary"><span>${devices.length} Geräte · ${online} online</span>
            <button type="button" data-scan aria-label="Einmaligen Netzwerkscan starten"
              title=${validPrivateSubnet(this.config.subnet) ? 'Einmaligen Netzwerkscan starten' : 'CIDR-Bereich in den Widgeteinstellungen festlegen'}
              ?disabled=${this.scanning || this.services?.networkMapScanAllowed !== true
                || typeof this.services?.scanNetwork !== 'function' || !validPrivateSubnet(this.config.subnet)}
              aria-busy=${this.scanning ? 'true' : 'false'} @click=${() => this.#scanNetwork()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2"/><path d="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8"/></svg></button>
            <button type="button" data-open-map aria-label="Netzwerkkarte vergrößern" title="Karte vergrößern"
              @click=${() => this.openMap()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/></svg></button>
          </div>
          ${scanError || this.scanMessage ? html`<p class="status" role="status" ?data-error=${Boolean(scanError)}>${scanError || this.scanMessage}</p>` : ''}
        </div>
      </article>
      <dialog data-map-dialog aria-label="Netzwerkkarte: ${title}">
        <div class="dialog-shell">
          <header class="dialog-header"><h2>${title}</h2>
            ${this.data?.example ? html`<span class="example">Beispiel</span>` : ''}
            <div class="tools">
              <button type="button" data-zoom-out aria-label="Verkleinern" title="Verkleinern" @click=${() => this.#zoom(null,1.18)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button>
              <button type="button" data-zoom-in aria-label="Vergrößern" title="Vergrößern" @click=${() => this.#zoom(null,.85)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
              <button type="button" data-reset aria-label="Gesamtansicht" title="Gesamtansicht" @click=${() => {this.view = this.#fitView();}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 2 7M4 4v6h6"/></svg></button>
            </div>
          </header>
          <div class="canvas" data-pannable>
            ${devices.length ? this.#renderSvg(devices,this.view,true)
              : html`<div class="empty-large">Noch keine Netzwerkgeräte im Inventar.</div>`}
          </div>
          <div class="legend"><span><i data-online></i>Online</span><span><i data-offline></i>Offline</span>
            <span><i></i>Unbekannt</span><span>Durchgezogen: LAN</span><span>Gestrichelt: WLAN</span>
            <span>Gepunktet: unbekannt</span></div>
        </div>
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