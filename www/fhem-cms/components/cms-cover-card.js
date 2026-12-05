import { LitElement, css, html, unsafeCSS } from '../js/fcui-runtime.js';
import { widgetDesignCss } from '../js/widget-design.js';
import { coverActionCommands, coverOffline, coverPosition, coverPositionCommands, coverValueAllowed } from '../js/cover-widget.js';
import { ICON_NAME, isValidName } from '../js/fhem-client.js';
import { openPlaceholderPicker } from '../js/placeholder-picker.js';
import { openIconPicker } from '../js/icon-picker.js';
import { showCmsModal } from '../js/modal-dialog.js';
import { dialogGroupStyles } from '../js/dialog-groups.js';

const POSITION_DELAY_MS = 1500;

export class FHEMCMSCoverCard extends LitElement {
  static properties = {
    config: {attribute:false},
    data: {attribute:false},
    stale: {attribute:false},
    services: {attribute:false},
    viewOnly: {type:Boolean, attribute:'view-only'},
  };

  static styles = css`
    ${unsafeCSS(widgetDesignCss)}
    :host { display:block; min-width:0; min-height:0; color:var(--cms-text,inherit); }
    .tile { box-sizing:border-box; gap:8px; padding:12px; }
    .tile[data-stale] { opacity:.72; border-style:dashed; }
    header h3 { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .subtitle { color:var(--cms-muted,#a5c9b2); font-size:.8rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .position { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:.9rem; }
    output { font-variant-numeric:tabular-nums; font-weight:700; }
    input[type="range"] { box-sizing:border-box; width:100%; min-width:48px; min-height:48px; margin:0;
      padding:0; accent-color:var(--cms-accent,#8fd0a8); touch-action:pan-y; }
    .actions { display:grid; grid-template-columns:repeat(3,minmax(48px,1fr)); gap:8px; }
    button { box-sizing:border-box; min-width:48px; min-height:48px; font:inherit; color:inherit;
      border:1px solid var(--cms-border,#43564a); border-radius:.5rem;
      background:var(--cms-surface-raised,#2a3b32); cursor:pointer; }
    button:disabled, input:disabled { opacity:.55; cursor:default; }
    button:focus-visible, input:focus-visible { outline:2px solid var(--cms-accent,#8fd0a8); outline-offset:2px; }
    .cover-icon { width:32px; height:32px; flex:none; background-color:currentColor;
      -webkit-mask:var(--cover-icon) center / contain no-repeat; mask:var(--cover-icon) center / contain no-repeat; }
    .icon-fallback { font-size:1.6rem; line-height:1; }
    .status { margin:0; color:var(--cms-muted,#a5c9b2); font-size:.8rem; }
    .status:empty { display:none; }
    .status[data-error] { color:var(--cms-danger,#ffb4a8); }
    dialog { box-sizing:border-box; width:min(94vw,36rem); max-height:94vh; overflow:auto;
      border:1px solid var(--cms-border,#43564a); border-radius:1rem;
      background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); color:var(--cms-text,#edf4ef);
      padding:20px; font:inherit; }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .6)); }
    dialog h3 { margin:0; font-size:1.2rem; }
    form { display:grid; gap:12px; }
    ${unsafeCSS(dialogGroupStyles)}
    label { display:grid; gap:4px; min-width:0; font-size:.9rem; }
    input:not([type="checkbox"]), select { box-sizing:border-box; width:100%; min-width:0; min-height:48px;
      padding:8px 10px; font:inherit; border:1px solid var(--cms-border,#43564a); border-radius:.5rem;
      background:var(--cms-bg,#17211d); color:inherit; }
    .device-row { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; }
    .dialog-actions { display:flex; flex-wrap:wrap; gap:8px; justify-content:flex-end; }
    .danger { margin-right:auto; border-color:var(--cms-danger,#ffb4a8); }
    .error { min-height:1.2em; margin:0; color:var(--cms-danger,#ffb4a8); }
    @container (max-width: 220px) { .tile { padding:8px; gap:4px; } .actions { gap:4px; } }
  `;

