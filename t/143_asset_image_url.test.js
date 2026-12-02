import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASSET_IMAGE, assetImageUrl } from '../www/fhem-cms/js/asset-contract.js';

test('WebP image references resolve only to the same CMS device and FHEMWEB origin', () => {
  const id = 'a'.repeat(32);
  const href = `media/${id}.webp`;
  assert.ok(ASSET_IMAGE.test(href));
  assert.equal(assetImageUrl(href, 'http://example.test:8083/fhem/fhem-cms/CMS/index.html?mode=edit#/start'),
    `http://example.test:8083/fhem/fhemcms-images/CMS/${id}`);
  assert.equal(assetImageUrl(href, 'https://example.test/custom/path/fhem-cms/Home/'),
    `https://example.test/custom/path/fhemcms-images/Home/${id}`);
  assert.equal(assetImageUrl(`media/${id}.png`, 'http://example.test/t/test.html'), `media/${id}.png`);
  assert.throws(() => assetImageUrl(href, 'http://example.test/t/test.html'), /Bildadresse/);
  assert.throws(() => assetImageUrl(href, 'http://example.test/fhem/fhem-cms/../index.html'), /Bildadresse/);
  assert.throws(() => assetImageUrl(`https://evil.test/${id}.webp`, 'http://example.test/fhem/fhem-cms/CMS/index.html'), /Bildpfad/);
});
