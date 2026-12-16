import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFtuiImport, ftuiWidgetKey } from '../www/fhem-cms/js/ftui-import-mapping.js';
import { schema5GridItems } from '../www/fhem-cms/js/fcui-schema5-layout.js';
import { Schema5DraftController } from '../www/fhem-cms/js/fcui-schema5-draft.js';

const live = () => ({
  schemaVersion: 5, theme: 'dark', settings: { layoutMode: 'grid', gridColumns: 12 },
  navigation: { orientation: 'horizontal', grid: { col: 1, row: 1, w: 12, h: 1 } },
  pages: [{ id: 'start', title: 'Start', widgets: [] }],
});
const source = (rawType, options = {}) => ({
  rawType, device: 'Lamp', parentWidget: -1, read: { device: 'Lamp', reading: 'state', implicit: false },
  write: { command: null, on: null, off: null }, fields: {}, text: '', ...options,
});
const document = (widgets, sourceFile = 'index.html') => ({
  sourceFile, version: 'FTUI2', pageName: 'Raum', widgetCount: widgets.length, warnings: [],
  grid: { columns: 17, rows: 4 }, tiles: [{ col: 2, row: 1, width: 4, height: 4, title: 'Raum', widgets }],
});
const key = index => ftuiWidgetKey('index.html', 0, index);

test('FTUI mappings require separate reviewed commands and produce safe placeholders', () => {
  const config = live(), before = JSON.stringify(config);
  const input = document([
    source('label'), source('switch', { write: { command: null, on: 'on', off: 'off' } }),
    source('push', { write: { command: 'toggle', on: null, off: null } }),
    source('dimmer', { write: { command: 'pct', on: null, off: null } }),
    source('thermostat', { write: { command: 'desired-temp' }, fields: { temp: 'measured-temp', 'desired-temp': 'desired-temp' } }),
    source('fuip_popup'), source('label', { device: null, read: { device: null, reading: null, implicit: true },
      text: '<script>bad()</script>{{Private:state}}' }),
  ]);
  const result = buildFtuiImport(config, [input]);
  assert.equal(result.counts.mapped, 2);
  assert.equal(result.counts.review, 4);
  assert.equal(result.counts.unsupported, 1);
  assert.equal(result.candidate.pages[1].widgets.filter(widget => widget.type === 'text').length, 6);
  assert.ok(!result.candidate.pages[1].widgets[6].html.includes('<script>'));
  assert.ok(!result.candidate.pages[1].widgets[6].html.includes('{{'));
  assert.equal(JSON.stringify(config), before);
  const overrides = Object.fromEntries([1, 2, 3, 4].map(index => [key(index), { approveWrite: true }]));
  const approved = buildFtuiImport(config, [input], overrides);
  assert.deepEqual(approved.candidate.pages[1].widgets.slice(1, 5).map(widget => widget.type),
    ['fhem-switch', 'fhem-button', 'fhem-slider', 'thermostat']);
  assert.equal(approved.candidate.pages[1].widgets[3].command, 'pct');
  assert.equal(approved.candidate.pages[1].widgets[3].reading, 'state');
  assert.deepEqual(approved.candidate.pages[1].widgets[4].readings, { actual: 'measured-temp', target: 'desired-temp' });
  schema5GridItems(approved.candidate, approved.pages[0]);
  const dangerous = buildFtuiImport(config, [document([source('push', { write: { command: 'on;delete Lamp' } })])],
    { [key(0)]: { approveWrite: true } });
  assert.equal(dangerous.counts.review, 1);
  assert.equal(dangerous.candidate.pages[1].widgets[0].type, 'text');
  const outputOnly = document([source('button', { device: null, read: { device: null, reading: null, implicit: true },
    write: { device: 'Lamp', command: 'toggle' } })]);
  const button = buildFtuiImport(config, [outputOnly], { [key(0)]: { approveWrite: true } });
  assert.equal(button.candidate.pages[1].widgets[0].device, 'Lamp');
  assert.equal(button.candidate.pages[1].widgets[0].command, 'toggle');
});

