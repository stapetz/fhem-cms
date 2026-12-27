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
  for (const status of ['idle', 'done']) {
    client.command = async () => JSON.stringify({...empty(status),scanToken:''});
    assert.equal((await client.getNetworkMap()).scanToken, '', `${status}: no previous token is valid`);
  }
  client.command = async () => JSON.stringify({status:'idle', scanConfigured:false, scanToken:'',
    meta:{version:1}, devices:{}, oui:{status:'ok', entries:40465, curated:49, updated:'2026-12-16 00:12:58'}});
  assert.equal((await client.getNetworkMap()).status, 'idle', 'Real first-start response remains a valid empty inventory');
  for (const status of ['running', 'error']) {
    client.command = async () => JSON.stringify({...empty(status),scanToken:''});
    await assert.rejects(client.getNetworkMap(),/ungültigen Netzwerkinventar-Zustand/);
  }
  client.command = async () => JSON.stringify({...empty('idle'),scanToken:'invalid'});
  await assert.rejects(client.getNetworkMap(),/ungültigen Netzwerkinventar-Zustand/);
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
    role:'gateway',connectionType:'unknown',parentMac:'',services:[{id:'fhem-web',name:'FHEM Web',
      url:'https://fhem.example/fhem',openMode:'tab',confirmed:true}]});
  assert.equal(saved.devices['AA:BB:CC:DD:EE:01'].hostname,'fritz.box');
  assert.equal(commands.length,2);
  const payload = commands[0].split(' ').at(-1);
  assert.deepEqual(JSON.parse(Buffer.from(payload,'base64').toString('utf8')),
    {mac:'AA:BB:CC:DD:EE:01',customName:'Router',role:'gateway',connectionType:'unknown',parentMac:'',
      services:[{id:'fhem-web',name:'FHEM Web',url:'https://fhem.example/fhem',openMode:'tab',confirmed:true}]});
  await assert.rejects(client.updateNetworkDevice({mac:'bad',customName:'',role:'unknown',
    connectionType:'unknown',parentMac:''}),/Ungültige Gerätezuordnung/);
  await assert.rejects(client.updateNetworkDevice({mac:'AA:BB:CC:DD:EE:01',customName:'',role:'unknown',
    connectionType:'wlan',parentMac:''}),/Ungültige Gerätezuordnung/);
  await assert.rejects(client.updateNetworkDevice({mac:'AA:BB:CC:DD:EE:01',customName:'',role:'unknown',
    connectionType:'unknown',parentMac:'',services:[{id:'unsafe',name:'Unsafe',url:'javascript:alert(1)',
      openMode:'tab',confirmed:true}]}),/Ungültige Gerätezuordnung/);
  await assert.rejects(client.updateNetworkDevice({mac:'AA:BB:CC:DD:EE:01',customName:'',role:'unknown',
    connectionType:'unknown',parentMac:'',services:[{id:'query',name:'Query URL',
      url:'https://fhem.example/fhem?token=value',openMode:'tab',confirmed:true}]}),/Ungültige Gerätezuordnung/);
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
    if (command === 'get CMS fritzmeshsnapshot FritzBox_Smart') {
      return JSON.stringify({status:'done',devices:[{UID:'landevice1',name:'Router',mesh_UIDs:'1'}]});
    }
    if (command === 'get FritzBox_Smart meshInfo') return meshHtml;
    throw new Error(`Unexpected command: ${command}`);
  };
  assert.deepEqual(await client.getFritzSmartDevices(),[
    {name:'FritzBox_Smart',host:'192.168.178.1',model:'FRITZ!Box'},
  ]);
  assert.deepEqual(await client.getFritzSmartMesh('FritzBox_Smart'),{
    sourceDevice:'FritzBox_Smart',sourceHost:'192.168.178.1',
    devices:[{UID:'landevice1',name:'Router',mesh_UIDs:'1'}],
  });
  await assert.rejects(client.getFritzSmartMesh('Not_A_Router'),/FritzSmart-Device nicht gefunden/);
  assert.equal(commands.includes('get Not_A_Router meshInfo'),false,
    'non-FritzSmart devices never receive a mesh query');
});

