import { WidgetLayoutError } from './fcui-schema5-draft.js';
import { preservePinReadings } from './pin-readings.js';
import { migrateSolarFlow } from './solarflow-migration.js';

function sameGrid(left, right) {
  const keys = ['col', 'row', 'w', 'h'];
  return left && right && typeof left === 'object' && typeof right === 'object'
    && !Array.isArray(left) && !Array.isArray(right)
    && Object.keys(left).length === keys.length && Object.keys(right).length === keys.length
    && keys.every((key) => Object.hasOwn(left, key) && Object.hasOwn(right, key) && left[key] === right[key]);
}

function samePlacement(left, right) {
  if (left?.rect && right) return right.rect === undefined || ['x','y','w','h','z']
    .every(key => left.rect[key] === right.rect[key]);
  return sameGrid(left?.grid, right?.grid);
}
export class Schema5WidgetSession {
  #controller;
  #pageId;
  #token;
  #widget;
  #action;
  #status = 'ready';
  #resolve;
  #completion;

  constructor({ controller, pageId, token, widget, action }) {
    if (!controller || typeof controller.snapshot !== 'function'
      || typeof controller.saveWidget !== 'function' || typeof controller.deleteWidget !== 'function'
      || !widget || typeof widget !== 'object' || Array.isArray(widget)
      || typeof widget.id !== 'string' || typeof widget.type !== 'string'
      || !samePlacement(widget, widget) || !['create', 'update'].includes(action)) {
      throw new Error('Ungültige Widget-Bearbeitung');
    }
    const state = controller.snapshot();
    if (state.token !== token) throw new Error('Zustand ist veraltet; bitte erneut laden');
    const page = (state.draft || state.live).pages.find((entry) => entry.id === pageId);
    if (!page) throw new Error('Unbekannte Seite');
    const original = page.widgets.find((entry) => entry.id === widget.id);
    if (action === 'create' && original) throw new Error('Widget-ID ist bereits vorhanden');
    if (action === 'update' && (!original || original.type !== widget.type || !samePlacement(original, widget))) {
      throw new Error('Widget stimmt nicht mit dem angezeigten Zustand überein');
    }
    this.#controller = controller;
    this.#pageId = pageId;
    this.#token = token;
    this.#widget = structuredClone(original || widget);
    this.#action = action;
    this.#completion = new Promise((resolve) => { this.#resolve = resolve; });
  }

  get completion() {
    return this.#completion;
  }

  get widget() {
    return structuredClone(this.#widget);
  }

  services(services) {
    if (!services || typeof services !== 'object') throw new Error('Widget-Dienste erforderlich');
    return {
      ...services,
      previewWidget: (widget) => this.#preview(widget),
      saveWidget: (widget, approvedLayout = null) => this.#save(widget, approvedLayout),
      migrateSolarFlow: widget => this.#migrateSolarFlow(widget),
      deleteWidget: (id) => this.#delete(id),
    };
  }

  close() {
    if (this.#status === 'closed') return;
    this.#status = 'closed';
    this.#resolve({ cancelled: true });
  }

  async #change(operation, complete = true) {
    if (this.#status !== 'ready') throw new Error('Widget-Bearbeitung ist nicht mehr aktiv');
    this.#status = 'busy';
    try {
      const state = await operation();
      if (!complete) {
        if (this.#status !== 'closed') this.#status = 'ready';
        return state;
      }
      if (this.#status !== 'closed') {
        this.#status = 'closed';
        this.#resolve({ state });
      }
      return state;
    } catch (error) {
      if (error instanceof WidgetLayoutError && this.#status !== 'closed') {
        this.#status = 'ready';
        throw error;
      }
      if (this.#status !== 'closed') {
        this.#status = 'closed';
        this.#resolve({ error });
      }
      throw error;
    }
  }

  #validateWidget(widget) {
    if (!widget || widget.id !== this.#widget.id || widget.type !== this.#widget.type
      || !samePlacement(this.#widget, widget)) {
      throw new Error('Widget-Identität oder Raster wurde verändert');
    }
  }

  #withPlacement(widget) {
    const candidate = structuredClone(widget);
    for (const key of ['placement', 'responsive']) {
      if (candidate[key] === null) {
        delete candidate[key];
      } else if (candidate[key] === undefined && this.#widget[key] !== undefined) {
        candidate[key] = structuredClone(this.#widget[key]);
      }
    }
    if (this.#widget.rect) {
      candidate.rect = structuredClone(this.#widget.rect);
      if (this.#widget.position !== undefined) candidate.position = structuredClone(this.#widget.position);
      if (this.#widget.grid === undefined) delete candidate.grid;
      else candidate.grid = structuredClone(this.#widget.grid);
      if (this.#widget.hideOnMobile === undefined) delete candidate.hideOnMobile;
      else candidate.hideOnMobile = this.#widget.hideOnMobile;
      if (candidate.forceCard === undefined && this.#widget.forceCard !== undefined) {
        candidate.forceCard = this.#widget.forceCard;
      }
    }
    return preservePinReadings(candidate, this.#widget);
  }

  #preview(widget) {
    return this.#change(() => {
      this.#validateWidget(widget);
      return this.#controller.previewWidget(this.#pageId, this.#withPlacement(widget), this.#token, this.#action);
    }, false);
  }

  #save(widget, approvedLayout) {
    return this.#change(() => {
      this.#validateWidget(widget);
      const candidate = this.#withPlacement(widget);
      if (this.#action === 'create' && candidate.type === 'fhem-calllist'
        && !candidate.rect
        && Number.isInteger(candidate.limit) && candidate.limit >= 1 && candidate.limit <= 20) {
        const state = this.#controller.snapshot();
        const scale = Number((state.draft || state.live).settings.gridColumns) / 12;
        candidate.grid.h = (3 + Math.ceil(candidate.limit * 0.9)) * scale;
      }
      return this.#controller.saveWidget(this.#pageId, candidate, this.#token, this.#action, approvedLayout);
    });
  }

  #delete(id) {
    return this.#change(() => {
      if (this.#action !== 'update' || id !== this.#widget.id) {
        throw new Error('Widget kann nicht gelöscht werden');
      }
      return this.#controller.deleteWidget(this.#pageId, id, this.#token);
    });
  }

  #migrateSolarFlow(widget) {
    if (this.#action !== 'update') throw new Error('Nur bestehende SolarFlow-Widgets können übertragen werden.');
    this.#validateWidget(widget);
    const candidate = migrateSolarFlow(this.#widget, this.#withPlacement(widget));
    return this.#change(() => {
      return this.#controller.saveWidget(this.#pageId, candidate, this.#token, 'update');
    });
  }
}
