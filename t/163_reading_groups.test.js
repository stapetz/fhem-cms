import assert from 'node:assert/strict';
import test from 'node:test';
import { batteryValue, discoverBatteries, discoverReadingGroups } from '../www/fhem-cms/js/reading-groups.js';

test('battery discovery preserves uncertain values and validates percentages', () => {
  assert.deepEqual(batteryValue('ok', 'battery'), {text:'OK',level:'good'});
  assert.deepEqual(batteryValue('nicht ok', 'battery'), {text:'Batterie nicht OK',level:'low'});
  assert.deepEqual(batteryValue('48', 'batteryPercent'), {text:'48 %',level:'medium'});
  assert.deepEqual(batteryValue('12 %', 'batterySOC'), {text:'12 %',level:'low'});
  assert.deepEqual(batteryValue('9 %', 'battery'), {text:'9 %',level:'low'});
  assert.deepEqual(batteryValue('3.1', 'battery'), {text:'Unbekannt',level:'unknown'});
  assert.equal(discoverBatteries([{name:'Voltage',readings:{batteryVoltage:'3.1 V'}}])[0].level, 'unknown');
  assert.deepEqual(batteryValue('101 %', 'battery'), {text:'Unbekannt',level:'unknown'});
  const devices = [{name:'Sensor',alias:'Büro',readings:{battery:'ok',batteryPercent:'75'}},
    {name:'Unsafe;name',readings:{battery:'ok'}}, {name:'Missing',readings:{state:'on'}}];
  assert.deepEqual(discoverBatteries(devices), [{device:'Sensor',label:'Büro',room:'',reading:'batteryPercent',text:'75 %',level:'good'}]);
});

test('reading groups use only explicit known reading names', () => {
  const devices = [{name:'Room',alias:'Küche',room:'Wohnung',readings:{temperature:'21.3',humidity:'48',day:'3'}},
    {name:'PV',readings:{power_pv:'1.2 kW',energy_pv:'8.2'}}, {name:'Other',readings:{power:'42',day:'5'}}];
  const climate = discoverReadingGroups(devices, 'temperature');
  assert.equal(climate.length, 1);
  assert.deepEqual(climate[0].values.map(value => [value.reading,value.value,value.unit]),
    [['temperature','21.3','°C'],['humidity','48','%']]);
  const solar = discoverReadingGroups(devices, 'solar');
  assert.equal(solar.length, 1);
  assert.deepEqual(solar[0].values.map(value => value.reading), ['power_pv','energy_pv']);
  assert.deepEqual(solar[0].values.map(value => value.unit), ['kW','']);
  assert.equal(discoverReadingGroups([{name:'PV',readings:{energy_pv:'4 kW'}}], 'solar')[0].values[0].unit, '');
  assert.throws(() => discoverReadingGroups(devices, 'other'), /Gruppenauswahl/);
});

test('Solax readings expose PV strings, AC, battery, grid, and energy totals without duplicating battery devices', () => {
  const solax = {name:'SolaxWR', alias:'Wechselrichter', readings:{
    pv_total_power:'104 W', pv1Power:'32 W', pv2Power:'72 W', acPower:'6.1 W', batteryPower:'-5.0 W',
    batterySOC:'12 %', gridMeterPower:'-565', energyToday:'0.2 kWh', energyTotal:'54.0 kWh',
    Solar_Energy_total:'4071.100 kWh', energyConsumedTotal:'631 kWh', energyFeedInTotal:'266 kWh',
  }};
  const solar = discoverReadingGroups([solax], 'solar')[0];
  assert.deepEqual(solar.values.map(({reading, value, unit}) => [reading, value, unit]), [
    ['pv_total_power', '104', 'W'], ['pv1Power', '32', 'W'], ['pv2Power', '72', 'W'],
    ['acPower', '6.1', 'W'], ['batteryPower', '-5.0', 'W'], ['gridMeterPower', '-565', 'W'],
    ['batterySOC', '12', '%'], ['energyToday', '0.2', 'kWh'], ['energyTotal', '54.0', 'kWh'],
    ['Solar_Energy_total', '4071.100', 'kWh'], ['energyConsumedTotal', '631', 'kWh'],
    ['energyFeedInTotal', '266', 'kWh'],
  ]);
  assert.equal(discoverBatteries([solax, solax]).length, 1);
  assert.deepEqual(discoverBatteries([solax])[0], {device:'SolaxWR',label:'Wechselrichter',room:'',
    reading:'batterySOC',text:'12 %',level:'low'});
});

