import { showCmsModal } from './modal-dialog.js';
import { placeholderPickerCss } from './placeholder-picker.js';
import { isValidName } from './fhem-client.js';
// Gemeinsamer Dialog zum Suchen eines Devices (Name, Alias, Typ, Raum); liefert den Eintrag aus listAllDevices() oder null.
const MAX_ROWS = 200;
const COLUMNS = [
  { key: 'name', label: 'Device' },
  { key: 'alias', label: 'Alias' },
  { key: 'type', label: 'Typ' },
  { key: 'room', label: 'Raum' },
  { key: 'parent', label: 'Kanal von' },
];

const STYLE = `
  .cms-dp-dialog { border: 1px solid var(--cms-border, #43564a); border-radius: 1rem; background: var(--cms-surface, #202e27); color: var(--cms-text, #edf4ef);
    padding: 1.25rem; width: min(94vw, 32rem); max-height: 94vh; overflow: auto; font: inherit; }
  .cms-dp-dialog::backdrop { background: var(--cms-backdrop, rgb(0 0 0 / 0.6)); }
  .cms-dp-dialog * { box-sizing: border-box; }
  .cms-dp-dialog [hidden] { display:none !important; }
  .cms-dp-dialog form { display: grid; gap: 0.75rem; }
  .cms-dp-dialog h3 { margin: 0; font-size: 1.1rem; }
  .cms-dp-dialog input { font: inherit; color: inherit; background: var(--cms-bg, #17211d); border: 1px solid var(--cms-border, #43564a);
    border-radius: 0.5rem; padding: 0.4rem 0.5rem; width: 100%; }
  .cms-dp-dialog .list { max-height: 50vh; overflow: auto; border: 1px solid var(--cms-border, #43564a); border-radius: 0.5rem; background: var(--cms-bg, #17211d); }
  .cms-dp-dialog table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 0.85rem; }
  .cms-dp-dialog th, .cms-dp-dialog td { padding: 0.3rem; text-align: left; overflow-wrap: anywhere; }
  .cms-dp-dialog th { vertical-align: top; }
  .cms-dp-dialog thead { position: sticky; top: 0; background: var(--cms-surface, #202e27); z-index: 1; }
  .cms-dp-dialog .filters input { padding: 0.25rem; min-width: 0; font-size: 0.8rem; }
  .cms-dp-dialog tbody tr { cursor: pointer; border-top: 1px solid var(--cms-border, #43564a); }
  .cms-dp-dialog tbody tr:hover, .cms-dp-dialog tbody tr:focus-within { background: var(--cms-surface-active, #3d5a49); }
  .cms-dp-dialog .list button { display: block; width: 100%; min-height: 48px; text-align: left; border: 0; border-radius: 0;
    background: none; padding: 0; font-size: inherit; overflow-wrap: anywhere; }
  .cms-dp-dialog button { font: inherit; color: inherit; cursor: pointer; border: 1px solid var(--cms-border, #43564a);
    border-radius: 0.5rem; background: var(--cms-surface-raised, #2a3b32); padding: 0.35rem 0.7rem; }
  .cms-dp-dialog input:focus-visible { outline: 2px solid var(--cms-accent, #8fd0a8); outline-offset: 2px; }
  .cms-dp-dialog .hint { margin: 0; color: var(--cms-muted, #a5c9b2); font-size: 0.8rem; }
  .cms-dp-dialog .actions { display: flex; justify-content: flex-end; }
  .cms-dp-dialog[data-source-picker] { width:min(94vw, 64rem); }
  .cms-dp-dialog .source-columns { display:grid; grid-template-columns:minmax(0, 1.4fr) minmax(14rem, 1fr); gap:1rem; }
  .cms-dp-dialog .source-column { display:grid; align-content:start; gap:.5rem; min-width:0; }
  .cms-dp-dialog .source-values { max-height:50vh; overflow:auto; border:1px solid var(--cms-border,#43564a); }
  .cms-dp-dialog .source-values button { display:block; width:100%; min-height:48px; text-align:left; border:0;
    border-radius:0; background:none; overflow-wrap:anywhere; }
  .cms-dp-dialog .source-values button[aria-selected="true"], .cms-dp-dialog tr[data-selected] {
    background:var(--cms-surface-active,#3d5a49); }
  .cms-dp-dialog .source-warning { min-height:1.2em; color:var(--cms-muted,#a5c9b2); }
  @media (max-width:700px) { .cms-dp-dialog .source-columns { grid-template-columns:minmax(0, 1fr); }
    .cms-dp-dialog .list, .cms-dp-dialog .source-values { max-height:25vh; } }
`;

