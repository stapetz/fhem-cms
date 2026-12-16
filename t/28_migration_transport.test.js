import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBackupRestoreTransport } from '../www/fhem-cms/js/fcui-migration-transport.js';

test('restore transport rejects malformed and untrusted success responses', async () => {
  let response = '';
  const transport = createBackupRestoreTransport({
    cmsDevice: 'CMS',
    previewBackupRestore() {},
    async command(command) {
      assert.match(command, /^set CMS restorecommit [0-9a-f]{64} config\.json\./);
      return response;
    },
  });
  for (const invalid of ['', 'null', '[]', '{}', '{"backup":"../config.json"}',
    '{"backup":"config.json.20000101-000000.bak\\n"}']) {
    response = invalid;
    await assert.rejects(transport.restore('config.json.20000101-000000.bak', 'a'.repeat(64)),
      /Bestätigung/);
  }
  response = 'Entwurf vorhanden';
  await assert.rejects(transport.restore('config.json.20000101-000000.bak', 'a'.repeat(64)),
    /Entwurf vorhanden/);
  await assert.rejects(transport.restore('../config.json', 'a'.repeat(64)), /Backup-Name/);
});
