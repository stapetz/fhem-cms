import { formatSolarPower } from './solar-power.js';

const NS = 'http://www.w3.org/2000/svg';
let themeSequence = 0;
const stations = [
  ['pv', 'PV'], ['grid', 'Netz'], ['bat', 'Speicher'], ['home', 'Haus'],
];
const positions = {
  luminous_core: { pv: [100, 70], grid: [100, 290], bat: [500, 70], home: [500, 290] },
  classic_hub: { pv: [300, 58], grid: [92, 250], bat: [508, 250], home: [300, 180] },
  busbar_inverter: { pv: [115, 58], grid: [300, 58], bat: [485, 58], home: [300, 310] },
  cockpit_gauges: { pv: [95, 105], grid: [505, 105], bat: [95, 270], home: [505, 270] },
};

function svg(tag, attributes = {}, text) {
  const element = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

function pathFor(theme, key, x, y) {
  if (theme === 'busbar_inverter') return `M${x} ${y} V180 H300`;
  if (theme === 'classic_hub') return `M${x} ${y} L300 180`;
  return `M${x} ${y} C${x} 180 300 ${y} 300 180`;
}

function amount(model, key) {
  const flows = model.flows;
  const outgoing = Object.entries(flows).filter(([edge]) => edge.startsWith(`${key}>`))
    .reduce((sum, [, value]) => sum + value, 0);
  const incoming = Object.entries(flows).filter(([edge]) => edge.endsWith(`>${key}`))
    .reduce((sum, [, value]) => sum + value, 0);
  return { value: Math.max(outgoing, incoming), incoming: incoming > outgoing };
}

function formatted(value) {
  const { value: number, unit } = formatSolarPower(value);
  return `${number}${unit ? ` ${unit}` : ''}`;
}

export function createSolarEnergyTheme(theme) {
  if (!Object.hasOwn(positions, theme)) throw new Error('Unbekannte Energiefluss-Darstellung.');
  const root = svg('svg', { viewBox: '0 0 600 360', preserveAspectRatio: 'xMidYMid meet',
    role: 'img', 'aria-label': 'Energiefluss', class: 'energy-theme', 'data-theme': theme });
  const links = {};
  const labels = {};
  const gauges = {};
  const arrowId = `cms-energy-arrow-${++themeSequence}`;
  const metrics = document.createElement('div');
  metrics.className = 'theme-metrics';
  metrics.setAttribute('aria-hidden', 'true');
  const metricValues = {};
  if (theme === 'classic_hub' || theme === 'busbar_inverter') {
    const defs = svg('defs');
    const marker = svg('marker', { id: arrowId, viewBox: '0 0 10 10', refX: 8, refY: 5,
      markerWidth: 9, markerHeight: 9, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' });
    marker.append(svg('path', { d: 'M1 1 L9 5 L1 9 Z', class: 'theme-arrow' }));
    defs.append(marker);
    root.append(defs);
  }
  if (theme === 'busbar_inverter') {
    root.append(svg('path', { d: 'M75 180 H525', class: 'theme-busbar' }));
  }
  if (theme !== 'cockpit_gauges') {
    for (const [key] of stations) {
      if (theme === 'classic_hub' && key === 'home') continue;
      const [x, y] = positions[theme][key];
      const d = pathFor(theme, key, x, y);
      root.append(svg('path', { d, class: 'theme-track' }));
      const active = svg('path', { d, class: 'theme-flow', 'data-station-flow': key, hidden: '' });
      root.append(active);
      links[key] = active;
    }
  }
  if (theme === 'luminous_core') {
    root.append(svg('circle', { cx: 300, cy: 180, r: 46, class: 'theme-core' }),
      svg('text', { x: 300, y: 175, class: 'theme-label' }, 'Energie'),
      svg('text', { x: 300, y: 195, class: 'theme-label' }, 'fluss'));
  }
  if (theme === 'cockpit_gauges') {
    root.append(svg('circle', { cx: 300, cy: 180, r: 71, class: 'theme-node' }));
    root.append(svg('path', { d: 'M250 209 A58 58 0 1 1 350 209', class: 'theme-gauge-track' }));
    gauges.soc = svg('path', { class: 'theme-needle' });
    root.append(gauges.soc);
    root.append(svg('text', { x: 300, y: 165, class: 'theme-label' }, 'Ladestand'));
    labels.soc = svg('text', { x: 300, y: 195, class: 'theme-value' }, '–');
    root.append(labels.soc);
  }
  for (const [key, label] of stations) {
    const [x, y] = positions[theme][key];
    const group = svg('g', { 'data-theme-station': key });
    if (theme === 'cockpit_gauges') {
      group.append(svg('path', { d: `M${x - 37} ${y + 22} A43 43 0 1 1 ${x + 37} ${y + 22}`,
        class: 'theme-gauge-track' }));
      const needle = svg('path', { class: 'theme-needle' });
      group.append(needle);
      gauges[key] = needle;
    } else {
      group.append(svg('circle', { cx: x, cy: y, r: theme === 'classic_hub' && key === 'home' ? 43 : 39,
        class: 'theme-node' }));
    }
    group.append(svg('text', { x, y: y - 6, class: 'theme-label' }, label));
    const value = svg('text', { x, y: y + 15, class: 'theme-value' }, '–');
    group.append(value);
    labels[key] = { group, value };
    root.append(group);
    const metric = document.createElement('div');
    metric.className = 'theme-metric';
    const title = document.createElement('span');
    title.textContent = label;
    const reading = document.createElement('strong');
    metric.append(title, reading);
    metrics.append(metric);
    metricValues[key] = { metric, reading };
  }
  const scale = svg('text', { x: 300, y: 345, class: 'theme-scale' });
  if (theme === 'cockpit_gauges') root.append(scale);
  return {
    element: root,
    metrics,
    update(model, config) {
      const reference = Math.max(1000, ...Object.values(model.values).map(value => Math.abs(value ?? 0)));
      for (const [key] of stations) {
        const source = key === 'bat' ? 'battery' : key;
        const assigned = Boolean(config.readings?.[source]);
        const value = model.values[key];
        labels[key].group.hidden = (key === 'grid' || key === 'bat') && !assigned;
        labels[key].group.style.display = labels[key].group.hidden ? 'none' : '';
        labels[key].value.textContent = assigned ? formatted(value) : '–';
        metricValues[key].metric.hidden = labels[key].group.hidden;
        metricValues[key].reading.textContent = labels[key].value.textContent
          + (key === 'bat' && config.readings?.soc
            ? ` · ${model.soc === null ? '–' : Math.round(model.soc)} %` : '');
        if (gauges[key]) {
          gauges[key].style.display = value === null ? 'none' : '';
          const [x, y] = positions[theme][key];
          const ratio = Math.min(1, Math.abs(value ?? 0) / reference);
          const angle = (-210 + ratio * 240) * Math.PI / 180;
          const tipX = x + 31 * Math.cos(angle);
          const tipY = y + 31 * Math.sin(angle);
          gauges[key].setAttribute('d', `M${x} ${y} L${tipX} ${tipY}`);
        }
        if (links[key]) {
          const flow = amount(model, key);
          const visible = assigned && model.balance !== 'unknown'
            && flow.value >= Math.max(1, config.threshold ?? 10);
          links[key].toggleAttribute('hidden', !visible);
          links[key].toggleAttribute('data-incoming', flow.incoming);
          if (theme === 'classic_hub' || theme === 'busbar_inverter') {
            links[key].removeAttribute(flow.incoming ? 'marker-end' : 'marker-start');
            links[key].setAttribute(flow.incoming ? 'marker-start' : 'marker-end', `url(#${arrowId})`);
          }
          const width = theme === 'luminous_core'
            ? 2.5 + 23.5 * Math.sqrt(Math.min(flow.value, reference) / reference) : 3;
          links[key].setAttribute('stroke-width', String(width));
        }
      }
      if (labels.soc) labels.soc.textContent = model.soc === null ? '–' : `${Math.round(model.soc)} %`;
      if (gauges.soc) {
        gauges.soc.style.display = model.soc === null ? 'none' : '';
        const angle = (-210 + (model.soc ?? 0) * 2.4) * Math.PI / 180;
        gauges.soc.setAttribute('d', `M300 180 L${300 + 46 * Math.cos(angle)} ${180 + 46 * Math.sin(angle)}`);
      }
      if (theme === 'cockpit_gauges') scale.textContent = `Skala: ${formatted(reference)}`;
      root.setAttribute('aria-label', stations.map(([key, label]) =>
        `${label}: ${labels[key].value.textContent}`).join(', '));
    },
  };
}
