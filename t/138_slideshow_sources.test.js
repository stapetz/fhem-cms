import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveSlideshowSources } from '../www/fhem-cms/js/slideshow-sources.js';
import { SlideshowPlayback } from '../www/fhem-cms/js/slideshow-playback.js';

const id = value => value.toString(16).padStart(32, '0');
const image = (value, name, folder = 'root') => ({
  id: id(value), name, folder, image: true, bytes: 1, href: `media/${id(value)}.png`,
});
const folder = id(100);
const state = () => ({
  token: 'a'.repeat(64), folders: [{ id: folder, name: 'Album', parent: 'root' }],
  policy: { types: { png: true }, imageBytes: 10, documentBytes: 10, totalBytes: 100 },
  assets: [image(1, 'Zimmer'), image(2, 'Apfel'), image(3, 'Bad', folder),
    { id: id(4), name: 'Dokument', folder: 'root', image: false, bytes: 1,
      href: `../../fhemcms-assets/CMS/${id(4)}` }],
  totalBytes: 4,
});

test('explicit files retain user order and report deleted or non-image entries', () => {
  const result = resolveSlideshowSources(state(),
    { mode: 'files', ids: [id(2), id(4), id(9), id(1)], order: 'manual' });
  assert.deepEqual(result.sources, [image(2, '').href, image(1, '').href]);
  assert.deepEqual(result.missing, [id(4), id(9)]);
});

test('folders are resolved anew and include only their immediate image assets', () => {
  const catalog = state();
  const selection = { mode: 'folder', folder: 'root', order: 'name' };
  assert.deepEqual(resolveSlideshowSources(catalog, selection).sources,
    [image(2, '').href, image(1, '').href]);
  catalog.assets.push(image(5, 'Birne'));
  catalog.totalBytes++;
  assert.deepEqual(resolveSlideshowSources(catalog, selection).sources,
    [image(2, '').href, image(5, '').href, image(1, '').href]);
  assert.deepEqual(resolveSlideshowSources(catalog, { mode: 'folder', folder, order: 'name' }).sources,
    [image(3, '').href]);
});

test('a refreshed folder can replace playback sources without retaining removed images', async () => {
  const catalog = state();
  const selection = { mode: 'folder', folder: 'root', order: 'name' };
  const changes = [];
  const player = new SlideshowPlayback({
    load: async () => {},
    onChange: change => changes.push(change),
  });
  try {
    let result = resolveSlideshowSources(catalog, selection);
    await player.configure({ sources: result.sources, autoplay: false, interval: 10 });
    assert.equal(changes.at(-1).source, image(2, '').href);
    catalog.assets = catalog.assets.filter(asset => asset.id !== id(2));
    catalog.assets.push(image(5, 'Birne'));
    result = resolveSlideshowSources(catalog, selection);
    await player.configure({ sources: result.sources, autoplay: false, interval: 10 });
    assert.equal(changes.at(-1).source, image(5, '').href);
    assert.equal(player.sources.includes(image(2, '').href), false);
  } finally { player.dispose(); }
});

test('shuffle is bounded and validates the random source', () => {
  const selection = { mode: 'files', ids: [id(1), id(2), id(3)], order: 'shuffle' };
  assert.deepEqual(resolveSlideshowSources(state(), selection, () => 0).sources,
    [image(2, '').href, image(3, '').href, image(1, '').href]);
  assert.throws(() => resolveSlideshowSources(state(), selection, () => 1), /Zufallswert/);
});

test('upload-date ordering is chronological and identifies old undated assets', () => {
  const catalog = state();
  catalog.assets[0].uploadedAt = 200;
  catalog.assets[2].uploadedAt = 100;
  const result = resolveSlideshowSources(catalog,
    { mode: 'files', ids: [id(2), id(1), id(3)], order: 'date' });
  assert.deepEqual(result.sources, [image(3, '').href, image(1, '').href, image(2, '').href]);
  assert.deepEqual(result.unknownDates, [id(2)]);
  assert.equal(Object.hasOwn(catalog.assets[1], 'uploadedAt'), false);
  for (const value of [-1, 1.5, '100', null, 253402300800]) {
    catalog.assets[0].uploadedAt = value;
    assert.throws(() => resolveSlideshowSources(catalog,
      { mode: 'folder', folder: 'root', order: 'date' }), /Asseteintrag/);
  }
});

test('invalid selections, catalogs and removed folders are reported explicitly', () => {
  assert.throws(() => resolveSlideshowSources(state(), { mode: 'folder', folder: id(999), order: 'name' }), /existiert nicht/);
  assert.throws(() => resolveSlideshowSources(state(), { mode: 'folder', folder: 'root', order: 'manual' }), /Ordnerauswahl/);
  assert.throws(() => resolveSlideshowSources(state(), { mode: 'files', ids: [id(1), id(1)], order: 'manual' }), /Dateiauswahl/);
  assert.throws(() => resolveSlideshowSources(state(), { mode: 'files', ids: [], order: 'manual', extra: true }), /Dateiauswahl/);
  assert.throws(() => resolveSlideshowSources(state(), { mode: 'folder', folder: 'root', order: 'name', ids: [] }), /Ordnerauswahl/);
  assert.throws(() => resolveSlideshowSources(state(), { mode: 'files', ids: [id(1)], order: 'unknown' }), /Bildauswahl/);
  const invalid = state();
  invalid.assets[0].href = 'https://outside.invalid/image.png';
  assert.throws(() => resolveSlideshowSources(invalid, { mode: 'folder', folder: 'root', order: 'name' }), /Asseteintrag/);
});
