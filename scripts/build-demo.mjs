import { cp, mkdir, rm } from 'node:fs/promises';

const out = 'dist';
await rm(out, {recursive:true, force:true});
await mkdir(out, {recursive:true});
await cp('demo/index.html', `${out}/index.html`);
await cp('demo/demo-data', `${out}/demo-data`, {recursive:true});
await cp('www/fhem-cms', `${out}/www/fhem-cms`, {recursive:true});
console.log('Demo-Build erstellt: dist');
