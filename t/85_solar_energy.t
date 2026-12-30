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
    ['bad battery convention', sub { $_[0]{batterySign} = JSON::PP::true; }],
    ['negative threshold', sub { $_[0]{threshold} = -1; }],
    ['fractional threshold', sub { $_[0]{threshold} = 2.5; }],
    ['invalid derive flag', sub { $_[0]{deriveHome} = 'yes'; }],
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
