import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.HTMLElement = class {};
globalThis.customElements = { get() { return true; } };
const { validateSolarEnergy, solarEnergyDevices, solarEnergyModel, solarNumber } = await import('../www/fhem-cms/js/solar-energy.js');
const { computeModel } = await import('../www/fhem-cms/components/cms-solarflow.js');
const source = (device, reading) => ({ device, reading });
const config = { readings: { pv: source('PV', 'power'), home: source('Home', 'load'),
  grid: source('Grid', 'power'), battery: source('Battery', 'power'), soc: source('Battery', 'soc') },
sections: [{ label: 'Roof', readings: { day: source('Meter', 'day') } }] };
const data = values => new Map(Object.entries(values).map(([name, readings]) => [name, [{ name, readings }]]));
test('solar energy validates and subscribes to all cross-device sources including yield cards', () => {
  validateSolarEnergy(config);
  assert.deepEqual(solarEnergyDevices(config), ['PV', 'Home', 'Grid', 'Battery', 'Meter']);
  const copy = structuredClone(config);
  copy.sections[0].readings.day.device = 'Bad;set';
  assert.throws(() => validateSolarEnergy(copy), /Ungültig/);
  assert.throws(() => validateSolarEnergy({ ...config, sections: Array(9).fill(config.sections[0]) }), /8/);
  assert.throws(() => validateSolarEnergy({ ...config, sections: [{ label: 'Blank', readings: {} }] }), /mindestens/);
  assert.throws(() => validateSolarEnergy({ ...config, threshold: 1.5 }), /Schwellwert/);
  assert.throws(() => validateSolarEnergy({ ...config, gridSign: 'bad' }), /Vorzeichen/);
  assert.throws(() => validateSolarEnergy({ ...config, batterySign: true }), /Vorzeichen/);
});
test('explicit source sign conventions normalize flow while preserving legacy and missing values', () => {
  const snapshot = data({ PV: { power: '0' }, Home: { load: '1000' },
    Grid: { power: '800' }, Battery: { power: '200', soc: '65' } });
  const changed = { ...config, gridSign: 'import-positive', batterySign: 'discharge-positive' };
  validateSolarEnergy(changed);
  assert.deepEqual(solarEnergyModel(changed, snapshot).flows, { 'bat>home': 200, 'grid>home': 800 });
  assert.deepEqual(solarEnergyModel(config, snapshot).values, { pv: 0, home: 1000, grid: 800, bat: 200 });
  snapshot.get('Grid')[0].readings.power = '0';
  snapshot.delete('Battery');
  const model = solarEnergyModel(changed, snapshot);
  assert.equal(model.values.grid, 0);
  assert.equal(model.values.bat, null);
  assert.deepEqual(model.flows, {});
});
test('grid and battery conventions are independent for positive, negative, zero and kW readings', () => {
  for (const gridSign of ['export-positive', 'import-positive']) {
    for (const batterySign of ['charge-positive', 'discharge-positive']) {
      for (const power of [-1.25, 0, 1.25]) {
        const candidate = {...config, powerUnit: 'kW', gridSign, batterySign};
        const snapshot = data({PV: {power: '0'}, Home: {load: '1'},
          Grid: {power: String(power)}, Battery: {power: String(power)}});
        const values = solarEnergyModel(candidate, snapshot).values;
        const scaled = power * 1000;
        assert.equal(values.grid, gridSign === 'import-positive' ? -scaled || 0 : scaled);
        assert.equal(values.bat, batterySign === 'discharge-positive' ? -scaled || 0 : scaled);
      }
    }
  }
});
test('solar energy uses real power directions and never invents activity for missing or malformed readings', () => {
  const snapshot = data({ PV: { power: '2500' }, Home: { load: '1000' },
    Grid: { power: '1000' }, Battery: { power: '500', soc: '65' } });
  const original = JSON.stringify(config);
  const model = solarEnergyModel(config, snapshot);
  assert.deepEqual(model.flows, { 'pv>home': 1000, 'pv>bat': 500, 'pv>grid': 1000 });
  assert.equal(model.soc, 65);
  snapshot.get('PV')[0].readings.power = '0';
  snapshot.get('Grid')[0].readings.power = '-800';
  snapshot.get('Battery')[0].readings.power = '-200';
  assert.deepEqual(solarEnergyModel(config, snapshot).flows, { 'bat>home': 200, 'grid>home': 800 });
  snapshot.delete('Grid');
  assert.deepEqual(solarEnergyModel(config, snapshot).flows, {});
  assert.equal(solarEnergyModel(config, snapshot).values.grid, null);
  const derived = structuredClone(config);
  delete derived.readings.home;
  assert.equal(solarEnergyModel(derived, snapshot).values.home, null);
  for (const value of ['', 'NaN', 'Infinity', '12watts', '<script>', '0x10']) {
    assert.equal(solarNumber(source('PV', 'power'), data({ PV: { power: value } })), null);
  }
  assert.equal(solarNumber(source('PV', 'power'), data({ PV: { power: '1,25' } })), 1.25);
  assert.equal(JSON.stringify(config), original);
});
test('solar energy handles kW and clamped SoC without inventing home consumption', () => {
  const candidate = { readings: { pv: source('PV', 'power'), soc: source('PV', 'soc') }, sections: [],
    powerUnit: 'kW' };
  const snapshot = data({ PV: { power: '1.5', soc: '150' } });
  assert.equal(solarEnergyModel(candidate, snapshot).values.pv, 1500);
  assert.equal(solarEnergyModel(candidate, snapshot).values.home, null);
  assert.equal(solarEnergyModel(candidate, snapshot).soc, 100);
  assert.equal(solarEnergyModel({ ...candidate, deriveHome: false }, snapshot).values.home, null);
  assert.equal(solarEnergyModel({ ...candidate, deriveHome: true }, snapshot).values.home, null);
});
test('solar energy does not derive flows from power values that overflow during conversion', () => {
  for (const key of ['grid', 'battery']) {
    const candidate = { readings: { pv: source('PV', 'power'), [key]: source('Meter', 'power') },
      sections: [], powerUnit: 'kW' };
    const snapshot = data({ PV: { power: '1' }, Meter: { power: '1e308' } });
    const model = solarEnergyModel(candidate, snapshot);
    assert.equal(model.values.home, null);
    assert.deepEqual(model.flows, {});
  }
  const candidate = { readings: { pv: source('PV', 'power'), grid: source('Grid', 'power') }, sections: [] };
  const model = solarEnergyModel(candidate, data({ PV: { power: '1e308' }, Grid: { power: '-1e308' } }));
  assert.equal(model.values.home, null);
  assert.deepEqual(model.flows, {});
});

