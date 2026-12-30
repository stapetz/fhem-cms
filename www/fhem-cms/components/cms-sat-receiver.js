import { LitElement, css, html, unsafeCSS } from '../js/fcui-runtime.js';
import { isValidName } from '../js/fhem-client.js';
import { chooseSatAudio, createSatStreamLoader, discoverSatDevices, filterSatChannels, loadSatAudio, loadSatEpg,
  enigmaChannels as validateEnigmaChannels, receiverChannels, receiverCommands } from '../js/sat-receiver.js';
import { openDevicePicker } from '../js/device-picker.js';
import { showCmsModal } from '../js/modal-dialog.js';
import { dialogGroupStyles } from '../js/dialog-groups.js';
import { widgetDesignCss } from '../js/widget-design.js';
import { closeButtonCss } from '../js/close-button.js';

export class FHEMCMSSatReceiver extends LitElement {
  static properties = {
    config:{attribute:false}, data:{attribute:false}, stale:{attribute:false}, services:{attribute:false},
    viewOnly:{type:Boolean, attribute:'view-only'}, controlsOpen:{state:true}, playing:{state:true}, loading:{state:true},
    message:{state:true}, formError:{state:true}, busy:{state:true}, draft:{state:true}, isNew:{state:true},
    channelOverride:{state:true}, discoveryDevices:{state:true}, discoveryMessage:{state:true},
    discoveryBusy:{state:true}, discoveryHost:{state:true}, sourceChoice:{state:true},
    scanBusy:{state:true}, scanMessage:{state:true}, scanSummary:{state:true}, scanPositions:{state:true},
    receiverProfiles:{state:true}, profileChoice:{state:true}, profileBusy:{state:true}, profileMessage:{state:true},
    scanStatus:{state:true}, scanFailure:{state:true},
    satChannels:{state:true}, satMode:{state:true}, audioTracks:{state:true}, audioPid:{state:true},
    hdOnly:{state:true}, ftaOnly:{state:true},
    channelSearch:{state:true}, channelListOpen:{state:true}, channelIndex:{state:true},
    epg:{state:true}, epgMessage:{state:true},
    satelliteFilter:{state:true}, audioMenuOpen:{state:true}, infoOpen:{state:true},
    enigmaChannels:{state:true}, bouquetFilter:{state:true},
  };

