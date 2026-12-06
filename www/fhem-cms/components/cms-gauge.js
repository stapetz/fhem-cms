import { LitElement, css, html } from '../js/fcui-runtime.js';
import { isValidName } from '../js/fhem-client.js';
import { openPlaceholderPicker } from '../js/placeholder-picker.js';
import { showCmsModal } from '../js/modal-dialog.js';
import { gaugeReading, validateGauge } from '../js/gauge.js';
import { unitInputCss, unitSuggestions } from '../js/unit-input.js';
import { unsafeCSS } from '../js/fcui-runtime.js';
import { bindReadingSearch } from '../js/reading-picker.js';

class FHEMCMSGauge extends LitElement {
  static properties = {
    config:{attribute:false}, data:{attribute:false}, stale:{attribute:false},
    device:{state:true}, error:{state:true}, busy:{state:true}, isNew:{state:true},
  };

  static styles = css`
    :host { display:block; min-width:0; min-height:0; height:100%; container-type:inline-size; }
    * { box-sizing:border-box; }
    .tile { display:flex; flex-direction:column; gap:4px; height:100%; min-height:0;
      padding:5%; container-type:size; border:1px solid var(--cms-frame,#7f8c84);
      border-radius:20px; background:var(--cms-surface,#202e27); color:var(--cms-text,#edf4ef); }
    .tile[data-stale] { opacity:.65; border-style:dashed; }
    header { min-width:0; }
    header h3 { margin:0; min-width:0; font-size:clamp(.75rem,5cqi,2rem); line-height:1.2;
      overflow-wrap:anywhere; text-align:var(--cms-widget-title-align,left); }
    .body { flex:1; min-height:0; display:flex; flex-direction:column; justify-content:center; gap:4px; }
    .number { text-align:center; font-size:clamp(12px, min(18cqh, 10cqw), 40px);
      font-variant-numeric:tabular-nums; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .track { height:clamp(8px, 12cqh, 24px); background:var(--cms-border,#43564a); border-radius:999px; overflow:hidden; }
    .fill { height:100%; background:linear-gradient(to right,var(--gauge-start),var(--gauge-end));
      background-size:var(--gauge-gradient-size) 100%; }
    svg { display:block; width:100%; max-height:60%; overflow:visible; }
    .range { display:flex; justify-content:space-between; color:var(--cms-muted,#a5c9b2);
      font-size:clamp(10px, min(8cqh, 4cqw), 16px); font-variant-numeric:tabular-nums; }
    .status { margin:0; color:var(--cms-muted,#a5c9b2); font-size:.75rem; }
    dialog { width:min(94vw,34rem); max-height:94vh; overflow:auto; padding:20px;
      border:1px solid var(--cms-border,#43564a); border-radius:18px;
      color:var(--cms-text,#edf4ef); background:var(--cms-surface,#202e27); }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .6)); }
    form { display:grid; gap:12px; }
    label { display:grid; gap:4px; }
    .check { display:flex; align-items:center; gap:8px; }
    .device { display:grid; grid-template-columns:1fr auto; gap:8px; }
    .pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
    input, select, button { font:inherit; min-height:48px; color:inherit;
      background:var(--cms-bg,#17211d); border:1px solid var(--cms-border,#43564a);
      border-radius:8px; padding:8px; min-width:0; }
    input[type=checkbox] { min-height:0; width:22px; height:22px; }
    .actions { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:8px; }
    button { cursor:pointer; }
    :focus-visible { outline:2px solid var(--cms-accent,#8fd0a8); outline-offset:2px; }
    [role=alert] { color:var(--cms-danger,#ffb4a8); }
    ${unsafeCSS(unitInputCss)}
  `;

  constructor() {
    super();
    this.attachShadow({mode:'open'});
    this.config = {};
    this.data = null;
    this.stale = false;
    this.services = {};
    this.device = null;
    this.error = '';
    this.busy = false;
    this.pickerAbort = new AbortController();
  }

  disconnectedCallback() {
    this.pickerAbort.abort();
    super.disconnectedCallback();
  }

  connectedCallback() {
    if (this.pickerAbort.signal.aborted) this.pickerAbort = new AbortController();
    super.connectedCallback();
  }

  get snapshot() {
    return this.data;
  }

