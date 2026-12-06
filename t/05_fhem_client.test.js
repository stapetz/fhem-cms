import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { FhemClient } from '../www/fhem-cms/js/fhem-client.js';
import { createPreviewServices } from '../fcui/preview-services.js';

const original = {
  fetch: globalThis.fetch,
  window: globalThis.window,
  WebSocket: globalThis.WebSocket,
};

afterEach(() => {
  globalThis.fetch = original.fetch;
  globalThis.window = original.window;
  globalThis.WebSocket = original.WebSocket;
});

test('Magic background loads the bundled JPEG and uploads exact bytes through the media contract', async () => {
  const image = await readFile(new URL('../www/fhem-cms/images/sunnybeach.jpg', import.meta.url));
  assert.equal(image.readUInt16BE(0), 0xffd8);
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  const background = `media/${'a'.repeat(32)}.jpg`;
  let uploads = 0;
  let ordinaryUploads = 0;
  let cleanups = 0;
  let releases = 0;
  let cleanupToken;
  client.command = async command => {
    if (command.startsWith('set cms magicmedia ')) {
      uploads += 1;
      const match = /^set cms magicmedia ([A-Za-z0-9+/=]+) ([0-9a-f]{32})$/.exec(command);
      assert.ok(match, 'Magic upload carries a unique cleanup lease');
      cleanupToken = match[2];
      assert.deepEqual(Buffer.from(match[1], 'base64'), image);
      return background;
    }
    if (command.startsWith('set cms media ')) {
      ordinaryUploads += 1;
      assert.deepEqual(Buffer.from(command.slice('set cms media '.length), 'base64'), image);
      return background;
    }
    if (command === `set cms magicmediacleanup ${background} ${cleanupToken}`) {
      cleanups += 1;
      return '';
    }
    if (command === `set cms magicmediarelease ${background} ${cleanupToken}`) {
      releases += 1;
      return '';
    }
    throw new Error(`Unexpected command: ${command}`);
  };
  globalThis.fetch = async (url, options) => {
    assert.ok(String(url).endsWith('/images/sunnybeach.jpg'));
    assert.equal(options.credentials, 'same-origin');
    return new Response(image);
  };
  const uploaded = await client.uploadMagicBackground();
  assert.equal(uploaded.path, background);
  assert.match(uploaded.cleanupToken, /^[0-9a-f]{32}$/);
  assert.equal(uploads, 1);
  await client.cleanupMagicBackground(uploaded.path, uploaded.cleanupToken);
  assert.equal(cleanups, 1);
  await client.releaseMagicBackground(uploaded.path, uploaded.cleanupToken);
  assert.equal(releases, 1);
  assert.equal(await client.uploadMedia(image), background);
  assert.equal(ordinaryUploads, 1, 'ordinary media uploads retain their existing command contract');
  await assert.rejects(client.cleanupMagicBackground('../unsafe.png', uploaded.cleanupToken), /Hintergrundpfad/);
  await assert.rejects(client.cleanupMagicBackground(background, 'invalid'), /Bereinigungskennung/);
  assert.equal(cleanups, 1, 'invalid cleanup paths never reach FHEMWEB');
  globalThis.fetch = async () => new Response('', { status: 404 });
  await assert.rejects(client.uploadMagicBackground(), /Magic-Hintergrund: HTTP 404/);
  globalThis.fetch = async () => new Response('');
  await assert.rejects(client.uploadMagicBackground(), /Größe/);
  assert.equal(uploads, 1, 'failed downloads never upload an empty fallback');
  globalThis.fetch = async () => new Response(image);
  client.command = async () => 'Speichern verweigert';
  await assert.rejects(client.uploadMagicBackground(), /Speichern verweigert/);
});

