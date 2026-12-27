use strict;
use warnings;

use File::Path qw(make_path remove_tree);
use File::Spec;
use File::Temp qw(tempdir);
use IO::Compress::Gzip qw(gzip);
use JSON::PP ();
use MIME::Base64 ();
use Test::More;

our (%attr, $FW_ME, $FHEMCMS_VERSION);

sub CommandAttr {
    my ($client, $definition) = @_;
    my ($name, $attribute, $value) = split(/\s+/, $definition, 3);
    $attr{$name}{$attribute} = $value;
    return undef;
}

my @logged;
sub Log3 { push(@logged, [@_]); return; }

require './FHEM/01_FHEMCMS.pm';

my $modHash = {};
FHEMCMS_Initialize($modHash);
is($modHash->{DefFn}, 'FHEMCMS_Define', 'registers the define callback');
is($modHash->{GetFn}, 'FHEMCMS_Get', 'registers the get callback');
is($modHash->{FW_summaryFn}, 'FHEMCMS_Summary', 'registers the FHEMWEB summary link');

my $modPath = tempdir(CLEANUP => 1);
make_path(File::Spec->catdir($modPath, 'www'));
$attr{global}{modpath} = $modPath;

my $name = 'CMS';
my $hash = {NAME => $name};
my $legacyDir = File::Spec->catdir($modPath, 'fhem-cms-data', $name);
make_path($legacyDir);
is(FHEMCMS_WriteConfig($name, $legacyDir, FHEMCMS_DefaultConfig()), undef, 'prepares existing legacy device');
is(FHEMCMS_Define($hash, "$name FHEMCMS"), undef, 'defines a CMS test device');
is($hash->{VERSION}, $FHEMCMS_VERSION, 'device exposes the loaded module version as an internal');
is($attr{$name}{room}, 'FHEM CMS', 'assigns new devices to the FHEM CMS room');

my $pagePath = File::Spec->catfile(
    $modPath, 'www', 'fhem-cms', 'CMS', 'index.html');
ok(-f $pagePath, 'creates the device entry page directly in its directory');
ok(!-d File::Spec->catdir($modPath, 'www', 'fhem-cms', 'CMS', 'default'),
    'does not create a default surface subdirectory');

open(my $page, '<', $pagePath) or die "Cannot open generated page: $!";
my $html = do { local $/; <$page> };
close($page) or die "Cannot close generated page: $!";
like($html, qr/<main class="cms-shell">\s*<p class="cms-status"/, 'bootstraps a slim shell with a status line');
unlike($html, qr/<h1|cms-kicker|cms-device-card/, 'has no header area');
like($html, qr{\.\./css/fhem-cms\.css}, 'loads shared CSS from the common asset tree');
like($html, qr{\.\./js/fhem-cms\.js}, 'loads shared JavaScript from the common asset tree');
like($html, qr{type="module"}, 'loads the frontend as an ES module');
like($html, qr{<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">},
    'uses the full phone viewport; CSS protects content with safe-area insets');

$hash->{VERSION} = 'previous-version';
is(FHEMCMS_Define($hash, "$name FHEMCMS"), undef, 'redefining a device accepts its generated page');
is($hash->{VERSION}, $FHEMCMS_VERSION, 'redefined device reports the loaded module version');
is(FHEMCMS_Get($hash, $name, 'url'),
    '/fhem/fhem-cms/CMS/index.html',
    'returns the test page URL');
$FW_ME = '/fhem';
my ($summaryToken) = FHEMCMS_AssetInfo(File::Spec->catdir($modPath, 'www', 'fhem-cms'));
is(FHEMCMS_Summary('WEB', $name, 'FHEM CMS', {}),
    '<a href="/fhem/fhem-cms/CMS/index.html?mode=edit&amp;cms-assets=' . $summaryToken
        . '" target="_blank" rel="noopener">CMS starten</a> <a href="/fhem/fhem-cms/CMS/index.html?cms-assets='
        . $summaryToken . '" target="_blank" rel="noopener">Zeige Homepage</a>',
    'renders a link to the device entry page in the FHEM room');
$FW_ME = '/custom-fhem';
like(FHEMCMS_Summary('WEB', $name, 'FHEM CMS', {}),
    qr{href="/custom-fhem/fhem-cms/CMS/index\.html\?},
    'uses the current FHEMWEB path for the link');
$FW_ME = '/fhem';
my $dataDir = File::Spec->catdir($modPath, 'fhem-cms-data', $name);
ok(-d $dataDir, 'creates a data directory per device outside www');
ok(-f File::Spec->catfile($dataDir, 'config.json'), 'creates a default config');
my ($cfg, $cfgErr) = FHEMCMS_ReadConfig($name, $dataDir);
is($cfgErr, undef, 'default config is valid');
is($cfg->{schemaVersion}, 4, 'creates the current config schema');
$cfg->{pages}[0]{widgets} = [{id => 'w1', type => 'fhem-value', device => 'Lamp', reading => 'state',
    grid => {col => 1, row => 1, w => 2, h => 1}}];
is(FHEMCMS_WriteConfig($name, $dataDir, $cfg), undef, 'writes a valid config');
my @backups = FHEMCMS_ListBackups($dataDir);
is(scalar(@backups), 1, 'keeps a timestamped backup of the previous config');
like($backups[0], qr/\Aconfig\.json\.\d{8}-\d{6}\.bak\z/, 'backup name carries a timestamp');
$cfg->{pages}[0]{bogus} = 1;
like(FHEMCMS_WriteConfig($name, $dataDir, $cfg), qr/Unbekanntes Feld 'bogus'/, 'rejects unknown fields');
is(FHEMCMS_RestoreBackup($name, $dataDir, $backups[0]), undef, 'restores a backup');
my ($restored) = FHEMCMS_ReadConfig($name, $dataDir);
is(scalar(@{$restored->{pages}[0]{widgets}}), 0, 'restored config is the earlier version');
like(FHEMCMS_RestoreBackup($name, $dataDir, '../x'), qr/Ungueltiger Backup-Name/, 'rejects path-like backup names');
my ($big, $bigErr) = FHEMCMS_ParseConfig('x' x 1048577);
like($bigErr, qr/zu gross/, 'rejects oversized config');
my $thermostat = {id => 't1', type => 'thermostat', device => 'th_Buero', title => 'Buero',
    readings => {actual => 'temperature', target => 'desiredTemperature', valve => 'valveposition'},
    grid => {col => 3, row => 1, w => 4, h => 2}};
push(@{$restored->{pages}[0]{widgets}}, $thermostat);
is(FHEMCMS_WriteConfig($name, $dataDir, $restored), undef, 'accepts a thermostat widget');
my $bad = {%{$thermostat}, id => 't2', readings => {actual => 'temperature'}};
push(@{$restored->{pages}[0]{widgets}}, $bad);
like(FHEMCMS_WriteConfig($name, $dataDir, $restored), qr/Pflichtfeld 'target'/,
    'requires the target reading for thermostats');
pop(@{$restored->{pages}[0]{widgets}});
push(@{$restored->{pages}[0]{widgets}}, {%{$thermostat}});
like(FHEMCMS_WriteConfig($name, $dataDir, $restored), qr/Doppelte Widget-ID/, 'rejects duplicate widget ids');
pop(@{$restored->{pages}[0]{widgets}});
my $textWidget = {id => 'x1', type => 'text', title => 'Hinweis', markdown => "# Titel\n\nText mit **fett**",
    grid => {col => 1, row => 3, w => 6, h => 2}};
push(@{$restored->{pages}[0]{widgets}}, $textWidget);
is(FHEMCMS_WriteConfig($name, $dataDir, $restored), undef, 'accepts a text widget');
pop(@{$restored->{pages}[0]{widgets}});
for my $case (
    ['control characters', {%{$textWidget}, id => 'x2', markdown => "a\x01b"}, qr/Markdown/],
    ['oversized text', {%{$textWidget}, id => 'x3', markdown => 'a' x 20001}, qr/Markdown/],
    ['text without markdown', {id => 'x4', type => 'text', grid => $textWidget->{grid}}, qr/Pflichtfeld 'markdown'/],
    ['text with device', {%{$textWidget}, id => 'x5', device => 'Lamp'}, qr/Unbekanntes Feld 'device'/],
    ['non-string text', {%{$textWidget}, id => 'x6', markdown => ['a']}, qr/Markdown/],
    ['long title', {%{$textWidget}, id => 'x7', title => 'a' x 65}, qr/Widget-Titel/],
) {
    my ($label, $widget, $expected) = @{$case};
    push(@{$restored->{pages}[0]{widgets}}, $widget);
    like(FHEMCMS_ValidateConfig($restored), $expected, "rejects a text widget with $label");
    pop(@{$restored->{pages}[0]{widgets}});
}
push(@{$restored->{pages}[0]{widgets}}, {%{$textWidget}, markdown => "Zeile\r\n\tTab"});
is(FHEMCMS_ValidateConfig($restored), undef, 'allows line breaks and tabs in text');
pop(@{$restored->{pages}[0]{widgets}});
$restored->{navigation} = {orientation => 'vertical', grid => {col => 1, row => 1, w => 3, h => 4}};
is(FHEMCMS_ValidateConfig($restored), undef, 'accepts a navigation widget');
my $gridBoundary = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [
    {id => 'w1', type => 'fhem-value', device => 'Lamp', reading => 'state',
        grid => {col => 48, row => 1, w => 1, h => 1}}]}]};
is(FHEMCMS_ValidateConfig($gridBoundary), undef, 'accepts the last cell in the 48-column grid');
$gridBoundary->{pages}[0]{widgets}[0]{grid}{w} = 2;
like(FHEMCMS_ValidateConfig($gridBoundary), qr/Rasterwerte/, 'rejects a widget overflowing the 48-column grid');
for my $case (
    ['bad orientation', {orientation => 'diagonal', grid => {col => 1, row => 1, w => 3, h => 4}}, qr/Ausrichtung/],
    ['bad grid', {orientation => 'horizontal', grid => {col => 45, row => 1, w => 5, h => 1}}, qr/Rasterwerte/],
    ['unknown field', {orientation => 'horizontal', grid => {col => 1, row => 1, w => 3, h => 1}, x => 1}, qr/Unbekanntes Feld 'x'/],
    ['missing grid', {orientation => 'horizontal'}, qr/Pflichtfeld 'grid'/],
) {
    my ($label, $navigation, $expected) = @{$case};
    local $restored->{navigation} = $navigation;
    like(FHEMCMS_ValidateConfig($restored), $expected, "rejects a navigation with $label");
}
$restored->{navigation}{items} = [{page => $restored->{pages}[0]{id}, label => 'Daheim', width => 120, height => 40}, ];
is(FHEMCMS_ValidateConfig($restored), undef, 'accepts navigation items with label and size');
{
    local $restored->{navigation}{items} = [{page => $restored->{pages}[0]{id}, icon => 'light_light', display => 'both'}];
    is(FHEMCMS_ValidateConfig($restored), undef, 'schema 4 accepts navigation icons');
}
for my $case (
    ['unknown page', [{page => 'nope'}], qr/unbekannte Seite/],
    ['duplicate item', [{page => $restored->{pages}[0]{id}}, {page => $restored->{pages}[0]{id}}], qr/Doppelter/],
    ['empty label', [{page => $restored->{pages}[0]{id}, label => ''}], qr/Beschriftung/],
    ['control label', [{page => $restored->{pages}[0]{id}, label => "a\x01"}], qr/Beschriftung/],
    ['tiny width', [{page => $restored->{pages}[0]{id}, width => 10}], qr/Breite/],
    ['huge height', [{page => $restored->{pages}[0]{id}, height => 900}], qr/Hoehe/],
    ['unknown field', [{page => $restored->{pages}[0]{id}, color => 'red'}], qr/Unbekanntes Feld 'color'/],
) {
    my ($label, $items, $expected) = @{$case};
    local $restored->{navigation}{items} = $items;
    like(FHEMCMS_ValidateConfig($restored), $expected, "rejects navigation items with $label");
}
delete($restored->{navigation});
is(FHEMCMS_ValidateConfig($restored), undef, 'navigation stays optional');
my $migrated = FHEMCMS_MigrateConfig({schemaVersion => 1, pages => [{id => 'p', title => 'P',
    widgets => [{type => 'fhem-value', device => 'A', reading => 'r',
        grid => {col => 1, row => 1, w => 1, h => 1}}]}]});
