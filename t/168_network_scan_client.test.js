import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FhemClient } from '../www/fhem-cms/js/fhem-client.js';

const empty = status => ({status,scanConfigured:true,meta:{version:1},devices:{}});

test('network map client validates data and waits for a newly completed manual scan', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  const tokenBefore = 'a'.repeat(64), tokenAfter = 'b'.repeat(64);
  const states = [
    {...empty('done'),scanToken:tokenBefore},
    {...empty('running'),scanToken:tokenAfter},
    {...empty('done'),scanToken:tokenAfter,meta:{version:1,lastScan:'2026-12-13 12:00:00'},
      devices:{'AA:BB:CC:DD:EE:FF':{mac:'AA:BB:CC:DD:EE:FF',ip:'192.168.1.2',online:true}}},
  ];
  const commands = [];
  client.command = async command => {
    commands.push(command);
    if (command === 'set CMS scanNetwork live network1') return '';
    if (command === 'get CMS networkmap') return JSON.stringify(states.shift() || states.at(-1));
    throw new Error(`Unexpected command: ${command}`);
  };

  const map = await client.scanNetwork('network1','live');
  assert.equal(map.scanToken,tokenAfter);
  assert.equal(map.devices['AA:BB:CC:DD:EE:FF'].ip,'192.168.1.2');
  assert.deepEqual(commands,['get CMS networkmap','set CMS scanNetwork live network1',
    'get CMS networkmap','get CMS networkmap']);
  commands.length = 0;
  await assert.rejects(client.scanNetwork('bad/widget','live'),/Network-Map-Widget/);
  await assert.rejects(client.scanNetwork('network1','invalid'),/Network-Map-Widget/);
  assert.deepEqual(commands,[], 'invalid widget scopes never reach FHEMWEB');
});

test('network map client rejects malformed map responses and disables scans in demo mode', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  client.command = async () => JSON.stringify({...empty('idle'),devices:[]});
  await assert.rejects(client.getNetworkMap(),/ungültigen Netzwerkinventar-Zustand/);
  const demo = new FhemClient('CMS','https://fhem.example/fhem/');
  demo.demoMode = true;
  await assert.rejects(demo.scanNetwork('network1','live'),/Netzwerkscans sind in der Demo/);
});