test('FritzSmart snapshots poll pending jobs, report errors, and only fall back for an older CMS', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  const commands = [];
  let replies = [];
  client.command = async command => {
    commands.push(command);
    if (command === 'jsonlist2 TYPE=FritzSmart') return JSON.stringify({Results:[
      {Name:'Box',Internals:{TYPE:'FritzSmart',HOST:'fritz.box'}},
    ]});
    if (command === 'get CMS fritzmeshsnapshot Box') return replies.shift();
    if (command === 'get Box meshInfo') return '<table></table>';
    throw new Error(`Unexpected command: ${command}`);
  };
  replies = ['{"status":"pending"}','{"status":"done","devices":[]}'];
  assert.deepEqual(await client.getFritzSmartMesh('Box'),{sourceDevice:'Box',sourceHost:'fritz.box',devices:[]});
  assert.equal(commands.filter(command => command === 'get CMS fritzmeshsnapshot Box').length,2);
  replies = ['{"status":"error","error":"authentication_failed"}'];
  await assert.rejects(client.getFritzSmartMesh('Box'),/Anmeldung fehlgeschlagen/);
  assert.equal(commands.includes('get Box meshInfo'),false,'authentication errors do not silently fall back');
  replies = ['{"status":"done","devices":{}}'];
  await assert.rejects(client.getFritzSmartMesh('Box'),/Ungültige FRITZ!Box-Meshantwort/);
  replies = ['Unknown argument fritzmeshsnapshot, choose one of networkmap'];
  assert.deepEqual(await client.getFritzSmartMesh('Box'),{
    sourceDevice:'Box',sourceHost:'fritz.box',html:'<table></table>',
    warning:'Älteres FHEMCMS: Mesh-Verbindungen sind möglicherweise unvollständig.',
  });
  client.demoMode = true;
  await assert.rejects(client.getFritzSmartMesh('Box'),/Demo nicht verfügbar/);
});

