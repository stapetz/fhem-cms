import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { Schema5DraftController } from '../www/fhem-cms/js/fcui-schema5-draft.js';
import { Schema5WidgetSession } from '../www/fhem-cms/js/fcui-schema5-widget-session.js';
import { pinReadingValues } from '../www/fhem-cms/js/pin-readings.js';
import { solarEnergyModel } from '../www/fhem-cms/js/solar-energy.js';
import { migrateSolarFlow } from '../www/fhem-cms/js/solarflow-migration.js';
import { duplicateWidgetSubtree } from '../www/fhem-cms/js/widget-tree-operations.js';

globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => true };
const { computeModel } = await import('../www/fhem-cms/components/cms-solarflow.js');
const grid = { col: 1, row: 2, w: 6, h: 6 };
const original = () => ({
  id: 'solar', type: 'fhem-solarflow', device: 'Solar', grid,
  readings: { pv: 'pv', home: 'home', grid: 'grid', battery: 'battery', soc: 'soc' },
  unit: 'kW', powerUnits: { home: 'W' }, gridSign: 'import-positive',
  batterySign: 'discharge-positive', threshold: 25, title: 'Dach', deriveHome: true,
  showOnPin: { 'readings.pv': true, 'readings.soc': true },
});
const snapshots = readings => new Map([['Solar', [{ name: 'Solar', readings }]]]);

test('migration preserves sources, units, signs, pin values and legacy reading semantics', () => {
  const old = original();
  const migrated = migrateSolarFlow(old);
  assert.deepEqual(migrated.readings.pv, { device: 'Solar', reading: 'pv' });
  assert.deepEqual(migrated.grid, old.grid);
  assert.deepEqual(migrated.showOnPin, old.showOnPin);
  assert.equal(migrated.deriveHome, true);
  assert.equal(migrated.layoutVariant, 'solarflow');
  for (const pv of ['1,25 kW', '1.25', '1 W', '1\nkW', '1e3080', '', '0']) {
    const data = snapshots({ pv, home: '400 W', grid: '-0,2 kW', battery: '0,3 kW', soc: '65%' });
    const before = computeModel(old, data);
    const after = solarEnergyModel(migrated, data);
    assert.deepEqual(after.values, before.values, pv);
    assert.equal(after.balance, before.balance, pv);
    assert.equal(after.soc, before.soc, pv);
    assert.deepEqual(pinReadingValues(migrated, data), pinReadingValues(old, data), pv);
  }
});

test('migration uses edited cross-device sources and reports unrepresentable fields', () => {
  const old = original();
  const edited = { ...old, readings: { pv: { device: 'Roof', reading: 'power' }, soc: 'soc' },
    showTitle: false, subtitle: 'Neu', showOnPin: { 'readings.pv': false } };
  const migrated = migrateSolarFlow(old, edited);
  assert.deepEqual(migrated.readings, { pv: { device: 'Roof', reading: 'power' },
    soc: { device: 'Solar', reading: 'soc' } });
  assert.equal(migrated.showTitle, false);
  assert.equal(migrated.subtitle, 'Neu');
  assert.deepEqual(migrated.showOnPin, { 'readings.pv': false });
  assert.throws(() => migrateSolarFlow({ ...old, invertGrid: true }, edited), /invertGrid/);
  assert.throws(() => migrateSolarFlow({ ...old, readings: { ...old.readings, unexpected: 'x' } }, edited),
    /unbekannte Quelle unexpected/);
  assert.throws(() => migrateSolarFlow(old, { ...edited, readings: { pv: { device: 'bad;set', reading: 'x' } } }),
    /Ungültige Device/);
});

test('migration retains metadata omitted by the SolarFlow editor', () => {
  const old = {...original(), subtitle: 'Solar', visibility: {condition: 'example'},
    placement: {parent: 'box', slot: 'content', order: 0},
    responsive: {phonePortrait: {hidden: true}}};
  const edited = {id: old.id, type: old.type, device: old.device, readings: old.readings,
    unit: old.unit, grid: old.grid, title: old.title};
  const result = migrateSolarFlow(old, edited);
  for (const key of ['showOnPin', 'visibility', 'subtitle', 'placement', 'responsive']) {
    assert.deepEqual(result[key], old[key], key);
    if (typeof old[key] === 'object') assert.notEqual(result[key], old[key], `${key} is copied`);
  }
});

