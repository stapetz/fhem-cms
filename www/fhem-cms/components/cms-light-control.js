import { LitElement, css, html, unsafeCSS } from '../js/fcui-runtime.js';
import { openDevicePicker } from '../js/device-picker.js';
import { showCmsModal } from '../js/modal-dialog.js';
import { dialogGroupStyles } from '../js/dialog-groups.js';
import { detailCardCss, widgetDesignCss } from '../js/widget-design.js';
import { isValidName } from '../js/fhem-client.js';
import {
  LIGHT_FEATURES,
  isConfigurableLightDevice,
  lightConfigDefaults,
  lightCommandSupports,
  lightNumericRange,
  lightPowerOffer,
  lightPresetOptions,
  lightSetOffers,
  lightValueOnStep,
  suggestedLightWidget,
} from '../js/light-widget.js';

const CONTROL_DELAY_MS = 450;

function safeReading(device, reading) {
  const value = device?.readings?.[reading];
  return typeof value === 'string' || typeof value === 'number' && Number.isFinite(value)
    ? String(value).trim() : '';
}

function numericValue(value) {
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) && Number.isFinite(Number(value))
    ? Number(value) : null;
}

function rgbValue(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(value);
  return match ? `#${match[1].toLowerCase()}` : '';
}

function validText(value, maxLength) {
  return typeof value === 'string' && value.length <= maxLength
    && !/[\u0000-\u001f\u007f]/.test(value);
}

export class FHEMCMSLightControl extends LitElement {
  static properties = {
    config: {attribute: false},
    data: {attribute: false},
    stale: {attribute: false},
    services: {attribute: false},
  };

