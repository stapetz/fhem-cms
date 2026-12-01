import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  lightCommandSupports,
  isConfigurableLightDevice,
  lightConfigDefaults,
  lightNumericRange,
  lightPowerOffer,
  lightPresetOptions,
  lightSetOffers,
  lightValueOnStep,
  suggestedLightWidget,
} from '../www/fhem-cms/js/light-widget.js';
import { deviceWidgetSuggestions } from '../www/fhem-cms/js/device-widget-suggestions.js';

const sets = 'on:noArg off:noArg rgb:colorpicker,RGB brightness:colorpicker,BRI,0,1,255 '
  + 'color_temp:colorpicker,CT,153,1,500 preset:selectnumbers,0,1,15,0,lin '
  + 'effect:select,Solid,Blink,Breathe';
const device = {
  name: 'dummy_RGBCCT_Test',
  type: 'dummy',
  readings: {state: 'off', brightness: '128', rgb: 'FCFFE3', color_temp: '300', preset: '2'},
  sets,
};

test('light widget parses only safe, supported FHEM set offers', () => {
  const offers = lightSetOffers(sets);
  assert.deepEqual(lightNumericRange(offers, 'brightness', 'brightness'), {min: 0, step: 1, max: 255});
  assert.deepEqual(lightNumericRange(offers, 'color_temp', 'colorTemp'), {min: 153, step: 1, max: 500});
  assert.equal(lightNumericRange(offers, 'color_temp', 'brightness'), null);
  assert.equal(lightCommandSupports(offers, 'rgb', 'rgb'), true);
  assert.equal(lightCommandSupports(offers, 'on', 'rgb'), false);
  assert.deepEqual(lightPresetOptions(offers, 'preset'), Array.from({length: 16}, (_, index) => String(index)));
  assert.deepEqual(lightPresetOptions(offers, 'effect'), ['Solid', 'Blink', 'Breathe']);
  assert.deepEqual(lightPresetOptions(lightSetOffers('effect:Solid,Blink,Breathe'), 'effect'),
    ['Solid', 'Blink', 'Breathe']);
  const decimalRange = lightNumericRange(lightSetOffers('brightness:slider,0,0.1,1'), 'brightness', 'brightness');
  assert.deepEqual(decimalRange, {min: 0, step: 0.1, max: 1});
  assert.equal(lightValueOnStep(0.3, decimalRange), true);
  assert.equal(lightValueOnStep(0.35, decimalRange), false);
  assert.deepEqual(lightPresetOptions(lightSetOffers('many:selectnumbers,0,1,100'), 'many'), []);
  assert.deepEqual(lightSetOffers('bad;command:noArg'), []);
});

test('manual light configuration accepts nonstandard status and power names', () => {
  const configurable = {
    name: 'custom_lamp',
    readings: {power_state: 'standby', brightness: '20'},
    sets: 'enable:noArg disable:noArg brightness:slider,0,1,100',
  };
  assert.equal(isConfigurableLightDevice(configurable), true);
  assert.deepEqual(lightConfigDefaults(configurable), {
    type: 'fhem-light',
    device: 'custom_lamp',
    reading: 'power_state',
    on: 'enable',
    off: 'disable',
    onValue: 'on',
    offValue: 'off',
    controls: {},
  });
  assert.equal(isConfigurableLightDevice({...configurable, sets: 'toggle:noArg'}), false);
});

test('Shelly 1 bare on/off commands are recognised without accepting arbitrary bare commands', () => {
  const shelly = {name: 'Shelly_test', type: 'Shelly', readings: {state: 'off', relay: 'off'},
    sets: 'config interval password reboot:noArg on off toggle on-for-timer off-for-timer input:momentary,toggle'};
  assert.equal(isConfigurableLightDevice(shelly), true);
  const suggested = suggestedLightWidget(shelly);
  assert.equal(suggested?.on, 'on');
  assert.equal(suggested?.off, 'off');
  assert.equal(deviceWidgetSuggestions(shelly).has('fhem-light'), true);
  assert.equal(isConfigurableLightDevice({...shelly, sets: 'config interval password'}), false);
  assert.equal(suggestedLightWidget({...shelly, sets: 'on:slider,0,1,100 off'}), null);
  assert.deepEqual(lightSetOffers('on: off: on-for-timer toggle enable:noArg').filter(lightPowerOffer)
    .map(item => item.command), ['enable']);
});

test('light suggestions require explicit state and matching set capabilities', () => {
  const suggested = suggestedLightWidget(device);
  assert.deepEqual(suggested, {
    type: 'fhem-light',
    device: 'dummy_RGBCCT_Test',
    reading: 'state',
    on: 'on',
    off: 'off',
    onValue: 'on',
    offValue: 'off',
    controls: {
      brightness: {reading: 'brightness', command: 'brightness'},
      rgb: {reading: 'rgb', command: 'rgb'},
      colorTemp: {reading: 'color_temp', command: 'color_temp'},
      preset: {reading: 'preset', command: 'preset'},
    },
  });
  assert.equal(deviceWidgetSuggestions(device).has('fhem-light'), true);
  assert.equal(suggestedLightWidget({...device, readings: {...device.readings, state: 'unknown'}}), null);
  const warmWhite = {
    ...device, name: 'warm_white', readings: {state: 'off', brightness: '200', color_temp: '300'},
    sets: 'on:noArg off:noArg brightness:colorpicker,BRI,1,5,254 color_temp:colorpicker,CT,160,10,500',
  };
  const whiteSuggestion = suggestedLightWidget(warmWhite);
  assert.deepEqual(Object.keys(whiteSuggestion.controls), ['brightness', 'colorTemp']);
});
