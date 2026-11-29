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