is(FHEMCMS_ValidateConfig($migrated), undef, 'migrates a version 1 config to the current schema');
is($migrated->{pages}[0]{widgets}[0]{id}, 'w1', 'assigns ids during migration');
is($migrated->{schemaVersion}, 4, 'migrates version 1 configs to the current schema');
is_deeply($migrated->{pages}[0]{widgets}[0]{grid},
    {col => 1, row => 1, w => 4, h => 1}, 'scales version 1 grids to 48 columns');
my $migratedV2 = FHEMCMS_MigrateConfig({schemaVersion => 2,
    navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
    pages => [{id => 'p', title => 'P', widgets => [{id => 'x', type => 'fhem-value', device => 'A', reading => 'r',
        grid => {col => 3, row => 2, w => 4, h => 2}}]}]});
is(FHEMCMS_ValidateConfig($migratedV2), undef, 'migrates version 2 configs to the current schema');
is_deeply($migratedV2->{pages}[0]{widgets}[0]{grid},
    {col => 9, row => 2, w => 16, h => 2}, 'keeps the existing widget dimensions after grid migration');
is_deeply($migratedV2->{navigation}{grid},
    {col => 1, row => 1, w => 48, h => 1}, 'keeps the existing navigation dimensions after grid migration');
my $migratedV3 = FHEMCMS_MigrateConfig({schemaVersion => 3, pages => [{id => 'p', title => 'P', widgets => []}]});
is($migratedV3->{schemaVersion}, 4, 'migrates version 3 configs to the current schema');
is($migratedV3->{theme}, 'dark', 'preserves the current default theme during migration');
my $migratedLight = FHEMCMS_MigrateConfig({schemaVersion => 3, theme => 'light',
    pages => [{id => 'p', title => 'P', widgets => []}]});
is($migratedLight->{theme}, 'light', 'preserves a configured theme during migration');
my $themeConfig = FHEMCMS_DefaultConfig();
is(FHEMCMS_ValidateConfig($themeConfig), undef, 'accepts the default theme');
$themeConfig->{theme} = 'system';
like(FHEMCMS_ValidateConfig($themeConfig), qr/Ungueltiges Theme/, 'rejects an unsupported theme');
$themeConfig->{theme} = 'light';
$themeConfig->{settings} = {showFrames => JSON::PP::false};
is(FHEMCMS_ValidateConfig($themeConfig), undef, 'accepts page settings with showFrames');
$themeConfig->{settings}{showFrames} = 'nein';
like(FHEMCMS_ValidateConfig($themeConfig), qr/showFrames/, 'rejects non-boolean showFrames');
$themeConfig->{settings} = {showFrames => JSON::PP::true, extra => 1};
isnt(FHEMCMS_ValidateConfig($themeConfig), undef, 'rejects unknown page settings');
$themeConfig->{settings} = {layoutMode => 'masonry', gridColumns => 24};
is(FHEMCMS_ValidateConfig($themeConfig), undef, 'accepts layoutMode and gridColumns');
$themeConfig->{settings}{layoutMode} = 'zufall';
like(FHEMCMS_ValidateConfig($themeConfig), qr/layoutMode/, 'rejects unknown layoutMode');
$themeConfig->{settings} = {layoutMode => 'free', gridColumns => 7};
like(FHEMCMS_ValidateConfig($themeConfig), qr/gridColumns/, 'rejects unsupported gridColumns');
delete $themeConfig->{settings};

my $json = FHEMCMS_Get($hash, $name, 'config');
my $decoded = JSON::PP::decode_json($json);
is(scalar(@{$decoded->{pages}[0]{widgets}}), 2, 'get config returns the stored config as JSON');
like(FHEMCMS_Get($hash, $name, 'backups'), qr/config\.json\.\d{8}-\d{6}/, 'get backups lists backup names');

