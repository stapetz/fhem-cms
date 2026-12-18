import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSatStreamLoader, receiverChannels, receiverCommands } from '../www/fhem-cms/js/sat-receiver.js';

test('receiver controls use only offered ENIGMA2 commands and safe channel values', () => {
  const device = {type:'ENIGMA2', sets:'channel:Das_Erste_HD,ZDF_HD,bad;shutdown,WDR_Münster channelUp:noArg mute:on,off',
    readings:{channelList:'Das_Erste_HD,ZDF_HD,bad;shutdown,WDR_Münster,not_offered,Das_Erste_HD'}};
  assert.deepEqual([...receiverCommands(device)], ['channel', 'channelUp', 'mute']);
  assert.deepEqual(receiverChannels(device), ['Das_Erste_HD', 'ZDF_HD']);
  assert.deepEqual(receiverChannels({...device, type:'dummy'}), []);
  assert.deepEqual(receiverChannels({...device, sets:'channelUp:noArg'}), []);
  assert.deepEqual(receiverChannels({...device, readings:{}}), []);
  const longName = 'A'.repeat(33);
  assert.deepEqual(receiverChannels({...device, sets:`channel:${longName}`, readings:{channelList:longName}}), []);
});

test('receiver loader bounds and combines the initial stream data and aborts cleanly', async () => {
  const originalFetch = globalThis.fetch;
  const originalLocation = globalThis.location;
  globalThis.location = new URL('http://localhost/fhem/');
  globalThis.fetch = async () => new Response(new ReadableStream({start(controller) {
    controller.enqueue(new Uint8Array(600000).fill(1));
    controller.enqueue(new Uint8Array(500000).fill(2));
    controller.close();
  }}));
  try {
    const mpegts = {BaseLoader:class {destroy() {}}, LoaderStatus:{kConnecting:1,kBuffering:2,kComplete:4,kError:3},
      LoaderErrors:{EXCEPTION:'Exception'}};
    const Loader = createSatStreamLoader(mpegts);
    const loader = new Loader();
    const received = [];
    const completed = new Promise((resolve, reject) => {
      loader._onDataArrival = (chunk, start) => received.push({length:chunk.byteLength,start});
      loader._onComplete = resolve;
      loader._onError = (_, error) => reject(new Error(error.msg));
    });
    loader.open({url:'http://localhost/fhem/stream'}, {from:0});
    await completed;
    assert.deepEqual(received, [{length:1048576,start:0}, {length:51424,start:1048576}]);
    assert.equal(loader._status, 4);
    loader.destroy();
    assert.equal(loader.aborted, true);
    const rejected = new Loader();
    const error = new Promise(resolve => { rejected._onError = (_, detail) => resolve(detail.msg); });
    rejected.open({url:'https://other.example/stream'}, {from:0});
    assert.match(await error, /Streamquelle/);
    let ready;
    const reading = new Promise(resolve => { ready = resolve; });
    globalThis.fetch = async () => new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(100)); },
      pull() { ready(); },
    }));
    const aborted = new Loader();
    const callbacks = [];
    aborted._onDataArrival = () => callbacks.push('data');
    aborted._onComplete = () => callbacks.push('complete');
    aborted.open({url:'http://localhost/fhem/stream'}, {from:0});
    await reading;
    aborted.abort();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(callbacks, [], 'aborting before the initial buffer is full emits no late callbacks');
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.location = originalLocation;
  }
});