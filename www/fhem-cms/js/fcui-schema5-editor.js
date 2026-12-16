import { showCmsModal } from './modal-dialog.js';
import { Schema5BackupPanel } from './fcui-schema5-backup-panel.js';
import { Schema5MovePanel } from './fcui-schema5-move-panel.js';
import { Schema5PagePanel } from './fcui-schema5-page-panel.js';
import { Schema5View } from './fcui-schema5-view.js';
import { Schema5WidgetPanel } from './fcui-schema5-widget-panel.js';
import { Schema5NavigationPanel } from './fcui-schema5-navigation.js';
import { Schema5DraftController } from './fcui-schema5-draft.js';
import { createSchema5Transport } from './fcui-schema5-transport.js';
import { createSchema5WidgetServices } from './widget-services.js';
import { applySchema5GridItems, arrangeSchema5Widgets, schema5GridItems } from './fcui-schema5-layout.js';
import { DevicePreview } from './device-preview.js';
import { applyCmsPageCanvas, cmsPageCanvas, isFreeform, setFreeformGroup } from './fcui-freeform-layout.js';
import { measureSchema5Navigation } from './fcui-schema5-navigation-fit.js';
import { isSchema5InitialSetup, Schema5SetupWizard } from './fcui-schema5-setup-wizard.js';
import { createCmsAdminMenuLinks } from './cms-admin-link.js';
import { createEventMonitorLink } from './eventmonitor-link.js';
import { Schema5SettingsPreview } from './fcui-schema5-settings-preview.js';
import { mountWizardDevicePreview } from './widget-dialog-preview.js';
import { readGridPreference, writeGridPreference } from './grid-preference.js';
import { validateVolvoGroups } from './volvoconnect.js';
import { FtuiImportPanel } from './ftui-import-panel.js';
import { placeWidgetTree, resizeWidgetTree } from './widget-tree-placement.js';

export function createSchema5Editor({ GridStack, root, draftClient, liveClient, services, browser = window }) {
  if (!draftClient || !liveClient || draftClient === liveClient) {
    throw new Error('Getrennte FHEM-Clients für Entwurf und Live-Abonnements erforderlich');
  }
  if (!(draftClient.endpoint instanceof URL) || !(liveClient.endpoint instanceof URL)
    || draftClient.endpoint.href !== liveClient.endpoint.href || draftClient.cmsDevice !== liveClient.cmsDevice) {
    throw new Error('Entwurf und Live-Abonnements müssen dasselbe CMS-Device verwenden');
  }
  const controller = new Schema5DraftController(createSchema5Transport(draftClient));
  const widgetServices = {
    ...(services === undefined ? createSchema5WidgetServices(draftClient) : services),
    freeformSupported: draftClient.freeformSupported === true,
    widgetTreeSupported: draftClient.widgetTreeSupported === true,
    createSettingsPreview: ({ pageId, onStatus }) => new Schema5SettingsPreview({ browser, pageId, onStatus }),
  };
  return new Schema5Editor({ GridStack, root, controller, client: liveClient, services: widgetServices, browser,
    adminMenuEnabled: draftClient.adminMenuEnabled === true });
}

export class Schema5Editor {
  #GridStack;
  #root;
  #controller;
  #client;
  #services;
  #previewServices;
  #browser;
  #toolbar;
  #toolbarRow;
  #page;
  #mode;
  #widgets;
  #addContainer;
  #addDevice;
  #setup;
  #arrange;
  #backup;
  #assets;
  #ftuiImport;
  #gridToggle;
  #previewToggle;
  #publish;
  #discard;
  #undoWizard;
  #reloadButton;
  #status;
  #content;
  #view = null;
  #panel = null;
  #devicePreview = null;
  #active = false;
  #generation = 0;
  #suspended = false;
  #appearance = null;
  #menus = [];
  #showGrid = false;
  #previewMode = false;
  #setupPrompted = false;
  #setupWizardStorageKey;
  #gridElement = null;
  #layoutSaving = false;
  #layoutSavePromise = Promise.resolve();
  #freeformSelection;
  #treeSelection;
  #unsubscribeInvalidation = null;

