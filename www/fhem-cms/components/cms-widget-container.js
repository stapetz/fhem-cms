import { LitElement, css, html } from '../js/fcui-runtime.js';
import { widgetSlots } from '../js/widget-tree.js';

export class FHEMCMSWidgetContainer extends LitElement {
  static properties = {config:{attribute:false}};

  static styles = css`
    :host { display:block; min-width:0; container-type:inline-size; }
    * { box-sizing:border-box; }
    .tile { display:grid; gap:12px; min-width:0; padding:16px;
      border:1px solid var(--cms-frame,#7f8c84); border-radius:20px;
      color:var(--cms-text,inherit); background:var(--cms-surface,#202e27); }
    h3 { margin:0; overflow-wrap:anywhere; font:inherit; font-weight:600; }
    .area { display:grid; gap:12px; min-width:0; }
    .area[hidden] { display:none; }
    ::slotted(*) { min-width:0; max-width:100%; }
    @container (width < 400px) { .tile { padding:8px; gap:8px; } .area { gap:8px; } }
  `;

  constructor() {
    super();
    this.config = {};
  }

  connectedMoveCallback() {}

  render() {
    return html`<section class="tile" part="container" aria-label=${this.config.title || 'Widget-Verbund'}>
      ${this.config.title && this.config.showTitle !== false ? html`<h3>${this.config.title}</h3>` : ''}
      ${widgetSlots('fhem-container').map(slot => html`<div class="area" part=${slot.id}
        ?hidden=${![...this.children].some(child => child.slot === slot.id && !child.hidden)}>
        <slot name=${slot.id} @slotchange=${() => this.requestUpdate()}></slot>
      </div>`)}
    </section>`;
  }
}

customElements.define('cms-widget-container', FHEMCMSWidgetContainer);