  static styles = css`
    ${unsafeCSS(widgetDesignCss)}
    :host { display:block; min-width:0; min-height:0; color:var(--cms-text,inherit); }
    .tile { box-sizing:border-box; gap:8px; padding:12px; }
    .tile[data-stale] { opacity:.72; border-style:dashed; }
    .tile header { align-items:flex-start; }
    .tile header h3 { font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",Roboto,sans-serif; }
    .subtitle { flex:none; min-width:0; font-size:.75rem; line-height:1.2; font-weight:400;
      color:var(--cms-muted,#a5c9b2); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .body { display:grid; gap:8px; min-width:0; }
    .state-row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .state { display:inline-flex; align-items:center; gap:8px; min-width:0; color:var(--cms-muted,#a5c9b2); }
    .state::before { content:""; width:12px; height:12px; flex:none; border-radius:50%; background:currentColor; opacity:.5; }
    .state[data-state="on"] { color:var(--cms-light-accent,#ffb300); }
    .state[data-state="on"]::before { opacity:1; box-shadow:0 0 12px currentColor; }
    .state[data-state="unknown"] { color:var(--cms-muted,#a5c9b2); }
    button, input, select { font:inherit; }
    button {
      min-width:48px; min-height:48px; padding:8px 14px; border:1px solid var(--cms-frame,#7f8c84);
      border-radius:999px; background:var(--cms-surface-raised,rgba(128,128,128,.1)); color:inherit;
      cursor:pointer; font-weight:600;
    }
    button:hover:not(:disabled) { background:var(--cms-surface-active,rgba(128,128,128,.18)); }
    button:focus-visible, input:focus-visible, select:focus-visible { outline:2px solid var(--cms-accent,#8fd0a8); outline-offset:2px; }
    button:disabled { opacity:.55; cursor:default; }
    .power[data-state="on"] { color:var(--cms-light-accent,#ffb300); border-color:currentColor; }
    .control { display:grid; gap:6px; min-width:0; }
    .control-head { display:flex; align-items:baseline; justify-content:space-between; gap:8px; }
    .control-head label { min-width:0; font-size:.9rem; }
    .value { flex:none; font-variant-numeric:tabular-nums; color:var(--cms-muted,#a5c9b2); }
    input[type="range"] {
      appearance:none; width:100%; min-width:48px; min-height:48px; margin:0; padding:0;
      border:0; border-radius:999px; background:transparent; cursor:pointer; touch-action:pan-y;
    }
    input[type="range"]::-webkit-slider-runnable-track {
      height:8px; border-radius:999px; background:linear-gradient(to right,var(--cms-light-accent,#ffb300) var(--fill,0%),var(--cms-track,rgba(128,128,128,.24)) var(--fill,0%));
    }
    input[type="range"]::-moz-range-track { height:8px; border-radius:999px; background:var(--cms-track,rgba(128,128,128,.24)); }
    input[type="range"]::-moz-range-progress { height:8px; border-radius:999px; background:var(--cms-light-accent,#ffb300); }
    input[type="range"]::-webkit-slider-thumb {
      appearance:none; width:24px; height:24px; margin-top:-8px; border:2px solid var(--cms-surface,#202e27);
      border-radius:50%; background:var(--cms-light-accent,#ffb300); box-shadow:0 0 0 1px var(--cms-frame,#7f8c84);
    }
    input[type="range"]::-moz-range-thumb {
      width:20px; height:20px; border:2px solid var(--cms-surface,#202e27);
      border-radius:50%; background:var(--cms-light-accent,#ffb300); box-shadow:0 0 0 1px var(--cms-frame,#7f8c84);
    }
    .details { justify-self:start; }
    .presets { display:grid; grid-template-columns:repeat(auto-fit,minmax(48px,1fr)); max-height:48px; gap:8px; }
    .preset { position:relative; min-width:48px; height:48px; padding:4px; display:grid; place-content:center; gap:2px; }
    .preset[data-active="true"] { border:2px solid var(--cms-light-accent,#ffb300); box-shadow:0 0 0 2px var(--cms-accent,rgba(143,208,168,.35)); }
    .preset-dot { width:18px; height:18px; border-radius:50%; background:var(--preset-color,#8fd0a8); border:1px solid var(--cms-frame,#7f8c84); }
    .preset-label { max-width:5.5rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:.72rem; }
    .preset-manager { display:grid; gap:8px; }
    .preset-row { display:grid; grid-template-columns:minmax(48px,1fr) repeat(3,48px); gap:8px; align-items:center; }
    .preset-row input { margin:0; }
    .preset-row button { padding:8px; }
    .status { min-height:1.2em; margin:0; color:var(--cms-muted,#a5c9b2); font-size:.8rem; }
    .status[data-error] { color:var(--cms-danger,#ffb4a8); }
    dialog {
      box-sizing:border-box; width:min(94vw,36rem); max-height:94vh; overflow:auto;
      border:1px solid var(--cms-border,#43564a); border-radius:22px;
      background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); color:var(--cms-text,#edf4ef);
      padding:20px; font:inherit;
    }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .6)); }
    dialog h3 { margin:0; font-size:1.2rem; }
    form { display:grid; gap:12px; }
    ${unsafeCSS(dialogGroupStyles)}
    label { display:grid; gap:4px; min-width:0; font-size:.9rem; }
    input:not([type="checkbox"]):not([type="range"]), select {
      box-sizing:border-box; width:100%; min-width:0; min-height:48px; padding:8px 10px;
      border:1px solid var(--cms-border,#43564a); border-radius:12px;
      background:var(--cms-bg,#17211d); color:inherit;
    }
    .device-row { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; }
    .hint { margin:0; color:var(--cms-muted,#a5c9b2); font-size:.8rem; }
    .actions { display:flex; flex-wrap:wrap; gap:8px; justify-content:flex-end; }
    .danger { margin-right:auto; border-color:var(--cms-danger,#ffb4a8); }
    .error { min-height:1.2em; margin:0; color:var(--cms-danger,#ffb4a8); }
    .color-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr)); gap:12px; }
    .color-control { ${unsafeCSS(detailCardCss)} display:grid; gap:8px; min-width:0; }
    input[type="color"] { box-sizing:border-box; width:100%; min-width:48px; min-height:48px; padding:4px; cursor:pointer; }
    select { font:inherit; }
    @container (max-width: 19rem) {
      .tile { gap:8px; padding:12px; }
      .state-row { align-items:stretch; flex-direction:column; }
      .power { align-self:stretch; }
    }
    @media (prefers-reduced-motion: reduce) {
      input[type="range"] { scroll-behavior:auto; }
      .state[data-state="on"]::before { box-shadow:none; }
    }
  `;

  constructor() {
    super();
    this.config = {};
    this.data = null;
    this.stale = null;
    this.services = null;
    this.devices = [];
    this.selectedDevice = null;
    this.formDraft = {};
    this.message = '';
    this.messageIsError = false;
    this.controlDrafts = new Map();
    this.sendTimers = new Map();
    this.activePreset = '';
    this.isNew = false;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    for (const timer of this.sendTimers.values()) window.clearTimeout(timer);
    this.sendTimers.clear();
  }

  willUpdate(changed) {
    if (changed.has('data') && this.message && !this.messageIsError) this.message = '';
  }

  get deviceData() {
    return Array.isArray(this.data)
      ? this.data.find(device => device?.name === this.config?.device) || null : null;
  }

  get offers() {
    return lightSetOffers(this.deviceData ? this.deviceData.sets : this.selectedDevice?.sets);
  }

  get stateValue() {
    return safeReading(this.deviceData, this.config?.reading);
  }

  get stateKind() {
    if (this.stateValue === this.config?.onValue) return 'on';
    if (this.stateValue === this.config?.offValue) return 'off';
    return 'unknown';
  }

  readingFor(feature) {
    const mapping = this.config?.controls?.[feature];
    return mapping ? safeReading(this.deviceData, mapping.reading) : '';
  }

  controlValue(feature) {
    if (this.controlDrafts.has(feature)) return this.controlDrafts.get(feature);
    const raw = this.readingFor(feature);
    if (feature === 'rgb') return rgbValue(raw);
    return raw;
  }