  async openConfig({isNew = false} = {}) {
    this.isNew = isNew;
    this.error = '';
    this.device = null;
    try {
      const devices = await this.services.listAllDevices();
      if (!this.isConnected) return;
      this.device = devices.find(item => item.name === this.config.device) || null;
      if (this.config.device && !this.device) this.error = 'Das konfigurierte Device ist nicht verfügbar.';
    } catch (error) {
      this.error = `Devices konnten nicht geladen werden: ${error.message}`;
    }
    if (!this.isConnected) return;
    await this.updateComplete;
    const form = this.shadowRoot.querySelector('form');
    bindReadingSearch(form.elements.reading);
    const unitChoices = this.shadowRoot.querySelector('[data-unit-choices]');
    if (!unitChoices.childElementCount) unitChoices.append(unitSuggestions(form.elements.unit, {compact:true}));
    form.elements.title.value = this.config.title || '';
    form.elements.showTitle.checked = this.config.showTitle !== false;
    form.elements.unit.value = this.config.unit || '';
    form.elements.min.value = String(this.config.min ?? 0);
    form.elements.max.value = String(this.config.max ?? 100);
    form.elements.colorStart.value = this.config.colorStart || '#0a84ff';
    form.elements.colorEnd.value = this.config.colorEnd || '#30d158';
    form.elements.reading.value = this.config.reading || '';
    form.elements.style.value = this.config.style || 'bar';
    showCmsModal(this.shadowRoot.querySelector('[data-dialog]'));
  }

  async pickDevice() {
    try {
      const form = this.shadowRoot.querySelector('form');
      const source = await openPlaceholderPicker({services:this.services, signal:this.pickerAbort.signal, ownerDialog:form.closest('dialog'),
        widgetSource:true, initial:{device:form.elements.device.value, reading:form.elements.reading.value,
          unit:form.elements.unit.value}});
      if (!source || !this.isConnected || !form.closest('dialog').open) return;
      if (!source.selectedDevice) {
        this.error = 'Das ausgewählte Device ist nicht verfügbar.';
        return;
      }
      if (!Object.hasOwn(source.selectedDevice.readings || {}, source.reading)
        && !(source.device === this.config.device && source.reading === this.config.reading)) {
        this.error = 'Das ausgewählte Reading ist für dieses Device nicht verfügbar.';
        return;
      }
      this.device = source.selectedDevice;
      await this.updateComplete;
      if (!this.isConnected || !form.closest('dialog').open) return;
      form.elements.reading.value = source.reading;
      form.elements.unit.value = source.unit;
      form.dispatchEvent(new Event('change', {bubbles:true}));
    } catch (error) {
      this.error = `Device-Auswahl fehlgeschlagen: ${error.message}`;
    }
  }

  collectWidget() {
    const form = this.shadowRoot.querySelector('form');
    const title = form.elements.title.value.trim();
    const unit = form.elements.unit.value.trim();
    const minText = form.elements.min.value.trim();
    const maxText = form.elements.max.value.trim();
    const config = {...this.config, device:this.device?.name || '', reading:form.elements.reading.value,
      style:form.elements.style.value, min:Number(minText), max:Number(maxText),
      colorStart:form.elements.colorStart.value, colorEnd:form.elements.colorEnd.value};
    if (!isValidName(config.device) || !isValidName(config.reading)) throw new Error('Bitte Device und Reading wählen.');
    if (!minText || !maxText) throw new Error('Minimum und Maximum sind erforderlich.');
    if (title.length > 64 || unit.length > 16 || /[\u0000-\u001f\u007f]/.test(title + unit))
      throw new Error('Titel oder Einheit ist ungültig.');
    validateGauge(config);
    if (title) config.title = title; else delete config.title;
    if (unit) config.unit = unit; else delete config.unit;
    config.showTitle = form.elements.showTitle.checked;
    return config;
  }

  async save(event) {
    event.preventDefault();
    try {
      const widget = this.collectWidget();
      this.busy = true;
      await this.services.saveWidget(widget);
      this.isNew = false;
      this.shadowRoot.querySelector('[data-dialog]').close();
    } catch (error) {
      this.error = error.message || 'Speichern fehlgeschlagen';
    } finally {
      this.busy = false;
    }
  }

  async deleteWidget() {
    if (!window.confirm('Dieses Anzeigeinstrument entfernen?')) return;
    try {
      this.busy = true;
      await this.services.deleteWidget(this.config.id);
      this.shadowRoot.querySelector('[data-dialog]').close();
    } catch (error) {
      this.error = `Entfernen fehlgeschlagen: ${error.message}`;
    } finally {
      this.busy = false;
    }
  }

  cancel() {
    this.shadowRoot.querySelector('[data-dialog]').close();
  }