  constructor({ GridStack, root, controller, client, services, browser = window,
    adminMenuEnabled = client?.adminMenuEnabled === true }) {
    if (!GridStack || !root || root.children.length || !controller
      || typeof controller.reload !== 'function' || typeof controller.snapshot !== 'function'
      || typeof controller.publishDraft !== 'function' || typeof controller.discardDraft !== 'function'
      || !client || !services || !browser || typeof browser.addEventListener !== 'function'
      || typeof browser.removeEventListener !== 'function' || typeof browser.confirm !== 'function') {
      throw new Error('Dienste und leerer Container für Schema-5-Editor erforderlich');
    }
    this.#GridStack = GridStack;
    this.#root = root;
    root.className = 'cms-schema5-editor';
    this.#controller = controller;
    this.#client = client;
    this.#previewServices = services;
    this.#services = {
      ...services,
      setCommand: async () => { throw new Error('Geräteaktionen sind im Bearbeitungsmodus deaktiviert'); },
      setTarget: async () => { throw new Error('Geräteaktionen sind im Bearbeitungsmodus deaktiviert'); },
    };
    this.#browser = browser;
    this.#setupWizardStorageKey = `fhem-cms:setup-wizard:${client.endpoint?.pathname || ''}:${client.cmsDevice || ''}`;
    this.#toolbar = document.createElement('div');
    this.#toolbar.className = 'cms-toolbar';
    this.#toolbarRow = document.createElement('div');
    this.#toolbarRow.className = 'cms-editor-toolbar-row';
    this.#toolbarRow.append(this.#toolbar);
    this.#toolbar.setAttribute('role', 'toolbar');
    this.#toolbar.setAttribute('aria-label', 'Bearbeiten');
    this.#page = document.createElement('button');
    this.#page.type = 'button';
    this.#page.textContent = 'Seiteneinstellungen';
    this.#page.disabled = true;
    this.#mode = document.createElement('span');
    this.#mode.setAttribute('role', 'status');
    this.#mode.setAttribute('aria-label', 'Entwurfsstatus');
    this.#publish = document.createElement('button');
    this.#publish.type = 'button';
    this.#publish.textContent = 'Entwurf veröffentlichen';
    this.#discard = document.createElement('button');
    this.#discard.type = 'button';
    this.#discard.textContent = 'Entwurf verwerfen';
    this.#undoWizard = document.createElement('button');
    this.#undoWizard.type = 'button';
    this.#undoWizard.textContent = 'Wizard-Erstellung rückgängig machen';
    this.#reloadButton = document.createElement('button');
    this.#reloadButton.type = 'button';
    this.#reloadButton.textContent = 'Zustand erneut laden';
    this.#reloadButton.hidden = true;
    this.#widgets = document.createElement('button');
    this.#widgets.type = 'button';
    this.#widgets.textContent = 'Widget hinzufügen';
    this.#addContainer = document.createElement('button');
    this.#addContainer.type = 'button';
    this.#addContainer.textContent = 'Container hinzufügen';
    this.#addContainer.hidden = services.widgetTreeSupported !== true;
    this.#addDevice = document.createElement('button');
    this.#addDevice.type = 'button';
    this.#addDevice.textContent = 'Gerät hinzufügen';
    this.#addDevice.className = 'cms-button';
    this.#setup = document.createElement('button');
    this.#setup.type = 'button';
    this.#setup.textContent = 'Einrichtungsassistent';
    this.#setup.hidden = true;
    this.#setup.className = 'cms-button';
    this.#arrange = document.createElement('button');
    this.#arrange.type = 'button';
    this.#arrange.textContent = 'Widgets automatisch anordnen';
    for (const button of [this.#page, this.#publish, this.#discard, this.#undoWizard, this.#reloadButton,
      this.#widgets, this.#addContainer, this.#arrange]) {
      button.className = 'cms-button';
    }
    this.#publish.className = 'cms-button cms-publish';
    this.#mode.className = 'cms-editor-mode';
    this.#backup = document.createElement('button');
    this.#backup.type = 'button';
    this.#backup.textContent = 'Sicherungen / Wiederherstellung';
    this.#backup.className = 'cms-button';
    this.#assets = document.createElement('button');
    this.#assets.type = 'button';
    this.#assets.textContent = 'Assetmanager';
    this.#assets.className = 'cms-button';
    this.#ftuiImport = document.createElement('button');
    this.#ftuiImport.type = 'button';
    this.#ftuiImport.textContent = 'FTUI importieren …';
    this.#ftuiImport.className = 'cms-button';
    this.#gridToggle = document.createElement('button');
    this.#gridToggle.type = 'button';
    this.#gridToggle.textContent = 'Raster anzeigen';
    this.#gridToggle.className = 'cms-button cms-grid-toggle';
    this.#gridToggle.setAttribute('aria-pressed', 'false');
    this.#previewToggle = document.createElement('button');
    this.#previewToggle.type = 'button';
    this.#previewToggle.textContent = 'Vorschau';
    this.#previewToggle.title = 'In der Seitenvorschau wirken Geräteaktionen wie in der Live-Ansicht.';
    this.#previewToggle.className = 'cms-button cms-grid-toggle';
    this.#previewToggle.setAttribute('aria-pressed', 'false');
    const fileActions = [this.#publish, this.#discard, this.#undoWizard, this.#backup];
    this.#menu('Datei', fileActions);
    this.#menu('Bearbeiten', [this.#page, ...createCmsAdminMenuLinks({ adminMenuEnabled }), this.#assets]);
    this.#menu('Einfügen', [this.#addContainer, this.#widgets, this.#addDevice, this.#setup]);
    const viewActions = [this.#previewToggle, this.#gridToggle, this.#arrange];
    const eventMonitorLink = createEventMonitorLink(client);
    if (eventMonitorLink) viewActions.push(eventMonitorLink);
    this.#menu('Ansicht', viewActions);
    this.#toolbar.append(this.#mode, this.#reloadButton);
    this.#setActions(false, false);
    this.#status = document.createElement('p');
    this.#status.className = 'cms-status';
    this.#status.setAttribute('role', 'status');
    this.#showGrid = readGridPreference(browser, client, (message) => { this.#status.textContent = message; });
    this.#gridToggle.setAttribute('aria-pressed', String(this.#showGrid));
    this.#content = document.createElement('div');
    this.#content.className = 'cms-schema5-workspace';
    this.#page.addEventListener('click', () => this.#openPage());
    this.#widgets.addEventListener('click', () => this.#openWidgets());
    this.#addContainer.addEventListener('click', () => this.#openWidgets(undefined, false, true));
    this.#addDevice.addEventListener('click', () => this.#openWidgets(undefined, true));
    this.#setup.addEventListener('click', () => this.#openSetupWizard());
    this.#arrange.addEventListener('click', () => this.#arrangeWidgets());
    this.#backup.addEventListener('click', () => this.#openBackup());
    this.#ftuiImport.addEventListener('click', () => this.#openFtuiImport());
    this.#assets.addEventListener('click', async () => {
      if (!this.#active || this.#suspended || this.#assets.disabled) return;
      this.#setActions(false, false);
      try { await this.#services.pickAsset({ owner: this.#root }); }
      catch (error) { this.#status.textContent = error.message || 'Assetmanager konnte nicht geöffnet werden'; }
      finally {
        if (this.#active && !this.#suspended) this.#setActions(Boolean(this.#view), Boolean(this.#controller.snapshot().draft));
      }
    });
    this.#previewToggle.addEventListener('click', () => {
      this.#previewMode = !this.#previewMode;
      this.#previewToggle.setAttribute('aria-pressed', this.#previewMode ? 'true' : 'false');
      if (!this.#active || this.#suspended || !this.#view) return;
      this.#generation += 1;
      this.#display(this.#controller.snapshot(), this.#generation).catch((error) => this.#error(error));
    });
    this.#gridToggle.addEventListener('click', () => {
      this.#showGrid = !this.#showGrid;
      writeGridPreference(this.#browser, this.#client, this.#showGrid,
        (message) => { this.#status.textContent = message; });
      this.#gridToggle.setAttribute('aria-pressed', this.#showGrid ? 'true' : 'false');
      this.#applyGridGuides();
    });
    this.#publish.addEventListener('click', () => this.#draftAction('publish'));
    this.#discard.addEventListener('click', () => this.#draftAction('discard'));
    this.#undoWizard.addEventListener('click', () => this.#undoWizardDraft());
    this.#reloadButton.addEventListener('click', () => this.#reload().catch((error) => this.#error(error)));
  }

  #menu(label, buttons) {
    const menu = document.createElement('details');
    menu.className = 'cms-menu';
    const summary = document.createElement('summary');
    summary.className = 'cms-button';
    summary.textContent = label;
    const items = document.createElement('div');
    items.className = 'cms-menu-items';
    items.setAttribute('role', 'group');
    items.setAttribute('aria-label', label);
    for (const button of buttons) {
      button.addEventListener('click', () => this.#closeMenus());
    }
    items.append(...buttons);
    menu.append(summary, items);
    menu.addEventListener('toggle', () => {
      if (menu.open) this.#closeMenus(menu);
    });
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) {
        event.preventDefault();
        menu.open = false;
        summary.focus();
      }
    });
    menu.addEventListener('focusout', (event) => {
      // Safari/WebKit fokussiert Buttons beim Klick nicht: relatedTarget ist dann null,
      // obwohl der Klick im Menü landet. Nur bei echtem Fokuswechsel schließen.
      if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
    });
    this.#menus.push(menu);
    this.#toolbar.append(menu);
    return items;
  }

