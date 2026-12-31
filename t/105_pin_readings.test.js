import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { pinReadingFields, pinReadingValues, preservePinReadings, validatePinReadings } from '../www/fhem-cms/js/pin-readings.js';
import { PIN_TYPES, pinPresentation } from '../www/fhem-cms/js/pin-presentation.js';
import { blueprintDevices, remapBlueprintDevice } from '../www/fhem-cms/js/fcui-schema5-blueprints.js';
import { schema5GridItems } from '../www/fhem-cms/js/fcui-schema5-layout.js';

const snapshots = (readings = {}) => new Map([
  ['Demo', [{name: 'Demo', readings: {temperature: '-0.5', target: '22', state: 'on', ...readings}},
    {name: 'Channel', readings: {humidity: '54', valve: '150%'}}]],
]);
const value = {id: 'value', type: 'fhem-value', device: 'Demo', reading: 'temperature'};
const thermostat = {id: 'heat', type: 'thermostat', device: 'Demo',
  readings: {actual: 'temperature', target: 'target', valve: 'valve'}};

test('contact pin displays mapped status and never guesses unknown values', () => {
  const contact = {...value, type:'smart-card', variant:'contact', reading:'state'};
  assert.deepEqual(pinReadingValues(contact, snapshots({state:'open'})), [{value:'Offen', unit:''}]);
  assert.deepEqual(pinReadingValues(contact, snapshots({state:'closed'})), [{value:'Geschlossen', unit:''}]);
  assert.deepEqual(pinReadingValues(contact, snapshots({state:'off'})), [{value:'Unbekannt', unit:''}]);
  assert.deepEqual(pinReadingValues({...contact,openValue:'off'}, snapshots({state:'off'})), [{value:'Offen', unit:''}]);
  assert.deepEqual(pinReadingValues(contact, new Map()), [{value:'Unbekannt', unit:''}]);
});

test('battery pin uses the same conservative status translation as the card', () => {
  const battery = {...value,type:'smart-card',variant:'battery',reading:'battery'};
  assert.deepEqual(pinReadingValues(battery, snapshots({battery:'low'})), [{value:'Batterie niedrig',unit:''}]);
  assert.deepEqual(pinReadingValues(battery, snapshots({battery:'2.8'})), [{value:'Unbekannt',unit:''}]);
  assert.deepEqual(pinReadingValues({...battery,reading:'batteryPercent'}, snapshots({batteryPercent:'75'})),
    [{value:'75 %',unit:''}]);
});

test('thermostat pin can display battery from its related source only', () => {
  const groups = snapshots();
  groups.get('Demo').batterySources = [{name:'Parent', readings:{battery:'low', target:'19'}}];
  const widget = {...thermostat, readings:{...thermostat.readings, battery:'battery'},
    showOnPin:{'readings.actual':false, 'readings.battery':true}};
  assert.deepEqual(pinReadingValues(widget, groups), [{value:'low', unit:''}]);
  assert.deepEqual(pinReadingValues({...value, reading:'battery'}, groups), [{value:'–', unit:''}]);
});

test('thermostat pin and blueprint retain and remap explicit source devices', () => {
  const widget = {...thermostat, readings:{...thermostat.readings, humidity:'humidity', valve2:'position', valve20:'position'},
    readingDevices:{actual:'WallSensor', humidity:'WallSensor', valve2:'ValveDevice', valve20:'ValveDevice'}, targetDevice:'Dummy', modeDevice:'ModeDevice',
    valveOrder:['valve20','valve2','valve'],
    showOnPin:{'readings.actual':true, 'readings.humidity':true, 'readings.valve2':true, 'readings.valve20':true}};
  const groups = snapshots();
  groups.set('WallSensor', [{name:'WallSensor', readings:{temperature:'21.2', humidity:'47'}}]);
  groups.set('ValveDevice', [{name:'ValveDevice', readings:{position:'31'}}]);
  assert.deepEqual(pinReadingValues(widget, groups), [{value:'21.2',unit:'°C'}, {value:'31',unit:'%'}, {value:'31',unit:'%'}, {value:'47',unit:'%'}]);
  assert.deepEqual(pinReadingFields(widget).filter(field => /valve/.test(field.key)).map(field => field.key),
    ['readings.valve20','readings.valve2','readings.valve']);
  assert.deepEqual(blueprintDevices(widget), ['Demo', 'WallSensor', 'ValveDevice', 'Dummy', 'ModeDevice']);
  const remapped = remapBlueprintDevice(remapBlueprintDevice(widget, 'WallSensor', 'NewSensor'), 'Dummy', 'NewDummy');
  assert.deepEqual(remapped.readingDevices, {actual:'NewSensor', humidity:'NewSensor', valve2:'ValveDevice', valve20:'ValveDevice'});
  assert.equal(remapped.targetDevice, 'NewDummy');
  assert.equal(remapBlueprintDevice(widget, 'ModeDevice', 'NewMode').modeDevice, 'NewMode');
  assert.equal(widget.targetDevice, 'Dummy');
});

