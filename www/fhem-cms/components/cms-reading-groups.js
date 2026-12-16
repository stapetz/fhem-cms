import { LitElement, css, html, unsafeCSS } from '../js/fcui-runtime.js';
import { widgetDesignCss } from '../js/widget-design.js';
import { automaticWidgetIcon } from '../js/automatic-widget-icon.js';
import { discoverBatteries, discoverReadingGroups } from '../js/reading-groups.js';
import { showCmsModal } from '../js/modal-dialog.js';
import '../components/cms-graph.js';

class FHEMCMSReadingGroups extends LitElement {
  static properties = {
    config:{attribute:false}, services:{attribute:false}, devices:{state:true},
    error:{state:true}, actionError:{state:true}, loading:{state:true}, draft:{state:true},
    pendingDevices:{state:true}, viewLayout:{state:true}, activeGraph:{state:true}, loggedReadings:{state:true},
  };

  static styles = css`
    ${unsafeCSS(widgetDesignCss)}
    :host { display:block; min-width:0; min-height:0; }
    * { box-sizing:border-box; }
    :host([view-only]) [data-open-config] { display:none; }
    .tile { overflow:auto; }
    header { display:flex; align-items:center; gap:8px; min-width:0; }
    header h3 { flex:1; min-width:0; margin:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .entries { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,132px),1fr)); gap:4px; }
    .entry { min-width:0; padding:8px; border:1px solid var(--cms-border,#43564a); border-radius:8px;
      font-size:.9rem; container-type:inline-size; }
    .entry h4 { min-width:0; margin:0 0 4px; font-size:.95rem; line-height:1.2; overflow:hidden;
      text-overflow:ellipsis; white-space:nowrap; }
    .room { color:var(--cms-muted,#a5c9b2); font-size:.78rem; line-height:1.2; overflow:hidden;
      text-overflow:ellipsis; white-space:nowrap; }
    .entry.battery-card { display:grid; grid-template-columns:minmax(0,1fr); align-content:center; gap:4px; }
    .entry .battery-name { min-width:0; margin:0; color:var(--cms-muted,#a5c9b2); font-size:.74rem; line-height:1.15;
      font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .battery-state { display:flex; align-items:center; gap:6px; min-width:0; }
    .battery-icon { width:18px; height:18px; flex:none; background:currentColor;
      mask:var(--icon) center / contain no-repeat; -webkit-mask:var(--icon) center / contain no-repeat; }
    .battery-value { min-width:0; font-size:.9rem; line-height:1.15; white-space:normal; text-align:left; overflow-wrap:anywhere; }
    .good { color:var(--cms-success,#30d158); } .medium { color:var(--cms-warning,#ffd60a); }
    .low { color:var(--cms-danger,#ff453a); } .unknown { color:var(--cms-muted,#a5c9b2); }
    .values { display:grid; gap:4px; }
    .values div { display:flex; align-items:baseline; justify-content:flex-end; gap:8px; min-width:0; line-height:1.2; }
    .values div.with-label { justify-content:space-between; }
    .values span { min-width:0; color:var(--cms-muted,#a5c9b2); font-size:.78rem; overflow:hidden;
      text-overflow:ellipsis; white-space:nowrap; }
    strong { font-size:.98rem; font-variant-numeric:tabular-nums; text-align:right; white-space:nowrap; }
    .truncated-name { display:block; min-width:0; max-width:24ch; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    table { width:100%; border-collapse:collapse; table-layout:fixed; }
    th,td { text-align:left; padding:4px 6px; border-bottom:1px solid var(--cms-border,#43564a); overflow-wrap:anywhere; }
    .measurement { font-variant-numeric:tabular-nums; white-space:nowrap; }
    .sr-only { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
    .reading-id { display:block; color:var(--cms-muted,#a5c9b2); font: .72em ui-monospace,monospace; }
    button,input,select { font:inherit; color:inherit; background:var(--cms-surface-raised,#2a3b32);
      border:1px solid var(--cms-border,#43564a); border-radius:8px; padding:8px; min-height:48px; }
    button { cursor:pointer; } button:focus-visible,select:focus-visible,input:focus-visible { outline:2px solid var(--cms-accent); }
    .history { height:92px; min-width:0; margin-top:1px; }
    cms-graph { display:block; width:100%; height:100%; margin:0; }
    .graph-toggle { display:grid; place-items:center; width:48px; height:48px; min-height:48px; padding:0; }
    .graph-toggle svg { width:18px; height:18px; fill:none; stroke:currentColor; stroke-width:1.8;
      stroke-linecap:round; stroke-linejoin:round; }
    .live-layout { display:flex; justify-content:flex-end; margin:4px 0; }
    .layout-toggle { display:grid; place-items:center; width:48px; height:48px; min-height:48px; padding:0; }
    header .layout-toggle { margin-left:auto; }
    .layout-toggle svg { width:21px; height:21px; fill:none; stroke:currentColor; stroke-width:1.8;
      stroke-linecap:round; stroke-linejoin:round; }
    .state-icon { display:inline-grid; place-items:center; width:48px; height:48px; border-radius:12px;
      background:var(--cms-surface-raised,#2a3b32); color:var(--cms-muted,#a5c9b2); }
    .state-icon svg { width:27px; height:27px; fill:none; stroke:currentColor; stroke-width:1.6;
      stroke-linecap:round; stroke-linejoin:round; }
    .state-icon.on { background:color-mix(in srgb,var(--state-color) 16%,var(--cms-surface-raised,#2a3b32));
      color:var(--state-color); }
    .state-icon.on svg { stroke-width:2.2; }
    .state-icon.light { --state-color:var(--cms-warning,#ffd60a); }
    .state-icon.plug { --state-color:var(--cms-success,#30d158); }
    .state-icon.switch { --state-color:var(--cms-accent,#8fd0a8); }
    .switch-state-cell { width:64px; }
    .table-note { margin:4px 0; color:var(--cms-muted,#a5c9b2); font-size:.82em; }
    .source-list { display:grid; gap:2px; max-height:12rem; overflow:auto; padding:2px; }
    .source-device { display:grid; gap:2px; padding:3px 0; border-bottom:1px solid var(--cms-border,#43564a); }
    .source-device h4 { margin:0; font-size:.82rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .battery-source { display:block; }
    .battery-source-row { display:flex; align-items:center; gap:8px; min-width:0; min-height:36px; }
    .battery-source-row input { width:20px; min-width:20px; min-height:20px; height:20px; flex:none; }
    .battery-source-device { min-width:0; max-width:55%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .battery-source-alias { flex:1; min-width:0; color:var(--cms-muted,#a5c9b2); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .source-id { color:var(--cms-muted,#a5c9b2); font: .68em ui-monospace,monospace; overflow-wrap:anywhere; }
    .source-reading { display:grid; grid-template-columns:24px minmax(0,1fr); align-items:center; gap:5px; min-height:36px; }
    .source-reading input { width:20px; min-height:20px; height:20px; }
    .source-reading span { min-width:0; overflow-wrap:anywhere; font-size:.8em; }
    .hidden-items { display:grid; gap:4px; max-height:14rem; overflow:auto; padding:6px;
      border:1px solid var(--cms-border,#43564a); border-radius:8px; }
    .config-grid,.inline-options { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px 10px; }
    .config-grid label { min-width:0; }
    .inline-options { gap:4px 10px; }
    .graph-dialog { width:min(96vw,76rem); height:min(88vh,56rem); max-height:94vh; overflow:hidden; padding:8px; }
    .graph-dialog cms-graph { display:block; width:100%; height:calc(100% - 8px); min-height:0; --cms-widget-height:100%; }
    @media (max-width:480px) {
      .entries { grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr)); }
      .config-grid,.inline-options { grid-template-columns:1fr; }
    }
    .status { margin:0; color:var(--cms-muted,#a5c9b2); }
    [data-common-subtitle] { color:var(--cms-muted,#a5c9b2); font-size:.75rem; overflow-wrap:anywhere; }
    dialog { width:min(94vw,36rem); max-height:90vh; overflow:auto; padding:12px;
      border:1px solid var(--cms-border,#43564a); border-radius:16px; color:var(--cms-text,inherit);
      background:var(--cms-surface,#202e27); }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .6)); }
    form { display:grid; gap:7px; } label { display:grid; gap:3px; }
    label.check { display:flex; align-items:center; gap:8px; min-height:48px; }
    input[type=checkbox] { width:22px; min-height:22px; height:22px; }
    .actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
    [hidden] { display:none !important; }
  `;