test('both solar models require an assigned, available home reading even with legacy derivation enabled', () => {
  for (const modelOf of [solarEnergyModel, computeModel]) {
    for (const deriveHome of [undefined, false, true]) {
      for (const legacy of [false, true]) {
        if (legacy && modelOf === solarEnergyModel) continue;
        const candidate = { device: 'PV', deriveHome, sections: [],
          readings: legacy ? { pv: 'power' } : { pv: source('PV', 'power') } };
        const original = JSON.stringify(candidate);
        const snapshot = data({ PV: { power: '123', load: '45' } });
        const missing = modelOf(candidate, snapshot);
        assert.equal(missing.values.home, null);
        if (missing.edges) assert.ok(missing.edges.every(edge => edge.power === 0));
        else assert.deepEqual(missing.flows, {});
        candidate.readings.home = legacy ? 'load' : source('PV', 'load');
        assert.equal(modelOf(candidate, snapshot).values.home, 45, 'assigned home reading is not overwritten');
        for (const value of [undefined, '', 'unknown']) {
          snapshot.get('PV')[0].readings.load = value;
          assert.equal(modelOf(candidate, snapshot).values.home, null, 'unavailable home never falls back to PV');
        }
        snapshot.get('PV')[0].readings.load = '0';
        assert.equal(modelOf(candidate, snapshot).values.home, 0, 'a real zero is still a valid reading');
        delete candidate.readings.home;
        assert.equal(JSON.stringify(candidate), original);
      }
    }
  }
});
