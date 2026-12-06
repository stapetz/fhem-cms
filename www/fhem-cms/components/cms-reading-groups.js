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
    .reading-id { display:block; color:var(--cms-muted,#a5c9b2); font: .72em ui-monospace,monospace; }
    button,input,select { font:inherit; color:inherit; background:var(--cms-surface-raised,#2a3b32);
      border:1px solid var(--cms-border,#43564a); border-radius:8px; padding:8px; min-height:48px; }
    button { cursor:pointer; } button:focus-visible,select:focus-visible,input:focus-visible { outline:2px solid var(--cms-accent); }
    .history { height:120px; min-width:0; }
    cms-graph { display:block; width:100%; height:100%; margin-top:4px; }
    .graph-toggle { display:grid; place-items:center; width:48px; height:48px; min-height:48px; padding:0; }
    .graph-toggle svg { width:18px; height:18px; fill:none; stroke:currentColor; stroke-width:1.8;
      stroke-linecap:round; stroke-linejoin:round; }
    .live-layout { display:flex; justify-content:flex-end; margin:4px 0; }
    .layout-switch { display:inline-flex; gap:2px; padding:2px; border:1px solid var(--cms-border,#43564a); border-radius:10px; }
    .layout-switch button { min-width:76px; }
    .layout-switch button[aria-pressed="true"] { background:var(--cms-accent,#8fd0a8); color:var(--cms-bg,#17211d); }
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
    .source-list { display:grid; gap:8px; max-height:20rem; overflow:auto; padding:4px; }
    .source-device { display:grid; gap:4px; padding:8px; border:1px solid var(--cms-border,#43564a); border-radius:8px; }
    .source-device h4 { margin:0; overflow-wrap:anywhere; }
    .source-id { color:var(--cms-muted,#a5c9b2); font: .78em ui-monospace,monospace; overflow-wrap:anywhere; }
    .source-reading { display:grid; grid-template-columns:24px minmax(0,1fr); align-items:center; gap:6px; }
    .source-reading input { width:20px; min-height:20px; height:20px; }
    .source-reading span { min-width:0; overflow-wrap:anywhere; }
    .hidden-items { display:grid; gap:4px; max-height:none; overflow:visible; padding:8px;
      border:1px solid var(--cms-border,#43564a); border-radius:8px; }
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
      if (this.openDevices.size && this.config.type === 'reading-group'
        && ['temperature','solar'].includes(this.config.topic || 'temperature')) {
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
      if (!['temperature','solar','switches','lights'].includes(this.draft.topic)
        || !['table','tiles'].includes(this.draft.layout)) {
        throw new Error('Ungültige Gruppenauswahl');
      }
      if (typeof this.draft.showSwitches !== 'boolean') throw new Error('Ungültige Schalterauswahl');
      Object.assign(widget, {topic:this.draft.topic, layout:this.draft.layout, showGraphs:this.draft.showGraphs === true,
        showSwitches:this.draft.showSwitches === true,
        hiddenItems:Array.isArray(this.draft.hiddenItems) ? this.draft.hiddenItems : []});
      delete widget.groupName;
      if (!['temperature','solar'].includes(widget.topic)) widget.showGraphs = false;
    }
    return widget;
  }

  async openConfig({isNew = false} = {}) {
    this.isNew = isNew;
    this.draft = {title:this.config.title || '', showTitle:this.config.showTitle !== false,
      topic:this.config.topic || 'temperature', layout:this.config.layout || 'tiles', showGraphs:this.config.showGraphs === true,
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
    const switchGroup = ['switches','lights'].includes(this.config.topic);
    return html`<div class="entry"><h4>${group.label}</h4>${group.room ? html`<div class="room">${group.room}</div>` : ''}
      ${switchGroup && group.control ? this.renderSwitchState(group) : html`<div class="values">${group.values.map(value => html`<div><span>${value.label}</span>
        <strong>${value.value}${value.value === '–' || !value.unit ? '' : ` ${value.unit}`}</strong></div>`)}</div>`}
      ${this.config.showGraphs === true && ['temperature','solar'].includes(this.config.topic) ? html`<button class="graph-toggle" type="button" aria-label=${expanded ? 'Verlauf schließen' : 'Verlauf anzeigen'}
        title=${expanded ? 'Verlauf schließen' : 'Verlauf anzeigen'} aria-expanded=${String(expanded)}
        @click=${() => this.toggleGraph(group.device)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5m0 14h16M7 15l4-4 3 2 6-7"/></svg></button>
        ${expanded ? html`<div class="history"><cms-graph compact view-only .config=${this.graphConfig(group)} .services=${this.services}></cms-graph></div>` : ''}` : ''}
      ${this.renderControl(group)}</div>`;
  }

  render() {
    const battery = this.config.type === 'battery-overview';
    const legacyGroup = !battery && this.config.topic === 'fhem-group';
    const entries = battery ? discoverBatteries(this.devices) : legacyGroup ? [] : this.visibleGroups(
      discoverReadingGroups(this.devices, this.config.topic || 'temperature', this.config.groupName));
    const title = this.config.title || (battery ? 'Batterien'
      : this.config.topic === 'fhem-group' ? this.config.groupName || 'Gerätegruppe' : 'Reading Group');
    const layout = this.viewLayout || this.config.layout || 'tiles';
    return html`<article class="tile" ?data-stale=${Boolean(this.error && this.devices.length)}><header><h3 data-title ?hidden=${this.config.showTitle === false}>${title}</h3></header>
      <div data-common-subtitle ?hidden=${!this.config.subtitle}>${this.config.subtitle || ''}</div>
      <button type="button" data-open-config aria-label="Widget konfigurieren" @click=${() => this.openConfig()}>⚙</button>
      ${this.actionError ? html`<p class="status" role="alert">${this.actionError}</p>` : ''}
      ${!battery ? html`<div class="live-layout" role="group" aria-label="Ansicht der Reading Group">
        <button type="button" data-layout="tiles" aria-pressed=${String(layout === 'tiles')} @click=${() => { this.viewLayout = 'tiles'; }}>Kacheln</button>
        <button type="button" data-layout="table" aria-pressed=${String(layout === 'table')} @click=${() => { this.viewLayout = 'table'; }}>Liste</button>
      </div>` : ''}
      ${this.error ? html`<p class="status" role="status">${this.error}</p>` : ''}
      ${legacyGroup ? html`<p class="status" role="status">FHEM-Gruppen werden nicht mehr automatisch zusammengefasst. Bitte in der Konfiguration ein Thema wählen.</p>` : ''}
      ${this.loading ? html`<p class="status" role="status">Gerätedaten werden geladen …</p>`
        : !entries.length ? (this.error || legacyGroup ? '' : html`<p class="status">Keine passenden Geräte gefunden.</p>`)
        : !battery && layout === 'table' ? html`${this.config.topic === 'solar' ? html`<p class="table-note">Aktuelle Leistung erscheint nur, wenn das jeweilige Device ein PV-Leistungsreading liefert. Ertragswerte sind Zählerstände.</p>` : ''}
          <table><thead><tr><th>Gerät</th><th>Reading</th><th>Wert</th><th>Einheit</th>
            ${['switches','lights'].includes(this.config.topic) && this.config.showSwitches !== false
              && this.services?.actionsAllowed === true ? html`<th>Steuerung</th>` : ''}</tr></thead>
          <tbody>${entries.flatMap(entry => {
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
            return values.map(value => html`<tr><td>${entry.label}${entry.room ? ` · ${entry.room}` : ''}</td>
              <td title=${value.reading || 'Für dieses Device nicht geliefert'}>${value.label}
                ${value.reading ? html`<small class="reading-id">${value.reading}</small>` : ''}</td>
              <td class=${entry.control && value.reading === entry.control.reading ? 'switch-state-cell' : ''}>
                ${entry.control && value.reading === entry.control.reading ? this.renderSwitchState(entry) : value.value}</td>
              <td>${value.unit}</td>${['switches','lights'].includes(this.config.topic)
                && this.config.showSwitches !== false && this.services?.actionsAllowed === true
                ? html`<td>${this.renderControl(entry)}</td>` : ''}</tr>`);
          })}</tbody></table>`
          : html`<div class="entries">${entries.map(entry => battery ? this.renderBattery(entry) : this.renderGroup(entry))}</div>`}
    </article>
    <dialog data-dialog aria-label="Widget konfigurieren" @cancel=${() => { if (this.isNew) this.dispatchEvent(new CustomEvent('cms-widget-cancel', {bubbles:true,composed:true})); }}>
      <form @submit=${event => this.save(event)}><h2>${battery ? 'Batterien' : 'Reading Group'} konfigurieren</h2>
        <label>Titel<input name="title" maxlength="64" .value=${this.draft.title || ''}
          @input=${event => { this.draft = {...this.draft,title:event.target.value}; }}></label>
        <label class="check cms-title-visibility"><input type="checkbox" name="showTitle" .checked=${this.draft.showTitle !== false}
          @change=${event => { this.draft = {...this.draft,showTitle:event.target.checked}; }}>Titel anzeigen</label>
        ${battery ? '' : html`<label>Gruppe<select name="topic" .value=${['temperature','solar','switches','lights'].includes(this.draft.topic)
          ? this.draft.topic : ''}
          @change=${event => { this.draft = {...this.draft,topic:event.target.value,
            showSwitches:true}; }}>
          <option value="">Thema neu wählen …</option><option value="temperature">Raumklima</option>
          <option value="solar">Solar und Energie</option><option value="switches">Schalter und Steckdosen</option>
          <option value="lights">Lampen</option></select></label>
        ${this.draft.topic === 'fhem-group' ? html`<p class="status" role="status">Die gespeicherte FHEM-Gruppe wurde entfernt. Bitte ein neues Thema wählen.</p>` : ''}
        <label>Standardansicht<select name="layout" .value=${this.draft.layout || 'tiles'}
          @change=${event => { this.draft = {...this.draft,layout:event.target.value}; }}>
          <option value="tiles">Kacheln</option><option value="table">Liste</option></select></label>
        ${['switches','lights'].includes(this.draft.topic) ? html`<label class="check"><input type="checkbox" name="showSwitches"
          .checked=${this.draft.showSwitches !== false}
          @change=${event => { this.draft = {...this.draft,showSwitches:event.target.checked}; }}>
          Schaltknopf anzeigen</label>` : ''}
        <fieldset class="hidden-items"><legend>Geräte und Readings</legend>
          ${['temperature','solar','switches','lights'].includes(this.draft.topic)
            ? discoverReadingGroups(this.devices, this.draft.topic).map(entry => html`<section class="source-device">
              <h4>${entry.label}${entry.room ? ` · ${entry.room}` : ''}</h4><code class="source-id">Device: ${entry.device}</code>
              <label class="source-reading"><input type="checkbox" data-hide-device=${entry.device}
                .checked=${(this.draft.hiddenItems || []).some(item => item.device === entry.device && item.reading === '')}
                @change=${event => this.toggleHidden(entry.device, '', event.target.checked)}><span>Gerät ausblenden</span></label>
              ${entry.values.map(value => html`<label class="source-reading"><input type="checkbox" data-hide-reading=${value.reading}
                .checked=${(this.draft.hiddenItems || []).some(item => item.device === entry.device && item.reading === value.reading)}
                @change=${event => this.toggleHidden(entry.device, value.reading, event.target.checked)}>
                <span><code>${value.reading}</code> · ${value.label} · ${value.value}${value.unit ? ` ${value.unit}` : ''}</span></label>`)}
            </section>`)
            : html`<p class="status">Wähle ein neues Thema, um Geräte und Readings anzuzeigen.</p>`}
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