test('commands use same-origin credentials and renew a rejected CSRF token once', async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), ...options });
    if (!options.method) {
      const token = calls.length === 1 ? 'old-token' : 'new-token';
      return new Response('', { headers: { 'X-FHEM-csrfToken': token } });
    }
    if (calls.length === 2) {
      return new Response('CSRF token invalid', { status: 403 });
    }
    return new Response('');
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  await client.setCommand('lamp', 'on');
  assert.equal(calls.length, 4);
  assert.ok(calls.every((call) => call.credentials === 'same-origin' && call.cache === 'no-store'));
  assert.equal(calls[1].body.get('cmd'), 'set lamp on');
  assert.equal(calls[1].body.get('fwcsrf'), 'old-token');
  assert.equal(calls[3].body.get('fwcsrf'), 'new-token');
});

test('invalid device and command inputs never reach FHEMWEB', async () => {
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    throw new Error('unexpected network request');
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.throws(() => new FhemClient('cms\n', 'https://fhem.example/fhem/'), /Device-Name/);
  await assert.rejects(client.setCommand('lamp;set all on', 'on'), /Ungültiger Befehl/);
  await assert.rejects(client.setCommand('lamp\n', 'on'), /Ungültiger Befehl/);
  await assert.rejects(client.setCommand('lamp', 'remoteControl OK;shutdown'), /Ungültiger Befehl/);
  await assert.rejects(client.setCommand('lamp', 'remoteControl\nOK'), /Ungültiger Befehl/);
  await assert.rejects(client.setCommand('lamp', 'remoteControl "OK"'), /Ungültiger Befehl/);
  await assert.rejects(client.setCommand('lamp', 'on', 'on;shutdown'), /Ungültiger Befehl/);
  await assert.rejects(client.setReading('lamp', 'pct', '5;shutdown'), /Ungültiger Sollwert/);
  assert.equal(requests, 0);
});

test('safe multi-word set commands are passed intact to FHEMWEB', async () => {
  const commands = [];
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  client.command = async command => { commands.push(command); return ''; };
  await client.setCommand('LR_SAT', 'remoteControl OK');
  await client.setCommand('lamp', 'pct 55,2');
  assert.deepEqual(commands, ['set LR_SAT remoteControl OK', 'set lamp pct 55,2']);
});

test('icon URLs remain same-origin when FHEMWEB is at the web root', () => {
  const root = new FhemClient('cms', 'https://fhem.example/');
  const nested = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.equal(root.iconUrl('light_on'), '/icons/light_on');
  assert.equal(nested.iconUrl('light_on'), '/fhem/icons/light_on');
  assert.equal(root.iconUrl('../invalid'), '');
  globalThis.window = {location:{href:'https://stapetz.github.io/fhem-cms/?demo=true',
    search:'?demo=true',hostname:'stapetz.github.io'}};
  const demo = new FhemClient('cms', 'https://stapetz.github.io/');
  assert.equal(demo.iconUrl('battery-full'), '/fhem-cms/icons/battery-full.svg');
  assert.equal(demo.iconUrl('battery-full.svg'), '/fhem-cms/icons/battery-full.svg');
});

test('history waits for asynchronous DbLog results and surfaces worker errors', async () => {
  const commands = [];
  let replies = [
    { status: 'pending' },
    { status: 'pending' },
    { source: 'dblog', points: [[1, 2, 2, 2]] },
  ];
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    commands.push(options.body.get('cmd'));
    return new Response(JSON.stringify(replies.shift()));
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.deepEqual(await client.history('Temp', 'temperature'), {
    source: 'dblog', points: [[1, 2, 2, 2]],
  });
  assert.equal(commands.length, 3);
  assert.ok(commands.every((command) => command === 'get cms history Temp temperature 24h auto auto'));

  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    return new Response(JSON.stringify({ status: 'error', message: 'DbLog-Abfrage fehlgeschlagen' }));
  };
  await assert.rejects(client.history('Temp', 'temperature'), /DbLog-Abfrage fehlgeschlagen/);
});

