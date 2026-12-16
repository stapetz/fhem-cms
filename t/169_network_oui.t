use strict;
use warnings;
use Encode ();
use File::Path qw(make_path);
use File::Spec;
use File::Temp qw(tempdir);
use JSON::PP ();
use MIME::Base64 qw(encode_base64);
use Test::More;

our (%attr, %defs, %data, %FHEMCMS_NETWORK_SCAN_JOBS, %FHEMCMS_NETWORK_OUI_JOBS, %FHEMCMS_NETWORK_OUI_DOWNLOAD,
    %FHEMCMS_SERVICE_ICON_STATE,
    $readingFnAttributes, $FW_chash, $FW_headerlines, $FW_httpRetCode, $FHEMCMS_NETWORK_OUI_CURATED,
    $FHEMCMS_NETWORK_OUI_MIN_AGE, $FHEMCMS_SERVICE_ICON_MAX_FILES);
my (@blockingCalls, @requests, @buffers, %readings);
my $authorized = 1;

sub Log3 { return; }
sub InternalTimer { return; }
sub RemoveInternalTimer { return; }
my $runWorker = 1;
sub BlockingCall {
    my ($worker, $arg, $done) = @_;
    push(@blockingCalls, [@_]);
    if ($runWorker && $worker eq 'FHEMCMS_NetworkOuiWorker') {
        no strict 'refs';
        my $result = &{$worker}($arg);
        &{$done}($result);
    }
    return {pid => 123};
}
sub HttpUtils_NonblockingGet { push(@requests, $_[0]); return; }
sub readingsBeginUpdate { return; }
sub readingsBulkUpdate { return; }
sub readingsEndUpdate { return; }
sub readingsSingleUpdate { my ($hash,$reading,$value) = @_; $readings{$hash->{NAME}}{$reading} = $value; return; }
sub Authorized { return $authorized; }
sub FW_addToWritebuffer { push(@buffers, $_[1]); return 1; }
sub TcpServer_Close { return; }

require './FHEM/01_FHEMCMS.pm';

