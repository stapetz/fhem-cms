import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import {
  arrangeSchema5SetupPages,
  buildSchema5SetupConfig,
  buildWizardFreeformConfig,
  createSchema5MagicPlan,
  createSchema5RoomPlan,
  groupSchema5DevicesByRoom,
  isSchema5InitialSetup,
  magicHomePlans,
  schema5ReadingSuggestions,
  schema5TemperatureChartSuggestion,
  schema5WidgetSuggestions,
  wizardDeviceTableRows,
  wizardDeviceChoices,
  wizardTargetLayout,
  Schema5SetupWizard,
} from '../www/fhem-cms/js/fcui-schema5-setup-wizard.js';
import { schema5GridItems } from '../www/fhem-cms/js/fcui-schema5-layout.js';
import { createWizardWidgetRegistry, wizardWidgetAdapters, WIZARD_ADAPTER_VERSION } from '../www/fhem-cms/js/wizard-widget-registry.js';
import { wizardSelectAdapter } from './fixtures/wizard-select-adapter.js';

const initialConfig = () => ({
  schemaVersion: 5, theme: 'dark', settings: { layoutMode: 'grid', gridColumns: 12 },
  navigation: { orientation: 'horizontal', grid: { col: 1, row: 1, w: 12, h: 1 } },
  pages: [{ id: 'start', title: 'Start', widgets: [] }],
});

const wizardRoomRows = root => root.children[3].children[1].children
  .filter(node => node.className === 'cms-setup-wizard-room');
const wizardDeviceControls = root => root.children[3].children.slice(1).map(card => card.children[0]);

test('guided widget alternatives keep explicit climate, graph and contact choices separate', () => {
  const temperature = {name:'Temp',rooms:['A'],readings:{temperature:'21.3'}};
  const humidity = {name:'Humidity',rooms:['A'],readings:{humidity:'45'}};
  const contact = {name:'Doors',rooms:['A'],readings:{door:'open',window:'closed',windowTemperature:'20'}};
  const logs = new Map([['Temp',{source:'mixed',readings:['temperature']}]]);
  const choices = wizardDeviceChoices(temperature, logs.get('Temp'));
  const graph = choices.find(choice => choice.widgets[0]?.type === 'fhem-graph');
  const chart = choices.find(choice => choice.widgets[0]?.type === 'fhem-chart' && choice.key !== 'auto');
  const value = choices.find(choice => choice.widgets[0]?.type === 'fhem-value' && choice.key !== 'auto');
  assert.ok(graph && chart && value);
  assert.equal(graph.key, wizardDeviceChoices(temperature).find(choice =>
    choice.widgets[0]?.type === 'fhem-graph').key, 'late logging metadata does not change choice identity');
  assert.deepEqual(graph.widgets[0].series, [{device:'Temp',reading:'temperature',source:'auto',
    label:'Temperatur',color:'#0A84FF',unit:'°C'}]);
  const devices = [temperature, humidity];
  const selected = new Set(['Temp','Humidity']);
  const original = createSchema5RoomPlan('A',devices,selected,logs);
  assert.ok(original.widgets.some(widget => widget.type === 'fhem-table'), 'automatic climate combination remains');
  for (const choice of [value, graph, chart]) {
    const plan = createSchema5RoomPlan('A',devices,selected,logs,undefined,undefined,
      new Map([['Temp',choice.key]]));
    assert.ok(plan.widgets.some(widget => widget.device === 'Temp' && widget.type === choice.widgets[0].type));
    assert.equal(plan.widgets.some(widget => widget.type === 'fhem-table'), false,
      'automatic grouping cannot replace the explicit widget choice');
    const config = buildSchema5SetupConfig(initialConfig(),[plan],'A');
    assertDraftRoundTrip(config);
    const {canvas,layout} = wizardTargetLayout('phone',false);
    assertDraftRoundTrip(buildWizardFreeformConfig(initialConfig(),[plan],'A',canvas,layout).config);
  }
  const contacts = wizardDeviceChoices(contact).filter(choice => choice.widgets[0]?.type === 'smart-card');
  assert.deepEqual(contacts.map(choice => choice.widgets[0].reading), ['door','window']);
  const contactPlan = createSchema5RoomPlan('A',[contact],new Set(['Doors']),new Map(),undefined,undefined,
    new Map([['Doors',contacts[1].key]]));
  assert.deepEqual(contactPlan.widgets.map(({type,reading,variant}) => ({type,reading,variant})),
    [{type:'smart-card',reading:'window',variant:'contact'}]);
  assert.deepEqual(contactPlan.ambiguousContacts, []);
  assert.throws(() => createSchema5RoomPlan('A',devices,selected,logs,undefined,undefined,
    new Map([['Temp','invalid']])), /Widget-Auswahl.*nicht mehr verfügbar/);
  assert.deepEqual(wizardDeviceChoices(null), []);
  assert.deepEqual(wizardDeviceChoices({...temperature,name:'bad;name'}), []);
});

test('guided graph preferences do not change Magic logging discovery or its automatic widgets', async () => {
  class Element {
    constructor() {this.children = []; this.listeners = {}; this.attributes = {}; this.value = '';}
    append(...children) {this.children.push(...children);}
    replaceChildren(...children) {this.children = children;}
    remove() {}
    setAttribute(name,value) {this.attributes[name] = value;}
    removeAttribute(name) {delete this.attributes[name];}
    addEventListener(name,fn) {this.listeners[name] = fn;}
    fire(name) {return this.listeners[name]?.();}
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    let logs = 0, saved;
    const root = new Element();
    new Schema5SetupWizard({root,
      controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'}),
        saveDraft:async config => {saved = config;return {draft:config};}},
      client:{jsonlist:async () => [{name:'Meter',rooms:['A'],readings:{power:'520'}}],
        logReadings:async () => {logs++;return {source:'filelog',readings:[]};},
        uploadMagicBackground:async () => `media/${'a'.repeat(32)}.jpg`},onClose:() => {}});
    const action = text => root.children[4].children.find(node => node.textContent === text).fire('click');
    await action('Räume und Geräte auswählen');
    action('Weiter');
    const select = wizardDeviceControls(root)[0].children[1].children[0];
    select.value = JSON.stringify(['fhem-graph','power','']);select.fire('change');
    action('Zurück zu den Räumen');
    action('Zurück');
    await action('Magic - auf gut Glück');
    assert.equal(logs,0,'Magic does not scan histories requested only in the abandoned guided flow');
    assert.ok(saved);
    assert.equal(saved.pages.some(page => page.widgets.some(widget => widget.type === 'fhem-graph')),false);
  } finally {globalThis.document = previous;}
});

test('guided non-temperature graph selection loads logging, retains choices and disposes device previews', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name,value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name,fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    let active = 0, logCalls = 0, saved;
    let readings = [];
    const root = new Element();
    const wizard = new Schema5SetupWizard({root,
      controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'}),
        saveDraft:async config => {saved = config;return {draft:config};}},
      client:{jsonlist:async () => [{name:'Meter',rooms:['A'],readings:{power:'520',state:'active'}}],
        logReadings:async name => {assert.equal(name,'Meter');logCalls++;return {source:'filelog',readings};}},
      createDevicePreview:({widgets,device}) => {
        assert.equal(device.name,'Meter'); assert.ok(widgets.length);
        active++;
        return () => {active--;};
      },onClose:() => {}});
    const action = text => root.children[4].children.find(node => node.textContent === text).fire('click');
    await action('Räume und Geräte auswählen');
    action('Weiter');
    assert.equal(active,1);
    const select = () => wizardDeviceControls(root)[0].children[1].children[0];
    const graphKey = JSON.stringify(['fhem-graph','power','']);
    select().value = graphKey; select().fire('change');
    assert.equal(active,1,'changing presentation disposes the previous preview');
    action('Zurück zu den Räumen');
    assert.equal(active,0);
    action('Weiter');
    assert.equal(select().value,graphKey);
    await action('Zusammenfassung');
    assert.equal(logCalls,1,'a numeric power graph checks logging even without temperature');
    assert.match(root.children[2].textContent,/power.*nicht als geloggtes Reading/);
    assert.equal(saved,undefined);
    readings = ['power'];
    await action('Zusammenfassung');
    assert.equal(active,0,'leaving devices releases all previews');
    action('Zurück');
    assert.equal(select().value,graphKey);
    assert.equal(active,1);
    await action('Zusammenfassung');
    await action('Als Entwurf übernehmen');
    assert.equal(active,0);
    assert.equal(saved.pages[0].widgets[0].type,'fhem-graph');
    assert.equal(saved.pages[0].widgets[0].series[0].source,'filelog');
    assertDraftRoundTrip(saved);
    wizard.close();
    assert.equal(active,0,'closing after save cannot dispose previews twice');
  } finally {globalThis.document = previous;}
});

function withMagicBackground(config, pages = config.pages.map(page => page.id)) {
  const expected = structuredClone(config);
  for (const page of expected.pages) {
    if (pages.includes(page.id)) page.background = `media/${'a'.repeat(32)}.jpg`;
  }
  return expected;
}

function assertDraftRoundTrip(config, previousDraft = null) {
  const persisted = spawnSync('perl', ['-e', `
    use strict; use warnings; use JSON::PP; use File::Temp qw(tempdir);
    use File::Path qw(make_path); use File::Spec;
    our %attr;
    sub Log3 {}
    require './FHEM/01_FHEMCMS.pm';
    local $/;
    my $input = JSON::PP->new->utf8->decode(<STDIN>);
    my $config = $input->{config};
    my $root = tempdir(CLEANUP => 1);
    make_path(File::Spec->catdir($root, 'www', 'fhem-cms', 'CMS', 'media'));
    $attr{global}{modpath} = $root;
    my ($error, $dir, $created) = FHEMCMS_CreateDataDir('CMS');
    die $error if defined($error);
    $error = FHEMCMS_EnsureConfig('CMS', $dir, $created);
    die $error if defined($error);
    my ($before, $read_error) = FHEMCMS_ReadVersion5State($dir, 1);
    die $read_error if defined($read_error);
    my $previous_bytes;
    if ($input->{previousDraft}) {
      if ($input->{previousDraft}{schemaVersion} == 6
          && !grep { ($_->{layoutMode} // 'grid') eq 'freeform' } @{$input->{previousDraft}{pages}}) {
        my $promotion = JSON::PP->new->decode(JSON::PP->new->encode($before->{live}));
        $promotion->{schemaVersion} = 6;
        $promotion->{pages}[0]{layoutMode} = 'freeform';
        $promotion->{pages}[0]{canvas} = {width => 1024, height => 768};
        $error = FHEMCMS_WriteVersion5Draft($dir, $promotion, $before->{token}, 1);
        die $error if defined($error);
        ($before, $read_error) = FHEMCMS_ReadVersion5State($dir, 1);
        die $read_error if defined($read_error);
      }
      $error = FHEMCMS_WriteVersion5Draft($dir, $input->{previousDraft}, $before->{token}, 1);
      die $error if defined($error);
      ($before, $read_error) = FHEMCMS_ReadVersion5State($dir, 1);
      die $read_error if defined($read_error);
      ($previous_bytes, $error) = FHEMCMS_ReadFile(File::Spec->catfile($dir, 'draft.json'));
      die $error if defined($error);
    }
    $error = FHEMCMS_WriteVersion5Draft($dir, $config, $before->{token}, 1, $input->{previousDraft} ? 1 : 0);
    die $error if defined($error);
    my ($after, $after_error) = FHEMCMS_ReadVersion5State($dir, 1);
    die $after_error if defined($after_error);
    my $json = JSON::PP->new->canonical;
    die 'live changed' if $json->encode($before->{live}) ne $json->encode($after->{live});
    if ($input->{previousDraft}) {
      die 'missing wizard rollback' if !$after->{wizardRollback};
      $error = FHEMCMS_UndoWizardDraft($dir, $after->{token});
      die $error if defined($error);
      my ($restored, $restore_error) = FHEMCMS_ReadFile(File::Spec->catfile($dir, 'draft.json'));
      die $restore_error if defined($restore_error);
      die 'previous draft not restored exactly' if $restored ne $previous_bytes;
    }
    print JSON::PP->new->utf8->encode($after->{draft});
  `], {input:JSON.stringify({config, previousDraft}),encoding:'utf8'});
  assert.equal(persisted.status, 0, persisted.stderr);
  assert.deepEqual(JSON.parse(persisted.stdout), config,
    'the complete configuration survives a real draft save without modifying live');
}

test('wizard uses bounded reading tables instead of status-only fallbacks for complex devices', () => {
  for (const type of ['MQTT2_DEVICE', 'FB_CALLMONITOR', 'SolaxModbus']) {
    const device = {name:'Complex',type,readings:{state:'connected',
      ac_output_power:'1200', daily_yield:'4.5', call_duration:'35',
      apiToken:'private', password:'private', private_key:'private', key:'private',
      subscription:'technical', payload:'{"raw":"data"}'}};
    const [table] = schema5WidgetSuggestions(device);
    assert.equal(table.type, 'fhem-table');
    assert.ok(table.rows.some(row => row.reading === 'ac_output_power'));
    assert.ok(table.rows.some(row => row.reading === 'call_duration'));
    assert.ok(!table.rows.some(row => /password|token|key|subscription|payload/i.test(row.reading)));
    assert.ok(table.rows.every(row => !Object.hasOwn(row, 'value')));
  }
  const rows = wizardDeviceTableRows({name:'Many',readings:Object.fromEntries(
    Array.from({length:50}, (_, index) => [`value_${index}`, `${index}`]))});
  assert.equal(rows.length, 20);
  assert.equal(schema5WidgetSuggestions({name:'Single',readings:{state:'ok'}})[0].type, 'fhem-value');
  for (const type of ['MQTT2_DEVICE','FB_CALLMONITOR','SolaxModbus']) {
    const [table] = schema5WidgetSuggestions({name:'NoState',type,
      readings:{ac_output_power:'1200',daily_yield:'4.5'}});
    assert.equal(table.type, 'fhem-table', `${type} does not require a separate state reading`);
    assert.equal(table.rows.length, 2);
  }
});

test('Magic does not mistake specialized car and thermostat readings for ambiguous contact cards', () => {
  const devices = [
    {name:'Car',type:'VolvoConnect',rooms:['Garage'],
      readings:{doors_frontLeftDoor:'closed',doors_frontRightDoor:'closed'}},
    {name:'Heating',rooms:['Office'],readings:{temperature:'21',desiredTemperature:'22',
      windowOpenDuration:'15',windowOpenTemperature:'12'},sets:'desiredTemperature:slider,5,0.5,30'},
    {name:'UnsupportedHeat',type:'MAX',rooms:['Office'],readings:{temperature:'21',desiredTemperature:'22',
      windowOpenDuration:'15',windowOpenTemperature:'12'}},
    {name:'RealContact',rooms:['Hall'],readings:{door:'open',window:'closed'}},
  ];
  const plan = createSchema5MagicPlan(devices);
  for (const room of ['Garage','Office']) {
    assert.deepEqual(plan.pages.find(page => page.room === room).ambiguousContacts, []);
  }
  assert.equal(plan.omittedRooms.find(page => page.room === 'Hall').ambiguousContacts[0].device, 'RealContact');
});

test('wizard reserves content-sized chart and table heights', () => {
  const chart = wizardWidgetAdapters.find(adapter => adapter.type === 'fhem-chart');
  const table = wizardWidgetAdapters.find(adapter => adapter.type === 'fhem-table');
  const slider = wizardWidgetAdapters.find(adapter => adapter.type === 'fhem-slider');
  assert.ok(chart.bento().height >= 360);
  assert.ok(slider.bento().height >= 320);
  for (const count of [2,8,20]) {
    assert.ok(table.bento({rows:Array(count)}).height >= 160 + count * 56);
  }
});

test('wizard keeps many-room navigation compact and room widgets visible on the target device', () => {
  const devices = Array.from({length:20}, (_, index) => ({
    name:`Lamp${index}`, type:'Shelly', rooms:[`Raum ${index + 1}`],
    readings:{state:'off'}, sets:'on:noArg off:noArg',
  }));
  const magic = createSchema5MagicPlan(devices);
  const home = magicHomePlans(magic.pages);
  for (const target of ['phone', 'tablet', 'tablet-large', 'desktop']) {
    for (const rotate of [false, true]) {
      const {canvas, layout} = wizardTargetLayout(target, rotate);
      for (const plans of [home, {pages:magic.pages, startRoom:magic.startRoom}]) {
        const {config} = buildWizardFreeformConfig(initialConfig(), plans.pages,
          plans.startRoom, canvas, layout);
        assert.equal(config.navigation.orientation, 'horizontal');
        assert.equal(config.pages.length, plans.pages.length);
        for (const page of config.pages) {
          assert.ok(page.navigationRect.h <= 100, `${target}: navigation stays a single compact row`);
          assert.ok(page.widgets.length > 0);
          const first = Math.min(...page.widgets.map(widget => widget.rect.y));
          assert.ok(first < canvas.height / 2, `${target}: widgets start in the first half of the device`);
          assert.ok(first >= page.navigationRect.y + page.navigationRect.h + layout.gap,
            `${target}: widgets do not overlap navigation`);
        }
      }
    }
  }
});

test('magic home overview preserves every room, distributes highlights and produces a valid draft', () => {
  const devices = Array.from({length: 16}, (_, index) => ({
    name:`Lamp${index}`, type:'Shelly', rooms:[index < 14 ? 'Start' : 'Küche'],
    readings:{state:'off'}, sets:'on:noArg off:noArg',
  }));
  const original = createSchema5MagicPlan(devices);
  const before = structuredClone(original);
  const home = magicHomePlans(original.pages);
  assert.deepEqual(original, before);
  assert.deepEqual(home, magicHomePlans(original.pages));
  assert.equal(home.pages.length, 3);
  assert.equal(home.pages[0].title, 'Start');
  assert.equal(home.pages[0].widgets.length, 12);
  assert.ok(home.pages[0].widgets.some(widget => widget.device === 'Lamp14'));
  assert.notEqual(home.pages.find(page => page.room === 'Start').title, 'Start');
  const {canvas, layout} = wizardTargetLayout('phone', false);
  const {config} = buildWizardFreeformConfig(initialConfig(), home.pages, home.startRoom, canvas, layout);
  assert.deepEqual(config.pages.map(page => page.title), home.pages.map(page => page.title));
  assert.equal(config.pages[0].widgets.length, 12);
  assert.equal(config.pages.reduce((sum, page) => sum + page.widgets.length, 0), 28);
  const validation = spawnSync('perl', ['-e', `
    use strict; use warnings; use JSON::PP;
    require './FHEM/01_FHEMCMS.pm';
    local $/; my $config = JSON::PP->new->utf8->decode(<STDIN>);
    my $error = FHEMCMS_ValidateConfig($config, 6);
    if (defined $error) { print STDERR $error; exit 1; }
  `], {input:JSON.stringify(config),encoding:'utf8'});
  assert.equal(validation.status, 0, validation.stderr);
  assert.throws(() => magicHomePlans([]), /mindestens einen Raum/);
});

test('magic home counts toward the page limit and avoids reserved room names', () => {
  const rooms = Array.from({length: 50}, (_, index) => ({
    room: index === 0 ? '__magic_home__' : `Raum ${index}`,
    title:`Raum ${index}`, included:true,
    widgets:[{type:'fhem-value',device:`Sensor${index}`,reading:'state',title:`Wert ${index}`,included:true}],
  }));
  const allowed = magicHomePlans(rooms.slice(0, 49));
  assert.notEqual(allowed.startRoom, '__magic_home__');
  assert.equal(buildSchema5SetupConfig(initialConfig(), allowed.pages, allowed.startRoom).pages.length, 50);
  const tooMany = magicHomePlans(rooms);
  assert.throws(() => buildSchema5SetupConfig(initialConfig(), tooMany.pages, tooMany.startRoom), /höchstens 50 Seiten/);
});

test('wizard target orientation uses the appropriate device dimensions and columns', () => {
  for (const [target, rotated, width, height, columns] of [
    ['phone', false, 390, 844, 2], ['phone', true, 844, 390, 4],
    ['tablet', false, 1024, 768, 8], ['tablet', true, 768, 1024, 6],
    ['tablet-large', false, 1280, 800, 8], ['tablet-large', true, 800, 1280, 6],
    ['desktop', false, 1920, 1080, 12], ['desktop', true, 1920, 1080, 12],
  ]) {
    const {canvas, layout} = wizardTargetLayout(target, rotated);
    assert.deepEqual([canvas.width, canvas.height, layout.columns], [width, height, columns]);
    const plan = createSchema5RoomPlan('Raum', [
      {name:'Lamp', readings:{state:'off'}, sets:'on:noArg off:noArg'},
    ], new Set(['Lamp']));
    const result = buildWizardFreeformConfig(initialConfig(), [plan], 'Raum', canvas, layout);
    assert.equal(result.config.pages[0].canvas.width, width);
    assert.ok(result.config.pages[0].widgets[0].rect.w >= 140);
  }
  assert.throws(() => wizardTargetLayout('unknown', false), /Zielgerät/);
  assert.throws(() => wizardTargetLayout('toString', false), /Zielgerät/);
  assert.throws(() => wizardTargetLayout('tablet', 'true'), /Zielgerät/);
});

test('setup wizard groups all rooms without changing legacy first-room semantics', () => {
  const grouped = groupSchema5DevicesByRoom([
    { name: 'LivingSensor', room: 'Living', rooms: ['Living', 'Kitchen', 'Living'] },
    { name: 'NoRoom', room: '', rooms: [] },
    { name: 'BadRoom', room: '', rooms: ['\n'] },
    { name: 'LivingSensor', room: 'Living', rooms: ['Living'] },
  ]);
  assert.deepEqual([...grouped.keys()], ['Kitchen', 'Living']);
  assert.deepEqual(grouped.get('Kitchen').map(({ name }) => name), ['LivingSensor']);
  assert.deepEqual(grouped.get('Living').map(({ name }) => name), ['LivingSensor']);
});