  constructor() {
    super();
    this.config = {};
    this.services = {};
    this.devices = [];
    this.error = '';
    this.actionError = '';
    this.loading = true;
    this.draft = {};
    this.pendingDevices = new Set();
    this.viewLayout = '';
    this.activeGraph = null;
    this.loggedReadings = new Map();
    this.logGeneration = 0;
    this.generation = 0;
  }

  connectedCallback() {
    super.connectedCallback();
    void this.refresh();
  }

  disconnectedCallback() {
    this.generation++;
    this.logGeneration++;
    clearTimeout(this.timer);
    super.disconnectedCallback();
  }

  willUpdate(changed) {
    const previous = changed.get('config');
    if (previous) {
      if (this.activeGraph && (previous.topic !== this.config.topic || previous.groupName !== this.config.groupName)) this.closeGraph();
      if (previous.topic !== this.config.topic || previous.groupName !== this.config.groupName
        || previous.layout !== this.config.layout) this.viewLayout = '';
    }
  }

  updated(changed) {
    const previous = changed.get('config');
    if (previous && (previous.topic !== this.config.topic || previous.showGraphs !== this.config.showGraphs)) {
      void this.refreshLoggedReadings(this.devices);
    }
  }

  async refresh() {
    const generation = ++this.generation;
    clearTimeout(this.timer);
    if (!this.devices.length) this.loading = true;
    try {
      if (typeof this.services?.listAllDevices !== 'function') throw new Error('Geräteliste nicht verfügbar');
      const devices = await this.services.listAllDevices({refresh:!this.inert});
      if (!Array.isArray(devices)) throw new Error('Ungültige Geräteliste');
      if (!this.isConnected || generation !== this.generation) return;
      this.devices = devices;
      this.error = '';
      void this.refreshLoggedReadings(devices);
    } catch (error) {
      if (!this.isConnected || generation !== this.generation) return;
      this.error = 'Gerätedaten nicht verfügbar oder veraltet.';
    } finally {
      if (this.isConnected && generation === this.generation) this.loading = false;
      if (this.isConnected && generation === this.generation && !this.inert) {
        this.timer = setTimeout(() => this.refresh(), 60000);
      }
    }
  }

