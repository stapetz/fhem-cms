import { isValidSetCommand } from './set-command.js';

export function satAudioTracks(result, mediaSource) {
  if (!result || result.status !== 'done' || !Array.isArray(result.tracks) || result.tracks.length > 128) {
    throw new Error('Ungültige SAT>IP-Tonspurliste.');
  }
  const mimeTypes = {mpeg:'audio/mpeg', aac:'audio/mp4; codecs="mp4a.40.2"',
    ac3:'audio/mp4; codecs="ac-3"', eac3:'audio/mp4; codecs="ec-3"'};
  const seen = new Set();
  const tracks = result.tracks.map(track => {
    if (!track || !Number.isInteger(track.pid) || track.pid < 1 || track.pid > 8190
      || seen.has(track.pid) || !Object.hasOwn(mimeTypes, track.codec)
      || typeof track.language !== 'string' || !/^(?:[a-z]{3})?$/.test(track.language)) {
      throw new Error('Ungültige SAT>IP-Tonspur.');
    }
    seen.add(track.pid);
    return {...track, supported:Boolean(mediaSource?.isTypeSupported(mimeTypes[track.codec]))};
  });
  // Nur ENIGMA2 meldet das Videoformat des Originalstreams.
  if (['h264', 'hevc', 'mpeg2'].includes(result.video)) tracks.video = result.video;
  return tracks;
}

export function chooseSatAudio(tracks, preference, legacy) {
  const compatible = tracks.filter(track => track.supported);
  return compatible.find(track => preference && track.codec === preference.codec
      && track.language === preference.language)
    || compatible.find(track => legacy === 'ac3' && track.codec === 'ac3')
    || compatible[0];
}

export async function loadSatAudio(url, signal, mediaSource) {
  const target = new URL(url, location.href);
  if (target.origin !== location.origin) throw new Error('Ungültige Streamquelle.');
  target.searchParams.set('audio', 'tracks');
  const response = await fetch(target, {signal, credentials:'same-origin', mode:'same-origin',
    cache:'no-store', redirect:'error'});
  if (!response.ok) throw new Error(`Tonspuren konnten nicht geladen werden (HTTP ${response.status}).`);
  return satAudioTracks(await response.json(), mediaSource);
}

export async function loadSatEpg(url, signal) {
  const target = new URL(url, location.href);
  if (target.origin !== location.origin) throw new Error('Ungültige Streamquelle.');
  target.searchParams.delete('audio');
  target.searchParams.set('epg', 'now');
  const response = await fetch(target, {signal, credentials:'same-origin', mode:'same-origin',
    cache:'no-store', redirect:'error'});
  if (!response.ok) throw new Error(`EPG konnte nicht geladen werden (HTTP ${response.status}).`);
  const result = await response.json();
  if (!result || !['done', 'pending', 'unavailable', 'error'].includes(result.status)
    || (result.status === 'done' && !result.current && !result.next)
    || (result.error !== undefined && (typeof result.error !== 'string' || result.error.length > 1024))
    || ['current', 'next'].some(key => result[key] !== undefined && (!result[key]
      || (result[key].start !== undefined && (!Number.isSafeInteger(result[key].start)
        || !Number.isSafeInteger(result[key].duration) || result[key].duration < 0 || result[key].duration > 359999))
      || (result[key].duration !== undefined && result[key].start === undefined)
      || typeof result[key].title !== 'string' || result[key].title.length > 256
      || /[\x00-\x1f\x7f-\x9f]/.test(result[key].title)
      || ['description', 'extendedDescription'].some(field => result[key][field] !== undefined
        && (typeof result[key][field] !== 'string' || result[key][field].length > 4096
          || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(result[key][field])))
      || ['localStart', 'localEnd'].some(field => result[key][field] !== undefined
        && (typeof result[key][field] !== 'string' || !/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(result[key][field])))))) {
    throw new Error('Ungültige SAT>IP-Sendungsinformationen.');
  }
  if (result.status === 'error') throw new Error(result.error || 'EPG konnte nicht gelesen werden.');
  return result;
}

