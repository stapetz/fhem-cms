import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { FhemClient } from '../www/fhem-cms/js/fhem-client.js';

const root = new URL('../', import.meta.url);
const config = JSON.parse(fs.readFileSync(new URL('demo/demo-data/demo-config.json', root), 'utf8'));
const assets = JSON.parse(fs.readFileSync(new URL('demo/demo-data/demo-assets.json', root), 'utf8'));
const devices = JSON.parse(fs.readFileSync(new URL('demo/demo-data/demo-devices.json', root), 'utf8'));

test('premium demo exposes every showcase section', () => {
  assert.equal(config.theme, 'liquid-glass');
  assert.deepEqual(config.pages.map(page => page.title),
    ['Erlebnisse', 'Energie & Wetter', 'Räume & Details', 'Grundriss', 'Diagramme', 'Widget-Schau', 'Netzwerk & System', 'Über fhem-cms']);
  assert.equal(config.settings.layoutMode, 'grid');
  assert.equal(config.settings.liquidIntensity, 82);
});

test('floorplan, graphs, thermostat and installation guidance are complete', () => {
  const floorplan = config.pages.find(page => page.id === 'grundriss');
  assert.equal(floorplan.renderAsPins, true);
  assert.match(floorplan.background, /^media\/[0-9a-f]{32}\.(jpg|jpeg|png|webp)$/);
  assert.equal(floorplan.widgets.filter(widget => widget.position).length, 10);
  assert.ok(floorplan.widgets.some(widget => widget.type === 'thermostat' && widget.readings?.valve === 'valve'));
  assert.ok(floorplan.widgets.some(widget => widget.type === 'fhem-switch'));
  assert.equal(floorplan.widgets.some(widget => widget.reading === 'power_pv'), false);
  const floorThermostat = floorplan.widgets.find(widget => widget.type === 'thermostat');
  assert.equal(floorThermostat.readings.valve, 'valve');
  assert.equal(floorThermostat.readings.mode, 'mode');

  const graphPage = config.pages.find(page => page.id === 'diagramme');
  const graphs = graphPage.widgets.filter(widget => widget.type === 'fhem-graph');
  assert.deepEqual([...new Set(graphs.map(graph => graph.chartType))].sort(), ['line', 'pie', 'stack']);
  assert.equal(graphPage.widgets.find(widget => widget.id === 'graph-pie').title, 'Torte');
  assert.deepEqual(graphs.map(graph => graph.title), ['Raumklima', 'Energiefluss', 'Torte', 'PV-Erträge']);
  assert.deepEqual(graphs.find(graph => graph.id === 'graph-stack2').series.map(series => series.label),
    ['Haus', 'Gartenhaus', 'Garage']);
  assert.ok(graphPage.widgets.some(widget => widget.type === 'fhem-chart'));
  assert.ok(graphPage.widgets.some(widget => widget.type === 'fhem-gauge'));
  const sparkline = graphPage.widgets.find(widget => widget.id === 'value-history');
  assert.equal(sparkline.type, 'fhem-value');
  assert.equal(sparkline.showSparkline, true);
  assert.equal(sparkline.range, '24h');
  assert.ok(devices.Results.find(device => device.Name === sparkline.device)?.Readings[sparkline.reading]);
  assert.ok(sparkline.rect.y + sparkline.rect.h <= graphPage.canvas.height);

  const types = config.pages.flatMap(page => page.widgets.map(widget => widget.type));
  assert.ok(types.includes('thermostat'));

  const about = config.pages.find(page => page.id === 'ueber');
  const text = about.widgets[0].html;
  assert.match(text, /kein eigener Datenbank-, Backend- oder Node-Server/i);
  assert.match(text, /update add https:\/\/raw\.githubusercontent\.com\/stapetz\/fhem-cms\/main\/controls_fhem-cms\.txt/);
  assert.match(text, /update all https:\/\/raw\.githubusercontent\.com\/stapetz\/fhem-cms\/main\/controls_fhem-cms\.txt/);

  assert.equal(config.pages.some(page => page.id === 'villa'), false);

  const networkSystem = config.pages.find(page => page.id === 'netzwerk-system');
  assert.ok(networkSystem.widgets.some(widget => widget.type === 'network-map' && widget.subnet === '192.168.178.0/24'));
  assert.ok(networkSystem.widgets.some(widget => widget.type === 'system-monitor' && widget.systemDevice === 'SYSMON'));

  const showcase = config.pages.find(page => page.id === 'schau');
  assert.equal(showcase.widgets.some(widget => widget.type === 'system-monitor'), false);
  assert.equal(showcase.widgets.some(widget => widget.variant === 'device-status'), false);
  assert.ok(showcase.widgets.some(widget => widget.type === 'fhem-calllist' && widget.device === 'Anrufliste'));
  assert.ok(showcase.widgets.find(widget => widget.id === 'solarflow-show').rect.h >= 480);
  assert.ok(showcase.widgets.some(widget => widget.type === 'battery-overview'));
  assert.ok(showcase.widgets.some(widget => widget.type === 'reading-group' && widget.showGraphs));
});

