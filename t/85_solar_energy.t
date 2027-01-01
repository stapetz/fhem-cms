use strict;
use warnings;
use Test::More;
use JSON::PP ();
require './FHEM/01_FHEMCMS.pm';

my $json = JSON::PP->new->canonical;
my $widget = {
    id => 'energy', type => 'fhem-solar-energy',
    readings => {pv => {device => 'PV', reading => 'power'}, soc => {device => 'Battery', reading => 'soc'}},
    sections => [{label => 'Roof', readings => {day => {device => 'Meter', reading => 'today'}}}],
    powerUnit => 'W', energyUnit => 'kWh', threshold => 10, deriveHome => JSON::PP::true,
    grid => {col => 1, row => 2, w => 12, h => 10},
};
my $config = {
    schemaVersion => 5, theme => 'liquid-glass',
    settings => {layoutMode => 'grid', gridColumns => 12},
    navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
    pages => [{id => 'start', title => 'Start', widgets => [$widget]}],
};
is(FHEMCMS_ValidateConfig($config, 5), undef, 'accepts cross-device solar energy widget');
is(FHEMCMS_ValidateBlueprints([{name => 'Solar', widget => $widget}]), undef, 'solar energy supports server-side blueprints');
for my $case (
    ['missing PV', sub { delete $_[0]{readings}{pv}; }],
    ['unsafe device', sub { $_[0]{readings}{pv}{device} = 'PV;set'; }],
    ['unsafe reading', sub { $_[0]{readings}{pv}{reading} = "bad\nreading"; }],
    ['unknown source field', sub { $_[0]{readings}{pv}{extra} = 1; }],
    ['unknown reading', sub { $_[0]{readings}{unknown} = {device => 'PV', reading => 'power'}; }],
    ['empty yield', sub { $_[0]{sections}[0]{readings} = {}; }],
    ['blank label', sub { $_[0]{sections}[0]{label} = ' '; }],
    ['long label', sub { $_[0]{sections}[0]{label} = 'x' x 65; }],
    ['control label', sub { $_[0]{sections}[0]{label} = "bad\x01"; }],
    ['too many sections', sub { $_[0]{sections} = [map { {label => 'Roof', readings => {day => {device => 'PV', reading => 'day'}}} } 1..9]; }],
    ['bad energy unit', sub { $_[0]{energyUnit} = 'MW'; }],
    ['bad power unit', sub { $_[0]{powerUnit} = 'Wh'; }],
    ['bad grid convention', sub { $_[0]{gridSign} = 'other'; }],
    ['bad grid mode', sub { $_[0]{gridMode} = 'other'; }],
    ['bad battery mode', sub { $_[0]{batteryMode} = JSON::PP::true; }],
    ['missing split grid readings', sub { $_[0]{gridMode} = 'split'; }],
    ['bad battery convention', sub { $_[0]{batterySign} = JSON::PP::true; }],
    ['negative threshold', sub { $_[0]{threshold} = -1; }],
    ['fractional threshold', sub { $_[0]{threshold} = 2.5; }],
    ['invalid derive flag', sub { $_[0]{deriveHome} = 'yes'; }],
    ['invalid home mode', sub { $_[0]{homeMode} = 'other'; }],
    ['invalid autarky flag', sub { $_[0]{showAutarky} = 'yes'; }],
    ['blank PV label', sub { $_[0]{pvLabel} = ' '; }],
    ['long PV label', sub { $_[0]{pvLabel} = 'x' x 65; }],
    ['control PV label', sub { $_[0]{pvLabel} = "bad\x01"; }],
    ['invalid PV peak', sub { $_[0]{pvPeakW} = '1000'; }],
    ['invalid PV drilldown flag', sub { $_[0]{pvExpanded} = 'yes'; }],
    ['invalid consumer drilldown flag', sub { $_[0]{consumersExpanded} = 1; }],
    ['invalid animation flag', sub { $_[0]{animationEnabled} = 'yes'; }],
    ['invalid battery peak', sub { $_[0]{batteryMaxW} = 0; }],
    ['unknown layout variant', sub { $_[0]{layoutVariant} = 'other'; }],
    ['non-string layout variant', sub { $_[0]{layoutVariant} = JSON::PP::true; }],
    ['unknown reading format', sub { $_[0]{readingFormat} = 'other'; }],
    ['non-string reading format', sub { $_[0]{readingFormat} = JSON::PP::true; }],
    ['invalid live variant switch', sub { $_[0]{liveVariantSwitch} = 'yes'; }],
    ['unknown section field', sub { $_[0]{sections}[0]{extra} = 1; }],
) {
    my ($label, $change) = @{$case};
    my $copy = $json->decode($json->encode($config));
    $change->($copy->{pages}[0]{widgets}[0]);
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), "rejects $label");
}
my $legacy_format = $json->decode($json->encode($config));
$legacy_format->{pages}[0]{widgets}[0]{pvSources} = [
    {label => 'Garage', source => {device => 'Garage', reading => 'power'}, unit => 'auto', peakW => 1000}];
