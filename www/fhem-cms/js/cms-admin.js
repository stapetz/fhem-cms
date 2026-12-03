import { showCmsModal } from './modal-dialog.js?v=admin-20261202-333';
import { installCloseStyles, styleCloseButton, requestWindowClose } from './close-button.js?v=admin-20261202-333';
import { FhemClient, isValidName } from './fhem-client.js?v=admin-20261202-333';
import { createSchema5Transport } from './fcui-schema5-transport.js?v=admin-20261202-333';
import { Schema5DraftController } from './fcui-schema5-draft.js?v=admin-20261202-333';
import { applyCmsAdminAppearance } from './cms-admin-link.js?v=admin-20261202-333';
import { ASSET_BLOCKED, validateAssetState } from './asset-contract.js?v=admin-20261202-333';

const CONFIG_LIMIT = 1048576;
const MiB = 1048576;

export function validateInventory(value) {
  if (!value || typeof value.token !== 'string' || !/^[0-9a-f]{64}$/.test(value.token) || !Array.isArray(value.items)
    || value.items.length > 500) throw new Error('Ungültiger CMS-Bestand');
  const names = new Set();
  for (const item of value.items) {
    if (!item || !isValidName(item.name) || names.has(item.name)
      || !['device', 'orphan'].includes(item.kind) || !Array.isArray(item.files)
      || (item.blocked !== null && typeof item.blocked !== 'string')
      || item.files.some(file => !file || typeof file.path !== 'string'
        || typeof file.directory !== 'boolean')) throw new Error('Ungültiger CMS-Eintrag');
    names.add(item.name);
  }
  return value;
}

export async function createCmsConfigurationSession(device, base) {
  if (!isValidName(device)) throw new Error('Ungültiger CMS-Device-Name');
  const client = new FhemClient(device, base);
  const schemaVersion = await client.getLayoutFormat();
  if (![5, 6, 7].includes(schemaVersion)
    || schemaVersion === 7 && !client.widgetTreeSupported) {
    throw new Error(`CMS ${device} verwendet Schema ${schemaVersion}; JSON-Import und -Export benötigen Schema 5 bis 7`);
  }
  const controller = new Schema5DraftController(createSchema5Transport(client));
  const state = await controller.reload();
  return { client, controller, schemaVersion, state };
}

export { requestWindowClose as requestAdminClose };

export class CmsAdminClient {
  constructor(base = new URL('../../', import.meta.url)) {
    this.base = new URL(base);
    this.endpoint = new URL(`${this.base.pathname.replace(/\/$/, '')}/fhemcms-admin`, this.base);
  }

  async request(payload = null, operation = null, parameters = {}) {
    const url = new URL(this.endpoint);
    url.searchParams.set('op', operation || (payload ? 'delete' : 'list'));
    for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, String(value));
    const options = { credentials: 'same-origin', cache: 'no-store' };
    if (payload) {
      const tokenResponse = await fetch(new URL(`${this.base.pathname.replace(/\/$/, '')}?XHR=1`, this.base),
        options);
      if (!tokenResponse.ok) throw new Error(`CSRF-Abfrage: HTTP ${tokenResponse.status}`);
      const token = tokenResponse.headers.get('X-FHEM-csrfToken');
      options.method = 'POST';
      options.body = new URLSearchParams({ payload: JSON.stringify(payload) });
      if (token) options.body.set('fwcsrf', token);
    }
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`CMS-Verwaltung: HTTP ${response.status}`);
    const result = await response.json();
    if (result.error) throw new Error(result.error);
    return result;
  }

  async inventory() { return validateInventory(await this.request()); }
  async assetAction(device, request) {
    if (!isValidName(device)) throw new Error('Ungültiger CMS-Device-Name');
    return new FhemClient(device, this.base).assetAction(request);
  }
  async cacheStatus() { return this.request(null, 'cache-status'); }
  async rebuildCache() { return this.request({}, 'cache-rebuild'); }
  async cacheContents(offset) {
    const result = await this.request(null, 'cache-contents', {offset});
    if (result?.status === 'pending') return result;
    if (!result || !Array.isArray(result.items) || result.items.length > 50
      || !Number.isInteger(result.total) || result.total < 0 || result.total > 20000
      || result.offset !== offset || !Array.isArray(result.warnings)
      || result.warnings.some(warning => typeof warning !== 'string')
      || result.items.some(item => !item || !isValidName(item.name)
        || (item.alias !== undefined && (typeof item.alias !== 'string' || /[\x00-\x1f\x7f]/.test(item.alias)))
        || !Array.isArray(item.readings) || item.readings.some(reading => !reading || !isValidName(reading.name)
          || !Array.isArray(reading.sources) || !reading.sources.length
          || reading.sources.some(source => !source || !['dblog', 'filelog'].includes(source.type)
            || (source.name !== undefined && !isValidName(source.name)))))) {
      throw new Error('Ungültiger Cache-Inhalt');
    }
    return result;
  }

  async remove(items, token) {
    const result = await this.request({ items, token, confirmation: 'DELETE' });
    if (!Array.isArray(result.results) || result.results.length !== items.length
      || result.results.some((entry, index) => entry?.name !== items[index].name
        || entry.kind !== items[index].kind || typeof entry.ok !== 'boolean'
        || typeof entry.message !== 'string')) throw new Error('Löschung nicht eindeutig bestätigt; Bestand erneut prüfen');
    return result.results;
  }
}