test('setup wizard suggests only allowlisted read-only readings', () => {
  assert.deepEqual(schema5ReadingSuggestions({
    name: 'LivingSensor',
    alias: 'Wohnzimmer',
    readings: {
      temperature: '21.4',
      'measured-temp': '21.3',
      state: 'on',
      desiredTemp: '22',
      command: 'set something',
    },
  }), [
    { device: 'LivingSensor', reading: 'temperature', label: 'Temperatur', title: 'Wohnzimmer — Temperatur', unit: '°C' },
    { device: 'LivingSensor', reading: 'state', label: 'Status', title: 'Wohnzimmer — Status', unit: '' },
  ]);
});

test('wizard omits temperature suggestions without a finite measured value', () => {
  for (const value of ['', ' ', 'unknown', '???', null, undefined, true, Infinity, NaN]) {
    const device = { name: 'Heat', readings: { temperature: value, 'desired-temp': '21' },
      sets: 'desired-temp:slider,5,0.5,30' };
    assert.ok(!schema5ReadingSuggestions(device).some(({ label }) => label === 'Temperatur'));
    assert.deepEqual(schema5TemperatureChartSuggestion(device, {
      source: 'dblog', readings: ['temperature'],
    }), []);
    assert.ok(!schema5WidgetSuggestions(device).some(({ type }) => type === 'thermostat'));
  }
  assert.ok(schema5ReadingSuggestions({ name: 'Zero', readings: { temperature: '0' } })
    .some(({ label }) => label === 'Temperatur'));
});

test('wizard discovers only proven slider commands and preserves other safe suggestions', () => {
  const devices = [
    {name:'Blind',rooms:['Wohnzimmer'],readings:{pct:'40'},sets:'up:noArg down:noArg pct:slider,0,1,100'},
    {name:'Dimmer',rooms:['Wohnzimmer'],readings:{state:'on',pct:'30'},
      sets:'on:noArg off:noArg dim:slider,0,1,100'},
  ];
  for (const plan of [
    createSchema5RoomPlan('Wohnzimmer', devices, new Set(devices.map(device => device.name))),
    createSchema5MagicPlan(devices).pages[0],
  ]) {
    const sliders = plan.widgets.filter(widget => widget.type === 'fhem-slider');
    assert.deepEqual(sliders.map(({device, command, reading}) => ({device, command, reading})), [
      {device:'Blind',command:'pct',reading:'pct'}, {device:'Dimmer',command:'dim',reading:'pct'},
    ]);
    assert.ok(plan.widgets.some(widget => widget.type === 'fhem-switch' && widget.device === 'Dimmer'));
    for (const config of [
      buildSchema5SetupConfig(initialConfig(), [plan], 'Wohnzimmer'),
      buildWizardFreeformConfig(initialConfig(), [plan], 'Wohnzimmer',
        {width:390,height:844}, {columns:2,margin:16,gap:12,top:60}).config,
    ]) {
      const validation = spawnSync('perl', ['-e', `
        use strict; use warnings; use JSON::PP;
        require './FHEM/01_FHEMCMS.pm';
        local $/; my $config = JSON::PP->new->utf8->decode(<STDIN>);
        my $error = FHEMCMS_ValidateConfig($config, $config->{schemaVersion});
        if (defined $error) { print STDERR $error; exit 1; }
      `], {input:JSON.stringify(config),encoding:'utf8'});
      assert.equal(validation.status, 0, validation.stderr);
    }
  }
  for (const device of [
    {name:'Maintenance',readings:{maintenance:'40'},sets:'maintenance:slider,0,1,100'},
    {name:'NoReading',readings:{},sets:'pct:slider,0,1,100'},
    {name:'BadValue',readings:{pct:'unknown'},sets:'pct:slider,0,1,100'},
    {name:'HexValue',readings:{pct:'0x10'},sets:'pct:slider,0,1,100'},
    {name:'NumericValue',readings:{pct:40},sets:'pct:slider,0,1,100'},
    {name:'OutOfRange',readings:{pct:'101'},sets:'pct:slider,0,1,100'},
    {name:'DifferentScale',readings:{pct:'40'},sets:'dim:slider,0,1,255'},
    {name:'InvalidRange',readings:{pct:'40'},sets:'pct:slider,0,0,100'},
  ]) {
    assert.ok(!schema5WidgetSuggestions(device).some(widget => widget.type === 'fhem-slider'), device.name);
  }
  assert.ok(schema5WidgetSuggestions({name:'Percent',readings:{pct:'40,5 %'},sets:'pct:slider,0,0.5,100'})
    .some(widget => widget.type === 'fhem-slider'), 'wizard and slider accept the same localized reading');
});

test('setup wizard includes only selected devices and labels unsupported devices in the preview plan', () => {
  const plan = createSchema5RoomPlan('Wohnzimmer', [
    { name: 'Temp', readings: { temperature: '21' } },
    { name: 'Unknown', readings: { customReading: 'value' } },
    { name: 'NotSelected', readings: { state: 'on' } },
  ], new Set(['Temp', 'Unknown']));
  assert.deepEqual(plan.widgets.map(({ device, reading }) => ({ device, reading })),
    [{ device: 'Temp', reading: 'temperature' }]);
  assert.deepEqual(plan.unsupported, ['Unknown']);
});

test('setup wizard detects thermostats and switches only with corresponding available commands', () => {
  const thermostat = { name: 'Heat', type: 'MAX', readings: {
    temperature: '21', desiredTemperature: '22', valveposition: '10', battery: 'ok',
  }, sets: 'desiredTemperature:slider,5,0.5,30' };
  assert.deepEqual(schema5WidgetSuggestions(thermostat), [{
    type: 'thermostat', device: 'Heat', title: 'Heat', label: 'Thermostat',
    readings: { actual: 'temperature', target: 'desiredTemperature', valve: 'valveposition', battery: 'battery' },
  }]);
  assert.deepEqual(schema5WidgetSuggestions({
    name: 'Light', readings: { state: 'off', power: '1' }, sets: 'on:noArg off:noArg toggle:noArg',
  }), [
    { type: 'fhem-switch', device: 'Light', title: 'Light', reading: 'state',
      on: 'on', off: 'off', label: 'Schalter' },
    { type: 'fhem-value', device: 'Light', reading: 'power', label: 'Leistung',
      title: 'Light — Leistung', unit: '' },
  ]);
  assert.deepEqual(schema5WidgetSuggestions({ ...thermostat, sets: '' }), []);
  assert.deepEqual(schema5WidgetSuggestions({ ...thermostat, sets: 'desiredTemperature:noArg' }), []);
  assert.deepEqual(schema5WidgetSuggestions({ ...thermostat, sets: 'desiredTemperature:auto,off' }), []);
  assert.ok(schema5WidgetSuggestions({ name: 'Light', readings: { state: 'off' },
    sets: 'on:slider,0,1,100 off:noArg' }).every(({ type }) => type === 'fhem-value'));
  const hintOnly = {name:'HintOnly', rooms:['Wohnzimmer'], groups:['Lampen'],
    genericDeviceType:'light', readings:{state:'off'}, sets:'toggle:noArg'};
  assert.ok(schema5WidgetSuggestions(hintOnly).every(({type}) => type !== 'fhem-switch'),
    'group and generic type do not grant on/off commands');
  const guided = createSchema5RoomPlan('Wohnzimmer', [hintOnly], new Set(['HintOnly']));
  assert.ok(guided.widgets.every(({type}) => type !== 'fhem-switch'),
    'guided planning does not infer a switch from hints');
  const magic = createSchema5MagicPlan([hintOnly]);
  assert.ok(magic.pages.every(page => page.widgets.every(({type}) => type !== 'fhem-switch')),
    'magic planning does not infer a switch from hints');
  assert.deepEqual(schema5WidgetSuggestions({ name: 'Unknown', readings: { custom: 'x' } }), []);
});

test('wizard adds only logged temperature charts and prefers the detected source explicitly', () => {
  const device = { name: 'Thermometer', alias: 'Wohnzimmer', readings: { temperature: '21' } };
  assert.deepEqual(schema5TemperatureChartSuggestion(device, {
    source: 'dblog', readings: ['temperature'],
  }), [{
    type: 'fhem-chart', device: 'Thermometer', reading: 'temperature', source: 'dblog',
    title: 'Wohnzimmer — Temperaturverlauf', label: 'Temperaturverlauf', unit: '°C',
  }]);
  assert.deepEqual(schema5TemperatureChartSuggestion(device, {
    source: 'filelog', readings: ['temperature'],
  })[0].source, 'filelog');
  assert.equal(schema5TemperatureChartSuggestion(device, {
    source: 'mixed', readings: ['temperature'],
  })[0].source, 'auto');
  assert.deepEqual(schema5TemperatureChartSuggestion(device, {
    source: 'dblog', readings: ['state'],
  }), []);
  assert.deepEqual(schema5TemperatureChartSuggestion(device, null), []);

  const plan = createSchema5RoomPlan('Wohnzimmer', [device], new Set(['Thermometer']),
    new Map([['Thermometer', { source: 'filelog', readings: ['temperature'] }]]));
  const config = buildSchema5SetupConfig(initialConfig(), [plan], 'Wohnzimmer');
  const chart = config.pages[0].widgets[0];
  assert.deepEqual({ type: chart.type, device: chart.device, reading: chart.reading, source: chart.source, unit: chart.unit },
    { type: 'fhem-chart', device: 'Thermometer', reading: 'temperature', source: 'filelog', unit: '°C' });
  assert.deepEqual(chart.grid, { col: 1, row: 2, w: 12, h: 6 });
  const validation = spawnSync('perl', ['-e', `
    use strict; use warnings; use JSON::PP ();
    sub Log3 {}
    require './FHEM/01_FHEMCMS.pm';
    local $/;
    my $config = JSON::PP->new->utf8->decode(<STDIN>);
    my $error = FHEMCMS_ValidateConfig($config, 5);
    if (defined $error) { print STDERR $error; exit 1; }
  `], { input: JSON.stringify(config), encoding: 'utf8' });
  assert.equal(validation.status, 0, validation.stderr);
});

test('wizard groups multiple sensor readings into a valid table with enough space', () => {
  const device = { name: 'Sensor', readings: { temperature: '21', humidity: '40', state: 'ok' } };
  const plan = createSchema5RoomPlan('Wohnzimmer', [device], new Set(['Sensor']));
  assert.equal(plan.widgets.length, 1);
  assert.equal(plan.widgets[0].type, 'fhem-table');
  assert.deepEqual(plan.widgets[0].rows.map(({ reading }) => reading), ['temperature', 'humidity']);
  const config = buildSchema5SetupConfig(initialConfig(), [plan], 'Wohnzimmer');
  const widget = config.pages[0].widgets[0];
  assert.equal(widget.grid.h, 2);
  assert.equal(widget.device, undefined);
  const validation = spawnSync('perl', ['-e', `
    use strict; use warnings; use JSON::PP ();
    sub Log3 {}
    require './FHEM/01_FHEMCMS.pm';
    local $/;
    my $config = JSON::PP->new->utf8->decode(<STDIN>);
    my $error = FHEMCMS_ValidateConfig($config, 5);
    if (defined $error) { print STDERR $error; exit 1; }
  `], { input: JSON.stringify(config), encoding: 'utf8' });
  assert.equal(validation.status, 0, validation.stderr);
  assert.doesNotThrow(() => arrangeSchema5SetupPages(config));
});

test('magic excludes technical rooms and resolves thermostat commands on Homematic channels', () => {
  const devices = [
    { name: 'Heat', type: 'CUL_HM', rooms: ['Wohnzimmer', 'CUL_HM'],
      readings: { 'measured-temp': '21', 'desired-temp': '20', batteryLevel: '2.5' }, sets: '' },
    { name: 'Heat_Climate', parent: 'Heat', type: 'CUL_HM', rooms: ['CUL_HM'],
      readings: { 'measured-temp': '21', 'desired-temp': '20', ValvePosition: '4' },
      sets: 'desired-temp:on,off,5.0,5.5,20.0,30.0' },
    { name: 'Unresolved', type: 'CUL_HM', rooms: ['Wohnzimmer'],
      readings: { 'measured-temp': '20', 'desired-temp': '21', batteryLevel: '3' }, sets: '' },
  ];
  const { pages } = createSchema5MagicPlan(devices);
  assert.deepEqual(pages.map(({ room }) => room), ['Wohnzimmer']);
  assert.deepEqual(pages[0].widgets.map(({ type, device }) => ({ type, device })),
    [{ type: 'thermostat', device: 'Heat_Climate' }]);
  assert.equal(pages[0].widgets[0].readings.actual, 'measured-temp');
  assert.equal(pages[0].widgets[0].readings.target, 'desired-temp');
  assert.equal(pages[0].widgets[0].readings.battery, undefined);
});

test('magic does not arbitrarily choose between multiple thermostat channels', () => {
  const parent = {name:'Heat', type:'CUL_HM', rooms:['Wohnzimmer'], readings:{}, sets:''};
  const channel = name => ({name, parent:'Heat', type:'CUL_HM', rooms:['CUL_HM'],
    readings:{'measured-temp':'21', 'desired-temp':'20'}, sets:'desired-temp:on,off,5.0,20.0,30.0'});
  const lamp = {name:'Lamp', type:'dummy', rooms:['Wohnzimmer'], readings:{state:'off'}, sets:'on off'};
  for (const children of [[channel('Heat_A'), channel('Heat_B')], [channel('Heat_B'), channel('Heat_A')]]) {
    const page = createSchema5MagicPlan([parent, ...children, lamp]).pages[0];
    assert.ok(!page.widgets.some(widget => widget.type === 'thermostat'),
      'ambiguous channels must not become a thermostat control');
    assert.deepEqual(page.ambiguousThermostats, [{device:'Heat', channels:['Heat_A', 'Heat_B']}]);
    assert.throws(() => createSchema5MagicPlan([parent, ...children]),
      /Mehrdeutige Thermostatkanäle: Wohnzimmer: Heat \(Heat_A, Heat_B\).*geführte Auswahl/);
  }
});

test('magic does not bypass channel ambiguity when children also belong to the parent room', () => {
  const parent = {name:'Heat',type:'CUL_HM',rooms:['Wohnzimmer'],
    readings:{'measured-temp':'21','desired-temp':'20'},sets:'desired-temp:on,off,5.0,20.0,30.0'};
  const channel = (name, rooms) => ({name,parent:'Heat',type:'CUL_HM',rooms,
    readings:{'measured-temp':'21','desired-temp':'20'},sets:'desired-temp:on,off,5.0,20.0,30.0'});
  const first = channel('Heat_A', ['Wohnzimmer', 'CUL_HM']);
  const second = channel('Heat_B', ['Wohnzimmer', 'CUL_HM']);
  const elsewhere = channel('Heat_C', ['Schlafzimmer']);
  const lamp = {name:'Lamp',type:'dummy',rooms:['Wohnzimmer'],readings:{state:'off'},sets:'on off'};
  for (const devices of [[parent, first, second, elsewhere, lamp],
    [second, first, elsewhere, lamp, parent]]) {
    const plan = createSchema5MagicPlan(devices);
    const living = plan.pages.find(page => page.room === 'Wohnzimmer');
    const bedroom = plan.pages.find(page => page.room === 'Schlafzimmer');
    assert.deepEqual(living.ambiguousThermostats, [{device:'Heat',channels:['Heat_A','Heat_B']}]);
    assert.ok(!living.widgets.some(widget => widget.type === 'thermostat'
      && ['Heat','Heat_A','Heat_B'].includes(widget.device)));
    assert.ok(bedroom.widgets.some(widget => widget.type === 'thermostat' && widget.device === 'Heat_C'),
      'an explicitly different room keeps its own thermostat');
    const guided = createSchema5RoomPlan('Wohnzimmer', devices, new Set(['Heat_A']));
    assert.ok(guided.widgets.some(widget => widget.type === 'thermostat' && widget.device === 'Heat_A'),
      'the guided mode still allows an explicit individual channel selection');
  }
});

test('magic does not assign a thermostat channel explicitly belonging to another room', () => {
  const devices = [
    {name:'Heat',type:'CUL_HM',rooms:['Wohnzimmer'],readings:{},sets:''},
    {name:'Heat_Climate',parent:'Heat',type:'CUL_HM',rooms:['Schlafzimmer','CUL_HM'],
      readings:{'measured-temp':'21','desired-temp':'20'},sets:'desired-temp:on,off,5.0,20.0,30.0'},
    {name:'Lamp',type:'dummy',rooms:['Wohnzimmer'],readings:{state:'off'},sets:'on off'},
  ];
  const plan = createSchema5MagicPlan(devices);
  const living = plan.pages.find(page => page.room === 'Wohnzimmer');
  const bedroom = plan.pages.find(page => page.room === 'Schlafzimmer');
  assert.ok(!living.widgets.some(widget => widget.device === 'Heat_Climate'));
  assert.ok(bedroom.widgets.some(widget => widget.type === 'thermostat' && widget.device === 'Heat_Climate'));
  assert.deepEqual(living.otherRoomThermostats, [{device:'Heat', channels:['Heat_Climate']}]);
});

test('wizard maps SolaxModbus total PV and battery without guessing unknown grid direction', () => {
  const solar = { name: 'Solar', type: 'SolaxModbus', rooms: ['Garten'],
    readings: { pv_total_power: '1200 W', pv1Power: '600', pv2Power: '600',
      batteryPower: '200', batterySOC: '60', gridMeterPower: '-100' } };
  const plan = createSchema5MagicPlan([solar]);
  const config = buildSchema5SetupConfig(initialConfig(), plan.pages, plan.startRoom);
  const widget = config.pages[0].widgets[0];
  assert.equal(widget.type, 'fhem-solar-energy');
  assert.equal(widget.layoutVariant, 'solarflow');
  assert.equal(widget.readingFormat, 'solarflow');
  assert.deepEqual(widget.sections, []);
  assert.deepEqual(widget.readings, {
    pv: { device: 'Solar', reading: 'pv_total_power' },
    battery: { device: 'Solar', reading: 'batteryPower' },
    soc: { device: 'Solar', reading: 'batterySOC' },
  });

  assert.equal(widget.deriveHome, false);
  assert.equal(widget.grid.h, 4);
  assert.deepEqual(schema5WidgetSuggestions({ ...solar, readings: { pv1Power: '600' } }), []);
  const validation = spawnSync('perl', ['-e', `
    use strict; use warnings; use JSON::PP ();
    sub Log3 {}
    require './FHEM/01_FHEMCMS.pm';
    local $/;
    my $config = JSON::PP->new->utf8->decode(<STDIN>);
    my $error = FHEMCMS_ValidateConfig($config, 5);
    if (defined $error) { print STDERR $error; exit 1; }
  `], { input: JSON.stringify(config), encoding: 'utf8' });
  assert.equal(validation.status, 0, validation.stderr);
  assert.doesNotThrow(() => arrangeSchema5SetupPages(config));
});

test('wizard recognizes explicit PV capability across device types but never reinterprets ordinary meters', () => {
  for (const type of ['dummy', 'Shelly', 'MQTT2_DEVICE', 'Unknown']) {
    const pv = { name: 'Balcony', type, readings: { pvPower: '120', battery_power: '10', battery_soc: '50' } };
    const widget = schema5WidgetSuggestions(pv).find(entry => entry.type === 'fhem-solar-energy');
    assert.deepEqual(widget.readings.pv, { device: 'Balcony', reading: 'pvPower' });
    assert.equal(widget.readings.battery.reading, 'battery_power');
    assert.equal(widget.readings.soc.reading, 'battery_soc');
    assert.equal(schema5WidgetSuggestions({ ...pv, readings: { power: '120' } })
      .some(entry => entry.type === 'fhem-solar-energy'), false);
  }
});

test('wizard ignores invalid humidity rather than interpreting battery-coded sensor values as humidity', () => {
  for (const humidity of ['106', '-1', 'battery low', '']) {
    const readings = schema5ReadingSuggestions({ name: 'Sensor', readings: {
      temperature: '21', humidity, batteryLevel: '2.5',
    } });
    assert.ok(!readings.some(({ reading }) => reading === 'humidity'));
    assert.ok(readings.some(({ reading }) => reading === 'batteryLevel'));
  }
  assert.ok(schema5ReadingSuggestions({ name: 'Sensor', readings: { humidity: '51.2' } })
    .some(({ reading }) => reading === 'humidity'));
});

