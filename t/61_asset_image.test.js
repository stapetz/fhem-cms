import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectImage, fetchEditableImage } from '../www/fhem-cms/js/asset-image.js';
import { pngFixture } from './lib/asset-exif-fixtures.js';

const gif = Uint8Array.from(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
const png = Uint8Array.from(pngFixture());
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 10, 1, 1, 0x11, 0, 0xff, 0xd9]);

function webp(...chunks) {
  const body = Buffer.concat([Buffer.from('WEBP'), ...chunks.map(([tag, data]) => {
    const header = Buffer.alloc(8);
    header.write(tag, 0, 'ascii');
    header.writeUInt32LE(data.length, 4);
    return Buffer.concat([header, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
  })]);
  const header = Buffer.alloc(8);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length, 4);
  return Uint8Array.from(Buffer.concat([header, body]));
}

test('image inspection validates static WebP dimensions and rejects animated or malformed WebP', () => {
  const vp8 = Buffer.from([0x10,0,0,0x9d,1,0x2a,10,0,20,0]);
  const vp8l = Buffer.alloc(5);
  vp8l[0] = 0x2f;
  vp8l.writeUInt32LE((10 - 1) | ((20 - 1) << 14), 1);
  const extended = Buffer.from([0,0,0,0,9,0,0,19,0,0]);
  assert.deepEqual(inspectImage(webp(['VP8 ', vp8])), {width:10,height:20,type:'image/webp'});
  assert.deepEqual(inspectImage(webp(['VP8L', vp8l])), {width:10,height:20,type:'image/webp'});
  assert.deepEqual(inspectImage(webp(['VP8X', extended], ['VP8L', vp8l])),
    {width:10,height:20,type:'image/webp'});
  assert.deepEqual(inspectImage(webp(['VP8X', extended], ['ICCP', Buffer.from([1, 2, 3])], ['VP8 ', vp8])),
    {width:10,height:20,type:'image/webp'}, 'odd-sized metadata chunks include padding');
  const animated = Buffer.from(extended); animated[0] = 2;
  assert.throws(() => inspectImage(webp(['VP8X', animated], ['VP8L', vp8l])), /Animierte Bilder/);
  assert.throws(() => inspectImage(webp(['VP8X', extended], ['ANMF', Buffer.alloc(0)])), /Animierte Bilder/);
  const mismatch = Buffer.from(extended); mismatch[4] = 10;
  assert.throws(() => inspectImage(webp(['VP8X', mismatch], ['VP8L', vp8l])), /beschädigt/);
  assert.throws(() => inspectImage(webp(['VP8X', extended])), /beschädigt/);
  assert.throws(() => inspectImage(webp(['VP8 ', vp8], ['VP8L', vp8l])), /beschädigt/);
  assert.throws(() => inspectImage(webp(['VP8L', vp8l]).slice(0, -1)), /beschädigt/);
  const invalidVersion = Buffer.from(vp8l); invalidVersion[4] |= 0x20;
  assert.throws(() => inspectImage(webp(['VP8L', invalidVersion])), /beschädigt/);
  const oversized = Buffer.from(extended); oversized[4] = 0xff; oversized[5] = 0x3f;
  assert.throws(() => inspectImage(webp(['VP8X', oversized], ['VP8L', vp8l])), /Bearbeitungsgrenze/);
  const manyChunks = Array.from({length:4096}, () => ['JUNK', Buffer.alloc(0)]);
  assert.throws(() => inspectImage(webp(...manyChunks, ['VP8L', vp8l])), /zu viele Datenblöcke/);
});

test('image inspection permits bounded static images and rejects animations and malformed input', () => {
  assert.deepEqual(inspectImage(png), { width: 1, height: 1, type: 'image/png' });
  assert.deepEqual(inspectImage(gif), { width: 1, height: 1, type: 'image/gif' });
  assert.deepEqual(inspectImage(jpeg), { width: 10, height: 20, type: 'image/jpeg' });
  const imageStart = gif.indexOf(0x2c);
  const animatedGif = Uint8Array.from([...gif.slice(0, -1), ...gif.slice(imageStart, -1), 0x3b]);
  assert.throws(() => inspectImage(animatedGif), /Animierte GIFs/);
  const animatedPng = Uint8Array.from([...png.slice(0, 33), 0, 0, 0, 0, 0x61, 0x63, 0x54, 0x4c, 0, 0, 0, 0, ...png.slice(33)]);
  assert.throws(() => inspectImage(animatedPng), /Animierte Bilder/);
  for (const bytes of [gif.slice(0, -2), png.slice(0, -1), jpeg.slice(0, 8)]) assert.throws(() => inspectImage(bytes));
  const large = Uint8Array.from(png);
  new DataView(large.buffer).setUint32(16, 8193);
  assert.throws(() => inspectImage(large), /Bearbeitungsgrenze/);
  new DataView(large.buffer).setUint32(16, 5000);
  new DataView(large.buffer).setUint32(20, 5000);
  assert.throws(() => inspectImage(large), /16 Megapixel/);
  const oversizedFrame = Uint8Array.from(gif);
  oversizedFrame[imageStart + 5] = 2;
  assert.throws(() => inspectImage(oversizedFrame), /beschädigt/);
});

test('fetch requires matching catalog size and reports failures', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(png, { status: 200 });
    const image = await fetchEditableImage({ image: true, bytes: png.length, href: `media/${'a'.repeat(32)}.png` });
    assert.equal(image.type, 'image/png');
    assert.equal(image.blob.size, png.length);
    await assert.rejects(fetchEditableImage({ image: true, bytes: png.length - 1, href:`media/${'a'.repeat(32)}.png` }), /größer/);
    await assert.rejects(fetchEditableImage({ image: true, bytes: png.length + 1, href:`media/${'a'.repeat(32)}.png` }), /stimmt nicht/);
    globalThis.fetch = async () => new Response('', { status: 404 });
    await assert.rejects(fetchEditableImage({ image: true, bytes: 1, href:`media/${'a'.repeat(32)}.png` }), /nicht geladen/);
  } finally { globalThis.fetch = original; }
});
