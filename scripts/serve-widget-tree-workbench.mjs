import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const mediaIds = new Set(['a'.repeat(32), 'b'.repeat(32)]);
const pngChunk = (name, data) => {
  const type = Buffer.from(name);
  const contents = Buffer.concat([type,data]);
  let crc = 0xffffffff;
  for (const byte of contents) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([length,contents,checksum]);
};
const workbenchImage = variant => {
  const width = 640;
  const height = 360;
  const pixels = Buffer.alloc(height * (width * 3 + 1));
  const sun = variant ? [160,120] : [490,86];
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    pixels[row] = 0;
    for (let x = 0; x < width; x++) {
      const offset = row + 1 + x * 3;
      const blend = Math.min(1,y / height);
      let color = variant
        ? [Math.round(75 + 116 * blend),Math.round(48 + 57 * blend),Math.round(80 + 27 * blend)]
        : [Math.round(22 + 105 * blend),Math.round(57 + 142 * blend),Math.round(76 + 111 * blend)];
      const firstPeak = 270 - 125 * Math.max(0,1 - Math.abs(x - (variant ? 440 : 155)) / 230);
      const secondPeak = 275 - 145 * Math.max(0,1 - Math.abs(x - (variant ? 250 : 345)) / 170);
      const peak = Math.min(firstPeak,secondPeak);
      if (y > 270) color = variant ? [52,42,58] : [53,85,81];
      else if (y > peak) color = y < peak + 24 ? [188,207,191] : variant ? [89,85,104] : [54,89,85];
      if ((x - sun[0]) ** 2 + (y - sun[1]) ** 2 < 44 ** 2) color = [255,225,164];
      pixels[offset] = color[0];
      pixels[offset + 1] = color[1];
      pixels[offset + 2] = color[2];
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width,0);
  header.writeUInt32BE(height,4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    pngChunk('IHDR',header),
    pngChunk('IDAT',deflateSync(pixels)),
    pngChunk('IEND',Buffer.alloc(0)),
  ]);
};
const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, {Allow:'GET, HEAD'}).end();
    return;
  }
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const media = /^\/t\/media\/([0-9a-f]{32})\.png$/.exec(pathname);
  if (media && mediaIds.has(media[1])) {
    response.writeHead(200, {'Content-Type':'image/png', 'Cache-Control':'no-store'});
    response.end(request.method === 'HEAD' ? undefined : workbenchImage(media[1] === 'b'.repeat(32) ? 1 : 0));
    return;
  }
  if (pathname === '/fhem/icons/temp_temperature') {
    response.writeHead(200, {'Content-Type':'image/svg+xml', 'X-Content-Type-Options':'nosniff'});
    response.end(request.method === 'HEAD' ? undefined
      : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M8 2h4v11a4 4 0 1 1-4 0z"/></svg>');
    return;
  }
  const path = resolve(root, `.${pathname}`);
  if (!path.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(path);
    const contentType = path.endsWith('.js') || path.endsWith('.mjs') ? 'text/javascript'
      : path.endsWith('.css') ? 'text/css'
        : path.endsWith('.json') ? 'application/json' : 'text/html';
    response.writeHead(200, {'Content-Type':contentType, 'X-Content-Type-Options':'nosniff'});
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'EISDIR') {
      response.writeHead(500).end('Unable to serve the requested test file.');
      return;
    }
    response.writeHead(404).end('Not found.');
  }
});

server.listen(8766, '127.0.0.1', () => {
  console.log('Widget tree workbench: http://127.0.0.1:8766/t/151_widget_tree_workbench.html');
});
