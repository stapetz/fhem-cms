import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FhemClient } from '../www/fhem-cms/js/fhem-client.js';

test('FTUI discovery validates responses and reads only selected pages through FHEMWEB', async () => {
  const client = new FhemClient('CMS', 'http://localhost/fhem/');
  let command;
  client.command = async value => {
    command = value;
    return JSON.stringify({ installations: [{ root: 'tablet', pages: ['rooms/light.html'] }] });
  };
  assert.deepEqual(await client.ftuiSources(), [{ root: 'tablet', pages: ['rooms/light.html'] }]);
  assert.equal(command, 'get CMS ftuisources');
  await client.ftuiSources('tablet');
  assert.equal(command, 'get CMS ftuisources tablet');
  await assert.rejects(client.ftuiSources('../etc'), /Verzeichnis/);
  client.command = async () => JSON.stringify({ installations: [{ root: 'tablet', pages: ['../private.html'] }] });
  await assert.rejects(client.ftuiSources(), /ungültige FTUI-Seitenliste/);

  const oldFetch = globalThis.fetch;
  let request;
  try {
    globalThis.fetch = async (url, options) => {
      request = { url: String(url), options };
      return new Response('<ftui-label>ä</ftui-label>');
    };
    assert.equal(await client.ftuiPage('tablet', 'rooms/light page.html'), '<ftui-label>ä</ftui-label>');
    assert.equal(request.url, 'http://localhost/fhem/tablet/rooms/light%20page.html');
    assert.equal(request.options.credentials, 'same-origin');
    assert.equal(request.options.redirect, 'error');
    await client.ftuiPage('tablet', 'rooms/light.html', 'ftui');
    assert.equal(request.url, 'http://localhost/fhem/ftui/rooms/light.html', 'uses HTTPSRV URL, not physical root');
    await client.ftuiPage('screens/panel', 'index.html', 'display');
    assert.equal(request.url, 'http://localhost/fhem/display/index.html', 'nested physical roots stay out of URL');
    await assert.rejects(client.ftuiPage('tablet', 'index.html', '../evil'), /Seitenpfad/);
    await assert.rejects(client.ftuiPage('tablet', 'index.html', 'bad\n'), /Seitenpfad/);
    await assert.rejects(client.ftuiPage('tablet', '../private.html'), /Seitenpfad/);
    await assert.rejects(client.ftuiPage('FHEM-CMS', 'index.html'), /Seitenpfad/);
    globalThis.fetch = async () => new Response('', { status: 403 });
    await assert.rejects(client.ftuiPage('tablet', 'index.html'), /HTTP 403/);
    globalThis.fetch = async () => new Response(new Uint8Array(1048577));
    await assert.rejects(client.ftuiPage('tablet', 'index.html'), /1 MiB/);
    globalThis.fetch = async () => new Response(new Uint8Array([0xff]));
    await assert.rejects(client.ftuiPage('tablet', 'index.html'), /UTF-8/);
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('FTUI device transport validates metadata, selection and permission errors', async () => {
  const client = new FhemClient('CMS', 'http://localhost/fhem');
  let command;
  const devices = [
    {name: 'Tablet', type: 'HTTPSRV', status: 'available', root: 'tablet', route: 'ftui'},
    {name: 'iPad', type: 'FUIP', status: 'unsupported', reason: 'FUIP_NOT_SUPPORTED'},
  ];
  client.command = async value => { command = value; return JSON.stringify({devices}); };
  assert.deepEqual(await client.ftuiDevices(), devices);
  assert.equal(command, 'get CMS ftuidevices');
  client.command = async value => {
    command = value;
    return JSON.stringify({installations: [{root: 'tablet', route: 'ftui', device: 'Tablet', pages: ['index.html']}]});
  };
  assert.equal((await client.ftuiSources('', 'Tablet'))[0].route, 'ftui');
  assert.equal(command, 'get CMS ftuisources device Tablet');
  await assert.rejects(client.ftuiSources('tablet', 'Tablet'), /Device-Auswahl/);
  await assert.rejects(client.ftuiSources('', 'bad;cmd'), /Device-Auswahl/);
  await assert.rejects(client.ftuiSources('', 'Other'), /Seitenliste/);
  client.command = async () => 'Zugriff auf FTUI-Device verweigert';
  await assert.rejects(client.ftuiSources('', 'Tablet'), /Zugriff/);
  client.command = async () => JSON.stringify({devices: [{...devices[0], route: '../evil'}]});
  await assert.rejects(client.ftuiDevices(), /Device-Liste/);
  client.command = async () => JSON.stringify({devices: [{...devices[1], status: 'available', root: 'ipad', route: 'ipad'}]});
  await assert.rejects(client.ftuiDevices(), /Device-Liste/);
});
