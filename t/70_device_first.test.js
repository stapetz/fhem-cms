import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deviceWidgetSuggestions } from '../www/fhem-cms/js/device-widget-suggestions.js';
import { sliderCommands, sliderManualCommands, sliderRangeAllowed, sliderValueNumber, validSliderRange } from '../www/fhem-cms/js/slider-commands.js';
import { contactStatus } from '../www/fhem-cms/js/contact-status.js';
import { batteryStatus } from '../www/fhem-cms/js/battery-status.js';
import { climateValue } from '../www/fhem-cms/js/climate-values.js';
import { deviceStatus } from '../www/fhem-cms/js/device-status.js';

test('device status uses only explicit availability readings and unambiguous values', () => {
  for (const value of ['alive','ONLINE','connected','reachable']) assert.equal(deviceStatus(value), 'Erreichbar');
  for (const value of ['dead','OFFLINE','disconnected','unreachable']) assert.equal(deviceStatus(value), 'Nicht erreichbar');
  for (const value of ['on','off','ok','1',null]) assert.equal(deviceStatus(value), 'Unbekannt');
  assert.equal(deviceWidgetSuggestions({name:'Demo',readings:{Activity:'alive'}})
    .get('device-status-card').reading, 'Activity');
  assert.equal(deviceWidgetSuggestions({name:'Demo',readings:{state:'online'}}).has('device-status-card'), false);
});

test('climate suggestions require temperature and humidity readings and validate values', () => {
  const choice = deviceWidgetSuggestions({name:'Room', readings:{temperature:'21.2', humidity:'48'}}).get('climate-card');
  assert.equal(choice.reading, 'temperature');
  assert.equal(choice.humidityReading, 'humidity');
  assert.equal(deviceWidgetSuggestions({name:'Room', readings:{'measured-temp':'19',humidity:'48'}})
    .get('climate-card').reading, 'measured-temp');
  assert.equal(deviceWidgetSuggestions({name:'Room', readings:{temperature:'21'}}).has('climate-card'), false);
  for (const [value, kind, expected] of [['-3.5','temperature','-3.5'],['0','humidity','0'],
    ['100','humidity','100'], ['101','humidity','–'], ['-1','humidity','–'],
    ['20 C','temperature','–'], [null,'temperature','–']]) assert.equal(climateValue(value, kind), expected);
});

test('battery states avoid treating ambiguous voltages as percentages', () => {
  for (const [value, reading, expected] of [
    ['ok', 'battery', 'Batterie in Ordnung'], ['LOW', 'batteryState', 'Batterie niedrig'],
    ['19', 'batteryPercent', '19 % · Batterie niedrig'], ['75%', 'battery', '75 %'],
    ['2.8', 'battery', 'Unbekannt'], ['2.8', 'batteryLevel', 'Unbekannt'],
    ['101', 'batteryPercent', 'Unbekannt'], ['-1%', 'batteryPercent', 'Unbekannt'],
    [null, 'battery', 'Unbekannt'], ['1e2', 'batteryPercent', 'Unbekannt'],
  ]) assert.equal(batteryStatus(value, reading), expected);
  assert.equal(deviceWidgetSuggestions({name:'Contact', readings:{battery:'ok'}}).get('battery-card').reading, 'battery');
  assert.equal(deviceWidgetSuggestions({name:'Contact', readings:{battery:'2.8'}}).has('battery-card'), false);
});

test('contact recognition is read-only and conservative for ambiguous values and devices', () => {
  for (const value of ['open', 'OPENED', 'offen', 'Geöffnet', 'auf']) assert.equal(contactStatus(value), 'open');
  for (const value of ['closed', 'CLOSE', 'geschlossen', 'zu']) assert.equal(contactStatus(value), 'closed');
  for (const value of ['', 'on', 'off', '0', '1', null, {}, 'tilted']) assert.equal(contactStatus(value), 'unknown');
  assert.equal(contactStatus('on', 'on', 'off'), 'open');
  assert.equal(contactStatus('off', 'on', 'off'), 'closed');
  assert.equal(contactStatus('off', 'off', 'OFF'), 'unknown');
  assert.equal(deviceWidgetSuggestions({name:'Door', readings:{contact:'closed'}}).get('contact-card').reading, 'contact');
  assert.equal(deviceWidgetSuggestions({name:'Blind', readings:{state:'open'}}).has('contact-card'), false);
  assert.equal(deviceWidgetSuggestions({name:'Switch', readings:{state:'off'}}).has('contact-card'), false);
  assert.equal(deviceWidgetSuggestions({name:'Window', type:'WindowContact', readings:{state:'open'}})
    .get('contact-card').reading, 'state');
  assert.equal(deviceWidgetSuggestions({name:'Bad', readings:{'bad;contact':'open'}}).has('contact-card'), false);
});