test('FTUI multipage links resolve relative paths and preserve all existing CMS data', () => {
  const config = live();
  config.pages[0].widgets.push({ id: 'ftui-widget-1-1', type: 'text', html: '<p>Existing</p>',
    grid: { col: 1, row: 2, w: 4, h: 3 } });
  const before = structuredClone(config);
  const first = document([source('link', { pageReference: 'rooms/light.html' }), source('link', { pageReference: 'missing.html' })]);
  const second = document([source('label')], 'rooms/light.html');
  const result = buildFtuiImport(config, [first, second]);
  assert.deepEqual(result.candidate.pages[0], before.pages[0]);
  assert.equal(result.candidate.pages[1].widgets[0].links[0].page, result.pages[1]);
  assert.equal(result.candidate.pages[1].widgets[1].type, 'text');
  assert.equal(result.rows[1].codes[0], 'MISSING_LINK_TARGET');
  const ids = result.candidate.pages.flatMap(page => page.widgets.map(widget => widget.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.throws(() => buildFtuiImport(config, [first, first]), /doppelter/);
  assert.throws(() => buildFtuiImport(config, [document([], '../private.html')]), /Seitenpfad/);
  assert.ok(!JSON.stringify(result.candidate).includes('missing.html'));
});

test('FTUI transformations and semantic attributes are never silently dropped', () => {
  const transformed = source('label', { read: { device: 'Meter', reading: 'power', transforms: [{ name: 'round', argument: 2 }] } });
  const result = buildFtuiImport(live(), [document([transformed])]);
  assert.equal(result.candidate.pages[1].widgets[0].html, '<p>{{Meter:power|round(2)}}</p>');
  transformed.read.transforms.push({ name: 'multiply', argument: 1000 });
  const unsupported = buildFtuiImport(live(), [document([transformed])]);
  assert.equal(unsupported.counts.review, 1);
  assert.ok(!unsupported.candidate.pages[1].widgets[0].html.includes('{{'));
  const attrs = document([source('label')]);
  attrs.warnings.push({ code: 'UNMAPPED_ATTRIBUTES', tile: 0, widget: 0 });
  assert.equal(buildFtuiImport(live(), [attrs]).counts.review, 1);
  assert.equal(buildFtuiImport(live(), [attrs], { [key(0)]: { type: 'fhem-value' } }).counts.mapped, 1);
  attrs.tiles[0].widgets[0].rawType = 'fuip_popup';
  assert.equal(buildFtuiImport(live(), [attrs]).counts.unsupported, 1,
    'unsupported widgets remain unsupported even with unmapped attributes');
});

test('FTUI images require explicit existing asset selection and source URLs are not stored', () => {
  const input = document([source('image')]);
  assert.equal(buildFtuiImport(live(), [input]).counts.review, 1);
  const result = buildFtuiImport(live(), [input], { [key(0)]: { asset: `media/${'a'.repeat(32)}.png` } });
  assert.equal(result.counts.mapped, 1);
  assert.match(result.candidate.pages[1].widgets[0].html, /<img src="media\//);
  assert.equal(buildFtuiImport(live(), [input], { [key(0)]: { asset: 'https://remote/private.png' } }).counts.review, 1);
});

test('FTUI import enforces page, geometry and payload limits with explicit failures', () => {
  const docs = Array.from({ length: 50 }, (_, index) => document([], `page${index}.html`));
  assert.throws(() => buildFtuiImport(live(), docs), /50/);
  const tall = document([source('label')]); tall.tiles[0].row = 1000;
  assert.throws(() => buildFtuiImport(live(), [tall]), /Rasterhöhe/);
  const many = document(Array.from({ length: 201 }, () => source('label')));
  assert.throws(() => buildFtuiImport(live(), [many]), /200/);
  const oversized = live();
  oversized.pages[0].widgets.push({ id: 'large', type: 'text', html: 'x'.repeat(1048576),
    grid: { col: 1, row: 2, w: 4, h: 3 } });
  assert.throws(() => buildFtuiImport(oversized, [document([])]), /maximal 1 MiB/);
});

test('FTUI append import survives real Perl draft save and reload without early publication', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cms-ftui-'));
  const perl = `
use strict; use warnings;
use JSON::PP (); use MIME::Base64 qw(decode_base64);
sub Log3 {}
require './FHEM/01_FHEMCMS.pm';
my ($dir, $op, @args) = @ARGV;
my ($result, $error);
if ($op eq 'read') { ($result,$error) = FHEMCMS_ReadVersion5State($dir); }
elsif ($op eq 'save') {
  $error = FHEMCMS_WriteVersion5Draft($dir, JSON::PP->new->utf8->decode(decode_base64($args[0])), $args[1]);
} else { die 'Unexpected operation'; }
print JSON::PP->new->utf8->canonical->encode({ result=>$result, error=>$error });
`;
  try {
    const original = JSON.stringify(live());
    await writeFile(join(dir, 'config.json'), original);
    const invoke = (op, ...args) => {
      const process = spawnSync('perl', ['-e', perl, dir, op, ...args], { encoding: 'utf8' });
      if (process.status !== 0) throw new Error(process.stderr);
      const reply = JSON.parse(process.stdout);
      if (reply.error) throw new Error(reply.error);
      return reply.result;
    };
    const controller = new Schema5DraftController({
      read: async () => invoke('read'),
      save: async (candidate, token) => invoke('save', Buffer.from(JSON.stringify(candidate)).toString('base64'), token),
      publish: async () => { throw new Error('Unexpected publication'); },
      discard: async () => { throw new Error('Unexpected discard'); },
    });
    const state = await controller.reload();
    const draft = structuredClone(state.live);
    draft.pages[0].title = 'Vorhandener Entwurf';
    await controller.saveDraft(draft, state.token);
    const current = controller.snapshot();
    const docs = [document([source('label'), source('push', { write: { command: 'toggle' } }),
      source('clock'), source('symbol', { fields: { states: '["on","off"]', icons: '["on.svg","off.svg"]',
        colors: '["#ff0000","#000000"]' } }), source('chart'),
      source('table', { rows: [{ device: 'Sensor', reading: 'battery', label: 'Batterie' }] })],
    ), document([source('link', { pageReference: 'index.html' })], 'second.html')];
    const result = buildFtuiImport(current.draft, docs, {
      [key(1)]: { approveWrite: true }, [key(4)]: { type: 'fhem-chart' },
    });
    result.candidate.pages[1].widgets.push({ id: 'html-mapping-test', type: 'fhem-html', devices: ['Sensor'],
      html: '<span>{{Sensor:temperature}}</span>', grid: { col: 1, row: 20, w: 4, h: 3 } });
    await controller.saveDraft(result.candidate, current.token);
    const reloaded = await controller.reload();
    assert.deepEqual(reloaded.draft, result.candidate);
    assert.equal(reloaded.draft.pages[0].title, 'Vorhandener Entwurf');
    assert.equal(await readFile(join(dir, 'config.json'), 'utf8'), original);
    await assert.rejects(controller.saveDraft(result.candidate, current.token), /veraltet/);
    assert.equal(await readFile(join(dir, 'config.json'), 'utf8'), original);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