test('FritzSmart LAN details expose MAC-only switch and powerline types by known UID', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  const commands = [];
  client.command = async command => {
    commands.push(command);
    if (command === 'jsonlist2 TYPE=FritzSmart') return JSON.stringify({Results:[
      {Name:'FritzBox_Smart',Internals:{TYPE:'FritzSmart'}},
    ]});
    if (command === 'get FritzBox_Smart lanDeviceInfo landevice9896') {
      return 'MAC:FA:CE:00:49:09:4B IPv4: UID:landevice9896 NAME:Switch ACCESS:unlimited USEABLE:86400 DEVTYPE:lan STATE:CONNECTED ONLINE:ACTIVE';
    }
    if (command === 'get FritzBox_Smart lanDeviceInfo landevice7200') {
      return 'MAC:30:D3:2D:49:09:4B IPv4: UID:landevice7200 NAME:Powerlan-Keller ACCESS:unlimited DEVTYPE:plc STATE:CONNECTED ONLINE:ACTIVE';
    }
    throw new Error(`Unexpected command: ${command}`);
  };
  assert.deepEqual(await client.getFritzSmartLanDeviceInfo('FritzBox_Smart','landevice9896'),{
    uid:'landevice9896',mac:'FA:CE:00:49:09:4B',ip:'',name:'Switch',deviceType:'lan',state:['CONNECTED','ACTIVE'],online:true,
  });
  assert.deepEqual(await client.getFritzSmartLanDeviceInfo('FritzBox_Smart','landevice7200'),{
    uid:'landevice7200',mac:'30:D3:2D:49:09:4B',ip:'',name:'Powerlan-Keller',deviceType:'plc',state:['CONNECTED','ACTIVE'],online:true,
  });
  await assert.rejects(client.getFritzSmartLanDeviceInfo('OtherDevice','landevice9896'),/nicht gefunden/);
  await assert.rejects(client.getFritzSmartLanDeviceInfo('FritzBox_Smart','invalid'),/Ungültiges FritzSmart/);
  assert.equal(commands.some(command => command.includes('portscan')),false,
    'router details use only the explicit read-only device UID command');
});
test('web UI detection sends one validated device request and waits for its own result', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  const oldToken = 'a'.repeat(64), newToken = 'b'.repeat(64);
  const detected = {id:'tcp_8443',name:'UniFi',url:'https://192.168.1.2:8443',openMode:'smart',confirmed:true,
    appType:'unifi',serverSoftware:'nginx',embeddable:false,faviconUrl:'https://192.168.1.2:8443/favicon.ico'};
  const states = [
    {...empty('done'),probe:{status:'error',token:oldToken,error:'Alter Fehler'}},
    {...empty('done'),probe:{status:'running',token:newToken,mac:'AA:BB:CC:DD:EE:02'}},
    {...empty('done'),probe:{status:'done',token:newToken,mac:'AA:BB:CC:DD:EE:02',found:1,added:1},
      devices:{'AA:BB:CC:DD:EE:02':{mac:'AA:BB:CC:DD:EE:02',ip:'192.168.1.2',services:[detected]}}},
  ];
  const commands = [];
  client.command = async command => {
    commands.push(command);
    if (command.startsWith('set CMS probeNetworkServices ')) return '';
    if (command === 'get CMS networkmap') return JSON.stringify(states.shift() || states.at(-1));
    throw new Error(`Unexpected command: ${command}`);
  };
  const map = await client.probeNetworkServices('aa:bb:cc:dd:ee:02',{ports:[8443],url:'http://192.168.1.2:8080/admin'});
  assert.equal(map.probe.found,1,'ignores the stale error of an earlier detection');
  assert.deepEqual(map.devices['AA:BB:CC:DD:EE:02'].services,[detected]);
  assert.equal(commands.length,4);
  assert.deepEqual(JSON.parse(Buffer.from(commands[1].split(' ').at(-1),'base64').toString('utf8')),
    {mac:'AA:BB:CC:DD:EE:02',ports:[8443],url:'http://192.168.1.2:8080/admin'});

  commands.length = 0;
  for (const [mac,options] of [
    ['bad',{}],
    ['AA:BB:CC:DD:EE:02',{ports:[]}],
    ['AA:BB:CC:DD:EE:02',{ports:[0]}],
    ['AA:BB:CC:DD:EE:02',{ports:[80,80]}],
    ['AA:BB:CC:DD:EE:02',{ports:['80']}],
    ['AA:BB:CC:DD:EE:02',{ports:Array.from({length:13},(_,index) => index + 1)}],
    ['AA:BB:CC:DD:EE:02',{url:'http://nas.fritz.box/'}],
    ['AA:BB:CC:DD:EE:02',{url:'http://192.168.1.2/?next=1'}],
    ['AA:BB:CC:DD:EE:02',{url:'http://user:pw@192.168.1.2/'}],
    ['AA:BB:CC:DD:EE:02',{url:'javascript:alert(1)'}],
  ]) {
    await assert.rejects(client.probeNetworkServices(mac,options),/Ungültige Angaben/);
  }
  assert.deepEqual(commands,[],'invalid detection requests never reach FHEMWEB');

  client.command = async command => command === 'get CMS networkmap'
    ? JSON.stringify(empty('done')) : 'Web-UI-Erkennung laeuft bereits';
  await assert.rejects(client.probeNetworkServices('AA:BB:CC:DD:EE:02'),/laeuft bereits/);
  const demo = new FhemClient('CMS','https://fhem.example/fhem/');
  demo.demoMode = true;
  await assert.rejects(demo.probeNetworkServices('AA:BB:CC:DD:EE:02'),/in der Demo deaktiviert/);
});

