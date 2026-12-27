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
my $cover = $json->decode($json->encode($config));
$cover->{pages}[0]{widgets}[0] = {id => 'cover', type => 'smart-card', variant => 'cover',
    device => 'Blind', reading => 'position', positionCommand => 'pct',
    upCommand => 'up', stopCommand => 'stop', downCommand => 'down',
    grid => {col => 1, row => 2, w => 4, h => 3}};
for my $schema (5, 6, 7) {
    my $copy = $json->decode($json->encode($cover));
    $copy->{schemaVersion} = $schema;
    is(FHEMCMS_ValidateConfig($copy, $schema), undef, "schema $schema accepts explicit cover commands");
    for my $change (
        sub { delete $_[0]{stopCommand} },
        sub { $_[0]{upCommand} = 'up;shutdown' },
        sub { $_[0]{downCommand} = $_[0]{upCommand} },
        sub { $_[0]{positionCommand} = $_[0]{stopCommand} },
        sub { $_[0]{unit} = '%' },
    ) {
        my $bad = $json->decode($json->encode($copy));
        $change->($bad->{pages}[0]{widgets}[0]);
        ok(defined(FHEMCMS_ValidateConfig($bad, $schema)), "schema $schema rejects invalid cover configuration");
    }
}
is(FHEMCMS_ValidateBlueprints([{name => 'Cover', widget => $cover->{pages}[0]{widgets}[0]}]), undef,
    'accepts explicit cover commands in blueprint');
my $free_cover = $json->decode($json->encode($cover));
$free_cover->{schemaVersion} = 6;
$free_cover->{pages}[0]{layoutMode} = 'freeform';
$free_cover->{pages}[0]{canvas} = {width => 800, height => 600};
$free_cover->{pages}[0]{renderAsPins} = JSON::PP::true;
my $cover_pin = $free_cover->{pages}[0]{widgets}[0];
delete $cover_pin->{grid};
$cover_pin->{rect} = {x => 20, y => 20, w => 200, h => 100};
$cover_pin->{showOnPin} = {reading => JSON::PP::true};
is(FHEMCMS_ValidateConfig($free_cover, 6), undef, 'accepts cover as a freeform pin');
my $thermostat = $json->decode($json->encode($config));
$thermostat->{pages}[0]{widgets}[0] = {id => 'therm', type => 'thermostat', device => 'Demo',
    readings => {actual => 'temperature', target => 'desired'}, targetCommand => 'setTemp',
    grid => {col => 1, row => 2, w => 4, h => 3}};
is(FHEMCMS_ValidateConfig($thermostat, 5), undef, 'accepts explicit thermostat command');
is(FHEMCMS_ValidateBlueprints([{name => 'Thermostat', widget => $thermostat->{pages}[0]{widgets}[0]}]), undef,
    'accepts thermostat command in blueprint');
my $advanced_thermostat = $json->decode($json->encode($thermostat));
my $advanced_widget = $advanced_thermostat->{pages}[0]{widgets}[0];
$advanced_widget->{readings}{humidity} = 'humidity';
$advanced_widget->{readings}{valve2} = 'position';
$advanced_widget->{readings}{valve20} = 'position';
$advanced_widget->{readingDevices} = {actual => 'WallSensor', humidity => 'WallSensor', valve2 => 'ValveDevice', valve20 => 'Valve20'};
$advanced_widget->{valveLabels} = {valve2 => 'Living room', valve20 => 'Guest room'};
$advanced_widget->{valveOrder} = ['valve20', 'valve2'];
$advanced_widget->{targetDevice} = 'Dummy';
$advanced_widget->{targetRange} = {min => 5, max => 30, step => 0.5};
$advanced_widget->{modeDevice} = 'ModeDevice';
$advanced_widget->{modeCommand} = 'controlMode';
for my $schema (5, 6, 7) {
    $advanced_thermostat->{schemaVersion} = $schema;
    is(FHEMCMS_ValidateConfig($advanced_thermostat, $schema), undef, "schema $schema accepts separate thermostat sources");
}
is(FHEMCMS_ValidateBlueprints([{name => 'Advanced thermostat', widget => $advanced_widget}]), undef,
    'accepts separate thermostat sources in blueprint');