test('device status pin uses the same explicit availability translation', () => {
  const status = {...value,type:'smart-card',variant:'device-status',reading:'Activity'};
  assert.deepEqual(pinReadingValues(status, snapshots({Activity:'dead'})), [{value:'Nicht erreichbar',unit:''}]);
  assert.deepEqual(pinReadingValues(status, snapshots({Activity:'opened'})), [{value:'Offen',unit:''}]);
  assert.deepEqual(pinReadingValues(status, snapshots({Activity:'on'})), [{value:'Unbekannt',unit:''}]);
});

test('climate pin projects both configured values with explicit units', () => {
  const climate = {...value,type:'smart-card',variant:'climate',humidityReading:'humidity'};
  assert.deepEqual(pinReadingValues(climate, snapshots()), [{value:'-0.5',unit:'°C'}, {value:'54',unit:'%'}]);
  assert.deepEqual(pinReadingValues(climate, new Map()), [{value:'–',unit:''}, {value:'–',unit:''}]);
  assert.deepEqual(pinReadingValues({...climate,showOnPin:{humidityReading:false}}, snapshots()),
    [{value:'-0.5',unit:'°C'}]);
});

test('Pins use automatic icons only for supported semantics and retain configured icons and units', () => {
  const services = {iconUrl: name => `/fhem/icons/${name}`};
  for (const type of Object.keys(PIN_TYPES)) {
    const widget = {...value,type,reading:'unclassified'};
    const before = JSON.stringify(widget);
    const presentation = pinPresentation(widget,false,snapshots(),services);
    assert.equal(presentation.icon,'',`${type}: no arbitrary type symbol`);
    if (type === 'fhem-switch' || type === 'fhem-light') {
      assert.match(presentation.iconUrl,/^data:image\/svg\+xml,/,
        `${type}: an unknown state uses the neutral unknown icon`);
    } else assert.equal(presentation.iconUrl,'');
    assert.equal(JSON.stringify(widget),before,'presentation adds no config defaults');
  }
  const configured = {...value,icon:'temp_temperature',unit:'°C'};
  assert.equal(pinPresentation(configured,false,snapshots(),services).iconUrl,'/fhem/icons/temp_temperature');
  assert.deepEqual(pinPresentation(configured,false,snapshots(),services).values,[{value:'-0.5',unit:'°C'}]);
  assert.deepEqual(pinPresentation(value,false,snapshots(),services).values,[{value:'-0.5',unit:''}],
    'a temperature Reading name alone never invents Celsius');
  const toggle = {...value,type:'fhem-switch',reading:'state',on:'on',off:'off',icon:'general_an',iconOff:'general_aus'};
  assert.equal(pinPresentation(toggle,false,snapshots(),services).iconUrl,'/fhem/icons/general_an');
  assert.equal(pinPresentation(toggle,false,snapshots({state:'off'}),services).iconUrl,'/fhem/icons/general_aus');
  const mapped = {...value,type:'fhem-icon',reading:'state',states:[{value:'on',icon:'general_an'}]};
  assert.equal(pinPresentation(mapped,false,snapshots(),services).iconUrl,'/fhem/icons/general_an');
  assert.equal(pinPresentation(mapped,false,snapshots({state:'other'}),services).iconUrl,'');
  for (const icon of ['../secret','x");url(https://evil.test)','https://evil.test/icon',7,null]) {
    assert.throws(() => pinPresentation({...value,icon},false,snapshots(),services),/Pin-Icon/);
  }
});

