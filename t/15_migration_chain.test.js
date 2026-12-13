import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FhemClient } from '../www/fhem-cms/js/fhem-client.js';
import { isSchema5InitialSetup } from '../www/fhem-cms/js/fcui-schema5-setup-wizard.js';

test('schema 4 is rejected while a fresh schema 5 configuration opens setup', async () => {
  const originalFetch = globalThis.fetch;
  let response = '{"schemaVersion":4}';
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'test-token' } });
    return new Response(response);
  };
  try {
    const client = new FhemClient('CMS', 'https://example.test/fhem/');
    await assert.rejects(client.getLayoutFormat(), /Layoutformat/);
    response = JSON.stringify({
      schemaVersion: 5,
      theme: 'liquid-glass',
      settings: { layoutMode: 'grid', gridColumns: 12 },
      navigation: { orientation: 'horizontal', grid: { col: 1, row: 1, w: 12, h: 1 } },
      pages: [{ id: 'start', title: 'Start', widgets: [] }],
    });
    assert.equal(await client.getLayoutFormat(), 5);
    assert.equal(isSchema5InitialSetup(JSON.parse(response)), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