export function openDevicePicker({ services, title = 'Device auswählen', accept = () => true, signal, classify, loadCandidates,
  source = null, acceptValue = () => true }) {
  if (signal?.aborted) return Promise.resolve(null);
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'cms-dp-dialog cms-ph-dialog';
    dialog.toggleAttribute('data-source-picker', Boolean(source));
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = `
      <style>${placeholderPickerCss}${STYLE}</style>
      <form method="dialog" novalidate>
        <h3></h3>
        <div class="source-columns" data-columns>
        <div class="source-column">
        <input type="search" data-search autocomplete="off" spellcheck="false" placeholder="In allen Spalten suchen" aria-label="Devices durchsuchen">
        <div class="list" role="listbox" data-list aria-label="Devices">
          <table aria-label="Devices">
            <thead>
              <tr>${COLUMNS.map(column => `<th scope="col">${column.label}</th>`).join('')}</tr>
              <tr class="filters">${COLUMNS.map(column => `<th><input type="search" data-filter="${column.key}" placeholder="Filter" autocomplete="off" aria-label="${column.label} filtern"></th>`).join('')}</tr>
            </thead>
            <tbody data-rows></tbody>
          </table>
        </div>
        <p class="hint" data-info></p>
        </div>
        <div class="source-column" data-source-column hidden>
          <p class="hint" data-selected-device></p>
          <label><span data-source-label></span><input data-source-value autocomplete="off" spellcheck="false"></label>
          <div class="source-values" role="listbox" data-source-values></div>
          <p class="hint" data-source-info></p>
          <p class="source-warning" data-source-warning role="status"></p>
        </div>
        </div>
        <div class="actions"><button type="button" data-cancel>Abbrechen</button>
          <button type="submit" data-source-confirm hidden>Übernehmen</button></div>
      </form>`;
    dialog.querySelector('h3').textContent = title;
    const $ = (selector) => dialog.querySelector(selector);
    let devices = [];
    let selectedDevice = null;
    let selectedValue = source?.value || '';
    let sourceResult = null;
    let sourceLoading = false;
    let sourceLoadError = '';
    let sourceRequest = 0;
    let done = false;
    const classifications = new Map();
    const sourceCache = new Map();
    const errors = new Map();
    let remaining = 0;
    let warning = '';
    const candidateAbort = new AbortController();
    $('[data-columns]').style.gridTemplateColumns = source ? '' : 'minmax(0, 1fr)';
    $('[data-source-column]').hidden = !source;
    $('[data-source-confirm]').hidden = !source;
    if (source) {
      $('[data-source-label]').textContent = source.kind === 'command' ? 'Set-Befehl' : 'Reading';
      $('[data-source-value]').setAttribute('aria-label', source.kind === 'command' ? 'Set-Befehl suchen' : 'Reading suchen');
      $('[data-source-value]').value = selectedValue;
    }

    const sourceValues = () => {
      if (!selectedDevice) return [];
      if (source.loadValues) return sourceCache.get(selectedDevice.name)?.values || [];
      if (source.kind === 'reading') return Object.entries(selectedDevice.readings || {})
        .filter(([name]) => isValidName(name)).map(([name,value]) => ({name,
          detail:String(value ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 160)}));
      const entries = [];
      const pattern = /(?:^|\s)([A-Za-z0-9_.-]{1,128})(?::([^\s]+)|\s+\(([^)]*)\))?(?=\s|$)/g;
      for (const match of String(selectedDevice.sets || '').matchAll(pattern)) {
        if (isValidName(match[1]) && acceptValue(match[1], selectedDevice)
          && !entries.some(entry => entry.name === match[1])) {
          entries.push({name:match[1],detail:(match[2] || match[3] || '').slice(0, 160)});
        }
      }
      return entries;
    };

    const loadSourceValues = async (device) => {
      const request = ++sourceRequest;
      const cached = sourceCache.get(device.name);
      if (cached) {
        sourceResult = cached.result;
        sourceLoadError = '';
        sourceLoading = false;
        renderSource();
        return;
      }
      sourceResult = null;
      sourceLoadError = '';
      sourceLoading = true;
      renderSource();
      try {
        const result = await source.loadValues(device, candidateAbort.signal);
        if (done || request !== sourceRequest) return;
        const rawValues = Array.isArray(result) ? result : result?.values;
        if (!Array.isArray(rawValues)) throw new Error('Quellenwerte sind ungültig');
        const values = rawValues.flatMap(item => {
          const entry = typeof item === 'string' ? {name:item,detail:''} : item;
          return entry && isValidName(entry.name) ? [{name:entry.name,
            detail:String(entry.detail ?? '').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,160)}] : [];
        });
        sourceResult = Array.isArray(result) ? result : result.result ?? result;
        sourceCache.set(device.name,{values,result:sourceResult});
        sourceLoading = false;
        renderSource();
      } catch (error) {
        if (done || request !== sourceRequest) return;
        sourceLoadError = error?.message || 'Quellenwerte konnten nicht geladen werden';
        sourceLoading = false;
        renderSource();
      }
    };

    const renderSource = () => {
      if (!source) return;
      $('[data-selected-device]').textContent = selectedDevice
        ? `Device: ${selectedDevice.name}${selectedDevice.alias && selectedDevice.alias !== selectedDevice.name
          ? ` · ${selectedDevice.alias}` : ''}` : 'Kein Device gewählt';
      if (sourceLoading || sourceLoadError) {
        $('[data-source-values]').replaceChildren();
        $('[data-source-info]').textContent = sourceLoading ? 'Werte werden geladen …'
          : `Werte konnten nicht geladen werden: ${sourceLoadError}`;
        $('[data-source-warning]').textContent = '';
        $('[data-source-confirm]').disabled = true;
        return;
      }
      const values = sourceValues();
      const query = $('[data-source-value]').value.trim().toLowerCase();
      const matches = values.filter(item => `${item.name} ${item.detail}`.toLowerCase().includes(query))
        .sort((left, right) => left.name.localeCompare(right.name, 'de'));
      const shown = matches.slice(0, MAX_ROWS * 3);
      $('[data-source-values]').replaceChildren(...shown.map(item => {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', String(item.name === selectedValue));
        button.textContent = item.detail ? `${item.name} · ${item.detail}` : item.name;
        button.addEventListener('click', () => {
          selectedValue = item.name;
          $('[data-source-value]').value = item.name;
          renderSource();
        });
        return button;
      }));
      $('[data-source-info]').textContent = matches.length > shown.length
        ? `${shown.length} von ${matches.length} Treffern, Suche weiter einschränken` : `${matches.length} Treffer`;
      const found = values.some(item => item.name === selectedValue);
      const missingAllowed = source.kind === 'reading' && source.allowUnknownReading === true;
      const valid = selectedDevice && isValidName(selectedValue) && (found || missingAllowed);
      $('[data-source-confirm]').disabled = !valid;
      $('[data-source-warning]').textContent = selectedDevice && selectedValue && !found
        ? missingAllowed ? 'Dieses Reading ist derzeit nicht vorhanden.' : 'Dieser Set-Befehl wird nicht angeboten.' : '';
    };

    const finish = (value) => {
      if (done) {
        return;
      }
      done = true;
      candidateAbort.abort();
      signal?.removeEventListener('abort', abort);
      if (dialog.open) {
        dialog.close();
      }
      dialog.remove();
      resolve(value);
    };
    const abort = () => finish(null);
    signal?.addEventListener('abort', abort, { once: true });

    const render = () => {
      const terms = $('[data-search]').value.toLowerCase().split(/\s+/).filter(Boolean);
      const filters = COLUMNS.map(column => ({
        key: column.key,
        terms: $(`[data-filter="${column.key}"]`).value.toLowerCase().split(/\s+/).filter(Boolean),
      })).filter(filter => filter.terms.length);
      const matches = devices.filter((device) => {
        const haystack = [device.name, device.alias, device.type, device.room, device.parent].join(' ').toLowerCase();
        return accept(device) && (!(classify || loadCandidates) || classifications.get(device.name) === true)
          && terms.every((term) => haystack.includes(term))
          && filters.every(filter => filter.terms.every(term =>
            String(device[filter.key] ?? '').toLowerCase().includes(term)));
      });
      const ordered = source && selectedDevice && matches.includes(selectedDevice)
        ? [selectedDevice, ...matches.filter(device => device !== selectedDevice)] : matches;
      const shown = ordered.slice(0, MAX_ROWS);
      $('[data-rows]').replaceChildren(...shown.map((device) => {
        const row = document.createElement('tr');
        for (const column of COLUMNS) {
          const cell = document.createElement('td');
          if (column.key === 'name') {
            const button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('role', 'option');
            button.textContent = String(device.name ?? '');
            cell.append(button);
          } else {
            cell.textContent = String(device[column.key] ?? '');
          }
          row.append(cell);
        }
        row.toggleAttribute('data-selected', selectedDevice?.name === device.name);
        row.addEventListener('click', () => {
          if (!source) return finish(device);
          if (selectedDevice?.name !== device.name) {
            selectedDevice = device;
            selectedValue = '';
            $('[data-source-value]').value = '';
            sourceResult = null;
          }
          render();
          if (source?.loadValues) void loadSourceValues(selectedDevice);
          else renderSource();
          $('[data-source-value]').focus();
        });
        return row;
      }));
      $('[data-info]').textContent = matches.length === 0
        ? 'Keine passenden Devices gefunden'
        : matches.length > shown.length
          ? `${shown.length} von ${matches.length} Treffern, Suche weiter einschränken`
          : `${matches.length} Devices`;
      if (remaining) $('[data-info]').textContent += ` · ${remaining} Logprüfungen ausstehend`;
      if (warning) $('[data-info]').textContent += ` · ${warning}`;
      if (errors.size) {
        const [name, error] = errors.entries().next().value;
        $('[data-info]').textContent += ` · ${errors.size} Logprüfungen fehlgeschlagen (${name}: ${error})`;
      }
    };

    $('[data-search]').addEventListener('input', render);
    for (const filter of dialog.querySelectorAll('[data-filter]')) filter.addEventListener('input', render);
    $('[data-cancel]').addEventListener('click', () => finish(null));
    $('[data-source-value]').addEventListener('input', event => {
      selectedValue = event.currentTarget.value.trim();
      renderSource();
    });
    $('form').addEventListener('submit', (event) => {
      event.preventDefault();
      if (!source || $('[data-source-confirm]').disabled) return;
      finish({device:selectedDevice.name, deviceInfo:selectedDevice, valueResult:sourceResult,
        [source.kind === 'command' ? 'command' : 'reading']:selectedValue});
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      }
    });
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
    document.body.append(dialog);
    showCmsModal(dialog);
    $('[data-search]').focus();
    $('[data-info]').textContent = 'Geräteliste wird geladen …';
    services.listAllDevices().then((list) => {
      if (done) return;
      devices = list;
      if (source?.device) selectedDevice = devices.find(device => device.name === source.device) || null;
      if (loadCandidates) {
        remaining = 1;
        loadCandidates(candidateAbort.signal).then(result => {
          if (done) return;
          const names = new Set(result.devices);
          for (const device of devices) classifications.set(device.name, names.has(device.name));
          warning = result.warnings.join(' ');
          remaining = 0;
          render();
        }, error => {
          if (done) return;
          errors.set('Log-Cache', error.message || String(error));
          remaining = 0;
          render();
        });
      } else if (classify) {
        const candidates = devices.filter(accept);
        remaining = candidates.length;
        let next = 0;
        const worker = async () => {
          while (!done && next < candidates.length) {
            const device = candidates[next++];
            try {
              const logged = await classify(device);
              if (!done) classifications.set(device.name, logged === true);
            } catch (error) {
              if (!done) errors.set(device.name, error.message || String(error));
            }
            if (!done) {
              remaining--;
              render();
            }
          }
        };
        void worker();
        void worker();
      }
      render();
      if (source?.loadValues && selectedDevice) void loadSourceValues(selectedDevice);
      else renderSource();
    }, (error) => {
      if (done) return;
      $('[data-info]').textContent = `Geräteliste nicht verfügbar: ${error.message || 'Fehler'}`;
    });
  });
}
