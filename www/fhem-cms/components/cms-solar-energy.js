import { showCmsModal } from '../js/modal-dialog.js';
import './cms-solarflow.js';
import { openDevicePicker } from '../js/device-picker.js';
import { formatDateDisplay } from '../js/date-display.js';
import { dialogGroupStyles, titleVisibilityField } from '../js/dialog-groups.js';
import { createWidgetIconButton, widgetDesignCss, detailCardCss, widgetIconButtonCss } from '../js/widget-design.js';
import { updateWidgetDom } from '../js/widget-dom.js';
import { createManualFieldTracker } from '../js/device-suggestions.js';
import { solarEnergySuggestions, suggestedSolarSource } from '../js/solar-energy-suggestions.js';
import { formatSolarPower, solarComponentSourceDetails, solarPowerKeys, solarSourceDetails, solarSourceSnapshots } from '../js/solar-power.js';
import { createSolarEnergyTheme } from '../js/solar-energy-themes.js';
import {
  solarEnergyFields, solarYieldFields, solarEnergyVariants, MAX_SOLAR_SECTIONS, MAX_EXTRA_PV_SOURCES,
  MAX_SOLAR_CONSUMERS, validateSolarEnergy, solarSplitKeys, solarEnergyAssigned,
  solarEnergyModel, solarNumber,
} from '../js/solar-energy.js';

const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
};
const EDGES = [
  ['pv', 'home'], ['pv', 'bat'], ['pv', 'grid'],
  ['bat', 'home'], ['home', 'grid'], ['grid', 'bat'],
];
const format = (value, digits = 1) => value === null ? '–'
  : value.toLocaleString('de-DE', { maximumFractionDigits: digits });
const compact = (value, digits) => value === null ? '–'
  : value.toLocaleString('en-US', { useGrouping: false, minimumFractionDigits: digits, maximumFractionDigits: digits });
const variantLabels = {
  classic: 'FlowCards', solarflow: 'FlowCircle', luminous_core: 'Luminous Core',
  cockpit_gauges: 'Cockpit Tachos', classic_hub: 'Classic Hub', busbar_inverter: 'Busbar',
};
const variantMini = variant => variant === 'classic'
  ? '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M32 13v10M11 24h42"/><rect x="22" y="2" width="20" height="11" rx="2"/><rect x="2" y="24" width="18" height="11" rx="2"/><rect x="23" y="24" width="18" height="11" rx="2"/><rect x="44" y="24" width="18" height="11" rx="2"/></svg>'
  : variant === 'solarflow'
    ? '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M32 7v12M32 21 14 31M32 21l18 10"/><circle cx="32" cy="6" r="5"/><circle cx="32" cy="21" r="6"/><circle cx="12" cy="32" r="5"/><circle cx="52" cy="32" r="5"/></svg>'
    : '';
const describeField = (label, description) => label.append(node('span', description, 'hint'));
const formHelp = {
  title: 'Name der Kachel; leer verwendet den Standardtitel.',
  showTitle: 'Blendet den Titel der Kachel ein oder aus.',
  layoutVariant: 'Legt die Darstellung des Energieflusses fest; die Vorschau wird sofort aktualisiert.',
  liveVariantSwitch: 'Erlaubt den Wechsel der Darstellung direkt auf der Seite.',
  powerUnit: 'Standardeinheit für Leistungsreadings ohne eigene Einheitenwahl.',
  energyUnit: 'Einheit der zugeordneten Ertragsreadings und Ertragskarten.',
  threshold: 'Werte im Netz und Speicher unterhalb dieser Schwelle werden als Stillstand behandelt.',
  showAutarky: 'Zeigt den aus verfügbaren Leistungswerten berechneten Autarkiegrad.',
  animationEnabled: 'Schaltet die Bewegung der Energieflüsse ein oder aus.',
  pvPeakW: 'Maximale Modulleistung dieser Anlage in kWp, beispielsweise 5 für 5 kWp.',
  batteryMode: 'Wählen, ob ein vorzeichenbehaftetes oder zwei getrennte Leistungsreadings vorliegen.',
  batterySign: 'Bei einem Reading festlegen, ob positive Werte Laden oder Entladen bedeuten.',
  batteryMaxW: 'Maximale Lade- oder Entladeleistung in Watt als Maßstab für die Darstellung.',
  homeMode: 'Hausverbrauch direkt messen oder ausdrücklich aus PV, Netz und Speicher berechnen.',
  gridMode: 'Wählen, ob ein vorzeichenbehaftetes oder zwei getrennte Netzreadings vorliegen.',
  gridSign: 'Bei einem Reading festlegen, ob positive Werte Einspeisung oder Bezug bedeuten.',
  historyEnabled: 'Blendet die Historie-Schaltfläche ein; Logdaten werden erst beim Öffnen geladen.',
  historyRange: 'Zeitraum, der beim Öffnen der Historie zunächst angezeigt wird.',
  historyGranularity: 'Zeitliche Zusammenfassung der Logwerte für die Verlaufskurven.',
  pvExpanded: 'Legt fest, ob die einzelnen PV-Erzeuger beim Laden bereits sichtbar sind.',
  consumersExpanded: 'Legt fest, ob die einzelnen Verbraucher beim Laden bereits sichtbar sind.',
};