$legacy_format->{pages}[0]{widgets}[0]{pvPeakW} = 2000;
$legacy_format->{pages}[0]{widgets}[0]{pvLabel} = 'Dach';
$legacy_format->{pages}[0]{widgets}[0]{homeMode} = 'balance';
$legacy_format->{pages}[0]{widgets}[0]{showAutarky} = JSON::PP::true;
is(FHEMCMS_ValidateConfig($legacy_format, 5), undef, 'accepts additional PV source');
my $split = $json->decode($json->encode($config));
my $split_widget = $split->{pages}[0]{widgets}[0];
$split_widget->{gridMode} = 'split';
$split_widget->{batteryMode} = 'split';
for my $key (qw(gridImport gridExport batteryCharge batteryDischarge)) {
    $split_widget->{readings}{$key} = {device => 'Meter', reading => $key};
    $split_widget->{powerUnits}{$key} = 'auto';
}
is(FHEMCMS_ValidateConfig($split, 5), undef, 'accepts independent split sources and units');
$split_widget->{history} = {
    enabled => JSON::PP::true, range => '7d', granularity => '1h',
    kpis => {pv_day => {device => 'Meter', reading => 'day'}},
    series => [{label => 'PV-Verlauf', source => {device => 'PV', reading => 'power'},
        color => '#22c55e', unit => 'W', sourceMode => 'auto'}],
};
is(FHEMCMS_ValidateConfig($split, 5), undef, 'accepts lazy solar history configuration');
for my $granularity (qw(auto raw 15m 1h 1d)) {
    my $copy = $json->decode($json->encode($split));
    $copy->{pages}[0]{widgets}[0]{history}{granularity} = $granularity;
    is(FHEMCMS_ValidateConfig($copy, 5), undef, "accepts solar history granularity $granularity");
}
for my $granularity (qw(hour day month minute)) {
    my $copy = $json->decode($json->encode($split));
    $copy->{pages}[0]{widgets}[0]{history}{granularity} = $granularity;
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), "rejects unsupported solar history granularity $granularity");
}
is(FHEMCMS_ValidateBlueprints([{name => 'Solar', widget => $split_widget}]), undef, 'history sources work in blueprints');
is(FHEMCMS_ValidateBlueprints([{name => 'Solar', widget => $split_widget}]), undef, 'split sources work in blueprints');
$split_widget->{showOnPin} = {'readings.gridImport' => JSON::PP::true, 'readings.batteryCharge' => JSON::PP::true};
is(FHEMCMS_ValidateConfig($split, 5), undef, 'split sources can be selected on pins');
for my $key (qw(gridImport gridExport batteryCharge batteryDischarge)) {
    my $copy = $json->decode($json->encode($split));
    delete $copy->{pages}[0]{widgets}[0]{readings}{$key};
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), "rejects missing $key");
}
for my $bad (0, 1000000, '5000') {
    my $copy = $json->decode($json->encode($legacy_format));
    $copy->{pages}[0]{widgets}[0]{pvSources}[0]{peakW} = $bad;
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), 'rejects invalid additional PV peak');
}
$legacy_format->{pages}[0]{widgets}[0]{consumers} = [
    {label => 'Wallbox', source => {device => 'Wallbox', reading => 'power'},
        unit => 'auto', includedInMain => JSON::PP::true}];
is(FHEMCMS_ValidateConfig($legacy_format, 5), undef, 'accepts metered consumer');
my $consumer_only = $json->decode($json->encode($legacy_format));
delete $consumer_only->{pages}[0]{widgets}[0]{pvSources};
is(FHEMCMS_ValidateConfig($consumer_only, 5), undef, 'accepts consumers without additional PV sources');
$consumer_only->{pages}[0]{widgets}[0]{consumers} = [{
    label => 'Heizstab', source => {device => 'Shelly', reading => 'state'}, sourceType => 'switch',
    ratedPower => 3500, onValue => 'on', offValue => 'off', includedInMain => JSON::PP::true,
}];
is(FHEMCMS_ValidateConfig($consumer_only, 5), undef, 'accepts switch-controlled fixed power');
is(FHEMCMS_ValidateBlueprints([{name => 'Solar', widget => $consumer_only->{pages}[0]{widgets}[0]}]), undef,
    'accepts switch-controlled fixed power in blueprint');
