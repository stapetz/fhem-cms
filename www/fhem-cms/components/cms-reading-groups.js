import { LitElement, css, html, unsafeCSS } from '../js/fcui-runtime.js';
import { widgetDesignCss } from '../js/widget-design.js';
import { automaticWidgetIcon } from '../js/automatic-widget-icon.js';
import { discoverBatteries, discoverReadingGroups } from '../js/reading-groups.js';
import { showCmsModal } from '../js/modal-dialog.js';
import '../components/cms-graph.js';

class FHEMCMSReadingGroups extends LitElement {
  static properties = {
    config:{attribute:false}, services:{attribute:false}, devices:{state:true},
    error:{state:true}, actionError:{state:true}, loading:{state:true}, draft:{state:true}, openDevices:{state:true},
    pendingDevices:{state:true}, viewLayout:{state:true},
  };

  static styles = css`
    ${unsafeCSS(widgetDesignCss)}
    :host { display:block; min-width:0; min-height:0; }
    * { box-sizing:border-box; }
    :host([view-only]) [data-open-config] { display:none; }
    .tile { overflow:auto; }
    .entries { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr)); gap:6px; }
    .entry { min-width:0; padding:7px; border:1px solid var(--cms-border,#43564a); border-radius:8px; }
    .entry h4 { margin:0 0 3px; font-size:.9em; overflow-wrap:anywhere; }
    .room { color:var(--cms-muted,#a5c9b2); font-size:.72em; overflow-wrap:anywhere; }
    .battery { display:flex; align-items:center; gap:7px; }
    .battery-icon { width:24px; height:24px; flex:none; background:currentColor;
      mask:var(--icon) center / contain no-repeat; -webkit-mask:var(--icon) center / contain no-repeat; }
    .good { color:var(--cms-success,#30d158); } .medium { color:var(--cms-warning,#ffd60a); }
    .low { color:var(--cms-danger,#ff453a); } .unknown { color:var(--cms-muted,#a5c9b2); }
    .values { display:grid; gap:2px; } .values div { display:flex; justify-content:space-between; gap:8px; }
    strong { font-variant-numeric:tabular-nums; } table { width:100%; border-collapse:collapse; }
    th,td { text-align:left; padding:8px; border-bottom:1px solid var(--cms-border,#43564a); overflow-wrap:anywhere; }
    td:last-child { font-variant-numeric:tabular-nums; }
    button,input,select { font:inherit; color:inherit; background:var(--cms-surface-raised,#2a3b32);
      border:1px solid var(--cms-border,#43564a); border-radius:8px; padding:8px; min-height:48px; }
    button { cursor:pointer; } button:focus-visible,select:focus-visible,input:focus-visible { outline:2px solid var(--cms-accent); }
    .history { height:120px; min-width:0; }
    cms-graph { display:block; width:100%; height:100%; margin-top:4px; }
    .graph-toggle { display:grid; place-items:center; width:48px; height:48px; min-height:48px; padding:0; }
    .graph-toggle svg { width:18px; height:18px; fill:none; stroke:currentColor; stroke-width:1.8;
      stroke-linecap:round; stroke-linejoin:round; }
    .live-layout { display:flex; justify-content:flex-end; margin:4px 0; }
    .live-layout select { max-width:100%; min-height:48px; }
    .hidden-items { display:grid; gap:4px; max-height:16rem; overflow:auto; padding:8px;
      border:1px solid var(--cms-border,#43564a); border-radius:8px; }
    .hidden-items details { display:grid; gap:4px; }
    .hidden-items .nested { margin-left:20px; }
    .status { margin:0; color:var(--cms-muted,#a5c9b2); }
    [data-common-subtitle] { color:var(--cms-muted,#a5c9b2); font-size:.75rem; overflow-wrap:anywhere; }
    dialog { width:min(94vw,36rem); max-height:90vh; overflow:auto; padding:20px;
      border:1px solid var(--cms-border,#43564a); border-radius:16px; color:var(--cms-text,inherit);
      background:var(--cms-surface,#202e27); }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .6)); }
    form { display:grid; gap:12px; } label { display:grid; gap:4px; }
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
    this.openDevices = new Set();
    this.pendingDevices = new Set();
    this.viewLayout = '';
    this.generation = 0;
  }

  connectedCallback() {
    super.connectedCallback();
    void this.refresh();
  }

  disconnectedCallback() {
    this.generation++;
    clearTimeout(this.timer);
    super.disconnectedCallback();
  }

  willUpdate(changed) {
    const previous = changed.get('config');
    if (previous) {
      if (['topic','groupName','layout','showGraphs'].some(key => previous[key] !== this.config[key])) {
        this.openDevices = new Set();
      }
      if (previous.topic !== this.config.topic || previous.groupName !== this.config.groupName
        || previous.layout !== this.config.layout) this.viewLayout = '';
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
      if (this.openDevices.size && this.config.type === 'reading-group') {
        const available = new Set(discoverReadingGroups(devices, this.config.topic || 'temperature',
          this.config.groupName).map(group => group.device));
        this.openDevices = new Set([...this.openDevices].filter(device => available.has(device)));
      }
      this.error = '';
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

  collectWidget() {
    const title = String(this.draft.title || '').trim();
    if (title.length > 64 || /[\x00-\x1f\x7f]/.test(title)) throw new Error('Ungültiger Titel');
    const widget = {...this.config, title, showTitle:this.draft.showTitle !== false};
    if (widget.type === 'reading-group') {
      if (!['temperature','solar','switches','lights','fhem-group'].includes(this.draft.topic)
        || !['table','tiles'].includes(this.draft.layout)) {
        throw new Error('Ungültige Gruppenauswahl');
      }
      Object.assign(widget, {topic:this.draft.topic, layout:this.draft.layout, showGraphs:this.draft.showGraphs === true,
        hiddenItems:Array.isArray(this.draft.hiddenItems) ? this.draft.hiddenItems : []});
      if (this.draft.topic === 'fhem-group') {
        if (!this.availableGroups().includes(this.draft.groupName)) throw new Error('Bitte eine verfügbare FHEM-Gruppe wählen.');
        widget.groupName = this.draft.groupName;
      } else {
        delete widget.groupName;
      }
      if (!['temperature','solar'].includes(widget.topic)) widget.showGraphs = false;
    }
    return widget;
  }

  async openConfig({isNew = false} = {}) {
    this.isNew = isNew;
    this.draft = {title:this.config.title || '', showTitle:this.config.showTitle !== false,
      topic:this.config.topic || 'temperature', layout:this.config.layout || 'tiles', showGraphs:this.config.showGraphs === true,
      groupName:this.config.groupName || this.availableGroups()[0] || '',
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

  toggleGraph(device) {
    const open = new Set(this.openDevices);
    if (open.has(device)) open.delete(device); else open.add(device);
    this.openDevices = open;
  }

  toggleHidden(device, reading, hidden) {
    const items = (this.draft.hiddenItems || []).filter(item => item.device !== device || item.reading !== reading);
    if (hidden) items.push({device, reading});
    this.draft = {...this.draft, hiddenItems:items};
  }

  availableGroups() {
    return [...new Set(this.devices.flatMap(device => Array.isArray(device?.groups) ? device.groups : []))]
      .filter(group => typeof group === 'string' && group.trim() && group.length <= 64
        && !/[\x00-\x1f\x7f]/.test(group)).sort((left, right) => left.localeCompare(right, 'de'));
  }

  async toggleDevice(group) {
    if (!group.control || this.error || this.pendingDevices.has(group.device)
      || this.services?.actionsAllowed !== true || typeof this.services?.setCommand !== 'function') return;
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
    if (!group.control || !this.hasAttribute('view-only') || this.services?.actionsAllowed !== true) return '';
    const pending = this.pendingDevices.has(group.device);
    const action = group.control.state === 'on' ? 'off' : 'on';
    const label = action === 'on' ? 'Einschalten' : 'Ausschalten';
    return html`<button type="button" class="switch-toggle" aria-label="${label}: ${group.label}"
      ?disabled=${pending || Boolean(this.error)} @click=${() => this.toggleDevice(group)}>${pending ? 'Wird geschaltet …' : label}</button>`;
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
      series:group.values.map((value, index) => ({device:group.device, reading:value.reading,
        label:value.label, ...(value.unit ? {unit:value.unit} : {}), source:'auto', color:index ? '#64d2ff' : '#ff9f0a',
        axis:index ? 'right' : 'left'}))};
  }

  renderBattery(entry) {
    const raw = entry.level === 'good' ? 'ok' : entry.level === 'medium' ? '40 %'
      : entry.level === 'low' ? 'low' : '';
    const icon = automaticWidgetIcon({type:'smart-card',variant:'battery',reading:'battery'}, raw);
    return html`<div class="entry battery"><span class="battery-icon ${entry.level}" aria-hidden="true"
      style=${`--icon:url("${icon}")`}></span><div><h4>${entry.label}</h4>
      ${entry.room ? html`<div class="room">${entry.room}</div>` : ''}<strong>${entry.text}</strong></div></div>`;
  }

  renderGroup(group) {
    const expanded = this.openDevices.has(group.device);
    return html`<div class="entry"><h4>${group.label}</h4>${group.room ? html`<div class="room">${group.room}</div>` : ''}
      <div class="values">${group.values.map(value => html`<div><span>${value.label}</span>
        <strong>${value.value}${value.value === '–' || !value.unit ? '' : ` ${value.unit}`}</strong></div>`)}</div>
      ${this.config.showGraphs === true && ['temperature','solar'].includes(this.config.topic) ? html`<button class="graph-toggle" type="button" aria-label=${expanded ? 'Verlauf schließen' : 'Verlauf anzeigen'}
        title=${expanded ? 'Verlauf schließen' : 'Verlauf anzeigen'} aria-expanded=${String(expanded)}
        @click=${() => this.toggleGraph(group.device)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5m0 14h16M7 15l4-4 3 2 6-7"/></svg></button>
        ${expanded ? html`<div class="history"><cms-graph compact view-only .config=${this.graphConfig(group)} .services=${this.services}></cms-graph></div>` : ''}` : ''}
      ${this.renderControl(group)}</div>`;
  }

  render() {
    const battery = this.config.type === 'battery-overview';
    const entries = battery ? discoverBatteries(this.devices) : this.visibleGroups(
      discoverReadingGroups(this.devices, this.config.topic || 'temperature', this.config.groupName));
    const title = this.config.title || (battery ? 'Batterien'
      : this.config.topic === 'fhem-group' ? this.config.groupName || 'Gerätegruppe' : 'Reading Group');
    const layout = this.viewLayout || this.config.layout || 'tiles';
    return html`<article class="tile" ?data-stale=${Boolean(this.error && this.devices.length)}><header><h3 data-title ?hidden=${this.config.showTitle === false}>${title}</h3></header>
      <div data-common-subtitle ?hidden=${!this.config.subtitle}>${this.config.subtitle || ''}</div>
      <button type="button" data-open-config aria-label="Widget konfigurieren" @click=${() => this.openConfig()}>⚙</button>
      ${this.actionError ? html`<p class="status" role="alert">${this.actionError}</p>` : ''}
      ${!battery && this.hasAttribute('view-only') && this.services?.actionsAllowed === true ? html`<label class="live-layout"><select aria-label="Ansicht der Reading Group"
        .value=${layout} @change=${event => { this.viewLayout = event.target.value; }}>
        <option value="tiles">Kacheln</option><option value="table">Tabelle</option></select></label>` : ''}
      ${this.error ? html`<p class="status" role="status">${this.error}</p>` : ''}
      ${this.loading ? html`<p class="status" role="status">Gerätedaten werden geladen …</p>`
        : !entries.length ? (this.error ? '' : html`<p class="status">Keine passenden Geräte gefunden.</p>`)
        : !battery && layout === 'table' ? html`<table><thead><tr><th>Gerät</th><th>Werte</th>${['switches','lights'].includes(this.config.topic)
          && this.services?.actionsAllowed === true ? html`<th>Steuerung</th>` : ''}</tr></thead>
          <tbody>${entries.map(entry => html`<tr><td>${entry.label}${entry.room ? ` · ${entry.room}` : ''}</td>
            <td>${entry.values.map(value => {
              const text = `${value.value}${value.value === '–' || !value.unit ? '' : ` ${value.unit}`}`;
              return this.config.topic === 'temperature' ? text : `${value.label}: ${text}`;
            }).join(' · ')}</td>${['switches','lights'].includes(this.config.topic)
              && this.services?.actionsAllowed === true ? html`<td>${this.renderControl(entry)}</td>` : ''}</tr>`)}</tbody></table>`
          : html`<div class="entries">${entries.map(entry => battery ? this.renderBattery(entry) : this.renderGroup(entry))}</div>`}
    </article>
    <dialog data-dialog aria-label="Widget konfigurieren" @cancel=${() => { if (this.isNew) this.dispatchEvent(new CustomEvent('cms-widget-cancel', {bubbles:true,composed:true})); }}>
      <form @submit=${event => this.save(event)}><h2>${battery ? 'Batterien' : 'Reading Group'} konfigurieren</h2>
        <label>Titel<input name="title" maxlength="64" .value=${this.draft.title || ''}
          @input=${event => { this.draft = {...this.draft,title:event.target.value}; }}></label>
        <label class="check cms-title-visibility"><input type="checkbox" name="showTitle" .checked=${this.draft.showTitle !== false}
          @change=${event => { this.draft = {...this.draft,showTitle:event.target.checked}; }}>Titel anzeigen</label>
        ${battery ? '' : html`<label>Gruppe<select name="topic" .value=${this.draft.topic || 'temperature'}
          @change=${event => { this.draft = {...this.draft,topic:event.target.value,
            ...(event.target.value === 'fhem-group' ? {groupName:this.draft.groupName || this.availableGroups()[0] || ''} : {})}; }}>
          <option value="temperature">Raumklima</option><option value="solar">Solar und Energie</option>
          <option value="switches">Schalter und Steckdosen</option><option value="lights">Lampen</option>
          <option value="fhem-group">FHEM-Gruppe</option></select></label>
        ${this.draft.topic === 'fhem-group' ? html`<label>FHEM-Gruppe<select name="groupName" .value=${this.draft.groupName || ''}
          @change=${event => { this.draft = {...this.draft,groupName:event.target.value}; }}>
          <option value="">Gruppe wählen …</option>${this.availableGroups().map(group => html`<option value=${group}
            ?selected=${group === this.draft.groupName}>${group}</option>`)}</select></label>` : ''}
        <label>Darstellung<select name="layout" .value=${this.draft.layout || 'tiles'}
          @change=${event => { this.draft = {...this.draft,layout:event.target.value}; }}>
          <option value="tiles">Einzelkacheln</option><option value="table">Tabelle</option></select></label>
        <fieldset class="hidden-items"><legend>Geräte und Werte</legend>
          ${discoverReadingGroups(this.devices, this.draft.topic || 'temperature', this.draft.groupName).map(entry => html`<details>
            <summary>${entry.label}${entry.room ? ` · ${entry.room}` : ''}</summary>
            <label class="check"><input type="checkbox" data-hide-device=${entry.device}
              .checked=${(this.draft.hiddenItems || []).some(item => item.device === entry.device && item.reading === '')}
              @change=${event => this.toggleHidden(entry.device, '', event.target.checked)}>${entry.label} ausblenden</label>
            ${entry.values.map(value => html`<label class="check nested"><input type="checkbox" data-hide-reading=${value.reading}
              .checked=${(this.draft.hiddenItems || []).some(item => item.device === entry.device && item.reading === value.reading)}
              @change=${event => this.toggleHidden(entry.device, value.reading, event.target.checked)}>${value.label} ausblenden</label>`)}</details>`)}
        </fieldset>
        <label class="check"><input type="checkbox" name="showGraphs" .checked=${this.draft.showGraphs === true}
          ?disabled=${this.draft.layout === 'table' || !['temperature','solar'].includes(this.draft.topic)}
          ?hidden=${!['temperature','solar'].includes(this.draft.topic)}
          @change=${event => { this.draft = {...this.draft,showGraphs:event.target.checked}; }}>
          Verlauf unter Kachel anzeigen</label>`}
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