my $payload = MIME::Base64::encode_base64(JSON::PP->new->utf8->encode(FHEMCMS_DefaultConfig()), '');
is(FHEMCMS_Set($hash, $name, 'config', $payload), undef, 'set config stores a Base64 payload');
my $stored = JSON::PP::decode_json(FHEMCMS_Get($hash, $name, 'config'));
is(scalar(@{$stored->{pages}[0]{widgets}}), 0, 'set config replaced the config');
like(FHEMCMS_Set($hash, $name, 'config', 'not base64!'), qr/Base64/, 'set config rejects non-Base64 input');
{
    my $last = $logged[-1];
    like($last->[2] // '', qr/set config abgewiesen: .*Base64/, 'rejected set is logged with command and reason');
    unlike($last->[2] // '', qr/not base64!/, 'rejected set does not log the submitted content');
}
like(FHEMCMS_Set($hash, $name, 'config', MIME::Base64::encode_base64('{"schemaVersion":4}', '')),
    qr/Pflichtfeld 'pages'/, 'set config validates the payload');
my ($latest) = FHEMCMS_ListBackups($dataDir);
is(FHEMCMS_Set($hash, $name, 'restore', $latest), undef, 'set restore restores a backup');
like(FHEMCMS_Set($hash, $name, 'restore', '../x'), qr/Ungueltiger Backup-Name/, 'set restore rejects bad names');
like(FHEMCMS_Set($hash, $name, 'bogus'), qr/Unknown argument/, 'set rejects unknown commands');
like(FHEMCMS_Set($hash, $name, 'restorecommit'), qr/restorecommit erwartet/,
    'internal restore command validates its arguments');

unlink(File::Spec->catfile($dataDir, 'config.json'));
remove_tree($dataDir);
$hash->{VERSION} = 'previous-version';
like(FHEMCMS_Define($hash, "$name FHEMCMS"), qr/Bestehendes CMS.*Sicherung/,
    'redefine reports missing data for an existing device');
is($hash->{VERSION}, $FHEMCMS_VERSION, 'failed initialization still reports the loaded module version');
ok(!-e $dataDir, 'does not recreate missing data for an existing device');
make_path($dataDir);
is(FHEMCMS_WriteConfig($name, $dataDir, FHEMCMS_DefaultConfig()), undef, 'restores legacy test data');
is(FHEMCMS_Undef($hash), undef, 'allows deleting the device definition');
ok(-d $dataDir, 'keeps the device data directory when the definition is deleted');
ok(-f $pagePath, 'keeps the device files when the definition is deleted');

my $lowercaseName = 'cmsLowercase';
my $lowercaseHash = {NAME => $lowercaseName};
is(FHEMCMS_Define($lowercaseHash, "$lowercaseName fhemcms"), undef,
    'accepts a lowercase module type');
ok(-f File::Spec->catfile(
    $modPath, 'www', 'fhem-cms', $lowercaseName, 'index.html'),
    'creates the start page for a lowercase module type');

my $customRoomName = 'cmsCustomRoom';
$attr{$customRoomName}{room} = 'Arbeitszimmer';
my $customRoomHash = {NAME => $customRoomName};
is(FHEMCMS_Define($customRoomHash, "$customRoomName FHEMCMS"), undef,
    'defines a device with a preconfigured room');
is($attr{$customRoomName}{room}, 'Arbeitszimmer',
    'preserves a room already assigned by the user');

my $invalid = {NAME => '../escape'};
like(FHEMCMS_Define($invalid, '../escape FHEMCMS'), qr/Device-Name/,
    'rejects path syntax in device names');

my $collisionName = 'cmsCollision';
my $collisionPath = File::Spec->catfile(
    $modPath, 'www', 'fhem-cms', $collisionName, 'index.html');
make_path(File::Spec->catdir($modPath, 'www', 'fhem-cms', $collisionName));
open(my $custom, '>', $collisionPath) or die "Cannot create collision fixture: $!";
print {$custom} 'user-owned file';
close($custom) or die "Cannot close collision fixture: $!";
my $collision = {NAME => $collisionName};
like(FHEMCMS_Define($collision, "$collisionName FHEMCMS"), qr/existiert bereits/,
    'does not overwrite a file without the module ownership marker');
open(my $preserved, '<', $collisionPath) or die "Cannot read collision fixture: $!";
is(do { local $/; <$preserved> }, 'user-owned file', 'preserves the existing file');
close($preserved) or die "Cannot close collision fixture: $!";

# Cache-Busting der Startseite
my $assetRoot = File::Spec->catdir($modPath, 'www', 'fhem-cms');
foreach my $dir ('css', 'js', 'components') {
    make_path(File::Spec->catdir($assetRoot, $dir));
}
sub write_file {
    my ($path, $text) = @_;
    open(my $out, '>', $path) or die "Cannot write $path: $!";
    print {$out} $text;
    close($out) or die "Cannot close $path: $!";
}
sub read_file {
    my ($path) = @_;
    open(my $in, '<', $path) or die "Cannot read $path: $!";
    local $/;
    return <$in>;
}
write_file(File::Spec->catfile($assetRoot, 'css', 'fhem-cms.css'), 'a{}');
write_file(File::Spec->catfile($assetRoot, 'js', 'fhem-cms.js'), 'one');
write_file(File::Spec->catfile($assetRoot, 'js', 'fhem-client.js'), 'client');
write_file(File::Spec->catfile($assetRoot, 'components', 'cms-widget.js'), 'widget');
is(FHEMCMS_Define({NAME => 'CMS'}, 'CMS FHEMCMS'), undef, 'redefines an existing device');
my $first = read_file($pagePath);
like($first, qr{fhem-cms\.css\?v=[0-9a-f]{10}"}, 'versions the stylesheet URL');
like($first, qr{import\('\.\./js/fhem-cms\.js\?v=[0-9a-f]{10}'\)}, 'versions the entry script URL');
like($first, qr{cache: 'no-store'}, 'revalidates the generated start page before loading browser modules');
like($first, qr{meta name="fhem-cms-version" content="\Q$FHEMCMS_VERSION\E"}, 'start page reports the generated frontend version');
like($first, qr{"\.\./components/cms-widget\.js"\s*:\s*"\.\./components/cms-widget\.js\?v=[0-9a-f]{10}"},
    'maps component modules to versioned URLs');
like($first, qr{"\.\./js/fhem-client\.js"\s*:\s*"\.\./js/fhem-client\.js\?v=[0-9a-f]{10}"},
    'maps helper modules to versioned URLs');
unlike($first, qr{"\.\./js/fhem-cms\.js":}, 'does not map the entry script itself');
my ($tokenOne) = $first =~ m{fhem-cms\.css\?v=([0-9a-f]+)};
is(FHEMCMS_Define({NAME => 'CMS'}, 'CMS FHEMCMS'), undef, 'redefines without asset changes');
is(read_file($pagePath), $first, 'keeps the page unchanged without asset changes');
write_file(File::Spec->catfile($assetRoot, 'components', 'cms-widget.js'), 'widget v2');
is(FHEMCMS_Define({NAME => 'CMS'}, 'CMS FHEMCMS'), undef, 'redefines after an asset change');
my ($tokenTwo) = read_file($pagePath) =~ m{fhem-cms\.css\?v=([0-9a-f]+)};
isnt($tokenTwo, $tokenOne, 'regenerates the page with a new token after an asset change');
ok(!-e "$pagePath.tmp", 'leaves no temporary page file behind');

# rebuild und automatische Auffrischung
my $assetFile = File::Spec->catfile($assetRoot, 'components', 'cms-widget.js');
write_file($assetFile, 'widget v3');
is(FHEMCMS_Set($hash, $name, 'rebuild'), undef, 'set rebuild regenerates the page');
my ($tokenThree) = read_file($pagePath) =~ m{fhem-cms\.css\?v=([0-9a-f]+)};
isnt($tokenThree, $tokenTwo, 'rebuild picks up changed assets');
like(FHEMCMS_Set($hash, $name, 'rebuild', 'x'), qr/keine Parameter/, 'rebuild rejects parameters');
write_file($assetFile, 'widget v4');
%main::FHEMCMS_LAST_REFRESH = ();
FHEMCMS_Summary('WEB', $name);
my ($tokenFour) = read_file($pagePath) =~ m{fhem-cms\.css\?v=([0-9a-f]+)};
isnt($tokenFour, $tokenThree, 'summary refreshes the page after asset changes');
write_file($assetFile, 'widget v5');
FHEMCMS_Summary('WEB', $name);
my ($tokenStill) = read_file($pagePath) =~ m{fhem-cms\.css\?v=([0-9a-f]+)};
is($tokenStill, $tokenFour, 'summary throttles repeated refreshes');

# purge
my $pName = 'cmsPurge';
my $pHash = {NAME => $pName};
is(FHEMCMS_Define($pHash, "$pName FHEMCMS"), undef, 'defines a device for purge tests');
my $pData = File::Spec->catdir($modPath, 'fhem-cms-data', $pName);
my $pPage = File::Spec->catdir($modPath, 'www', 'fhem-cms', $pName);
ok(-d $pData && -d $pPage, 'purge test device has data and page');
like(FHEMCMS_Set($pHash, $pName, 'purge'), qr/Bestaetigung/, 'purge needs a confirmation argument');
like(FHEMCMS_Set($pHash, $pName, 'purge', 'other'), qr/Device-Name/, 'purge rejects a wrong confirmation');
like(FHEMCMS_Set($pHash, $pName, 'purge', $pName, 'x'), qr/Bestaetigung/, 'purge rejects extra arguments');
ok(-d $pData && -d $pPage, 'failed purge keeps everything');

write_file(File::Spec->catfile($pPage, 'extra.txt'), 'mine');
like(FHEMCMS_Set($pHash, $pName, 'purge', $pName), qr/fremde Dateien \(extra\.txt\)/, 'purge refuses foreign files in the page folder');
ok(-d $pData && -d $pPage, 'refused purge keeps everything');
unlink(File::Spec->catfile($pPage, 'extra.txt'));

my $pIndex = File::Spec->catfile($pPage, 'index.html');
my $pOriginal = read_file($pIndex);
write_file($pIndex, "<html>hand made</html>\n");
like(FHEMCMS_Set($pHash, $pName, 'purge', $pName), qr/nicht von diesem Modul/, 'purge refuses a page without the module marker');
write_file($pIndex, $pOriginal);

my $moved = $pData . '.real';
rename($pData, $moved);
symlink($moved, $pData);
like(FHEMCMS_Set($pHash, $pName, 'purge', $pName), qr/Symlink/, 'purge refuses a symlinked data folder');
ok(-d $moved && -d $pPage, 'symlink refusal keeps targets');
unlink($pData);
rename($moved, $pData);

is(FHEMCMS_Set($pHash, $pName, 'purge', $pName), undef, 'purge removes data and page');
ok(!-e $pData && !-e $pPage, 'data and page folders are gone');
ok(-d File::Spec->catdir($modPath, 'www', 'fhem-cms'), 'purge keeps the shared asset folder');
like(FHEMCMS_Get($pHash, $pName, 'config'), qr/geloescht/, 'get is blocked after purge');
like(FHEMCMS_Set($pHash, $pName, 'rebuild'), qr/geloescht/, 'set is blocked after purge');
like(FHEMCMS_Summary('WEB', $pName), qr/Daten geloescht/, 'summary shows the purged state without a link');
ok(!-e $pData && !-e $pPage, 'blocked calls do not recreate the folders');
is(FHEMCMS_Define($pHash, "$pName FHEMCMS"), undef, 'redefine after purge works');
ok(-f File::Spec->catfile($pData, 'config.json') && -f $pIndex, 'redefine recreates data and page');
write_file(File::Spec->catfile($pData, 'config.json'),
    JSON::PP->new->utf8->canonical->encode(FHEMCMS_DefaultConfig()));

# restore dropdown
my $usage = FHEMCMS_Set($pHash, $pName, '?');
like($usage, qr/choose one of config draft publish:noArg discard:noArg restore(?::|\s)/, 'usage names restore');
write_file(File::Spec->catfile($pData, 'config.json.20200101-000000.bak'), read_file(File::Spec->catfile($pData, 'config.json')));
like(FHEMCMS_Set($pHash, $pName, '?'), qr/restore:config\.json\.20200101-000000\.bak/, 'usage lists backups as dropdown');
{
    local $main::FHEMCMS_USAGE_BACKUPS = 1;
    for my $i (1 .. 3) {
        write_file(File::Spec->catfile($pData, "config.json.2021010$i-000000.bak"), read_file(File::Spec->catfile($pData, 'config.json')));
    }
    my ($list) = FHEMCMS_Set($pHash, $pName, '?') =~ /restore:(\S+)/;
    is($list, 'config.json.20210103-000000.bak', 'usage limits the list to the newest backups');
}

# draft and publish
my $liveFile = File::Spec->catfile($pData, 'config.json');
my $draftFile = File::Spec->catfile($pData, 'draft.json');
my $liveBefore = read_file($liveFile);
my $backupsBefore = scalar(my @b0 = FHEMCMS_ListBackups($pData));
is(FHEMCMS_Get($pHash, $pName, 'status'), '{"draft":false}', 'status reports no draft');
is(FHEMCMS_Get($pHash, $pName, 'draft'), FHEMCMS_Get($pHash, $pName, 'config'), 'draft falls back to the live config');
like(FHEMCMS_Set($pHash, $pName, 'publish'), qr/keinen Entwurf/, 'publish needs a draft');
my $draftCfg = {schemaVersion => 4, theme => 'light', pages => [{id => 'start', title => 'Entwurf', widgets => []}]};
my $draftB64 = MIME::Base64::encode_base64(JSON::PP->new->utf8->encode($draftCfg), '');
is(FHEMCMS_Set($pHash, $pName, 'draft', $draftB64), undef, 'saves a draft');
ok(-f $draftFile, 'draft file exists');
is(read_file($liveFile), $liveBefore, 'saving a draft does not touch the live config');
is(scalar(my @b1 = FHEMCMS_ListBackups($pData)), $backupsBefore, 'saving a draft creates no backup');
is(FHEMCMS_Get($pHash, $pName, 'status'), '{"draft":true}', 'status reports the draft');
like(FHEMCMS_Get($pHash, $pName, 'draft'), qr/"title":"Entwurf"/, 'get draft returns the draft');
unlike(FHEMCMS_Get($pHash, $pName, 'config'), qr/Entwurf/, 'get config still returns the live config');
like(FHEMCMS_Set($pHash, $pName, 'draft', MIME::Base64::encode_base64('{"schemaVersion":4,"pages":[]}', '')),
    qr/\S/, 'rejects an invalid draft');
is(FHEMCMS_Set($pHash, $pName, 'discard'), undef, 'discards the draft');
ok(!-e $draftFile, 'draft file is gone after discard');
is(FHEMCMS_Set($pHash, $pName, 'discard'), undef, 'discard without a draft is fine');
FHEMCMS_Set($pHash, $pName, 'draft', $draftB64);
my $restoreFrom = (FHEMCMS_ListBackups($pData))[0];
my $draftBeforeRestore = read_file($draftFile);
is(FHEMCMS_Set($pHash, $pName, 'restore', $restoreFrom), undef, 'restore works while a draft exists');
ok(-f $draftFile, 'restore leaves the draft untouched');
is(read_file($draftFile), $draftBeforeRestore, 'restore preserves the existing draft content');
is(FHEMCMS_Set($pHash, $pName, 'publish'), undef, 'publishes the draft');
like(FHEMCMS_Get($pHash, $pName, 'config'), qr/"title":"Entwurf"/, 'live config now has the draft content');
is(JSON::PP::decode_json(FHEMCMS_Get($pHash, $pName, 'config'))->{theme}, 'light',
    'publishing preserves the light theme in the live config');
ok(!-e $draftFile, 'draft is removed after publish');
my @afterPublish = FHEMCMS_ListBackups($pData);
ok(scalar(@afterPublish) > $backupsBefore, 'publish creates a new backup version');
write_file($draftFile, '{kaputt');
like(FHEMCMS_Set($pHash, $pName, 'publish'), qr/Entwurf ist ungueltig/, 'publish refuses a broken draft');
like(FHEMCMS_Get($pHash, $pName, 'config'), qr/"title":"Entwurf"/, 'a refused publish keeps the live config');
unlink($draftFile);
like(FHEMCMS_Set($pHash, $pName, 'publish', 'x'), qr/keine Parameter/, 'publish takes no parameters');

# html text widgets
my $md5 = 'a' x 32;
my @validHtml = (
    '<p>Hallo <strong>Welt</strong> &amp; <em>mehr</em></p>',
    '<h1 class="cms-align-center">Titel</h1><ul><li>eins</li><li>zwei</li></ul>',
    '<p><a href="https://example.org/a?x=1&amp;y=2">Link</a> <a href="#/start">Seite</a></p>',
    '<table><thead><tr><th>A</th></tr></thead><tbody><tr><td class="cms-align-right">1</td></tr></tbody></table>',
    "<p><img src=\"media/$md5.png\" alt=\"Bild\" class=\"cms-img-left cms-w-50\"><br></p>",
    "<p><img src=\"media/$md5.png\" class=\"cms-w-33\"><br></p>",
    "<p><img src=\"media/$md5.png\" class=\"cms-w-35\"><br></p>",
    '<p><span style="color:#ff0000">rot</span> <span style="background-color:#ffe066">gelb</span> <span style="color:#00ff00;background-color:#000000">beides</span></p>',
    "<p>Zeile 1\n\tZeile 2 \"zitiert\" it's</p>",
    '',
);
is(FHEMCMS_ValidateHtml($_), undef, 'accepts html: ' . substr($_, 0, 30)) for @validHtml;

my @badHtml = (
    ['<script>alert(1)</script>', 'script tag'],
    ['<p onclick="x()">a</p>', 'event attribute'],
    ['<p style="color:red">a</p>', 'style attribute'],
    ['<span style="color:red">a</span>', 'named color'],
    ['<span style="color:#ff0000;position:fixed">a</span>', 'extra style property'],
    ['<span style="color:#ff0000;background:url(x)">a</span>', 'style with url'],
    ['<span style="color:#f00">a</span>', 'short hex color'],
    ['<span class="cms-align-left">a</span>', 'class on span'],
    ['<a href="javascript:alert(1)">x</a>', 'javascript link'],
    ['<a href="//evil.example/">x</a>', 'protocol relative link'],
    ['<a>x</a>', 'link without href'],
    ['<img src="https://evil.example/x.png">', 'external image'],
    ['<img src="media/../../x.png">', 'image path traversal'],
    ['<img src="media/' . $md5 . '.svgz">', 'compressed svg image'],
    ['<p>a</div>', 'mismatched close'],
    ['<p>a', 'unclosed element'],
    ['<p>a < b</p>', 'raw less-than'],
    ['<p>&copy;</p>', 'unknown entity'],
    ['<p class="evil">a</p>', 'unknown class'],
    ['<img src="media/' . $md5 . '.png" class="cms-align-left">', 'wrong class for image'],
    ['<img src="media/' . $md5 . '.png" class="cms-w-0">', 'width below 1 percent'],
    ['<img src="media/' . $md5 . '.png" class="cms-w-101">', 'width above 100 percent'],
    ['<br/>', 'self closing syntax'],
    ['<p href="#/x">a</p>', 'attribute on wrong tag'],
    ["<p>a\x01</p>", 'control character'],
    ['<iframe src="x"></iframe>', 'iframe'],
    ['<p class="cms-align-left" class="cms-align-right">a</p>', 'duplicate attribute'],
    ['<p>' . ('a' x 50001) . '</p>', 'too long'],
);
for my $case (@badHtml) {
    isnt(FHEMCMS_ValidateHtml($case->[0]), undef, "rejects html: $case->[1]");
}

my $hw = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [
    {id => 'h1', type => 'text', html => '<p>ok</p>', grid => {col => 1, row => 1, w => 4, h => 2}}]}]};
is(FHEMCMS_ValidateConfig($hw), undef, 'config with an html text widget is valid');
$hw->{pages}[0]{widgets}[0]{html} = '<script>x</script>';
like(FHEMCMS_ValidateConfig($hw), qr/Ungueltiger HTML-Text/, 'config with unsafe html is rejected');
$hw->{pages}[0]{widgets}[0]{html} = '<p>ok</p>';
$hw->{pages}[0]{widgets}[0]{markdown} = 'x';
isnt(FHEMCMS_ValidateConfig($hw), undef, 'a text widget cannot carry markdown and html');

# media
my $png = "\x89PNG\r\n\x1a\n" . ("\0" x 32);
my $mediaB64 = MIME::Base64::encode_base64($png, '');
my $mediaRes = FHEMCMS_Set($pHash, $pName, 'media', $mediaB64);
like($mediaRes, qr{\Amedia/[0-9a-f]{32}\.png\z}, 'media upload returns a relative path');
my $mediaFile = File::Spec->catfile($pPage, $mediaRes);
ok(-f $mediaFile, 'media file is stored below the page folder');
is(read_file($mediaFile), $png, 'media content is unchanged');
is(FHEMCMS_Set($pHash, $pName, 'media', $mediaB64), $mediaRes, 'same upload returns the same name');
is(FHEMCMS_Get($pHash, $pName, 'media'), '["' . substr($mediaRes, 6) . '"]', 'get media lists the file');
is(FHEMCMS_ValidateHtml("<p><img src=\"$mediaRes\"></p>"), undef, 'uploaded media path is valid html');
is(FHEMCMS_ValidateHtml('<p><img src="media/' . $md5 . '.svg"></p>'), undef, 'an SVG image asset reference is valid html');
like(FHEMCMS_Set($pHash, $pName, 'media', MIME::Base64::encode_base64("<svg xmlns='x'><script/></svg>" . ('a' x 20), '')),
    qr/Nur PNG/, 'media rejects svg');
like(FHEMCMS_Set($pHash, $pName, 'media', MIME::Base64::encode_base64("GIF89a" . ("\0" x 20), '')) , qr{\.gif\z}, 'media accepts gif');
like(FHEMCMS_Set($pHash, $pName, 'media', MIME::Base64::encode_base64("\xff\xd8\xff" . ("\0" x 20), '')), qr{\.jpg\z}, 'media stores jpeg as jpg');
like(FHEMCMS_Set($pHash, $pName, 'media', 'not base64!'), qr/Base64/, 'media rejects invalid base64');
like(FHEMCMS_Set($pHash, $pName, 'media', 'AAAA'), qr/leer/, 'media rejects tiny files');
{
    local $main::FHEMCMS_MAX_MEDIA_BYTES = 40;
    like(FHEMCMS_Set($pHash, $pName, 'media', MIME::Base64::encode_base64($png . ("\0" x 64), '')),
        qr/zu gross/, 'media rejects oversized files');
}
{
    local $main::FHEMCMS_MAX_MEDIA_FILES = 1;
    like(FHEMCMS_Set($pHash, $pName, 'media', MIME::Base64::encode_base64("\x89PNG\r\n\x1a\n" . ("\1" x 32), '')),
        qr/hoechstens 1 Bilder/, 'media limits the number of files');
}
like(FHEMCMS_Set($pHash, $pName, 'media'), qr/genau einen/, 'media needs a parameter');

write_file(File::Spec->catfile($pPage, 'media', 'evil.txt'), 'x');
like(FHEMCMS_Set($pHash, $pName, 'purge', $pName), qr/fremde Dateien/, 'purge refuses foreign files in the media folder');
unlink(File::Spec->catfile($pPage, 'media', 'evil.txt'));
is(FHEMCMS_Set($pHash, $pName, 'purge', $pName), undef, 'purge removes pages with media');
ok(!-e $pPage, 'media folder is removed with the page');
FHEMCMS_Define($pHash, "$pName FHEMCMS");

# text: Platzhalter im Textbaustein
{
    my $tcfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 'x1', type => 'text',
        html => '<p>Es sind {{Garten:temperature|round(1)|suffix( C)}} Grad.</p><table><tbody><tr><td>{{Lamp:state|map(on=An,off=Aus)}}</td></tr></tbody></table>',
        grid => {col => 1, row => 1, w => 3, h => 2}}]}]};
    is(FHEMCMS_ValidateConfig($tcfg), undef, 'text accepts placeholders');
    $tcfg->{pages}[0]{widgets}[0]{html} = '<p>' . join(' ', map { "{{Dev$_:state}}" } 1 .. 21) . '</p>';
    isnt(FHEMCMS_ValidateConfig($tcfg), undef, 'text rejects more than 20 placeholder devices');
    $tcfg->{pages}[0]{widgets}[0]{html} = '<p>' . join(' ', map { "{{Dev" . ($_ % 20) . ":state}}" } 1 .. 40) . '</p>';
    is(FHEMCMS_ValidateConfig($tcfg), undef, 'text accepts repeated placeholder devices');
}