  statusText() {
    if (this.stale) return 'Gerätedaten sind veraltet';
    if (this.message) return this.message;
    if (!this.deviceData) return 'Keine aktuellen Daten für dieses Gerät';
    if (!this.stateValue) return 'Status nicht verfügbar';
    if (this.stateKind === 'unknown') return 'Gerätestatus unbekannt';
    return '';
  }

  render() {
    const config = this.config || {};
    const brightness = config.controls?.brightness;
    const brightnessRange = brightness
      ? lightNumericRange(this.offers, brightness.command, 'brightness') : null;
    const brightnessValue = brightnessRange ? numericValue(this.controlValue('brightness')) : null;
    const brightnessPercent = brightnessRange && brightnessValue !== null
      ? Math.round((brightnessValue - brightnessRange.min) / (brightnessRange.max - brightnessRange.min) * 100) : 0;
    const configuredColors = ['rgb', 'colorTemp', 'preset'].some(key => config.controls?.[key]);
    const stateLabel = this.stateKind === 'on' ? 'An' : this.stateKind === 'off' ? 'Aus' : 'Unbekannt';
    const status = this.statusText();
    const title = config.title || config.device || 'Licht';
    return html`
      <article class="tile" data-tile data-state=${this.stateKind} ?data-stale=${Boolean(this.stale)}>
        <header ?hidden=${config.showTitle === false}>
          <h3 data-title ?hidden=${config.showTitle === false}>${title}</h3>
        </header>
        <div class="subtitle" data-common-subtitle ?hidden=${!config.subtitle}>${config.subtitle || ''}</div>
        <div class="body">
          <div class="state-row">
            <span class="state" data-state=${this.stateKind}>${stateLabel}</span>
            <button class="power" type="button" data-power data-state=${this.stateKind}
              aria-label=${this.stateKind === 'on' ? 'Licht ausschalten' : 'Licht einschalten'}
              ?disabled=${Boolean(this.stale) || !this.powerCommand(this.stateKind)}
              @click=${this.togglePower}>
              ${this.stateKind === 'on' ? 'Ausschalten' : 'Einschalten'}
            </button>
          </div>
          ${brightness && brightnessRange ? html`
            <div class="control">
              <div class="control-head">
                <label for="brightness-range">Helligkeit</label>
                <span class="value" data-brightness-value>${brightnessValue === null
                  ? 'Unbekannt' : `${brightnessPercent} %`}</span>
              </div>
              <input id="brightness-range" type="range" min=${brightnessRange.min} max=${brightnessRange.max}
                step=${brightnessRange.step} .value=${String(brightnessValue ?? brightnessRange.min)}
                style=${`--fill:${brightnessPercent}%`}
                aria-label="Helligkeit" ?disabled=${Boolean(this.stale) || brightnessValue === null
                  || !this.supports('brightness', brightness.command)}
                @input=${event => this.onControlInput('brightness', event.currentTarget.value)}
                @change=${event => this.sendControl('brightness', event.currentTarget.value)}>
            </div>` : ''}
          ${Array.isArray(config.presets) && config.presets.length ? html`
            <div class="presets" aria-label="Lichtpresets">
              ${config.presets.map(preset => html`<button type="button" class="preset" data-preset=${preset.id}
                data-active=${this.activePreset === preset.id ? 'true' : 'false'}
                aria-pressed=${this.activePreset === preset.id ? 'true' : 'false'}
                title=${preset.label} ?disabled=${Boolean(this.stale) || !this.presetAllowed(preset)}
                style=${`--preset-color:${rgbValue(preset.rgb) || '#8fd0a8'}`}
                @click=${() => this.activatePreset(preset)}>
                <span class="preset-dot" aria-hidden="true"></span><span class="preset-label">${preset.label}</span>
              </button>`)}
            </div>` : ''}
          ${configuredColors || config.presets?.length ? html`
            <button class="details" type="button" data-open-colors ?disabled=${Boolean(this.stale)}
              @click=${this.openColorControls}>Farbe und Presets</button>` : ''}
          <p class="status" role="status" aria-live="polite" ?data-error=${this.messageIsError}>${status}</p>
        </div>
      </article>
      <dialog data-config data-dialog aria-label="Licht konfigurieren" @cancel=${this.onDialogCancel}>
        <form data-config-form @submit=${this.saveConfig}>
          <h3>Licht konfigurieren</h3>
          <label>Titel (optional)<input name="title" maxlength="64" autocomplete="off" .value=${this.formDraft.title || ''}></label>
          <label class="cms-title-visibility"><input name="showTitle" type="checkbox" .checked=${this.formDraft.showTitle !== false}> Titel anzeigen</label>
          <label>Gerät
            <div class="device-row">
              <input name="device" readonly aria-label="Ausgewähltes Gerät" .value=${this.formDraft.device || ''}
                @click=${this.pickDevice} @keydown=${event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    this.pickDevice();
                  }
                }}>
              <button type="button" data-pick-device @click=${this.pickDevice}>Gerät wählen</button>
            </div>
          </label>
          <p class="hint">Nur vorhandene Readings und passende FHEM-Set-Angebote werden als Steuerung gespeichert.</p>
          <fieldset class="config-group">
            <legend>Ein/Aus</legend>
            <div class="config-group-fields">
              ${this.renderSelect('reading', 'Status-Reading', this.readingOptions(), this.formDraft.reading, 'Reading wählen …')}
              ${this.renderSelect('on', 'Ein-Befehl', this.commandOptions('power', this.formDraft.on), this.formDraft.on, 'Befehl wählen …')}
              ${this.renderSelect('off', 'Aus-Befehl', this.commandOptions('power', this.formDraft.off), this.formDraft.off, 'Befehl wählen …')}
              <label>Readingwert für „An“<input name="onValue" maxlength="64" autocomplete="off" .value=${this.formDraft.onValue || ''}></label>
              <label>Readingwert für „Aus“<input name="offValue" maxlength="64" autocomplete="off" .value=${this.formDraft.offValue || ''}></label>
            </div>
          </fieldset>
          ${LIGHT_FEATURES.map(feature => this.renderFeatureConfig(feature))}
          <fieldset class="config-group"><legend>Benutzer-Presets</legend>
            <div class="config-group-fields"><button type="button" @click=${this.saveCurrentPreset}>Aktuellen Zustand als Preset speichern</button>
              <div class="preset-manager">
                ${(this.formDraft.presets || []).map((preset, index) => html`<div class="preset-row">
                  <input aria-label="Presetname" maxlength="64" .value=${preset.label}
                    @input=${event => this.updatePreset(index, 'label', event.currentTarget.value)}>
                  <button type="button" title="Nach oben" aria-label="Nach oben" ?disabled=${index === 0}
                    @click=${() => this.movePreset(index, -1)}>▲</button>
                  <button type="button" title="Nach unten" aria-label="Nach unten"
                    ?disabled=${index === (this.formDraft.presets || []).length - 1}
                    @click=${() => this.movePreset(index, 1)}>▼</button>
                  <button type="button" class="danger" title="Preset löschen" aria-label="Preset löschen"
                    @click=${() => this.removePreset(index)}>×</button>
                </div>`)}
              </div>
            </div>
          </fieldset>
          <p class="error" data-error role="alert">${this.messageIsError ? this.message : ''}</p>
          <div class="actions">
            <button class="danger" type="button" ?hidden=${this.isNew} @click=${this.deleteWidget}>Entfernen</button>
            <button type="button" @click=${() => this.closeConfig(false)}>Abbrechen</button>
            <button type="submit" data-save>Speichern</button>
          </div>
        </form>
      </dialog>
      <dialog data-colors aria-label="Farbe und Presets" @cancel=${this.onDialogCancel}>
        <form @submit=${event => event.preventDefault()}>
          <h3>Farbe und Presets</h3>
          <div class="color-grid">
            ${config.controls?.rgb ? this.renderRgbControl(config.controls.rgb) : ''}
            ${config.controls?.colorTemp ? this.renderColorTempControl(config.controls.colorTemp) : ''}
            ${config.controls?.preset ? this.renderPresetControl(config.controls.preset) : ''}
          </div>
          <p class="status" role="status" aria-live="polite" ?data-error=${this.messageIsError}>${status}</p>
          <div class="actions"><button type="button" @click=${() => this.closeColorControls()}>Schließen</button></div>
        </form>
      </dialog>`;
  }