test('device-first suggestions require actual capabilities rather than a device type allowlist', () => {
  const thermometer = { name: 'Sensor', type: 'Unknown', readings: { temperature: '21.5' }, sets: '' };
  const choices = deviceWidgetSuggestions(thermometer);
  assert.deepEqual([...choices.keys()], ['fhem-value', 'fhem-icon', 'fhem-table', 'text', 'fhem-html']);
  assert.equal(choices.get('fhem-value').reading, 'temperature');
  assert.equal(choices.get('text').html, '<p>{{Sensor:temperature}}</p>');
  assert.deepEqual(choices.get('fhem-html').devices, ['Sensor']);
  for (const type of ['thermostat', 'fhem-solarflow', 'fhem-slider', 'fhem-switch', 'fhem-chart', 'fhem-clock', 'fhem-link']) {
    assert.equal(choices.has(type), false, `${type} is not a thermometer capability`);
  }
  assert.equal(thermometer.readings.temperature, '21.5');
});

test('all devices offer text and HTML; unsafe devices and readings are not embedded', () => {
  assert.deepEqual([...deviceWidgetSuggestions({ name: 'Empty', readings: {} }).keys()], ['text', 'fhem-html']);
  const choices = deviceWidgetSuggestions({ name: 'Safe', alias: '<b>Label</b>', readings: { 'bad;reading': '1' } });
  assert.equal(choices.get('text').html, '');
  assert.throws(() => deviceWidgetSuggestions({ name: 'bad;name' }), /Ungültig/);
});

test('commands, logged numeric readings and specific device capabilities seed standard dialogs', () => {
  const device = { name: 'Light', readings: { state: 'off', pct: '50', temperature: '20' },
    sets: 'on:noArg off:noArg toggle:noArg pct:slider,0,1,100' };
  const choices = deviceWidgetSuggestions(device, [], { source: 'dblog', readings: ['temperature', 'state'] });
  assert.equal(choices.get('fhem-button').command, 'toggle');
  assert.equal(choices.get('fhem-switch').on, 'on');
  assert.equal(choices.get('light-card').variant, 'light');
  assert.equal(choices.get('fhem-slider').command, 'pct');
  assert.equal(choices.get('fhem-slider').reading, 'pct');
  assert.equal(choices.get('fhem-chart').reading, 'temperature');
  assert.equal(choices.get('fhem-chart').source, 'dblog');
  assert.equal(deviceWidgetSuggestions(device, [], { source: 'filelog', readings: ['state'] }).has('fhem-chart'), false);
  assert.equal(deviceWidgetSuggestions({...device, sets:'on:noArg'}).has('light-card'), false);
  assert.equal(deviceWidgetSuggestions({ name: 'Calls', type: 'FB_CALLLIST' }).has('fhem-calllist'), true);
  assert.equal(deviceWidgetSuggestions({ name: 'Other', type: 'notify' }).has('fhem-calllist'), false);
});

test('thermostat channels and PV readings reuse existing wizard capability recognition', () => {
  const parent = { name: 'Heating', readings: {} };
  const channel = { name: 'Heating_Climate', parent: 'Heating', readings: { temperature: '21', 'desired-temp': '22' },
    sets: 'desired-temp:slider,4.5,0.5,30' };
  const choices = deviceWidgetSuggestions(parent, [parent, channel]);
  assert.equal(choices.get('thermostat').device, channel.name);
  assert.equal(choices.get('thermostat').readings.target, 'desired-temp');
  assert.equal(deviceWidgetSuggestions({ ...channel, sets: '' }).has('thermostat'), false);
  const solar = deviceWidgetSuggestions({ name: 'PV', type: 'SolaxModbus',
    readings: { pv_total_power: '1200', batterySOC: '60' } }).get('fhem-solar-energy');
  assert.deepEqual(solar.readings.pv, { device: 'PV', reading: 'pv_total_power' });
  assert.notEqual(solar.deriveHome, true);
});

