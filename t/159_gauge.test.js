import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gaugeReading, validateGauge } from '../www/fhem-cms/js/gauge.js';
import { pinReadingValues } from '../www/fhem-cms/js/pin-readings.js';

test('gauge parses numeric readings and clamps only the visual fraction', () => {
  assert.deepEqual(gaugeReading('-12,5', -20, 20), {value:-12.5, fraction:.1875});
  assert.deepEqual(gaugeReading('150%', 0, 100), {value:150, fraction:1});
  assert.deepEqual(gaugeReading('-5', 0, 100), {value:-5, fraction:0});
  for (const raw of [null, '', '12 W', 'NaN', 'Infinity', '1e500', {}, '12;set']) {
    assert.equal(gaugeReading(raw, 0, 100), null);
  }
  assert.equal(gaugeReading('12', 1, 1), null);
});

test('gauge config rejects invalid ranges, colors and styles', () => {
  const config = {min:-20,max:80,colorStart:'#0a84ff',colorEnd:'#30d158',style:'bar'};
  assert.doesNotThrow(() => validateGauge(config));
  assert.doesNotThrow(() => validateGauge({...config,style:'semicircle'}));
  for (const change of [{min:80},{min:NaN},{max:Infinity},{min:-1000000001},
    {colorStart:'red'},{colorEnd:'#fff'},{style:'knob'}]) {
    assert.throws(() => validateGauge({...config,...change}));
  }
});

test('pin output preserves numeric gauge semantics and configured unit', () => {
  const widget = {type:'fhem-gauge',device:'Sensor',reading:'value',unit:'W',min:0,max:100};
  const values = raw => pinReadingValues(widget, new Map([['Sensor',[{name:'Sensor',readings:{value:raw}}]]]));
  assert.deepEqual(values('150'), [{value:'150',unit:'W'}]);
  assert.deepEqual(values('invalid'), [{value:'–',unit:''}]);
});
