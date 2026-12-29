import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FhemClient } from '../www/fhem-cms/js/fhem-client.js';
import { chooseSatAudio, createSatStreamLoader, discoverSatDevices, filterSatChannels,
  enigmaChannels, loadSatAudio, loadSatEpg, satAudioTracks, satDiscoveryDevices } from '../www/fhem-cms/js/sat-receiver.js';

const device = {host:'192.168.178.23', port:81, friendlyName:'EyeTV',
  satipCap:'DVBS2-4', tuners:[{type:'DVBS2', count:4}]};

test('EPG uses authorized same-origin metadata requests and validates events', async t => {
  globalThis.location = new URL('http://localhost/fhem');
  t.after(() => { delete globalThis.location; });
  let result = {status:'done', current:{start:1800000000, duration:3600, title:'Jetzt', description:'Text'}};
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.searchParams.get('epg'), 'now');
    assert.equal(url.searchParams.has('audio'), false);
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.redirect, 'error');
    return new Response(JSON.stringify(result));
  });
  assert.deepEqual(await loadSatEpg('/stream?channel=0&audio=103'), result);
  result = {status:'unavailable'};
  assert.deepEqual(await loadSatEpg('/stream'), result);
  result = {status:'error', error:'Kodierung nicht unterstützt'};
  await assert.rejects(loadSatEpg('/stream'), /Kodierung/);
  result = {status:'done', current:{start:1, duration:-1, title:'X', description:''}};
  await assert.rejects(loadSatEpg('/stream'), /Ungültige/);
  result = {status:'done', current:{title:'X', localStart:'ungültig'}};
  await assert.rejects(loadSatEpg('/stream'), /Ungültige/);
  result = {status:'done', current:{title:'X\u0000', description:'Text'}};
  await assert.rejects(loadSatEpg('/stream'), /Ungültige/);
  await assert.rejects(loadSatEpg('http://elsewhere/stream'), /Streamquelle/);
});

test('audio selection checks actual MIME support and preserves a session preference', () => {
  const result = {status:'done', tracks:[
    {pid:102, codec:'mpeg', language:'deu'}, {pid:103, codec:'ac3', language:'deu'},
    {pid:104, codec:'aac', language:'eng'}]};
  const desktop = satAudioTracks(result, {isTypeSupported:type => type === 'audio/mpeg'});
  assert.equal(chooseSatAudio(desktop, null, 'ac3').pid, 102);
  assert.equal(desktop[1].supported, false);
  const apple = satAudioTracks(result, {isTypeSupported:() => true});
  assert.equal(chooseSatAudio(apple, null, 'ac3').pid, 103);
  assert.equal(chooseSatAudio(apple, {codec:'aac', language:'eng'}, 'ac3').pid, 104);
  assert.equal(chooseSatAudio(satAudioTracks(result, null)), undefined);
  assert.equal(chooseSatAudio([]), undefined);
  assert.equal(chooseSatAudio([{pid:202, codec:'ac3', language:'deu', supported:true}],
    {codec:'ac3', language:'deu'}).pid, 202);
});

test('audio metadata rejects duplicates, invalid codecs, languages and PIDs', () => {
  const track = {pid:102, codec:'mpeg', language:''};
  for (const tracks of [[track, track], [{...track, pid:8191}], [{...track, pid:'102'}],
    [{...track, language:'<x>'}], [{...track, codec:'constructor'}], Array(129).fill(track)]) {
    assert.throws(() => satAudioTracks({status:'done', tracks}), /Ungültige/);
  }
  assert.throws(() => satAudioTracks({status:'running', tracks:[]}), /Ungültige/);
});

test('loads audio metadata with bounded same-origin requests and explicit errors', async t => {
  globalThis.location = new URL('http://localhost/');
  t.after(() => { delete globalThis.location; });
  const controller = new AbortController();
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.searchParams.get('channel'), '0');
    assert.equal(url.searchParams.get('audio'), 'tracks');
    assert.equal(options.signal, controller.signal);
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    return new Response('{"status":"done","tracks":[{"pid":102,"codec":"mpeg","language":""}]}');
  });
  const tracks = await loadSatAudio('/stream?channel=0', controller.signal, {isTypeSupported:() => true});
  assert.equal(tracks[0].supported, true);
  await assert.rejects(loadSatAudio('http://other/stream', controller.signal), /Ungültige/);
  mock.mock.mockImplementation(async () => new Response('error', {status:502}));
  await assert.rejects(loadSatAudio('/stream', controller.signal), /HTTP 502/);
});

test('channel search matches substrings case-insensitively without changing the source list', () => {
  const channels = [{id:'0', name:'RTL_HD'}, {id:'1', name:'Super RTL'}, {id:'2', name:'ZDF'}];
  assert.deepEqual(filterSatChannels(channels, ' rtl ').map(channel => channel.id), ['0', '1']);
  assert.deepEqual(filterSatChannels(channels, 'l h').map(channel => channel.id), ['0']);
  assert.equal(filterSatChannels(channels, 'unknown').length, 0);
  assert.equal(filterSatChannels(channels, '').length, 3);
  assert.equal(channels.length, 3);
});

