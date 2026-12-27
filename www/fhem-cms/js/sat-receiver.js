import { isValidSetCommand } from './set-command.js';

export function receiverCommands(device) {
  if (device?.type !== 'ENIGMA2' || typeof device.sets !== 'string') return new Set();
  return new Set(device.sets.split(/\s+/).map(entry => entry.split(':', 1)[0])
    .filter(name => ['channel', 'channelUp', 'channelDown', 'volumeUp', 'volumeDown', 'mute', 'toggle'].includes(name)));
}

export function receiverChannels(device) {
  if (!receiverCommands(device).has('channel') || typeof device?.readings?.channelList !== 'string') return [];
  const entry = device.sets.split(/\s+/).find(value => value.startsWith('channel:'));
  const offered = new Set((entry?.slice('channel:'.length) || '').split(','));
  return [...new Set(device.readings.channelList.split(','))]
    .filter(channel => offered.has(channel) && /^[A-Za-z0-9_.+-]{1,32}$/.test(channel)
      && isValidSetCommand(`channel ${channel}`))
    .slice(0, 200);
}

export function createSatStreamLoader(mpegts) {
  return class SatStreamLoader extends mpegts.BaseLoader {
    constructor() {
      super('fhem-sat-stream');
      this.controller = new AbortController();
      this.aborted = false;
      this.received = 0;
    }

    open(source, range) {
      this._status = mpegts.LoaderStatus.kConnecting;
      void this.read(source, range);
    }

    async read(source, range) {
      try {
        const url = new URL(source.url, location.href);
        if (url.origin !== location.origin || range.from !== 0) throw new Error('Ungültige Streamquelle');
        const response = await fetch(url, {signal:this.controller.signal, credentials:'same-origin',
          mode:'same-origin', cache:'no-store', redirect:'error'});
        if (this.aborted) return;
        if (!response.ok || !response.body) throw new Error(`Stream HTTP ${response.status}`);
        this.reader = response.body.getReader();
        this._status = mpegts.LoaderStatus.kBuffering;
        const chunks = [];
        let length = 0;
        let initial = true;
        const limit = 128 * 1024; // statt 1024 * 1024 (spart mehrere Sekunden beim Start)
        const send = bytes => {
          const start = this.received;
          this.received += bytes.byteLength;
          this._onDataArrival?.(bytes.slice().buffer, start, this.received);
        };
        const flush = () => {
          if (!initial || !length) return;
          const bytes = new Uint8Array(length);
          let offset = 0;
          for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
          chunks.length = 0;
          length = 0;
          initial = false;
          send(bytes);
        };
        while (!this.aborted) {
          const result = await this.reader.read();
          if (this.aborted) return;
          if (result.done) {
            flush();
            this._status = mpegts.LoaderStatus.kComplete;
            this._onComplete?.(0, this.received - 1);
            return;
          }
          const bytes = result.value;
          if (initial) {
            const count = Math.min(limit - length, bytes.byteLength);
            chunks.push(bytes.slice(0, count));
            length += count;
            if (length === limit) flush();
            if (!initial && count < bytes.byteLength) send(bytes.subarray(count));
          } else send(bytes);
        }
      } catch (error) {
        if (this.aborted) return;
        this._status = mpegts.LoaderStatus.kError;
        this._onError?.(mpegts.LoaderErrors.EXCEPTION, {code:-1, msg:error?.message || 'Streamfehler'});
      }
    }

    abort() {
      this.aborted = true;
      this.controller.abort();
      if (this.reader) void this.reader.cancel().catch(() => {});
      this._status = mpegts.LoaderStatus.kComplete;
    }

    destroy() {
      this.abort();
      super.destroy();
    }
  };
}