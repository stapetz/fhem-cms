use strict;
use warnings;
use File::Temp qw(tempdir);
use File::Path qw(make_path);
use Test::More;
use JSON::PP ();
our %attr;
sub Log3 { return; }
require './FHEM/01_FHEMCMS.pm';

my $json = JSON::PP->new->canonical;
my $widget = {id => 'sensor', type => 'smart-card', variant => 'sensor',
    device => 'Demo', reading => 'temperature', unit => 'C', title => 'Room',
    grid => {col => 1, row => 2, w => 4, h => 3}};
my $config = {schemaVersion => 5, theme => 'liquid-glass', settings => {layoutMode => 'grid', gridColumns => 12},
    navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
    pages => [{id => 'start', title => 'Start', widgets => [$widget]}]};
my $text_config = $json->decode($json->encode($config));
$text_config->{pages}[0]{widgets}[0] = {id => 'text', type => 'text', html => 'Text',
    subtitle => 'Wohnzimmer', grid => {col => 1, row => 2, w => 4, h => 3}};
is(FHEMCMS_ValidateConfig($text_config, 5), undef, 'accepts generic subtitle in schema 5');
is(FHEMCMS_ValidateBlueprints([{name => 'Text', widget => $text_config->{pages}[0]{widgets}[0]}]), undef,
    'accepts generic subtitle in blueprint');
for my $invalid ('', "bad\nsubtitle", 'x' x 65, 123, undef, [], JSON::PP::true) {
    my $copy = $json->decode($json->encode($text_config));
    $copy->{pages}[0]{widgets}[0]{subtitle} = $invalid;
    like(FHEMCMS_ValidateConfig($copy, 5), qr/Untertitel/, 'rejects invalid generic subtitle');
}
my $free_text = $json->decode($json->encode($text_config));
$free_text->{schemaVersion} = 6;
$free_text->{pages}[0]{layoutMode} = 'freeform';
$free_text->{pages}[0]{canvas} = {width => 800, height => 600};
delete $free_text->{pages}[0]{widgets}[0]{grid};
$free_text->{pages}[0]{widgets}[0]{rect} = {x => 20, y => 20, w => 200, h => 100};
is(FHEMCMS_ValidateConfig($free_text, 6), undef, 'accepts generic subtitle in schema 6');
is(FHEMCMS_ValidateConfig($config, 5), undef, 'accepts read-only sensor');
my $thermostat = $json->decode($json->encode($config));
$thermostat->{pages}[0]{widgets}[0] = {id => 'therm', type => 'thermostat', device => 'Demo',
    readings => {actual => 'temperature', target => 'desired'}, targetCommand => 'setTemp',
    grid => {col => 1, row => 2, w => 4, h => 3}};
is(FHEMCMS_ValidateConfig($thermostat, 5), undef, 'accepts explicit thermostat command');
is(FHEMCMS_ValidateBlueprints([{name => 'Thermostat', widget => $thermostat->{pages}[0]{widgets}[0]}]), undef,
    'accepts thermostat command in blueprint');
my $free_thermostat = $json->decode($json->encode($thermostat));
$free_thermostat->{schemaVersion} = 6;
$free_thermostat->{pages}[0]{layoutMode} = 'freeform';
$free_thermostat->{pages}[0]{canvas} = {width => 800, height => 600};
delete $free_thermostat->{pages}[0]{widgets}[0]{grid};
$free_thermostat->{pages}[0]{widgets}[0]{rect} = {x => 20, y => 20, w => 200, h => 100};
is(FHEMCMS_ValidateConfig($free_thermostat, 6), undef, 'accepts explicit thermostat command in schema 6');
for my $invalid ('', "setTemp\non", 'x' x 129, [], undef) {
    my $copy = $json->decode($json->encode($thermostat));
    $copy->{pages}[0]{widgets}[0]{targetCommand} = $invalid;
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), 'rejects invalid thermostat command');
}
is(FHEMCMS_ValidateBlueprints([{name => 'Sensor', widget => $widget}]), undef, 'accepts sensor blueprint');
my $root = tempdir(CLEANUP => 1);
make_path("$root/www/fhem-cms/CMS/media");
$attr{global}{modpath} = $root;
my ($createError, $dataDir, $created) = FHEMCMS_CreateDataDir('CMS');
is($createError, undef, 'creates isolated CMS data directory');
is(FHEMCMS_EnsureConfig('CMS', $dataDir, $created), undef, 'initializes isolated CMS');
my ($initial) = FHEMCMS_ReadVersion5State($dataDir);
my $draft = $json->decode($json->encode($initial->{live}));
$draft->{pages}[0]{widgets} = [$widget];
is(FHEMCMS_WriteVersion5Draft($dataDir, $draft, $initial->{token}, 1), undef, 'saves sensor to draft');
my ($stored) = FHEMCMS_ReadVersion5State($dataDir);
is_deeply($stored->{draft}{pages}[0]{widgets}[0], $widget, 'sensor survives draft reload');
is_deeply($stored->{live}, $initial->{live}, 'draft save does not alter live configuration');
for my $case (
    ['other variant', sub { $_[0]{variant} = 'switch' }],
    ['missing variant', sub { delete $_[0]{variant} }],
    ['command', sub { $_[0]{command} = 'on' }],
    ['unsafe reading', sub { $_[0]{reading} = "bad\nreading" }],
    ['invalid unit', sub { $_[0]{unit} = "bad\nunit" }],
    ['invalid icon', sub { $_[0]{icon} = '../bad' }],
    ['invalid subtitle', sub { $_[0]{subtitle} = "bad\nsubtitle" }],
) {
    my ($name, $change) = @{$case};
    my $copy = $json->decode($json->encode($config));
    $change->($copy->{pages}[0]{widgets}[0]);
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), "rejects $name");
}
my $freeform = $json->decode($json->encode($config));
$freeform->{schemaVersion} = 6;
$freeform->{pages}[0]{layoutMode} = 'freeform';
$freeform->{pages}[0]{canvas} = {width => 800, height => 600};
$freeform->{pages}[0]{renderAsPins} = JSON::PP::true;
my $pin = $freeform->{pages}[0]{widgets}[0];
delete $pin->{grid};
$pin->{rect} = {x => 20, y => 20, w => 200, h => 100};
$pin->{showOnPin} = {reading => JSON::PP::true};
$pin->{subtitle} = 'Innen';
is(FHEMCMS_ValidateConfig($freeform, 6), undef, 'accepts sensor with pin in schema 6');
my ($before_free_text) = FHEMCMS_ReadVersion5State($dataDir, 1);
my $free_text_draft = $json->decode($json->encode($before_free_text->{draft}));
$free_text_draft->{schemaVersion} = 6;
$free_text_draft->{pages}[0]{layoutMode} = 'freeform';
$free_text_draft->{pages}[0]{canvas} = $free_text->{pages}[0]{canvas};
$free_text_draft->{pages}[0]{widgets} = $free_text->{pages}[0]{widgets};
is(FHEMCMS_WriteVersion5Draft($dataDir, $free_text_draft, $before_free_text->{token}, 1), undef,
    'saves generic subtitle in schema 6 draft');
my ($stored_free_text) = FHEMCMS_ReadVersion5State($dataDir, 1);
is_deeply($stored_free_text->{draft}{pages}[0]{widgets}[0], $free_text->{pages}[0]{widgets}[0],
    'generic subtitle survives schema 6 draft reload');
done_testing();