for my $change (
    sub { $_[0]{targetDevice} = 'dummy;shutdown' },
    sub { $_[0]{readings}{valve21} = 'position' },
    sub { $_[0]{valveLabels}{valve2} = "bad\nlabel" },
    sub { $_[0]{valveLabels}{valve3} = 'no reading' },
    sub { $_[0]{valveLabels}{valve2} = 'x' x 65 },
    sub { $_[0]{valveOrder} = ['valve2', 'valve2'] },
    sub { $_[0]{valveOrder} = ['valve2'] },
    sub { $_[0]{valveOrder} = ['valve2', 'valve21'] },
    sub { $_[0]{targetRange}{step} = 0 },
    sub { $_[0]{targetRange}{min} = 31 },
    sub { $_[0]{targetRange}{max} = '30' },
    sub { $_[0]{targetRange}{step} = 0.25 },
    sub { $_[0]{targetRange}{extra} = 1 },
    sub { $_[0]{modeDevice} = 'bad device' },
    sub { $_[0]{modeCommand} = 'mode;shutdown' },
    sub { $_[0]{readingDevices}{actual} = 'bad device' },
    sub { $_[0]{readingDevices}{other} = 'Device' },
    sub { $_[0]{readingDevices}{battery} = 'Device' },
    sub { $_[0]{readings}{humidity} = 'bad reading' },
) {
    my $copy = $json->decode($json->encode($advanced_thermostat));
    $change->($copy->{pages}[0]{widgets}[0]);
    ok(defined(FHEMCMS_ValidateConfig($copy, 7)), 'rejects invalid separate thermostat source');
}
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
my $contact = $json->decode($json->encode($config));
$contact->{pages}[0]{widgets}[0]{variant} = 'contact';
delete $contact->{pages}[0]{widgets}[0]{unit};
$contact->{pages}[0]{widgets}[0]{openValue} = 'on';
$contact->{pages}[0]{widgets}[0]{closedValue} = 'off';
is(FHEMCMS_ValidateConfig($contact, 5), undef, 'accepts contact with explicit mapping');
is(FHEMCMS_ValidateBlueprints([{name => 'Contact', widget => $contact->{pages}[0]{widgets}[0]}]), undef, 'accepts contact blueprint');
$contact->{pages}[0]{widgets}[0]{showStatusText} = JSON::PP::false;
is(FHEMCMS_ValidateConfig($contact, 5), undef, 'accepts hidden status text');
is(FHEMCMS_ValidateBlueprints([{name => 'Contact', widget => $contact->{pages}[0]{widgets}[0]}]), undef, 'accepts status option in blueprint');
my $bad_status_text = $json->decode($json->encode($contact));
$bad_status_text->{pages}[0]{widgets}[0]{showStatusText} = 'false';
ok(defined(FHEMCMS_ValidateConfig($bad_status_text, 5)), 'rejects non-boolean status option');
my $battery = $json->decode($json->encode($contact));
$battery->{pages}[0]{widgets}[0]{variant} = 'battery';
delete @{$battery->{pages}[0]{widgets}[0]}{qw(openValue closedValue)};
is(FHEMCMS_ValidateConfig($battery, 5), undef, 'accepts battery card');
my $device_status = $json->decode($json->encode($battery));
$device_status->{pages}[0]{widgets}[0]{variant} = 'device-status';
is(FHEMCMS_ValidateConfig($device_status, 5), undef, 'accepts device status card');
my $bad_battery = $json->decode($json->encode($battery));
$bad_battery->{pages}[0]{widgets}[0]{unit} = '%';
ok(defined(FHEMCMS_ValidateConfig($bad_battery, 5)), 'battery card rejects arbitrary unit');
$bad_battery = $json->decode($json->encode($battery));
$bad_battery->{pages}[0]{widgets}[0]{openValue} = 'low';
ok(defined(FHEMCMS_ValidateConfig($bad_battery, 5)), 'battery card rejects contact mappings');
my $light = $json->decode($json->encode($config));
$light->{pages}[0]{widgets}[0] = {id => 'light', type => 'fhem-switch', variant => 'light',
    device => 'Demo', reading => 'state', on => 'on', off => 'off',
    grid => {col => 1, row => 2, w => 4, h => 3}};