test('wizard combines one unambiguous temperature and humidity sensor in both modes', () => {
  const devices = [
    {name:'Temp', rooms:['Wohnzimmer'], readings:{temperature:'21'}},
    {name:'Humidity', rooms:['Wohnzimmer'], readings:{humidity:'51'}},
  ];
  const plans = [
    createSchema5RoomPlan('Wohnzimmer', devices, new Set(['Temp', 'Humidity'])),
    createSchema5MagicPlan(devices).pages[0],
  ];
  for (const plan of plans) {
    assert.equal(plan.widgets.length, 1);
    assert.equal(plan.widgets[0].type, 'fhem-table');
    assert.deepEqual(plan.widgets[0].rows.map(({device, reading}) => [device, reading]),
      [['Temp', 'temperature'], ['Humidity', 'humidity']]);
    assert.deepEqual(plan.unsupported, []);
    const config = buildSchema5SetupConfig(initialConfig(), [plan], 'Wohnzimmer');
    const validation = spawnSync('perl', ['-e', `
      use strict; use warnings; use JSON::PP;
      require './FHEM/01_FHEMCMS.pm';
      local $/; my $config = JSON::PP->new->utf8->decode(<STDIN>);
      my $error = FHEMCMS_ValidateConfig($config, 5);
      if (defined $error) { print STDERR $error; exit 1; }
    `], {input:JSON.stringify(config), encoding:'utf8'});
    assert.equal(validation.status, 0, validation.stderr);
  }
  const ambiguous = [...devices, {name:'Temp2', rooms:['Wohnzimmer'], readings:{temperature:'22'}}];
  const guided = createSchema5RoomPlan('Wohnzimmer', ambiguous, new Set(['Temp','Temp2','Humidity']));
  assert.equal(guided.widgets.filter(widget => widget.type === 'fhem-value').length, 3,
    'ambiguous sensors are not combined arbitrarily');
  assert.equal(guided.ambiguousClimate, true, 'ambiguous climate sources are identified for explanation');
  assert.equal(plans[0].ambiguousClimate, false, 'unambiguous climate needs no warning');
  assert.equal(plans[1].ambiguousClimate, false, 'magic also recognizes unambiguous climate sources');
  const magicAmbiguous = createSchema5MagicPlan(ambiguous).pages[0];
  assert.equal(magicAmbiguous.ambiguousClimate, true, 'magic explains ambiguous climate sources');
  assert.ok(!magicAmbiguous.widgets.some(widget => widget.title === 'Raumklima'),
    'magic does not combine ambiguous climate sources');
  const invalid = [{...devices[0]}, {...devices[1], readings:{humidity:'101'}}];
  assert.ok(!createSchema5RoomPlan('Wohnzimmer', invalid, new Set(['Temp','Humidity']))
    .widgets.some(widget => widget.type === 'fhem-table'));
  const logged = new Map([['Temp', {source:'filelog', readings:['temperature']}]]);
  const withHistory = createSchema5RoomPlan('Wohnzimmer', devices, new Set(['Temp','Humidity']), logged);
  assert.ok(withHistory.widgets.some(widget => widget.type === 'fhem-chart'));
  assert.deepEqual(withHistory.widgets.find(widget => widget.title === 'Raumklima').rows
    .map(({device, reading}) => [device, reading]), [['Temp','temperature'], ['Humidity','humidity']],
  'climate is combined without replacing logged history');
  const multiReading = [{...devices[0], readings:{temperature:'21', humidity:'43'}}, devices[1]];
  const existingTable = createSchema5RoomPlan('Wohnzimmer', multiReading, new Set(['Temp','Humidity']), logged);
  assert.equal(existingTable.widgets.filter(widget => widget.title === 'Raumklima').length, 0,
    'a temperature already represented in a table is not duplicated');
  const ambiguousTable = [
    {name:'Combined', readings:{temperature:'21', humidity:'42'}},
    {name:'OtherTemp', readings:{temperature:'22'}},
    {name:'OtherHumidity', readings:{humidity:'51'}},
  ];
  const uncertain = createSchema5RoomPlan('Wohnzimmer', ambiguousTable,
    new Set(ambiguousTable.map(device => device.name)));
  assert.ok(!uncertain.widgets.some(widget => widget.title === 'Raumklima'),
    'other climate readings already represented in a table make pairing ambiguous');
  assert.equal(uncertain.ambiguousClimate, true, 'climate readings in tables count as candidates');
});

test('magic groups equivalent individual thermometers and sizes tables by row count', () => {
  const devices = Array.from({ length: 4 }, (_, index) => ({
    name: `Thermometer${index}`, type: 'LaCrosse', rooms: ['Wohnzimmer'],
    readings: { temperature: '21' }, sets: '',
  }));
  const plan = createSchema5MagicPlan(devices);
  assert.equal(plan.pages[0].widgets.length, 1);
  assert.deepEqual(plan.pages[0].widgets[0].rows.map(({ device, reading }) => [device, reading]),
    devices.map(({ name }) => [name, 'temperature']));
  const config = buildSchema5SetupConfig(initialConfig(), plan.pages, plan.startRoom);
  assert.equal(config.pages[0].widgets[0].grid.h, 3);
  assert.doesNotThrow(() => arrangeSchema5SetupPages(config));
  const many = Array.from({ length: 41 }, (_, index) => ({
    name: `Thermometer${index}`, type: 'LaCrosse', rooms: ['Wohnzimmer'],
    readings: { temperature: '21' }, sets: '',
  }));
  const limited = createSchema5MagicPlan(many);
  assert.ok(limited.pages[0].widgets.filter(({ rows }) => rows).every(({ rows }) => rows.length <= 8));
  assert.equal(limited.pages[0].widgets.flatMap((widget) => widget.rows || [widget]).length, 41);
  assert.doesNotThrow(() => arrangeSchema5SetupPages(
    buildSchema5SetupConfig(initialConfig(), limited.pages, limited.startRoom)));
});

test('magic keeps supported rooms and widgets, prioritizes living room and excludes technical types', () => {
  const devices = Array.from({ length: 10 }, (_, room) =>
    Array.from({ length: 12 }, (_, index) => ({
      name: `D${room}_${String(index).padStart(2, '0')}`,
      type: 'Shelly', rooms: [room === 9 ? 'Wohnzimmer' : `Raum ${room}`],
      readings: { temperature: '21', humidity: '40' },
    }))).flat();
  devices.push(
    { name: 'Notify', type: 'notify', rooms: ['Wohnzimmer'], readings: { state: 'on' }, sets: 'on:noArg off:noArg' },
    { name: 'At', type: 'at', rooms: ['Wohnzimmer'], readings: { state: 'on' }, sets: 'on:noArg off:noArg' },
    { name: 'Unknown', type: 'Unknown', rooms: ['Wohnzimmer'], readings: { state: 'on' }, sets: 'on:noArg off:noArg' },
  );
  const { pages, startRoom } = createSchema5MagicPlan(devices);
  assert.equal(startRoom, 'Wohnzimmer');
  assert.equal(pages.length, 10);
  assert.equal(pages[0].widgets.length, 13);
  assert.ok(pages.slice(1).every((page) => page.widgets.length === 12));
  assert.ok(pages[0].widgets.some(({ device, type }) => device === 'Unknown' && type === 'fhem-switch'));
  assert.ok(pages.slice(1).flatMap((page) => page.widgets).every(({ type }) => type === 'fhem-table'));
  const config = buildSchema5SetupConfig(initialConfig(), pages, startRoom);
  assert.equal(config.pages.length, 10);
  assert.doesNotThrow(() => arrangeSchema5SetupPages(config));
  const manySwitches = Array.from({length:13}, (_, index) => ({
    name:`Switch${index}`, type:'Shelly', rooms:['Wohnzimmer'],
    readings:{state:'off'}, sets:'on:noArg off:noArg',
  }));
  const largePlan = createSchema5MagicPlan(manySwitches);
  const target = wizardTargetLayout('phone', false);
  const freeform = buildWizardFreeformConfig(initialConfig(), largePlan.pages, largePlan.startRoom,
    target.canvas, target.layout);
  assert.equal(freeform.config.pages[0].widgets.length, 13,
    'more than twelve controls remain individually accessible in additional rows');
  assert.equal(new Set(freeform.config.pages[0].widgets.map(({device}) => device)).size, 13);
  assert.ok(freeform.config.pages[0].canvas.height > target.canvas.height);
  assert.throws(() => createSchema5MagicPlan(devices.slice(-3, -1)), /Keine geeigneten/);
  const overPages = Array.from({length:51}, (_, index) => ({
    name:`Lamp${index}`, type:'Shelly', rooms:[`Zimmer ${index}`],
    readings:{state:'off'}, sets:'on:noArg off:noArg',
  }));
  assert.throws(() => createSchema5MagicPlan(overPages), /50 Seiten/);
  const overWidgets = Array.from({length:201}, (_, index) => ({
    name:`Lamp${index}`, type:'Shelly', rooms:['Wohnzimmer'],
    readings:{state:'off'}, sets:'on:noArg off:noArg',
  }));
  assert.throws(() => createSchema5MagicPlan(overWidgets), /200 Widgets/);
});

test('magic discovers capabilities across device types without treating unknown states as switches', () => {
  const devices = [
    { name: 'Relay', type: 'dummy', rooms: ['Wohnzimmer'], readings: { state: 'off' }, sets: 'on:noArg off:noArg' },
    { name: 'Other', type: 'NewDeviceType', rooms: ['Wohnzimmer'], readings: { temperature: '21' } },
    { name: 'UnknownState', type: 'Shelly', rooms: ['Wohnzimmer'], readings: { state: 'unavailable' }, sets: 'on:noArg off:noArg' },
    { name: 'Automation', type: 'DOIF', rooms: ['Wohnzimmer'], readings: { state: 'on' }, sets: 'on:noArg off:noArg' },
    { name: 'Hidden', type: 'dummy', rooms: ['hidden'], readings: { state: 'on' }, sets: 'on:noArg off:noArg' },
  ];
  const widgets = createSchema5MagicPlan(devices).pages[0].widgets;
  assert.ok(widgets.some(({ device, type }) => device === 'Relay' && type === 'fhem-switch'));
  assert.ok(widgets.some(({ device, type }) => device === 'Other' && type === 'fhem-value'));
  assert.ok(!widgets.some(({ device, type }) => device === 'UnknownState' && type === 'fhem-switch'));
  assert.ok(!widgets.some(({ device }) => device === 'Automation' || device === 'Hidden'));
  assert.deepEqual(schema5WidgetSuggestions(devices[2]).map(({ type }) => type), ['fhem-value']);
  const withUnsupported = createSchema5MagicPlan([...devices,
    {name:'Opaque',type:'Shelly',rooms:['Wohnzimmer'],readings:{},sets:''},
    {name:'OtherOpaque',type:'Shelly',rooms:['Garage'],readings:{},sets:''},
    {name:'NoRoom',type:'Shelly',rooms:[],readings:{state:'off'},sets:'on:noArg off:noArg'},
    {name:'NoRoomHelper',type:'notify',rooms:[],readings:{},sets:''}]);
  assert.deepEqual(withUnsupported.pages[0].unsupported, ['Opaque'],
    'unsupported devices remain visible in the magic plan');
  assert.deepEqual(withUnsupported.omittedRooms.map(({room, unsupported}) => ({room, unsupported})),
    [{room:'Garage',unsupported:['OtherOpaque']}], 'omitted rooms remain available for explanation');
  assert.deepEqual(withUnsupported.unassigned, ['NoRoom'], 'magic reports unassigned non-system devices');
  assert.throws(() => createSchema5MagicPlan([
    {name:'NoRoom',type:'Shelly',rooms:[],readings:{state:'off'},sets:'on:noArg off:noArg'},
  ]), /Geräte ohne gültigen Raum: NoRoom.*geführte Auswahl/,
  'magic explains how to continue when only unassigned devices exist');
  assert.throws(() => createSchema5MagicPlan([
    {name:'Opaque',type:'Shelly',rooms:['Garage'],readings:{},sets:''},
    {name:'Other',type:'Shelly',rooms:['Küche'],readings:{},sets:''},
  ]), /Nicht automatisch übernommene Geräte: Garage: Opaque; Küche: Other.*geführte Auswahl/,
  'magic identifies unsupported devices even when it cannot create any pages');
});

test('magic does not resolve a parent device to a system-type child', () => {
  const plan = createSchema5MagicPlan([
    { name: 'Lamp', type: 'dummy', rooms: ['Wohnzimmer'], readings: { state: 'off' }, sets: 'on:noArg off:noArg' },
    { name: 'Automation', type: 'DOIF', parent: 'Lamp', rooms: ['hidden'],
      readings: { temperature: '21', 'desired-temp': '20' }, sets: 'desired-temp:slider,5,0.5,30' },
  ]);
  assert.deepEqual(plan.pages[0].widgets.map(({ device, type }) => [device, type]), [['Lamp', 'fhem-switch']]);
});

test('wizard proposes only confirmed contacts as read-only smart cards in both modes', () => {
  const contact = {name:'Window',type:'Sensor',rooms:['Küche'],readings:{contact:'open'},sets:''};
  const typed = {name:'Door',type:'DoorSensor',rooms:['Küche'],readings:{state:'closed'},sets:''};
  const ambiguous = {name:'Unknown',type:'Sensor',rooms:['Küche'],readings:{state:'open'},sets:''};
  const invalid = {name:'Bad',type:'Sensor',rooms:['Küche'],readings:{contact:'maybe'},sets:''};
  const invalidNames = [
    {name:'Long',type:'Sensor',readings:{[`contact${'x'.repeat(122)}`]:'open'}},
    {name:'Dot',type:'DoorSensor',readings:{'.':'closed'}},
  ];
  const ambiguousContacts = {name:'Multiple',type:'Sensor',
    readings:{door:'open',window:'closed'},sets:''};
  assert.equal(schema5WidgetSuggestions(ambiguous).some(item => item.type === 'smart-card'), false);
  assert.equal(schema5WidgetSuggestions(invalid).some(item => item.type === 'smart-card'), false);
  for (const device of invalidNames) {
    assert.equal(schema5WidgetSuggestions(device).some(item => item.type === 'smart-card'), false);
  }
  assert.equal(schema5WidgetSuggestions(ambiguousContacts).some(item => item.type === 'smart-card'), false,
    'multiple contact readings are not resolved arbitrarily');
  ambiguousContacts.readings.window = 'unknown';
  assert.equal(schema5WidgetSuggestions(ambiguousContacts).some(item => item.type === 'smart-card'), false,
    'an unknown second contact remains ambiguous');
  assert.throws(() => createSchema5MagicPlan([{...ambiguousContacts, rooms:['Küche']}]),
    /Mehrdeutige Kontakt-Readings: Küche: Multiple \(door, window\)/);
  assert.deepEqual(schema5WidgetSuggestions(contact).map(({type}) => type), ['smart-card']);
  assert.deepEqual(schema5WidgetSuggestions(typed).map(({type}) => type), ['smart-card']);
  const devices = [contact, typed];
  const plans = [
    createSchema5MagicPlan(devices).pages[0],
    createSchema5RoomPlan('Küche', devices, new Set(devices.map(({name}) => name))),
  ];
  for (const plan of plans) {
    const config = buildSchema5SetupConfig(initialConfig(), [plan], 'Küche');
    assert.deepEqual(config.pages[0].widgets.map(({type,variant,device,reading}) =>
      ({type,variant,device,reading})).sort((a,b) => a.device.localeCompare(b.device)), [
      {type:'smart-card',variant:'contact',device:'Door',reading:'state'},
      {type:'smart-card',variant:'contact',device:'Window',reading:'contact'},
    ]);
    const {canvas,layout} = wizardTargetLayout('phone', false);
    const freeform = buildWizardFreeformConfig(initialConfig(), [plan], 'Küche', canvas, layout).config;
    for (const [candidate, schema] of [[config,5], [freeform,6]]) {
      const validation = spawnSync('perl', ['-e', `
        use strict; use warnings; use JSON::PP;
        require './FHEM/01_FHEMCMS.pm';
        local $/;
        my $config = JSON::PP->new->utf8->decode(<STDIN>);
        my $error = FHEMCMS_ValidateConfig($config, ${schema});
        if (defined $error) { print STDERR $error; exit 1; }
      `], {input:JSON.stringify(candidate),encoding:'utf8'});
      assert.equal(validation.status, 0, validation.stderr);
    }
  }
});

test('wizard proposes DWD weather only with a valid dated forecast in both modes', () => {
  const device = {name:'Weather',type:'DWD_OpenData',rooms:['Küche'],
    readings:{fc0_date:'2026-12-02',fc0_0_time:'10:00',fc0_0_TTT:'6.4'}};
  for (const invalid of [
    {...device,type:'dummy'},
    {...device,readings:{fc0_date:'2026-12-02',fc0_0_time:'10:00'}},
    {...device,readings:{...device.readings,fc0_date:'2026-02-30'}},
    {...device,readings:{...device.readings,fc0_0_time:'24:00'}},
    {...device,readings:{...device.readings,fc0_0_TTT:'NaN'}},
    {...device,readings:{...device.readings,fc0_0_TTT:'6;on'}},
  ]) {
    assert.ok(!schema5WidgetSuggestions(invalid).some(widget => widget.type === 'weather'));
  }
  const plans = [createSchema5MagicPlan([device]).pages[0],
    createSchema5RoomPlan('Küche', [device], new Set([device.name]))];
  for (const plan of plans) {
    const grid = buildSchema5SetupConfig(initialConfig(), [plan], 'Küche');
    const {canvas,layout} = wizardTargetLayout('phone', false);
    const freeform = buildWizardFreeformConfig(initialConfig(), [plan], 'Küche', canvas, layout).config;
    for (const [candidate, schema] of [[grid,5], [freeform,6]]) {
      const widget = candidate.pages[0].widgets.find(entry => entry.type === 'weather');
      assert.deepEqual(widget.config, {dataSource:'fhem_dwd',device:'Weather',customTitle:'Weather'});
      assert.equal(Object.hasOwn(widget, 'title'), false);
      const validation = spawnSync('perl', ['-e', `
        use strict; use warnings; use JSON::PP;
        require './FHEM/01_FHEMCMS.pm';
        local $/;
        my $config = JSON::PP->new->utf8->decode(<STDIN>);
        my $error = FHEMCMS_ValidateConfig($config, ${schema});
        if (defined $error) { print STDERR $error; exit 1; }
      `], {input:JSON.stringify(candidate),encoding:'utf8'});
      assert.equal(validation.status, 0, validation.stderr);
      assertDraftRoundTrip(candidate);
    }
  }
});

test('guided defaults do not require contact mapping while Magic still reports ambiguity', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const devices = [
      {name:'Window',type:'Sensor',rooms:['Küche'],readings:{door:'open',window:'closed'},sets:''},
      {name:'Lamp',type:'Shelly',rooms:['Küche'],readings:{state:'off'},sets:'on:noArg off:noArg'},
    ];
    let writes = 0, uploads = 0;
    for (const mode of ['grid-magic', 'guided', 'freeform-magic']) {
      const root = new Element();
      new Schema5SetupWizard({root,freeformSupported:true,
        controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'}),
          saveDraft:async () => {writes++;}},
        client:{jsonlist:async () => devices,uploadMagicBackground:async () => {uploads++;}},
        createSettingsPreview:({onStatus}) => ({element:new Element(),
          update:() => onStatus?.('updated'),close:() => {}}),onClose:() => {}});
      const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
      if (mode === 'freeform-magic') {
        const layout = root.children[3].children[3].children[0];
        layout.value = 'freeform'; layout.fire('change');
      }
      if (mode === 'guided') {
        await action('Räume und Geräte auswählen');
        action('Weiter');
        await action('Zusammenfassung');
        const section = root.children[3].children.find(node => node.className === 'cms-setup-wizard-page');
        assert.equal(section.children.some(node => /Mehrere Kontakt-Readings/.test(node.textContent)), false,
          'generic guided suggestions are not contact cards and need no contact question');
      } else {
        await action('Magic - auf gut Glück');
        if (mode === 'grid-magic') {
          assert.match(root.children[2].textContent, /Mehrdeutige.*Kontakt-Readings/);
        } else {
          assert.ok(root.children[3].children.some(node => /Window.*door, window/.test(node.textContent)));
        }
      }
      assert.equal(writes, 0);
      assert.equal(uploads, 0);
    }
  } finally { globalThis.document = previous; }
});

test('guided contact choices are explicit, read-only and validated against current device readings', () => {
  const device = {name:'Window',type:'Sensor',rooms:['Küche'],
    readings:{door:'open',window:'closed'},sets:'on:noArg off:noArg'};
  const plan = choice => createSchema5RoomPlan('Küche', [device], new Set(['Window']),
    new Map(), undefined, new Map(choice ? [['Window', choice]] : []));
  assert.equal(plan('').ambiguousContacts.length, 1);
  for (const reading of ['door', 'window']) {
    const result = plan(reading);
    assert.deepEqual(result.ambiguousContacts, []);
    assert.deepEqual(result.widgets.filter(widget => widget.type === 'smart-card').map(
      ({device, reading, variant}) => ({device, reading, variant})),
    [{device:'Window', reading, variant:'contact'}]);
    const config = buildSchema5SetupConfig(initialConfig(), [result], 'Küche');
    const card = config.pages[0].widgets.find(widget => widget.type === 'smart-card');
    assert.equal(card.reading, reading);
    assert.equal(card.variant, 'contact');
    assert.equal(Object.hasOwn(card, 'command'), false);
    const {canvas,layout} = wizardTargetLayout('phone', false);
    const freeform = buildWizardFreeformConfig(initialConfig(), [result], 'Küche', canvas, layout).config;
    for (const [candidate, schema] of [[config,5], [freeform,6]]) {
      const validation = spawnSync('perl', ['-e', `
        use strict; use warnings; use JSON::PP;
        require './FHEM/01_FHEMCMS.pm';
        local $/; my $config = JSON::PP->new->utf8->decode(<STDIN>);
        my $error = FHEMCMS_ValidateConfig($config, ${schema});
        if (defined $error) { print STDERR $error; exit 1; }
      `], {input:JSON.stringify(candidate),encoding:'utf8'});
      assert.equal(validation.status, 0, validation.stderr);
    }
  }
  assert.throws(() => plan('state'), /Kontaktauswahl.*nicht mehr gültig/);
  device.readings.window = 'unknown';
  assert.throws(() => plan('window'), /keinen erkannten Kontaktzustand/);
  device.readings.window = 'closed';
  const registry = createWizardWidgetRegistry([...wizardWidgetAdapters, {
    version:WIZARD_ADAPTER_VERSION, type:'future-widget', priority:10, gridHeight:() => 2,
    bento:() => ({columns:2,minWidth:100,minHeight:80,height:120,stretchable:true}),
    fields:() => ({}), suggest:source => {
      assert.equal(source.readings.door, 'open');
      assert.equal(source.readings.window, 'closed');
      return [];
    },
  }]);
  const compatible = createSchema5RoomPlan('Küche', [device], new Set(['Window']),
    new Map(), registry, new Map([['Window', 'window']]));
  assert.ok(compatible.widgets.some(widget => widget.type === 'smart-card' && widget.reading === 'window'));
});