# fhem-html: freies HTML mit Platzhaltern
{
    my $hcfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 'h1', type => 'fhem-html',
        html => '<div class="a">{{Temp:temperature|round(1)}}</div><style>.a{color:red}</style>', devices => ['Temp'],
        grid => {col => 1, row => 1, w => 3, h => 2}}]}]};
    is(FHEMCMS_ValidateConfig($hcfg), undef, 'fhem-html accepts safe html');
    my $w = $hcfg->{pages}[0]{widgets}[0];
    {
        open(my $dashboard, '<:encoding(UTF-8)', 't/fixtures/volvo_dashboard.html') or die $!;
        local $/;
        $w->{html} = <$dashboard>;
        $w->{devices} = ['MeinElch'];
        is(FHEMCMS_ValidateConfig($hcfg), undef, 'reported Volvo dashboard validates with corrected map URL');
        $w->{devices} = ['Temp'];
    }
    $w->{html} = '<span data-cms-class="Temp:temperature>25:hot; Lamp:state=on:an">x</span>';
    is(FHEMCMS_ValidateConfig($hcfg), undef, 'fhem-html accepts conditions');
    for my $good ('<span device="Temp" reading="temperature"></span>', '<td device="Temp" reading="@alias" filter="round(1)|suffix( C)">-</td>',
        '<span device="Temp" reading="state" filter="map(on=An,off=Aus)"></span>', '<p title="a device=b">x</p>',
        '<button type="button">Taste</button>',
        '<button type="button" set-device="LR_SAT" set-cmd="remoteControl OK">OK</button>',
        '<div set-device="LR_SAT" set-cmd="channel Das_Erste_HD">Das Erste</div>',
        '<span set-device="LR_SAT" set-cmd="remoteControl OK">OK</span>',
        '<a href="#target" set-device="LR_SAT" set-cmd="remoteControl OK">OK</a>',
        '<!-- Kopfzeile --><section style="display:grid;gap:14px"><figure><img src="{{Temp:imageUrl}}" alt="Bild"></figure></section>',
        '<a href="https://example.test/path?a=1&amp;b=2" target="_blank">Link</a>',
        '<img src="media/test.jpg"><div data-x="1">x</div>',
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="pv"><stop offset="0%" stop-color="#ff0"/></linearGradient></defs><path d="M0 0 L10 10" fill="url(#pv)"/></svg>',
        '<style>@keyframes flow{from{stroke-dashoffset:20}to{stroke-dashoffset:0}}.badge{position:absolute}.flow{position:relative;animation:flow 1s infinite}</style>',
        '<div style="position:fixed">Badge</div><div style="position:sticky">Badge</div>',
        '<style>@import "https://example.test/theme.css";.pv{background:url(media/pv.png)}</style>',
        '<style>@import url("https://example.test/theme.css") screen;.pv{fill:url(#pv)}</style>',
        '<div style="background:url(&quot;https://example.test/pv.png?a=1&amp;b=2&quot;)"></div>',
        '<iframe src="https://www.openstreetmap.org/export/embed.html?bbox=1%2C2%2C3%2C4&amp;layer=mapnik" width="100%" height="300" frameborder="0" loading="lazy"></iframe>') {
        $w->{html} = $good;
        is(FHEMCMS_ValidateConfig($hcfg), undef, "fhem-html accepts: $good");
    }
    for my $bad ('<script>alert(1)</script>', '<img src="javascript:x">', '<div onclick="x()">a</div>', '<a href="javascript:x">a</a>',
        '<iframe src="javascript:x"></iframe>', '<div style="background:url(javascript:x)">a</div>',
        '<style>@import "ftp://example.test/theme.css";</style>', '<!-- c', '<div', '<svg><foreignObject><p>x</p></foreignObject></svg>', "<p>a\x01</p>",
        '<style>.x{background:url(//example.test/x)}</style>', '<style>.x{background:url(data:image/svg+xml,x)}</style>',
        '<style>.x{background:u/**/rl(jav/**/ascript:x)}</style>', '<style>@import;</style>',
        '<style>.x{background:url("unterminated)}</style>', '<div style="background:url(&#106;avascript:x)"></div>',
        '<button set-device="LR_SAT">OK</button>', '<button set-cmd="remoteControl OK">OK</button>',
        '<p set-device="LR_SAT" set-cmd="on">On</p>',
        '<button set-device="' . ('D' x 65) . '" set-cmd="on">On</button>',
        '<button type="submit" set-device="LR_SAT" set-cmd="on">On</button>',
        '<button set-device="LR_SAT" set-cmd="remoteControl OK;shutdown">On</button>',
        '<button set-device="LR_SAT" set-cmd="remoteControl' . "\n" . 'OK">On</button>',
        '<button set-device="LR_SAT" set-cmd="on" onclick="x()">On</button>',
        '<iframe src="data:text/html,x"></iframe>',
        '<iframe src="https://openstreetmap.org/export/embed.html" srcdoc="x"></iframe>',
        '<iframe src="https://openstreetmap.org/export/embed.html" sandbox="allow-same-origin"></iframe>',
        '<iframe src="https://openstreetmap.org{{Temp:latitude}}%2C{{Temp:longitude}}"></iframe>',
        '<div style="width:{{Temp:state|prefix(1)}}%"></div>',
        '<div style="behavior:url(https://example.test/x)"></div>',
        '<style>.x{-moz-binding:url(https://example.test/x)}</style>',
        '<svg onload="x()"></svg>', '<svg><use href="https://example.test/x.svg"/></svg>',
        '<svg><animate attributeName="href"/></svg>', '<svg><path fill="url(https://example.test/x)"/></svg>',
        '<img src="//example.test/x">', '<img src="data:image/svg+xml,x">', '<img src="{{Temp:image|prefix(javascript:)}}">',
        '<span data-cms-class="bad">x</span>', 'a < b',
        '<span device="Temp">x</span>', '<span reading="a">x</span>', '<span device="a b" reading="c"></span>',
        '<span device="a" reading="c d"></span>', '<span device="a" reading="c" filter="x(<b>)"></span>',
        '<span device="a" reading="c" filter="round(1"></span>', '<span device="a" reading="c" onclick="x()"></span>', '<div class="a b>c">x</div>') {
        $w->{html} = $bad;
        isnt(FHEMCMS_ValidateConfig($hcfg), undef, "fhem-html rejects: $bad");
    }
    $w->{html} = 'x' x 50000;
    is(FHEMCMS_ValidateConfig($hcfg), undef, 'fhem-html accepts the maximum html length');
    $w->{html} = 'x' x 50001;
    isnt(FHEMCMS_ValidateConfig($hcfg), undef, 'fhem-html rejects too long html');
    $w->{html} = 'ok';
    for my $devices ('Temp', ['a b'], [map { "D$_" } 1 .. 21], ['A', 'A']) {
        $w->{devices} = $devices;
        isnt(FHEMCMS_ValidateConfig($hcfg), undef, 'fhem-html rejects invalid devices');
    }
    $w->{devices} = [];
    is(FHEMCMS_ValidateConfig($hcfg), undef, 'fhem-html accepts no devices');
    $w->{device} = 'X';
    isnt(FHEMCMS_ValidateConfig($hcfg), undef, 'fhem-html rejects unknown fields');
}