test('HMCCU and other thermostat readings are recognized only with a usable temperature command', () => {
  const hmccu = { name:'Heating', type:'HMCCUCHN', readings: {
    ACTUAL_TEMPERATURE:'20', SET_TEMPERATURE:'21', VALVE_STATE:'3', CONTROL_MODE:'MANU-MODE', BATTERY_STATE:'2.9',
  }, sets:'off:noArg on:noArg desired-temp boost:off,on auto:noArg manu' };
  assert.deepEqual(deviceWidgetSuggestions(hmccu).get('thermostat').readings, {
    actual:'ACTUAL_TEMPERATURE', target:'SET_TEMPERATURE', valve:'VALVE_STATE', mode:'CONTROL_MODE', battery:'BATTERY_STATE',
  });
  assert.equal(deviceWidgetSuggestions({...hmccu, sets:'desired-temp:noArg'}).has('thermostat'), false);
  assert.equal(deviceWidgetSuggestions({...hmccu, sets:'desired-temp:noArg,5'}).has('thermostat'), false);
  assert.equal(deviceWidgetSuggestions({...hmccu, sets:'desired-temp:on,off'}).has('thermostat'), false);
  assert.equal(deviceWidgetSuggestions({...hmccu, type:'Unknown'}).has('thermostat'), false);
  const generic = { name:'Other', readings:{measuredTemperature:'19',desiredTemperature:'20'},
    sets:'desiredTemperature:slider,5,0.5,30' };
  assert.equal(deviceWidgetSuggestions(generic).get('thermostat').readings.actual, 'measuredTemperature');
});

test('DOIF thermostat detection uses an unambiguous measured temperature and numeric command', () => {
  const device = {name:'Heat', type:'DOIF', readings:{e_Room_temperature:'20.7', desired:'21'},
    sets:'desired:17,18,19,20,20.5,21,21.5,22,22.5,23'};
  assert.deepEqual(deviceWidgetSuggestions(device).get('thermostat').readings,
    {actual:'e_Room_temperature', target:'desired'});
  assert.equal(deviceWidgetSuggestions({...device, readings:{...device.readings, e_Hall_temperature:'18'}})
    .has('thermostat'), false);
  assert.equal(deviceWidgetSuggestions({...device, sets:'desired:noArg'}).has('thermostat'), false);
  assert.equal(deviceWidgetSuggestions({...device, sets:'desired:noArg,20'}).has('thermostat'), false);
  assert.equal(deviceWidgetSuggestions({...device, sets:'desired:17,20.25,23'}).has('thermostat'), false);
});

test('shared slider detection preserves signed ranges and rejects malformed or unsafe commands', () => {
  assert.deepEqual(sliderCommands('level:slider,-5,0.5,5'), [{ command: 'level', min: -5, step: 0.5, max: 5 }]);
  for (const sets of [null, 'bad;cmd:slider,0,1,100', 'level:slider,0,0,100', 'level:slider,0,1,10001']) {
    assert.deepEqual(sliderCommands(sets), []);
  }
});

test('MAX mixed mode and numeric options expose only a regular numeric slider range', () => {
  const temperatureOptions = ['eco', 'comfort', 'boost', 'auto', 'off',
    ...Array.from({length:51}, (_, index) => (5 + index / 2).toFixed(1)), 'on'].join(',');
  assert.deepEqual(sliderCommands(`desiredTemperature:${temperatureOptions} mode:auto,manual`),
    [{command:'desiredTemperature', min:5, step:0.5, max:30}]);
  assert.deepEqual(sliderCommands('desiredTemperature:5,5.5,6.25,7'), []);
});