test('demo room, battery and link examples use real demo sources', () => {
  const all = config.pages.flatMap(page => page.widgets);
  const air = all.filter(widget => widget.placement?.parent === 'air-container');
  assert.deepEqual(air.map(widget => widget.title), ['Büro', 'Wohnzimmer', 'Küche', 'Bad']);
  for (const widget of air) {
    const source = devices.Results.find(device => device.Name === widget.device);
    assert.ok(source?.Readings.temperature && source?.Readings.humidity, widget.title);
  }
  const gauge = all.find(widget => widget.id === 'battery-gauge');
  assert.equal(gauge.placement.parent, 'battery-container');
  assert.equal(gauge.style, 'semicircle');
  assert.ok(all.some(widget => widget.id === 'room-garden-light' && widget.device === 'Garten_Licht'));
  const battery = all.find(widget => widget.id === 'battery-show');
  assert.equal(devices.Results.find(device => device.Name === battery.device).Readings[battery.reading].Value, 'Geladen');
  assert.equal(battery.states[0].icon, 'battery-full');
  assert.ok(all.find(widget => widget.id === 'link-show').links[0].image);
});

test('demo asset catalog remains internally consistent', () => {
  assert.equal(assets.assets.length, 16);
  assert.equal(assets.totalBytes, assets.assets.reduce((sum, asset) => sum + asset.bytes, 0));
  assert.ok(assets.assets.every(asset => /^media\/[0-9a-f]{32}\.(jpg|jpeg|png|webp)$/.test(asset.href)));
});

test('demo history returns distinct daily PV yields', async () => {
  const previous = {window:globalThis.window, localStorage:globalThis.localStorage, fetch:globalThis.fetch};
  globalThis.window = {location:{href:'https://example.test/demo/?demo=true',search:'?demo=true',hostname:'example.test'},
    setInterval:() => 1};
  globalThis.localStorage = {getItem:() => null};
  globalThis.fetch = async url => new Response(JSON.stringify(String(url).includes('demo-devices') ? devices : config));
  try {
    const client = new FhemClient('DemoCMS', 'https://example.test/');
    const results = await Promise.all(['PV_Dach', 'PV_Garten', 'PV_Garage']
      .map(device => client.history(device, 'day', '7d', '1d', 'dblog')));
    assert.equal(new Set(results.map(result => result.points.at(-1)[1])).size, 3);
    for (const result of results) {
      assert.equal(result.points[1][0] - result.points[0][0], 86400);
      assert.ok(Math.abs(result.points.at(-1)[0] - Date.now() / 1000) < 5);
    }
  } finally {
    globalThis.window = previous.window;
    globalThis.localStorage = previous.localStorage;
    globalThis.fetch = previous.fetch;
  }
});