test('ENIGMA2 channel lists validate service references and preserve bouquet kind', () => {
  const reference = '1:0:1:2:3:4:5:6:7:8:';
  const channels = [{id:reference, name:'Das Erste HD', bouquet:'Favoriten', kind:'tv'},
    {id:'1:0:1:3:3:4:5:6:7:8:', name:'Deutschlandfunk', bouquet:'Radio', kind:'radio'}];
  assert.deepEqual(enigmaChannels({status:'done', channels}), channels);
  assert.deepEqual(enigmaChannels({status:'pending'}), []);
  const shared = [channels[0], {...channels[0], bouquet:'Zweites Bouquet'}];
  assert.deepEqual(enigmaChannels({status:'done', channels:shared}), shared);
  for (const invalid of [
    {status:'done', channels:[{...channels[0], id:'bad'}]},
    {status:'done', channels:[{...channels[0], kind:'data'}]},
    {status:'done', channels:[{...channels[0], name:'\u0000'}]},
    {status:'done', channels:[channels[0], channels[0]]},
    {status:'done', channels:Array(5001).fill(channels[0])},
  ]) assert.throws(() => enigmaChannels(invalid), /Ungültige/);
});

test('ENIGMA2 service references are URL-encoded and channel lists poll the same-origin endpoint', async t => {
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  const reference = '1:0:1:2:3:4:5:6:7:8:';
  const streamUrl = new URL(client.satStreamUrl('sat1', reference));
  assert.equal(streamUrl.searchParams.get('channel'), reference);
  assert.match(streamUrl.pathname, /\/fhemcms-sat-stream\/CMS\/sat1$/);

  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({url:new URL(url), options});
    return new Response(JSON.stringify(requests.length === 1 ? {status:'pending'}
      : {status:'done', channels:[{id:reference, name:'Das Erste HD', bouquet:'Favoriten', kind:'tv'}]}));
  });
  const controller = new AbortController();
  const result = await client.satEnigmaChannels('sat1', controller.signal);
  assert.equal(requests.length, 2);
  assert.match(requests[0].url.pathname, /\/fhemcms-sat-enigma-channels\/CMS\/sat1$/);
  assert.equal(requests[0].options.signal, controller.signal);
  assert.deepEqual(result.channels[0], {id:reference, name:'Das Erste HD', bouquet:'Favoriten', kind:'tv'});
});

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

test('SAT>IP loader distinguishes missing selected audio from other HTTP 422 errors', async t => {
  globalThis.location = new URL('http://localhost/');
  t.after(() => { delete globalThis.location; });
  const mock = t.mock.method(globalThis, 'fetch',
    async () => new Response('SATIP_AUDIO_UNAVAILABLE', {status:422}));
  const mpegts = {BaseLoader:class {}, LoaderStatus:{kError:1}, LoaderErrors:{EXCEPTION:'exception'}};
  const Loader = createSatStreamLoader(mpegts);
  const loader = new Loader();
  let message;
  loader._onError = (_kind, info) => { message = info.msg; };
  await loader.read({url:'/stream'}, {from:0});
  assert.equal(message, 'SATIP_AUDIO_UNAVAILABLE');
  mock.mock.mockImplementation(async () => new Response('invalid', {status:422}));
  await loader.read({url:'/stream'}, {from:0});
  assert.equal(message, 'Stream HTTP 422');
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
    return new Response(JSON.stringify(options.body?.get('op') === 'start'
      ? {status:'running', job:'b'.repeat(64)} : {status:'done', result}));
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
  await client.satScanAction('start', 'sat1', [192, 130, 282]);
  assert.equal(requests.at(-1).options.body.get('positions'), '192,130,282');
  await assert.rejects(client.satScanAction('start', 'sat1', [999]), /Ungültige/);
  await assert.rejects(client.satScanAction('start', '../x', [192]), /Ungültige/);
  await assert.rejects(client.satScanAction('start', 'sat1', [192, 192]), /Ungültige/);
});

test('SAT>IP scan validates progress and accepts older status responses', async t => {
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  let response = {status:'running'};
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(response)));
  const status = () => client.satScanAction('status', 'sat1', undefined, undefined, 'b'.repeat(64));
  assert.deepEqual(await status(), response);
  const valid = {status:'running', completed:18, total:211, failedCount:1, warningCount:2, tvCount:14, radioCount:11,
    active:{position:282, src:3, freq:11778, pol:'v'}, warnings:['RTSP-SETUP: RTSP-Verbindung wurde geschlossen']};
  response = valid;
  assert.deepEqual(await status(), valid);
  for (const invalid of [
    {...valid, completed:212}, {...valid, total:-1}, {...valid, warningCount:1.5},
    {...valid, failedCount:-1}, {...valid, failedCount:19}, {...valid, failedCount:'1'},
    {...valid, active:{...valid.active, src:5}}, {...valid, active:{...valid.active, position:999}},
    {...valid, active:{...valid.active, freq:'invalid'}}, {...valid, warnings:[{}]},
  ]) {
    response = invalid;
    await assert.rejects(status(), /Ungültiger Fortschritt/);
  }
});

