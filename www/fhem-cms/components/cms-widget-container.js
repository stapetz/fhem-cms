import { LitElement, css, html } from '../js/fcui-runtime.js';
import { widgetSlots } from '../js/widget-tree.js';
import { showCmsModal } from '../js/modal-dialog.js';

export class FHEMCMSWidgetContainer extends LitElement {
  static properties = {
    config:{attribute:false}, services:{attribute:false},
    phonePortrait:{state:true},
    editTitle:{state:true}, editShowTitle:{state:true}, error:{state:true},
  };

  static styles = css`
    :host { display:block; min-width:0; container-type:inline-size; }
    * { box-sizing:border-box; }
    .tile { display:grid; gap:12px; min-width:0; padding:16px;
      border:1px solid var(--cms-frame,#7f8c84); border-radius:20px;
      color:var(--cms-text,inherit); background:var(--cms-surface,#202e27); }
    h3 { margin:0; overflow-wrap:anywhere; font:inherit; font-weight:600; }
    .area { display:grid; gap:12px; min-width:0; }
    .area slot { display:flex; flex-wrap:wrap; gap:12px; min-width:0; }
    .area ::slotted(.cms-widget-tree-child), .area ::slotted(.cms-widget-tree-item) { display:grid; min-width:0; max-width:100%;
      flex:0 0 var(--cms-child-basis, 100%); }
    .area ::slotted([data-widget-default-height]:not([data-widget-sized])) {
      height:160px; min-height:160px; --cms-widget-height:100%;
    }
    .area ::slotted(.cms-widget-tree-child[hidden]), .area ::slotted(.cms-widget-tree-item[hidden]) { display:none; }
    .area ::slotted(.cms-widget-tree-drop) { flex:0 0 100%; }
    .area[data-phone-portrait] ::slotted(.cms-widget-tree-child),
    .area[data-phone-portrait] ::slotted(.cms-widget-tree-item) {
      flex-basis:100%; height:auto !important; --cms-widget-height:auto !important;
    }
    .area[data-phone-portrait] ::slotted([data-widget-default-height]) { min-height:160px; }
    .area[hidden] { display:none; }
    ::slotted(*) { min-width:0; max-width:100%; }
    @container (width < 400px) { .tile { padding:8px; gap:8px; } .area { gap:8px; } }
    dialog { width:min(440px,calc(100vw - 32px)); max-height:90dvh; overflow:auto;
      border:1px solid var(--cms-frame,#7f8c84); border-radius:20px; padding:20px;
      color:var(--cms-text,#f4f6f5); background:var(--cms-surface,#202e27); }
    form, .fields { display:grid; gap:12px; }
    label { display:grid; gap:5px; }
    input, button { min-height:48px; border:1px solid var(--cms-frame,#7f8c84);
      border-radius:10px; padding:8px 10px; color:inherit; background:var(--cms-input,#17231e); font:inherit; }
    input[type="checkbox"] { width:22px; accent-color:var(--cms-accent,#64d2ff); }
    .check { display:flex; align-items:center; gap:10px; }
    .actions { display:flex; justify-content:flex-end; gap:8px; }
    button { cursor:pointer; font-weight:600; }
    .error { color:var(--cms-danger,#ff6961); }
  `;

  constructor() {
    super();
    this.config = {};
    this.services = {};
    this.phonePortrait = false;
    this.editTitle = '';
    this.editShowTitle = true;
    this.error = '';
  }

  connectedMoveCallback() {}

  async openConfig() {
    this.editTitle = this.config.title || '';
    this.editShowTitle = this.config.showTitle !== false;
    this.error = '';
    await this.updateComplete;
    showCmsModal(this.shadowRoot.querySelector('[data-dialog]'));
  }

  async #save(event) {
    event.preventDefault();
    const title = this.editTitle.trim();
    if (title.length > 64 || /[\u0000-\u001f\u007f]/.test(title)) {
      this.error = 'Der Titel ist ungültig (max. 64 Zeichen, keine Steuerzeichen).';
      return;
    }
    const saveWidget = this.services?.saveWidget;
    if (typeof saveWidget !== 'function') throw new Error('Speicherdienst für den Container fehlt.');
    try {
      const widget = structuredClone(this.config);
      if (title) widget.title = title;
      else delete widget.title;
      widget.showTitle = this.editShowTitle;
      await saveWidget(widget);
      this.shadowRoot.querySelector('[data-dialog]').close();
    } catch (error) {
      this.error = error.message || String(error);
    }
  }

  render() {
    return html`<article class="tile" part="container" aria-label=${this.config.title || 'Widget-Verbund'}>
      ${this.config.title && this.config.showTitle !== false ? html`<h3>${this.config.title}</h3>` : ''}
      ${widgetSlots('fhem-container').map(slot => html`<div class="area" part=${slot.id}
        ?data-phone-portrait=${this.phonePortrait}
        ?hidden=${![...this.children].some(child => child.slot === slot.id && !child.hidden)}>
        <slot name=${slot.id} @slotchange=${() => this.requestUpdate()}></slot>
      </div>`)}
    </article>
    <dialog data-dialog aria-labelledby="container-dialog-title">
      <form @submit=${event => this.#save(event)}>
        <h2 id="container-dialog-title">Container konfigurieren</h2>
        <div class="fields">
          <label>Titel (optional)
            <input maxlength="64" autocomplete="off" .value=${this.editTitle}
              @input=${event => { this.editTitle = event.currentTarget.value; }}>
          </label>
          <label class="check">
            <input type="checkbox" .checked=${this.editShowTitle}
              @change=${event => { this.editShowTitle = event.currentTarget.checked; }}>
            Titel im Container anzeigen
          </label>
        </div>
        <p class="error" role="alert">${this.error}</p>
        <div class="actions">
          <button type="button" @click=${() => this.shadowRoot.querySelector('[data-dialog]').close()}>Abbrechen</button>
          <button type="submit">Übernehmen</button>
        </div>
      </form>
    </dialog>`;
  }
}

customElements.define('cms-widget-container', FHEMCMSWidgetContainer);