test('session migrates only its bound widget atomically and preserves layout', async () => {
  for (const schemaVersion of [5, 6, 7]) {
    const widget = {...original(), subtitle: 'Solar'};
    const page = { id: 'one', title: 'Eins', widgets: [widget] };
    if (schemaVersion === 6) {
      page.layoutMode = 'freeform';
      page.canvas = { width: 800, height: 600 };
      widget.rect = { x: 40, y: 30, w: 240, h: 140 };
      widget.hideOnMobile = true;
      widget.forceCard = true;
    }
    if (schemaVersion === 7) {
      widget.placement = { parent: 'box', slot: 'content', order: 0 };
      widget.responsive = { phonePortrait: { hidden: true } };
      page.widgets.unshift({ id: 'box', type: 'fhem-container', grid });
    }
    const live = { schemaVersion, theme: 'dark', settings: { layoutMode: 'grid', gridColumns: 12 },
      navigation: { orientation: 'horizontal', grid: { col: 1, row: 1, w: 12, h: 1 } }, pages: [page] };
    let state = { live, draft: null, token: 'a'.repeat(64) };
    let writes = 0;
    const controller = new Schema5DraftController({ widgetTreeSupported: true,
      read: async () => structuredClone(state),
      save: async (draft, token) => {
        assert.equal(token, state.token);
        writes++;
        state = { live, draft, token: 'b'.repeat(64) };
      },
      publish: async () => {}, discard: async () => {},
    });

    await controller.reload();
    const session = new Schema5WidgetSession({ controller, pageId: 'one', token: state.token,
      widget, action: 'update' });
    const services = session.services({});
    assert.throws(() => services.migrateSolarFlow({ ...widget, type: 'text' }), /Identität/);
    assert.throws(() => services.migrateSolarFlow({ ...widget, invertBattery: true }), /invertBattery/);
    assert.equal(writes, 0);
    const {showOnPin, subtitle, placement, responsive, ...edited} = widget;
    await services.migrateSolarFlow(edited);
    assert.equal(writes, 1);
    const saved = state.draft.pages[0].widgets.find(entry => entry.id === widget.id);
    assert.equal(saved.type, 'fhem-solar-energy');
    assert.deepEqual(saved.grid, grid);
    assert.deepEqual(saved.showOnPin, showOnPin);
    assert.equal(saved.subtitle, subtitle);
    if (schemaVersion === 6) {
      assert.deepEqual(saved.rect, widget.rect);
      assert.equal(saved.hideOnMobile, true);
      assert.equal(saved.forceCard, true);
    }
    if (schemaVersion === 7) {
      assert.deepEqual(saved.placement, placement);
      assert.deepEqual(saved.responsive, responsive);
    }
    const backend = spawnSync('perl', ['-MJSON::PP', '-e', `
      require './FHEM/01_FHEMCMS.pm';
      local $/; my $config = decode_json(<STDIN>);
      my $error = FHEMCMS_ValidateConfig($config, ${schemaVersion});
      die $error if defined($error);
    `], { input: JSON.stringify(state.draft), encoding: 'utf8', timeout: 10000 });
    assert.equal(backend.status, 0, backend.stderr);
    await assert.rejects(services.migrateSolarFlow(widget), /nicht mehr aktiv/);
  }
});

test('creation, blueprint insertion and duplication reject deprecated SolarFlow widgets', async () => {
  const widget = original();
  const live = { schemaVersion: 5, theme: 'dark', settings: { layoutMode: 'grid', gridColumns: 12 },
    navigation: { orientation: 'horizontal', grid: { col: 1, row: 1, w: 12, h: 1 } },
    pages: [{ id: 'one', title: 'Eins', widgets: [widget] }] };
  const state = { live, draft: null, token: 'a'.repeat(64) };
  let writes = 0;
  const controller = new Schema5DraftController({
    read: async () => structuredClone(state), save: async () => { writes++; },
    publish: async () => {}, discard: async () => {},
  });
  await controller.reload();
  assert.throws(() => controller.saveWidget('one', { ...widget, id: 'new' }, state.token, 'create'), /veraltet/);
  assert.throws(() => controller.duplicateWidget('one', widget.id, state.token), /veraltet/);
  assert.throws(() => controller.insertWidget('one', widget, state.token), /veraltet/);
  const container = { id: 'box', type: 'fhem-container', grid, layout: 'stack', slots: ['content'] };
  const child = { ...widget, placement: { parent: 'box', slot: 'content', order: 0 } };
  assert.throws(() => duplicateWidgetSubtree([container, child], 'box', {}), /veraltet/);
  assert.equal(writes, 0);
});