test('last SAT-IP sender is saved with CSRF and a channel-list identity', async t => {
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  client.csrfToken = 'token';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.method, 'POST');
    assert.equal(options.body.get('op'), 'remember');
    assert.equal(options.body.get('channel'), '3');
    assert.equal(options.body.get('scanRef'), 'a'.repeat(64));
    assert.equal(options.body.get('fwcsrf'), 'token');
    return new Response(JSON.stringify({status:'done'}));
  });
  await client.satScanAction('remember', 'sat1', undefined, undefined, undefined,
    {channel:'3', scanRef:'a'.repeat(64)});
  await assert.rejects(client.satScanAction('remember', 'sat1', undefined, undefined, undefined,
    {channel:'../3', scanRef:'a'.repeat(64)}), /Ungültige/);
});

test('receiver profiles are read-only offers and adoption is a CSRF-protected POST', async t => {
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  client.csrfToken = 'token';
  const profile = {scanRef:'a'.repeat(64), scannedAt:'2026-12-26T12:00:00Z',
    tvCount:1, radioCount:0, sources:'1,3', satellites:[192, 282], settingsOnly:0};
  let response = {status:'done', items:[profile]};
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({url:new URL(url), options});
    return new Response(JSON.stringify(response));
  });
  assert.deepEqual((await client.satScanAction('profiles', 'sat1')).items, [profile]);
  assert.equal(requests[0].options.method, undefined);
  response = {status:'done', result:profile};
  await client.satScanAction('adopt', 'sat1', undefined, undefined, undefined, {scanRef:profile.scanRef});
  assert.equal(requests.at(-1).options.method, 'POST');
  assert.equal(requests.at(-1).options.body.get('fwcsrf'), 'token');
  assert.equal(requests.at(-1).options.body.get('scanRef'), profile.scanRef);
  await assert.rejects(client.satScanAction('adopt', 'sat1', undefined, undefined, undefined,
    {scanRef:'../bad'}), /Ungültige/);
  response = {status:'done', items:[{...profile, sources:'1,1'}]};
  await assert.rejects(client.satScanAction('profiles', 'sat1'), /Receiverkatalog/);
  response = {status:'done', result:{...profile, satellites:[999]}};
  await assert.rejects(client.satScanAction('adopt', 'sat1', undefined, undefined, undefined,
    {scanRef:profile.scanRef}), /Receiverkonfiguration/);
  response = {status:'done'};
  await client.satScanAction('settings', 'sat1');
  assert.equal(requests.at(-1).options.body.get('op'), 'settings');
  assert.equal(requests.at(-1).options.method, 'POST');
});

test('SAT>IP playback accepts only valid indexed channel lists', async t => {
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  const channels = [{id:'0', name:'TV', kind:'tv'}, {id:'1', name:'Radio', kind:'radio'}];
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({status:'done', channels})));
  assert.deepEqual((await client.satScanAction('channels', 'sat1')).channels, channels);
  channels[1].id = '../1';
  await assert.rejects(client.satScanAction('channels', 'sat1'), /Senderliste/);
});

test('SAT-IP channel classification validates real booleans and type-specific quality', async t => {
  const client = new FhemClient('CMS', new URL('http://localhost:8083/fhem'));
  let channels = [
    {id:'0',name:'HD',kind:'tv',type:'tv',quality:'hd',encrypted:false},
    {id:'1',name:'Pay UHD',kind:'tv',type:'tv',quality:'uhd',encrypted:true},
    {id:'2',name:'Radio',kind:'radio',type:'radio',quality:'audio',encrypted:false},
    {id:'3',name:'Data',kind:'data',type:'data',encrypted:false},
    {id:'4',name:'Legacy',kind:'tv'},
  ];
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({status:'done',channels})));
  assert.equal((await client.satScanAction('channels', 'sat1')).channels.length, 5);
  for (const invalid of [
    {kind:'tv',quality:'audio'}, {kind:'tv',quality:'4k'}, {kind:'radio',quality:'hd'},
    {kind:'data',quality:'hd'}, {kind:'tv',encrypted:1}, {kind:'tv',encrypted:'false'},
    {kind:'tv',type:'radio'},
  ]) {
    channels = [{id:'0',name:'Bad',...invalid}];
    await assert.rejects(client.satScanAction('channels', 'sat1'), /Senderliste/);
  }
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
