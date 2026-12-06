import assert from 'node:assert/strict';
import test from 'node:test';
import { batteryValue, discoverBatteries, discoverReadingGroups } from '../www/fhem-cms/js/reading-groups.js';

test('battery discovery preserves uncertain values and validates percentages', () => {
  assert.deepEqual(batteryValue('ok', 'battery'), {text:'OK',level:'good'});
  assert.deepEqual(batteryValue('nicht ok', 'battery'), {text:'Batterie nicht OK',level:'low'});
  assert.deepEqual(batteryValue('48', 'batteryPercent'), {text:'48 %',level:'medium'});
  assert.deepEqual(batteryValue('12 %', 'batterySOC'), {text:'12 %',level:'low'});
  assert.deepEqual(batteryValue('9 %', 'battery'), {text:'9 %',level:'low'});
  assert.deepEqual(batteryValue('3.1', 'battery'), {text:'Unbekannt',level:'unknown'});
  assert.equal(discoverBatteries([{name:'Voltage',readings:{batteryVoltage:'3.1 V'}}])[0].level, 'unknown');
  assert.deepEqual(batteryValue('101 %', 'battery'), {text:'Unbekannt',level:'unknown'});
  const devices = [{name:'Sensor',alias:'Büro',readings:{battery:'ok',batteryPercent:'75'}},
    {name:'Unsafe;name',readings:{battery:'ok'}}, {name:'Missing',readings:{state:'on'}}];
  assert.deepEqual(discoverBatteries(devices), [{device:'Sensor',label:'Büro',room:'',reading:'batteryPercent',text:'75 %',level:'good'}]);
});

test('reading groups use only explicit known reading names', () => {
  const devices = [{name:'Room',alias:'Küche',room:'Wohnung',readings:{temperature:'21.3',humidity:'48',day:'3'}},
    {name:'PV',readings:{power_pv:'1.2 kW',energy_pv:'8.2'}}, {name:'Other',readings:{power:'42',day:'5'}}];
  const climate = discoverReadingGroups(devices, 'temperature');
  assert.equal(climate.length, 1);
  assert.deepEqual(climate[0].values.map(value => [value.reading,value.value,value.unit]),
    [['temperature','21.3','°C'],['humidity','48','%']]);
  const solar = discoverReadingGroups(devices, 'solar');
  assert.equal(solar.length, 1);
  assert.deepEqual(solar[0].values.map(value => value.reading), ['power_pv','energy_pv']);
  assert.deepEqual(solar[0].values.map(value => value.unit), ['kW','']);
  assert.equal(discoverReadingGroups([{name:'PV',readings:{energy_pv:'4 kW'}}], 'solar')[0].values[0].unit, '');
  assert.throws(() => discoverReadingGroups(devices, 'other'), /Gruppenauswahl/);
});