test('automatic pin icons and accessible states follow current data', () => {
  const contact = {...value,type:'smart-card',variant:'contact',reading:'state',showStatusText:false};
  const services = {iconUrl: name => `/fhem/icons/${name}`};
  const open = pinPresentation(contact, false, snapshots({state:'open'}), services);
  const closed = pinPresentation(contact, false, snapshots({state:'closed'}), services);
  const unknown = pinPresentation(contact, true, snapshots({state:'other'}));
  assert.notEqual(open.iconUrl, closed.iconUrl);
  assert.notEqual(closed.iconUrl, unknown.iconUrl);
  assert.equal(open.iconUrl, '/fhem/icons/fts_window_1w_open');
  assert.equal(closed.iconUrl, '/fhem/icons/fts_window_1w');
  assert.equal(open.contactStatus, 'open');
  assert.equal(closed.contactStatus, 'closed');
  assert.equal(unknown.contactStatus, undefined);
  assert.deepEqual(open.values, []);
  assert.deepEqual(open.accessibleValues, [{value:'Offen',unit:''}]);
  assert.deepEqual(unknown.values, [{value:'Unbekannt',unit:''}]);
  assert.equal(unknown.stale, true);
  const battery = {...contact,variant:'battery',reading:'batteryPercent'};
  const low = pinPresentation(battery,false,snapshots({batteryPercent:'19'}));
  assert.deepEqual(low.values, [{value:'19 %',unit:''}]);
  assert.deepEqual(low.accessibleValues, [{value:'19 % · Batterie niedrig',unit:''}]);
  const toggle = {...value,type:'fhem-switch',reading:'state',on:'on',off:'off'};
  const on = pinPresentation(toggle,false,snapshots({state:'on'}));
  const off = pinPresentation(toggle,false,snapshots({state:'off'}));
  assert.notEqual(on.iconUrl, off.iconUrl);
  assert.deepEqual(off.accessibleValues, [{value:'Aus',unit:''}]);
});

test('Pin defaults show existing value/actual readings without mutating configuration', () => {
  for (const [widget, expected] of [[value, [{value: '-0.5', unit: ''}]],
    [{...value, type: 'smart-card', variant: 'sensor'}, [{value: '-0.5', unit: ''}]],
    [{...value, type: 'fhem-gauge', min:-20, max:80}, [{value: '-0.5', unit: ''}]],
    [{...value, unit: '°C'}, [{value: '-0.5', unit: '°C'}]],
    [thermostat, [{value: '-0.5', unit: '°C'}]]]) {
    const bytes = JSON.stringify(widget);
    assert.deepEqual(pinReadingValues(widget, snapshots()), expected);
    assert.equal(JSON.stringify(widget), bytes);
  }
  for (const type of Object.keys(PIN_TYPES).filter(type => !['fhem-value', 'smart-card', 'fhem-gauge', 'thermostat'].includes(type))) {
    const widget = {...value, type};
    assert.deepEqual(pinReadingValues(widget, snapshots()), [], type);
  }
  assert.deepEqual(pinReadingValues({...value, showOnPin: {reading: false}}, snapshots()), []);
  assert.deepEqual(pinReadingValues({...thermostat, showOnPin: {'readings.target': true}},
    snapshots()), [{value: '-0.5', unit: '°C'}, {value: '22.0', unit: '°C'}]);
  assert.deepEqual(pinReadingValues({...thermostat, showOnPin: {'readings.valve': true}},
    snapshots()), [{value: '-0.5', unit: '°C'}, {value: '100', unit: '%'}]);
  assert.equal(pinPresentation({...value, type: 'fhem-switch', reading: 'state', on: 'on', off: 'off'},
    false, snapshots()).state, 'active');
  assert.equal(pinPresentation({...value, type: 'fhem-switch', reading: 'state', on: 'open', off: 'closed'},
    false, snapshots()).state, 'normal', 'no guessed status');
});