test('guided contact selection survives navigation and rejects changes during log discovery', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const root = new Element();
    let resolveLog, writes = 0, saved;
    new Schema5SetupWizard({root,
      controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'}),
        saveDraft:async (config) => {writes++; saved = config;}},
      client:{jsonlist:async () => [{name:'Window',rooms:['A'],
        readings:{temperature:'21',door:'open',window:'closed'}}],
      logReadings:() => new Promise(resolve => {resolveLog = resolve;})},onClose:() => {}});
    const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
    const select = () => wizardDeviceControls(root)[0].children[1].children[0];
    await action('Räume und Geräte auswählen');
    action('Weiter');
    select().value = JSON.stringify(['smart-card','door','']); select().fire('change');
    action('Zurück zu den Räumen');
    action('Weiter');
    assert.equal(select().value, JSON.stringify(['smart-card','door','']));
    const pending = action('Zusammenfassung');
    select().value = JSON.stringify(['smart-card','window','']); select().fire('change');
    resolveLog({source:'filelog',readings:['temperature']});
    await pending;
    assert.match(root.children[2].textContent, /Widgetauswahl angepasst/);
    assert.equal(writes, 0);
    const retry = action('Zusammenfassung');
    resolveLog({source:'filelog',readings:['temperature']});
    await retry;
    const page = root.children[3].children.find(node => node.className === 'cms-setup-wizard-page');
    assert.equal(page.children.some(node => /Mehrere Kontakt-Readings/.test(node.textContent)), false);
    const suggestions = page.children.find(node => node.className === 'cms-setup-wizard-list');
    assert.ok(suggestions.children.some(node => node.children[1]?.textContent?.includes('Tür-/Fensterkontakt')));
    assert.equal(writes, 0);
    await action('Als Entwurf übernehmen');
    assert.equal(writes, 1);
    const card = saved.pages[0].widgets.find(widget => widget.type === 'smart-card');
    assert.equal(card.reading, 'window');
    assert.equal(card.variant, 'contact');
  } finally { globalThis.document = previous; }
});

test('wizard proposes only confirmed color lights in both modes without duplicate controls', () => {
  const lamp = {name:'ColorLight',type:'MQTT2_DEVICE',alias:'Wohnlicht',rooms:['Küche'],
    readings:{state:'on',pct:'45',rgb:'ffffff',temperature:'21'},
    sets:'on:noArg off:noArg pct:slider,0,1,100 rgb:colorpicker,RGB'};
  const suggestions = schema5WidgetSuggestions(lamp);
  const light = suggestions.find(widget => widget.type === 'fhem-light');
  assert.deepEqual(light.controls, {brightness:{reading:'pct',command:'pct'},rgb:{reading:'rgb',command:'rgb'}});
  assert.ok(!suggestions.some(widget => ['fhem-switch','fhem-slider'].includes(widget.type)));
  assert.ok(suggestions.some(widget => widget.type === 'fhem-value' && widget.reading === 'temperature'));
  const controls = suggestions => suggestions.filter(widget => widget.type === 'fhem-light');
  assert.deepEqual(controls(schema5WidgetSuggestions({...lamp,sets:'on off pct:slider,0,1,100'})), [],
    'brightness alone does not establish a light');
  assert.deepEqual(controls(schema5WidgetSuggestions({...lamp,readings:{...lamp.readings,state:'unknown'}})), []);
  assert.deepEqual(controls(schema5WidgetSuggestions({...lamp,sets:'on:noArg rgb:colorpicker,RGB'})), []);
  assert.deepEqual(controls(schema5WidgetSuggestions({...lamp,readings:{state:'on'},
    sets:'on:noArg off:noArg rgb:colorpicker,RGB'})), []);
  const white = {...lamp,readings:{state:'off',color_temp:'300'},
    sets:'on:noArg off:noArg color_temp:colorpicker,CT,160,10,500'};
  assert.deepEqual(controls(schema5WidgetSuggestions(white))[0].controls,
    {colorTemp:{reading:'color_temp',command:'color_temp'}});
  const plans = [createSchema5MagicPlan([lamp]).pages[0],
    createSchema5RoomPlan('Küche', [lamp], new Set([lamp.name]))];
  for (const plan of plans) {
    const grid = buildSchema5SetupConfig(initialConfig(), [plan], 'Küche');
    const {canvas,layout} = wizardTargetLayout('phone', false);
    const freeform = buildWizardFreeformConfig(initialConfig(), [plan], 'Küche', canvas, layout).config;
    for (const [config,schema] of [[grid,5],[freeform,6]]) {
      const widget = config.pages[0].widgets.find(entry => entry.type === 'fhem-light');
      assert.equal(widget.device, lamp.name);
      assert.deepEqual(widget.controls, light.controls);
      const validation = spawnSync('perl', ['-e', `
        use strict; use warnings; use JSON::PP;
        require './FHEM/01_FHEMCMS.pm';
        local $/;
        my $config = JSON::PP->new->utf8->decode(<STDIN>);
        my $error = FHEMCMS_ValidateConfig($config, ${schema});
        if (defined $error) { print STDERR $error; exit 1; }
      `], {input:JSON.stringify(config),encoding:'utf8'});
      assert.equal(validation.status, 0, validation.stderr);
      assertDraftRoundTrip(config);
    }
  }
});

test('wizard registry admits an additional adapter in both planning paths without changing core logic', () => {
  const registry = createWizardWidgetRegistry([...wizardWidgetAdapters, {
    version:WIZARD_ADAPTER_VERSION, type: 'test-widget', priority: 10, gridHeight: () => 3,
    bento: () => ({columns: 2, minWidth: 100, minHeight: 80, height: 120, stretchable: true}),
    suggest: device => device?.readings?.custom === 'ok'
      ? [{ type: 'test-widget', device: device.name, title: 'Test', label: 'Test' }] : [],
    fields: suggestion => ({ device: suggestion.device, reading: 'custom' }),
  }]);
  const device = { name: 'Device', type: 'FutureDevice', rooms: ['Wohnzimmer'], readings: { custom: 'ok' } };
  const magic = createSchema5MagicPlan([device], new Map(), registry);
  const guided = createSchema5RoomPlan('Wohnzimmer', [device], new Set(['Device']), new Map(), registry);
  for (const plan of [magic.pages[0], guided]) {
    assert.equal(plan.widgets[0].type, 'test-widget');
    const config = buildSchema5SetupConfig(initialConfig(), [plan], 'Wohnzimmer', registry);
    assert.equal(config.pages[0].widgets[0].type, 'test-widget');
    assert.equal(config.pages[0].widgets[0].reading, 'custom');
    assert.equal(config.pages[0].widgets[0].grid.h, 3);
    const freeform = buildWizardFreeformConfig(initialConfig(), [plan], 'Wohnzimmer',
      {width:390,height:844}, {columns:2,margin:16,gap:12,top:60}, registry);
    assert.equal(freeform.config.pages[0].widgets[0].type, 'test-widget');
    assert.ok(freeform.config.pages[0].widgets[0].rect.w >= 100,
      'future widget adapter supplies geometry to both wizard paths');
  }
  assert.throws(() => createWizardWidgetRegistry([...wizardWidgetAdapters, wizardWidgetAdapters[0]]), /doppelter/);
  for (const version of [undefined, 0, 2, '1']) {
    assert.throws(() => createWizardWidgetRegistry([{...wizardWidgetAdapters[0],version}]), /Widgetadapter/,
      'missing, incompatible or incorrectly typed adapter versions are rejected');
  }
  assert.throws(() => createWizardWidgetRegistry([{...wizardWidgetAdapters[0],titleField:'false'}]), /Widgetadapter/);
  assert.throws(() => createWizardWidgetRegistry([
    {version:WIZARD_ADAPTER_VERSION,type:'missing-metadata',priority:2,gridHeight:() => 2,fields:() => ({})},
  ]), /Widgetadapter/, 'future widget adapters must declare bento metadata');
  assert.throws(() => createSchema5MagicPlan([device], new Map(), createWizardWidgetRegistry([
    ...wizardWidgetAdapters,
    { version:WIZARD_ADAPTER_VERSION, type: 'invalid-widget', priority: 1, gridHeight: () => 2, fields: () => ({}),
      bento: () => ({columns: 2, minWidth: 100, minHeight: 80, height: 120, stretchable: true}),
      suggest: () => [{ type: 'different', device: 'Device' }] },
  ])), /Ungültige Wizard-Vorschläge/);
  for (const invalid of [
    {type:'unsafe-widget',device:'Other',title:'Test'},
    {type:'unsafe-widget',device:'Device',title:'\nInjected'},
    {type:'unsafe-widget',device:'Device',title:'x'.repeat(65)},
    {type:'unsafe-widget',device:'Device',title:'Test',label:'bad\u0000label'},
  ]) {
    const unsafe = createWizardWidgetRegistry([...wizardWidgetAdapters, {
      version:WIZARD_ADAPTER_VERSION,type:'unsafe-widget',priority:10,gridHeight:() => 2,fields:() => ({}),
      bento:() => ({columns:2,minWidth:100,minHeight:80,height:120,stretchable:true}),
      suggest:() => [invalid],
    }]);
    assert.throws(() => schema5WidgetSuggestions(device, undefined, unsafe), /Ungültige Wizard-Vorschläge/);
  }
});

test('a new adapter reaches wizard preview and save in both modes and layouts', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const registry = createWizardWidgetRegistry([...wizardWidgetAdapters, {
      version:WIZARD_ADAPTER_VERSION, type:'future-widget', priority:1, gridHeight:() => 2,
      bento:() => ({columns:3,minWidth:140,minHeight:100,height:140,stretchable:true}),
      suggest:device => device?.readings?.custom === 'ok'
        ? [{type:'future-widget',device:device.name,title:'Future',label:'Future'}] : [],
      fields:suggestion => ({device:suggestion.device,reading:'custom'}),
    }]);
    const source = initialConfig();
    const devices = [{name:'FutureDevice',rooms:['Küche'],readings:{custom:'ok'}}];
    for (const freeform of [false,true]) {
      for (const magic of [false,true]) {
        let saved, previewConfig;
        const root = new Element();
        new Schema5SetupWizard({root,registry,freeformSupported:true,
          controller:{snapshot:() => ({live:source,draft:null,token:'token'}),
            saveDraft:async config => {saved = structuredClone(config); return {draft:config};}},
          client:{jsonlist:async () => devices,
            uploadMagicBackground:async () => ({path:`media/${'a'.repeat(32)}.jpg`,cleanupToken:'c'.repeat(32)}),
            cleanupMagicBackground:async () => {},
            releaseMagicBackground:async () => {}},
          createSettingsPreview:() => ({element:new Element(),
            update:config => {previewConfig = structuredClone(config);},
            close:() => {}}),
          onClose:() => {}});
        const action = label => {
          const item = root.children[4].children.find(node => node.textContent === label);
          assert.ok(item, `missing ${label}`);
          return item.fire('click');
        };
        if (freeform) {
          const layout = root.children[3].children[3].children[0];
          layout.value = 'freeform';
          layout.fire('change');
        }
        if (magic) {
          await action('Magic - auf gut Glück');
          if (freeform) await action('Als Entwurf übernehmen');
        } else {
          await action('Räume und Geräte auswählen');
          action('Weiter');
          await action(freeform ? 'Vorschläge prüfen' : 'Zusammenfassung');
          if (freeform) {
            assert.ok(previewConfig.pages.some(page => page.widgets.some(widget =>
              widget.type === 'future-widget')), 'preview receives the new widget config');
            action('Layoutdichte wählen');
            action('Zur Zusammenfassung');
          }
          await action('Als Entwurf übernehmen');
        }
        assert.ok(saved, `${magic ? 'Magic' : 'Guided'} saves`);
        assert.ok(saved.pages.some(page => page.widgets.some(widget =>
          widget.type === 'future-widget' && widget.device === 'FutureDevice'
            && widget.reading === 'custom')));
        if (freeform) assert.deepEqual(saved, magic ? withMagicBackground(previewConfig) : previewConfig);
      }
    }
  } finally { globalThis.document = previous; }
});

test('wizard rejects unsafe or non-serializable adapter fields before creating either layout', () => {
  const device = {name:'Device',rooms:['Küche'],readings:{custom:'ok'}};
  const circular = {};
  circular.self = circular;
  const badFields = [null, [], {device:'Other'}, {nested:{device:'Other'}},
    {device:'Device',grid:{col:1}}, {device:'Device',type:'fhem-switch'},
    {device:'Device',value:undefined}, {device:'Device',value:NaN}, circular,
    JSON.parse('{"__proto__":{"polluted":true}}')];
  for (const fields of badFields) {
    const registry = createWizardWidgetRegistry([...wizardWidgetAdapters, {
      version:WIZARD_ADAPTER_VERSION,type:'unsafe-widget',priority:10,gridHeight:() => 2,fields:() => fields,
      bento:() => ({columns:2,minWidth:100,minHeight:80,height:120,stretchable:true}),
      suggest:() => [{type:'unsafe-widget',device:'Device',title:'Test'}],
    }]);
    const plans = [createSchema5MagicPlan([device], new Map(), registry).pages[0],
      createSchema5RoomPlan('Küche', [device], new Set(['Device']), new Map(), registry)];
    for (const plan of plans) {
      assert.throws(() => buildSchema5SetupConfig(initialConfig(), [plan], 'Küche', registry),
        /Ungültige Wizard-Konfigurationsfelder/);
      assert.throws(() => buildWizardFreeformConfig(initialConfig(), [plan], 'Küche',
        {width:390,height:844}, {columns:2,margin:16,gap:12,top:60}, registry),
      /Ungültige Wizard-Konfigurationsfelder/);
    }
  }
});

test('a registered real widget adapter works in both wizard modes and validated schemas', () => {
  const registry = createWizardWidgetRegistry([...wizardWidgetAdapters, wizardSelectAdapter]);
  const device = {name:'ModeDevice',rooms:['Küche'],readings:{mode:'eco'},sets:'mode:auto,eco,boost'};
  for (const invalid of [{...device,sets:'mode:slider,0,1,100'},
    {...device,sets:'mode:auto,eco;bad'}, {...device,readings:{mode:'unknown'}},
    {...device,readings:{}}]) {
    assert.ok(!schema5WidgetSuggestions(invalid, undefined, registry).some(widget => widget.type === 'fhem-select'));
  }
  const plans = [createSchema5MagicPlan([device], new Map(), registry).pages[0],
    createSchema5RoomPlan('Küche', [device], new Set([device.name]), new Map(), registry)];
  for (const plan of plans) {
    const grid = buildSchema5SetupConfig(initialConfig(), [plan], 'Küche', registry);
    const {canvas,layout} = wizardTargetLayout('phone', false);
    const freeform = buildWizardFreeformConfig(initialConfig(), [plan], 'Küche', canvas, layout, registry).config;
    for (const [config,schema] of [[grid,5],[freeform,6]]) {
      const widget = config.pages[0].widgets.find(entry => entry.type === 'fhem-select');
      assert.deepEqual({device:widget.device,reading:widget.reading,command:widget.command,mode:widget.mode},
        {device:'ModeDevice',reading:'mode',command:'mode',mode:'dropdown'});
      const validation = spawnSync('perl', ['-e', `
        use strict; use warnings; use JSON::PP;
        require './FHEM/01_FHEMCMS.pm';
        local $/;
        my $config = JSON::PP->new->utf8->decode(<STDIN>);
        my $error = FHEMCMS_ValidateConfig($config, ${schema});
        if (defined $error) { print STDERR $error; exit 1; }
      `], {input:JSON.stringify(config),encoding:'utf8'});
      assert.equal(validation.status, 0, validation.stderr);
    }
  }
});

test('magic avoids conflicts between Start and case-insensitive room titles', () => {
  const devices = ['Wohnzimmer', 'Start', 'start', 'START (2)'].map((room, index) => ({
    name: `D${index}`, type: 'Shelly', rooms: [room], readings: { temperature: '20' },
  }));
  const { pages, startRoom } = createSchema5MagicPlan(devices);
  assert.doesNotThrow(() => buildSchema5SetupConfig(initialConfig(), pages, startRoom));
});

test('setup wizard makes the selected room the existing empty start page and generates widget schemas', () => {
  const config = initialConfig();
  const living = createSchema5RoomPlan('Wohnzimmer', [
    { name: 'Heat', readings: { temperature: '21', desiredTemperature: '22' }, sets: 'desiredTemperature:slider,5,0.5,30' },
    { name: 'Light', readings: { state: 'off' }, sets: 'on:noArg off:noArg' },
  ], new Set(['Heat', 'Light']));
  const kitchen = createSchema5RoomPlan('Küche', [], new Set());
  const result = buildSchema5SetupConfig(config, [kitchen, living], 'Wohnzimmer');
  assert.deepEqual(config, initialConfig(), 'source remains unchanged');
  assert.equal(result.navigation.orientation, 'vertical');
  assert.equal(result.pages.length, 2);
  assert.equal(result.pages[0].id, 'start');
  assert.equal(result.pages[0].title, 'Start');
  assert.deepEqual(result.pages[0].widgets.map(({ type }) => type), ['thermostat', 'fhem-switch']);
  assert.deepEqual(result.pages[0].widgets[0].readings, { actual: 'temperature', target: 'desiredTemperature' });
  assert.deepEqual({ ...result.pages[0].widgets[1], id: 'id', grid: null }, {
    id: 'id', type: 'fhem-switch', device: 'Light', title: 'Light', reading: 'state',
    on: 'on', off: 'off', grid: null,
  });
  assert.doesNotThrow(() => schema5GridItems(result, 'start'));
  const validation = spawnSync('perl', ['-e', `
    use strict;
    use warnings;
    use JSON::PP ();
    sub Log3 {}
    require './FHEM/01_FHEMCMS.pm';
    local $/;
    my $config = JSON::PP->new->utf8->decode(<STDIN>);
    my $error = FHEMCMS_ValidateConfig($config, 5);
    if (defined $error) { print STDERR $error; exit 1; }
  `], { input: JSON.stringify(result), encoding: 'utf8' });
  assert.equal(validation.status, 0, validation.stderr);
});

test('manual setup keeps an existing populated start page and makes the chosen new room the home', () => {
  const config = initialConfig();
  config.pages[0].widgets.push({ id: 'old', type: 'fhem-value', device: 'Old', reading: 'state',
    grid: { col: 1, row: 2, w: 4, h: 2 } });
  const old = structuredClone(config.pages[0]);
  const result = buildSchema5SetupConfig(config, [
    createSchema5RoomPlan('Küche', [], new Set()),
  ], 'Küche');
  assert.equal(result.pages[0].title, 'Küche');
  assert.deepEqual(result.pages[1], old);
  assert.deepEqual(result.navigation.items, [
    { page: 'start', label: 'Start (bisher)' },
    { page: result.pages[0].id, label: 'Start' },
  ]);
  assert.deepEqual(config.pages[0], old);
  assert.throws(() => buildSchema5SetupConfig(config, [
    { room: 'Küche', title: 'Küche', included: false, widgets: [] },
    { room: 'Bad', title: 'Bad', included: true, widgets: [] },
  ], 'Küche'), /ausgewählten Raum/);
});

test('wizard protects existing freeform canvas when appending pages or selecting a new start', () => {
  const config = initialConfig();
  config.schemaVersion = 6;
  config.settings.sharedFreeformSize = true;
  config.pages[0].layoutMode = 'freeform';
  config.pages[0].canvas = {width:1024, height:768, scaling:'fit', snapGrid:5, mobileBehavior:'stack'};
  config.pages[0].widgets = [];
  const original = structuredClone(config);
  const plan = createSchema5RoomPlan('Küche', [], new Set());
  assert.throws(() => buildSchema5SetupConfig(config, [plan], 'Küche'), /Startseite.*Freeform/);
  assert.deepEqual(config, original);
  const appended = buildSchema5SetupConfig(config, [plan], '');
  assert.deepEqual(appended.pages[0], original.pages[0]);
  assert.deepEqual(appended.settings, original.settings);
  assert.equal(appended.pages[1].title, 'Küche');

  config.pages[0].widgets.push({id:'old',type:'fhem-value',device:'Old',reading:'state',
    rect:{x:20,y:80,w:200,h:100}});
  const occupied = structuredClone(config);
  assert.throws(() => buildSchema5SetupConfig(config, [plan], 'Küche'), /Startseite.*Freeform/);
  assert.deepEqual(buildSchema5SetupConfig(config, [plan], '').pages[0], occupied.pages[0]);
});