  async refreshLoggedReadings(devices) {
    const generation = ++this.logGeneration;
    if (this.config.type !== 'reading-group' || this.config.showGraphs === false
      || !['temperature','solar'].includes(this.config.topic)
      || typeof this.services?.logReadings !== 'function') {
      this.loggedReadings = new Map();
      return;
    }
    const groups = this.visibleGroups(discoverReadingGroups(devices, this.config.topic, this.config.groupName));
    const pending = groups.filter(group => group.values.some(value => value.reading)).slice(0, 100);
    const logged = new Map();
    let next = 0;
    const worker = async () => {
      while (next < pending.length && generation === this.logGeneration) {
        const group = pending[next++];
        try {
          const result = await this.services.logReadings(group.device, 'auto');
          if (generation === this.logGeneration && Array.isArray(result?.readings)) {
            logged.set(group.device, new Set(result.readings));
          }
        } catch {
          if (generation === this.logGeneration) logged.set(group.device, new Set());
        }
      }
    };
    await Promise.all(Array.from({length:Math.min(3, pending.length)}, worker));
    if (generation === this.logGeneration && this.isConnected) this.loggedReadings = logged;
  }

  collectWidget() {
    const title = String(this.draft.title || '').trim();
    if (title.length > 64 || /[\x00-\x1f\x7f]/.test(title)) throw new Error('Ungültiger Titel');
    const widget = {...this.config, title, showTitle:this.draft.showTitle !== false};
    if (!['table','tiles'].includes(this.draft.layout)) throw new Error('Ungültige Darstellung');
    Object.assign(widget, {layout:this.draft.layout,
      hiddenItems:Array.isArray(this.draft.hiddenItems) ? this.draft.hiddenItems : []});
    if (widget.type === 'reading-group') {
      if (!['temperature','solar','switches','lights'].includes(this.draft.topic)
        || !['table','tiles'].includes(this.draft.layout)) {
        throw new Error('Ungültige Gruppenauswahl');
      }
      if (typeof this.draft.showSwitches !== 'boolean') throw new Error('Ungültige Schalterauswahl');
      if (typeof this.draft.showRoom !== 'boolean') throw new Error('Ungültige Raumauswahl');
      if (typeof this.draft.showReadingNames !== 'boolean') throw new Error('Ungültige Reading-Namensauswahl');
      if (!Number.isInteger(this.draft.decimals) || this.draft.decimals < 0 || this.draft.decimals > 3) {
        throw new Error('Ungültige Nachkommastellen');
      }
      Object.assign(widget, {topic:this.draft.topic, layout:this.draft.layout, showGraphs:this.draft.showGraphs === true,
        showSwitches:this.draft.showSwitches === true, showRoom:this.draft.showRoom === true,
        showReadingNames:this.draft.showReadingNames === true, decimals:this.draft.decimals});
      delete widget.groupName;
      if (!['temperature','solar'].includes(widget.topic)) widget.showGraphs = false;
    } else delete widget.decimals;
    return widget;
  }

