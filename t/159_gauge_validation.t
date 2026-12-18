use strict;
use warnings;
use JSON::PP ();
use Test::More;
use File::Temp qw(tempdir);
use File::Path qw(make_path);

our (%attr, %defs);
sub Log3 { return; }
require './FHEM/01_FHEMCMS.pm';

local $defs{Receiver} = {TYPE => 'ENIGMA2', URL => 'http://user:secret@receiver.local:81/',
    READINGS => {servicereference => {VAL => '1:0:19:283D:3FB:1:C00000:0:0:0:'}}};
is_deeply(FHEMCMS_SatStreamSource('Receiver'), {host => 'receiver.local', port => 8002,
    reference => '1:0:19:283D:3FB:1:C00000:0:0:0:'}, 'stream target comes only from receiver internals');
is(FHEMCMS_SatStreamSource('Receiver', 'original')->{port}, 8001, 'original mode uses original stream port');
ok(!defined(FHEMCMS_SatStreamSource('Receiver', 'custom')), 'rejects arbitrary stream mode');
for my $reference ('', '1:0:19:../../other:', "1:0:19:\r\nHost:bad", 'http://other/') {
    local $defs{Receiver}{READINGS}{servicereference}{VAL} = $reference;
    ok(!defined(FHEMCMS_SatStreamSource('Receiver')), 'rejects invalid receiver reference');
}
for my $url ('http://receiver.local/extra', 'http://receiver.local@other.local/path', "http://receiver.local\n/") {
    local $defs{Receiver}{URL} = $url;
    ok(!defined(FHEMCMS_SatStreamSource('Receiver')), 'rejects invalid receiver URL');
}
ok(!defined(FHEMCMS_SatStreamSource('bad;device')), 'rejects invalid receiver name');

my $json = JSON::PP->new->canonical;
my $widget = {id => 'gauge', type => 'fhem-gauge', device => 'Sensor', reading => 'temperature',
    style => 'semicircle', min => -10, max => 50, colorStart => '#0a84ff', colorEnd => '#30d158',
    unit => 'C', grid => {col => 1, row => 2, w => 4, h => 4}};