export function filterSatChannels(channels, search) {
  const query = search.trim().toLocaleLowerCase();
  return channels.filter(channel => channel.name.replaceAll('_', ' ').toLocaleLowerCase().includes(query));
}

export function enigmaChannels(result) {
  if (!result || !['done', 'pending'].includes(result.status)) {
    throw new Error('Ungültige ENIGMA2-Senderliste.');
  }
  if (result.status === 'pending') return [];
  if (!Array.isArray(result.channels) || result.channels.length > 5000) {
    throw new Error('Ungültige ENIGMA2-Senderliste.');
  }
  const seen = new Set();
  return result.channels.map(channel => {
    if (!channel || typeof channel !== 'object' || Array.isArray(channel)
      || typeof channel.id !== 'string' || !/^(?:[0-9A-Fa-f]{1,8}:){10}$/.test(channel.id)
      || seen.has(`${channel.bouquet}\0${channel.id}`) || typeof channel.name !== 'string' || !channel.name.trim()
      || channel.name.length > 256 || /[\x00-\x1f\x7f-\x9f]/.test(channel.name)
      || typeof channel.bouquet !== 'string' || channel.bouquet.length > 256
      || /[\x00-\x1f\x7f-\x9f]/.test(channel.bouquet)
      || !['tv', 'radio'].includes(channel.kind)) {
      throw new Error('Ungültiger ENIGMA2-Sendereintrag.');
    }
    seen.add(`${channel.bouquet}\0${channel.id}`);
    return channel;
  });
}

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

export function satDiscoveryDevices(result) {
  if (!result || !Array.isArray(result.devices) || result.devices.length > 64) {
    throw new Error('Ungültige SAT>IP-Geräteliste');
  }
  return result.devices.map(device => {
    if (!device || typeof device !== 'object' || Array.isArray(device)
      || typeof device.host !== 'string'
      || !/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(device.host)
      || device.host.split('.').some(part => Number(part) > 255)
      || !Number.isInteger(device.port) || device.port < 1 || device.port > 65535
      || typeof device.friendlyName !== 'string' || !device.friendlyName.trim()
      || device.friendlyName.length > 256 || /[\x00-\x1f\x7f]/.test(device.friendlyName)
      || typeof device.satipCap !== 'string' || device.satipCap.length > 256
      || device.satipCap.split(',').some(entry => !/^(?:DVBS2|DVBS|DVBC|DVBT2|DVBT)-[1-9]\d?$/.test(entry.trim()))
      || !Array.isArray(device.tuners) || device.tuners.length < 1 || device.tuners.length > 16
      || device.tuners.some(tuner => !tuner || !['DVBS2', 'DVBS', 'DVBC', 'DVBT2', 'DVBT'].includes(tuner.type)
        || !Number.isInteger(tuner.count) || tuner.count < 1 || tuner.count > 99)) {
      throw new Error('Ungültige SAT>IP-Gerätebeschreibung');
    }
    return device;
  });
}

export async function discoverSatDevices(action, host, signal) {
  if (typeof action !== 'function') throw new Error('SAT>IP-Suche ist nicht verfügbar');
  let result = await action('start', host, signal);
  const deadline = Date.now() + 215000;
  if (result.status === 'done') result = await action('status', undefined, signal);
  while (result.status === 'running') {
    if (Date.now() >= deadline) throw new Error('Zeitüberschreitung bei der SAT>IP-Suche');
    await new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(new DOMException('Abgebrochen', 'AbortError')); return; }
      const onAbort = () => { clearTimeout(timer); reject(new DOMException('Abgebrochen', 'AbortError')); };
      const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, 500);
      signal?.addEventListener('abort', onAbort, {once:true});
    });
    result = await action('status', undefined, signal);
  }
  if (result.status !== 'done') throw new Error('SAT>IP-Suche wurde nicht abgeschlossen');
  return {devices:satDiscoveryDevices(result), warnings:result.warnings || []};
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
        if (response.status === 422) {
          const message = await response.text();
          throw new Error(['SATIP_AUDIO_UNAVAILABLE', 'SATIP_AC3_UNAVAILABLE'].includes(message)
            ? message : 'Stream HTTP 422');
        }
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