test('Solax direct and virtualSolar aliases expose source strings and energy statistics', () => {
  const direct = {name:'solax', alias:'Solax Wechselrichter LiveData', room:'Solar', readings:{
    pv_pv1_power:'63', pv_pv2_power:'144', pv_total_power:'207', battery_power:'-7',
    battery_remain_capacity:'12', battery_voltage:'49.54', grid_feed_in_power:'-465', home_power:'598',
    inverter_yield_today:'0.2', inverter_yield_month:'8.7', grid_imported:'32088.3', grid_exported:'13372.9',
  }};
  const virtual = {name:'virtualSolar', readings:{EnergyDach:'39834.4', EnergyGarage:'6000.915',
    EnergyGartenhaus:'2414.997', EnergyTotal:'48250.312', statEnergyDachDay:'0.2',
    statEnergyDachHour:'0.0', statEnergyDachMonth:'8.7', statEnergyDachYear:'4132.4'}};
  const [solaxGroup, virtualGroup] = discoverReadingGroups([direct, virtual], 'solar');
  assert.ok(solaxGroup.values.some(value => value.reading === 'pv_pv1_power'));
  assert.ok(solaxGroup.values.some(value => value.reading === 'grid_feed_in_power'));
  assert.equal(discoverBatteries([direct])[0].text, '12 %');
  assert.ok(virtualGroup.values.some(value => value.reading === 'EnergyGarage'));
  assert.equal(virtualGroup.values.find(value => value.reading === 'EnergyGarage').label,
    'Solarertrag Garage · Zählerstand');
  assert.equal(virtualGroup.values.find(value => value.reading === 'EnergyDach').label,
    'Solarertrag Dach · Zählerstand');
  assert.ok(virtualGroup.values.some(value => value.reading === 'statEnergyDachDay'));
  assert.ok(virtualGroup.values.some(value => value.reading === 'statEnergyDachYear'));
  assert.equal(discoverBatteries([direct])[0].text, '12 %');
});

test('switch groups require confirmed on/off capabilities and lamp groups use explicit tags', () => {
  const devices = [
    {name:'sw_12V_geraetehaus_Sw_04', alias:'12 V Schalter 4', fmTypes:['lamp','smarttogglebutton'],
      groups:['Schalter'], readings:{state:'off'}, sets:'on:noArg off:noArg toggle:noArg'},
    {name:'TaggedLamp', alias:'Lampe ohne Schaltangebot', fmTypes:['lamp'], readings:{brightness:'40'}},
    {name:'Outlet', alias:'Steckdose', genericDisplayType:'outlet', groups:['Schalter'], readings:{state:'on'}, sets:'on off'},
    {name:'Unknown', readings:{state:'unknown'}, sets:'on:noArg off:noArg'},
    {name:'NoOff', readings:{state:'off'}, sets:'on:noArg'},
  ];
  const switches = discoverReadingGroups(devices, 'switches');
  assert.deepEqual(switches.map(entry => entry.device), ['sw_12V_geraetehaus_Sw_04','Outlet']);
  assert.deepEqual(switches.map(entry => entry.values[0].value), ['Aus','Ein']);
  assert.deepEqual(switches.map(entry => entry.control.reading), ['state','state']);
  const lights = discoverReadingGroups(devices, 'lights');
  assert.deepEqual(lights.map(entry => entry.device), ['sw_12V_geraetehaus_Sw_04','TaggedLamp']);
  assert.equal(lights[0].deviceKind, 'light');
  assert.equal(switches[1].deviceKind, 'plug');
  assert.equal(lights[1].control, null, 'lamp without confirmed on/off offers remains read-only');
  assert.equal(lights[1].values[0].value, '40');
});

test('generic FHEM groups are rejected as widget topics', () => {
  const devices = [{name:'Outlet',alias:'Steckdose',room:'Haus',groups:['Schalter'],readings:{state:'off',power:'5 W'}},
    {name:'Sensor',groups:['Sensoren'],readings:{temperature:'21.2',humidity:'48'}}];
  assert.throws(() => discoverReadingGroups(devices, 'fhem-group', 'Schalter'), /Gruppenauswahl/);
});