test('network map edits accept smart services with detection metadata and reject malformed metadata', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  const commands = [];
  client.command = async command => {
    commands.push(command);
    return command === 'get CMS networkmap' ? JSON.stringify(empty('done')) : '';
  };
  const device = {mac:'AA:BB:CC:DD:EE:02',customName:'',role:'server',connectionType:'unknown',parentMac:''};
  const service = {id:'tcp_80',name:'Shelly',url:'http://192.168.1.2/',openMode:'smart',confirmed:true,
    appType:'shelly',serverSoftware:'nginx',embeddable:false,faviconUrl:'http://192.168.1.2:80/favicon.ico'};
  await client.updateNetworkDevice({...device,services:[service]});
  assert.deepEqual(JSON.parse(Buffer.from(commands[0].split(' ').at(-1),'base64').toString('utf8')).services,[service]);
  commands.length = 0;
  for (const broken of [{openMode:'auto'},{embeddable:'no'},{appType:'Bad Type'},{serverSoftware:'x'.repeat(41)},
    {faviconUrl:'javascript:alert(1)'}]) {
    await assert.rejects(client.updateNetworkDevice({...device,services:[{...service,...broken}]}),
      /Ungültige Gerätezuordnung/);
  }
  assert.deepEqual(commands,[],'malformed detection metadata never reaches FHEMWEB');
  client.command = async () => JSON.stringify({...empty('done'),probe:{status:'done',token:'short'}});
  await assert.rejects(client.getNetworkMap(),/ungültigen Netzwerkinventar-Zustand/);
});

test('vendor database updates wait for the background job and validate its status', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  const oui = (status,extra = {}) => ({...empty('done'),oui:{status,entries:0,curated:49,...extra}});
  const states = [oui('updating'),oui('ok',{entries:40418,updated:'2026-12-13 23:57:58'})];
  const commands = [];
  client.command = async command => {
    commands.push(command);
    if (command === 'set CMS updateOuiDb') return '';
    if (command === 'get CMS networkmap') return JSON.stringify(states.shift() || states.at(-1));
    throw new Error(`Unexpected command: ${command}`);
  };
  const map = await client.updateOuiDb();
  assert.equal(map.oui.entries,40418);
  assert.deepEqual(commands,['set CMS updateOuiDb','get CMS networkmap','get CMS networkmap']);

  client.command = async command => command === 'set CMS updateOuiDb' ? ''
    : JSON.stringify(oui('error',{error:'Download fehlgeschlagen'}));
  await assert.rejects(client.updateOuiDb(),/Download fehlgeschlagen/);
  client.command = async () => 'Symlink fuer oui_cache.txt ist nicht erlaubt';
  await assert.rejects(client.updateOuiDb(),/Symlink/);
  for (const broken of [{status:'done',entries:0,curated:49},{status:'ok',entries:-1,curated:49},
    {status:'ok',entries:1,curated:49,updated:'yesterday'},{status:'ok',entries:'1',curated:49}]) {
    client.command = async () => JSON.stringify({...empty('done'),oui:broken});
    await assert.rejects(client.getNetworkMap(),/ungültigen Netzwerkinventar-Zustand/);
  }
  const demo = new FhemClient('CMS','https://fhem.example/fhem/');
  demo.demoMode = true;
  await assert.rejects(demo.updateOuiDb(),/in der Demo/);
});