  async openConfig({isNew = false} = {}) {
    this.isNew = isNew;
    this.draft = {title:this.config.title || '', showTitle:this.config.showTitle !== false,
      topic:this.config.topic || 'temperature', layout:this.config.layout || 'tiles', showGraphs:this.config.showGraphs !== false,
      decimals:Number.isInteger(this.config.decimals) ? this.config.decimals : 1,
      showRoom:this.config.showRoom !== false, showReadingNames:this.config.showReadingNames === true,
      showSwitches:this.config.showSwitches !== false,
      hiddenItems:Array.isArray(this.config.hiddenItems) ? [...this.config.hiddenItems] : []};
    this.dialogError = '';
    await this.updateComplete;
    showCmsModal(this.shadowRoot.querySelector('[data-dialog]'));
  }

  async save(event) {
    event.preventDefault();
    try {
      await this.services.saveWidget(this.collectWidget());
      this.shadowRoot.querySelector('[data-dialog]').close();
    } catch (error) {
      this.dialogError = error.message || 'Speichern fehlgeschlagen';
      this.requestUpdate();
    }
  }

  closeConfig() {
    this.shadowRoot.querySelector('[data-dialog]').close();
    if (this.isNew) this.dispatchEvent(new CustomEvent('cms-widget-cancel', {bubbles:true,composed:true}));
  }

  async deleteWidget() {
    try {
      await this.services.deleteWidget(this.config.id);
      this.shadowRoot.querySelector('[data-dialog]').close();
    } catch (error) {
      this.dialogError = error.message || 'Löschen fehlgeschlagen';
      this.requestUpdate();
    }
  }

  toggleHidden(device, reading, hidden) {
    const items = (this.draft.hiddenItems || []).filter(item => item.device !== device || item.reading !== reading);
    if (hidden) items.push({device, reading});
    this.draft = {...this.draft, hiddenItems:items};
  }

  async toggleDevice(group) {
    if (!group.control || this.error || this.pendingDevices.has(group.device)
      || this.config.showSwitches === false || this.services?.actionsAllowed !== true
      || typeof this.services?.setCommand !== 'function') return;
    const command = group.control.state === 'on' ? group.control.off : group.control.on;
    this.actionError = '';
    this.pendingDevices = new Set([...this.pendingDevices, group.device]);
    try {
      await this.services.setCommand(group.device, command);
      await this.refresh();
    } catch (error) {
      this.actionError = `${group.label}: ${error?.message || 'Schalten fehlgeschlagen'}`;
    } finally {
      const pending = new Set(this.pendingDevices);
      pending.delete(group.device);
      this.pendingDevices = pending;
    }
  }

  renderControl(group) {
    if (!group.control || this.config.showSwitches === false || !this.hasAttribute('view-only')
      || this.services?.actionsAllowed !== true) return '';
    const pending = this.pendingDevices.has(group.device);
    const action = group.control.state === 'on' ? 'off' : 'on';
    const label = action === 'on' ? 'Einschalten' : 'Ausschalten';
    return html`<button type="button" class="switch-toggle" aria-label="${label}: ${group.label}"
      ?disabled=${pending || Boolean(this.error)} @click=${() => this.toggleDevice(group)}>${pending ? 'Wird geschaltet …' : label}</button>`;
  }

