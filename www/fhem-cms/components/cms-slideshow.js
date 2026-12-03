import { LitElement, css, html } from '../js/fcui-runtime.js';
import { assetImageUrl, validateAssetState } from '../js/asset-contract.js';
import { showCmsModal } from '../js/modal-dialog.js';
import { loadSlideshowImage, SlideshowPlayback } from '../js/slideshow-playback.js';
import { resolveSlideshowSources, validateSlideshowSelection } from '../js/slideshow-sources.js';

const REFRESH_MS = 30000;

export class FHEMCMSSlideshow extends LitElement {
  static properties = {
    config: {attribute: false},
    services: {attribute: false},
    current: {state: true},
    previousSource: {state: true},
    frame: {state: true},
    message: {state: true},
    draftSource: {state: true},
    dialogError: {state: true},
    assetFolders: {state: true},
    draftColor: {state: true},
    backgroundTransparent: {state: true},
    draftAutoplay: {state: true},
  };

  static styles = css`
    :host { display:block; min-width:0; min-height:0; height:100%; color:var(--cms-text,inherit); }
    * { box-sizing:border-box; }
    article { position:relative; width:100%; height:var(--cms-widget-height,100%); aspect-ratio:4/3;
      overflow:hidden; border-radius:20px;
      container-type:inline-size; touch-action:pan-y; }
    img { position:absolute; inset:0; display:block; width:100%; height:100%; }
    img[data-transition="fade"] { animation:fade .6s ease both; }
    img[data-transition="slide"] { animation:slide .25s ease; }
    @keyframes fade { from { opacity:0; } to { opacity:1; } }
    @keyframes slide { from { opacity:.5; transform:translateX(10%); } to { opacity:1; transform:none; } }
    .placeholder, .status { position:absolute; margin:0; padding:8px; color:var(--cms-text,#fff);
      background:var(--cms-surface,rgba(0,0,0,.7)); border-radius:12px; }
    .placeholder { inset:12px; display:grid; place-items:center; text-align:center; }
    .status { top:8px; left:8px; max-width:calc(100% - 16px); font-size:.8rem; }
    header { position:absolute; top:8px; left:8px; max-width:calc(100% - 16px); }
    header[hidden], [data-common-subtitle][hidden] { display:none; }
    .title { max-width:100%; margin:0;
      padding:4px 8px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; border-radius:12px;
      color:var(--cms-text,#fff); background:var(--cms-surface,rgba(0,0,0,.7)); }
    [data-common-subtitle] { position:absolute; top:40px; left:8px; max-width:calc(100% - 16px);
      padding:4px 8px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; border-radius:12px;
      font-size:.75rem; color:var(--cms-text,#fff); background:var(--cms-surface,rgba(0,0,0,.7)); }
    .status { top:auto; bottom:8px; }
    .controls { position:absolute; inset:0; display:flex; align-items:center; justify-content:space-between;
      pointer-events:none; }
    .controls button, .dots button { pointer-events:auto; }
    :host([editing]) .controls, :host([editing]) .dots { display:none; }
    button { font:inherit; min-width:48px; min-height:48px; padding:8px; cursor:pointer;
      border:1px solid var(--cms-border,#43564a); border-radius:999px;
      color:var(--cms-text,#edf4ef); background:var(--cms-surface-raised,#2a3b32); }
    button:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible {
      outline:2px solid var(--cms-accent,#8fd0a8); }
    .dots { position:absolute; bottom:0; left:0; right:0; display:flex;
      overflow-x:auto; touch-action:pan-x pan-y; }
    .dots button { border:0; padding:0; background:transparent; }
    .dots button:first-child { margin-inline-start:auto; }
    .dots button:last-child { margin-inline-end:auto; }
    .dots button::after { content:""; display:block; margin:auto; width:8px; height:8px;
      border-radius:50%; background:var(--cms-muted,#a5c9b2); }
    .dots button[aria-current="true"]::after { background:var(--cms-accent,#8fd0a8); }
    dialog { width:min(94vw,36rem); max-height:94vh; overflow:auto; padding:20px;
      border:1px solid var(--cms-border,#43564a); border-radius:22px;
      color:var(--cms-text,#edf4ef); background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); font:inherit; }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .6)); }
    form { display:grid; gap:12px; }
    label { display:grid; gap:4px; }
    label.check { display:flex; align-items:center; gap:8px; }
    .color-picker { position:relative; width:64px; }
    .color-picker summary { display:block; width:64px; height:48px; padding:8px;
      border:1px solid var(--cms-border,#43564a); border-radius:12px; cursor:pointer; list-style:none; }
    .color-picker summary::-webkit-details-marker { display:none; }
    .color-swatch { display:block; width:100%; height:100%; border-radius:4px; }
    .transparent-swatch { background:linear-gradient(135deg,transparent 46%,var(--cms-danger,#ff453a) 47% 53%,transparent 54%),
      conic-gradient(#888 25%,#ddd 0 50%,#888 0 75%,#ddd 0) 0 0 / 12px 12px; }
    .color-options { position:absolute; z-index:2; top:100%; left:0; display:flex; align-items:center;
      gap:8px; padding:8px; border:1px solid var(--cms-border,#43564a); border-radius:12px;
      background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); }
    .color-options button { width:48px; border-radius:8px; }
    .color-options label { white-space:nowrap; }
    .color-options input { min-width:64px; }
    .options-row { display:flex; align-items:center; gap:8px; min-width:0; }
    label.check { min-height:48px; cursor:pointer; }
    .options-row label { white-space:nowrap; gap:4px; }
    .options-row input[type="checkbox"] { margin:0; }
    .autoplay-row { gap:8px; }
    .autoplay-row input[type="number"] { width:72px; min-width:0; }
    [hidden] { display:none !important; }
    input[type="color"] { padding:4px; cursor:pointer; }
    input:not([type="checkbox"]), select { width:100%; min-height:48px; font:inherit; color:inherit;
      border:1px solid var(--cms-border,#43564a); border-radius:12px; padding:8px;
      background:var(--cms-bg,#17211d); }
    .actions { display:flex; flex-wrap:wrap; gap:8px; justify-content:flex-end; }
    .danger { margin-right:auto; }
    .error { color:var(--cms-danger,#ffb4a8); }
    @media (prefers-reduced-motion:reduce) { img { animation:none !important; } }
  `;

