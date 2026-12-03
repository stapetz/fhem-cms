import { LitElement, css, html } from '../js/fcui-runtime.js';
import { duplicateWidgetSubtree, moveWidgetSubtree, removeWidgetSubtree } from '../js/widget-tree-operations.js';
import { createWidgetTree, widgetSlots } from '../js/widget-tree.js';
import { mountWidgetTreePreview } from '../js/widget-tree-preview.js';
import { isValidName } from '../js/fhem-client.js';

const imageId = 'a'.repeat(32);
const secondImageId = 'b'.repeat(32);
const escapeHtml = value => String(value).replace(/[&<>"]/g, character => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',
})[character]);
const asset = (id, name) => ({id, name, folder:'root', image:true, bytes:1, href:`media/${id}.png`});
const catalog = {
  token:'f'.repeat(64), folders:[], assets:[asset(imageId,'workbench-1.png'),asset(secondImageId,'workbench-2.png')],
  totalBytes:2, policy:{types:{png:true},imageBytes:10,documentBytes:10,totalBytes:100},
};
const demoWidgets = () => [
  {id:'home',type:'fhem-container',title:'Wohnbereich'},
  {id:'details',type:'fhem-container',title:'Details',placement:{parent:'home',slot:'content',order:0}},
  {id:'readings',type:'fhem-container',title:'Messwerte',placement:{parent:'details',slot:'content',order:0}},
  {id:'welcome',type:'text',title:'Willkommen',html:'<p>Text, Bilder und Messwerte lassen sich hier verschachteln.</p>',
    placement:{parent:'readings',slot:'content',order:0}},
  {id:'temperature',type:'fhem-value',title:'Temperatur',device:'DemoSensor',reading:'temperature',unit:'°C',
    placement:{parent:'readings',slot:'content',order:1}},
  {id:'gallery',type:'fhem-slideshow',title:'Bilder',placement:{parent:'home',slot:'footer',order:0},
    source:{mode:'files',ids:[imageId,secondImageId],order:'manual'},fit:'contain',background:'transparent',
    autoplay:true,interval:3,transition:'none',arrows:true,dots:true,
    responsive:{phonePortrait:{order:0}}},
  {id:'note',type:'text',title:'Eigenständiger Hinweis',html:'<p>Ein zweiter Wurzelbereich.</p>',placement:{order:1}},
];
const snapshots = widgets => {
  const devices = new Map();
  for (const widget of widgets) {
    if (widget.type !== 'fhem-value' || !isValidName(widget.device) || !isValidName(widget.reading)) continue;
    if (!devices.has(widget.device)) devices.set(widget.device,{});
    devices.get(widget.device)[widget.reading] = '21.4';
  }
  return new Map([...devices].map(([name,readings]) => [name,[{name,readings}]]));
};

export class FHEMCMSWidgetTreeWorkbench extends LitElement {
  static properties = {
    widgets:{state:true}, selectedId:{state:true}, phonePortrait:{state:true},
    newType:{state:true}, newTitle:{state:true}, targetId:{state:true},
    targetSlot:{state:true}, targetOrder:{state:true}, hiddenOnPhone:{state:true},
    valueDevice:{state:true}, valueReading:{state:true}, valueUnit:{state:true},
    status:{state:true}, statusError:{state:true}, configText:{state:true},
  };

