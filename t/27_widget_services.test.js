import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSchema5WidgetServices, createWidgetServices } from '../www/fhem-cms/js/widget-services.js';

test('SAT-IP selection identity is forwarded through shared widget services', async () => {
  const calls = [];
  const client = {satScanAction:async (...args) => { calls.push(args); return {status:'done'}; }};
  const services = createSchema5WidgetServices(client);
  const selection = {channel:'3', scanRef:'a'.repeat(64)};
  await services.satScanAction('remember', 'sat1', undefined, undefined, undefined, selection);
  assert.deepEqual(calls, [['remember', 'sat1', undefined, undefined, undefined, selection]]);
});

test('write notifications follow successful command and target calls only', async () => {
  const notifications = [];
  let reject = false;
  const client = {
    setCommand: async () => { if (reject) throw new Error('offline'); return 'ok'; },
    setReading: async () => { if (reject) throw new Error('offline'); return 'ok'; },
  };
  const noop = async () => {};
  const services = createWidgetServices({client, listDevices:noop, listAllDevices:noop, listIcons:noop,
    saveWidget:noop, deleteWidget:noop, notifyCommand:(...args) => notifications.push(args)});
  assert.equal(await services.setCommand('Lamp', 'pct', '30'), 'ok');
  assert.equal(await services.setTarget({device:'Heat', readings:{target:'desired'}}, '21.0', 'Channel', 'desired-temp'), 'ok');
  assert.deepEqual(notifications, [['Lamp', 'pct', '30'], ['Channel', 'desired-temp', '21.0']]);
  reject = true;
  await assert.rejects(services.setCommand('Lamp', 'off'), /offline/);
  await assert.rejects(services.setTarget({device:'Heat', readings:{target:'desired'}}, '20'), /offline/);
  assert.equal(notifications.length, 2);
});

test('system monitor discovery is read-only and never creates a missing SYSMON', async () => {
  const calls = [];
  const services=createSchema5WidgetServices({
    jsonlist:async spec=>{calls.push(spec);return [];},
    command:()=>{throw new Error('no mutation command permitted');},
  });
  assert.deepEqual(await services.systemMonitorDevices(),[]);
  assert.deepEqual(calls,['TYPE=SYSMON,TYPE=DbLog,TYPE=FileLog']);
});

test('shared widget services preserve client arguments and allow retry after failed reads', async () => {
  const calls = [];
  let fail = true;
  const client = {
    async jsonlist(spec) {
      calls.push(['jsonlist', spec]);
      if (fail) { fail = false; throw new Error('offline'); }
      return [{ name: 'Temp' }];
    },
    async listIcons() { calls.push(['listIcons']); return ['icon']; },
    iconUrl: (...args) => { calls.push(['iconUrl', ...args]); return 'url'; },
    setCommand: (...args) => { calls.push(['setCommand', ...args]); },
    setReading: (...args) => { calls.push(['setReading', ...args]); },
    listMedia: (...args) => { calls.push(['listMedia', ...args]); },
    uploadMedia: (...args) => { calls.push(['uploadMedia', ...args]); },
    logReadings: (...args) => { calls.push(['logReadings', ...args]); },
    history: (...args) => { calls.push(['history', ...args]); },
  };
  const services = createSchema5WidgetServices(client);
  await assert.rejects(services.listDevices(), /offline/);
  assert.deepEqual(await services.listDevices(), [{ name: 'Temp' }]);
  await services.listDevices();
  await services.listAllDevices();
  await services.listAllDevices();
  await services.listIcons();
  await services.listIcons();
  assert.equal(services.iconUrl('lamp'), 'url');
  services.setCommand('Temp', 'on', '1');
  services.setTarget({ device: 'Temp', readings: { target: 'desired' } }, 21);
  services.setTarget({ device: 'Temp', readings: { target: 'desired' } }, 22, 'Temp2');
  services.setTarget({ device: 'Temp', readings: { target: 'SET_TEMPERATURE' } }, 20, 'Temp', 'desired-temp');
  services.listMedia();
  services.uploadMedia('abc');
  services.logReadings('Temp', 'filelog');
  services.history('Temp', 'state', '24h', '1h', 'auto');
  await assert.rejects(services.saveWidget({}), /Widgetdialog/);
  await assert.rejects(services.deleteWidget('x'), /Widgetdialog/);
  assert.deepEqual(calls, [
    ['jsonlist', 'TYPE=MAX,TYPE=CUL_HM'], ['jsonlist', 'TYPE=MAX,TYPE=CUL_HM'],
    ['jsonlist', '.*'], ['listIcons'], ['iconUrl', 'lamp'], ['setCommand', 'Temp', 'on', '1'],
    ['setReading', 'Temp', 'desired', 21], ['setReading', 'Temp2', 'desired', 22],
    ['setReading', 'Temp', 'desired-temp', 20], ['listMedia'],
    ['uploadMedia', 'abc'], ['logReadings', 'Temp', 'filelog'],
    ['history', 'Temp', 'state', '24h', '1h', 'auto'],
  ]);
  assert.throws(() => createWidgetServices({ client }), /Vollständige/);
});

