import { LitElement, css, html, unsafeCSS } from '../js/fcui-runtime.js';
import { widgetDesignCss } from '../js/widget-design.js';

export class FHEMCMSSparkline extends LitElement {
  static properties = {
    device: { type: String },
    reading: { type: String },
    range: { type: String },
    services: { attribute: false },
    data: { attribute: false },
    loading: { state: true },
    points: { state: true },
    error: { state: true },
    hoverPoint: { state: true }
  };

  static styles = css`
    ${unsafeCSS(widgetDesignCss)}
    :host { display: block; width: 100%; height: 100%; min-height: 40px; box-sizing: border-box; }
    .sparkline-container { position: relative; width: 100%; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; }
    svg { width: 100%; height: 100%; display: block; overflow: visible; }
    polyline { fill: none; stroke: var(--cms-accent, #8fd0a8); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    polygon { fill: var(--cms-accent, #8fd0a8); opacity: 0.15; }
    .tooltip { position: absolute; top: 0; left: 50%; transform: translateX(-50%); background: var(--cms-surface-raised, #2a3b32); border: 1px solid var(--cms-border, #43564a); padding: 2px 6px; border-radius: 4px; font-size: 0.7rem; color: var(--cms-text, #edf4ef); pointer-events: none; white-space: nowrap; z-index: 10; }
    .error, .empty { font-size: 0.75rem; color: var(--cms-muted, #a5c9b2); text-align: center; padding: 4px; }
  `;

  constructor() {
    super();
    this.device = '';
    this.reading = '';
    this.range = '24h';
    this.services = null;
    this.data = null;
    this.loading = false;
    this.points = [];
    this.error = '';
    this.hoverPoint = null;
  }

  async connectedCallback() {
    super.connectedCallback();
    await this.fetchHistory();
  }

  async updated(changed) {
    if (changed.has('device') || changed.has('reading') || changed.has('range') || changed.has('services')) {
      await this.fetchHistory();
    }
  }

  async fetchHistory() {
    if (!this.services || typeof this.services.history !== 'function' || !this.device || !this.reading) {
      this.points = [];
      return;
    }
    this.loading = true;
    this.error = '';
    try {
      const result = await this.services.history(this.device, this.reading, this.range);
      if (Array.isArray(result)) {
        this.points = result.map(p => ({ time: p.time || p[0], value: Number(p.value !== undefined ? p.value : p[1]) })).filter(p => !isNaN(p.value));
      } else {
        this.points = [];
      }
    } catch (err) {
      this.error = 'Historie nicht verfügbar';
      this.points = [];
    } finally {
      this.loading = false;
    }
  }

  render() {
    if (this.loading && !this.points.length) {
      return html`<div class="sparkline-container"><div class="empty">Laden…</div></div>`;
    }
    if (this.error) {
      return html`<div class="sparkline-container"><div class="error">${this.error}</div></div>`;
    }
    if (!this.points.length) {
      return html`<div class="sparkline-container"><div class="empty">Keine Daten</div></div>`;
    }

    const width = 300;
    const height = 60;
    const values = this.points.map(p => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;

    const coords = this.points.map((p, i) => {
      const x = (i / (this.points.length - 1 || 1)) * width;
      const y = height - ((p.value - min) / range) * (height - 10) - 5;
      return { x, y, ...p };
    });

    const polylinePoints = coords.map(c => `${c.x},${c.y}`).join(' ');
    const polygonPoints = `0,${height} ${polylinePoints} ${width},${height}`;

    return html`
      <div class="sparkline-container">
        ${this.hoverPoint ? html`<div class="tooltip">${this.hoverPoint.value} (${new Date(this.hoverPoint.time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})})</div>` : ''}
        <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" @mouseleave="${() => this.hoverPoint = null}">
          <polygon points="${polygonPoints}"></polygon>
          <polyline points="${polylinePoints}"></polyline>
          ${coords.map((c, i) => html`
            <circle cx="${c.x}" cy="${c.y}" r="4" fill="transparent" @mouseenter="${() => this.hoverPoint = c}" style="cursor: pointer;"></circle>
          `)}
        </svg>
      </div>
    `;
  }
}

if (!customElements.get('cms-sparkline')) {
  customElements.define('cms-sparkline', FHEMCMSSparkline);
}
