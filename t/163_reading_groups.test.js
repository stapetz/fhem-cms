import assert from 'node:assert/strict';
import test from 'node:test';
import { batteryValue, discoverBatteries } from '../www/fhem-cms/js/reading-groups.js';

test('battery discovery preserves uncertain values and validates percentages', () => {
  assert.deepEqual(batteryValue('ok', 'battery'), {text:'OK',level:'good'});
  assert.deepEqual(batteryValue('nicht ok', 'battery'), {text:'Batterie nicht OK',level:'low'});
  assert.deepEqual(batteryValue('48', 'batteryPercent'), {text:'48 %',level:'medium'});
  assert.deepEqual(batteryValue('9 %', 'battery'), {text:'9 %',level:'low'});
  assert.deepEqual(batteryValue('3.1', 'battery'), {text:'Unbekannt',level:'unknown'});
  assert.equal(discoverBatteries([{name:'Voltage',readings:{batteryVoltage:'3.1 V'}}])[0].level, 'unknown');
  assert.deepEqual(batteryValue('101 %', 'battery'), {text:'Unbekannt',level:'unknown'});
  const devices = [{name:'Sensor',alias:'Büro',readings:{battery:'ok',batteryPercent:'75'}},
    {name:'Unsafe;name',readings:{battery:'ok'}}, {name:'Missing',readings:{state:'on'}}];
  assert.deepEqual(discoverBatteries(devices), [{device:'Sensor',label:'Büro',room:'',reading:'batteryPercent',text:'75 %',level:'good'}]);
});