test('history accepts bounded custom ranges and calendar granularities', async () => {
  const commands = [];
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    commands.push(options.body.get('cmd'));
    return new Response(JSON.stringify({source:'filelog', points:[]}));
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  for (const granularity of ['1w', '1mo', '1y']) {
    await client.history('Temp', 'temperature', '1700000000_1700100000', granularity, 'filelog');
  }
  assert.equal(commands.length, 3);
  assert.match(commands[1], /1700000000_1700100000 1mo filelog$/);
  await assert.rejects(client.history('Temp', 'temperature', '1_400000000', 'auto'), /Ungültige Verlaufsabfrage/);
  await assert.rejects(client.history('Temp', 'temperature', '20_10', 'auto'), /Ungültige Verlaufsabfrage/);
  const start = Date.UTC(2020, 0, 1) / 1000;
  const end = Date.UTC(2030, 0, 1) / 1000;
  await client.history('Temp', 'temperature', `${start}_${end}`, '1y');
  await assert.rejects(client.history('Temp', 'temperature', `${start}_${end + 7200}`, 'auto'), /Ungültige Verlaufsabfrage/);
  assert.equal(commands.length, 4, 'invalid ranges never reach FHEM');
});

test('log reading discovery polls asynchronous results and validates source responses', async () => {
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  const commands = [];
  const replies = [
    JSON.stringify({ status: 'pending' }),
    JSON.stringify({ source: 'dblog', readings: ['temperature', 'bad reading'] }),
  ];
  client.command = async (command) => {
    commands.push(command);
    return replies.shift();
  };
  assert.deepEqual(await client.logReadings('Thermometer'), {
    source: 'dblog', readings: ['temperature'],
  });
  assert.equal(commands.length, 2);
  assert.ok(commands.every((command) => command === 'get cms logreadings Thermometer auto'));

  client.command = async () => 'Kein DbLog- oder FileLog-Device gefunden';
  await assert.rejects(client.logReadings('Thermometer'), /Kein DbLog- oder FileLog-Device gefunden/);
  client.command = async () => JSON.stringify({ source: 'unknown', readings: [] });
  await assert.rejects(client.logReadings('Thermometer'), /ungültige Reading-Liste/);
});

test('bulk logged-device discovery uses the shared cache and supports cancellation', async () => {
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  const commands = [];
  client.command = async command => {
    commands.push(command);
    return JSON.stringify({devices: ['Solar', 'invalid name'], warnings: ['Veraltet']});
  };
  assert.deepEqual(await client.logDevices('filelog'), {devices: ['Solar'], warnings: ['Veraltet']});
  assert.deepEqual(commands, ['get cms logdevices filelog']);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(client.logDevices('auto', controller.signal), {name: 'AbortError'});
  await assert.rejects(client.logDevices('invalid'), /Ungültige Quelle/);
});

test('preview services expose only reads and explicitly reject actions', async () => {
  const calls = [];
  const client = {
    iconUrl(name) { calls.push(['icon', name]); return '/fhem/icons/test'; },
    async history(...args) { calls.push(['history', ...args]); return { points: [] }; },
    setCommand() { throw new Error('write method must never be reached'); },
    setReading() { throw new Error('write method must never be reached'); },
  };
  const services = createPreviewServices(client);
  assert.equal(services.iconUrl('test'), '/fhem/icons/test');
  assert.deepEqual(await services.history('Temp', 'state', '24h', 'auto', 'auto'), { points: [] });
  assert.throws(() => services.setCommand('Lamp', 'on'), /Vorschau deaktiviert/);
  assert.throws(() => services.setTarget({}, 20), /Vorschau deaktiviert/);
  assert.equal(services.saveWidget, undefined);
  assert.equal(services.uploadMedia, undefined);
  assert.ok(Object.isFrozen(services));
  assert.deepEqual(calls, [['icon', 'test'], ['history', 'Temp', 'state', '24h', 'auto', 'auto']]);
  assert.throws(() => createPreviewServices({}), /nicht verfügbar/);
});

