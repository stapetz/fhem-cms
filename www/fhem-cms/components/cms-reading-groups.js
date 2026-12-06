import { LitElement, css, html, unsafeCSS } from '../js/fcui-runtime.js';
import { widgetDesignCss } from '../js/widget-design.js';
import { automaticWidgetIcon } from '../js/automatic-widget-icon.js';
import { discoverBatteries } from '../js/reading-groups.js';
import { showCmsModal } from '../js/modal-dialog.js';

class FHEMCMSBatteryOverview extends LitElement {
  static properties = {
    config:{attribute:false}, services:{attribute:false}, devices:{state:true},
    error:{state:true}, loading:{state:true}, draft:{state:true},
  };

  static styles = css`
    ${unsafeCSS(widgetDesignCss)}
    :host { display:block; min-width:0; min-height:0; }
    * { box-sizing:border-box; }
    :host([view-only]) [data-open-config] { display:none; }
    .tile { overflow:auto; }
    .entries { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr)); gap:8px; }
    .entry { min-width:0; padding:12px; border:1px solid var(--cms-border,#43564a); border-radius:8px; }
    .entry h4 { margin:0 0 6px; overflow-wrap:anywhere; }
    .room { color:var(--cms-muted,#a5c9b2); font-size:.8em; overflow-wrap:anywhere; }
    .battery { display:flex; align-items:center; gap:12px; }
    .battery-icon { width:48px; height:48px; flex:none; background:currentColor;
      mask:var(--icon) center / contain no-repeat; -webkit-mask:var(--icon) center / contain no-repeat; }
    .good { color:var(--cms-success,#30d158); } .medium { color:var(--cms-warning,#ffd60a); }
    .low { color:var(--cms-danger,#ff453a); } .unknown { color:var(--cms-muted,#a5c9b2); }
    strong { font-variant-numeric:tabular-nums; }
    button,input,select { font:inherit; color:inherit; background:var(--cms-surface-raised,#2a3b32);
      border:1px solid var(--cms-border,#43564a); border-radius:8px; padding:8px; min-height:48px; }
    button { cursor:pointer; } button:focus-visible,select:focus-visible,input:focus-visible { outline:2px solid var(--cms-accent); }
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
    this.loading = true;
    this.draft = {};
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
    return widget;
  }

  async openConfig({isNew = false} = {}) {
    this.isNew = isNew;
    this.draft = {title:this.config.title || '', showTitle:this.config.showTitle !== false};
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

  renderBattery(entry) {
    const raw = entry.level === 'good' ? 'ok' : entry.level === 'medium' ? '40 %'
      : entry.level === 'low' ? 'low' : '';
    const icon = automaticWidgetIcon({type:'smart-card',variant:'battery',reading:'battery'}, raw);
    return html`<div class="entry battery"><span class="battery-icon ${entry.level}" aria-hidden="true"
      style=${`--icon:url("${icon}")`}></span><div><h4>${entry.label}</h4>
      ${entry.room ? html`<div class="room">${entry.room}</div>` : ''}<strong>${entry.text}</strong></div></div>`;
  }

  render() {
    const entries = discoverBatteries(this.devices);
    const title = this.config.title || 'Batterien';
    return html`<article class="tile" ?data-stale=${Boolean(this.error && this.devices.length)}><header><h3 data-title ?hidden=${this.config.showTitle === false}>${title}</h3></header>
      <div data-common-subtitle ?hidden=${!this.config.subtitle}>${this.config.subtitle || ''}</div>
      <button type="button" data-open-config aria-label="Widget konfigurieren" @click=${() => this.openConfig()}>⚙</button>
      ${this.error ? html`<p class="status" role="status">${this.error}</p>` : ''}
      ${this.loading ? html`<p class="status" role="status">Gerätedaten werden geladen …</p>`
        : !entries.length ? (this.error ? '' : html`<p class="status">Keine passenden Geräte gefunden.</p>`)
        : html`<div class="entries">${entries.map(entry => this.renderBattery(entry))}</div>`}
    </article>
    <dialog data-dialog aria-label="Widget konfigurieren" @cancel=${() => { if (this.isNew) this.dispatchEvent(new CustomEvent('cms-widget-cancel', {bubbles:true,composed:true})); }}>
      <form @submit=${event => this.save(event)}><h2>Batterien konfigurieren</h2>
        <label>Titel<input name="title" maxlength="64" .value=${this.draft.title || ''}
          @input=${event => { this.draft = {...this.draft,title:event.target.value}; }}></label>
        <label class="check cms-title-visibility"><input type="checkbox" name="showTitle" .checked=${this.draft.showTitle !== false}
          @change=${event => { this.draft = {...this.draft,showTitle:event.target.checked}; }}>Titel anzeigen</label>
        <p role="alert">${this.dialogError || ''}</p><div class="actions">
          ${this.isNew ? '' : html`<button type="button" @click=${() => this.deleteWidget()}>Löschen</button>`}
          <button type="button" @click=${() => this.closeConfig()}>Abbrechen</button><button type="submit">Speichern</button>
        </div></form></dialog>`;
  }
}

if (!customElements.get('cms-battery-overview')) customElements.define('cms-battery-overview', FHEMCMSBatteryOverview);