for my $schema (5, 6, 7) {
    my $config = {schemaVersion => $schema, settings => {layoutMode => 'grid', gridColumns => 12},
        navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
        pages => [{id => 'start', title => 'Start', widgets => [$json->decode($json->encode($widget))]}]};
    is(FHEMCMS_ValidateConfig($config, $schema), undef, "schema $schema accepts gauge");
    for my $newWidget (
        {id => 'receiver', type => 'sat-receiver', device => 'LR_SAT',
            grid => {col => 1, row => 2, w => 6, h => 6}},
        {id => 'batteries', type => 'battery-overview', layout => 'tiles', decimals => 1,
            hiddenItems => [{device => 'Window', reading => ''}], grid => {col => 1, row => 2, w => 4, h => 4}},
        {id => 'groups', type => 'reading-group', topic => 'temperature', layout => 'tiles',
            showGraphs => JSON::PP::true, showSwitches => JSON::PP::false, showReadingNames => JSON::PP::false,
            hiddenItems => [{device => 'Room', reading => ''},
                {device => 'Room', reading => 'humidity'}], grid => {col => 1, row => 2, w => 4, h => 4}},
        {id => 'switches', type => 'reading-group', topic => 'switches', layout => 'table',
            showGraphs => JSON::PP::false, grid => {col => 1, row => 2, w => 4, h => 4}},
        {id => 'lights', type => 'reading-group', topic => 'lights', layout => 'tiles',
            showGraphs => JSON::PP::false, grid => {col => 1, row => 2, w => 4, h => 4}},
        {id => 'fhem-group', type => 'reading-group', topic => 'fhem-group', groupName => 'Schalter', layout => 'table',
            showGraphs => JSON::PP::false, grid => {col => 1, row => 2, w => 4, h => 4}},
    ) {
        my $groupConfig = $json->decode($json->encode($config));
        $groupConfig->{pages}[0]{widgets} = [$newWidget];
        is(FHEMCMS_ValidateConfig($groupConfig, $schema), undef, "schema $schema accepts $newWidget->{type}");
        if ($newWidget->{type} eq 'sat-receiver') {
            for my $device ('', 'bad;device', "bad\ndevice") {
                my $bad = $json->decode($json->encode($groupConfig));
                $bad->{pages}[0]{widgets}[0]{device} = $device;
                ok(defined(FHEMCMS_ValidateConfig($bad, $schema)), "schema $schema rejects invalid receiver device");
            }
            for my $mode ('transcoded', 'original') {
                my $withMode = $json->decode($json->encode($groupConfig));
                $withMode->{pages}[0]{widgets}[0]{streamMode} = $mode;
                is(FHEMCMS_ValidateConfig($withMode, $schema), undef, "schema $schema accepts $mode stream mode");
            }
            my $badMode = $json->decode($json->encode($groupConfig));
            $badMode->{pages}[0]{widgets}[0]{streamMode} = 'other';
            ok(defined(FHEMCMS_ValidateConfig($badMode, $schema)), "schema $schema rejects invalid stream mode");
        }
        if ($newWidget->{type} eq 'battery-overview') {
            for my $field ([layout => 'cards'], [decimals => 4],
                [hiddenItems => [{device => 'Window', reading => 'battery'}]]) {
                my $bad = $json->decode($json->encode($groupConfig));
                $bad->{pages}[0]{widgets}[0]{$field->[0]} = $field->[1];
                ok(defined(FHEMCMS_ValidateConfig($bad, $schema)), "schema $schema rejects invalid battery $field->[0]");
            }
        }
        if ($newWidget->{type} eq 'reading-group') {
            for my $field ([topic => 'other'], [layout => 'other'], [showGraphs => 'yes'],
                [showSwitches => 'yes'], [showRoom => 'yes'], [showReadingNames => 'yes'], [decimals => 4]) {
                my $bad = $json->decode($json->encode($groupConfig));
                $bad->{pages}[0]{widgets}[0]{$field->[0]} = $field->[1];
                ok(defined(FHEMCMS_ValidateConfig($bad, $schema)), "schema $schema rejects invalid $field->[0]");
            }
            my $generic = $json->decode($json->encode($groupConfig));
            $generic->{pages}[0]{widgets}[0]{topic} = 'fhem-group';
            $generic->{pages}[0]{widgets}[0]{groupName} = 'Schalter';
            for my $groupName ('', "bad\nname", 'x' x 65) {
                my $bad = $json->decode($json->encode($generic));
                $bad->{pages}[0]{widgets}[0]{groupName} = $groupName;
                ok(defined(FHEMCMS_ValidateConfig($bad, $schema)), "schema $schema rejects invalid FHEM group name");
            }
            for my $hiddenItems (
                [{device => 'bad;device', reading => ''}],
                [{device => 'Room', reading => 'bad;reading'}],
                [{device => 'Room', reading => ''}, {device => 'Room', reading => ''}],
                [{device => 'Room', reading => 'temperature', extra => 1}],
            ) {
                my $bad = $json->decode($json->encode($groupConfig));
                $bad->{pages}[0]{widgets}[0]{hiddenItems} = $hiddenItems;
                ok(defined(FHEMCMS_ValidateConfig($bad, $schema)), "schema $schema rejects invalid hidden group values");
            }
        }
    }
    my $slider = {id => 'slider', type => 'fhem-slider', device => 'SolaxWR', command => 'gridExportLimitWrite',
        reading => 'gridExportLimit', range => {min => 0, max => 5000, step => 1},
        grid => {col => 1, row => 2, w => 4, h => 4}};
    my $sliderConfig = $json->decode($json->encode($config));
    $sliderConfig->{pages}[0]{widgets} = [$slider];
    is(FHEMCMS_ValidateConfig($sliderConfig, $schema), undef, "schema $schema accepts manual slider range");
    $slider->{range}{step} = 0;
    ok(defined(FHEMCMS_ValidateConfig($sliderConfig, $schema)), "schema $schema rejects invalid slider range");
    for my $change (
        sub { $_[0]{min} = $_[0]{max} },
        sub { $_[0]{min} = 1000000001 },
        sub { $_[0]{max} = '50' },
        sub { $_[0]{colorStart} = '#fff' },
        sub { $_[0]{colorEnd} = 'red' },
        sub { $_[0]{style} = 'knob' },
        sub { $_[0]{reading} = "bad;reading" },
        sub { $_[0]{device} = "bad;device" },
        sub { $_[0]{unit} = "bad\nunit" },
        sub { $_[0]{command} = 'set' },
    ) {
        my $bad = $json->decode($json->encode($config));
        $change->($bad->{pages}[0]{widgets}[0]);
        ok(defined(FHEMCMS_ValidateConfig($bad, $schema)), "schema $schema rejects invalid gauge");
    }
}
my $pin = $json->decode($json->encode($widget));
delete $pin->{grid};
$pin->{rect} = {x => 20, y => 20, w => 200, h => 100};
$pin->{showOnPin} = {reading => JSON::PP::true};
$pin->{forceCard} = JSON::PP::false;
my $freeform = {schemaVersion => 6, settings => {layoutMode => 'grid', gridColumns => 12},
    navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
    pages => [{id => 'start', title => 'Start', layoutMode => 'freeform',
        canvas => {width => 800, height => 600}, renderAsPins => JSON::PP::true, widgets => [$pin]}]};