is(FHEMCMS_ValidateConfig($light, 5), undef, 'accepts light switch card');
$light->{pages}[0]{widgets}[0]{subtitle} = 'Desk';
is(FHEMCMS_ValidateConfig($light, 5), undef, 'accepts light subtitle');
$light->{pages}[0]{widgets}[0]{subtitle} = "bad\nsubtitle";
ok(defined(FHEMCMS_ValidateConfig($light, 5)), 'rejects unsafe light subtitle');
delete $light->{pages}[0]{widgets}[0]{subtitle};
$light->{pages}[0]{widgets}[0]{off} = 'reset';
ok(defined(FHEMCMS_ValidateConfig($light, 5)), 'light card rejects unsafe commands');
$light->{pages}[0]{widgets}[0]{off} = 'off';
$light->{pages}[0]{widgets}[0]{variant} = 'other';
ok(defined(FHEMCMS_ValidateConfig($light, 5)), 'rejects unknown switch variant');
my $climate = $json->decode($json->encode($battery));
$climate->{pages}[0]{widgets}[0]{variant} = 'climate';
delete $climate->{pages}[0]{widgets}[0]{showStatusText};
$climate->{pages}[0]{widgets}[0]{humidityReading} = 'humidity';
is(FHEMCMS_ValidateConfig($climate, 5), undef, 'accepts climate card');
for my $schema (5, 6, 7) {
    my $copy = $json->decode($json->encode($climate));
    $copy->{schemaVersion} = $schema;
    $copy->{pages}[0]{widgets}[0]{showSparkline} = JSON::PP::true;
    $copy->{pages}[0]{widgets}[0]{range} = '7d';
    is(FHEMCMS_ValidateConfig($copy, $schema), undef, "schema $schema accepts climate history");
    $copy->{pages}[0]{widgets}[0]{showSparkline} = 'yes';
    like(FHEMCMS_ValidateConfig($copy, $schema), qr/showSparkline/, "schema $schema rejects invalid history flag");
    $copy->{pages}[0]{widgets}[0]{showSparkline} = JSON::PP::false;
    $copy->{pages}[0]{widgets}[0]{range} = 'unknown';
    like(FHEMCMS_ValidateConfig($copy, $schema), qr/range/, "schema $schema rejects invalid history range");
}
for my $variant (qw(sensor contact battery device-status cover)) {
    my $copy = $json->decode($json->encode($variant eq 'cover' ? $cover : $config));
    $copy->{pages}[0]{widgets}[0]{variant} = $variant;
    $copy->{pages}[0]{widgets}[0]{showSparkline} = JSON::PP::true;
    like(FHEMCMS_ValidateConfig($copy, 5), qr/Unbekanntes Feld 'showSparkline'/,
        "$variant rejects unsupported history settings");
}
$climate->{pages}[0]{widgets}[0]{humidityReading} = 'temperature';
ok(defined(FHEMCMS_ValidateConfig($climate, 5)), 'rejects duplicate climate readings');
$climate->{pages}[0]{widgets}[0]{humidityReading} = "bad\nreading";
ok(defined(FHEMCMS_ValidateConfig($climate, 5)), 'rejects unsafe humidity reading');
for my $case (
    ['same mapped values', sub { $_[0]{closedValue} = 'ON' }],
    ['control characters', sub { $_[0]{openValue} = "on\n" }],
    ['long value', sub { $_[0]{openValue} = 'x' x 65 }],
    ['command', sub { $_[0]{command} = 'on' }],
    ['unit', sub { $_[0]{unit} = 'C' }],
) {
    my ($name, $change) = @{$case};
    my $copy = $json->decode($json->encode($contact));
    $change->($copy->{pages}[0]{widgets}[0]);
    ok(defined(FHEMCMS_ValidateConfig($copy, 5)), "rejects contact $name");
}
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
my $contact_draft = $json->decode($json->encode($stored->{draft}));
$contact_draft->{pages}[0]{widgets} = [$contact->{pages}[0]{widgets}[0]];
is(FHEMCMS_WriteVersion5Draft($dataDir, $contact_draft, $stored->{token}, 1), undef, 'saves contact to draft');
my ($contact_stored) = FHEMCMS_ReadVersion5State($dataDir);
is_deeply($contact_stored->{draft}{pages}[0]{widgets}[0], $contact->{pages}[0]{widgets}[0], 'contact mapping survives draft reload');
is_deeply($contact_stored->{live}, $initial->{live}, 'contact draft does not alter live configuration');
my $current = $contact_stored;
my $climate_widget = $json->decode($json->encode($battery->{pages}[0]{widgets}[0]));
$climate_widget->{variant} = 'climate';
delete $climate_widget->{showStatusText};
$climate_widget->{humidityReading} = 'humidity';
my $light_widget = {id => 'light', type => 'fhem-switch', variant => 'light',
    device => 'Demo', reading => 'state', on => 'on', off => 'off',
    grid => {col => 1, row => 2, w => 4, h => 3}};