  renderSelect(name, label, options, selected, emptyLabel) {
    return html`<label>${label}<select name=${name}>
      <option value="" ?selected=${!selected}>${emptyLabel}</option>
      ${options.map(option => html`<option value=${option.value} ?selected=${option.value === selected}>${option.label}</option>`)}
    </select></label>`;
  }

  renderFeatureConfig(feature) {
    const mapping = this.formDraft.controls?.[feature.key] || {};
    return html`<fieldset class="config-group">
      <legend>${feature.label} (optional)</legend>
      <div class="config-group-fields">
        ${this.renderSelect(`${feature.key}Reading`, 'Reading',
          this.readingOptions(mapping.reading), mapping.reading, 'Nicht verwenden')}
        ${this.renderSelect(`${feature.key}Command`, 'Set-Befehl',
          this.commandOptions(feature.kind, mapping.command), mapping.command, 'Nicht verwenden')}
      </div>
    </fieldset>`;
  }

  renderRgbControl(mapping) {
    const current = this.controlValue('rgb');
    const valid = this.supports('rgb', mapping.command);
    return html`<section class="color-control">
      <label for="rgb-color">RGB-Farbe</label>
      <input id="rgb-color" type="color" .value=${current || '#000000'} aria-label=${current
        ? `RGB-Farbe, aktuell ${current}` : 'RGB-Farbe wählen; aktueller Wert unbekannt'}
        ?disabled=${Boolean(this.stale) || !valid}
        @input=${event => this.onColorInput(event.currentTarget.value)}
        @change=${event => this.sendControl('rgb', event.currentTarget.value)}>
      <p class="hint">${current ? `Aktuell ${current}` : 'Aktueller Farbwert unbekannt'}</p>
    </section>`;
  }

