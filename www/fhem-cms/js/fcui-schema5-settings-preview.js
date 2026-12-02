import { deviceSize, previewDeviceType } from './device-preview.js';
import { schema5GridItems } from './fcui-schema5-layout.js';
import { CMS_THEMES, navigationStyle, schema5PageBackground, setLiquidAppearance } from './fcui-schema5-appearance.js';
import { assetImageUrl } from './asset-contract.js';

const READY = 'fhem-cms-settings-preview-ready';
const UPDATE = 'fhem-cms-settings-preview-update';
const ERROR = 'fhem-cms-settings-preview-error';
const UPDATED = 'fhem-cms-settings-preview-updated';
const THEMES = CMS_THEMES.map(([value]) => value);

export class Schema5SettingsPreview {
  constructor({ browser, pageId, onStatus }) {
    this.browser = browser;
    this.pageId = pageId;
    this.onStatus = onStatus;
    this.origin = new URL(browser.location.href).origin;
    this.ready = false;
    this.closed = false;
    this.revision = 0;
    this.element = document.createElement('section');
    this.element.className = 'cms-settings-preview';
    const heading = document.createElement('p');
    heading.textContent = 'Vorschau';
    this.status = document.createElement('p');
    this.status.setAttribute('role', 'status');
    this.status.textContent = 'Seitenvorschau wird geladen …';
    this.stage = document.createElement('div');
    this.stage.className = 'cms-settings-preview-stage';
    this.frame = document.createElement('iframe');
    this.frame.title = 'Vorschau der aktuellen Seite im Smartphone-Querformat';
    this.frame.inert = true;
    this.frame.tabIndex = -1;
    this.stage.append(this.frame);
    this.element.append(heading, this.stage, this.status);
    this.onMessage = (event) => {
      if (this.closed || event.origin !== this.origin || event.source !== this.frame.contentWindow) return;
      if (event.data?.type === READY) {
        this.ready = true;
        this.status.textContent = '';
        this.status.removeAttribute('data-error');
        this.send();
      } else if (event.data?.type === ERROR) {
        if (event.data.revision !== this.revision) return;
        browser.clearTimeout(this.timeout);
        this.status.textContent = `Seitenvorschau nicht verfügbar: ${event.data.message}`;
        this.status.setAttribute('data-error', '');
        this.onStatus?.('error');
      } else if (event.data?.type === UPDATED) {
        if (event.data.revision !== this.revision) return;
        browser.clearTimeout(this.timeout);
        this.status.textContent = '';
        this.status.removeAttribute('data-error');
        this.onStatus?.('updated');
      }
    };
    browser.addEventListener('message', this.onMessage);
    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(this.stage);
  }

  fit() {
    if (!this.width) return;
    const scale = Math.min(1, this.stage.clientWidth / this.width, this.browser.innerHeight * 0.48 / this.height);
    this.frame.style.transform = `scale(${scale})`;
    this.stage.style.height = `${this.height * scale}px`;
  }

  update(config, preset, dimensions = null, magicBackground = false) {
    if (typeof magicBackground !== 'boolean') throw new Error('Ungültiger Vorschauhintergrund');
    this.magicBackground = magicBackground;
    this.config = config;
    this.revision++;
    this.onStatus?.('loading');
    const canvas = config.settings.pageCanvas ?? config.pages.find(page => page.id === this.pageId)?.canvas;
    if (dimensions && (!Number.isInteger(dimensions.width) || dimensions.width < 200 || dimensions.width > 7680
      || !Number.isInteger(dimensions.height) || dimensions.height < 200 || dimensions.height > 7680
      || !['mobile', 'tablet', 'desktop'].includes(dimensions.type))) {
      throw new Error('Ungültige Vorschaugröße');
    }
    const size = dimensions || (canvas ? deviceSize(preset, false) || canvas : deviceSize('iphone-se', true));
    const type = dimensions?.type || (canvas ? previewDeviceType(preset) : 'mobile');
    this.width = size.width;
    this.height = size.height;
    this.frame.style.width = `${size.width}px`;
    this.frame.style.height = `${size.height}px`;
    this.frame.title = `Seitenvorschau (${size.width} × ${size.height} px)`;
    this.fit();
    this.browser.clearTimeout(this.timeout);
    this.timeout = this.browser.setTimeout(() => {
      this.status.textContent = 'Seitenvorschau konnte nicht geladen werden.';
      this.status.setAttribute('data-error', '');
      this.onStatus?.('error');
    }, 15000);
    if (type !== this.type) {
      this.type = type;
      this.ready = false;
      const url = new URL(this.browser.location.href);
      url.search = '?mode=preview&cms-page-settings-preview=1';
      url.searchParams.set('cms-device', type);
      url.hash = `#/${this.pageId}`;
      this.status.textContent = 'Seitenvorschau wird geladen …';
      this.status.removeAttribute('data-error');
      this.frame.src = url.href;
    }
    this.send();
  }