for my $entry (['battery', $battery->{pages}[0]{widgets}[0]], ['status', $device_status->{pages}[0]{widgets}[0]], ['climate', $climate_widget], ['light', $light_widget], ['cover', $cover->{pages}[0]{widgets}[0]]) {
    my ($name, $card) = @{$entry};
    my $next = $json->decode($json->encode($current->{draft}));
    $next->{pages}[0]{widgets} = [$card];
    is(FHEMCMS_WriteVersion5Draft($dataDir, $next, $current->{token}, 1), undef, "$name draft saves");
    ($current) = FHEMCMS_ReadVersion5State($dataDir);
    is_deeply($current->{draft}{pages}[0]{widgets}[0], $card, "$name draft survives reload");
    is_deeply($current->{live}, $initial->{live}, "$name draft leaves live untouched");
    is(FHEMCMS_ValidateBlueprints([{name => ucfirst($name), widget => $card}]), undef, "$name blueprint validates");
}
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
$pin->{variant} = 'contact';
delete $pin->{unit};
$pin->{showStatusText} = JSON::PP::false;
$pin->{openValue} = 'on';
$pin->{closedValue} = 'off';
is(FHEMCMS_ValidateConfig($freeform, 6), undef, 'accepts contact with pin in schema 6');
$pin->{variant} = 'climate';
delete @{$pin}{qw(openValue closedValue showStatusText)};
$pin->{humidityReading} = 'humidity';
$pin->{showOnPin}{humidityReading} = JSON::PP::true;
is(FHEMCMS_ValidateConfig($freeform, 6), undef, 'accepts climate with pin in schema 6');
$pin->{showOnPin}{command} = JSON::PP::true;
like(FHEMCMS_ValidateConfig($freeform, 6), qr/showOnPin/, 'rejects pin choice for unconfigured command');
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
my $free_cover_draft = $json->decode($json->encode($stored_free_text->{draft}));
$free_cover_draft->{pages}[0]{renderAsPins} = JSON::PP::true;
$free_cover_draft->{pages}[0]{widgets} = [$cover_pin];
is(FHEMCMS_WriteVersion5Draft($dataDir, $free_cover_draft, $stored_free_text->{token}, 1), undef,
    'saves cover pin in schema 6 draft');
my ($stored_free_cover) = FHEMCMS_ReadVersion5State($dataDir, 1);
is_deeply($stored_free_cover->{draft}{pages}[0]{widgets}[0], $cover_pin,
    'cover pin survives schema 6 draft reload');
is_deeply($stored_free_cover->{live}, $initial->{live}, 'cover drafts leave live untouched');
done_testing();
