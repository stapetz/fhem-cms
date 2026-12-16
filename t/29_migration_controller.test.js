import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BackupRestoreController } from '../www/fhem-cms/js/fcui-migration-controller.js';

test('restore controller requires a checked backup, confirmation and a fresh preview after writes', async () => {
  const token = 'a'.repeat(64);
  const backup = { schemaVersion: 5, pages: [{ id: 'one' }], theme: 'dark' };
  let release;
  let sent;
  let fail = false;
  let delayWrite = true;
  let liveAfterWrite = { schemaVersion: 5, pages: [] };
  const transport = {
    async previewRestore(name) {
      assert.match(name, /^config\.json\./);
      return { live: liveAfterWrite, backup, token };
    },
    async restore(name, actualToken) {
      sent = { name, token: actualToken };
      if (fail) throw new Error('Antwort verloren');
      if (delayWrite) {
        delayWrite = false;
        return new Promise((resolve) => { release = resolve; });
      }
      return `${name}:${actualToken}`;
    },
  };
  const controller = new BackupRestoreController(transport);
  await assert.rejects(controller.commit(() => true), /Vorschau/);
  const preview = await controller.previewRestore('config.json.20000101-000000.bak');
  preview.token = 'b'.repeat(64);
  assert.equal(await controller.commit(() => false), null);
  assert.equal(sent, undefined);
  const write = controller.commit((shown) => {
    shown.result.token = 'c'.repeat(64);
    return true;
  });
  assert.deepEqual(sent, { name: 'config.json.20000101-000000.bak', token });
  await assert.rejects(controller.commit(() => true), /läuft bereits/);
  await assert.rejects(controller.previewRestore('backup'), /läuft bereits/);
  liveAfterWrite = backup;
  release('config.json.20000101-000000.bak');
  assert.equal(await write, 'config.json.20000101-000000.bak');
  await assert.rejects(controller.commit(() => true), /Vorschau/);
  await controller.previewRestore('config.json.20000101-000001.bak');
  fail = true;
  await assert.rejects(controller.commit(() => true), /Antwort verloren/);
  await assert.rejects(controller.commit(() => true), /Vorschau/);
  await controller.previewRestore('config.json.20000101-000002.bak');
  fail = false;
  liveAfterWrite = backup;
  assert.equal(await controller.commit(() => true), `config.json.20000101-000002.bak:${token}`);
  await controller.previewRestore('config.json.20000101-000002.bak');
  await assert.rejects(controller.commit(() => { controller.invalidate(); return true; }), /verworfen/);
  await assert.rejects(controller.commit(() => true), /Vorschau/);
  controller.stop();
  await assert.rejects(controller.previewRestore('config.json.20000101-000000.bak'), /beendet/);
});

test('invalidating or stopping an in-flight restore preview discards the eventual result', async () => {
  let resolvePreview;
  const controller = new BackupRestoreController({
    previewRestore: () => new Promise((resolve) => { resolvePreview = resolve; }),
    restore() {},
  });

  const pending = controller.previewRestore('config.json.20000101-000000.bak');
  controller.invalidate();
  resolvePreview({ live: {}, backup: {}, token: 'a'.repeat(64) });
  await assert.rejects(pending, /verworfen/);
  await assert.rejects(controller.commit(() => true), /Vorschau/);
  const stopping = controller.previewRestore('config.json.20000101-000000.bak');
  controller.stop();
  resolvePreview({ live: {}, backup: {}, token: 'a'.repeat(64) });
  await assert.rejects(stopping, /verworfen/);
});

test('a restore with an unverified result requires a new preview', async () => {
  const controller = new BackupRestoreController({
    async previewRestore() { return { live: { schemaVersion: 6 }, backup: { schemaVersion: 5 }, token: 'a'.repeat(64) }; },
    async restore() { return 'backup'; },
  });
  await controller.previewRestore('config.json.20000101-000000.bak');
  await assert.rejects(controller.commit(() => true), /nicht eindeutig verifiziert/);
  await assert.rejects(controller.commit(() => true), /Vorschau/);
});