  render() {
    const c = this.config;
    const raw = Array.isArray(this.data)
      ? this.data.find(item => item.readings?.[c.reading] !== undefined)?.readings[c.reading] : undefined;
    const main = Array.isArray(this.data) ? this.data.find(item => item.name === c.device) : null;
    const offline = main?.readings?.reachable === '0' || main?.readings?.reachable === 0
      || main?.readings?.Activity === 'dead';
    const reading = gaugeReading(raw, c.min, c.max);
    const fraction = reading?.fraction ?? 0;
    const label = reading ? `${reading.value}${c.unit ? ` ${c.unit}` : ''}` : 'Kein gültiger Wert';
    const colorStart = /^#[0-9a-fA-F]{6}$/.test(c.colorStart) ? c.colorStart : '#0a84ff';
    const colorEnd = /^#[0-9a-fA-F]{6}$/.test(c.colorEnd) ? c.colorEnd : '#30d158';
    const readings = Object.keys(this.device?.readings || {}).filter(isValidName).sort();
    if ((!this.device || this.device.name === c.device) && c.reading && !readings.includes(c.reading)) readings.push(c.reading);
    return html`
      <article class="tile" part="container" ?data-stale=${Boolean(this.stale)}>
        <header ?hidden=${!c.title || c.showTitle === false}><h3>${c.title || ''}</h3></header>
        <div class="body">
          ${c.style === 'semicircle' ? html`
            <svg viewBox="0 0 200 110" role="img" aria-label=${label}>
              <defs><linearGradient id="gradient"><stop offset="0%" stop-color=${colorStart}/><stop offset="100%" stop-color=${colorEnd}/></linearGradient></defs>
              <path d="M 12 100 A 88 88 0 0 1 188 100" fill="none" stroke="var(--cms-border,#43564a)" stroke-width="16" stroke-linecap="round"/>
              <path d="M 12 100 A 88 88 0 0 1 188 100" fill="none" stroke="url(#gradient)" stroke-width="16"
                pathLength="100" stroke-dasharray=${`${fraction * 100} 100`}/>
            </svg>` : html`<div class="track" role="img" aria-label=${label}>
              <div class="fill" style=${`width:${fraction * 100}%;--gauge-start:${colorStart};--gauge-end:${colorEnd};--gauge-gradient-size:${fraction ? 100 / fraction : 100}%`}></div></div>`}
          <div class="number">${label}</div>
          <div class="range"><span>${c.min}</span><span>${c.max}</span></div>
          ${offline || this.stale ? html`<p class="status" role="status">${offline ? 'Device offline' : 'Daten möglicherweise veraltet'}</p>` : ''}
        </div>
      </article>
      <dialog data-dialog aria-labelledby="gauge-title">
        <form @submit=${event => this.save(event)}>
          <h2 id="gauge-title">Anzeigeinstrument konfigurieren</h2>
          <label>Titel (optional)<input name="title" maxlength="64" .value=${c.title || ''}></label>
          <label class="check"><input name="showTitle" type="checkbox" .checked=${c.showTitle !== false}>Titel anzeigen</label>
          <label>FHEM-Device<span class="device"><input name="device" readonly .value=${this.device?.name || c.device || ''}
            @click=${() => this.pickDevice()}><button type="button" @click=${() => this.pickDevice()}>Auswählen …</button></span></label>
          <label>Reading<select name="reading" .value=${c.reading || ''}>
            <option value="">Reading wählen …</option>${readings.map(name => html`<option value=${name}>${name}</option>`)}
          </select></label>
          <label>Darstellung<select name="style" .value=${c.style || 'bar'}><option value="bar">Balken</option><option value="semicircle">Halbkreis</option></select></label>
          <div class="pair">
            <label>Minimum<input name="min" type="number" step="any" .value=${String(c.min ?? 0)} required></label>
            <label>Maximum<input name="max" type="number" step="any" .value=${String(c.max ?? 100)} required></label>
          </div>
          <label>Einheit (optional, Vorschlag wählen oder frei eintragen)<input name="unit" maxlength="16" .value=${c.unit || ''}></label>
          <div data-unit-choices></div>
          <div class="pair">
            <label>Farbe am Minimum<input name="colorStart" type="color" .value=${c.colorStart || '#0a84ff'}></label>
            <label>Farbe am Maximum<input name="colorEnd" type="color" .value=${c.colorEnd || '#30d158'}></label>
          </div>
          <p role="alert">${this.error}</p>
          <div class="actions"><button type="button" ?hidden=${this.isNew} ?disabled=${this.busy}
            @click=${() => this.deleteWidget()}>Widget löschen</button><button type="button" ?disabled=${this.busy}
            @click=${() => this.cancel()}>Abbrechen</button><button type="submit" ?disabled=${this.busy}>Speichern</button></div>
        </form>
      </dialog>`;
  }
}

customElements.define('cms-gauge', FHEMCMSGauge);