test('Pin live projection handles stale, unavailable, zero, channels, dates and hostile text', () => {
  assert.deepEqual(pinPresentation(value, true, snapshots()).values, [{value: '-0.5', unit: ''}]);
  assert.equal(pinPresentation(value, true, snapshots()).stale, true);
  for (const temperature of [null, undefined, '', {}, [], true]) {
    assert.deepEqual(pinReadingValues({...value, unit: '°C'}, snapshots({temperature})), [{value: '–', unit: ''}]);
  }
  assert.deepEqual(pinReadingValues(value, new Map()), [{value: '–', unit: ''}]);
  assert.deepEqual(pinReadingValues(value, snapshots({temperature: '0'})), [{value: '0', unit: ''}]);
  assert.deepEqual(pinReadingValues({...value, reading: 'humidity'}, snapshots()), [{value: '54', unit: ''}]);
  assert.deepEqual(pinReadingValues(value, snapshots({temperature: '2026-11-24'})), [{value: '24.11.2026', unit: ''}]);
  assert.deepEqual(pinReadingValues(value, snapshots({temperature: '<img>\u0000\n'})), [{value: '<img>', unit: ''}]);
  assert.deepEqual(pinReadingValues({...thermostat, readings: {actual: 'humidity', target: 'target'}},
    snapshots()), [{value: '54.0', unit: '°C'}]);
  assert.deepEqual(pinReadingValues(thermostat, snapshots({temperature: 'off'})), [{value: 'off', unit: ''}]);
  const modeWidget = {...thermostat, readings: {...thermostat.readings, mode: 'mode'},
    showOnPin: {'readings.actual': false, 'readings.mode': true}};
  assert.deepEqual(pinReadingValues(modeWidget, snapshots({mode: 'set_manual'})),
    [{value: 'Manuell', unit: '', pending: true}]);
  assert.equal(pinPresentation(modeWidget, false, snapshots({mode: 'set_manual'})).accessibleValues[0].value,
    'Manuell, Bestätigung ausstehend');
  assert.deepEqual(pinReadingValues({...value, reading:'state'}, snapshots({state:'set_manual'})),
    [{value:'Manuell', unit:'', pending:true}]);
  assert.deepEqual(pinReadingValues({...value, reading:'state'}, snapshots({state:'set_temperature'})),
    [{value:'set_temperature', unit:''}]);
});