test('wizard appends freeform pages without changing the existing canvas, navigation or pages', () => {
  const source = initialConfig();
  source.schemaVersion = 6;
  source.pages[0].layoutMode = 'freeform';
  source.pages[0].canvas = {width:1024, height:768, scaling:'fit', snapGrid:5, mobileBehavior:'stack'};
  source.pages[0].navigationRect = {x:20, y:20, w:980, h:80};
  source.pages[0].widgets = [{id:'old',type:'fhem-value',device:'Old',reading:'state',
    grid:{col:1,row:2,w:4,h:2},rect:{x:20,y:160,w:200,h:100}}];
  const original = structuredClone(source);
  const plan = createSchema5RoomPlan('Küche', [
    {name:'Lamp',type:'Shelly',rooms:['Küche'],readings:{state:'off'},sets:'on:noArg off:noArg'},
  ], new Set(['Lamp']));
  const {config, results} = buildWizardFreeformConfig(source, [plan], '',
    {width:390,height:844}, {columns:6,margin:20,gap:20,top:68});
  assert.deepEqual(source, original);
  assert.deepEqual(config.pages[0], original.pages[0]);
  assert.deepEqual(config.settings, original.settings);
  assert.deepEqual(config.navigation.grid, original.navigation.grid);
  assert.equal(config.navigation.orientation, original.navigation.orientation);
  const page = config.pages[1];
  assert.equal(page.layoutMode, 'freeform');
  assert.deepEqual(page.canvas, original.pages[0].canvas);
  assert.ok(page.widgets[0].rect.y >= 120);
  assert.equal(results[0].page, page.id);
  const validation = spawnSync('perl', ['-e', `
    use strict; use warnings; use JSON::PP;
    require './FHEM/01_FHEMCMS.pm';
    local $/; my $config = JSON::PP->new->utf8->decode(<STDIN>);
    my $error = FHEMCMS_ValidateConfig($config, 6);
    if (defined $error) { print STDERR $error; exit 1; }
  `], {input:JSON.stringify(config),encoding:'utf8'});
  assert.equal(validation.status, 0, validation.stderr);
  const shared = structuredClone(original);
  shared.settings.pageCanvas = {width:800,height:600,scaling:'width',snapGrid:5,mobileBehavior:'scale'};
  shared.settings.pageNavigationRect = {x:20,y:80,w:740,h:120};
  const sharedResult = buildWizardFreeformConfig(shared, [plan], '',
    {width:390,height:844}, {columns:6,margin:20,gap:20,top:68}).config;
  assert.deepEqual(sharedResult.settings, shared.settings);
  assert.deepEqual(sharedResult.pages[0], shared.pages[0]);
  assert.deepEqual(sharedResult.pages[1].canvas, shared.settings.pageCanvas);
  assert.ok(sharedResult.pages[1].widgets[0].rect.y >= 220,
    'new widgets respect the actual shared navigation position');
  const fallback = structuredClone(original);
  delete fallback.pages[0].navigationRect;
  const fallbackResult = buildWizardFreeformConfig(fallback, [plan], '',
    {width:390,height:844}, {columns:6,margin:20,gap:20,top:68}).config;
  assert.ok(fallbackResult.pages[1].widgets[0].rect.y >= 120,
    'new widgets also respect navigation derived from its grid');
  const many = {...plan, widgets:Array.from({length:10}, (_, i) =>
    ({...plan.widgets[0], title:`Lampe ${i}`}))};
  assert.throws(() => buildWizardFreeformConfig(source, [many], '',
    {width:390,height:844}, {columns:2,margin:20,gap:20,top:68}), /bestehende Seitenformat/);
  assert.deepEqual(source, original, 'an oversized new page cannot alter existing content');
});

test('generated widget geometry scales with the configured grid resolution', () => {
  const config = initialConfig();
  config.settings.gridColumns = 48;
  config.navigation.grid.w = 48;
  config.navigation.grid.h = 4;
  const plan = createSchema5RoomPlan('Raum', [
    { name: 'Lamp', readings: { state: 'off' }, sets: 'on:noArg off:noArg' },
  ], new Set(['Lamp']));
  const result = buildSchema5SetupConfig(config, [plan], 'Raum');
  assert.deepEqual(result.pages[0].widgets[0].grid, { col: 1, row: 5, w: 16, h: 8 });
  assert.doesNotThrow(() => schema5GridItems(result, 'start'));
});

test('wizard converts empty setups into valid bento freeform layouts and protects existing pages', () => {
  const source = initialConfig();
  const original = structuredClone(source);
  const devices = [
    {name:'Lamp',type:'Shelly',rooms:['Küche'],readings:{state:'off'},sets:'on:noArg off:noArg'},
    {name:'Heat',type:'CUL_HM',rooms:['Küche'],readings:{temperature:'21',desiredTemperature:'22'},
      sets:'desiredTemperature:slider,5,0.5,30'},
  ];
  const plan = createSchema5RoomPlan('Küche', devices, new Set(devices.map(device => device.name)));
  for (const [width, height, columns] of [[390,844,2], [1024,768,6], [1920,1080,12]]) {
    const canvas = {width,height,scaling:'fit',snapGrid:5,mobileBehavior:'stack'};
    const {config, results} = buildWizardFreeformConfig(source, [plan], 'Küche', canvas,
      {columns, margin:16, gap:12, top:60});
    const page = config.pages[0];
    assert.equal(config.schemaVersion, 6);
    assert.equal(page.layoutMode, 'freeform');
    assert.equal(results.length, 1);
    assert.ok(page.widgets.every(widget => widget.rect.y >= 76 && widget.rect.x >= 16));
    const validation = spawnSync('perl', ['-e', `
      use strict; use warnings; use JSON::PP ();
      require './FHEM/01_FHEMCMS.pm';
      local $/; my $config = JSON::PP->new->utf8->decode(<STDIN>);
      my $error = FHEMCMS_ValidateConfig($config, 6);
      if (defined $error) { print STDERR $error; exit 1; }
    `], {input:JSON.stringify(config), encoding:'utf8'});
    assert.equal(validation.status, 0, validation.stderr);
  }
  assert.deepEqual(source, original);
  const populated = structuredClone(source);
  populated.pages[0].widgets.push({id:'old',type:'fhem-value',device:'Old',reading:'state',
    grid:{col:5,row:12,w:4,h:2}});
  assert.throws(() => buildWizardFreeformConfig(populated, [plan], 'Küche',
    {width:390,height:844}, {columns:2,margin:16,gap:12,top:60}), /gemeinsame Seitenformat/);
  assert.throws(() => buildWizardFreeformConfig(source, [plan], 'Küche',
    {width:390,height:844}, {columns:2,margin:16,gap:12,top:0}), /Navigation/);
  const shared = structuredClone(source);
  shared.settings.pageCanvas = {width:390,height:844};
  shared.pages[0].widgets.push({id:'old',type:'fhem-value',device:'Old',reading:'state',
    grid:{col:5,row:12,w:4,h:2}});
  const sharedOriginal = structuredClone(shared);
  const sharedAppend = buildWizardFreeformConfig(shared, [plan], '',
    {width:1024,height:768}, {columns:2,margin:16,gap:12,top:60}).config;
  assert.deepEqual(sharedAppend.pages[0], sharedOriginal.pages[0]);
  assert.deepEqual(sharedAppend.settings, sharedOriginal.settings);
  assert.equal(sharedAppend.pages[1].layoutMode, 'freeform');
  assert.deepEqual(sharedAppend.pages[1].canvas, sharedOriginal.settings.pageCanvas);
  const second = createSchema5RoomPlan('Bad', [
    {name:'Sensor',rooms:['Bad'],readings:{temperature:'20'}},
  ], new Set(['Sensor']));
  const multiple = buildWizardFreeformConfig(initialConfig(), [plan, second], 'Küche',
    {width:390,height:200}, {columns:2,margin:16,gap:12,top:60});
  assert.equal(multiple.config.pages[0].canvas.height, multiple.config.pages[1].canvas.height,
    'all generated pages use the same rendered canvas height');
  assert.ok(multiple.results.every(result => Number.isFinite(result.whitespace)),
    'whitespace is measured using the shared canvas');
  for (const result of multiple.results) {
    const page = multiple.config.pages.find(entry => entry.id === result.page);
    const occupied = page.widgets.reduce((sum, widget) => sum + widget.rect.w * widget.rect.h, 0)
      + page.navigationRect.w * page.navigationRect.h;
    assert.equal(result.whitespace, 1 - occupied / (page.canvas.width * page.canvas.height),
      'navigation reservation is not presented as empty background');
  }
});

test('wizard reserves navigation space for the maximum number of pages', () => {
  const source = initialConfig();
  const plans = Array.from({length:50}, (_, index) => {
    const room = `Raum ${index} ${'langer Titel '.repeat(5)}`;
    const name = `Lamp${index}`;
    return createSchema5RoomPlan(room, [{name, rooms:[room], readings:{state:'off'},
      sets:'on:noArg off:noArg'}], new Set([name]));
  });
  for (const [width, height, columns] of [[390,844,2], [1024,768,6], [1920,1080,12]]) {
    const canvas = {width,height,scaling:'fit',snapGrid:20,mobileBehavior:'stack'};
    const {config} = buildWizardFreeformConfig(source, plans, plans[0].room, canvas,
      {columns,margin:16,gap:12,top:60});
    assert.equal(config.pages.length, 50);
    assert.equal(config.navigation.orientation, 'horizontal');
    for (const page of config.pages) {
      const nav = page.navigationRect;
      assert.ok(nav.y + nav.h <= page.canvas.height);
      assert.ok(page.widgets.every(widget => widget.rect.y >= nav.y + nav.h + 12));
      for (const rect of [nav, ...page.widgets.map(widget => widget.rect)]) {
        assert.ok([rect.x, rect.y, rect.w, rect.h].every(value => value % 20 === 0));
      }
    }
  }
});

test('wizard layout density keeps minimums and makes supported cards more compact', () => {
  const source = initialConfig();
  const device = {name:'Lamp',type:'Shelly',rooms:['Küche'],
    readings:{state:'off'},sets:'on:noArg off:noArg'};
  const plan = createSchema5RoomPlan('Küche', [device], new Set(['Lamp']));
  const {canvas, layout} = wizardTargetLayout('phone', false);
  const comfortable = buildWizardFreeformConfig(source, [plan], 'Küche', canvas, layout);
  const compact = buildWizardFreeformConfig(source, [plan], 'Küche', canvas, {...layout,density:'compact'});
  const normalRect = comfortable.config.pages[0].widgets[0].rect;
  const compactRect = compact.config.pages[0].widgets[0].rect;
  assert.ok(compactRect.h < normalRect.h);
  assert.ok(compactRect.h >= 100);
  assert.ok([compactRect.x, compactRect.y, compactRect.w, compactRect.h].every(value => value % 20 === 0));
  assert.throws(() => buildWizardFreeformConfig(source, [plan], 'Küche', canvas,
    {...layout,density:'invalid'}), /Layoutdichte/);
  const switchAdapter = wizardWidgetAdapters.find(adapter => adapter.type === 'fhem-switch');
  for (const compactHeight of [99, 141, 120.5]) {
    const registry = createWizardWidgetRegistry(wizardWidgetAdapters.map(adapter => adapter.type === 'fhem-switch'
      ? {...switchAdapter, bento: () => ({...switchAdapter.bento(), compactHeight})} : adapter));
    assert.throws(() => buildWizardFreeformConfig(source, [plan], 'Küche', canvas,
      {...layout,density:'compact'}, registry), /kompakte Höhe/);
  }
});

test('wizard auto-arranges every page using the editor algorithm and keeps live content intact', () => {
  const config = initialConfig();
  config.navigation.grid = { col: 1, row: 1, w: 3, h: 6 };
  const widget = (id, row) => ({ id, type: 'fhem-value', device: 'Lamp', reading: 'state',
    grid: { col: 5, row, w: 4, h: 2 } });
  config.pages[0].widgets = [widget('first', 10)];
  config.pages.push({ id: 'existing', title: 'Bestehend', widgets: [widget('other', 20)] });
  const original = structuredClone(config);
  const arranged = arrangeSchema5SetupPages(config);
  assert.deepEqual(config, original);
  assert.deepEqual(arranged.pages.map((page) => page.widgets[0].grid), [
    { col: 4, row: 1, w: 4, h: 2 }, { col: 4, row: 1, w: 4, h: 2 },
  ]);
  assert.deepEqual(arranged.pages.map((page) => page.widgets[0].device), ['Lamp', 'Lamp']);
  assert.deepEqual(arranged.navigation, config.navigation);
});

test('wizard preview selects a start room, shows widget types and saves only after confirmation', async () => {
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.attributes = {};
      this.value = '';
    }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() { this.removed = true; }
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = { createElement: (tag) => new Element(tag) };
  try {
    const root = new Element('dialog');
    let saved;
    let fitted = 0;
    let outcome;
    const config = initialConfig();
    const controller = {
      snapshot: () => ({ live: config, draft: null, token: 'token' }),
      saveDraft: async (draft, token) => {
        assert.equal(token, 'token');
        saved = draft;
        return { draft };
      },
    };
    const devices = [
      { name: 'Light', rooms: ['Bad'], readings: { state: 'off' }, sets: 'on:noArg off:noArg' },
      { name: 'Heat', rooms: ['Wohnzimmer'], readings: { temperature: '21', desiredTemperature: '22' },
        sets: 'desiredTemperature:slider,5,0.5,30' },
    ];
    new Schema5SetupWizard({ root, controller, client: {
      jsonlist: async () => devices,
      logReadings: async () => ({ source: 'dblog', readings: ['temperature'] }),
      history: async () => { throw new Error('Wizard must not download historical series'); },
    },
      fitNavigation: (candidate) => { fitted += 1; return candidate; },
      onClose: (value) => { outcome = value; } });
    const action = (label) => {
      const found = root.children[4].children.find((node) => node.textContent === label);
      assert.ok(found, `missing action ${label}`);
      return found.fire('click');
    };
    assert.equal(root.children[4].children.some((node) => node.textContent === 'Abbrechen'), false);
    await action('Räume und Geräte auswählen');
    action('Weiter');
    action('Nächster Raum');
    await action('Zusammenfassung');
    assert.equal(saved, undefined);
    const preview = root.children[3];
    const select = preview.children[0].children[0];
    assert.deepEqual(select.children.map((option) => option.value), ['Bad', 'Wohnzimmer']);
    select.value = 'Wohnzimmer';
    select.fire('change');
    const badPage = preview.children.find(child => child.className === 'cms-setup-wizard-page');
    const badTitle = badPage.children[1].children[0];
    badTitle.value = 'Gästezimmer'; badTitle.fire('input');
    const badWidget = badPage.children.at(-1).children[0].children[0];
    badWidget.checked = false; badWidget.fire('change');
    action('Zurück');
    await action('Zusammenfassung');
    let restored = root.children[3];
    assert.equal(restored.children[0].children[0].value, 'Wohnzimmer', 'start-room selection survives back navigation');
    let restoredBad = restored.children.find(child => child.className === 'cms-setup-wizard-page');
    assert.equal(restoredBad.children[1].children[0].value, 'Gästezimmer', 'edited page title survives back navigation');
    assert.equal(restoredBad.children.at(-1).children[0].children[0].checked, false,
      'explicit widget choice survives back navigation');
    action('Zurück'); action('Vorheriger Raum'); action('Keine auswählen');
    action('Nächster Raum'); await action('Zusammenfassung');
    restored = root.children[3];
    restoredBad = restored.children.find(child => child.className === 'cms-setup-wizard-page');
    assert.ok(restoredBad.children.at(-1).children[0].textContent.includes('Keine Geräte ausgewählt'),
      'removed device no longer produces a suggestion');
    action('Zurück'); action('Vorheriger Raum'); action('Alle auswählen');
    action('Nächster Raum'); await action('Zusammenfassung');
    restored = root.children[3];
    restoredBad = restored.children.find(child => child.className === 'cms-setup-wizard-page');
    assert.equal(restoredBad.children.at(-1).children[0].children[0].checked, true,
      'a newly regenerated suggestion does not inherit a stale exclusion');
    const text = (node) => [node.textContent || '', ...node.children.flatMap(text)];
    assert.ok(text(restored).some((entry) => entry.includes('Thermostat')));
    assert.ok(text(restored).some((entry) => entry.includes('Schalter')));
    assert.ok(text(restored).some((entry) => entry.includes('Temperaturverlauf')));
    assert.equal(restored.children[3].children[1].children[0].disabled, true, 'selected start title is fixed');
    await action('Als Entwurf übernehmen');
    assert.equal(fitted, 1);
    assert.equal(saved.navigation.orientation, 'vertical');
    assert.equal(saved.pages[0].id, 'start');
    assert.equal(saved.pages[0].widgets[0].type, 'thermostat');
    assert.equal(saved.pages[0].widgets[1].type, 'fhem-chart');
    assert.equal(saved.pages[0].widgets[1].source, 'dblog');
    assert.equal(saved.pages[1].widgets[0].type, 'fhem-switch');
    assert.ok(saved.pages.every((page) => page.background === undefined),
      'guided setup does not assign a background');
    assert.equal(outcome.saved, true);
  } finally {
    globalThis.document = previous;
  }
});

test('guided proposal preparation reports unexpected failures and can retry', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const root = new Element();
    let failure = true, writes = 0;
    new Schema5SetupWizard({root,
      controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'}),saveDraft:async () => {writes++;}},
      client:{jsonlist:async () => [{name:'Sensor',rooms:['A'],readings:{temperature:'21'}}],
        get logReadings() {
          if (failure) throw new Error('Datenquelle nicht verfügbar');
          return async () => ({source:'filelog',readings:[]});
        }},onClose:() => {}});
    const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
    await action('Räume und Geräte auswählen');
    action('Weiter');
    await action('Zusammenfassung');
    assert.match(root.children[2].textContent, /Vorschläge konnten nicht vorbereitet werden: Datenquelle nicht verfügbar/);
    assert.equal(root.children[2].attributes['aria-busy'], 'false');
    assert.equal(writes, 0);
    failure = false;
    await action('Zusammenfassung');
    assert.equal(root.children[0].textContent, 'Zusammenfassung');
    assert.equal(writes, 0);
  } finally { globalThis.document = previous; }
});

test('guided device discovery cannot override navigation after success or failure', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    for (const fail of [false, true]) {
      let finish, reject;
      const request = new Promise((resolve, rejectRequest) => { finish = resolve; reject = rejectRequest; });
      const root = new Element();
      const live = initialConfig();
      new Schema5SetupWizard({root,freeformSupported:true,
        controller:{snapshot:() => ({live,draft:null,token:'token'})},
        client:{jsonlist:() => request},onClose:() => {}});
      const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
      const layout = root.children[3].children[3].children[0];
      layout.value = 'freeform'; layout.fire('change');
      const pending = action('Räume und Geräte auswählen');
      action('Zurück');
      assert.equal(root.children[0].textContent, 'Einrichtungsassistent');
      if (fail) reject(new Error('Scan fehlgeschlagen'));
      else finish([{name:'Lamp',rooms:['Küche'],readings:{state:'off'},sets:'on:noArg off:noArg'}]);
      await pending;
      assert.equal(root.children[0].textContent, 'Einrichtungsassistent', 'old scan cannot replace the cockpit');
      assert.equal(root.children[2].textContent, '', 'old scan cannot overwrite the cockpit status');
      if (!fail) {
        await action('Räume und Geräte auswählen');
        assert.equal(root.children[0].textContent, 'Räume auswählen',
          'a completed read remains available for an explicit new attempt');
      }
    }
  } finally { globalThis.document = previous; }
});

test('guided pending log scan cannot override back navigation or cancellation', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    for (const [leave, reject] of [
      ['Zurück zu den Räumen', false],
      ['Zurück zu den Räumen', true],
      ['Abbrechen', false],
      ['Abbrechen', true],
    ]) {
      const root = new Element();
      let resolveLog, rejectLog, writes = 0, closed = 0;
      new Schema5SetupWizard({root,
        controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'}),saveDraft:async () => {writes++;}},
        client:{jsonlist:async () => [{name:'Sensor',rooms:['A'],readings:{temperature:'21'}}],
          logReadings:() => new Promise((resolve, rejectPromise) => {
            resolveLog = resolve;
            rejectLog = rejectPromise;
          })},
        onClose:() => {closed++;}});
      const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
      await action('Räume und Geräte auswählen');
      action('Weiter');
      const pending = action('Zusammenfassung');
      action(leave);
      const heading = root.children[0].textContent;
      const status = root.children[2].textContent;
      if (reject) rejectLog(new Error('Verspäteter Fehler'));
      else resolveLog({source:'filelog',readings:['temperature']});
      await pending;
      assert.equal(root.children[0].textContent, heading, `${leave} remains in effect`);
      assert.equal(root.children[2].textContent, status, 'a stale result cannot change the status');
      assert.equal(writes, 0);
      assert.equal(closed, leave === 'Abbrechen' ? 1 : 0);
    }
  } finally { globalThis.document = previous; }
});

test('guided log scan rejects a device selection changed while awaiting results', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const root = new Element();
    let resolveLog, writes = 0;
    new Schema5SetupWizard({root,
      controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'}),saveDraft:async () => {writes++;}},
      client:{jsonlist:async () => [{name:'Sensor',rooms:['A'],readings:{temperature:'21'}}],
        logReadings:() => new Promise(resolve => {resolveLog = resolve;})},onClose:() => {}});
    const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
    await action('Räume und Geräte auswählen');
    action('Weiter');
    const pending = action('Zusammenfassung');
    const input = wizardDeviceControls(root)[0].children[0].children[0];
    input.checked = false;
    input.fire('change');
    resolveLog({source:'filelog',readings:['temperature']});
    await pending;
    assert.match(root.children[2].textContent, /Geräteauswahl wurde während der Prüfung geändert/);
    assert.equal(root.children[2].attributes['aria-busy'], 'false');
    assert.equal(writes, 0);
    await action('Zusammenfassung');
    assert.equal(root.children[0].textContent, 'Zusammenfassung');
    assert.equal(writes, 0);
  } finally { globalThis.document = previous; }
});

