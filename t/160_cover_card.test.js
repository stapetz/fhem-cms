import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coverActionCommands, coverOffline, coverPosition, coverPositionCommands, coverValueAllowed }
  from '../www/fhem-cms/js/cover-widget.js';

test('cover commands require explicit compatible FHEM offers', () => {
  const sets = 'up down stop dangerous move:noArg pct:slider,0,1,100 mode:auto,manual invalid;command:noArg';
  assert.deepEqual(coverActionCommands(sets), ['up', 'down', 'stop', 'move']);
  assert.deepEqual(coverPositionCommands(sets), [{command:'pct',min:0,step:1,max:100}]);
  assert.deepEqual(coverPositionCommands('pct:slider,0.0,0.50,100.0'), [{command:'pct',min:0,step:0.5,max:100}]);
  for (const invalid of ['pct:slider,0,0,100', 'pct:slider,0,1,10001', 'pct:slider,0,1,100;bad']) {
    assert.deepEqual(coverPositionCommands(invalid), []);
  }
});

test('cover positions and steps never use partial, invalid or unavailable values', () => {
  const device = {sets:'pct:slider,0,0.5,100', readings:{position:'25 %'}};
  const current = coverPosition(device, 'position', 'pct');
  assert.equal(current.value, 25);
  assert.equal(coverValueAllowed(25.5, current.range), true);
  for (const value of [-1, 100.5, 25.25, NaN, '25']) assert.equal(Boolean(coverValueAllowed(value, current.range)), false);
  for (const value of ['', '25 W', '1e2', '101', 'unknown']) {
    assert.equal(coverPosition({...device,readings:{position:value}}, 'position', 'pct'), null);
  }
  assert.equal(coverPosition(device, 'missing', 'pct'), null);
  assert.equal(coverPosition(device, 'position', 'missing'), null);
  assert.equal(coverOffline({readings:{reachable:0}}), true);
  assert.equal(coverOffline({readings:{Activity:'DEAD'}}), true);
  assert.equal(coverOffline({readings:{state:'off'}}), false);
});