  constructor() {
    super();
    this.config = {};
    this.data = null;
    this.stale = null;
    this.services = null;
    this.viewOnly = false;
    this.error = '';
    this.busy = false;
    this.stopBusy = false;
    this.actionRevision = 0;
    this.positionTimer = null;
    this.formDraft = {};
    this.devices = [];
    this.selectedDevice = null;
    this.formError = '';
    this.isNew = false;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.clearTimeout(this.positionTimer);
    this.sourcePicker?.abort();
    this.actionRevision++;
  }

  get device() {
    return Array.isArray(this.data) ? this.data.find(item => item?.name === this.config?.device) || null : null;
  }

  get snapshot() { return this.data; }

  get available() {
    const config = this.config || {};
    const device = this.device;
    const commands = [config.positionCommand, config.upCommand, config.stopCommand, config.downCommand];
    return this.isConnected && this.viewOnly && !this.inert && !this.stale && device && !coverOffline(device)
      && isValidName(config.device) && isValidName(config.reading)
      && commands.every(isValidName) && new Set(commands).size === commands.length
      && typeof this.services?.setCommand === 'function' && typeof this.services?.listAllDevices === 'function';
  }

  onPositionInput(event) {
    const value = Number(event.currentTarget.value);
    const position = coverPosition(this.device, this.config.reading, this.config.positionCommand);
    window.clearTimeout(this.positionTimer);
    if (!this.available || this.busy || this.stopBusy || !position || !coverValueAllowed(value, position.range)) return;
    this.positionTimer = window.setTimeout(() => this.sendAction('position', value), POSITION_DELAY_MS);
  }

  async sendAction(action, value) {
    if (!['up', 'stop', 'down', 'position'].includes(action) || !this.available
      || (action === 'stop' ? this.stopBusy : this.busy || this.stopBusy)) return;
    if (action === 'stop') {
      window.clearTimeout(this.positionTimer);
      this.actionRevision++;
      this.stopBusy = true;
    } else this.busy = true;
    const revision = this.actionRevision;
    const config = this.config;
    const command = config[`${action}Command`];
    this.error = '';
    this.requestUpdate();
    try {
      const current = this.device;
      const position = coverPosition(current, config.reading, config.positionCommand);
      if (action !== 'stop' && !position) throw new Error('Aktuelle Position oder Positionsbefehl nicht verfügbar.');
      if (action === 'position' ? !coverValueAllowed(value, position?.range)
        : !coverActionCommands(current.sets).includes(command)) throw new Error('Set-Befehl oder Wert ist nicht verfügbar.');
      const devices = await this.services.listAllDevices({refresh:true});
      const fresh = Array.isArray(devices) ? devices.find(item => item.name === config.device) : null;
      if (this.config !== config || !this.available || revision !== this.actionRevision) return;
      if (!fresh || coverOffline(fresh)) throw new Error('Aktuelle Gerätedaten nicht verfügbar.');
      const freshPosition = coverPosition(fresh, config.reading, config.positionCommand);
      if (action !== 'stop' && !freshPosition) throw new Error('Aktuelle Position oder Positionsbefehl nicht verfügbar.');
      if (action === 'position' ? !coverValueAllowed(value, freshPosition?.range)
        : !coverActionCommands(fresh.sets).includes(command)) throw new Error('Set-Befehl oder Wert ist nicht verfügbar.');
      await this.services.setCommand(config.device, command, action === 'position' ? String(value) : undefined);
    } catch (error) {
      if (this.isConnected && this.config === config && revision === this.actionRevision) {
        this.error = error?.message || 'Senden fehlgeschlagen';
      }
    } finally {
      if (action === 'stop') this.stopBusy = false;
      else this.busy = false;
      if (this.isConnected) this.requestUpdate();
    }
  }