test('device refresh bypasses cache and propagates failures instead of serving stale readings', async () => {
  let reads = 0;
  let fail = false;
  const services = createSchema5WidgetServices({
    async jsonlist() {
      reads++;
      if (fail) throw new Error('refresh failed');
      return [{ name: 'Sensor', readings: { temperature: String(reads) } }];
    },
  });

  assert.equal((await services.listAllDevices())[0].readings.temperature, '1');
  assert.equal((await services.listAllDevices())[0].readings.temperature, '1');
  assert.equal((await services.listAllDevices({ refresh: true }))[0].readings.temperature, '2');
  assert.equal((await services.listAllDevices())[0].readings.temperature, '2');
  fail = true;
  await assert.rejects(services.listAllDevices({ refresh: true }), /refresh failed/);
  fail = false;
  assert.equal((await services.listAllDevices({ refresh: true }))[0].readings.temperature, '4');
});

test('condition preview reads only valid selected devices and their channels', async () => {
  const calls = [];
  const services = createSchema5WidgetServices({jsonlist:async spec => { calls.push(spec); return []; }});
  assert.deepEqual(await services.conditionSnapshots([]), []);
  await services.conditionSnapshots(['Demo', 'Other']);
  assert.deepEqual(calls, ['Demo,device=Demo,Other,device=Other']);
  assert.throws(() => services.conditionSnapshots(['Demo,.*']), /Ungültige Geräte/);
  assert.throws(() => services.conditionSnapshots(Array(21).fill('Demo')), /Ungültige Geräte/);
});

test('slideshow catalog reads are coalesced, invalidated on writes and retried after errors', async () => {
  let reads = 0;
  let fail = false;
  let finish;
  const services = createSchema5WidgetServices({
    assetAction: request => {
      if (request.op !== 'list') return Promise.resolve({ok:true});
      reads++;
      if (fail) return Promise.reject(new Error('offline'));
      if (reads === 1) return new Promise(resolve => { finish = resolve; });
      return Promise.resolve({revision:reads});
    },
  });
  const first = services.listSlideshowAssets();
  const concurrent = services.listSlideshowAssets();
  await Promise.resolve();
  assert.equal(reads, 1, 'simultaneous widgets share one catalog request');
  await services.assetAction({op:'move'});
  finish({revision:1});
  assert.deepEqual(await first, {revision:2}, 'read started before mutation is refreshed');
  assert.deepEqual(await concurrent, {revision:2});
  assert.deepEqual(await services.listSlideshowAssets(), {revision:2}, 'recent result is reused');
  await services.assetAction({op:'delete'});
  fail = true;
  await assert.rejects(services.listSlideshowAssets(), /offline/);
  fail = false;
  assert.deepEqual(await services.listSlideshowAssets(), {revision:4}, 'failed read does not poison retry');
});

test('slideshow catalog read during a pending mutation is invalidated when it completes', async () => {
  let finishWrite;
  let revision = 0;
  const services = createSchema5WidgetServices({
    assetAction: request => request.op === 'list'
      ? Promise.resolve({revision})
      : new Promise(resolve => { finishWrite = () => { revision++; resolve({ok:true}); }; }),
  });
  const write = services.assetAction({op:'move'});
  assert.deepEqual(await services.listSlideshowAssets(), {revision:0});
  finishWrite();
  await write;
  assert.deepEqual(await services.listSlideshowAssets(), {revision:1});
});
