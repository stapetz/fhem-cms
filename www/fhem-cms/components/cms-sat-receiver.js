import { LitElement, css, html, unsafeCSS } from '../js/fcui-runtime.js';
import { isValidName } from '../js/fhem-client.js';
import { createSatStreamLoader, receiverChannels, receiverCommands } from '../js/sat-receiver.js';
import { openDevicePicker } from '../js/device-picker.js';
import { showCmsModal } from '../js/modal-dialog.js';
import { dialogGroupStyles } from '../js/dialog-groups.js';
import { widgetDesignCss } from '../js/widget-design.js';

export class FHEMCMSSatReceiver extends LitElement {
  static properties = {
    config:{attribute:false}, data:{attribute:false}, stale:{attribute:false}, services:{attribute:false},
    viewOnly:{type:Boolean, attribute:'view-only'}, controlsOpen:{state:true}, playing:{state:true}, loading:{state:true},
    message:{state:true}, formError:{state:true}, busy:{state:true}, draft:{state:true}, isNew:{state:true},
    channelOverride:{state:true},
  };

  static styles = css`
    ${unsafeCSS(widgetDesignCss)}
    :host { display:block; height:100%; min-width:0; min-height:0; container-type:inline-size; }
    * { box-sizing:border-box; }
    .tile { display:flex; flex-direction:column; height:100%; gap:8px; overflow:hidden; padding:10px; }
    header { flex:none; padding-bottom:4px; }
    .subtitle { flex:none; min-width:0; color:var(--cms-muted,#a5c9b2); font-size:.75rem;
      line-height:1.2; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .screen { position:relative; flex:1 1 0; min-height:72px; background:#000; overflow:hidden; border-radius:6px; }
    video { position:absolute; inset:0; display:block; width:100%; height:100%; object-fit:contain; }
    .start { position:absolute; inset:0; display:grid; place-items:center; }
    .start[hidden] { display:none; }
    .start button { background:rgba(0,0,0,.7); color:#fff; }
    .info { flex:none; min-width:0; display:flex; align-items:center; gap:8px; }
    .program { min-width:0; flex:1; }
    .program strong, .program span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .program strong { font-size:.9rem; }
    .program span, .status { color:var(--cms-muted,#a5c9b2); font-size:.75rem; }
    .status { margin:0; flex:none; }
    .status:empty { display:none; }
    .remote { position:absolute; inset:auto 0 0; z-index:2; max-height:100%; overflow:auto;
      padding:8px; display:grid; gap:8px; background:var(--cms-dialog-surface,var(--cms-surface,#202e27));
      backdrop-filter:blur(16px) saturate(180%); }
    .remote[hidden] { display:none; }
    .remote label, .remote button, .remote select { font-size:.875rem; }
    .remote-controls { display:grid; grid-template-columns:repeat(3,minmax(48px,1fr)); gap:4px; }
    button, select, input { min-width:0; min-height:48px; font:inherit; color:inherit;
      border:1px solid var(--cms-border,#43564a); border-radius:8px; background:var(--cms-surface-raised,#2a3b32); }
    button { cursor:pointer; padding:6px; }
    button:disabled, select:disabled { opacity:.55; cursor:default; }
    .remote-toggle { flex:none; width:48px; padding:0; font-size:1.35rem; }
    :focus-visible { outline:2px solid var(--cms-accent,#8fd0a8); outline-offset:2px; }
    dialog { width:min(94vw,36rem); max-height:94vh; overflow:auto; padding:20px;
      border:1px solid var(--cms-border,#43564a); border-radius:1rem;
      background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); color:var(--cms-text,#edf4ef); }
    dialog::backdrop { background:var(--cms-backdrop,rgb(0 0 0 / .6)); }
    form { display:grid; gap:12px; }
    ${unsafeCSS(dialogGroupStyles)}
    label { display:grid; gap:4px; }
    input:not([type=checkbox]):not([type=radio]) { width:100%; padding:8px; }
    input[type=checkbox] { width:24px; height:24px; min-height:24px; }
    .segments { display:flex; flex-wrap:wrap; gap:8px; }
    .segments label { display:flex; align-items:center; gap:8px; min-height:48px; }
    .segments input { width:20px; height:20px; min-height:20px; }
    .device-row { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; }
    .actions { display:flex; flex-wrap:wrap; gap:8px; justify-content:flex-end; }
    .danger { margin-right:auto; }
    [role=alert] { color:var(--cms-danger,#ffb4a8); }
    @container (max-width:220px) { .program span { display:none; } .tile { padding:6px; } }
  `;