# fhem-switch: Zustand, Befehle und Icons
{
    my $scfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 's1', type => 'fhem-switch',
        device => 'Lamp', reading => 'state', on => 'on', off => 'off', icon => 'light_on', iconOff => 'light_off',
        title => 'Lampe', grid => {col => 1, row => 1, w => 3, h => 2}}]}]};
    is(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-switch accepts a complete config');
    my $w = $scfg->{pages}[0]{widgets}[0];
    for my $case (['on', 'on off'], ['off', 'off;shutdown'], ['on', 'off'], ['reading', 'a b'], ['device', 'x y'],
        ['icon', '../x'], ['iconOff', '/etc']) {
        my ($field, $bad) = @$case;
        my $old = $w->{$field};
        $w->{$field} = $bad;
        isnt(FHEMCMS_ValidateConfig($scfg), undef, "fhem-switch rejects $field=$bad");
        $w->{$field} = $old;
    }
    $w->{extra} = 1;
    isnt(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-switch rejects unknown fields');
    delete $w->{extra};
    delete $w->{off};
    isnt(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-switch requires off');
}

# fhem-button: fester Befehl
{
    my $bcfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 'b1', type => 'fhem-button',
        device => 'Lamp', command => 'toggle', label => 'Umschalten', icon => 'light_on', title => 'Lampe',
        grid => {col => 1, row => 1, w => 3, h => 2}}]}]};
    is(FHEMCMS_ValidateConfig($bcfg), undef, 'fhem-button accepts a complete config');
    my $w = $bcfg->{pages}[0]{widgets}[0];
    for my $case (['command', 'on off'], ['command', 'on;shutdown'], ['command', ''], ['device', 'x y'],
        ['label', ''], ['label', 'x' x 33], ['label', "a\nb"], ['icon', '../x']) {
        my ($field, $bad) = @$case;
        my $old = $w->{$field};
        $w->{$field} = $bad;
        isnt(FHEMCMS_ValidateConfig($bcfg), undef, "fhem-button rejects $field");
        $w->{$field} = $old;
    }
    $w->{value} = 'x';
    isnt(FHEMCMS_ValidateConfig($bcfg), undef, 'fhem-button rejects unknown fields');
    delete $w->{value};
    delete $w->{command};
    isnt(FHEMCMS_ValidateConfig($bcfg), undef, 'fhem-button requires command');
}

# fhem-slider: Set-Befehl und angezeigtes Reading
{
    my $scfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 's1', type => 'fhem-slider',
        device => 'Dimmer', command => 'pct', reading => 'pct', title => 'Helligkeit',
        grid => {col => 1, row => 1, w => 12, h => 3}}]}]};
    is(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-slider accepts a complete config');
    my $w = $scfg->{pages}[0]{widgets}[0];
    for my $case (['device', 'bad device'], ['command', 'pct;shutdown'], ['reading', 'bad reading']) {
        my ($field, $bad) = @$case;
        my $old = $w->{$field};
        $w->{$field} = $bad;
        isnt(FHEMCMS_ValidateConfig($scfg), undef, "fhem-slider rejects invalid $field");
        $w->{$field} = $old;
    }
    $w->{range} = {min => 0, max => 5000, step => 1};
    is(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-slider accepts an explicit numeric range');
    for my $range ({min => 0, max => 5000, step => 0}, {min => 1, max => 1, step => 1},
        {min => 0, max => 5000, step => 0.1}, {min => '0', max => 5000, step => 1},
        {min => 0, max => 5000, step => 1, extra => 1}, {min => 0, max => 5000}) {
        $w->{range} = $range;
        isnt(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-slider rejects invalid manual range');
    }
    delete $w->{range};
    delete $w->{command};
    isnt(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-slider requires a set command');
}

# fhem-value: Einheit und Icon
{
    my $vcfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 'v1', type => 'fhem-value',
        device => 'Temp', reading => 'temperature', unit => '°C', icon => 'temp_temperature',
        grid => {col => 1, row => 1, w => 3, h => 1}}]}]};
    is(FHEMCMS_ValidateConfig($vcfg), undef, 'fhem-value accepts unit and icon');
    my $w = $vcfg->{pages}[0]{widgets}[0];
    $w->{showSparkline} = JSON::PP::true;
    $w->{range} = '24h';
    is(FHEMCMS_ValidateConfig($vcfg), undef, 'fhem-value accepts a sparkline and history range');
    $w->{showSparkline} = 'yes';
    isnt(FHEMCMS_ValidateConfig($vcfg), undef, 'fhem-value rejects an invalid sparkline flag');
    $w->{showSparkline} = JSON::PP::false;
    $w->{range} = 'invalid';
    isnt(FHEMCMS_ValidateConfig($vcfg), undef, 'fhem-value rejects an invalid history range');
    delete @$w{qw(showSparkline range)};
    delete @$w{qw(unit icon)};
    is(FHEMCMS_ValidateConfig($vcfg), undef, 'unit and icon are optional');
    for my $case (['unit', '', 'empty unit'], ['unit', 'x' x 17, 'long unit'], ['unit', "a\nb", 'unit with control char'],
        ['icon', '../etc/passwd', 'icon path traversal'], ['icon', 'a b', 'icon with space'], ['icon', '/abs', 'absolute icon'],
        ['icon', '', 'empty icon']) {
        $w->{$case->[0]} = $case->[1];
        isnt(FHEMCMS_ValidateConfig($vcfg), undef, "rejects $case->[2]");
        delete $w->{$case->[0]};
    }
    $w->{title} = 'Wohnzimmer';
    is(FHEMCMS_ValidateConfig($vcfg), undef, 'fhem-value accepts an optional title');
    for my $bad ('x' x 65, "a\nb") {
        $w->{title} = $bad;
        isnt(FHEMCMS_ValidateConfig($vcfg), undef, 'fhem-value rejects an invalid title');
    }
    delete $w->{title};
    $w->{icon} = 'weather/sunny';
    is(FHEMCMS_ValidateConfig($vcfg), undef, 'icon may contain a subdirectory');
}

# fhem-clock: lokale Uhr und Darstellung
{
    my $ccfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 'c1', type => 'fhem-clock',
        style => 'analog', showSeconds => JSON::PP::true, showDate => JSON::PP::false, showWeekday => JSON::PP::true,
        grid => {col => 1, row => 1, w => 12, h => 4}}]}]};
    is(FHEMCMS_ValidateConfig($ccfg), undef, 'fhem-clock accepts a complete config');
    my $w = $ccfg->{pages}[0]{widgets}[0];
    $w->{style} = 'system';
    like(FHEMCMS_ValidateConfig($ccfg), qr/Uhr-Darstellung/, 'fhem-clock rejects an unsupported style');
    $w->{style} = 'date';
    $w->{showSeconds} = 'yes';
    like(FHEMCMS_ValidateConfig($ccfg), qr/showSeconds/, 'fhem-clock requires a boolean option');
    $w->{showSeconds} = JSON::PP::false;
    $w->{device} = 'Lamp';
    like(FHEMCMS_ValidateConfig($ccfg), qr/Unbekanntes Feld/, 'fhem-clock rejects device fields');
}