  renderColorTempControl(mapping) {
    const range = lightNumericRange(this.offers, mapping.command, 'colorTemp');
    const value = range ? numericValue(this.controlValue('colorTemp')) : null;
    const percent = range && value !== null
      ? Math.round((value - range.min) / (range.max - range.min) * 100) : 0;
    return html`<section class="color-control">
      <div class="control-head">
        <label for="color-temp-range">Farbtemperatur</label>
        <span class="value">${value === null ? 'Unbekannt' : value}</span>
      </div>
      ${range ? html`<input id="color-temp-range" type="range" min=${range.min} max=${range.max}
        step=${range.step} .value=${String(value ?? range.min)} style=${`--fill:${percent}%`}
        aria-label="Farbtemperatur, kühl bis warm"
        ?disabled=${Boolean(this.stale) || value === null || !this.supports('colorTemp', mapping.command)}
        @input=${event => this.onControlInput('colorTemp', event.currentTarget.value)}
        @change=${event => this.sendControl('colorTemp', event.currentTarget.value)}>` : ''}
      <span class="hint">Kühler <span aria-hidden="true">·</span> Wärmer</span>
    </section>`;
  }

  renderPresetControl(mapping) {
    const options = lightPresetOptions(this.offers, mapping.command);
    const raw = this.readingFor('preset');
    const selected = options.includes(raw) ? raw : '';
    return html`<section class="color-control">
      <label for="light-preset">Preset</label>
      <select id="light-preset" aria-label="Licht-Preset" .value=${selected}
        ?disabled=${Boolean(this.stale) || !this.supports('preset', mapping.command)}
        @change=${event => this.sendControl('preset', event.currentTarget.value)}>
        <option value="">${raw ? 'Unbekanntes Preset' : 'Preset wählen …'}</option>
        ${options.map(value => html`<option value=${value}>${value}</option>`)}
      </select>
    </section>`;
  }

  readingOptions(current = '') {
    const readings = this.selectedDevice?.readings && typeof this.selectedDevice.readings === 'object'
      ? Object.keys(this.selectedDevice.readings).filter(isValidName).sort() : [];
    if (current && !readings.includes(current)) readings.push(current);
    return readings.map(value => ({value, label: value === current && !Object.hasOwn(this.selectedDevice?.readings || {}, value)
      ? `${value} (nicht verfügbar)` : value}));
  }

  commandOptions(feature, current = '') {
    const offers = this.selectedDevice ? lightSetOffers(this.selectedDevice.sets) : [];
    const commands = feature === 'power'
      ? offers.filter(lightPowerOffer).map(item => item.command)
      : offers.filter(item => lightCommandSupports(offers, item.command, feature)).map(item => item.command);
    if (current && !commands.includes(current)) commands.push(current);
    return commands.map(value => ({value, label: value === current && !offers.some(item => item.command === value)
      ? `${value} (nicht verfügbar)` : value}));
  }

  presetAllowed(preset) {
    if (!preset || typeof preset !== 'object') return false;
    if (preset.rgb) {
      const mapping = this.config?.controls?.rgb;
      if (!mapping || !this.supports('rgb', mapping.command)) return false;
    }
    if (preset.brightness !== undefined) {
      const mapping = this.config?.controls?.brightness;
      const range = mapping ? lightNumericRange(this.offers, mapping.command, 'brightness') : null;
      const value = numericValue(String(preset.brightness));
      if (!range || value === null || !lightValueOnStep(value, range)) return false;
    }
    if (preset.colorTemp !== undefined) {
      const mapping = this.config?.controls?.colorTemp;
      const range = mapping ? lightNumericRange(this.offers, mapping.command, 'colorTemp') : null;
      const value = numericValue(String(preset.colorTemp));
      if (!range || value === null || !lightValueOnStep(value, range)) return false;
    }
    return preset.on === undefined || typeof preset.on === 'boolean'
      && this.supportsPower(preset.on ? this.config?.on : this.config?.off);
  }