is(FHEMCMS_ValidateConfig($freeform, 6), undef, 'gauge reading is valid on floorplan pin');
$pin->{showOnPin}{command} = JSON::PP::true;
like(FHEMCMS_ValidateConfig($freeform, 6), qr/showOnPin/, 'floorplan rejects unsupported pin fields');
is(FHEMCMS_ValidateBlueprints([{name => 'Gauge', widget => $widget}]), undef, 'gauge blueprint validates');
my $groupBlueprint = {id => 'group', type => 'reading-group', topic => 'solar', layout => 'tiles',
    showGraphs => JSON::PP::true, grid => {col => 1, row => 2, w => 4, h => 4}};
is(FHEMCMS_ValidateBlueprints([{name => 'Reading Group', widget => $groupBlueprint}]), undef,
    'reading group blueprint validates');

my $root = tempdir(CLEANUP => 1);
make_path("$root/www/fhem-cms/CMS/media");
$attr{global}{modpath} = $root;
my ($error, $dataDir, $created) = FHEMCMS_CreateDataDir('CMS');
is($error, undef, 'creates isolated CMS');
is(FHEMCMS_EnsureConfig('CMS', $dataDir, $created), undef, 'initializes CMS');
my ($initial) = FHEMCMS_ReadVersion5State($dataDir);
my $draft = $json->decode($json->encode($initial->{live}));
$draft->{pages}[0]{widgets} = [$widget];
is(FHEMCMS_WriteVersion5Draft($dataDir, $draft, $initial->{token}, 1), undef, 'saves gauge draft');
my ($stored) = FHEMCMS_ReadVersion5State($dataDir);
is_deeply($stored->{draft}{pages}[0]{widgets}[0], $widget, 'gauge survives reload');
is_deeply($stored->{live}, $initial->{live}, 'saving draft leaves live untouched');
my $groupDraft = $json->decode($json->encode($stored->{draft}));
$groupDraft->{pages}[0]{widgets} = [
    {id => 'batteries', type => 'battery-overview', grid => {col => 1, row => 2, w => 4, h => 4}},
    {id => 'groups', type => 'reading-group', topic => 'solar', layout => 'table', showGraphs => JSON::PP::false,
        hiddenItems => [{device => 'PV', reading => 'energy_pv'}],
        grid => {col => 5, row => 2, w => 4, h => 4}},
];
is(FHEMCMS_WriteVersion5Draft($dataDir, $groupDraft, $stored->{token}, 1), undef, 'saves reading group draft');
my ($groupStored) = FHEMCMS_ReadVersion5State($dataDir);
is_deeply($groupStored->{draft}{pages}[0]{widgets}, $groupDraft->{pages}[0]{widgets}, 'overview widgets survive reload');
done_testing();