my $switch_schema6 = $json->decode($json->encode($consumer_only));
$switch_schema6->{schemaVersion} = 6;
is(FHEMCMS_ValidateConfig($switch_schema6, 6), undef, 'accepts switch-controlled fixed power in schema 6');
for my $bad ([ratedPower => 0], [ratedPower => 1.5], [ratedPower => 1000000], [ratedPower => '3500'],
    [onValue => 'OFF'], [offValue => ''],
    [unit => 'W'], [sourceType => 'other']) {
    my $copy = $json->decode($json->encode($consumer_only));
    $copy->{pages}[0]{widgets}[0]{consumers}[0]{$bad->[0]} = $bad->[1];
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), "rejects invalid switch consumer $bad->[0]");
}
$consumer_only->{pages}[0]{widgets}[0]{consumers}[0]{includedInMain} = 'true';
ok(defined(FHEMCMS_ValidateConfig($consumer_only, 5)), 'validates consumers independently of PV sources');
for my $bad ('true', undef, 2) {
    my $copy = $json->decode($json->encode($legacy_format));
    $copy->{pages}[0]{widgets}[0]{consumers}[0]{includedInMain} = $bad;
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), 'rejects invalid consumer inclusion');
}
for my $bad ([], {label => 'Garage', source => {device => 'bad;set', reading => 'power'}, unit => 'W'},
    {label => '', source => {device => 'PV', reading => 'power'}, unit => 'W'},
    {label => 'Garage', source => {device => 'PV', reading => 'power'}, unit => 'MW'}) {
    my $copy = $json->decode($json->encode($legacy_format));
    $copy->{pages}[0]{widgets}[0]{pvSources} = [$bad];
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), 'rejects invalid additional PV source');
}
$legacy_format->{pages}[0]{widgets}[0]{powerUnit} = 'auto';
$legacy_format->{pages}[0]{widgets}[0]{powerUnits} = {pv => 'auto'};
is(FHEMCMS_ValidateConfig($legacy_format, 5), undef, 'accepts automatic solar energy power units');
$legacy_format->{pages}[0]{widgets}[0]{readingFormat} = 'solarflow';
is(FHEMCMS_ValidateConfig($legacy_format, 5), undef, 'accepts legacy SolarFlow reading format');
$legacy_format->{pages}[0]{widgets}[0]{liveVariantSwitch} = JSON::PP::true;
is(FHEMCMS_ValidateConfig($legacy_format, 5), undef, 'accepts live variant switch');
for my $variant (qw(classic solarflow luminous_core cockpit_gauges classic_hub busbar_inverter)) {
    my $copy = $json->decode($json->encode($config));
    $copy->{pages}[0]{widgets}[0]{layoutVariant} = $variant;
    is(FHEMCMS_ValidateConfig($copy, 5), undef, "accepts $variant layout");
}
my $signed = $json->decode($json->encode($config));
$signed->{pages}[0]{widgets}[0]{gridSign} = 'import-positive';
$signed->{pages}[0]{widgets}[0]{batterySign} = 'discharge-positive';
is(FHEMCMS_ValidateConfig($signed, 5), undef, 'accepts explicit source sign conventions');
for my $type ('fhem-solar-energy', 'fhem-solarflow') {
    my $mixed = $json->decode($json->encode($config));
    my $entry = $mixed->{pages}[0]{widgets}[0];
    if ($type eq 'fhem-solarflow') {
        $entry->{type} = $type;
        delete @{$entry}{qw(sections powerUnit energyUnit)};
        $entry->{unit} = 'W';
    }
    $entry->{powerUnits} = {pv => 'kW', grid => 'W'};
    $entry->{gridSign} = 'import-positive';
    $entry->{batterySign} = 'discharge-positive';
    is(FHEMCMS_ValidateConfig($mixed, 5), undef, "$type accepts mixed units and signs");
    $mixed->{schemaVersion} = 6;
    is(FHEMCMS_ValidateConfig($mixed, 6), undef, "$type accepts mixed units and signs in schema 6");
    $mixed->{schemaVersion} = 5;
    is(FHEMCMS_ValidateBlueprints([{name => 'Solar', widget => $entry}]), undef, "$type accepts mixed units in blueprints");
    if ($type eq 'fhem-solarflow') {
        my $copy = $json->decode($json->encode($mixed));
        $copy->{pages}[0]{widgets}[0]{powerUnits} = {pv => 'auto'};
        ok(defined(FHEMCMS_ValidateConfig($copy, 5)), 'legacy SolarFlow rejects unsupported automatic units');
    }
    for my $bad (['powerUnits' => {pv => 'MW'}], ['powerUnits' => {soc => 'W'}],
        ['powerUnits' => []], ['gridSign' => 'bad'], ['batterySign' => JSON::PP::true]) {
        my $copy = $json->decode($json->encode($mixed));
        $copy->{pages}[0]{widgets}[0]{$bad->[0]} = $bad->[1];
        ok(defined(FHEMCMS_ValidateConfig($copy, 5)), "$type rejects invalid $bad->[0]");
    }
}
my $copy = $json->decode($json->encode($config));
$copy->{pages}[0]{widgets}[0]{sections} = [map {
    my $i = $_;
    {label => "Part$i", readings => {map {$_ => {device => "D$i$_", reading => 'value'}} qw(total hour day month previousMonth year)}}
} 1..4];
like(FHEMCMS_ValidateConfig($copy, 5), qr/hoechstens 20/, 'caps distinct device subscriptions');
done_testing();
