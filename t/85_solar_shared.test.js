import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeFlows } from '../www/fhem-cms/js/solar-power.js';
import { solarEnergyModel } from '../www/fhem-cms/js/solar-energy.js';

test('shared flow calculation preserves supply priority and directions', () => {
  assert.deepEqual(computeFlows({ pv: 3000, home: 1000, bat: 500, grid: 1500 }),
    { 'pv>home': 1000, 'pv>bat': 500, 'pv>grid': 1500 });
  assert.deepEqual(computeFlows({ pv: 200, home: 1000, bat: -300, grid: -500 }),
    { 'pv>home': 200, 'bat>home': 300, 'grid>home': 500 });
  assert.deepEqual(computeFlows({ pv: 0, home: 0, bat: 0, grid: 0 }), {});
});

test('solar energy model can run independently of the SolarFlow custom element and DOM', () => {
  const readings = Object.fromEntries(['pv', 'home', 'grid', 'battery'].map(key =>
    [key, { device: 'Demo', reading: key }]));
  const snapshots = new Map([['Demo', [{ readings: { pv: '3000', home: '1000', grid: '1500', battery: '500' } }]]]);
  assert.deepEqual(solarEnergyModel({ readings }, snapshots).flows,
    { 'pv>home': 1000, 'pv>bat': 500, 'pv>grid': 1500 });
});
