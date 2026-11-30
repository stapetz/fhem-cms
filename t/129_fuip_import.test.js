import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFuipMigration, validateFuipMigration } from '../www/fhem-cms/js/fuip-import-parser.js';
import { buildFtuiImport } from '../www/fhem-cms/js/ftui-import-mapping.js';
import { FhemClient } from '../www/fhem-cms/js/fhem-client.js';
const config = {
  schemaVersion: 5, theme: 'dark', settings: { layoutMode: 'grid', gridColumns: 12 },
  navigation: { orientation: 'horizontal', grid: { col: 1, row: 1, w: 12, h: 1 } },
  pages: [{ id: 'start', title: 'Start', widgets: [] }],
};
const data = () => ({ format: 'FUIP', version: 1, source: 'loaded', device: 'iPad', pages: [
  { id: 'home', title: 'Home', viewCount: 4, cells: [{ fields: { posX: '0', posY: '1', width: '2' }, views: [
    { class: 'FUIP::View::Reading', fields: { reading: { device: 'Sensor', reading: 'temperature' } } },
    { class: 'FUIP::View::Push', fields: { device: 'Lamp', set: 'on', option: '' } },
    { class: 'FUIP::View::MenuItem', fields: { pageid: 'room', text: 'Room' } },
    { class: 'FUIP::View::Html', fields: {} },
  ] }] },
  { id: 'room', title: 'Room', viewCount: 1, cells: [{ fields: {}, views: [
    { class: 'FUIP::View::Title', fields: { text: '<script>must stay text</script>{{Lamp:state}}' } },
  ] }] },
] });
test('FUIP uses shared reviewed append-only mapping and resolves selected page links', () => {
  const source = data(), before = structuredClone(source);
  const docs = parseFuipMigration(source);
  const plan = buildFtuiImport(config, docs);
  assert.deepEqual(source, before);
  assert.deepEqual(plan.candidate.pages[0], config.pages[0]);
  assert.equal(plan.counts.mapped, 3);
  assert.equal(plan.counts.review, 2);
  assert.equal(plan.counts.unsupported, 0);
  assert.equal(plan.candidate.pages[1].widgets[0].reading, 'temperature');
  assert.equal(plan.candidate.pages[1].widgets[2].links[0].page, plan.candidate.pages[2].id);
  assert.match(plan.candidate.pages[2].widgets[0].html, /&lt;script&gt;/);
  assert.ok(!plan.candidate.pages[2].widgets[0].html.includes('{{Lamp'));
  const approved = buildFtuiImport(config, docs, { [`${docs[0].sourceFile}::0:1`]: { approveWrite: true } });
  assert.equal(approved.candidate.pages[1].widgets[1].command, 'on');
  assert.equal(buildFtuiImport(config, [docs[0]]).counts.review, 3, 'missing target stays review');
});
test('FUIP rejects malformed, oversized and duplicate configurations', () => {
  for (const mutate of [
    value => { value.pages[0].viewCount = 99; },
    value => { value.pages[1].id = 'home'; },
    value => { value.pages[0].cells[0].views[0].fields.reading.reading = 'bad\n'; },
    value => { value.pages[0].cells[0].views[0].class = 'eval()'; },
    value => { value.pages[0].cells[0].views = Array(201).fill(value.pages[0].cells[0].views[0]); },
    value => { value.pages = Array(51).fill(value.pages[0]); },
    value => { value.extra = 'x'.repeat(1048576); },
  ]) { const value = data(); mutate(value); assert.throws(() => validateFuipMigration(value), /Ungültig/); }
  assert.throws(() => validateFuipMigration(data(), 'Other'), /Ungültig/);
  const remote = data();
  remote.pages[0].cells[0].views[0].fields.sysid = 'remote';
  assert.equal(buildFtuiImport(config, parseFuipMigration(remote)).counts.unsupported, 1);
  const multi = data();
  multi.pages[0].cells[0].views[0] = { class: 'FUIP::View::ReadingsList', fields: { complexFields: ['device', 'reading'] } };
  const docs = parseFuipMigration(multi);
  assert.equal(buildFtuiImport(config, docs).counts.review, 3);
  multi.pages[0].cells[0].views[0].fields.complexFields = ['secret'];
  assert.throws(() => parseFuipMigration(multi), /Ungültig/);
});
test('FUIP transport and original links are read-only and constrained to source paths', async () => {
  const client = new FhemClient('CMS', 'http://localhost/fhem/?old=1#old');
  let command;
  client.command = async value => { command = value; return JSON.stringify(data()); };
  await client.fuipMigration('iPad');
  assert.equal(command, 'get CMS fuipmigration iPad');
  await assert.rejects(client.fuipMigration('bad;cmd'), /Ungültig/);
  assert.equal(client.fuipSourceUrl('ipad', 'rooms/Living room'), 'http://localhost/fhem/ipad/page/rooms/Living%20room');
  assert.equal(client.ftuiSourceUrl('ftui', 'index.html'), 'http://localhost/fhem/ftui/index.html');
  for (const path of ['..', 'room/../other', 'room\n', '/root']) {
    assert.throws(() => client.fuipSourceUrl('ipad', path), /Ungültig/);
  }
  client.command = async () => JSON.stringify({ devices: [
    { name: 'ui', alias: 'Tablet View', type: 'FUIP', status: 'available', format: 'FUIP' },
  ] });
  assert.equal((await client.ftuiDevices())[0].alias, 'Tablet View');
  client.command = async () => JSON.stringify({ devices: [
    { name: 'ui', alias: 'bad\n', type: 'FUIP', status: 'available', format: 'FUIP' },
  ] });
  await assert.rejects(client.ftuiDevices(), /Device-Liste/);
  const installations = [{ root: 'tablet', pages: ['index.html'],
    details: { 'index.html': { bytes: 128, modified: 1795950000 } } }];
  client.command = async () => JSON.stringify({ installations });
  assert.equal((await client.ftuiSources())[0].details['index.html'].bytes, 128);
  installations[0].details['index.html'].modified = -1;
  await assert.rejects(client.ftuiSources(), /Seitenliste/);
});
test('FUIP tables map explicit multiple bindings, preserve corrections and enforce native limits', () => {
  const value = data(); value.pages = [value.pages[0]];
  value.pages[0].viewCount = 1;
  value.pages[0].cells[0].views = [{ class: 'FUIP::View::ReadingsList',
    fields: { devices: ['Sensor', 'Lamp'], readings: ['state', 'battery'], complexFields: ['device', 'reading'] } }];
  const docs = parseFuipMigration(value);
  const key = `${docs[0].sourceFile}::0:0`;
  const plan = buildFtuiImport(config, docs, {}, { requireComplete: true });
  assert.equal(plan.unresolved, 0);
  assert.equal(plan.candidate.pages[1].widgets[0].type, 'fhem-table');
  assert.deepEqual(plan.candidate.pages[1].widgets[0].rows, [
    { device: 'Sensor', reading: 'state' }, { device: 'Sensor', reading: 'battery' },
    { device: 'Lamp', reading: 'state' }, { device: 'Lamp', reading: 'battery' },
  ]);
  for (const rows of [[], Array(41).fill({ device: 'Sensor', reading: 'state' }),
    [{ device: 'Sensor', reading: 'state', label: 'x'.repeat(33) }],
    [{ device: 'Sensor', reading: 'state' }, { device: 'Sensor', reading: 'state' }]]) {
    const result = buildFtuiImport(config, docs, { [key]: { rows } }, { requireComplete: true });
    assert.equal(result.unresolved, 1); assert.equal(result.candidate.pages[1].widgets.length, 0);
  }
  const corrected = [{ device: 'Other', reading: 'temperature', label: 'Temperatur', unit: 'C' }];
  assert.deepEqual(buildFtuiImport(config, docs, { [key]: { rows: corrected } }, { requireComplete: true })
    .candidate.pages[1].widgets[0].rows, corrected);
  docs[0].tiles[0].widgets[0].tableReview = true;
  assert.equal(buildFtuiImport(config, docs, {}, { requireComplete: true }).unresolved, 1);
  assert.equal(buildFtuiImport(config, docs, { [key]: { approveTable: true } }, { requireComplete: true }).unresolved, 0);
  value.pages[0].cells[0].views[0] = { class: 'FUIP::View::ViewUnknown', fields: {} };
  const blocked = buildFtuiImport(config, parseFuipMigration(value), {}, { requireComplete: true });
  assert.equal(blocked.unresolved, 1);
  assert.equal(blocked.candidate.pages[1].widgets.length, 0, 'no success-shaped text or empty HTML placeholder');
  value.pages[0].cells[0].views[0] = { class: 'FUIP::ViewTemplInstance', fields: { title: 'Fahrzeug' } };
  const unsupportedTemplate = buildFtuiImport(config, parseFuipMigration(value), {}, { requireComplete: true });
  assert.equal(unsupportedTemplate.unresolved, 1, 'template title alone is not a translated widget');
  assert.equal(unsupportedTemplate.candidate.pages[1].widgets.length, 0);
  value.pages[0].cells[0].views[0] = { class: 'FUIP::View::Window', fields: { device: 'Window', reading: 'state', title: 'Fenster' } };
  const window = buildFtuiImport(config, parseFuipMigration(value), {}, { requireComplete: true });
  assert.equal(window.candidate.pages[1].widgets[0].title, 'Fenster', 'FUIP title becomes the CMS widget title');
  assert.equal(window.candidate.pages[1].widgets[0].type, 'fhem-value', 'window state maps to an actual live reading');
  assert.equal(window.candidate.pages[1].widgets[0].reading, 'state');
});
