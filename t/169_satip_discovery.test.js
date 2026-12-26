import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FhemClient } from '../www/fhem-cms/js/fhem-client.js';
import { createSatStreamLoader, discoverSatDevices, satDiscoveryDevices } from '../www/fhem-cms/js/sat-receiver.js';

const device = {host:'192.168.178.23', port:81, friendlyName:'EyeTV',
  satipCap:'DVBS2-4', tuners:[{type:'DVBS2', count:4}]};

test('SAT>IP loader reports missing AC-3 without falling back', async t => {
  globalThis.location = new URL('http://localhost/');
  t.after(() => { delete globalThis.location; });
  t.mock.method(globalThis, 'fetch', async () => new Response('SATIP_AC3_UNAVAILABLE', {status:422}));
  const mpegts = {BaseLoader:class {}, LoaderStatus:{kError:1}, LoaderErrors:{EXCEPTION:'exception'}};
  const Loader = createSatStreamLoader(mpegts);
  const loader = new Loader();
  let failure;
  loader._onError = (kind, info) => { failure = {kind, info}; };
  await loader.read({url:'/stream'}, {from:0});
  assert.equal(failure.kind, 'exception');
  assert.equal(failure.info.msg, 'SATIP_AC3_UNAVAILABLE');
});

test('SAT>IP discovery posts with CSRF and polls using same-origin requests', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({url:new URL(url), options});
    return new Response(JSON.stringify(requests.length === 1 ? {status:'running'}
      : {status:'done', devices:[device], warnings:[]}));
  });
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  client.csrfToken = 'token';
  const result = await discoverSatDevices(client.satDiscoveryAction.bind(client), '192.168.178.23');
  assert.deepEqual(result.devices, [device]);
  assert.equal(requests[0].url.pathname, '/fhem/fhemcms-sat-discover');
  assert.equal(requests[0].url.searchParams.has('XHR'), false);
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].url.searchParams.get('cms'), 'CMS');
  assert.equal(requests[0].options.body.get('op'), 'start');
  assert.equal(requests[0].options.body.get('host'), '192.168.178.23');
  assert.equal(requests[0].options.body.get('fwcsrf'), 'token');
  assert.equal(requests[1].url.searchParams.get('op'), 'status');
  assert.equal(requests[1].options.credentials, 'same-origin');
  assert.equal(requests[1].options.redirect, 'error');
});

test('immediately completed discovery still fetches the result', async () => {
  const calls = [];
  const result = await discoverSatDevices(async op => {
    calls.push(op);
    return op === 'start' ? {status:'done'} : {status:'done', devices:[device], warnings:[]};
  });
  assert.deepEqual(calls, ['start', 'status']);
  assert.deepEqual(result.devices, [device]);
});

test('rejects invalid addresses, responses, errors and cancellation', async t => {
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  await assert.rejects(client.satDiscoveryAction('start', '192.168.001.23'), /Ungültige/);
  t.mock.method(globalThis, 'fetch', async () => new Response('{"error":"Zugriff verweigert"}'));
  await assert.rejects(client.satDiscoveryAction('status'), /Zugriff verweigert/);
  assert.throws(() => satDiscoveryDevices({devices:[{...device, port:70000}]}), /Gerätebeschreibung/);
  assert.throws(() => satDiscoveryDevices({devices:[{...device, friendlyName:'bad\nname'}]}), /Gerätebeschreibung/);
  assert.throws(() => satDiscoveryDevices({devices:[{...device, tuners:[{type:'bad',count:1}]}]}), /Gerätebeschreibung/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(discoverSatDevices(async () => ({status:'running'}), undefined, controller.signal),
    {name:'AbortError'});
});

test('SAT>IP scan uses CSRF, validates inputs and returns saved result', async t => {
  const requests = [];
  const result = {scanRef:'a'.repeat(64), scannedAt:'2026-12-24T12:00:00Z', tvCount:2, radioCount:1};
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({url:new URL(url), options});
    return new Response(JSON.stringify(requests.length === 1 ? {status:'running', job:'b'.repeat(64)} : {status:'done', result}));
  });
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  client.csrfToken = 'token';
  await client.satScanAction('start', 'sat1', [192, 130]);
  assert.equal(requests[0].url.pathname, '/fhem/fhemcms-sat-scan');
  assert.equal(requests[0].url.searchParams.has('XHR'), false);
  assert.equal(requests[0].url.searchParams.get('cms'), 'CMS');
  assert.equal(requests[0].options.body.get('positions'), '192,130');
  assert.equal(requests[0].options.body.get('fwcsrf'), 'token');
  assert.deepEqual((await client.satScanAction('status', 'sat1', undefined, undefined, 'b'.repeat(64))).result, result);
  await assert.rejects(client.satScanAction('start', '../x', [192]), /Ungültige/);
  await assert.rejects(client.satScanAction('start', 'sat1', [192, 192]), /Ungültige/);
});

test('SAT>IP playback accepts only valid indexed channel lists', async t => {
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  const channels = [{id:'0', name:'TV', kind:'tv'}, {id:'1', name:'Radio', kind:'radio'}];
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({status:'done', channels})));
  assert.deepEqual((await client.satScanAction('channels', 'sat1')).channels, channels);
  channels[1].id = '../1';
  await assert.rejects(client.satScanAction('channels', 'sat1'), /Senderliste/);
});

test('FHEMWEB routes SAT>IP POSTs to extensions instead of consuming XHR commands', async t => {
  const operations = [];
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.searchParams.has('XHR')) return new Response('');
    assert.equal(url.searchParams.get('cms'), 'CMS');
    const args = new URLSearchParams(url.search.slice(1) + '&' + options.body.toString());
    assert.equal(args.get('cms'), 'CMS');
    assert.equal(args.get('fwcsrf'), 'token');
    operations.push(args.get('op'));
    return new Response(JSON.stringify({status:'running', job:'b'.repeat(64)}));
  });
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  client.csrfToken = 'token';
  await client.satDiscoveryAction('start', '192.168.178.23');
  await client.satScanAction('start', 'sat1', [192]);
  await client.satScanAction('cancel', 'sat1', undefined, undefined, 'b'.repeat(64));
  assert.deepEqual(operations, ['start', 'start', 'cancel']);
});
