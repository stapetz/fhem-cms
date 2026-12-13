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

test('network map edits send one validated CMS-wide metadata update and refresh the shared inventory', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  const commands = [];
  const inventory = {...empty('done'),devices:{
    'AA:BB:CC:DD:EE:01':{mac:'AA:BB:CC:DD:EE:01',ip:'192.168.1.1',hostname:'fritz.box',role:'gateway'},
  }};
  client.command = async command => {
    commands.push(command);
    if (command.startsWith('set CMS updateNetworkDevice ')) return '';
    if (command === 'get CMS networkmap') return JSON.stringify(inventory);
    throw new Error(`Unexpected command: ${command}`);
  };
  const saved = await client.updateNetworkDevice({mac:'aa:bb:cc:dd:ee:01',customName:'Router',
    role:'gateway',connectionType:'unknown',parentMac:''});
  assert.equal(saved.devices['AA:BB:CC:DD:EE:01'].hostname,'fritz.box');
  assert.equal(commands.length,2);
  const payload = commands[0].split(' ').at(-1);
  assert.deepEqual(JSON.parse(Buffer.from(payload,'base64').toString('utf8')),
    {mac:'AA:BB:CC:DD:EE:01',customName:'Router',role:'gateway',connectionType:'unknown',parentMac:''});
  await assert.rejects(client.updateNetworkDevice({mac:'bad',customName:'',role:'unknown',
    connectionType:'unknown',parentMac:''}),/Ungültige Gerätezuordnung/);
  await assert.rejects(client.updateNetworkDevice({mac:'AA:BB:CC:DD:EE:01',customName:'',role:'unknown',
    connectionType:'wlan',parentMac:''}),/Ungültige Gerätezuordnung/);
  assert.equal(commands.length,2,'invalid metadata never reaches FHEMWEB');
});

test('FritzSmart mesh reads are limited to discovered FritzSmart devices', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  const commands = [];
  const meshHtml = '<table><tr><td>Mesh Server</td></tr></table>';
  client.command = async command => {
    commands.push(command);
    if (command === 'jsonlist2 TYPE=FritzSmart') return JSON.stringify({Results:[
      {Name:'FritzBox_Smart',Internals:{TYPE:'FritzSmart',DEF:'192.168.178.1',MODEL:'FRITZ!Box'}},
      {Name:'Not_A_Router',Internals:{TYPE:'FB_CALLLIST',DEF:'fritz.box'}},
    ]});
    if (command === 'get FritzBox_Smart meshInfo') return meshHtml;
    throw new Error(`Unexpected command: ${command}`);
  };
  assert.deepEqual(await client.getFritzSmartDevices(),[
    {name:'FritzBox_Smart',host:'192.168.178.1',model:'FRITZ!Box'},
  ]);
  assert.deepEqual(await client.getFritzSmartMesh('FritzBox_Smart'),{
    sourceDevice:'FritzBox_Smart',sourceHost:'192.168.178.1',html:meshHtml,
  });
  await assert.rejects(client.getFritzSmartMesh('Not_A_Router'),/FritzSmart-Device nicht gefunden/);
  assert.equal(commands.includes('get Not_A_Router meshInfo'),false,
    'non-FritzSmart devices never receive a mesh query');
});