test('Pin source normalization covers table, both solar contracts, sections, slider and select', () => {
  const table = {type: 'fhem-table', rows: [
    {device: 'Demo', reading: 'temperature', unit: '°C'},
    {device: 'Demo', reading: 'humidity', unit: '%'},
  ], showOnPin: {'rows.0': true, 'rows.1': true}};
  assert.deepEqual(pinReadingValues(table, snapshots()), [{value: '-0.5', unit: '°C'}, {value: '54', unit: '%'}]);
  for (const sources of [{device: 'Demo', readings: {pv: 'power', soc: 'soc'}},
    {readings: {pv: {device: 'Demo', reading: 'power'}, soc: {device: 'Demo', reading: 'soc'}}}]) {
    const solar = {type: 'fhem-solarflow', ...sources, unit: 'kW',
      showOnPin: {'readings.pv': true, 'readings.soc': true}};
    assert.deepEqual(pinReadingValues(solar, snapshots({power: '1.234', soc: '55.6'})),
      [{value: '1,23', unit: 'kW'}, {value: '56', unit: '%'}]);
  }
  const solar = {type: 'fhem-solar-energy', powerUnit: 'kW', energyUnit: 'kWh',
    readings: {pv: {device: 'Demo', reading: 'power'}, day: {device: 'Demo', reading: 'yield'}},
    sections: [{label: 'Dach', readings: {month: {device: 'Demo', reading: 'month'}}}],
    showOnPin: {'readings.pv': true, 'readings.day': true, 'sections.0.month': true}};
  assert.equal(pinReadingFields(solar).length, 3);
  assert.deepEqual(pinReadingValues(solar, snapshots({power: '1.234', yield: '3.456', month: '50.23'})),
    [{value: '1,23', unit: 'kW'}, {value: '3.46', unit: 'kWh'}, {value: '50.2', unit: 'kWh'}]);
  const signed = {type: 'fhem-solar-energy', powerUnit: 'kW', gridSign: 'import-positive',
    batterySign: 'discharge-positive', readings: {grid: {device: 'Demo', reading: 'grid'},
      battery: {device: 'Demo', reading: 'battery'}},
    showOnPin: {'readings.grid': true, 'readings.battery': true}};
  assert.deepEqual(pinReadingValues(signed, snapshots({grid: '1', battery: '-0.5'})),
    [{value: '-1', unit: 'kW'}, {value: '500', unit: 'W'}]);
  for (const type of ['fhem-solarflow', 'fhem-solar-energy']) {
    const mixed = {...signed, type, powerUnit: 'W', unit: 'W', powerUnits: {grid: 'kW'}};
    assert.deepEqual(pinReadingValues(mixed, snapshots({grid: '1', battery: '-0.5'})),
      [{value: '-1', unit: 'kW'}, {value: '0,5', unit: 'W'}]);
  }
  const automatic = {...signed, powerUnit: 'auto', powerUnits: {battery: 'auto'}};
  assert.deepEqual(pinReadingValues(automatic, snapshots({grid: '1,5 kW', battery: '-250 W'})),
    [{value: '-1,5', unit: 'kW'}, {value: '250', unit: 'W'}]);
  assert.deepEqual(pinReadingValues(automatic, snapshots({grid: 'broken kW', battery: '1e308 kW'})),
    [{value: '–', unit: ''}, {value: '–', unit: ''}]);
  const pvTotal = {type: 'fhem-solar-energy', readings: {pv: {device: 'Demo', reading: 'power'}},
    pvSources: [{label: 'Garage', source: {device: 'Demo', reading: 'extra'}, unit: 'auto'}],
    showOnPin: {'readings.pv': true}};
  assert.deepEqual(pinReadingValues(pvTotal, snapshots({power: '1000', extra: '0.5 kW'})),
    [{value: '1,5', unit: 'kW'}]);
  assert.deepEqual(pinReadingValues(pvTotal, snapshots({power: '1000'})), [{value: '–', unit: ''}]);
  const derivedHome = {type: 'fhem-solar-energy', homeMode: 'balance',
    readings: Object.fromEntries(['pv', 'home', 'grid', 'battery'].map(key =>
      [key, {device: 'Demo', reading: key}])), showOnPin: {'readings.home': true}};
  assert.deepEqual(pinReadingValues(derivedHome, snapshots({pv: '2500', home: '99', grid: '1000', battery: '500'})),
    [{value: '1', unit: 'kW'}]);
  assert.deepEqual(pinReadingValues(derivedHome, snapshots({pv: '2500', home: '99', grid: '1000'})),
    [{value: '–', unit: ''}]);
  const splitGrid = {type: 'fhem-solar-energy', gridMode: 'split',
    readings: {grid: {device: 'Demo', reading: 'old'}, gridImport: {device: 'Demo', reading: 'in'},
      gridExport: {device: 'Demo', reading: 'out'}}, powerUnits: {gridImport: 'auto'},
    showOnPin: {'readings.grid': true, 'readings.gridImport': true, 'readings.gridExport': true}};
  assert.deepEqual(pinReadingValues(splitGrid, snapshots({old: '42', in: '1 kW', out: '0'})),
    [{value: '-1', unit: 'kW'}, {value: '1', unit: 'kW'}, {value: '0', unit: 'W'}]);
  assert.deepEqual(pinReadingValues(splitGrid, snapshots({old: '42', in: '-1 kW', out: '0'})),
    [{value: '–', unit: ''}, {value: '–', unit: ''}, {value: '0', unit: 'W'}]);
  const badSolar = {type: 'fhem-solarflow', device: 'Demo', readings: {pv: 'power'},
    showOnPin: {'readings.pv': true}};
  assert.deepEqual(pinReadingValues(badSolar, snapshots({power: '12broken'})), [{value: '–', unit: ''}]);
  assert.deepEqual(pinReadingValues(badSolar, snapshots({power: '12 W'})), [{value: '12', unit: 'W'}]);
  assert.deepEqual(pinReadingValues({...value, type: 'fhem-slider', showOnPin: {reading: true}},
    snapshots({temperature: '52,0%'})), [{value: '52', unit: ''}]);
  assert.deepEqual(pinReadingValues({...value, type: 'fhem-select', labels: {on: 'Eingeschaltet'},
    showOnPin: {reading: true}}, snapshots({temperature: 'on'})), [{value: 'Eingeschaltet', unit: ''}]);
  assert.deepEqual(pinReadingValues({...value, type: 'fhem-select', reading: 'humidity',
    showOnPin: {reading: true}}, snapshots()), [{value: '–', unit: ''}], 'select does not read channel values');
});