export async function mountCmsAdmin(root, client = new CmsAdminClient(),
  reload = () => root.ownerDocument.defaultView.location.reload(),
  browser = root.ownerDocument.defaultView,
  createSession = createCmsConfigurationSession) {
  const $ = selector => root.querySelector(selector);
  const status = $('#status');
  const dialog = $('#confirmation');
  const importDialog = $('#import-confirmation');
  const cacheDialog = $('#cache-dialog');
  const assetDialog = $('#asset-policy-dialog');
  let assetSession;
  let assetDirty = false;
  let cacheRequest = 0;
  let cacheOffset = 0;
  let inventory;
  let busy = false;
  let pendingImport;
  let selected = [];
  const element = (tag, text) => {
    const node = root.ownerDocument.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const choices = kind => [...root.querySelectorAll(`input[data-kind="${kind}"]:checked`)];
  const actions = () => {
    $('#refresh').disabled = busy;
    $('#cache-rebuild').disabled = busy;
    for (const kind of ['device', 'orphan']) {
      const count = choices(kind).length;
      $(`#delete-${kind}s`).disabled = busy || !count || count > 20;
    }
    for (const input of root.querySelectorAll('input[data-kind]')) input.disabled = busy || !!input.dataset.blocked;
    for (const button of root.querySelectorAll('button[data-config-action]')) button.disabled = busy || !!button.dataset.blocked;
    $('#asset-policy-fields').disabled = busy;
    for (const id of ['save', 'reload', 'cancel', 'close']) $(`#asset-policy-${id}`).disabled = busy;
    assetDialog.setAttribute('aria-busy', String(busy));
    status.setAttribute('aria-busy', String(busy));
  };
  const message = (text, error = false) => {
    status.textContent = text;
    status.toggleAttribute('data-error', error);
    status.setAttribute('aria-busy', String(busy));
  };
  const begin = text => {
    busy = true;
    actions();
    message(text);
  };
  const finish = () => {
    busy = false;
    actions();
  };
  const assetMessage = (text, error = false) => {
    $('#asset-policy-status').textContent = text;
    $('#asset-policy-status').toggleAttribute('data-error', error);
  };
  const assetType = (ext, enabled) => {
    const label = element('label', ext);
    const check = element('input');
    check.type = 'checkbox';
    check.checked = enabled;
    check.dataset.assetType = ext;
    label.prepend(check);
    $('#asset-policy-types').append(label);
  };
  const loadAssetPolicy = async device => {
    if (busy) return;
    begin(`Assetrichtlinien für ${device} werden geladen …`);
    assetMessage('Assetrichtlinien werden geladen …');
    try {
      const state = validateAssetState(await client.assetAction(device, {op: 'list'}));
      assetSession = {device, state};
      $('#asset-policy-title').textContent = `Assetmanager verwalten: ${device}`;
      $('#asset-policy-types').replaceChildren();
      for (const [ext, enabled] of Object.entries(state.policy.types).sort(([a], [b]) => a.localeCompare(b))) {
        assetType(ext, enabled);
      }
      for (const key of ['imageBytes', 'documentBytes', 'totalBytes']) {
        $(`[data-asset-limit="${key}"]`).value = String(state.policy[key] / MiB);
      }
      $('#asset-policy-new-type').value = '';
      assetDirty = false;
      assetMessage(`${state.assets.length} Assets · ${(state.totalBytes / MiB).toLocaleString('de-DE')} MiB belegt.`);
      message(`Assetrichtlinien für ${device} geladen.`);
      if (!assetDialog.open) showCmsModal(assetDialog);
    } catch (error) {
      const text = `Assetrichtlinien für ${device} konnten nicht geladen werden: ${error.message}`;
      assetMessage(text, true);
      message(text, true);
    } finally { finish(); }
  };
  const discardAssetChanges = () => !assetDirty || browser.confirm('Ungespeicherte Assetrichtlinien verwerfen?');
  const closeAssetPolicy = () => {
    if (busy || !discardAssetChanges()) return;
    assetDialog.close();
    assetSession = null;
    assetDirty = false;
  };
  $('#asset-policy-fields').addEventListener('input', () => { assetDirty = true; });
  $('#asset-policy-fields').addEventListener('change', () => { assetDirty = true; });
  $('#asset-policy-add-type').addEventListener('click', () => {
    if (busy || !assetSession) return;
    const input = $('#asset-policy-new-type');
    const ext = input.value.trim().toLowerCase().replace(/^\./, '');
    if (!/^[a-z][a-z0-9]{0,9}$/.test(ext) || ASSET_BLOCKED.test(ext)) {
      assetMessage('Dieser Dateityp ist nicht erlaubt.', true);
      return;
    }
    if ([...root.querySelectorAll('[data-asset-type]')].some(check => check.dataset.assetType === ext)) {
      assetMessage('Dieser Dateityp ist bereits vorhanden.', true);
      return;
    }
    if ($('#asset-policy-types').children.length >= 80) {
      assetMessage('Höchstens 80 Dateitypen sind erlaubt.', true);
      return;
    }
    assetType(ext, true);
    input.value = '';
    assetDirty = true;
    assetMessage('Dateityp ergänzt. Zum Übernehmen Speichern wählen.');
  });
  $('#asset-policy-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !assetSession) return;
    const {device, state} = assetSession;
    const policy = {types: {}};
    for (const check of root.querySelectorAll('[data-asset-type]')) policy.types[check.dataset.assetType] = check.checked;
    for (const key of ['imageBytes', 'documentBytes', 'totalBytes']) {
      policy[key] = Math.round(Number($(`[data-asset-limit="${key}"]`).value) * MiB);
    }
    try {
      validateAssetState({...state, policy});
      if (policy.imageBytes > policy.totalBytes || policy.documentBytes > policy.totalBytes) {
        throw new Error('Eine Einzeldateigrenze darf die Gesamtspeichergrenze nicht überschreiten.');
      }
    } catch (error) { assetMessage(error.message, true); return; }
    begin(`Assetrichtlinien für ${device} werden gespeichert …`);
    assetMessage('Speichern läuft …');
    try {
      const response = await client.assetAction(device, {op: 'policy', token: state.token, policy});
      const result = validateAssetState(response.state);
      if (['imageBytes', 'documentBytes', 'totalBytes'].some(key => result.policy[key] !== policy[key])
        || Object.keys(result.policy.types).length !== Object.keys(policy.types).length
        || Object.entries(policy.types).some(([ext, enabled]) => result.policy.types[ext] !== enabled)) {
        throw new Error('Gespeicherte Richtlinien weichen von der Anfrage ab.');
      }
      assetSession = {device, state: result};
      assetDirty = false;
      assetMessage('Assetrichtlinien gespeichert.');
      message(`Assetrichtlinien für ${device} gespeichert.`);
    } catch (error) {
      assetMessage(`Speichern nicht bestätigt: ${error.message}. Vor erneutem Speichern neu laden und den aktuellen Stand prüfen.`, true);
    } finally { finish(); }
  });
  $('#asset-policy-reload').addEventListener('click', () => {
    if (!busy && assetSession && discardAssetChanges()) void loadAssetPolicy(assetSession.device);
  });
  $('#asset-policy-cancel').addEventListener('click', closeAssetPolicy);
  $('#asset-policy-close').addEventListener('click', closeAssetPolicy);
  assetDialog.addEventListener('cancel', event => { event.preventDefault(); closeAssetPolicy(); });
  const exportConfiguration = async device => {
    if (busy) return;
    begin(`Konfiguration für ${device} wird geladen …`);
    try {
      const { state } = await createSession(device, client.base);
      const config = state.draft || state.live;
      const url = browser.URL.createObjectURL(new browser.Blob([JSON.stringify(config, null, 2)],
        { type: 'application/json' }));
      const anchor = element('a');
      anchor.href = url;
      anchor.download = `${device}-config.json`;
      anchor.hidden = true;
      root.ownerDocument.body.append(anchor);
      try { anchor.click(); }
      finally {
        anchor.remove();
        browser.setTimeout(() => browser.URL.revokeObjectURL(url), 1000);
      }
      message(`Konfiguration von ${device} exportiert (${state.draft ? 'Entwurf' : 'Live'}).`);
    } catch (error) {
      message(`Export für ${device} fehlgeschlagen: ${error.message}`, true);
    } finally { finish(); }
  };
  const prepareImport = async (device, file) => {
    if (!file || busy) return;
    begin(`JSON für ${device} wird geprüft …`);
    try {
      if (file.size > CONFIG_LIMIT) throw new Error('Die JSON-Datei ist größer als 1 MiB.');
      const candidate = JSON.parse(await file.text());
      const { controller, state } = await createSession(device, client.base);
      pendingImport = { device, candidate, controller, token: state.token };
      $('#import-file-name').textContent = `${file.name || 'JSON-Datei'} wird als Entwurf für ${device} übernommen.`;
      importDialog.returnValue = '';
      showCmsModal(importDialog);
    } catch (error) {
      pendingImport = null;
      message(`Import für ${device} fehlgeschlagen: ${error.message}`, true);
      finish();
    }
  };
  const render = () => {
    for (const kind of ['device', 'orphan']) {
      const list = $(`#${kind}s`);
      list.replaceChildren();
      const items = inventory.items.filter(item => item.kind === kind);
      if (!items.length) list.append(element('p', kind === 'device' ? 'Keine CMS-Devices vorhanden.' : 'Keine verwaisten CMS-Verzeichnisse gefunden.'));
      for (const item of items) {
        const row = element('article');
        const label = element('label');
        const input = element('input');
        input.type = 'checkbox';
        input.value = item.name;
        input.dataset.kind = kind;
        if (item.blocked) input.dataset.blocked = 'true';
        input.addEventListener('change', actions);
        label.append(input, element('strong', item.name));
        row.append(label);
        if (kind === 'device') {
          const link = element('a', 'CMS öffnen');
          link.className = 'cms-button';
          link.href = `${client.base.pathname.replace(/\/$/, '')}/fhem-cms/${encodeURIComponent(item.name)}/index.html?mode=edit`;
          row.append(link);
          const configActions = element('div');
          configActions.className = 'cms-admin-config-actions';
          const importButton = element('button', 'JSON importieren …');
          const exportButton = element('button', 'JSON exportieren');
          const assetButton = element('button', 'Assetmanager verwalten');
          const fileInput = element('input');
          fileInput.type = 'file';
          fileInput.accept = 'application/json,.json';
          fileInput.hidden = true;
          for (const [button, action] of [[importButton, 'import'], [exportButton, 'export'], [assetButton, 'assets']]) {
            button.type = 'button';
            button.className = 'cms-button';
            button.dataset.configAction = action;
            button.setAttribute('aria-label', `${button.textContent} für ${item.name}`);
          }
          importButton.addEventListener('click', () => { if (!busy) fileInput.click(); });
          fileInput.addEventListener('change', () => {
            const [file] = fileInput.files;
            fileInput.value = '';
            if (file) void prepareImport(item.name, file);
          });
          exportButton.addEventListener('click', () => { void exportConfiguration(item.name); });
          if (item.blocked) assetButton.dataset.blocked = 'true';
          assetButton.addEventListener('click', () => { if (!item.blocked) void loadAssetPolicy(item.name); });
          configActions.append(importButton, exportButton, assetButton, fileInput);
          row.append(configActions);
        }
        if (item.blocked) row.append(element('p', `Gesperrt: ${item.blocked}`));
        const tree = element('details');
        tree.append(element('summary', `Dateistruktur (${item.files.length} Einträge)`));
        tree.append(element('pre', item.files.map(file => `${file.path}${file.directory ? '/' : ''}`).join('\n') || 'Keine CMS-Dateien vorhanden.'));
        row.append(tree);
        list.append(row);
      }
    }
    actions();
  };
  const refresh = async () => {
    begin('CMS-Bestand wird geladen …');
    inventory = null;
    try {
      inventory = await client.inventory();
      render();
      message(`${inventory.items.filter(item => item.kind === 'device').length} CMS-Devices, ${inventory.items.filter(item => item.kind === 'orphan').length} verwaiste Einträge.`);
    } catch (error) {
      $('#devices').replaceChildren();
      $('#orphans').replaceChildren();
      message(error.message, true);
    } finally { finish(); }
  };
  $('#refresh').addEventListener('click', () => { if (!busy) void refresh(); });
  const updateCacheStatus = async () => {
    try {
      const state = await client.cacheStatus();
      const updated = state.updated ? ` Letzter Stand: ${new Date(state.updated * 1000).toLocaleString('de-DE')}.` : '';
      $('#cache-status').textContent = ({
        pending: 'Log-Cache wird im Hintergrund aufgebaut.',
        ready: 'Log-Cache ist verfügbar.',
        missing: 'Log-Cache wurde noch nicht aufgebaut.',
        error: `Log-Cache-Aufbau fehlgeschlagen: ${state.message || 'Unbekannter Fehler'}.`
      })[state.status] || 'Ungültiger Cache-Status.';
      $('#cache-status').textContent += updated;
      if (state.status === 'pending') browser.setTimeout(() => { void updateCacheStatus(); }, 2000);
    } catch (error) {
      $('#cache-status').textContent = `Cache-Status nicht verfügbar: ${error.message}`;
    }
  };
  $('#cache-rebuild').addEventListener('click', async () => {
    if (busy) return;
    begin('Log-Cache-Aufbau wird gestartet …');
    try {
      await client.rebuildCache();
      message('Log-Cache-Aufbau wurde gestartet.');
      await updateCacheStatus();
    } catch (error) {
      message(`Log-Cache-Aufbau fehlgeschlagen: ${error.message}`, true);
    } finally { finish(); }
  });
  const loadCachePage = async offset => {
    const request = ++cacheRequest;
    cacheOffset = offset;
    $('#cache-rows').replaceChildren();
    $('#cache-dialog-status').textContent = 'Cache-Inhalt wird geladen …';
    $('#cache-previous').disabled = true;
    $('#cache-next').disabled = true;
    try {
      let data;
      for (let attempt = 0; attempt < 120; attempt++) {
        data = await client.cacheContents(offset);
        if (request !== cacheRequest || !cacheDialog.open) return;
        if (data.status !== 'pending') break;
        await new Promise(resolve => browser.setTimeout(resolve, 500));
      }
      if (!data || data.status === 'pending') throw new Error('Zeitlimit beim Laden des Cache-Inhalts überschritten');
      for (const item of data.items) {
        const row = element('tr');
        const readings = element('td');
        const list = element('ul');
        list.className = 'cms-admin-cache-readings';
        for (const reading of item.readings) {
          const sources = reading.sources.map(source =>
            `${source.type === 'dblog' ? 'DbLog' : 'FileLog'}${source.name ? ` (${source.name})` : ' (Name nicht freigegeben)'}`);
          list.append(element('li', `${reading.name} — ${sources.join(', ')}`));
        }
        readings.append(list);
        row.append(element('td', item.alias ? `${item.name} (${item.alias})` : item.name), readings);
        $('#cache-rows').append(row);
      }
      $('#cache-dialog-status').textContent = `${data.total} Devices${data.total ? `, ${offset + 1}–${offset + data.items.length}` : ''}. ${data.warnings.join(' ')}`;
      $('#cache-previous').disabled = offset === 0;
      $('#cache-next').disabled = offset + data.items.length >= data.total;
    } catch (error) {
      if (request === cacheRequest && cacheDialog.open) {
        $('#cache-dialog-status').textContent = `Cache-Inhalt nicht verfügbar: ${error.message}`;
      }
    }
  };
  $('#cache-show').addEventListener('click', () => {
    showCmsModal(cacheDialog);
    void loadCachePage(0);
  });
  $('#cache-previous').addEventListener('click', () => { void loadCachePage(Math.max(0, cacheOffset - 50)); });
  $('#cache-next').addEventListener('click', () => { void loadCachePage(cacheOffset + 50); });
  $('#cache-close').addEventListener('click', () => cacheDialog.close());
  cacheDialog.addEventListener('close', () => { cacheRequest++; });
  void updateCacheStatus();
  const cancelImport = () => {
    pendingImport = null;
    importDialog.close('cancel');
    message('JSON-Import abgebrochen.');
    finish();
  };
  importDialog.querySelector('form').addEventListener('submit', async event => {
    if (event.submitter?.value === 'cancel') {
      event.preventDefault();
      cancelImport();
      return;
    }
    if (event.submitter?.value !== 'import') return;
    event.preventDefault();
    const pending = pendingImport;
    if (!pending) return;
    pendingImport = null;
    importDialog.close('import');
    message(`JSON wird als Entwurf für ${pending.device} gespeichert …`);
    try {
      await pending.controller.saveDraft(pending.candidate, pending.token);
      message(`JSON wurde als Entwurf für ${pending.device} gespeichert. Die Live-Konfiguration blieb unverändert.`);
    } catch (error) {
      message(`Import für ${pending.device} nicht bestätigt: ${error.message}. Der Entwurf könnte bereits gespeichert sein. Vor einem erneuten Import den aktuellen Zustand per JSON-Export prüfen.`, true);
    } finally { finish(); }
  });
  importDialog.addEventListener('cancel', event => {
    event.preventDefault();
    cancelImport();
  });
  const embedded = !!browser.location && new URL(browser.location.href).searchParams.get('embedded') === '1'
    && browser.parent !== browser;
  const closeStatus = () => {
    if (busy) return 'Ein Vorgang läuft noch. Bitte warten, bevor die Administration geschlossen wird.';
    if (root.querySelector('dialog[open]')) return 'Bitte zuerst den geöffneten Administrationsdialog schließen.';
    return '';
  };
  if (embedded) browser.cmsAdminCloseStatus = closeStatus;
  const closeWindow = () => {
    const error = closeStatus();
    if (error) {
      message(error, true);
      return;
    }
    if (embedded) {
      browser.parent.postMessage('cms-admin-close', browser.location.origin);
    } else requestWindowClose(browser, text => message(text, true));
  };
  installCloseStyles(root.ownerDocument.head);
  styleCloseButton($('#close-window'), 'Fenster schließen');
  if (embedded) $('#close-window').style.display = 'none';
  styleCloseButton($('#cache-close'), 'Schließen');
  styleCloseButton($('#asset-policy-close'), 'Assetrichtlinien schließen');
  $('#close-window').addEventListener('click', closeWindow);
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const activeDialog = event.target.closest?.('dialog[open]') || root.querySelector('dialog[open]');
    if (activeDialog) {
      if (![importDialog, dialog, cacheDialog, assetDialog].includes(activeDialog)) return;
      event.preventDefault();
      if (activeDialog === importDialog) cancelImport();
      else if (activeDialog === assetDialog) closeAssetPolicy();
      else if (activeDialog === cacheDialog) cacheDialog.close();
      else activeDialog.close('cancel');
      return;
    }
    event.preventDefault();
    closeWindow();
  });
  for (const kind of ['device', 'orphan']) {
    $(`#delete-${kind}s`).addEventListener('click', () => {
      if (busy || !inventory) return;
      selected = choices(kind).map(input => ({ name: input.value, kind }));
      if (!selected.length || selected.length > 20) return;
      $('#selected').replaceChildren(...selected.map(item => element('li', item.name)));
      $('#confirm-text').value = '';
      dialog.returnValue = '';
      showCmsModal(dialog);
    });
  }
  dialog.querySelector('form').addEventListener('submit', async event => {
    if (event.submitter?.value !== 'delete') return;
    event.preventDefault();
    if ($('#confirm-text').value !== 'DELETE' || busy || !inventory || !selected.length) return;
    dialog.close('delete');
    begin('Ausgewählte CMS werden bearbeitet …');
    $('#results').replaceChildren();
    let completed = false;
    try {
      const results = await client.remove(selected, inventory.token);
      completed = results.length === selected.length && results.every(result => result.ok);
      for (const result of results) {
        const li = element('li', `${result.name}: ${result.message}`);
        li.toggleAttribute('data-error', !result.ok);
        $('#results').append(li);
      }
    } catch (error) {
      const li = element('li', `Nicht bestätigt: ${error.message}. Bereits entfernte Dateien sind nicht wiederherstellbar; Bestand prüfen.`);
      li.setAttribute('data-error', '');
      $('#results').append(li);
    } finally {
      await refresh();
    }
    if (completed) reload();
  });
  await refresh();
}

if (typeof document !== 'undefined' && document.querySelector('.cms-admin')) {
  try {
    applyCmsAdminAppearance(document.documentElement, document.defaultView.location.hash);
    mountCmsAdmin(document.documentElement);
  } catch (error) {
    const status = document.querySelector('#status');
    status.textContent = error.message;
    status.setAttribute('data-error', '');
  }
}