  constructor() {
    super();
    this.config = {};
    this.services = null;
    this.current = {status: 'empty', index: -1, total: 0};
    this.previousSource = null;
    this.frame = false;
    this.message = '';
    this.draftSource = null;
    this.dialogError = '';
    this.assetFolders = null;
    this.draftColor = '#000000';
    this.backgroundTransparent = true;
    this.draftAutoplay = false;
    this.catalogGeneration = 0;
    this.refreshTimer = null;
    this.loopRefresh = null;
    this.generation = 0;
    this.playback = null;
    this.playbackKey = '';
    this.playbackSelection = '';
    this.shuffle = null;
    this.pointer = null;
    this.isNew = false;
  }

  connectedCallback() {
    super.connectedCallback();
    this.playback = new SlideshowPlayback({load: loadSlideshowImage,
      onChange: current => {
        if (current.source !== this.current.source) {
          this.previousSource = current.source ? this.current.source : null;
          this.frame = !this.frame;
        }
        this.current = current;
      },
      onLoop: () => {
        if (this.config?.source?.mode !== 'folder' || this.loopRefresh) return;
        const request = this.refresh();
        this.loopRefresh = request;
        void request.finally(() => {
          if (this.loopRefresh === request) this.loopRefresh = null;
        });
      }});
    this.refreshTimer = setInterval(() => { void this.refresh(); }, REFRESH_MS);
    if (this.hasUpdated) void this.refresh();
  }

  // moveBefore keeps the connected player and its pending image loads alive.
  connectedMoveCallback() {}