  static styles = css`
    :host { display:block; color:var(--cms-text,inherit); font-family:var(--cms-font,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif); }
    * { box-sizing:border-box; }
    .shell { display:grid; gap:16px; }
    .intro, .panel, .preview, .json-panel { min-width:0; border:1px solid var(--cms-frame,#7f8c84);
      border-radius:18px; padding:16px; background:var(--cms-surface,#202e27); }
    h1, h2, p { margin:0; }
    h1 { font-size:1.35rem; }
    h2 { font-size:1rem; margin-bottom:12px; }
    .intro p, .hint { margin-top:8px; line-height:1.5; opacity:.82; }
    .workspace { display:grid; grid-template-columns:minmax(260px,.9fr) minmax(0,1.4fr); gap:16px; align-items:start; }
    .controls { display:grid; gap:16px; }
    .field-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
    label { display:grid; gap:5px; font-size:.9rem; }
    input, select, button { min-width:0; min-height:48px; border:1px solid var(--cms-frame,#7f8c84);
      border-radius:10px; padding:8px 10px; color:inherit; background:var(--cms-input,#17231e); font:inherit; }
    input[type="checkbox"] { width:22px; min-height:22px; accent-color:var(--cms-accent,#64d2ff); }
    .check { display:flex; align-items:center; gap:10px; min-height:48px; }
    button { cursor:pointer; font-weight:600; }
    button:hover:not(:disabled) { border-color:var(--cms-accent,#64d2ff); }
    button:focus-visible, select:focus-visible, input:focus-visible { outline:3px solid var(--cms-accent,#64d2ff); outline-offset:2px; }
    button:disabled { opacity:.5; cursor:not-allowed; }
    .actions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-top:12px; }
    .actions .wide { grid-column:1/-1; }
    .tree { display:grid; gap:4px; max-height:290px; overflow:auto; }
    .tree button { text-align:left; overflow-wrap:anywhere; }
    .tree button[aria-pressed="true"] { border-color:var(--cms-accent,#64d2ff); background:color-mix(in srgb,var(--cms-accent,#64d2ff) 14%,var(--cms-input,#17231e)); }
    .preview-head { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:12px; }
    .preview-head h2 { margin:0; }
    .preview-frame { width:100%; min-height:360px; overflow:auto; border-radius:12px;
      padding:12px; background:var(--cms-preview-background,#111915); }
    #preview { width:100%; min-height:330px; }
    .notice { min-height:1.5em; margin-top:10px; }
    .notice[data-error] { color:var(--cms-danger,#ff6961); }
    textarea { width:100%; min-height:170px; resize:vertical; border:1px solid var(--cms-frame,#7f8c84);
      border-radius:10px; padding:10px; color:inherit; background:var(--cms-input,#17231e);
      font:12px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace; }
    .json-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:8px; }
    .json-actions button { min-width:140px; }
    @media (max-width:760px) {
      .workspace { grid-template-columns:minmax(0,1fr); }
      .field-grid { grid-template-columns:minmax(0,1fr); }
      .preview-frame { min-height:280px; }
    }
  `;

  #mount = null;
  #nextId = 1;

  constructor() {
    super();
    this.widgets = demoWidgets();
    this.selectedId = 'home';
    this.phonePortrait = false;
    this.newType = 'text';
    this.newTitle = 'Neues Widget';
    this.targetId = '';
    this.targetSlot = 'content';
    this.targetOrder = 0;
    this.hiddenOnPhone = false;
    this.status = 'Nur lokale Vorschau: Es wird nichts an FHEM oder CMS-Konfigurationen geschrieben.';
    this.statusError = false;
    this.configText = JSON.stringify(this.widgets,null,2);
  }

  firstUpdated() {
    this.#mountPreview();
    this.#syncSelection();
  }

  updated(changed) {
    if (changed.has('widgets')) {
      this.#mountPreview();
      this.configText = JSON.stringify(this.widgets,null,2);
      this.#syncSelection();
    }
    if (changed.has('phonePortrait')) this.#mount?.setPhonePortrait(this.phonePortrait);
  }

  disconnectedCallback() {
    this.#mount?.destroy();
    this.#mount = null;
    super.disconnectedCallback();
  }