  send() {
    if (this.closed || !this.ready || !this.config) return;
    this.frame.contentWindow.postMessage({
      type: UPDATE, pageId: this.pageId, config: this.config, revision: this.revision,
      magicBackground: this.magicBackground,
    }, this.origin);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.browser.clearTimeout(this.timeout);
    this.browser.removeEventListener('message', this.onMessage);
    this.observer.disconnect();
    this.frame.remove();
  }
}

export function listenForSettingsPreview({ view, browser = window }) {
  const origin = new URL(browser.location.href).origin;
  let pending;
  let running = false;
  let closed = false;
  let usedMagicBackground = false;
  const report = (error, revision) => browser.parent.postMessage({
    type: ERROR, message: error.message || String(error), revision,
  }, origin);
  const apply = async () => {
    if (running) return;
    running = true;
    let revision;
    try {
      while (pending && !closed) {
        const { config, pageId, magicBackground } = pending;
        revision = pending.revision;
        pending = null;
        schema5GridItems(config, pageId);
        if (!THEMES.includes(config.theme || 'dark')) throw new Error('Ungültiges Theme');
        const background = schema5PageBackground(config, pageId);
        const image = background ? `url("${new URL(assetImageUrl(background, browser.location.href), browser.location.href).href}")` : 'none';
        const root = document.documentElement;
        root.setAttribute('data-cms-theme', config.theme || 'dark');
        root.setAttribute('data-cms-frames', config.settings.showFrames === false ? 'off' : 'on');
        root.style.setProperty('--cms-widget-title-align', config.settings.titleAlign || 'left');
        root.style.setProperty('--cms-page-image', image);
        setLiquidAppearance(root, config.settings);
        view.root.style.setProperty('--cms-widget-title-align', config.settings.titleAlign || 'left');
        const page = config.pages.find(entry => entry.id === pageId);
        const previous = view.config.pages.find(entry => entry.id === pageId);
        const sharedFrameChanged = ['pageCanvas', 'pageNavigationRect'].some(key =>
          JSON.stringify(view.config.settings[key]) !== JSON.stringify(config.settings[key]));
        const sharedBackgroundChanged = config.settings.pageCanvas
          && (!previous || background !== schema5PageBackground(view.config, pageId));
        const navigationChanged = JSON.stringify(view.config.navigation) !== JSON.stringify(config.navigation)
          || JSON.stringify(view.config.pages.map(({id, title, kiosk}) => ({id, title, kiosk})))
            !== JSON.stringify(config.pages.map(({id, title, kiosk}) => ({id, title, kiosk})));
        if (view.current !== pageId || view.config.settings.gridColumns !== config.settings.gridColumns
          || sharedFrameChanged || sharedBackgroundChanged || navigationChanged
          || magicBackground !== usedMagicBackground
          || ((page?.layoutMode === 'freeform' || previous?.layoutMode === 'freeform')
            && (JSON.stringify(page) !== JSON.stringify(previous)
              || background !== schema5PageBackground(view.config, pageId)))) {
          view.clearPage();
          view.config = config;
          await view.showPage(pageId);
        } else {
          view.config = config;
          if (config.settings.pageCanvas || page?.layoutMode === 'freeform') root.style.setProperty('--cms-page-image', 'none');
        }
        for (const nav of view.root.querySelectorAll('.cms-nav')) {
          nav.setAttribute('data-nav-style', navigationStyle(config.navigation));
        }
        if (magicBackground && !background) {
          const builtin = `url("${new URL('../images/sunnybeach.jpg', import.meta.url).href}")`;
          const viewport = view.root.querySelector('.cms-freeform-viewport');
          if (viewport) viewport.style.setProperty('--cms-canvas-image', builtin);
          else root.style.setProperty('--cms-page-image', builtin);
        }
        usedMagicBackground = magicBackground;
        if (!pending && !closed) browser.parent.postMessage({ type: UPDATED, revision }, origin);
      }
    } catch (error) {
      report(error, revision);
    } finally {
      running = false;
      if (pending && !closed) void apply();
    }
  };
  const onMessage = event => {
    if (closed || event.origin !== origin || event.source !== browser.parent || event.data?.type !== UPDATE) return;
    if (event.data.magicBackground !== undefined && typeof event.data.magicBackground !== 'boolean') {
      report(new Error('Ungültiger Vorschauhintergrund'), event.data.revision);
      return;
    }
    pending = { config: event.data.config, pageId: event.data.pageId, revision: event.data.revision,
      magicBackground: event.data.magicBackground === true };
    void apply();
  };
  const close = () => {
    closed = true;
    browser.removeEventListener('message', onMessage);
    browser.removeEventListener('pagehide', close);
  };
  browser.addEventListener('message', onMessage);
  browser.addEventListener('pagehide', close);
  browser.parent.postMessage({ type: READY }, origin);
  return close;
}