  saveCurrentPreset() {
    const presets = this.formDraft.presets || [];
    if (presets.length >= 32) {
      this.message = 'Es sind höchstens 32 Lichtpresets möglich';
      this.messageIsError = true;
      this.requestUpdate();
      return;
    }
    const preset = {
      id: `preset-${Date.now().toString(36)}-${presets.length + 1}`,
      label: `Preset ${presets.length + 1}`,
      on: this.stateKind === 'on',
    };
    const brightness = this.config?.controls?.brightness;
    if (brightness) {
      const range = lightNumericRange(this.offers, brightness.command, 'brightness');
      const value = numericValue(this.controlValue('brightness'));
      if (range && value !== null && lightValueOnStep(value, range)) preset.brightness = value;
    }
    const rgb = this.config?.controls?.rgb ? rgbValue(this.controlValue('rgb')) : '';
    if (rgb) preset.rgb = rgb;
    const colorTemp = this.config?.controls?.colorTemp;
    if (colorTemp) {
      const range = lightNumericRange(this.offers, colorTemp.command, 'colorTemp');
      const value = numericValue(this.controlValue('colorTemp'));
      if (range && value !== null && lightValueOnStep(value, range)) preset.colorTemp = value;
    }
    this.formDraft = {...this.formDraft, presets:[...presets, preset]};
    this.message = '';
    this.messageIsError = false;
    this.requestUpdate();
  }

  updatePreset(index, field, value) {
    const presets = structuredClone(this.formDraft.presets || []);
    if (!presets[index]) return;
    presets[index][field] = value;
    this.formDraft = {...this.formDraft, presets};
  }

  removePreset(index) {
    const presets = structuredClone(this.formDraft.presets || []);
    presets.splice(index, 1);
    this.formDraft = {...this.formDraft, presets};
    this.requestUpdate();
  }

  movePreset(index, offset) {
    const presets = structuredClone(this.formDraft.presets || []);
    const target = index + offset;
    if (target < 0 || target >= presets.length) return;
    [presets[index], presets[target]] = [presets[target], presets[index]];
    this.formDraft = {...this.formDraft, presets};
    this.requestUpdate();
  }

  async activatePreset(preset) {
    if (this.stale || !this.presetAllowed(preset)) {
      this.message = 'Preset ist mit den aktuellen Gerätedaten nicht verfügbar';
      this.messageIsError = true;
      this.requestUpdate();
      return;
    }
    this.activePreset = preset.id;
    if (typeof preset.on === 'boolean') {
      await this.sendCommand(preset.on ? this.config.on : this.config.off);
    }
    if (preset.brightness !== undefined) await this.sendControl('brightness', String(preset.brightness), true);
    if (preset.rgb) await this.sendControl('rgb', preset.rgb, true);
    if (preset.colorTemp !== undefined) await this.sendControl('colorTemp', String(preset.colorTemp), true);
    this.requestUpdate();
  }

  async openConfig({isNew = false} = {}) {
    this.isNew = isNew;
    this.message = '';
    this.messageIsError = false;
    this.formDraft = structuredClone(this.config || {});
    this.formDraft.controls ||= {};
    this.selectedDevice = null;
    try {
      if (typeof this.services?.listAllDevices !== 'function') throw new Error('Gerätedienst nicht verfügbar');
      const devices = await this.services.listAllDevices();
      if (!Array.isArray(devices)) throw new Error('Ungültige Geräteliste');
      this.devices = devices;
      this.selectedDevice = devices.find(device => device.name === this.formDraft.device) || null;
      if (this.selectedDevice && !this.formDraft.reading) {
        const suggestion = suggestedLightWidget(this.selectedDevice);
        if (suggestion) this.formDraft = {...this.formDraft, ...suggestion};
      }
    } catch (error) {
      this.message = `Geräte konnten nicht geladen werden: ${error.message || String(error)}`;
      this.messageIsError = true;
    }
    this.requestUpdate();
    await this.updateComplete;
    showCmsModal(this.renderRoot.querySelector('[data-config]'));
  }

  async pickDevice() {
    try {
      const device = await openDevicePicker({
        services: this.services,
        title: 'Lichtgerät auswählen',
        accept: isConfigurableLightDevice,
      });
      if (!device) return;
      const suggestion = lightConfigDefaults(device);
      if (!suggestion) throw new Error('Das ausgewählte Gerät bietet keine geeignete Statusquelle und Ein-/Aus-Befehle');
      const current = this.formValues();
      this.selectedDevice = device;
      this.formDraft = {
        ...current,
        ...suggestion,
        title: current.title || '',
        showTitle: current.showTitle,
        grid: current.grid,
        id: current.id,
      };
      this.requestUpdate();
      await this.updateComplete;
    } catch (error) {
      this.message = `Geräteauswahl fehlgeschlagen: ${error.message || String(error)}`;
      this.messageIsError = true;
      this.requestUpdate();
    }
  }

  formValues() {
    const form = this.renderRoot.querySelector('[data-config-form]');
    if (!form) return this.formDraft;
    const field = name => form.elements.namedItem(name);
    const controls = {};
    for (const feature of LIGHT_FEATURES) {
      const reading = field(`${feature.key}Reading`)?.value || '';
      const command = field(`${feature.key}Command`)?.value || '';
      if (reading || command) controls[feature.key] = {reading, command};
    }
    return {
      ...this.formDraft,
      title: field('title').value.trim(),
      showTitle: field('showTitle').checked,
      device: field('device').value.trim(),
      reading: field('reading').value,
      on: field('on').value,
      off: field('off').value,
      onValue: field('onValue').value,
      offValue: field('offValue').value,
      controls,
      presets: structuredClone(this.formDraft.presets || []),
    };
  }