  renderSwitchState(group) {
    const state = group.control?.state;
    if (!state) return html`<span aria-label="Zustand unbekannt">–</span>`;
    const light = group.deviceKind === 'light';
    const path = light
      ? state === 'on' ? 'M9 18h6M10 21h4M8 15a7 7 0 1 1 8 0l-1 2H9zM12 1V0M3 4 2 3M21 4l1-1'
        : 'M9 18h6M10 21h4M8 15a7 7 0 1 1 8 0l-1 2H9zM4 3l16 18'
      : state === 'on' ? 'M9 7V3M15 7V3M6 7h12v5a6 6 0 0 1-12 0V7zM12 18v3'
        : 'M9 7V3M15 7V3M6 7h12v5a6 6 0 0 1-12 0V7zM12 18v3M4 3l16 18';
    const stateText = state === 'on' ? 'eingeschaltet' : 'ausgeschaltet';
    const iconText = light ? 'Lampe' : group.deviceKind === 'plug' ? 'Steckdose' : 'Schalter';
    return html`<span class="state-icon ${group.deviceKind} ${state}" role="img"
      aria-label="${iconText} ${stateText}" title="${iconText} ${stateText}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${path}></path></svg></span>`;
  }

  isHidden(device, reading) {
    return (this.config.hiddenItems || []).some(item => item.device === device && item.reading === reading);
  }

  visibleGroups(entries) {
    return entries.flatMap(entry => {
      if (this.isHidden(entry.device, '')) return [];
      const values = entry.values.filter(value => !this.isHidden(entry.device, value.reading));
      return values.length ? [{...entry, values}] : [];
    });
  }

  graphConfig(group) {
    return {id:`${this.config.id}-graph`, type:'fhem-graph', title:group.label, chartType:'line',
      aggregation:'last', range:'24h', granularity:'auto', showGrid:true,
      series:group.values.filter(value => this.loggedReadings.get(group.device)?.has(value.reading)).map((value, index) => ({device:group.device, reading:value.reading,
        label:value.label, ...(value.unit ? {unit:value.unit} : {}), historyUnit:true, source:'auto', color:index ? '#64d2ff' : '#ff9f0a',
        axis:index ? 'right' : 'left'}))};
  }

  hasGraphData(group) {
    const readings = this.loggedReadings.get(group.device);
    return Boolean(readings && group.values.some(value => readings.has(value.reading)));
  }

  async openGraph(group) {
    this.activeGraph = group;
    await this.updateComplete;
    const dialog = this.shadowRoot.querySelector('[data-graph-dialog]');
    if (dialog && !dialog.open) showCmsModal(dialog);
  }

  closeGraph() {
    const dialog = this.shadowRoot.querySelector('[data-graph-dialog]');
    if (dialog?.open) dialog.close();
    this.activeGraph = null;
  }

  formatValue(value) {
    if (value === '–' || value === 'Nicht verfügbar') return value;
    const number = Number(String(value).trim().replace(',', '.'));
    if (!Number.isFinite(number)) return String(value);
    const decimals = Number.isInteger(this.config.decimals) && this.config.decimals >= 0 && this.config.decimals <= 3
      ? this.config.decimals : 1;
    return new Intl.NumberFormat('de-DE', {minimumFractionDigits:decimals, maximumFractionDigits:decimals}).format(number);
  }

  visibleBatteries() {
    return discoverBatteries(this.devices).filter(entry => !this.isHidden(entry.device, ''));
  }

  renderBatteryState(entry) {
    const raw = entry.level === 'good' ? 'ok' : entry.level === 'medium' ? '40 %'
      : entry.level === 'low' ? 'low' : '';
    const icon = automaticWidgetIcon({type:'smart-card',variant:'battery',reading:'battery'}, raw);
    return html`<div class="battery-state" title=${entry.reading} aria-label="${entry.text}; Reading ${entry.reading}">
      <span class="battery-icon ${entry.level}" aria-hidden="true" style=${`--icon:url("${icon}")`}></span>
      <strong class="battery-value">${entry.text}</strong></div>`;
  }

  renderBattery(entry) {
    return html`<div class="entry battery-card"><h4 class="battery-name" title=${entry.label}>${entry.label}</h4>
      ${this.renderBatteryState(entry)}</div>`;
  }