  disconnectedCallback() {
    super.disconnectedCallback();
    this.generation++;
    this.catalogGeneration++;
    clearInterval(this.refreshTimer);
    this.refreshTimer = null;
    this.loopRefresh = null;
    this.playback?.dispose();
    this.playback = null;
    this.playbackKey = '';
    this.playbackSelection = '';
  }

  updated(changed) {
    if (changed.has('config') || changed.has('services')) void this.refresh();
  }

  async loadAssetCatalog() {
    const generation = ++this.catalogGeneration;
    let state;
    if (typeof this.services?.listSlideshowAssets === 'function') {
      state = await this.services.listSlideshowAssets();
    } else if (typeof this.services?.assetAction === 'function') {
      state = await this.services.assetAction({op: 'list'});
    } else {
      throw new Error('Assetkatalog ist nicht verfügbar');
    }
    validateAssetState(state);
    if (this.isConnected && generation === this.catalogGeneration) this.assetFolders = state.folders;
    return state;
  }

  async refresh({preserveCurrent = true} = {}) {
    if (!this.isConnected || !this.playback || !this.config?.source) return;
    const generation = ++this.generation;
    try {
      const state = await this.loadAssetCatalog();
      if (!this.isConnected || generation !== this.generation) return;
      const result = resolveSlideshowSources(state, this.config.source);
      if (this.config.source.order === 'shuffle') {
        const key = JSON.stringify([this.config.source, [...result.sources].sort()]);
        if (this.shuffle?.key === key) result.sources = this.shuffle.sources;
        else this.shuffle = {key, sources: [...result.sources]};
      } else {
        this.shuffle = null;
      }
      const notices = [];
      if (result.missing.length) notices.push(`${result.missing.length} ausgewählte Bilder fehlen`);
      if (result.unknownDates.length) notices.push(`${result.unknownDates.length} Bilder ohne Uploaddatum`);
      this.message = notices.join(' · ');
      const selection = JSON.stringify(this.config.source);
      const key = JSON.stringify([selection, result.sources, this.config.autoplay, this.config.interval]);
      if (key !== this.playbackKey) {
        const keepCurrent = preserveCurrent && this.config.source.mode === 'folder'
          && selection === this.playbackSelection;
        this.playbackKey = key;
        this.playbackSelection = selection;
        await this.playback.configure({sources: result.sources, autoplay: this.config.autoplay,
          interval: this.config.interval, preserveCurrent: keepCurrent});
      }
    } catch (error) {
      if (!this.isConnected || generation !== this.generation) return;
      this.message = `Slideshow: ${error.message || String(error)}`;
      this.playback.cancel();
      this.playbackKey = '';
    }
  }