# fhem-solarflow: lesender Energiefluss, Device und Reading je Station
{
    my $src = sub { return {device => $_[0], reading => $_[1]} };
    my $scfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 'f1', type => 'fhem-solarflow',
        readings => {pv => $src->('Inverter', 'power'), home => $src->('Meter', 'home'), grid => $src->('Meter', 'grid'),
            battery => $src->('Battery', 'power'), soc => $src->('Battery', 'soc')},
        unit => 'W', invertGrid => JSON::PP::false, invertBattery => JSON::PP::true, threshold => 10,
        grid => {col => 1, row => 1, w => 20, h => 14}}]}]};
    is(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-solarflow accepts readings from different devices');
    my $w = $scfg->{pages}[0]{widgets}[0];
    $w->{readings} = {pv => $src->('Inverter', 'power')};
    delete @{$w}{qw(unit invertGrid invertBattery threshold)};
    is(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-solarflow accepts only the PV source');
    $w->{readings} = {home => $src->('Meter', 'home')};
    like(FHEMCMS_ValidateConfig($scfg), qr/Pflichtfeld 'pv'/, 'fhem-solarflow requires the PV source');
    $w->{readings} = {pv => $src->('a b', 'power')};
    like(FHEMCMS_ValidateConfig($scfg), qr/readings\.pv\.device/, 'fhem-solarflow rejects an invalid device name');
    $w->{readings} = {pv => $src->('Inverter', 'a b')};
    like(FHEMCMS_ValidateConfig($scfg), qr/readings\.pv\.reading/, 'fhem-solarflow rejects an invalid reading name');
    $w->{readings} = {pv => {device => 'Inverter'}};
    like(FHEMCMS_ValidateConfig($scfg), qr/Pflichtfeld 'reading'/, 'fhem-solarflow requires device and reading');
    $w->{readings} = {pv => 'power'};
    like(FHEMCMS_ValidateConfig($scfg), qr/muss ein Objekt sein/, 'fhem-solarflow requires objects without a shared device');
    $w->{readings} = {pv => $src->('I', 'p'), extra => $src->('I', 'x')};
    like(FHEMCMS_ValidateConfig($scfg), qr/Unbekanntes Feld/, 'fhem-solarflow rejects unknown stations');
    $w->{readings} = {pv => $src->('I', 'p')};
    $w->{unit} = 'MW';
    like(FHEMCMS_ValidateConfig($scfg), qr/Einheit/, 'fhem-solarflow rejects an unsupported unit');
    delete $w->{unit};
    $w->{invertGrid} = 'yes';
    like(FHEMCMS_ValidateConfig($scfg), qr/invertGrid/, 'fhem-solarflow requires boolean options');
    delete $w->{invertGrid};
    $w->{threshold} = 5000;
    like(FHEMCMS_ValidateConfig($scfg), qr/Schwellwert/, 'fhem-solarflow rejects an out-of-range threshold');
    delete $w->{threshold};
    # Aelteres Format mit gemeinsamem Device bleibt lesbar
    $w->{device} = 'Solix';
    $w->{readings} = {pv => 'solar_power', soc => 'soc'};
    is(FHEMCMS_ValidateConfig($scfg), undef, 'fhem-solarflow still accepts the legacy single-device format');
    $w->{device} = 'a b';
    like(FHEMCMS_ValidateConfig($scfg), qr/device/, 'fhem-solarflow rejects an invalid legacy device');
}

# fhem-icon: lesende Statuszuordnungen
{
    my $icfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 'i1', type => 'fhem-icon',
        device => 'Window', reading => 'state', states => [
            {value => 'open', icon => 'fts_window_1w_open', color => '#ff0000'},
            {value => 'closed', icon => 'fts_window_1w', color => '#00aa00'}
        ], grid => {col => 1, row => 1, w => 6, h => 4}}]}]};
    is(FHEMCMS_ValidateConfig($icfg), undef, 'fhem-icon accepts a complete config');
    my $w = $icfg->{pages}[0]{widgets}[0];
    $w->{states}[0]{icon} = '../etc/passwd';
    like(FHEMCMS_ValidateConfig($icfg), qr/Ungueltiges Icon/, 'fhem-icon rejects an unsafe icon path');
    $w->{states}[0]{icon} = 'fts_window_1w_open';
    $w->{states}[0]{color} = 'red';
    like(FHEMCMS_ValidateConfig($icfg), qr/Ungueltige Farbe/, 'fhem-icon requires a hex color');
    $w->{states}[0]{color} = '#ff0000';
    $w->{states}[1]{value} = 'open';
    like(FHEMCMS_ValidateConfig($icfg), qr/Doppelter Wert/, 'fhem-icon rejects duplicate reading values');
    $w->{states}[1]{value} = 'closed';
    $w->{states}[0]{extra} = 'x';
    like(FHEMCMS_ValidateConfig($icfg), qr/Unbekanntes Feld/, 'fhem-icon rejects unknown mapping fields');
}

# fhem-table: mehrere Devices und Readings
{
    my $rcfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 'r1', type => 'fhem-table',
        deviceLabel => 'Thermometer:',
        rows => [{device => 'Temp', reading => 'temperature', unit => '°C'}, {device => 'Lamp', reading => 'state'}],
        grid => {col => 1, row => 1, w => 24, h => 8}}]}]};
    is(FHEMCMS_ValidateConfig($rcfg), undef, 'fhem-table accepts multiple devices and readings');
    my $tw = $rcfg->{pages}[0]{widgets}[0];
    @{$tw}{qw(sum sumLabel)} = (JSON::PP::true, 'Gesamt');
    is(FHEMCMS_ValidateConfig($rcfg), undef, 'fhem-table accepts sum and sumLabel');
    $tw->{sum} = 'ja';
    like(FHEMCMS_ValidateConfig($rcfg), qr/sum/, 'fhem-table rejects non-boolean sum');
    $tw->{sum} = JSON::PP::true;
    $tw->{sumLabel} = '';
    like(FHEMCMS_ValidateConfig($rcfg), qr/Summen/, 'fhem-table rejects empty sumLabel');
    $tw->{sumLabel} = 'Gesamt';
    @{$tw}{qw(hideHeader valueLabel hideValueLabel hideSumLabel sumUnit)} = (JSON::PP::true, 'Menge', JSON::PP::true, JSON::PP::true, 'km');
    is(FHEMCMS_ValidateConfig($rcfg), undef, 'fhem-table accepts header, value label and sum unit options');
    $tw->{sumUnit} = '';
    is(FHEMCMS_ValidateConfig($rcfg), undef, 'fhem-table accepts empty sumUnit (no unit)');
    $tw->{sumUnit} = 'x' x 17;
    like(FHEMCMS_ValidateConfig($rcfg), qr/Summen-Einheit/, 'fhem-table rejects too long sumUnit');
    $tw->{sumUnit} = 'km';
    $tw->{valueLabel} = '';
    like(FHEMCMS_ValidateConfig($rcfg), qr/Wertespalten/, 'fhem-table rejects empty valueLabel');
    $tw->{valueLabel} = 'Menge';
    $tw->{hideHeader} = 'nein';
    like(FHEMCMS_ValidateConfig($rcfg), qr/hideHeader/, 'fhem-table rejects non-boolean hideHeader');
    delete @{$tw}{qw(sum sumLabel hideHeader valueLabel hideValueLabel hideSumLabel sumUnit)};
    my $w = $rcfg->{pages}[0]{widgets}[0];
    $w->{deviceLabel} = "bad\nlabel";
    like(FHEMCMS_ValidateConfig($rcfg), qr/Tabellen-Bezeichnung/, 'fhem-table rejects control characters in its column heading');
    $w->{deviceLabel} = 'Thermometer:';
    $w->{rows}[0]{unit} = '°C' x 9;
    like(FHEMCMS_ValidateConfig($rcfg), qr/Einheit in rows/, 'fhem-table rejects oversized units');
    $w->{rows}[0]{unit} = '°C';
    $w->{rows}[0]{unit} = "°C\n";
    like(FHEMCMS_ValidateConfig($rcfg), qr/Einheit in rows/, 'fhem-table rejects control characters in units');
    $w->{rows}[0]{unit} = '°C';
    $w->{rows}[0]{label} = 'Wohnzimmer';
    is(FHEMCMS_ValidateConfig($rcfg), undef, 'fhem-table accepts a row label');
    $w->{rows}[0]{label} = 'x' x 33;
    like(FHEMCMS_ValidateConfig($rcfg), qr/Bezeichner in rows/, 'fhem-table rejects oversized row labels');
    $w->{rows}[0]{label} = "a\n";
    like(FHEMCMS_ValidateConfig($rcfg), qr/Bezeichner in rows/, 'fhem-table rejects control characters in row labels');
    delete $w->{rows}[0]{label};
    $w->{rows}[1]{device} = 'bad device';
    like(FHEMCMS_ValidateConfig($rcfg), qr/rows.device/, 'fhem-table rejects invalid device names');
    $w->{rows}[1]{device} = 'Temp';
    $w->{rows}[1]{reading} = 'temperature';
    like(FHEMCMS_ValidateConfig($rcfg), qr/Doppelte Device\/Reading-Kombination/, 'fhem-table rejects duplicate pairs');
    $w->{rows}[1]{device} = 'Lamp';
    $w->{rows}[1]{reading} = 'state';
    $w->{rows}[0]{extra} = 'x';
    like(FHEMCMS_ValidateConfig($rcfg), qr/Unbekanntes Feld/, 'fhem-table rejects unknown row fields');
}

my $iconDir = File::Spec->catdir($modPath, 'www', 'images', 'default', 'sub');
make_path($iconDir);
write_file(File::Spec->catfile($modPath, 'www', 'images', 'default', 'lamp.svg'), '<svg/>');
write_file(File::Spec->catfile($iconDir, 'door.png'), 'x');
write_file(File::Spec->catfile($modPath, 'www', 'images', 'default', 'notes.txt'), 'x');
write_file(File::Spec->catfile($modPath, 'www', 'images', 'default', 'bad name.svg'), 'x');
is_deeply([FHEMCMS_ListIcons()], ['lamp', 'sub/door'], 'lists logical icon names without extension and invalid files');
like(FHEMCMS_Get({NAME => $name}, $name, 'icons'), qr/\["lamp","sub\/door"\]/, 'get icons returns JSON');