  async openConfig({isNew = false} = {}) {
    this.isNew = isNew;
    this.formDraft = structuredClone(this.config || {});
    this.formError = '';
    try {
      const devices = await this.services.listAllDevices();
      if (!Array.isArray(devices)) throw new Error('Ungültige Geräteliste');
      this.devices = devices;
      this.selectedDevice = devices.find(item => item.name === this.formDraft.device) || null;
      if (this.formDraft.device && !this.selectedDevice) this.formError = 'Das konfigurierte Device ist nicht verfügbar.';
    } catch (error) {
      this.formError = `Devices konnten nicht geladen werden: ${error.message || String(error)}`;
    }
    this.requestUpdate();
    await this.updateComplete;
    showCmsModal(this.renderRoot.querySelector('[data-dialog]'));
  }

  async pickDevice() {
    try {
      this.sourcePicker?.abort();
      this.sourcePicker = new AbortController();
      const form = this.renderRoot.querySelector('[data-form]');
      const current = this.formValues();
      const source = await openPlaceholderPicker({services:this.services, signal:this.sourcePicker.signal,
        ownerDialog:form.closest('dialog'), widgetSource:true, sourceUnit:false,
        initial:{device:current.device,reading:current.reading}});
      if (!source || !this.isConnected || !form.closest('dialog').open) return;
      const changed = current.device !== source.device;
      this.selectedDevice = source.selectedDevice;
      this.formDraft = {...current, device:source.device, reading:source.reading,
        ...(changed ? {positionCommand:'', upCommand:'', stopCommand:'', downCommand:''} : {})};
      this.formError = '';
      this.requestUpdate();
      await this.updateComplete;
      this.renderRoot.querySelector('[data-form]').dispatchEvent(new Event('change', {bubbles:true}));
    } catch (error) {
      this.formError = `Device-Auswahl fehlgeschlagen: ${error.message || String(error)}`;
      this.requestUpdate();
    }
  }

  async chooseIcon() {
    try {
      const selected = await openIconPicker({services:this.services, title:'Icon für Beschattung wählen'});
      if (selected === null || !this.renderRoot.querySelector('[data-dialog]')?.open) return;
      this.formDraft = {...this.formValues(), icon:selected};
      this.requestUpdate();
      await this.updateComplete;
      this.renderRoot.querySelector('[data-form]').dispatchEvent(new Event('change', {bubbles:true}));
    } catch (error) {
      this.formError = `Icon-Auswahl fehlgeschlagen: ${error.message || String(error)}`;
      this.requestUpdate();
    }
  }

  formValues() {
    const form = this.renderRoot.querySelector('[data-form]');
    if (!form) return this.formDraft;
    const value = name => form.elements.namedItem(name)?.value || '';
    return {...this.formDraft, title:value('title').trim(), subtitle:value('subtitle').trim(),
      showTitle:form.elements.namedItem('showTitle').checked, device:value('device').trim(), reading:value('reading'),
      positionCommand:value('positionCommand'), upCommand:value('upCommand'),
      stopCommand:value('stopCommand'), downCommand:value('downCommand')};
  }

  collectWidget() {
    const values = this.formValues();
    const commands = [values.positionCommand, values.upCommand, values.stopCommand, values.downCommand];
    if (!isValidName(values.device) || !isValidName(values.reading) || !commands.every(isValidName)
      || new Set(commands).size !== commands.length) {
      throw new Error('Bitte Device, Position und vier unterschiedliche Set-Befehle auswählen.');
    }
    if (!this.selectedDevice || this.selectedDevice.name !== values.device
      || !Object.hasOwn(this.selectedDevice.readings || {}, values.reading)
      || !coverPositionCommands(this.selectedDevice.sets).some(item => item.command === values.positionCommand)
      || ![values.upCommand, values.stopCommand, values.downCommand]
        .every(command => coverActionCommands(this.selectedDevice.sets).includes(command))) {
      throw new Error('Reading oder passende Set-Angebote sind nicht verfügbar.');
    }
    for (const field of ['title', 'subtitle']) {
      if (values[field].length > 64 || /[\u0000-\u001f\u007f]/.test(values[field])) throw new Error(`Ungültiger ${field === 'title' ? 'Titel' : 'Untertitel'}.`);
    }
    if (values.icon && !ICON_NAME.test(values.icon)) throw new Error('Ungültiges Icon.');
    const next = {id:this.config.id, type:'smart-card', variant:'cover', device:values.device, reading:values.reading,
      positionCommand:values.positionCommand, upCommand:values.upCommand, stopCommand:values.stopCommand,
      downCommand:values.downCommand, grid:{...this.config.grid}};
    if (values.title) next.title = values.title;
    if (values.subtitle) next.subtitle = values.subtitle;
    if (values.icon) next.icon = values.icon;
    if (!values.showTitle) next.showTitle = false;
    return next;
  }