  render() {
    const config = this.config || {};
    const current = this.current || {};
    const showEmpty = current.status === 'empty'
      && (this.hasAttribute('editing') || !this.hasAttribute('view-only'));
    const error = current.status === 'error' ? current.message
      : [this.message, current.failed?.length ? `${current.failed.length} Bilder konnten nicht geladen werden` : '']
        .filter(Boolean).join(' · ');
    const background = /^(?:transparent|#[0-9a-f]{6})$/i.test(config.background || '') ? config.background : 'transparent';
    const fit = config.fit === 'contain' ? 'contain' : 'cover';
    const transition = ['fade', 'slide', 'none'].includes(config.transition) ? config.transition : 'none';
    const dotCount = Math.min(current.total || 0, 5);
    const firstDot = Math.max(0, Math.min(current.index - 2, current.total - dotCount));
    return html`
      <article class="tile" tabindex=${this.hasAttribute('editing') ? '-1' : '0'} aria-label=${config.title || 'Bild anzeigen / Slideshow'}
        style=${`background:${background}`}
        @keydown=${this.onKey} @pointerdown=${this.onPointerDown} @pointerup=${this.onPointerUp}
        @pointercancel=${() => { this.pointer = null; }}>
        ${this.previousSource && transition !== 'none' ? html`<img src=${assetImageUrl(this.previousSource)} alt="" draggable="false"
          style=${`object-fit:${fit}`}>` : ''}
        ${current.source ? this.frame
          ? html`<img data-frame="a" src=${assetImageUrl(current.source)} alt="" draggable="false"
              style=${`object-fit:${fit}`} data-transition=${transition}>`
          : html`<img data-frame="b" src=${assetImageUrl(current.source)} alt="" draggable="false"
              style=${`object-fit:${fit}`} data-transition=${transition}>` : ''}
        ${showEmpty ? html`<p class="placeholder">Bilder oder einen Ordner in den Widget-Einstellungen auswählen.</p>` : ''}
        <header ?hidden=${!config.title || config.showTitle === false}><h3 class="title">${config.title || ''}</h3></header>
        <div data-common-subtitle ?hidden=${!config.subtitle}>${config.subtitle || ''}</div>
        ${error ? html`<p class="status" role="status">${error}</p>` : ''}
        ${config.arrows && current.total > 1 ? html`<div class="controls">
          <button type="button" aria-label="Vorheriges Bild" @click=${() => this.move(-1)}>‹</button>
          <button type="button" aria-label="Nächstes Bild" @click=${() => this.move(1)}>›</button>
        </div>` : ''}
        ${config.dots && current.total > 1 ? html`<div class="dots">
          ${Array.from({length: dotCount}, (_, offset) => firstDot + offset).map(index => html`
            <button type="button" aria-label=${`Bild ${index + 1} von ${current.total}`} aria-current=${String(index === current.index)}
              @click=${() => this.select(index)}></button>`)}
        </div>` : ''}
      </article>
      <dialog data-dialog @cancel=${this.onCancel} aria-label="Bild anzeigen / Slideshow konfigurieren">
        <form @submit=${this.saveConfig}>
          <h3>Bild anzeigen / Slideshow konfigurieren</h3>
          <label>Titel (optional)<input name="title" maxlength="64" .value=${config.title || ''}></label>
          <label class="check cms-title-visibility"><input name="showTitle" type="checkbox"
            .checked=${config.showTitle !== false}> Titel anzeigen</label>
          <label>Bildquelle<select name="mode" @change=${this.changeMode}>
            <option value="files" ?selected=${this.draftSource?.mode !== 'folder'}>Bilder auswählen</option>
            <option value="folder" ?selected=${this.draftSource?.mode === 'folder'}>Ordner auswählen</option>
          </select></label>
          <button type="button" @click=${this.pickSource}>${this.draftSource?.mode === 'folder'
            ? 'Ordner auswählen …' : 'Bilder auswählen und sortieren …'}</button>
          <p data-source-summary>${this.draftSource?.mode === 'folder' ? `Ordner: ${this.folderName}`
            : `${this.draftSource?.ids?.length || 0} Bilder ausgewählt`}</p>
          <label>Reihenfolge<select name="order">
            ${this.draftSource?.mode !== 'folder' ? html`<option value="manual"
              ?selected=${this.draftSource?.order === 'manual'}>Manuell</option>` : ''}
            ${[['name','Alphabetisch'],['date','Upload-Datum'],['shuffle','Zufällig']].map(([value,label]) =>
              html`<option value=${value} ?selected=${this.draftSource?.order === value}>${label}</option>`)}
          </select></label>
          <label>Bild-Einpassung<select name="fit">
            <option value="cover" ?selected=${config.fit === 'cover'}>Füllend</option>
            <option value="contain" ?selected=${config.fit === 'contain'}>Vollständig</option>
          </select></label>
          <div>
            <span>Hintergrundfarbe</span>
            <details class="color-picker">
              <summary aria-label=${`Hintergrundfarbe: ${this.backgroundTransparent ? 'Transparent' : this.draftColor}`}>
                <span class=${`color-swatch${this.backgroundTransparent ? ' transparent-swatch' : ''}`}
                  style=${this.backgroundTransparent ? '' : `background:${this.draftColor}`}></span>
              </summary>
              <div class="color-options">
                <button type="button" aria-label="Transparent" title="Transparent"
                  aria-pressed=${String(this.backgroundTransparent)} @click=${event => {
                    this.backgroundTransparent = true;
                    const picker = event.currentTarget.closest('details');
                    picker.open = false;
                    picker.querySelector('summary').focus();
                  }}><span class="color-swatch transparent-swatch" style="height:28px"></span></button>
                <label>Farbe wählen<input name="background" type="color" .value=${this.draftColor}
                  @click=${() => { this.backgroundTransparent = false; }}
                  @input=${event => {
                    this.draftColor = event.currentTarget.value;
                    this.backgroundTransparent = false;
                  }}></label>
              </div>
            </details>
          </div>
          <div class="options-row autoplay-row">
            <label class="check"><input name="autoplay" type="checkbox" .checked=${this.draftAutoplay}
              @change=${event => { this.draftAutoplay = event.currentTarget.checked; }}> Automatisch abspielen</label>
            <input name="interval" type="number" min="1" max="3600" required
              aria-label="Intervall in Sekunden" ?hidden=${!this.draftAutoplay}
              ?disabled=${!this.draftAutoplay} .value=${String(config.interval || 10)}>
            <span ?hidden=${!this.draftAutoplay}>s</span>
          </div>
          <label>Übergang<select name="transition">
            ${[['fade','Überblenden'],['slide','Schieben'],['none','Keine']].map(([value,label]) =>
              html`<option value=${value} ?selected=${config.transition === value}>${label}</option>`)}
          </select></label>
          <div class="options-row">
            <label class="check"><input name="arrows" type="checkbox" .checked=${config.arrows === true}> Pfeile anzeigen</label>
            <label class="check"><input name="dots" type="checkbox" .checked=${config.dots === true}> Punkte anzeigen</label>
          </div>
          <p class="error" role="alert">${this.dialogError}</p>
          <div class="actions">
            <button class="danger" type="button" ?hidden=${this.isNew} @click=${this.deleteWidget}>Entfernen</button>
            <button type="button" @click=${() => this.closeConfig(false)}>Abbrechen</button>
            <button type="submit">Speichern</button>
          </div>
        </form>
      </dialog>`;
  }

  async openConfig({isNew = false} = {}) {
    this.isNew = isNew;
    this.backgroundTransparent = !this.config.background || this.config.background === 'transparent';
    this.draftColor = /^#[0-9a-f]{6}$/i.test(this.config.background || '') ? this.config.background : '#000000';
    this.draftAutoplay = this.config.autoplay === true;
    this.dialogError = '';
    this.draftSource = structuredClone(this.config.source);
    await this.updateComplete;
    const dialog = this.renderRoot.querySelector('[data-dialog]');
    dialog.querySelector('.color-picker').open = false;
    dialog.querySelector('[name="interval"]').value = String(this.config.interval || 10);
    showCmsModal(dialog);
    if (this.draftSource?.mode === 'folder') {
      const source = this.draftSource;
      this.assetFolders = null;
      try {
        await this.loadAssetCatalog();
      } catch (error) {
        if (dialog.open && source === this.draftSource) {
          this.dialogError = `Ordnername konnte nicht geladen werden: ${error.message || String(error)}`;
        }
      }
    }
  }

  get folderName() {
    if (this.draftSource?.folder === 'root') return 'Stammordner';
    if (this.assetFolders === null) return 'Ordnername nicht verfügbar';
    return this.assetFolders.find(folder => folder.id === this.draftSource?.folder)?.name
      ?? 'Ordner nicht mehr vorhanden';
  }

  changeMode(event) {
    this.draftSource = event.currentTarget.value === 'folder'
      ? {mode: 'folder', folder: 'root', order: 'name'} : {mode: 'files', ids: [], order: 'manual'};
  }

  async pickSource() {
    try {
      if (typeof this.services?.pickAsset !== 'function') throw new Error('Assetauswahl nicht verfügbar');
      const source = this.draftSource;
      const result = await this.services.pickAsset(source.mode === 'folder'
        ? {mode: 'folder'} : {mode: 'images', selectedIds: source.ids});
      if (!result) return;
      this.draftSource = source.mode === 'folder' ? {...source, folder: result.folder}
        : {...source, ids: result.map(asset => asset.id)};
      this.renderRoot.querySelector('form')?.dispatchEvent(new CustomEvent('cms-widget-preview-change', {bubbles: true}));
      if (source.mode === 'folder') {
        this.assetFolders = null;
        await this.loadAssetCatalog();
      }
      this.dialogError = '';
    } catch (error) {
      this.dialogError = `Bildauswahl: ${error.message || String(error)}`;
    }
  }

  collectWidget() {
    const form = this.renderRoot.querySelector('form');
    const values = form.elements;
    const source = {...this.draftSource, order: values.order.value};
    validateSlideshowSelection(source);
    const background = this.backgroundTransparent ? 'transparent' : values.background.value;
    const interval = values.autoplay.checked ? Number(values.interval.value) : (this.config.interval || 10);
    const title = values.title.value.trim();
    if (!/^(?:transparent|#[0-9a-f]{6})$/i.test(background)) throw new Error('Hintergrund muss transparent oder eine Farbe #RRGGBB sein');
    if (!Number.isInteger(interval) || interval < 1 || interval > 3600) throw new Error('Intervall muss zwischen 1 und 3600 Sekunden liegen');
    if (title.length > 64 || /[\u0000-\u001f\u007f]/.test(title)) throw new Error('Ungültiger Titel');
    const next = {...this.config, source, fit: values.fit.value, background, interval,
      autoplay: values.autoplay.checked, transition: values.transition.value,
      arrows: values.arrows.checked, dots: values.dots.checked};
    if (title) next.title = title; else delete next.title;
    if (values.showTitle.checked) delete next.showTitle; else next.showTitle = false;
    return next;
  }

  async saveConfig(event) {
    event.preventDefault();
    try {
      if (typeof this.services?.saveWidget !== 'function') throw new Error('Speicherdienst nicht verfügbar');
      await this.services.saveWidget(this.collectWidget());
      this.closeConfig(true);
    } catch (error) { this.dialogError = error.message || 'Speichern fehlgeschlagen'; }
  }

  async deleteWidget() {
    if (!window.confirm('Dieses Bild-/Slideshow-Widget entfernen?')) return;
    try {
      if (typeof this.services?.deleteWidget !== 'function') throw new Error('Löschdienst nicht verfügbar');
      await this.services.deleteWidget(this.config.id);
      this.closeConfig(true);
    } catch (error) { this.dialogError = error.message || 'Entfernen fehlgeschlagen'; }
  }

  closeConfig(saved) {
    this.renderRoot.querySelector('[data-dialog]')?.close();
    if (!saved && this.isNew) this.dispatchEvent(new CustomEvent('cms-widget-cancel', {bubbles: true}));
  }

  onCancel(event) { event.preventDefault(); this.closeConfig(false); }

  move(direction) { void this.playback?.move(direction); }
  async select(index) {
    const player = this.playback;
    if (!player) return;
    const focused = this.renderRoot.activeElement;
    await player.select(index);
    await this.updateComplete;
    if (this.playback === player && this.current.index === index
      && focused?.closest('.dots') && this.renderRoot.activeElement === focused) {
      this.renderRoot.querySelector('.dots button[aria-current="true"]')?.focus();
    }
  }
  onKey(event) {
    if (this.hasAttribute('editing')) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.move(event.key === 'ArrowLeft' ? -1 : 1);
    }
  }
  onPointerDown(event) {
    if (this.hasAttribute('editing') || event.button !== 0 || event.target.closest('button')) return;
    this.pointer = {x: event.clientX, y: event.clientY, id: event.pointerId};
  }
  onPointerUp(event) {
    if (!this.pointer || this.pointer.id !== event.pointerId) return;
    const dx = event.clientX - this.pointer.x;
    const dy = event.clientY - this.pointer.y;
    this.pointer = null;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) this.move(dx < 0 ? 1 : -1);
  }
}

customElements.define('cms-slideshow', FHEMCMSSlideshow);