  constructor() {
    super();
    this.config = {};
    this.data = null;
    this.services = null;
    this.viewOnly = false;
    this.stale = null;
    
    this.playing = false;
    this.loading = false;
    this.message = '';
    this.formError = '';
    this.busy = false;
    this.draft = {};
    this.isNew = false;
    this.player = null;
    this.channelOverride = null;
    this.activeChannel = '';
    this.playRevision = 0;
    this.restartTimer = null;
    this.pickerAbort = new AbortController();
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.pickerAbort.signal.aborted) this.pickerAbort = new AbortController();
  }

  disconnectedCallback() {
    this.stopStream();
    this.pickerAbort.abort();
    super.disconnectedCallback();
  }

  get snapshot() { return this.data; }
  get device() { return Array.isArray(this.data) ? this.data.find(item => item.name === this.config.device) : null; }
  get reference() { return this.device?.readings?.servicereference || ''; }
  get canOperate() {
    return this.isConnected && this.viewOnly && !this.inert && !this.services?.editing && !this.stale
      && this.device?.type === 'ENIGMA2' && isValidName(this.config.device);
  }

  updated(changed) {
    // Debug: Zeigt, WANN und WODURCH controlsOpen sich veraendert
    console.warn('[Sat-Receiver] controlsOpen:', this.controlsOpen, '| update keys:', changed && [...changed.keys()]);
    const previous = changed.get('config');
    if ((this.playing || this.loading) && previous && (previous.id !== this.config?.id || previous.device !== this.config?.device
      || (previous.streamMode || 'transcoded') !== (this.config?.streamMode || 'transcoded'))) {
      this.stopStream();
      return;
    }
    if (!this.playing && !this.loading) return;
    if (!this.canOperate) {
      this.stopStream();
      return;
    }
    if (changed.has('channelOverride')) {
      const target = this.channelOverride || '';
      if (this.activeChannel !== target) {
        this.stopStream();
        if (this.reference || target) {
          this.restartTimer = setTimeout(() => void this.startStream(), 80);
        }
      }
      return;
    }
    if (!this.channelOverride && changed.has('data') && this.activeReference && this.activeReference !== this.reference) {
      this.stopStream();
      if (this.reference) {
        this.restartTimer = setTimeout(() => void this.startStream(), 80);
      }
    }
  }

  async startStream() {
    if (!this.canOperate || this.playing || this.loading || !(this.reference || this.channelOverride) || typeof this.services?.satStreamUrl !== 'function') return;
    const revision = ++this.playRevision;
    const reference = this.reference || '';
    this.activeReference = reference;
    this.message = '';
    this.loading = true;
    try {
      const targetChannel = this.channelOverride || '';
      const url = this.services.satStreamUrl(this.config.id, targetChannel);
      const {default:mpegts} = await import('../js/fcui-sat-runtime.js');
      if (revision !== this.playRevision) return;
      if (!this.canOperate || reference !== (this.reference || '')) { this.stopStream(); return; }
      if (!mpegts.getFeatureList().mseLivePlayback) throw new Error('Dieser Browser unterstützt den Livestream nicht.');
      const video = this.shadowRoot.querySelector('video');
      const player = mpegts.createPlayer({type:'mpegts', isLive:true, url},
        {enableWorker:false, enableStashBuffer:false, stashInitialSize:64 * 1024,
          liveBufferLatencyChasing:true, customLoader:createSatStreamLoader(mpegts)});
      this.player = player;
      this.activeChannel = targetChannel;
      player.on(mpegts.Events.ERROR, () => {
        if (revision !== this.playRevision) return;
        this.stopStream();
        this.message = 'Stream nicht verfügbar oder Videoformat wird nicht unterstützt.';
      });
      player.attachMediaElement(video);
      video.muted = false;
      video.volume = 0.3;
      player.load();
      this.playing = true;
      await this.updateComplete;
      if (revision !== this.playRevision) return;
      if (!this.canOperate) { this.stopStream(); return; }
      await player.play();
    } catch (error) {
      if (revision !== this.playRevision) return;
      this.stopStream();
      this.message = error?.message || 'Stream konnte nicht gestartet werden.';
    }
  }

  stopStream() {
    clearTimeout(this.restartTimer);
    this.playRevision++;
    const player = this.player;
    this.player = null;
    this.activeReference = '';
    this.activeChannel = '';
    this.playing = false;
    this.loading = false;
    if (player) {
      try { player.pause(); player.unload(); player.detachMediaElement(); player.destroy(); } catch {}
    }
  }

  async send(command, value) {
    if (!this.canOperate || this.busy || !receiverCommands(this.device).has(command)) return;
    if (command === 'channel' && (!value || !receiverChannels(this.device).includes(value))) return;
    this.busy = true;
    this.message = '';
    try {
      if (command === 'channel') {
        this.channelOverride = value;
      } else if (command === 'channelUp' || command === 'channelDown') {
        const channels = receiverChannels(this.device);
        const current = this.channelOverride ?? this.device?.readings?.channel;
        const index = channels.indexOf(current);
        if (index !== -1 && channels.length > 1) {
          this.channelOverride = command === 'channelUp'
            ? channels[(index + 1) % channels.length]
            : channels[(index - 1 + channels.length) % channels.length];
        }
      } else if (command === 'volumeUp') {
        const video = this.shadowRoot.querySelector('video');
        if (video) {
          video.muted = false;
          video.volume = Math.min(1, Number((video.volume + 0.1).toFixed(2)));
        }
      } else if (command === 'volumeDown') {
        const video = this.shadowRoot.querySelector('video');
        if (video) {
          video.volume = Math.max(0, Number((video.volume - 0.1).toFixed(2)));
        }
      } else if (command === 'mute') {
        const video = this.shadowRoot.querySelector('video');
        if (video) {
          video.muted = !video.muted;
        }
      } else if (command === 'toggle') {
        // Echten Receiver ein-/ausschalten (damit er aus dem Standby aufwacht)
        if (this.playing || this.loading) this.stopStream();
        await this.services.setCommand(this.config.device, 'toggle');
        await this.startStream();
      } else {
        await this.services.setCommand(this.config.device, command, value);
      }
      this.requestUpdate();
    } catch (error) {
      this.message = error?.message || 'Befehl fehlgeschlagen.';
    } finally {
      this.busy = false;
    }
  }

  async openConfig({isNew = false} = {}) {
    this.isNew = isNew;
    this.draft = {...this.config};
    this.formError = '';
    await this.updateComplete;
    if (this.isConnected) showCmsModal(this.shadowRoot.querySelector('[data-dialog]'));
  }

  async pickDevice() {
    const selected = await openDevicePicker({services:this.services, title:'Sat-Receiver wählen',
      accept:device => device.type === 'ENIGMA2', signal:this.pickerAbort.signal});
    if (!selected || !this.isConnected || !this.shadowRoot.querySelector('[data-dialog]')?.open) return;
    this.draft = {...this.draft, device:selected.name};
    this.formError = '';
    await this.updateComplete;
    this.shadowRoot.querySelector('form')?.dispatchEvent(new Event('change', {bubbles:true}));
  }

  collectWidget() {
    const title = (this.draft.title || '').trim();
    const subtitle = (this.draft.subtitle || '').trim();
    if (!isValidName(this.draft.device)) throw new Error('Bitte einen Sat-Receiver auswählen.');
    if (title.length > 64 || /[\u0000-\u001f\u007f]/.test(title)) throw new Error('Ungültiger Titel.');
    if (subtitle.length > 64 || /[\u0000-\u001f\u007f]/.test(subtitle)) throw new Error('Ungültiger Untertitel.');
    const streamMode = this.draft.streamMode || 'transcoded';
    if (!['transcoded', 'original'].includes(streamMode)) throw new Error('Ungültiger Streammodus.');
    const widget = {...this.config, device:this.draft.device, streamMode, showTitle:this.draft.showTitle !== false};
    if (title) widget.title = title; else delete widget.title;
    if (subtitle) widget.subtitle = subtitle; else delete widget.subtitle;
    return widget;
  }

  async save(event) {
    event.preventDefault();
    try {
      const widget = this.collectWidget();
      this.busy = true;
      await this.services.saveWidget(widget);
      this.isNew = false;
      this.shadowRoot.querySelector('[data-dialog]').close();
    } catch (error) {
      this.formError = error?.message || 'Speichern fehlgeschlagen.';
    } finally { this.busy = false; }
  }

  async deleteWidget() {
    if (!window.confirm('Dieses Sat-Receiver-Widget entfernen?')) return;
    try {
      this.busy = true;
      await this.services.deleteWidget(this.config.id);
      this.shadowRoot.querySelector('[data-dialog]').close();
    } catch (error) {
      this.formError = error?.message || 'Entfernen fehlgeschlagen.';
    } finally { this.busy = false; }
  }

  render() {
    const device = this.device;
    const readings = device?.readings || {};
    const commands = receiverCommands(device);
    const channels = receiverChannels(device);
    const enabled = this.canOperate && !this.busy;
    const effectiveChannel = this.channelOverride ?? readings.channel;
    const currentChannel = channels.includes(effectiveChannel) ? effectiveChannel : '';
    const title = this.config.title || 'Sat-Receiver';
    return html`
      <article class="tile" part="container" ?data-stale=${Boolean(this.stale)}>
        <header ?hidden=${this.config.showTitle === false}><h3 data-title>${title}</h3></header>
        ${this.config.subtitle ? html`<div class="subtitle" data-sat-subtitle>${this.config.subtitle}</div>` : ''}
        <div class="screen">
          <video ?controls=${this.playing} playsinline aria-label="Sat-Livestream" @playing=${() => { this.loading = false; }}
            @error=${() => { if (this.playing) { this.stopStream(); this.message = 'Video- oder Tonformat wird nicht unterstützt.'; } }}></video>
          <div class="start" ?hidden=${this.playing}><button type="button" ?disabled=${!enabled || this.loading || (!this.reference && !this.channelOverride) || !this.services?.satStreamUrl}
            @click=${() => this.startStream()}>▶</button></div>
          <div class="remote" ?hidden=${!this.controlsOpen}>
            <label>Sender<select aria-label="Sender auswählen" .value=${currentChannel} ?disabled=${!enabled || !channels.length}
              @click=${event => event.stopPropagation()}
              @change=${event => {
                event.stopPropagation();
                const selected = event.target.value;
                setTimeout(() => void this.send('channel', selected), 50);
              }}>
              <option value="">Sender auswählen</option>${channels.map(channel => html`<option value=${channel} ?selected=${channel === currentChannel}>${channel.replaceAll('_', ' ')}</option>`)}
            </select></label>
            <div class="remote-controls">
              ${[['channelDown','CH −'],['channelUp','CH +'],['mute','Stumm'],['volumeDown','Vol −'],['volumeUp','Vol +'],['toggle','Ein/Aus']].map(([command, label]) => html`
                <button type="button" ?disabled=${!enabled || !commands.has(command)} @click=${() => this.send(command)}>${label}</button>`)}
            </div>
          </div>
        </div>
        <div class="info">
          <div class="program"><strong>${(this.channelOverride || readings.servicename || readings.channel || 'Kein Sender').replaceAll('_', ' ')}</strong>
            <span>${readings.eventtitle || ''}${readings.eventtitle_next ? ` · Danach: ${readings.eventtitle_next}` : ''}</span></div>
          ${this.playing ? html`<button type="button" class="remote-toggle" title="Stream stoppen" aria-label="Stream stoppen"
            @click=${() => this.stopStream()}>■</button>` : ''}
          <button type="button" class="remote-toggle" title="Receiversteuerung" aria-label="Receiversteuerung"
            aria-expanded=${String(this.controlsOpen)} ?disabled=${!enabled} @click=${() => { this.controlsOpen = !this.controlsOpen; }}>☰</button>
        </div>
        <p class="status" role="status">${this.message || (this.loading ? 'Stream wird geladen …' : this.stale ? 'Daten möglicherweise veraltet' : '')}</p>
      </article>
      <dialog data-dialog aria-labelledby="sat-receiver-title">
        <form @submit=${event => this.save(event)}>
          <h2 id="sat-receiver-title">Sat-Receiver konfigurieren</h2>
          <details class="config-group" open><summary>Allgemein</summary><div class="config-group-fields">
            <label>Titel (optional)<input name="title" maxlength="64" .value=${this.draft.title || ''}
              @input=${event => { this.draft = {...this.draft, title:event.target.value}; }}></label>
            <label class="cms-title-visibility"><input name="showTitle" type="checkbox" .checked=${this.draft.showTitle !== false}
              @change=${event => { this.draft = {...this.draft, showTitle:event.target.checked}; }}>Titel anzeigen</label>
            <label>Untertitel (optional)<input name="subtitle" maxlength="64" .value=${this.draft.subtitle || ''}
              @input=${event => { this.draft = {...this.draft, subtitle:event.target.value}; }}></label>
          </div></details>
          <details class="config-group" open><summary>Datenquelle</summary><div class="config-group-fields">
            <label>Sat-Receiver<span class="device-row"><input name="device" readonly .value=${this.draft.device || ''}
              @click=${() => this.pickDevice()}><button type="button" @click=${() => this.pickDevice()}>Auswählen …</button></span></label>
            <fieldset><legend>Streammodus</legend><div class="segments">
              <label><input type="radio" name="streamMode" value="transcoded" .checked=${(this.draft.streamMode || 'transcoded') === 'transcoded'}
                @change=${() => { this.draft = {...this.draft, streamMode:'transcoded'}; }}>Umgewandelt</label>
              <label><input type="radio" name="streamMode" value="original" .checked=${this.draft.streamMode === 'original'}
                @change=${() => { this.draft = {...this.draft, streamMode:'original'}; }}>Original</label>
            </div>
            <div class="segment-info" style="font-size:.9em;line-height:1.6;margin-top:4px;color:var(--cms-muted,#a5c9b2);">
              <strong>Umgewandelt (Standard):</strong> Livestream wird durch den Receiver in ein browserkompatibles Format (H.264/AAC-TS, Port 8002) transkodiert. <br>
              Funktioniert im CMS und praktisch allen Browsern zuverlässig.<br>
              <strong>Original:</strong> Unveränderter DVB-Transportstream (Port 8001). Maximale Bildqualität, kann in Browsern mit MPEG2/MP2-Ton Probleme machen.
            </div>
            </fieldset>
          </div></details>
          <p role="alert">${this.formError}</p>
          <div class="actions"><button class="danger" type="button" ?hidden=${this.isNew} ?disabled=${this.busy}
            @click=${() => this.deleteWidget()}>Widget löschen</button><button type="button" ?disabled=${this.busy}
            @click=${() => this.shadowRoot.querySelector('[data-dialog]').close()}>Abbrechen</button>
            <button type="submit" ?disabled=${this.busy}>Speichern</button></div>
        </form>
      </dialog>`;
  }
}

if (!customElements.get('cms-sat-receiver')) customElements.define('cms-sat-receiver', FHEMCMSSatReceiver);