  async saveConfig(event) {
    event?.preventDefault();
    const save = this.renderRoot.querySelector('[data-save]');
    try {
      const next = this.collectWidget();
      save.disabled = true;
      await this.services.saveWidget(next);
      this.isNew = false;
      this.closeConfig(false);
    } catch (error) {
      this.formError = error.message || 'Speichern fehlgeschlagen';
      this.requestUpdate();
    } finally { if (save) save.disabled = false; }
  }

  async deleteWidget() {
    if (!window.confirm('Diese Beschattungskarte entfernen?')) return;
    try {
      await this.services.deleteWidget(this.config.id);
      this.closeConfig(true);
    } catch (error) {
      this.formError = `Entfernen fehlgeschlagen: ${error.message || String(error)}`;
      this.requestUpdate();
    }
  }

  closeConfig(saved) {
    this.sourcePicker?.abort();
    const dialog = this.renderRoot.querySelector('[data-dialog]');
    if (dialog?.open) dialog.close();
    if (!saved && this.isNew) this.dispatchEvent(new CustomEvent('cms-widget-cancel', {bubbles:true, composed:true}));
  }

  commandField(name, label, commands) {
    const selected = this.formDraft[name] || '';
    const choices = [...commands];
    if (selected && !choices.includes(selected)) choices.push(selected);
    return html`<label>${label}<select name=${name}>
      <option value="" ?selected=${!selected}>Befehl wählen …</option>
      ${choices.map(command => html`<option value=${command} ?selected=${command === selected}>${command}${commands.includes(command) ? '' : ' (nicht verfügbar)'}</option>`)}
    </select></label>`;
  }