  #closeMenus(except) {
    for (const menu of this.#menus) if (menu !== except) menu.open = false;
  }

  #onPointer = (event) => {
    if (!this.#toolbar.contains(event.target)) this.#closeMenus();
  };

  #panelContainer(name) {
    this.#closeMenus();
    const container = document.createElement('dialog');
    container.className = 'cms-editor-panel cms-editor-dialog';
    container.setAttribute('data-panel', name);
    this.#content.append(container);
    container.addEventListener('cancel', (event) => {
      event.preventDefault();
      const close = container.querySelector('.cms-panel-close');
      if (close && !close.disabled) close.click();
    });
    showCmsModal(container);
    return container;
  }

  #setActions(enabled, hasDraft) {
    const hasWizardRollback = enabled && typeof this.#controller.undoWizard === 'function'
      && this.#controller.snapshot().wizardRollback === true;
    this.#page.disabled = !enabled;
    this.#widgets.disabled = !enabled;
    this.#addContainer.disabled = !enabled || this.#services.widgetTreeSupported !== true;
    this.#addDevice.disabled = !enabled;
    this.#setup.disabled = !enabled;
    if (enabled) this.#setup.hidden = !isSchema5InitialSetup(this.#controller.snapshot().live);
    this.#arrange.disabled = !enabled;
    this.#backup.disabled = !enabled;
    this.#assets.disabled = !enabled;
    this.#ftuiImport.disabled = !enabled;
    this.#gridToggle.disabled = !enabled;
    this.#previewToggle.disabled = !enabled;
    this.#publish.disabled = !enabled || !hasDraft;
    this.#discard.disabled = !enabled || !hasDraft;
    this.#undoWizard.hidden = !hasWizardRollback;
    this.#undoWizard.disabled = !enabled || !hasWizardRollback;
  }

  #onHide = () => {
    if (!this.#active || this.#suspended) return;
    this.#suspended = true;
    this.#generation += 1;
    this.#devicePreview?.destroy();
    this.#devicePreview = null;
    this.#setActions(false, false);
    this.#reloadButton.hidden = true;
    this.#mode.textContent = '';
    if (this.#view) this.#view.stop();
    this.#view = null;
    if (this.#panel) this.#panel.suspend();
    this.#panel = null;
    this.#content.replaceChildren();
    this.#restoreAppearance();
  };

  #onShow = (event) => {
    if (this.#active && this.#suspended && event.persisted) this.#browser.location.reload();
  };

  async start() {
    if (this.#active) throw new Error('Schema-5-Editor ist bereits gestartet');
    this.#active = true;
    this.#suspended = false;
    this.#devicePreview = new DevicePreview({
      getUrl: () => {
        const url = new URL(this.#browser.location.href);
        url.search = '?mode=preview';
        url.hash = this.#browser.location.hash;
        return url.href;
      },
      beforeOpen: () => this.#layoutSavePromise,
    });
    this.#appearance = ['data-cms-theme', 'data-cms-frames'].map((name) =>
      [name, document.documentElement.getAttribute(name)]);
    this.#root.append(this.#toolbarRow, this.#status, this.#content);
    this.#browser.addEventListener('pagehide', this.#onHide);
    this.#browser.addEventListener('pageshow', this.#onShow);
    this.#browser.addEventListener('pointerdown', this.#onPointer);
    if (typeof this.#controller.onInvalidated === 'function') {
      this.#unsubscribeInvalidation = this.#controller.onInvalidated(() => {
        if (this.#active && !this.#suspended) this.#mode.textContent = 'Status ungeklärt';
      });
    }
    try {
      await this.#reload();
    } catch (error) {
      if (!this.#active || this.#suspended) return;
      this.stop();
      throw error;
    }
  }

  async #reload() {
    if (!this.#active || this.#suspended) return;
    const generation = ++this.#generation;
    this.#setActions(false, false);
    this.#reloadButton.hidden = true;
    this.#mode.textContent = 'Status ungeklärt';
    const state = await this.#controller.reload();
    if (!this.#active || this.#suspended || generation !== this.#generation) return;
    await this.#display(state, generation);
  }

  async #display(state, generation) {
    if (!this.#active || this.#suspended || generation !== this.#generation) return;
    const scrollLeft = this.#content.scrollLeft;
    const scrollTop = this.#content.scrollTop;
    if (this.#view) this.#view.stop();
    const config = state.draft || state.live;
    document.documentElement.setAttribute('data-cms-theme', config.theme || 'dark');
    document.documentElement.setAttribute('data-cms-frames', config.settings?.showFrames === false ? 'off' : 'on');
    document.documentElement.style.setProperty('--cms-widget-title-align', config.settings?.titleAlign || 'left');
    this.#mode.textContent = state.draft ? 'Entwurf' : 'Live';
    this.#content.replaceChildren();
    const grid = document.createElement('div');
    grid.className = 'grid-stack cms-schema5-grid';
    this.#gridElement = grid;
    this.#content.append(grid);
    const view = new Schema5View({ GridStack: this.#GridStack, root: grid, status: this.#status,
      config, client: this.#client,
      services: this.#previewMode ? this.#previewServices : this.#services, browser: this.#browser,
      onPageChange: page => {
        this.#page.textContent = `Seiteneinstellungen „${page.title}“`;
        this.#arrange.hidden = isFreeform(page);
      },
      editing: this.#previewMode ? undefined : {
        groupToolbarHost: this.#toolbarRow,
        showGrid: () => this.#showGrid,
        selectedWidget: this.#freeformSelection?.pageId === (this.#browser.location.hash.slice(2) || config.pages[0].id)
          ? this.#freeformSelection.id : undefined,
        selectedWidgets: this.#freeformSelection?.pageId === (this.#browser.location.hash.slice(2) || config.pages[0].id)
          ? this.#freeformSelection.ids : undefined,
        selectedTreePage: this.#treeSelection?.pageId,
        selectedTreeWidgets: this.#treeSelection?.ids,
        onFreeformChanges: (pageId, changes, ids) => {
          this.#layoutSavePromise = this.#saveFreeformSelection(pageId, changes, ids);
          return this.#layoutSavePromise;
        },
        onGroupChange: (pageId, ids, grouped) => {
          this.#layoutSavePromise = this.#saveFreeformSelection(pageId, [], ids, grouped);
          return this.#layoutSavePromise;
        },
        onFreeformChange: (pageId, id, rect, hide, position) => {
          this.#layoutSavePromise = this.#saveFreeform(pageId, id, rect, hide, position);
          return this.#layoutSavePromise;
        },
        onChange: (pageId, items) => {
          this.#layoutSavePromise = this.#saveLayout(pageId, items);
          return this.#layoutSavePromise;
        },
        onEdit: (pageId, id, options) => id === '__nav' ? this.#openNavigation() : this.#openWidgets(id, false, false, options),
        onTreeMove: (pageId, id, target, selected) => {
          this.#layoutSavePromise = this.#saveTreeMove(pageId, id, target, selected);
          return this.#layoutSavePromise;
        },
        onTreeResize: (pageId, id, size) => {
          this.#layoutSavePromise = this.#saveTreeResize(pageId, id, size);
          return this.#layoutSavePromise;
        },
        onTreeError: error => {
          this.#status.setAttribute('data-error', 'true');
          this.#status.textContent = `Widgetaktion fehlgeschlagen: ${error.message}`;
        },
        onPopupSettings: async (pageId, id, settings) => {
          if (!this.#active || this.#suspended || generation !== this.#generation || this.#view !== view
            || this.#view?.current !== pageId) throw new Error('Editorzustand ist veraltet; bitte erneut laden.');
          if (!settings || typeof settings !== 'object' || typeof settings.showGallery !== 'boolean'
            || !Array.isArray(settings.groupOrder) || !Array.isArray(settings.hiddenGroups)) {
            throw new Error('Ungültige VolvoConnect-Karteneinstellungen.');
          }
          const error = validateVolvoGroups(settings);
          if (error) throw new Error(error);
          const widget = config.pages.find(page => page.id === pageId)?.widgets.find(widget => widget.id === id);
          if (widget?.type !== 'fhem-volvoconnect') throw new Error('Unbekanntes VolvoConnect-Widget');
          try {
            const result = await this.#controller.saveWidget(pageId,
              {...structuredClone(widget), groupOrder:[...settings.groupOrder],
                hiddenGroups:[...settings.hiddenGroups], hiddenReadings:[...(settings.hiddenReadings || [])],
                cardSizes:structuredClone(settings.cardSizes || {}),
                ...(settings.cardPositions ? {cardPositions:structuredClone(settings.cardPositions)} : {}),
                ...(settings.cardGrid ? {cardGrid:structuredClone(settings.cardGrid)} : {}),
                showGallery:settings.showGallery}, state.token, 'update');
            Object.assign(widget, {groupOrder:[...settings.groupOrder], hiddenGroups:[...settings.hiddenGroups],
              cardSizes:structuredClone(settings.cardSizes || {}),
              ...(settings.cardPositions ? {cardPositions:structuredClone(settings.cardPositions)} : {}),
              ...(settings.cardGrid ? {cardGrid:structuredClone(settings.cardGrid)} : {}),
              hiddenReadings:[...(settings.hiddenReadings || [])], showGallery:settings.showGallery});
            state = result;
            if (this.#active && !this.#suspended && generation === this.#generation && this.#view === view) {
              this.#mode.textContent = 'Entwurf';
              this.#setActions(true, true);
            }
          } catch (error) {
            if (this.#active && !this.#suspended && generation === this.#generation) {
              this.#setActions(false, false);
              this.#reloadButton.hidden = false;
              this.#mode.textContent = 'Status ungeklärt';
              this.#status.setAttribute('data-error', '');
              this.#status.textContent = `Anordnung nicht gespeichert: ${error.message}. Bitte Zustand erneut laden.`;
            }
            throw error;
          }
        },
        onMove: (pageId, id) => this.#openMove(id),
        onDuplicate: (pageId, id) => this.#duplicateWidget(pageId, id),
        onDelete: (pageId, id) => this.#deleteWidget(pageId, id),
      } });
    this.#treeSelection = undefined;
    this.#view = view;
    await view.start();
    this.#applyGridGuides();
    if (this.#active && !this.#suspended && generation === this.#generation && this.#view === view) {
      this.#content.scrollLeft = scrollLeft;
      this.#content.scrollTop = scrollTop;
      this.#setActions(true, state.draft !== null);
      this.#reloadButton.hidden = true;
      if (!this.#setupPrompted && !state.draft && isSchema5InitialSetup(state.live)) {
        this.#setupPrompted = true;
        if (!this.#hasSeenSetupWizard(state)) this.#openSetupWizard();
      }
    }
  }

  #arrangeWidgets() {
    if (!this.#active || this.#suspended || !this.#view || this.#arrange.disabled || this.#arrange.hidden) return;
    try {
      const state = this.#controller.snapshot();
      const pageId = this.#view.current;
      if ((state.draft || state.live).pages.find(page => page.id === pageId)?.layoutMode === 'freeform') {
        this.#status.textContent = 'Automatisch anordnen ist nur für Rasterseiten verfügbar.';
        return;
      }
      const candidate = arrangeSchema5Widgets(state.draft || state.live, pageId);
      this.#layoutSavePromise = this.#saveLayout(pageId, schema5GridItems(candidate, pageId));
      return this.#layoutSavePromise;
    } catch (error) {
      this.#status.setAttribute('data-error', 'true');
      this.#status.textContent = `Widgets nicht angeordnet: ${error.message}`;
    }
  }

  async #saveLayout(pageId, items) {
    if (!this.#active || this.#suspended || !this.#view || this.#page.disabled) return;
    if (this.#layoutSaving) return this.#layoutSavePromise;
    this.#layoutSaving = true;
    const generation = ++this.#generation;
    this.#view.lock();
    this.#setActions(false, false);
    this.#status.removeAttribute('data-error');
    this.#status.textContent = 'Position wird als Entwurf gespeichert …';
    try {
      await Promise.resolve();
      if (!this.#active || this.#suspended || generation !== this.#generation) return;
      const state = this.#controller.snapshot();
      let candidate;
      try {
        candidate = applySchema5GridItems(state.draft || state.live, pageId, items);
      } catch (error) {
        await this.#display(state, generation);
        if (generation === this.#generation) {
          this.#status.setAttribute('data-error', 'true');
          this.#status.textContent = `Position nicht übernommen: ${error.message}`;
        }
        return;
      }
      if (JSON.stringify(schema5GridItems(candidate, pageId))
        === JSON.stringify(schema5GridItems(state.draft || state.live, pageId))) {
        await this.#display(state, generation);
        return;
      }
      const result = await this.#controller.saveLayout(pageId, items, state.token);
      await this.#display(result, generation);
    } catch (error) {
      if (generation === this.#generation) this.#error(error);
    } finally {
      this.#layoutSaving = false;
    }
  }

  async #saveFreeform(pageId, id, rect, hide, position) {
    if (!this.#active || this.#suspended || !this.#view || this.#layoutSaving) return;
    this.#layoutSaving = true;
    const generation = ++this.#generation;
    this.#view.lock();
    this.#setActions(false, false);
    try {
      const state = this.#controller.snapshot();
      const candidate = state.draft || state.live;
      const page = candidate.pages.find(entry => entry.id === pageId);
      applyCmsPageCanvas(candidate, cmsPageCanvas(candidate));
      if (id === '__nav') {
        const {x, y, w, h} = rect;
        candidate.settings.pageNavigationRect = {x, y, w, h};
      } else {
        const widget = page.widgets.find(entry => entry.id === id);
        widget.rect = rect;
        if (position !== undefined) widget.position = position;
        else delete widget.position;
        if (hide !== undefined) widget.hideOnMobile = hide;
      }
      this.#freeformSelection = {pageId, id};
      const result = await this.#controller.saveDraft(candidate, state.token);
      await this.#display(result, generation);
    } catch (error) {
      if (generation === this.#generation) this.#error(error);
    } finally {
      this.#layoutSaving = false;
    }
  }

  async #saveTreeMove(pageId, id, target, selected) {
    if (!this.#active || this.#suspended || !this.#view || this.#layoutSaving) return;
    let state;
    try {
      state = this.#controller.snapshot();
    } catch (error) {
      this.#error(error);
      return;
    }
    let candidate;
    try {
      candidate = placeWidgetTree(state.draft || state.live, pageId, id, target);
    } catch (error) {
      this.#status.setAttribute('data-error', 'true');
      this.#status.textContent = `Widget nicht verschoben: ${error.message}`;
      return;
    }
    this.#layoutSaving = true;
    const generation = ++this.#generation;
    this.#view.lock();
    this.#setActions(false, false);
    this.#status.removeAttribute('data-error');
    this.#status.textContent = 'Widgetposition wird als Entwurf gespeichert …';
    try {
      const result = await this.#controller.saveDraft(candidate, state.token);
      this.#treeSelection = selected?.length > 1 ? {pageId, ids:selected} : undefined;
      await this.#display(result, generation);
    } catch (error) {
      if (generation === this.#generation) this.#error(error);
    } finally {
      this.#layoutSaving = false;
    }
  }

  async #saveTreeResize(pageId, id, size) {
    if (!this.#active || this.#suspended || !this.#view || this.#layoutSaving) return;
    let state;
    let candidate;
    try {
      state = this.#controller.snapshot();
      candidate = resizeWidgetTree(state.draft || state.live, pageId, id, size);
    } catch (error) {
      this.#error(error);
      return;
    }
    this.#layoutSaving = true;
    const generation = ++this.#generation;
    this.#view.lock();
    this.#setActions(false, false);
    this.#status.removeAttribute('data-error');
    this.#status.textContent = 'Widgetgröße wird als Entwurf gespeichert …';
    try {
      const result = await this.#controller.saveDraft(candidate, state.token);
      await this.#display(result, generation);
    } catch (error) {
      if (generation === this.#generation) this.#error(error);
    } finally {
      this.#layoutSaving = false;
    }
  }

  async #saveFreeformSelection(pageId, changes, ids, grouped) {
    if (!this.#active || this.#suspended || !this.#view || this.#layoutSaving) return;
    this.#layoutSaving = true;
    const generation = ++this.#generation;
    this.#view.lock();
    this.#setActions(false, false);
    try {
      const state = this.#controller.snapshot();
      const candidate = state.draft || state.live;
      const page = candidate.pages.find(entry => entry.id === pageId);
      if (!isFreeform(page)) throw new Error('Freeform-Seite erforderlich');
      for (const {id, rect, position} of changes) {
        const widget = page.widgets.find(entry => entry.id === id);
        if (!widget) throw new Error('Unbekanntes Widget');
        widget.rect = rect;
        if (position !== undefined) widget.position = position;
      }
      if (grouped !== undefined) setFreeformGroup(page, ids, grouped ? this.#browser.crypto.randomUUID() : undefined);
      this.#freeformSelection = {pageId, ids};
      const result = await this.#controller.saveDraft(candidate, state.token);
      await this.#display(result, generation);
    } catch (error) {
      if (generation === this.#generation) this.#error(error);
    } finally {
      this.#layoutSaving = false;
    }
  }

  #error(error) {
    if (!this.#active || this.#suspended) return;
    this.#setActions(false, false);
    this.#reloadButton.hidden = false;
    this.#mode.textContent = 'Status ungeklärt';
    if (this.#view) this.#view.stop();
    this.#view = null;
    this.#content.replaceChildren();
    this.#status.setAttribute('data-error', '');
    this.#status.textContent = `Editor konnte nicht fortgesetzt werden: ${error.message || String(error)}. Bitte Zustand erneut laden.`;
  }

  async #draftAction(action) {
    if (!this.#active || this.#suspended || !this.#view
      || (action === 'publish' ? this.#publish.disabled : this.#discard.disabled)) return;
    let actionGeneration = this.#generation;
    try {
      const state = this.#controller.snapshot();
      if (!state.draft) throw new Error('Es gibt keinen Entwurf');
      const generation = this.#generation;
      const prompt = action === 'publish'
        ? 'Den angezeigten Entwurf veröffentlichen und den bisherigen Live-Stand sichern?'
        : 'Den angezeigten Entwurf unwiderruflich verwerfen? Der Live-Stand bleibt erhalten.';
      if (!this.#browser.confirm(prompt)) return;
      if (!this.#active || this.#suspended || generation !== this.#generation) return;
      this.#generation += 1;
      actionGeneration = this.#generation;
      this.#setActions(false, false);
      this.#view.stop();
      this.#view = null;
      this.#content.replaceChildren();
      this.#status.removeAttribute('data-error');
      this.#status.textContent = action === 'publish' ? 'Entwurf wird veröffentlicht …' : 'Entwurf wird verworfen …';
      const result = await (action === 'publish'
        ? this.#controller.publishDraft(state.token) : this.#controller.discardDraft(state.token));
      await this.#display(result, actionGeneration);
    } catch (error) {
      if (actionGeneration === this.#generation) this.#error(error);
    }
  }

  async #undoWizardDraft() {
    if (!this.#active || this.#suspended || !this.#view || this.#undoWizard.disabled) return;
    let actionGeneration = this.#generation;
    try {
      const state = this.#controller.snapshot();
      const generation = this.#generation;
      if (!this.#browser.confirm('Die letzte Wizard-Erstellung rückgängig machen? Der Live-Stand bleibt unverändert.')) return;
      if (!this.#active || this.#suspended || generation !== this.#generation) return;
      this.#generation += 1;
      actionGeneration = this.#generation;
      this.#setActions(false, false);
      this.#view.stop();
      this.#view = null;
      this.#content.replaceChildren();
      this.#status.removeAttribute('data-error');
      this.#status.textContent = 'Wizard-Erstellung wird rückgängig gemacht …';
      const result = await this.#controller.undoWizard(state.token);
      await this.#display(result, actionGeneration);
    } catch (error) {
      if (actionGeneration === this.#generation) this.#error(error);
    }
  }

  #applyGridGuides() {
    if (this.#gridElement) {
      const state = this.#controller.snapshot();
      this.#gridElement.style.setProperty('--cms-grid-columns', String((state.draft || state.live).settings.gridColumns));
      this.#gridElement.classList.toggle('cms-grid-guides', this.#showGrid && !this.#previewMode);
      for (const widget of this.#gridElement.querySelectorAll('cms-volvoconnect')) widget.updateGridGuides();
    }
  }

  async #deleteWidget(pageId, widgetId) {
    if (!this.#active || this.#suspended || !this.#view || this.#widgets.disabled
      || this.#view.current !== pageId) return;
    let generation = this.#generation;
    try {
      const state = this.#controller.snapshot();
      const widget = (state.draft || state.live).pages.find((page) => page.id === pageId)
        ?.widgets.find((entry) => entry.id === widgetId);
      if (!widget) throw new Error('Unbekanntes Widget');
      if (!this.#browser.confirm(`Widget „${widget.title || widget.id}“ wirklich löschen?`)) return;
      if (!this.#active || this.#suspended || generation !== this.#generation
        || this.#view?.current !== pageId) return;
      generation = ++this.#generation;
      this.#view.lock();
      this.#setActions(false, false);
      this.#status.removeAttribute('data-error');
      this.#status.textContent = 'Widget wird aus dem Entwurf entfernt …';
      const result = await this.#controller.deleteWidget(pageId, widgetId, state.token);
      await this.#display(result, generation);
    } catch (error) {
      if (generation === this.#generation) this.#error(error);
    }
  }

  async #duplicateWidget(pageId, widgetId) {
    if (!this.#active || this.#suspended || !this.#view || this.#widgets.disabled
      || this.#view.current !== pageId) return;
    const generation = this.#generation;
    try {
      const state = this.#controller.snapshot();
      const widget = (state.draft || state.live).pages.find((page) => page.id === pageId)
        ?.widgets.find((entry) => entry.id === widgetId);
      if (!widget) throw new Error('Unbekanntes Widget');
      if ((state.draft || state.live).pages.find((page) => page.id === pageId).widgets.length >= 200) {
        throw new Error('Die Seite enthält bereits 200 Widgets');
      }
      this.#view.lock();
      this.#setActions(false, false);
      this.#status.removeAttribute('data-error');
      this.#status.textContent = `Widget „${widget.title || widget.id}“ wird dupliziert …`;
      const result = await this.#controller.duplicateWidget(pageId, widgetId, state.token);
      await this.#display(result, generation);
    } catch (error) {
      if (generation === this.#generation) this.#error(error);
    }
  }

  #openMove(widgetId) {
    if (!this.#active || this.#suspended || !this.#view || this.#widgets.disabled) return;
    try {
      const pageId = this.#view.current;
      const state = this.#controller.snapshot();
      this.#generation += 1;
      this.#setActions(false, false);
      this.#view.stop();
      this.#view = null;
      this.#content.replaceChildren();
      const container = this.#panelContainer('move');
      this.#panel = new Schema5MovePanel({
        root: container, controller: this.#controller, pageId, widgetId, token: state.token,
        onClose: ({ requiresReload }) => {
          this.#panel = null;
          Promise.resolve().then(() => requiresReload
            ? this.#reload() : this.#display(this.#controller.snapshot(), this.#generation))
            .catch((error) => this.#error(error));
        },
      });
    } catch (error) {
      this.#content.replaceChildren();
      this.#error(error);
    }
  }

  #openBackup() {
    if (!this.#active || this.#suspended || !this.#view || this.#backup.disabled) return;
    try {
      this.#generation += 1;
      this.#setActions(false, false);
      this.#view.stop();
      this.#view = null;
      this.#content.replaceChildren();
      const container = this.#panelContainer('backup');
      this.#panel = new Schema5BackupPanel({
        root: container, client: this.#client, browser: this.#browser,
        onClose: ({ requiresReload }) => {
          this.#panel = null;
          Promise.resolve().then(() => requiresReload
            ? this.#reload() : this.#display(this.#controller.snapshot(), this.#generation))
            .catch((error) => this.#error(error));
        },
      });
    } catch (error) {
      this.#content.replaceChildren();
      this.#error(error);
    }
  }

  #openSetupWizard() {
    if (!this.#active || this.#suspended || !this.#view) return;
    try {
      if (!isSchema5InitialSetup(this.#controller.snapshot().live)) {
        this.#status.setAttribute('data-error', '');
        this.#status.textContent = 'Der Einrichtungsassistent ist nur vor der ersten Veröffentlichung verfügbar.';
        return;
      }
      const view = this.#view;
      this.#generation += 1;
      this.#setActions(false, false);
      this.#view.stop();
      this.#view = null;
      this.#content.replaceChildren();
      const container = this.#panelContainer('setup');
      this.#panel = new Schema5SetupWizard({
        root: container,
        controller: this.#controller,
        client: this.#client,
        freeformSupported: this.#services.freeformSupported === true,
        createSettingsPreview: this.#services.createSettingsPreview,
        createDevicePreview: options => mountWizardDevicePreview({...options,services:this.#services}),
        measureNavigation: (config, canvas, layout) => this.#measureWizardNavigation(config, canvas, layout, view),
        fitNavigation: (config) => this.#fitNavigation(config, view),
        onComplete: () => this.#markSetupWizardSeen(this.#controller.snapshot()),
        onDismiss: () => this.#markSetupWizardSeen(this.#controller.snapshot()),
        onClose: ({ requiresReload, saved, state }) => {
          this.#panel = null;
          if (saved && state?.draft?.pages?.[0]) {
            this.#browser.location.hash = `#/${state.draft.pages[0].id}`;
          }
          Promise.resolve().then(() => requiresReload
            ? this.#reload() : this.#display(this.#controller.snapshot(), this.#generation))
            .catch((error) => this.#error(error));
        },
      });
    } catch (error) {
      this.#content.replaceChildren();
      this.#error(error);
    }
  }

  #hasSeenSetupWizard(state) {
    try {
      const storage = this.#browser.localStorage;
      if (!storage) throw new Error('localStorage nicht verfügbar');
      return storage.getItem(this.#setupWizardStorageKey) === (state.setupIdentity || '1');
    } catch {
      this.#status.textContent = 'Der Einrichtungsstatus kann nicht im Browser gelesen werden. Der Assistent wird möglicherweise erneut angeboten.';
      return false;
    }
  }

  #markSetupWizardSeen(state) {
    try {
      const storage = this.#browser.localStorage;
      if (!storage) throw new Error('localStorage nicht verfügbar');
      storage.setItem(this.#setupWizardStorageKey, state.setupIdentity || '1');
    } catch {
      this.#status.textContent = 'Der Einrichtungsstatus konnte nicht im Browser gespeichert werden. Der Assistent wird möglicherweise erneut angeboten.';
    }
  }

  #openPage() {
    if (!this.#active || this.#suspended || !this.#view || this.#page.disabled) return;
    try {
      const pageId = this.#view.current;
      const state = this.#controller.snapshot();
      const measurements = this.#services.freeformSupported ? this.#view.view?.measureGrid?.() : undefined;
      this.#generation += 1;
      this.#setActions(false, false);
      this.#view.stop();
      this.#view = null;
      this.#content.replaceChildren();
      const container = this.#panelContainer('page');
      this.#panel = new Schema5PagePanel({
        root: container, controller: this.#controller, pageId, services: this.#services,
        token: state.token, browser: this.#browser,
        freeformSupported: this.#services.freeformSupported === true, measurements,
        onClose: ({ requiresReload }) => {
          this.#panel = null;
          Promise.resolve().then(() => requiresReload
            ? this.#reload() : this.#display(this.#controller.snapshot(), this.#generation))
            .catch((error) => this.#error(error));
        },
      });
    } catch (error) {
      this.#content.replaceChildren();
      this.#error(error);
    }
  }

  #openWidgets(widgetId, deviceFirst = false, addContainer = false, widgetOptions = {}) {
    if (!this.#active || this.#suspended || !this.#view || this.#widgets.disabled) return;
    try {
      const pageId = this.#view.current;
      const state = this.#controller.snapshot();
      const page = (state.draft || state.live).pages.find(entry => entry.id === pageId);
      const selectedContainer = widgetId || page.renderAsPins === true ? undefined
        : [...this.#content.querySelectorAll('.cms-widget-selected')]
          .map(wrapper => wrapper.dataset.widgetId || wrapper.getAttribute('gs-id'))
          .find(id => page.widgets.some(widget => widget.id === id && widget.type === 'fhem-container'));
      let targetPosition;
      if (selectedContainer) {
        const container = [...this.#content.querySelectorAll('cms-widget-container')]
          .find(element => element.config?.id === selectedContainer);
        const children = [...(container?.children || [])].filter(child => child.slot === 'content');
        if (children.length) {
          if (container.phonePortrait || children.some(child => child.hidden || !child.assignedSlot)) {
            throw new Error('Einfügen in diesen Container ist nur bei sichtbaren Inhalten in der Desktopansicht möglich.');
          }
          const slot = children[0].assignedSlot;
          const bounds = slot.getBoundingClientRect();
          const scale = bounds.width / slot.offsetWidth;
          if (!(scale > 0)) throw new Error('Die Containerposition konnte nicht ermittelt werden.');
          const gap = Number.parseFloat(getComputedStyle(slot).rowGap) || 0;
          targetPosition = {x:0, y:Math.ceil(Math.max(...children.map(child =>
            (child.getBoundingClientRect().bottom - bounds.top) / scale)) + gap)};
          if (targetPosition.y > 2000) throw new Error('Der Container bietet keinen weiteren Platz zum Einfügen.');
        }
      }
      this.#generation += 1;
      this.#setActions(false, false);
      this.#view.lock();
      const container = this.#panelContainer('widgets');
      this.#panel = new Schema5WidgetPanel({
        root: container, controller: this.#controller, services: this.#services, pageId, token: state.token, widgetId, deviceFirst, addContainer,
        targetContainer:selectedContainer, targetPosition, widgetOptions,
        onClose: ({ requiresReload }) => {
          this.#panel = null;
          Promise.resolve().then(() => requiresReload
            ? this.#reload() : this.#display(this.#controller.snapshot(), this.#generation))
            .catch((error) => this.#error(error));
        },
      });
    } catch (error) {
      this.#content.replaceChildren();
      this.#error(error);
    }
  }

  #openFtuiImport() {
    if (!this.#active || this.#suspended || !this.#view || this.#ftuiImport.disabled) return;
    try {
      const state = this.#controller.snapshot();
      this.#generation += 1;
      this.#setActions(false, false);
      this.#view.stop();
      this.#view = null;
      this.#content.replaceChildren();
      const container = this.#panelContainer('ftui-import');
      this.#panel = new FtuiImportPanel({
        root: container, controller: this.#controller, token: state.token, browser: this.#browser, services: this.#services,
        services: { ...this.#services, ftuiDevices: () => this.#client.ftuiDevices(),
          ftuiSources: (root, device) => this.#client.ftuiSources(root, device),
          ftuiPage: (root, path, route) => this.#client.ftuiPage(root, path, route),
          fuipMigration: device => this.#client.fuipMigration(device),
          importDeviceMetadata: device => {
            if (!/^[A-Za-z0-9_.-]{1,128}$/.test(device) || ['.', '..'].includes(device)) throw new Error('Ungültiges Mapping-Device');
            return this.#client.jsonlist(device);
          },
          ftuiPagePreview: (root, path, route) => this.#client.ftuiPagePreview(root, path, route),
          fuipPagePreview: (route, page) => this.#client.fuipPagePreview(route, page),
          ftuiSourceUrl: (route, path) => this.#client.ftuiSourceUrl(route, path),
          fuipSourceUrl: (route, page) => this.#client.fuipSourceUrl(route, page) },
        onClose: ({ requiresReload }) => {
          this.#panel = null;
          Promise.resolve().then(() => requiresReload
            ? this.#reload() : this.#display(this.#controller.snapshot(), this.#generation))
            .catch(error => this.#error(error));
        },
      });
    } catch (error) {
      this.#content.replaceChildren();
      this.#error(error);
    }
  }

  #openNavigation() {
    if (!this.#active || this.#suspended || !this.#view || this.#widgets.disabled) return;
    try {
      const state = this.#controller.snapshot();
      const view = this.#view;
      this.#generation += 1;
      this.#setActions(false, false);
      this.#view.stop();
      this.#view = null;
      this.#content.replaceChildren();
      const container = this.#panelContainer('navigation');
      this.#panel = new Schema5NavigationPanel({
        root: container, controller: this.#controller, token: state.token, browser: this.#browser, services: this.#services,
        fitNavigation: (config) => this.#fitNavigation(config, view),
        onClose: ({ requiresReload }) => {
          this.#panel = null;
          Promise.resolve().then(() => requiresReload
            ? this.#reload() : this.#display(this.#controller.snapshot(), this.#generation))
            .catch((error) => this.#error(error));
        },
      });
    } catch (error) {
      this.#content.replaceChildren();
      this.#error(error);
    }
  }

  #measureWizardNavigation(config, canvas, layout, view) {
    const host = document.createElement('div');
    host.className = 'cms-schema5-grid';
    const step = canvas.snapGrid === 20 ? 20 : 1;
    const margin = Math.ceil(layout.margin / step) * step;
    const width = Math.floor((canvas.width - 2 * margin) / step) * step;
    Object.assign(host.style, {position:'absolute', visibility:'hidden', pointerEvents:'none', width:`${width}px`});
    host.style.setProperty('--cms-view-width', `${canvas.width}px`);
    const nav = view.navigation(config.pages[0].id, config, false);
    nav.setAttribute('data-adaptive', '');
    nav.style.height = 'auto';
    host.append(nav);
    this.#content.append(host);
    try {
      const height = Math.ceil(nav.getBoundingClientRect().height / step) * step;
      if (!Number.isFinite(height) || height < 1) throw new Error('Wizard-Navigation konnte nicht gemessen werden.');
      return height <= canvas.height / 3 ? Math.max(48, height) : 48;
    } finally {
      host.remove();
    }
  }

  #fitNavigation(config, view) {
    const host = document.createElement('div');
    host.className = 'cms-schema5-grid cms-grid-editable';
    Object.assign(host.style, { position: 'absolute', visibility: 'hidden', pointerEvents: 'none',
      width: 'calc(var(--cms-view-width) + var(--cms-view-gap))' });
    const pageId = config.pages[0].id;
    const nav = view.navigation(pageId, config, true);
    nav.setAttribute('data-adaptive', '');
    nav.style.marginRight = 'var(--cms-view-gap)';
    host.append(nav);
    this.#content.append(host);
    try {
      const columns = Number(config.settings.gridColumns);
      const cell = host.getBoundingClientRect().width / columns;
      const gap = Number.parseFloat(nav.ownerDocument.defaultView.getComputedStyle(nav).marginRight);
      if (!Number.isFinite(cell) || cell <= 0 || !Number.isFinite(gap)) {
        throw new Error('Navigationsgröße konnte nicht gemessen werden');
      }
      const required = measureSchema5Navigation(nav);
      const items = schema5GridItems(config, pageId);
      const item = items.find((entry) => entry.id === '__nav');
      item.w = Math.min(columns, Math.max(1, Math.ceil((required.width + gap) / cell)));
      item.h = Math.max(1, Math.ceil((required.height + gap) / cell));
      item.x = Math.min(item.x, columns - item.w);
      return applySchema5GridItems(config, pageId, items);
    } finally {
      host.remove();
    }
  }

  #restoreAppearance() {
    if (!this.#appearance) return;
    for (const [name, value] of this.#appearance) {
      if (value === null) document.documentElement.removeAttribute(name);
      else document.documentElement.setAttribute(name, value);
    }
    this.#appearance = null;
  }

  stop() {
    if (!this.#active) return;
    this.#active = false;
    this.#generation += 1;
    this.#devicePreview?.destroy();
    this.#devicePreview = null;
    this.#browser.removeEventListener('pagehide', this.#onHide);
    this.#browser.removeEventListener('pageshow', this.#onShow);
    this.#browser.removeEventListener('pointerdown', this.#onPointer);
    this.#unsubscribeInvalidation?.();
    this.#unsubscribeInvalidation = null;
    if (this.#view) this.#view.stop();
    if (this.#panel) this.#panel.suspend();
    this.#view = null;
    this.#panel = null;
    this.#root.replaceChildren();
    this.#restoreAppearance();
  }
}