test('service icons are requested by validated slug and addressed through the CMS icon route', async () => {
  const client = new FhemClient('CMS.1','https://fhem.example/fhem/');
  const svgIcon = `media/${'a'.repeat(32)}.svg`, pngIcon = `media/${'b'.repeat(32)}.png`;
  const state = extra => ({external:true,folder:'device-icons',icons:{},pending:[],missing:[],
    catalog:[{appType:'omv',name:'OpenMediaVault',icon:'openmediavault'},{appType:'fhem',name:'FHEM'}],...extra});
  const states = [state({pending:['grafana','omv']}),state({icons:{omv:svgIcon},pending:['grafana']}),
    state({icons:{grafana:pngIcon,omv:svgIcon},missing:['nothing']})];
  const commands = [];
  client.command = async command => {
    commands.push(command);
    if (command === 'set CMS.1 cacheServiceIcons omv,grafana') return '';
    if (command === 'get CMS.1 serviceicons') return JSON.stringify(states.shift() || states.at(-1));
    throw new Error(`Unexpected command: ${command}`);
  };
  const icons = await client.cacheServiceIcons(['omv','grafana']);
  assert.deepEqual(icons.icons,{grafana:pngIcon,omv:svgIcon});
  assert.deepEqual(commands,['set CMS.1 cacheServiceIcons omv,grafana','get CMS.1 serviceicons',
    'get CMS.1 serviceicons','get CMS.1 serviceicons']);
  assert.equal(client.serviceIconUrl(svgIcon),`https://fhem.example/fhem/fhemcms-images/CMS.1/${'a'.repeat(32)}`,
    'SVG logos are only addressed through the sandboxed image route');
  assert.equal(client.serviceIconUrl(pngIcon),`https://fhem.example/fhem/fhem-cms/CMS.1/media/${'b'.repeat(32)}.png`,
    'PNG logos use the regular asset media path');

  commands.length = 0;
  for (const slugs of [[],['Grafana'],['../x'],['a/b'],['a b'],['omv','omv'],['x'.repeat(33)],
    Array.from({length:9},(_,index) => `app${index}`),'omv']) {
    await assert.rejects(client.cacheServiceIcons(slugs),/Ungültige Icon-Kennung/);
  }
  for (const href of ['../config','media/../x.svg',`media/${'a'.repeat(32)}.svgz`,'https://evil.example/x.svg','omv']) {
    assert.throws(() => client.serviceIconUrl(href),/Ungültiger Bildpfad/);
  }
  assert.deepEqual(commands,[],'invalid icon requests never reach FHEMWEB');
  for (const broken of [{external:'yes'},{icons:['omv']},{icons:{'../x':svgIcon}},{icons:{omv:'https://evil.example/x.svg'}},
    {icons:{omv:'media/x.svg'}},{folder:''},{pending:'omv'},{catalog:[{appType:'Bad Type',name:'x'}]},
    {catalog:[{appType:'x',name:''}]},{catalog:[{appType:'x',name:'X',icon:'https://evil.example/x'}]}]) {
    client.command = async () => JSON.stringify(state(broken));
    await assert.rejects(client.getServiceIcons(),/ungültigen Icon-Zustand/);
  }
  client.command = async command => command.startsWith('set ') ? 'Externe Abrufe sind nicht freigegeben' : '';
  await assert.rejects(client.cacheServiceIcons(['omv']),/nicht freigegeben/);
  const demo = new FhemClient('CMS','https://fhem.example/fhem/');
  demo.demoMode = true;
  assert.deepEqual(await demo.getServiceIcons(),{external:false,folder:'device-icons',icons:{},pending:[],missing:[],catalog:[]});
});

test('network map edits accept the media role', async () => {
  const client = new FhemClient('CMS','https://fhem.example/fhem/');
  const commands = [];
  client.command = async command => {
    commands.push(command);
    return command === 'get CMS networkmap' ? JSON.stringify(empty('done')) : '';
  };
  await client.updateNetworkDevice({mac:'AA:BB:CC:DD:EE:02',customName:'',role:'media',connectionType:'unknown',parentMac:''});
  assert.equal(JSON.parse(Buffer.from(commands[0].split(' ').at(-1),'base64').toString('utf8')).role,'media');
});
