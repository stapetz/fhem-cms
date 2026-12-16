import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

class Element {
  constructor() { this.listeners = {}; this.children = []; this.value = ''; this.hidden = false; }
  append(child) { this.children.push(child); this.value ||= child.value; }
  replaceChildren() { this.children = []; this.value = ''; }
  addEventListener(type, handler) { this.listeners[type] = handler; }
  fire(type) { return this.listeners[type]({ preventDefault() {} }); }
}

test('backup manager retains verified restore without schema upgrade controls', async () => {
  const ids = ['device', 'load-backups',
    'backup', 'preview-backup', 'backup-status', 'backup-result', 'backup-live', 'backup-data',
    'external-backup', 'commit-restore'];
  const elements = Object.fromEntries(ids.map((id) => [id, new Element()]));
  const original = { document: globalThis.document, window: globalThis.window, fetch: globalThis.fetch };
  globalThis.document = {
    getElementById: (id) => elements[id],
    createElement: () => new Element(),
  };
  let confirmed = false;
  let restores = 0;
  globalThis.window = {
    location: { href: 'https://example.test/fhem/fhem-cms/examples/migration-preview.html?device=CMS' },
    addEventListener() {},
    confirm() { return confirmed; },
  };
  const commands = [];
  const config = { schemaVersion: 5, pages: [] };
  const backupName = 'config.json.20000101-000000.bak';
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'test' } });
    const cmd = options.body.get('cmd');
    commands.push(cmd);
    if (cmd === 'get CMS restorebackups') return new Response(JSON.stringify([backupName]));
    if (cmd.startsWith('get CMS restorereview ')) {
      return new Response(JSON.stringify({ live: config, backup: config, token: 'b'.repeat(64) }));
    }
    if (cmd.startsWith('set CMS restorecommit ')) {
      restores += 1;
      return new Response(JSON.stringify({ backup: backupName }));
    }
    throw new Error(`Unexpected command ${cmd}`);
  };
  try {
    await import('../fcui/migration-preview.js');
    assert.equal(elements.device.value, 'CMS');
    assert.deepEqual(commands, [], 'loading the page does not read or change CMS data');
    await elements['load-backups'].fire('click');
    assert.equal(elements.backup.children.length, 1);
    await elements['preview-backup'].fire('click');
    assert.equal(elements['backup-result'].hidden, false);
    assert.match(elements['backup-live'].textContent, /schemaVersion/);
    elements['external-backup'].checked = true;
    await elements['external-backup'].fire('change');
    assert.equal(elements['commit-restore'].disabled, false);
    await elements['commit-restore'].fire('click');
    assert.equal(restores, 0, 'cancelled restore sends no write');
    assert.equal(elements['commit-restore'].disabled, false, 'cancel leaves verified restore usable');
    confirmed = true;
    await elements['commit-restore'].fire('click');
    assert.equal(restores, 1);
    assert.match(elements['backup-status'].textContent, /Wiederherstellung abgeschlossen/);
    assert.ok(commands.every((command) => !command.includes('layoutupgrade')
      && !command.includes('migrationpreview')), 'backup workflow never invokes schema conversion');
    const html = await readFile(new URL('../www/fhem-cms/examples/migration-preview.html', import.meta.url), 'utf8');
    assert.doesNotMatch(html, /Jetzt umstellen|layoutupgrade/);
    assert.match(html, /id="commit-restore"/);
  } finally {
    Object.assign(globalThis, original);
  }
});