test('guided abandoned log scan does not start additional batches', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const root = new Element();
    const pendingLogs = [];
    new Schema5SetupWizard({root,
      controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'})},
      client:{jsonlist:async () => Array.from({length:5}, (_, i) =>
        ({name:`Sensor${i}`,rooms:['A'],readings:{temperature:'21'}})),
      logReadings:() => new Promise(resolve => pendingLogs.push(resolve))},onClose:() => {}});
    const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
    await action('Räume und Geräte auswählen');
    action('Weiter');
    const pending = action('Zusammenfassung');
    assert.equal(pendingLogs.length, 4);
    action('Zurück zu den Räumen');
    pendingLogs.forEach(resolve => resolve({source:'filelog',readings:['temperature']}));
    await pending;
    assert.equal(pendingLogs.length, 4, 'no second batch after navigation');
    assert.equal(root.children[0].textContent, 'Räume auswählen');
  } finally { globalThis.document = previous; }
});

test('cockpit scan is read-only, cached after success, and retries failures', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const root = new Element();
    let reads = 0, writes = 0;
    new Schema5SetupWizard({root,
      controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'}),saveDraft:async () => {writes++;}},
      client:{jsonlist:async () => {
        reads++;
        if (reads === 1) throw new Error('Zugriff verweigert');
        return [{name:'Lamp',rooms:['A'],readings:{state:'off'},sets:'on:noArg off:noArg'},
          {name:'Orphan',readings:{state:'off'}}];
      }},onClose:() => {}});
    const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
    await action('Räume und Geräte prüfen');
    assert.match(root.children[2].textContent, /Zugriff verweigert/);
    assert.equal(root.children[2].attributes['data-error'], '');
    await action('Räume und Geräte prüfen');
    assert.match(root.children[2].textContent, /keine Änderungen/);
    const scanResult = root.children[3].children.at(-1).children[0];
    assert.match(scanResult.children[0].textContent, /Gefundene Räume: 1 · Geräte ohne Raum: 1/);
    assert.deepEqual(scanResult.children[1].children.map(row => row.textContent), ['A: Lamp', 'Ohne Raum: Orphan']);
    await action('Räume und Geräte auswählen');
    assert.equal(reads, 2, 'successful scan is reused by guided setup');
    assert.equal(writes, 0);
    action('Zurück');
    assert.match(root.children[3].children.at(-1).children[0].children[0].textContent, /Gefundene Räume: 1/);
  } finally { globalThis.document = previous; }
});

test('cockpit preview preserves configurations without an explicit theme', () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement: () => new Element()};
  try {
    for (const existing of [false, true]) {
      const source = initialConfig();
      delete source.theme;
      if (existing) {
        source.schemaVersion = 6;
        source.pages[0].layoutMode = 'freeform';
        source.pages[0].canvas = {width:1024,height:768};
      } else source.settings.pageCanvas = {width:1024,height:768};
      const before = structuredClone(source);
      const root = new Element();
      let preview;
      new Schema5SetupWizard({root,freeformSupported:true,
        controller:{snapshot:() => ({live:source,draft:null,token:'token'})},
        client:{jsonlist:async () => []},
        createSettingsPreview:({pageId}) => {
          preview = {pageId, element:new Element(), closed:false,
            update:(config, preset, dimensions) => {preview.config = config; preview.dimensions = dimensions;},
            close:() => {preview.closed = true;}};
          return preview;
        },onClose:() => {}});
      const layout = root.children[3].children[3].children[0];
      layout.value = 'freeform'; layout.fire('change');
      assert.equal(preview.pageId, 'start');
      assert.deepEqual(preview.dimensions, {width:1024,height:768,type:'tablet'});
      assert.equal(preview.config.theme, undefined);
      assert.deepEqual(source, before, 'preview does not modify the source configuration');
      assert.equal(root.children[3].children[5].children[0].value, 'dark');
      layout.value = 'grid'; layout.fire('change');
      assert.equal(preview.closed, true);
    }
  } finally { globalThis.document = previous; }
});

test('guided and magic flows retain an existing freeform start page', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement: () => new Element()};
  try {
    const config = initialConfig();
    config.schemaVersion = 6;
    config.settings.sharedFreeformSize = true;
    config.pages[0].layoutMode = 'freeform';
    config.pages[0].canvas = {width:1024,height:768};
    config.pages[0].widgets = [{id:'old',type:'fhem-value',device:'Old',reading:'state',
      rect:{x:20,y:80,w:200,h:100}}];
    const original = structuredClone(config);
    const devices = [{name:'Lamp',type:'Shelly',rooms:['Küche'],
      readings:{state:'off'},sets:'on:noArg off:noArg'}];
    let saved;
    const controller = {
      snapshot: () => ({live:config,draft:null,token:'token'}),
      saveDraft: async draft => { saved = draft; return {draft}; },
    };
    let preview;
    const launch = (freeformSupported = false) => {
      const root = new Element();
      new Schema5SetupWizard({root,controller,freeformSupported,client:{
        jsonlist: async () => devices,
        uploadMagicBackground: async () => `media/${'a'.repeat(32)}.jpg`,
      },createSettingsPreview: ({pageId, onStatus}) => {
        preview = {pageId, element:new Element(), updates:[], closed:false,
          update: (candidate, preset, dimensions) => {
            preview.updates.push({candidate,dimensions});
            onStatus?.('updated');
          },
          close: () => { preview.closed = true; }};
        return preview;
      },onClose: () => {}});
      return root;
    };
    const action = (root, label) => {
      const item = root.children[4].children.find(node => node.textContent === label);
      assert.ok(item, `missing ${label}`);
      return item.fire('click');
    };
    const validate = candidate => spawnSync('perl', ['-e', `
      use strict; use warnings; use JSON::PP;
      require './FHEM/01_FHEMCMS.pm';
      local $/;
      my $config = JSON::PP->new->utf8->decode(<STDIN>);
      my $error = FHEMCMS_ValidateConfig($config, 6);
      if (defined $error) { print STDERR $error; exit 1; }
    `], {input:JSON.stringify(candidate),encoding:'utf8'});
    let root = launch();
    await action(root, 'Räume und Geräte auswählen');
    action(root, 'Weiter');
    await action(root, 'Zusammenfassung');
    const select = root.children[3].children[0].children[0];
    assert.deepEqual(select.children.map(option => option.value), ['']);
    await action(root, 'Als Entwurf übernehmen');
    assert.deepEqual(saved.pages[0], original.pages[0]);
    assert.deepEqual(saved.settings, original.settings);
    assert.equal(saved.pages[1].title, 'Küche');
    let validation = validate(saved);
    assert.equal(validation.status, 0, validation.stderr);

    saved = undefined;
    root = launch();
    await action(root, 'Magic - auf gut Glück');
    assert.deepEqual(saved.pages[0], original.pages[0]);
    assert.deepEqual(saved.settings, original.settings);
    assert.equal(saved.pages[1].title, 'Küche');
    assert.deepEqual(config, original);
    validation = validate(saved);
    assert.equal(validation.status, 0, validation.stderr);

    saved = undefined;
    root = launch(true);
    const layout = root.children[3].children[3].children[0];
    layout.value = 'freeform'; layout.fire('change');
    assert.equal(root.children[3].children[4].children[0].disabled, true, 'existing target size is locked');
    assert.equal(root.children[3].children[5].children[0].disabled, true, 'existing theme is locked');
    await action(root, 'Räume und Geräte auswählen');
    assert.equal(root.children[0].textContent, 'Räume auswählen');
    assert.equal(preview.updates.at(-1).candidate.pages.at(-1).widgets.length, 1,
      'room selection shows a provisional candidate without writing');
    const roomCheck = wizardRoomRows(root)[0].children[1].children[0];
    const roomPreview = preview;
    roomCheck.checked = false; roomCheck.fire('change');
    assert.equal(roomPreview.closed, true, 'deselecting the last room closes the provisional preview');
    assert.match(root.children[3].children[1].children.at(-1).children.at(-1).textContent, /mindestens einen Raum/);
    roomCheck.checked = true; roomCheck.fire('change');
    assert.equal(preview.updates.at(-1).candidate.pages.at(-1).widgets.length, 1);
    assert.equal(saved, undefined);
    action(root, 'Weiter');
    const deviceCheck = wizardDeviceControls(root)[0].children[0].children[0];
    deviceCheck.checked = false; deviceCheck.fire('change');
    assert.equal(root.children[3].children[1].children[1].hidden, true,
      'deselecting the device hides its own preview');
    deviceCheck.checked = true; deviceCheck.fire('change');
    assert.equal(root.children[3].children[1].children[1].hidden, false);
    await action(root, 'Vorschläge prüfen');
    assert.equal(preview.pageId, 'setup-1', 'preview shows the generated page instead of the existing start page');
    assert.deepEqual(preview.updates[0].dimensions, {width:1024,height:768,type:'tablet'});
    action(root, 'Layoutdichte wählen');
    action(root, 'Zur Zusammenfassung');
    const proposed = preview.updates.at(-1).candidate;
    await action(root, 'Als Entwurf übernehmen');
    assert.deepEqual(saved, proposed, 'guided preview is the saved candidate');
    assert.deepEqual(saved.pages[0], original.pages[0]);
    assert.deepEqual(saved.settings, original.settings);
    assert.equal(saved.pages[1].layoutMode, 'freeform');
    assert.equal(validate(saved).status, 0);

    const sharedGrid = initialConfig();
    sharedGrid.settings.pageCanvas = {width:1024,height:768};
    sharedGrid.pages[0].widgets.push({id:'grid-old',type:'fhem-value',device:'Old',reading:'state',
      grid:{col:5,row:12,w:4,h:2}});
    Object.assign(config, structuredClone(sharedGrid));
    saved = undefined;
    root = launch(true);
    const sharedLayout = root.children[3].children[3].children[0];
    sharedLayout.value = 'freeform'; sharedLayout.fire('change');
    await action(root, 'Räume und Geräte auswählen');
    action(root, 'Weiter');
    await action(root, 'Vorschläge prüfen');
    assert.equal(preview.pageId, 'setup-1');
    action(root, 'Layoutdichte wählen');
    action(root, 'Zur Zusammenfassung');
    await action(root, 'Als Entwurf übernehmen');
    assert.deepEqual(saved.pages[0], sharedGrid.pages[0]);
    assert.deepEqual(saved.settings, sharedGrid.settings);
    assert.equal(saved.pages[1].layoutMode, 'freeform');
    const sharedValidation = validate(saved);
    assert.equal(sharedValidation.status, 0, sharedValidation.stderr);
    Object.assign(config, structuredClone(original));

    saved = undefined;
    devices.push(...Array.from({length:15}, (_, index) => ({
      name:`Other${index}`, type:'Shelly', rooms:['Küche'],
      readings:{state:'off'}, sets:'on:noArg off:noArg',
    })));
    root = launch(true);
    const crowdedLayout = root.children[3].children[3].children[0];
    crowdedLayout.value = 'freeform'; crowdedLayout.fire('change');
    await action(root, 'Räume und Geräte auswählen');
    action(root, 'Weiter');
    await action(root, 'Vorschläge prüfen');
    assert.ok(root.children[3].children.some(child =>
      child.textContent?.includes('Vorschau nicht verfügbar') && child.textContent.includes('bestehende Seitenformat')),
    'overflow is explained before saving');
    assert.equal(root.children[4].children.find(node => node.textContent === 'Layoutdichte wählen').disabled, false,
      'density correction remains reachable for a crowded existing canvas');
    assert.equal(saved, undefined, 'overflow never saves a partial layout');
    assert.deepEqual(config, original);
    devices.splice(1);

    saved = undefined;
    root = launch(true);
    const magicLayout = root.children[3].children[3].children[0];
    magicLayout.value = 'freeform'; magicLayout.fire('change');
    await action(root, 'Magic - auf gut Glück');
    assert.equal(saved, undefined, 'freeform magic waits for confirmation');
    assert.equal(preview.pageId, 'setup-1');
    const magicCandidate = preview.updates.at(-1).candidate;
    await action(root, 'Als Entwurf übernehmen');
    assert.deepEqual(saved, withMagicBackground(magicCandidate, ['setup-1']),
      'magic saves the previewed geometry and materializes its built-in background');
    assert.deepEqual(saved.pages[0], original.pages[0]);
    assert.deepEqual(saved.settings, original.settings);
    assert.equal(saved.pages[1].layoutMode, 'freeform');
    assert.equal(validate(saved).status, 0);
  } finally {
    globalThis.document = previous;
  }
});

test('guided room defaults exclude technical rooms and system devices without removing choices', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement: () => new Element()};
  try {
    const root = new Element();
    const config = initialConfig();
    const devices = [
      {name:'Lamp',type:'Shelly',rooms:['Wohnzimmer'],groups:['Lampen'],genericDeviceType:'light',
        readings:{state:'off'},sets:'on:noArg off:noArg'},
      {name:'Helper',type:'notify',rooms:['Wohnzimmer'],metadataWarnings:['group'],readings:{},sets:''},
      {name:'Log',type:'FileLog',rooms:['Technik'],readings:{},sets:''},
      {name:'Secret',type:'Shelly',rooms:['hidden'],readings:{state:'off'},sets:'on:noArg off:noArg'},
      {name:'Unassigned',type:'Shelly',rooms:[],readings:{state:'off'},sets:'on:noArg off:noArg'},
    ];
    let queries = 0;
    let saved;
    new Schema5SetupWizard({root,controller:{snapshot:() => ({live:config,draft:null,token:'token'}),
      saveDraft:async draft => { saved = draft; return {draft}; }},
      client:{jsonlist:async () => {
        queries++;
        if (queries === 1) throw new Error('FHEM nicht erreichbar');
        return devices;
      }, uploadMagicBackground:async () => `media/${'a'.repeat(32)}.jpg`},onClose:() => {}});
    const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
    await action('Räume und Geräte auswählen');
    assert.match(root.children[2].textContent, /FHEM nicht erreichbar/, 'discovery errors are visible');
    await action('Räume und Geräte auswählen');
    const rooms = wizardRoomRows(root);
    const choice = row => row.children[1].children[0].checked;
    assert.deepEqual(rooms.map(row => choice(row)), [false, false, true, false]);
    assert.match(rooms[3].children[1].children[1].textContent, /Ohne Raum \(1 Geräte\)/);
    const hidden = rooms[0].children[1].children[0];
    hidden.checked = true; hidden.fire('change');
    action('Zurück');
    await action('Räume und Geräte auswählen');
    assert.equal(queries, 2, 'successful discovery is reused; the failed attempt was retried');
    assert.equal(choice(wizardRoomRows(root)[0]), true, 'explicit room selection survives going back');
    const hiddenAgain = wizardRoomRows(root)[0].children[1].children[0];
    hiddenAgain.checked = false; hiddenAgain.fire('change');
    action('Weiter');
    assert.match(wizardDeviceControls(root)[0].children[0].children[1].textContent, /Ungültige Hinweise: group/);
    assert.match(wizardDeviceControls(root)[1].children[0].children[1].textContent, /Gruppe: Lampen.*Hinweis: light/);
    const selected = wizardDeviceControls(root).map(controls => controls.children[0].children[0].checked);
    assert.deepEqual(selected, [false, true], 'system devices remain available but not preselected');
    const helperChoice = wizardDeviceControls(root)[0].children[0].children[0];
    helperChoice.checked = true; helperChoice.fire('change');
    action('Zurück zu den Räumen');
    action('Zurück');
    await action('Räume und Geräte auswählen');
    action('Weiter');
    assert.equal(wizardDeviceControls(root)[0].children[0].children[0].checked, true,
      'explicit device selection survives returning to the welcome screen');
    action('Zurück zu den Räumen');
    action('Zurück');
    await action('Magic - auf gut Glück');
    assert.equal(queries, 2, 'magic reuses the successful guided discovery');
    assert.ok(saved, 'magic can use the same discovery to create a draft');
  } finally {
    globalThis.document = previous;
  }
});

test('guided purpose selects one suitable room without overriding later user choices', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const root = new Element();
    new Schema5SetupWizard({root,
      controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'})},
      client:{jsonlist:async () => [
        {name:'System',type:'notify',rooms:['A'],readings:{}},
        {name:'Lamp',type:'Shelly',rooms:['B'],readings:{state:'off'},sets:'on:noArg off:noArg'},
        {name:'Lamp2',type:'Shelly',rooms:['C'],readings:{state:'off'},sets:'on:noArg off:noArg'}]},
      onClose:() => {}});
    const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
    let purpose = root.children[3].children.find(node => node.textContent === 'Einsatzzweck für die geführte Auswahl ').children[0];
    purpose.value = 'invalid'; purpose.fire('change');
    assert.match(root.children[2].textContent, /Ungültiger Einsatzzweck/);
    assert.equal(purpose.value, 'house');
    purpose.value = 'room'; purpose.fire('change');
    await action('Räume und Geräte auswählen');
    const choice = row => row.children[1].children[0];
    assert.deepEqual(wizardRoomRows(root).map(row => choice(row).checked), [false,true,false]);
    choice(wizardRoomRows(root)[2]).checked = true;
    choice(wizardRoomRows(root)[2]).fire('change');
    action('Zurück');
    purpose = root.children[3].children.find(node => node.textContent === 'Einsatzzweck für die geführte Auswahl ').children[0];
    assert.equal(purpose.value, 'room');
    purpose.value = 'energy'; purpose.fire('change');
    await action('Räume und Geräte auswählen');
    assert.deepEqual(wizardRoomRows(root).map(row => choice(row).checked), [false,true,true],
      'changing purpose never silently overrides an existing selection');
    action('Weiter');
    action('Nächster Raum');
    await action('Zusammenfassung');
    assert.match(root.children[3].children.find(node => node.className === 'cms-setup-wizard-overview').textContent,
      /Zweck: Energie/);
  } finally { globalThis.document = previous; }
});

test('guided energy and security preselect only confirmed capabilities without hiding other devices', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const devices = [
      {name:'PV',type:'Sensor',rooms:['A'],readings:{pv_total_power:'500'},sets:''},
      {name:'Meter',type:'Sensor',rooms:['A'],readings:{power:'500'},sets:''},
      {name:'Contact',type:'Sensor',rooms:['B'],readings:{contact:'open'},sets:''},
      {name:'Ambiguous',type:'Sensor',rooms:['B'],readings:{state:'open'},sets:''},
      {name:'Automation',type:'DOIF',rooms:['B'],readings:{contact:'open'},sets:''},
      {name:'Hidden',type:'Sensor',rooms:['hidden'],readings:{contact:'open',pv_total_power:'20'},sets:''},
      {name:'NoRoom',type:'Sensor',readings:{contact:'open',pv_total_power:'20'},sets:''},
    ];
    for (const [purpose, expectedRooms, selected] of [
      ['energy', [true,false,false,false], 'PV'],
      ['security', [false,true,false,false], 'Contact'],
    ]) {
      const root = new Element();
      new Schema5SetupWizard({root,controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'})},
        client:{jsonlist:async () => devices},onClose:() => {}});
      const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
      const purposeSelect = root.children[3].children
        .find(node => node.textContent === 'Einsatzzweck für die geführte Auswahl ').children[0];
      purposeSelect.value = purpose; purposeSelect.fire('change');
      await action('Räume und Geräte auswählen');
      assert.deepEqual(wizardRoomRows(root).map(row => row.children[1].children[0].checked), expectedRooms);
      action('Weiter');
      const rows = wizardDeviceControls(root).map(controls => controls.children[0]);
      assert.deepEqual(rows.filter(row => row.children[0].checked).map(row => row.children[1].textContent.split(' — ')[0]),
        [selected]);
      assert.ok(rows.some(row => !row.children[0].checked), 'other devices remain explicitly selectable');
    }
    const root = new Element();
    new Schema5SetupWizard({root,controller:{snapshot:() => ({live:initialConfig(),draft:null,token:'token'})},
      client:{jsonlist:async () => [{name:'Meter',type:'Sensor',rooms:['A'],readings:{power:'500'},sets:''}]},
      onClose:() => {}});
    const purposeSelect = root.children[3].children
      .find(node => node.textContent === 'Einsatzzweck für die geführte Auswahl ').children[0];
    purposeSelect.value = 'energy'; purposeSelect.fire('change');
    await root.children[4].children.find(node => node.textContent === 'Räume und Geräte auswählen').fire('click');
    assert.match(root.children[2].textContent, /Kein Raum ist vorausgewählt/);
    const choice = wizardRoomRows(root)[0].children[1].children[0];
    choice.checked = true; choice.fire('change');
    assert.equal(root.children[2].textContent, '', 'the explanation clears after a manual selection');
  } finally { globalThis.document = previous; }
});

test('guided and magic require explicit confirmation before replacing an existing draft', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement: () => new Element()};
  try {
    const live = initialConfig();
    const draft = structuredClone(live);
    draft.pages[0].widgets.push({id:'old',type:'fhem-value',device:'Old',reading:'state',
      grid:{col:1,row:2,w:4,h:2}});
    const original = structuredClone(draft);
    for (const magic of [false, true]) {
      let token = 'token', saves = 0, uploads = 0, saved;
      const root = new Element();
      new Schema5SetupWizard({root,
        controller:{
          snapshot:() => ({live,draft,token}),
          saveDraft:async config => { saves++; saved = config; return {draft:config}; },
        },
        client:{
          jsonlist:async () => [{name:'Lamp',rooms:['Küche'],
            readings:{state:'off'},sets:'on:noArg off:noArg'}],
          uploadMagicBackground:async () => { uploads++; return `media/${'a'.repeat(32)}.jpg`; },
        },onClose:() => {}});
      const action = label => {
        const node = root.children[4].children.find(entry => entry.textContent === label);
        assert.ok(node, `missing action ${label}`);
        return node.fire('click');
      };
      if (magic) {
        await action('Magic - auf gut Glück');
      } else {
        await action('Räume und Geräte auswählen');
        action('Weiter');
        await action('Zusammenfassung');
        await action('Als Entwurf übernehmen');
      }
      assert.equal(root.children[0].textContent, 'Vorhandenen Entwurf ersetzen');
      assert.match(root.children[3].children[0].textContent, /Alle bisher erstellten Seiten im Entwurf werden gelöscht und neu angelegt/);
      assert.match(root.children[3].children[1].textContent, /Datei-Menü.*rückgängig gemacht/);
      assert.equal(saves, 0);
      assert.equal(uploads, 0);
      action('Zurück');
      if (magic) {
        await action('Magic - auf gut Glück');
      } else {
        await action('Als Entwurf übernehmen');
      }
      token = 'changed';
      await action('Entwurf ersetzen');
      assert.match(root.children[2].textContent, /Konfigurationsstand hat sich geändert/);
      assert.equal(saves, 0, 'a stale confirmation never saves');
      assert.equal(uploads, 0, 'a stale confirmation never uploads a background');
      token = 'token';
      await action('Entwurf ersetzen');
      assert.equal(saves, 1);
      assert.equal(uploads, magic ? 1 : 0);
      assert.ok(!saved.pages.flatMap(page => page.widgets).some(widget => widget.id === 'old'));
      assert.equal(saved.pages.length, 1, 'repeating setup replaces pages instead of adding duplicates');
      assert.deepEqual(draft, original);
      assert.deepEqual(live, initialConfig());
    }
  } finally { globalThis.document = previous; }
});