test('migration preview sends a read-only encoded plan and validates the reply', async () => {
  const plan = { navigation: { col: 1, row: 1, w: 12, h: 1 }, pages: [] };
  const calls = [];
  let answer = { config: { schemaVersion: 5 }, source: { schemaVersion: 4 }, token: 'a'.repeat(64) };
  globalThis.fetch = async (url, options) => {
    calls.push(options);
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    return new Response(JSON.stringify(answer));
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.deepEqual(await client.previewMigration(plan), answer);
  const command = calls[1].body.get('cmd');
  assert.match(command, /^get cms migrationpreview [A-Za-z0-9+/]+=*$/);
  assert.deepEqual(JSON.parse(atob(command.split(' ')[3])), plan);
  assert.equal(calls[1].body.get('fwcsrf'), 'token');
  answer = { config: { schemaVersion: 4 }, source: { schemaVersion: 4 }, token: 'a'.repeat(64) };
  await assert.rejects(client.previewMigration(plan), /Unerwartete Antwort/);
  answer = { config: { schemaVersion: 5 }, source: { schemaVersion: 4 }, token: 'invalid' };
  await assert.rejects(client.previewMigration(plan), /Unerwartete Antwort/);
});

test('migration source uses the read-only migration state contract', async () => {
  let answer = { schemaVersion: 4, pages: [] };
  const commands = [];
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    commands.push(options.body.get('cmd'));
    return new Response(JSON.stringify(answer));
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.deepEqual(await client.getMigrationSource(), answer);
  for (const invalid of [null, [], {}, { schemaVersion: 5, pages: [] }, { schemaVersion: 4, pages: {} }]) {
    answer = invalid;
    await assert.rejects(client.getMigrationSource(), /Unerwartete Antwort/);
  }
  assert.ok(commands.every((command) => command === 'get cms migrationstate'));
});

test('draft status accepts only an explicit boolean and rejects malformed responses', async () => {
  let answer = '{"draft":false}';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    calls.push(options.body.get('cmd'));
    return new Response(answer);
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.equal(await client.hasDraft(), false);
  answer = '{"draft":true}';
  assert.equal(await client.hasDraft(), true);
  for (const invalid of ['{}', 'null', '[]', '{"draft":null}', '{"draft":"false"}', '{"draft":0}', 'true']) {
    answer = invalid;
    await assert.rejects(client.hasDraft(), /Unerwartete Antwort für den Entwurfsstatus/);
  }
  answer = 'Zugriff verweigert';
  await assert.rejects(client.hasDraft(), /Zugriff verweigert/);
  assert.ok(calls.every((command) => command === 'get cms status'));
});

test('jsonlist reports malformed responses instead of treating them as empty device lists', async () => {
  let answer = '{"Results":[]}';
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    return new Response(answer);
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.deepEqual(await client.jsonlist('Temp'), []);
  for (const invalid of ['null', '[]', '{}', '{"Results":null}', '{"Results":{}}']) {
    answer = invalid;
    await assert.rejects(client.jsonlist('Temp'), /ungültige Geräteliste/);
  }
  answer = 'not-json';
  await assert.rejects(client.jsonlist('Temp'), /keine gültigen Gerätedaten/);
});

test('jsonlist exposes every room while keeping the legacy first room field', async () => {
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    return new Response(JSON.stringify({
      Results: [{
        Name: 'LivingSensor',
        Attributes: { room: 'Living, Kitchen, Living' },
        Readings: {},
      }],
    }));
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.deepEqual(await client.jsonlist('.*'), [{
    name: 'LivingSensor',
    alias: '',
    type: '',
    room: 'Living',
    rooms: ['Living', 'Kitchen'],
    parent: '',
    readings: {},
    sets: '',
  }]);
});

test('jsonlist exposes safe discovery hints and reports invalid metadata', async () => {
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    return new Response(JSON.stringify({Results:[
      {Name:'Lamp', Attributes:{group:'Lampen, Büro, Lampen', genericDeviceType:'light', genericDisplayType:'light', fm_type:'lamp,smarttogglebutton',
        webCmd:'on:off'}, PossibleSets:'toggle', Readings:{state:{Value:'off'}}},
      {Name:'Invalid', Attributes:{group:'Valid,\nInjected', genericDeviceType:'light\non',
        genericDisplayType:'light\non', fm_type:'lamp\non'}, Readings:{}},
      {Name:'TooLong', Attributes:{group:'a'.repeat(129), genericDeviceType:'b'.repeat(65),
        genericDisplayType:'a'.repeat(65)}, Readings:{}},
      {Name:'TooMany', Attributes:{group:Array.from({length:51}, (_, i) => `g${i}`).join(',')}, Readings:{}},
    ]}));
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  const [lamp, invalid, tooLong, tooMany] = await client.jsonlist('.*');
  assert.deepEqual(lamp.groups, ['Lampen', 'Büro']);
  assert.equal(lamp.genericDeviceType, 'light');
  assert.equal(lamp.genericDisplayType, 'light');
  assert.deepEqual(lamp.fmTypes, ['lamp', 'smarttogglebutton']);
  assert.equal(lamp.sets, 'toggle', 'webCmd never adds available commands');
  assert.deepEqual(invalid.metadataWarnings, ['group', 'genericDeviceType', 'genericDisplayType', 'fm_type']);
  assert.equal(Object.hasOwn(invalid, 'groups'), false);
  assert.equal(Object.hasOwn(invalid, 'genericDeviceType'), false);
  assert.equal(Object.hasOwn(invalid, 'genericDisplayType'), false);
  assert.equal(Object.hasOwn(invalid, 'fmTypes'), false);
  assert.deepEqual(tooLong.metadataWarnings, ['group', 'genericDeviceType', 'genericDisplayType']);
  assert.deepEqual(tooMany.metadataWarnings, ['group']);
});

test('versioned state uses a read-only command and checks the response shape', async () => {
  const calls = [];
  let answer = { live: { schemaVersion: 5 }, draft: null, token: 'a'.repeat(64) };
  globalThis.fetch = async (url, options) => {
    calls.push(options);
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    return new Response(JSON.stringify(answer));
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.deepEqual(await client.getVersion5State(), answer);
  assert.equal(calls[1].body.get('cmd'), 'get cms version5state');
  assert.equal(calls[1].body.get('fwcsrf'), 'token');
  answer = { live: { schemaVersion: '05' }, draft: { schemaVersion: 5 }, token: 'b'.repeat(64) };
  assert.deepEqual(await client.getVersion5State(), answer);
  answer = { live: { schemaVersion: 5 }, draft: null, token: 'a'.repeat(64), setupIdentity: 'c'.repeat(64) };
  assert.deepEqual(await client.getVersion5State(), answer);
  for (const invalid of [
    { live: { schemaVersion: 4 }, draft: null, token: 'a'.repeat(64) },
    { live: { schemaVersion: 5 }, draft: { schemaVersion: 4 }, token: 'a'.repeat(64) },
    { live: { schemaVersion: 5 }, token: 'a'.repeat(64) },
    { live: { schemaVersion: 5 }, draft: null, token: 'invalid' },
    { live: { schemaVersion: 5 }, draft: null, token: 'a'.repeat(64), setupIdentity: 'invalid' },
  ]) {
    answer = invalid;
    await assert.rejects(client.getVersion5State(), /Unerwartete Antwort/);
  }
});

test('blueprint commands validate revisions and preserve the device-scoped list', async () => {
  const calls = [];
  let answer = { items: [{ name: 'Status', widget: { id: 'w1', type: 'text' } }], token: 'a'.repeat(64) };
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    calls.push(options.body.get('cmd'));
    return new Response(JSON.stringify(answer));
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.deepEqual(await client.getBlueprints(), answer);
  assert.equal(calls[0], 'get cms version5blueprints');
  const next = [{ name: 'Status', widget: { id: 'w1', type: 'text' } }];
  answer = { token: 'b'.repeat(64) };
  assert.deepEqual(await client.saveBlueprints(next, 'a'.repeat(64)), answer);
  assert.match(calls[1], /^set cms version5blueprints a{64} /);
  answer = { items: [], token: 'invalid' };
  await assert.rejects(client.getBlueprints(), /Vorlagenliste/);
  await assert.rejects(client.saveBlueprints([], 'stale'), /Ungültige Vorlagenänderung/);
});

test('layout format uses a read-only command and rejects ambiguous responses', async () => {
  let answer = '{"schemaVersion":4}';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    calls.push(options.body.get('cmd'));
    return new Response(answer);
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  assert.equal(await client.getLayoutFormat(), 4);
  answer = '{"schemaVersion":5}';
  assert.equal(await client.getLayoutFormat(), 5);
  for (const invalid of ['null', '[]', '{}', '{"schemaVersion":"5"}', '{"schemaVersion":6}', '{"schemaVersion":true}']) {
    answer = invalid;
    await assert.rejects(client.getLayoutFormat(), /Unerwartete Antwort/);
  }
  answer = 'Zugriff verweigert';
  await assert.rejects(client.getLayoutFormat(), /Zugriff verweigert/);
  assert.ok(calls.every((command) => command === 'get cms layoutformat'));
});

test('migration restore preview validates backup name and response without writes', async () => {
  const calls = [];
  let answer = { live: { schemaVersion: 5 }, backup: { schemaVersion: 1 }, token: 'c'.repeat(64) };
  globalThis.fetch = async (url, options) => {
    calls.push(options);
    if (!options.method) return new Response('', { headers: { 'X-FHEM-csrfToken': 'token' } });
    return new Response(JSON.stringify(answer));
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  await assert.rejects(client.previewMigrationRestore('../config.json'), /Ungültiger Backup/);
  await assert.rejects(client.previewMigrationRestore('config.json.20000101-000000.bak\n'), /Ungültiger Backup/);
  assert.equal(calls.length, 0);
  assert.deepEqual(await client.previewMigrationRestore('config.json.20000101-000000.bak'), answer);
  assert.equal(calls[1].body.get('cmd'), 'get cms migrationrestorepreview config.json.20000101-000000.bak');
  for (const invalid of [
    { live: { schemaVersion: 6 }, backup: { schemaVersion: 1 }, token: 'c'.repeat(64) },
    { live: { schemaVersion: 5 }, backup: null, token: 'c'.repeat(64) },
    { live: { schemaVersion: 5 }, backup: { schemaVersion: 1 }, token: 'bad' },
    { live: { schemaVersion: 5 }, backup: { schemaVersion: 1 }, token: `${'c'.repeat(64)}\n` },
  ]) {
    answer = invalid;
    await assert.rejects(client.previewMigrationRestore('config.json.20000101-000000.bak'), /Unerwartete Antwort/);
  }
  answer = ['config.json.20000101-000000.bak'];
  assert.deepEqual(await client.getMigrationBackups(), answer);
  assert.equal(calls.at(-1).body.get('cmd'), 'get cms migrationbackups');
  answer = ['../config.json'];
  await assert.rejects(client.getMigrationBackups(), /Unerwartete Antwort/);
});

test('subscriptions filter names, reconnect after close, and stop after unsubscribe', () => {
  const sockets = [];
  const timers = new Map();
  let nextTimer = 0;
  class Socket {
    constructor(url) {
      this.url = url;
      this.listeners = {};
      sockets.push(this);
    }
    addEventListener(type, callback) {
      this.listeners[type] = callback;
    }
    emit(type, value = {}) {
      this.listeners[type]?.(value);
    }
    close() {
      this.emit('close');
    }
  }
  globalThis.WebSocket = Socket;
  globalThis.window = {
    WebSocket: Socket,
    setTimeout(callback, delay) {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  const states = [];
  const events = [];
  client.subscribe(['lamp', 'lamp', 'bad;name'], (name) => events.push(name), (state) => states.push(state));
  const url = sockets[0].url;
  assert.equal(url.protocol, 'wss:');
  assert.match(url.searchParams.get('inform'), /filter=NAME=lamp;/);
  sockets[0].emit('open');
  sockets[0].emit('message', { data: '["lamp","on"]\n["other","on"]\ninvalid' });
  assert.deepEqual(states, ['live']);
  assert.deepEqual(events, ['lamp']);
  sockets[0].emit('close');
  assert.deepEqual(states, ['live', 'polling']);
  const timer = [...timers.values()][0];
  assert.equal(timer.delay, 1000);
  timers.clear();
  timer.callback();
  assert.equal(sockets.length, 2);
  sockets[0].emit('open');
  sockets[0].emit('message', { data: '["lamp","old"]' });
  sockets[0].emit('close');
  assert.deepEqual(states, ['live', 'polling'], 'events from old sockets are ignored');
  assert.deepEqual(events, ['lamp']);
  assert.equal(timers.size, 0, 'old socket does not schedule another reconnect');
  client.unsubscribe();
  sockets[1].emit('open');
  sockets[1].emit('message', { data: '["lamp","old"]' });
  assert.equal(timers.size, 0);
  assert.deepEqual(states, ['live', 'polling']);
  assert.deepEqual(events, ['lamp'], 'unsubscribed socket events are ignored');
});

test('unsubscribe inside polling callback does not schedule reconnection', () => {
  const timers = [];
  class Socket {
    constructor() { this.listeners = {}; }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    close() { this.listeners.close?.(); }
  }
  globalThis.WebSocket = Socket;
  globalThis.window = {
    WebSocket: Socket,
    setTimeout(callback) { timers.push(callback); return timers.length; },
    clearTimeout() {},
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  client.subscribe(['lamp'], () => {}, (state) => { if (state === 'polling') client.unsubscribe(); });
  client.socket.listeners.close();
  assert.equal(client.subscription, null);
  assert.equal(timers.length, 0);
});

test('missing WebSocket reports polling without connecting', () => {
  globalThis.window = { clearTimeout() {} };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  const states = [];
  client.subscribe(['lamp'], () => {}, (state) => states.push(state));
  assert.deepEqual(states, ['polling']);
});

test('subscribeAll receives complete FHEMWEB status records and reconnects independently', () => {
  const sockets = [];
  const timers = new Map();
  let nextTimer = 0;
  class Socket {
    constructor(url) {
      this.url = url;
      this.listeners = {};
      sockets.push(this);
    }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    emit(type, value = {}) { this.listeners[type]?.(value); }
    close() { this.emit('close'); }
  }
  globalThis.WebSocket = Socket;
  globalThis.window = {
    WebSocket: Socket,
    setTimeout(callback, delay) {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  const states = [];
  const events = [];
  client.subscribeAll((event) => events.push(event), (state) => states.push(state));
  assert.equal(new URL(sockets[0].url).searchParams.get('inform'), 'type=status;filter=room=all;fmt=JSON');
  assert.deepEqual(states, ['connecting']);

  sockets[0].emit('open');
  sockets[0].emit('message', { data: '["lamp-reading","on","on"]\n["#FHEMWEB:WEB","ignored",""]\ninvalid' });
  assert.deepEqual(states, ['connecting', 'live']);
  assert.deepEqual(events, [['lamp-reading', 'on', 'on'], ['#FHEMWEB:WEB', 'ignored', '']]);

  sockets[0].emit('close');
  assert.deepEqual(states, ['connecting', 'live', 'reconnecting']);
  assert.equal([...timers.values()][0].delay, 1000);
  client.unsubscribe();
  assert.equal(timers.size, 0);
  sockets[0].emit('message', { data: '["lamp-reading","old","old"]' });
  assert.equal(events.length, 2, 'unsubscribed socket events are ignored');
});

test('subscribeAll reports an unavailable WebSocket without falling back to polling', () => {
  globalThis.window = { clearTimeout() {} };
  const client = new FhemClient('cms', 'https://fhem.example/fhem/');
  const states = [];
  client.subscribeAll(() => {}, (state) => states.push(state));
  assert.deepEqual(states, ['unavailable']);
});