  renderTable(entries, battery) {
    const showReadingNames = !battery && this.config.showReadingNames === true;
    const controls = !battery && ['switches','lights'].includes(this.config.topic)
      && this.config.showSwitches !== false && this.services?.actionsAllowed === true;
    return html`${!battery && this.config.topic === 'solar' ? html`<p class="table-note">
        Aktuelle Leistung erscheint nur, wenn das jeweilige Device ein PV-Leistungsreading liefert. Ertragswerte sind Zählerstände.</p>` : ''}
      <table><thead><tr><th>Gerät</th><th class=${showReadingNames ? '' : 'sr-only'}>Reading</th>
        <th class="measurement-heading" aria-hidden="true"><span class="sr-only">Messwert</span></th>${controls ? html`<th>Steuerung</th>` : ''}</tr></thead>
        <tbody>${battery ? entries.map(entry => html`<tr><td><span class="truncated-name" title=${entry.label}>${entry.label}</span></td><td><code>${entry.reading}</code></td>
          <td class="measurement">${this.renderBatteryState(entry)}</td></tr>`)
          : entries.flatMap(entry => {
            const values = entry.values.map(value => ({...value}));
            if (this.config.topic === 'solar') {
              const areaReadings = values.filter(value => ['EnergyDach','EnergyGarage','EnergyGartenhaus'].includes(value.reading));
              const areas = {EnergyDach:'Dach',EnergyGarage:'Garage',EnergyGartenhaus:'Gartenhaus'};
              if (areaReadings.length) {
                for (const value of areaReadings) values.push({reading:'',label:`PV-Leistung ${areas[value.reading]}`,
                  value:'Nicht verfügbar',unit:'',kind:'missing'});
              } else if (!values.some(value => value.kind === 'power')) {
                values.push({reading:'',label:'Aktuelle PV-Leistung',value:'Nicht verfügbar',unit:'',kind:'missing'});
              }
            }
            return values.map(value => html`<tr><td>${entry.label}${this.config.showRoom !== false && entry.room
              ? html`<small class="room">${entry.room}</small>` : ''}</td>
              <td class=${showReadingNames ? '' : 'sr-only'} title=${value.reading || 'Für dieses Device nicht geliefert'}>${value.label}
                ${value.reading ? html`<small class="reading-id">${value.reading}</small>` : ''}</td>
              <td class="measurement">${entry.control && value.reading === entry.control.reading
                ? this.renderSwitchState(entry) : `${this.formatValue(value.value)}${value.unit ? ` ${value.unit}` : ''}`}</td>
              ${controls ? html`<td>${this.renderControl(entry)}</td>` : ''}</tr>`);
          })}</tbody></table>`;
  }

  renderLayoutToggle(label, icon) {
    return html`<button class="layout-toggle" type="button" data-layout-toggle aria-label=${label}
      title=${label} @click=${() => { this.viewLayout = (this.viewLayout || this.config.layout || 'tiles') === 'tiles' ? 'table' : 'tiles'; }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${icon}/></svg></button>`;
  }

