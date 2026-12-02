import { ASSET_IMAGE, assetImageUrl } from './asset-contract.js';

const MAX_IMAGES = 2000;

export function loadSlideshowImage(source, signal) {
  if (typeof source !== 'string' || !ASSET_IMAGE.test(source)
    || !signal || typeof signal.addEventListener !== 'function'
    || typeof signal.removeEventListener !== 'function') {
    throw new Error('Ungültiger Slideshow-Bildladeauftrag');
  }
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Bildladen abgebrochen', 'AbortError'));
      return;
    }
    const url = assetImageUrl(source);
    const image = new Image();
    const cleanup = () => {
      signal.removeEventListener('abort', aborted);
      image.onload = null;
      image.onerror = null;
    };
    const aborted = () => {
      cleanup();
      image.removeAttribute('src');
      reject(new DOMException('Bildladen abgebrochen', 'AbortError'));
    };
    image.onload = () => { cleanup(); resolve(); };
    image.onerror = () => { cleanup(); reject(new Error('Slideshow-Bild konnte nicht geladen werden.')); };
    signal.addEventListener('abort', aborted, { once: true });
    try {
      image.src = url;
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export class SlideshowPlayback {
  constructor({ load, onChange, onLoop = null,
    setTimer = (callback, delay) => globalThis.setTimeout(callback, delay),
    clearTimer = id => globalThis.clearTimeout(id) }) {
    if (typeof load !== 'function' || typeof onChange !== 'function'
      || (onLoop !== null && typeof onLoop !== 'function')
      || typeof setTimer !== 'function' || typeof clearTimer !== 'function') {
      throw new Error('Ungültige Slideshow-Dienste');
    }
    this.load = load;
    this.onChange = onChange;
    this.onLoop = onLoop;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.sources = [];
    this.failed = new Set();
    this.index = -1;
    this.timer = null;
    this.abort = null;
    this.generation = 0;
    this.disposed = false;
  }

  async configure({ sources, autoplay, interval, preserveCurrent = false }) {
    if (this.disposed) throw new Error('Slideshow wurde bereits beendet');
    if (!Array.isArray(sources) || sources.length > MAX_IMAGES
      || sources.some(source => typeof source !== 'string' || !ASSET_IMAGE.test(source))
      || new Set(sources).size !== sources.length
      || typeof autoplay !== 'boolean' || typeof preserveCurrent !== 'boolean'
      || !Number.isInteger(interval) || interval < 1 || interval > 3600) {
      throw new Error('Ungültige Slideshow-Konfiguration');
    }
    const currentSource = preserveCurrent && this.index >= 0 ? this.sources[this.index] : null;
    const currentIndex = currentSource === null ? -1 : sources.indexOf(currentSource);
    this.cancel();
    this.sources = [...sources];
    this.failed.clear();
    this.autoplay = autoplay;
    this.interval = interval * 1000;
    this.index = -1;
    if (!sources.length) {
      this.onChange({ status: 'empty', index: -1, source: null, total: 0 });
      return;
    }
    await this.show(currentIndex < 0 ? 0 : currentIndex, 1);
  }

  cancel() {
    this.generation++;
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    this.abort?.abort();
    this.abort = null;
  }

  async move(direction) {
    if (this.disposed) throw new Error('Slideshow wurde bereits beendet');
    if (direction !== 1 && direction !== -1) throw new Error('Ungültige Slideshow-Richtung');
    if (!this.sources.length || this.index < 0) return;
    this.cancel();
    if (direction === 1 && this.onLoop) {
      const next = this.sources.findIndex((source, index) => index > this.index && !this.failed.has(source));
      if (next < 0) {
        const generation = this.generation;
        try {
          await this.onLoop();
        } catch (error) {
          if (!this.disposed && generation === this.generation) {
            this.cancel();
            this.onChange({status: 'error', index: this.index, source: this.sources[this.index],
              total: this.sources.length, message: 'Slideshow-Bildquellen konnten nicht aktualisiert werden.'});
          }
          return;
        }
        if (this.disposed || generation !== this.generation) return;
      }
    }
    await this.show((this.index + direction + this.sources.length) % this.sources.length, direction);
  }

  async select(index) {
    if (this.disposed) throw new Error('Slideshow wurde bereits beendet');
    if (!Number.isInteger(index) || index < 0 || index >= this.sources.length) {
      throw new Error('Ungültiger Slideshow-Bildindex');
    }
    await this.show(index, 1);
  }

  async show(start, direction) {
    this.cancel();
    const generation = this.generation;
    const abort = new AbortController();
    this.abort = abort;
    const count = this.sources.length;
    for (let offset = 0; offset < count; offset++) {
      const index = (start + direction * offset + count) % count;
      const source = this.sources[index];
      if (this.failed.has(source)) continue;
      try {
        await this.load(source, abort.signal);
      } catch (error) {
        if (generation !== this.generation) return;
        this.failed.add(source);
        continue;
      }
      if (generation !== this.generation) return;
      this.index = index;
      this.onChange({ status: 'ready', index, source, total: count, failed: [...this.failed] });
      if (generation !== this.generation) return;
      if (this.autoplay && count - this.failed.size > 1) {
        this.timer = this.setTimer(() => {
          this.timer = null;
          void this.move(1);
        }, this.interval);
      }
      void this.preload(index, generation, abort.signal);
      return;
    }
    if (generation !== this.generation) return;
    this.index = -1;
    this.onChange({ status: 'error', index: -1, source: null, total: count,
      message: 'Keines der Slideshow-Bilder konnte geladen werden.' });
  }

  async preload(index, generation, signal) {
    for (let offset = 1; offset < this.sources.length; offset++) {
      const source = this.sources[(index + offset) % this.sources.length];
      if (this.failed.has(source)) continue;
      try {
        await this.load(source, signal);
        return;
      } catch (error) {
        if (generation !== this.generation) return;
        this.failed.add(source);
        this.onChange({ status: 'ready', index, source: this.sources[index],
          total: this.sources.length, failed: [...this.failed] });
        if (generation !== this.generation) return;
        if (this.sources.length - this.failed.size <= 1 && this.timer !== null) {
          this.clearTimer(this.timer);
          this.timer = null;
        }
      }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.cancel();
    this.disposed = true;
    this.sources = [];
    this.failed.clear();
    this.index = -1;
  }
}
