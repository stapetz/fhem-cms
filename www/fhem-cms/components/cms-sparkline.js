import { LitElement, css, html, unsafeCSS } from '../js/fcui-runtime.js';
import { widgetDesignCss } from '../js/widget-design.js';

export class FHEMCMSSparkline extends LitElement {
  static properties = {
    device: { type: String },
    reading: { type: String },
    range: { type: String },
    services: { attribute: false },
    loading: { state: true },
    points: { state: true },
    error: { state: true },
    hoverPoint: { state: true }
  };

  static styles = css`
    ${unsafeCSS(widgetDesignCss)}
    :host { display: block; width: 100%; height: 100%; min-height: 32px; box-sizing: border-box; }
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
    this.loading = false;
    this.points = [];
    this.error = '';
    this.hoverPoint = null;
    this.requestId = 0;
    this.activeRequest = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this.fetchHistory();
    this.refreshTimer = window.setInterval(() => this.fetchHistory(), 300000);
  }

  disconnectedCallback() {
    window.clearInterval(this.refreshTimer);
    this.requestId += 1;
    this.activeRequest = null;
    super.disconnectedCallback();
  }

  async updated(changed) {
    if (changed.has('device') || changed.has('reading') || changed.has('range') || changed.has('services')) {
      await this.fetchHistory();
    }
  }

  async fetchHistory() {
    const device = this.device;
    const reading = this.reading;
    const range = this.range || '24h';
    const services = this.services;
    if (!device || !reading) {
      this.requestId += 1;
      this.activeRequest = null;
      this.points = [];
      this.error = '';
      this.loading = false;
      return;
    }
    if (!services || typeof services.history !== 'function') {
      this.requestId += 1;
      this.activeRequest = null;
      this.points = [];
      this.error = 'Historie nicht verfügbar';
      this.loading = false;
      return;
    }
    if (this.activeRequest?.device === device && this.activeRequest.reading === reading
      && this.activeRequest.range === range && this.activeRequest.services === services) return;
    const requestId = ++this.requestId;
    this.activeRequest = {device, reading, range, services};
    this.loading = true;
    this.error = '';
    this.points = [];
    try {
      const result = await services.history(device, reading, range, 'auto', 'auto');
      if (requestId !== this.requestId) return;
      const rows = Array.isArray(result?.points) ? result.points : Array.isArray(result) ? result : [];
      this.points = rows.flatMap(point => {
        const time = Array.isArray(point) ? point[0] : point?.time;
        const value = Array.isArray(point) ? point[1] : point?.value;
        return Number.isFinite(time) && Number.isFinite(value) ? [{time, value}] : [];
      });
    } catch {
      if (requestId !== this.requestId) return;
      this.error = 'Historie nicht verfügbar';
    } finally {
      if (requestId === this.requestId) {
        this.activeRequest = null;
        this.loading = false;
      }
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
        ${this.hoverPoint ? html`<div class="tooltip">${this.hoverPoint.value} (${new Date(this.hoverPoint.time * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})})</div>` : ''}
        <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img"
          aria-label="Verlauf von ${this.reading}" @mouseleave="${() => this.hoverPoint = null}">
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