  collectWidget() {
    const form = this.renderRoot.querySelector('[data-config-form]');
    const values = this.formValues();
    if (!isValidName(values.device) || !isValidName(values.reading)
      || !isValidName(values.on) || !isValidName(values.off) || values.on === values.off) {
      throw new Error('Bitte Gerät, Status-Reading sowie unterschiedliche Ein-/Aus-Befehle wählen.');
    }
    if (!validText(values.onValue, 64) || !values.onValue.trim()
      || !validText(values.offValue, 64) || !values.offValue.trim()
      || values.onValue.trim() === values.offValue.trim()) {
      throw new Error('Bitte unterschiedliche, gültige Readingwerte für „An“ und „Aus“ eingeben.');
    }
    if (!this.selectedDevice || this.selectedDevice.name !== values.device
      || !Object.hasOwn(this.selectedDevice.readings || {}, values.reading)) {
      throw new Error('Das ausgewählte Gerät oder Status-Reading ist nicht verfügbar.');
    }
    const offers = lightSetOffers(this.selectedDevice.sets);
    if (!offers.some(item => item.command === values.on && lightPowerOffer(item))
      || !offers.some(item => item.command === values.off && lightPowerOffer(item))) {
      throw new Error('Ein-/Aus-Befehl ist nicht als parameterloses FHEM-Angebot vorhanden.');
    }
    const controls = {};
    for (const feature of LIGHT_FEATURES) {
      const mapping = values.controls[feature.key];
      if (!mapping) continue;
      if (!mapping.reading || !mapping.command) {
        throw new Error(`${feature.label}: Reading und Set-Befehl müssen gemeinsam gewählt werden.`);
      }
      if (!isValidName(mapping.reading) || !Object.hasOwn(this.selectedDevice.readings || {}, mapping.reading)
        || !lightCommandSupports(offers, mapping.command, feature.kind)) {
        throw new Error(`${feature.label}: Reading oder passendes Set-Angebot ist ungültig.`);
      }
      controls[feature.key] = mapping;
    }
    const title = values.title;
    if (!validText(title, 64)) throw new Error('Ungültiger Titel');
    if (!Array.isArray(values.presets) || values.presets.length > 32) {
      throw new Error('Ungültige Preset-Liste');
    }
    const presetIds = new Set();
    for (const preset of values.presets) {
      if (!preset || !isValidName(preset.id) || presetIds.has(preset.id)
        || !validText(preset.label, 64) || !preset.label.trim()) {
        throw new Error('Presetname oder Preset-ID ist ungültig');
      }
      presetIds.add(preset.id);
      if (Object.hasOwn(preset, 'on') && typeof preset.on !== 'boolean') {
        throw new Error('Ungültiger Preset-Ein-/Aus-Zustand');
      }
      if (preset.rgb && !/^#?[0-9a-f]{6}$/i.test(preset.rgb)) {
        throw new Error('Ungültiger Preset-Farbwert');
      }
      for (const field of ['brightness', 'colorTemp']) {
        if (Object.hasOwn(preset, field)
          && (typeof preset[field] !== 'number' || !Number.isFinite(preset[field]) || preset[field] < 0)) {
          throw new Error(`Ungültiger Preset-Wert für ${field === 'brightness' ? 'Helligkeit' : 'Farbtemperatur'}`);
        }
      }
    }
    const next = {
      id: this.config.id,
      type: 'fhem-light',
      device: values.device,
      reading: values.reading,
      on: values.on,
      off: values.off,
      onValue: values.onValue.trim(),
      offValue: values.offValue.trim(),
      controls,
      grid: {...this.config.grid},
    };
    if (title) next.title = title;
    if (form && !form.elements.showTitle.checked) next.showTitle = false;
    if (values.presets.length) next.presets = values.presets;
    return next;
  }

  async saveConfig(event) {
    event?.preventDefault();
    const save = this.renderRoot.querySelector('[data-save]');
    try {
      const next = this.collectWidget();
      if (typeof this.services?.saveWidget !== 'function') throw new Error('Speicherdienst nicht verfügbar');
      save.disabled = true;
      await this.services.saveWidget(next);
      this.isNew = false;
      this.closeConfig(true);
    } catch (error) {
      this.message = error.message || 'Speichern fehlgeschlagen';
      this.messageIsError = true;
      this.requestUpdate();
    } finally {
      if (save) save.disabled = false;
    }
  }

  async deleteWidget() {
    if (!window.confirm('Dieses Licht-Widget entfernen?')) return;
    try {
      if (typeof this.services?.deleteWidget !== 'function') throw new Error('Löschdienst nicht verfügbar');
      await this.services.deleteWidget(this.config.id);
      this.closeConfig(true);
    } catch (error) {
      this.message = `Entfernen fehlgeschlagen: ${error.message || String(error)}`;
      this.messageIsError = true;
      this.requestUpdate();
    }
  }