class FHEMCMSSolarEnergy extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.widgetConfig = null;
    this.snapshot = null;
    this.services = null;
    this.devices = [];
    this.isNew = false;
    this.dialogRevision = 0;
    this.historyRevision = 0;
    this.pvExpanded = null;
    this.consumersExpanded = null;
  }

  connectedCallback() {
    if (!this.flowObserver) {
      this.flowObserver = new ResizeObserver(() => this.layoutFlows());
    }
    this.flowObserver.observe(this);
    if (this.shadowRoot.childElementCount) {
      for (const element of this.shadowRoot.querySelectorAll('.flow, .node')) this.flowObserver.observe(element);
      this.layoutFlows();
      return;
    }
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; min-width: 0; min-height: 0;
          -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
        * { box-sizing: border-box; }
        h3, p { margin: 0; }
        [hidden] { display: none !important; }
        ${widgetDesignCss}
        .tile { container-type: inline-size; padding: 16px; line-height: 1.35; position: relative; }
        .tile > * { flex-shrink: 0; }
        .tile header h3[data-title] { line-height: 1.3; }
        .tile[data-stale] { opacity: .65; border-style: dashed; }
        cms-solarflow { display: block; min-height: 240px; flex: 2 0 auto; position: relative; z-index: 2; }
        .theme-stage { min-width: 0; min-height: 240px; flex: 2 0 auto;
          display: flex; flex-direction: column; justify-content: center; align-items: center;
          position: relative; z-index: 2; }
        .energy-theme { display: block; width: 100%; max-height: 520px; overflow: visible;
          color: inherit; font-variant-numeric: tabular-nums; }
        .theme-node, .theme-core { fill: var(--cms-surface, transparent);
          stroke: currentColor; stroke-opacity: .45; stroke-width: 2; }
        .theme-core { fill: var(--cms-accent, currentColor); fill-opacity: .16; stroke-width: 4; }
        .theme-track { fill: none; stroke: currentColor; stroke-opacity: .18; stroke-width: 3; }
        .theme-busbar { fill: none; stroke: currentColor; stroke-opacity: .7; stroke-width: 8;
          stroke-linecap: round; }
        .theme-flow { fill: none; stroke: var(--cms-accent, currentColor); stroke-opacity: .85;
          stroke-linecap: round; stroke-dasharray: 6 8; }
        .theme-arrow { fill: var(--cms-accent, currentColor); }
        .theme-gauge-track { fill: none; stroke: currentColor; stroke-opacity: .5;
          stroke-width: 4; stroke-linecap: round; }
        .theme-needle { fill: none; stroke: var(--cms-accent, currentColor); stroke-width: 3;
          stroke-linecap: round; }
        .theme-label, .theme-value, .theme-scale { fill: currentColor; text-anchor: middle; }
        .theme-label { font-size: 15px; }
        .theme-value { font-size: 17px; font-weight: 700; }
        .theme-scale { font-size: 12px; opacity: .8; }
        .energy-theme[data-theme="luminous_core"] { --cms-flow-pv: #ffb000; --cms-flow-grid: #fb498e;
          --cms-flow-bat: #a45bff; --cms-flow-home: #009add; }
        .energy-theme[data-theme="luminous_core"] .theme-core { fill: var(--cms-flow-home);
          fill-opacity: .22; stroke: var(--cms-flow-home); stroke-opacity: .9; }
        .luminous-halo { fill: var(--cms-flow-home); fill-opacity: .09; stroke: var(--cms-flow-home);
          stroke-opacity: .25; stroke-width: 3; }
        .energy-theme[data-theme="luminous_core"] .theme-flow { stroke-opacity: .9;
          stroke-dasharray: 14 9; }
        .energy-theme[data-theme="luminous_core"] [data-station-flow="pv"] { stroke: var(--cms-flow-pv); }
        .energy-theme[data-theme="luminous_core"] [data-station-flow="grid"] { stroke: var(--cms-flow-grid); }
        .energy-theme[data-theme="luminous_core"] [data-station-flow="bat"] { stroke: var(--cms-flow-bat); }
        .energy-theme[data-theme="luminous_core"] [data-station-flow="home"] { stroke: var(--cms-flow-home); }
        .luminous-arrow { stroke: var(--cms-surface, #202e27); stroke-width: .8; }
        .luminous-arrow-pv { fill: var(--cms-flow-pv); }
        .luminous-arrow-grid { fill: var(--cms-flow-grid); }
        .luminous-arrow-bat { fill: var(--cms-flow-bat); }
        .luminous-arrow-home { fill: var(--cms-flow-home); }
        .energy-theme[data-theme="cockpit_gauges"] { --cms-gauge-cyan: #009fc6;
          --cms-gauge-violet: #aa55e8; --cms-gauge-amber: #eb9700; }
        .energy-theme[data-theme="cockpit_gauges"] .gauge-bezel { fill: var(--cms-surface, transparent);
          stroke: currentColor; stroke-opacity: .22; stroke-width: 2; }
        .gauge-segment { fill: none; stroke-width: 5; stroke-linecap: round; }
        .gauge-segment-0 { stroke: var(--cms-gauge-cyan); }
        .gauge-segment-1 { stroke: var(--cms-gauge-violet); }
        .gauge-segment-2 { stroke: var(--cms-gauge-amber); }
        .gauge-tick { fill: none; stroke: currentColor; stroke-opacity: .72; stroke-width: 1.5; }
        .energy-theme[data-theme="cockpit_gauges"] .theme-gauge-track { stroke-opacity: .14; }
        .energy-theme[data-theme="cockpit_gauges"] .theme-needle { stroke: var(--cms-gauge-violet);
          stroke-width: 3.5; }
        .energy-theme[data-theme="cockpit_gauges"] [data-state="unknown"] .gauge-segment {
          stroke: currentColor; stroke-opacity: .25; }
        .energy-theme[data-theme="classic_hub"] .hub-orbit { fill: none; stroke: var(--cms-accent, currentColor);
          stroke-opacity: .5; stroke-width: 3; stroke-dasharray: 2 6; }
        .energy-theme[data-theme="classic_hub"] .hub-outer-orbit { fill: none;
          stroke: var(--cms-accent, currentColor); stroke-opacity: .24; stroke-width: 3; stroke-dasharray: 14 8; }
        .energy-theme[data-theme="classic_hub"] .hub-inner-orbit { fill: none;
          stroke: var(--cms-accent, currentColor); stroke-opacity: .14; stroke-width: 1.5; }
        .energy-theme[data-theme="classic_hub"] .theme-node { stroke: var(--cms-accent, currentColor);
          stroke-opacity: .75; stroke-width: 3; }
        .energy-theme[data-theme="classic_hub"] [data-theme-station="home"] .theme-node {
          fill: var(--cms-accent, currentColor); fill-opacity: .2; stroke-width: 4; }
        .live-variant { display: flex; flex-wrap: wrap; align-self: flex-start; gap: 6px; max-width: 100%; }
        .live-variant button { display: grid; place-items: center; flex: 0 0 54px;
          width: 54px; height: 48px; min-height: 48px; padding: 4px;
          border: 1px solid var(--cms-frame, currentColor); border-radius: 6px;
          background: color-mix(in srgb, currentColor 5%, transparent); }
        .live-variant button[aria-pressed="true"] { border: 2px solid var(--cms-accent, currentColor);
          background: color-mix(in srgb, var(--cms-accent, currentColor) 18%, transparent); }
        .variant-mini { display: block; width: 100%; height: 100%; pointer-events: none; }
        .variant-mini svg { display: block; width: 100%; height: 100%; overflow: hidden; }
        .variant-mini > svg:not(.energy-theme) { fill: none; stroke: currentColor;
          stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        .variant-mini .energy-theme text { display: none; }
        .variant-mini .energy-theme .theme-node, .variant-mini .energy-theme .theme-core,
        .variant-mini .energy-theme .gauge-bezel { fill: var(--cms-surface, transparent);
          stroke: currentColor; stroke-opacity: .9; stroke-width: 7; }
        .variant-mini .energy-theme .theme-track, .variant-mini .energy-theme .theme-busbar,
        .variant-mini .energy-theme .hub-outer-orbit, .variant-mini .energy-theme .hub-inner-orbit,
        .variant-mini .energy-theme .hub-orbit, .variant-mini .energy-theme .theme-gauge-track {
          stroke: currentColor; stroke-opacity: .75; stroke-width: 7; }
        .variant-mini .energy-theme .gauge-segment { stroke-width: 10; }
        @container (max-width: 430px) {
          .live-variant { display: grid; grid-template-columns: repeat(3,54px); }
        }
        @container (max-width: 210px) {
          .live-variant { grid-template-columns: repeat(2,54px); }
        }
        .variant-status { font-size: .85em; overflow-wrap: anywhere; }
        .theme-metrics { display: none; }
        .pv-parts { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,128px),1fr));
          gap: 8px; }
        .pv-part { ${detailCardCss} padding: 8px; min-width: 0; overflow-wrap: anywhere; }
        .pv-part strong { display: block; font-variant-numeric: tabular-nums; }
        [data-pv-parts], [data-consumers] { position: relative; z-index: 2; }
        [data-pv-parts]:not(:empty), [data-consumers]:not(:empty) { padding: 12px 0; }
        [data-pv-parts] .pv-part, [data-consumers] .pv-part {
          display: flex; flex-direction: column; align-items: center; gap: 4px;
          padding: 0 4px; background: none; border: 0; text-align: center; }
        [data-pv-parts] .pv-part { --cms-drill-color: #f59e0b; }
        [data-consumers] .pv-part { --cms-drill-color: #009add; }
        .drill-value { display: grid; place-items: center; width: 96px; height: 96px;
          border: 2px solid var(--cms-drill-color); border-radius: 50%;
          background: var(--cms-surface, transparent); color: var(--cms-drill-color); }
        .drill-value[data-unknown] { border-style: dashed; border-color: currentColor;
          color: inherit; opacity: .7; }
        .tile[data-layout-variant="classic"] .drill-value { border-radius: 12px;
          background: color-mix(in srgb, var(--cms-drill-color) 8%, var(--cms-surface, transparent)); }
        .tile[data-layout-variant="luminous_core"] .drill-value:not([data-unknown]) {
          border-width: 3px; box-shadow: 0 0 14px color-mix(in srgb, var(--cms-drill-color) 45%, transparent),
            inset 0 0 14px color-mix(in srgb, var(--cms-drill-color) 18%, transparent); }
        .tile[data-layout-variant="cockpit_gauges"] .drill-value { position: relative; border-width: 2px;
          border-color: color-mix(in srgb, currentColor 35%, transparent); color: inherit; }
        .tile[data-layout-variant="cockpit_gauges"] .drill-value::before { content: ''; position: absolute;
          inset: -5px; border-radius: 50%; padding: 4px; pointer-events: none;
          background: conic-gradient(from 210deg, #009fc6 0deg 80deg, #aa55e8 80deg 160deg,
            #eb9700 160deg 240deg, transparent 240deg);
          -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
          -webkit-mask-composite: xor; mask-composite: exclude; }
        .tile[data-layout-variant="cockpit_gauges"] .drill-value[data-unknown]::before { display: none; }
        .tile[data-layout-variant="classic_hub"] .drill-value { border-width: 3px;
          border-color: var(--cms-accent, currentColor); color: inherit;
          outline: 2px dotted color-mix(in srgb, var(--cms-accent, currentColor) 65%, transparent); outline-offset: 4px; }
        .tile[data-layout-variant="busbar_inverter"] .drill-value { border-radius: 4px;
          border-width: 1px; border-top-width: 5px; }
        .tile[data-layout-variant] .drill-value[data-unknown] { border-color: currentColor;
          color: inherit; outline-color: currentColor; box-shadow: none; }
        .drill-value strong { font-size: 1.1em; }
        .pv-part > span { font-size: .875em; font-weight: 600; }
        .pv-part > small { opacity: .75; }
        .drill-links { position: absolute; inset: 0; width: 100%; height: 100%;
          overflow: hidden; pointer-events: none; z-index: 1; }
        .drill-links path { fill: none; stroke-width: 1.5; stroke-linecap: round; opacity: .7; }
        .drill-links [data-kind="pv"] { stroke: #f59e0b; }
        .drill-links [data-kind="home"] { stroke: #3b82f6; }
        .tile[data-layout-variant="classic_hub"] .drill-links path { stroke: var(--cms-accent, currentColor);
          stroke-dasharray: 4 5; }
        .tile[data-layout-variant="luminous_core"] .drill-links path { stroke-width: 3; }
        .tile[data-layout-variant="busbar_inverter"] .drill-links path { stroke-linecap: square; }
        @media (prefers-reduced-motion: no-preference) {
          .theme-flow { animation: theme-flow 1.2s linear infinite; }
          .theme-flow[data-incoming] { animation-direction: reverse; }
          @keyframes theme-flow { to { stroke-dashoffset: -28; } }
        }
        header { flex-wrap: wrap; }
        .badge { padding: 3px 10px; border-radius: 20px; font-size: .9em; font-weight: 600;
          color: #10b981; background: rgba(16,185,129,.16); border: 1px solid rgba(16,185,129,.35); }
        .flow { ${detailCardCss} display: grid; grid-template-columns: repeat(3,minmax(0,1fr));
          grid-template-rows: auto minmax(40px, 1fr) auto auto auto; position: relative; flex: 2 0 auto;
          align-items: center; justify-items: center; padding: 10px 10px 22px; column-gap: 8px;
          font-size: max(1rem, .84em, min(8cqi, calc(1rem / var(--cms-freeform-scale, 1)))); line-height: 1.2; }
        .node { min-width: 0; width: 100%;
          max-width: max(180px, min(25cqi, calc(180px / var(--cms-freeform-scale, 1))));
          padding: 10px 4px; border: 1.5px solid var(--station-color);
          border-radius: 12px; text-align: center; position: relative; z-index: 2;
          background: rgba(128,128,128,.08); overflow-wrap: anywhere; }
        .pv { grid-column: 2; grid-row: 1; --station-color: #f59e0b; }
        .bat { grid-column: 1; grid-row: 3 / span 3; --station-color: #10b981; }
        .home { grid-column: 2; grid-row: 3 / span 3; --station-color: #3b82f6; }
        .grid { grid-column: 3; grid-row: 3 / span 3; --station-color: #8b5cf6; }
        .node strong { display: block; font-size: 1.4em; margin: 3px 0; color: var(--station-color); }
        .node small { display: block; font-size: .9em; opacity: .78; }
        .node .label { display: block; font-size: .9em; opacity: .8; }
        .node:not(.pv) { align-self: stretch; display: grid; grid-template-rows: subgrid; padding-bottom: 20px; }
        .node:not(.pv) .label { grid-row: 1; display: flex; align-items: center; justify-content: center; }
        .node:not(.pv) strong { grid-row: 2; }
        .node:not(.pv) small { grid-row: 3; min-height: 2.6em; }
        .paths { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
        .wire { fill: none; stroke: rgba(128,128,128,.22); stroke-width: 3; stroke-linecap: round; }
        .energy { fill: none; stroke: #f59e0b; stroke-width: 3.5; stroke-linecap: round; stroke-dasharray: 8 10;
          animation: energy-flow 1.1s linear infinite; }
        .energy[data-source="bat"] { stroke: #10b981; }
        .energy[data-source="grid"] { stroke: #ef4444; }
        .energy[data-reverse] { animation-direction: reverse; }
        @keyframes energy-flow { to { stroke-dashoffset: -18; } }
        @media (prefers-reduced-motion: reduce) { .energy { animation: none; } }
        :host([data-animation-disabled]) .energy,
        :host([data-animation-disabled]) .theme-flow { animation: none; }
        progress { appearance: none; -webkit-appearance: none; display: block; height: 5px;
          position: absolute; bottom: 8px; left: 12px; width: calc(100% - 24px); margin: 0;
          border: 0; border-radius: 3px; overflow: hidden; background: rgba(128,128,128,.22); }
        progress::-webkit-progress-bar { background: rgba(128,128,128,.22); border-radius: 3px; }
        progress::-webkit-progress-value { background: #10b981; border-radius: 3px; }
        progress::-moz-progress-bar { background: #10b981; border-radius: 3px; }
        .sections { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,200px),1fr)); gap: 12px;
          flex: 1 0 auto; font-size: max(1em, min(4.5cqi, calc(1rem / var(--cms-freeform-scale, 1)))); }
        .sections:empty { display: none; }
        .yield { ${detailCardCss} min-width: 0; border-radius: 12px; padding: 12px;
          display: grid; grid-row: span 2; grid-template-rows: subgrid; row-gap: 0; }
        .yield h4 { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0;
          align-content: start;
          margin: 0 0 5px; padding-bottom: 5px; border-bottom: 1px solid rgba(128,128,128,.2);
          overflow-wrap: anywhere; }
        .yield dl { margin: 0; display: grid; gap: 1px; align-content: space-evenly; }
        .yield .row { display: flex; justify-content: space-between; gap: 8px; font-size: 1em;
          border-bottom: 1px solid rgba(128,128,128,.1); padding: 0; overflow-wrap: anywhere; }
        .yield .row:last-child { border: 0; }
        dt { opacity: .75; }
        dd { margin: 0; font-weight: 700; text-align: right; }
        .totals { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,140px),1fr)); gap: 10px;
          padding: 10px; border-radius: 12px; border: 1px solid rgba(245,158,11,.3); background: rgba(245,158,11,.1); text-align: center;
          font-size: max(1rem, .75em, min(4.5cqi, calc(1rem / var(--cms-freeform-scale, 1)))); }
        .total { padding: 8px 4px; border-radius: 8px; background: rgba(128,128,128,.08); overflow-wrap: anywhere; }
        .total span { display: block; opacity: .8; font-size: .9em; text-transform: uppercase; }
        .total strong { display: block; font-size: 1.25em; margin-top: 2px; color: #f59e0b; }
        .total:last-child { border: 1px solid rgba(245,158,11,.4); background: rgba(245,158,11,.12); }
        @container (min-width: 601px) {
          .sections { grid-auto-rows: minmax(max(70px, 2.4em), max-content) minmax(128px, 1fr); }
          .yield { min-height: 0; }
          .yield h4 { margin-bottom: 0; padding-bottom: 0; line-height: 1.1; }
          .yield dl { min-height: 0; overflow: auto; }
          .total { padding-block: 2px; line-height: 1.1; }
        }
        @container (max-width: 600px) {
          .energy-theme text { display: none; }
          .energy-theme [data-drill-badge] text { display: block; }
          .theme-metrics { display: grid; width: 100%; gap: 8px;
            grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .theme-metric { min-width: 0; padding: 8px; border-radius: 12px;
            border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
            background: color-mix(in srgb, currentColor 6%, transparent); }
          .theme-metric span, .theme-metric strong { display: block; overflow-wrap: anywhere; }
          .theme-metric span { font-size: .85em; opacity: .8; }
          .theme-metric strong { font-size: 1em; font-variant-numeric: tabular-nums; }
          .flow { padding: 12px 4px 28px; grid-template-rows: auto minmax(60px, 1fr) auto auto auto; }
          .node { padding: 8px 3px; }
          .pv { width: min(180px, 250%); }
          .node strong { font-size: 1.25em; }
          .node .label, .node small { font-size: .9em; }
          .node:not(.pv) { padding-bottom: 18px; }
          progress { position: absolute; bottom: 8px; left: 3px; width: calc(100% - 6px); margin: 0; }
          .tile header { flex-wrap: wrap; }
        }
        button, input, select { font: inherit; color: inherit; border: 1px solid var(--cms-border,#43564a);
          background: var(--cms-surface-raised,#2a3b32); border-radius: .5rem; padding: .4rem .6rem; }
        button { cursor: pointer; min-height: 48px; }
        button:focus-visible, input:focus-visible, select:focus-visible {
          outline: 2px solid var(--cms-accent,#8fd0a8); outline-offset: 2px; }
        :host([view-only]) [data-open-config] { display: none; }
        dialog { width: min(94vw,48rem); max-height: 94vh; overflow: auto; padding: 1.25rem;
          color: var(--cms-text,#edf4ef); background: var(--cms-surface,#202e27);
          border: 1px solid var(--cms-border,#43564a); border-radius: 1rem; }
        dialog::backdrop { background: var(--cms-backdrop,rgb(0 0 0 / .6)); }
        form { display: grid; gap: .75rem; }
        ${dialogGroupStyles}
        label { display: grid; gap: .25rem; min-width: 0; }
        input, select { width: 100%; min-width: 0; }
        input[type="checkbox"] { width: auto; }
        .check { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
        .check > .hint { flex-basis: 100%; }
        .device-row { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: .5rem; }
        .source { display: grid; gap: .4rem; padding: .5rem 0; border-top: 1px solid var(--cms-border,#43564a); }
        .hint { margin: 0; font-size: .86rem; color: var(--cms-muted,#a5c9b2); overflow-wrap: anywhere; }
        .source-info p { white-space: pre-wrap; overflow-wrap: anywhere; }
        .source-info h3 { margin: 0 0 .75rem; }
        [data-source-button] { position: absolute; top: 8px; right: 8px; z-index: 1; }
        :host(:not([view-only])) [data-source-button] { right: 64px; }
        :host([view-only]) .tile header { padding-right: 56px; min-height: 48px; }
        :host(:not([view-only])) .tile header { padding-right: 112px; }
        :host([view-only]) .tile:has(header > [data-title][hidden]):not(:has(header .badge:not([hidden]))) { padding-top: 64px; }
        ${widgetIconButtonCss}
        .actions { display: flex; flex-wrap: wrap; gap: .5rem; justify-content: flex-end; }
        [data-drillable="true"] { cursor: pointer; }
        [data-drillable="true"]:focus-visible { outline: 2px solid var(--cms-accent,#8fd0a8); outline-offset: 3px; }
        .node[data-drillable="true"]::after {
          content: '+'; position: absolute; top: -8px; right: 0;
          display: grid; place-items: center; width: 20px; height: 20px;
          border: 1px solid currentColor; border-radius: 50%;
          background: var(--cms-surface, #202e27); line-height: 1; font-weight: 700; }
        .node[data-drillable="true"][aria-expanded="true"]::after { content: '−'; }
        [data-history-chart] { display: block; width: 100%; min-height: 220px; border-radius: 12px;
          background: color-mix(in srgb, currentColor 4%, transparent); }
        [data-history-chart] polyline { fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
        .error { min-height: 1em; color: var(--cms-danger,#ffb4a8); overflow-wrap: anywhere; }
      </style>
      <article class="tile">
        <button type="button" data-open-config aria-label="Solar und Energiefluss konfigurieren">⚙</button>
        <header><h3 data-title></h3><span class="badge" data-system hidden></span></header>
        <div class="live-variant" data-live-variant-label role="group" aria-label="Darstellung wechseln" hidden>
          ${solarEnergyVariants.map(variant => `<button type="button" data-live-variant="${variant}"
            aria-label="${variantLabels[variant]}" title="${variantLabels[variant]}" aria-pressed="false"><span class="variant-mini">${variantMini(variant)}</span></button>`).join('')}
        </div>
        <p class="variant-status" data-variant-status role="status" hidden></p>
        <div class="pv-parts" data-pv-parts></div>
        <div class="flow" data-flow>
          <svg class="paths" preserveAspectRatio="none" aria-hidden="true">
            ${EDGES.map(([a, b]) => `<g data-edge="${a}-${b}"><path class="wire"/>
              <path class="energy" hidden/></g>`).join('')}
          </svg>
          ${[['pv', '☀️ PV Erzeugung'], ['bat', '🔋 Speicher'], ['home', '🏠 Haus\u00adverbrauch'], ['grid', '⚡ Stromnetz']]
    .map(([key, label]) => `<div class="node ${key}" data-station="${key}"><span class="label">${label}</span>
              <strong data-power="${key}">–</strong><small data-note="${key}"></small>
              ${key === 'bat' ? '<progress max="100" aria-label="Speicher-Ladestand" hidden></progress>' : ''}</div>`).join('')}
        </div>
        <cms-solarflow data-solarflow view-only embedded hidden></cms-solarflow>
        <div class="theme-stage" data-theme-stage hidden></div>
        <div class="pv-parts" data-consumers></div>
        <p data-balance role="status" hidden></p>
        <p data-derived-home hidden>Hausverbrauch aus Energiebilanz berechnet</p>
        <p data-autarky hidden></p>
        <p data-pv-utilization hidden></p>
        <svg class="drill-links" data-drill-links preserveAspectRatio="xMidYMid meet" aria-hidden="true"></svg>
        <button type="button" data-history-button hidden>Historie und Bilanz</button>
        <span data-source-button></span>
        <div class="sections" data-sections></div><div class="totals" data-totals hidden></div>
      </article>
      <dialog class="source-info" data-source-dialog aria-labelledby="energy-source-title">
        <h3 id="energy-source-title">Messwerte und Quellen</h3><p data-source-details></p>
      </dialog>
      <dialog data-history-dialog aria-labelledby="energy-history-title">
        <h3 id="energy-history-title">Energie-Bilanz und Verlauf</h3>
        <div class="actions"><select data-history-range aria-label="Historie-Zeitraum">
          <option value="24h">24 Stunden</option><option value="7d">7 Tage</option>
          <option value="30d">30 Tage</option><option value="365d">365 Tage</option>
        </select></div>
        <div data-history-kpis class="pv-parts"></div>
        <p data-history-status role="status"></p>
        <svg data-history-chart viewBox="0 0 600 220" preserveAspectRatio="xMidYMid meet"
          role="img" aria-label="Historische Leistungs- oder Ertragsverläufe"></svg>
        <div class="actions"><button type="button" data-history-close>Schließen</button></div>
      </dialog>
      <dialog data-dialog aria-labelledby="solar-energy-title">
        <form data-form novalidate>
          <h3 id="solar-energy-title">Solar und Energiefluss konfigurieren</h3>
          <details class="config-group" open><summary>Allgemein</summary><div class="config-group-fields">
            <label>Titel<input name="title" maxlength="64" autocomplete="off"></label>${titleVisibilityField}
            <label>Darstellungsvariante<select name="layoutVariant">
              <option value="classic">FlowCards</option>
              <option value="solarflow">FlowCircle</option>
              <option value="luminous_core">Luminous Core</option>
              <option value="cockpit_gauges">Cockpit Tachos</option>
              <option value="classic_hub">Classic Hub</option>
              <option value="busbar_inverter">Busbar</option>
            </select></label>
            <label class="check"><input type="checkbox" name="liveVariantSwitch">Darstellung im Live-Modus wechseln erlauben</label>
            <label>Einheit der Leistungs-Readings<select name="powerUnit"><option>W</option><option>kW</option><option value="auto">Automatisch (W / kW)</option></select></label>
            <p class="hint">Automatisch: Einheit am Reading erkennen; ohne Einheit wird Watt angenommen.</p>
            <label>Einheit der Ertrags-Readings<select name="energyUnit"><option>kWh</option><option>Wh</option><option>MWh</option></select></label>
            <label>Schwellwert in Watt<input name="threshold" type="number" min="0" max="1000" step="1"></label>
            <label class="check"><input type="checkbox" name="showAutarky">Autarkie anzeigen</label>
            <label class="check"><input type="checkbox" name="animationEnabled">Energiefluss-Animation aktivieren</label>
            <label class="check"><input type="checkbox" name="pvExpanded">PV-Einzelanlagen beim Öffnen anzeigen</label>
            <label class="check"><input type="checkbox" name="consumersExpanded">Einzelverbraucher beim Öffnen anzeigen</label>
          </div></details>
          <div class="config-group-fields" data-sources>
            <p class="hint">Jede Zuordnung darf ein anderes Device verwenden (höchstens 20).
              Fehlende Werte bleiben unbekannt. Das Widget sendet keine FHEM-Befehle.</p>
            <button type="button" data-shared-device>Gemeinsames Device für alle Felder wählen …</button>
            <button type="button" data-detect>Freie Felder automatisch zuordnen</button>
            <p class="hint" data-detection role="status"></p>
            <details class="config-group" open><summary>1. Erzeugung</summary><div class="config-group-fields">
              <p class="hint">Jede Anlage liefert ihre aktuelle Leistung. Das Widget addiert alle Anlagen zur Gesamterzeugung. Ein Gesamt-Reading darf nicht zusätzlich zu seinen Einzelanlagen eingetragen werden.</p>
              <details class="config-group" open><summary>Erste PV-Anlage</summary><div class="config-group-fields">
                <label>Name der Anlage (optional)<input name="pvLabel" maxlength="64" autocomplete="off"><span class="hint">Zum Beispiel Dach Süd. Ohne Namen wird „PV-Hauptquelle“ angezeigt.</span></label>
                <div data-main-pv></div>
                <label>Maximale Anlagenleistung in kWp (optional)<input name="pvPeakW" type="number" min="0.001" max="999.999" step="0.001"></label>
              </div></details>
              <div data-pv-source-fields></div><button type="button" data-add-pv-source>PV-Erzeuger hinzufügen</button>
            </div></details>
            <details class="config-group" open><summary>2. Speicher und Akku</summary><div class="config-group-fields">
              <p class="hint">Leistung und Ladestand des Speichers zuordnen. Ohne Speicher bleiben diese Felder leer.</p>
              <label>Speicher: Messmodus<select name="batteryMode"><option value="signed">Ein Reading mit Vorzeichen</option>
                <option value="split">Getrennte Readings für Laden und Entladen</option></select></label>
              <label>Speicher bei einem Reading: positiver Wert bedeutet
                <select name="batterySign"><option value="charge-positive">Laden</option><option value="discharge-positive">Entladen</option></select>
              </label>
              <div data-main-battery></div>
              <label>Speicher: maximale Leistung in W (optional)<input name="batteryMaxW" type="number" min="1" max="999999" step="1"></label>
            </div></details>
            <details class="config-group" open><summary>3. Hausverbrauch und Einzelverbraucher</summary><div class="config-group-fields">
              <p class="hint">Gesamtverbrauch und einzelne Geräte erfassen. Separat gezählte Verbraucher werden nicht in die Hausbilanz eingerechnet.</p>
              <label>Hausverbrauch<select name="homeMode"><option value="reading">Gemessenes Reading</option>
                <option value="balance">Aus Energiebilanz berechnen</option></select></label>
              <p class="hint">Bei Bilanzberechnung sind gültige PV-, Netz- und Speicherwerte erforderlich; fehlende Werte bleiben unbekannt.</p>
              <div data-main-home></div>
              <div data-consumer-fields></div><button type="button" data-add-consumer>Verbraucher hinzufügen</button>
            </div></details>
            <details class="config-group"><summary>4. Stromnetz und Erträge</summary><div class="config-group-fields">
            <label>Netz: Messmodus<select name="gridMode"><option value="signed">Ein Reading mit Vorzeichen</option>
              <option value="split">Getrennte Readings für Bezug und Einspeisung</option></select></label>
            <label>Netz bei einem Reading: positiver Wert bedeutet
              <select name="gridSign"><option value="export-positive">Einspeisung</option><option value="import-positive">Bezug</option></select>
            </label>
            <p class="hint">Bei getrennten Readings sind beide Werte erforderlich und dürfen nicht negativ sein.
              Sind beide Richtungen gleichzeitig größer als null, bleibt die Leistung unbekannt.</p>
            <div data-main-other></div>
            </div></details>
          </div>
          <details class="config-group"><summary>Ertragskarten je Anlagenteil</summary><div class="config-group-fields">
            <div data-section-fields></div><button type="button" data-add-section>Ertragskarte hinzufügen</button>
          </div></details>
          <details class="config-group"><summary>Historie und Bilanz</summary><div class="config-group-fields">
            <label class="check"><input type="checkbox" name="historyEnabled">Historie-Ansicht aktivieren</label>
            <p class="hint">Optional: Tages- oder Monats-KPIs als echte Readingquellen konfigurieren.</p>
            <div data-history-kpi-fields></div>
            <label>Standard-Zeitraum<select name="historyRange"><option value="24h">24 Stunden</option>
              <option value="7d">7 Tage</option><option value="30d">30 Tage</option>
              <option value="365d">365 Tage</option></select></label>
            <label>Aggregation<select name="historyGranularity"><option value="auto">Automatisch</option>
              <option value="raw">Rohdaten</option><option value="15m">15 Minuten</option>
              <option value="1h">Stunde</option><option value="1d">Tag</option></select></label>
            <div data-history-series-fields></div>
            <button type="button" data-add-history-series>Historie-Serie hinzufügen</button>
          </div></details>
          <p class="error" data-error role="alert"></p>
          <div class="actions"><button type="button" data-delete>Widget löschen</button>
            <button type="button" data-cancel>Abbrechen</button><button type="submit" data-save>Speichern</button></div>
        </form>
        <details class="source-info" data-config-source-info>
          <summary>Messwerte und Quellen</summary><p class="hint">Momentaufnahme der ausgewählten Quellen.</p>
          <p data-config-source-details></p>
        </details>
      </dialog>`;
    for (const [name, description] of Object.entries(formHelp)) {
      const label = this.$(`[data-form] [name="${name}"]`)?.closest('label');
      if (label) describeField(label, description);
    }
    for (const element of this.shadowRoot.querySelectorAll('.flow, .node')) this.flowObserver.observe(element);
    for (const button of this.shadowRoot.querySelectorAll('[data-live-variant]')) {
      const variant = button.dataset.liveVariant;
      button.addEventListener('click', () => {
        if (!solarEnergyVariants.includes(variant)) return;
        this.liveVariant = variant;
        try {
          this.ownerDocument.defaultView.localStorage.setItem(this.variantStorageKey(), variant);
          this.variantError = '';
        } catch (error) {
          this.variantError = `Darstellung konnte nicht im Browser gespeichert werden: ${error.message}`;
        }
        this.render();
      });
    }
    const info = createWidgetIconButton('info', 'Messwerte und Quellen anzeigen');
    info.addEventListener('click', event => { event.stopPropagation(); showCmsModal(this.$('[data-source-dialog]')); });
    this.$('[data-source-button]').append(info);
    for (const event of ['input', 'change']) this.$('[data-form]').addEventListener(event, () => this.renderConfigSources());
    this.$('[data-open-config]').addEventListener('click', () => this.openConfig());
    this.$('[data-cancel]').addEventListener('click', () => this.closeConfig(false));
    this.$('[data-dialog]').addEventListener('cancel', event => { event.preventDefault(); this.closeConfig(false); });
    this.$('[data-form]').addEventListener('submit', event => { event.preventDefault(); this.saveConfig(); });
    this.$('[data-add-section]').addEventListener('click', () => this.addSection());
    this.$('[data-add-pv-source]').addEventListener('click', () => this.addPvSource());
    this.$('[data-add-consumer]').addEventListener('click', () => this.addConsumer());
    this.$('[data-add-history-series]').addEventListener('click', () => this.addHistorySeries());
    this.$('[data-history-button]').addEventListener('click', () => this.openHistory());
    this.$('[data-history-close]').addEventListener('click', () => this.$('[data-history-dialog]').close());
    this.$('[data-history-dialog]').addEventListener('close', () => {
      if (!this.$('[data-history-dialog]').open) this.historyRevision++;
    });
    this.$('[data-history-range]').addEventListener('change', () => void this.loadHistory());
    this.$('.tile').addEventListener('scroll', () => this.scheduleDrillLinks());
    const drilldown = event => {
      if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
      const target = event.composedPath().find(element => element?.dataset?.drillable === 'true');
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      if (target.dataset.drillKey === 'pv') this.pvExpanded = !this.pvExpanded;
      else this.consumersExpanded = !this.consumersExpanded;
      this.render();
    };
    for (const root of [this.shadowRoot, this.$('[data-solarflow]').shadowRoot]) {
      root.addEventListener('click', drilldown);
      root.addEventListener('keydown', drilldown);
    }
    this.$('[data-shared-device]').addEventListener('click', () => this.pickSource(null));
    this.manualFields = createManualFieldTracker(this.$('[data-form]'));
    this.$('[data-detect]').addEventListener('click', () => this.suggestSources());
    this.$('[data-delete]').addEventListener('click', async () => {
      if (!window.confirm('Dieses Widget entfernen?')) return;
      try { await this.services.deleteWidget(this.config.id); this.closeConfig(true); }
      catch (error) { this.error(`Entfernen fehlgeschlagen: ${error.message}`); }
    });
    this.render();
  }

  $(selector) { return this.shadowRoot.querySelector(selector); }
  set config(value) {
    const changed = this.widgetConfig?.id !== value?.id || JSON.stringify(this.widgetConfig?.pvExpanded) !== JSON.stringify(value?.pvExpanded)
      || JSON.stringify(this.widgetConfig?.consumersExpanded) !== JSON.stringify(value?.consumersExpanded);
    this.widgetConfig = value;
    if (changed) {
      this.pvExpanded = value?.pvExpanded !== false;
      this.consumersExpanded = value?.consumersExpanded !== false;
    }
    this.render();
  }
  get config() { return this.widgetConfig; }
  set data(value) { this.snapshot = value; this.render(); }
  set stale(value) { this.$('.tile')?.toggleAttribute('data-stale', value !== null); }
  disconnectedCallback() {
    this.dialogRevision++;
    this.historyRevision++;
    this.flowObserver?.disconnect();
    this.flowObserver = null;
    if (this.drillFrame) cancelAnimationFrame(this.drillFrame);
    this.drillFrame = null;
  }
  error(message) { this.$('[data-error]').textContent = message; }

  variantStorageKey() {
    return `fhem-cms:solar-variant:${this.ownerDocument.location.pathname}:${this.config.id}`;
  }

  layoutFlows() {
    const svg = this.$('.paths');
    if (!svg || !this.isConnected) return;
    this.scheduleDrillLinks();
    const frame = svg.getBoundingClientRect();
    if (!frame.width || !frame.height) return;
    const stations = Object.fromEntries(['pv', 'bat', 'home', 'grid'].map(key => {
      const box = this.$(`[data-station="${key}"]`).getBoundingClientRect();
      return [key, { x: (box.left + box.right) / 2 - frame.left,
        y: (box.top + box.bottom) / 2 - frame.top, left: box.left - frame.left,
        right: box.right - frame.left, top: box.top - frame.top, bottom: box.bottom - frame.top }];
    }));
    svg.setAttribute('viewBox', `0 0 ${frame.width} ${frame.height}`);
    for (const [a, b] of EDGES) {
      const start = stations[a], end = stations[b];
      let path;
      if (a === 'pv') {
        const from = start.bottom + 2, to = end.top - 2, middle = (from + to) / 2;
        path = `M${start.x} ${from}C${start.x} ${middle} ${end.x} ${middle} ${end.x} ${to}`;
      } else if (a === 'grid' && b === 'bat') {
        const bottom = Math.max(start.bottom, end.bottom) + 14;
        path = `M${start.x} ${start.bottom + 2}V${bottom}H${end.x}V${end.bottom + 2}`;
      } else {
        path = `M${start.right + 2} ${start.y}L${end.left - 2} ${end.y}`;
      }
      for (const line of this.$(`[data-edge="${a}-${b}"]`).children) {
        if (line.getAttribute('d') !== path) line.setAttribute('d', path);
      }
    }
  }

  scheduleDrillLinks() {
    if (this.drillFrame || !this.isConnected) return;
    this.drillFrame = requestAnimationFrame(() => {
      this.drillFrame = null;
      this.layoutDrillLinks();
    });
  }

  layoutDrillLinks() {
    const tile = this.$('.tile');
    const svg = this.$('[data-drill-links]');
    const frame = svg.getBoundingClientRect();
    if (!frame.width || !frame.height) return;
    svg.setAttribute('viewBox', `0 0 ${frame.width} ${frame.height}`);
    const variant = this.$('[data-solarflow]').hidden
      ? this.$('[data-theme-stage]').hidden ? 'classic' : 'theme' : 'solarflow';
    const paths = [];
    for (const [key, selector] of [['pv', '[data-pv-parts]'], ['home', '[data-consumers]']]) {
      let station = variant === 'classic' ? this.$(`[data-flow] [data-station="${key}"]`)
        : variant === 'theme' ? this.$(`[data-theme-stage] [data-theme-station="${key}"]`)
          : this.$('[data-solarflow]').shadowRoot.querySelector(`[data-station="${key}"]`);
      if (variant === 'theme' && key === 'home') {
        const metric = this.$('[data-theme-stage] [data-theme-metric="home"]');
        if (metric?.getClientRects().length) station = metric;
      }
      if (!station) continue;
      const parent = station.getBoundingClientRect();
      const px = (parent.left + parent.right) / 2 - frame.left;
      const py = (key === 'pv' ? parent.top : parent.bottom) - frame.top;
      const cards = [...this.$(selector).children];
      const nearest = key === 'pv' ? Math.max(...cards.map(card => card.getBoundingClientRect().bottom))
        : Math.min(...cards.map(card => card.getBoundingClientRect().top));
      for (const card of cards) {
        const bounds = card.getBoundingClientRect();
        const x = (bounds.left + bounds.right) / 2 - frame.left;
        const y = (key === 'pv' ? bounds.bottom : bounds.top) - frame.top;
        const mid = (y + py) / 2;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.dataset.kind = key;
        const multiRow = Math.abs((key === 'pv' ? bounds.bottom : bounds.top) - nearest) > 1;
        let line;
        if (multiRow) {
          const lane = x < frame.width / 2 ? 4 : frame.width - 4;
          const offset = key === 'pv' ? 4 : -4;
          const exit = nearest - frame.top + offset;
          line = `M${x} ${y} V${y + offset} H${lane} V${exit} Q${lane} ${py} ${px} ${py}`;
        } else if (tile.dataset.layoutVariant === 'busbar_inverter') {
          line = `M${x} ${y} V${mid} H${px} V${py}`;
        } else line = `M${x} ${y} C${x} ${mid} ${px} ${mid} ${px} ${py}`;
        path.setAttribute('d', line);
        paths.push(path);
      }
    }
    svg.replaceChildren(...paths);
  }

  render() {
    if (!this.config || !this.$('[data-flow]')) return;
    const config = this.config;
    this.toggleAttribute('data-animation-disabled', config.animationEnabled === false);
    const model = solarEnergyModel(config, this.snapshot);
    if (this.pvExpanded === null) this.pvExpanded = config.pvExpanded !== false;
    if (this.consumersExpanded === null) this.consumersExpanded = config.consumersExpanded !== false;
    const parts = node('div');
    if (config.readings?.pv && this.pvExpanded) {
      for (const [index, part] of [{label: config.pvLabel || 'PV-Hauptquelle', value: model.primaryPv, utilization: model.primaryUtilization},
        ...model.pvParts.map((part, index) => ({...part, utilization: model.pvUtilizations[index]}))].entries()) {
        const card = node('div', undefined, 'pv-part');
        const value = formatSolarPower(part.value);
        const indicator = node('div', undefined, 'drill-value');
        indicator.toggleAttribute('data-unknown', part.value === null);
        indicator.append(node('strong', `${value.value}${value.unit ? ` ${value.unit}` : ''}`));
        card.append(indicator, node('span', part.label));
        if (part.utilization !== null) card.append(node('small', `Auslastung: ${part.utilization} %`));
        parts.append(card);
      }
    }
    updateWidgetDom(this.$('[data-pv-parts]'), parts);
    const consumerCards = node('div');
    if (model.consumers.length && this.consumersExpanded) {
      const entries = [{label: 'Restlicher Verbrauch', value: model.remainingHome},
        ...model.consumers.map(entry => ({...entry,
          detail: `${entry.includedInMain ? 'im Hausverbrauch' : 'separater Zähler'}${entry.fixedPower ? ' · feste Leistung' : ''}`}))];
      for (const [index, entry] of entries.entries()) {
        const card = node('div', undefined, 'pv-part');
        const value = formatSolarPower(entry.value);
        const indicator = node('div', undefined, 'drill-value');
        indicator.toggleAttribute('data-unknown', entry.value === null);
        indicator.append(node('strong', `${value.value}${value.unit ? ` ${value.unit}` : ''}`));
        card.append(indicator, node('span', entry.label));
        if (entry.detail) card.append(node('small', entry.detail));
        consumerCards.append(card);
      }
    }
    updateWidgetDom(this.$('[data-consumers]'), consumerCards);
    this.$('[data-history-button]').hidden = this.config.history?.enabled !== true;
    this.$('[data-derived-home]').hidden = !model.derivedHome;
    const autarky = this.$('[data-autarky]');
    autarky.hidden = config.showAutarky !== true;
    autarky.textContent = `Autarkie: ${model.autarky === null ? '–' : `${model.autarky} %`}`;
    const utilization = this.$('[data-pv-utilization]');
    utilization.hidden = !config.pvPeakW && !(config.pvSources || []).some(entry => entry.peakW);
    utilization.textContent = `PV-Auslastung gesamt: ${model.pvUtilization === null ? '–' : `${model.pvUtilization} %`}`;
    const liveSwitch = config.liveVariantSwitch === true && !this.inert;
    const storageKey = liveSwitch ? this.variantStorageKey() : null;
    if (storageKey !== this.liveVariantKey) {
      this.liveVariantKey = storageKey;
      this.liveVariant = null;
      this.variantError = '';
      if (storageKey) {
        try {
          const stored = this.ownerDocument.defaultView.localStorage.getItem(storageKey);
          if (stored && !solarEnergyVariants.includes(stored)) {
            this.variantError = 'Die gespeicherte Darstellung ist ungültig.';
          } else this.liveVariant = stored;
        } catch (error) {
          this.variantError = `Darstellung konnte nicht aus dem Browser geladen werden: ${error.message}`;
        }
      }
    }
    const variant = liveSwitch && this.liveVariant ? this.liveVariant : config.layoutVariant || 'classic';
    this.$('.tile').dataset.layoutVariant = variant;
    this.$('[data-live-variant-label]').hidden = !liveSwitch;
    for (const button of this.shadowRoot.querySelectorAll('[data-live-variant]')) {
      if (liveSwitch && !button.querySelector('svg')) {
        const thumbnail = createSolarEnergyTheme(button.dataset.liveVariant).element;
        thumbnail.setAttribute('aria-hidden', 'true');
        thumbnail.removeAttribute('role');
        thumbnail.removeAttribute('aria-label');
        button.querySelector('.variant-mini').append(thumbnail);
      }
      button.setAttribute('aria-pressed', String(button.dataset.liveVariant === variant));
    }
    const variantStatus = this.$('[data-variant-status]');
    variantStatus.hidden = !this.variantError;
    variantStatus.textContent = this.variantError || '';
    const solarflow = variant === 'solarflow';
    const theme = ['luminous_core', 'cockpit_gauges', 'classic_hub', 'busbar_inverter']
      .includes(variant) ? variant : null;
    const alternate = this.$('[data-solarflow]');
    this.$('[data-flow]').hidden = solarflow || Boolean(theme);
    alternate.hidden = !solarflow;
    const stage = this.$('[data-theme-stage]');
    stage.hidden = !theme;
    if (theme) {
      if (this.themeName !== theme) {
        this.themeRenderer = createSolarEnergyTheme(theme);
        this.themeName = theme;
        stage.replaceChildren(this.themeRenderer.element, this.themeRenderer.metrics);
      }
      this.themeRenderer.update(model, config);
    }
    if (solarflow) {
      const sourceKeys = ['pv', 'home', 'grid', 'battery', 'soc']
        .filter(key => solarEnergyAssigned(config, key) || key === 'home' && model.derivedHome);
      alternate.config = {
        type: 'fhem-solarflow',
        readings: Object.fromEntries(sourceKeys.map(key => [key, { device: 'energy', reading: key }])),
        unit: 'W', threshold: config.threshold,
        showTitle: false,
      };
      alternate.data = new Map([['energy', [{ readings: {
        pv: model.values.pv, home: model.values.home, grid: model.values.grid,
        battery: model.values.bat, soc: model.soc,
      } }]]]);
    }
    for (const [key, available, expanded] of [
      ['pv', Boolean(config.readings?.pv), this.pvExpanded],
      ['home', model.consumers.length > 0, this.consumersExpanded],
    ]) {
      const targets = (solarflow ? [alternate.shadowRoot.querySelector(`[data-station="${key}"]`)]
        : theme ? [stage.querySelector(`[data-theme-station="${key}"]`),
          stage.querySelector(`[data-theme-metric="${key}"]`)]
          : [this.$(`[data-flow] [data-station="${key}"]`)]).filter(Boolean);
      for (const target of targets) {
        target.dataset.drillable = String(available);
        target.dataset.drillKey = key;
        if (available) {
          target.setAttribute('role', 'button');
          target.setAttribute('tabindex', '0');
          target.setAttribute('aria-expanded', String(expanded));
          target.setAttribute('aria-label', `${key === 'pv' ? 'PV-Erzeuger' : 'Verbraucher'} ${expanded ? 'einklappen' : 'anzeigen'}`);
        } else {
          for (const attribute of ['role', 'tabindex', 'aria-expanded', 'aria-label']) target.removeAttribute(attribute);
        }
        if (target.namespaceURI === 'http://www.w3.org/2000/svg') {
          let badge = target.querySelector('[data-drill-badge]');
          if (!available) {
            badge?.remove();
          } else {
            if (!badge) {
              const reference = target.querySelector('[data-ring], .theme-node, .gauge-bezel');
              if (!reference) continue;
              const box = reference.getBBox();
              const ns = 'http://www.w3.org/2000/svg';
              badge = document.createElementNS(ns, 'g');
              badge.dataset.drillBadge = '';
              badge.setAttribute('transform', `translate(${box.x + box.width - 6} ${box.y + 7})`);
              badge.setAttribute('pointer-events', 'none');
              const circle = document.createElementNS(ns, 'circle');
              circle.setAttribute('r', '9');
              circle.setAttribute('fill', 'var(--cms-surface, #202e27)');
              circle.setAttribute('stroke', 'currentColor');
              const text = document.createElementNS(ns, 'text');
              text.setAttribute('text-anchor', 'middle');
              text.setAttribute('dominant-baseline', 'central');
              text.setAttribute('font-size', '16');
              text.setAttribute('font-weight', 'bold');
              text.setAttribute('fill', 'currentColor');
              badge.append(circle, text);
              target.append(badge);
            }
            badge.querySelector('text').textContent = expanded ? '−' : '+';
          }
        }
      }
    }
    this.$('[data-title]').textContent = config.title || 'Solar und Energiefluss';
    this.$('[data-title]').hidden = config.showTitle === false;
    const badge = this.$('[data-system]');
    badge.hidden = !config.readings?.status;
    badge.textContent = `System: ${formatDateDisplay(model.status) || '–'}`;
    const energyUnit = config.energyUnit || 'kWh';
    const energy = (source, digits) => compact(solarNumber(source, this.snapshot), digits);
    for (const [key, value] of Object.entries(model.values)) {
      const sourceKey = key === 'bat' ? 'battery' : key;
      const station = this.$(`[data-station="${key}"]`);
      const assigned = solarEnergyAssigned(config, sourceKey);
      station.hidden = ['grid', 'bat'].includes(key) && !assigned;
      const formatted = formatSolarPower(value);
      this.$(`[data-power="${key}"]`).textContent = `${formatted.value}${formatted.unit ? ` ${formatted.unit}` : ''}`;
      this.$(`[data-power="${key}"]`).hidden = !assigned && !(key === 'home' && model.derivedHome);
      station.dataset.state = value !== null && value < 0 ? 'negative' : 'neutral';
      const note = this.$(`[data-note="${key}"]`);
      if (key === 'pv') note.textContent = config.readings?.hour ? `Std: ${energy(config.readings.hour, 2)} ${energyUnit}` : '';
      if (key === 'home') note.textContent = model.derivedHome ? 'Aus Energiebilanz berechnet'
        : config.readings?.home ? 'Gesamtlast aktuell' : '';
      if (key === 'bat') {
        station.querySelector('.label').textContent = `🔋 Speicher${config.readings?.soc ? ` (${model.soc === null ? '–' : format(model.soc, 0)}%)` : ''}`;
        note.textContent = '− Entladen / + Laden';
        if (model.batteryUtilization !== null) note.textContent += ` · ${model.batteryUtilization} % Auslastung`;
      }
      const balance = this.$('[data-balance]');
      balance.hidden = solarflow || model.balance !== 'unknown';
      const balanceMessage = 'Energiebilanz unbekannt – PV, Haus, Netz und Speicher prüfen; keine Flussanimation';
      if (balance.textContent !== balanceMessage) balance.textContent = balanceMessage;
      if (key === 'grid') note.textContent = '+ Einspeisung / − Bezug';
    }
    this.$('[data-source-details]').textContent = [
      solarSourceDetails(config, this.snapshot, config.readings || {}),
      solarComponentSourceDetails(config, this.snapshot),
    ].filter(Boolean).join('\n') || 'Keine Quellen ausgewählt.';
    this.renderConfigSources();
    const progress = this.$('progress');
    progress.hidden = model.soc === null;
    if (model.soc === null) progress.removeAttribute('value');
    else progress.value = model.soc;
    for (const [a, b] of EDGES) {
      const group = this.$(`[data-edge="${a}-${b}"]`);
      group.hidden = this.$(`[data-station="${a}"]`).hidden || this.$(`[data-station="${b}"]`).hidden;
      // SVG g does not implement the HTML hidden property.
      group.style.display = group.hidden ? 'none' : '';
      const forward = model.flows[`${a}>${b}`] || 0;
      const reverse = model.flows[`${b}>${a}`] || 0;
      const line = group.querySelector('.energy');
      line.toggleAttribute('hidden', Math.max(forward, reverse) < Math.max(1, config.threshold ?? 10));
      group.querySelector('.wire').toggleAttribute('hidden', a === 'grid' && b === 'bat' && line.hasAttribute('hidden'));
      line.toggleAttribute('data-reverse', reverse > forward);
      line.dataset.source = reverse > forward ? b : a;
    }
    const sections = this.$('[data-sections]');
    const nextSections = node('div');
    nextSections.append(...(config.sections || []).map(section => {
      const card = node('section', undefined, 'yield');
      const emoji = { dach: '🏠', garage: '🚗', gartenhaus: '🏡' }[section.label.toLocaleLowerCase('de-DE')];
      const heading = node('h4');
      heading.append(node('span', `${emoji ? `${emoji} ` : ''}${section.label} (${energyUnit})`));
      card.append(heading);
      const list = node('dl');
      for (const [key, label] of [...solarYieldFields.slice(1), solarYieldFields[0]]) {
        if (!section.readings[key]) continue;
        const row = node('div', undefined, 'row');
        row.append(node('dt', key === 'total' ? 'Gesamt' : label),
          node('dd', energy(section.readings[key], ['year', 'total'].includes(key) ? 0 : ['hour', 'day'].includes(key) ? 2 : 1)));
        list.append(row);
      }
      card.append(list);
      return card;
    }));
    updateWidgetDom(sections, nextSections);
    const totals = this.$('[data-totals]');
    const nextTotals = node('div');
    nextTotals.append(...[['day', 'Heute Gesamt'], ['month', 'Monat Gesamt'], ['year', 'Jahr Gesamt'], ['total', 'Gesamt seit Start']]
      .filter(([key]) => config.readings?.[key]).map(([key, label]) => {
        const box = node('div', undefined, 'total');
        box.append(node('span', label), node('strong', `${energy(config.readings[key], key === 'day' ? 2 : key === 'month' ? 1 : 0)} ${energyUnit}`));
        return box;
      }));
    updateWidgetDom(totals, nextTotals);
    totals.hidden = !totals.children.length;
    this.scheduleDrillLinks();
  }

  sourceField(key, label, source, powerUnit) {
    const row = node('div', undefined, 'source');
    row.dataset.sourceKey = key;
    const deviceLabel = node('label', `${label}: Device`);
    const deviceRow = node('span', undefined, 'device-row');
    const input = node('input');
    input.readOnly = true;
    input.dataset.device = '';
    input.placeholder = 'Kein Device gewählt';
    const pick = node('button', 'Auswählen …');
    pick.type = 'button';
    const choose = () => this.pickSource(row);
    input.addEventListener('click', choose);
    pick.addEventListener('click', choose);
    deviceRow.append(input, pick);
    deviceLabel.append(deviceRow);
    describeField(deviceLabel, `FHEM-Device auswählen, das „${label}“ bereitstellt.`);
    const readingLabel = node('label', `${label}: Reading${key === 'pv' ? ' (Pflicht)' : ' (optional)'}`);
    const select = node('select');
    select.dataset.reading = '';
    readingLabel.append(select);
    describeField(readingLabel, `Reading für „${label}“ auswählen; „nicht verwenden“ entfernt die Zuordnung.`);
    row.append(deviceLabel, readingLabel);
    if (powerUnit !== undefined) {
      const unitLabel = node('label', `${label}: Einheit`);
      const unit = node('select');
      unit.dataset.powerUnit = '';
      unit.append(new Option('Gemeinsame Einheit', ''), new Option('W', 'W'), new Option('kW', 'kW'),
        new Option('Automatisch (W / kW)', 'auto'));
      unit.value = powerUnit;
      unitLabel.append(unit);
      describeField(unitLabel, 'Einheit dieses Leistungsreadings; die gemeinsame Einheit übernimmt die Widget-Einstellung.');
      row.append(unitLabel);
    }
    this.setSource(row, source?.device || '', source?.reading || '');
    return row;
  }

  setSource(row, device, reading) {
    row.querySelector('[data-device]').value = device;
    const select = row.querySelector('[data-reading]');
    const names = Object.keys(this.devices.find(entry => entry.name === device)?.readings || {}).sort();
    if (reading && !names.includes(reading)) names.unshift(reading);
    select.replaceChildren(new Option('– nicht verwenden –', ''), ...names.map(name => new Option(name, name)));
    select.value = reading;
    select.disabled = !device;
    this.renderConfigSources();
  }

  renderConfigSources() {
    if (!this.$('[data-dialog]')?.open) return;
    const form = this.$('[data-form]');
    const rows = [...this.$('[data-sources]').querySelectorAll('.source[data-main-source]')];
    const readings = Object.fromEntries(rows.flatMap(row => {
      const device = row.querySelector('[data-device]').value;
      const reading = row.querySelector('[data-reading]').value;
      return device && reading ? [[row.dataset.sourceKey, { device, reading }]] : [];
    }));
    const powerUnits = Object.fromEntries(rows.flatMap(row => {
      const unit = row.querySelector('[data-power-unit]')?.value;
      return unit ? [[row.dataset.sourceKey, unit]] : [];
    }));
    const config = { powerUnit: form.elements.powerUnit.value, powerUnits,
      gridSign: form.elements.gridSign.value, batterySign: form.elements.batterySign.value,
      gridMode: form.elements.gridMode.value, batteryMode: form.elements.batteryMode.value };
    const snapshots = solarSourceSnapshots(this.snapshot, this.devices);
    const componentEntries = selector => [...this.$(selector).children].map(entry => ({
      label: entry.querySelector('[data-component-label]').value.trim(),
      source: {device: entry.querySelector('[data-device]').value, reading: entry.querySelector('[data-reading]').value},
      ...(entry.querySelector('[data-consumer-mode]')?.value === 'switch'
        ? {sourceType: 'switch', ratedPower: entry.querySelector('[data-rated-power]').value}
        : {unit: entry.querySelector('[data-power-unit]').value}),
    }));
    this.$('[data-config-source-details]').textContent = [
      solarSourceDetails(config, snapshots, readings),
      solarComponentSourceDetails({pvSources: componentEntries('[data-pv-source-fields]'),
        consumers: componentEntries('[data-consumer-fields]')}, snapshots),
    ].filter(Boolean).join('\n') || 'Keine Quellen ausgewählt.';
  }

  async pickSource(row) {
    const revision = this.dialogRevision;
    try {
      const device = await openDevicePicker({ services: this.services, owner: this.shadowRoot });
      if (!device || revision !== this.dialogRevision) return;
      const index = this.devices.findIndex(entry => entry.name === device.name);
      if (index < 0) this.devices.push(device);
      else this.devices[index] = device;
      for (const field of row ? [row] : this.shadowRoot.querySelectorAll('.source')) {
        const previous = field.querySelector('[data-reading]').value;
        const label = field.closest('[data-section]')?.querySelector('[data-section-label]').value;
        const reading = Object.hasOwn(device.readings || {}, previous) ? previous
          : suggestedSolarSource(device, field.dataset.sourceKey, label)?.reading || '';
        this.setSource(field, device.name, reading);
      }
      if (!row || (row.hasAttribute('data-main-source') && row.dataset.sourceKey === 'pv')) {
        this.suggestSources(device.name);
      }
    } catch (error) { this.error(`Device-Auswahl fehlgeschlagen: ${error.message}`); }
  }

  suggestSources(preferredDevice) {
    const pv = this.$('[data-sources] [data-source-key="pv"] [data-device]').value;
    const suggestion = solarEnergySuggestions(this.devices, preferredDevice || pv);
    let count = 0;
    for (const row of this.$('[data-sources]').querySelectorAll('.source[data-main-source]')) {
      const input = row.querySelector('[data-device]');
      const select = row.querySelector('[data-reading]');
      const candidate = suggestion.readings[row.dataset.sourceKey];
      if (!candidate || select.value || this.manualFields.isEdited(select)) continue;
      if (input.value && input.value !== candidate.device) continue;
      this.setSource(row, candidate.device, candidate.reading);
      count++;
    }
    if (!this.$('[data-section-fields]').children.length && !this.manualSections) {
      for (const section of suggestion.sections) { this.addSection(section); count++; }
    }
    const anchor = preferredDevice || pv || suggestion.readings.pv?.device;
    for (const section of this.$('[data-section-fields]').children) {
      const label = section.querySelector('[data-section-label]').value.trim();
      if (!label) continue;
      for (const row of section.querySelectorAll('.source')) {
        const select = row.querySelector('[data-reading]');
        if (select.value || this.manualFields.isEdited(select)) continue;
        const name = row.querySelector('[data-device]').value || anchor;
        const device = this.devices.find(entry => entry.name === name);
        const candidate = suggestedSolarSource(device, row.dataset.sourceKey, label);
        if (!candidate) continue;
        this.setSource(row, candidate.device, candidate.reading);
        count++;
      }
    }
    this.$('[data-detection]').textContent = suggestion.ambiguous
      ? 'Mehrere PV-Devices erkannt. Bitte zuerst das PV-Device oder ein gemeinsames Device wählen.'
      : count ? `${count} Zuordnungen/Ertragskarten vorgeschlagen. Bitte Quellen, Einheiten und Vorzeichen prüfen.`
        : 'Keine weiteren eindeutigen Zuordnungen gefunden. Vorhandene und manuelle Eingaben bleiben erhalten.';
  }

  addSection(section = { label: '', readings: {} }) {
    const box = this.$('[data-section-fields]');
    if (box.children.length >= MAX_SOLAR_SECTIONS) { this.error(`Höchstens ${MAX_SOLAR_SECTIONS} Ertragskarten.`); return; }
    const details = node('details', undefined, 'config-group');
    details.dataset.section = '';
    details.open = true;
    details.append(node('summary', 'Ertragskarte'));
    const fields = node('div', undefined, 'config-group-fields');
    const label = node('label', 'Name des Anlagenteils');
    const input = node('input');
    input.maxLength = 64;
    input.dataset.sectionLabel = '';
    input.value = section.label;
    label.append(input);
    describeField(label, 'Frei wählbarer Name für die Ertragskarte, beispielsweise Dach Süd.');
    fields.append(label, ...solarYieldFields.map(([key, name]) => this.sourceField(key, name, section.readings[key])));
    const remove = node('button', 'Ertragskarte entfernen');
    remove.type = 'button';
    remove.addEventListener('click', () => { this.manualSections = true; details.remove(); });
    fields.append(remove);
    details.append(fields);
    box.append(details);
  }

  addPvSource(entry = {label: '', source: {}, unit: 'auto'}) {
    this.addPowerComponent('pv', entry);
  }

  addConsumer(entry = {label: '', source: {}, unit: 'auto', includedInMain: true}) {
    this.addPowerComponent('consumer', entry);
  }

  addHistorySeries(entry = { label: '', source: {}, color: '#3b82f6', unit: '', sourceMode: 'auto' }) {
    const box = this.$('[data-history-series-fields]');
    if (box.children.length >= 12) { this.error('Höchstens 12 Historie-Serien.'); return; }
    const details = node('details', undefined, 'config-group');
    details.dataset.historySeries = '';
    details.open = true;
    details.append(node('summary', 'Historie-Serie'));
    const fields = node('div', undefined, 'config-group-fields');
    const label = node('label', 'Bezeichnung');
    const name = node('input');
    name.maxLength = 64;
    name.dataset.historyLabel = '';
    name.value = entry.label;
    label.append(name);
    describeField(label, 'Frei wählbarer Name der Verlaufskurve.');
    const source = this.sourceField('history', 'Historie-Serie', entry.source);
    source.dataset.historySource = '';
    const color = node('label', 'Farbe');
    const colorInput = node('input');
    colorInput.type = 'color';
    colorInput.dataset.historyColor = '';
    colorInput.value = entry.color || '#3b82f6';
    color.append(colorInput);
    describeField(color, 'Farbe der Linie im Verlaufsdiagramm.');
    const unit = node('label', 'Einheit');
    const unitInput = node('input');
    unitInput.maxLength = 16;
    unitInput.dataset.historyUnit = '';
    unitInput.value = entry.unit || '';
    unit.append(unitInput);
    describeField(unit, 'Einheit, die neben dem letzten Verlaufsmesswert angezeigt wird.');
    const sourceMode = node('label', 'Logquelle');
    const sourceSelect = node('select');
    sourceSelect.dataset.historySourceMode = '';
    sourceSelect.append(new Option('Automatisch', 'auto'), new Option('DbLog', 'dblog'), new Option('FileLog', 'filelog'));
    sourceSelect.value = entry.sourceMode || 'auto';
    sourceMode.append(sourceSelect);
    describeField(sourceMode, 'Logquelle für diese Kurve; automatisch verwendet die erkannte Quelle.');
    const remove = node('button', 'Historie-Serie entfernen');
    remove.type = 'button';
    remove.addEventListener('click', () => details.remove());
    fields.append(label, source, color, unit, sourceMode, remove);
    details.append(fields);
    box.append(details);
  }

  renderHistoryKpis(kpis = {}) {
    const box = this.$('[data-history-kpi-fields]');
    box.replaceChildren();
    const labels = {
      pv_day: 'Tagesertrag PV', grid_in_day: 'Netzbezug heute',
      grid_out_day: 'Einspeisung heute', autarky_day: 'Autarkie heute',
    };
    for (const [key, label] of Object.entries(labels)) {
      const source = this.sourceField(key, label, kpis[key]);
      source.dataset.historyKpi = key;
      box.append(source);
    }
  }

  addPowerComponent(kind, entry) {
    const pv = kind === 'pv';
    const box = this.$(pv ? '[data-pv-source-fields]' : '[data-consumer-fields]');
    const limit = pv ? MAX_EXTRA_PV_SOURCES : MAX_SOLAR_CONSUMERS;
    if (box.children.length >= limit) {
      this.error(`Höchstens ${limit} ${pv ? 'zusätzliche PV-Quellen' : 'Verbraucher'}.`);
      return;
    }
    const details = node('details', undefined, 'config-group');
    if (pv) details.dataset.extraPv = '';
    else details.dataset.consumer = '';
    details.open = true;
    const summary = node('summary');
    details.append(summary);
    const fields = node('div', undefined, 'config-group-fields');
    const label = node('label', pv ? 'Name des PV-Erzeugers' : 'Name des Verbrauchers');
    const name = node('input');
    name.dataset.componentLabel = '';
    name.maxLength = 64;
    name.value = entry.label;
    const updateSummary = () => { summary.textContent = name.value.trim() || (pv ? 'Neue PV-Anlage' : 'Neuer Verbraucher'); };
    name.addEventListener('input', updateSummary);
    updateSummary();
    label.append(name);
    describeField(label, pv ? 'Name der Anlage, beispielsweise Dach Süd oder Balkon.'
      : 'Name des Geräts, beispielsweise Wallbox oder Heizstab.');
    const source = this.sourceField(pv ? 'pv' : 'home', pv ? 'PV-Erzeuger' : 'Verbraucher',
      entry.source, entry.unit ?? 'auto');
    if (pv) source.dataset.extraPvSource = '';
    else source.dataset.consumerSource = '';
    source.querySelector('[data-power-unit] option[value=""]').remove();
    source.querySelector('[data-power-unit]').value = entry.unit ?? 'auto';
    source.querySelector('[data-power-unit]').closest('label').querySelector('.hint').textContent =
      'Einheit dieses Leistungsreadings; automatisch erkennt W oder kW am Readingwert.';
    if (pv) {
      const peak = node('label', 'Maximale Anlagenleistung in kWp (optional)');
      const input = node('input');
      input.type = 'number';
      input.min = '0.001';
      input.max = '999.999';
      input.step = '0.001';
      input.dataset.peakW = '';
      input.value = entry.peakW === undefined ? '' : entry.peakW / 1000;
      peak.append(input);
      describeField(peak, 'Modul-Nennleistung in kWp, beispielsweise 4,5. Daraus wird die aktuelle Auslastung berechnet.');
      fields.append(peak);
    }
    if (!pv) {
      const modeLabel = node('label', 'Erfassung');
      const mode = node('select');
      mode.dataset.consumerMode = '';
      mode.append(new Option('Leistungs-Reading', 'meter'), new Option('Schaltzustand und feste Leistung', 'switch'));
      mode.value = entry.sourceType === 'switch' ? 'switch' : 'meter';
      modeLabel.append(mode);
      describeField(modeLabel, 'Leistung direkt messen oder bei eingeschaltetem Gerät eine fest eingetragene Leistung verwenden.');
      const fixed = node('div', undefined, 'config-group-fields');
      fixed.dataset.switchFields = '';
      for (const [key, title, type, value] of [
        ['ratedPower', 'Feste Leistung bei Ein (W)', 'number', entry.ratedPower ?? ''],
        ['onValue', 'Readingwert für Ein', 'text', entry.onValue ?? 'on'],
        ['offValue', 'Readingwert für Aus', 'text', entry.offValue ?? 'off'],
      ]) {
        const field = node('label', title);
        const input = node('input');
        input.type = type;
        input.dataset[key] = '';
        input.value = value;
        if (type === 'text') input.maxLength = 64;
        else { input.min = '1'; input.max = '999999'; input.step = '1'; }
        field.append(input);
        describeField(field, key === 'ratedPower' ? 'Leistungsaufnahme des Geräts in Watt, beispielsweise 3500.'
          : key === 'onValue' ? 'Exakter Readingwert, der den eingeschalteten Zustand anzeigt.'
            : 'Exakter Readingwert, der den ausgeschalteten Zustand anzeigt.');
        fixed.append(field);
      }
      const updateMode = () => {
        const switched = mode.value === 'switch';
        source.querySelector('[data-power-unit]').closest('label').hidden = switched;
        source.querySelector('[data-reading]').closest('label').querySelector('.hint').textContent = switched
          ? 'Reading mit dem Schaltzustand auswählen; die festgelegten Ein- und Auswerte werden verglichen.'
          : 'Reading mit der aktuell gemessenen Leistung dieses Verbrauchers auswählen.';
        fixed.hidden = !switched;
      };
      mode.addEventListener('change', updateMode);
      updateMode();
      const included = node('label', 'Im Hausverbrauch enthalten', 'check');
      const checkbox = node('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.includedInMain = '';
      checkbox.checked = entry.includedInMain;
      included.prepend(checkbox);
      describeField(included, 'Aktivieren, wenn das Gerät bereits im gemessenen Hausverbrauch enthalten ist.');
      fields.append(modeLabel, fixed, included);
    }
    const remove = node('button', pv ? 'PV-Erzeuger entfernen' : 'Verbraucher entfernen');
    remove.type = 'button';
    remove.addEventListener('click', () => details.remove());
    fields.append(label, source, remove);
    details.append(fields);
    box.append(details);
  }

  openHistory() {
    const dialog = this.$('[data-history-dialog]');
    this.$('[data-history-range]').value = this.config.history?.range || '24h';
    showCmsModal(dialog);
    void this.loadHistory();
  }

  async loadHistory() {
    const revision = ++this.historyRevision;
    const current = () => revision === this.historyRevision && this.$('[data-history-dialog]').open;
    const status = this.$('[data-history-status]');
    const chart = this.$('[data-history-chart]');
    const kpis = this.$('[data-history-kpis]');
    kpis.replaceChildren();
    chart.replaceChildren();
    if (typeof this.services?.history !== 'function') {
      status.textContent = 'Verlaufsdienst ist nicht verfügbar.';
      return;
    }
    const history = this.config.history;
    const series = history?.series || [];
    const range = this.$('[data-history-range]').value;
    status.textContent = 'Verlauf wird geladen …';
    try {
      const results = await Promise.all(series.map(entry =>
        this.services.history(entry.source.device, entry.source.reading,
          range, history.granularity || 'auto',
          entry.sourceMode || 'auto')));
      if (!current()) return;
      const valid = results.every(result => result && Array.isArray(result.points)
        && result.points.every(point => Array.isArray(point) && point.length >= 2
          && Number.isFinite(point[0]) && Number.isFinite(point[1])));
      if (!valid) throw new Error('Ungültige Verlaufsdaten erhalten.');
      const kpiLabels = {
        pv_day: 'Tagesertrag PV', grid_in_day: 'Netzbezug heute',
        grid_out_day: 'Einspeisung heute', autarky_day: 'Autarkie heute',
      };
      for (const [key, source] of Object.entries(history.kpis || {})) {
        const result = await this.services.history(source.device, source.reading,
          range, '1d', 'auto');
        if (!current()) return;
        if (!result || !Array.isArray(result.points)
          || !result.points.every(point => Array.isArray(point) && point.length >= 2
            && Number.isFinite(point[0]) && Number.isFinite(point[1]))) {
          throw new Error(`Ungültiger KPI-Verlauf: ${kpiLabels[key]}`);
        }
        const last = result.points.at(-1)?.[1];
        if (!Number.isFinite(last)) continue;
        const card = node('div', undefined, 'pv-part');
        const unit = key === 'autarky_day' ? '%' : typeof result.unit === 'string' ? ` ${result.unit}` : '';
        card.append(node('span', kpiLabels[key]), node('strong',
          `${last.toLocaleString('de-DE', {maximumFractionDigits: 2})}${unit}`));
        kpis.append(card);
      }
      status.textContent = series.length ? '' : 'Keine Historie-Serien konfiguriert.';
      if (!series.length) return;
      if (results.every(result => !result.points.length)) {
        status.textContent = 'Keine Werte im gewählten Zeitraum.';
        return;
      }
      const points = results.flatMap(result => result.points.map(point => point[0]));
      const values = results.flatMap(result => result.points.map(point => point[1]));
      const xMin = Math.min(...points), xMax = Math.max(...points);
      let yMin = Math.min(...values), yMax = Math.max(...values);
      if (yMin === yMax) { yMin -= 1; yMax += 1; }
      const x = time => 30 + (time - xMin) / Math.max(1, xMax - xMin) * 540;
      const y = value => 190 - (value - yMin) / (yMax - yMin) * 160;
      results.forEach((result, index) => {
        const seriesEntry = series[index];
        const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        polyline.setAttribute('stroke', seriesEntry.color);
        polyline.setAttribute('points', result.points
          .map(point => `${x(point[0]).toFixed(1)},${y(point[1]).toFixed(1)}`).join(' '));
        chart.append(polyline);
        if (result.points.length) {
          const card = node('div', undefined, 'pv-part');
          const last = result.points.at(-1)[1];
          card.append(node('span', seriesEntry.label),
            node('strong', `${last.toLocaleString('de-DE', {maximumFractionDigits: 2})}${seriesEntry.unit ? ` ${seriesEntry.unit}` : ''}`));
          kpis.append(card);
        }
      });
    } catch (error) {
      if (!current()) return;
      status.textContent = error.message || 'Verlauf konnte nicht geladen werden.';
      chart.replaceChildren();
      kpis.replaceChildren();
    }
  }

  async openConfig({ isNew = false } = {}) {
    this.isNew = isNew;
    const revision = ++this.dialogRevision;
    const config = this.config;
    const form = this.$('[data-form]');
    form.elements.title.value = config.title || '';
    form.elements.showTitle.checked = config.showTitle !== false;
    form.elements.layoutVariant.value = config.layoutVariant || 'classic';
    form.elements.liveVariantSwitch.checked = config.liveVariantSwitch ?? isNew;
    form.elements.powerUnit.value = config.powerUnit || 'W';
    form.elements.energyUnit.value = config.energyUnit || 'kWh';
    form.elements.gridSign.value = config.gridSign || 'export-positive';
    form.elements.batterySign.value = config.batterySign || 'charge-positive';
    form.elements.gridMode.value = config.gridMode || 'signed';
    form.elements.batteryMode.value = config.batteryMode || 'signed';
    form.elements.threshold.value = config.threshold ?? 10;
    form.elements.homeMode.value = config.homeMode || 'reading';
    form.elements.showAutarky.checked = config.showAutarky === true;
    form.elements.pvLabel.value = config.pvLabel || '';
    form.elements.pvPeakW.value = config.pvPeakW === undefined ? '' : config.pvPeakW / 1000;
    form.elements.batteryMaxW.value = config.batteryMaxW ?? '';
    form.elements.animationEnabled.checked = config.animationEnabled !== false;
    form.elements.historyEnabled.checked = config.history?.enabled === true;
    form.elements.historyRange.value = config.history?.range || '24h';
    form.elements.historyGranularity.value = config.history?.granularity || 'auto';
    form.elements.pvExpanded.checked = config.pvExpanded !== false;
    form.elements.consumersExpanded.checked = config.consumersExpanded !== false;
    this.$('[data-delete]').hidden = isNew;
    this.error('');
    this.$('[data-detection]').textContent = '';
    this.$('[data-save]').disabled = true;
    for (const selector of ['[data-detect]', '[data-shared-device]', '[data-add-section]', '[data-add-pv-source]', '[data-add-consumer]']) {
      this.$(selector).disabled = true;
    }
    showCmsModal(this.$('[data-dialog]'));
    try {
      this.devices = await this.services.listAllDevices({ refresh: true });
      if (revision !== this.dialogRevision || !this.isConnected) return;
      for (const group of ['pv', 'battery', 'home', 'other']) this.$(`[data-main-${group}]`).replaceChildren();
      for (const [key, label] of solarEnergyFields) {
        const row = this.sourceField(key, label, config.readings?.[key],
          [...solarPowerKeys, ...solarSplitKeys].includes(key) ? config.powerUnits?.[key] || '' : undefined);
        row.dataset.mainSource = '';
        const group = key === 'pv' ? 'pv' : ['battery', 'batteryCharge', 'batteryDischarge', 'soc'].includes(key)
          ? 'battery' : key === 'home' ? 'home' : 'other';
        this.$(`[data-main-${group}]`).append(row);
      }
      if (isNew && !config.readings?.pv && this.services.initialSolarDevice) {
        this.setSource(this.$('[data-sources] [data-source-key="pv"]'), this.services.initialSolarDevice, '');
      }
      this.$('[data-section-fields]').replaceChildren();
      for (const section of config.sections || []) this.addSection(section);
      this.$('[data-pv-source-fields]').replaceChildren();
      for (const entry of config.pvSources || []) this.addPvSource(entry);
      this.$('[data-consumer-fields]').replaceChildren();
      for (const entry of config.consumers || []) this.addConsumer(entry);
      this.$('[data-history-series-fields]').replaceChildren();
      for (const entry of config.history?.series || []) this.addHistorySeries(entry);
      this.renderHistoryKpis(config.history?.kpis);
      this.renderConfigSources();
      this.manualFields.reset();
      this.manualSections = false;
      if (isNew) this.suggestSources();
      this.$('[data-save]').disabled = false;
      for (const selector of ['[data-detect]', '[data-shared-device]', '[data-add-section]', '[data-add-pv-source]', '[data-add-consumer]']) {
        this.$(selector).disabled = false;
      }
    } catch (error) { if (revision === this.dialogRevision) this.error(`Devices konnten nicht geladen werden: ${error.message}`); }
  }

  collectWidget({ validate = true } = {}) {
    const form = this.$('[data-form]');
    const peakWatts = input => {
      const watts = Number(input.value) * 1000;
      return Math.abs(watts - Math.round(watts)) < 1e-7 ? Math.round(watts) : watts;
    };
    const collect = box => Object.fromEntries([...box.querySelectorAll('.source')].flatMap(row => {
      const device = row.querySelector('[data-device]').value;
      const reading = row.querySelector('[data-reading]').value;
      return device && reading ? [[row.dataset.sourceKey, { device, reading }]] : [];
    }));
    const next = {
      id: this.config.id, type: 'fhem-solar-energy', grid: { ...this.config.grid },
      readings: Object.fromEntries([...this.$('[data-sources]').querySelectorAll('.source[data-main-source]')]
        .flatMap(row => {
          const device = row.querySelector('[data-device]').value;
          const reading = row.querySelector('[data-reading]').value;
          return device && reading ? [[row.dataset.sourceKey, {device, reading}]] : [];
        })),
      sections: [...this.$('[data-section-fields]').children].map(section => ({
        label: section.querySelector('[data-section-label]').value.trim(), readings: collect(section),
      })),
      powerUnit: form.elements.powerUnit.value, energyUnit: form.elements.energyUnit.value,
      gridSign: form.elements.gridSign.value, batterySign: form.elements.batterySign.value,
      threshold: Number(form.elements.threshold.value), deriveHome: this.config.deriveHome ?? false,
    };
    const powerUnits = Object.fromEntries([...this.$('[data-sources]').querySelectorAll('.source[data-main-source] [data-power-unit]')]
      .filter(select => select.value).map(select => [select.closest('.source').dataset.sourceKey, select.value]));
    if (Object.keys(powerUnits).length) next.powerUnits = powerUnits;
    if (form.elements.gridMode.value === 'split') next.gridMode = 'split';
    if (form.elements.batteryMode.value === 'split') next.batteryMode = 'split';
    if (form.elements.homeMode.value === 'balance') next.homeMode = 'balance';
    if (form.elements.showAutarky.checked) next.showAutarky = true;
    if (form.elements.pvLabel.value.trim()) next.pvLabel = form.elements.pvLabel.value.trim();
    if (form.elements.pvPeakW.value !== '') next.pvPeakW = peakWatts(form.elements.pvPeakW);
    if (form.elements.batteryMaxW.value !== '') next.batteryMaxW = Number(form.elements.batteryMaxW.value);
    if (!form.elements.animationEnabled.checked) next.animationEnabled = false;
    const pvSources = [...this.$('[data-pv-source-fields]').children].map(entry => ({
      label: entry.querySelector('[data-component-label]').value.trim(),
      source: {device: entry.querySelector('[data-device]').value, reading: entry.querySelector('[data-reading]').value},
      unit: entry.querySelector('[data-power-unit]').value,
      ...(entry.querySelector('[data-peak-w]').value !== ''
        ? {peakW: peakWatts(entry.querySelector('[data-peak-w]'))} : {}),
    }));
    if (pvSources.length) next.pvSources = pvSources;
    const consumers = [...this.$('[data-consumer-fields]').children].map(entry => ({
      label: entry.querySelector('[data-component-label]').value.trim(),
      source: {device: entry.querySelector('[data-device]').value, reading: entry.querySelector('[data-reading]').value},
      ...(entry.querySelector('[data-consumer-mode]').value === 'switch'
        ? {sourceType: 'switch', ratedPower: Number(entry.querySelector('[data-rated-power]').value),
          onValue: entry.querySelector('[data-on-value]').value.trim(),
          offValue: entry.querySelector('[data-off-value]').value.trim()}
        : {unit: entry.querySelector('[data-power-unit]').value}),
      includedInMain: entry.querySelector('[data-included-in-main]').checked,
    }));
    if (consumers.length) next.consumers = consumers;
    if (!form.elements.pvExpanded.checked) next.pvExpanded = false;
    if (!form.elements.consumersExpanded.checked) next.consumersExpanded = false;
    const historySeries = [...this.$('[data-history-series-fields]').children].map(details => {
      const source = details.querySelector('[data-history-source]') || details.querySelector('.source');
      const device = source.querySelector('[data-device]').value;
      const reading = source.querySelector('[data-reading]').value;
      return {
        label: details.querySelector('[data-history-label]').value.trim(),
        source: {device, reading},
        color: details.querySelector('[data-history-color]').value,
        unit: details.querySelector('[data-history-unit]').value,
        sourceMode: details.querySelector('[data-history-source-mode]').value,
      };
    }).filter(entry => entry.label && entry.source.device && entry.source.reading);
    const kpis = Object.fromEntries([...this.$('[data-history-kpi-fields]').children].flatMap(source => {
      const device = source.querySelector('[data-device]').value;
      const reading = source.querySelector('[data-reading]').value;
      return device && reading ? [[source.dataset.historyKpi, {device, reading}]] : [];
    }));
    if (form.elements.historyEnabled.checked || historySeries.length || Object.keys(kpis).length) next.history = {
      enabled: form.elements.historyEnabled.checked,
      range: form.elements.historyRange.value,
      granularity: form.elements.historyGranularity.value,
      series: historySeries,
      ...(Object.keys(kpis).length ? {kpis} : {}),
    };
    if (form.elements.layoutVariant.value !== 'classic') next.layoutVariant = form.elements.layoutVariant.value;
    if (form.elements.liveVariantSwitch.checked) next.liveVariantSwitch = true;
    if (this.config.readingFormat) next.readingFormat = this.config.readingFormat;
    const title = form.elements.title.value.trim();
    if (title) next.title = title;
    if (!form.elements.showTitle.checked) next.showTitle = false;
    if (validate) {
      if (title.length > 64 || /[\u0000-\u001f\u007f]/.test(title)) throw new Error('Ungültiger Titel.');
      if (!form.elements.threshold.value.trim()) throw new Error('Bitte einen Schwellwert eingeben.');
      validateSolarEnergy(next);
    }
    return next;
  }

  collectWidgetForPreview() { return this.collectWidget({ validate: false }); }

  async saveConfig() {
    if (this.$('[data-save]').disabled) return;
    try {
      const next = this.collectWidget();
      this.$('[data-save]').disabled = true;
      await this.services.saveWidget(next);
      this.closeConfig(true);
    } catch (error) { this.error(`Speichern fehlgeschlagen: ${error.message}`); }
    finally { this.$('[data-save]').disabled = false; }
  }

  closeConfig(saved) {
    this.dialogRevision++;
    this.$('[data-dialog]').close();
    if (!saved && this.isNew) this.dispatchEvent(new CustomEvent('cms-widget-cancel', { bubbles: true }));
  }
}

if (!customElements.get('cms-solar-energy')) customElements.define('cms-solar-energy', FHEMCMSSolarEnergy);