  #mountPreview() {
    this.#mount?.destroy();
    this.#mount = null;
    const root = this.renderRoot.querySelector('#preview');
    if (!root) return;
    const services = {
      listSlideshowAssets:async () => structuredClone(catalog),
      setCommand:async () => { throw new Error('Die Testvorschau sendet keine FHEM-Befehle.'); },
      saveWidget:async () => { throw new Error('Die Testvorschau speichert keine CMS-Daten.'); },
    };
    this.#mount = mountWidgetTreePreview(root,this.widgets,services,snapshots(this.widgets));
    this.#mount.setPhonePortrait(this.phonePortrait);
  }

  #syncSelection() {
    const selected = this.widgets.find(widget => widget.id === this.selectedId);
    if (!selected) {
      this.selectedId = this.widgets[0]?.id || '';
      return;
    }
    this.valueDevice = selected.device || '';
    this.valueReading = selected.reading || '';
    this.valueUnit = selected.unit || '';
    this.hiddenOnPhone = selected.responsive?.phonePortrait?.hidden === true;
    const tree = createWidgetTree(this.widgets);
    const roots = tree.roots(false).map(node => node.widget.id);
    this.targetId = selected.placement?.parent || '';
    this.targetSlot = selected.placement?.slot || 'content';
    this.targetOrder = selected.placement?.order ?? roots.indexOf(selected.id);
  }

  #selected() {
    const widget = this.widgets.find(entry => entry.id === this.selectedId);
    if (!widget) throw new Error('Bitte zuerst ein Widget auswählen.');
    return widget;
  }

  #run(label, operation) {
    try {
      const result = operation();
      const widgets = Array.isArray(result) ? result : result.widgets;
      createWidgetTree(widgets);
      this.widgets = widgets;
      this.status = `${label} – nur in der lokalen Vorschau; noch nicht gespeichert.`;
      this.statusError = false;
      if (!widgets.some(widget => widget.id === this.selectedId)) this.selectedId = widgets[0]?.id || '';
    } catch (error) {
      this.status = error.message || String(error);
      this.statusError = true;
    }
  }

  #targetPlacement() {
    const order = Number(this.targetOrder);
    if (!Number.isInteger(order) || order < 0 || order > 1000000) {
      throw new Error('Reihenfolge muss eine ganze Zahl zwischen 0 und 1000000 sein.');
    }
    return this.targetId
      ? {parent:this.targetId,slot:this.targetSlot,order}
      : {order};
  }

  #treeRows() {
    const tree = createWidgetTree(this.widgets);
    const rows = [];
    const visit = (node, depth, area) => {
      rows.push({id:node.widget.id,depth,area,type:node.widget.type});
      for (const slot of node.slots.keys()) {
        for (const child of tree.children(node.widget.id,slot)) {
          visit(child,depth+1,slot);
        }
      }
    };
    for (const node of tree.roots(false)) visit(node,0,'Seitenwurzel');
    return rows;
  }

  #setPhoneVisibility(event) {
    const hidden = event.currentTarget.checked;
    this.#run('Phone-Sichtbarkeit geändert',() => {
      const widgets = structuredClone(this.widgets);
      const widget = widgets.find(entry => entry.id === this.selectedId);
      const responsive = widget.responsive || {};
      const phone = responsive.phonePortrait || {};
      if (hidden) phone.hidden = true;
      else delete phone.hidden;
      if (Object.keys(phone).length) responsive.phonePortrait = phone;
      else delete responsive.phonePortrait;
      if (Object.keys(responsive).length) widget.responsive = responsive;
      else delete widget.responsive;
      return widgets;
    });
  }

  #applyValueBinding() {
    const device = this.valueDevice.trim();
    const reading = this.valueReading.trim();
    const unit = this.valueUnit.trim();
    if (!isValidName(device)) {
      this.status = 'Bitte ein gültiges FHEM-Device angeben.';
      this.statusError = true;
      return;
    }
    if (!isValidName(reading)) {
      this.status = 'Bitte ein gültiges FHEM-Reading angeben.';
      this.statusError = true;
      return;
    }
    if (unit.length > 16 || /[\u0000-\u001f\u007f]/.test(unit)) {
      this.status = 'Die Einheit ist ungültig (max. 16 Zeichen, keine Steuerzeichen).';
      this.statusError = true;
      return;
    }
    this.#run('Messwertbindung geändert',() => {
      const widgets = structuredClone(this.widgets);
      const widget = widgets.find(entry => entry.id === this.selectedId);
      if (!widget || widget.type !== 'fhem-value') throw new Error('Bitte ein Messwert-Widget auswählen.');
      widget.device = device;
      widget.reading = reading;
      if (unit) widget.unit = unit;
      else delete widget.unit;
      return widgets;
    });
  }

  #addWidget() {
    this.#run('Widget hinzugefügt',() => {
      const widgets = structuredClone(this.widgets);
      let id;
      const used = new Set(widgets.map(widget => widget.id));
      do { id = `test-widget-${this.#nextId++}`; } while (used.has(id));
      const type = this.newType;
      const order = Number(this.targetOrder);
      const placement = this.targetId
        ? {parent:this.targetId,slot:this.targetSlot,order}
        : {order};
      const common = {id,type,title:this.newTitle.trim() || id,placement};
      if (type === 'fhem-container') common.showTitle = true;
      if (type === 'text') common.html = `<p>${escapeHtml(this.newTitle.trim() || 'Neues Widget')}</p>`;
      if (type === 'fhem-value') Object.assign(common,{device:'DemoSensor',reading:'temperature',unit:'°C'});
      if (type === 'fhem-slideshow') Object.assign(common,{
        source:{mode:'files',ids:[imageId,secondImageId],order:'manual'},
        fit:'contain',background:'transparent',autoplay:true,interval:3,transition:'none',arrows:true,dots:true,
      });
      widgets.push(common);
      createWidgetTree(widgets);
      this.selectedId = id;
      return widgets;
    });
  }

  #applyPlacement() {
    const id = this.selectedId;
    this.#run('Teilbaum verschoben',() => moveWidgetSubtree(this.widgets,id,this.#targetPlacement()));
  }

  #duplicate() {
    const selected = this.#selected();
    const placement = selected.placement ? structuredClone(selected.placement) : {order:Number(this.targetOrder)+1};
    this.#run('Teilbaum kopiert',() => {
      const result = duplicateWidgetSubtree(this.widgets,this.selectedId,placement);
      this.selectedId = result.rootId;
      return result;
    });
  }

  #delete() {
    const id = this.selectedId;
    this.#run('Teilbaum gelöscht',() => removeWidgetSubtree(this.widgets,id));
  }

  #import(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 1048576) {
      this.status = 'JSON-Datei ist größer als 1 MiB.';
      this.statusError = true;
      input.value = '';
      return;
    }
    file.text().then(text => {
      try {
        const widgets = JSON.parse(text);
        createWidgetTree(widgets);
        this.widgets = widgets;
        this.selectedId = createWidgetTree(widgets).roots(false)[0]?.widget.id || '';
        this.status = 'Widgetregister geprüft und lokal geladen; nicht in FHEM gespeichert.';
        this.statusError = false;
      } catch (error) {
        this.status = `JSON konnte nicht übernommen werden: ${error.message || error}`;
        this.statusError = true;
      }
    }).catch(error => {
      this.status = `Datei konnte nicht gelesen werden: ${error.message || error}`;
      this.statusError = true;
    }).finally(() => { input.value = ''; });
  }

  #export() {
    const blob = new Blob([JSON.stringify(this.widgets,null,2)],{type:'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fhem-cms-widget-tree-test.json';
    link.click();
    URL.revokeObjectURL(url);
    this.status = 'Geprüftes Widgetregister heruntergeladen; keine CMS-Konfiguration geändert.';
    this.statusError = false;
  }

  render() {
    const selected = this.widgets.find(widget => widget.id === this.selectedId);
    const rows = this.#treeRows();
    const containers = this.widgets.filter(widget => widget.type === 'fhem-container');
    const slots = this.targetId ? widgetSlots(containers.find(widget => widget.id === this.targetId)?.type) : [];
    return html`
      <main class="shell">
        <header class="intro">
          <h1>Widget-Verbund – Testwerkstatt</h1>
          <p>Hier kannst du Widgets verschachteln, verschieben, kopieren und entfernen und die Phone-Hochformatansicht testen.</p>
          <p><strong>Sicherer Prototyp:</strong> arbeitet nur im Browsergedächtnis. Kein FHEM-Befehl, keine Speicherung, kein bestehendes CMS wird verändert.</p>
        </header>
        <div class="workspace">
          <section class="controls">
            <section class="panel" aria-labelledby="tree-title">
              <h2 id="tree-title">Widget-Struktur</h2>
              <div class="tree" role="tree" aria-label="Widget-Hierarchie">
                ${rows.map(row => html`<button type="button" role="treeitem"
                  aria-level=${row.depth+1} aria-pressed=${row.id === this.selectedId}
                  style=${`margin-inline-start:${Math.min(row.depth,12)*14}px`}
                  @click=${() => { this.selectedId = row.id; this.#syncSelection(); }}>
                  ${row.area !== 'Seitenwurzel' ? `${row.area} · ` : ''}${row.id} <small>(${row.type})</small>
                </button>`)}
                ${rows.length ? '' : html`<p>Keine Widgets. Füge ein neues hinzu.</p>`}
              </div>
            </section>
            <section class="panel" aria-labelledby="edit-title">
              <h2 id="edit-title">Auswahl bearbeiten</h2>
              <div class="field-grid">
                <label>Ausgewähltes Widget
                  <select aria-label="Ausgewähltes Widget" .value=${this.selectedId}
                    @change=${event => { this.selectedId = event.currentTarget.value; this.#syncSelection(); }}>
                    ${this.widgets.map(widget => html`<option value=${widget.id}>${widget.id} · ${widget.type}</option>`)}
                  </select>
                </label>
                <label>Übergeordneter Bereich
                  <select aria-label="Übergeordneter Bereich" .value=${this.targetId}
                    @change=${event => { this.targetId = event.currentTarget.value; this.targetSlot = 'content'; this.requestUpdate(); }}>
                    <option value="">Seitenwurzel</option>
                    ${containers.filter(widget => widget.id !== this.selectedId)
                      .map(widget => html`<option value=${widget.id}>${widget.title || widget.id}</option>`)}
                  </select>
                </label>
                ${this.targetId ? html`<label>Inhaltsfläche
                  <select aria-label="Inhaltsfläche" .value=${this.targetSlot}
                    @change=${event => { this.targetSlot = event.currentTarget.value; }}>
                    ${slots.map(slot => html`<option value=${slot.id}>${slot.label}</option>`)}
                  </select>
                </label>` : ''}
                <label>Geschwisterreihenfolge
                  <input aria-label="Geschwisterreihenfolge" type="number" min="0" max="1000000"
                    .value=${String(this.targetOrder)} @input=${event => { this.targetOrder = event.currentTarget.value; }}>
                </label>
                <label class="check">
                  <input aria-label="Im Phone-Hochformat ausblenden" type="checkbox"
                    .checked=${this.hiddenOnPhone} @change=${event => this.#setPhoneVisibility(event)}>
                  Im Phone-Hochformat ausblenden
                </label>
              </div>
              ${selected?.type === 'fhem-value' ? html`
                <div class="field-grid">
                  <label>FHEM-Device
                    <input aria-label="Messwert-Device" maxlength="128" autocomplete="off"
                      .value=${this.valueDevice}
                      @input=${event => { this.valueDevice = event.currentTarget.value; }}>
                  </label>
                  <label>Reading
                    <input aria-label="Messwert-Reading" maxlength="128" autocomplete="off"
                      .value=${this.valueReading}
                      @input=${event => { this.valueReading = event.currentTarget.value; }}>
                  </label>
                  <label>Einheit (optional)
                    <input aria-label="Messwert-Einheit" maxlength="16" autocomplete="off"
                      .value=${this.valueUnit}
                      @input=${event => { this.valueUnit = event.currentTarget.value; }}>
                  </label>
                </div>
                <p class="hint">Die Vorschau simuliert für gültige Bindungen den Beispielwert 21,4. Es werden keine FHEM-Geräte abgefragt.</p>
                <div class="actions">
                  <button type="button" class="wide" @click=${() => this.#applyValueBinding()}>
                    Wertebindung übernehmen
                  </button>
                </div>
              ` : ''}
              <div class="actions">
                <button type="button" ?disabled=${!selected} @click=${() => this.#applyPlacement()}>Verschieben</button>
                <button type="button" ?disabled=${!selected} @click=${() => this.#duplicate()}>Teilbaum kopieren</button>
                <button type="button" ?disabled=${!selected} @click=${() => this.#delete()}>Teilbaum löschen</button>
              </div>
            </section>
            <section class="panel" aria-labelledby="add-title">
              <h2 id="add-title">Widget hinzufügen</h2>
              <div class="field-grid">
                <label>Widgettyp
                  <select aria-label="Neuer Widgettyp" .value=${this.newType}
                    @change=${event => { this.newType = event.currentTarget.value; }}>
                    <option value="fhem-container">Container</option>
                    <option value="text">Text</option>
                    <option value="fhem-value">Messwert</option>
                    <option value="fhem-slideshow">Bildergalerie</option>
                  </select>
                </label>
                <label>Titel/Text
                  <input aria-label="Titel des neuen Widgets" .value=${this.newTitle}
                    @input=${event => { this.newTitle = event.currentTarget.value; }}>
                </label>
              </div>
              <div class="actions"><button type="button" class="wide" @click=${() => this.#addWidget()}>
                Widget im ausgewählten Ziel hinzufügen
              </button></div>
            </section>
            <p class="notice" role="status" aria-live="polite" ?data-error=${this.statusError}>${this.status}</p>
          </section>
          <section class="preview" aria-labelledby="preview-title">
            <div class="preview-head">
              <h2 id="preview-title">Echte Widget-Vorschau</h2>
              <label class="check"><input aria-label="Phone-Hochformatvorschau" type="checkbox"
                .checked=${this.phonePortrait}
                @change=${event => { this.phonePortrait = event.currentTarget.checked; }}>
                Phone-Hochformat
              </label>
            </div>
            <div class="preview-frame"><div id="preview"></div></div>
          </section>
        </div>
        <section class="json-panel" aria-labelledby="json-title">
          <h2 id="json-title">Lokales Widgetregister (JSON)</h2>
          <p class="hint">JSON kann in der Testwerkstatt geladen oder heruntergeladen werden. Es ist kein unterstütztes CMS-Speicherformat.</p>
          <textarea aria-label="Widgetregister JSON" readonly .value=${this.configText}></textarea>
          <div class="json-actions">
            <label>Datei mit Widgetregister laden <input aria-label="Widgetregister JSON-Datei"
              type="file" accept="application/json,.json" @change=${event => this.#import(event)}></label>
            <button type="button" @click=${() => this.#export()}>JSON herunterladen</button>
            <button type="button" @click=${() => { this.widgets = demoWidgets(); this.selectedId = 'home';
              this.status = 'Beispielstruktur wiederhergestellt.'; this.statusError = false; }}>Beispiel zurücksetzen</button>
          </div>
        </section>
      </main>`;
  }
}

customElements.define('cms-widget-tree-workbench',FHEMCMSWidgetTreeWorkbench);