test('restarting wizard resets Freeform and custom grid settings before creating a new grid draft', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const live = initialConfig();
    const oldPlan = createSchema5RoomPlan('Alt',
      [{name:'Old',readings:{state:'off'},sets:'on:noArg off:noArg'}], new Set(['Old']));
    const {canvas,layout} = wizardTargetLayout('tablet', false);
    for (const previousLayout of ['grid5', 'freeform6', 'grid6']) {
      const freeform = previousLayout === 'freeform6';
      const draft = freeform
        ? buildWizardFreeformConfig(live, [oldPlan], 'Alt', canvas, layout).config
        : buildSchema5SetupConfig(live, [oldPlan], 'Alt');
      if (previousLayout === 'grid6') draft.schemaVersion = 6;
      draft.settings.gridColumns = 24;
      draft.settings.pageCanvas = {width:1600,height:1200};
      draft.settings.pageNavigationRect = {x:0,y:0,w:1600,h:400};
      if (freeform) draft.settings.sharedFreeformSize = true;
      const before = structuredClone(draft);
      for (const magic of [false, true]) {
        let saved;
        const root = new Element();
        new Schema5SetupWizard({root,freeformSupported:true,
          controller:{snapshot:() => ({live,draft,token:'token'}),
            saveWizardDraft:async config => {
              assertDraftRoundTrip(config, draft);
              saved = structuredClone(config);
              return {draft:config};
            }},
          client:{jsonlist:async () => [{name:'New',rooms:['Neu'],
            readings:{state:'off'},sets:'on:noArg off:noArg'}],
          uploadMagicBackground:async () => `media/${'a'.repeat(32)}.jpg`},
          onClose:() => {}});
        const action = label => {
          const node = root.children[4].children.find(entry => entry.textContent === label);
          assert.ok(node, `missing action ${label}`);
          return node.fire('click');
        };
        if (magic) await action('Magic - auf gut Glück');
        else {
          await action('Räume und Geräte auswählen');
          await action('Weiter');
          await action('Zusammenfassung');
          await action('Als Entwurf übernehmen');
        }
        assert.equal(root.children[0].textContent, 'Vorhandenen Entwurf ersetzen');
        assert.equal(saved, undefined);
        await action('Entwurf ersetzen');
        assert.ok(saved, root.children[2].textContent);
        assert.equal(saved.schemaVersion, draft.schemaVersion, 'storage schema never downgrades');
        assert.deepEqual(saved.settings, live.settings, 'custom grid, shared frame and canvas are reset');
        assert.ok(saved.pages.every(page => !page.canvas && !page.navigationRect && page.layoutMode !== 'freeform'));
        assert.ok(saved.pages.flatMap(page => page.widgets).every(widget => widget.grid && !widget.rect
          && widget.device !== 'Old'), 'only new raster widgets survive');
        assert.deepEqual(draft, before, 'previous draft remains available for rollback');
        assert.deepEqual(live, initialConfig(), 'live stays untouched');
      }
    }
  } finally { globalThis.document = previous; }
});

test('freeform magic preserves its preview and selection while confirming an existing draft', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const live = initialConfig();
    const originalPlan = createSchema5RoomPlan('Alt',
      [{name:'Old',readings:{state:'off'},sets:'on:noArg off:noArg'}], new Set(['Old']));
    const {canvas,layout} = wizardTargetLayout('tablet', false);
    const draft = buildWizardFreeformConfig(live, [originalPlan], 'Alt', canvas, layout).config;
    const before = structuredClone(draft);
    let saved, outcome;
    let preview;
    const root = new Element();
    new Schema5SetupWizard({root,freeformSupported:true,
      controller:{snapshot:() => ({live,draft,token:'token'}),
        saveDraft:async config => {saved = structuredClone(config); return {draft:config};}},
      client:{jsonlist:async () => [
        {name:'New',rooms:['Neu'],readings:{state:'off'},sets:'on:noArg off:noArg'},
        {name:'Other',rooms:['Weiter'],readings:{state:'off'},sets:'on:noArg off:noArg'}]},
      createSettingsPreview:({pageId,onStatus}) => {
        preview = {pageId,element:new Element(),closed:false,config:null,
          update:config => {preview.config = structuredClone(config); onStatus('updated');},
          close:() => {preview.closed = true;}};
        return preview;
      },onClose:result => {outcome = result;}});
    const action = label => {
      const node = root.children[4].children.find(entry => entry.textContent === label);
      assert.ok(node, `missing action ${label}`);
      return node.fire('click');
    };
    const layoutChoice = root.children[3].children[3].children[0];
    layoutChoice.value = 'freeform'; layoutChoice.fire('change');
    await action('Magic - auf gut Glück');
    const pageChoice = root.children[3].children.find(child => child.textContent === 'Vorschauseite ').children[0];
    pageChoice.value = pageChoice.children[1].value;
    pageChoice.fire('change');
    const selectedPage = preview.pageId;
    const previewBefore = structuredClone(preview.config);
    const closedPreview = preview;
    await action('Als Entwurf übernehmen');
    assert.equal(closedPreview.closed, true);
    assert.equal(saved, undefined);
    action('Zurück');
    assert.deepEqual(preview.config, previewBefore);
    assert.equal(preview.pageId, selectedPage, 'returning retains the selected preview page');
    await action('Als Entwurf übernehmen');
    action('Abbrechen');
    assert.equal(saved, undefined);
    assert.equal(outcome.saved, false);
    assert.deepEqual(draft, before);
  } finally { globalThis.document = previous; }
});

test('guided can explicitly add unassigned devices without conflating an existing room', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement: () => new Element()};
  try {
    const root = new Element();
    let saved;
    new Schema5SetupWizard({root,
      controller:{snapshot:() => ({live:initialConfig(), draft:null, token:'token'}),
        saveDraft:async config => {saved = config; return {draft:config};}},
      client:{jsonlist:async () => [
        {name:'Existing',rooms:['Ohne Raum'],readings:{state:'off'},sets:'on:noArg off:noArg'},
        {name:'Unassigned',rooms:[],readings:{state:'off'},sets:'on:noArg off:noArg'},
      ]},onClose:() => {}});
    const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
    await action('Räume und Geräte auswählen');
    const [existing, unassigned] = wizardRoomRows(root);
    assert.match(existing.children[1].children[1].textContent, /^Ohne Raum \(/);
    assert.match(unassigned.children[1].children[1].textContent, /^Ohne Raum \(2\)/);
    assert.equal(unassigned.children[1].children[0].checked, false);
    existing.children[1].children[0].checked = false;
    existing.children[1].children[0].fire('change');
    unassigned.children[1].children[0].checked = true;
    unassigned.children[1].children[0].fire('change');
    action('Weiter');
    await action('Zusammenfassung');
    await action('Als Entwurf übernehmen');
    assert.deepEqual(saved.pages[0].widgets.map(widget => widget.device), ['Unassigned']);
  } finally { globalThis.document = previous; }
});

test('a registered adapter reaches discovery, preview and save through both wizard interfaces', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement: () => new Element()};
  try {
    const registry = createWizardWidgetRegistry([...wizardWidgetAdapters, wizardSelectAdapter]);
    const source = initialConfig();
    const devices = [{name:'ModeDevice',rooms:['Küche'],readings:{mode:'eco'},sets:'mode:auto,eco,boost'}];
    for (const freeform of [false, true]) {
      for (const magic of [false, true]) {
        let saved, previewConfig;
        const root = new Element();
        new Schema5SetupWizard({root,registry,freeformSupported:true,
          controller:{snapshot:() => ({live:source,draft:null,token:'token'}),
            saveDraft:async config => {saved = config; return {draft:config};}},
          client:{jsonlist:async () => devices,uploadMagicBackground:async () => `media/${'a'.repeat(32)}.jpg`},
          createSettingsPreview:({onStatus}) => ({element:new Element(),
            update:config => {previewConfig = structuredClone(config); onStatus?.('updated');},
            close:() => {}}),
          onClose:() => {}});
        const action = label => {
          const item = root.children[4].children.find(node => node.textContent === label);
          assert.ok(item, `missing ${label}`);
          return item.fire('click');
        };
        if (freeform) {
          const layout = root.children[3].children[3].children[0];
          layout.value = 'freeform'; layout.fire('change');
        }
        if (magic) {
          await action('Magic - auf gut Glück');
          if (freeform) await action('Als Entwurf übernehmen');
        } else {
          await action('Räume und Geräte auswählen');
          action('Weiter');
          await action(freeform ? 'Vorschläge prüfen' : 'Zusammenfassung');
          if (freeform) {
            assert.ok(previewConfig.pages.some(page => page.widgets.some(widget => widget.type === 'fhem-select')),
              'guided preview includes the registered adapter');
            action('Layoutdichte wählen');
            action('Zur Zusammenfassung');
          }
          await action('Als Entwurf übernehmen');
        }
        assert.ok(saved, `${magic ? 'Magic' : 'Guided'} saves`);
        assert.ok(saved.pages.some(page => page.widgets.some(widget =>
          widget.type === 'fhem-select' && widget.command === 'mode')));
        if (freeform) assert.deepEqual(saved, magic ? withMagicBackground(previewConfig) : previewConfig);
      }
    }
  } finally { globalThis.document = previous; }
});

test('guided and magic can opt into a valid freeform draft for a selected device', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement: () => new Element()};
  try {
    const config = initialConfig();
    const original = structuredClone(config);
    const devices = [{name:'Lamp',type:'Shelly',rooms:['Küche'],
      readings:{state:'off'},sets:'on:noArg off:noArg'}];
    let saved;
    let fail = false;
    let holdSave = false, releaseSave;
    const controller = {
      snapshot: () => ({live:config,draft:null,token:'token'}),
      saveDraft: async draft => {
        if (fail) throw new Error('Antwort verloren');
        if (holdSave) await new Promise(resolve => { releaseSave = resolve; });
        saved = draft;
        return {draft};
      },
    };
    let uploads = 0;
    let preview;
    const launch = (previewAvailable = true) => {
      const root = new Element();
      new Schema5SetupWizard({root,controller,freeformSupported:true,client:{
        jsonlist: async () => devices,
        uploadMagicBackground: async () => { uploads++; return `media/${'a'.repeat(32)}.jpg`; },
        cleanupMagicBackground: async () => {},
      },createSettingsPreview: previewAvailable ? ({pageId, onStatus}) => {
        assert.ok(pageId === 'start' || pageId === 'setup-2');
        preview = {element:new Element(), updates:[], closed:false, onStatus,
          update: (candidate, preset, dimensions) => {
            preview.updates.push({candidate, preset, dimensions});
            onStatus?.('updated');
          },
          close: () => { preview.closed = true; }};
        return preview;
      } : undefined,onClose: () => {}});
      return root;
    };
    const action = (root, label) => {
      const item = root.children[4].children.find(node => node.textContent === label);
      assert.ok(item, `missing ${label}`);
      return item.fire('click');
    };
    const configure = root => {
      const content = root.children[3];
      const layout = content.children[3].children[0];
      const target = content.children[4].children[0];
      const rotation = content.children[7]?.children[1];
      const theme = content.children[5].children[0];
      assert.equal(target.disabled, true);
      assert.equal(content.children.some(child => child.textContent?.includes('Layoutdichte')), false,
        'density is not asked twice');
      layout.value = 'freeform'; layout.fire('change');
      assert.equal(target.disabled, false);
      target.value = 'desktop'; target.fire('change');
      if (rotation) assert.equal(rotation.hidden, true);
      target.value = 'phone'; target.fire('change');
      if (rotation) assert.equal(rotation.hidden, false);
      theme.value = 'light'; theme.fire('change');
    };
    const verify = (width = 390) => {
      assert.equal(saved.schemaVersion, 6);
      assert.equal(saved.pages[0].layoutMode, 'freeform');
      assert.equal(saved.pages[0].canvas.width, width);
      assert.equal(saved.pages[0].canvas.snapGrid, 20);
      for (const rect of [saved.pages[0].navigationRect, ...saved.pages[0].widgets.map(widget => widget.rect)]) {
        assert.ok([rect.x, rect.y, rect.w, rect.h].every(value => value % 20 === 0),
          'wizard navigation and widgets use the 20-pixel base grid');
      }
      assert.equal(saved.theme, 'light');
      assert.equal(saved.pages[0].widgets[0].type, 'fhem-switch');
      assert.ok(saved.pages[0].widgets[0].rect);
      assert.deepEqual(config, original);
      const validation = spawnSync('perl', ['-e', `
        use strict; use warnings; use JSON::PP;
        require './FHEM/01_FHEMCMS.pm';
        local $/; my $config = JSON::PP->new->utf8->decode(<STDIN>);
        my $error = FHEMCMS_ValidateConfig($config, 6);
        if (defined $error) { print STDERR $error; exit 1; }
      `], {input:JSON.stringify(saved),encoding:'utf8'});
      assert.equal(validation.status, 0, validation.stderr);
    };
    let root = launch();
    configure(root);
    await action(root, 'Räume und Geräte auswählen');
    action(root, 'Zurück');
    assert.equal(root.children[3].children[5].children[0].value, 'light',
      'theme remains selected when returning to the welcome screen');
    await action(root, 'Räume und Geräte auswählen');
    action(root, 'Weiter');
    await action(root, 'Vorschläge prüfen');
    assert.equal(saved, undefined);
    assert.equal(root.children[0].textContent, 'Highlights auswählen');
    assert.equal(preview.updates.length, 1);
    assert.deepEqual(preview.updates[0].dimensions, {width:390,height:844,type:'mobile'});
    const highlightsNext = root.children[4].children.find(node => node.textContent === 'Layoutdichte wählen');
    preview.onStatus('loading');
    assert.equal(highlightsNext.disabled, false, 'density correction stays reachable while preview is loading');
    preview.onStatus('error');
    assert.equal(highlightsNext.disabled, false, 'density correction stays reachable after a preview error');
    preview.onStatus('updated');
    action(root, 'Layoutdichte wählen');
    assert.equal(root.children[0].textContent, 'Layoutdichte');
    const densityNext = root.children[4].children.find(node => node.textContent === 'Zur Zusammenfassung');
    preview.onStatus('loading');
    assert.equal(densityNext.disabled, true, 'density cannot advance while preview is loading');
    preview.onStatus('error');
    assert.equal(densityNext.disabled, true, 'density cannot advance after a preview error');
    preview.onStatus('updated');
    const densityLabel = root.children[3].children.find(child => child.textContent === 'Layoutdichte ');
    const density = densityLabel.children[0];
    assert.equal(density.value, 'comfortable');
    assert.equal(preview.updates.at(-1).candidate.pages[0].widgets[0].rect.h, 140,
      'density change updates actual preview geometry');
    density.value = 'compact'; density.fire('change');
    assert.equal(preview.updates.at(-1).candidate.pages[0].widgets[0].rect.h, 120,
      'switching back restores compact preview geometry');
    action(root, 'Zurück');
    assert.equal(root.children[0].textContent, 'Highlights auswählen');
    action(root, 'Layoutdichte wählen');
    assert.equal(root.children[3].children.find(child => child.textContent === 'Layoutdichte ').children[0].value,
      'compact', 'density is retained on backward and forward navigation');
    action(root, 'Zur Zusammenfassung');
    assert.equal(root.children[0].textContent, 'Zusammenfassung');
    const summaryRotation = root.children[3].children.find(child => child.className === 'cms-button cms-wizard-rotate');
    summaryRotation.fire('click');
    assert.deepEqual(preview.updates.at(-1).dimensions, {width:844,height:390,type:'mobile'});
    assert.match(root.children[3].children.find(child => child.className === 'cms-setup-wizard-overview').textContent,
      /Querformat \(844 × 390\)/, 'rotation also updates the visible summary');
    summaryRotation.fire('click');
    const overview = root.children[3].children.find(child => child.className === 'cms-setup-wizard-overview');
    assert.equal(overview.attributes['aria-live'], 'polite');
    assert.match(overview.textContent, /1 ausgewählte Seite · Smartphone · Hochformat \(390 × 844\) · Hell/);
    const section = root.children[3].children.find(child => child.className === 'cms-setup-wizard-page');
    const pageCheck = section.children[0].children[0];
    pageCheck.checked = false; pageCheck.fire('change');
    assert.match(overview.textContent, /^0 ausgewählte Seiten/);
    pageCheck.checked = true; pageCheck.fire('change');
    assert.match(overview.textContent, /^1 ausgewählte Seite/);
    const widgetCheck = section.children.at(-1).children[0].children[0];
    widgetCheck.checked = false; widgetCheck.fire('change');
    assert.equal(preview.updates.at(-1).candidate.pages[0].widgets.length, 0);
    action(root, 'Zurück');
    action(root, 'Zurück');
    action(root, 'Zurück');
    assert.match(root.children[0].textContent, /Geräte in/);
    assert.equal(preview.updates.at(-1).candidate.pages[0].widgets.length, 0,
      'provisional preview retains a previously excluded highlight');
    await action(root, 'Vorschläge prüfen');
    const restoredSection = root.children[3].children.find(child => child.className === 'cms-setup-wizard-page');
    const restoredWidget = restoredSection.children.at(-1).children[0].children[0];
    assert.equal(restoredWidget.checked, false);
    restoredWidget.checked = true; restoredWidget.fire('change');
    action(root, 'Layoutdichte wählen');
    action(root, 'Zur Zusammenfassung');
    const previewConfig = preview.updates.at(-1).candidate;
    holdSave = true;
    const pendingSave = action(root, 'Als Entwurf übernehmen');
    const saveButton = root.children[4].children.find(node => node.textContent === 'Als Entwurf übernehmen');
    preview.onStatus('updated');
    assert.equal(saveButton.disabled, true, 'late preview status cannot re-enable saving while a write is pending');
    releaseSave();
    await pendingSave;
    holdSave = false;
    verify();
    assert.equal(saved.pages[0].widgets[0].rect.h, 120, 'compact density changes saved widget geometry');
    assert.deepEqual(saved, previewConfig);
    assert.equal(preview.closed, true);
    saved = undefined;
    root = launch();
    configure(root);
    const tablet = root.children[3].children[4].children[0];
    tablet.value = 'tablet';
    tablet.fire('change');
    const tabletRotation = root.children[3].children[7].children[1];
    tabletRotation.fire('click');
    await action(root, 'Räume und Geräte auswählen');
    action(root, 'Weiter');
    await action(root, 'Vorschläge prüfen');
    assert.deepEqual(preview.updates[0].dimensions, {width:768,height:1024,type:'tablet'});
    assert.match(root.children[3].children.find(child => child.className === 'cms-setup-wizard-overview').textContent,
      /Tablet · Hochformat \(768 × 1024\) · Hell/);
    action(root, 'Layoutdichte wählen');
    action(root, 'Zur Zusammenfassung');
    const rotatedPreview = preview.updates[0].candidate;
    await action(root, 'Als Entwurf übernehmen');
    verify(768);
    assert.equal(saved.pages[0].canvas.height, 1024);
    assert.deepEqual(saved, rotatedPreview);
    saved = undefined;
    root = launch();
    configure(root);
    const largeTablet = root.children[3].children[4].children[0];
    largeTablet.value = 'tablet-large';
    largeTablet.fire('change');
    root.children[3].children[7].children[1].fire('click');
    await action(root, 'Räume und Geräte auswählen');
    action(root, 'Weiter');
    await action(root, 'Vorschläge prüfen');
    assert.deepEqual(preview.updates[0].dimensions, {width:800,height:1280,type:'tablet'});
    assert.match(root.children[3].children.find(child => child.className === 'cms-setup-wizard-overview').textContent,
      /Tablet groß · Hochformat \(800 × 1280\) · Hell/);
    action(root, 'Layoutdichte wählen');
    action(root, 'Zur Zusammenfassung');
    const largeTabletPreview = preview.updates[0].candidate;
    await action(root, 'Als Entwurf übernehmen');
    verify(800);
    assert.equal(saved.pages[0].canvas.height, 1280);
    assert.deepEqual(saved, largeTabletPreview);
    saved = undefined;
    root = launch();
    configure(root, true);
    const rotation = root.children[3].children[7].children[1];
    devices.push({name:'OtherLamp',type:'Shelly',rooms:['Bad'],
      readings:{state:'off'},sets:'on:noArg off:noArg'});
    const guidedRoot = launch();
    configure(guidedRoot);
    await action(guidedRoot, 'Räume und Geräte auswählen');
    action(guidedRoot, 'Weiter');
    action(guidedRoot, 'Nächster Raum');
    await action(guidedRoot, 'Vorschläge prüfen');
    action(guidedRoot, 'Layoutdichte wählen');
    action(guidedRoot, 'Zur Zusammenfassung');
    const guidedPage = guidedRoot.children[3].children.find(child => child.textContent === 'Vorschauseite ').children[0];
    const firstGuidedPreview = preview;
    guidedPage.value = guidedPage.children.find(option => option.value !== firstGuidedPreview.updates[0].candidate.pages[0].id).value;
    guidedPage.fire('change');
    const guidedSave = guidedRoot.children[4].children.find(node => node.textContent === 'Als Entwurf übernehmen');
    preview.onStatus('loading');
    firstGuidedPreview.onStatus('updated');
    assert.equal(guidedSave.disabled, true, 'a closed guided page preview cannot enable saving');
    preview.onStatus('error');
    firstGuidedPreview.onStatus('updated');
    assert.equal(guidedSave.disabled, true, 'a closed guided page preview cannot hide a new preview error');
    preview.onStatus('updated');
    assert.equal(guidedSave.disabled, false);
    action(guidedRoot, 'Abbrechen');
    rotation.fire('click');
    await action(root, 'Magic - auf gut Glück');
    assert.equal(saved, undefined, 'magic preview does not save');
    const magicDimensions = structuredClone(preview.updates.at(-1).dimensions);
    root.children[3].children.find(child => child.className === 'cms-button cms-wizard-rotate').fire('click');
    assert.deepEqual(preview.updates.at(-1).dimensions,
      {...magicDimensions,width:magicDimensions.height,height:magicDimensions.width});
    root.children[3].children.find(child => child.className === 'cms-button cms-wizard-rotate').fire('click');
    assert.deepEqual(preview.updates.at(-1).dimensions, magicDimensions);
    const pageChoice = root.children[3].children.find(child => child.textContent === 'Vorschauseite ').children[0];
    const chosenPage = pageChoice.children.find(option => option.value !== 'start').value;
    const firstPagePreview = preview;
    pageChoice.value = chosenPage;
    pageChoice.fire('change');
    const magicSave = root.children[4].children.find(node => node.textContent === 'Als Entwurf übernehmen');
    preview.onStatus('loading');
    firstPagePreview.onStatus('updated');
    assert.equal(magicSave.disabled, true, 'a closed page preview cannot enable saving while its replacement loads');
    preview.onStatus('error');
    firstPagePreview.onStatus('updated');
    assert.equal(magicSave.disabled, true, 'a closed magic page preview cannot hide a new preview error');
    preview.onStatus('updated');
    assert.equal(magicSave.disabled, false);
    const magicDensity = root.children[3].children.find(child => child.textContent === 'Layoutdichte ').children[0];
    const priorPreview = preview;
    magicDensity.value = 'comfortable'; magicDensity.fire('change');
    assert.equal(priorPreview.closed, true, 'changing density releases the previous magic preview');
    assert.equal(preview.updates[0].candidate.pages.find(page => page.id === chosenPage).widgets[0].rect.h, 140);
    assert.equal(root.children[3].children.find(child => child.textContent === 'Vorschauseite ').children[0].value,
      chosenPage, 'density change retains the selected preview page');
    assert.equal(preview.updates[0].candidate.pages[0].widgets[0].rect.h, 140);
    const revisedDensity = root.children[3].children.find(child => child.textContent === 'Layoutdichte ').children[0];
    revisedDensity.value = 'compact'; revisedDensity.fire('change');
    assert.equal(preview.updates[0].candidate.pages[0].widgets[0].rect.h, 120);
    const currentMagicSave = root.children[4].children.find(node => node.textContent === 'Als Entwurf übernehmen');
    preview.onStatus('loading');
    priorPreview.onStatus('updated');
    assert.equal(currentMagicSave.disabled, true, 'an earlier density preview cannot enable saving');
    preview.onStatus('error');
    assert.equal(currentMagicSave.disabled, true, 'magic cannot save if preview fails');
    preview.onStatus('updated');
    assert.equal(currentMagicSave.disabled, false, 'magic can save after the preview rendered');
    const magicPreview = preview.updates.at(-1).candidate;
    await action(root, 'Als Entwurf übernehmen');
    verify(844);
    assert.deepEqual(saved, withMagicBackground(magicPreview));
    assert.equal(saved.pages[0].widgets[0].rect.h, 120, 'magic uses the same compact layout');
    assert.ok(saved.pages[0].canvas.height >= 390);
    assert.equal(uploads, 1, 'freeform Magic uploads its standard background only when saving');
    devices.pop();
    saved = undefined;
    root = launch(false);
    configure(root);
    await action(root, 'Magic - auf gut Glück');
    assert.ok(root.children[3].children.some(child => child.textContent?.includes('Vorschau-Dienst ist nicht verfügbar')));
    assert.equal(root.children[4].children.find(node => node.textContent === 'Als Entwurf übernehmen').disabled, true,
      'missing preview service prevents confirmation');
    assert.equal(saved, undefined);
    root = launch();
    configure(root);
    await action(root, 'Magic - auf gut Glück');
    action(root, 'Abbrechen');
    assert.equal(preview.closed, true, 'cancelling magic preview frees its resources');
    assert.equal(saved, undefined, 'cancelling magic preview does not save');
    fail = true;
    root = launch();
    configure(root);
    await action(root, 'Magic - auf gut Glück');
    await action(root, 'Als Entwurf übernehmen');
    assert.equal(saved, undefined);
    assert.equal(uploads, 2, 'an uncertain save runs the existing background cleanup path');
    assert.match(root.children[2].textContent, /Speichern nicht bestätigt/);
  } finally {
    globalThis.document = previous;
  }
});