# fhem-chart: Widget-Schema
{
    my $ccfg = {schemaVersion => 4, pages => [{id => 'p', title => 'P', widgets => [{id => 'g1', type => 'fhem-chart',
        device => 'Temp', reading => 'temperature', unit => '°C', range => '7d', granularity => '1h', source => 'filelog',
        grid => {col => 1, row => 1, w => 24, h => 10}}]}]};
    is(FHEMCMS_ValidateConfig($ccfg), undef, 'fhem-chart accepts a complete config');
    my $w = $ccfg->{pages}[0]{widgets}[0];
    for my $bad (['device', 'bad device'], ['reading', ''], ['range', '1y'], ['granularity', 'week'], ['source', 'sql'],
        ['unit', "a\nb"], ['unit', 'x' x 17]) {
        my ($field, $value) = @{$bad};
        my $old = $w->{$field};
        $w->{$field} = $value;
        isnt(FHEMCMS_ValidateConfig($ccfg), undef, "fhem-chart rejects invalid $field");
        $w->{$field} = $old;
    }
    $w->{extra} = 1;
    like(FHEMCMS_ValidateConfig($ccfg), qr/Unbekanntes Feld/, 'fhem-chart rejects unknown fields');
}

# Verlauf aus FileLog und DbLog
{
    my $logDir = tempdir(CLEANUP => 1);
    my $logFile = File::Spec->catfile($logDir, 'hist.log');
    my $now = time();
    my @lines;
    for my $i (0 .. 9) {
        my $t = $now - (9 - $i) * 600;
        push(@lines, POSIX::strftime('%Y-%m-%d_%H:%M:%S', localtime($t)) . ' Temp temperature: ' . (20 + $i));
    }
    push(@lines, POSIX::strftime('%Y-%m-%d_%H:%M:%S', localtime($now)) . ' Temp humidity: 55');
    push(@lines, POSIX::strftime('%Y-%m-%d_%H:%M:%S', localtime($now)) . ' Other temperature: 99');
    push(@lines, POSIX::strftime('%Y-%m-%d_%H:%M:%S', localtime($now)) . ' Temp state: on');
    push(@lines, POSIX::strftime('%Y-%m-%d_%H:%M:%S', localtime($now - 9 * 86400)) . ' Temp old: 4');
    write_file($logFile, join("\n", @lines) . "\n");
    $main::defs{HistLog} = {NAME => 'HistLog', TYPE => 'FileLog', REGEXP => 'Temp:.*', logfile => $logFile};
    $main::defs{Temp} = {NAME => 'Temp', TYPE => 'dummy'};
    $main::defs{Other} = {NAME => 'Other', TYPE => 'dummy'};
    %main::FHEMCMS_HISTORY_CACHE = ();

    my @historyJobs;
    my $failWorkerStart = 0;
    local *main::BlockingCall = sub {
        my ($worker, $arg, $finish, $timeout, $abort, $abortArg) = @_;
        return {pid => 'WAITING:'} if ($failWorkerStart);
        push(@historyJobs, {
            worker => $worker, arg => $arg, finish => $finish, timeout => $timeout,
            abort => $abort, abortArg => $abortArg,
        });
        return {pid => scalar(@historyJobs) + 1000};
    };
    my $pendingReadings = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logreadings', 'Temp'));
    is($pendingReadings->{status}, 'pending', 'FileLog reading discovery runs in a background worker');
    is($historyJobs[0]{worker}, 'FHEMCMS_LogIndexWorker', 'initial discovery uses the shared index worker');
    FHEMCMS_LogIndexDone(FHEMCMS_LogIndexWorker($historyJobs[0]{arg}));
    FHEMCMS_Get({NAME => $name}, $name, 'logreadings', 'Temp');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[-1]{arg}));
    my $readings = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logreadings', 'Temp'));
    is($readings->{source}, 'filelog', 'logreadings falls back to the FileLog');
    is_deeply($readings->{readings}, ['humidity', 'old', 'state', 'temperature'],
        'logreadings includes readings older than seven days');
    is(JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logdevices', 'filelog'))->{status},
        'pending', 'bulk device discovery reads the cache asynchronously');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[-1]{arg}));
    my $cachedDevices = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logdevices', 'filelog'));
    is_deeply($cachedDevices->{devices}, [qw(Other Temp)], 'bulk device discovery returns indexed devices');
    {
        local $main::defs{WEB_connection_a} = {NAME => 'WEB_connection_a', TYPE => 'FHEMWEB', TEMPORARY => 1};
        my $before = scalar @historyJobs;
        my $withConnection = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logdevices', 'filelog'));
        is_deeply($withConnection->{devices}, [qw(Other Temp)],
            'temporary web connections do not invalidate the bulk discovery result');
        is(scalar @historyJobs, $before, 'temporary web connections do not start a new worker');
    }
    {
        no warnings 'redefine';
        local $main::FW_chash = {NAME => 'restricted'};
        local *main::Authorized = sub { return $_[2] ne 'Other'; };
        like(FHEMCMS_Get({NAME => $name}, $name, 'logreadings', 'Other', 'filelog'), qr/Zugriff/,
            'reading lookup respects FHEMWEB device permissions');
        is(JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logdevices', 'filelog'))->{status},
            'pending', 'restricted user receives a separate bulk query');
        FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[-1]{arg}));
        my $restricted = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logdevices', 'filelog'));
        is_deeply($restricted->{devices}, ['Temp'], 'bulk lookup does not expose a forbidden device');
    }
    {
        local $main::FHEMCMS_HISTORY_MAX_LINES = 3;
        my $partial = JSON::PP::decode_json(FHEMCMS_LogReadingsData($name, 'Temp', 'filelog'));
        ok($partial->{truncated}, 'limited FileLog reading discovery reports incomplete results');
    }

    my $fileHistoryPending = JSON::PP::decode_json(
        FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'raw'));
    is($fileHistoryPending->{status}, 'pending', 'FileLog history starts in a background worker');
    is($historyJobs[-1]{worker}, 'FHEMCMS_HistoryWorker', 'FileLog history uses the managed worker');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[-1]{arg}));
    my $history = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'raw'));
    is($history->{source}, 'filelog', 'history reads the FileLog');
    is(scalar(@{$history->{points}}), 10, 'history returns only the matching numeric rows');
    is($history->{points}[0][1] + 0, 20, 'history keeps the values in time order');
    is($history->{summary}{last}, 29, 'summary uses the last raw value');
    is($history->{summary}{average}, 24.5, 'summary uses the average of all raw values');
    is($history->{summary}{min}, 20, 'summary uses the minimum of all raw values');
    is($history->{summary}{max}, 29, 'summary uses the maximum of all raw values');
    {
        my $emptyLog = File::Spec->catfile($logDir, 'empty.log');
        write_file($emptyLog, '');
        local $main::defs{A_Empty} = {NAME => 'A_Empty', TYPE => 'FileLog',
            REGEXP => 'Other:.*', logfile => $emptyLog};
        local $main::defs{HistLog}{REGEXP} = 'Other:.*';
        %main::FHEMCMS_HISTORY_JOBS = ();
        %main::FHEMCMS_HISTORY_CACHE = ();
        @historyJobs = ();
        FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'raw', 'filelog');
        FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[0]{arg}));
        my $historic = JSON::PP::decode_json(
            FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'raw', 'filelog'));
        is($historic->{summary}{last}, 29,
            'history searches multiple FileLogs even when the current regexp no longer matches');
    }
    {
        my $archiveDir = File::Spec->catdir($logDir, 'archive');
        make_path($archiveDir);
        my $timestamp = POSIX::strftime('%Y-%m-%d_%H:%M:%S', localtime($now - 60));
        my $text = "$timestamp.123 Temp temperature: 42\n";
        my $archive = File::Spec->catfile($archiveDir, 'archived.log.gz');
        gzip(\$text => $archive) or die 'gzip fixture failed';
        local $main::attr{ArchivedLog}{archivedir} = $archiveDir;
        my $log = {NAME => 'ArchivedLog', TYPE => 'FileLog',
            logfile => File::Spec->catfile($logDir, 'archived.log')};
        my ($rows, $truncated, $error) = FHEMCMS_HistoryRows($name, 'filelog', $log,
            'Temp', 'temperature', $now - 3600, $now);
        is($error, undef, 'history reads gzip archives successfully');
        is_deeply($rows, [[$now - 60, 42]], 'archived values are available in history');
        ok(!$truncated, 'archive history is not truncated');
    }

    %main::FHEMCMS_HISTORY_CACHE = ();
    my $bucketedPending = JSON::PP::decode_json(
        FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', '1h'));
    is($bucketedPending->{status}, 'pending', 'FileLog aggregation starts in a background worker');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[-1]{arg}));
    my $bucketed = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', '1h'));
    ok(scalar(@{$bucketed->{points}}) <= 3, 'history aggregates into hour buckets');
    my ($min, $max) = (1e9, -1e9);
    for my $point (@{$bucketed->{points}}) {
        $min = $point->[2] if ($point->[2] < $min);
        $max = $point->[3] if ($point->[3] > $max);
    }
    is($min, 20, 'bucket minimum is kept');
    is($max, 29, 'bucket maximum is kept');
    is_deeply($bucketed->{summary}, $history->{summary}, 'summary is independent of bucket sizes');
    my $customRange = ($now - 3600) . '_' . $now;
    %main::FHEMCMS_HISTORY_CACHE = ();
    FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', $customRange, '1w', 'filelog');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[-1]{arg}));
    my $custom = JSON::PP::decode_json(
        FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', $customRange, '1w', 'filelog'));
    is($custom->{from}, $now - 3600, 'custom history retains its exact start');
    is($custom->{to}, $now, 'custom history retains its exact end');
    is($custom->{step}, 10080, 'custom history supports calendar weeks');
    my $dec31 = Time::Local::timelocal(0, 0, 12, 31, 11, 2023);
    my $jan1 = Time::Local::timelocal(0, 0, 12, 1, 0, 2024);
    isnt(FHEMCMS_HistoryBucket($dec31, '1w', 10080), FHEMCMS_HistoryBucket($jan1, '1w', 10080),
        'calendar weeks start on Monday at year boundaries');
    isnt(FHEMCMS_HistoryBucket($dec31, '1mo', 43200), FHEMCMS_HistoryBucket($jan1, '1mo', 43200),
        'calendar months respect year boundaries');
    isnt(FHEMCMS_HistoryBucket($dec31, '1y', 525600), FHEMCMS_HistoryBucket($jan1, '1y', 525600),
        'calendar years respect year boundaries');
    {
        no warnings 'redefine';
        local *main::FHEMCMS_HistoryRows = sub { return ([[$dec31, 2], [$jan1, 4]], 0, undef); };
        for my $granularity ('1w', '1mo', '1y') {
            my ($encoded, $error) = FHEMCMS_HistoryData($name, 'filelog', $main::defs{HistLog},
                'Temp', 'temperature', ($dec31 - 1) . '_' . ($jan1 + 1), $granularity);
            is($error, undef, "$granularity history aggregation succeeds");
            is_deeply([map { $_->[1] } @{JSON::PP::decode_json($encoded)->{points}}], [2, 4],
                "$granularity history keeps distinct calendar buckets");
        }
    }
    like(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '1_400000000', 'auto'),
        qr/Zeitraum/, 'custom history rejects an excessive span');
    my $tenStart = Time::Local::timegm(0, 0, 0, 1, 0, 2020);
    my $tenEnd = Time::Local::timegm(0, 0, 0, 1, 0, 2030);
    ok(scalar(FHEMCMS_HistoryBounds("${tenStart}_${tenEnd}", $now)), 'ten calendar years are accepted');
    ok(!scalar(FHEMCMS_HistoryBounds($tenStart . '_' . ($tenEnd + 7200), $now)),
        'more than ten years plus DST tolerance is rejected');
    {
        local $main::FHEMCMS_HISTORY_MAX_ROWS = 3;
        my ($limited, $limitedError) = FHEMCMS_HistoryData($name, 'filelog', $main::defs{HistLog},
            'Temp', 'temperature', '24h', 'raw');
        is($limitedError, undef, 'limited FileLog read succeeds');
        ok(JSON::PP::decode_json($limited)->{truncated}, 'FileLog row limit is explicitly reported');
    }

    like(FHEMCMS_Get({NAME => $name}, $name, 'history', 'bad device', 'temperature'), qr/Ungueltiges Device/, 'history validates the device');
    like(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '10y'), qr/Zeitraum/, 'history validates the range');
    like(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'auto', 'sql'), qr/Quelle/, 'history validates the source');
    is(JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Lamp', 'state', '24h', 'auto', 'filelog'))->{status},
        'pending', 'history checks actual FileLog contents asynchronously');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[-1]{arg}));
    my $emptyHistory = JSON::PP::decode_json(
        FHEMCMS_Get({NAME => $name}, $name, 'history', 'Lamp', 'state', '24h', 'auto', 'filelog'));
    is($emptyHistory->{rows}, 0, 'history reports no rows when no FileLog has the requested data');

    no warnings 'once';
    local *main::DbLog_Get = sub {
        my ($dbHash, $dbName, $in, $out, @rest) = @_;
        die 'inherited DbLog handle was reused' if (defined($dbHash->{DBHU}));
        $dbHash->{DBHU} = 'worker connection';
        return '{"data":[]}' if ($out eq 'webchart' && $rest[2] eq 'Temp');
        return '{"data":[{"READING":"power"},{"READING":"bad name"}]}' if ($out eq 'webchart');
        return () if ($out eq 'array' && ($rest[-1] // '') eq 'Temp:temperature');
        return ({tstamp => POSIX::strftime('%Y-%m-%d %H:%M:%S', localtime(time() - 60)), value => '12.5 W'},
            {tstamp => 'broken', value => '1'});
    };
    $main::defs{HistDb} = {NAME => 'HistDb', TYPE => 'DbLog', DBHU => 'parent connection'};
    my ($indexDir) = FHEMCMS_LogIndexRoot();
    my ($index) = FHEMCMS_LogIndexRead($indexDir);
    $index->{sources}{dblog}{HistDb} = {Meter => {power => 1}};
    $index->{fingerprint} = FHEMCMS_LogIndexFingerprint();
    is(FHEMCMS_LogIndexWrite($indexDir, $index), undef, 'prepares a shared DbLog index fixture');
    my ($isolatedResult, $isolatedError) = FHEMCMS_DbLogCall(
        $main::defs{HistDb}, 'webchart', 'from', 'to', 'Temp', 'getreadings');
    is($isolatedError, undef, 'DbLog call does not reuse an inherited handle');
    is($main::defs{HistDb}{DBHU}, 'parent connection', 'DbLog call restores the original handle');
    {
        no warnings 'redefine';
        local *main::DbLog_Get = sub { die 'database unavailable'; };
        like(FHEMCMS_LogReadingsData($name, 'Unknown', 'auto'), qr/DbLog-Abfrage fehlgeschlagen/,
            'DbLog failure is not hidden by an empty FileLog fallback');
    }
    %main::FHEMCMS_HISTORY_CACHE = ();
    %main::FHEMCMS_HISTORY_JOBS = ();
    @historyJobs = ();
    my $fallbackPending = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logreadings', 'Temp'));
    is($fallbackPending->{status}, 'pending', 'DbLog-to-FileLog fallback is checked asynchronously');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[0]{arg}));
    my $fallbackReadings = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logreadings', 'Temp'));
    is($fallbackReadings->{source}, 'filelog', 'logreadings falls back to FileLog when DbLog has no data');
    ok((grep { $_ eq 'temperature' } @{$fallbackReadings->{readings}}),
        'FileLog fallback preserves its logged readings');

    %main::FHEMCMS_HISTORY_CACHE = ();
    %main::FHEMCMS_HISTORY_JOBS = ();
    @historyJobs = ();
    FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'auto', 'auto');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[0]{arg}));
    my $fallbackHistory = JSON::PP::decode_json(
        FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'auto', 'auto'));
    is($fallbackHistory->{source}, 'filelog', 'automatic history falls back when DbLog has no data');
    is($fallbackHistory->{summary}{last}, 29, 'fallback returns the real latest FileLog value');
    %main::FHEMCMS_HISTORY_CACHE = ();
    %main::FHEMCMS_HISTORY_JOBS = ();
    @historyJobs = ();
    FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'auto', 'dblog');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[0]{arg}));
    my $explicitDb = JSON::PP::decode_json(
        FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'auto', 'dblog'));
    is($explicitDb->{source}, 'dblog', 'explicit DbLog selection never falls back');
    is($explicitDb->{summary}, undef, 'empty history has no summary');
    {
        local $main::attr{$name}{historySource} = 'dblog';
        %main::FHEMCMS_HISTORY_JOBS = ();
        @historyJobs = ();
        FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'auto', 'auto');
        is(scalar(@historyJobs), 1, 'changed source preference does not reuse an automatic fallback cache');
        FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[0]{arg}));
        my $preferred = JSON::PP::decode_json(
            FHEMCMS_Get({NAME => $name}, $name, 'history', 'Temp', 'temperature', '24h', 'auto', 'auto'));
        is($preferred->{source}, 'dblog', 'explicit CMS DbLog preference prevents automatic fallback');
    }
    is(FHEMCMS_ReadingNumber('1e999'), undef, 'non-finite history values are rejected');

    %main::FHEMCMS_HISTORY_CACHE = ();
    %main::FHEMCMS_HISTORY_JOBS = ();
    @historyJobs = ();
    my $dbReadingsPending = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logreadings', 'Meter'));
    is($dbReadingsPending->{status}, 'pending', 'DbLog reading discovery runs in a background worker');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[0]{arg}));
    my $dbReadings = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'logreadings', 'Meter'));
    is($dbReadings->{source}, 'dblog', 'logreadings prefers DbLog');
    is_deeply($dbReadings->{readings}, ['power'], 'logreadings drops invalid reading names from DbLog');
    @historyJobs = ();
    %main::FHEMCMS_HISTORY_JOBS = ();
    %main::FHEMCMS_HISTORY_CACHE = ();
    my $pending = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Meter', 'power', '24h'));
    is($pending->{status}, 'pending', 'DbLog history starts in a background worker');
    is($historyJobs[0]{timeout}, $main::FHEMCMS_HISTORY_JOB_TIMEOUT, 'DbLog worker has a bounded timeout');
    is($historyJobs[0]{worker}, 'FHEMCMS_HistoryWorker', 'DbLog worker uses the registered history callback');
    is(JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Meter', 'power', '24h'))->{status},
        'pending', 'identical in-flight DbLog history requests are coalesced');
    is(scalar(@historyJobs), 1, 'coalesced history request does not start another worker');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[0]{arg}));
    my $dbHistory = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Meter', 'power', '24h'));
    is($dbHistory->{source}, 'dblog', 'history prefers DbLog');
    is($dbHistory->{points}[0][1], 12.5, 'history parses numeric DbLog values');
    is($dbHistory->{unit}, 'W', 'history preserves units returned with DbLog values');
    is(scalar(@{$dbHistory->{points}}), 1, 'history ignores unusable DbLog rows');

    my $unitLogPath = File::Spec->catfile($logDir, 'unit.log');
    open(my $unitLogFile, '>', $unitLogPath) or die "open unit log: $!";
    my $unitTimestamp = POSIX::strftime('%Y-%m-%d_%H:%M:%S', localtime($now - 60));
    print {$unitLogFile} "$unitTimestamp Meter power: 12.5 W\n";
    close($unitLogFile) or die "close unit log: $!";
    my $unitFileLog = {NAME => 'UnitLog', TYPE => 'FileLog', logfile => $unitLogPath};
    my ($unitRows, undef, $unitError) = FHEMCMS_HistoryRows($name, 'filelog', $unitFileLog,
        'Meter', 'power', $now - 3600, $now);
    is($unitError, undef, 'FileLog history with a unit parses successfully');
    is_deeply($unitRows, [[$now - 60, 12.5, 'W']], 'FileLog value and unit are retained together');

    my $timeoutPending = JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Meter', 'voltage', '24h'));
    is($timeoutPending->{status}, 'pending', 'a second chart query can be scheduled independently');
    FHEMCMS_HistoryAbort($historyJobs[1]{abortArg});
    like(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Meter', 'voltage', '24h'),
        qr/Zeitlimit ueberschritten/, 'timed-out history reports an explicit error and clears its job');

    %main::FHEMCMS_HISTORY_CACHE = ();
    %main::FHEMCMS_HISTORY_JOBS = ();
    @historyJobs = ();
    for my $reading (qw(power voltage current energy temperature)) {
        is(JSON::PP::decode_json(FHEMCMS_Get({NAME => $name}, $name, 'history', 'Meter', $reading, '24h'))->{status},
            'pending', "DbLog history for $reading is scheduled");
    }
    is(scalar(@historyJobs), $main::FHEMCMS_HISTORY_MAX_WORKERS,
        'parallel DbLog history workers are bounded');
    is(scalar(grep { $_->{status} eq 'queued' } values %main::FHEMCMS_HISTORY_JOBS), 1,
        'additional history work waits in the managed queue');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($historyJobs[0]{arg}));
    is(scalar(@historyJobs), $main::FHEMCMS_HISTORY_MAX_WORKERS + 1,
        'a completed worker starts the next queued history request');
    FHEMCMS_HistoryDone(FHEMCMS_HistoryWorker($_->{arg})) for (@historyJobs[1 .. $#historyJobs]);
    is(scalar(keys %main::FHEMCMS_HISTORY_JOBS), 0, 'completed jobs are removed from the queue');

    %main::FHEMCMS_HISTORY_CACHE = ();
    %main::FHEMCMS_HISTORY_JOBS = ();
    $failWorkerStart = 1;
    like(FHEMCMS_Get({NAME => $name}, $name, 'logreadings', 'Unavailable'),
        qr/Reading-Erkennung konnte nicht gestartet werden/, 'a failed worker start is returned as an explicit error');
    is(scalar(keys %main::FHEMCMS_HISTORY_JOBS), 0, 'failed worker starts do not leave stuck jobs');
    delete $main::defs{HistDb};
    delete $main::defs{HistLog};
    delete @main::defs{qw(Temp Other)};
}

done_testing();
