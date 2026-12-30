import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.HTMLElement = class {};
globalThis.customElements = { get() { return true; } };
const { validateSolarEnergy, solarEnergyDevices, solarEnergyModel, solarNumber } = await import('../www/fhem-cms/js/solar-energy.js');
const { computeModel } = await import('../www/fhem-cms/components/cms-solarflow.js');
const { formatSolarPower, solarSourceDetails } = await import('../www/fhem-cms/js/solar-power.js');
const source = (device, reading) => ({ device, reading });
const config = { readings: { pv: source('PV', 'power'), home: source('Home', 'load'),
  grid: source('Grid', 'power'), battery: source('Battery', 'power'), soc: source('Battery', 'soc') },
sections: [{ label: 'Roof', readings: { day: source('Meter', 'day') } }] };
const data = values => new Map(Object.entries(values).map(([name, readings]) => [name, [{ name, readings }]]));
test('power formatting uses W below 1000 and kW from 1000 without modifying input', () => {
  for (const [value, expected] of [[null, ['–', '']], [0, ['0', 'W']], [999.94, ['999,9', 'W']],
    [1000, ['1', 'kW']], [1255, ['1,26', 'kW']], [-1255, ['-1,26', 'kW']]]) {
    const formatted = formatSolarPower(value);
    assert.deepEqual([formatted.value, formatted.unit], expected);
  }
});
test('both solar models animate valid mismatched readings and suppress unknown sources', () => {
  for (const [type, model] of [['fhem-solarflow', computeModel], ['fhem-solar-energy', solarEnergyModel]]) {
    const candidate = {...config, type};
    for (const [grid, battery, balance] of [['1000', '500', 'balanced'], ['1001', '500', 'unbalanced'],
      ['999', '500', 'unbalanced'], ['3000', '500', 'unbalanced'],
      ['0', '500', 'unbalanced'], [undefined, '500', 'unknown']]) {
      const snapshot = data({PV: {power: '2500'}, Home: {load: '1000'},
        Grid: {power: grid}, Battery: {power: battery}});
      const result = model(candidate, snapshot);
      assert.equal(result.balance, balance);
      if (balance === 'unknown') {
        if (result.edges) assert.ok(result.edges.every(edge => edge.power === 0));
        else assert.deepEqual(result.flows, {});
        assert.equal(result.values.pv, 2500);
      } else {
        if (result.edges) assert.ok(result.edges.some(edge => edge.power > 0));
        else assert.ok(Object.values(result.flows).some(power => power > 0));
        assert.deepEqual(result.values, {pv:2500,home:1000,grid:Number(grid),bat:500},
          'mismatched readings are never rewritten to force a balanced sum');
      }
      for (const key of ['pv', 'home']) {
        const snapshot = data({PV: {power: key === 'pv' ? '-1' : '0'},
          Home: {load: key === 'home' ? '-1' : '0'}, Grid: {power: '0'}, Battery: {power: '0'}});
        const result = model(candidate, snapshot);
        assert.equal(result.values[key], null, `${type} negative ${key} is not converted into zero`);
        assert.equal(result.balance, 'unknown');
      }
      for (const key of ['grid', 'battery']) {
        const partial = structuredClone(candidate);
        delete partial.readings[key];
        const result = model(partial, data({PV: {power: '1000'}, Home: {load: '1000'},
          Grid: {power: '0'}, Battery: {power: '0'}}));
        assert.equal(result.balance, 'unknown', `unconfigured ${key} is not treated as zero`);
        if (result.edges) assert.ok(result.edges.every(edge => edge.power === 0));
        else assert.deepEqual(result.flows, {});
      }
    }
  }
});
test('source details preserve safe raw values, source names and configured units', () => {
  const candidate = {...config, type: 'fhem-solar-energy', powerUnits: {pv: 'kW'}};
  const text = solarSourceDetails(candidate, data({PV: {power: '1,25\n<script>'}}), candidate.readings);
  assert.match(text, /PV: PV \/ power; Rohwert: 1,25<script>; eingestellte Einheit: kW/);
  assert.match(text, /Haus: Home \/ load; Rohwert: nicht verfügbar/);
});
test('solar energy validates and subscribes to all cross-device sources including yield cards', () => {
  validateSolarEnergy(config);
  validateSolarEnergy({ ...config, layoutVariant: 'classic' });
  validateSolarEnergy({ ...config, layoutVariant: 'solarflow' });
  for (const layoutVariant of ['luminous_core', 'cockpit_gauges', 'classic_hub', 'busbar_inverter']) {
    validateSolarEnergy({ ...config, layoutVariant });
  }
  assert.throws(() => validateSolarEnergy({ ...config, layoutVariant: 'unknown' }), /Darstellungsvariante/);
  validateSolarEnergy({ ...config, readingFormat: 'solarflow' });
  assert.throws(() => validateSolarEnergy({ ...config, readingFormat: 'unknown' }), /Reading-Format/);
  validateSolarEnergy({ ...config, liveVariantSwitch: true });
  assert.throws(() => validateSolarEnergy({ ...config, liveVariantSwitch: 'yes' }), /Darstellungswechsel/);
  assert.deepEqual(solarEnergyDevices(config), ['PV', 'Home', 'Grid', 'Battery', 'Meter']);
  const copy = structuredClone(config);
  copy.sections[0].readings.day.device = 'Bad;set';
  assert.throws(() => validateSolarEnergy(copy), /Ungültig/);
  assert.throws(() => validateSolarEnergy({ ...config, sections: Array(9).fill(config.sections[0]) }), /8/);
  assert.throws(() => validateSolarEnergy({ ...config, sections: [{ label: 'Blank', readings: {} }] }), /mindestens/);
  assert.throws(() => validateSolarEnergy({ ...config, threshold: 1.5 }), /Schwellwert/);
  assert.throws(() => validateSolarEnergy({ ...config, gridSign: 'bad' }), /Vorzeichen/);
  assert.throws(() => validateSolarEnergy({ ...config, batterySign: true }), /Vorzeichen/);
  for (const powerUnits of [null, [], { soc: 'W' }, { pv: 'MW' }, { grid: true }]) {
    assert.throws(() => validateSolarEnergy({ ...config, powerUnits }), /Leistungseinheit/);
  }
});
test('both solar models normalize mixed source units and explicit signs while preserving legacy formats', () => {
  const snapshot = data({ PV: { power: '1.5' }, Home: { load: '1000' },
    Grid: { power: '0.3' }, Battery: { power: '200', soc: '65' } });
  for (const type of ['fhem-solarflow', 'fhem-solar-energy']) {
    const model = type === 'fhem-solarflow' ? computeModel : solarEnergyModel;
    const candidate = { ...config, type, powerUnits: { pv: 'kW', grid: 'kW' },
      gridSign: 'import-positive', batterySign: 'discharge-positive' };
    const values = model(candidate, snapshot).values;
    assert.deepEqual(values, { pv: 1500, home: 1000, grid: -300, bat: -200 });
    const legacy = { type, device: 'Demo', readings: { pv: 'pv', home: 'home', grid: 'grid', battery: 'battery' },
      unit: 'kW', invertGrid: true, invertBattery: true };
    if (type === 'fhem-solarflow') {
      const old = model(legacy, data({ Demo: { pv: '1', home: '1', grid: '0.2', battery: '-0.3' } }));
      assert.deepEqual(old.values, { pv: 1000, home: 1000, grid: 200, bat: -300 });
    }
    const missing = data({ PV: { power: '1.5' }, Home: { load: '1000' }, Grid: { power: '0.3' } });
    const unknown = model(candidate, missing);
    assert.equal(unknown.values.bat, null);
    if (unknown.edges) assert.ok(unknown.edges.every(edge => edge.power === 0));
    else assert.deepEqual(unknown.flows, {});
  }
});
test('SolarFlow rejects malformed, mismatched and overflowing readings instead of inventing power', () => {
  const candidate = { type: 'fhem-solarflow', unit: 'W', readings: config.readings };
  for (const value of ['12broken', '12kW', 'Infinity', '1e3080', '', '<script>']) {
    const snapshot = data({ PV: { power: value }, Home: { load: '10' } });
    const result = computeModel(candidate, snapshot);
    assert.equal(result.values.pv, null, value);
    assert.ok(result.edges.every(edge => edge.power === 0), value);
  }
  const result = computeModel(candidate, data({ PV: { power: '1,5 W' }, Home: { load: '0' },
    Battery: { power: '0', soc: '65%' } }));
  assert.equal(result.values.pv, 1.5);
  assert.equal(result.soc, 65);
  const overflow = computeModel({ ...candidate, powerUnits: { pv: 'kW' } },
    data({ PV: { power: '1e308' }, Home: { load: '0' } }));
  assert.equal(overflow.values.pv, null);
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
  for (const [type, model] of [['fhem-solar-energy', solarEnergyModel], ['fhem-solarflow', computeModel]]) {
    for (const gridSign of ['export-positive', 'import-positive']) {
      for (const batterySign of ['charge-positive', 'discharge-positive']) {
        for (const power of [-1.25, 0, 1.25]) {
          const candidate = {...config, type, powerUnits: {grid: 'kW', battery: 'W'}, gridSign, batterySign};
          const snapshot = data({PV: {power: '0'}, Home: {load: '1000'},
            Grid: {power: String(power)}, Battery: {power: String(power * 1000)}});
          const values = model(candidate, snapshot).values;
          const scaled = power * 1000;
          assert.equal(values.grid, gridSign === 'import-positive' ? -scaled || 0 : scaled);
          assert.equal(values.bat, batterySign === 'discharge-positive' ? -scaled || 0 : scaled);
        }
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