test('manual slider commands and numeric readings require safe unambiguous input', () => {
  assert.deepEqual(sliderManualCommands('gridExportLimitWrite level:textField stop:noArg mode:on,off bad;command'),
    ['gridExportLimitWrite', 'level']);
  for (const [input, expected] of [['4300 W', 4300], ['12 %', 12], ['-1,5 A', -1.5], ['0', 0],
    ['not numeric', null], ['1 2', null], ['1e6', null]]) assert.equal(sliderValueNumber(input), expected);
  assert.equal(validSliderRange({min: 0, max: 5000, step: 1}), true);
  for (const range of [{min: 0, max: 5000, step: 0}, {min: 0, max: 5000, step: 0.1},
    {min: 0, max: Infinity, step: 1}, {min: '0', max: 5000, step: 1}]) assert.equal(validSliderRange(range), false);
  const large = 'gridExportLimitWrite:slider,0,1,60000';
  assert.deepEqual(sliderManualCommands(large), ['gridExportLimitWrite']);
  assert.equal(sliderRangeAllowed({min: 0, max: 5000, step: 1}, large, 'gridExportLimitWrite'), true);
  for (const range of [{min: -1, max: 5000, step: 1}, {min: 0, max: 60001, step: 10},
    {min: 0, max: 5000, step: 1.5}, {min: 0, max: 0.000001, step: 0.00000001}]) {
    assert.equal(sliderRangeAllowed(range, large, 'gridExportLimitWrite'), false);
  }
});

test('power-meter channels on parent devices offer the current solar widget', () => {
  const parent = { name: 'Plug', type: 'Unknown', readings: {} };
  const channel = { name: 'Plug_Meter', parent: parent.name, readings: { apower: '300' } };
  const choices = deviceWidgetSuggestions(parent, [parent, channel]);
  assert.deepEqual(choices.get('fhem-solar-energy').readings.pv, { device: channel.name, reading: 'apower' });
  assert.equal(choices.has('fhem-solarflow'), false);
});

test('discrete set lists offer selection controls without inventing slider capabilities', () => {
  const choices = deviceWidgetSuggestions({ name: 'Mode', readings: { mode: 'eco' },
    sets: 'mode:auto,eco,boost desired:slider,5,0.5,30' });
  assert.deepEqual(choices.get('fhem-select'),
    { title: 'Mode', device: 'Mode', command: 'mode', reading: 'mode', mode: 'dropdown' });
  assert.equal(deviceWidgetSuggestions({ name: 'Mode', sets: 'on:noArg level:slider,0,1,100' }).has('fhem-select'), false);
  assert.equal(deviceWidgetSuggestions({ name: 'Mode', sets: 'mode:auto,eco;bad' }).has('fhem-select'), false);
});

test('sensor maintenance and generic set syntax are not everyday actuator capabilities', () => {
  for (const sets of ['replaceBatteryForSec', 'wakeUp:noArg factoryReset:noArg',
    'getConfig:noArg clear:noArg regSet:foo,bar maintenance:slider,0,1,100']) {
    const choices = deviceWidgetSuggestions({ name: 'Sensor', type: 'LaCrosse',
      readings: { temperature: '6.3', humidity: '90', state: 'T: 6.3 H: 90' }, sets });
    for (const type of ['fhem-button', 'fhem-switch', 'fhem-slider', 'fhem-select', 'thermostat']) {
      assert.equal(choices.has(type), false, `${sets} must not suggest ${type}`);
    }
  }
  const choices = deviceWidgetSuggestions({ name: 'Sensor', readings: { temperature: '20', state: 'T: 20' },
    sets: 'on:noArg off:noArg' });
  assert.equal(choices.has('fhem-switch'), false, 'measurement state is not a switch state');
  assert.equal(deviceWidgetSuggestions({ name: 'Blind', readings: { pct: '40' },
    sets: 'up:noArg down:noArg stop:noArg pct:slider,0,1,100' }).has('fhem-slider'), true);
  assert.equal(deviceWidgetSuggestions({ name: 'Light', readings: { state: 'on' },
    sets: 'on off toggle' }).has('fhem-switch'), true);
  assert.equal(deviceWidgetSuggestions({ name: 'Light', readings: { pct: '40' },
    sets: 'maintenance:slider,0,1,100' }).has('fhem-slider'), false);
  assert.equal(deviceWidgetSuggestions({ name: 'Light', readings: { pct: '40' },
    sets: 'dim:slider,0,1,100' }).get('fhem-slider').reading, 'pct');
});