test('Pin choices are strictly optional booleans on configured fields in JS and Perl, including blueprints', () => {
  const candidates = [
    [value, {reading: false}], [thermostat, {'readings.actual': false, 'readings.target': true}],
    [{id: 'table', type: 'fhem-table', rows: [{device: 'Demo', reading: 'temperature'}]}, {'rows.0': true}],
    [{id: 'flow', type: 'fhem-solarflow', device: 'Demo', readings: {pv: 'power'}}, {'readings.pv': true}],
    [{id: 'solar', type: 'fhem-solar-energy', readings: {pv: {device: 'Demo', reading: 'power'}},
      sections: [{label: 'Dach', readings: {day: {device: 'Demo', reading: 'yield'}}}]}, {'sections.0.day': true}],
  ];
  for (const schema of [5, 6]) for (const [widget, choices] of candidates) {
    const config = {schemaVersion: schema, settings: {layoutMode: 'grid', gridColumns: 12},
      navigation: {orientation: 'horizontal', grid: {col: 1, row: 1, w: 12, h: 1}},
      pages: [{id: 'home', title: 'Start', ...(schema === 6 ? {
        layoutMode: 'freeform', canvas: {width: 800, height: 600}, renderAsPins: true} : {}),
      widgets: [{...widget, showOnPin: choices, ...(schema === 6 ? {rect: {x: 0, y: 0, w: 200, h: 100}}
        : {grid: {col: 1, row: 2, w: 4, h: 2}})}]}]};
    const before = JSON.stringify(config);
    schema5GridItems(config, 'home');
    assert.equal(JSON.stringify(config), before);
    const badChoices = [null, [], false, 'true', {unknown: true},
      {[Object.keys(choices)[0]]: 1}, {[Object.keys(choices)[0]]: 'false'}];
    for (const showOnPin of badChoices) {
      assert.throws(() => validatePinReadings({...widget, showOnPin}), /showOnPin/);
    }
    const backend = spawnSync('perl', ['-MJSON::PP', '-e', `
      use strict; use warnings; require './FHEM/01_FHEMCMS.pm';
      local $/; my $data = decode_json(<STDIN>); my ($config, $bad) = @$data;
      my $error = FHEMCMS_ValidateConfig($config, $config->{schemaVersion});
      die $error if defined $error;
      my $widget = $config->{pages}[0]{widgets}[0];
      if ($config->{schemaVersion} == 5) {
        my $error = FHEMCMS_ValidateBlueprints([{name => 'Pin', widget => $widget}]);
        die $error if defined $error;
      }
      for my $choices (@$bad) {
        $widget->{showOnPin} = $choices;
        my $error = FHEMCMS_ValidateConfig($config, $config->{schemaVersion});
        die "Accepted invalid showOnPin" unless defined($error) && $error =~ /showOnPin/;
      }
    `], {input: JSON.stringify([config, badChoices]), encoding: 'utf8'});
    assert.equal(backend.status, 0, backend.stderr);
    const blueprint = remapBlueprintDevice({...widget, showOnPin: choices}, 'Demo', 'Other');
    assert.deepEqual(blueprint.showOnPin, choices);
    assert.equal(JSON.stringify(blueprint).includes('"Demo"'), false);
  }
  assert.deepEqual(preservePinReadings({...value}, {...value, showOnPin: {reading: false}}).showOnPin,
    {reading: false});
  assert.deepEqual(preservePinReadings({...thermostat, readings: {actual: 'temperature', target: 'target'}},
    {...thermostat, showOnPin: {'readings.actual': false, 'readings.valve': true}}).showOnPin, {'readings.actual': false});
});