  renderGroup(group) {
    const switchGroup = ['switches','lights'].includes(this.config.topic);
    return html`<div class="entry"><h4 title=${group.label}>${group.label}</h4>${this.config.showRoom !== false && group.room ? html`<div class="room">${group.room}</div>` : ''}
      ${switchGroup && group.control ? this.renderSwitchState(group) : html`<div class="values">${group.values.map(value => html`<div class=${this.config.showReadingNames === true ? 'with-label' : ''}>
        ${this.config.showReadingNames === true ? html`<span title=${value.label}>${value.label}</span>` : ''}
        <strong>${this.formatValue(value.value)}${value.value === '–' || !value.unit ? '' : ` ${value.unit}`}</strong></div>`)}</div>`}
      ${this.config.showGraphs === true && ['temperature','solar'].includes(this.config.topic) && this.hasGraphData(group) ? html`<button class="graph-toggle" type="button" aria-label="Verlauf für ${group.label} öffnen"
        title="Verlauf öffnen" @click=${() => this.openGraph(group)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5m0 14h16M7 15l4-4 3 2 6-7"/></svg></button>` : ''}
      ${this.renderControl(group)}</div>`;
  }

  render() {
    const battery = this.config.type === 'battery-overview';
    const legacyGroup = !battery && this.config.topic === 'fhem-group';
    const entries = battery ? this.visibleBatteries() : legacyGroup ? [] : this.visibleGroups(
      discoverReadingGroups(this.devices, this.config.topic || 'temperature', this.config.groupName));
    const title = this.config.title || (battery ? 'Batterien'
      : this.config.topic === 'fhem-group' ? this.config.groupName || 'Gerätegruppe' : 'Reading Group');
    const layout = this.viewLayout || this.config.layout || 'tiles';
    const nextLayout = layout === 'tiles' ? 'table' : 'tiles';
    const layoutLabel = nextLayout === 'table' ? 'Listenansicht anzeigen' : 'Kachelansicht anzeigen';
    const layoutIcon = nextLayout === 'table'
      ? 'M4 5h16M4 12h16M4 19h16M8 3v4M16 10v4M10 17v4'
      : 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z';
    const layoutToggle = this.renderLayoutToggle(layoutLabel, layoutIcon);
    return html`<article class="tile" ?data-stale=${Boolean(this.error && this.devices.length)}><header><h3 data-title ?hidden=${this.config.showTitle === false}>${title}</h3>
      ${battery ? layoutToggle : ''}</header>
      <div data-common-subtitle ?hidden=${!this.config.subtitle}>${this.config.subtitle || ''}</div>
      <button type="button" data-open-config aria-label="Widget konfigurieren" @click=${() => this.openConfig()}>⚙</button>
      ${this.actionError ? html`<p class="status" role="alert">${this.actionError}</p>` : ''}
      ${!battery ? html`<div class="live-layout">${layoutToggle}</div>` : ''}
      ${this.error ? html`<p class="status" role="status">${this.error}</p>` : ''}
      ${legacyGroup ? html`<p class="status" role="status">FHEM-Gruppen werden nicht mehr automatisch zusammengefasst. Bitte in der Konfiguration ein Thema wählen.</p>` : ''}
      ${this.loading ? html`<p class="status" role="status">Gerätedaten werden geladen …</p>`
        : !entries.length ? (this.error || legacyGroup ? '' : html`<p class="status">Keine passenden Geräte gefunden.</p>`)
        : layout === 'table' ? this.renderTable(entries, battery)
          : html`<div class="entries">${entries.map(entry => battery ? this.renderBattery(entry) : this.renderGroup(entry))}</div>`}
    </article>
    <dialog class="graph-dialog" data-graph-dialog aria-label="Verlauf für ${this.activeGraph?.label || ''}"
      @cancel=${event => { event.preventDefault(); this.closeGraph(); }} @close=${() => { this.activeGraph = null; }}>
      ${this.activeGraph ? html`<cms-graph view-only .config=${this.graphConfig(this.activeGraph)}
        .services=${this.services}></cms-graph>` : ''}
    </dialog>
    <dialog data-dialog aria-label="Widget konfigurieren" @cancel=${() => { if (this.isNew) this.dispatchEvent(new CustomEvent('cms-widget-cancel', {bubbles:true,composed:true})); }}>
      <form @submit=${event => this.save(event)}><h2>${battery ? 'Batterien' : 'Reading Group'} konfigurieren</h2>
        <label>Titel<input name="title" maxlength="64" .value=${this.draft.title || ''}
          @input=${event => { this.draft = {...this.draft,title:event.target.value}; }}></label>
        <label class="check cms-title-visibility"><input type="checkbox" name="showTitle" .checked=${this.draft.showTitle !== false}
          @change=${event => { this.draft = {...this.draft,showTitle:event.target.checked}; }}>Titel anzeigen</label>
        ${battery ? '' : html`<label>Gruppe<select name="topic" .value=${['temperature','solar','switches','lights'].includes(this.draft.topic)
          ? this.draft.topic : ''}
          @change=${event => { this.draft = {...this.draft,topic:event.target.value}; }}>
          <option value="">Thema neu wählen …</option><option value="temperature">Raumklima</option>
          <option value="solar">Solar und Energie</option><option value="switches">Schalter und Steckdosen</option>
          <option value="lights">Lampen</option></select></label>`}
        ${this.draft.topic === 'fhem-group' ? html`<p class="status" role="status">Die gespeicherte FHEM-Gruppe wurde entfernt. Bitte ein neues Thema wählen.</p>` : ''}
        <div class="config-grid"><label>Standardansicht<select name="layout" .value=${this.draft.layout || 'tiles'}
          @change=${event => { this.draft = {...this.draft,layout:event.target.value}; }}>
          <option value="tiles">Kacheln</option><option value="table">Liste</option></select></label>
        ${!battery ? html`<label>Nachkommastellen<select name="decimals"
          @change=${event => { this.draft = {...this.draft,decimals:Number(event.target.value)}; }}>
          ${[0,1,2,3].map(value => html`<option value=${value} ?selected=${value === (this.draft.decimals ?? 1)}>${value}</option>`)}</select></label>` : ''}</div>
        ${!battery ? html`<div class="inline-options"><label class="check"><input type="checkbox" name="showRoom" .checked=${this.draft.showRoom !== false}
          @change=${event => { this.draft = {...this.draft,showRoom:event.target.checked}; }}>Raum anzeigen</label>
          ${['temperature','solar'].includes(this.draft.topic) ? html`<label class="check"><input type="checkbox" name="showReadingNames" .checked=${this.draft.showReadingNames === true}
            @change=${event => { this.draft = {...this.draft,showReadingNames:event.target.checked}; }}>Reading-Namen anzeigen</label>` : ''}</div>` : ''}
        ${['switches','lights'].includes(this.draft.topic) ? html`<label class="check"><input type="checkbox" name="showSwitches"
          .checked=${this.draft.showSwitches !== false}
          @change=${event => { this.draft = {...this.draft,showSwitches:event.target.checked}; }}>
          Schaltknopf anzeigen</label>` : ''}
        <fieldset class="hidden-items"><legend>${battery ? 'Batterien anzeigen' : 'Geräte und Readings anzeigen'}</legend><div class="source-list">
          ${battery ? discoverBatteries(this.devices).map(entry => html`<section class="source-device battery-source">
            <label class="battery-source-row" title=${`${entry.device} (${entry.label})`}><input type="checkbox" data-hide-device=${entry.device}
              .checked=${!(this.draft.hiddenItems || []).some(item => item.device === entry.device && item.reading === '')}
              @change=${event => this.toggleHidden(entry.device, '', !event.target.checked)}>
              <span class="battery-source-device">${entry.device}</span><span class="battery-source-alias">(${entry.label})</span></label>
          </section>`)
            : ['temperature','solar','switches','lights'].includes(this.draft.topic)
              ? discoverReadingGroups(this.devices, this.draft.topic).map(entry => html`<section class="source-device">
                <h4 title=${entry.label}>${entry.label}</h4><code class="source-id">Device: ${entry.device}${this.draft.showRoom && entry.room ? ` · ${entry.room}` : ''}</code>
                <label class="source-reading"><input type="checkbox" data-hide-device=${entry.device}
                  .checked=${!(this.draft.hiddenItems || []).some(item => item.device === entry.device && item.reading === '')}
                  @change=${event => this.toggleHidden(entry.device, '', !event.target.checked)}><span>Gerät anzeigen</span></label>
                ${entry.values.map(value => html`<label class="source-reading"><input type="checkbox" data-hide-reading=${value.reading}
                  .checked=${!(this.draft.hiddenItems || []).some(item => item.device === entry.device && item.reading === value.reading)}
                  @change=${event => this.toggleHidden(entry.device, value.reading, !event.target.checked)}>
                  <span><code>${value.reading}</code> · ${value.label} · ${this.formatValue(value.value)}${value.unit ? ` ${value.unit}` : ''}</span></label>`)}
              </section>`)
              : html`<p class="status">Wähle ein neues Thema, um Geräte und Readings anzuzeigen.</p>`}
        </div></fieldset>
        ${!battery && ['temperature','solar'].includes(this.draft.topic) ? html`<label class="check"><input type="checkbox" name="showGraphs" .checked=${this.draft.showGraphs !== false}
          @change=${event => { this.draft = {...this.draft,showGraphs:event.target.checked}; }}>
          Verlauf-Icon anzeigen</label><small class="status">Öffnet den vollständigen Graphen.</small>` : ''}
        <p role="alert">${this.dialogError || ''}</p><div class="actions">
          ${this.isNew ? '' : html`<button type="button" @click=${() => this.deleteWidget()}>Löschen</button>`}
          <button type="button" @click=${() => this.closeConfig()}>Abbrechen</button><button type="submit">Speichern</button>
        </div></form></dialog>`;
  }
}

class FHEMCMSBatteryOverview extends FHEMCMSReadingGroups {}
class FHEMCMSReadingGroup extends FHEMCMSReadingGroups {}
if (!customElements.get('cms-battery-overview')) customElements.define('cms-battery-overview', FHEMCMSBatteryOverview);
if (!customElements.get('cms-reading-group')) customElements.define('cms-reading-group', FHEMCMSReadingGroup);