test('magic saves exactly one draft without preview or publication and handles failure explicitly', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = { createElement: () => new Element() };
  try {
    const config = initialConfig();
    const devices = [{ name: 'Lamp', type: 'Shelly', rooms: ['Wohnzimmer'],
      readings: { state: 'off' }, sets: 'on:noArg off:noArg' }];
    let saves = 0;
    let uploads = 0;
    let releases = 0;
    const background = `media/${'a'.repeat(32)}.jpg`;
    let outcome;
    let fail = false;
    let cleanups = 0;
    let snapshot = { live: config, draft: null, token: 'token' };
    const controller = {
      snapshot: () => snapshot,
      saveDraft: async (draft, token) => {
        assert.equal(token, 'token');
        saves += 1;
        if (fail) throw new Error('Antwort verloren');
        return { draft };
      },
    };
    const launch = (client = { jsonlist: async () => devices }, options = {}) => {
      const root = new Element();
      new Schema5SetupWizard({ root, controller, client: {
        uploadMagicBackground: async () => { uploads += 1; return background; },
        cleanupMagicBackground: async path => {
          assert.equal(path, background);
          cleanups += 1;
        },
        ...client,
      }, onClose: (value) => { outcome = value; }, ...options });
      return root;
    };
    const action = (root, label) => root.children[4].children.find((node) => node.textContent === label).fire('click');
    let root;
    let resolveDevices;
    root = launch({
      jsonlist: () => new Promise((resolve) => { resolveDevices = resolve; }),
      uploadMagicBackground: async () => {
        uploads += 1;
        return {path: background, cleanupToken: 'c'.repeat(32)};
      },
      releaseMagicBackground: async (path, token) => {
        assert.equal(path, background);
        assert.equal(token, 'c'.repeat(32));
        releases += 1;
      },
    });
    const magic = action(root, 'Magic - auf gut Glück');
    assert.equal(root.children[2].textContent, 'Erstelle die Oberfläche …');
    assert.equal(root.children[2].attributes['data-loading'], '');
    assert.equal(root.children[2].attributes['aria-busy'], 'true');
    resolveDevices(devices);
    await magic;
    assert.equal(saves, 1);
    assert.equal(outcome.saved, true);
    assert.equal(releases, 1, 'successful saves release the upload lease without deleting the image');
    assert.equal(outcome.state.draft.pages[0].widgets[0].type, 'fhem-switch');
    assert.ok(outcome.state.draft.pages.every((page) => page.background === background));
    assert.equal(uploads, 1, 'one image upload serves all Magic pages');
    assert.deepEqual(config, initialConfig());

    let resolveUpload, signalUpload;
    const uploadStarted = new Promise(resolve => { signalUpload = resolve; });
    root = launch({jsonlist:async () => devices,
      uploadMagicBackground:() => new Promise(resolve => {
        resolveUpload = resolve;
        signalUpload();
      })});
    const interruptedMagic = action(root, 'Magic - auf gut Glück');
    await uploadStarted;
    action(root, 'Mit leerer Startseite fortfahren');
    resolveUpload(background);
    await interruptedMagic;
    assert.equal(saves, 1, 'closing during background upload does not save the abandoned proposal');
    assert.equal(cleanups, 1, 'closing after upload cleans up the uncommitted background');

    const channel = name => ({name, parent:'Heat', type:'CUL_HM', rooms:['CUL_HM'],
      readings:{'measured-temp':'21', 'desired-temp':'20'}, sets:'desired-temp:on,off,5.0,20.0,30.0'});
    root = launch({jsonlist:async () => [...devices,
      {name:'Heat', type:'CUL_HM', rooms:['Wohnzimmer'], readings:{}, sets:''},
      channel('Heat_A'), channel('Heat_B')]});
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /Mehrdeutige Thermostatkanäle.*geführte Einrichtung/);
    assert.equal(saves, 1, 'grid magic does not silently save a plan with ambiguous thermostat channels');
    assert.equal(uploads, 1, 'grid magic checks ambiguity before uploading a background');
    root = launch({jsonlist:async () => [...devices,
      {name:'Heat', type:'CUL_HM', rooms:['Wohnzimmer'], readings:{}, sets:''},
      {...channel('Heat_A'), rooms:['Schlafzimmer']}],
      logReadings:async () => ({source:'filelog', readings:[]})});
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /abweichende Raumzuordnungen.*geführte Einrichtung/);
    assert.equal(saves, 1, 'grid magic does not silently save a plan with a room conflict');
    assert.equal(uploads, 1, 'room conflicts are checked before uploading a background');

    root = launch(undefined, { fitNavigation: () => { throw new Error('Messung fehlgeschlagen'); } });
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /Entwurf konnte nicht vorbereitet werden.*Messung fehlgeschlagen/);
    assert.equal(saves, 1, 'failed layout preparation does not save a draft');
    assert.equal(uploads, 1, 'failed layout preparation does not upload a background');

    root = launch({ jsonlist: async () => devices,
      uploadMagicBackground: async () => { throw new Error('Hintergrund konnte nicht geladen werden'); } });
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /Entwurf konnte nicht vorbereitet werden.*Hintergrund/);
    assert.equal(saves, 1, 'failed background preparation does not save a draft');

    root = launch({ jsonlist: async () => [] });
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /Keine geeigneten/);
    assert.equal(saves, 1);

    root = launch({ jsonlist: async () => { throw new Error('Zugriff verweigert'); } });
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /Zugriff verweigert/);
    assert.equal(saves, 1);

    fail = true;
    root = launch();
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /Speichern nicht bestätigt/);
    assert.equal(cleanups, 2, 'failed Wizard save cleans up its uncommitted background');
    assert.deepEqual(root.children[4].children.map((node) => node.textContent), ['Abbrechen und Zustand erneut laden']);
    action(root, 'Abbrechen und Zustand erneut laden');
    assert.equal(outcome.requiresReload, true);
    assert.equal(saves, 2);

    root = launch({ jsonlist: async () => devices,
      cleanupMagicBackground: async () => { throw new Error('Berechtigung fehlt'); } });
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /Magic-Hintergrund blieb möglicherweise bestehen: Berechtigung fehlt/,
      'cleanup failures are surfaced instead of silently hiding a possible orphan');
    assert.equal(saves, 3);

    fail = false;
    root = launch({ jsonlist: async () => {
      snapshot = { ...snapshot, token: 'changed' };
      return devices;
    } });
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /Konfigurationsstand hat sich geändert/);
    assert.equal(saves, 3);

    snapshot = { ...snapshot, token: 'token' };
    const checked = [];
    const temperatureDevices = [
      { name: 'Valid', type: 'CUL_HM', rooms: ['Wohnzimmer', 'Küche'], readings: { temperature: '21' } },
      { name: 'NewType', type: 'Other', rooms: ['Wohnzimmer'], readings: { temperature: '19' } },
      { name: 'System', type: 'notify', rooms: ['Wohnzimmer'], readings: { temperature: '19' } },
      { name: 'Hidden', type: 'Other', rooms: ['hidden'], readings: { temperature: '18' } },
      { name: 'Unassigned', type: 'Other', rooms: [], readings: { temperature: '18' } },
      { name: 'UnrelatedChild', type: 'Other', parent: 'NewType', rooms: [], readings: { temperature: '18' } },
      { name: 'Heat', type: 'CUL_HM', rooms: ['Wohnzimmer'],
        readings: { 'measured-temp': '21', 'desired-temp': '20' }, sets: '' },
      { name: 'Heat_Climate', parent: 'Heat', type: 'CUL_HM', rooms: ['CUL_HM'],
        readings: { 'measured-temp': '21', 'desired-temp': '20' },
        sets: 'desired-temp:on,off,5.0,20.0,30.0' },
      { name: 'Empty', type: 'CUL_HM', rooms: ['Wohnzimmer'], readings: { temperature: '' } },
      { name: 'Missing', type: 'CUL_HM', rooms: ['Wohnzimmer'], readings: { 'desired-temp': '21' } },
    ];
    const probeClient = {
      jsonlist: async () => temperatureDevices,
      logReadings: async name => {
        checked.push(name);
        return { source: 'dblog', readings: [] };
      },
      history: async () => { throw new Error('No series downloads permitted'); },
    };
    root = launch(probeClient);
    await action(root, 'Magic - auf gut Glück');
    assert.deepEqual(checked.sort(), ['Heat_Climate', 'NewType', 'Valid'],
      'query only resolved devices once, including a thermostat channel outside visible rooms');
    assert.equal(saves, 4);
    assert.ok(outcome.state.draft.pages.every(page =>
      page.widgets.every(widget => widget.type !== 'fhem-chart')),
    'no chart for a device without stored temperature records');

    root = launch({ ...probeClient,
      logReadings: async () => { throw new Error('DbLog-Zeitlimit'); } });
    await action(root, 'Magic - auf gut Glück');
    assert.match(root.children[2].textContent, /Magic konnte nicht vorbereitet werden.*DbLog-Zeitlimit/);
    assert.equal(saves, 4, 'real query errors still prevent automatic save');

    const populated = initialConfig();
    populated.pages[0].background = `media/${'b'.repeat(32)}.png`;
    populated.pages[0].widgets = [{id:'existing',type:'fhem-value',device:'Old',reading:'state',
      grid:{col:5,row:12,w:4,h:2}}];
    const originalPage = structuredClone(populated.pages[0]);
    const originalNavigation = structuredClone(populated.navigation);
    snapshot = {live:populated,draft:null,token:'token'};
    root = launch();
    await action(root, 'Magic - auf gut Glück');
    const draft = outcome.state.draft;
    assert.deepEqual(draft.pages.find(page => page.id === 'start'), originalPage,
      'Magic does not rearrange or overwrite the background of an existing page');
    assert.equal(draft.navigation.orientation, originalNavigation.orientation,
      'Magic does not change the existing navigation orientation');
    assert.deepEqual(draft.navigation.grid, originalNavigation.grid,
      'Magic does not change the existing navigation position');
    assert.deepEqual(populated.pages[0], originalPage, 'Magic does not mutate live');
  } finally {
    globalThis.document = previous;
  }
});

test('guided save disables navigation until the pending write is confirmed', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { if (!this.disabled) return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const root = new Element();
    let resolveSave, outcome;
    new Schema5SetupWizard({root,controller:{
      snapshot:() => ({live:initialConfig(),draft:null,token:'token'}),
      saveDraft:() => new Promise(resolve => {resolveSave = resolve;}),
    },client:{jsonlist:async () => [{name:'Lamp',rooms:['A'],readings:{state:'off'},
      sets:'on:noArg off:noArg'}]},onClose:value => {outcome = value;}});
    const action = label => root.children[4].children.find(node => node.textContent === label).fire('click');
    await action('Räume und Geräte auswählen');
    action('Weiter');
    await action('Zusammenfassung');
    const pending = action('Als Entwurf übernehmen');
    assert.ok(root.children[4].children.every(node => node.disabled), 'all footer actions are disabled');
    assert.equal(root.children[3].inert, true, 'the proposal cannot be changed while it is being saved');
    action('Zurück');
    action('Abbrechen');
    assert.equal(root.children[0].textContent, 'Zusammenfassung');
    assert.equal(outcome, undefined);
    resolveSave({draft:initialConfig()});
    await pending;
    assert.equal(outcome.saved, true);
  } finally { globalThis.document = previous; }
});

test('grid magic uploads a background only when a generated page needs one', async () => {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.attributes = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    fire(name) { return this.listeners[name]?.(); }
  }
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const config = initialConfig();
    config.pages[0].background = `media/${'b'.repeat(32)}.png`;
    let saved, uploads = 0;
    const lamp = (name, room) => ({name, rooms:[room], readings:{state:'off'}, sets:'on:noArg off:noArg'});
    const run = async devices => {
      const root = new Element();
      new Schema5SetupWizard({root, controller:{
        snapshot:() => ({live:config,draft:null,token:'token'}),
        saveDraft:async draft => {saved = draft; return {draft};},
      }, client:{
        jsonlist:async () => devices,
        uploadMagicBackground:async () => {uploads++; return `media/${'a'.repeat(32)}.jpg`;},
      }, onClose:() => {}});
      await root.children[4].children.find(node => node.textContent === 'Magic - auf gut Glück').fire('click');
    };
    await run([lamp('Lamp', 'Wohnzimmer')]);
    assert.equal(uploads, 0);
    assert.equal(saved.pages.length, 1);
    assert.equal(saved.pages[0].background, config.pages[0].background);
    assert.equal(saved.pages[0].widgets[0].type, 'fhem-switch');
    await run([lamp('Lamp', 'Wohnzimmer'), lamp('Kitchen', 'Küche')]);
    assert.equal(uploads, 1, 'one upload is shared by the pages requiring a background');
    assert.equal(saved.pages[0].background, config.pages[0].background);
    assert.equal(saved.pages[1].background, `media/${'a'.repeat(32)}.jpg`);
  } finally { globalThis.document = previous; }
});

test('setup wizard only offers automatic startup for the untouched initial configuration', () => {
  const config = {
    schemaVersion: 5,
    theme: 'dark',
    settings: { layoutMode: 'grid', gridColumns: 12 },
    navigation: { orientation: 'horizontal', grid: { col: 1, row: 1, w: 12, h: 1 } },
    pages: [{ id: 'start', title: 'Start', widgets: [] }],
  };
  assert.equal(isSchema5InitialSetup(config), true);
  assert.equal(isSchema5InitialSetup({ ...config, theme: 'liquid-glass' }), true);
  assert.equal(isSchema5InitialSetup({ ...config, theme: 'liquid-glass',
    pages: [{ ...config.pages[0], widgets: [{ id: 'x' }] }] }), false);
  assert.equal(isSchema5InitialSetup({ ...config, pages: [{ ...config.pages[0], widgets: [{ id: 'x' }] }] }), false);
  assert.equal(isSchema5InitialSetup({ ...config, theme: 'light' }), false);
});

test('setup wizard appends pages, read-only widgets and explicit navigation entries without changing existing content', () => {
  const config = {
    schemaVersion: 5,
    theme: 'dark',
    settings: { layoutMode: 'grid', gridColumns: 12 },
    navigation: {
      orientation: 'horizontal',
      grid: { col: 1, row: 1, w: 12, h: 1 },
      items: [{ page: 'start', label: 'Home' }],
    },
    pages: [{ id: 'start', title: 'Start', widgets: [] }],
  };
  const result = buildSchema5SetupConfig(config, [{
    room: 'Wohnzimmer',
    title: 'Wohnzimmer',
    included: true,
    widgets: [{
      device: 'LivingSensor',
      reading: 'temperature',
      title: 'LivingSensor — Temperatur',
      unit: '°C',
      included: true,
    }],
  }]);
  assert.equal(config.pages.length, 1, 'source config remains unchanged');
  assert.deepEqual(result.pages[0], config.pages[0], 'existing page remains unchanged');
  assert.equal(result.pages[1].title, 'Wohnzimmer');
  assert.deepEqual(result.pages[1].widgets[0], {
    id: result.pages[1].widgets[0].id,
    type: 'fhem-value',
    device: 'LivingSensor',
    reading: 'temperature',
    title: 'LivingSensor — Temperatur',
    unit: '°C',
    grid: { col: 1, row: 2, w: 4, h: 2 },
  });
  assert.deepEqual(result.navigation.items, [
    { page: 'start', label: 'Home' },
    { page: result.pages[1].id },
  ]);
});

test('setup wizard rejects unresolved names and leaves skipped pages out', () => {
  const config = {
    settings: { gridColumns: 12 },
    navigation: { grid: { row: 1, h: 1 } },
    pages: [{ id: 'start', title: 'Start', widgets: [] }],
  };
  const plan = (title, included = true) => ({ room: title, title, included, widgets: [] });
  assert.throws(() => buildSchema5SetupConfig(config, [plan('start')]), /bereits vergeben/);
  assert.throws(() => buildSchema5SetupConfig(config, [plan('   ')]), /Seitentitel/);
  const result = buildSchema5SetupConfig(config, [plan('Ausgelassen', false), plan('Wohnzimmer')]);
  assert.equal(result.pages.length, 2);
  assert.equal(result.pages[1].title, 'Wohnzimmer');
});
