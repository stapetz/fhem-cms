import assert from 'node:assert/strict';
import { test } from 'node:test';
import { automaticWidgetIcon, isAutomaticIconUrl } from '../www/fhem-cms/js/automatic-widget-icon.js';

const card = variant => ({type:'smart-card', variant, reading:'state'});
const icon = (variant, value, reading = 'state') => automaticWidgetIcon({...card(variant), reading}, value);

test('contact icons reflect explicit mappings and unknown states', () => {
  const open = icon('contact', 'open');
  const closed = icon('contact', 'closed');
  const unknown = icon('contact', 'off');
  assert.equal(new Set([open, closed, unknown]).size, 3);
  assert.equal(automaticWidgetIcon({...card('contact'),openValue:'off'}, 'off'), open);
  assert.equal(icon('contact', null), unknown);
  assert.equal(automaticWidgetIcon({type:'fhem-value',reading:'contact'}, 'open'), open);
  assert.equal(automaticWidgetIcon({type:'smart-card',variant:'sensor',reading:'contact'}, 'open'), open);
  assert.equal(automaticWidgetIcon(card('contact'), 'open', name => `/fhem/icons/${name}`),
    '/fhem/icons/fts_window_1w_open');
  assert.equal(automaticWidgetIcon(card('contact'), 'closed', name => `/fhem/icons/${name}`),
    '/fhem/icons/fts_window_1w');
  assert.equal(automaticWidgetIcon(card('contact'), 'unknown', name => `/fhem/icons/${name}`), unknown);
});

test('battery levels are distinct without guessing voltage or invalid values', () => {
  const levels = ['10', '40', '90'].map(value => icon('battery', value, 'batteryPercent'));
  assert.equal(new Set(levels).size, 3);
  assert.equal(icon('battery', 'low'), levels[0]);
  assert.equal(icon('battery', 'ok'), levels[2]);
  assert.equal(icon('battery', '20', 'batteryPercent'), levels[0]);
  assert.equal(icon('battery', '21', 'batteryPercent'), levels[1]);
  assert.equal(icon('battery', '60', 'batteryPercent'), levels[1]);
  assert.equal(icon('battery', '61', 'batteryPercent'), levels[2]);
  const unknown = icon('battery', '2.7', 'batteryLevel');
  assert(!levels.includes(unknown));
  assert.equal(icon('battery', '101%', 'battery'), unknown);
  assert.equal(automaticWidgetIcon({type:'fhem-value',reading:'batteryPercent'}, '10'), levels[0]);
});

test('climate icons follow validated numeric ranges and unknown values', () => {
  const temperatures = ['-5', '20', '30'].map(value => icon('climate', value));
  assert.equal(new Set(temperatures).size, 3);
  assert.equal(icon('climate', '15'), temperatures[1]);
  assert.equal(icon('climate', '25'), temperatures[2]);
  const humidity = ['10', '50', '80'].map(value => automaticWidgetIcon({type:'fhem-value',reading:'humidity'}, value));
  assert.equal(new Set(humidity).size, 3);
  assert.equal(automaticWidgetIcon({type:'fhem-value',reading:'humidity'}, '30'), humidity[1]);
  assert.equal(automaticWidgetIcon({type:'fhem-value',reading:'humidity'}, '60'), humidity[1]);
  assert.equal(automaticWidgetIcon({type:'fhem-value',reading:'humidity'}, '101'), icon('climate', null));
  assert.equal(automaticWidgetIcon({type:'fhem-value',reading:'temperature',unit:'K'}, '300'),
    automaticWidgetIcon({type:'fhem-value',reading:'temperature',unit:'K'}, '200'));
  assert.equal(automaticWidgetIcon({type:'fhem-value',reading:'anything'}, 'open'), '');
});

test('device and switch icons distinguish valid states and do not accept injected SVG', () => {
  assert.equal(new Set(['online', 'offline', 'on'].map(value => icon('device-status', value))).size, 3);
  assert.equal(icon('device-status', 'opened'), icon('contact', 'open'));
  assert.equal(icon('device-status', 'closed'), icon('contact', 'closed'));
  const widget = {type:'fhem-switch',on:'on',off:'off'};
  const icons = ['on', 'off', null].map(value => automaticWidgetIcon(widget, value));
  assert.equal(new Set(icons).size, 3);
  assert(icons.every(isAutomaticIconUrl));
  assert.equal(isAutomaticIconUrl('data:image/svg+xml,<svg onload="alert(1)"/>'), false);
  assert.equal(isAutomaticIconUrl(`${icons[0]}x`), false);
});