  render() {
    const config = this.config || {};
    const device = this.device;
    const position = coverPosition(device, config.reading, config.positionCommand);
    const offline = coverOffline(device);
    const actions = coverActionCommands(device?.sets);
    const usable = Boolean(this.available);
    const iconUrl = config.icon && typeof this.services?.iconUrl === 'function' ? this.services.iconUrl(config.icon) : '';
    const readings = Object.keys(this.selectedDevice?.readings || {}).filter(isValidName).sort();
    if (this.formDraft.reading && !readings.includes(this.formDraft.reading)) readings.push(this.formDraft.reading);
    const positionCommands = coverPositionCommands(this.selectedDevice?.sets).map(item => item.command);
    const actionCommands = coverActionCommands(this.selectedDevice?.sets);
    const message = this.error || (this.stale ? 'Daten veraltet' : !device ? 'Gerätedaten nicht verfügbar'
      : offline ? 'Gerät offline' : !position ? 'Position oder Positionsbefehl nicht verfügbar'
        : [config.upCommand, config.stopCommand, config.downCommand].some(command => !actions.includes(command))
          ? 'Nicht alle Set-Befehle verfügbar' : '');
    return html`<article class="tile" data-tile ?data-stale=${Boolean(this.stale)}>
      <header ?hidden=${config.showTitle === false}>
        ${iconUrl ? html`<span class="cover-icon" aria-hidden="true" style=${`--cover-icon:url(${JSON.stringify(iconUrl)})`}></span>`
          : html`<span class="icon-fallback" aria-hidden="true">▥</span>`}
        <h3 data-title>${config.title || config.device || 'Beschattung'}</h3>
      </header>
      <button type="button" data-open-config title="Beschattungskarte konfigurieren" aria-label="Beschattungskarte konfigurieren"
        ?hidden=${this.viewOnly} @click=${() => this.openConfig()}>⚙</button>
      ${config.subtitle ? html`<div class="subtitle">${config.subtitle}</div>` : ''}
      <div class="position"><span>Position</span><output data-position>${position ? position.value : '–'}</output></div>
      <input data-position-slider type="range" aria-label="Position"
        ?disabled=${!usable || !position || this.busy || this.stopBusy} @input=${this.onPositionInput}
        min=${position?.range.min ?? 0} max=${position?.range.max ?? 100} step=${position?.range.step ?? 1}
        .value=${String(position?.value ?? 0)}>
      <div class="actions">
        <button type="button" data-action="up" title="Auf" aria-label="Auf"
          ?disabled=${!usable || !position || this.busy || this.stopBusy || !actions.includes(config.upCommand)} @click=${() => this.sendAction('up')}>▲</button>
        <button type="button" data-action="stop" title="Stopp" aria-label="Stopp"
          ?disabled=${!usable || this.stopBusy || !actions.includes(config.stopCommand)} @click=${() => this.sendAction('stop')}>■</button>
        <button type="button" data-action="down" title="Ab" aria-label="Ab"
          ?disabled=${!usable || !position || this.busy || this.stopBusy || !actions.includes(config.downCommand)} @click=${() => this.sendAction('down')}>▼</button>
      </div>
      <p class="status" role=${this.error ? 'alert' : 'status'}>${message}</p>
    </article>
    <dialog data-dialog aria-labelledby="cover-dialog-title" @cancel=${event => {event.preventDefault(); this.closeConfig(false);}}>
      <form data-form novalidate @submit=${event => this.saveConfig(event)}>
        <h3 id="cover-dialog-title">Beschattungskarte konfigurieren</h3>
        <details class="config-group" open><summary>Allgemein</summary><div class="config-group-fields">
          <label>Titel (optional)<input name="title" type="text" maxlength="64" .value=${this.formDraft.title || ''}></label>
          <label>Untertitel (optional)<input name="subtitle" type="text" maxlength="64" .value=${this.formDraft.subtitle || ''}></label>
          <label class="cms-title-visibility"><input name="showTitle" type="checkbox" ?checked=${this.formDraft.showTitle !== false}> Titel anzeigen</label>
          <label>Icon <button type="button" @click=${() => this.chooseIcon()}>${this.formDraft.icon || 'Icon wählen …'}</button></label>
        </div></details>
        <details class="config-group" open><summary>Datenquelle und Steuerung</summary><div class="config-group-fields">
          <label>FHEM-Device<span class="device-row"><input name="device" readonly required
            .value=${this.formDraft.device || ''} placeholder="Noch kein Device gewählt" @click=${() => this.pickDevice()}>
            <button type="button" data-pick-device @click=${() => this.pickDevice()}>Auswählen …</button></span></label>
          <label>Reading für Position<select name="reading">
            <option value="" ?selected=${!this.formDraft.reading}>Reading wählen …</option>
            ${readings.map(reading => html`<option value=${reading} ?selected=${reading === this.formDraft.reading}>${reading}${Object.hasOwn(this.selectedDevice?.readings || {}, reading) ? '' : ' (nicht verfügbar)'}</option>`)}
          </select></label>
          ${this.commandField('positionCommand', 'Set-Befehl für Position', positionCommands)}
          ${this.commandField('upCommand', 'Set-Befehl für Auf', actionCommands)}
          ${this.commandField('stopCommand', 'Set-Befehl für Stopp', actionCommands)}
          ${this.commandField('downCommand', 'Set-Befehl für Ab', actionCommands)}
        </div></details>
        <p class="error" data-error role="alert">${this.formError}</p>
        <div class="dialog-actions"><button type="button" class="danger" data-delete ?hidden=${this.isNew} @click=${() => this.deleteWidget()}>Widget löschen</button>
          <button type="button" data-cancel @click=${() => this.closeConfig(false)}>Abbrechen</button>
          <button type="submit" data-save>Speichern</button></div>
      </form>
    </dialog>`;
  }
}

if (!customElements.get('cms-cover-card')) customElements.define('cms-cover-card', FHEMCMSCoverCard);