  static styles = css`
    ${unsafeCSS(widgetDesignCss)}
    :host { display:block; height:100%; min-width:0; min-height:0; container-type:inline-size; }
    * { box-sizing:border-box; }
    .tile { position:relative; display:flex; flex-direction:column; height:100%; gap:8px; overflow:hidden; padding:10px; }
    header { flex:none; padding-bottom:4px; }
    .subtitle { flex:none; min-width:0; color:var(--cms-muted,#a5c9b2); font-size:.75rem;
      line-height:1.2; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .screen { position:relative; flex:1 1 0; min-height:72px; background:#000; overflow:hidden; border-radius:6px; }
    video { position:absolute; inset:0; display:block; width:100%; height:100%; object-fit:contain; }
    .radio-view { position:absolute; inset:0; display:grid; place-content:center; text-align:center;
      gap:8px; padding:12px; background:var(--cms-surface,#202e27); color:var(--cms-text,#edf4ef); }
    .radio-view span { font-size:2rem; }
    .screen[data-radio] { background:var(--cms-surface,#202e27); }
    .screen[data-radio] video, video[hidden], audio[hidden] { display:none; }
    audio { position:absolute; inset:auto 8px 8px; width:calc(100% - 16px); height:40px; z-index:1; }
    .screen[data-radio] .radio-view { padding-bottom:48px; gap:4px; }
    .screen[data-radio] .radio-view span { font-size:1.25rem; }
    .channel-options button[data-encrypted] { color:var(--cms-muted,#a5c9b2); }
    .channel-badge { display:inline-block; padding:1px 5px; margin-inline-start:6px;
      border:1px solid currentColor; border-radius:5px; font-size:.7em; font-weight:600; }
    .sender-filters { display:flex; align-items:end; flex-wrap:wrap; gap:8px; flex:none; }
    .sender-filters label { display:flex; align-items:center; gap:6px; min-height:48px; }
    .sender-filters select { min-height:48px; max-width:100%; }
    .sender-filters .channel-search { flex:1 1 200px; max-width:320px; }
    .sender-filters input[type=checkbox] { flex:none; width:24px; height:24px; min-height:24px; margin:0; }
    .sender-filters[hidden], .sender-filters [hidden] { display:none; }
    .start { position:absolute; inset:0; display:grid; place-items:center; }
    .start[hidden] { display:none; }
    .start button { background:rgba(0,0,0,.7); color:#fff; }
    .footer { flex:none; display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:start; gap:8px; }
    .info { min-width:0; display:flex; align-items:center; gap:8px; }
    .quick-controls { grid-column:2; display:flex; flex-wrap:wrap; justify-content:center; gap:4px; }
    .quick-controls button { flex:0 0 48px; width:48px; height:48px; padding:0; font-size:1.15rem; }
    .quick-controls button[data-active=true] { background:var(--cms-accent-strong,#2f6b47); color:var(--cms-on-accent,#fff); }
    .quick-panel { position:absolute; z-index:4; inset:auto 8px 64px; max-height:65%; overflow:auto;
      padding:12px; border:1px solid var(--cms-border,#43564a); border-radius:12px;
      background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); }
    .quick-panel p { margin:4px 0; overflow-wrap:anywhere; }
    .quick-panel select { width:100%; }
    ${unsafeCSS(closeButtonCss)}
    .audio-panel { inset:auto 8px 64px auto; width:min(300px, calc(100% - 16px)); }
    .audio-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .audio-heading .cms-close-button.cms-close-button { background:transparent; border-color:transparent; }
    .audio-heading .cms-close-button svg { width:20px; height:20px; }
    .info-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .info-close { flex:none; width:48px; height:48px; padding:0; font-size:1.5rem; }
    .event-details { padding:8px 0; border-top:1px solid var(--cms-border,#43564a); }
    .event-details h4 { margin:0 0 4px; font-size:1rem; }
    .event-details .event-time { color:var(--cms-muted,#a5c9b2); font-size:.8em;
      font-weight:normal; font-variant-numeric:tabular-nums; }
    .event-details .event-description { white-space:pre-wrap; }
    .program { min-width:0; flex:1; }
    .program strong, .program span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .program strong { font-size:.9rem; }
    .program span, .status { color:var(--cms-muted,#a5c9b2); font-size:.75rem; }
    .program progress { display:block; width:100%; height:4px; margin:4px 0;
      accent-color:var(--cms-accent,#8fd0a8); }
    .info[hidden] { display:none; }
    @container (max-width: 650px) {
      .footer { grid-template-columns:minmax(0,1fr); }
      .quick-controls { grid-column:1; }
    }
    .status { margin:0; flex:none; }
    .status:empty { display:none; }
    .remote { position:absolute; inset:auto 0 0; z-index:2; max-height:100%; overflow:auto;
      padding:8px; display:grid; gap:8px; background:var(--cms-dialog-surface,var(--cms-surface,#202e27));
      backdrop-filter:blur(16px) saturate(180%); }
    .remote[hidden] { display:none; }
    .remote label, .remote button, .remote select { font-size:.875rem; }
    .remote-controls { display:grid; grid-template-columns:repeat(3,minmax(48px,1fr)); gap:4px; }
    .channel-options { display:grid; max-height:240px; overflow:auto; gap:4px; }
    .channel-options button { text-align:left; }
    .channel-options [data-active] { outline:2px solid var(--cms-accent,#8fd0a8); outline-offset:-2px; }
    .channel-options p { margin:8px; }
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
    .satellites label { display:flex; align-items:center; gap:8px; min-height:48px; }
    .satellites input[type=checkbox] { flex:none; margin:0; }
    .scan-data-option { display:flex; align-items:center; gap:8px; min-height:48px; }
    .scan-data-option input { flex:none; margin:0; }
    .scan-progress { display:grid; gap:8px; font-variant-numeric:tabular-nums; }
    .scan-progress progress { width:100%; accent-color:var(--cms-accent,#8fd0a8); }
    .scan-progress p { margin:0; }
    .scan-warnings { overflow-wrap:anywhere; }
    .scan-warnings summary { min-height:48px; cursor:pointer; }
    .device-field { display:grid; gap:4px; }
    .device-field button { width:100%; text-align:left; padding:8px; }
    .discovery-list { margin:0; padding-left:1.5rem; }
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
    this.discoveryAbort = null;
    this.discoveryDevices = [];
    this.discoveryMessage = '';
    this.discoveryBusy = false;
    this.discoveryHost = '';
    this.sourceChoice = 'enigma2';
    this.scanBusy = false;
    this.scanMessage = '';
    this.scanStatus = null;
    this.scanFailure = false;
    this.scanSummary = null;
    this.scanPositions = [192];
    this.receiverProfiles = [];
    this.profileChoice = '';
    this.profileBusy = false;
    this.profileMessage = '';
    this.scanAbort = null;
    this.scanJob = null;
    if (this.config.sourceType === 'satip') {
      this.epg = null;
      this.epgMessage = '';
    }
    this.epgAbort = null;
    this.infoAbort = null;
    this.epgTimer = null;
    this.satChannels = [];
    this.enigmaChannels = [];
    this.satMode = 'tv';
    this.bouquetFilter = '';
    this.hdOnly = false;
    this.ftaOnly = false;
    this.audioMenuOpen = false;
    this.infoOpen = false;
    this.satelliteFilter = '';
    this.satChannelsAbort = null;
    this.enigmaChannelsAbort = null;
    this.startupHandled = false;
    this.audioTracks = [];
    this.audioPid = null;
    this.audioChannel = '';
    this.audioPreference = null;
    this.audioAbort = null;
    this.savedVolume = 0.3;
    this.savedMuted = false;
    this.channelSearch = '';
    this.channelListOpen = false;
    this.channelIndex = -1;
    this.fullscreenActive = false;
    this.fullscreenResume = false;
    this.fullscreenTimer = null;
    this.onFullscreenChange = () => this.fullscreenChanged(this.videoFullscreen);
    this.onPanelKeydown = event => {
      if ((this.infoOpen || this.audioMenuOpen) && !event.defaultPrevented && event.key === 'Escape'
        && !this.shadowRoot?.querySelector('dialog[open]')
        && !event.composedPath().some(node => node instanceof HTMLDialogElement && node.open)) {
        event.preventDefault();
        if (this.audioMenuOpen) this.closeAudioMenu();
        else this.closeInfo();
      }
    };
    this.progressTimer = null;
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.pickerAbort.signal.aborted) this.pickerAbort = new AbortController();
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    document.addEventListener('keydown', this.onPanelKeydown);
    this.progressTimer = setInterval(() => {
      if (this.epg?.current?.start && this.epg.current.duration > 0) this.requestUpdate();
    }, 30000);
  }

  disconnectedCallback() {
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    document.removeEventListener('keydown', this.onPanelKeydown);
    clearInterval(this.progressTimer);
    this.stopStream();
    this.pickerAbort.abort();
    this.discoveryAbort?.abort();
    this.profileAbort?.abort();
    this.satChannelsAbort?.abort();
    this.enigmaChannelsAbort?.abort();
    this.infoAbort?.abort();
    this.infoAbort = null;
    if (this.scanBusy && this.scanJob && this.services?.satScanAction) {
      this.services.satScanAction('cancel', this.config.id, undefined, undefined, this.scanJob).catch(error => {
        console.error('SAT>IP-Suchlauf konnte nicht abgebrochen werden:', error);
      });
    }
    this.scanAbort?.abort();
    super.disconnectedCallback();
  }

  get snapshot() { return this.data; }
  get videoFullscreen() {
    const video = this.shadowRoot?.querySelector('video');
    const element = this.shadowRoot?.fullscreenElement || document.fullscreenElement;
    return Boolean(video?.webkitDisplayingFullscreen || element === this
      || element && this.shadowRoot?.contains(element));
  }

  fullscreenChanged(active) {
    const video = this.shadowRoot.querySelector('video');
    if (active && !this.fullscreenActive) {
      this.fullscreenResume = this.playing && !video.paused;
    } else if (!active && this.fullscreenActive) {
      const resume = this.fullscreenResume;
      const revision = this.playRevision;
      clearTimeout(this.fullscreenTimer);
      this.fullscreenTimer = setTimeout(async () => {
        if (!resume || revision !== this.playRevision || !this.playing || !this.canOperate
          || this.videoFullscreen || !video.paused) return;
        try { await video.play(); }
        catch (error) { this.message = error?.message || 'Wiedergabe konnte nach Vollbild nicht fortgesetzt werden.'; }
      }, 100);
    }
    this.fullscreenActive = active;
  }

  videoPaused() {
    if (!this.fullscreenActive) return;
    clearTimeout(this.fullscreenTimer);
    this.fullscreenTimer = setTimeout(() => {
      if (this.fullscreenActive && this.videoFullscreen) this.fullscreenResume = false;
    }, 0);
  }
  get device() { return Array.isArray(this.data) ? this.data.find(item => item.name === this.config.device) : null; }
  get reference() { return this.device?.readings?.servicereference || ''; }
  get canOperate() {
    return this.isConnected && this.viewOnly && !this.inert && !this.services?.editing && !this.stale
      && (this.config.sourceType === 'satip'
        ? Boolean(this.config.satipScan) : this.device?.type === 'ENIGMA2' && isValidName(this.config.device));
  }

  get filteredSatChannels() {
    return this.satChannels.filter(channel => (this.satMode === 'all' || channel.kind === this.satMode)
      && (!this.satelliteFilter || channel.satellite === this.satelliteFilter)
      && (!this.hdOnly || this.satMode === 'radio' || channel.kind === 'tv' && ['hd', 'uhd'].includes(channel.quality))
      && (!this.ftaOnly || channel.encrypted === false));
  }

  get availableEnigmaChannels() {
    return this.enigmaChannels.length ? this.enigmaChannels
      : receiverChannels(this.device).map(name => ({id:name, name, bouquet:'', kind:'tv'}));
  }

  get filteredEnigmaChannels() {
    const seen = new Set();
    return this.availableEnigmaChannels.filter(channel => (this.satMode === 'all' || channel.kind === this.satMode)
      && (!this.bouquetFilter || channel.bouquet === this.bouquetFilter)
      && !seen.has(channel.id) && seen.add(channel.id));
  }

  willUpdate(changed) {
    if (this.config?.sourceType === 'satip') return;
    const previous = changed.get('config');
    if (previous && (previous.id !== this.config.id || previous.device !== this.config.device
      || previous.sourceType === 'satip')) this.channelOverride = null;
    // Eigener Sender des Widgets: folgt nicht mehr dem Umschalten am Fernseher.
    if (!this.channelOverride && this.device?.type === 'ENIGMA2' && this.reference) {
      this.channelOverride = this.reference;
    }
  }

  updated(changed) {
    const oldConfig = changed.get('config');
    if (oldConfig && (oldConfig.id !== this.config.id || oldConfig.satipHost !== this.config.satipHost
      || oldConfig.satipScan !== this.config.satipScan || oldConfig.sourceType !== this.config.sourceType)) {
      this.audioTracks = [];
      this.audioPid = null;
      this.audioChannel = '';
      this.audioPreference = null;
      this.startupHandled = false;
      this.infoAbort?.abort();
      this.infoAbort = null;
      this.infoOpen = false;
      this.epg = null;
      this.epgMessage = '';
    }
    if (changed.has('config') || changed.has('services') || changed.has('viewOnly') || changed.has('stale')
      || changed.has('data')) {
      const previous = changed.get('config');
      const previousData = changed.get('data');
      const previousDevice = Array.isArray(previousData)
        ? previousData.find(item => item.name === this.config.device) : null;
      const deviceBecameAvailable = changed.has('data')
        && (!previousDevice || previousDevice.type !== this.device?.type);
      const configNeedsReload = changed.has('config') && (!previous || previous.id !== this.config.id
        || previous.device !== this.config.device || previous.satipScan !== this.config.satipScan
        || previous.sourceType !== this.config.sourceType);
      if (configNeedsReload || changed.has('services') || changed.has('viewOnly') || changed.has('stale')
        || deviceBecameAvailable) {
        this.satChannelsAbort?.abort();
        this.enigmaChannelsAbort?.abort();
        this.satChannels = [];
        this.enigmaChannels = [];
        if (this.canOperate && this.config.sourceType === 'satip' && this.services?.satScanAction) {
          void this.loadSatChannels();
        } else if (this.canOperate && this.device?.type === 'ENIGMA2'
          && typeof this.services?.satEnigmaChannels === 'function') {
          void this.loadEnigmaChannels();
        }
      }
    }
    if (this.config.sourceType !== 'satip'
      && (changed.has('data') || changed.has('config') || changed.has('services')
        || changed.has('viewOnly') || changed.has('stale'))) {
      const previousDevice = Array.isArray(changed.get('data'))
        ? changed.get('data').find(item => item.name === this.config.device) : null;
      const fields = ['channel', 'eventtitle', 'eventtitle_next', 'eventstart', 'eventstart_next',
        'eventduration', 'eventduration_next', 'eventdescription', 'eventdescription_next',
        'eventdescriptionextended', 'eventdescriptionextended_next'];
      if (changed.has('config') || changed.has('services') || changed.has('viewOnly') || changed.has('stale')
        || fields.some(field => previousDevice?.readings?.[field] !== this.device?.readings?.[field])) {
        this.infoAbort?.abort();
        if (this.canOperate && typeof this.services?.satStreamUrl === 'function') void this.refreshReceiverInfo();
        else { this.infoAbort = null; this.epg = null; this.epgMessage = ''; }
      }
    }
    const previous = changed.get('config');
    if ((this.playing || this.loading) && previous && (previous.id !== this.config?.id || previous.device !== this.config?.device
      || previous.sourceType !== this.config?.sourceType || previous.satipScan !== this.config?.satipScan
      || previous.satipAudio !== this.config?.satipAudio
      || previous.satipHost !== this.config?.satipHost
      || (previous.streamMode || 'transcoded') !== (this.config?.streamMode || 'transcoded'))) {
      this.stopStream();
      return;
    }
    if (!this.playing && !this.loading) {
      if (changed.has('channelOverride') && this.config.sourceType !== 'satip' && this.canOperate
        && typeof this.services?.satStreamUrl === 'function') void this.refreshReceiverInfo();
      return;
    }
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

  async loadSatChannels() {
    const controller = new AbortController();
    this.satChannelsAbort = controller;
    try {
      const result = await this.services.satScanAction('channels', this.config.id, undefined, controller.signal);
      if (controller.signal.aborted) return;
      const resume = !this.startupHandled;
      this.startupHandled = true;
      this.satChannels = result.channels;
      if (!result.channels.some(channel => channel.satellite === this.satelliteFilter)) this.satelliteFilter = '';
      const restored = result.channels.find(channel => channel.id === result.lastChannel);
      const first = restored || result.channels.find(channel => channel.kind === this.satMode);
      if (restored) this.satMode = restored.kind;
      this.channelOverride = first?.id ?? null;
      this.message = first ? '' : 'Keine Sender für diesen Modus gefunden.';
      if (restored && resume) {
        await this.updateComplete;
        if (!controller.signal.aborted && this.canOperate) await this.startStream();
      }
    } catch (error) {
      if (!controller.signal.aborted) this.message = error?.message || 'Senderliste konnte nicht geladen werden.';
    }
  }

  async loadEnigmaChannels() {
    const controller = new AbortController();
    this.enigmaChannelsAbort = controller;
    try {
      const result = await this.services.satEnigmaChannels(this.config.id, controller.signal);
      if (controller.signal.aborted) return;
      this.enigmaChannels = validateEnigmaChannels(result);
      if (!this.enigmaChannels.some(channel => channel.bouquet === this.bouquetFilter)) this.bouquetFilter = '';
      this.message = this.enigmaChannels.length ? '' : 'Keine ENIGMA2-Sender verfügbar.';
    } catch (error) {
      if (!controller.signal.aborted) this.message = error?.message || 'ENIGMA2-Senderliste konnte nicht geladen werden.';
    } finally {
      if (this.enigmaChannelsAbort === controller) this.enigmaChannelsAbort = null;
    }
  }

  async startStream(retry = 0) {
    if (!this.canOperate || this.playing || this.loading || !(this.reference || this.channelOverride) || typeof this.services?.satStreamUrl !== 'function') return;
    const availableChannels = this.config.sourceType === 'satip' ? this.satChannels : this.enigmaChannels;
    const selectedChannel = availableChannels.find(channel => channel.id === (this.channelOverride || this.reference));
    if (this.config.sourceType === 'satip' && selectedChannel?.encrypted === true) {
      this.message = 'Dieser Sender ist verschlüsselt (Pay-TV) und kann vom EyeTV Netstream 4Sat nicht entschlüsselt werden.';
      return;
    }
    if (this.config.sourceType === 'satip' && selectedChannel?.kind === 'data') {
      this.message = 'Dieser Eintrag ist ein Datendienst und kann nicht als Video oder Audio wiedergegeben werden.';
      return;
    }
    const revision = ++this.playRevision;
    const reference = this.reference || '';
    this.activeReference = reference;
    this.message = '';
    this.loading = true;
    try {
      const targetChannel = this.channelOverride || '';
      const url = new URL(this.services.satStreamUrl(this.config.id, targetChannel), location.href);
      const {default:mpegts} = await import('../js/fcui-sat-runtime.js');
      if (revision !== this.playRevision) return;
      if (!this.canOperate || (!targetChannel && reference !== (this.reference || ''))) { this.stopStream(); return; }
      const features = mpegts.getFeatureList();
      const mediaSource = globalThis.MediaSource || globalThis.ManagedMediaSource;
      const satip = this.config.sourceType === 'satip';
      let original = false;
      if (satip || this.device?.type === 'ENIGMA2') {
        if (this.audioChannel !== targetChannel || !this.audioTracks.length) {
          const controller = new AbortController();
          this.audioAbort = controller;
          const tracks = await loadSatAudio(url, controller.signal, mediaSource);
          if (revision !== this.playRevision) return;
          this.audioTracks = tracks;
          this.audioChannel = targetChannel;
          this.audioPid = chooseSatAudio(tracks, this.audioPreference, this.config.satipAudio)?.pid ?? null;
        }
        const selected = this.audioTracks.find(track => track.pid === this.audioPid && track.supported);
        // SD-Sender in MPEG-2 kann kein Browser abspielen: beim ENIGMA2 bleibt der Transcoder.
        if (!satip && ['mpeg2', 'hevc'].includes(this.audioTracks.video)) {
          this.audioTracks = [];
          this.audioPid = null;
          url.searchParams.set('audio', 'standard');
        } else if (!selected) {
          throw Object.assign(new Error(this.audioTracks.length
            ? 'Dieser Browser unterstützt keine der erkannten Tonspuren.'
            : 'Für diesen Sender wurden keine Tonspuren gefunden.'), {permanent:true});
        } else {
          original = true;
          url.searchParams.set('audio', String(selected.pid));
        }
      }
      const satFormatSupported = original && features.networkStreamIO
        && mediaSource && (selectedChannel?.kind === 'radio'
          ? this.audioTracks.some(track => track.pid === this.audioPid && track.supported)
          : mediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"'));
      if (!features.mseLivePlayback && !satFormatSupported) throw Object.assign(new Error('Dieser Browser unterstützt den Livestream nicht.'), {permanent:true});
      const video = this.shadowRoot.querySelector(selectedChannel?.kind === 'radio' ? 'audio' : 'video');
      this.playerMedia = video;
      // iPadOS stockt bei haeufigen Spruengen ans Live-Ende, besonders bei Halbbild-Sendern.
      const touchApple = Boolean(globalThis.ManagedMediaSource) && navigator.maxTouchPoints > 1;
      const player = mpegts.createPlayer({type:'mpegts', isLive:true, url:url.href,
        ...(selectedChannel?.kind === 'radio' ? {hasVideo:false} : {})},
        {enableWorker:false, enableStashBuffer:false, stashInitialSize:64 * 1024,
          liveBufferLatencyChasing:true,
          ...(touchApple ? {liveBufferLatencyMaxLatency:6, liveBufferLatencyMinRemain:3} : {}),
          customLoader:createSatStreamLoader(mpegts)});
      this.player = player;
      this.activeChannel = targetChannel;
      player.on(mpegts.Events.ERROR, (type, detail, info) => {
        if (revision !== this.playRevision) return;
        this.stopStream();
        if (this.retryStream(retry)) return;
        if (this.config.sourceType !== 'satip' && this.canOperate) void this.refreshReceiverInfo();
        if (info?.msg === 'SATIP_AUDIO_UNAVAILABLE') this.audioChannel = '';
        this.message = info?.msg === 'SATIP_AC3_UNAVAILABLE'
          ? 'Für diesen Sender ist keine AC-3-Tonspur verfügbar.'
          : info?.msg === 'SATIP_AUDIO_UNAVAILABLE'
          ? 'Die gewählte Tonspur ist nicht mehr verfügbar.'
          : 'Stream nicht verfügbar oder Audio-/Videoformat wird nicht unterstützt.';
      });
      player.attachMediaElement(video);
      video.muted = this.savedMuted;
      video.volume = this.savedVolume;
      player.load();
      this.playing = true;
      await this.updateComplete;
      if (revision !== this.playRevision) return;
      if (!this.canOperate) { this.stopStream(); return; }
      await player.play();
      if (revision === this.playRevision && (this.config.sourceType === 'satip' || this.device?.type === 'ENIGMA2')) {
        this.updateEpg(url, revision);
        if (this.config.sourceType === 'satip') void this.rememberChannel(targetChannel, revision);
      }
    } catch (error) {
      if (revision !== this.playRevision) return;
      this.stopStream();
      if (!error?.permanent && error?.name !== 'NotAllowedError' && this.retryStream(retry)) return;
      this.message = error?.name === 'NotAllowedError'
        ? 'Automatischer Start wurde vom Browser blockiert. Bitte Play drücken.'
        : error?.message || 'Stream konnte nicht gestartet werden.';
    }
  }

  async rememberChannel(channel, revision) {
    if (!this.services?.satScanAction) return;
    try {
      await this.services.satScanAction('remember', this.config.id, undefined, undefined, undefined,
        {channel, scanRef:this.config.satipScan});
    } catch (error) {
      if (revision === this.playRevision) this.message = error?.message || 'Letzter Sender konnte nicht gespeichert werden.';
    }
  }

  // Tuner und Transcoder sind nach einem Senderwechsel oft noch kurz belegt.
  retryStream(retry) {
    if (this.config.sourceType === 'satip' || retry >= 2 || !this.canOperate) return false;
    this.message = 'Receiver noch belegt, neuer Versuch …';
    // loading bleibt gesetzt, damit ⏻ und Senderwechsel den Versuch abbrechen.
    this.loading = true;
    this.restartTimer = setTimeout(() => {
      this.loading = false;
      void this.startStream(retry + 1);
    }, 2500);
    return true;
  }

  stopStream() {
    clearTimeout(this.epgTimer);
    this.epgAbort?.abort();
    this.epg = null;
    this.epgMessage = '';
    clearTimeout(this.restartTimer);
    clearTimeout(this.fullscreenTimer);
    this.fullscreenResume = false;
    this.audioAbort?.abort();
    this.playRevision++;
    const player = this.player;
    this.player = null;
    this.activeReference = '';
    this.activeChannel = '';
    this.playing = false;
    this.loading = false;
    if (player) {
      const video = this.playerMedia || this.shadowRoot.querySelector('video');
      this.savedMuted = video.muted;
      this.savedVolume = video.volume;
      try { player.pause(); player.unload(); player.detachMediaElement(); player.destroy(); } catch {}
    }
    this.playerMedia = null;
  }

  async updateEpg(url, revision) {
    if (revision !== this.playRevision || !this.playing) return;
    clearTimeout(this.epgTimer);
    const controller = new AbortController();
    this.epgAbort = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const result = await loadSatEpg(url, controller.signal);
      if (revision !== this.playRevision) return;
      // Waehrend der Aktualisierung bleibt die bisherige Sendung sichtbar.
      this.epg = result.status === 'pending' && this.epg?.current ? {...this.epg, status:'pending'} : result;
      this.epgMessage = result.status === 'pending' && !this.epg.current ? 'Sendungsinformationen werden gelesen …'
        : result.status === 'unavailable' ? 'Keine EPG-Daten verfügbar.' : '';
    } catch (error) {
      if (revision !== this.playRevision) return;
      this.epg = null;
      this.epgMessage = controller.signal.aborted ? 'EPG-Abfrage: Zeitüberschreitung.'
        : error?.message || 'EPG konnte nicht gelesen werden.';
    } finally {
      clearTimeout(timeout);
      if (revision === this.playRevision && this.playing) {
        this.epgTimer = setTimeout(() => this.updateEpg(url, revision),
          this.epg?.status === 'pending' ? 750 : 15000);
      }
    }
  }

  async openInfo() {
    this.infoOpen = !this.infoOpen;
    this.audioMenuOpen = false;
    if (this.infoOpen) {
      this.controlsOpen = false;
      await this.updateComplete;
      this.shadowRoot.querySelector('.info-close')?.focus();
    }
  }

  async refreshReceiverInfo() {
    if (!this.canOperate || typeof this.services?.satStreamUrl !== 'function') return;
    this.infoAbort?.abort();
    const controller = new AbortController();
    this.infoAbort = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);
    this.epg = null;
    this.epgMessage = 'Sendungsinformationen werden gelesen …';
    try {
      const url = this.services.satStreamUrl(this.config.id, this.channelOverride || '');
      let result = await loadSatEpg(url, controller.signal);
      while (result.status === 'pending' && controller === this.infoAbort) {
        await new Promise(resolve => setTimeout(resolve, 750));
        result = await loadSatEpg(url, controller.signal);
      }
      if (controller !== this.infoAbort || controller.signal.aborted) return;
      this.epg = result;
      this.epgMessage = result.status === 'unavailable' ? 'Keine EPG-Daten verfügbar.' : '';
    } catch (error) {
      if (controller !== this.infoAbort) return;
      this.epg = null;
      this.epgMessage = controller.signal.aborted ? 'EPG-Abfrage: Zeitüberschreitung.'
        : error?.message || 'EPG konnte nicht gelesen werden.';
    } finally { clearTimeout(timeout); }
  }

  closeInfo() {
    this.infoOpen = false;
    void this.updateComplete.then(() => this.shadowRoot.querySelector('[aria-label="Senderinformationen"]')?.focus());
  }

  closeAudioMenu() {
    this.audioMenuOpen = false;
    void this.updateComplete.then(() => this.shadowRoot.querySelector('[aria-label="Tonspur"]')?.focus());
  }

  eventTime(event) {
    return event?.localStart && event?.localEnd
      ? `${event.localStart.slice(-5)} – ${event.localEnd.slice(-5)}` : '';
  }

  async selectAudio(pid) {
    if (!this.canOperate || this.loading) return;
    const track = this.audioTracks.find(item => item.pid === pid && item.supported);
    if (!track) { this.message = 'Diese Tonspur ist nicht verfügbar oder wird vom Browser nicht unterstützt.'; return; }
    if (this.audioPid === pid) return;
    const restart = this.playing;
    this.stopStream();
    this.audioPid = pid;
    this.audioPreference = {codec:track.codec, language:track.language};
    if (restart) await this.startStream();
  }

  closeChannelList() {
    this.channelListOpen = false;
    this.channelSearch = '';
    this.channelIndex = -1;
  }

  async chooseChannel(id) {
    this.closeChannelList();
    const selected = await this.send('channel', id);
    if (!selected || !this.canOperate) return;
    if ((this.playing || this.loading) && this.activeChannel !== id) this.stopStream();
    await this.updateComplete;
    if (this.channelOverride !== id) return;
    clearTimeout(this.restartTimer);
    this.restartTimer = null;
    await this.startStream();
  }

  channelKeydown(event, channels) {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeChannelList();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.channelListOpen = true;
      if (!channels.length) return;
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      this.channelIndex = this.channelIndex < 0 ? direction > 0 ? 0 : channels.length - 1
        : (this.channelIndex + direction + channels.length) % channels.length;
      void this.updateComplete.then(() => {
        this.shadowRoot.querySelector('.channel-options [data-active]')?.scrollIntoView({block:'nearest'});
      });
    } else if (event.key === 'Enter' && this.channelListOpen) {
      event.preventDefault();
      const channel = channels[this.channelIndex] || (channels.length === 1 ? channels[0] : null);
      if (channel) void this.chooseChannel(channel.id);
    }
  }

  async send(command, value) {
    const enigma = this.config.sourceType !== 'satip' && this.device?.type === 'ENIGMA2';
    if (this.config.sourceType === 'satip' || enigma) {
      if (!this.canOperate || this.busy) return;
      const channels = this.config.sourceType === 'satip' ? this.filteredSatChannels : this.filteredEnigmaChannels;
      const previousChannel = this.channelOverride;
      if (command === 'channel') {
        if (!channels.some(channel => channel.id === value)) return false;
        this.channelOverride = value;
      }
      if (command === 'channelUp' || command === 'channelDown') {
        const index = channels.findIndex(channel => channel.id === this.channelOverride);
        if (channels.length) {
          const direction = command === 'channelUp' ? 1 : -1;
          const next = index < 0 ? direction > 0 ? 0 : channels.length - 1
            : (index + direction + channels.length) % channels.length;
          if (index < 0 || channels.length > 1) this.channelOverride = channels[next].id;
        }
      }
      if (enigma && ['channel', 'channelUp', 'channelDown'].includes(command)
        && this.channelOverride !== previousChannel) {
        this.epg = null;
        this.epgMessage = '';
      }
      if (enigma && ['channelUp', 'channelDown'].includes(command)
        && this.channelOverride !== previousChannel && !this.playing && !this.loading
        && this.channelOverride) {
        await this.startStream();
      }
      if (['channel', 'channelUp', 'channelDown'].includes(command)) {
        const selected = channels.find(channel => channel.id === this.channelOverride);
        if (!enigma && (selected?.encrypted === true || selected?.kind === 'data')) {
          this.stopStream();
          this.message = selected.encrypted === true
            ? 'Dieser Sender ist verschlüsselt (Pay-TV) und kann vom EyeTV Netstream 4Sat nicht entschlüsselt werden.'
            : 'Dieser Eintrag ist ein Datendienst und kann nicht als Video oder Audio wiedergegeben werden.';
          return false;
        } else if (selected) this.message = '';
      }
      if (['volumeUp', 'volumeDown', 'mute'].includes(command)) {
        const media = this.playerMedia || this.shadowRoot.querySelector('video');
        if (media && command === 'mute') media.muted = !media.muted;
        if (media && command !== 'mute') {
          media.muted = false;
          media.volume = Math.max(0, Math.min(1, Number((media.volume + (command === 'volumeUp' ? 0.1 : -0.1)).toFixed(2))));
        }
      }
      if (command === 'toggle') {
        if (this.playing || this.loading) this.stopStream(); else await this.startStream();
      }
      return command === 'channel';
    }
    const localVolume = this.device?.type === 'ENIGMA2'
      && ['volumeUp', 'volumeDown', 'mute'].includes(command);
    if (!this.canOperate || this.busy || (!localVolume && !receiverCommands(this.device).has(command))) return;
    if (command === 'channel' && (!value || !receiverChannels(this.device).includes(value))) return;
    this.busy = true;
    this.message = '';
    try {
      if (command === 'channel') {
        await this.services.setCommand(this.config.device, command, value);
        this.channelOverride = value;
      } else if (command === 'channelUp' || command === 'channelDown') {
        await this.services.setCommand(this.config.device, command);
        this.channelOverride = null;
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
        const wasPlaying = this.playing || this.loading;
        if (wasPlaying) this.stopStream();
        await this.services.setCommand(this.config.device, 'toggle');
        if (!wasPlaying) await this.startStream();
      } else {
        await this.services.setCommand(this.config.device, command, value);
      }
      this.requestUpdate();
      return command === 'channel';
    } catch (error) {
      this.message = error?.message || 'Befehl fehlgeschlagen.';
    } finally {
      this.busy = false;
    }
  }

  async openConfig({isNew = false} = {}) {
    this.discoveryAbort?.abort();
    this.discoveryAbort = null;
    this.discoveryBusy = false;
    this.discoveryDevices = [];
    this.discoveryMessage = '';
    this.discoveryHost = '';
    this.scanMessage = '';
    this.scanSummary = null;
    this.scanStatus = null;
    this.scanFailure = false;
    this.scanPositions = [192];
    this.isNew = isNew;
    this.profileAbort?.abort();
    this.profileBusy = false;
    this.receiverProfiles = [];
    this.profileChoice = '';
    this.profileMessage = '';
    this.draft = {...this.config};
    this.scanPositions = [...(this.config.satipSatellites ?? [192])];
    this.sourceChoice = this.draft.sourceType === 'satip' ? 'satip' : 'enigma2';
    this.formError = '';
    await this.updateComplete;
    if (this.isConnected) showCmsModal(this.shadowRoot.querySelector('[data-dialog]'));
    if (!isNew && this.config.sourceType === 'satip' && this.config.satipScan && this.services?.satScanAction) {
      try {
        const status = await this.services.satScanAction('summary', this.config.id);
        if (status.result?.scanRef === this.config.satipScan) this.scanSummary = status.result;
      } catch (error) {
        this.scanMessage = error?.message || 'Senderliste konnte nicht gelesen werden.';
      }
    }
  }

  async discover(manual = false) {
    if (this.discoveryBusy) return;
    const host = manual ? this.discoveryHost.trim() : undefined;
    if (manual && !host) { this.discoveryMessage = 'Bitte eine IPv4-Adresse eingeben.'; return; }
    const controller = new AbortController();
    this.discoveryAbort = controller;
    this.discoveryBusy = true;
    this.discoveryMessage = 'SAT>IP-Geräte werden gesucht …';
    this.discoveryDevices = [];
    try {
      const result = await discoverSatDevices(this.services?.satDiscoveryAction, host, controller.signal);
      if (controller.signal.aborted) return;
      this.discoveryDevices = result.devices;
      this.discoveryMessage = result.devices.length ? `${result.devices.length} Gerät(e) gefunden.`
        : 'Keine SAT>IP-Geräte gefunden.';
      if (result.warnings.length) this.discoveryMessage += ` ${result.warnings.join(' ')}`;
    } catch (error) {
      if (!controller.signal.aborted) this.discoveryMessage = error?.message || 'SAT>IP-Suche fehlgeschlagen.';
    } finally {
      if (this.discoveryAbort === controller) {
        this.discoveryBusy = false;
        this.discoveryAbort = null;
      }
    }
  }

  async pickDevice() {
    const selected = await openDevicePicker({services:this.services, title:'Sat-Receiver wählen',
      accept:device => device.type === 'ENIGMA2', signal:this.pickerAbort.signal});
    if (!selected || !this.isConnected || !this.shadowRoot.querySelector('[data-dialog]')?.open) return;
    const {satipHost, satipName, satipCap, satipScan, satipAudio, satipSources, satipSatellites, satipIncludeData, sourceType, ...draft} = this.draft;
    this.draft = {...draft, device:selected.name};
    this.formError = '';
    await this.updateComplete;
    this.shadowRoot.querySelector('form')?.dispatchEvent(new Event('change', {bubbles:true}));
  }

  selectSatDevice(device) {
    if (!this.discoveryDevices.includes(device)) return;
    const {device:previousDevice, streamMode, satipScan, satipSources, satipSatellites, satipIncludeData, ...draft} = this.draft;
    this.draft = {...draft, sourceType:'satip', satipHost:device.host,
      satipName:device.friendlyName, satipCap:device.satipCap};
    this.scanSummary = null;
    this.receiverProfiles = [];
    this.profileChoice = '';
    this.profileAbort?.abort();
    this.scanPositions = [192];
    this.formError = '';
    this.shadowRoot.querySelector('form')?.dispatchEvent(new Event('change', {bubbles:true}));
  }

  collectWidget() {
    const title = (this.draft.title || '').trim();
    const subtitle = (this.draft.subtitle || '').trim();
    if (title.length > 64 || /[\u0000-\u001f\u007f]/.test(title)) throw new Error('Ungültiger Titel.');
    if (subtitle.length > 64 || /[\u0000-\u001f\u007f]/.test(subtitle)) throw new Error('Ungültiger Untertitel.');
    let widget;
    if (this.sourceChoice === 'satip') {
      const {device, streamMode, ...base} = this.config;
      const {satipHost, satipName, satipCap} = this.draft;
      if (this.draft.sourceType !== 'satip' || typeof satipHost !== 'string' || typeof satipName !== 'string' || !satipName.trim()
        || typeof satipCap !== 'string') throw new Error('Bitte einen SAT>IP-Receiver auswählen.');
      widget = {...base, sourceType:'satip', satipHost, satipName, satipCap,
        showTitle:this.draft.showTitle !== false};
      if (this.draft.satipScan) widget.satipScan = this.draft.satipScan;
      else delete widget.satipScan;
      const sources = this.draft.satipSources ?? '1,2';
      if (typeof sources !== 'string' || !/^(?:auto|[1-4](?:,[1-4]){0,3})$/.test(sources)
        || (sources !== 'auto' && new Set(sources.split(',')).size !== sources.split(',').length)) {
        throw new Error('Bitte gültige DiSEqC-Quellen auswählen.');
      }
      widget.satipSources = sources;
      if (!this.scanPositions.length || this.scanPositions.some(value => ![192, 130, 282].includes(value))
        || new Set(this.scanPositions).size !== this.scanPositions.length) {
        throw new Error('Bitte mindestens einen gültigen Satelliten auswählen.');
      }
      widget.satipSatellites = [...this.scanPositions];
      widget.satipIncludeData = this.draft.satipIncludeData === true;
      const satipAudio = this.draft.satipAudio || 'standard';
      if (!['standard', 'ac3'].includes(satipAudio)) throw new Error('Ungültiger SAT>IP-Audiomodus.');
      if (satipAudio === 'ac3') widget.satipAudio = satipAudio;
      else delete widget.satipAudio;
    } else {
      if (this.draft.sourceType === 'satip' || !isValidName(this.draft.device)) throw new Error('Bitte einen Sat-Receiver auswählen.');
      const streamMode = this.draft.streamMode || 'transcoded';
      if (!['transcoded', 'original'].includes(streamMode)) throw new Error('Ungültiger Streammodus.');
      const {satipHost, satipName, satipCap, satipScan, satipAudio, satipSources, satipSatellites, satipIncludeData, sourceType, ...base} = this.config;
      widget = {...base, device:this.draft.device, streamMode, showTitle:this.draft.showTitle !== false};
    }
    if (title) widget.title = title; else delete widget.title;
    if (subtitle) widget.subtitle = subtitle; else delete widget.subtitle;
    return widget;
  }

  get scanReady() {
    return !this.isNew && this.config.sourceType === 'satip'
      && this.draft.sourceType === 'satip' && this.config.satipHost === this.draft.satipHost;
  }

  async startScan() {
    if (this.scanBusy || this.profileBusy || !this.scanReady || !this.services?.satScanAction) return;
    if ((this.draft.satipSources ?? '1,2') !== (this.config.satipSources ?? '1,2')) {
      this.scanMessage = 'DiSEqC-Quellen zuerst mit dem Widget speichern und den Dialog erneut öffnen.';
      return;
    }
    if (Boolean(this.draft.satipIncludeData) !== Boolean(this.config.satipIncludeData)) {
      this.scanMessage = 'Datendienstoption zuerst mit dem Widget speichern und den Dialog erneut öffnen.';
      return;
    }
    if (!this.scanPositions.length) { this.scanMessage = 'Bitte mindestens einen Satelliten auswählen.'; return; }
    const controller = new AbortController();
    this.scanAbort = controller;
    this.scanBusy = true;
    this.scanStatus = null;
    this.scanFailure = false;
    this.scanMessage = 'Suchlauf wird gestartet …';
    try {
      const started = await this.services.satScanAction('start', this.config.id, this.scanPositions, controller.signal);
      this.scanJob = started.job;
      while (!controller.signal.aborted) {
        await new Promise(resolve => setTimeout(resolve, 750));
        if (controller.signal.aborted) break;
        const status = await this.services.satScanAction('status', this.config.id, undefined, controller.signal, this.scanJob);
        this.scanStatus = status;
        if (status.status === 'done') {
          if (!status.result) throw new Error('Suchlauf lieferte kein gespeichertes Ergebnis.');
          this.scanSummary = status.result;
          this.draft = {...this.draft, satipScan:status.result.scanRef};
          this.scanMessage = (status.failedCount ?? status.warnings?.length)
            ? 'Suchlauf abgeschlossen; einzelne Transponder konnten nicht gelesen werden. Bitte Widget speichern.'
            : 'Suchlauf abgeschlossen. Bitte Widget speichern.';
          break;
        }
        if (status.status === 'cancelled') { this.scanMessage = 'Suchlauf abgebrochen.'; break; }
        if (!['running', 'cancelling'].includes(status.status)) throw new Error('Suchlauf wurde unerwartet beendet.');
        this.scanMessage = status.status === 'cancelling' ? 'Suchlauf wird abgebrochen …'
          : 'Suchlauf läuft. Neue Transponder können die Gesamtzahl noch erhöhen.';
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        this.scanFailure = true;
        this.scanMessage = error?.message || 'Suchlauf fehlgeschlagen.';
      }
    } finally {
      if (this.scanAbort === controller) { this.scanAbort = null; this.scanJob = null; this.scanBusy = false; }
    }
  }

  renderScanProgress() {
    const status = this.scanStatus;
    const active = status?.active;
    const satellite = {192:'Astra 19,2° Ost', 130:'Hotbird 13,0° Ost', 282:'Astra 28,2° Ost'}[active?.position];
    return html`
      <div class="scan-progress">
        ${this.scanBusy ? status ? html`<progress aria-label="Abgeschlossene Transponder"
          max=${status.total || 1} value=${status.completed ?? 0}></progress>`
          : html`<progress aria-label="Suchlauf wird gestartet"></progress>` : ''}
        ${this.scanBusy && active ? html`<p data-scan-active>Prüfung: ${satellite || 'Unbekannte Satellitenposition'}
          (Zielposition, noch keine Empfangsbestätigung), Quelle ${active.src} ·
          ${active.freq} MHz ${String(active.pol).toUpperCase()}</p>` : ''}
        ${status ? html`<p data-scan-counts>${status.completed ?? 0} von ${status.total ?? 0} bisher bekannten
          Transpondern geprüft · TV: ${status.tvCount ?? 0} · Radio: ${status.radioCount ?? 0}
          ${status.failedCount !== undefined ? html` · Fehlgeschlagen: ${status.failedCount}` : ''}</p>` : ''}
        <p role=${this.scanFailure ? 'alert' : 'status'}>${this.scanMessage}</p>
        ${status?.warnings?.length ? html`
          <details class="scan-warnings">
            <summary>Empfangshinweise (${status.warningCount ?? status.warnings.length})</summary>
            <p>Die Hinweise enthalten Empfangsfehler und Informationen zur Transponderzuordnung.
              ${this.scanBusy && !this.scanFailure && status.status === 'running'
                ? 'Der Suchlauf läuft weiter; ein Neustart ist nicht erforderlich.'
                : 'Ob der gesamte Suchlauf abgeschlossen wurde, steht in der Statusmeldung.'}</p>
            <p>Letzte Hinweise:</p>
            <ul>${status.warnings.map(warning => html`<li>
              ${warning === 'RTSP-SETUP: RTSP-Verbindung wurde geschlossen'
                ? html`Der Receiver hat die Verbindung beim Aufbau der Empfangssitzung geschlossen.
                    Dieser Transponder wurde nicht erfolgreich gelesen; die Ursache ist damit nicht geklärt.
                    <details><summary>Technische Meldung</summary>${warning}</details>`
                : warning}
            </li>`)}</ul>
          </details>` : ''}
      </div>`;
  }

  async cancelScan() {
    try {
      await this.services.satScanAction('cancel', this.config.id, undefined, undefined, this.scanJob);
      this.scanMessage = 'Suchlauf wird abgebrochen …';
    } catch (error) {
      this.scanMessage = error?.message || 'Suchlauf konnte nicht abgebrochen werden.';
    }
  }

  async receiverProfileAction(op) {
    if (this.profileBusy || this.scanBusy || !this.scanReady || !this.services?.satScanAction) return;
    this.profileBusy = true;
    this.profileMessage = '';
    const controller = new AbortController();
    this.profileAbort = controller;
    try {
      if (op === 'profiles') {
        const result = await this.services.satScanAction(op, this.config.id, undefined, controller.signal);
        if (controller.signal.aborted) return;
        this.receiverProfiles = result.items;
        this.profileChoice = result.items[0]?.scanRef || '';
        this.profileMessage = result.items.length ? `${result.items.length} Profilversion(en) verfügbar.`
          : 'Noch keine gemeinsame Senderliste für diesen Receiver.';
      } else if (op === 'adopt') {
        const result = await this.services.satScanAction(op, this.config.id, undefined, controller.signal, undefined,
          {scanRef:this.profileChoice});
        if (controller.signal.aborted) return;
        this.draft = {...this.draft, satipSources:result.result.sources ?? '1,2',
          satipIncludeData:result.result.includeData === true,
          ...(result.result.settingsOnly ? {} : {satipScan:result.result.scanRef})};
        this.scanPositions = result.result.satellites;
        if (!result.result.settingsOnly) this.scanSummary = result.result;
        this.profileMessage = 'Profil übernommen. Zum Anwenden Widget speichern und veröffentlichen.';
        await this.updateComplete;
        this.shadowRoot.querySelector('form')?.dispatchEvent(new Event('change', {bubbles:true}));
      } else if (op === 'share' || op === 'settings') {
        await this.services.satScanAction(op, this.config.id, undefined, controller.signal);
        if (controller.signal.aborted) return;
        this.profileMessage = op === 'share' ? 'Gespeicherte Senderliste für weitere Widgets und CMS bereitgestellt.'
          : 'Gespeicherte Receivereinstellungen für weitere Widgets und CMS bereitgestellt.';
      }
    } catch (error) {
      if (!controller.signal.aborted) this.profileMessage = error?.message || 'Receiverprofil konnte nicht verarbeitet werden.';
    } finally {
      if (this.profileAbort === controller) {
        this.profileBusy = false;
        this.profileAbort = null;
      }
    }
  }

  async downloadChannels() {
    if ((!this.canOperate && !this.scanReady) || !this.services?.satScanAction) return;
    try {
      const result = await this.services.satScanAction('export', this.config.id);
      if (!Array.isArray(result.channels) || result.channels.some(channel =>
        !['19.2E', '13.0E', '28.2E'].includes(channel.satellite) || ![1, 2, 3, 4].includes(channel.src)
        || typeof channel.stream_url !== 'string')) throw new Error('Ungültiger Senderlistenexport.');
      const url = URL.createObjectURL(new Blob([JSON.stringify(result.channels, null, 2)], {type:'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'eyetv_channels.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      this.formError = error?.message || 'Senderliste konnte nicht exportiert werden.';
    }
  }

  async save(event) {
    event.preventDefault();
    if (this.profileBusy) {
      this.formError = 'Bitte die Verarbeitung des Receiverprofils abwarten.';
      return;
    }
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
    const satip = this.config.sourceType === 'satip';
    const enigma = !satip && device?.type === 'ENIGMA2';
    const commands = satip || enigma
      ? new Set(['channel', 'channelUp', 'channelDown', 'volumeUp', 'volumeDown', 'mute', 'toggle'])
      : receiverCommands(device);
    const channels = satip ? this.satChannels : enigma ? this.availableEnigmaChannels
      : receiverChannels(device).map(name => ({id:name, name}));
    const visibleChannels = filterSatChannels(satip ? this.filteredSatChannels
      : enigma ? this.filteredEnigmaChannels : channels, this.channelSearch);
    const enabled = this.canOperate && !this.busy;
    const effectiveChannel = this.channelOverride ?? readings.servicereference ?? readings.channel;
    const currentChannel = channels.some(channel => channel.id === effectiveChannel) ? effectiveChannel : '';
    const channelName = channels.find(channel => channel.id === currentChannel)?.name;
    const currentEntry = channels.find(channel => channel.id === currentChannel);
    const tvMatches = !satip && (!this.channelOverride || this.channelOverride === this.reference
      || this.channelOverride === readings.channel);
    const tv = tvMatches || !enigma ? readings : {};
    const radio = (satip || enigma) && currentEntry?.kind === 'radio';
    const bouquets = enigma ? [...new Set(channels.map(channel => channel.bouquet).filter(Boolean))] : [];
    const title = this.config.title || 'Sat-Receiver';
    const currentEvent = this.epg?.current;
    const nextEvent = this.epg?.next;
    const elapsed = Date.now() / 1000 - currentEvent?.start;
    const showProgress = Number.isFinite(elapsed) && currentEvent?.duration > 0
      && elapsed >= 0 && elapsed <= currentEvent.duration;
    return html`
      <article class="tile" part="container" ?data-stale=${Boolean(this.stale)}>
        <header ?hidden=${this.config.showTitle === false}><h3 data-title>${title}</h3></header>
        ${this.config.subtitle ? html`<div class="subtitle" data-sat-subtitle>${this.config.subtitle}</div>` : ''}
        <div class="screen" ?data-radio=${radio}>
          <video ?hidden=${radio} ?controls=${this.playing} playsinline aria-label="Sat-Livestream"
            @playing=${() => { this.loading = false; if (this.fullscreenActive) this.fullscreenResume = true; }}
            @pause=${() => this.videoPaused()}
            @webkitbeginfullscreen=${() => this.fullscreenChanged(true)}
            @webkitendfullscreen=${() => this.fullscreenChanged(false)}
            @error=${() => { if (this.playing) { this.stopStream(); this.message = 'Video- oder Tonformat wird nicht unterstützt.'; } }}></video>
          <audio ?hidden=${!radio} ?controls=${this.playing} aria-label="Sat-Radiostream"
            @playing=${() => { this.loading = false; }}
            @error=${() => { if (radio && this.playing) { this.stopStream(); this.message = 'Tonformat wird nicht unterstützt.'; } }}></audio>
          ${radio ? html`<div class="radio-view"><span aria-hidden="true">♫</span>
            <strong>${channelName || 'Radio'}</strong></div>` : ''}
          <div class="start" ?hidden=${this.playing}><button type="button" ?disabled=${!enabled || this.loading || (!this.reference && !this.channelOverride) || !this.services?.satStreamUrl}
            @click=${() => this.startStream()}>▶</button></div>
          <div class="remote" ?hidden=${!this.controlsOpen}>
            <div @focusout=${event => {
              if (!event.currentTarget.contains(event.relatedTarget)) this.closeChannelList();
            }}>
              <div class="sender-filters" aria-label="Senderfilter">
              <label class="channel-search">Sender<input type="text" role="combobox" aria-label="Sender auswählen"
                aria-autocomplete="list" aria-expanded=${String(this.channelListOpen)} aria-controls="sat-channel-options"
                aria-activedescendant=${this.channelListOpen && visibleChannels[this.channelIndex]
                  ? `sat-channel-${visibleChannels[this.channelIndex].id}` : ''}
                autocomplete="off" placeholder="Sender auswählen oder suchen"
                .value=${this.channelListOpen ? this.channelSearch : (channelName || '').replaceAll('_', ' ')}
                ?disabled=${!enabled || !channels.length}
                @focus=${() => { this.channelListOpen = true; }}
                @click=${event => { event.stopPropagation(); this.channelListOpen = true; }}
                @input=${event => {
                  this.channelSearch = event.target.value;
                  this.channelIndex = -1;
                  this.channelListOpen = true;
                }}
                @keydown=${event => this.channelKeydown(event, visibleChannels)}></label>
              ${satip && this.satChannels.some(channel => channel.satellite) ? html`
                <label>Satellit<select aria-label="Sender nach Satellit filtern" .value=${this.satelliteFilter}
                  @change=${event => { this.satelliteFilter = event.target.value; this.channelIndex = -1; }}>
                  <option value="">Alle Satelliten</option>
                  ${[...new Set(this.satChannels.map(channel => channel.satellite).filter(Boolean))].map(satellite => html`
                    <option value=${satellite}>${satellite}</option>`)}
                </select></label>` : ''}
              ${satip || enigma ? html`
                <label>Typ<select aria-label="Sendertyp filtern" .value=${this.satMode}
                  @change=${event => { this.satMode = event.target.value; this.channelIndex = -1; }}>
                  <option value="all">Alle</option><option value="tv">TV</option><option value="radio">Radio</option>
                </select></label>
                ${enigma && bouquets.length > 1 ? html`
                  <label>Bouquet<select aria-label="Bouquet filtern" .value=${this.bouquetFilter}
                    @change=${event => { this.bouquetFilter = event.target.value; this.channelIndex = -1; }}>
                    <option value="">Alle Bouquets</option>
                    ${bouquets.map(bouquet => html`<option value=${bouquet}>${bouquet}</option>`)}
                  </select></label>` : ''}
              ` : ''}
              ${satip ? html`
                <label>Qualität<select aria-label="Senderqualität filtern" ?disabled=${this.satMode === 'radio'}
                  .value=${this.hdOnly ? 'hd' : 'all'} @change=${event => { this.hdOnly = event.target.value === 'hd'; this.channelIndex = -1; }}>
                  <option value="all">Alle</option><option value="hd">HD &amp; UHD</option></select></label>
                <label><input type="checkbox" aria-label="Nur freie Sender (FTA)" .checked=${this.ftaOnly}
                  @change=${event => { this.ftaOnly = event.target.checked; this.channelIndex = -1; }}>Nur freie Sender (FTA)</label>
              ` : ''}
              </div>
              ${this.channelListOpen ? html`<div class="channel-options" id="sat-channel-options" role="listbox"
                aria-label="Sender">
                ${visibleChannels.map((channel, index) => html`<button type="button" role="option" tabindex="-1"
                  id=${`sat-channel-${channel.id}`} aria-selected=${String(channel.id === currentChannel)}
                  ?data-active=${index === this.channelIndex}
                  ?data-encrypted=${channel.encrypted === true}
                  @pointerdown=${event => event.preventDefault()}
                  @click=${event => { event.stopPropagation(); void this.chooseChannel(channel.id); }}>
                  ${channel.name.replaceAll('_', ' ')}${satip && channel.satellite ? ` · ${channel.satellite}` : ''}
                  ${enigma && channel.bouquet ? ` · ${channel.bouquet}` : ''}
                  ${['hd', 'uhd'].includes(channel.quality) ? html`<span class="channel-badge">${channel.quality.toUpperCase()}</span>` : ''}
                  ${channel.encrypted === true ? html`<span aria-label="Verschlüsselt (Pay-TV)">🔒</span>` : ''}
                  ${satip && channel.encrypted === undefined ? html`<span> · Empfangsstatus unbekannt</span>` : ''}
                  ${channel.kind === 'data' ? html`<span> · Datendienst</span>` : ''}</button>`)}
                ${!visibleChannels.length ? html`<p role="status">Keine passenden Sender</p>` : ''}
              </div>` : ''}
            </div>
          </div>
        </div>
        ${this.audioMenuOpen && (satip || enigma) ? html`<div class="quick-panel audio-panel" role="region" aria-label="Tonspurauswahl"
          @keydown=${event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.closeAudioMenu(); } }}>
          <div class="audio-heading"><strong>Tonspur</strong>
            <button type="button" class="cms-close-button" aria-label="Tonspurauswahl schließen"
              title="Tonspurauswahl schließen" @click=${() => this.closeAudioMenu()}>
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 4l16 16M20 4L4 20"/></svg>
            </button>
          </div>
          <select aria-label="Tonspur auswählen" .value=${String(this.audioPid ?? '')}
            ?disabled=${!enabled || this.loading || !this.audioTracks.length}
            @change=${event => void this.selectAudio(Number(event.target.value))}>
            <option value="" disabled>Automatische Auswahl</option>
            ${this.audioTracks.map(track => html`<option value=${String(track.pid)} ?disabled=${!track.supported}>
              ${track.language || 'Sprache unbekannt'} · ${track.codec === 'mpeg' ? 'MPEG-Audio' : track.codec.toUpperCase()}
              · PID ${track.pid}${track.supported ? '' : ' · Nicht unterstützt'}</option>`)}
          </select>
          ${!this.audioTracks.length ? html`<p>Keine Tonspuren verfügbar.</p>` : ''}
        </div>` : ''}
        ${this.infoOpen ? html`<div class="quick-panel" role="region" aria-label="Senderinformationen"
          @keydown=${event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.closeInfo(); } }}>
          <div class="info-heading"><strong>${channelName || tv.servicename || tv.channel || 'Kein Sender'}</strong>
            <button type="button" class="info-close" aria-label="Senderinformationen schließen" @click=${() => this.closeInfo()}>×</button></div>
          ${satip && channels.find(channel => channel.id === currentChannel)?.satellite
            ? html`<p>Satellit: ${channels.find(channel => channel.id === currentChannel).satellite}</p>` : ''}
          ${[this.epg?.current, this.epg?.next].map((event, index) => event ? html`
            <section class="event-details" aria-label=${index === 0 ? 'Aktuelle Sendung' : 'Folgende Sendung'}>
              <h4><span class="event-time">${this.eventTime(event) || 'Sendezeit nicht verfügbar'}:</span> ${event.title || 'Ohne Sendungstitel'}</h4>
              ${event.description ? html`<p class="event-description">${event.description}</p>` : ''}
              ${event.extendedDescription && event.extendedDescription !== event.description
                ? html`<p class="event-description">${event.extendedDescription}</p>` : ''}
            </section>` : '')}
          ${this.epgMessage ? html`<p role="status">${this.epgMessage}</p>` : ''}
        </div>` : ''}
        <div class="footer">
        <div class="info" ?hidden=${this.controlsOpen}>
          <div class="program"><strong>${(channelName || tv.servicename || tv.channel
            || (this.config.sourceType === 'satip' ? this.config.satipName : '') || 'Kein Sender').replaceAll('_', ' ')}</strong>
            ${currentEvent || (!satip && tv.eventtitle) ? html`
              <span data-epg-current>${this.eventTime(currentEvent)}${this.eventTime(currentEvent) ? ': ' : ''}${currentEvent?.title || tv.eventtitle || 'Ohne Sendungstitel'}</span>
              ${showProgress ? html`<progress aria-label="Fortschritt der aktuellen Sendung" max=${currentEvent.duration} value=${elapsed}></progress>` : ''}
            ` : html`<span>${this.epgMessage}</span>`}
            ${nextEvent || (!satip && tv.eventtitle_next) ? html`
              <span data-epg-next>${this.eventTime(nextEvent)}${this.eventTime(nextEvent) ? ': ' : ''}${nextEvent?.title || tv.eventtitle_next || 'Ohne Sendungstitel'}</span>` : ''}</div>
        </div>
        <div class="quick-controls" role="group" aria-label="Schnellsteuerung">
          ${[['channelDown','Sender zurück','−CH'],['channelUp','Sender weiter','+CH'],
            ['volumeDown','Lautstärke verringern','−♪'],['volumeUp','Lautstärke erhöhen','+♪'],
            ['mute','Stumm','◖'],['toggle','Ein/Aus','⏻']].map(([command, label, icon]) => html`
            <button type="button" title=${command === 'toggle' && !satip
              ? this.playing || this.loading ? 'Wiedergabe stoppen' : 'Wiedergabe starten' : label}
              aria-label=${label} data-active=${String(command === 'toggle' && !satip && (this.playing || this.loading))} ?disabled=${!enabled || !commands.has(command)}
              @click=${() => this.send(command)}>${icon}</button>`)}
          <button type="button" title="Tonspur" aria-label="Tonspur" aria-expanded=${String(this.audioMenuOpen)}
            ?disabled=${!enabled || !(satip || this.device?.type === 'ENIGMA2')} @click=${() => { this.audioMenuOpen = !this.audioMenuOpen; this.infoOpen = false; }}>♫</button>
          <button type="button" title="Senderinformationen" aria-label="Senderinformationen"
            aria-expanded=${String(this.infoOpen)} @click=${() => void this.openInfo()}>ⓘ</button>
          <button type="button" class="remote-toggle" title="Receiversteuerung" aria-label="Receiversteuerung"
            aria-expanded=${String(this.controlsOpen)} ?disabled=${!enabled} @click=${() => {
              this.closeChannelList();
              this.controlsOpen = !this.controlsOpen;
              if (this.controlsOpen) { this.infoOpen = false; this.audioMenuOpen = false; }
            }}>☰</button>
        </div>
        </div>
        <p class="status" role="status">${this.message || (this.config.sourceType === 'satip'
          ? (!this.config.satipScan ? 'Keine Senderliste veröffentlicht' : this.loading ? 'Stream wird geladen …' : '')
          : this.loading ? 'Stream wird geladen …' : this.stale ? 'Daten möglicherweise veraltet' : '')}</p>
      </article>
      <dialog data-dialog aria-labelledby="sat-receiver-title" @cancel=${event => { if (this.scanBusy) event.preventDefault(); }}
        @close=${() => { this.discoveryAbort?.abort(); this.profileAbort?.abort(); }}>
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
            <fieldset><legend>Receiver auswählen</legend><div class="segments">
              <label><input type="radio" name="sourceChoice" value="enigma2" .checked=${this.sourceChoice === 'enigma2'}
                ?disabled=${this.scanBusy || this.profileBusy} @change=${() => { this.discoveryAbort?.abort(); this.sourceChoice = 'enigma2'; }}>FHEM-Device</label>
              <label><input type="radio" name="sourceChoice" value="satip" .checked=${this.sourceChoice === 'satip'}
                ?disabled=${this.scanBusy || this.profileBusy} @change=${() => { this.sourceChoice = 'satip'; }}>IP-Gerät (SAT&gt;IP)</label>
            </div></fieldset>
            ${this.sourceChoice === 'enigma2' ? html`
            <div class="device-field"><span id="sat-device-label">Sat-Receiver</span>
              <button type="button" aria-labelledby="sat-device-label sat-device-value" @click=${() => this.pickDevice()}>
                <span id="sat-device-value">${this.draft.sourceType !== 'satip' && this.draft.device ? this.draft.device : 'FHEM-Device auswählen …'}</span>
              </button></div>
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
            </fieldset>` : html`
            <p>SAT&gt;IP-Receiver auswählen. Die Wiedergabe hängt von den unterstützten Browserformaten ab.</p>
            <p>Verfügbare Tonspuren werden im Player gewählt. Nicht unterstützte Formate werden gekennzeichnet;
              es wird kein Ton umgewandelt.</p>
            ${this.draft.sourceType === 'satip' ? html`
              <p>Gewählter SAT&gt;IP-Receiver: <strong>${this.draft.satipName}</strong> (${this.draft.satipHost})</p>` : ''}
            <button type="button" ?disabled=${this.discoveryBusy} @click=${() => this.discover()}>Netzwerk durchsuchen</button>
            <label>IPv4-Adresse<input name="satipHost" inputmode="decimal" maxlength="15" .value=${this.discoveryHost}
              @input=${event => { this.discoveryHost = event.target.value; }}></label>
            <button type="button" ?disabled=${this.discoveryBusy} @click=${() => this.discover(true)}>Adresse prüfen</button>
            <p role="status">${this.discoveryMessage}</p>
            <ul class="discovery-list">${this.discoveryDevices.map(device => html`
              <li><strong>${device.friendlyName}</strong> (${device.host}:${device.port}) –
                ${device.tuners.map(tuner => `${tuner.type}: ${tuner.count}`).join(', ')}
                <button type="button" @click=${() => this.selectSatDevice(device)}>Receiver auswählen</button></li>`)}</ul>
            `}
          </div></details>
          ${this.sourceChoice === 'satip' && this.draft.sourceType === 'satip' ? html`
            <details class="config-group" open><summary>Sendersuchlauf</summary><div class="config-group-fields">
              ${!/^(?:.*,\s*)?DVBS2?-[1-9]/.test(this.draft.satipCap || '') ? html`
                <p>Suchlauf derzeit nur für DVB-S/S2 verfügbar.</p>` : html`
                ${!this.scanReady ? html`<p>Receiver zuerst speichern und den Dialog erneut öffnen.</p>` : ''}
                <fieldset class="satellites" data-satellite-selection><legend>Satelliten für die Suche</legend>
                  ${[[192, 'Astra 19,2° Ost'], [130, 'Hotbird 13,0° Ost'], [282, 'Astra 28,2° Ost']].map(([value, name]) => html`
                    <label><input type="checkbox" .checked=${this.scanPositions.includes(value)} ?disabled=${this.scanBusy}
                      @change=${event => { this.scanPositions = event.target.checked
                        ? [...this.scanPositions, value] : this.scanPositions.filter(item => item !== value); }}>${name}</label>`)}
                </fieldset>
                <fieldset class="satellites"><legend>DiSEqC-Quellen am Multischalter</legend>
                  <label><input type="checkbox" name="satipSourcesAuto" .checked=${this.draft.satipSources === 'auto'}
                    ?disabled=${this.scanBusy || this.profileBusy}
                    @change=${event => { this.draft = {...this.draft, satipSources:event.target.checked ? 'auto' : '1,2'}; }}>
                    Automatisch alle vier Quellen prüfen</label>
                  ${[1, 2, 3, 4].map(value => html`<label><input type="checkbox" name="satipSource" value=${value}
                    .checked=${(this.draft.satipSources ?? '1,2').split(',').includes(String(value))}
                    ?disabled=${this.scanBusy || this.profileBusy || this.draft.satipSources === 'auto'}
                    @change=${event => {
                      const sources = (this.draft.satipSources ?? '1,2').split(',').filter(Boolean);
                      this.draft = {...this.draft, satipSources:(event.target.checked
                        ? [...sources, String(value)] : sources.filter(item => item !== String(value))).sort().join(',')};
                    }}>Quelle ${value}</label>`)}
                </fieldset>
                <label class="scan-data-option"><input type="checkbox" name="satipIncludeData" .checked=${this.draft.satipIncludeData === true}
                  ?disabled=${this.scanBusy || this.profileBusy}
                  @change=${event => { this.draft = {...this.draft, satipIncludeData:event.target.checked}; }}>
                  Datendienste beim Suchlauf aufnehmen (ohne Wiedergabe)</label>
                <p>Quellen zuerst mit dem Widget speichern. Der Suchlauf verwendet die gespeicherten Einstellungen;
                  die Auswahl ist keine bestätigte Erkennung des Satellitenempfangs.</p>
                <button type="button" ?disabled=${!this.scanReady || this.scanBusy || this.profileBusy || !this.scanPositions.length}
                  @click=${() => this.startScan()}>${this.scanSummary ? 'Erneuten Suchlauf starten' : 'Sendersuchlauf starten'}</button>
                ${this.scanBusy ? html`<button type="button" @click=${() => this.cancelScan()}>Suchlauf abbrechen</button>` : ''}
                ${this.scanSummary ? html`<p>Suchlauf: ${this.scanSummary.scannedAt},
                  ${this.scanSummary.tvCount} TV- und ${this.scanSummary.radioCount} Radiosender.</p>` : ''}
                ${this.renderScanProgress()}`}
            </div></details>` : ''}
          ${this.sourceChoice === 'satip' && this.draft.sourceType === 'satip' ? html`
            <details class="config-group" open><summary>Gemeinsame Receiverprofile</summary><div class="config-group-fields">
              <p>Senderlisten und DiSEqC-Einstellungen dieses Receivers stehen allen CMS auf diesem FHEM-Server
                zur Verfügung. Neue Versionen werden nur ausdrücklich übernommen; bestehende Widgets bleiben unverändert.</p>
              <button type="button" ?disabled=${!this.scanReady || this.profileBusy || this.scanBusy}
                @click=${() => this.receiverProfileAction('profiles')}>Verfügbare Profile laden</button>
              ${this.receiverProfiles.length ? html`<label>Senderliste und Einstellungen<select
                .value=${this.profileChoice} ?disabled=${this.profileBusy || this.scanBusy}
                @change=${event => { this.profileChoice = event.target.value; }}>
                ${this.receiverProfiles.map(profile => html`<option value=${profile.scanRef}>
                  ${profile.scannedAt} – ${profile.settingsOnly ? 'Nur Einstellungen' : `${profile.tvCount} TV, ${profile.radioCount} Radio`}
                  – Quellen ${profile.sources ?? '1,2'}
                  ${profile.includeData ? ' · mit Datendiensten' : ''}
                  – ${profile.scanRef.slice(0, 8)}</option>`)}
              </select></label><button type="button" ?disabled=${!this.scanReady || !this.profileChoice || this.profileBusy || this.scanBusy}
                @click=${() => this.receiverProfileAction('adopt')}>Profil ausdrücklich übernehmen</button>` : ''}
              <button type="button" ?disabled=${!this.scanReady || !this.config.satipScan || this.profileBusy || this.scanBusy}
                @click=${() => this.receiverProfileAction('share')}>Gespeicherte Senderliste bereitstellen</button>
              <button type="button" ?disabled=${!this.scanReady || !this.config.satipScan || this.profileBusy || this.scanBusy}
                @click=${() => this.downloadChannels()}>Senderliste herunterladen</button>
              <button type="button" ?disabled=${!this.scanReady || this.profileBusy || this.scanBusy}
                @click=${() => this.receiverProfileAction('settings')}>Gespeicherte Receivereinstellungen bereitstellen</button>
              <p role="status">${this.profileMessage}</p>
            </div></details>` : ''}
          <p role="alert">${this.formError}</p>
          <div class="actions"><button class="danger" type="button" ?hidden=${this.isNew} ?disabled=${this.busy || this.scanBusy}
            @click=${() => this.deleteWidget()}>Widget löschen</button><button type="button" ?disabled=${this.busy || this.scanBusy}
            @click=${() => this.shadowRoot.querySelector('[data-dialog]').close()}>Abbrechen</button>
            <button type="submit" ?disabled=${this.busy || this.scanBusy || this.profileBusy}>Speichern</button></div>
        </form>
      </dialog>`;
  }
}

if (!customElements.get('cms-sat-receiver')) customElements.define('cms-sat-receiver', FHEMCMSSatReceiver);