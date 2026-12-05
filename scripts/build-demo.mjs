import { cp, mkdir, rm, writeFile } from 'node:fs/promises';

const out = 'dist';
await rm(out, {recursive:true, force:true});
await mkdir(out, {recursive:true});
await cp('demo/index.html', `${out}/index.html`);
await cp('demo/villa-kunterbunt.html', `${out}/villa-kunterbunt.html`);
await cp('demo/demo-data', `${out}/demo-data`, {recursive:true});
await cp('demo/assets', `${out}/assets`, {recursive:true});
await cp('www/fhem-cms', `${out}/www/fhem-cms`, {recursive:true});
await mkdir(`${out}/media`, {recursive:true});
const media = [
  ['11111111111111111111111111111111.jpg','IMG_5668.jpeg'],
  ['22222222222222222222222222222222.jpg','IMG_5686.jpeg'],
  ['33333333333333333333333333333333.jpg','IMG_5847.jpeg'],
  ['44444444444444444444444444444444.jpg','IMG_5923.jpeg'],
  ['55555555555555555555555555555555.jpg','IMG_6126.jpeg'],
  ['66666666666666666666666666666666.jpg','IMG_7878.jpeg'],
  ['77777777777777777777777777777777.jpg','IMG_7890.jpeg'],
  ['88888888888888888888888888888888.jpg','../../www/fhem-cms/images/sunnybeach.jpg'],
  ['99999999999999999999999999999999.jpg','IMG_8372.jpeg'],
  ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg','IMG_8395.jpeg'],
  ['eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee.jpg','IMG_8406.jpeg'],
  ['ffffffffffffffffffffffffffffffff.jpg','IMG_8410.jpeg'],
  ['12121212121212121212121212121212.jpg','IMG_8756.jpeg'],
  ['13131313131313131313131313131313.jpg','floorplan.jpg'],
];
for (const [id, source] of media) {
  const sourcePath = source.startsWith('../../')
    ? `www/fhem-cms/images/sunnybeach.jpg`
    : `demo/assets/${source}`;
  await cp(sourcePath, `${out}/media/${id}`);
}
await mkdir(`${out}/icons`, {recursive:true});
for (const [name, color] of [['demo','#ffb300'],['power','#64d2ff'],['fts_window_1w','#30d158']]) {
  await writeFile(`${out}/icons/${name}`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="${color}"/><circle cx="16" cy="16" r="5" fill="#fff" fill-opacity=".9"/></svg>`, 'utf8');
}
console.log('Demo-Build erstellt: dist');