my $module = {};
FHEMCMS_Initialize($module);
like($module->{AttrList}, qr/\ballowExternalLookups:0,1\b/, 'offers the opt-in attribute for external lookups');
my $root = tempdir(CLEANUP => 1);
my $dataDir = File::Spec->catdir($root, 'fhem-cms-data', 'CMS');
make_path($dataDir);
$attr{global}{modpath} = $root;
my $hash = {NAME => 'CMS', TYPE => 'FHEMCMS'};
$defs{CMS} = $hash;
my $json = JSON::PP->new->utf8->canonical;
my $network = File::Spec->catfile($dataDir, 'network.json');
my $cache = File::Spec->catfile($dataDir, 'oui_cache.txt');
sub write_inventory {
    my ($devices) = @_;
    open(my $out, '>:raw', $network) or die "Cannot write inventory: $!";
    print {$out} $json->encode({meta => {version => 1}, devices => $devices});
    close($out) or die "Cannot close inventory: $!";
}
sub stored { return JSON::PP->new->utf8->decode(do { local $/; open(my $in, '<:raw', $network) or die $!; <$in> })->{devices}; }
sub network_map { return JSON::PP->new->utf8->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap')); }

is(FHEMCMS_NetworkOuiPrefix('b8:27:eb:12:34:56'), 'B8:27:EB', 'normalizes a MAC address to its upper-case OUI');
is(FHEMCMS_NetworkOuiPrefix('B8-27-EB-12-34-56'), 'B8:27:EB', 'accepts hyphen separators');
is(FHEMCMS_NetworkOuiPrefix('b827.eb12.3456'), 'B8:27:EB', 'accepts dotted notation');
ok(!defined(FHEMCMS_NetworkOuiPrefix('B8:27:EB')) && !defined(FHEMCMS_NetworkOuiPrefix('zz:27:eb:12:34:56'))
    && !defined(FHEMCMS_NetworkOuiPrefix(undef)) && !defined(FHEMCMS_NetworkOuiPrefix(['B8:27:EB:12:34:56'])),
    'rejects incomplete or malformed MAC addresses');

my $curated = FHEMCMS_NetworkOuiCurated();
is($curated->{'B8:27:EB'}{vendor}, 'Raspberry Pi', 'loads the curated vendor table');
is($curated->{'B8:27:EB'}{role}, 'server', 'loads the curated role suggestion');
is(FHEMCMS_NetworkOuiCurated(), $curated, 'keeps the curated table cached in memory');
ok(!(grep { $_->{role} !~ /\A(?:|gateway|switch|ap|server|nas|iot|media|camera|printer|client)\z/ } values %{$curated}),
    'only accepts known roles from the curated table');
is_deeply([map { $curated->{$_}{role} } '00:1A:22', '00:1E:C0', '00:17:88', 'EC:B5:FA'], [('iot') x 4],
    'smart home bridges (eQ-3, Hue) are suggested as smart home devices, not as network gateways');
is_deeply([sort keys %{{ map { $_->{vendor} => 1 } grep { $_->{role} eq 'gateway' } values %{$curated} }}], ['AVM FRITZ!'],
    'only routers are suggested as network gateway');
my %bridge = ('00:1A:22:00:00:01' => {role => 'gateway', roleSource => 'oui'},
    '00:1A:22:00:00:02' => {role => 'gateway', roleSource => 'manual'});
is(FHEMCMS_NetworkOuiApply(\%bridge), 3, 'applies the corrected suggestion to stored data');
is_deeply([$bridge{'00:1A:22:00:00:01'}{role}, $bridge{'00:1A:22:00:00:02'}{role}], ['iot', 'gateway'],
    'an earlier gateway suggestion becomes smart home; a manually chosen gateway stays');

my ($piMac, $otherMac, $fullMac) = ('B8:27:EB:00:00:01', 'AA:BB:CC:00:00:02', '00:00:0C:00:00:03');
my %devices = (
    $piMac => {mac => $piMac, ip => '192.168.1.2', role => 'unknown'},
    'B8:27:EB:00:00:04' => {mac => 'B8:27:EB:00:00:04', role => 'client', vendor => 'Eigener Name'},
    'B8:27:EB:00:00:05' => {mac => 'B8:27:EB:00:00:05', role => 'nas'},
    'B8:27:EB:00:00:06' => {mac => 'B8:27:EB:00:00:06', role => 'client', roleSource => 'manual'},
    'B8:27:EB:00:00:07' => {mac => 'B8:27:EB:00:00:07'},
    $otherMac => {mac => $otherMac, role => 'unknown'},
);
is(FHEMCMS_NetworkOuiApply(\%devices), 7, 'reports every applied vendor and role');
is_deeply([@{$devices{$piMac}}{qw(vendor role)}], ['Raspberry Pi', 'server'], 'fills an empty vendor and an unknown role');
is_deeply([@{$devices{'B8:27:EB:00:00:04'}}{qw(vendor role)}], ['Eigener Name', 'server'],
    'keeps an existing vendor but replaces the default client role');
is($devices{'B8:27:EB:00:00:05'}{role}, 'nas', 'keeps a specific existing role');
is($devices{'B8:27:EB:00:00:06'}{role}, 'client', 'keeps a manually chosen client role');
is($devices{'B8:27:EB:00:00:07'}{role}, 'server', 'fills a missing role');
ok(!exists($devices{$otherMac}{vendor}), 'leaves unknown prefixes without a vendor');
is(FHEMCMS_NetworkOuiApply(\%devices), 0, 'a second run changes nothing');
is_deeply([map { $devices{$_}{roleSource} } $piMac, 'B8:27:EB:00:00:04', 'B8:27:EB:00:00:05', 'B8:27:EB:00:00:06'],
    ['oui', 'oui', undef, 'manual'], 'marks suggested roles as unconfirmed and leaves other roles unmarked');
my %legacy = ('B8:27:EB:00:00:10' => {role => 'server', vendor => 'x'},
    'B8:27:EB:00:00:11' => {role => 'gateway', roleSource => 'oui', vendor => 'x'},
    'B8:27:EB:00:00:12' => {role => 'gateway', vendor => 'x'},
    'B8:27:EB:00:00:13' => {role => 'gateway', roleSource => 'manual', vendor => 'x'});
is(FHEMCMS_NetworkOuiApply(\%legacy), 2, 'only unconfirmed roles are touched on existing data');
is_deeply([@{$legacy{'B8:27:EB:00:00:10'}}{qw(role roleSource)}], ['server', 'oui'],
    'a stored role equal to the suggestion counts as suggested, not as confirmed');
is_deeply([@{$legacy{'B8:27:EB:00:00:11'}}{qw(role roleSource)}], ['server', 'oui'],
    'an earlier suggestion follows a changed vendor table');
ok(!exists($legacy{'B8:27:EB:00:00:12'}{roleSource}) && $legacy{'B8:27:EB:00:00:12'}{role} eq 'gateway'
    && $legacy{'B8:27:EB:00:00:13'}{role} eq 'gateway', 'roles chosen independently of the table stay untouched');

write_inventory({$piMac => {mac => $piMac, ip => '192.168.1.2', role => 'unknown'},
    $fullMac => {mac => $fullMac, ip => '192.168.1.3', role => 'unknown'}});
my $map = network_map();
is($map->{devices}{$piMac}{vendor}, 'Raspberry Pi', 'shows curated vendors for an existing inventory when it is read');
is($map->{devices}{$piMac}{role}, 'server', 'shows the suggested role when the inventory is read');
is($map->{devices}{$piMac}{roleSource}, 'oui', 'tells the map that the role is only a suggestion');
ok(!exists(stored()->{$piMac}{vendor}), 'reading the inventory does not write it');
is_deeply($map->{oui}, {status => 'idle', entries => 0, curated => scalar(keys %{$curated})},
    'reports that only the curated list is active');

my $update_device = sub {
    return FHEMCMS_Set($hash, 'CMS', 'updateNetworkDevice', encode_base64($json->encode($_[0]), ''));
};
is($update_device->({mac => $piMac, customName => 'Pi', role => 'server', connectionType => 'unknown', parentMac => ''}), undef,
    'saves a device with the suggested role');
ok(stored()->{$piMac}{roleSource} eq 'oui' && stored()->{$piMac}{vendor} eq 'Raspberry Pi',
    'saving an unchanged suggestion keeps it marked as a suggestion and persists the vendor');
is($update_device->({mac => $piMac, customName => 'Pi', role => 'client', connectionType => 'unknown', parentMac => ''}), undef,
    'saves a role that differs from the suggestion');
is(stored()->{$piMac}{roleSource}, 'manual', 'marks a deviating role as manual');
is(network_map()->{devices}{$piMac}{role}, 'client', 'a manual client role is not replaced when the inventory is read');
is($update_device->({mac => $piMac, customName => 'Pi', role => 'media', connectionType => 'unknown', parentMac => ''}), undef,
    'accepts the media role used by the vendor table');
like($update_device->({mac => $piMac, customName => 'Pi', role => 'toaster', connectionType => 'unknown', parentMac => ''}),
    qr/Geraeterolle/, 'still rejects unknown roles');
is($update_device->({mac => $piMac, customName => 'Pi', role => 'client', connectionType => 'unknown', parentMac => ''}), undef,
    'restores the manual client role');

$FHEMCMS_NETWORK_SCAN_JOBS{CMS} = {status => 'running', token => 'a' x 64, subnet => '192.168.1.0/24'};
FHEMCMS_NetworkScanDone(encode_base64($json->encode({name => 'CMS', token => 'a' x 64, subnet => '192.168.1.0/24',
    scanDurationSec => 1, devices => [{mac => $piMac, ip => '192.168.1.2'},
        {mac => 'dc:a6:32:00:00:08', ip => '192.168.1.8'}, {mac => $otherMac, ip => '192.168.1.9'}]}), ''));
my $scanned = stored();
is_deeply([@{$scanned->{'DC:A6:32:00:00:08'}}{qw(vendor role)}], ['Raspberry Pi', 'server'],
    'a scan persists vendor and role for a newly found device');
is($scanned->{$piMac}{role}, 'client', 'a scan keeps the manually chosen role');
is($scanned->{'DC:A6:32:00:00:08'}{roleSource}, 'oui', 'a scan stores the suggestion marker with the role');
is($scanned->{$otherMac}{role}, 'unknown', 'a scan leaves devices without a table entry unknown');

my @lines = ('# This file was generated by TShark', '');
push(@lines, sprintf("%02X:%02X:%02X         \tVendor%04d  \tVendor %04d Systems, Inc.", 0x10 + int($_ / 256), $_ % 256, 0x20, $_, $_))
    for (0 .. 1099);
push(@lines, "00:00:0C         \tCisco       \tCisco Systems, Inc",
    "00:1B:C5:00:00/36\tConverging  \tConverging Systems Inc.",
    "AA:BB:CC         \tKurzname",
    "00:00:0D         \tLongVendor  \t" . ('L' x 90),
    "00:00:0E         \tUmlaut      \tM\xc3\xbcller\x07 \xe2\x80\xaeGmbH",
    "B8:27:EB         \tRaspberryPiF\tRaspberry Pi Foundation",
    "garbage line", "ZZ:00:00\tBad\tBad");
my $manuf = join("\r\n", @lines) . "\n";
my $parsed = FHEMCMS_NetworkOuiParseManuf($manuf);
is(scalar(keys %{$parsed}), 1105, 'parses padded 24-bit manuf lines and skips longer blocks and garbage');
is($parsed->{'00:00:0C'}, 'Cisco Systems, Inc', 'prefers the readable long vendor name');
is($parsed->{'AA:BB:CC'}, 'Kurzname', 'falls back to the short name');
is(length($parsed->{'00:00:0D'}), 64, 'bounds vendor names');
is($parsed->{'00:00:0E'}, "M\x{fc}ller GmbH", 'decodes vendor names and strips control and format characters');

is(FHEMCMS_Set($hash, 'CMS', 'updateOuiDb'), undef, 'starts the vendor database update');
is(scalar(@requests), 1, 'starts exactly one non-blocking download');
is($requests[0]{url}, 'https://www.wireshark.org/download/automated/data/manuf', 'downloads the Wireshark manuf list');
is($requests[0]{sslargs}{SSL_verify_mode}, 1, 'verifies the server certificate');
is($readings{CMS}{ouiDbStatus}, 'updating', 'publishes the running update as a reading');
is(network_map()->{oui}{status}, 'updating', 'exposes the running update to the map');
is(FHEMCMS_Set($hash, 'CMS', 'updateOuiDb'), undef, 'a repeated start is accepted');
is(scalar(@requests), 1, 'a repeated start does not download twice');
like(FHEMCMS_Set($hash, 'CMS', 'updateOuiDb', 'x'), qr/keine Parameter/, 'rejects parameters');

FHEMCMS_NetworkOuiUpdateDone($requests[0], 'read from https://www.wireshark.org:443 timed out', '');
is(network_map()->{oui}{error}, 'Download fehlgeschlagen', 'reports a failed download without transport details');
like($readings{CMS}{ouiDbStatus}, qr/\Aerror: /, 'publishes the failure as a reading');
ok(!-e $cache, 'a failed download does not create a cache file');
for my $case ([{code => 404}, 'not found', qr/HTTP 404/], [{code => 200}, "00:00:0C\tCisco\tCisco\n", qr/keine gueltige Herstellerliste/],
    [{code => 200}, '', qr/leer oder zu gross/]) {
    is(FHEMCMS_Set($hash, 'CMS', 'updateOuiDb'), undef, 'a failed update can be repeated');
    $requests[-1]{code} = $case->[0]{code};
    FHEMCMS_NetworkOuiUpdateDone($requests[-1], '', $case->[1]);
    like(network_map()->{oui}{error}, $case->[2], 'rejects an unusable response');
}
ok(!-e $cache, 'unusable responses do not create a cache file');
is(scalar(@blockingCalls), 1, 'failed and empty downloads never start the parser worker');
is_deeply([@{$blockingCalls[0]}[0, 2, 3, 4]], ['FHEMCMS_NetworkOuiWorker', 'FHEMCMS_NetworkOuiWorkerDone', 60,
    'FHEMCMS_NetworkOuiWorkerAbort'], 'parses the list in a bounded background worker');
ok(!%FHEMCMS_NETWORK_OUI_DOWNLOAD, 'does not keep the downloaded list in the main process');
is(FHEMCMS_Set($hash, 'CMS', 'updateOuiDb'), undef, 'starts an update whose worker hangs');
$requests[-1]{code} = 200;
$runWorker = 0;
FHEMCMS_NetworkOuiUpdateDone($requests[-1], '', $manuf);
is(network_map()->{oui}{status}, 'updating', 'stays busy while the worker runs');
FHEMCMS_NetworkOuiWorkerAbort('CMS');
like(network_map()->{oui}{error}, qr/Zeitlimit/, 'reports a worker timeout');
FHEMCMS_NetworkOuiWorkerDone('CMS|ok|1105');
is(network_map()->{oui}{status}, 'error', 'ignores a worker result after the timeout');
$runWorker = 1;

is(FHEMCMS_Set($hash, 'CMS', 'updateOuiDb'), undef, 'starts another update');
$requests[-1]{code} = 200;
FHEMCMS_NetworkOuiUpdateDone($requests[-1], '', $manuf);
my $updated = network_map();
is($updated->{oui}{status}, 'ok', 'finishes the update');
is($updated->{oui}{entries}, 1105, 'counts the cached vendors');
like($updated->{oui}{updated}, qr/\A\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\z/, 'reports when the cache was written');
is($readings{CMS}{ouiDbStatus}, 'ok (1105 vendors)', 'publishes the vendor count as a reading');
open(my $cacheIn, '<:raw', $cache) or die "Cannot read cache: $!";
my @cacheLines = <$cacheIn>;
close($cacheIn);
is(scalar(@cacheLines), 1105, 'stores one compact line per prefix');
ok(!(grep { !/\A[0-9A-F]{2}:[0-9A-F]{2}:[0-9A-F]{2}=[^\x00-\x1f\x7f]+\n\z/ } @cacheLines), 'stores only prefix=vendor lines');
is((grep { /\A00:00:0E=/ } @cacheLines)[0], "00:00:0E=M\xc3\xbcller GmbH\n", 'stores vendor names as UTF-8');
is(stored()->{$fullMac}{vendor}, 'Cisco Systems, Inc', 'adds vendors from the full list to existing devices');
is(stored()->{$fullMac}{role}, 'unknown', 'the full list does not suggest roles');
is(stored()->{$piMac}{vendor}, 'Raspberry Pi', 'the curated list keeps priority over the full list');
is(stored()->{$otherMac}{vendor}, 'Kurzname', 'adds a vendor known only to the full list');

my $before = scalar(@requests);
write_inventory({%{stored()}, '00:00:0D:00:00:09' => {mac => '00:00:0D:00:00:09', role => 'unknown'}});
is(FHEMCMS_Set($hash, 'CMS', 'updateOuiDb'), undef, 'accepts an update request for a fresh cache');
is(scalar(@requests), $before, 'does not download a cache again that is younger than a week');
is(stored()->{'00:00:0D:00:00:09'}{vendor}, 'L' x 64, 'still adds vendors for devices added since the last download');
{
    local $FHEMCMS_NETWORK_OUI_MIN_AGE = 0;
    is(FHEMCMS_Set($hash, 'CMS', 'updateOuiDb'), undef, 'updates an outdated cache');
    is(scalar(@requests), $before + 1, 'downloads again once the cache is old enough');
    delete($defs{CMS});
    FHEMCMS_NetworkOuiUpdateDone($requests[-1], '', "broken");
    $defs{CMS} = $hash;
    is($FHEMCMS_NETWORK_OUI_JOBS{CMS}{status}, 'updating', 'ignores a response for a device that no longer exists');
    is(network_map()->{oui}{entries}, 1105, 'an ignored response leaves the cache untouched');
    FHEMCMS_NetworkOuiCancel($hash);
}
my $elsewhere = File::Spec->catfile($root, 'elsewhere.txt');
unlink($cache);
symlink($elsewhere, $cache) or die "Cannot create symlink: $!";
like(FHEMCMS_Set($hash, 'CMS', 'updateOuiDb'), qr/Symlink/, 'refuses to write the cache through a symlink');
is(network_map()->{oui}{entries}, 0, 'does not read a cache through a symlink');
unlink($cache);

like(FHEMCMS_Attr('set', 'CMS', 'allowExternalLookups', '2'), qr/0 oder 1/, 'validates the external lookup attribute');
is(FHEMCMS_Attr('set', 'CMS', 'allowExternalLookups', '1'), undef, 'accepts the external lookup opt-in');
like(FHEMCMS_Get($hash, 'CMS', 'serviceicons'), qr/Assetkatalog ist nicht lesbar/,
    'reports an unavailable asset catalog instead of guessing');
make_path(File::Spec->catdir($root, 'www', 'fhem-cms', 'CMS', 'media'));
my $icons = JSON::PP->new->utf8->decode(FHEMCMS_Get($hash, 'CMS', 'serviceicons'));
ok(!$icons->{external} && JSON::PP::is_bool($icons->{external}), 'external lookups are off by default');
is($icons->{folder}, 'device-icons', 'names the asset folder that holds the logos');
is_deeply([@{$icons}{qw(icons pending missing)}], [{}, [], []], 'starts without logos');
my ($omv) = grep { $_->{appType} eq 'omv' } @{$icons->{catalog}};
is_deeply($omv, {appType => 'omv', name => 'OpenMediaVault', icon => 'openmediavault'},
    'offers the local app catalog with icon aliases');
ok(@{$icons->{catalog}} >= 30 && !(grep { $_->{appType} !~ /\A[a-z0-9_-]{1,32}\z/ } @{$icons->{catalog}}),
    'the local app catalog only contains valid app types');
ok(!exists($data{FWEXT}{'/fhemcms-icons'}), 'does not register a separate icon route');

$before = scalar(@requests);
like(FHEMCMS_Set($hash, 'CMS', 'cacheServiceIcons', 'grafana'), qr/nicht freigegeben/,
    'does not download icons without the opt-in');
$attr{CMS}{allowExternalLookups} = '1';
for my $bad ('', 'Grafana', '../etc', 'a/b', 'a.svg', 'a,', '-a', 'a' x 33, join(',', map { "app$_" } 1 .. 9)) {
    like(FHEMCMS_Set($hash, 'CMS', 'cacheServiceIcons', $bad), qr/Icon-Kennungen/, "rejects the icon list '$bad'");
}
is(scalar(@requests), $before, 'rejected icon requests never reach the network');

my $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><defs><linearGradient id="a"><stop offset="0"/></linearGradient></defs>'
    . '<path fill="url(#a)" d="M0 0h8v8H0z"/><use href="#a"/></svg>';
my $png = "\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR" . ("\x00" x 60);
is(FHEMCMS_Set($hash, 'CMS', 'cacheServiceIcons', 'omv,grafana,opnsense,nothing'), undef, 'starts icon downloads');
is_deeply([map { $_->{url} } @requests[$before .. $#requests]], [
    'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/openmediavault.svg',
    'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/grafana.svg',
    'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/opnsense.svg',
    'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/nothing.svg',
], 'requests each icon once from the pinned CDN path and resolves aliases');
my ($omvRequest, $grafanaRequest, $opnsenseRequest, $nothingRequest) = @requests[$before .. $#requests];
is_deeply(JSON::PP->new->utf8->decode(FHEMCMS_Get($hash, 'CMS', 'serviceicons'))->{pending},
    [qw(grafana nothing omv opnsense)], 'reports pending downloads');
is(FHEMCMS_Set($hash, 'CMS', 'cacheServiceIcons', 'omv'), undef, 'accepts a repeated request');
is(scalar(@requests), $before + 4, 'does not request a pending icon twice');

my $assets = sub { return JSON::PP->new->utf8->decode(FHEMCMS_AssetsDispatch('CMS', {op => 'list'})); };
$omvRequest->{code} = 200;
FHEMCMS_ServiceIconDone($omvRequest, '', $svg);
my $catalogState = $assets->();
my ($iconFolder) = grep { $_->{name} eq 'device-icons' && $_->{parent} eq 'root' } @{$catalogState->{folders}};
ok($iconFolder, 'creates the asset folder device-icons on the first download');
my ($omvAsset) = grep { $_->{name} eq 'omv.svg' } @{$catalogState->{assets}};
ok($omvAsset && $omvAsset->{folder} eq $iconFolder->{id} && $omvAsset->{image} && $omvAsset->{href} =~ m{\Amedia/[0-9a-f]{32}\.svg\z},
    'stores a safe SVG as a regular image asset named after the app type');
(my $omvFile = $omvAsset->{href}) =~ s{\Amedia/}{};
ok(-f File::Spec->catfile($dataDir, 'assets', $omvFile)
    && !-e File::Spec->catfile($root, 'www', 'fhem-cms', 'CMS', 'media', $omvFile),
    'keeps the downloaded SVG outside the FHEMWEB document root');
$grafanaRequest->{code} = 200;
FHEMCMS_ServiceIconDone($grafanaRequest, '', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
is($requests[-1]{url}, 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/grafana.png',
    'falls back to the PNG when the SVG is not safe');
$requests[-1]{code} = 200;
FHEMCMS_ServiceIconDone($requests[-1], '', $png);
$opnsenseRequest->{code} = 404;
FHEMCMS_ServiceIconDone($opnsenseRequest, '', 'not found');
$requests[-1]{code} = 200;
FHEMCMS_ServiceIconDone($requests[-1], '', '<html>not a png</html>');
FHEMCMS_ServiceIconDone($nothingRequest, 'connect to cdn.jsdelivr.net:443 timed out', '');
$icons = JSON::PP->new->utf8->decode(FHEMCMS_Get($hash, 'CMS', 'serviceicons'));
ok($icons->{external}, 'reports the opt-in to the browser');
is_deeply([sort keys %{$icons->{icons}}], [qw(grafana omv)], 'lists the logos found in the asset folder');
is($icons->{icons}{omv}, $omvAsset->{href}, 'addresses a logo by its asset image reference');
like($icons->{icons}{grafana}, qr{\Amedia/[0-9a-f]{32}\.png\z}, 'stores the PNG fallback and never the rejected SVG');
is(scalar(grep { $_->{name} =~ /\Agrafana\./ } @{$assets->()->{assets}}), 1, 'the rejected SVG is not in the catalog');
is_deeply([@{$icons}{qw(pending missing)}], [[], ['opnsense']],
    'remembers a missing icon and forgets a network error');
$before = scalar(@requests);
is(FHEMCMS_Set($hash, 'CMS', 'cacheServiceIcons', 'omv,opnsense,nothing'), undef, 'accepts a later request');
is(scalar(@requests), $before + 1, 'only retries the icon that failed with a network error');
FHEMCMS_ServiceIconDone($requests[-1], 'offline', '');

my $ownPng = "\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR" . ("\x07" x 60);
is(FHEMCMS_AssetImport('CMS', 'device-icons', 'Plex.png', 'png', $ownPng), undef, 'a user image can be placed in the folder');
is(FHEMCMS_AssetImport('CMS', 'device-icons', 'notes about plex.png', 'png', $ownPng . 'x'), undef, 'other files may live in the folder');
$attr{CMS}{allowExternalLookups} = '0';
$icons = JSON::PP->new->utf8->decode(FHEMCMS_Get($hash, 'CMS', 'serviceicons'));
is_deeply([sort keys %{$icons->{icons}}], [qw(grafana omv plex)],
    'a file named after an app type is used as its logo without external lookups, other names are ignored');
$attr{CMS}{allowExternalLookups} = '1';
is(FHEMCMS_Set($hash, 'CMS', 'cacheServiceIcons', 'plex'), undef, 'accepts a request for a logo that exists locally');
is(scalar(@requests), $before + 1, 'never downloads a logo that is already in the folder');

my $current = $assets->();
my $begin = JSON::PP->new->utf8->decode(FHEMCMS_AssetsDispatch('CMS',
    {op => 'begin', token => $current->{token}, folder => 'root', name => 'Later.png', size => length($png) + 1}));
ok($begin->{upload}, 'a browser upload is running');
is(FHEMCMS_Set($hash, 'CMS', 'cacheServiceIcons', 'jellyfin'), undef, 'requests a logo during a browser upload');
$requests[-1]{code} = 200;
FHEMCMS_ServiceIconDone($requests[-1], '', $svg =~ s/0 0 8 8/0 0 9 9/r);
$icons = JSON::PP->new->utf8->decode(FHEMCMS_Get($hash, 'CMS', 'serviceicons'));
ok(!exists($icons->{icons}{jellyfin}) && !@{$icons->{pending}} && !(grep { $_ eq 'jellyfin' } @{$icons->{missing}}),
    'does not change the catalog during a browser upload and leaves the logo retryable');
is($assets->()->{token}, $current->{token}, 'the running upload still sees an unchanged catalog');
FHEMCMS_AssetsDispatch('CMS', {op => 'cancel', upload => $begin->{upload}});
{
    local $FHEMCMS_SERVICE_ICON_MAX_FILES = 3;
    $before = scalar(@requests);
    is(FHEMCMS_Set($hash, 'CMS', 'cacheServiceIcons', 'jellyfin'), undef, 'accepts a request at the logo limit');
    is(scalar(@requests), $before, 'does not grow the logo folder beyond its limit');
}
my $policyState = $assets->();
my $noSvg = JSON::PP->new->utf8->decode(JSON::PP->new->utf8->encode($policyState->{policy}));
$noSvg->{types}{svg} = JSON::PP::false;
FHEMCMS_AssetsDispatch('CMS', {op => 'policy', token => $policyState->{token}, policy => $noSvg});
$before = scalar(@requests);
is(FHEMCMS_Set($hash, 'CMS', 'cacheServiceIcons', 'jellyfin'), undef, 'requests a logo while SVG is disabled in the asset policy');
$requests[-1]{code} = 200;
FHEMCMS_ServiceIconDone($requests[-1], '', $svg =~ s/0 0 8 8/0 0 9 9/r);
like($requests[-1]{url}, qr{/png/jellyfin\.png\z}, 'uses the PNG when the asset policy blocks SVG');
$requests[-1]{code} = 200;
FHEMCMS_ServiceIconDone($requests[-1], '', "\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR" . ("\x09" x 60));
like(JSON::PP->new->utf8->decode(FHEMCMS_Get($hash, 'CMS', 'serviceicons'))->{icons}{jellyfin}, qr/\.png\z/,
    'stores the PNG under the app type');

my ($merged) = FHEMCMS_NetworkProbeMerge({ip => '192.168.1.2', services => [
    {id => 'a', name => 'A', url => 'http://192.168.1.2/', openMode => 'tab', confirmed => JSON::PP::true, appType => 'home-assistant'},
    {id => 'b', name => 'B', url => 'http://192.168.1.2:81/', openMode => 'tab', confirmed => JSON::PP::true, appType => 'home-assistant'}]},
    [{name => 'X', url => 'http://192.168.1.2:80', appType => 'web', embeddable => JSON::PP::true},
     {name => 'Y', url => 'http://192.168.1.2:81', appType => 'grafana', embeddable => JSON::PP::true}]);
is($merged->[0]{appType}, 'home-assistant', 'an unspecific detection keeps the app type chosen by the user');
is($merged->[1]{appType}, 'grafana', 'a specific detection updates the app type');

is(FHEMCMS_Set($hash, 'CMS', 'purge', 'CMS'), undef, 'purges the CMS data');
ok(!-e $dataDir, 'purge removes the vendor cache and the asset store with the data directory');

done_testing();