  closeConfig(saved) {
    const dialog = this.renderRoot.querySelector('[data-config]');
    if (dialog?.open) dialog.close();
    if (!saved && this.isNew) {
      this.dispatchEvent(new CustomEvent('cms-widget-cancel', {bubbles: true}));
    }
  }

  onDialogCancel(event) {
    event.preventDefault();
    const dialog = event.currentTarget;
    if (dialog.matches('[data-config]')) this.closeConfig(false);
    else this.closeColorControls();
  }

  closeColorControls() {
    const dialog = this.renderRoot.querySelector('[data-colors]');
    if (dialog?.open) dialog.close();
  }

  async openColorControls() {
    const dialog = this.renderRoot.querySelector('[data-colors]');
    if (!dialog || this.stale) return;
    this.message = '';
    this.messageIsError = false;
    this.requestUpdate();
    await this.updateComplete;
    showCmsModal(dialog);
  }

  powerCommand(state) {
    if (state !== 'on' && state !== 'off') return '';
    const command = state === 'on' ? this.config?.off : this.config?.on;
    return this.supportsPower(command) ? command : '';
  }

  supportsPower(command) {
    return this.offers.some(item => item.command === command && lightPowerOffer(item));
  }

  supports(feature, command) {
    return lightCommandSupports(this.offers, command, feature);
  }

  async togglePower() {
    this.activePreset = '';
    const command = this.powerCommand(this.stateKind);
    if (!command) {
      this.message = 'Ein-/Aus-Befehl ist nicht verfügbar';
      this.messageIsError = true;
      this.requestUpdate();
      return;
    }
    await this.sendCommand(command);
  }

  onControlInput(feature, value) {
    this.activePreset = '';
    this.controlDrafts.set(feature, value);
    this.message = '';
    this.messageIsError = false;
    this.requestUpdate();
    window.clearTimeout(this.sendTimers.get(feature));
    this.sendTimers.set(feature, window.setTimeout(() => this.sendControl(feature, value), CONTROL_DELAY_MS));
  }

  onColorInput(value) {
    const normalized = rgbValue(value);
    if (normalized) this.onControlInput('rgb', normalized);
  }

  async sendControl(feature, value, preserveActive = false) {
    if (!preserveActive) this.activePreset = '';
    window.clearTimeout(this.sendTimers.get(feature));
    this.sendTimers.delete(feature);
    const mapping = this.config?.controls?.[feature];
    const command = mapping?.command;
    const offers = this.offers;
    if (!mapping || !lightCommandSupports(offers, command, feature)) {
      this.controlDrafts.delete(feature);
      this.message = `${feature}: passendes Set-Angebot ist nicht verfügbar`;
      this.messageIsError = true;
      this.requestUpdate();
      return;
    }
    let safeValue = String(value);
    if (feature === 'rgb') {
      safeValue = rgbValue(safeValue).replace(/^#/, '').toUpperCase();
      if (!/^[0-9A-F]{6}$/.test(safeValue)) {
        this.controlDrafts.delete(feature);
        this.message = 'Ungültiger RGB-Farbwert';
        this.messageIsError = true;
        this.requestUpdate();
        return;
      }
    } else {
      const number = numericValue(safeValue);
      const range = lightNumericRange(offers, command, feature);
      const options = feature === 'preset' ? lightPresetOptions(offers, command) : [];
      if (feature === 'preset' ? !options.includes(safeValue)
        : !range || number === null || number < range.min || number > range.max
          || !lightValueOnStep(number, range)) {
        this.controlDrafts.delete(feature);
        this.message = `${feature}: Wert liegt außerhalb des gültigen Set-Angebots`;
        this.messageIsError = true;
        this.requestUpdate();
        return;
      }
    }
    this.controlDrafts.delete(feature);
    this.message = '';
    this.messageIsError = false;
    this.requestUpdate();
    await this.sendCommand(command, safeValue);
  }

  async sendCommand(command, value) {
    const allowed = this.supportsPower(command)
      || Object.entries(this.config?.controls || {}).some(([feature, mapping]) =>
        mapping.command === command && this.supports(feature, command));
    if (this.stale || !this.deviceData || !isValidName(this.config?.device) || !allowed
      || typeof this.services?.setCommand !== 'function') {
      this.message = this.stale ? 'Gerätedaten sind veraltet; keine Aktion gesendet'
        : 'Gerätedaten oder Schreibdienst sind nicht verfügbar';
      this.messageIsError = true;
      this.requestUpdate();
      return;
    }
    try {
      await this.services.setCommand(this.config.device, command, value);
      this.message = '';
      this.messageIsError = false;
    } catch (error) {
      this.message = error.message || 'Senden fehlgeschlagen';
      this.messageIsError = true;
    }
    this.requestUpdate();
  }
}

if (!customElements.get('cms-light-control')) {
  customElements.define('cms-light-control', FHEMCMSLightControl);
}
